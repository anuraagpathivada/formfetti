// A form as a conversation: the fields of a Conversation component asked one at a time as chat bubbles. Shared by the
// studio's Preview, exported apps, Run in Pega and published Pega templates (copied by scripts/sync-runtime.mjs; do not
// import anything but React here). It is a layout, not a chatbot: questions are the fields, answers are their values.
// Pega's form rules apply (design.pega.com): every question labelled, no placeholders, the Next button is never
// disabled (an empty required answer shows its error on the field), one to five choices as buttons, more as a searchable
// list, optional questions can be skipped. Colours come from the design's theme (`colors`), never from this file.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';

/** A question: one field of the form. */
export interface ChatField {
  id: string;
  /** Pega property name without the dot; the answer is stored under it. */
  property: string;
  label: string;
  type: 'text' | 'long' | 'choice' | 'yesno' | 'date' | 'number' | 'rating' | 'file';
  required: boolean;
  /** Choices (type choice): the labels shown. */
  options: string[];
  /** The value saved for each choice (a "Label|value" line saves only the value); without it the label is saved. */
  values?: string[];
  /** "Hide what is typed": dots in the input (with a Show button), the bubble and the summary. */
  hidden?: boolean;
  /** Short help shown under the question. */
  helper?: string;
  min?: number;
  max?: number;
  /** Text: email, phone or URL (keyboard and a format check); date: date-time or time of day. */
  format?: 'email' | 'phone' | 'url' | 'datetime' | 'time';
}

/** Theme colours the conversation is drawn with (hex), from the design's theme. */
export interface ChatColors { primary: string; primaryForeground: string; background: string; foreground: string; muted: string; mutedForeground: string; border: string; card: string; destructive: string }

/** The conversation's root: draws its CSS variables and styles. Published Pega templates pass their own (styled-components,
 * so nothing is inline under Pega's strict content security policy); elsewhere a plain element with a <style> does it. */
export type ChatFrame = (props: { className: string; vars: Record<string, string>; children: ReactNode }) => ReactElement;

export interface ChatProps {
  /** The root element (see ChatFrame); default: a plain element with its own <style>. */
  frame?: ChatFrame;
  fields: ChatField[];
  values: Record<string, unknown>;
  set: (property: string, value: unknown) => void;
  colors: ChatColors;
  /** The assistant's opening message. */
  intro?: string;
  /** Name shown on the assistant's bubbles. */
  assistant?: string;
  /** Show a summary with every answer at the end. */
  summary?: boolean;
  /** Show the assistant's initial beside its bubbles. */
  avatar?: boolean;
  radius?: number;
  /** Shown after the last answer (e.g. where the submit button is). */
  done?: string;
  /** Attaches files to the open case (attachment questions); without it the chosen files are only listed. Gets the question
   * too: one bound to an attachment field of the step fills that field (fillAttachmentField) instead of only the case. */
  upload?: (files: File[], field?: ChatField) => Promise<void>;
  /** Translates the conversation's own words and the questions (Pega's localization in published templates). Text with
   * "{0}" gets the value put in after translating, so one translation covers every number. */
  t?: (text: string) => string;
  /** A question's rules as they hold now: a hidden question is not asked (and asked again when it shows), a required one
   * cannot be skipped, a read-only one shows its value without being asked. Default: as designed. */
  ruleOf?: (field: ChatField) => ChatRule;
  /** A question's value check beyond the conversation's own (the design's length, pattern, range…): the problem, or ''.
   * Only for an answer that is there (an empty one is the conversation's own required check). */
  check?: (field: ChatField, answer: unknown, label: string) => string;
}
/** A question's rules now (see ChatProps.ruleOf). */
export interface ChatRule { visible: boolean; required: boolean; readOnly: boolean }

const filled = (value: unknown) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length);
type Say = (text: string) => string;
const same: Say = text => text;
/** A translated text with its values put in ("{0} of {1}"). */
const fill = (text: string, ...values: unknown[]) => text.replace(/\{(\d)\}/g, (_, index: string) => String(values[Number(index)] ?? ''));
/** The label of a choice's saved value (the value itself when it is not one of the choices). */
function choiceLabel(field: ChatField, value: unknown): string {
  const at = field.values ? field.values.indexOf(String(value)) : -1;
  if (at < 0) return String(value);
  return field.options[at] ?? String(value);
}
/** The choices as [label, saved value]. */
const choicesOf = (field: ChatField): Array<[string, string]> => field.options.map((label, index) => [label, field.values?.[index] ?? label]);
export function chatAnswer(field: ChatField, value: unknown, say: Say = same): string {
  if (!filled(value)) return say('Skipped');
  if (field.hidden) return '••••••';
  if (field.type === 'choice') return choiceLabel(field, value);
  if (field.type === 'yesno') return value === true || value === 'true' ? say('Yes') : say('No');
  if (field.type === 'rating') return fill(say('{0} of {1}'), value, field.max ?? 5);
  if (field.type !== 'date' || field.format === 'time') return String(value);
  if (field.format === 'datetime') return new Date(String(value)).toLocaleString();
  return new Date(`${String(value)}T00:00:00`).toLocaleDateString();
}

/** Pega's attachment field for a property in the step's view (`@ATTACHMENT .Property`, Pega's view metadata), read from
 *  the view's raw metadata (documented PConnect getRawMetadata): an empty attachment field has no value in the case data,
 *  so the metadata is the only place it shows. Null when the step has no such field. */
export function attachmentFieldOf(pConnect: any, property: string): { multiple: boolean } | null {
  const wanted = `@ATTACHMENT .${property}`;
  const find = (node: any, depth: number): { multiple: boolean } | null => {
    if (!node || typeof node !== 'object' || depth > 30) return null;
    if (node.type === 'Attachment' && node.config?.value === wanted) return { multiple: node.config?.allowMultiple === true || node.config?.allowMultiple === 'true' };
    for (const child of Array.isArray(node.children) ? node.children : []) { const found = find(child, depth + 1); if (found) return found; }
    return null;
  };
  try { return find(pConnect?.getRawMetadata?.(), 0); } catch { return null; }
}

/** A conversation's file answer into Pega's attachment field of the step, with documented PCore/PConnect calls only:
 *  getAttachmentUtils().uploadAttachment (no category: Pega files it under the field's category on Submit), a PConnect
 *  for the field (createPConnect, registered with getConfigProps + populateAdditionalProps, setReferenceList), then its list actions: replacePage for a one-file field, insert per
 *  file for a many-file one, each with the upload's own answer ({ type, category, ID, … }: Pega refuses less, "type, ID,
 *  url etc. are required"). Live 2026-12-05 on 26.1.1, RC-23021: the case's field held the file in its own category,
 *  exactly as Pega's own field did (RC-23019). False when the step has no attachment field for the property. */
export async function fillAttachmentField(pConnect: any, property: string, files: File[], pcore: any = (globalThis as any).PCore): Promise<boolean> {
  const field = attachmentFieldOf(pConnect, property);
  if (!field || !files.length || !pcore) return false;
  const context = pConnect.getContextName();
  const pageReference = pConnect.getPageReference?.() ?? 'caseInfo.content';
  const viewName = pConnect.viewName || pConnect.getConfigProps?.()?.name || pConnect.getCurrentView?.();
  const utils = pcore.getAttachmentUtils();
  const chosen = field.multiple ? files : files.slice(0, 1);
  const uploaded: any[] = await Promise.all(chosen.map(file => utils.uploadAttachment(file, () => undefined, () => undefined, context)));
  const created = pcore.createPConnect({ meta: { type: 'Attachment', config: { value: `@ATTACHMENT .${property}` } }, options: { context, pageReference, referenceList: `.${property}`, viewName } });
  const attachment = created?.getPConnect ? created.getPConnect() : created;
  // Register the field in the form's context tree, as a drawn field does on render (getConfigProps +
  // populateAdditionalProps): Pega's Submit only sends fields registered there. Without it the value stayed in the store
  // and Submit dropped it whenever Pega's own field was not drawn (live RC-23022 vs RC-23023, 2026-12-05).
  attachment.getConfigProps?.({});
  attachment.populateAdditionalProps?.({});
  attachment.setReferenceList(`.${property}`);
  const actions = attachment.getListActions();
  if (field.multiple) {
    const before = pConnect.getValue?.(`.${property}`);
    const start = Array.isArray(before) ? before.length : 0;
    uploaded.forEach((answer, index) => actions.insert({ ...answer }, start + index));
  } else actions.replacePage(`.${property}`, { ...uploaded[0] });
  return true;
}

export const STUDIO_CHAT_CSS = `
.studio-chat { --chat-r: 12px; display: grid; gap: 12px; font: inherit; color: var(--chat-fg); }
.studio-chat-log { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.studio-chat-row { display: flex; gap: 8px; align-items: flex-end; }
.studio-chat-row.me { justify-content: flex-end; }
.studio-chat-avatar { flex: none; width: 28px; height: 28px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: var(--chat-primary); color: var(--chat-on-primary); }
.studio-chat-bubble { max-width: min(80%, 34rem); padding: 9px 13px; border-radius: var(--chat-r); line-height: 1.45; font-size: 14px; overflow-wrap: anywhere; }
.studio-chat-row.bot .studio-chat-bubble { background: var(--chat-muted); color: var(--chat-fg); border-bottom-left-radius: 4px; }
.studio-chat-row.me .studio-chat-bubble { background: var(--chat-primary); color: var(--chat-on-primary); border-bottom-right-radius: 4px; }
.studio-chat-name { display: block; font-size: 12px; font-weight: 600; color: var(--chat-muted-fg); margin-bottom: 2px; }
.studio-chat-helper { display: block; font-size: 12px; color: var(--chat-muted-fg); margin-top: 3px; }
.studio-chat-edit { margin-left: 8px; background: none; border: 0; padding: 0; font: inherit; font-size: 12px; text-decoration: underline; color: inherit; opacity: .85; cursor: pointer; }
.studio-chat-answer { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--chat-border); border-radius: var(--chat-r); background: var(--chat-card); }
.studio-chat-answer label { font-size: 13px; font-weight: 600; }
.studio-chat-hidden { display: grid; gap: 2px; }
.studio-chat-hidden:not([data-shown]) input { -webkit-text-security: disc; }
.studio-chat-show { justify-self: start; min-height: 24px; padding: 0 2px; border: 0; background: none; color: inherit; font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
.studio-chat-answer input[type=text], .studio-chat-answer input[type=number], .studio-chat-answer input[type=date], .studio-chat-answer input[type=search], .studio-chat-answer textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--chat-border); border-radius: calc(var(--chat-r) - 4px); background: var(--chat-bg); color: var(--chat-fg); font: inherit; font-size: 14px; }
.studio-chat-answer :focus-visible { outline: 2px solid var(--chat-primary); outline-offset: 2px; }
.studio-chat-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.studio-chat-chip { padding: 6px 12px; border: 1px solid var(--chat-border); border-radius: 999px; background: var(--chat-bg); color: var(--chat-fg); font: inherit; font-size: 13px; cursor: pointer; }
.studio-chat-chip[aria-pressed=true] { background: var(--chat-primary); border-color: var(--chat-primary); color: var(--chat-on-primary); }
.studio-chat-list { display: grid; gap: 4px; max-height: 220px; overflow: auto; }
.studio-chat-list .studio-chat-chip { text-align: left; border-radius: calc(var(--chat-r) - 4px); }
.studio-chat-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.studio-chat-answer { position: relative; }
.studio-chat-pick { justify-self: start; display: inline-block; }
.studio-chat-file:focus-visible + .studio-chat-pick { outline: 2px solid var(--chat-primary); outline-offset: 2px; }
.studio-chat-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.studio-chat-button { padding: 7px 16px; border-radius: calc(var(--chat-r) - 4px); border: 1px solid var(--chat-primary); background: var(--chat-primary); color: var(--chat-on-primary); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.studio-chat-button.secondary { background: transparent; border-color: var(--chat-border); color: var(--chat-fg); font-weight: 500; }
.studio-chat-error { margin: 0; font-size: 13px; color: var(--chat-error); }
.studio-chat-summary { display: grid; gap: 6px; margin: 0; padding: 12px; border: 1px solid var(--chat-border); border-radius: var(--chat-r); background: var(--chat-card); }
.studio-chat-summary div { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
.studio-chat-summary dt { color: var(--chat-muted-fg); }
.studio-chat-summary dd { margin: 0; text-align: right; font-weight: 500; }
@media (prefers-reduced-motion: no-preference) { .studio-chat-row { animation: studio-chat-in .18s ease-out; } @keyframes studio-chat-in { from { opacity: 0; transform: translateY(4px); } } }
`;
function PlainChatFrame({ className, vars, children }: { className: string; vars: Record<string, string>; children: ReactNode }) {
  return <div className={className} style={vars as CSSProperties}><style>{STUDIO_CHAT_CSS}</style>{children}</div>;
}

/** The HTML input type of a one-line answer. */
function inputType(field: ChatField): string {
  if (field.type === 'date') {
    if (field.format === 'datetime') return 'datetime-local';
    return field.format === 'time' ? 'time' : 'date';
  }
  if (field.type === 'number') return 'number';
  const formats: Record<string, string> = { email: 'email', phone: 'tel', url: 'url' };
  return formats[field.format ?? ''] ?? 'text';
}
/** Why an answer cannot be taken ('' when it can). */
function answerProblem(field: ChatField, answer: unknown, say: Say): string {
  if (field.required && !filled(answer)) return say('This question needs an answer.');
  if (!filled(answer)) return '';
  if (field.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(answer))) return say('Enter an email address, like name@example.com.');
  if (field.format === 'url' && !/^https?:\/\/\S+\.\S+/.test(String(answer))) return say('Enter a web address starting with https://.');
  if (field.type !== 'number') return '';
  const number = Number(answer);
  if (!Number.isFinite(number)) return say('Enter a number.');
  if (field.min !== undefined && number < field.min) return fill(say('Enter {0} or more.'), field.min);
  if (field.max !== undefined && number > field.max) return fill(say('Enter {0} or less.'), field.max);
  return '';
}

/** What the answer controls need. */
interface AnswerView {
  field: ChatField; id: string; described?: string; draft: unknown; error: string; busy: boolean; search: string;
  first: { current: HTMLElement | null }; choose: (option: unknown) => void; setDraft: (next: unknown) => void;
  setSearch: (next: string) => void; pick: (files: File[]) => void; upload?: (files: File[], question?: ChatField) => Promise<void>; say: Say;
}
const focusFirst = (view: AnswerView, first: boolean) => (first ? (node: HTMLElement | null) => { view.first.current = node; } : undefined);
function chipControl(view: AnswerView, options: Array<[string, unknown]>): ReactNode {
  return <div className="studio-chat-chips" role="group" aria-labelledby={`${view.id}-label`} aria-describedby={view.described}>
    {options.map(([label, answer], index) => <button key={label} type="button" className="studio-chat-chip" aria-pressed={view.draft === answer} ref={focusFirst(view, index === 0)} onClick={() => view.choose(answer)}>{label}</button>)}
  </div>;
}
function ratingControl(view: AnswerView): ReactNode {
  const max = view.field.max ?? 5;
  return <div className="studio-chat-chips" role="group" aria-labelledby={`${view.id}-label`} aria-describedby={view.described}>
    {Array.from({ length: max }, (_, index) => index + 1).map(score => <button key={score} type="button" className="studio-chat-chip" aria-pressed={Number(view.draft) === score} aria-label={fill(view.say('{0} of {1}'), score, max)} ref={focusFirst(view, score === 1)} onClick={() => view.choose(score)}>{'★'.repeat(score)}</button>)}
  </div>;
}
// Longer lists: searchable (Pega: a combo box rather than a plain dropdown).
function searchControl(view: AnswerView): ReactNode {
  const shown = choicesOf(view.field).filter(([label]) => label.toLowerCase().includes(view.search.toLowerCase()));
  return <>
    <input id={view.id} type="search" aria-describedby={view.described} ref={focusFirst(view, true)} value={view.search} onChange={event => view.setSearch(event.target.value)} aria-label={fill(view.say('Search {0}'), view.say(view.field.label))} />
    <div className="studio-chat-list" role="group" aria-labelledby={`${view.id}-label`}>
      {shown.map(([label, answer]) => <button key={label} type="button" className="studio-chat-chip" aria-pressed={view.draft === answer} onClick={() => view.choose(answer)}>{label}</button>)}
      {!shown.length && <span className="studio-chat-helper">{view.say('No match.')}</span>}
    </div>
  </>;
}
// Attachments go to the case (the app's upload); the answer is the list of file names.
function fileControl(view: AnswerView): ReactNode {
  const input = <><input id={view.id} className="studio-chat-sr studio-chat-file" type="file" multiple disabled={view.busy} aria-describedby={view.described} ref={focusFirst(view, true)} onChange={event => view.pick(Array.from(event.target.files ?? []))} />
    <label htmlFor={view.id} className="studio-chat-button secondary studio-chat-pick">{filled(view.draft) ? view.say('Choose other files') : view.say('Choose files')}</label></>;
  if (view.busy) return <>{input}<span className="studio-chat-helper" role="status">{view.say('Attaching…')}</span></>;
  if (!filled(view.draft)) return input;
  return <>{input}<span className="studio-chat-helper" role="status">{view.upload ? view.say('Attached') : view.say('Chosen')}: {String(view.draft)}</span></>;
}
function HiddenInput({ view, children }: { view: AnswerView; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return <div className="studio-chat-hidden" data-shown={shown || undefined} spellCheck={false}>{children}
    <button type="button" className="studio-chat-show" aria-label={fill(view.say(shown ? 'Hide {0}' : 'Show {0}'), view.say(view.field.label))} onClick={() => setShown(!shown)}>{view.say(shown ? 'Hide' : 'Show')}</button></div>;
}
function answerControl(view: AnswerView): ReactNode {
  const { field } = view;
  if (field.type === 'choice') return field.options.length <= 5 ? chipControl(view, choicesOf(field)) : searchControl(view);
  if (field.type === 'yesno') return chipControl(view, [[view.say('Yes'), true], [view.say('No'), false]]);
  if (field.type === 'rating') return ratingControl(view);
  if (field.type === 'file') return fileControl(view);
  if (field.type === 'long') return <textarea id={view.id} rows={3} aria-describedby={view.described} aria-invalid={!!view.error} ref={focusFirst(view, true)} value={String(view.draft ?? '')} onChange={event => view.setDraft(event.target.value)} />;
  const input = <input id={view.id} type={inputType(field)} autoComplete={field.hidden ? 'off' : undefined} min={field.min} max={field.max} aria-describedby={view.described} aria-invalid={!!view.error} ref={focusFirst(view, true)} value={String(view.draft ?? '')} onChange={event => view.setDraft(event.target.value)} />;
  return field.hidden ? <HiddenInput view={view}>{input}</HiddenInput> : input;
}

function Answer({ field, value, onAnswer, onSkip, editing, onCancel, upload, check, say, focus }: { field: ChatField; value: unknown; onAnswer: (answer: unknown) => void; onSkip: () => void; editing: boolean; onCancel: () => void; upload?: (files: File[], question?: ChatField) => Promise<void>; check?: ChatProps['check']; say: Say; focus: boolean }) {
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<unknown>(value ?? (field.type === 'yesno' ? undefined : ''));
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const first = useRef<HTMLElement | null>(null);
  useEffect(() => { if (focus) first.current?.focus(); }, []); // on mount only
  const id = `studio-chat-${field.id}`;
  const errorId = `${id}-error`;
  const submit = (answer: unknown = draft) => {
    if (field.required && !filled(answer)) { setError(answerProblem(field, answer, say)); return; }
    if (busy) return;
    const taken = field.type === 'number' && filled(answer) ? Number(answer) : answer;
    // The conversation's own checks first, then the design's value check (the same one a field runs: rules.ts).
    const problem = answerProblem(field, answer, say) || (check && filled(taken) && field.type !== 'file' ? check(field, taken, say(field.label)) : '');
    if (problem) { setError(problem); return; }
    setError('');
    onAnswer(taken);
  };
  const pick = async (files: File[]) => {
    if (!files.length) return;
    setError('');
    if (upload) {
      setBusy(true);
      try { await upload(files, field); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); return; }
      setBusy(false);
    }
    setDraft(files.map(file => file.name).join(', '));
  };
  const described = [field.helper ? `${id}-helper` : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  const choose = (option: unknown) => { setDraft(option); submit(option); };
  const control = answerControl({ field, id, described, draft, error, busy, search, first, choose, setDraft, setSearch, pick: files => { void pick(files); }, upload, say });
  const buttons = !['choice', 'yesno', 'rating'].includes(field.type);  // a file question keeps Next to confirm
  const labelled = buttons || (field.type === 'choice' && field.options.length > 5);
  // Not a <form>: in Pega the template is drawn inside Pega's own form, and a nested form's submit reached Pega's
  // (it closed the Work Portal preview window). Enter in a one-line answer still moves on.
  return <div className="studio-chat-answer" role="group" aria-labelledby={`${id}-label`} onKeyDown={event => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type !== 'file' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); submit(); }
  }}>
    {/* The question is already in the assistant's bubble: the label stays for screen readers, and shows while an earlier
        answer is changed (the bubble is further up then). */}
    <label id={`${id}-label`} className={editing ? 'studio-chat-changing' : 'studio-chat-sr'} htmlFor={labelled ? id : undefined}>{editing ? fill(say('Change: {0}'), say(field.label)) : say(field.label)}{field.required ? <span aria-hidden="true"> *</span> : null}</label>
    {field.helper && <span id={`${id}-helper`} className="studio-chat-helper">{say(field.helper)}</span>}
    {control}
    {error && <p id={errorId} className="studio-chat-error" role="alert">{error}</p>}
    <div className="studio-chat-actions">
      {editing && <button type="button" className="studio-chat-button secondary" onClick={onCancel}>{say('Cancel')}</button>}
      {!field.required && <button type="button" className="studio-chat-button secondary" onClick={onSkip}>{say('Skip')}</button>}
      {buttons && <button type="button" className="studio-chat-button" onClick={() => submit()}>{editing ? say('Save') : say('Next')}</button>}
    </div>
  </div>;
}

export function StudioChat({ fields, values, set, colors, intro, assistant: named, summary = true, avatar = true, radius = 12, done, upload, t, ruleOf, check, frame: Frame = PlainChatFrame }: ChatProps) {
  const say: Say = t ?? same;
  const assistant = named ? say(named) : say('Assistant');
  const question = (field: ChatField) => field.required ? say(field.label) : fill(say('{0} (optional)'), say(field.label));
  // Each question with its rules now. Hidden questions are not asked; read-only ones are shown, not asked.
  const ruled = fields.map(field => {
    const rule = ruleOf?.(field);
    return rule ? { field: { ...field, required: rule.required }, visible: rule.visible, locked: rule.readOnly } : { field, visible: true, locked: false };
  });
  const asked = ruled.filter(entry => entry.visible);
  // Questions answered or skipped here (by id; at the start: the ones before the first unanswered), and an earlier
  // answer being changed.
  const [answered, setAnswered] = useState<Set<string>>(() => {
    const index = fields.findIndex(field => !filled(values[field.property]));
    return new Set((index < 0 ? fields : fields.slice(0, index)).map(field => field.id));
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  // A question its rule hides is asked again when it shows (its value went back to the case's, like Pega's fields).
  const hiddenKey = ruled.filter(entry => !entry.visible).map(entry => entry.field.id).join('|');
  useEffect(() => {
    if (!hiddenKey) return;
    const hidden = hiddenKey.split('|');
    const without = (previous: Set<string>) => hidden.some(id => previous.has(id)) ? new Set([...previous].filter(id => !hidden.includes(id))) : previous;
    setAnswered(without);
    setSkipped(without);
  }, [hiddenKey]);
  const end = useRef<HTMLDivElement | null>(null);
  // Scrolling to the next question and focusing its answer start once the person uses the conversation (answers, skips
  // or changes an answer): on a step that opens with it further down, the page stays at its top (live RC-15002 it
  // jumped to the conversation and took focus from the step's first field).
  const engaged = useRef(false);
  const style = useMemo(() => ({
    '--chat-primary': colors.primary, '--chat-on-primary': colors.primaryForeground, '--chat-bg': colors.background, '--chat-fg': colors.foreground,
    '--chat-muted': colors.muted, '--chat-muted-fg': colors.mutedForeground, '--chat-border': colors.border, '--chat-card': colors.card,
    '--chat-error': colors.destructive, '--chat-r': `${Math.max(0, Math.min(radius + 2, 24))}px`,
  }), [colors, radius]);
  const initial = (assistant.trim()[0] ?? 'A').toUpperCase();
  // How far the conversation got: the first question still to ask (the ones before it are shown as bubbles).
  const open = asked.findIndex(entry => !entry.locked && !answered.has(entry.field.id));
  const reached = open < 0 ? asked.length : open;
  const changing = editing === null ? undefined : asked.find(entry => entry.field.id === editing && !entry.locked);
  const current = changing ?? asked[open];
  useEffect(() => { if (engaged.current) end.current?.scrollIntoView?.({ block: 'nearest' }); }, [reached, editing]);
  const [files, setFiles] = useState<Record<string, string>>({});
  const valueOf = (field: ChatField) => field.type === 'file' ? files[field.property] : values[field.property];
  const moveOn = (field: ChatField) => {
    engaged.current = true;
    setAnswered(previous => new Set(previous).add(field.id));
    setEditing(null);
  };
  const answer = (field: ChatField, value: unknown) => {
    // Attachments belong to the case, not to a property: the conversation only remembers their names.
    if (field.type === 'file') setFiles(previous => ({ ...previous, [field.property]: String(value ?? '') }));
    // Pega refuses a phone number with spaces or brackets unless it starts with "+".
    else set(field.property, field.format === 'phone' ? String(value ?? '').replace(/^[\d\s().xX-]+$/, typed => typed.replace(/[\s().]/g, '')) : value);
    setSkipped(previous => { const next = new Set(previous); next.delete(field.id); return next; });
    moveOn(field);
  };
  const skip = (field: ChatField) => {
    if (field.type !== 'file') set(field.property, '');
    setSkipped(previous => new Set(previous).add(field.id));
    moveOn(field);
  };
  const shownAnswer = (field: ChatField) => skipped.has(field.id) && !filled(valueOf(field)) ? say('Skipped') : chatAnswer(field, valueOf(field), say);
  const changeButton = (field: ChatField) => <button type="button" className="studio-chat-edit" aria-label={fill(say('Change your answer to {0}'), say(field.label))} onClick={() => { engaged.current = true; setEditing(field.id); }}>{say('Change')}</button>;
  const bot = (key: string, text: string, helper?: string) => <li key={key} className="studio-chat-row bot">{avatar && <span className="studio-chat-avatar" aria-hidden="true">{initial}</span>}<span className="studio-chat-bubble"><span className="studio-chat-name">{assistant}</span>{text}{helper && <span className="studio-chat-helper">{helper}</span>}</span></li>;
  if (!fields.length) return <Frame className="studio-chat" vars={style}><ol className="studio-chat-log">{bot('empty', say('Add fields to this conversation to ask them one at a time.'))}</ol></Frame>;
  return <Frame className="studio-chat" vars={style}>
    {/* The log role goes on a wrapper: on the list itself it would hide the list from assistive technology (axe aria-allowed-role). */}
    <div role="log" aria-live="polite" aria-label={fill(say('Conversation with {0}'), assistant)}><ol className="studio-chat-log">
      {intro && bot('intro', say(intro))}
      {asked.slice(0, reached).flatMap(({ field, locked }) => [
        bot(`q${field.id}`, question(field)),
        <li key={`a${field.id}`} className="studio-chat-row me"><span className="studio-chat-bubble">{shownAnswer(field)}
          {editing !== field.id && !locked && changeButton(field)}</span></li>,
      ])}
      {current && !changing && bot(`q${current.field.id}-now`, question(current.field))}
    </ol></div>
    {current && <Answer key={`${current.field.id}-${changing ? 'change' : 'next'}`} field={current.field} value={valueOf(current.field)} upload={upload} check={check} say={say} editing={!!changing} focus={engaged.current} onAnswer={value => answer(current.field, value)} onSkip={() => skip(current.field)} onCancel={() => setEditing(null)} />}
    {!current && <>
      {summary && <dl className="studio-chat-summary" aria-label={say('Your answers')}>{asked.map(({ field, locked }) => <div key={field.id}><dt>{say(field.label)}</dt><dd>{chatAnswer(field, valueOf(field), say)}{!locked && changeButton(field)}</dd></div>)}</dl>}
      <div aria-live="polite"><ol className="studio-chat-log">{bot('done', done ? say(done) : say('That is everything. Check your answers, then submit.'))}</ol></div>
    </>}
    <div ref={end} />
  </Frame>;
}
