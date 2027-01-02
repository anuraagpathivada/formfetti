// Right-hand pane → Behaviour: plain switches that map to Pega's documented runtime or to a Pega rule setting
// (Product extension 2; src/behaviour.ts). Beside When clicked, which holds the third one, "Open this record".
import { useEffect, useRef, useState } from 'react';
import { SectionHead } from './SectionHead';
import { HelpTip } from './HelpTip';
import { DATA_TRANSFORM_NAME } from './behaviour';
import { fieldKinds, propertyName } from './studio';
import { isBindable } from './data-source';
import type { NodePatch, StudioNode } from './studio';

const ABOUT = 'Behaviour switches: "Reload when the case moves on" (lists and other parts that read a data page), "When this field changes, refresh the form" (form fields) and, under When clicked, "Open this record" (parts inside a record layout). Each one uses what Pega documents; nothing is polled.';

export function BehaviourSwitches({ node, onPatch }: { node: StudioNode; onPatch: (change: NodePatch) => void }) {
  // Shown for a part that reads a data page, and while the switch is on (so it can be turned off after the data page goes).
  const data = isBindable(node.kind) && !!node.source && (!!node.source.dataPage || node.source.reloadOnCase === true);
  const field = fieldKinds.has(node.kind);
  if (!data && !field) return null;
  return <section className="property-section behaviour-switches">
    <SectionHead id="Behaviour">Behaviour<HelpTip id="behaviour-switches" label="About behaviour switches">{ABOUT}</HelpTip></SectionHead>
    {data && <label className="option-toggle"><span>Reload when the case moves on<small>Reads the data page again when a step is submitted or a case is created on this page, in Pega and Run in Pega. Changes other people make show when you come back to the tab or press Refresh: Pega does not send them to the page. Not in the exported app (each screen reads its lists when it opens).</small></span>
      <input type="checkbox" role="switch" checked={node.source?.reloadOnCase === true} onChange={event => {
        const { reloadOnCase: _off, ...rest } = node.source!;
        onPatch({ source: event.target.checked ? { ...rest, reloadOnCase: true } : rest });
      }} /></label>}
    {field && <RefreshForm key={node.id} value={node.refreshForm ?? ''} property={propertyName(node)} onChange={next => onPatch({ refreshForm: next || undefined })} />}
  </section>;
}

/** The name to save from a typed draft: '' clears, a valid Pega data transform name is saved, anything else sends nothing
 *  (N-2: an invalid draft used to send '', wiping the saved name). */
export function refreshFormDraft(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return '';
  return DATA_TRANSFORM_NAME.test(trimmed) ? trimmed : undefined;
}

/** "When this field changes, refresh the form": the name of an existing data transform, saved only when it fits. */
export function RefreshForm({ value, property, onChange }: { value: string; property: string; onChange: (next: string) => void }) {
  const [draft, setDraft] = useState(value);
  // Follow a value changed elsewhere (undo) but not the one this box just sent.
  const sent = useRef(value);
  useEffect(() => { if (value !== sent.current) { sent.current = value; setDraft(value); } }, [value]);
  const valid = draft.trim() === '' || DATA_TRANSFORM_NAME.test(draft.trim());
  return <label className="field-label">When this field changes, refresh the form
    <input value={draft} spellCheck={false} maxLength={64} placeholder="Data transform, e.g. UpdatePreview" aria-invalid={!valid}
      onChange={event => { const text = event.target.value; setDraft(text); const next = refreshFormDraft(text); if (next !== undefined) { sent.current = next; onChange(next); } }} />
    <span className="field-help" role={valid ? undefined : 'alert'}>{valid
      ? `When .${property} changes, Pega runs this data transform and the form shows its results while it is open (Pega's form refresh). The data transform must already be in Pega; Set up in Pega adds the condition to the step's flow action. Not in the exported app.`
      : 'Letters, digits and _ only, starting with a letter (nothing is saved until it fits).'}</span>
  </label>;
}
