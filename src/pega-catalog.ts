// Pega suggestions: case properties and data pages of the connected application, read once after Connect (read-only
// DX calls) and kept per server so the studio can offer them in the Pega property and Data page boxes.
// DX API v2 has no "list properties" endpoint, so the catalogue is assembled from:
// - Pega's own discovery, GET data_objects (plan C6/B3; live on 26.1.1, P0.4: dataObjects[] with classID,
//   dataObjectID, defaultListDataView, isDefaultListDataViewQueryable): each case type's default list data view, whose
//   metadata lists the case properties with label, type and picklist values; the other data objects' list data views
//   are offered as data pages. Where Pega does not list a case type, or the metadata of the list it names cannot be
//   read, its list data page by the Blueprint/App Studio naming convention (D_<CaseType>List) is tried instead;
// - each case type's create form (embedded properties such as CookingDetails.CookingTime, and data pages it references);
// - standard data pages (worklist, case history, operator).
import { parseFormFields } from './pega.ts';
import type { CaseType, PegaClient, PegaConfig } from './pega.ts';
import { writeStoredJson } from './storage.ts';

export interface CatalogProperty {
  /** Property path without the leading dot, e.g. "RecipeTitle" or "CookingDetails.CookingTime". */
  id: string;
  label: string;
  /** Pega type (Text, Integer, Date, …) or the control kind when only the form was read. */
  type: string;
  /** Case type names the property was found in. */
  caseTypes: string[];
  /** Case type class IDs it was found in (older stored catalogues lack it). Groups suggestions by case type. */
  caseTypeIds?: string[];
  /** Picklist values, when Pega lists them. */
  options: string[];
  description: string;
  /** px/py/pz properties (Pega's own). Offered after the application's own properties. */
  system: boolean;
  /** The most characters Pega keeps in it, when Pega says (data view metadata `maxLength`, e.g. 256 for a single-line
   *  text property on 26.1.1; a longer value is refused on Submit). */
  maxLength?: number;
  /** Per case type class (lower case): how the property is on that case type's Create form, as Connect read the form's
   *  view (not the field-catalogue fallback). Kept per class: one property name can be a text field on one case type's
   *  form and a list or read-only on another's (review 7220105). Absent in catalogues read before 2026-12-22. */
  forms?: Record<string, CatalogFormField>;
}
/** A property as one case type's Create form shows it. */
export interface CatalogFormField { type: string; kind: string; readOnly: boolean; options?: string[] }
export interface CatalogDataPage {
  id: string;
  label: string;
  className: string;
  /** List or Page. */
  structure: string;
  queryable: boolean;
  parameters: string[];
  fields: string[];
}
export interface PegaCatalog { server: string; loadedAt: number; properties: CatalogProperty[]; dataPages: CatalogDataPage[] }

const empty = (server = ''): PegaCatalog => ({ server, loadedAt: 0, properties: [], dataPages: [] });
export const STANDARD_DATA_PAGES = ['D_pyMyWorkList', 'D_pyWorkHistory', 'D_OperatorID'];
const isSystem = (id: string) => /^p[xyz][A-Z]/.test(id);
const text = (value: unknown) => typeof value === 'string' ? value : '';

/** D_<CaseType>List: the list data page App Studio creates for every case type (the fallback when Pega's data_objects
 *  does not name it, see listDataViews). */
export function listDataPageOf(caseType: CaseType): string {
  const last = caseType.id.split('-').filter(Boolean).pop() ?? '';
  return `D_${/^[A-Za-z][A-Za-z0-9_]*$/.test(last) ? last : caseType.name.replace(/[^A-Za-z0-9_]/g, '')}List`;
}

/** One entry of Pega's GET data_objects answer (src/dx-api.ts dataobjects.list; P0.4). */
export interface DataObjectInfo { classID: string; dataObjectID: string; defaultListDataView: string; queryable: boolean }
/** Pega's data objects from a GET data_objects answer: those that name a default list data view. */
export function dataObjectsOf(answer: unknown): DataObjectInfo[] {
  const items = (answer as { dataObjects?: unknown })?.dataObjects;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: Record<string, any>) => {
    const view = text(item?.defaultListDataView);
    if (!/^D_[A-Za-z][\w]*$/.test(view)) return [];
    return [{ classID: text(item.classID), dataObjectID: text(item.dataObjectID), defaultListDataView: view, queryable: item.isDefaultListDataViewQueryable !== false }];
  });
}
/** A case type's list data view: the default list data view Pega names for its class, else the naming convention. */
export function listDataViewOf(caseType: CaseType, objects: DataObjectInfo[]): string {
  const found = objects.find(item => item.classID.toLowerCase() === caseType.id.toLowerCase());
  return found?.defaultListDataView || listDataPageOf(caseType);
}

/** Properties from a data page's metadata (`fields`): id, label, type, picklist values. */
export function metadataProperties(meta: unknown, caseTypeName = ''): CatalogProperty[] {
  const fields = (meta as { fields?: unknown })?.fields;
  if (!Array.isArray(fields)) return [];
  return fields.flatMap((field: Record<string, any>) => {
    const id = text(field?.fieldID).replace(/^\./, '');
    if (!/^[A-Za-z_][\w.]*$/.test(id)) return [];
    const values = Array.isArray(field.source?.availableValues) ? field.source.availableValues : [];
    return [{
      id, label: text(field.name) || id, type: text(field.dataType) || text(field.fieldType),
      caseTypes: caseTypeName ? [caseTypeName] : [], options: values.map((item: any) => text(item?.value) || text(item?.displayValue)).filter(Boolean),
      description: text(field.description), system: isSystem(id),
      ...(Number.isInteger(field.maxLength) && field.maxLength > 0 ? { maxLength: field.maxLength as number } : {}),
    }];
  });
}

/** A data page entry from its metadata. */
export function metadataDataPage(id: string, meta: unknown): CatalogDataPage {
  const data = (meta ?? {}) as Record<string, any>;
  return {
    id, label: text(data.name) || id, className: text(data.classID), structure: text(data.structure) || 'List', queryable: data.isQueryable !== false,
    parameters: Array.isArray(data.parameters) ? data.parameters.map((item: any) => text(item?.name)).filter(Boolean) : [],
    fields: Array.isArray(data.fields) ? data.fields.map((item: any) => text(item?.fieldID)).filter(Boolean) : [],
  };
}

/** Data page names referenced anywhere in a DX response (dropdown sources, list views, embedded data). */
export function dataPageNamesIn(json: unknown): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 40) return;
    if (typeof value === 'string') { for (const match of value.matchAll(/\bD_[A-Za-z][A-Za-z0-9_]{1,80}\b/g)) found.add(match[0]); return; }
    if (Array.isArray(value)) { value.forEach(item => walk(item, depth + 1)); return; }
    if (value && typeof value === 'object') Object.values(value).forEach(item => walk(item, depth + 1));
  };
  walk(json, 0);
  return [...found];
}

/** Merges property lists: one entry per id, case types and options combined, the most descriptive label kept. */
export function mergeProperties(lists: CatalogProperty[][]): CatalogProperty[] {
  const byId = new Map<string, CatalogProperty>();
  for (const item of lists.flat()) {
    const current = byId.get(item.id);
    if (!current) { byId.set(item.id, { ...item, caseTypes: [...item.caseTypes], options: [...item.options] }); continue; }
    current.caseTypes = [...new Set([...current.caseTypes, ...item.caseTypes])];
    if (item.caseTypeIds?.length) current.caseTypeIds = [...new Set([...(current.caseTypeIds ?? []), ...item.caseTypeIds])];
    if (!current.options.length) current.options = [...item.options];
    if (item.forms) current.forms = { ...current.forms, ...item.forms };
    if (current.label === current.id && item.label !== item.id) current.label = item.label;
    if (!current.description) current.description = item.description;
    // The same name in several case types: the strictest limit counts (a value must fit wherever it is saved).
    if (item.maxLength && (!current.maxLength || item.maxLength < current.maxLength)) current.maxLength = item.maxLength;
    if (/^(input|textarea|select|date|checkbox|switch|radio|slider)$/.test(current.type) && item.type) current.type = item.type;
  }
  // The application's own properties first, then Pega's; alphabetical within each.
  return [...byId.values()].sort((a, b) => Number(a.system) - Number(b.system) || a.id.localeCompare(b.id));
}

/** Reads the catalogue from Pega. Every call is a read-only GET; a failing source is skipped, not fatal. */
export async function loadCatalog(client: PegaClient, caseTypes: CaseType[], server: string): Promise<PegaCatalog> {
  const metadata = async (id: string) => {
    const response = await client.requestRaw(`data_views/${encodeURIComponent(id)}/metadata`).catch(() => null);
    return response?.ok && response.data && typeof response.data === 'object' ? response.data : null;
  };
  const discovered = await client.requestRaw('data_objects').catch(() => null);
  const objects = discovered?.ok ? dataObjectsOf(discovered.data) : [];
  const properties: CatalogProperty[][] = [];
  const pages = new Map<string, CatalogDataPage>();
  const caseClasses = new Set(caseTypes.map(caseType => caseType.id.toLowerCase()));
  // The other data objects' list data views are data pages to offer (their fields are not case properties).
  const referenced = new Set<string>([...STANDARD_DATA_PAGES, ...objects.filter(item => !caseClasses.has(item.classID.toLowerCase())).map(item => item.defaultListDataView)]);
  await Promise.all(caseTypes.map(async caseType => {
    const named = listDataViewOf(caseType, objects);
    const convention = listDataPageOf(caseType);
    const [namedMeta, form] = await Promise.all([
      metadata(named),
      client.requestRaw(`casetypes/${encodeURIComponent(caseType.id)}/actions/Create`).catch(() => null),
    ]);
    // The list data view Pega names whose metadata cannot be read: the naming convention's list is tried instead.
    const fallback = !namedMeta && named !== convention;
    const meta = fallback ? await metadata(convention) : namedMeta;
    const listPage = fallback ? convention : named;
    if (meta) { pages.set(listPage, metadataDataPage(listPage, meta)); properties.push(metadataProperties(meta, caseType.name).map(item => ({ ...item, caseTypeIds: [caseType.id] }))); }
    if (form?.ok) {
      const { fields: formFields, fromView } = parseFormFields(form.data);
      properties.push(formFields.map(field => ({ id: field.property.replace(/^\./, ''), label: field.label, type: field.type || field.kind, caseTypes: [caseType.name], caseTypeIds: [caseType.id], options: field.options, description: '', system: isSystem(field.property), ...(fromView ? { forms: { [caseType.id.toLowerCase()]: { type: field.type ?? '', kind: field.kind, readOnly: !!(field.readOnly || field.calculated), options: field.options ?? [] } } } : {}) })));
      dataPageNamesIn(form.data).forEach(name => referenced.add(name));
    }
  }));
  await Promise.all([...referenced].filter(id => !pages.has(id)).map(async id => { const meta = await metadata(id); if (meta) pages.set(id, metadataDataPage(id, meta)); }));
  return { server, loadedAt: Date.now(), properties: mergeProperties(properties), dataPages: [...pages.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}

// ---- Store: one catalogue per server, kept in localStorage (names only, no case data) ----------------------------
const KEY = 'constellation-studio.catalog.';
const listeners = new Set<() => void>();
let current: PegaCatalog = empty();
export const catalogServer = (config: Pick<PegaConfig, 'server' | 'appPath'>) => `${config.server.trim().replace(/\/+$/, '')}${config.appPath.replace(/\/+$/, '')}`.toLowerCase();

export function getCatalog() { return current; }
export function subscribeCatalog(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(next: PegaCatalog) { current = next; listeners.forEach(listener => listener()); }

/** Shows the catalogue saved for this server (if any) until the next Connect refreshes it. */
export function showCatalogFor(config: Pick<PegaConfig, 'server' | 'appPath'>) {
  const server = catalogServer(config);
  if (current.server === server) return;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY + server) ?? 'null');
    publish(saved && saved.server === server && Array.isArray(saved.properties) && Array.isArray(saved.dataPages) ? saved : empty(server));
  } catch { publish(empty(server)); }
}
export function setCatalog(catalog: PegaCatalog) {
  publish(catalog);
  writeStoredJson(KEY + catalog.server, catalog);
}

/** The suggestion line shown in the browser's list: label, type and case types. */
export const propertyHint = (item: CatalogProperty) => [item.label !== item.id ? item.label : '', item.type, item.caseTypes.join(', ')].filter(Boolean).join(' · ');
export const dataPageHint = (item: CatalogDataPage) => [item.label !== item.id ? item.label : '', item.structure, item.parameters.length ? `params: ${item.parameters.join(', ')}` : ''].filter(Boolean).join(' · ');

/** One suggestion in a Pega property / data page box (CatalogInput). */
export interface Suggestion { value: string; hint: string }
const MAX_SHOWN = 200;

/** Suggestions matching the typed text: starts-with first, then contains (name or hint), in catalogue order. */
/** The group index of each suggestion (groups.length = the rest), and the shown list ordered by it (stable). */
export function groupSuggestions<T extends { value: string }>(items: T[], groups: readonly { ids: ReadonlySet<string> }[]): { item: T; group: number }[] {
  const of = (value: string) => { const index = groups.findIndex(group => group.ids.has(value)); return index < 0 ? groups.length : index; };
  return items.map((item, order) => ({ item, group: of(item.value), order })).sort((a, b) => a.group - b.group || a.order - b.order).map(({ item, group }) => ({ item, group }));
}

export function filterSuggestions(items: Suggestion[], typed: string): Suggestion[] {
  const text = typed.trim().replace(/^\./, '').toLowerCase();
  if (!text) return items.slice(0, MAX_SHOWN);
  const starts = items.filter(item => item.value.toLowerCase().startsWith(text));
  const contains = items.filter(item => !item.value.toLowerCase().startsWith(text) && `${item.value} ${item.hint}`.toLowerCase().includes(text));
  return [...starts, ...contains].slice(0, MAX_SHOWN);
}

/** The `{.Property` being typed right before the caret in a text, if any: where it starts (at "{") and what is typed. */
export function placeholderAt(text: string, caret: number): { start: number; typed: string } | null {
  const match = /\{\.([A-Za-z_][\w.]*)?$/.exec(text.slice(0, caret));
  return match ? { start: match.index, typed: match[1] ?? '' } : null;
}
/** Puts `{.Property}` in place of the one being typed (and a closing brace already there), caret after it. */
export function insertPlaceholder(text: string, start: number, caret: number, property: string): { text: string; caret: number } {
  const after = text.slice(caret).replace(/^[\w.]*\}?/, '');
  const inserted = `{.${property}}`;
  return { text: `${text.slice(0, start)}${inserted}${after}`, caret: start + inserted.length };
}
/** `{.Property}` placeholders in a text, without the braces and dot. */
export const placeholdersIn = (text: string): string[] => [...text.matchAll(/\{\.([A-Za-z_][\w.]*)\}/g)].map(match => match[1]);
