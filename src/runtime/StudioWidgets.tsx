// Dynamic components: a handling timer, an SLA countdown, a signature pad, a drag-to-rank list, several choices and
// Pega's field types rich text, user reference, location and a single reference (case or data). Shared by the studio's
// Preview, exported apps, the runner (Constellation preview, Run in Pega) and published Pega templates (copied by
// scripts/sync-runtime.mjs; do not import anything but React here). Colours come from the design's theme (`colors`).
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement, ReactNode } from 'react';

export interface WidgetColors { primary: string; primaryForeground: string; background: string; foreground: string; muted: string; mutedForeground: string; border: string; card: string; success: string; warning: string; destructive: string }
export type WidgetSpec =
  | { kind: 'timer'; label: string; property: string; warnAt: number; alertAt: number }
  | { kind: 'countdown'; label: string; property: string; target: string; warnHours: number }
  | { kind: 'signature'; label: string; property: string }
  | { kind: 'ranking'; label: string; property: string; options: string[]; source?: PickSource }
  | { kind: 'multiselect' | 'checkboxgroup'; label: string; property: string; choices: { label: string; value: string }[]; keyProperty?: string; required?: boolean }
  | { kind: 'richtext'; label: string; property: string; toolbar: 'basic' | 'full'; rows: number; sample: string; required?: boolean }
  | { kind: 'location'; label: string; property: string; sample: string; map: boolean; current: boolean; required?: boolean }
  | { kind: 'userref' | 'reference'; label: string; property: string; display: 'search' | 'dropdown' | 'combobox' | 'table'; choices: PickRow[]; columns: string[]; source?: PickSource; required?: boolean };
/** A record to pick: what is shown, the key saved, and extra table columns. */
export interface PickRow { label: string; value: string; extra?: string[] }
/** Where a picker's records come from in an app on a Pega backend: a list data page and its properties. */
export interface PickSource { dataPage: string; labelProperty: string; keyProperty: string; columns: string[] }

/** The widget's root: draws its CSS variables and styles. Published Pega templates pass their own (styled-components, so
 * nothing is inline under Pega's strict content security policy); elsewhere a plain element with a <style> does it. */
export type WidgetFrame = (props: { vars: Record<string, string>; children: ReactNode }) => ReactElement;

export interface WidgetProps {
  /** The root element (see WidgetFrame); default: a plain element with its own <style>. */
  frame?: WidgetFrame;
  spec: WidgetSpec;
  colors: WidgetColors;
  radius?: number;
  /** The bound property's current value (timer seconds, countdown date, ranking text). */
  value?: unknown;
  /** Writes the bound property (timer on stop, ranking on every move). */
  set?: (next: unknown) => void;
  /** Attaches files to the open case (signature). */
  upload?: (files: File[]) => Promise<void>;
  /** Loads a picker's records from a data page (an app on a Pega backend); without it the design's sample records. */
  loadOptions?: (source: PickSource) => Promise<PickRow[]>;
  /** Translates the widget's own words and its labels (Pega's localization in published templates). Text with "{0}"
   * gets the value put in after translating. */
  t?: (text: string) => string;
}

type Say = (text: string) => string;
const same: Say = text => text;
/** The translator of the widget being drawn (StudioWidget's `t`). */
const SayContext = createContext<Say>(same);
const useSay = () => useContext(SayContext);
/** A translated text with its values put in ("Remove {0}"). */
const fill = (text: string, ...values: unknown[]) => text.replace(/\{(\d)\}/g, (_, index: string) => String(values[Number(index)] ?? ''));

export const STUDIO_WIDGETS_CSS = `
.studio-choices { position: relative; margin: 0; min-width: 0; }
.studio-choice-check { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.studio-choice-check input { appearance: none; -webkit-appearance: none; margin: 0; flex: none; width: 18px; height: 18px; border: 1.5px solid var(--w-border); border-radius: 5px; background: var(--w-bg); display: grid; place-content: center; cursor: pointer; }
.studio-choice-check input::after { content: ''; width: 9px; height: 5px; border: 2px solid var(--w-on-primary); border-top: 0; border-right: 0; transform: translateY(-1px) rotate(-45deg); opacity: 0; }
.studio-choice-check input:checked { background: var(--w-primary); border-color: var(--w-primary); }
.studio-choice-check input:checked::after { opacity: 1; }
.studio-choice-check input:focus-visible { outline: 2px solid var(--w-primary); outline-offset: 2px; }
.studio-choice-check input:disabled { cursor: default; opacity: .6; }
.studio-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 40px; padding: 4px 8px; border: 1px solid var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-bg); }
.studio-chips input { flex: 1; min-width: 120px; border: 0; outline: 0; background: transparent; color: var(--w-fg); font: inherit; font-size: 14px; padding: 4px 0; }
.studio-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px 2px 10px; border-radius: 999px; background: var(--w-muted); font-size: 13px; }
.studio-chips:focus-within { outline: 2px solid var(--w-primary); outline-offset: 2px; }
.studio-chip button { border: 0; background: transparent; color: var(--w-muted-fg); cursor: pointer; font: inherit; min-width: 24px; min-height: 24px; padding: 0 6px; border-radius: 999px; }
.studio-chip button:hover, .studio-chip button:focus-visible { background: var(--w-border); color: var(--w-fg); }
.studio-chip button:focus-visible { outline: 2px solid var(--w-primary); outline-offset: 1px; }
.studio-choice-list { position: absolute; left: 14px; right: 14px; top: calc(100% - 8px); z-index: 20; margin: 0; padding: 4px; list-style: none; max-height: 220px; overflow: auto; border: 1px solid var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-card); box-shadow: 0 8px 24px #0f172a29; }
.studio-choice-list li { padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 14px; }
.studio-choice-list li.active, .studio-choice-list li:hover { background: var(--w-muted); }
.studio-widget { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--w-border); border-radius: var(--w-r); background: var(--w-card); color: var(--w-fg); font: inherit; }
.studio-widget-label { margin: 0; font-size: 13px; font-weight: 600; }
.studio-widget-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.studio-widget-row.spread { justify-content: space-between; }
[data-tone="ok"] { color: var(--w-success); } [data-tone="warn"] { color: var(--w-warning); } [data-tone="late"] { color: var(--w-destructive); }
.studio-widget-bar rect[data-tone="ok"] { fill: var(--w-success); } .studio-widget-bar rect[data-tone="warn"] { fill: var(--w-warning); } .studio-widget-bar rect[data-tone="late"] { fill: var(--w-destructive); }
.studio-scroll-x { overflow-x: auto; } .studio-pick-choose { width: 36px; }
${Array.from({ length: 20 }, (_, index) => `.studio-rich-area[data-rows="${index + 1}"] { min-height: ${(index + 1) * 1.5}em; }`).join('\n')}
.studio-widget-button { padding: 6px 14px; border-radius: calc(var(--w-r) - 4px); border: 1px solid var(--w-primary); background: var(--w-primary); color: var(--w-on-primary); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.studio-widget-button.secondary { background: transparent; border-color: var(--w-border); color: var(--w-fg); font-weight: 500; }
.studio-widget-button:focus-visible, .studio-widget-rank:focus-visible, .studio-widget-pad:focus-visible { outline: 2px solid var(--w-primary); outline-offset: 2px; }
.studio-widget-clock { font-size: 32px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: .02em; }
.studio-widget-note { margin: 0; font-size: 12px; color: var(--w-muted-fg); }
.studio-widget-status { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; padding: 2px 10px; border-radius: 999px; background: var(--w-muted); }
.studio-widget-dot { width: 8px; height: 8px; border-radius: 999px; background: currentColor; }
.studio-widget-bar { display: block; width: 100%; height: 6px; border-radius: 999px; background: var(--w-muted); overflow: hidden; }
.studio-widget-pad { width: 100%; height: 160px; border: 1px dashed var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-bg); touch-action: none; cursor: crosshair; }
.studio-widget-ranks { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.studio-widget-rank { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-bg); cursor: grab; user-select: none; }
.studio-widget-rank[aria-grabbed=true] { border-color: var(--w-primary); box-shadow: 0 0 0 2px var(--w-primary); }
.studio-widget-rank b { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 999px; background: var(--w-muted); font-size: 12px; }
.studio-widget-rank span { flex: 1; font-size: 14px; }
.studio-widget-move { border: 0; background: none; color: var(--w-muted-fg); cursor: pointer; padding: 2px 6px; font: inherit; }
.studio-field-box { width: 100%; min-height: 40px; box-sizing: border-box; padding: 8px 12px; border: 1px solid var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-bg); color: var(--w-fg); font: inherit; font-size: 14px; }
.studio-field-box:focus-visible, .studio-rich-area:focus-visible { outline: 2px solid var(--w-primary); outline-offset: 1px; }
.studio-rich { border: 1px solid var(--w-border); border-radius: calc(var(--w-r) - 4px); background: var(--w-bg); overflow: hidden; }
.studio-rich-tools { display: flex; flex-wrap: wrap; gap: 2px; padding: 4px; border-bottom: 1px solid var(--w-border); background: var(--w-muted); }
.studio-rich-tools button { min-width: 30px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: var(--w-fg); font: inherit; font-size: 13px; cursor: pointer; }
.studio-rich-tools button:hover, .studio-rich-tools button:focus-visible { background: var(--w-border); }
.studio-rich-area { padding: 10px 12px; font-size: 14px; line-height: 1.5; overflow-y: auto; }
.studio-rich-area p, .studio-rich-area ul, .studio-rich-area ol, .studio-rich-area h3 { margin: 0 0 6px; }
.studio-rich-area a { color: var(--w-primary); }
.studio-pick-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.studio-pick-table th, .studio-pick-table td { padding: 8px 10px; border-bottom: 1px solid var(--w-border); text-align: left; }
.studio-pick-table th { font-size: 12px; font-weight: 600; color: var(--w-muted-fg); }
.studio-pick-table tr[aria-selected=true] td { background: var(--w-muted); }
.studio-person { display: flex; align-items: center; gap: 8px; }
.studio-person b { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 999px; background: var(--w-muted); font-size: 11px; }
.studio-widget-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.studio-widget-link { color: var(--w-primary); font-size: 13px; background: none; border: 0; padding: 0; cursor: pointer; font: inherit; text-decoration: underline; }
`;
function PlainWidgetFrame({ vars, children }: { vars: Record<string, string>; children: ReactNode }) {
  return <div style={vars as CSSProperties}><style>{STUDIO_WIDGETS_CSS}</style>{children}</div>;
}

/** Rich text kept to a safe subset: paragraphs, line breaks, bold, italic, underline, lists, small headings and https
 * links. Everything else is unwrapped to its text (scripts, styles, event handlers and other addresses never pass). */
const RICH_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H3', 'A', 'DIV']);
export function sanitizeRich(html: string): string {
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]*>/g, '');
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const clean = (node: Node): string => {
    if (node.nodeType === 3) return (node.textContent ?? '').replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);
    if (node.nodeType !== 1) return '';
    const element = node as Element;
    const inner = Array.from(element.childNodes).map(clean).join('');
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE', 'NOSCRIPT'].includes(element.tagName)) return '';
    if (!RICH_TAGS.has(element.tagName)) return inner;
    const tag = element.tagName === 'DIV' ? 'p' : element.tagName.toLowerCase();
    if (tag === 'br') return '<br>';
    if (tag === 'a') { const href = element.getAttribute('href') ?? ''; return /^https:\/\/[^\s"'<>]+$/i.test(href) ? `<a href="${href.replace(/&/g, '&amp;')}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner; }
    return `<${tag}>${inner}</${tag}>`;
  };
  return Array.from(doc.body.childNodes).map(clean).join('').slice(0, 20000);
}
const textToRich = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean).map(line => `<p>${line.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!)}</p>`).join('');

const two = (value: number) => String(value).padStart(2, '0');
export const clock = (seconds: number) => { const s = Math.max(0, Math.floor(seconds)); const h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };

/** Handling timer: start, hold, resume, stop. The elapsed seconds are written on stop (and on hold). */
/** A timer's colour: alert after alertAt minutes, warning after warnAt, else fine. */
/** Tones are named states (data-tone), coloured by the stylesheet from the design's colours (no inline styles). */
type Tone = 'ok' | 'warn' | 'late';
function timerTone(spec: Extract<WidgetSpec, { kind: 'timer' }>, minutes: number): Tone {
  if (spec.alertAt > 0 && minutes >= spec.alertAt) return 'late';
  return spec.warnAt > 0 && minutes >= spec.warnAt ? 'warn' : 'ok';
}
function timerState(stopped: boolean, running: boolean, elapsed: number, say: Say): string {
  if (stopped) return say('Stopped');
  if (running) return say('Running');
  return elapsed > 0 ? say('On hold') : say('Ready');
}
function dueTone(late: boolean, warn: boolean): Tone {
  if (late) return 'late';
  return warn ? 'warn' : 'ok';
}
function dueText(late: boolean, warn: boolean, say: Say): string {
  if (late) return say('Past due');
  return warn ? say('Due soon') : say('On track');
}
function Timer({ spec, value, set }: { spec: Extract<WidgetSpec, { kind: 'timer' }>; value?: unknown; set?: (next: unknown) => void }) {
  const say = useSay();
  const initial = Number(value) || 0;
  const [base, setBase] = useState(initial);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [stopped, setStopped] = useState(false);
  useEffect(() => { if (since === null) return; const timer = window.setInterval(() => setNow(Date.now()), 250); return () => window.clearInterval(timer); }, [since]);
  const elapsed = base + (since === null ? 0 : (now - since) / 1000);
  const minutes = elapsed / 60;
  const tone = timerTone(spec, minutes);
  const state = timerState(stopped, since !== null, elapsed, say);
  const save = (seconds: number) => set?.(Math.round(seconds));
  return <div className="studio-widget" role="group" aria-label={spec.label}>
    <div className="studio-widget-row spread">
      <p className="studio-widget-label">{spec.label}</p>
      <span className="studio-widget-status" data-tone={tone}><span className="studio-widget-dot" />{state}</span>
    </div>
    <div className="studio-widget-clock" data-tone={since !== null ? tone : undefined} role="timer" aria-live="off">{clock(elapsed)}</div>
    <div className="studio-widget-row">
      {since === null && !stopped && <button type="button" className="studio-widget-button" onClick={() => { setNow(Date.now()); setSince(Date.now()); }}>{elapsed > 0 ? say('Resume') : say('Start')}</button>}
      {since !== null && <button type="button" className="studio-widget-button secondary" onClick={() => { const total = elapsed; setBase(total); setSince(null); save(total); }}>{say('Hold')}</button>}
      {!stopped && elapsed > 0 && <button type="button" className="studio-widget-button secondary" onClick={() => { const total = elapsed; setBase(total); setSince(null); setStopped(true); save(total); }}>{say('Stop')}</button>}
      {stopped && <button type="button" className="studio-widget-button secondary" onClick={() => { setBase(0); setStopped(false); save(0); }}>{say('Reset')}</button>}
    </div>
    {(spec.warnAt > 0 || spec.alertAt > 0) && <p className="studio-widget-note">{[spec.warnAt > 0 ? fill(say('Amber after {0} min'), spec.warnAt) : '', spec.alertAt > 0 ? fill(say('red after {0} min'), spec.alertAt) : ''].filter(Boolean).join(', ')}{set ? `. ${say('The time is saved when you hold or stop.')}` : '.'}</p>}
  </div>;
}

/** SLA countdown to a goal or deadline: a date-time (the bound property, else the configured one), or "+2h" from now. */
function Countdown({ spec, value }: { spec: Extract<WidgetSpec, { kind: 'countdown' }>; value?: unknown }) {
  const say = useSay();
  const [start] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const source = String(value || spec.target || '+2h');
  const relative = /^\+(\d+(?:\.\d+)?)([mhd])$/.exec(source);
  const target = relative ? start + Number(relative[1]) * { m: 60e3, h: 3600e3, d: 86400e3 }[relative[2] as 'm' | 'h' | 'd'] : new Date(source).getTime();
  if (!Number.isFinite(target)) return <div className="studio-widget"><p className="studio-widget-label">{spec.label}</p><p className="studio-widget-note">{say('No goal date yet.')}</p></div>;
  const left = (target - now) / 1000;
  const late = left < 0;
  const warn = !late && left < spec.warnHours * 3600;
  const tone = dueTone(late, warn);
  const total = Math.max(1, (target - start) / 1000);
  return <div className="studio-widget" role="group" aria-label={spec.label}>
    <div className="studio-widget-row spread">
      <p className="studio-widget-label">{spec.label}</p>
      <span className="studio-widget-status" data-tone={tone}><span className="studio-widget-dot" />{dueText(late, warn, say)}</span>
    </div>
    <div className="studio-widget-clock" data-tone={tone} role="timer" aria-live="off">{late ? '−' : ''}{left >= 86400 || left <= -86400 ? `${Math.floor(Math.abs(left) / 86400)}d ` : ''}{clock(Math.abs(left) % 86400)}</div>
    <svg className="studio-widget-bar" aria-hidden="true" viewBox="0 0 100 6" preserveAspectRatio="none"><rect data-tone={tone} width={late ? 100 : Math.min(100, Math.max(0, 100 - left / total * 100))} height="6" /></svg>
    <p className="studio-widget-note">{fill(say('Due {0}'), new Date(target).toLocaleString())}</p>
  </div>;
}

/** Signature pad: draw with a mouse, pen or finger; "Attach" adds it to the case as a PNG. */
function Signature({ spec, upload }: { spec: Extract<WidgetSpec, { kind: 'signature' }>; upload?: (files: File[]) => Promise<void> }) {
  const say = useSay();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);
  const [status, setStatus] = useState('');
  const point = (event: PointerEvent<HTMLCanvasElement>) => { const box = event.currentTarget.getBoundingClientRect(); return [(event.clientX - box.left) * (event.currentTarget.width / box.width), (event.clientY - box.top) * (event.currentTarget.height / box.height)]; };
  const context = () => { const ctx = canvas.current?.getContext('2d'); if (ctx) { ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = getComputedStyle(canvas.current!).color || '#111'; } return ctx; };
  const clear = () => { const c = canvas.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height); setSigned(false); setStatus(''); };
  return <div className="studio-widget" role="group" aria-label={spec.label}>
    <p className="studio-widget-label">{spec.label}</p>
    <canvas ref={canvas} width={640} height={200} className="studio-widget-pad" aria-label={say('Signature area: draw your signature')} tabIndex={0}
      onPointerDown={event => { const ctx = context(); if (!ctx) return; event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; const [x, y] = point(event); ctx.beginPath(); ctx.moveTo(x, y); }}
      onPointerMove={event => { if (!drawing.current) return; const ctx = context(); if (!ctx) return; const [x, y] = point(event); ctx.lineTo(x, y); ctx.stroke(); setSigned(true); }}
      onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
    <div className="studio-widget-row">
      <button type="button" className="studio-widget-button secondary" onClick={clear}>{say('Clear')}</button>
      <button type="button" className="studio-widget-button" onClick={async () => {
        if (!signed) { setStatus(say('Sign in the box first.')); return; }
        if (!upload) { setStatus(say('Signed. In an app on a Pega backend the signature is attached to the case.')); return; }
        setStatus(say('Attaching…'));
        const blob = await new Promise<Blob | null>(resolve => canvas.current?.toBlob(resolve, 'image/png'));
        if (!blob) { setStatus(say('The signature could not be saved.')); return; }
        try { await upload([new File([blob], 'signature.png', { type: 'image/png' })]); setStatus(say('Signature attached to the case.')); }
        catch (reason) { setStatus(reason instanceof Error ? reason.message : String(reason)); }
      }}>{say('Attach signature')}</button>
    </div>
    {status && <p className="studio-widget-note" role="status">{status}</p>}
  </div>;
}

/** Drag (or arrow keys) to put options in order; the order is written as one line per option. */
/** One selected item's key: a key, or a reference's key property (the part's "Record key property", pyGUID unless
 *  set; Pega's own list field keeps it as selectionKey), else its first value. */
function referenceKey(item: unknown, keyProperty = 'pyGUID'): string {
  if (typeof item === 'string') return item;
  if (!item || typeof item !== 'object') return String(item);
  const record = item as Record<string, unknown>;
  return String(record[keyProperty] ?? Object.values(record)[0] ?? '');
}
/** The selected keys: a list of keys, or Pega's list of references ({ <key>: … }). */
export function selectedKeys(value: unknown, keyProperty = 'pyGUID'): string[] {
  if (!Array.isArray(value)) return typeof value === 'string' && value ? value.split(',').map(item => item.trim()).filter(Boolean) : [];
  return value.map(item => referenceKey(item, keyProperty)).filter(Boolean);
}

/** Several choices: a searchable combobox with removable chips (multiselect) or a checkbox group. The value is the list
 * of selected keys, in the order of the choices. */
function Choices({ spec, value, set }: { spec: Extract<WidgetSpec, { kind: 'multiselect' | 'checkboxgroup' }>; value?: unknown; set?: (next: unknown) => void }) {
  const say = useSay();
  const [own, setOwn] = useState<string[]>(() => selectedKeys(value));
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useMemo(() => `studio-choices-${Math.random().toString(36).slice(2, 8)}`, []);
  useEffect(() => { if (value !== undefined) setOwn(selectedKeys(value, spec.keyProperty)); }, [value]);
  const chosen = new Set(own);
  const change = (key: string, on: boolean) => {
    // Keys already saved that are not among the design's choices (records chosen elsewhere) are kept, never dropped:
    // the list is written back whole, so leaving them out would delete them from the case.
    const offered = new Set(spec.choices.map(choice => choice.value));
    const next = [...own.filter(item => !offered.has(item)), ...spec.choices.map(choice => choice.value).filter(item => item === key ? on : chosen.has(item))];
    setOwn(next);
    set?.(next);
  };
  if (spec.kind === 'checkboxgroup') return <fieldset className="studio-widget studio-choices">
    <legend className="studio-widget-label">{spec.label}{spec.required ? <><span aria-hidden="true"> *</span><span className="studio-widget-sr"> (required)</span></> : null}</legend>
    {spec.choices.map(choice => <label key={choice.value} className="studio-choice-check">
      <input type="checkbox" checked={chosen.has(choice.value)} disabled={!set} onChange={event => change(choice.value, event.target.checked)} />{choice.label}
    </label>)}
  </fieldset>;
  const matches = spec.choices.filter(choice => !chosen.has(choice.value) && choice.label.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = (key: string) => { change(key, true); setQuery(''); setActive(0); };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive(index => Math.min(index + 1, Math.max(matches.length - 1, 0))); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
    else if (event.key === 'Enter' && open && matches[active]) { event.preventDefault(); event.stopPropagation(); pick(matches[active].value); }
    else if (event.key === 'Escape') setOpen(false);
    else if (event.key === 'Backspace' && !query && own.length) change(own[own.length - 1], false);
  };
  return <div className="studio-widget studio-choices">
    <label className="studio-widget-label" htmlFor={id}>{spec.label}{spec.required ? <span aria-hidden="true"> *</span> : null}</label>
    <div className="studio-chips">
      {spec.choices.filter(choice => chosen.has(choice.value)).map(choice => <span key={choice.value} className="studio-chip">{choice.label}
        {set && <button type="button" aria-label={fill(say('Remove {0}'), choice.label)} onClick={() => change(choice.value, false)}>×</button>}</span>)}
      <input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" disabled={!set} value={query} aria-required={spec.required || undefined} placeholder={own.length ? '' : say('Search and choose')}
        onChange={event => { setQuery(event.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={keyDown} />
    </div>
    {open && set && matches.length > 0 && <ul id={`${id}-list`} role="listbox" className="studio-choice-list">
      {matches.map((choice, index) => <li key={choice.value} role="option" aria-selected={index === active} className={index === active ? 'active' : ''}
        onMouseDown={event => { event.preventDefault(); pick(choice.value); }}>{choice.label}</li>)}
    </ul>}
  </div>;
}

/** Puts sanitised rich text into an element as nodes (parsed, then adopted), never through innerHTML. */
function fillRich(element: HTMLElement, html: string) {
  if (typeof DOMParser === 'undefined') { element.textContent = html.replace(/<[^>]*>/g, ''); return; }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  element.replaceChildren(...Array.from(parsed.body.childNodes).map(node => element.ownerDocument.importNode(node, true)));
}

/** Rich text: a toolbar over an editable area; the value is sanitised HTML (sanitizeRich). */
function RichText({ spec, value, set }: { spec: Extract<WidgetSpec, { kind: 'richtext' }>; value?: unknown; set?: (next: unknown) => void }) {
  const say = useSay();
  const area = useRef<HTMLDivElement | null>(null);
  const id = useMemo(() => `studio-rich-${Math.random().toString(36).slice(2, 8)}`, []);
  // The case's value, even when empty (an app on a Pega backend reads '' for an empty property); the design's sample
  // only without a value at all (the prototype). Live RC-15001: an empty pyDescription showed the sample as its text.
  const initial = typeof value === 'string' ? sanitizeRich(value) : textToRich(spec.sample);
  // The area's content is built from the sanitised markup with the DOM (never raw HTML); it follows the value.
  useEffect(() => { if (area.current && document.activeElement !== area.current) fillRich(area.current, initial); }, [value]); // initial follows value
  const save = () => { if (area.current) set?.(sanitizeRich(area.current.innerHTML)); };
  const run = (command: string, argument?: string) => { area.current?.focus(); document.execCommand(command, false, argument); save(); };
  const tools: [string, string, () => void][] = [
    ['B', say('Bold'), () => run('bold')], ['I', say('Italic'), () => run('italic')],
    ...(spec.toolbar === 'full' ? [['U', say('Underline'), () => run('underline')], ['H', say('Heading'), () => run('formatBlock', 'h3')]] as [string, string, () => void][] : []),
    ['•', say('Bulleted list'), () => run('insertUnorderedList')], ['1.', say('Numbered list'), () => run('insertOrderedList')],
    ...(spec.toolbar === 'full' ? [[say('Link'), say('Link'), () => { const href = window.prompt(say('Link address (https://…)')) ?? ''; if (/^https:\/\/\S+$/i.test(href)) run('createLink', href); }]] as [string, string, () => void][] : []),
  ];
  return <div className="studio-widget">
    <p className="studio-widget-label" id={id}>{spec.label}{spec.required ? <span aria-hidden="true"> *</span> : null}</p>
    <div className="studio-rich">
      {set && <div className="studio-rich-tools" role="toolbar" aria-label={fill(say('Formatting for {0}'), spec.label)}>{tools.map(([mark, label, act]) => <button key={label} type="button" aria-label={label} title={label} onMouseDown={event => event.preventDefault()} onClick={act}>{mark}</button>)}</div>}
      <div ref={area} className="studio-rich-area" role="textbox" aria-multiline="true" aria-labelledby={id} aria-required={spec.required || undefined} contentEditable={!!set} suppressContentEditableWarning
        data-rows={Math.max(1, Math.min(20, Math.round(spec.rows)))} onBlur={save} onInput={() => { if (area.current && area.current.innerHTML.length > 20000) save(); }}
        />
    </div>
  </div>;
}

/** Location: an address or place, "Use my location" (latitude, longitude) and a link to the place on a map. */
function Location({ spec, value, set }: { spec: Extract<WidgetSpec, { kind: 'location' }>; value?: unknown; set?: (next: unknown) => void }) {
  const say = useSay();
  const [own, setOwn] = useState(typeof value === 'string' ? value : spec.sample);
  const [status, setStatus] = useState('');
  const id = useMemo(() => `studio-location-${Math.random().toString(36).slice(2, 8)}`, []);
  useEffect(() => { if (typeof value === 'string') setOwn(value); }, [value]);
  const change = (next: string) => { setOwn(next); set?.(next); };
  return <div className="studio-widget">
    <label className="studio-widget-label" htmlFor={id}>{spec.label}{spec.required ? <span aria-hidden="true"> *</span> : null}</label>
    <input id={id} className="studio-field-box" value={own} disabled={!set} autoComplete="street-address" aria-required={spec.required || undefined} onChange={event => change(event.target.value)} />
    {(spec.current || spec.map) && <div className="studio-widget-row">
      {spec.current && set && <button type="button" className="studio-widget-link" onClick={() => {
        if (!navigator.geolocation) { setStatus(say('This browser cannot share its location.')); return; }
        setStatus(say('Finding your location…'));
        navigator.geolocation.getCurrentPosition(position => { change(`${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`); setStatus(''); }, () => setStatus(say('The location was not shared.')));
      }}>{say('Use my location')}</button>}
      {spec.map && own.trim() && <a className="studio-widget-link" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(own.trim())}`} target="_blank" rel="noopener noreferrer">{say('Show on map')}</a>}
    </div>}
    {status && <p className="studio-widget-note" role="status">{status}</p>}
  </div>;
}

/** Choices read from a data page load again when Pega's server announces that the data page changed: the documented
 *  DataPageUtils.subscribeToDataPageUpdates(subscriptionId, callback, dataPageName, parameters) and
 *  unsubscribeToDataPageUpdates with the same id, page and parameters (Pega's PCore API "Invalidating cached data
 *  pages": the server calls pxC11NPublishDatapageUpdate; the same listening as StudioData's lists). Outside Pega (an
 *  exported app) there is no PCore and nothing to listen to. */
/** The parameters of the data page instance the choices read, as subscribeToDataPageUpdates needs them (JSON text of an
 *  object), or null when they depend on the case ("@P .Prop": resolved only when loading) and cannot be named here; then
 *  the choices reload on their other triggers only. The runner sends them as the design's JSON text. */
export function pushParameters(parameters: unknown): string | null {
  if (parameters === undefined || parameters === null || parameters === '') return '{}';
  let value: unknown = parameters;
  if (typeof parameters === 'string') { try { value = JSON.parse(parameters); } catch { return null; } }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (Object.values(value as Record<string, unknown>).some(item => typeof item === 'string' && /^@/.test(item.trim()))) return null;
  return JSON.stringify(value);
}
export function usePushTick(source: PickSource | undefined): number {
  const [tick, setTick] = useState(0);
  const page = source?.dataPage.trim() ?? '';
  const shape = pushParameters((source as { parameters?: unknown } | undefined)?.parameters);
  useEffect(() => {
    const utils = (window as unknown as { PCore?: any }).PCore?.getDataPageUtils?.();
    if (!page || shape === null || !utils?.subscribeToDataPageUpdates) return undefined;
    const parameters = JSON.parse(shape) as Record<string, unknown>;
    const id = `studio-choices-push-${Math.random().toString(36).slice(2)}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => setTick(value => value + 1), 400); };
    let subscribed = false;
    try { subscribed = utils.subscribeToDataPageUpdates(id, later, page, parameters) === true; } catch { /* no messaging service */ }
    return () => { clearTimeout(timer); if (subscribed) { try { utils.unsubscribeToDataPageUpdates?.(id, page, parameters); } catch { /* gone */ } } };
  }, [page, shape]);
  return tick;
}

/** One record or person: a drop-down, a searchable combobox or a table with one choice (Pega's Data reference and User
 * reference). The value is the record's key; records come from loadOptions (a data page) or the design's samples. */
function Picker({ spec, value, set, loadOptions }: { spec: Extract<WidgetSpec, { kind: 'userref' | 'reference' }>; value?: unknown; set?: (next: unknown) => void; loadOptions?: (source: PickSource) => Promise<PickRow[]> }) {
  const say = useSay();
  const [rows, setRows] = useState<PickRow[]>(spec.choices);
  const [note, setNote] = useState('');
  const [own, setOwn] = useState(typeof value === 'string' ? value : '');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useMemo(() => `studio-pick-${Math.random().toString(36).slice(2, 8)}`, []);
  useEffect(() => { if (typeof value === 'string') setOwn(value); }, [value]);
  const pushed = usePushTick(spec.source);
  // A reload after Pega's push keeps the records shown until the new ones arrive (no "Loading…", no empty list).
  const shown = useRef<{ spec: unknown; loadOptions: unknown } | null>(null);
  useEffect(() => {
    if (!spec.source?.dataPage || !loadOptions) { setRows(spec.choices); return; }
    let live = true;
    const pushOnly = shown.current?.spec === spec && shown.current?.loadOptions === loadOptions;
    shown.current = { spec, loadOptions };
    if (!pushOnly) setNote(say('Loading…'));
    loadOptions(spec.source).then(loaded => { if (live) { setRows(loaded); setNote(loaded.length ? '' : say('No records.')); } }).catch(reason => { if (live) setNote(reason instanceof Error ? reason.message : String(reason)); });
    return () => { live = false; };
  }, [spec, loadOptions, pushed]);
  const choose = (key: string) => { setOwn(key); set?.(key); setQuery(''); setOpen(false); };
  const current = rows.find(row => row.value === own);
  const initials = (name: string) => name.split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2).toUpperCase();
  const label = <label className="studio-widget-label" htmlFor={id}>{spec.label}{spec.required ? <span aria-hidden="true"> *</span> : null}</label>;
  if (spec.display === 'dropdown') return <div className="studio-widget">{label}
    <select id={id} className="studio-field-box" value={own} disabled={!set} onChange={event => choose(event.target.value)} aria-required={spec.required || undefined}>
      <option value="">{spec.kind === 'userref' ? say('Select a person') : say('Select…')}</option>
      {rows.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}
    </select>{note && <p className="studio-widget-note" role="status">{note}</p>}</div>;
  if (spec.display === 'table') return <div className="studio-widget"><p className="studio-widget-label" id={id}>{spec.label}{spec.required ? <><span aria-hidden="true"> *</span><span className="studio-widget-sr"> (required)</span></> : null}</p>
    <div className="studio-scroll-x"><table className="studio-pick-table" aria-labelledby={id}><thead><tr><th className="studio-pick-choose"><span className="studio-widget-sr">{say('Choose')}</span></th><th>{say('Name')}</th>{spec.columns.map(column => <th key={column}>{column.replace(/^.*\./, '')}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.value} aria-selected={row.value === own}><td><input type="radio" name={id} checked={row.value === own} disabled={!set} aria-label={fill(say('Choose {0}'), row.label)} onChange={() => choose(row.value)} /></td><td>{row.label}</td>{spec.columns.map((column, index) => <td key={column}>{row.extra?.[index] ?? ''}</td>)}</tr>)}</tbody></table></div>
    {note && <p className="studio-widget-note" role="status">{note}</p>}</div>;
  const matches = rows.filter(row => row.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);
  return <div className="studio-widget studio-choices">{label}
    <input id={id} className="studio-field-box" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" disabled={!set} aria-required={spec.required || undefined}
      value={open ? query : current?.label ?? ''} placeholder={spec.kind === 'userref' ? say('Search people') : say('Search')}
      onChange={event => { setQuery(event.target.value); setOpen(true); setActive(0); }} onFocus={() => { setQuery(''); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 120)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive(index => Math.min(index + 1, Math.max(matches.length - 1, 0))); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
        else if (event.key === 'Enter' && open && matches[active]) { event.preventDefault(); event.stopPropagation(); choose(matches[active].value); }
        else if (event.key === 'Escape') setOpen(false);
      }} />
    {open && set && matches.length > 0 && <ul id={`${id}-list`} role="listbox" className="studio-choice-list">
      {matches.map((row, index) => <li key={row.value} role="option" aria-selected={index === active} className={index === active ? 'active' : ''} onMouseDown={event => { event.preventDefault(); choose(row.value); }}>
        {spec.kind === 'userref' ? <span className="studio-person"><b aria-hidden="true">{initials(row.label)}</b>{row.label}</span> : row.label}</li>)}
    </ul>}
    {note && <p className="studio-widget-note" role="status">{note}</p>}
  </div>;
}

/** A ranking's items: from its data page (loadOptions: each record's label) when it has one and the host can read data
 *  pages, else the design's lines. note: loading, Pega's problem, or that the data page is empty. */
function useRankItems(spec: Extract<WidgetSpec, { kind: 'ranking' }>, loadOptions?: (source: PickSource) => Promise<PickRow[]>): { options: string[]; note: string } {
  const say = useSay();
  const [loaded, setLoaded] = useState<{ key: string; options: string[]; note: string } | null>(null);
  const pushed = usePushTick(spec.source);
  const key = spec.source?.dataPage && loadOptions ? JSON.stringify(spec.source) : '';
  // The latest loader, so a host passing a new function on every render does not load again (only a new source does).
  const loader = useRef(loadOptions);
  loader.current = loadOptions;
  useEffect(() => {
    if (!key || !spec.source || !loader.current) return undefined;
    let live = true;
    loader.current(spec.source).then(rows => {
      if (!live) return;
      const labels = [...new Set(rows.map(row => row.label.trim()).filter(Boolean))].slice(0, 100);
      setLoaded({ key, options: labels, note: labels.length ? '' : say('No records.') });
    }, (reason: unknown) => { if (live) setLoaded({ key, options: [], note: reason instanceof Error ? reason.message : String(reason) }); });
    return () => { live = false; };
    // pushed: Pega said the data page changed; the items shown stay until the new ones arrive (same key).
  }, [key, pushed]);
  if (!key) return { options: spec.options, note: '' };
  if (!loaded || loaded.key !== key) return { options: [], note: say('Loading…') };
  return { options: loaded.options, note: loaded.note };
}

function Ranking({ spec, value, set, loadOptions }: { spec: Extract<WidgetSpec, { kind: 'ranking' }>; value?: unknown; set?: (next: unknown) => void; loadOptions?: (source: PickSource) => Promise<PickRow[]> }) {
  const say = useSay();
  const { options, note } = useRankItems(spec, loadOptions);
  const saved = typeof value === 'string' ? value.split('\n').map(line => line.trim()).filter(line => options.includes(line)) : [];
  // The saved order until someone moves an item; items the data page no longer has drop out, new ones go last.
  const [moved, setMoved] = useState<string[] | null>(null);
  const kept = (moved ?? saved).filter(option => options.includes(option));
  const order = [...kept, ...options.filter(option => !kept.includes(option))];
  const [dragging, setDragging] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order]; const [item] = next.splice(from, 1); next.splice(to, 0, item);
    setMoved(next); set?.(next.join('\n'));
  };
  const key = (event: KeyboardEvent<HTMLLIElement>, index: number) => {
    if (event.key === 'ArrowUp') { event.preventDefault(); move(index, index - 1); }
    if (event.key === 'ArrowDown') { event.preventDefault(); move(index, index + 1); }
  };
  return <div className="studio-widget" role="group" aria-label={spec.label}>
    <p className="studio-widget-label">{spec.label}</p>
    <ol className="studio-widget-ranks">
      {order.map((option, index) => <li key={option} className="studio-widget-rank" tabIndex={0} draggable aria-grabbed={dragging === index} aria-label={`${index + 1}. ${option}. ${say('Arrow up or down to move.')}`}
        onDragStart={() => setDragging(index)} onDragEnd={() => setDragging(null)} onDragOver={event => event.preventDefault()} onDrop={() => { if (dragging !== null) move(dragging, index); setDragging(null); }} onKeyDown={event => key(event, index)}>
        <b>{index + 1}</b><span>{option}</span>
        <button type="button" className="studio-widget-move" aria-label={fill(say('Move {0} up'), option)} onClick={() => move(index, index - 1)}>↑</button>
        <button type="button" className="studio-widget-move" aria-label={fill(say('Move {0} down'), option)} onClick={() => move(index, index + 1)}>↓</button>
      </li>)}
    </ol>
    {note ? <p className="studio-widget-note" role="status">{note}</p> : <p className="studio-widget-note">{say('Drag, or use the arrows or the arrow keys.')}</p>}
  </div>;
}

function widgetBody({ spec, value, set, upload, loadOptions }: WidgetProps): ReactNode {
  switch (spec.kind) {
    case 'timer': return <Timer spec={spec} value={value} set={set} />;
    case 'countdown': return <Countdown spec={spec} value={value} />;
    case 'signature': return <Signature spec={spec} upload={upload} />;
    case 'multiselect': case 'checkboxgroup': return <Choices spec={spec} value={value} set={set} />;
    case 'richtext': return <RichText spec={spec} value={value} set={set} />;
    case 'location': return <Location spec={spec} value={value} set={set} />;
    case 'userref': case 'reference': return <Picker spec={spec} value={value} set={set} loadOptions={loadOptions} />;
    case 'ranking': return <Ranking spec={spec} value={value} set={set} loadOptions={loadOptions} />;
    default: return null;
  }
}
export function StudioWidget({ spec, colors, radius = 12, value, set, upload, loadOptions, t, frame: Frame = PlainWidgetFrame }: WidgetProps) {
  const say = useMemo<Say>(() => t ?? same, [t]);
  // Labels are designed text: translated like the rest (the spec keeps the design's words).
  const shown = useMemo(() => ('label' in spec && typeof spec.label === 'string' ? { ...spec, label: say(spec.label) } : spec) as WidgetSpec, [spec, say]);
  const style = useMemo(() => ({
    '--w-primary': colors.primary, '--w-on-primary': colors.primaryForeground, '--w-bg': colors.background, '--w-fg': colors.foreground,
    '--w-muted': colors.muted, '--w-muted-fg': colors.mutedForeground, '--w-border': colors.border, '--w-card': colors.card,
    '--w-success': colors.success, '--w-warning': colors.warning, '--w-destructive': colors.destructive,
    '--w-r': `${Math.max(0, Math.min(radius + 2, 24))}px`, color: colors.foreground,
  }), [colors, radius]);
  return <SayContext.Provider value={say}><Frame vars={style}>
    {widgetBody({ spec: shown, colors, radius, value, set, upload, loadOptions })}
  </Frame></SayContext.Provider>;
}
