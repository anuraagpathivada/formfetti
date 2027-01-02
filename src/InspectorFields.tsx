// Two small inspector fields used by App.tsx (moved out of it, codebase review 2026-12-23).
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { optionSchema } from './rich';
import { HEX } from './themes';

/** A text option (data page or property names): typed freely, saved only when it matches its pattern (or is empty). */
export function TextOption({ def, value, onChange }: { def: Extract<NonNullable<typeof optionSchema[string]>[number], { type: 'text' }>; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const valid = draft === '' || (draft.length <= def.maxLength && new RegExp(def.pattern).test(draft));
  return <label className="field-label">{def.label}
    <input value={draft} spellCheck={false} maxLength={def.maxLength} placeholder={def.placeholder} list={def.list} aria-invalid={!valid}
      onChange={event => { const next = event.target.value.trim() === '' ? '' : event.target.value; setDraft(next); if (next === '' || new RegExp(def.pattern).test(next)) onChange(next); }} />
    {!valid ? <span className="field-help" role="alert">Not valid yet: it is saved when it is.</span> : def.help && <span className="field-help">{def.help}</span>}
  </label>;
}
/** Colour picker + hex input; '' means "inherit from theme". */
export function ColorField({ label, value, placeholder = '#000000', onChange }: { label: string; value: string; placeholder?: string; onChange: (value: string) => void }) {
  return <label className="field-label">{label}{!value && <span className="inherit-tag">Theme</span>}<div className={`color-field ${value ? '' : 'inherited'}`}>
    <input type="color" value={value || (HEX.test(placeholder) ? placeholder : '#000000')} onChange={event => onChange(event.target.value)} aria-label={`${label} colour`} />
    <input key={value} defaultValue={value} placeholder={placeholder} maxLength={7} onChange={event => { const next = event.target.value.trim(); if (!next || HEX.test(next)) onChange(next); }} aria-label={`${label} hex`} />
    {value && <button type="button" title="Use theme colour" aria-label={`Reset ${label}`} onClick={() => onChange('')}><RotateCcw size={14} /></button>}
  </div></label>;
}
