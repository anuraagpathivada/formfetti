// "Explain fields" in Run in Pega (explain-field.ts has the reasoning). Off by default and not remembered: with it off,
// every field renders exactly as before (no extra element). On: each field gets a small "Why?" button that opens a
// compact card saying whether the field is shown, required and read-only, and why; fields hidden on the step are listed
// (Pega's own, StudioForm) or marked where they would be (the design's, ConstellationPreview). Read-only: only
// documented PConnect calls the runner already makes (getRawMetadata, getStateProps, isVisible, getValue,
// getContextName) and the store read StudioTemplate uses for the step's When rule results. Nothing is written to Pega.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentType, KeyboardEvent, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { explainField, factWord } from './explain-field';
import type { ExplainInput, FieldExplanation } from './explain-field';
import { sentWhens } from './rules';
import type { WhenResult } from './rules';
import './explain.css';

// ---- On / off ---------------------------------------------------------------------------------------------------
let on = false;
const listeners = new Set<() => void>();
export const explainOn = () => on;
export function setExplain(next: boolean) {
  if (next === on) return;
  on = next;
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useExplainOn = () => useSyncExternalStore(subscribe, explainOn, explainOn);

/** The "Explain fields" switch for the runner's toolbar. */
export function ExplainToggle() {
  const active = useExplainOn();
  return <div className='sr-explain-bar'>
    <button type='button' className='sr-explain-toggle' aria-pressed={active} onClick={() => setExplain(!active)}>Explain fields</button>
    {active && <span className='sr-hint' role='status'>Each field has a Why? button: shown, required and read-only, and why. Read only, nothing is sent to Pega.</span>}
  </div>;
}

// ---- The card ---------------------------------------------------------------------------------------------------
function ExplainCard({ id, label, explanation, onClose }: { id: string; label: string; explanation: FieldExplanation | null; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { card.current?.focus(); }, []);
  // A field the runner cannot read (explain threw): said, and the step goes on.
  if (!explanation) return <div ref={card} id={id} className='sr-why-card' role='dialog' aria-label={`Why: ${label}`} tabIndex={-1}>
    <p className='sr-why-title'><strong>{label}</strong></p>
    <p>Could not explain this field.</p>
    <button type='button' className='sr-why-close' onClick={onClose}>Close</button>
  </div>;
  const rows = (['visible', 'required', 'readOnly'] as const).map(aspect => ({ aspect, fact: explanation[aspect] }));
  return <div ref={card} id={id} className='sr-why-card' role='dialog' aria-label={`Why: ${explanation.label}`} tabIndex={-1}>
    <p className='sr-why-title'><strong>{explanation.label}</strong>{explanation.property && <code>.{explanation.property}</code>}</p>
    <dl className='sr-why-facts'>
      {rows.map(({ aspect, fact }) => <div key={aspect} className='sr-why-fact' data-aspect={aspect}>
        <dt>{factWord(aspect, fact.value)}</dt>
        <dd><ul>{fact.why.map((line, index) => <li key={index}>{line}</li>)}</ul></dd>
      </div>)}
    </dl>
    <p className='sr-why-meta'>Value now: <span>{explanation.value}</span>{explanation.control && <> · Control: <span>{explanation.control}</span></>}</p>
    <button type='button' className='sr-why-close' onClick={onClose}>Close</button>
  </div>;
}

/** The facts, or null when reading them failed. */
const safely = (explain: () => FieldExplanation): FieldExplanation | null => { try { return explain(); } catch { return null; } };
/** The field's label for the button, never an error. */
export const labelOf = (explain: () => FieldExplanation, fallback = 'this field') => safely(explain)?.label ?? fallback;

/** The "Why?" button and its card. `explain` runs while the card is open, so the facts follow the case as it changes.
 *  Clicks and keys inside stop here: the button can sit inside a designed card with "When clicked" (ConstellationPreview
 *  clickProps), whose action must not run, and inside a field's <label>, which must not toggle its control. */
export function WhyButton({ label, explain }: { label: string; explain: () => FieldExplanation }) {
  const [open, setOpen] = useState(false);
  // Letters only (React's ids hold colons, which jsdom's selector engine trips over inside the preview's styles).
  const id = `sr-why-${useId().replace(/[^A-Za-z0-9]/g, '')}`;
  const button = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); button.current?.focus(); };
  // A press outside closes the card (focus stays where the person put it).
  useEffect(() => {
    if (!open) return undefined;
    const away = (event: Event) => { if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const onClick = (event: SyntheticEvent) => { event.stopPropagation(); event.preventDefault(); };
  const onKeyDown = (event: KeyboardEvent) => { event.stopPropagation(); if (event.key === 'Escape' && open) close(); };
  return <span ref={wrapper} className='sr-why' onClick={onClick} onKeyDown={onKeyDown} onKeyUp={stop} onMouseDown={stop}>
    <button ref={button} type='button' className='sr-why-button' aria-label={`Explain ${label}`} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>Why?</button>
    {open && <ExplainCard id={id} label={label} explanation={safely(explain)} onClose={close} />}
  </span>;
}

// ---- Pega's own fields -------------------------------------------------------------------------------------------
type PConnect = {
  getRawMetadata?: () => { type?: string; config?: Record<string, unknown> } | undefined;
  getStateProps?: () => Record<string, unknown>;
  getConfigProps?: () => Record<string, unknown>;
  isVisible?: () => boolean;
  getValue?: (path: string) => unknown;
  getContextName?: () => string;
};
const attempt = <T,>(read: () => T): T | undefined => { try { return read(); } catch { return undefined; } };
const truthy = (value: unknown) => value === true || value === 'true';

/** Pega's When rule results sent with the step (the same store read as StudioTemplate). */
export function stepWhens(pConnect: PConnect | undefined): WhenResult {
  const summary = attempt(() => (window as any).PCore?.getStore?.()?.getState?.()?.data?.[pConnect?.getContextName?.() ?? '']?.context_data?.caseInfo?.content?.summary_of_when_conditions__);
  return sentWhens(summary);
}
/** The property a field writes: getStateProps().value ("@P .Title" / ".Title") → "Title". */
const propertyOfState = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/^@(?:P|PROPERTY)\s+/, '').replace(/^\./, '') : '');

/** Explain input for one of Pega's own fields: its metadata as written, Pega's resolved props, the step's When results. */
export function pegaFieldInput(pConnect: PConnect, props: Record<string, unknown> = {}): ExplainInput {
  const metadata = attempt(() => pConnect.getRawMetadata?.()) ?? {};
  const resolved = props.getPConnect ? props : attempt(() => pConnect.getConfigProps?.()) ?? {};
  const property = propertyOfState(attempt(() => pConnect.getStateProps?.()?.value)) || propertyOfState(metadata.config?.value);
  const visible = attempt(() => pConnect.isVisible?.());
  const label = [resolved.label, resolved.caption].find(item => typeof item === 'string' && item.trim()) as string | undefined;
  return {
    label: label ?? '', property, control: metadata.type ?? '', value: 'value' in resolved ? resolved.value : attempt(() => pConnect.getValue?.(`.${property}`)),
    config: metadata.config ?? {},
    pega: { visible: visible !== false && resolved.visibility !== false, required: truthy(resolved.required), readOnly: truthy(resolved.readOnly), disabled: truthy(resolved.disabled) },
    displayOnly: typeof resolved.displayMode === 'string' && /DISPLAY_ONLY|LABELS_LEFT/.test(resolved.displayMode),
    get: name => attempt(() => pConnect.getValue?.(`.${name}`)),
    when: stepWhens(pConnect),
  };
}

/** The Why? of one of Pega's fields, drawn inside the field's own element (a portal into a small host appended there), so
 *  it adds no item to the form's grid. A hidden marker after the field finds that element. */
function WhyInField({ label, explain }: { label: string; explain: () => FieldExplanation }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  // After every render: the field may have drawn a new element (e.g. it became read-only); the host follows it.
  useLayoutEffect(() => {
    const field = marker.current?.previousElementSibling as HTMLElement | null;
    if (!field || field.hasAttribute('data-sr-why-marker')) { if (host) setHost(null); return; }
    if (host?.parentElement === field) return;
    const next = document.createElement('div');
    next.className = 'sr-why-host';
    field.appendChild(next);
    setHost(next);
  });
  useEffect(() => () => { host?.remove(); }, [host]);
  return <>
    <span ref={marker} hidden data-sr-why-marker='' />
    {host && createPortal(<WhyButton label={label} explain={explain} />, host)}
  </>;
}

/** Wraps one of the runner's field components. The field is always the first child of the same fragment, so switching
 *  Explain on or off never redraws (remounts) it; off, nothing else is drawn (the page is as without this wrapper). */
export function explained<P extends { getPConnect: () => any }>(Field: ComponentType<P>): ComponentType<P> {
  function Explained(props: P) {
    const active = useExplainOn();
    const explain = () => explainField(pegaFieldInput(props.getPConnect(), props as Record<string, unknown>));
    return <>
      <Field {...props} />
      {active && <WhyInField label={labelOf(explain)} explain={explain} />}
    </>;
  }
  Explained.displayName = `Explained(${Field?.displayName ?? Field?.name ?? 'Field'})`;
  return Explained;
}

/** Fields of the step that are hidden now, each with its "Why?" (Pega does not draw a hidden field, so it has no place). */
export function HiddenFields({ items }: { items: { key: string; explain: () => FieldExplanation }[] }) {
  if (!items.length) return null;
  return <div className='sr-explain-hidden' role='group' aria-label='Hidden fields on this step'>
    <p className='sr-explain-hidden-title'>Hidden on this step</p>
    <ul>{items.map(item => { const label = labelOf(item.explain); return <li key={item.key}><span>{label}</span><WhyButton label={label} explain={item.explain} /></li>; })}</ul>
  </div>;
}
