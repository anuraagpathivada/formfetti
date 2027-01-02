// Real case values on the canvas (W4, 2026-12-14): after Record from Pega, each recorded screen opens with that case's
// values in its fields, its {.Property} text and its bound displays, and Preview starts from them.
// The values are SESSION ONLY: kept in this browser tab's memory, keyed by design id, and never written into the design,
// localStorage, the cloud copy, exports, shares or AI prompts. The mapping is pure and tested in case-values.test.ts.
import { valueAt } from './pega.ts';
import { localDateTime } from './dates.ts';
import { htmlInputType } from './field-types.ts';
import { boundDisplayKinds } from './pega-bound-display.ts';
import { casePlaceholders, isRecordLayout, plainPlaceholders } from './record-source.ts';
import { fieldKinds } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';

export interface CaseValues {
  /** The case as people know it (its business ID, e.g. M-10001), or its case ID when it has none. */
  caseId: string;
  /** The case's full key (pzInsKey, e.g. "ORG-APP-WORK M-10001") that a case read needs; '' when it is not known. */
  caseKey: string;
  /** The plain values of the properties this design shows: property path → string, number or true/false. */
  values: Record<string, unknown>;
}

/** A plain value at a property path of case content: undefined for a missing value, a page or a list (nothing is invented).
 *  The store keeps dotted paths as flat keys ("CookingDetails.SpiceLevel"), so the flat key is read first; nested case
 *  content still resolves through valueAt. */
export function caseValueAt(values: Record<string, unknown> | null | undefined, path: string): unknown {
  if (!values) return undefined;
  const clean = path.replace(/^\./, '');
  // Only an own, present key is the flat value; a name such as "constructor" must not reach the prototype.
  const flat = Object.prototype.hasOwnProperty.call(values, clean) ? values[clean] : undefined;
  const value = flat !== undefined ? flat : valueAt(values, clean);
  return ['string', 'number', 'boolean'].includes(typeof value) ? value : undefined;
}

/** The key a canvas value is stored under: a leading dot (as some bindings are written) is not part of the property, so
 *  `.Heat` and `Heat` are one value. Only canvas captures and reads use this; `propertyName` keeps what the designer typed
 *  so the Checks still report a leading dot as an invalid property (`property-name`). */
export const canvasKey = (property: string): string => property.replace(/^\./, '');

const plainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** A case's content with a view read merged over it: the view's values win, and an embedded page both carry is merged
 *  key by key so the case read's top-level values survive (a plain case read is not sent its embedded pages, while a
 *  view read is; live 2026-12-14). Lists are taken whole from the view. A null or undefined value in the view read
 *  means "no value sent" and does not overwrite the case read's value. */
export function mergeCaseContent(
  base: Record<string, unknown> | null | undefined,
  over: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  // A Map keeps a key such as "__proto__" an ordinary property instead of touching the prototype.
  const merged = new Map<string, unknown>(Object.entries(base ?? {}));
  for (const [key, value] of Object.entries(over ?? {})) {
    if (value === null || value === undefined) continue;
    const before = merged.get(key);
    merged.set(key, plainObject(value) && plainObject(before) ? mergeCaseContent(before, value) : value);
  }
  return Object.fromEntries(merged);
}

/** A case's content with a view read merged over it (mergeCaseContent). A view read that fails, or returns nothing,
 *  leaves the case content as it is; `onError` (optional) hears the error for a note on screen. */
export async function contentWithView(
  content: Record<string, unknown>,
  read: () => Promise<Record<string, unknown> | null | undefined>,
  onError?: (error: unknown) => void,
): Promise<Record<string, unknown>> {
  try {
    const view = await read();
    return view ? mergeCaseContent(content, view) : content;
  } catch (error) {
    onError?.(error);
    return content;
  }
}

/** What the canvas and Preview read: a recorded case's values with what the designer typed on top (typed wins). */
export function readLayer(caseValues: Record<string, unknown> | undefined, typed: Record<string, unknown>): Record<string, unknown> {
  return caseValues ? { ...caseValues, ...typed } : typed;
}

/** What the screen shows and what a new case sends, decided in one tested place (review: design vs Preview). */
export interface CanvasLayers {
  /** What the canvas shows. Preview: what the designer typed over the recorded case (typed wins, as before W4). The design
   *  canvas: the recorded case alone — answers typed in Preview never reach the design canvas. */
  shown: Record<string, unknown>;
  /** What "Create case with preview values" sends: only what the designer typed. A recorded case's values never go into
   *  a new case (review M4); App passes this to Connect, never `shown`. */
  create: Record<string, unknown>;
}

/** The reader/arguments for design and Preview mode. App calls this once; its `create` payload can never pick up the
 *  merged layer, because the decision does not hand one out. */
export function canvasLayers(preview: boolean, caseValues: Record<string, unknown> | undefined, typed: Record<string, unknown>): CanvasLayers {
  return { shown: preview ? readLayer(caseValues, typed) : { ...caseValues }, create: { ...typed } };
}

/** The class at the start of a full case key ("ORG-APP-WORK M-10001" → "ORG-APP-WORK"); '' when there is none. */
export const caseKeyClass = (key: string): string => /^(\S+)\s+\S/.exec(key.trim())?.[1] ?? '';

/** The full case key a case read needs: a typed full key (class, a space, ID) is used as typed; a short ID (M-10002)
 *  takes the recorded case's class. undefined when only a short ID is typed and there is no recorded key to take it from. */
export function caseKeyFor(typed: string, recordedKey = ''): string | undefined {
  const text = typed.trim();
  if (!text) return undefined;
  if (/\s/.test(text)) return text;
  const prefix = caseKeyClass(recordedKey);
  return prefix ? `${prefix} ${text}` : undefined;
}

/** A case's value as a canvas field shows it: date-times in the datetime-local shape, plain values as text; '' when none.
 *  A missing value stays empty: the studio never invents one. */
export function fieldShownValue(node: Pick<StudioNode, 'kind' | 'options'>, value: unknown): string {
  if (value === undefined || value === null || typeof value === 'object') return '';
  if (node.kind === 'date') {
    const type = htmlInputType(node);
    if (type === 'datetime-local') return localDateTime(value);
    if (type === 'date' && typeof value === 'string') return value.slice(0, 10);
  }
  return String(value);
}

/**
 * The case values a design shows: the properties its fields and bound displays bind, and the `{.X}` / `{@P .X}`
 * placeholders in its text. Only plain values are kept (a list or an embedded page is left alone: its region stays).
 * Inside a record layout `{.X}` is the record's value, so only `{@P .X}` counts as the case there.
 */
export function caseValuesFor(design: Pick<Design, 'root' | 'custom'>, content: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  if (!content) return values;
  const add = (path: string) => {
    const clean = path.replace(/^\./, '');
    if (!clean || clean in values) return;
    const value = caseValueAt(content, clean);
    // An empty string is an empty field, not a value: the canvas keeps its placeholder / sample (review M6).
    if (value !== undefined && value !== '') values[clean] = value;
  };
  const walk = (node: StudioNode, inRecord: boolean) => {
    const record = inRecord || isRecordLayout(node);
    // A field or a bound display outside a record layout reads the case; inside one the record supplies the value.
    if (!record && node.property && (fieldKinds.has(node.kind) || boundDisplayKinds.has(node.kind))) add(node.property);
    // Your own components: their "Pega property" settings read the case too (review M7).
    if (!record && node.kind === 'custom' && node.custom) {
      const pkg = design.custom?.[node.custom.id];
      for (const setting of pkg?.settings ?? []) {
        if (setting.type !== 'property') continue;
        const path = String(node.custom.values?.[setting.key] ?? setting.default ?? '');
        if (path) add(path);
      }
    }
    casePlaceholders(node.text).forEach(add);
    casePlaceholders(node.detail).forEach(add);
    if (!record) plainPlaceholders(node.text).forEach(add);
    if (!record) plainPlaceholders(node.detail).forEach(add);
    node.children.forEach(child => walk(child, record));
  };
  walk(design.root, false);
  return values;
}

// ---- The session store (memory only: never localStorage, never the design) ----------------------------------
const entries = new Map<string, CaseValues>();
const versions = new Map<string, number>();
const listeners = new Set<() => void>();

/** The case values kept for a design in this browser tab, or undefined. */
export const caseValues = (designId: string): CaseValues | undefined => entries.get(designId);

/** A number that changes whenever this design's values change (the canvas redraws its fields from them). */
export const caseValuesVersion = (designId: string): number => versions.get(designId) ?? 0;

/** Keeps a case's values for these designs (a recorded screen and its redesign) for this tab only. */
export function rememberCaseValues(designIds: readonly string[], caseId: string, values: Record<string, unknown>, caseKey = ''): void {
  let changed = false;
  const next: CaseValues = { caseId, caseKey, values: { ...values } };
  for (const id of designIds) {
    if (!id) continue;
    const before = entries.get(id);
    // Keep the same entry object when nothing changed: React's useSyncExternalStore needs a stable snapshot.
    if (before && before.caseId === next.caseId && before.caseKey === next.caseKey && JSON.stringify(before.values) === JSON.stringify(next.values)) continue;
    entries.set(id, id === designIds[0] ? next : { caseId, caseKey, values: { ...values } });
    versions.set(id, (versions.get(id) ?? 0) + 1);
    changed = true;
  }
  if (changed) listeners.forEach(listener => listener());
}

/** Forgets a design's case values (the chip's × button). */
export function forgetCaseValues(designId: string): void {
  if (!entries.delete(designId)) return;
  versions.set(designId, (versions.get(designId) ?? 0) + 1);
  listeners.forEach(listener => listener());
}

/** Notified when the kept values change (App redraws the canvas and the chip). */
export function subscribeCaseValues(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
