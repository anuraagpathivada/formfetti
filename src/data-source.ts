// Data binding: a data component (table, list, chart, KPI, timeline, to-do) can read its rows from a Pega
// list data page instead of the sample text. The design keeps a sample snapshot (item.detail / item.text) so the
// canvas and offline exports still render; live targets (Pega widgets, React SDK, runner, React app) load real rows.
// Pure module: imported by studio.ts, tests and exporters.
import { cellToneRules } from './rich.ts';

export const bindableKinds = ['datatable', 'list', 'chart', 'stat', 'timeline', 'todo', 'kanban', 'calendar', 'carousel', 'tree', 'quicklinks', 'menubutton', 'accordion', 'selecteditems', 'articles', 'table', 'search', 'lightbox'] as const;
export type BindableKind = typeof bindableKinds[number];
export const aggregates = ['count', 'sum', 'average', 'first'] as const;
export type Aggregate = typeof aggregates[number];

export interface DataSource {
  /** Pega list data page, e.g. D_CaseList. */
  dataPage: string;
  /** Data page parameters as a JSON object (string, number or null values). */
  parameters: string;
  /** Property paths read from each row, one per role (see `roles`); tables use one per column. */
  fields: string[];
  /** Column headings for tables; other kinds ignore it. */
  labels: string[];
  /** Maximum rows shown. */
  limit: number;
  /** KPI only: how rows become one number. */
  aggregate: Aggregate;
  /** What clicking an item (a table's link column) does: open the row's case, open the row's link, or nothing.
   * Quick links and menus take each item's target from their Target field instead ("case:…", "action:…", "https://…"). */
  action?: RowAction;
  /** The row property holding the case key/ID (open, action), the https address (link) or the assignment key
   *  (assignment: a worklist row, D_pyMyWorkList's pzInsKey); empty = pzInsKey / pyID. */
  actionField?: string;
  /** action 'action': the case action (flow action ID) opened on the row's case, e.g. pyUpdateCaseDetails. */
  actionName?: string;
  /** Tables: the column (0-based) whose cells run the row action; -1 = none. */
  linkColumn?: number;
  /** Tables: rows people can select, one or several (absent = none). */
  select?: RowSelect;
  /** Tables: an action run on the case of every selected row (custom, level 2; Pega's own bulk actions come first). */
  bulk?: BulkAction;
  /** Tables and lists: rows per page; Previous / Next read the data page one page at a time (absent = no paging). */
  pageSize?: number;
  /** Tables and lists: one filter box per property (contains, any case). Search: the properties its box looks in. */
  filters?: string[];
  /** Behaviour switch "Reload when the case moves on" (Product extension 2): inside Pega and the runner the part also
   *  reloads when this page submits a step or finishes creating a case (Pega's case events, heard in this browser only:
   *  not other people's changes). Absent = off. */
  reloadOnCase?: boolean;
  /** Tables and lists with filter boxes: "Rows only after a filter is filled". Nothing is read from the data page until
   *  at least one filter box has a value; the part asks people to fill one instead. Absent = off. */
  filterFirst?: boolean;
  /** Charts: rows with the same Label make one bar, counted ('count') or with their Value added up ('sum');
   *  absent = one bar per row. A dashboard's "claims by status" is a count. */
  group?: ChartGroup;
}
export const chartGroups = ['count', 'sum'] as const;
export type ChartGroup = typeof chartGroups[number];
/** Kinds with paging and filter boxes (a table/list setting); search uses `filters` as the properties it searches. */
export const pagedKinds: ReadonlySet<string> = new Set(['datatable', 'table', 'list']);
export const filterKinds: ReadonlySet<string> = new Set(['datatable', 'table', 'list', 'search']);
/** Tables: any number of columns, each with a heading (the data table and the simple table). */
export const isTableKind = (kind: string) => kind === 'datatable' || kind === 'table';
export const rowActions = ['none', 'open', 'link', 'action', 'assignment'] as const;
export const rowSelects = ['single', 'multi'] as const;
export type RowSelect = typeof rowSelects[number];
/** Move each selected case to a stage (e.g. an alternate "Rejected" stage, ALT3) or run a case action on it, through
 * DX API v2 as the signed-in user, one case at a time (src/runtime/StudioData.tsx bulkRun). */
export interface BulkAction {
  /** The button's words, e.g. "Close selected". */
  label: string;
  kind: 'stage' | 'action';
  /** Stage ID (ALT3, PRIM2) or flow action ID (pyUpdateCaseDetails). */
  id: string;
  /** Row property with the case key; empty = pzInsKey, then pxRefObjectKey (worklists), pyID. */
  keyField?: string;
}
/** Pega's own way to act on many cases at once (docs.pega.com "Enabling bulk processing of cases"; forums.pega.com
 *  "Bulk actions in Constellation", 2026-11-26). Shown in the table's inspector and the Set up checklist: the studio
 *  cannot configure it (it is not a view setting). */
export const PEGA_BULK_WAY = [
  "Pega's own bulk actions (keeps Pega's guardrails; level 1):",
  '1. Case type → Workflow → Optional actions → Case wide actions (or the stage\'s actions): add the action people run on many cases, e.g. a flow action that resolves or withdraws the case.',
  '2. Open that flow action → Actions tab → Bulk processing: clear "Disqualify this Action from bulk processing" (optionally select "Run this Action only from bulk processing"). Values people enter in the bulk action are copied to every selected case.',
  '3. Show the cases in a Pega list view (a landing page or a table) whose data page returns pyID; a report definition source is safest (one report: an activity-sourced data page hid the button). In the list view\'s settings tick "Allow bulk actions".',
  '4. People select up to 250 rows and pick the action from the list\'s Actions button. It shows only when every selected case is in the same stage or step, and Pega skips cases it cannot lock without saying so.',
].join('\n');
/** Stage and action IDs (ALT3, pyUpdateCaseDetails, Approve-Recipe). */
export const STAGE_OR_ACTION_ID = /^[A-Za-z][\w-]{0,63}$/;
export type RowAction = typeof rowActions[number];
/** Kinds whose items can run a row action (quick links and menus use their Target field). */
export const actionKinds: ReadonlySet<string> = new Set(['datatable', 'list', 'timeline', 'todo', 'kanban', 'calendar', 'carousel', 'tree', 'selecteditems', 'table', 'search']);

export const isBindable = (kind: string): kind is BindableKind => (bindableKinds as readonly string[]).includes(kind);

/** What each mapped field is used for, per kind. Tables take any number of columns. */
export const roles: Record<BindableKind, string[]> = {
  datatable: [],
  list: ['Title', 'Subtitle'],
  chart: ['Label', 'Value'],
  stat: ['Value'],
  timeline: ['Event', 'Time'],
  todo: ['Task', 'Case ID', 'Due'],
  kanban: ['Card', 'Column (group by)'],
  calendar: ['Event', 'Date'],
  carousel: ['Title', 'Detail'],
  tree: ['Item', 'Group'],
  quicklinks: ['Label', 'Description', 'Target'],
  menubutton: ['Label', 'Target'],
  accordion: ['Title', 'Body'],
  selecteditems: ['Item'],
  articles: ['Title', 'Summary', 'Link'],
  table: [],
  search: ['Result', 'Detail'],
  lightbox: ['Caption', 'Image address (https)'],
};
/** Common Pega property suggestions per role, used as starting values. Kinds that start on D_pyMyWorkList use its
 *  rows' own names (class Assign-Worklist: pxRefObjectInsName, pyAssignmentStatus; checked live 2026-11-27: Pega
 *  refuses a query that selects pyID or pyStatusWork there). */
const suggested: Record<BindableKind, string[]> = {
  datatable: ['pxRefObjectInsName', 'pyLabel', 'pyAssignmentStatus', 'pxUpdateDateTime'],
  list: ['pyLabel', 'pyAssignmentStatus'],
  chart: ['pyLabel', 'Amount'],
  stat: ['pxRefObjectInsName'],
  timeline: ['pyLabel', 'pxCreateDateTime'],
  todo: ['pyLabel', 'pxRefObjectInsName', 'pxUrgencyAssign'],
  kanban: ['pxRefObjectInsName', 'pyAssignmentStatus'],
  calendar: ['pyLabel', 'pxDeadlineTime'],
  carousel: ['pyLabel', 'pyStatusWork'],
  tree: ['pxRefObjectInsName', 'pyAssignmentStatus'],
  quicklinks: ['pyLabel', 'pyDescription', 'pyURL'],
  menubutton: ['pyLabel', 'pyURL'],
  accordion: ['pyLabel', 'pyDescription'],
  selecteditems: ['pyLabel'],
  articles: ['pyLabel', 'pyDescription', 'pyURL'],
  table: ['pxRefObjectInsName', 'pyLabel', 'pyAssignmentStatus'],
  search: ['pyLabel', 'pyID'],
  lightbox: ['pyLabel', 'pyURL'],
};
const suggestedPage: Record<BindableKind, string> = {
  datatable: 'D_pyMyWorkList', list: 'D_pyMyWorkList', chart: '', stat: 'D_pyMyWorkList', timeline: '', todo: 'D_pyMyWorkList',
  kanban: 'D_pyMyWorkList', calendar: 'D_pyMyWorkList', carousel: '', tree: 'D_pyMyWorkList', quicklinks: '', menubutton: '', accordion: '', selecteditems: '', articles: '',
  table: 'D_pyMyWorkList', search: '', lightbox: '',
};

export function defaultSource(kind: BindableKind): DataSource {
  return {
    dataPage: suggestedPage[kind], parameters: '{}', fields: [...suggested[kind]],
    labels: kind === 'datatable' ? ['Case ID', 'Title', 'Status', 'Updated'] : kind === 'table' ? ['Case ID', 'Title', 'Status'] : [],
    limit: kind === 'stat' ? 500 : kind === 'chart' ? 12 : 25, aggregate: 'count',
  };
}

export const DATA_PAGE = /^[A-Za-z][\w-]{0,99}$/;
export const PROPERTY_PATH = /^\.?[A-Za-z_][\w]{0,80}(\.[A-Za-z_][\w]{0,80}){0,5}$/;

/** Parses data page parameters; throws a readable error for anything but a flat JSON object. */
export function parseParameters(text: string): Record<string, string | number | null> {
  let parsed: unknown;
  try { parsed = JSON.parse(text.trim() || '{}'); } catch { throw new Error('Data page parameters must be valid JSON, e.g. {"Status": "Open"}.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Data page parameters must be a JSON object.');
  const result: Record<string, string | number | null> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (!/^[A-Za-z_]\w{0,80}$/.test(name)) throw new Error(`Invalid parameter name "${name}".`);
    if (value !== null && typeof value !== 'string' && typeof value !== 'number') throw new Error('Parameter values must be strings, numbers or null.');
    Object.defineProperty(result, name, { value, enumerable: true });
  }
  return result;
}

/** Case property references in parameters: string values written the Pega way, "@P .CustomerID". */
export const CASE_REFERENCE = /^@P\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/;
/** Property paths ("CustomerID", "Customer.ID") that the parameters read from the current case. */
export function parameterReferences(text: string): string[] {
  try { return [...new Set(Object.values(parseParameters(text)).flatMap(value => typeof value === 'string' && CASE_REFERENCE.test(value.trim()) ? [value.trim().match(CASE_REFERENCE)![1]] : []))]; }
  catch { return []; }
}
/**
 * Parameters with "@P .Property" values replaced from `lookup` (the case, or test values while designing) and "@R .X"
 * from `record` (the record of the record layout around, src/record-source.ts).
 * `missing` lists references with no value yet; callers wait instead of querying with an empty parameter.
 */
export function resolveParameters(text: string, lookup: (path: string) => unknown, record?: (path: string) => unknown): { params: Record<string, string | number | null>; missing: string[] } {
  const parsed = parseParameters(text);
  const params: Record<string, string | number | null> = {};
  const missing: string[] = [];
  for (const [name, value] of Object.entries(parsed)) {
    Object.defineProperty(params, name, { value, enumerable: true, writable: true, configurable: true });
    // "@R .X": a value of the record of the record layout around (src/record-source.ts); waits without one.
    const fromRecord = typeof value === 'string' ? value.trim().match(/^@R\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/) : null;
    const match = fromRecord ?? (typeof value === 'string' ? value.trim().match(CASE_REFERENCE) : null);
    if (!match) continue;
    const found = fromRecord ? record?.(match[1]) : lookup(match[1]);
    // A page or a list is no parameter value (it would be sent as "[object Object]"): the part waits.
    if (found === undefined || found === null || found === '' || typeof found === 'object') { missing.push(match[1]); continue; }
    Object.defineProperty(params, name, { value: typeof found === 'number' ? found : String(found), enumerable: true, writable: true, configurable: true });
  }
  return { params, missing };
}

/** Validates a node's data source (null = sample data). Throws on invalid input. */
export function checkSource(kind: string, value: unknown): DataSource | null {
  if (value === null || value === undefined) return null;
  if (!isBindable(kind)) throw new Error('This component cannot be bound to a data page.');
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid data source.');
  const source = value as Record<string, unknown>;
  const result = { ...defaultSource(kind), ...source } as DataSource;
  if (typeof result.dataPage !== 'string' || (result.dataPage && !DATA_PAGE.test(result.dataPage))) throw new Error('Data page names use letters, digits, - and _ (for example D_CaseList).');
  if (typeof result.parameters !== 'string' || result.parameters.length > 2000) throw new Error('Invalid data page parameters.');
  parseParameters(result.parameters);
  const list = (items: unknown, max: number, test: (text: string) => boolean, what: string) => {
    if (!Array.isArray(items) || items.length > max || items.some(item => typeof item !== 'string' || (item && !test(item)))) throw new Error(`Invalid data source ${what}.`);
    return items as string[];
  };
  result.fields = list(result.fields, 12, text => PROPERTY_PATH.test(text), 'fields');
  result.labels = list(result.labels, 12, text => text.length <= 80, 'labels');
  if (!Number.isInteger(result.limit) || result.limit < 1 || result.limit > 500) throw new Error('Row limit must be between 1 and 500.');
  if (!(aggregates as readonly string[]).includes(result.aggregate)) throw new Error('Invalid KPI aggregate.');
  const action = result.action ?? 'none';
  if (!(rowActions as readonly string[]).includes(action)) throw new Error('Invalid row action.');
  const actionField = result.actionField ?? '';
  if (typeof actionField !== 'string' || (actionField && !PROPERTY_PATH.test(actionField))) throw new Error('Invalid row action property.');
  const linkColumn = result.linkColumn ?? -1;
  if (!Number.isInteger(linkColumn) || linkColumn < -1 || linkColumn >= 12) throw new Error('Invalid link column.');
  const actionName = result.actionName ?? '';
  if (typeof actionName !== 'string' || (actionName && !STAGE_OR_ACTION_ID.test(actionName))) throw new Error('Invalid case action ID.');
  const select = result.select;
  if (select !== undefined && (kind !== 'datatable' || !(rowSelects as readonly string[]).includes(select))) throw new Error('Invalid row selection.');
  let bulk: BulkAction | undefined;
  if (result.bulk !== undefined) {
    const raw = result.bulk as unknown as Record<string, unknown>;
    if (kind !== 'datatable' || !raw || typeof raw !== 'object') throw new Error('Invalid bulk action.');
    const label = typeof raw.label === 'string' ? raw.label.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40) : '';
    const keyField = typeof raw.keyField === 'string' ? raw.keyField.trim() : '';
    if ((raw.kind !== 'stage' && raw.kind !== 'action') || typeof raw.id !== 'string' || !STAGE_OR_ACTION_ID.test(raw.id) || (keyField && !PROPERTY_PATH.test(keyField))) throw new Error('Invalid bulk action: a stage ID (ALT3) or a case action ID, and a case key property.');
    bulk = { label: label || (raw.kind === 'stage' ? 'Move selected' : 'Run on selected'), kind: raw.kind, id: raw.id, ...(keyField ? { keyField } : {}) };
  }
  const pageSize = result.pageSize;
  if (pageSize !== undefined && (!pagedKinds.has(kind) || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)) throw new Error('Rows per page must be between 1 and 100 (tables and lists).');
  let filters: string[] | undefined;
  if (result.filters !== undefined) {
    if (!filterKinds.has(kind)) throw new Error('Only tables, lists and search have filters.');
    filters = list(result.filters, 6, text => PROPERTY_PATH.test(text), 'filters').filter(Boolean);
  }
  if (result.reloadOnCase !== undefined && typeof result.reloadOnCase !== 'boolean') throw new Error('Invalid "Reload when the case moves on" switch.');
  if (result.filterFirst !== undefined && (typeof result.filterFirst !== 'boolean' || (result.filterFirst && !pagedKinds.has(kind)))) throw new Error('"Rows only after a filter is filled" is a table and list setting.');
  if (result.group !== undefined && (kind !== 'chart' || !(chartGroups as readonly unknown[]).includes(result.group))) throw new Error('Grouping rows is a chart setting: count or sum.');
  return {
    dataPage: result.dataPage, parameters: result.parameters, fields: result.fields, labels: result.labels, limit: result.limit, aggregate: result.aggregate,
    ...(action !== 'none' ? { action } : {}), ...(actionField ? { actionField } : {}), ...(action === 'action' && actionName ? { actionName } : {}), ...(linkColumn >= 0 ? { linkColumn } : {}),
    ...(select ? { select } : {}), ...(bulk ? { bulk } : {}), ...(pageSize !== undefined ? { pageSize } : {}), ...(filters?.length ? { filters } : {}),
    ...(result.reloadOnCase ? { reloadOnCase: true } : {}),
    ...(result.filterFirst ? { filterFirst: true } : {}),
    ...(result.group ? { group: result.group } : {}),
  };
}

/** Reads a property path ("Customer.Name" or ".pyLabel") from a row; '' when missing or not a scalar. */
export function valueAt(row: unknown, path: string): string {
  let value: unknown = row;
  for (const segment of path.replace(/^\./, '').split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, segment)) return '';
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}
/** Pega date/time values made readable: ISO (2026-11-13T13:05:41.579Z), Pega (20261113T123514.699 GMT) and dates. Other text is trimmed. */
export function displayValue(text: string): string {
  const value = text.trim();
  const pega = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.\d+)? GMT$/);
  const iso = pega ? `${pega[1]}-${pega[2]}-${pega[3]}T${pega[4]}:${pega[5]}:${pega[6]}Z` : value;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) {
    const date = new Date(iso);
    if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return value;
}
const number = (text: string) => { const parsed = parseFloat(text.replace(/[^\d.-]/g, '')); return Number.isFinite(parsed) ? parsed : 0; };

/** One number from rows for a KPI. */
export function aggregate(rows: readonly unknown[], source: Pick<DataSource, 'aggregate' | 'fields'>): number {
  const field = source.fields[0] ?? '';
  if (source.aggregate === 'count' || !field) return rows.length;
  const values = rows.map(row => number(valueAt(row, field)));
  if (source.aggregate === 'first') return values[0] ?? 0;
  const sum = values.reduce((total, value) => total + value, 0);
  if (source.aggregate === 'sum') return sum;
  // An average is over the rows that have a value (runtime/StudioData.tsx aggregateRows does the same).
  const valued = rows.filter(row => valueAt(row, field) !== '').length;
  return valued ? sum / valued : 0;
}
export const formatNumber = (value: number) => new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(value);

/** A data page value as an item target: https links and case:/action: targets as they are, a case ID as "case:<ID>". */
export function asTarget(text: string): string {
  const value = text.trim();
  if (/^https:\/\/\S+$/i.test(value) || /^(action|case):/i.test(value)) return value;
  return /^([A-Z][A-Z0-9_-]*\s)?[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/.test(value) ? `case:${value}` : '';
}
const cell = (text: string) => text.replace(/[\n\r]+/g, ' ').replace(/,/g, ' ').replace(/\|/g, '/').trim();
/** A chart's points from the rows read (the row limit, as the live targets read them): one per row, or one per Label
 *  when grouped, largest first. */
export function chartPoints(rows: readonly unknown[], fields: readonly string[], group?: ChartGroup): { label: string; value: number }[] {
  const label = (row: unknown) => cell(displayValue(valueAt(row, fields[0] ?? ''))) || '—';
  if (!group) return rows.filter(row => valueAt(row, fields[1] ?? '') !== '').map(row => ({ label: label(row), value: number(valueAt(row, fields[1] ?? '')) }));
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (group === 'sum' && valueAt(row, fields[1] ?? '') === '') continue;
    totals.set(label(row), (totals.get(label(row)) ?? 0) + (group === 'count' ? 1 : number(valueAt(row, fields[1] ?? ''))));
  }
  return [...totals].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
}

/** Turns live rows into the component's sample text, so the canvas and offline exports show a real snapshot. */
export function snapshot(kind: BindableKind, source: DataSource, rows: readonly unknown[]): { text?: string; detail?: string } {
  const take = rows.slice(0, source.limit);
  const at = (row: unknown, index: number) => cell(displayValue(valueAt(row, source.fields[index] ?? '')));
  switch (kind) {
    case 'datatable': case 'table': {
      const head = source.fields.map((field, index) => cell(source.labels[index] || field.replace(/^\./, '')));
      return { detail: [head.join(', '), ...take.map(row => source.fields.map((_, index) => at(row, index) || '—').join(', '))].join('\n') };
    }
    case 'chart': return { detail: chartPoints(take, source.fields, source.group).map(point => `${point.label}, ${Math.round(point.value * 100) / 100}`).join('\n') };
    case 'stat': return { text: formatNumber(aggregate(rows, source)) };
    case 'list': case 'timeline': return { detail: take.map(row => `${at(row, 0) || '—'} | ${at(row, 1)}`).join('\n') };
    case 'todo': return { detail: take.map(row => `${at(row, 0) || '—'} | ${at(row, 1)} | ${at(row, 2)}`).join('\n') };
    case 'kanban': {
      const columns = new Map<string, string[]>();
      for (const row of take) { const column = at(row, 1) || 'Other'; columns.set(column, [...(columns.get(column) ?? []), at(row, 0) || '—']); }
      return { detail: [...columns].map(([column, cards]) => `${column}: ${cards.join(', ')}`).join('\n') };
    }
    case 'calendar': return { detail: take.map(row => { const date = valueAt(row, source.fields[1] ?? ''); const day = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(date)?.[3]; return `${day ? Number(day) : '—'} | ${at(row, 0) || '—'}`; }).join('\n') };
    case 'carousel': return { detail: take.map(row => `${at(row, 0) || '—'} | ${at(row, 1)}`).join('\n') };
    // Menus and quick links keep each item's target the way the studio writes it ("case:RS-2", "https://…").
    case 'menubutton': return { detail: take.map(row => [at(row, 0) || '—', asTarget(valueAt(row, source.fields[1] ?? ''))].filter(Boolean).join(' | ')).join('\n') };
    case 'quicklinks': return { detail: take.map(row => [at(row, 0) || '—', at(row, 1), asTarget(valueAt(row, source.fields[2] ?? ''))].filter((part, index) => index === 0 || part).join(' | ')).join('\n') };
    case 'accordion': return { detail: take.map(row => `${at(row, 0) || '—'} | ${at(row, 1)}`).join('\n') };
    case 'selecteditems': return { detail: take.map(row => at(row, 0) || '—').join('\n') };
    // A search keeps its placeholder (its results are what people search for, not a snapshot).
    case 'search': return {};
    // Pictures keep "Caption | https address", the lightbox's own lines.
    case 'lightbox': return { detail: take.map(row => [at(row, 0) || '—', valueAt(row, source.fields[1] ?? '').trim()].filter((part, index) => index === 0 || /^https:\/\/\S+$/i.test(part)).join(' | ')).join('\n') };
    // Articles keep each one's link the way the studio writes targets (https://…, case:…).
    case 'articles': return { detail: take.map(row => [at(row, 0) || '—', at(row, 1), asTarget(valueAt(row, source.fields[2] ?? ''))].join(' | ')).join('\n') };
    case 'tree': {
      const groups = new Map<string, string[]>();
      for (const row of take) { const group = at(row, 1) || 'Other'; groups.set(group, [...(groups.get(group) ?? []), at(row, 0) || '—']); }
      return { detail: [...groups].flatMap(([group, items]) => [group, ...items.map(item => `> ${item}`)]).join('\n') };
    }
  }
}

/** The opposite of `snapshot`: sample text as rows keyed by the mapped fields, used as the offline fallback. */
export function sampleRows(kind: BindableKind, source: DataSource, text: string, detail: string): Record<string, string>[] {
  const keys = source.fields.map((field, index) => field.replace(/^\./, '') || `col${index}`);
  const lines = detail.split('\n').map(line => line.trim()).filter(Boolean);
  const row = (values: string[]) => Object.fromEntries(keys.map((key, index) => [key, values[index] ?? '']));
  switch (kind) {
    case 'datatable': case 'table': return lines.slice(1).map(line => row(line.split(',').map(part => part.trim())));
    // A search box's text is its placeholder: no sample rows.
    case 'search': return [];
    case 'chart': return lines.map(line => { const [label = '', ...rest] = line.split(','); return row([label.trim(), rest.join(',').trim()]); });
    case 'stat': return [row([text])];
    case 'kanban': return lines.flatMap(line => { const [column = '', cards = ''] = line.split(/:(.*)/s); return cards.split(',').map(card => card.trim()).filter(Boolean).map(card => row([card, column.trim()])); });
    case 'calendar': return lines.map(line => { const [day = '', event = ''] = line.split('|').map(part => part.trim()); return row([event, /^\d{1,2}$/.test(day) ? `2026-06-${day.padStart(2, '0')}` : day]); });
    case 'tree': {
      let group = '';
      return lines.flatMap(line => { const depth = /^>+/.exec(line)?.[0].length ?? 0; const label = line.replace(/^>+\s*/, ''); if (!depth) { group = label; return []; } return depth === 1 ? [row([label, group])] : []; });
    }
    default: return lines.map(line => row(line.split('|').map(part => part.trim())));
  }
}

/** Plain spec handed to the runtime renderer (StudioData.tsx) in every live target. */
export interface DataSpec {
  /** A bound list's or timeline's style (BOUND_LOOKS): the exported app only; Pega's targets draw Classic. */
  look?: string;
  kind: BindableKind;
  title: string;
  caption: string;
  fields: string[];
  labels: string[];
  limit: number;
  aggregate: Aggregate;
  chartType: string;
  action?: RowAction;
  actionField?: string;
  actionName?: string;
  linkColumn?: number;
  select?: RowSelect;
  bulk?: BulkAction;
  /** Selected items: the case's list of references (property, no dot) and the record key property. */
  list?: { property: string; keyField: string };
  pageSize?: number;
  filters?: string[];
  /** Reload when the case moves on (DataSource.reloadOnCase). */
  reloadOnCase?: boolean;
  /** Rows only after a filter is filled (DataSource.filterFirst; tables and lists that have filter boxes). */
  filterFirst?: boolean;
  /** Charts: one bar per Label, counted or summed (DataSource.group). */
  group?: ChartGroup;
  /** Tables: the column headers stay in view while the rows scroll inside the table's box (option stickyHeader). */
  stickyHeader?: boolean;
  /** Tables: an icon in each cell coloured by a cellTones rule (option cellIcons), so colour is not the only sign. */
  cellIcons?: boolean;
  /** Tables: cell colours by value (option cellTones, rich.ts cellToneRules), each rule matched to its column. */
  cellTones?: Array<{ index: number; op: '=' | '>' | '<' | '>=' | '<='; value: string; tone: 'success' | 'warn' | 'urgent' | 'pending' | 'info' }>;
  /** Tables: "Status column as badges" switched off (absent = on, the default). */
  plainStatus?: boolean;
}
/** A table's row selection: its own setting, else the drawn "Row selection" option (several), else one when it has a
 *  bulk action (which needs a selection). */
export function rowSelectOf(node: { kind: string; options: Record<string, unknown>; source: DataSource | null }): RowSelect | undefined {
  if (node.kind !== 'datatable' || !node.source) return undefined;
  return node.source.select ?? (node.options.selectable === true || node.source.bulk ? 'multi' : undefined);
}
export function dataSpec(node: { kind: string; text: string; detail: string; options: Record<string, unknown>; source: DataSource | null; property?: string }): DataSpec {
  const kind = node.kind as BindableKind;
  const source = node.source ?? defaultSource(kind);
  // Selected items bound to a list of references of the case (Data section → Pega property): its records' key property.
  const listProperty = kind === 'selecteditems' ? String(node.property ?? '').replace(/^\./, '') : '';
  const listKey = String(node.options.keyProperty ?? '').replace(/^\./, '') || 'pyGUID';
  // Paged: the first page is what the target loads (its limit), the next pages are read from the data page.
  const paged = pagedKinds.has(kind) && source.pageSize ? source.pageSize : 0;
  let caption = '';
  if (kind === 'stat') caption = 'Live value';
  else if (kind === 'search') caption = node.detail.trim();
  return {
    kind, title: kind === 'stat' ? node.detail : node.text, caption,
    fields: source.fields.map(field => field.replace(/^\./, '')), labels: source.labels, limit: paged || source.limit, aggregate: source.aggregate,
    chartType: typeof node.options.type === 'string' ? node.options.type : 'bar',
    ...(source.action && source.action !== 'none' ? { action: source.action, actionField: (source.actionField ?? '').replace(/^\./, ''), linkColumn: source.linkColumn ?? -1 } : {}),
    ...(source.action === 'action' && source.actionName ? { actionName: source.actionName } : {}),
    ...(rowSelectOf(node) ? { select: rowSelectOf(node) } : {}),
    ...(kind === 'datatable' && source.bulk ? { bulk: { ...source.bulk, ...(source.bulk.keyField ? { keyField: source.bulk.keyField.replace(/^\./, '') } : {}) } } : {}),
    ...(listProperty ? { list: { property: listProperty, keyField: listKey } } : {}),
    ...(paged ? { pageSize: paged } : {}),
    ...(filterKinds.has(kind) && source.filters?.length ? { filters: source.filters.map(field => field.replace(/^\./, '')) } : {}),
    ...(source.reloadOnCase ? { reloadOnCase: true } : {}),
    ...(waitsForFilter(kind, source) ? { filterFirst: true } : {}),
    ...(kind === 'chart' && source.group ? { group: source.group } : {}),
    ...(typeof node.options.look === 'string' && BOUND_LOOKS[kind]?.includes(node.options.look) ? { look: node.options.look } : {}),
    ...(kind === 'datatable' ? tableLook(node.options, source.fields, source.labels) : {}),
  };
}
/** A table's look settings for the live table: headers kept in view, cell colours matched to columns by their header
 *  (or property), and the Status badges switch. */
function tableLook(options: Record<string, unknown>, fields: readonly string[], labels: readonly string[]): Pick<DataSpec, 'stickyHeader' | 'cellTones' | 'cellIcons' | 'plainStatus'> {
  const named = (column: string) => {
    const want = column.trim().replace(/^\./, '').toLowerCase();
    return fields.findIndex((field, index) => (labels[index] ?? '').trim().toLowerCase() === want || field.replace(/^\./, '').toLowerCase() === want);
  };
  const cellTones = cellToneRules(options.cellTones).map(rule => ({ index: named(rule.column), column: rule.column, op: rule.op, value: rule.value, tone: rule.tone })).filter(rule => rule.index >= 0);
  return {
    ...(options.stickyHeader === true ? { stickyHeader: true } : {}),
    ...(cellTones.length ? { cellTones } : {}),
    ...(cellTones.length && options.cellIcons === true ? { cellIcons: true } : {}),
    ...(options.statusBadges === false ? { plainStatus: true } : {}),
  };
}
/** The styles a bound list or timeline keeps with live rows (the same names as rich.ts PART_LOOKS). Pega's targets draw from classicDesign, where every part is Classic, so only the exported app gets one. */
export const BOUND_LOOKS: Record<string, readonly string[]> = { list: ['Cards', 'Compact'], timeline: ['Cards', 'Compact'] };
/** "Rows only after a filter is filled" applies: switched on, on a table or list that has filter boxes. */
export const waitsForFilter = (kind: string, source: Pick<DataSource, 'filterFirst' | 'filters'> | null | undefined) =>
  !!source?.filterFirst && pagedKinds.has(kind) && !!source.filters?.length;
