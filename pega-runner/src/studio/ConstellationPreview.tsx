// Constellation preview: renders a Formfetti design with Pega's own Cosmos React components
// (the components Constellation itself uses), themed like the published FORM template.
// The studio sends the payload from src/constellation-preview.ts (studio repo) by postMessage; see ../preview/index.tsx.
import styled from 'styled-components';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import {
  Avatar, Banner, Button, Card, CardContent, Checkbox, Configuration, CurrencyInput, DangerButton, DateInput, ExpandCollapse, Input, NumberInput, Option,
  Progress, RadioButton, RadioButtonGroup, Rating, Select, Slider, Status, Switch, Table, Tabs, Text, TextArea, calculateFontSize, readableColor, useTheme
} from '@pega/cosmos-react-core';
import * as Cosmos from '@pega/cosmos-react-core';
import { SnapshotFrame, htmlWithCaseValues } from './DesignComponents';
import { pegaAct, pegaWords } from './StudioData';
import { StudioChat } from './StudioChat';
import { StudioFold } from './StudioFold';
import type { ChatColors, ChatField } from './StudioChat';
import { StudioWidget, usePushTick } from './StudioWidgets';
import type { PickRow, PickSource, WidgetColors, WidgetSpec } from './StudioWidgets';
import { UploadLive, cosmosRich, cosmosRichKinds } from './ConstellationRich';
import { scaleOf, withinScale } from './ConstellationMedia';
import { InlineEditLive, cosmos26Kinds, inlineEditProperties } from './Cosmos26';
import { formatDate, formatDateTime } from './date-locale';
import { fieldWarning, parseRules, ruleState, valueProblem } from './rules';
import { livePart, validLiveData } from './LiveParts';
import type { LiveDataSpec } from './LiveParts';
import { STUDIO_RECORD_CSS, StudioRecord, pegaCaseValue, pegaRecordLoader, recordScalar, recordText } from './StudioRecord';
import type { RecordRow, RecordSpec } from './StudioRecord';
import { WhyButton } from './ExplainField';
import { DESIGN_FIELD_KINDS, explainField } from './explain-field';

/** Pega's barcode / QR field: Cosmos ships it from Infinity 26.1.1 (Cosmos 9.25); the 25.1 runner draws a text input. */
const Scanner: ((props: Record<string, unknown>) => ReactNode) | undefined = (Cosmos as any).Scanner;
/** Pega's voice input (Cosmos from Infinity 25.1.2); missing in the 25.1 runner's older Cosmos. */
const SpeechButton: ((props: Record<string, unknown>) => ReactNode) | undefined = (Cosmos as any).SpeechToTextButton;
const useSpeech: ((props: { onResult: (text: string) => void }) => { supported: boolean; active: boolean; start: () => void; stop: () => void }) | undefined = (Cosmos as any).useSpeechRecognition;

/** A text area with Pega's microphone button: what is said is added to the end of the text. */
function VoiceTextArea({ field, value, set }: { field: Record<string, unknown>; value: string; set: (next: string) => void }) {
  const latest = useRef(value);
  latest.current = value;
  const speech = useSpeech!({ onResult: text => set(latest.current ? `${latest.current} ${text}` : text) });
  return <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
    <div style={{ flex: 1, minWidth: 0 }}><TextArea {...field} value={value} onChange={event => set(event.target.value)} /></div>
    {speech.supported && SpeechButton && <SpeechButton active={speech.active} aria-label={`Dictate ${String(field.label ?? '')}`} onClick={() => (speech.active ? speech.stop() : speech.start())} />}
  </div>;
}
/** Pega's AIRewrite window (Cosmos from Infinity 26.1.0), as the published form opens it (src/pega-fields.ts RewriteText). */
const AIRewrite: ((props: Record<string, unknown>) => ReactNode) | undefined = (Cosmos as any).AIRewrite;
const aiIsOn = () => { try { return (globalThis as any).PCore.getEnvironmentInfo().isGenAIEnabled() === true; } catch { return false; } };
function RewriteText({ label, value, set }: { label: string; value: string; set: (next: string) => void }) {
  const [target, setTarget] = useState<HTMLElement | null>(null), [busy, setBusy] = useState(false), [suggestion, setSuggestion] = useState(''), [problem, setProblem] = useState('');
  const button = useRef<HTMLButtonElement>(null), run = useRef(0), asked = useRef('');
  const close = () => { run.current += 1; setTarget(null); setBusy(false); setSuggestion(''); setProblem(''); };
  const generate = async (rewriteAction: string, additionalInstructions: string) => {
    const mine = run.current += 1, pcore = (globalThis as any).PCore;
    asked.current = value; setBusy(true); setSuggestion(''); setProblem('');
    let next = '';
    try {
      const context = pcore.getContainerUtils().getActiveContainerItemName('app/primary') || 'app/primary';
      const result = await pcore.getGenAIUtils().rewriteText({ originalText: value, rewriteAction, additionalInstructions, context });
      if (result.success) next = result.rewrittenText.trim();
    } catch { next = ''; }
    if (mine !== run.current) return; // closed or asked again meanwhile
    setBusy(false); setSuggestion(next);
    if (!next) setProblem('Pega could not rewrite this text. Your text is unchanged.');
  };
  const apply = () => {
    if (asked.current !== value) { setSuggestion(''); setProblem('Your text changed since. Generate again.'); return; }
    set(suggestion); close(); button.current?.focus();
  };
  if (!AIRewrite || !aiIsOn()) return null;
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
    <Button ref={button} type='button' compact disabled={!value.trim()} aria-haspopup='dialog' aria-label={`Rewrite with AI: ${label}`} onClick={() => setTarget(button.current)}>Rewrite with AI</Button>
    {target && <AIRewrite target={target} isGenerating={busy} suggestion={suggestion} onGenerate={generate} onSubmit={apply} onCancel={close} />}
    <span role='status'>{busy ? 'Pega is rewriting your text…' : problem}</span>
  </div>;
}
import type { FieldRules, RuleState, WhenResult } from './rules';
/** "Hide what is typed": dots over the value until Show is pressed, as the published form draws it (the screen only). */
const Hidden = styled.div`display: grid; gap: 2px; &:not([data-shown]) :is(input, span) { -webkit-text-security: disc; }
  &:not([data-shown]) input:placeholder-shown { -webkit-text-security: none; }
  > button { justify-self: start; min-height: 24px; padding: 0 2px; border: 0; background: none; color: inherit; font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }`;
function Sensitive({ label, children }: { label: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return <Hidden data-shown={shown || undefined} spellCheck={false}>{children}
    <button type='button' aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button></Hidden>;
}
import { SandboxComponent, validReact } from './SandboxComponent';

export const PREVIEW_VERSION = 1;
export interface PreviewNode {
  backgroundImage?: string;
  backgroundShade?: number;
  helper?: string;
  /** A section that starts closed: what its button is called (the heading is its first child). */
  fold?: string;
  /** Shown/required/read-only when, value checks (rules.ts, synced from the studio). */
  rules?: FieldRules;
  info?: string;
  id: string;
  kind: string;
  name: string;
  text: string;
  detail: string;
  tone: string;
  gap: number;
  padding: number;
  width: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  x: number;
  y: number;
  w: number;
  align: string;
  value: number;
  required: boolean;
  variant: string;
  color: string;
  background: string;
  borderColor: string;
  /** Background gradient as CSS (linear-gradient(…)); '' = none. */
  gradient?: string;
  /** Interaction classes (fx-hover-lift …) and tooltip. */
  fx?: string;
  tooltip?: string;
  property: string;
  /** Missing from studios before 2026-11-12 (treated as no options). */
  options?: Record<string, string | number | boolean>;
  grid?: string;
  minHeight?: number;
  scope?: string;
  css?: string;
  html?: string;
  /** Your React component, drawn in the studio's sandbox frame (SandboxComponent). */
  react?: { name: string; code: string; settings: Record<string, string | number | boolean>; properties: Record<string, string>; sample: Record<string, string | number | boolean>; theme: Record<string, string> };
  /** Conversation: questions and theme for the shared chat runtime (StudioChat.tsx). */
  chat?: { fields: ChatField[]; intro: string; assistant: string; summary: boolean; avatar?: boolean; radius: number; colors: ChatColors };
  /** Dynamic component: settings for the shared runtime (StudioWidgets.tsx). */
  widget?: { spec: WidgetSpec; colors: WidgetColors; radius: number };
  /** A data part bound to a list data page (the published template loads it live; so does the runner, R10). */
  data?: LiveDataSpec;
  /** A case preview bound to a case property: the property holding the other case's ID. */
  caseProperty?: string;
  /** A record layout: drawn with the record of its data page (the runner with Pega), else its sample record. */
  /** Headings: Page title, Section, Subsection (src/heading-level.ts); missing = a heading made before levels. */
  level?: 'page' | 'section' | 'subsection';
  record?: RecordSpec;
  /** A display bound to a property inside a record layout: the record's property it shows. */
  recordProperty?: string;
  /** A bound display outside a record layout: the case property whose value it shows (as the published template). */
  boundProperty?: string;
  /** An avatar inside a record layout: the record's property holding its photo's https address. */
  recordPhoto?: string;
  children: PreviewNode[];
}
/** How Pega's own form of an embedded page is drawn, and the one title of a page the design spreads over sections. */
export interface EmbeddedForms { looks: Record<string, { columns: number; headed: boolean }>; titles: Record<string, { page: string; title: string }> }
export interface PreviewPayload {
  forms?: EmbeddedForms;
  type: 'studio-preview';
  version: number;
  name: string;
  dark: boolean;
  theme: Record<string, unknown>;
  page: { background: string; foreground: string; muted: string; border: string; primary: string };
  themeCss: string;
  css: string;
  /** Design style CSS (motion, surfaces, gradients…) scoped to .cp-page. */
  styleCss?: string;
  /** Google Fonts stylesheet for the design's web fonts. */
  fontHref?: string;
  root: PreviewNode;
  /** Values already entered in the studio's preview, keyed by property; fields start with them. */
  values?: Record<string, unknown>;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Only Google Fonts stylesheets load (the studio's web fonts). */
export const safeFontHref = (href: unknown): href is string => typeof href === 'string' && href.length < 1000 && /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9+:;@=&_.-]+$/.test(href);
const MAX_NODES = 5000;
const MAX_DEPTH = 64;
const strings = ['id', 'kind', 'name', 'text', 'detail', 'tone', 'align', 'variant', 'color', 'background', 'borderColor', 'property'] as const;
const numbers = ['gap', 'padding', 'width', 'height', 'marginTop', 'marginBottom', 'x', 'y', 'w', 'value'] as const;

/** Checks a message from the studio before anything renders (shape, sizes, colours). */
const validForms = (forms: any): boolean => !!forms && [forms.looks, forms.titles].every(part => part && typeof part === 'object' && !Array.isArray(part))
  && Object.values<any>(forms.looks).every(look => [1, 2, 3].includes(look?.columns) && typeof look.headed === 'boolean')
  && Object.values<any>(forms.titles).every(swap => typeof swap?.page === 'string' && typeof swap.title === 'string');
export function validPreview(data: any): data is PreviewPayload {
  if (!data || data.type !== 'studio-preview' || data.version !== PREVIEW_VERSION || typeof data.name !== 'string' || typeof data.dark !== 'boolean') return false;
  if (!data.theme || typeof data.theme !== 'object' || typeof data.css !== 'string' || typeof data.themeCss !== 'string') return false;
  if (data.styleCss !== undefined && (typeof data.styleCss !== 'string' || data.styleCss.length > 40000 || /<\/style|@import|url\(/i.test(data.styleCss))) return false;
  if (data.fontHref !== undefined && data.fontHref !== '' && !safeFontHref(data.fontHref)) return false;
  if (data.values !== undefined && (!data.values || typeof data.values !== 'object' || Array.isArray(data.values))) return false;
  if (!data.page || !['background', 'foreground', 'muted', 'border', 'primary'].every(key => HEX.test(data.page[key]))) return false;
  if (data.forms !== undefined && !validForms(data.forms)) return false;
  let count = 0;
  const node = (item: any, depth: number): boolean => {
    if (!item || typeof item !== 'object' || depth > MAX_DEPTH || ++count > MAX_NODES) return false;
    if (!strings.every(key => typeof item[key] === 'string') || !numbers.every(key => Number.isFinite(item[key])) || typeof item.required !== 'boolean') return false;
    if (['color', 'background', 'borderColor'].some(key => item[key] && !HEX.test(item[key]))) return false;
    if (item.chat !== undefined && !validChat(item.chat)) return false;
    // Rules: only exactly what the studio's own parser keeps.
    if (item.rules !== undefined && JSON.stringify(parseRules(item.rules)) !== JSON.stringify(item.rules)) return false;
    if (item.widget !== undefined && !validWidget(item.widget)) return false;
    if ((item.fx !== undefined && (typeof item.fx !== 'string' || !/^[a-z -]{0,200}$/.test(item.fx))) || (item.tooltip !== undefined && (typeof item.tooltip !== 'string' || item.tooltip.length > 300))) return false;
    // Only the exact CSS the studio produces (gradientValue): two hex colours and an angle.
    if (item.gradient !== undefined && item.gradient !== '' && !/^linear-gradient\(\d{1,3}deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/i.test(item.gradient)) return false;
    // Background images: https (no quotes, spaces or brackets) or an embedded png/jpeg/webp/gif, never anything else.
    if (item.backgroundImage !== undefined && !(typeof item.backgroundImage === 'string' && item.backgroundImage.length <= 500_000 && (/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(item.backgroundImage) || /^https:\/\/[^\s"'()<>\\]+$/i.test(item.backgroundImage)))) return false;
    if (item.backgroundShade !== undefined && !(Number.isFinite(item.backgroundShade) && item.backgroundShade >= 0 && item.backgroundShade <= 80)) return false;
    if ((item.grid !== undefined && typeof item.grid !== 'string') || (item.css !== undefined && typeof item.css !== 'string') || (item.html !== undefined && typeof item.html !== 'string')) return false;
    if (item.minHeight !== undefined && !Number.isFinite(item.minHeight)) return false;
    if (item.options !== undefined && (!item.options || typeof item.options !== 'object' || Array.isArray(item.options) || Object.values(item.options).some(value => !['string', 'number', 'boolean'].includes(typeof value)))) return false;
    if (item.scope !== undefined && (typeof item.scope !== 'string' || !/^[\w-]{1,64}$/.test(item.scope))) return false;
    if (item.data !== undefined && !validLiveData(item.data)) return false;
    if (item.react !== undefined && !validReact(item.react)) return false;
    if (item.caseProperty !== undefined && (typeof item.caseProperty !== 'string' || !/^[A-Za-z_][\w.]{0,200}$/.test(item.caseProperty))) return false;
    if (item.level !== undefined && !['page', 'section', 'subsection'].includes(item.level)) return false;
    if (item.record !== undefined && (!containers.has(item.kind) || !validRecord(item.record))) return false;
    if (item.recordProperty !== undefined && (typeof item.recordProperty !== 'string' || !/^[A-Za-z_][\w.]{0,200}$/.test(item.recordProperty))) return false;
    if (item.boundProperty !== undefined && (typeof item.boundProperty !== 'string' || !/^[A-Za-z_][\w.]{0,200}$/.test(item.boundProperty))) return false;
    if (item.recordPhoto !== undefined && (typeof item.recordPhoto !== 'string' || !/^[A-Za-z_][\w.]{0,200}$/.test(item.recordPhoto))) return false;
    return Array.isArray(item.children) && item.children.every((child: any) => node(child, depth + 1));
  };
  return node(data.root, 0);
}

/** A record layout's settings as the studio sends them (src/record-source.ts recordSpecOf): plain values only. */
export function validRecord(record: any): record is RecordSpec {
  if (!record || typeof record !== 'object' || typeof record.dataPage !== 'string' || (record.dataPage && !/^[A-Za-z][\w-]{0,99}$/.test(record.dataPage))) return false;
  if (!['single', 'repeat'].includes(record.mode) || typeof record.parameters !== 'string' || record.parameters.length > 2000 || typeof record.label !== 'string' || record.label.length > 200) return false;
  if (!Number.isInteger(record.limit) || record.limit < 1 || record.limit > 25) return false;
  return !!record.sample && typeof record.sample === 'object' && !Array.isArray(record.sample) && JSON.stringify(record.sample).length <= 8000;
}

const chatTypes = new Set(['text', 'long', 'choice', 'yesno', 'date', 'number', 'rating', 'file']);
/** A conversation's questions: plain strings and numbers only, theme colours as hex. */
function validChat(chat: any): boolean {
  if (!chat || typeof chat !== 'object' || typeof chat.intro !== 'string' || typeof chat.assistant !== 'string' || typeof chat.summary !== 'boolean' || (chat.avatar !== undefined && typeof chat.avatar !== 'boolean') || !Number.isFinite(chat.radius)) return false;
  if (!chat.colors || typeof chat.colors !== 'object' || !Object.values(chat.colors).every(value => typeof value === 'string' && HEX.test(value))) return false;
  return Array.isArray(chat.fields) && chat.fields.length <= 200 && chat.fields.every((field: any) => field && ['id', 'property', 'label'].every(key => typeof field[key] === 'string')
    && chatTypes.has(field.type) && typeof field.required === 'boolean' && Array.isArray(field.options) && field.options.every((option: unknown) => typeof option === 'string')
    && (field.values === undefined || (Array.isArray(field.values) && field.values.length === field.options.length && field.values.every((value: unknown) => typeof value === 'string')))
    && ['min', 'max'].every(key => field[key] === undefined || Number.isFinite(field[key]))
    && (field.format === undefined || ['email', 'phone', 'url', 'datetime', 'time'].includes(field.format)));
}

/** A dynamic component's settings: known kind, plain strings and numbers, hex colours. */
function validWidget(widget: any): boolean {
  const spec = widget?.spec;
  if (!spec || !['timer', 'countdown', 'signature', 'ranking', 'multiselect', 'checkboxgroup', 'richtext', 'location', 'userref', 'reference'].includes(spec.kind) || typeof spec.label !== 'string' || typeof spec.property !== 'string' || !Number.isFinite(widget.radius)) return false;
  if (!widget.colors || !Object.values(widget.colors).every(value => typeof value === 'string' && HEX.test(value))) return false;
  if (spec.kind === 'timer') return Number.isFinite(spec.warnAt) && Number.isFinite(spec.alertAt);
  if (spec.kind === 'countdown') return typeof spec.target === 'string' && Number.isFinite(spec.warnHours);
  if (spec.kind === 'ranking') return Array.isArray(spec.options) && spec.options.length <= 100 && spec.options.every((option: unknown) => typeof option === 'string');
  if (spec.kind === 'multiselect' || spec.kind === 'checkboxgroup') return Array.isArray(spec.choices) && spec.choices.length <= 200 && spec.choices.every((choice: any) => typeof choice?.label === 'string' && typeof choice?.value === 'string');
  // Rich text sample and location are plain text (rich text is sanitised when drawn); pickers carry plain rows. The
  // preview never loads data pages (no source passed on), so a source is not accepted here.
  if (spec.kind === 'richtext') return typeof spec.sample === 'string' && spec.sample.length <= 4000 && ['basic', 'full'].includes(spec.toolbar) && Number.isFinite(spec.rows);
  if (spec.kind === 'location') return typeof spec.sample === 'string' && spec.sample.length <= 400 && typeof spec.map === 'boolean' && typeof spec.current === 'boolean';
  if (spec.kind === 'userref' || spec.kind === 'reference') return spec.source === undefined && ['search', 'dropdown', 'combobox', 'table'].includes(spec.display)
    && Array.isArray(spec.columns) && spec.columns.length <= 8 && spec.columns.every((column: unknown) => typeof column === 'string' && column.length <= 80)
    && Array.isArray(spec.choices) && spec.choices.length <= 200 && spec.choices.every((row: any) => typeof row?.label === 'string' && typeof row?.value === 'string' && (row.extra === undefined || (Array.isArray(row.extra) && row.extra.length <= 8 && row.extra.every((cell: unknown) => typeof cell === 'string'))));
  return true;
}

/** A picker's records request: the data page and mapping, plus the node it serves (the published template's settings
 *  for that node can replace the design's) and the design's data page parameters ("@P .Property" reads the case). */
export type PickRequest = PickSource & { nodeId?: string; parameters?: string; values?: string };
const PARAMETER_REFERENCE = /@P\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)/g;
/** Case properties a data page parameter text reads ("@P .Property"). */
export const parameterReads = (text: string): string[] => [...text.matchAll(PARAMETER_REFERENCE)].map(match => match[1]);
/** The request with the case values its parameters read, so it is made again when one of them changes. */
function withParameterValues<T extends PickRequest | undefined>(source: T, values: Record<string, unknown>): T {
  if (!source?.parameters) return source;
  return { ...source, values: JSON.stringify(parameterReads(source.parameters).map(property => values[property] ?? null)) };
}
const parametersOf = (item: PreviewNode): string => { const text = String(item.options?.dataPageParameters ?? '').trim(); return text && text !== '{}' ? text : ''; };
/** Where a Data reference or User reference reads its records: the data page named in the node's options (the studio
 *  keeps the source out of the widget settings). Undefined without a data page. */
export function pickSourceOf(item: PreviewNode): PickRequest | undefined {
  if (CHOICE_KINDS.has(item.kind)) return choiceSourceOf(item);
  // A ranking's items: the label of each record (saved as the order of labels; studio widgets.ts rankSourceOf).
  if (item.kind === 'ranking') {
    const source = choiceSourceOf(item);
    return source ? { ...source, keyProperty: source.labelProperty } : undefined;
  }
  if (item.kind !== 'reference' && item.kind !== 'userref') return undefined;
  const dataPage = String(item.options?.dataPage ?? '').trim();
  if (!/^D_[A-Za-z0-9_]{1,100}$/.test(dataPage)) return undefined;
  const userref = item.kind === 'userref';
  const path = (value: unknown, fallback: string) => { const text = String(value ?? '').trim(); return /^[A-Za-z_][\w.]{0,120}$/.test(text) ? text : fallback; };
  const columns = userref ? [] : String(item.options?.columns ?? '').split(',').map(part => part.trim()).filter(part => /^[A-Za-z_][\w.]{0,120}$/.test(part)).slice(0, 8);
  return { dataPage, labelProperty: path(item.options?.labelProperty, userref ? 'pyUserName' : 'pyLabel'), keyProperty: path(item.options?.keyProperty, userref ? 'pyUserIdentifier' : 'pyGUID'), columns, nodeId: item.id, ...(parametersOf(item) ? { parameters: parametersOf(item) } : {}) };
}

/** Dropdown, radio buttons and toggle group: choices from a list data page (options dataPageName, keyProperty,
 *  labelProperty, as the published template's settings), else the fixed choices. Undefined without a data page. */
const CHOICE_KINDS = new Set(['select', 'radio', 'togglegroup']);
function choiceSourceOf(item: PreviewNode): PickRequest | undefined {
  const dataPage = String(item.options?.dataPageName ?? '').trim();
  if (!/^D_[A-Za-z0-9_]{1,100}$/.test(dataPage)) return undefined;
  const path = (value: unknown, fallback: string) => { const text = String(value ?? '').trim(); return /^[A-Za-z_][\w.]{0,120}$/.test(text) ? text : fallback; };
  return { dataPage, labelProperty: path(item.options?.labelProperty, 'pyLabel'), keyProperty: path(item.options?.keyProperty, 'pyID'), columns: [], nodeId: item.id, ...(parametersOf(item) ? { parameters: parametersOf(item) } : {}) };
}
/** The choices a choice field offers: the data page's records once loaded (the runner with Pega), else the fixed lines. */
function useChoices(item: PreviewNode, loadOptions?: (source: PickSource) => Promise<PickRow[]>, values: Record<string, unknown> = {}): { choices: PickRow[]; status: string } {
  const source = loadOptions ? withParameterValues(choiceSourceOf(item), values) : undefined;
  // Loaded again when Pega's server says the data page changed (StudioWidgets usePushTick, documented PCore call).
  const pushed = usePushTick(source);
  // The same key after a push: the choices shown stay until the new ones arrive.
  const key = source ? JSON.stringify(source) : '';
  const [loaded, setLoaded] = useState<{ key: string; rows: PickRow[]; problem: string } | null>(null);
  useEffect(() => {
    if (!source || !loadOptions) return undefined;
    let active = true;
    loadOptions(source).then(rows => { if (active) setLoaded({ key, rows, problem: '' }); }, (error: unknown) => { if (active) setLoaded({ key, rows: [], problem: error instanceof Error ? error.message : String(error) }); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pushed]);
  // Fixed choices: "label" or "label|value" — the label shown, the value saved (as Pega's fixed choices).
  const fixed = lines(item.detail).map(option => { const at = option.indexOf('|'); return at < 0 ? { label: option, value: option } : { label: option.slice(0, at).trim(), value: option.slice(at + 1).trim() }; });
  if (!source) return { choices: fixed, status: '' };
  if (!loaded || loaded.key !== key) return { choices: [], status: `Loading choices from ${source.dataPage}…` };
  return { choices: loaded.rows, status: loaded.problem ? `Cannot load choices from ${source.dataPage}: ${loaded.problem}` : loaded.rows.length ? '' : `${source.dataPage} has no records.` };
}

/** A dynamic component keeps its value here too (the studio or Pega gets it through onValue). A picker loads its records
 *  through loadOptions when the host can read data pages (the runner with Pega), else shows the design's samples. */
function WidgetNode({ item, context }: { item: PreviewNode; context: Context }) {
  const widget = item.widget!;
  const property = widget.spec.property;
  const [value, setValue] = useState<unknown>(() => property ? context.payload.values?.[property] : undefined);
  const source = context.loadOptions ? withParameterValues(pickSourceOf(item), context.values) : undefined;
  const sourceKey = source ? JSON.stringify(source) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const spec = useMemo(() => source ? { ...widget.spec, source } as WidgetSpec : widget.spec, [widget.spec, sourceKey]);
  return <StudioWidget {...widget} spec={spec} value={context.readOnly && property ? context.values[property] : value} upload={context.readOnly ? undefined : context.upload} loadOptions={source ? context.loadOptions : undefined} set={property && !context.readOnly ? next => { setValue(next); context.onValue(property, next); } : undefined} />;
}

/** A conversation keeps its answers here (the studio or Pega gets each one through onValue). Its questions follow their
 *  rules as a drawn field does: shown/required/read-only when (with Pega's own resolved state, R5), value checks from
 *  rules.ts. A hidden question is not asked and its typed answer is dropped: the runner puts the case value back
 *  (StudioTemplate dropHidden) and the conversation shows that value again. Submit checks: StudioTemplate (R4). */
function ChatNode({ item, context }: { item: PreviewNode; context: Context }) {
  // Answers given here, over the case values (which follow Pega's store in the runner).
  const [values, setValues] = useState<Record<string, unknown>>({});
  const chat = item.chat!;
  const questions = useMemo(() => {
    const all = (node: PreviewNode): PreviewNode[] => [node, ...node.children.flatMap(all)];
    return new Map(item.children.flatMap(all).map(node => [node.id, node]));
  }, [item]);
  const get = (property: string) => (property in values ? values[property] : context.values[property]);
  const ruleOf = (field: ChatField) => {
    const node = questions.get(field.id);
    const designed = ruleState(node?.rules, field.required, get, context.when);
    const own = context.pega?.[field.property];
    return { visible: designed.visible && own?.visible !== false, required: designed.required || Boolean(own?.required), readOnly: designed.readOnly || Boolean(own?.readOnly) };
  };
  const hidden = chat.fields.filter(field => !ruleOf(field).visible).map(field => field.property);
  const hiddenKey = hidden.join('|');
  useEffect(() => {
    if (!hidden.length) return;
    setValues(current => {
      if (!hidden.some(property => property in current)) return current;
      const next = { ...current };
      hidden.forEach(property => { delete next[property]; });
      return next;
    });
  }, [hiddenKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = { ...context.values, ...values };
  return <StudioChat {...chat} values={shown} upload={context.upload} ruleOf={ruleOf} check={(field, answer, label) => valueProblem(answer, questions.get(field.id)?.rules?.check, false, label)} set={(property, value) => { setValues(current => ({ ...current, [property]: value })); context.onValue(property, value); }} />;
}

const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
const cells = (detail: string) => lines(detail).map(row => row.split(',').map(cell => cell.trim()));
const flexAlign: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end' };
const containers = new Set(['row', 'column', 'card', 'free', 'conversation']);
type OnValue = (property: string, value: unknown) => void;
/** slot: content drawn in place of the first content-region placeholder (the runner puts Pega's region views there). */
/** placed: content drawn in place of a designed component (by node id), e.g. Pega's own field from its Slot region. */
/** Pega's own answer for a field the design draws in place of Pega's field (R5): its visibility, required and read-only
 *  / disabled, as Pega resolved its conditions (isVisible, getConfigProps). */
export interface PegaFieldState { visible: boolean; required: boolean; readOnly: boolean }
/** pegaConnect: the view's PConnect in the runner: case widgets, data parts and interactive parts run live with it, as
 *  in the published template (R9–R11); without it (the studio's preview) they draw as designed. */
/** readOnly: a review step (a Details template, or a view Pega draws read-only): every field shows its case value as a
 *  label and value, nothing is entered; the rest of the design draws as usual (R13). */
/** Pega's feature flag for More information (ⓘ) in read-only views (PCore.getEnvironmentInfo().getFeatureMap(); off by
 * default on 26.1.1). */
export function infoInReadOnly(pcore: any = (window as any).PCore): boolean {
  try { return pcore?.getEnvironmentInfo?.()?.getFeatureMap?.()?.pyEnableAdditionalInfoIconForDetailsView === true; } catch { return false; }
}
/** "Explain fields" is on (ExplainField.tsx): the design's fields get a Why? button; `pegaConfig` is the view metadata
 *  config of Pega's field each one replaces (by property), for the reasons Pega's view gives. */
export interface ExplainContext { pegaConfig?: Record<string, Record<string, unknown>> }
interface Context { explain?: ExplainContext; frameless?: ReadonlySet<string>; record?: RecordRow; pegaConnect?: () => any; when?: WhenResult; readOnly?: boolean; writable?: boolean; pega?: Record<string, PegaFieldState>; attempted?: boolean; showProblems?: ReadonlySet<string>; payload: PreviewPayload; onValue: OnValue; slot?: { id: string; content: ReactNode }; placed?: Record<string, ReactNode>; upload?: (files: File[], field?: ChatField) => Promise<void>; loadOptions?: (source: PickSource) => Promise<PickRow[]>; values: Record<string, unknown> }

const pad = (number: number) => String(number).padStart(2, '0');
/** The time zone of the signed-in user's Pega profile (as Pega's own DateTime field uses it: SDK field/DateTime
 *  DateTime.js), else Pega's time zone in use, else the browser's. Live on 26.1: profile America/New_York while the
 *  browser was Europe/London (probe 6, 2026-11-27). */
export function pegaTimeZone(pcore: any = (globalThis as any).PCore): string {
  try { const zone = pcore?.getEnvironmentInfo?.()?.getTimeZone?.() || pcore?.getLocaleUtils?.()?.getTimeZoneInUse?.(); if (zone) return String(zone); } catch { /* not in Pega */ }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
/** How far a time zone's clock is ahead of UTC at an instant, in ms. */
function zoneOffset(instant: number, zone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - Math.floor(instant / 1000) * 1000;
}
/** A Pega DateTime (ISO, e.g. 2026-11-19T09:30:00.000Z) as the "YYYY-MM-DDTHH:mm" a datetime-local input shows, in the
 *  Pega profile's time zone. */
export function localDateTime(stored: unknown, zone: string = pegaTimeZone()): string {
  if (typeof stored !== 'string' || !stored) return '';
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(stored)) return stored;
  const date = new Date(/^\d{8}T\d{6}/.test(stored) ? stored.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(?:\.(\d+))?\s*(?:GMT|Z)?$/, '$1-$2-$3T$4:$5:$6Z') : stored);
  if (Number.isNaN(date.getTime())) return '';
  const shown = new Date(date.getTime() + zoneOffset(date.getTime(), zone));
  return `${shown.getUTCFullYear()}-${pad(shown.getUTCMonth() + 1)}-${pad(shown.getUTCDate())}T${pad(shown.getUTCHours())}:${pad(shown.getUTCMinutes())}`;
}
/** What a date-time or time input writes, in Pega's own format: an ISO date-time (like the SDK's DateTime) or HH:mm:ss. */
export function pegaDateTime(type: 'datetime' | 'time', input: string, zone: string = pegaTimeZone()): string {
  if (!input) return '';
  if (type === 'time') return /^\d\d:\d\d$/.test(input) ? `${input}:00` : input;
  // The typed wall-clock time is read in the Pega profile's zone (not the browser's), then sent as ISO UTC, as the SDK.
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(input);
  if (!match) return '';
  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0));
  let instant = wall - zoneOffset(wall, zone);
  const second = zoneOffset(instant, zone);
  if (second !== zoneOffset(wall, zone)) instant = wall - second; // around a daylight-saving change
  return new Date(instant).toISOString();
}

/** A studio value if it fits the control, else the field's own default. */
function initial(item: PreviewNode, stored: unknown, live = false): unknown {
  if (item.kind === 'slider') {
    if ((typeof stored === 'number' || (typeof stored === 'string' && stored.trim())) && Number.isFinite(Number(stored))) return Number(stored);
    // On a real case an empty property stays empty: the design's sample there looked like a chosen value that Pega did
    // not have (live 2026-12-29: 40 shown, nothing saved).
    return live && item.property ? undefined : withinScale(item.value, scaleOf(item));
  }
  if (item.kind === 'checkbox' || item.kind === 'switch') return stored === true;
  if (item.kind === 'date' && item.options?.type === 'datetime') return localDateTime(stored);
  if (item.kind === 'date' && item.options?.type === 'time') return typeof stored === 'string' && /^\d\d:\d\d/.test(stored) ? stored.slice(0, 5) : '';
  // Live case values can be numbers (Integer/Decimal properties); inputs show them as text.
  return typeof stored === 'string' ? stored : typeof stored === 'number' && Number.isFinite(stored) ? String(stored) : '';
}

/** An option's Test ID: "<Property>:<saved value>", as the published template names it (Cosmos adds its own suffix). */
const optionTestId = (item: PreviewNode, option: string) => (item.property ? { testId: `${item.property}:${option}` } : {});
/** attempted: Pega's Submit ran and a check failed, so every field shows its problem (not only the ones changed). */
/** warning: the field's "warn when" message while it holds (Pega '25+ field warning): Cosmos' warning status, never a
 *  problem (Submit goes on), not while read-only or while the field has a problem. */
function Field({ item, stored, onValue, rule, loadOptions, attempted = false, values, warning = '', live = false }: { live?: boolean; item: PreviewNode; stored: unknown; onValue: OnValue; rule?: RuleState; loadOptions?: (source: PickSource) => Promise<PickRow[]>; attempted?: boolean; values?: Record<string, unknown>; warning?: string }) {
  const [value, setValue] = useState<unknown>(() => initial(item, stored, live));
  const { choices, status } = useChoices(item, loadOptions, values);
  const [touched, setTouched] = useState(false);
  // The value this field last wrote (or opened with). A different stored value came from elsewhere (Pega's own field,
  // a refresh, a data transform): the field shows it (R6). Its own write coming back changes nothing, so a half-typed
  // entry is never overwritten by the value it is about to replace.
  const written = useRef<unknown>(stored);
  const storedKey = JSON.stringify(stored ?? null);
  useEffect(() => {
    if (JSON.stringify(written.current ?? null) === storedKey) return;
    written.current = stored;
    setValue(initial(item, stored, live));
  }, [storedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (next: unknown) => { written.current = next; if (item.property) onValue(item.property, next); };
  const set = (next: unknown) => { setValue(next); setTouched(true); write(next); };
  // Rules: required/read-only as their conditions say now; a value that fails a check shows Cosmos' error status.
  const required = rule ? rule.required : item.required;
  const problem = (item.rules || required) && (touched || attempted) && !rule?.readOnly ? valueProblem(value, item.rules?.check, required, item.text) : '';
  // Cosmos draws helper text under a field from `info`; the ⓘ more information follows the field.
  const warned = !problem && !rule?.readOnly ? warning : '';
  const helper = problem || warned || (CHOICE_KINDS.has(item.kind) && status) || (typeof item.helper === 'string' && item.helper ? item.helper.slice(0, 400) : '');
  // Test ID: the bound property, as the published template and Pega's own fields name it ("<Property>:select:control").
  const common = { label: item.text, required, name: item.property || item.id, ...(item.property ? { testId: item.property } : {}), ...(rule?.readOnly ? { readOnly: true } : {}), ...(problem ? { status: 'error' as const } : warned ? { status: 'warning' as const } : {}), ...(helper ? { info: helper } : {}) };
  switch (item.kind) {
    case 'input': {
      // The field's Type (studio Properties → Options): number, currency, percentage, email, phone, URL.
      const type = String(item.options?.type ?? 'text');
      const numeric = ['number', 'currency', 'percentage'].includes(type);
      // Scan: Pega's Scanner (camera button; typing works too), as the published field draws it.
      if (type === 'scan' && Scanner) return <Scanner {...common} placeholder={item.detail} value={(value as string) ?? ''} onChange={(next: string) => set(next)} onScan={(next: string) => set(next)} />;
      // Pega's own number and currency fields are Cosmos NumberInput / CurrencyInput: drawn the same here, so their test
      // IDs match the published template and Pega ("<Property>:number-input:control", src/test-ids.ts; seen live
      // 2026-12-04 on RC-22001). Each gives its value as a string. A phone stays a plain input: Cosmos PhoneInput adds a
      // default country code to what was typed ("+44 20 7946 0000" became "+1442079460000"), so its test ID is
      // "<Property>:input:control" here, unlike the published template's "phone-input".
      const asNumber = (next: string) => { const parsed = Number(next); return next !== '' && Number.isFinite(parsed) ? parsed : next; };
      const shown = value === undefined || value === null ? '' : String(value);
      if (type === 'number' || type === 'percentage') return <NumberInput {...common} placeholder={item.detail} value={shown} onChange={(next: string) => set(asNumber(next))} />;
      if (type === 'currency') return <CurrencyInput {...common} placeholder={item.detail} value={shown} onChange={(next: string) => set(asNumber(next))} />;
      const text = <Input {...common} type={numeric ? 'number' : type === 'phone' ? 'tel' : type === 'email' ? 'email' : type === 'url' ? 'url' : 'text'} placeholder={item.detail} value={value as string} onChange={event => set(numeric && event.target.value !== '' ? Number(event.target.value) : event.target.value)}
        onBlur={type === 'phone' ? event => { const tidy = event.target.value.replace(/^[\d\s().xX-]+$/, typed => typed.replace(/[\s().]/g, '')); if (tidy !== event.target.value) set(tidy); } : undefined} />;
      return hidesTyping(item) ? <Sensitive label={item.text}>{text}</Sensitive> : text;
    }
    case 'textarea': {
      const area = item.options?.voice === true && SpeechButton && useSpeech
      ? <VoiceTextArea field={{ ...common, placeholder: item.detail }} value={(value as string) ?? ''} set={set} />
      : <TextArea {...common} placeholder={item.detail} value={value as string} onChange={event => set(event.target.value)} />;
      return item.options?.rewrite === true && rule?.readOnly !== true ? <div>{area}<RewriteText label={item.text} value={String(value ?? '')} set={set} /></div> : area;
    }
    case 'date': if (item.options?.type === 'datetime' || item.options?.type === 'time') {
      // The input shows local time; Pega gets its own format (ISO date-time / HH:mm:ss), as its SDK fields send it.
      const type = item.options.type;
      // Editing stays the native input; with nothing else to say under it, the value is shown in Pega's locale there.
      const inLocale = type === 'time' || helper ? '' : formatDateTime(value);
      return <Input {...common} {...(inLocale ? { info: inLocale } : {})} type={type === 'time' ? 'time' : 'datetime-local'} value={value as string} onChange={event => { setValue(event.target.value); setTouched(true); write(pegaDateTime(type, event.target.value)); }} />;
    }
      // Cosmos reports a half-typed or impossible date with state 'incomplete' / 'invalid' and a raw locale string in
      // valueAsISOString: only a complete date is written (Pega would refuse the fragment, failing the whole Submit).
      // Without help text Cosmos writes the date format under the field, which its empty parts (DD / MM / YYYY) already show.
      return <DateInput {...common} info={helper || ''} value={(value as string) || undefined} onChange={({ valueAsISOString, state }: { valueAsISOString?: string; state?: string }) => { if (state) return; set(valueAsISOString ? valueAsISOString.slice(0, 10) : ''); }} />;
    case 'select': return <Select {...common} value={value as string} onChange={event => set(event.target.value)}>
      <Option value=''>Select…</Option>
      {/* The value stays in sight while its choices load again, or when they no longer hold it. */}
      {value !== '' && value !== undefined && value !== null && !choices.some(choice => choice.value === String(value)) && <Option value={String(value)} disabled>{choices.length || !status.startsWith('Loading') ? `${String(value)} (not available)` : String(value)}</Option>}
      {choices.map(choice => <Option key={choice.value} value={choice.value}>{choice.label}</Option>)}
    </Select>;
    case 'checkbox': return <Checkbox {...common} checked={value === true} onChange={event => set(event.target.checked)} />;
    // Cosmos' Switch has no read-only or required: read-only locks it (disabled), required marks the label and the
    // problem shows below it (a required switch must be on, as Pega's required checkbox).
    case 'switch': return <>
      <Switch label={required ? `${item.text} *` : item.text} on={value === true} disabled={rule?.readOnly === true} onChange={event => { if (!rule?.readOnly) set(event.target.checked); }} />
      {problem ? <Text status='error' role='alert'>{problem}</Text> : warned ? <Text status='warning' role='status'>⚠ {warned}</Text> : null}
    </>;
    case 'radio': return <RadioButtonGroup {...common} onChange={event => set(event.target.value)}>
      {choices.map(choice => <RadioButton key={choice.value} label={choice.label} value={choice.value} checked={value === choice.value} {...optionTestId(item, choice.value)} onChange={() => undefined} />)}
    </RadioButtonGroup>;
    // Segmented choice: Cosmos has no toggle group, so an inline radio group keeps it a real, editable field.
    case 'togglegroup': return <RadioButtonGroup {...common} inline onChange={event => set(event.target.value)}>
      {choices.map(choice => <RadioButton key={choice.value} label={choice.label} value={choice.value} checked={value === choice.value} {...optionTestId(item, choice.value)} onChange={() => undefined} />)}
    </RadioButtonGroup>;
    case 'slider': { const scale = scaleOf(item); const unset = value === undefined;
      return <Slider {...common} {...(unset ? { showInput: false, info: helper || 'No value yet' } : {})} min={scale.min} max={scale.max} step={scale.step} value={unset ? scale.min : value as number} onChange={next => set(next)} />; }
    default: return null;
  }
}

/** Rating, tags and range bound to properties write the case (R1), as the published template's fields do: a rating is a
 *  number, tags are one text value with one tag per line (pega-fields.ts addTag joins with "\n"), a range writes its
 *  property and the part's "Upper value property". Cosmos' Rating only displays, so the choice is an inline radio group
 *  (as the toggle group). Values come from the case (context.values), never from the sample. */
const BOUND_RICH = new Set(['rating', 'tags', 'range']);
function BoundRich({ item, context, rule }: { item: PreviewNode; context: Context; rule?: RuleState }) {
  const stored = context.values[item.property];
  // Read-only (the design's "read-only when" or Pega's own) locks it; required follows the rules too.
  const locked = rule?.readOnly === true;
  const required = rule ? rule.required : item.required;
  const [touched, setTouched] = useState(false);
  const write = (property: string, next: unknown) => { if (property && !locked) { setTouched(true); context.onValue(property, next); } };
  // Required and value checks show their message as the other fields do: after a change, or once Submit was refused
  // (pilot P-9: a required rating refused Submit with no message).
  const attempted = context.attempted || Boolean(item.property && context.showProblems?.has(item.property));
  const empty = item.kind === 'rating' ? !Number(stored) : stored === undefined || stored === null || stored === '';
  const problem = (item.rules || required) && (touched || attempted) && !locked ? valueProblem(empty ? '' : stored, item.rules?.check, required, item.text) : '';
  const status = problem ? { status: 'error' as const, info: problem } : {};
  const title = <Text variant='h3'>{item.text}{required && <span aria-hidden='true' className='cp-required'> *</span>}</Text>;
  if (item.kind === 'rating') {
    const max = Number(item.options?.max) || 5;
    const value = Number(stored) || 0;
    // The choice group carries the visible label (with Cosmos' required mark and the problem under it); a visually hidden
    // label beside a separate heading was reported clipped (pilot P-10). The stars show the chosen value.
    return <div className='cp-stack' style={{ gap: 6 }}>
      <RadioButtonGroup label={item.text} inline disabled={locked} required={required} {...status} {...(item.property ? { testId: item.property } : {})} onChange={event => write(item.property, Number(event.target.value))}>
        {Array.from({ length: max }, (_, index) => String(index + 1)).map(choice => <RadioButton key={choice} label={choice} value={choice} checked={value === Number(choice)} {...optionTestId(item, choice)} onChange={() => undefined} />)}
      </RadioButtonGroup>
      <Rating value={Math.min(value, max)} maxRating={max} readOnly aria-label={`${item.text}: ${value} of ${max}`} />
    </div>;
  }
  if (item.kind === 'tags') {
    const text = typeof stored === 'string' ? stored : '';
    return <TextArea label={item.text} required={required} readOnly={locked} {...(item.property ? { testId: item.property } : {})} info='One tag per line' {...status} value={text} onChange={event => write(item.property, event.target.value)} />;
  }
  // range
  const upper = typeof item.options?.upperProperty === 'string' ? item.options.upperProperty.replace(/^@P\s+/, '').replace(/^\./, '') : '';
  // The part's scale (Minimum, Maximum, Step), as the published template's settings; an empty end starts at its end of the scale.
  // With no value stored the reading says "—" (as the exported app does), not the minimum the slider rests on: a required
  // range then shows "—" with its "is required" message instead of a value that looks chosen (pilot P-9 review).
  const scale = scaleOf(item);
  const hasLow = Number.isFinite(Number(stored)) && stored !== '' && stored !== undefined && stored !== null;
  const low = hasLow ? Number(stored) : scale.min;
  const upperStored = upper ? context.values[upper] : undefined;
  const high = Number.isFinite(Number(upperStored)) && upperStored !== '' && upperStored !== undefined && upperStored !== null ? Number(upperStored) : scale.max;
  return <div className='cp-stack' style={{ gap: 8 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>{title}<Text variant='secondary'>{!hasLow ? '—' : upper ? `${low} – ${high}` : String(low)}</Text></div>
    <Slider label={`${item.text}: lowest`} min={scale.min} max={scale.max} step={scale.step} value={low} showProgress disabled={locked} required={required} {...(item.property ? { testId: item.property } : {})} onChange={(next: number) => write(item.property, upper ? Math.min(next, high) : next)} />
    {upper && <Slider label={`${item.text}: highest`} min={scale.min} max={scale.max} step={scale.step} value={high} showProgress disabled={locked} testId={upper} onChange={(next: number) => write(upper, Math.max(next, low))} />}
    {problem && <Text status='error' role='alert'>{problem}</Text>}
  </div>;
}

function TabsNode({ item }: { item: PreviewNode }) {
  const tabs = lines(item.detail).map((line, index) => { const at = line.indexOf('|'); const name = (at < 0 ? line : line.slice(0, at)).trim(); const body = at < 0 ? '' : line.slice(at + 1).trim(); return { id: String(index), name, body: body || item.text }; });
  const [current, setCurrent] = useState('0');
  if (!tabs.length) return <Text variant='secondary'>{item.text}</Text>;
  const open = tabs.find(tab => tab.id === current) ?? tabs[0];
  return <div className='cp-tabs'>
    <Tabs tabs={tabs.map(tab => ({ name: tab.name, id: tab.id }))} currentTabId={current} onTabClick={setCurrent} />
    <div className='cp-tab-body'><Text>{open.body}</Text></div>
  </div>;
}

function AccordionNode({ item }: { item: PreviewNode }) {
  const sections = lines(item.detail).map(line => { const at = line.indexOf('|'); const title = (at < 0 ? line : line.slice(0, at)).trim(); const body = at < 0 ? '' : line.slice(at + 1).trim(); return { title, body: body || item.text }; });
  const [open, setOpen] = useState(0);
  return <div className='cp-accordion'>
    {sections.map((section, index) => <div key={index} className='cp-accordion-item'>
      <button type='button' aria-expanded={open === index} onClick={() => setOpen(open === index ? -1 : index)}>
        <span>{section.title}</span><span aria-hidden='true'>{open === index ? '−' : '+'}</span>
      </button>
      <ExpandCollapse collapsed={open !== index}><div className='cp-accordion-body'><Text variant='secondary'>{section.body}</Text></div></ExpandCollapse>
    </div>)}
  </div>;
}

const statusVariant = (item: PreviewNode): 'success' | 'urgent' | 'warn' | 'pending' | 'info' => ({
  success: 'success', warning: 'warn', destructive: 'urgent', default: 'info', secondary: 'pending', outline: 'pending'
} as const)[item.variant as 'success'] ?? ({ green: 'success', red: 'urgent', amber: 'warn', purple: 'info' } as const)[item.tone as 'green'] ?? 'pending';
const textStatus = { green: 'success', amber: 'warning', red: 'error' } as const;
/** `{.Property}` (and `{@P .Property}`) in designed text shows the case's value, as in published templates (an unknown
 *  property shows nothing). Inside a record layout leaf() reads `{.Property}` from the record instead (recordText). */
export const withCaseValues = (text: string, values: Record<string, unknown> | undefined): string =>
  text.replace(/\{(?:@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found, property: string) => {
    const value = values?.[property];
    return value === undefined || value === null ? '' : String(value);
  });

/** Fixed choices ("label" or "label|value" per line, as src/pega-fields.ts fixedChoices): the label a saved key shows. */
function fixedChoiceLabel(item: PreviewNode, key: string): string {
  for (const line of item.detail.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean)) {
    const at = line.indexOf('|');
    if (at < 0) { if (line === key) return line; continue; }
    if (line.slice(at + 1).trim() === key) return line.slice(0, at).trim();
  }
  return key;
}
const FIXED_CHOICE_KINDS = new Set(['select', 'radio', 'togglegroup', 'multiselect', 'checkboxgroup']);
/** A case value as text for a read-only line. */
export function readOnlyText(item: PreviewNode, value: unknown): string {
  if (value === undefined || value === null || value === '' || typeof value === 'object') return '–';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (item.kind === 'date' && item.options?.type === 'datetime') return localDateTime(value).replace('T', ' ') || String(value);
  // Fixed-choice labels only when the field uses its own lines; a field sourced from a data page shows the saved value.
  const dataPageSourced = Boolean(String(item.options?.dataPageName ?? '').trim());
  if (item.kind === 'tags' && typeof value === 'string' && !dataPageSourced) {
    const tags = value.split(/\r?\n/).map(tag => tag.trim()).filter(Boolean);
    if (tags.length) return tags.map(tag => fixedChoiceLabel(item, tag)).join(', ');
  }
  if (FIXED_CHOICE_KINDS.has(item.kind) && typeof value === 'string' && !dataPageSourced) return fixedChoiceLabel(item, value);
  return String(value);
}
/** As the studio's field-types.ts hidesTyping. */
const hidesTyping = (item: PreviewNode) => item.kind === 'input' && item.options?.sensitive === true && ['text', 'email', 'phone'].includes(String(item.options?.type ?? 'text'));
/** One field of a review step: its label and the case value (Pega's DETAILS template shows fields this way). */
function ReadOnlyLine({ item, value }: { item: PreviewNode; value: unknown }) {
  const text = readOnlyText(item, value);
  return <dl className='cp-readonly'><dt>{item.text || item.property}</dt><dd>{hidesTyping(item) && text !== '–' ? <Sensitive label={item.text}><span>{text}</span></Sensitive> : text}</dd></dl>;
}
/** Bound displays that show a number (the published template's value setting is their reading). */
const NUMBER_DISPLAYS = new Set(['progress', 'progressring', 'counter', 'sentiment']);
const httpsOnly = (value: unknown): string => (typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(value.trim()) ? value.trim() : '');
/** A display bound to a property inside a record layout, with the record's value where the published template puts
 *  it: a reading for bars, rings, counters and sentiment, the address for a picture or video, the words otherwise
 *  (metric, badge, avatar name). Plain values only; a missing one keeps the design. Hero and alert keep the design
 *  here (their template value is a banner picture or a tone). */
export function fromRecord(item: PreviewNode, record: RecordRow): PreviewNode {
  return withValue(item, item.recordProperty ? recordScalar(record, item.recordProperty) : undefined);
}
type CaseTone = 'success' | 'urgent' | 'warn' | 'pending' | 'info';
/** The design's own tone for a case value ("Approved=success" per line or comma; src/pega-bound-display.ts toneMap). */
function listedTone(value: string, tones: unknown): CaseTone | undefined {
  for (const line of String(tones ?? '').split(/[\n,]/)) {
    const [name, tone] = line.split('=').map(part => part.trim());
    if (name === value && ['success', 'urgent', 'warn', 'pending', 'info'].includes(tone)) return tone as CaseTone;
  }
  return undefined;
}
/** Pega's usual status words, bad news first, as the published template reads them (src/pega-bound-display.ts WORDS). */
export function wordTone(value: string): CaseTone | undefined {
  if (/reject|fail|overdue|error|cancel|urgent|withdraw|denied|declin|disapprov|invalid|abandon|revok|fraud/i.test(value)) return 'urgent';
  if (/\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved|valid)|duplicate/i.test(value)) return 'pending';
  if (/resolved|complete|approved|closed|done|valid|yes/i.test(value)) return 'success';
  if (/pending|wait|review|hold/i.test(value)) return 'pending';
  return /new|open/i.test(value) ? 'info' : undefined;
}
/** The studio's banner tone for a case value: the design's list ("pending" is information), then the words ("pending" is a
 *  warning, "new" says nothing), else as designed; as the published Banner. */
function bannerTone(value: string, item: PreviewNode): string {
  const listed = listedTone(value, item.options?.tones);
  if (listed) return { success: 'green', urgent: 'red', warn: 'amber', pending: 'purple', info: 'purple' }[listed];
  const word = wordTone(value);
  return word && word !== 'info' ? { success: 'green', urgent: 'red', warn: 'amber', pending: 'amber' }[word] : item.tone;
}
/** A bound display outside a record layout: the case's value, or a dash while it has none (as the published template). */
export function fromCase(item: PreviewNode, value: unknown): PreviewNode {
  // A metric or badge keeps its label beside the value (the published template's label + value).
  const labelled = (shown: string) => (item.kind === 'metric' || item.kind === 'badge' ? { ...item, detail: item.text, text: shown } : { ...item, text: shown });
  if (value === undefined || value === null || value === '' || typeof value === 'object') {
    if (item.kind === 'hero' || item.kind === 'alert' || NUMBER_DISPLAYS.has(item.kind)) return item;
    return item.kind === 'image' || item.kind === 'video' ? { ...item, detail: '' } : labelled('—');
  }
  if (item.kind === 'metric' || item.kind === 'badge') return labelled(String(value));
  if (item.kind === 'alert') return { ...item, tone: bannerTone(String(value).trim(), item) };
  return withValue(item, value as string | number | boolean);
}
function withValue(item: PreviewNode, value: string | number | boolean | undefined): PreviewNode {
  if (value === undefined || item.kind === 'hero' || item.kind === 'alert') return item;
  if (NUMBER_DISPLAYS.has(item.kind)) return Number.isFinite(Number(value)) ? { ...item, value: Number(value) } : item;
  if (item.kind === 'image' || item.kind === 'video') return { ...item, detail: httpsOnly(value) };
  return { ...item, text: String(value) };
}
const FIELD_KINDS = new Set(['input', 'textarea', 'date', 'select', 'checkbox', 'switch', 'radio', 'slider', 'togglegroup']);

function leaf(designed: PreviewNode, context: Context, rule?: RuleState): ReactNode {
  const { payload, onValue, slot } = context;
  const { page } = payload;
  // Warn only (Pega '25+ field warning): the design's "warn when" with the same values and When results as its rules.
  const warning = designed.rules && !rule?.readOnly ? fieldWarning(designed.rules, property => context.values[property], context.when) : '';
  // Inside a record layout "{.Property}" is the record's value and "{@P .Property}" the case's (StudioRecord recordText).
  const { record } = context;
  const fill = (text: string) => record ? recordText(text, record, property => payload.values?.[property]) : withCaseValues(text, payload.values);
  // A display bound to a property inside a record layout shows the record's value, as the published template does.
  const bound = record ? fromRecord(designed, record) : designed.boundProperty ? fromCase(designed, payload.values?.[designed.boundProperty]) : designed;
  const photo = record && designed.recordPhoto ? httpsOnly(recordScalar(record, designed.recordPhoto)) : '';
  // Every part's own words (titles, headings, banners, labels) show case values for {.Property}, as published templates do.
  const item = /\{(@P\s+)?\./.test(`${bound.text}\n${bound.detail}`) ? { ...bound, text: fill(bound.text), detail: fill(bound.detail) } : bound;
  if (context.pegaConnect) { const live = livePart(item, context.pegaConnect, context.readOnly ? undefined : context.onValue, record); if (live) return live; }
  if (context.readOnly && item.property && (FIELD_KINDS.has(item.kind) || BOUND_RICH.has(item.kind))) {
    const line = <ReadOnlyLine item={item} value={context.values[item.property]} />;
    // More information (ⓘ) in a read-only view only when Pega's feature flag pyEnableAdditionalInfoIconForDetailsView is on
    // (Constellation 101 C5), as the published field components do (src/pega-fields.ts).
    return typeof item.info === 'string' && item.info && infoInReadOnly() ? <div className='cp-stack' style={{ gap: 4 }}>{line}
      <details className='cp-info'><summary aria-label={`More information about ${item.text}`}>ⓘ More information</summary><p style={{ margin: '4px 0 0' }}>{item.info.slice(0, 400)}</p></details></div> : line;
  }
  if (item.widget) return <WidgetNode item={item} context={context} />;
  switch (item.kind) {
    // Under Pega's own title (h2), as the published template draws them.
    case 'heading': if (item.level) return <Text variant={item.level === 'page' ? 'h2' : item.level === 'section' ? 'h3' : 'h4'} className='cp-level'>{fill(item.text)}</Text>;
      return <Text variant='h2'>{fill(item.text)}</Text>;
    case 'text': return <Text variant={item.tone === 'neutral' ? 'secondary' : 'primary'} status={textStatus[item.tone as 'green']}
      style={item.tone === 'purple' ? { color: page.primary, fontWeight: 600 } : undefined}>{fill(item.text)}</Text>;
    case 'metric': return <div className='cp-metric'><Text variant='secondary'>{fill(item.detail)}</Text><Text variant='h1' status={textStatus[item.tone as 'green']}>{fill(item.text)}</Text></div>;
    case 'badge': return item.boundProperty
      ? <span className='cp-bound'>{item.text === '—' ? <Text variant='secondary'>—</Text>
        : <Status variant={listedTone(item.text, item.options?.tones) ?? wordTone(item.text) ?? 'warn'} aria-label={`${item.detail}: ${item.text}`}>{item.text}</Status>}</span>
      : <Status variant={statusVariant(item)}>{fill(item.text)}</Status>;
    case 'button': {
      const variant = item.variant || (item.tone === 'neutral' ? 'outline' : item.tone === 'red' ? 'destructive' : 'default');
      if (variant === 'destructive') return <DangerButton primary label={item.text} />;
      return <Button variant={({ default: 'primary', secondary: 'secondary', outline: 'secondary', ghost: 'simple', link: 'link' } as const)[variant as 'default'] ?? 'primary'}>{item.text}</Button>;
    }
    case 'divider': return <hr className='cp-divider' />;
    case 'input': case 'textarea': case 'date': case 'select': case 'checkbox': case 'switch': case 'radio': case 'slider': case 'togglegroup':
      return typeof item.info === 'string' && item.info ? <div className='cp-stack' style={{ gap: 4 }}>
        <Field live={context.writable === true} item={item} stored={item.property ? payload.values?.[item.property] : undefined} onValue={onValue} rule={rule} loadOptions={context.loadOptions} values={context.values} warning={warning} attempted={context.attempted || Boolean(item.property && context.showProblems?.has(item.property))} />
        <details className='cp-info'><summary aria-label={`More information about ${item.text}`}>ⓘ More information</summary><p style={{ margin: '4px 0 0' }}>{item.info.slice(0, 400)}</p></details>
      </div> : <Field live={context.writable === true} item={item} stored={item.property ? payload.values?.[item.property] : undefined} onValue={onValue} rule={rule} loadOptions={context.loadOptions} values={context.values} warning={warning} attempted={context.attempted || Boolean(item.property && context.showProblems?.has(item.property))} />;
    case 'tabs': return <TabsNode item={item} />;
    case 'accordion': return <AccordionNode item={item} />;
    case 'table': {
      const [head = [], ...rows] = cells(item.detail);
      return <div className='cp-scroll'><Table title={item.text} columns={head.map((label, index) => ({ label, noWrap: true, renderer: `c${index}` as 'id' }))}
        data={rows.map((row, index) => ({ id: index, ...Object.fromEntries(head.map((_, column) => [`c${column}`, row[column] ?? ''])) }))} /></div>;
    }
    case 'avatar': return <div className='cp-avatar'><Avatar name={item.text || '?'} {...(photo ? { imageSrc: photo } : {})} /><div><Text>{item.text}</Text><br /><Text variant='secondary'>{item.detail}</Text></div></div>;
    case 'timeline': return <ol className='cp-timeline' aria-label={item.text}>{lines(item.detail).map((entry, index) => {
      const [title, time = ''] = entry.split('|').map(part => part.trim());
      return <li key={index}><Text>{title}</Text><br /><Text variant='secondary'>{time}</Text></li>;
    })}</ol>;
    case 'alert': return <Banner variant={item.tone === 'red' ? 'urgent' : item.tone === 'green' ? 'success' : item.tone === 'amber' ? 'warning' : 'info'}
      headingText={item.text} messages={item.detail ? [item.detail] : [item.text]} />;
    case 'progress': { const value = Math.min(100, Math.max(0, item.value)); return <div className='cp-progress'>
      <div className='cp-progress-label'><Text>{item.text}</Text><Text variant='secondary'>{value}%</Text></div>
      <Progress variant='bar' placement='inline' value={value} maxValue={100} />
    </div>; }
    case 'region': if (slot) return item.id === slot.id ? <div className='cp-slot'>{slot.content}</div> : null;
      return <div className='cp-region'><Text variant='h3'>{item.name || 'Content region'}</Text><Text variant='secondary'>{item.detail}</Text><small>Pega content region</small></div>;
    case 'spacer': return <div style={{ height: item.height || 32 }} />;
    default: {
      // Live (runner): an attachment area (no property) attaches its files to the case, as the published template does.
      if (item.kind === 'fileupload' && !item.property && context.upload && context.writable) return <UploadLive item={item} upload={context.upload} />;
      // Live (runner): an inline edit whose lines name case properties shows and changes the case's values.
      if (item.kind === 'inlineedit' && context.writable && cosmos26Kinds.has('inlineedit') && inlineEditProperties(item).length) return <InlineEditLive item={item} values={context.values} onValue={onValue} />;
      // Live (runner): a rating, tags or range bound to a property is a real field; otherwise its sample shows.
      if (BOUND_RICH.has(item.kind) && item.property && context.writable) return <BoundRich item={item} context={context} rule={rule} />;
      // A gauge bound to a property reads the case's value when there is one (else its sample reading).
      const caseReading = item.kind === 'gauge' && item.property ? Number(context.values[item.property]) : NaN;
      // A classification marking bound to a property shows the case's value (else the designed marking).
      const marking = item.kind === 'classification' && item.property ? context.values[item.property] : undefined;
      const shown = typeof marking === 'string' || typeof marking === 'number' ? (String(marking).trim() ? { ...item, text: String(marking) } : item) : item;
      const cosmos = cosmosRich(Number.isFinite(caseReading) ? { ...item, options: { ...item.options, reading: caseReading } } : shown);
      if (cosmos) return cosmos;
      // Your React component: run in the studio's sandbox frame with the case's (or the record's) values.
      // Values: the record (inside a record layout), else the step's field values, else the case itself (getPConnect's
      // getValue): Pega sends the whole case content even for properties that are not fields of the step's view
      // (seen live 2026-12-03: EstimatedPreparationTime on ApproveRecipe).
      if (item.react) {
        const fromCase = context.pegaConnect ? pegaCaseValue(context.pegaConnect) : undefined;
        // Its first Pega property is written on a step the runner can write (not in a record or a read-only view): the same
        // onValue path as the runner's other bound parts (StudioTemplate → updateFieldValue).
        const first = Object.values(item.react.properties)[0];
        const onSet = first && !record && context.writable && !context.readOnly ? (value: string | number | boolean) => context.onValue(first, value) : undefined;
        return <SandboxComponent spec={item.react} read={property => (record ? recordScalar(record, property) : context.values[property] ?? fromCase?.(property))} onSet={onSet} />;
      }
      // {.Property} in drawn markup (your template components, text): the record, else the step's field values, else the
      // case itself (Pega sends the whole case content), as for React components above.
      const fromCaseHtml = context.pegaConnect ? pegaCaseValue(context.pegaConnect) : undefined;
      return item.html !== undefined && payload.css
        ? <SnapshotFrame html={htmlWithCaseValues(item.html, property => (record ? recordScalar(record, property) : context.values[property] ?? fromCaseHtml?.(property)), property => context.values[property] ?? fromCaseHtml?.(property))} title={item.name} css={payload.css} theme={payload.themeCss} />
        : <div className='cp-unsupported'><Text variant='secondary'>{item.name}</Text></div>;
    }
  }
}

/** Rich components in the design that have no Cosmos equivalent and keep the studio look. */
export function studioLookKinds(root: PreviewNode): string[] {
  const found = new Set<string>();
  // togglegroup is drawn as an editable Cosmos radio group (a field), not the studio look.
  const walk = (item: PreviewNode) => { if (item.html !== undefined && !cosmosRichKinds.has(item.kind) && item.kind !== 'togglegroup') found.add(item.name || item.kind); item.children.forEach(walk); };
  walk(root);
  return [...found];
}

/** Parts whose whole surface runs a target (Behaviour → When clicked; the studio drops it where it does not apply). */
const CLICK_KINDS = new Set(['metric', 'card', 'hero', 'avatar']);
/** A clickable part's props: a link opens, a case opens through Pega (Run in Pega); case actions run in Pega itself. */
function clickProps(item: PreviewNode, values: Record<string, unknown>, getPConnect?: () => any) {
  const target = CLICK_KINDS.has(item.kind) && typeof item.options?.target === 'string' ? withCaseValues(item.options.target.trim(), values) : '';
  if (!target) return {};
  const label = item.kind === 'metric' ? [item.detail, item.text].filter(Boolean).join(': ') || item.name : item.text || item.name;
  // With the view's PConnect (a published template's step) a case action opens on that case, as StudioClick does.
  // A target that cannot run here (Open this record) says why, in the part's ClickNote (below).
  const run = (element: Element) => { const note = pegaAct(getPConnect)(target, label); if (note) element.dispatchEvent(new CustomEvent(CLICK_NOTE_EVENT, { detail: note })); };
  return { role: 'button', tabIndex: 0, 'aria-label': label, 'data-click': target, onClick: (event: { currentTarget: Element }) => run(event.currentTarget),
    onKeyDown: (event: KeyboardEvent & { currentTarget: Element }) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(event.currentTarget); } } };
}

const CLICK_NOTE_EVENT = 'cp-click-note';
/** What a clickable part's click could not do here (Open this record in the runner), inside the part. A status region
 *  mounted empty with the part and filled after the click, so screen readers announce it (also on a repeat click); it
 *  empties when the part's target changes (another record). */
function ClickNote({ target }: { target: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [note, setNote] = useState('');
  useEffect(() => { setNote(''); }, [target]);
  useEffect(() => {
    const host = ref.current?.closest('[data-click]');
    if (!host) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listener = (event: Event) => { const text = String((event as CustomEvent<string>).detail ?? ''); setNote(''); if (timer) clearTimeout(timer); timer = setTimeout(() => setNote(text), 50); };
    host.addEventListener(CLICK_NOTE_EVENT, listener);
    return () => { host.removeEventListener(CLICK_NOTE_EVENT, listener); if (timer) clearTimeout(timer); };
  }, []);
  return <span ref={ref} role='status' className='cp-click-note'>{note}</span>;
}

function NodeView({ item, inFree, context }: { item: PreviewNode; inFree?: boolean; context: Context }) {
  // A record layout: the layout drawn with its record (once, or once per row), loaded through Pega in the runner, else
  // with its sample record (twice for a repeat); "@P" parameters read the case, "@R" the record around.
  if (item.record && containers.has(item.kind)) {
    const caseValue = context.pegaConnect ? pegaCaseValue(context.pegaConnect) : (property: string) => context.values[property];
    const { record: spec, ...layout } = item;
    return <StudioRecord spec={spec} load={context.pegaConnect && spec.dataPage ? pegaRecordLoader(context.pegaConnect) : undefined} caseValue={caseValue}>
      {record => <NodeView item={layout} inFree={inFree} context={{ ...context, record }} />}
    </StudioRecord>;
  }
  const designed = item.rules ? ruleState(item.rules, item.required, property => context.values[property], context.when) : undefined;
  // Pega's own conditions on the field the design replaces still hold: hidden if either hides it, required if either
  // requires it, read-only if either makes it so.
  const own = item.property ? context.pega?.[item.property] : undefined;
  const base = designed ?? { visible: true, required: item.required, readOnly: false };
  const rule = own ? { visible: base.visible && own.visible, required: base.required || own.required, readOnly: base.readOnly || own.readOnly } : designed;
  const explainable = !!context.explain && !!item.property && DESIGN_FIELD_KINDS.has(item.kind) && !context.readOnly;
  const explain = () => explainField({
    label: item.text || item.name, property: item.property, control: `Design ${item.kind}`, value: context.values[item.property],
    config: context.explain?.pegaConfig?.[item.property],
    // Pega's state here joins Read-only and Disabled (pegaStates): told to the explanation as one answer.
    pega: own ? { visible: own.visible, required: own.required, readOnlyOrDisabled: own.readOnly } : undefined, rules: item.rules, designRequired: item.required,
    get: property => context.values[property], when: context.when,
  });
  if (rule && !rule.visible) {
    // Explain on: a hidden field of the design is marked where it would be, with its Why? (nothing at all when off).
    if (!explainable) return null;
    return <div className='cp-node sr-explain-hidden-field' data-node-id={item.id}><span>Hidden: {item.text || item.property}</span><WhyButton label={item.text || item.property} explain={explain} /></div>;
  }
  const click = clickProps(item, context.values, context.pegaConnect);
  const box: CSSProperties = {
    width: item.width ? `${item.width}%` : undefined, minHeight: item.height || undefined,
    marginTop: item.marginTop || undefined, marginBottom: item.marginBottom || undefined,
    alignSelf: flexAlign[item.align], justifySelf: item.align === 'stretch' ? undefined : item.align,
    color: item.color || undefined, background: item.background || undefined,
    backgroundImage: [item.gradient, item.backgroundImage ? `${item.backgroundShade ? `linear-gradient(rgba(0,0,0,${item.backgroundShade / 100}), rgba(0,0,0,${item.backgroundShade / 100})), ` : ''}url("${item.backgroundImage}")` : ''].filter(Boolean).join(', ') || undefined,
    ...(item.backgroundImage ? { backgroundSize: 'cover', backgroundPosition: 'center' } : {}),
    // A gradient on a plain component gets room and rounded corners (as in the studio).
    ...(item.gradient && !containers.has(item.kind) && !['button', 'badge'].includes(item.kind) ? { padding: 16, borderRadius: 12 } : {}),
    ...(item.borderColor ? { border: `1px solid ${item.borderColor}` } : {})
  };
  if (inFree) Object.assign(box, { position: 'absolute', left: item.x, top: item.y, width: item.w || undefined, height: item.height || undefined, minHeight: undefined, marginTop: undefined, marginBottom: undefined, alignSelf: undefined, justifySelf: undefined });
  const placed = context.placed?.[item.id];
  if (placed === null) return null; // its fields are in Pega's form, drawn at another place (StudioTemplate arrangeRegions)
  if (placed !== undefined) {
    // Pega draws this one (its own control, set up in App Studio): at the designed place, in the designed width.
    const { color, background, backgroundImage, ...outer } = box;
    return <div className={`cp-node cp-placed cp-${item.kind}`} data-node-id={item.id} style={outer}>{placed}</div>;
  }
  // Pega's content goes in one region: another one, with nothing of its own, leaves no empty box behind.
  if (item.kind === 'region' && context.slot && context.slot.id !== item.id) return null;
  if (!containers.has(item.kind)) {
    // Buttons and badges carry the gradient themselves (not their full-width wrapper); other components with their own
    // background show it through their Cosmos card, and a custom text colour reaches Cosmos text.
    const pill = item.kind === 'button' || item.kind === 'badge';
    const style = pill && item.gradient ? { ...box, backgroundImage: undefined, ['--cp-gradient' as string]: item.gradient } : box;
    const classes = ['cp-node', `cp-${item.kind}`, item.fx ?? '', pill && item.gradient ? 'cp-gradient' : '', !pill && (item.gradient || item.background) ? 'cp-surface' : '', item.color ? 'cp-colored' : ''].filter(Boolean).join(' ');
    return <div className={explainable ? `${classes} sr-explain-field` : classes} data-node-id={item.id} style={style} data-tip={item.tooltip || undefined} aria-description={item.tooltip || undefined} {...click}>{leaf(item, context, rule)}{click['data-click'] ? <ClickNote target={click['data-click']} /> : null}{explainable && <WhyButton label={item.text || item.property} explain={explain} />}</div>;
  }
  // A review step shows a conversation's answers as label and value lines (its questions are its children), as the
  // published template's read-only display does.
  if (item.kind === 'conversation' && item.chat && !context.readOnly) return <div className='cp-node cp-conversation' data-node-id={item.id} style={{ ...box, padding: item.padding }}><ChatNode item={item} context={context} /></div>;
  const children = item.children.map(child => <NodeView key={child.id} item={child} inFree={item.kind === 'free'} context={context} />);
  const layout: CSSProperties = { gap: item.gap, padding: item.padding };
  if (item.kind === 'free') {
    return <div className='cp-node cp-free' data-node-id={item.id} data-free={item.scope} style={box}>
      <div className='cp-free-inner' style={{ ...layout, position: 'relative', minHeight: item.minHeight }}>{children}</div>
      {item.css && <style>{item.css}</style>}
    </div>;
  }
  // A step form inside Pega's assignment card: the screen-wide card (and the page around it) draw no frame of their own,
  // as the published template does (src/studio-export.ts frameless; live 26.1.1 2026-12-10/11, Motor Claims).
  if (context.frameless?.has(item.id) && item.kind !== 'row') {
    const { color, background, backgroundImage, border, ...outer } = box;
    return <div className="cp-node cp-frameless" data-node-id={item.id} style={outer} {...click}><div className='cp-stack' style={{ gap: item.gap }}>{children}{click['data-click'] ? <ClickNote target={click['data-click']} /> : null}</div></div>;
  }
  if (item.kind === 'card') {
    // The picture's size goes after `background`: an empty one clears it.
    const { color, background, backgroundImage, backgroundSize, backgroundPosition, border, ...outer } = box;
    return <Card className={`cp-node cp-card${item.color ? ' cp-colored' : ''}${item.fx ? ` ${item.fx}` : ''}`} data-tip={item.tooltip || undefined} aria-description={item.tooltip || undefined} data-node-id={item.id} style={{ ...outer, color, background, backgroundImage, backgroundSize, backgroundPosition, border }} {...click}>
      <CardContent><div className='cp-stack' style={layout}>{item.fold ? <StudioFold title={item.fold} heading={children[0]} t={pegaWords(context.pegaConnect)}><div className='cp-stack' style={{ gap: item.gap }}>{children.slice(1)}</div></StudioFold> : children}{click['data-click'] ? <ClickNote target={click['data-click']} /> : null}</div></CardContent>
    </Card>;
  }
  return <div className={`cp-node cp-${item.kind}${item.color ? ' cp-colored' : ''}${item.fx ? ` ${item.fx}` : ''}`} data-tip={item.tooltip || undefined} aria-description={item.tooltip || undefined} data-node-id={item.id} style={box}>
    <div className={item.kind === 'row' ? 'cp-row' : 'cp-stack'} style={{ ...layout, ...(item.kind === 'row' ? { gridTemplateColumns: item.grid } : {}) }}>{children}</div>
  </div>;
}

/** Page CSS for the non-Cosmos pieces (layout, region placeholder, accordion, timeline) in the design's colours. */
export const previewCss = (page: PreviewPayload['page']) => `${STUDIO_RECORD_CSS}
html,body{margin:0;background:${page.background};color:${page.foreground}}
.cp-page{box-sizing:border-box}
.cp-node{min-width:0;box-sizing:border-box}
.cp-click-note{display:block;font-size:.875rem;opacity:.85}
.cp-click-note:empty{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.cp-stack{display:flex;flex-direction:column;min-width:0}
.cp-row{display:grid;min-width:0}
.cp-card{min-width:0}
/* Cosmos' Switch fills the row, text at one end and toggle at the other: here the toggle comes first with its text beside
   it, as on the canvas and in every exported app (owner 2027-01-01). The icon sits half the track minus half itself in. */
.cp-switch input[role=switch] + label{width:fit-content;max-width:100%;height:auto;align-items:center;gap:.5rem;padding-inline:0}
.cp-switch input[role=switch] + label::before{position:static;flex:none}
.cp-switch input[role=switch] + label::after{inset-inline:.0625rem auto}
.cp-switch input[role=switch] + label > svg{inset-inline:.5rem auto}
.cp-metric{display:flex;flex-direction:column;gap:.25rem}
.cp-divider{border:0;border-top:1px solid ${page.border};margin:.25rem 0}
.cp-gradient>button,.cp-gradient>span,.cp-gradient>*>button{background-image:var(--cp-gradient)!important;border-color:transparent!important}
.cp-gradient.cp-colored>button,.cp-gradient.cp-colored>span,.cp-gradient.cp-colored>*>button{color:inherit!important}
.cp-surface>article,.cp-surface>*>article{background:transparent!important;box-shadow:none!important;border-color:transparent!important}
:is(h2,h3,h4).cp-level{zoom:1!important}
.cp-colored :is(h1,h2,h3,h4,h5,h6,p,span,strong,small,dd,dt,li,label){color:inherit!important}
.cp-region{border:1px dashed ${page.border};border-radius:.5rem;padding:1rem;display:flex;flex-direction:column;gap:.25rem}
.cp-region small{color:${page.muted}}
.cp-slot{min-width:0}
.cp-region:has(> .cp-slot),.cp-region.cp-placed{border:0;padding:0}
@supports selector(:not(:has(a))){.cp-card:not(:has(.cp-card)):has(.cp-form-whole:empty){display:none!important}}
.cp-placed:has(> .cp-form){grid-column:1/-1!important;width:100%!important;max-width:none!important}
.cp-node + .cp-slot:not(:empty){margin-top:1rem}
.cp-avatar{display:flex;align-items:center;gap:.75rem}
.cp-timeline{list-style:none;margin:0;padding:0 0 0 1rem;border-left:2px solid ${page.border}}
.cp-timeline li{position:relative;padding:0 0 .75rem .5rem}
.cp-timeline li::before{content:'';position:absolute;left:-1.45rem;top:.35rem;width:.6rem;height:.6rem;border-radius:50%;background:${page.primary}}
.cp-accordion-item{border-bottom:1px solid ${page.border}}
.cp-accordion-item button{all:unset;box-sizing:border-box;display:flex;justify-content:space-between;width:100%;padding:.75rem 0;cursor:pointer;font-weight:600}
.cp-accordion-item button:focus-visible{outline:2px solid ${page.primary};outline-offset:2px}
.cp-accordion-body{padding:0 0 .75rem}
.cp-tab-body{padding-top:.75rem}
.cp-progress{display:flex;flex-direction:column;gap:.5rem}
.cp-progress-label{display:flex;justify-content:space-between}
.cp-unsupported{border:1px dashed ${page.border};padding:.5rem;border-radius:.5rem}
.cp-details{display:grid;gap:.75rem 2rem}
.cp-scroll{max-width:100%;overflow-x:auto}
.cp-tone{display:inline-flex;align-items:center;gap:4px}.cp-tone-icon{flex:none}
.cp-sticky div:has(> table){max-height:28rem;overflow-y:auto}.cp-sticky thead th{position:sticky;top:0;z-index:1;background:${page.background};box-shadow:inset 0 -1px ${page.border}}
.cp-badges{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
.cp-case-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:.75rem}
.cp-skeleton{display:flex;gap:1rem;align-items:flex-start}
.cp-skeleton>:last-child{flex:1}
.cp-empty,.cp-ring{align-items:center;text-align:center}
.cp-ring>:first-child,.cp-ring>:first-child svg{width:5.5rem;height:5.5rem}
.cp-required{color:${page.primary}}
.cp-legend{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.25rem 1rem;font-size:.8rem}
.cp-legend li{display:flex;align-items:center;gap:.4rem}
.cp-legend li>span:first-child{width:.65rem;height:.65rem;border-radius:2px}
.cp-calendar{display:grid;grid-template-columns:repeat(7,1fr);gap:.25rem;text-align:center}
.cp-day{display:flex;align-items:center;justify-content:center;height:2rem;border-radius:.375rem}
.cp-day-event{background:${page.primary};color:#fff;font-weight:600}
.cp-events{list-style:none;margin:0;padding:.75rem 0 0;border-top:1px solid ${page.border};display:grid;gap:.4rem}
.cp-events li{display:flex;gap:.75rem;align-items:center}
.cp-carousel{display:flex;align-items:center;gap:.5rem}
.cp-dots{display:flex;justify-content:center;gap:.4rem;padding-top:.5rem}
.cp-dots button{all:unset;cursor:pointer;width:.45rem;height:.45rem;border-radius:999px;background:${page.border}}
.cp-dots button.on{width:1.1rem;background:${page.primary}}
.cp-dots button:focus-visible{outline:2px solid ${page.primary};outline-offset:2px}
.cp-media{display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;border-radius:.5rem;background:#1f2933}
.cp-media-empty{background:transparent;border:1px dashed ${page.border}}
.cp-play{display:flex;align-items:center;justify-content:center;width:3.5rem;height:3.5rem;border-radius:999px;background:#fff;color:#1f2933;font-size:1.25rem}
.cp-composer{display:flex;gap:.75rem;align-items:flex-start}
.cp-composer>:nth-child(2){flex:1}
.cp-feed{list-style:none;margin:0;padding:0;display:grid;gap:1rem}
.cp-feed li{display:flex;gap:.75rem;align-items:flex-start}
.cp-menu ul{list-style:none;margin:0;padding:0;display:flex;gap:.25rem}
.cp-menu-side{display:flex;flex-direction:column;gap:.75rem;height:100%}
.cp-menu-side ul{flex-direction:column;flex:1}
.cp-menu-side li>button{width:100%;justify-content:flex-start}
.cp-menu-top{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.cp-menu-top ul{flex:1;flex-wrap:wrap}
.cp-menu-end{margin-left:auto}
.cp-menu-side .cp-menu-end{margin:auto 0 0}
.cp-readonly{margin:0;display:flex;flex-direction:column;gap:.125rem}
.cp-readonly dt{color:${page.muted};font-size:.875rem}
.cp-readonly dd{margin:0}
.cp-studio-note{margin:0;padding:.75rem 1rem;border-top:1px dashed ${page.border};color:${page.muted};font:12px/1.5 system-ui,sans-serif}
`;

/** The first designed region that holds nothing else (one Pega already fills through `placed` is skipped). */
/** Pega's own fields inside the design (its content regions) are drawn by the runner's field components; here they take
 *  the look of the Cosmos controls beside them, from the same theme, as in the Work Portal, where all are Cosmos. A
 *  library chosen for a field (sc-lib-antd…) and colours set on it stay. */
export function pegaFieldCss(theme: ReturnType<typeof useTheme>): string {
  const { base, components } = theme, control = components['form-control'], label = components.label;
  const sizes = calculateFontSize(base['font-size'], base['font-scale']) as Record<string, string>;
  const alpha = Math.round(Number(base.transparency['transparent-3']) * 100);
  const color = label['foreground-color'] === 'auto' ? `color-mix(in srgb, ${readableColor(base.palette['primary-background'])} ${alpha}%, transparent)` : label['foreground-color'];
  const field = '.cp-page .sc-lib-shadcn';
  // Pega's search pickers (Material UI): the label above the box, like every other field. A table's search box stays.
  const mui = '.cp-page .MuiAutocomplete-root ';
  return `${field} .sc-input{border-radius:calc(${base['border-radius']} * ${control['border-radius']});box-shadow:none}
${field} .sc-input:not(.sc-readonly-box){background-color:${control['background-color']};color:${control['foreground-color']}}
${field} .sc-input:not(.sc-readonly-box):not([aria-invalid='true']):not(:focus-visible){border-color:${control['border-color']}}
${mui}.MuiInputLabel-root{position:static;transform:none;max-width:none;overflow:visible;margin-bottom:.25rem;color:${color};font-size:${sizes[label['font-size']]};font-weight:${label['font-weight']};line-height:1.4}
${mui}.MuiOutlinedInput-root{border-radius:calc(${base['border-radius']} * ${control['border-radius']});background-color:${control['background-color']};color:${control['foreground-color']};min-height:2.5rem}
${mui}.MuiOutlinedInput-notchedOutline{top:0}
${mui}.MuiOutlinedInput-notchedOutline legend{display:none}
${mui}.MuiOutlinedInput-root:not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline{border-color:${control['border-color']}}
${field} .sc-label{color:${color};font-size:${sizes[label['font-size']]};font-weight:${label['font-weight']}}`;
}
function PegaFieldLook() { return <style>{pegaFieldCss(useTheme())}</style>; }

const firstRegion = (item: PreviewNode, placed?: Record<string, ReactNode>): PreviewNode | undefined => placed?.[item.id] !== undefined ? undefined
  : item.kind === 'region' ? item : item.children.map(child => firstRegion(child, placed)).find(Boolean);

/** regions: live content for the design's content regions (drawn at the first one, else after the design); notes: the studio-look footnote. */
/** placed: Pega content drawn in place of designed components (by node id); loadOptions: records for pickers (data pages). */
export default function ConstellationPreview({ explain, payload, onValue = () => undefined, regions, placed, notes = true, upload, loadOptions, pega, attempted, showProblems, writable, pegaConnect, readOnly, when, stepForm }: { explain?: ExplainContext; stepForm?: boolean; when?: WhenResult; payload: PreviewPayload; onValue?: OnValue; regions?: ReactNode; placed?: Record<string, ReactNode>; notes?: boolean; upload?: (files: File[], field?: ChatField) => Promise<void>; loadOptions?: (source: PickSource) => Promise<PickRow[]>; pega?: Record<string, PegaFieldState>; attempted?: boolean; showProblems?: ReadonlySet<string>; writable?: boolean; pegaConnect?: () => any; readOnly?: boolean }) {
  const studio = notes ? studioLookKinds(payload.root) : [];
  const only = payload.root.children.length === 1 ? payload.root.children[0] : undefined;
  const frameless = stepForm ? new Set([payload.root.id, ...(only?.kind === 'card' ? [only.id] : [])]) : undefined;
  const region = regions === undefined ? undefined : firstRegion(payload.root, placed);
  const slot = region ? { id: region.id, content: regions } : undefined;
  // Values typed here (they win until written), over the current values (the studio's, or Pega's: fresh on every
  // render, R6). Never a copy of the values at open, which would hide later changes from rules.
  const [values, setValues] = useState<Record<string, unknown>>({});
  // A typed value gives way once Pega's value for that property changes (its own write coming back, or a change made
  // elsewhere): from then on the current value is Pega's.
  const seen = useRef<Record<string, string>>({});
  const currentKey = JSON.stringify(payload.values ?? {});
  useEffect(() => {
    const now = Object.fromEntries(Object.entries(payload.values ?? {}).map(([property, value]) => [property, JSON.stringify(value)]));
    const changed = (property: string) => (now[property] ?? 'null') !== (seen.current[property] ?? 'null');
    seen.current = now;
    setValues(typed => Object.keys(typed).some(changed) ? Object.fromEntries(Object.entries(typed).filter(([property]) => !changed(property))) : typed);
  }, [currentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const track: OnValue = (property, value) => { setValues(current => current[property] === value ? current : { ...current, [property]: value }); onValue(property, value); };
  return <Configuration theme={payload.theme as never}>
    <style>{previewCss(payload.page)}</style>
    <style>{payload.themeCss}</style>
    {(regions !== undefined || placed) && <PegaFieldLook />}
    {payload.styleCss ? <style>{payload.styleCss}</style> : null}
    {payload.fontHref && safeFontHref(payload.fontHref) ? <link rel='stylesheet' href={payload.fontHref} /> : null}
    <main className='cp-page' aria-label={`${payload.name} (Constellation preview)`}>
      <NodeView item={payload.root} context={{ explain, frameless, payload, onValue: track, slot, placed, upload, loadOptions, pega, attempted, showProblems, writable, pegaConnect, readOnly, when, values: { ...(payload.values ?? {}), ...values } }} />
      {regions !== undefined && !region && <div className='cp-slot'>{regions}</div>}
      {studio.length > 0 && <p className='cp-studio-note'>No Pega equivalent, shown with the studio look: {studio.join(', ')}.</p>}
    </main>
  </Configuration>;
}
