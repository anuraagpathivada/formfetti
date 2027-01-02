// Inspector → Behaviour → When clicked: what clicking a whole part (card, metric, hero, avatar) does. Stored as the
// part's `target` option in the button's own format (src/rich.ts CLICK_TARGET): https://…, case:…, action:….
import { useEffect, useRef, useState } from 'react';
import { SectionHead } from './SectionHead';
import { HelpTip } from './HelpTip';
import { CLICK_TARGET } from './rich';

type Kind = 'none' | 'page' | 'case' | 'action' | 'record';
const KINDS: { kind: Kind; label: string; prefix: string; placeholder: string; help: string }[] = [
  { kind: 'none', label: 'Nothing', prefix: '', placeholder: '', help: '' },
  { kind: 'page', label: 'Open a web page', prefix: '', placeholder: 'https://…', help: 'Opens in a new tab.' },
  { kind: 'case', label: 'Open a case', prefix: 'case:', placeholder: '{.CustomerCaseID}', help: 'A case ID, or type {. to use a property that holds one.' },
  { kind: 'action', label: 'Open a case action', prefix: 'action:', placeholder: 'pyUpdateCaseDetails', help: 'The action ID; Pega opens it, and the exported app on a Pega backend opens its form as a page of the app.' },
  { kind: 'record', label: 'Open this record', prefix: 'record:', placeholder: '', help: 'Opens the record this part shows on its own page in Pega (the data object\'s Details page). Pega only.' },
];

export function kindOf(target: string): Kind {
  if (/^https:\/\//.test(target)) return 'page';
  if (/^case:/.test(target)) return 'case';
  if (/^action:/.test(target)) return 'action';
  if (/^record:$/.test(target)) return 'record';
  return 'none';
}

/** What the box shows for a stored target: the part after its prefix. */
const textOf = (target: string) => target.slice((KINDS.find(item => item.kind === kindOf(target))?.prefix ?? '').length).trimStart();

export function ClickTarget({ value, note, inRecord = false, onChange }: { value: string; note?: string; inRecord?: boolean; onChange: (next: string) => void }) {
  const [kind, setKind] = useState<Kind>(kindOf(value));
  useEffect(() => { if (value) setKind(kindOf(value)); }, [value]);
  const meta = KINDS.find(item => item.kind === kind)!;
  const [draft, setDraft] = useState(textOf(value));
  const full = (text: string) => kind === 'page' ? text.trim() : `${meta.prefix}${text.trim()}`;
  const fits = (text: string) => new RegExp(CLICK_TARGET).test(full(text)) && kindOf(full(text)) === kind;
  // Follow a value changed elsewhere (undo, the design synced) but not the one this box just sent, so what is being
  // typed stays as typed ("A " while it saves "A", half an address while nothing is saved).
  const sent = useRef(value);
  const send = (next: string) => { sent.current = next; onChange(next); };
  useEffect(() => { if (value !== sent.current) { sent.current = value; setDraft(textOf(value)); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = draft.trim() === '' || fits(draft);
  return <section className="property-section click-target">
    <SectionHead id="When clicked">When clicked<HelpTip id="when-clicked" label="About When clicked">Makes the whole part clickable, like a button. Works in Pega and Run in Pega; the exported app opens web pages and cases.{note ? ` ${note}` : ''}</HelpTip></SectionHead>
    <label className="field-label">Clicking it
      <select value={kind} onChange={event => { const next = event.target.value as Kind; setKind(next); setDraft(''); send(next === 'record' ? 'record:' : ''); }}>
        {KINDS.filter(item => item.kind !== 'record' || inRecord || kind === 'record').map(item => <option key={item.kind} value={item.kind}>{item.label}</option>)}
      </select>
    </label>
    {kind === 'record' && <span className="field-help">{inRecord ? `${meta.help}${note ? ` ${note}` : ''}` : 'Only a part inside a record layout (Data section → Record source) can open its record.'}</span>}
    {kind !== 'none' && kind !== 'record' && <label className="field-label">{kind === 'page' ? 'Address' : kind === 'case' ? 'Case' : 'Action'}
      <input value={draft} spellCheck={false} maxLength={190} placeholder={meta.placeholder} aria-invalid={!valid}
        onChange={event => { const text = event.target.value; setDraft(text); send(text.trim() !== '' && fits(text) ? full(text) : ''); }} />
      <span className="field-help" role={valid ? undefined : 'alert'}>{valid ? meta.help : kind === 'page' ? 'Starts with https:// (nothing happens on click until it does).' : 'Letters, numbers, dots and {.Property} only (nothing happens on click until it fits).'}</span>
    </label>}
    {note && kind !== 'none' && kind !== 'record' && <span className="field-help">{note}</span>}
  </section>;
}
