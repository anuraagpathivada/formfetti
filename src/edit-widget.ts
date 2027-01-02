// Editing a case through Pega's own Edit details action (pyUpdateCaseDetails): which fields its view offers, what changed,
// and what to say when Pega refuses. Shared by the exported app (case page Details, via rich.ts) and the Editable widget
// published into Pega (pega-edit-widget.ts). No imports, enums or parameter properties: scripts/sync-runtime.mjs ships
// this file as text (src/runtime/studio-edit-source.ts) and it is compiled as-is by the exported app and Pega's builder.

/** A field line of a case summary or details: "Label | Sample value | .Property"; the property (optional, last part,
 * also "@P .Property") is the case property the exported app shows live; the sample shows in the design. */
export const fieldLine = (entry: string) => {
  const parts = entry.split('|').map(part => part.trim());
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const property = /^(@P\s+)?\.[A-Za-z_][\w.]*$/.test(last) ? last.replace(/^@P\s+/, '') : '';
  return { label: parts[0] ?? '', value: (property ? parts.slice(1, -1) : parts.slice(1)).join(' | '), property };
};

/** A field of Pega's Edit details view (the case page's Details edit through it in the exported app). */
export interface EditField { property: string; label: string; type: string; required: boolean; readOnly: boolean; value: unknown; options: { key: string; value: string }[] }
const compactName = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The Edit view field a designed line edits: its property ("… | .RecipeTitle"), else the field whose label or
 * property matches the line's label. */
export function editFieldFor(line: string, fields: EditField[]): EditField | undefined {
  const field = fieldLine(line);
  const property = field.property.replace(/^\./, '');
  if (property) return fields.find(item => item.property === property);
  return fields.find(item => compactName(item.label) === compactName(field.label) || compactName(item.property) === compactName(field.label));
}

/** A value as the browser's control wants it (date-times as local "YYYY-MM-DDTHH:mm"), and back for Pega. */
export const toInput = (field: EditField, value: unknown): unknown => {
  if (value === undefined || value === null) return '';
  if (field.type === 'DateTime' && value) { const date = new Date(String(value)); if (!Number.isNaN(date.getTime())) return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  if (field.type === 'Date') return String(value).slice(0, 10);
  return value;
};
export function fromInput(field: EditField, value: unknown): unknown {
  if (field.type === 'DateTime' && value) return new Date(String(value)).toISOString();
  return ['Integer', 'Decimal', 'Currency', 'Percentage'].includes(field.type) && value !== '' ? Number(value) : value;
}

/** The control a field of a template setting gets, from Pega's field metadata. */
function controlType(meta: { type?: unknown; datasource?: { records?: unknown[] } }): string {
  const kind = String(meta.type ?? '');
  const types: Record<string, string> = { TrueFalse: 'Checkbox', Date: 'Date', DateTime: 'DateTime', Integer: 'Integer', Decimal: 'Decimal' };
  if (types[kind]) return types[kind];
  return (meta.datasource?.records ?? []).length ? 'Dropdown' : 'TextInput';
}
/** One field of the Edit details view: its label, type, required/read-only, current value and picklist. */
function editField(property: string, type: string, own: boolean, config: any, meta: any, content: any): EditField {
  const label = own && typeof config.label === 'string' && !config.label.startsWith('@') ? config.label : String(meta.label ?? property);
  const records: any[] = meta.datasource?.records ?? [];
  return { property, label, type, required: own && (config.required === true || config.required === 'true'),
    readOnly: (own && (config.readOnly === true || config.readOnly === 'true')) || meta.isReadOnly === true, value: content?.[property],
    options: records.map(record => ({ key: String(record.key ?? record.value ?? ''), value: String(record.value ?? record.key ?? '') })) };
}

/** The fields of an Edit details form (the DX response of GET cases/{ID}/actions/pyUpdateCaseDetails?viewType=form):
 * editable controls bound to "@P .Property", labels and picklists from Pega's field metadata, current values from the
 * case. Settings such as "field1Value": "@P .Prop" (studio-published templates) count too; referenced views are
 * followed; list editors, tables and repeating groups hold rows of a page list, so they are skipped. */
export function editViewFields(data: unknown): EditField[] {
  const body = (data ?? {}) as any;
  const info = body?.data?.caseInfo ?? body?.caseInfo ?? {};
  const resources = body?.uiResources?.resources?.fields ?? {};
  // A property several classes define has one entry per class: the case's own (its read-only mark, its type).
  const metaOf = (property: string) => { const all = resources[property] ?? []; return all.find((entry: any) => entry?.classID === info?.caseTypeID) ?? all[0] ?? {}; };
  const views = body?.uiResources?.resources?.views ?? {};
  const visited = new Set<string>();
  const found: EditField[] = [];
  const seen = new Set<string>();
  const reference = (value: unknown) => typeof value === 'string' ? /^@P \.([A-Za-z_][\w]*)$/.exec(value)?.[1] : undefined;
  const visit = (node: any) => {
    if (!node || typeof node !== 'object') return;
    const config = node.config ?? {};
    const add = (property: string, type: string, own: boolean) => {
      if (seen.has(property)) return;
      seen.add(property);
      found.push(editField(property, type, own, config, metaOf(property), info?.content));
    };
    const own = reference(config.value);
    if (own) add(own, String(node.type ?? ''), true);
    for (const [name, value] of Object.entries(config)) {
      const property = name !== 'value' && name.endsWith('Value') ? reference(value) : undefined;
      if (!property) continue;
      add(property, controlType(metaOf(property)), false);
    }
    if (node.type === 'reference' && config.type === 'view' && typeof config.name === 'string' && !visited.has(config.name)) {
      visited.add(config.name);
      for (const view of views[config.name] ?? []) visit(view);
    }
    for (const child of node.children ?? []) {
      if (child?.config?.referenceList || /Table|List|Repeat|FieldGroup|Embedded/i.test(String(child?.type ?? ''))) continue;
      visit(child);
    }
  };
  visit(body?.uiResources?.root);
  return found;
}

/** What to send: only the values that differ from the case (compared as the control shows them), converted back for
 * Pega. Values of fields that are not in the view or are read-only there are never sent. */
export function changedValues(fields: EditField[], values: Record<string, unknown>): Record<string, unknown> {
  const changed: Record<string, unknown> = {};
  for (const [property, value] of Object.entries(values)) {
    const field = fields.find(item => item.property === property);
    if (!field || field.readOnly) continue;
    const before = toInput(field, field.value);
    if (String(before ?? '') === String(value ?? '')) continue;
    changed[property] = fromInput(field, value);
  }
  return changed;
}

/** A widget can edit only an open case: on a landing page there is no case ID. */
export const isCaseContext = (caseId: unknown): caseId is string => typeof caseId === 'string' && caseId.trim() !== '';

/** Whether the case offers Edit details to this person: true / false from its available actions, undefined when the
 * actions could not be read (then the GET decides). */
export function hasEditAction(actions: unknown): boolean | undefined {
  if (!Array.isArray(actions)) return undefined;
  return actions.some(action => action && typeof action === 'object' && (action as { ID?: unknown }).ID === 'pyUpdateCaseDetails');
}

/** The eTag of a response from Pega's rest client (axios-like headers, any capitalisation, or a Headers object). */
export function etagOf(response: unknown): string {
  const headers = (response as { headers?: any } | null)?.headers;
  if (!headers) return '';
  if (typeof headers.get === 'function') return String(headers.get('etag') ?? '');
  return String(headers.etag ?? headers.ETag ?? headers.Etag ?? '');
}

/** Status and body of a failed call: error.response (axios-like, Pega's rest client) or the error itself. */
export function errorOf(error: unknown): { status: number; data: unknown } {
  const value = (error ?? {}) as any;
  if (value.response && typeof value.response === 'object') return { status: Number(value.response.status ?? 0) || 0, data: value.response.data ?? null };
  return { status: Number(value.status ?? 0) || 0, data: value.data ?? null };
}

/** Pega message IDs that mean "your eTag is missing or stale", even when the status is 403 or 400. */
const STALE = /Pega_API_02[01]|ifMatchHeader|If-Match/i;
const text = (data: unknown) => { try { return typeof data === 'string' ? data : JSON.stringify(data ?? ''); } catch { return ''; } };
export const LOCKED_TEXT = 'The case is open by someone else (locked). Try again later.';
export const CHANGED_TEXT = 'The case changed since you opened it. Reload and try again.';
export const NOT_ALLOWED_TEXT = 'You are not allowed to edit this case.';

/** Pega's own message of an error body (localizedValue, or the messages in errorDetails), else ''. */
export function pegaMessage(data: unknown): string {
  const body = (data ?? {}) as any;
  if (typeof body !== 'object') return '';
  const details: string[] = Array.isArray(body.errorDetails)
    ? body.errorDetails.map((item: any) => String(item?.localizedValue ?? '').trim()).filter(Boolean) : [];
  if (details.length) return details.filter((item, index) => details.indexOf(item) === index).join(' ');
  return typeof body.localizedValue === 'string' ? body.localizedValue.trim() : '';
}

/** What to tell the person when saving (or opening) fails: Pega's own message when it sent one; else locked (423,
 * Pega_API_031), changed meanwhile (409, 412, or 403/400 naming a missing or stale eTag), not allowed (403). */
export function saveProblem(status: number, data: unknown): string {
  const own = pegaMessage(data);
  if (own) return own;
  const body = text(data);
  if (status === 423 || /Pega_API_031/.test(body)) return LOCKED_TEXT;
  if (status === 409 || status === 412) return CHANGED_TEXT;
  if ((status === 403 || status === 400) && STALE.test(body)) return CHANGED_TEXT;
  if (status === 403) return NOT_ALLOWED_TEXT;
  if (status === 401) return 'Your Pega session expired. Sign in again.';
  if (!status) return 'Pega could not be reached. Try again.';
  return `Saving failed (${status}).`;
}

/** Whether a failed GET of the Edit details form means "this case has no Edit details action for you" (a note, not an
 * error): 404, or 403 that is not about the eTag. */
export const noEditAction = (status: number, data: unknown) => status === 404 || (status === 403 && !STALE.test(text(data)));

/** Why a designed field cannot be saved from an Editable widget ('' when it can). */
export const CANNOT_SAVE_TEXT = 'This field cannot be saved from a widget.';
export const NOT_IN_VIEW_TEXT = "Not in this case type's Edit details view, so it cannot be saved here.";
export const READ_ONLY_TEXT = "Read-only in this case type's Edit details view, so it cannot be saved here.";
/** A designed field (one property, or two for a range) against the Edit details view: every property must be in the
 * view and editable there. */
export function fieldLock(fields: EditField[], properties: string[]): string {
  for (const property of properties) {
    const field = fields.find(item => item.property === property);
    if (!field) return NOT_IN_VIEW_TEXT;
    if (field.readOnly) return READ_ONLY_TEXT;
  }
  return '';
}
