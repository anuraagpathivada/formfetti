// A section that opens and closes ("Starts closed" on a card, src/closed-sections.ts). The heading stays the heading it was; a button
// over the whole line opens the section. What is closed stays in the page, so the fields keep their values, Pega checks
// them on Submit, and nothing is loaded twice. Closed, the line says how many required fields are still empty; a field that
// needs correcting opens the section. Shipped as text by scripts/sync-runtime.mjs: it must pass Pega's publish lint as it is.
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface FoldProps { title: string; heading: ReactNode; className?: string; children: ReactNode; t?: (text: string) => string }

/** What a message about a field looks like in Pega's components (an icon in the line under the field), in the design's own
 *  fields and in the exported app. Pega's icon for a warning or a tick is not a mistake. */
const PROBLEMS = '[id$="-info"] svg:not([data-icon-name="diamond-minus"]):not([data-icon-name="check"]), [aria-invalid="true"], .studio-rule-problem';
const CONTROLS = 'input:not([type="hidden"]), select, textarea, [role="combobox"], button';

const emptyField = (controls: HTMLInputElement[]): boolean => controls.every(control => control.type === 'radio' || control.type === 'checkbox')
  ? !controls.some(control => control.checked)
  : controls.some(control => !control.value.trim());

/** Required fields still empty. The boxes of one field (a date's day, month and year, a radio group) count once. */
function emptyRequired(body: HTMLElement): number {
  const fields = new Map<Element, HTMLInputElement[]>();
  body.querySelectorAll<HTMLInputElement>('input[required], select[required], textarea[required], input[aria-required="true"]').forEach(control => {
    if (control.disabled || control.readOnly) return;
    const field = control.closest('fieldset, [role="radiogroup"], [id$="-field"]');
    const key = field && body.contains(field) ? field : control;
    fields.set(key, [...(fields.get(key) ?? []), control]);
  });
  return Array.from(fields.values()).filter(emptyField).length;
}

/** What a closed section says: what to correct first, then what is still empty. */
function noteOf(wrong: number, left: number, t: (text: string) => string): string {
  if (wrong > 0) return `${wrong} ${t('to correct')}`;
  return left > 0 ? `${left} ${t('to fill in')}` : '';
}

/** The control a message belongs to: the one marked itself, or the one in the message's field. */
function controlOf(problem: Element, body: HTMLElement): HTMLElement | null {
  if (problem.matches(CONTROLS)) return problem as HTMLElement;
  for (let at = problem.parentElement; at && body.contains(at); at = at.parentElement) {
    const control = at.querySelector<HTMLElement>(CONTROLS);
    if (control) return control;
  }
  return null;
}
const same = (text: string) => text;

export function StudioFold({ title, heading, className = '', children, t = same }: FoldProps) {
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const problems = useRef(0);
  const from = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(0);
  const [wrong, setWrong] = useState(0);
  useEffect(() => {
    const element = body.current;
    if (!element) return undefined;
    const read = () => {
      setLeft(emptyRequired(element));
      const found = element.querySelectorAll(PROBLEMS).length;
      if (found > problems.current) setOpen(true);
      problems.current = found;
      setWrong(found);
    };
    // A refused Submit with a message that was there before brings nothing new into the section: a button outside the
    // sections (the form's own) opens it.
    const pressed = (event: MouseEvent) => {
      const target = event.composedPath()[0];
      const button = target instanceof Element ? target.closest('button') : null;
      from.current = button && !button.closest('.studio-fold, [id$="-field"]') && !button.hasAttribute('aria-haspopup') && !button.hasAttribute('aria-expanded') ? button : null;
      if (from.current && element.querySelector(PROBLEMS)) setOpen(true);
    };
    document.addEventListener('click', pressed, true);
    read();
    const observer = new MutationObserver(read);
    observer.observe(element, { subtree: true, childList: true, attributes: true, attributeFilter: ['required', 'aria-required', 'aria-invalid', 'disabled', 'value'] });
    element.addEventListener('input', read);
    element.addEventListener('change', read);
    return () => { observer.disconnect(); document.removeEventListener('click', pressed, true); element.removeEventListener('input', read); element.removeEventListener('change', read); };
  }, []);
  // Opened by the form's own button: that is where the focus still is, so it moves to the first thing to correct (a section
  // further up with a mistake goes first).
  useEffect(() => {
    const element = body.current, button = from.current;
    if (!open || !element || !button) return;
    from.current = null;
    const root = element.getRootNode() as Document | ShadowRoot;
    const first = root.querySelector(PROBLEMS);
    if (!first || !element.contains(first) || (root.activeElement && root.activeElement !== button && root.activeElement !== document.body)) return;
    controlOf(first, element)?.focus();
  }, [open]);
  const note = open ? '' : noteOf(wrong, left, t);
  return <div className='studio-fold'>
    <div className='studio-fold-head'>
      {heading}
      {note && <span className='studio-fold-left' id={`${id}-left`}>{note}</span>}
      <button type='button' className='studio-fold-toggle' aria-label={title} aria-expanded={open} aria-controls={`${id}-body`} aria-describedby={note ? `${id}-left` : undefined} onClick={() => setOpen(!open)}>
        <svg viewBox='0 0 16 16' width='16' height='16' fill='none' stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'><path d='M4 6l4 4 4-4' /></svg>
      </button>
    </div>
    <div ref={body} id={`${id}-body`} className={`studio-fold-body ${className}`.trim()} hidden={!open}>{children}</div>
  </div>;
}
