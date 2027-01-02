// Record source: a row, stack or card whose
// content shows one record of a Pega data page (single, a page data page) or repeats per row of a list data page
// (repeat). Pega has no layout sourced by a data page, so a record layout is custom (level 2, src/pega-support.ts).
// Scoping, the same in text and data page parameters, no fallback:
//   @P .X  / {@P .X}  – a value of the case (as everywhere in the studio)
//   @R .X  / {.X}     – inside a record layout: a value of the record of the nearest record layout
// `@R` is a studio marker, not a Pega annotation: Set up never checks it against the case class. Read-only: record
// values are never written. Imports from studio.ts only what it reads at call time: studio.ts, checks, Set up and tests use it.
import { DATA_PAGE, isBindable, parseParameters } from './data-source.ts';
// caseLiveKinds is read when a check runs, never while the modules load (studio.ts imports this module too).
import { caseLiveKinds } from './studio.ts';
import type { StudioNode } from './studio.ts';

export const recordModes = ['single', 'repeat'] as const;
export type RecordMode = typeof recordModes[number];
export interface RecordSource {
  /** A page data page (single) or a list data page (repeat), e.g. D_Recipe. */
  dataPage: string;
  mode: RecordMode;
  /** Data page parameters as a JSON object: "@P .X" reads the case, "@R .X" the record of the layout around this one. */
  parameters: string;
  /** Repeat only: rows drawn at most (capped at 25, at 10 when the layout holds data parts: one query per row each). */
  limit: number;
  /** One sample record (a JSON object) drawn on the canvas and wherever Pega is not reachable (repeat: twice). */
  sample: string;
}
/** Layouts that can take a record source (a free canvas cannot: its absolute positions overlap when repeated). */
export const RECORD_KINDS: ReadonlySet<string> = new Set(['row', 'column', 'card']);
export const MAX_RECORD_ROWS = 25;
/** Rows drawn at most when the layout holds data parts (each row queries its own data page). */
export const MAX_RECORD_ROWS_WITH_DATA = 10;
/** Record layouts inside record layouts: at most this deep. */
export const MAX_RECORD_DEPTH = 2;

export const defaultRecord = (): RecordSource => ({ dataPage: '', mode: 'single', parameters: '{}', limit: 10, sample: '{}' });

/** The sample record: a JSON object of values (nested pages allowed); throws a readable error for anything else. */
export function parseSample(text: string): Record<string, unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(text.trim() || '{}'); } catch { throw new Error('The sample record must be valid JSON, e.g. {"RecipeName": "Bean soup"}.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The sample record must be a JSON object, e.g. {"RecipeName": "Bean soup"}.');
  return parsed as Record<string, unknown>;
}

/** Validates a layout's record source (undefined/null = none). Throws on invalid input. */
export function checkRecord(kind: string, value: unknown): RecordSource | undefined {
  if (value === null || value === undefined) return undefined;
  if (!RECORD_KINDS.has(kind)) throw new Error('Only a row, stack or card can show a record from a data page.');
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid record source.');
  const raw = { ...defaultRecord(), ...(value as Record<string, unknown>) } as Record<string, unknown>;
  if (typeof raw.dataPage !== 'string' || (raw.dataPage && !DATA_PAGE.test(raw.dataPage))) throw new Error('Data page names use letters, digits, - and _ (for example D_Recipe).');
  if (!(recordModes as readonly unknown[]).includes(raw.mode)) throw new Error('A record source shows one record (single) or one per row (repeat).');
  if (typeof raw.parameters !== 'string' || raw.parameters.length > 2000) throw new Error('Invalid data page parameters.');
  parseParameters(raw.parameters);
  if (!Number.isInteger(raw.limit) || (raw.limit as number) < 1 || (raw.limit as number) > MAX_RECORD_ROWS) throw new Error(`Rows shown must be between 1 and ${MAX_RECORD_ROWS}.`);
  if (typeof raw.sample !== 'string' || raw.sample.length > 4000) throw new Error('The sample record is too long (4000 characters at most).');
  parseSample(raw.sample);
  return { dataPage: raw.dataPage, mode: raw.mode as RecordMode, parameters: raw.parameters, limit: raw.limit as number, sample: raw.sample };
}

/** A layout with a record source. */
export const isRecordLayout = (node: Pick<StudioNode, 'kind'> & { record?: RecordSource }): boolean => RECORD_KINDS.has(node.kind) && !!node.record;
/** Whether a part is a record layout or sits inside one ("Open this record" is offered there only). */
export function inRecordLayout(root: StudioNode, id: string): boolean {
  const path = (node: StudioNode): StudioNode[] | undefined => {
    if (node.id === id) return [node];
    for (const child of node.children) { const found = path(child); if (found) return [node, ...found]; }
    return undefined;
  };
  return (path(root) ?? []).some(node => isRecordLayout(node as StudioNode & { record?: RecordSource }));
}

/** Record references in parameters: string values "@R .RecipeID" (the record of the layout around). */
export const RECORD_REFERENCE = /^@R\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/;
/** Property paths the parameters read from the record around ("@R .X"). */
export function recordReferences(text: string): string[] {
  try { return [...new Set(Object.values(parseParameters(text)).flatMap(value => typeof value === 'string' && RECORD_REFERENCE.test(value.trim()) ? [value.trim().match(RECORD_REFERENCE)![1]] : []))]; }
  catch { return []; }
}
/** `{.X}` placeholders (no "@P"), without braces and dot. */
export const plainPlaceholders = (text: string): string[] => [...text.matchAll(/\{\.([A-Za-z_][\w.]*)\}/g)].map(match => match[1]);
/** `{@P .X}` placeholders (always the case), without braces, marker and dot. */
export const casePlaceholders = (text: string): string[] => [...text.matchAll(/\{@P\s+\.([A-Za-z_][\w.]*)\}/g)].map(match => match[1]);

/** A value at a property path of a record ("Customer.Name"); undefined when missing. */
export function recordValueAt(record: unknown, path: string): unknown {
  let value: unknown = record;
  for (const segment of path.replace(/^\./, '').split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, segment)) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}
const shown = (value: unknown): string => value === undefined || value === null || typeof value === 'object' ? '' : String(value);
/**
 * Text with `{@P .X}` filled from the case and `{.X}` from the record (inside a record layout) or the case (outside:
 * record undefined). A missing record value shows nothing (or the placeholder on the canvas, as its reader says); a
 * case value the case does not have leaves the placeholder exactly as typed, so a design never goes blank by itself.
 */
export function fillScoped(text: string, record: ((path: string) => unknown) | undefined, caseValue: (path: string) => unknown): string {
  return text.replace(/\{(@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (found, marker: string | undefined, path: string) => {
    const fromCase = !!marker || !record;
    try {
      const value = fromCase ? caseValue(path) : record ? record(path) : undefined;
      if (fromCase && (value === undefined || value === null)) return found;
      return shown(value);
    } catch { return ''; }
  });
}

/** Every node mapped to the nearest record layout around it, the layout itself included (its own title reads its
 *  record). Its parameters resolve one level out (`outerRecordOf`). */
export function recordScopes(root: StudioNode): Map<string, StudioNode> {
  const out = new Map<string, StudioNode>();
  const walk = (node: StudioNode, owner: StudioNode | undefined) => {
    const own = isRecordLayout(node) ? node : owner;
    if (own) out.set(node.id, own);
    node.children.forEach(child => walk(child, own));
  };
  walk(root, undefined);
  return out;
}
/** The record layouts around a node, innermost first (the node itself included when it is one). */
export function recordChain(root: StudioNode, id: string): StudioNode[] {
  const path: StudioNode[] = [];
  const find = (node: StudioNode): boolean => {
    path.push(node);
    if (node.id === id || node.children.some(find)) return true;
    path.pop();
    return false;
  };
  find(root);
  return path.filter(isRecordLayout).reverse();
}
/** Whether a layout holds data parts bound to a data page (each row of a repeat then queries its own). */
export const holdsDataParts = (node: StudioNode): boolean => node.children.some(function bound(child: StudioNode): boolean { return (isBindable(child.kind) && !!child.source?.dataPage) || child.children.some(bound); });
/** Rows a repeat draws at most: the setting, capped at 25 (10 with data parts inside). */
export const recordLimitOf = (node: StudioNode & { record?: RecordSource }): number => Math.max(1, Math.min(node.record?.limit ?? 10, holdsDataParts(node) ? MAX_RECORD_ROWS_WITH_DATA : MAX_RECORD_ROWS));

/** What every runtime receives for a record layout (src/runtime/StudioRecord.tsx RecordSpec). */
export interface RecordSpec { dataPage: string; mode: RecordMode; parameters: string; limit: number; label: string; sample: Record<string, unknown> }
/** shipped: what goes into a published template or an exported app. The sample record stays in the design (it may be a
 *  real record read from Pega): with a data page named, what ships carries an empty sample; without one the typed
 *  sample is all the layout can show. The studio's own preview and the runner keep it. */
export function recordSpecOf(node: StudioNode & { record?: RecordSource }, shipped = false): RecordSpec {
  const record = node.record!;
  let sample: Record<string, unknown> = {};
  try { sample = shipped && record.dataPage ? {} : parseSample(record.sample); } catch { sample = {}; }
  return { dataPage: record.dataPage, mode: record.mode, parameters: record.parameters, limit: recordLimitOf(node), label: node.name.trim() || 'Records', sample };
}

/** A record read from Pega as a sample: values only (no Pega px/pz fields, no lists), nested pages kept with their
 *  values ({.Customer.Name}), at most `max` characters of JSON (values that do not fit are left out, counted in
 *  `dropped`). */
export function sampleFromRecord(row: Record<string, unknown>, max = 4000): { text: string; kept: number; dropped: number } {
  const clean = (page: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(page)
    .filter(([key, value]) => !/^p[xz]/.test(key) && (value === null || ['string', 'number', 'boolean'].includes(typeof value) || (!!value && typeof value === 'object' && !Array.isArray(value))))
    .map(([key, value]) => [key, value && typeof value === 'object' ? clean(value as Record<string, unknown>) : value] as const)
    .filter(([, value]) => !(value && typeof value === 'object' && !Object.keys(value).length)));
  const all = Object.entries(clean(row));
  const kept: Record<string, unknown> = {};
  let dropped = 0;
  for (const [key, value] of all) {
    kept[key] = value;
    if (JSON.stringify(kept, null, 1).length > max) { delete kept[key]; dropped += 1; }
  }
  return { text: JSON.stringify(kept, null, 1), kept: Object.keys(kept).length, dropped };
}

/** Parts inside a record layout that cannot sit there (recordForbidden), with everything inside them: every runtime
 *  (published template, runner, exported app) draws nothing for them, whatever the Checks say. */
export function forbiddenInRecords(root: StudioNode): Set<string> {
  const out = new Set<string>();
  const all = (node: StudioNode) => { out.add(node.id); node.children.forEach(all); };
  const walk = (node: StudioNode, inside: boolean) => {
    if (inside && recordForbidden(node)) { all(node); return; }
    const own = inside || isRecordLayout(node);
    node.children.forEach(child => walk(child, own));
  };
  walk(root, false);
  return out;
}
/** A record-scoped plain value (text or number; true/false as text): undefined for a missing value, a page or a list. */
export function recordScalarAt(record: unknown, path: string): string | number | undefined {
  const value = recordValueAt(record, path);
  if (typeof value === 'string' || typeof value === 'number') return value;
  return typeof value === 'boolean' ? String(value) : undefined;
}

/** Display parts a record layout may hold (with data parts and row/stack/card for layout). */
export const RECORD_DISPLAY_KINDS: ReadonlySet<string> = new Set(['heading', 'text', 'metric', 'badge', 'alert', 'image', 'avatar', 'divider', 'spacer', 'progress', 'progressring', 'hero', 'video']);
const FIELDS = new Set(['input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'date', 'range', 'rating', 'fileupload', 'tags', 'togglegroup', 'multiselect', 'checkboxgroup', 'richtext', 'userref', 'location', 'reference']);
/** Why a part cannot sit inside a record layout, or '' when it can. */
export function recordForbidden(node: Pick<StudioNode, 'kind' | 'options'> & { source?: StudioNode['source'] }): string {
  if (FIELDS.has(node.kind)) return 'a field (record values are read-only, and a field writes the case)';
  if (node.kind === 'region') return 'a Pega region (Pega would repeat its own content)';
  if (node.kind === 'conversation') return 'a conversation (it asks the case\'s questions)';
  if (node.kind === 'free') return 'a free canvas (its positions overlap when repeated)';
  if (RECORD_KINDS.has(node.kind)) return node.options?.pegaGroup === true ? 'a Pega group (Pega\'s group holds the case\'s fields)' : '';
  // The studio's own list of parts showing the open case live (studio.ts caseLiveKinds), plus a case preview.
  if ((caseLiveKinds.has(node.kind) || node.kind === 'casepreview') && !node.source?.dataPage) return 'a case widget (it shows the open case, not the record)';
  if (RECORD_DISPLAY_KINDS.has(node.kind) || isBindable(node.kind)) return '';
  return 'not a display or data part';
}

/** The record runtime's CSS (src/runtime/StudioRecord.tsx STUDIO_RECORD_CSS, the same text: a test keeps them equal),
 *  for the published template's styles (class names only, no inline styles). */
export const RECORD_CSS = `
.studio-record { display: flex; flex-direction: column; min-width: 0; }
.studio-record:focus { outline: none; }
.studio-record:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.studio-record-list { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
.studio-record-item { min-width: 0; }
.studio-record-state { margin: 0; padding: 0.75rem; border: 1px dashed currentColor; border-radius: 0.5rem; opacity: 0.8; }
.studio-record-busy { min-height: 4rem; }
.studio-record-state p { margin: 0 0 0.5rem; }
.studio-record-retry { font: inherit; padding: 0.25rem 0.75rem; border: 1px solid currentColor; border-radius: 0.375rem; background: transparent; color: inherit; cursor: pointer; }
.studio-record-more { margin: 0.5rem 0 0; font-size: 0.875em; opacity: 0.8; }
`;
