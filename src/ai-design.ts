// AI assist (roadmap 4): the prompt, output schema and converter that turn Claude's answer into a studio design.
// Pure (no DOM, no network) so it runs in the browser and in node tests. The API call itself happens server-side
// in the dev server (src/ai-server.ts), which keeps the API key out of the browser.
import { buttonVariants, badgeVariantList, catalogue, containers, createNode, defaultTheme, flatten, kinds, limits, parseDesign, tones } from './studio.ts';
import type { Design, Kind, StudioNode, Tone } from './studio.ts';
import { headingLevels } from './heading-level.ts';
import { optionSchema } from './rich.ts';
import type { OptionValue } from './rich.ts';
import { resolveTheme, themes } from './themes.ts';
import { applyAllAutofixes, checkDesign, rules } from './guidelines.ts';
import { checkSource, defaultSource, isBindable } from './data-source.ts';
import type { DataSource } from './data-source.ts';
import { RECORD_KINDS, checkRecord, recordModes } from './record-source.ts';
import type { RecordSource } from './record-source.ts';

export const AI_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Best designs (default)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Faster, lower cost' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest, simple screens' },
] as const;
export type AiModel = typeof AI_MODELS[number]['id'];
/** Anthropic's published prices in US dollars per million tokens (input, output), checked 2026-11-03 (Haiku 5.5: prompts
 *  up to 100K tokens). Used only for the estimate shown before an AI call; thinking is billed as output. */
export const AI_PRICES: Record<AiModel, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};
export const AI_EFFORTS = [
  { id: 'low', label: 'Quick' },
  { id: 'medium', label: 'Balanced' },
  { id: 'high', label: 'Thorough' },
] as const;
export type AiEffort = typeof AI_EFFORTS[number]['id'];
export const isAiModel = (value: unknown): value is AiModel => AI_MODELS.some(model => model.id === value);
export const isAiEffort = (value: unknown): value is AiEffort => AI_EFFORTS.some(effort => effort.id === value);
export const AI_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
/** The API accepts images up to 5 MB each. */
export const AI_IMAGE_MAX = 5 * 1024 * 1024;
export const AI_PROMPT_MAX = 8000;
export const AI_NODE_MAX = 300;

export interface AiImage { mediaType: typeof AI_IMAGE_TYPES[number]; data: string }
export interface AiRequest {
  prompt: string;
  image?: AiImage | null;
  /** 'new' = a whole new design; 'add' = a section added to the open design; 'edit' = the open design changed as asked. */
  mode: 'new' | 'add' | 'edit';
  model: AiModel;
  effort: AiEffort;
  /** For 'add': a short outline of the open design so the new section fits in. */
  outline?: string;
  /** For 'add': components the open design still has room for. */
  budget?: number;
  /** For 'edit': the open design in the answer format (`designNodes`), as JSON. */
  current?: string;
  /** The connected application and Pega's skills (src/ai-grounding.ts groundingText), sent as a second system block. */
  grounding?: string;
}
/** Longest 'edit' request accepted (the design as JSON). */
export const AI_CURRENT_MAX = 150_000;

/** Kinds Claude may use. `free` canvases are left out: generated layouts use stacks and columns, which stay responsive. */
export const aiKinds = kinds.filter(kind => kind !== 'free');

/** One component in Claude's answer. Flat list with parent references because structured outputs do not support recursive schemas. */
export interface AiNode {
  ref: string;
  parent: string;
  kind: string;
  name: string | null;
  text: string | null;
  detail: string | null;
  tone: string | null;
  variant: string | null;
  columns: number | null;
  gap: number | null;
  padding: number | null;
  value: number | null;
  required: boolean;
  property: string | null;
  options: { key: string; value: string }[];
  /** Lists, tables, charts…: rows from a list data page of the connected application (null: the sample in detail). */
  source: AiSource | null;
  /** Rows, columns (stacks) and cards: one record of a data page, or one copy per row of a list data page. */
  record: AiRecord | null;
}
type KeyValue = { key: string; value: string };
export interface AiSource { dataPage: string; parameters: KeyValue[]; fields: string[]; labels: string[]; limit: number | null }
export interface AiRecord { dataPage: string; mode: 'single' | 'repeat'; parameters: KeyValue[]; limit: number | null; sample: KeyValue[] }
export interface AiOutput { name: string; description: string; theme: string; nodes: AiNode[] }

const nullable = (type: 'string' | 'integer') => ({ anyOf: [{ type }, { type: 'null' }] });
const keyValues = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string' }, value: { type: 'string' } } } } as const;
const sourceSchema = {
  type: 'object', additionalProperties: false, required: ['dataPage', 'parameters', 'fields', 'labels', 'limit'],
  properties: {
    dataPage: { type: 'string', description: 'A list data page of the connected application, e.g. D_RecipeList.' },
    parameters: { ...keyValues, description: 'Data page parameters: a value, or "@P .Property" to read the case.' },
    fields: { type: 'array', items: { type: 'string' }, description: "Row property paths from that data page's fields, one per role (tables: one per column)." },
    labels: { type: 'array', items: { type: 'string' }, description: 'Column headings (tables only), one per field.' },
    limit: nullable('integer'),
  },
} as const;
const recordSchema = {
  type: 'object', additionalProperties: false, required: ['dataPage', 'mode', 'parameters', 'limit', 'sample'],
  properties: {
    dataPage: { type: 'string', description: 'single: a page data page (e.g. D_Recipe); repeat: a list data page (e.g. D_RecipeList).' },
    mode: { type: 'string', enum: [...recordModes] },
    parameters: { ...keyValues, description: 'Data page parameters: "@P .Property" reads the case, "@R .Property" the record of the record layout around this one.' },
    limit: nullable('integer'),
    sample: { ...keyValues, description: 'One realistic sample record (field name → value) shown while designing.' },
  },
} as const;
/** JSON schema for `output_config.format` (strict structured outputs: every object closed, every property required). */
export const aiOutputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'description', 'theme', 'nodes'],
  properties: {
    name: { type: 'string', description: 'Short design name, max 60 characters.' },
    description: { type: 'string', description: 'One sentence describing the screen.' },
    theme: { type: 'string', enum: themes.map(theme => theme.id), description: 'Colour theme preset.' },
    nodes: {
      type: 'array',
      description: 'Components in reading order. A parent must appear before its children.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ref', 'parent', 'kind', 'name', 'text', 'detail', 'tone', 'variant', 'columns', 'gap', 'padding', 'value', 'required', 'property', 'options', 'source', 'record'],
        properties: {
          ref: { type: 'string', description: 'Unique short id, e.g. "n1".' },
          parent: { type: 'string', description: 'ref of the parent layout (row, column or card); "" for the page.' },
          kind: { type: 'string', enum: aiKinds },
          name: nullable('string'),
          text: nullable('string'),
          detail: nullable('string'),
          tone: { anyOf: [{ type: 'string', enum: tones }, { type: 'null' }] },
          variant: { anyOf: [{ type: 'string', enum: [...new Set([...buttonVariants, ...badgeVariantList, ...headingLevels])] }, { type: 'null' }] },
          columns: nullable('integer'),
          gap: nullable('integer'),
          padding: nullable('integer'),
          value: nullable('integer'),
          required: { type: 'boolean' },
          property: nullable('string'),
          options: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string' }, value: { type: 'string' } } },
          },
          source: { anyOf: [sourceSchema, { type: 'null' }] },
          record: { anyOf: [recordSchema, { type: 'null' }] },
        },
      },
    },
  },
} as const;

/** Describes every component, the format of its text/detail and its options; kept stable so the prompt can be cached. */
/** Rules about things the AI never produces (free-canvas positions, per-library rendering, theme pairs it picks from
 *  a vetted list): left out of the instructions. */
const AI_SKIPPED_RULES: ReadonlySet<string> = new Set(['free-overlap', 'free-offpage', 'free-layout-fields', 'library-unsupported', 'theme-contrast',
  // Used-for rules depend on where the design is used (Design.usedFor, case flows), which the AI does not choose.
  'used-for-widget-inputs', 'used-for-widget-width', 'used-for-field-shape', 'used-for-step-unbound', 'used-for-step-empty', 'used-for-step-grid',
  // Opens in (Design.opensIn) is set by the person, not the AI.
  'modal-confirmation', 'modal-not-step']);

/** One part as the AI reads it: what it is, an example, its options (also the parts list of screens/PARTS.md). */
export function describePart(kind: Kind): string {
  const sample = createNode(kind);
  const info = catalogue.find(item => item.kind === kind)!;
  const options = (optionSchema[kind] ?? []).map(def => def.type === 'select' ? `${def.key}=${def.choices.join('|')}` : def.type === 'number' ? `${def.key}=${def.min}..${def.max}` : def.type === 'text' ? `${def.key}=text` : `${def.key}=true|false`).join(', ');
  const example = [sample.text && `text: ${JSON.stringify(sample.text)}`, sample.detail && `detail: ${JSON.stringify(sample.detail)}`].filter(Boolean).join('; ');
  return `- ${kind} (${info.label}, ${info.group}): ${info.description}.${example ? ` Example ${example}.` : ''}${options ? ` Options: ${options}.` : ''}`;
}

export const aiRules = () => rules.filter(rule => !AI_SKIPPED_RULES.has(rule.id));

export function aiSystemPrompt(): string {
  return `You design screens for Formfetti, a visual builder for Pega Constellation (Pega Infinity) user interfaces.
You answer with one design as JSON matching the given schema. The studio renders it with Pega's Cosmos components or shadcn/ui.

How a design is built
- The page is a vertical stack. Top-level components use parent "". List components in reading order; a parent must come before its children.
- Layouts: "row" places its children side by side in equal columns (columns 1-4; rows wrap on narrow screens, so they stay responsive). "column" stacks children vertically. "card" is a surface that stacks its children. Only row, column and card can have children.
- Use rows of 2-4 for KPI cards, side-by-side panels and short form fields (e.g. first and last name). Wrap related content in cards with a heading as their first child.
- gap and padding are pixels (0-96). Leave them null for the defaults unless the layout needs it.
- tone colours a component: neutral, purple, green, amber or red. variant styles a button (default, secondary, outline, ghost, destructive, link) or badge (default, secondary, success, warning, destructive, outline). Use null for the default.
- value is 0-100 for progress, slider, progress ring; the current step number (1-based) for stepper and stages; star count for rating.
- Multi-value text goes in "detail" with one item per line ("\\n"). Many components use "a | b | c" columns per line; tables and charts use commas. Follow each component's example format exactly.
- Form fields (input, textarea, select, date, checkbox, switch, radio, slider, range, rating, fileupload, tags, togglegroup, multiselect, checkboxgroup): text is the label, detail the placeholder or the options (one per line). Set property to a Pega property name in PascalCase without a leading dot (e.g. "FirstName", "LoanAmount"); when the connected application's names are given after these instructions, use those that fit. Set required for mandatory fields.
- options: only the keys listed for that component, as strings ("true", "5", "donut"). Use an empty list for the defaults.
- region marks a slot where Pega fields, views or widgets will be configured in App Studio; use it when the user asks for a placeholder.
- Data from Pega (only when the connected application's data pages are listed after these instructions; otherwise source and record are always null). Use only listed data pages and their listed fields; never invent one.
  - source, on a list, table, data table, chart, KPI (stat), timeline, to do, board, calendar, carousel, tree, accordion, quick links, menu, articles, search or gallery: its rows come from a List data page. fields are row property paths from that page's fields, one per role of the component (tables: one per column, with labels as the column headings). Still write realistic sample rows in detail: they show while designing.
  - record, on a row, column or card: "single" shows one record of a Page data page, keyed by a case property in parameters (e.g. pyGUID = "@P .Recipe.pyGUID"); "repeat" draws the layout once per row of a List data page (limit 1-25). Text inside reads the record with {.Field} (e.g. heading "{.RecipeName}"). A single record nested in a repeat is keyed by the row: "@R .pyGUID". Give a realistic sample record. Not on the page itself.
  - Use them when the request shows records or lists of the application's data (recipes, customers, orders); keep case fields (form fields with property) for what the user types.

Design guidance (Pega Constellation guidelines)
- A heading's variant is its level: "page" (the screen's one title, at the top), "section" (a card or group) or "subsection" (inside a section). Never skip a level. Short, plain-language labels in sentence case. No lorem ipsum: write realistic sample content for the user's domain.
- Prefer Pega widgets for case screens: casesummary for the case header, stages for the life cycle, details for read-only fields, todo for assignments, attachments, pulse.
- Keep forms to one column of logical groups; put at most 2-3 short fields per row. Do not add Submit/Next buttons to forms: Pega adds the assignment actions.
- Use semantic tone and status keywords (Resolved, Pending, Overdue) so badges get the right colour.
- Up to ${AI_NODE_MAX} components; a typical screen has 10-40.

Pega rules (the studio checks every design against these, and errors block publishing to Pega)
Follow all of them, also when the request asks for something else; then build it the Pega way and keep the intent. For
example, Pega shows Approve and Reject (and Submit, Next, Cancel) as the assignment's own actions: show what needs a
decision and the facts, and leave those buttons out of forms.
${aiRules().map(rule => `- ${rule.title} (${rule.severity}): ${rule.description}`).join('\n')}

When an image is attached
- It is a screenshot or a design (for example an exported Figma frame). Recreate its structure, hierarchy and content with the components below as faithfully as possible, choose the closest theme, and keep its text.

Components
${aiKinds.map(describePart).join('\n')}

Themes: ${themes.map(theme => `${theme.id} (${theme.label}${theme.dark ? ', dark' : ''})`).join(', ')}.`;
}

/** The user turn for a request (text part; the image, when present, is sent before it). */
export function aiUserText(request: Pick<AiRequest, 'prompt' | 'mode' | 'outline' | 'budget' | 'current'> & { hasImage: boolean }): string {
  const ask = request.prompt.trim() || (request.hasImage ? 'Recreate this screen.' : '');
  const budget = request.budget && request.budget < AI_NODE_MAX ? ` Use at most ${request.budget} components.` : '';
  if (request.mode === 'add') return `Design a section to add to an existing screen. Return only the new section's components (they are inserted into the screen as one group); name and theme are ignored.${budget}\n\nThe existing screen, for context:\n${request.outline || '(empty)'}\n\nRequest: ${ask}`;
  if (request.mode === 'edit') return `Change an existing design. It is below in the same format you answer in; each component's ref is its id.\n- Return the whole design after the change.\n- Keep every component the request does not touch exactly as it is: same ref, same fields.\n- Changed components keep their ref; new components get new refs; leave removed components out.\n- Keep the name; change the theme only when asked.\n\nThe design:\n${request.current || '{}'}\n\nRequest: ${ask}`;
  return `Design a new screen.\n\nRequest: ${ask}`;
}

/** The open design in the answer format, for 'edit' requests: refs are the component ids, options as strings. */
export function designNodes(design: Design): string {
  const nodes: AiNode[] = [];
  const visit = (node: StudioNode, parent: string) => {
    for (const child of node.children) {
      nodes.push({
        ref: child.id, parent, kind: child.kind, name: child.name || null, text: child.text || null, detail: child.detail || null,
        tone: child.tone || null, variant: child.level || child.variant || null, columns: child.columns ?? null, gap: child.gap ?? null, padding: child.padding ?? null,
        value: child.value ?? null, required: !!child.required, property: child.property || null,
        options: Object.entries(child.options ?? {}).filter(([key]) => (optionSchema[child.kind] ?? []).some(def => def.key === key)).map(([key, value]) => ({ key, value: String(value) })),
        source: aiSourceOf(child.source), record: aiRecordOf(child.record),
      });
      visit(child, child.id);
    }
  };
  visit(design.root, '');
  return JSON.stringify({ name: design.name, description: design.description ?? '', theme: design.theme.theme, nodes });
}

/** A compact outline of a design for 'add' requests: kind, label and depth, at most `max` lines. */
export function designOutline(design: Design, max = 120): string {
  const out: string[] = [];
  const walk = (item: StudioNode, depth: number) => {
    if (out.length >= max) return;
    const label = containers.has(item.kind) ? item.name : item.text.split('\n')[0];
    if (depth > 0) out.push(`${'  '.repeat(depth - 1)}- ${item.kind}${label ? `: ${label.slice(0, 80)}` : ''}`);
    item.children.forEach(child => walk(child, depth + 1));
  };
  walk(design.root, 0);
  return `${design.name}${out.length ? `\n${out.join('\n')}` : ''}`;
}

const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, Math.round(value)));
const clip = (text: string, max: number) => text.length > max ? text.slice(0, max) : text;

/** Converts option strings to the typed values the option schema expects; drops unknown keys and bad values. */
function convertOptions(kind: Kind, entries: AiNode['options'], warn: (text: string) => void): Record<string, OptionValue> {
  const result: Record<string, OptionValue> = { ...createNode(kind).options };
  for (const { key, value } of entries ?? []) {
    const def = (optionSchema[kind] ?? []).find(entry => entry.key === key);
    if (!def) { warn(`Ignored unknown option "${key}" on ${kind}.`); continue; }
    const raw = String(value).trim();
    if (def.type === 'boolean') {
      if (raw === 'true' || raw === 'false') result[key] = raw === 'true';
      else warn(`Ignored option ${key}="${raw}" on ${kind}.`);
    } else if (def.type === 'select') {
      if (def.choices.includes(raw)) result[key] = raw;
      else warn(`Ignored option ${key}="${raw}" on ${kind}.`);
    } else if (def.type === 'text') {
      if (raw.length <= def.maxLength && (raw === '' || new RegExp(def.pattern).test(raw))) result[key] = raw;
      else warn(`Ignored option ${key}="${raw}" on ${kind}.`);
    } else {
      const number = raw ? Number(raw) : Number.NaN;
      if (Number.isFinite(number)) result[key] = Math.min(def.max, Math.max(def.min, Math.round(number)));
      else warn(`Ignored option ${key}="${raw}" on ${kind}.`);
    }
  }
  return result;
}

export function toNode(item: AiNode, warn: (text: string) => void): StudioNode | null {
  if (!(aiKinds as readonly string[]).includes(item.kind)) { warn(`Skipped unknown component "${item.kind}".`); return null; }
  const kind = item.kind as Kind;
  const node = createNode(kind);
  const name = typeof item.name === 'string' || typeof item.name === 'number' ? String(item.name).trim() : '';
  if (name) node.name = clip(name, 120);
  if (item.text !== null && item.text !== undefined) node.text = clip(String(item.text), 4000);
  if (item.detail !== null && item.detail !== undefined) node.detail = clip(String(item.detail), 4000);
  if (item.tone && (tones as readonly string[]).includes(item.tone)) node.tone = item.tone as Tone;
  const variants: readonly string[] = kind === 'button' ? buttonVariants : kind === 'badge' ? badgeVariantList : [];
  // Variants only style buttons and badges; elsewhere they are ignored quietly.
  if (kind === 'heading') node.level = headingLevels.find(level => level === item.variant) ?? 'section';
  if (item.variant && variants.length) {
    if (variants.includes(item.variant)) node.variant = item.variant;
    else warn(`Ignored variant "${item.variant}" on ${kind}.`);
  }
  if (typeof item.columns === 'number') node.columns = clamp(item.columns, limits.columns);
  if (typeof item.gap === 'number') node.gap = clamp(item.gap, limits.gap);
  if (typeof item.padding === 'number') node.padding = clamp(item.padding, limits.padding);
  if (typeof item.value === 'number') node.value = clamp(item.value, limits.value);
  node.required = item.required === true;
  const property = String(item.property ?? '').trim().replace(/^\./, '');
  if (property) {
    if (/^[A-Za-z_][\w.]{0,120}$/.test(property)) node.property = property;
    else warn(`Ignored property "${property}" on ${node.name}: use letters, digits and underscores.`);
  }
  node.options = convertOptions(kind, item.options, warn);
  const params = (list: KeyValue[] | undefined) => JSON.stringify(Object.fromEntries((Array.isArray(list) ? list : []).filter(entry => entry && typeof entry.key === 'string' && entry.key.trim()).slice(0, 12).map(entry => [entry.key.trim(), String(entry.value ?? '')])));
  if (item.source && typeof item.source === 'object') {
    if (!isBindable(kind)) warn(`Ignored the data page on ${node.name}: a ${kind} cannot show rows from a data page.`);
    else {
      try {
        const base = defaultSource(kind);
        node.source = checkSource(kind, { ...base, dataPage: String(item.source.dataPage ?? '').trim(), parameters: params(item.source.parameters), fields: (item.source.fields ?? []).map(field => String(field).trim().replace(/^\./, '')).filter(Boolean).slice(0, 12), labels: (item.source.labels ?? []).map(label => clip(String(label), 80)).slice(0, 12), limit: typeof item.source.limit === 'number' ? Math.min(500, Math.max(1, Math.round(item.source.limit))) : base.limit });
      } catch (error) { warn(`Ignored the data page on ${node.name}: ${(error as Error).message}`); }
    }
  }
  if (item.record && typeof item.record === 'object') {
    if (!RECORD_KINDS.has(kind)) warn(`Ignored the record source on ${node.name}: only a row, stack or card can show a record.`);
    else {
      try {
        const mode = item.record.mode === 'repeat' ? 'repeat' : 'single';
        node.record = checkRecord(kind, { dataPage: String(item.record.dataPage ?? '').trim(), mode, parameters: params(item.record.parameters), limit: typeof item.record.limit === 'number' ? Math.min(25, Math.max(1, Math.round(item.record.limit))) : 10, sample: params(item.record.sample).slice(0, 4000) });
      } catch (error) { warn(`Ignored the record source on ${node.name}: ${(error as Error).message}`); }
    }
  }
  return node;
}

/** The answer format of a data source / record source (edit requests send the open design in it). */
const toKeyValues = (json: string): KeyValue[] => { try { return Object.entries(JSON.parse(json || '{}') as Record<string, unknown>).map(([key, value]) => ({ key, value: value === null ? '' : String(value) })); } catch { return []; } };
const aiSourceOf = (source: DataSource | null | undefined): AiSource | null => source?.dataPage ? { dataPage: source.dataPage, parameters: toKeyValues(source.parameters), fields: source.fields, labels: source.labels, limit: source.limit } : null;
const aiRecordOf = (record: RecordSource | undefined): AiRecord | null => record?.dataPage ? { dataPage: record.dataPage, mode: record.mode, parameters: toKeyValues(record.parameters), limit: record.limit, sample: toKeyValues(record.sample) } : null;

/** `pega`: the design checked against the studio's Pega rules; error-level problems with an autofix were fixed. */
export interface AiResult { design: Design; warnings: string[]; count: number; pega: { fixed: number; errors: number; warnings: number } }

/**
 * Builds a studio design from Claude's answer. Lenient where it is safe (skips unknown kinds and options, clamps numbers,
 * re-parents children of non-layout components to the page) and then validated with `parseDesign` like an imported file.
 * mode 'add' returns the generated components wrapped in one stack as the design root.
 */
export function buildDesign(raw: unknown, mode: AiRequest['mode'] = 'new', limit: { nodes?: number; depth?: number; base?: Design; /** false: leave what the Pega checks can repair as it is, so a check can name it (src/screen-file.ts). */ fix?: boolean } = {}): AiResult {
  // Room left in the studio's limits (500 components, 12 levels); for 'add' the caller passes what the open design leaves.
  const maxNodes = Math.max(1, Math.min(AI_NODE_MAX, limit.nodes ?? AI_NODE_MAX));
  const maxDepth = Math.max(1, Math.min(11, limit.depth ?? 11));
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as AiOutput).nodes)) throw new Error('The AI answer was not a design.');
  const output = raw as AiOutput;
  const warnings: string[] = [];
  const warn = (text: string) => { if (warnings.length < 30 && !warnings.includes(text)) warnings.push(text); };
  if (output.nodes.length > maxNodes) warn(`Kept the first ${maxNodes} of ${output.nodes.length} components (the studio's limit).`);
  // An answer without a known theme starts like any new design: black buttons.
  const base = { ...defaultTheme(), theme: 'neutral' };
  const theme = themes.some(entry => entry.id === output.theme) ? output.theme : base.theme;
  // 'edit': the open design's components by id. A component the answer keeps (same ref, same kind) starts from its
  // original, so what the answer format does not carry (data binding, colours, gradient, interaction, positions,
  // library) is kept; the answer's fields are laid over it.
  const original = mode === 'edit' && limit.base ? new Map(flatten(limit.base.root).map(node => [node.id, node])) : new Map<string, StudioNode>();
  const root = mode === 'edit' && limit.base ? { ...limit.base.root, children: [] as StudioNode[] } : createNode('column');
  if (!(mode === 'edit' && limit.base)) {
    root.name = mode === 'add' ? clip(String(output.name || 'AI section').trim() || 'AI section', 120) : 'Page';
    root.padding = mode === 'add' ? 0 : 32;
    root.gap = 24;
  }
  const byRef = new Map<string, StudioNode>();
  const depthOf = new Map<StudioNode, number>([[root, 0]]);
  const parentOf = new Map<StudioNode, StudioNode>();
  for (const item of output.nodes.slice(0, maxNodes)) {
    if (!item || typeof item !== 'object') continue;
    const ref = String(item.ref ?? '');
    const before = original.get(ref);
    const fresh = toNode(before && !(aiKinds as readonly string[]).includes(item.kind) && item.kind === before.kind ? { ...item, kind: 'text' } : item, warn);
    if (!fresh) continue;
    const node: StudioNode = before && before.kind === item.kind && before !== limit.base?.root
      ? { ...before, id: before.id, children: [], name: fresh.name, text: fresh.text, detail: fresh.detail, tone: fresh.tone, ...(before.kind === 'heading' ? { level: before.level && (headingLevels.find(level => level === item.variant) ?? before.level) } : {}), variant: fresh.variant, columns: fresh.columns, gap: fresh.gap, padding: fresh.padding, value: fresh.value, required: fresh.required, property: fresh.property, options: { ...before.options, ...fresh.options },
          source: fresh.source && before.source?.dataPage === fresh.source.dataPage ? { ...before.source, ...fresh.source } : fresh.source, record: fresh.record }
      : fresh;
    let parent = item.parent ? byRef.get(String(item.parent)) : root;
    if (!parent) { warn(`Placed "${node.name}" on the page: its parent "${item.parent}" was missing or came later.`); parent = root; }
    else if (!containers.has(parent.kind)) { warn(`Placed "${node.name}" on the page: ${parent.kind} cannot contain components.`); parent = root; }
    // Too deep for the studio → place it in the deepest ancestor that still has room instead of dropping it.
    if (depthOf.get(parent)! + 1 > maxDepth) {
      warn('Moved components nested deeper than the studio supports up a level.');
      while (depthOf.get(parent)! + 1 > maxDepth) parent = parentOf.get(parent)!;
    }
    parent.children.push(node);
    parentOf.set(node, parent);
    depthOf.set(node, depthOf.get(parent)! + 1);
    if (ref) {
      // A repeated ref: later children most likely belong to the newest component with that ref.
      if (byRef.has(ref)) warn(`Component id "${ref}" was used twice; children attach to the latest one.`);
      byRef.set(ref, node);
    }
  }
  if (!root.children.length) throw new Error('The AI answer had no components. Try describing the screen in more detail.');
  const name = clip(String(output.name ?? '').trim() || 'AI design', 120);
  const design: Design = mode === 'edit' && limit.base
    // The changed design keeps its name, library and theme settings (style, colour overrides); the theme may change.
    ? { ...limit.base, theme: { ...limit.base.theme, theme: themes.some(entry => entry.id === output.theme) ? output.theme : limit.base.theme.theme }, root }
    : { schemaVersion: 1, name, description: clip(String(output.description ?? '').trim(), 2000), theme: { ...base, theme }, library: 'shadcn', root };
  parseDesign(design);
  // The studio's Pega checks, as on every design: fix what is an error and has an automatic fix (missing labels,
  // property names, contrast…), then report what is left for the user to look at in Pega checks.
  const check = (current: Design) => { try { return checkDesign(current, { colors: resolveTheme(current.theme) }); } catch { return []; } };
  const found = check(design);
  const fixable = limit.fix === false ? [] : found.filter(issue => issue.severity === 'error' && issue.autofix);
  const fixedDesign = fixable.length ? applyAllAutofixes(design, fixable) : design;
  const left = check(fixedDesign);
  const pega = { fixed: fixable.length - left.filter(issue => fixable.some(before => before.rule === issue.rule && before.nodeId === issue.nodeId)).length, errors: left.filter(issue => issue.severity === 'error').length, warnings: left.filter(issue => issue.severity === 'warning').length };
  return { design: fixedDesign, warnings, count: flatten(fixedDesign.root).length - 1, pega };
}
