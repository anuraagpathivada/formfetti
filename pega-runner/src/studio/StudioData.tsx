// Formfetti data components runtime. Self-contained (React only) so the same file ships in every live
// target: published Pega widgets, the React SDK export, the React app export and the pega-runner. Targets supply
// how rows load (PCore data page API or the DX API); this file only renders. Do not import studio modules here.
// Source of truth: src/runtime/StudioData.tsx. `npm run sync:runtime` copies it to the runner and the exporters.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ReactElement } from 'react';

export type DataKind = 'datatable' | 'list' | 'chart' | 'stat' | 'timeline' | 'todo' | 'kanban' | 'calendar' | 'carousel' | 'tree' | 'quicklinks' | 'menubutton' | 'accordion' | 'selecteditems' | 'articles' | 'table' | 'search' | 'lightbox';
export interface DataSpec {
  kind: DataKind;
  /** A list's or timeline's style (Cards, Compact; data-source.ts BOUND_LOOKS): the exported app only. */
  look?: string;
  title: string;
  caption: string;
  /** Property paths, one per role (table: one per column). */
  fields: string[];
  labels: string[];
  limit: number;
  aggregate: 'count' | 'sum' | 'average' | 'first';
  chartType: string;
  /** What clicking an item does: open the row's case, open the row's https link, run a case action on the row's case,
   * open the row's assignment (a worklist row), or nothing (quick links and menus use their Target field: "case:…",
   * "action:…" or "https://…"). */
  action?: 'none' | 'open' | 'link' | 'action' | 'assignment';
  /** Row property with the case key/ID (open, action), the address (link) or the assignment key (assignment); empty =
   *  pzInsKey, then pyID (assignment: pzInsKey, which a worklist row holds as its assignment's key). */
  actionField?: string;
  /** action 'action': the case action (flow action ID) opened on the row's case, e.g. pyUpdateCaseDetails. */
  actionName?: string;
  /** Tables: the column whose cells run the action (-1 = none; then the first column when an action is set). */
  linkColumn?: number;
  /** Tables: rows can be selected, one or several; the selection goes to `onSelect` and to the bulk action. */
  select?: 'single' | 'multi';
  /** Tables: an action run on the case of every selected row (custom; Pega's own bulk actions come first). */
  bulk?: BulkSpec;
  /** Selected items: the case's list of references they show (property, no dot) and the record key each entry and each
   *  data page row carry (keyField, e.g. pyGUID). The chips are the rows whose key is in the list; × takes one out. */
  list?: ListSpec;
  /** Tables and lists: rows per page; Previous / Next read the data page one page at a time (absent = no paging). */
  pageSize?: number;
  /** Tables and lists: one filter box per property (contains, any case; all must match). Search: the properties its
   *  one box looks in (any may match; absent = the first mapped property). */
  filters?: string[];
  /** Behaviour switch "Reload when the case moves on": inside Pega (and the runner) the part also reloads when a step is
   *  submitted or a case is created on this page (useReload's CASE_MOVES events). Absent = off. */
  reloadOnCase?: boolean;
  /** Tables and lists with filter boxes: "Rows only after a filter is filled". Nothing is read until a box has a value
   *  (the target's first load is skipped, see firstLoad); the part asks people to fill one instead. Absent = off. */
  filterFirst?: boolean;
  /** Charts: rows with the same Label make one bar, counted or with their Value summed (data-source.ts chartPoints). */
  group?: 'count' | 'sum';
  /** Tables: the column headers stay in view while the rows scroll inside the table's box. */
  stickyHeader?: boolean;
  /** Tables: an icon in each cell coloured by a cellTones rule (rich.ts cellToneIcon), so colour is not the only sign. */
  cellIcons?: boolean;
  /** Tables: cell colours by value, each rule on its column (data-source.ts tableLook; rich.ts cellToneRules). */
  cellTones?: CellToneRule[];
  /** Tables: "Status column as badges" switched off. */
  plainStatus?: boolean;
}
/** column: the header or property it was written for; when given, the table finds the column by it (App Studio can
 *  reorder a published widget's columns), else by index. */
export interface CellToneRule { index: number; column?: string; op: '=' | '>' | '<' | '>=' | '<='; value: string; tone: 'success' | 'warn' | 'urgent' | 'pending' | 'info' }
export interface ListSpec { property: string; keyField: string }
/** A bulk action: move each selected case to a stage (e.g. an alternate "Rejected" stage ALT3) or run a case action on
 * it, through DX API v2 as the signed-in user, one case at a time. keyField: the row property with the case key. */
export interface BulkSpec { label: string; kind: 'stage' | 'action'; id: string; keyField?: string }
/** What happened to one selected case: changed, or why not (locked, changed meanwhile, no access…). */
export interface BulkResult { key: string; ok: boolean; message: string }
/** One DX API v2 call (path relative to /api/application/v2/). Resolves with the HTTP status (an error status too). */
export type DxCall = (method: string, path: string, body?: object, eTag?: string) => Promise<{ status: number; data: any; eTag: string }>;
/** Runs a bulk action on case keys; given by the target (Pega and the runner: Pega's rest client; app: the DX proxy). */
export type BulkRun = (bulk: BulkSpec, keys: string[]) => Promise<BulkResult[]>;
/** Runs an item's target ("case:<key or ID>", "action:<ID>", "assignment:<assignment key>", "https://…"); given by the
 *  target (Pega, runner, app). */
/** Runs a click target; a returned text is what to tell the person instead (nothing when it ran or does nothing). */
export type Act = (target: string, label: string) => string | void;

/** Open this record in the runner: Pega's React SDK cannot draw Pega's record page (live 2026-12-22 on 26.1, M-15001:
 *  showData replaced the open step and drew nothing, or drew an empty "Edit Record" dialog with Submit), so the runner says
 *  where it opens and leaves the step. Same words as the published template's runner path (StudioInteractive openRecord). */
export const RECORD_IN_PORTAL = 'This record opens on its own page in the Work Portal: the runner cannot show Pega\'s record pages.';

/** One condition of a data page query, in the shape Pega's own list sends (react-sdk-components ListView.js: a text
 *  filter is { lhs: { field }, comparator: 'CONTAINS', rhs: { value }, ignoreCase: true }; pcore-pconnect-typedefs
 *  datapage/types.d.ts Filter). */
export interface DataCondition { lhs: { field: string }; comparator: string; rhs: { value: string }; ignoreCase?: boolean }
/** Conditions named T1…Tn and the logic joining them ("T1 AND T2"), as Pega's ListView builds them. */
export interface DataFilter { filterConditions: Record<string, DataCondition>; logic: string }
/** One page of a data part, optionally filtered. */
/** sortBy: DX API v2 data_views query.sortBy ({ field, type: 'ASC' | 'DESC' }, src/dx-api.ts DvSort). */
export interface DataRequest { pageNumber: number; pageSize: number; filter?: DataFilter; sortBy?: { field: string; type: 'ASC' | 'DESC' }[] }
/** A column sort chosen in a table's heading. */
export interface TableSort { field: string; type: 'ASC' | 'DESC' }
/** Loads one page (with Pega's totalCount when it gives one); given by the target: PCore inside Pega and the runner
 *  (pegaQuery), DX API v2 in an exported app (dxQuery). Without it a part pages and filters the rows it has. */
export type DataQuery = ((request: DataRequest) => Promise<DataLoad>) & {
  /** Pega sorts a page for this query (DX data_views query.sortBy, with its select). Without it a table sorts only the rows it has loaded:
   *  PCore's getDataAsync documents no sort, and Pega's own sort (getDataApiUtils().getData) is another call. */
  sorts?: boolean;
};
/** total: how many records the data page has (Pega's totalCount), when more than the rows loaded. */
/** scope: what was asked (data page and parameters, without the reload counter): a new scope is a different list, so a
 *  table's selection starts again (a reload of the same list keeps it). */
/** words / args: a failure in the part's own words (WordsError), translated when shown; message: the English text or
 *  Pega's own (already localized) message. */
export interface DataState { status: 'loading' | 'ready' | 'error'; rows: unknown[]; message?: string; words?: string; args?: Array<string | number>; live: boolean; total?: number; scope?: string; unsorted?: boolean }
/** Words with {0}, {1}… filled from `args` (a missing value leaves its token). */
export const fillWords = (words: string, args: ReadonlyArray<string | number> = []): string => words.replace(/\{(\d+)\}/g, (token: string, at: string) => (args[Number(at)] === undefined ? token : String(args[Number(at)])));
/** A failure in the part's own words, so the part translates it when it shows it (its `t`: Pega's localization in a
 *  published template, getLocalizationService().getLocalizedText, like every other word it shows). {0}, {1}… are filled
 *  with `args` after translating; the message is the English text (logs, places without `t`). Review A7. */
export class WordsError extends Error {
  words: string;
  args: Array<string | number>;
  constructor(words: string, args: Array<string | number> = []) {
    super(fillWords(words, args));
    this.name = 'WordsError';
    this.words = words;
    this.args = args;
  }
}
/** A failure as DataState words: the error's own words when it carries them (also from another copy of this runtime),
 *  else its message, else `fallback` (the part's words). */
export function failureOf(error: unknown, fallback: string): Pick<DataState, 'message' | 'words' | 'args'> {
  const carried = error as { words?: unknown; args?: unknown; message?: unknown } | null;
  if (carried && typeof carried.words === 'string') return { message: String(carried.message ?? carried.words), words: carried.words, args: Array.isArray(carried.args) ? carried.args.map(arg => (typeof arg === 'number' ? arg : String(arg))) : [] };
  if (error instanceof Error && error.message) return { message: error.message };
  return { message: fallback, words: fallback, args: [] };
}
/** A state's message in the reader's language: its words translated (then filled), else the message as it is. */
export const shownMessage = (state: Pick<DataState, 'message' | 'words' | 'args'>, say: (text: string) => string = text => text): string | undefined => (state.words !== undefined ? fillWords(say(state.words), state.args) : state.message);
/** What a loader returns: the rows, or the rows with Pega's totalCount (DX includeTotalCount; probe 13: page by it). */
/** `unsorted`: Pega refused the sort and sent the page in the data page's own order. */
export type DataLoad = unknown[] | { rows: unknown[]; total?: number; unsorted?: boolean };

export function valueAt(row: unknown, path: string): string {
  let value: unknown = row;
  for (const segment of path.replace(/^\./, '').split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, segment)) return '';
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}
/** One entry's record key in a list of references: a { <keyField>: key } page or a plain key. */
function entryKey(entry: unknown, keyField: string): string {
  if (entry && typeof entry === 'object') return valueAt(entry, keyField);
  return typeof entry === 'string' || typeof entry === 'number' ? String(entry) : '';
}
/** The record keys in a list of references: { <keyField>: key } pages (Pega's Data Reference "List of records") or
 *  plain keys. Anything else is no list (undefined): the property is not on the case or not readable here. */
export function listKeys(value: unknown, keyField: string): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map(entry => entryKey(entry, keyField)).filter(Boolean);
}
/** Stage and action IDs a bulk action or a row action may name (ALT3, pyUpdateCaseDetails, Approve-Recipe). */
const SAFE_ID = /^[A-Za-z][\w-]{0,63}$/;
/** A full case key as DX API v2 needs it: "<class prefix> <ID>" (e.g. "MYORG-DIYRECIPE-WORK RC-12018", seen live). */
export const isFullCaseKey = (key: string) => /^\S+ \S+/.test(key.trim());
/** The case an assignment belongs to, from the assignment key Pega gives it: "ASSIGN-WORKLIST <case key>!<flow>" (the
 *  example in @pega/pcore-pconnect-typedefs actions/api.d.ts openAssignment: "ASSIGN-WORKLIST OPB1HW-SPACE-WORK
 *  RA-43001!REQUEST_FLOW_0"); '' when the key has another shape. */
export function assignmentCase(assignmentKey: string): string {
  const match = /^ASSIGN-[A-Z0-9_-]+ (\S+ [^!]+)!/i.exec(assignmentKey.trim());
  return match ? match[1].trim() : '';
}
/** A row's case key: the given property, else pzInsKey, pxRefObjectKey (worklists), pyID, pxRefObjectInsName. A worklist
 *  row's pzInsKey is its assignment's key ("ASSIGN-WORKLIST <case key>!<flow>"): its case key is used instead, as DX
 *  answers 404 for an assignment key under cases/ (seen live 2026-11-28, D_pyMyWorkList rows on 26.1.1). */
export function caseKeyOf(row: unknown, field?: string): string {
  const key = (field ? valueAt(row, field) : '') || valueAt(row, 'pzInsKey') || valueAt(row, 'pxRefObjectKey') || valueAt(row, 'pyID') || valueAt(row, 'pxRefObjectInsName');
  return /^ASSIGN-/i.test(key.trim()) ? assignmentCase(key) || valueAt(row, 'pxRefObjectKey') || key : key;
}
/** The target an item runs, or '' (none). */
export function rowTarget(spec: Pick<DataSpec, 'kind' | 'fields' | 'action' | 'actionField' | 'actionName'>, row: unknown): string {
  if (spec.kind === 'quicklinks' || spec.kind === 'menubutton' || spec.kind === 'articles') {
    const value = valueAt(row, spec.fields[spec.kind === 'menubutton' ? 1 : 2] ?? '').trim();
    // A target, or a case ID / key from the data page ("RS-2", "MYORG-WORK RS-2"), which opens that case.
    if (/^https:\/\/\S+$/i.test(value) || /^(action|case):/i.test(value)) return value;
    return /^([A-Z][A-Z0-9_-]*\s)?[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/.test(value) ? `case:${value}` : '';
  }
  if (spec.action === 'open') {
    const id = caseKeyOf(row, spec.actionField);
    return id ? `case:${id}` : '';
  }
  // A case action on the row's case: "action:<action ID>@<case key>".
  if (spec.action === 'action') {
    // The full case key where the row has one (pzInsKey, pxRefObjectKey), so the open case can be recognised.
    const named = caseKeyOf(row, spec.actionField);
    const full = [valueAt(row, 'pzInsKey'), valueAt(row, 'pxRefObjectKey')].find(key => isFullCaseKey(key) && key.trim().split(' ').pop()?.toLowerCase() === named.trim().split(' ').pop()?.toLowerCase());
    const id = isFullCaseKey(named) ? named : (full ?? named);
    const name = (spec.actionName ?? '').trim();
    return id && SAFE_ID.test(name) ? `action:${name}@${id}` : '';
  }
  // A worklist row (D_pyMyWorkList): its assignment, "assignment:<assignment key>" (the row's pzInsKey, as the React SDK's
  // ListView passes row.pzInsKey to openAssignment).
  if (spec.action === 'assignment') {
    const key = (spec.actionField ? valueAt(row, spec.actionField) : '') || valueAt(row, 'pzInsKey');
    return /^ASSIGN-/i.test(key.trim()) ? `assignment:${key.trim()}` : '';
  }
  if (spec.action === 'link') {
    const address = valueAt(row, spec.actionField ?? '').trim();
    return /^https:\/\/\S+$/i.test(address) ? address : '';
  }
  return '';
}
/** A short case ID ("RC-44") as a full key: the open case's work pool prefix before it (a full key stays as it is). */
const fullKey = (id: string, open: string) => (!id.includes(' ') && open ? `${open.split(' ')[0]} ${id.toUpperCase()}` : id);
/** The part's own words in the user's language through Pega's localization (getLocalizationService().getLocalizedText,
 *  English where Pega has none): the view's PConnect when there is one, else one on the app's context
 *  (PCore.createPConnect, as outside a view in the runner). Words as they are without PCore. */
export function pegaWords(getPConnect?: () => any): (text: string) => string {
  let service: { getLocalizedText?: (text: string) => string } | undefined;
  try {
    const pConnect = getPConnect ? getPConnect() : (window as any).PCore?.createPConnect?.({ meta: { type: 'Region', config: {} }, options: { context: 'app' } })?.getPConnect?.();
    service = pConnect?.getLocalizationService?.();
  } catch { service = undefined; }
  return (text: string) => { try { return service?.getLocalizedText ? service.getLocalizedText(text) || text : text; } catch { return text; } };
}
/** Opens a link in a new tab; Pega targets need PCore (inside Pega or the runner). Returns '' when it ran, else why not. */
export function pegaAct(getPConnect?: () => any): Act {
  return target => {
    const value = target.trim();
    if (/^https:\/\/\S+$/i.test(value)) { window.open(value, '_blank', 'noopener,noreferrer'); return; }
    if (/^record:/i.test(value)) return RECORD_IN_PORTAL;
    const match = /^(action|case|assignment):\s*(.+)$/i.exec(value);
    const pcore = (window as unknown as { PCore?: any }).PCore;
    const pConnect = (() => { try { return getPConnect?.(); } catch { return undefined; } })();
    const actions = pConnect?.getActionsApi?.();
    if (!match || !pcore) return;
    if (match[1].toLowerCase() === 'assignment') {
      const id = match[2].trim();
      // Without a view's PConnect: Pega's mashup API (@pega/pcore-pconnect-typedefs mashup/apis.d.ts openAssignment).
      if (!actions) { pcore.getMashupApi?.().openAssignment?.(id, 'app/primary'); return; }
      // Pega's own way (React SDK ListView / ToDo): getActionsApi().openAssignment(assignment key, case class,
      // { containerName }), the documented options only (catalog pconnect-actions-api.md; plan A15). The row may not
      // carry the class: read it through DX (GET assignments/{ID}, caseInfo.caseTypeID).
      pcore.getRestClient().invokeCustomRestApi(`/api/application/v2/assignments/${encodeURIComponent(id)}`, { method: 'GET', body: '', headers: {}, withoutDefaultHeaders: false }, '')
        .then((response: any) => { const info = response?.data?.data?.caseInfo ?? {}; actions.openAssignment(id, String(info.caseTypeID ?? ''), { containerName: 'primary' }); }, () => undefined);
      return;
    }
    // Without a view's PConnect (the runner's own panels): Pega's mashup API opens a case in the primary container.
    // A row's case action ("action:<ID>@<key>") opens that case there too: its Actions menu offers the action.
    if (!actions) {
      let other = match[2].includes('@') ? match[2].split('@')[1].trim() : '';
      if (match[1].toLowerCase() === 'case') other = match[2].trim();
      if (other) pcore.getMashupApi?.().openCase?.(other, 'app/primary');
      return;
    }
    let open = '';
    try { open = String(pConnect.getValue(pcore.getConstants().CASE_INFO.CASE_INFO_ID) ?? ''); } catch { open = ''; }
    let id = match[2].trim();
    if (match[1].toLowerCase() === 'action') {
      // Not while the case is being created (its dialog would be replaced and the step lost).
      if (/modal/i.test(String(pConnect?.getContextName?.() ?? ''))) return;
      // "action:<ID>@<case key>" (a table row's case). Pega documents a local action on the view's own case only:
      // as Pega's own Actions menu opens it (React SDK CaseViewActionsMenu): the case's available action entry spread in,
      // containerName 'modal', type 'express'; Pega titles the dialog with the entry's name (with the ID alone it titled
      // Edit details "Create <case type>", live 2026-11-28). Another case's action has no documented option, so that case
      // opens (below) and its Actions menu offers the action, as the runner does without a view's PConnect.
      // A short case ID ("RC-1") is compared as the full key it stands for (below), so the open case's own row runs
      // the action there instead of opening the case again.
      const [name, other = ''] = match[2].split('@').map(part => part.trim());
      if (!other || fullKey(other, open).toLowerCase() === open.toLowerCase()) {
        let available: unknown = [];
        try { available = pConnect.getValue(pcore.getConstants().CASE_INFO.AVAILABLEACTIONS); } catch { available = []; }
        const entry = Array.isArray(available) ? available.find((item: { ID?: string }) => item?.ID === name) : undefined;
        actions.openLocalAction(name, { ...(entry ?? {}), containerName: 'modal', type: 'express' });
        return;
      }
      id = other;
    }
    // Pega needs the case's class: read it through DX.
    const key = fullKey(id, open);
    pcore.getRestClient().invokeCustomRestApi(`/api/application/v2/cases/${encodeURIComponent(key)}?viewType=none`, { method: 'GET', body: '', headers: {}, withoutDefaultHeaders: false }, '')
      .then((response: any) => { const info = response?.data?.data?.caseInfo ?? {}; actions.openWorkByHandle(String(info.ID ?? key), String(info.caseTypeID ?? '')); }, () => undefined);
  };
}
/** What Pega said when a case could not be changed, in plain words; the case is never left half-done. */
export function bulkMessage(status: number, data: any): string {
  const details = Array.isArray(data?.errorDetails) ? data.errorDetails.map((item: any) => String(item?.localizedValue ?? item?.message ?? '').trim()).filter(Boolean) : [];
  const said = (details.join(' ') || String(data?.localizedValue ?? '')).replace(/\s+/g, ' ').trim().slice(0, 300);
  const why = said ? ` (${said})` : '';
  if (status === 423 || /\block/i.test(said)) return `Locked: someone else has this case open${why}. Not changed.`;
  if (status === 409 || status === 412) return `Changed by someone else meanwhile${why}. Not changed: try again.`;
  if (status === 401 || status === 403) return `No access to this action${why}. Not changed.`;
  if (status === 404) return `Not found${why}. Not changed.`;
  return `${said || (status ? `Pega answered ${status}` : 'No answer from Pega')}. Not changed.`;
}
/**
 * A bulk action through DX API v2, one case at a time: read the case (stage move) or the case action for its eTag, then
 * PUT cases/{key}/stages/{stage} or PATCH cases/{key}/actions/{action} with If-Match. Every case gets a result: a
 * locked case or one changed meanwhile is reported, never skipped silently, and the others go on.
 */
export function bulkRun(call: DxCall): BulkRun {
  return async (bulk, keys) => {
    if (!SAFE_ID.test(bulk.id)) return keys.map(key => ({ key, ok: false, message: 'The stage or action ID is not valid. Not changed.' }));
    const results: BulkResult[] = [];
    for (const key of keys) {
      // DX API v2 addresses a case by its full key ("MYORG-APP-WORK RC-12"); a short ID ("RC-12") is "Not found", and
      // the full key cannot be built from it: the data page must return pzInsKey / pxRefObjectKey (or the column named
      // in the bulk action). Reported, not called.
      if (!isFullCaseKey(key)) { results.push({ key, ok: false, message: `Not changed: "${key}" is a case ID, not its full key. The data page must return pzInsKey or pxRefObjectKey (or choose the key column in the bulk action).` }); continue; }
      const id = encodeURIComponent(key);
      const action = encodeURIComponent(bulk.id);
      try {
        const read = await call('GET', bulk.kind === 'stage' ? `cases/${id}?viewType=none` : `cases/${id}/actions/${action}?viewType=none`);
        if (read.status < 200 || read.status >= 300) { results.push({ key, ok: false, message: bulkMessage(read.status, read.data) }); continue; }
        const done = bulk.kind === 'stage'
          ? await call('PUT', `cases/${id}/stages/${action}`, undefined, read.eTag)
          : await call('PATCH', `cases/${id}/actions/${action}?viewType=none`, { content: {} }, read.eTag);
        results.push(done.status >= 200 && done.status < 300 ? { key, ok: true, message: bulk.kind === 'stage' ? `Moved to stage ${bulk.id}.` : `${bulk.id} done.` } : { key, ok: false, message: bulkMessage(done.status, done.data) });
      } catch (error: unknown) {
        results.push({ key, ok: false, message: `${error instanceof Error ? error.message : 'No answer from Pega'}. Not changed.` });
      }
    }
    return results;
  };
}
/** DX API v2 through Pega's own rest client (inside Pega and the runner: Pega signs every request). */
export function pegaCall(): DxCall {
  return async (method, path, body, eTag) => {
    const pcore = (window as unknown as { PCore?: any }).PCore;
    if (!pcore?.getRestClient) return { status: 0, data: { localizedValue: 'This works inside Pega only' }, eTag: '' };
    try {
      const options = { method, body: body ?? '', headers: eTag ? { 'If-Match': eTag } : {}, withoutDefaultHeaders: false };
      const response = await pcore.getRestClient().invokeCustomRestApi(`/api/application/v2/${path}`, options, '');
      return { status: Number(response?.status ?? 200), data: response?.data ?? {}, eTag: String(response?.headers?.etag ?? response?.headers?.ETag ?? '') };
    } catch (error: unknown) {
      const answer = (error as { response?: { status?: number; data?: unknown } })?.response;
      if (!answer) throw error;
      return { status: Number(answer.status ?? 0), data: answer.data ?? {}, eTag: '' };
    }
  };
}
/**
 * A reload counter for useDataRows' key: a table shows the new state after a bulk action without reloading the page.
 * Inside Pega (and the runner) it also reloads when Pega's own modals finish: a local action (a case action opened from
 * a part, or Pega's Actions menu) or a bulk action submitted, and a data object created, updated or deleted (plan A16):
 * PCore.getEvents().getLocalActionProcessEvent() / getBulkProcessEvent() / getDataEvent() name the events (catalog
 * references/pcore-messaging-details.md; live on 26.1.1, P0.1: localActionSubmit, bulkActionSubmit,
 * DATA_OBJECT_CREATED/UPDATED/DELETED), heard through getPubSubUtils().subscribe(event, handler, name) and dropped with
 * unsubscribe(event, name) (cookbook pubsub-cleanup.md). dataPage / params: the list's data page and its parameters.
 * Pega caches data page reads, so a reload first marks that instance stale with markDataInstanceDirty(dataPage,
 * params) and the next getDataAsync with the same parameters goes to the server (cookbook refresh-and-update-data.md).
 * caseMoves (the part's "Reload when the case moves on" switch): also reload on Pega's case events for a step submitted
 * or a case created: PCore.getEvents().getCaseEvent() ASSIGNMENT_SUBMISSION, END_OF_ASSIGNMENT_PROCESSING,
 * CREATE_STAGE_DONE, CASE_CREATED (Pega's typedefs @pega/pcore-pconnect-typedefs events/index.d.ts getCaseEvent; catalog
 * references/pcore-messaging-details.md "Events"). These are events of THIS page (the person's own submit), not server
 * pushes: changes made in another session reach the part when the person comes back to the tab or presses Refresh (the
 * server push probe on 26.1.1 was negative, history 2026-12-07 night, 3). A stage moved through a case action is a local
 * action, heard without the switch.
 * Outside Pega (an exported app) it is the plain counter.
 */
export const CASE_MOVES = ['ASSIGNMENT_SUBMISSION', 'END_OF_ASSIGNMENT_PROCESSING', 'CREATE_STAGE_DONE', 'CASE_CREATED'] as const;
export function useReload(dataPage = '', params: Record<string, unknown> = {}, caseMoves = false): [number, () => void] {
  const [tick, setTick] = useState(0);
  const latest = useRef({ dataPage, params });
  latest.current = { dataPage, params };
  const reload = useRef(() => {
    const pcore = (window as unknown as { PCore?: any }).PCore;
    const page = latest.current.dataPage.trim();
    if (page) { try { pcore?.getDataPageUtils?.()?.markDataInstanceDirty?.(page, latest.current.params); } catch { /* the next read decides */ } }
    setTick(value => value + 1);
  }).current;
  useEffect(() => {
    const pcore = (window as unknown as { PCore?: any }).PCore;
    const pubsub = pcore?.getPubSubUtils?.();
    const events = pcore?.getEvents?.();
    if (!pubsub?.subscribe || !events) return undefined;
    const named = (group: unknown) => Object.values((group ?? {}) as Record<string, unknown>).filter((name): name is string => typeof name === 'string');
    let names: string[] = [];
    try { names = [...new Set([...named(events.getLocalActionProcessEvent?.()), ...named(events.getBulkProcessEvent?.()), ...named(events.getDataEvent?.())])]; } catch { names = []; }
    if (caseMoves) {
      try {
        const caseEvents = (events.getCaseEvent?.() ?? {}) as Record<string, unknown>;
        for (const key of CASE_MOVES) { const name = caseEvents[key]; if (typeof name === 'string' && !names.includes(name)) names.push(name); }
      } catch { /* a Pega without case events: the part reloads on its other triggers */ }
    }
    const id = `studio-data-reload-${Math.random().toString(36).slice(2)}`;
    // Several events in a row (e.g. a data object event beside a local action's) give one reload.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(reload, 400); };
    const subscribed = names.filter(name => { try { pubsub.subscribe(name, later, id); return true; } catch { return false; } });
    return () => { clearTimeout(timer); subscribed.forEach(name => { try { pubsub.unsubscribe?.(name, id); } catch { /* gone */ } }); };
  }, [caseMoves]);
  // Changes made in another session (another person, another tab, the server) never reach this page as a PCore event:
  // Pega's server announces a changed data page over its messaging service (matcher DATAPAGE_UPDATED, criteria
  // { datapage }; constellation-core datapage/index.ts subscribeToMessageService, 25.1 and 26.1). Listen the way Pega's
  // catalog documents (references/pcore-rest-data-details.md: DataPageUtils.subscribeToDataPageUpdates(subscriptionId,
  // callback, dataPageName, parameters?) / unsubscribeToDataPageUpdates with the same id, page and parameters; cookbook
  // data-page-subscription-cleanup.md). Pega marks its cached instance stale itself before calling back. No data page
  // (an exported app, Pega's own DATASOURCE rows): nothing to listen to.
  const page = dataPage.trim();
  const shape = JSON.stringify(params);
  useEffect(() => {
    const utils = (window as unknown as { PCore?: any }).PCore?.getDataPageUtils?.();
    if (!page || !utils?.subscribeToDataPageUpdates) return undefined;
    const parameters = JSON.parse(shape) as Record<string, unknown>;
    const id = `studio-data-push-${Math.random().toString(36).slice(2)}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => setTick(value => value + 1), 400); };
    let subscribed = false;
    try { subscribed = utils.subscribeToDataPageUpdates(id, later, page, parameters) === true; } catch { /* no messaging service: reloads on its other triggers */ }
    return () => { clearTimeout(timer); if (subscribed) { try { utils.unsubscribeToDataPageUpdates?.(id, page, parameters); } catch { /* gone */ } } };
  }, [page, shape]);
  return [tick, reload];
}
/**
 * Case-level values that DX API v2 keeps beside the case content (caseInfo.ID, …), not in it: "@P .pzInsKey" and
 * friends fall back to these when the content has no value.
 */
export const CASE_INFO_FIELDS: Record<string, string> = { pzInsKey: 'ID', pyID: 'businessID', pyStatusWork: 'status', pyLabel: 'name', pxObjClass: 'caseTypeID', pxUrgencyWork: 'urgency', pxCreateDateTime: 'createTime', pxUpdateDateTime: 'lastUpdateTime' };
export function withCaseInfo(content: (path: string) => unknown, caseInfo: (key: string) => unknown): (path: string) => unknown {
  return path => {
    const value = content(path);
    const key = CASE_INFO_FIELDS[path];
    return (value === undefined || value === null || value === '') && key ? caseInfo(key) : value;
  };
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
/** (The same as rich.ts rowNumber.) A number in a row's text. Pega sends 1206.5; a page that formats its values may send "1,206.50" or "1.206,50". NaN when it is not one. */
export function rowNumber(text: string): number {
  const body = text.replace(/[\s'\u2019]/g, '').replace(/\u2212/g, '-');
  if (/^[+-]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(body)) return Number(body);
  if (!/^-?[\d.,]*\d[.,]?$/.test(body)) return Number.NaN;
  const last = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
  if (last < 0) return Number(body);
  const mark = body[last], both = body.includes('.') && body.includes(',');
  // The same mark twice, or one comma before exactly three digits, groups; a single point is Pega's own decimal mark.
  const groups = body.split(mark).length > 2 || (!both && mark === ',' && /^-?[1-9]\d{0,2},\d{3}$/.test(body));
  // A date (12.05.2026) or an address is no number: its groups do not have three digits.
  if (!/^-?(\d*|\d{1,3}([.,])(?:\d{2,3}\2)*\d{3})$/.test(groups ? body : body.slice(0, last))) return Number.NaN;
  return Number(groups ? body.replace(/[.,]/g, '') : `${body.slice(0, last).replace(/[.,]/g, '')}.${body.slice(last + 1)}`);
}
const toNumber = (text: string) => { const whole = rowNumber(text), parsed = Number.isNaN(whole) ? rowNumber(text.replace(/\u2212/g, '-').replace(/[^\d.,-]/g, '')) : whole; return Number.isFinite(parsed) ? parsed : 0; };
export function aggregateRows(rows: readonly unknown[], spec: Pick<DataSpec, 'aggregate' | 'fields'>): number {
  const field = spec.fields[0] ?? '';
  if (spec.aggregate === 'count' || !field) return rows.length;
  const values = rows.map(row => toNumber(valueAt(row, field)));
  if (spec.aggregate === 'first') return values[0] ?? 0;
  const sum = values.reduce((total, value) => total + value, 0);
  if (spec.aggregate === 'sum') return sum;
  // An average is over the rows that have a value: a claim not yet paid is not a payout of 0.
  const valued = rows.filter(row => valueAt(row, field) !== '').length;
  return valued ? sum / valued : 0;
}
/** Flat JSON object of data page parameters; throws a readable error otherwise. */
export function parseParameters(text: string): Record<string, string | number | null> {
  const parsed: unknown = JSON.parse(text.trim() || '{}');
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new WordsError('Data page parameters must be a JSON object.');
  const result: Record<string, string | number | null> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== null && typeof value !== 'string' && typeof value !== 'number') throw new WordsError('Parameter values must be strings, numbers or null.');
    Object.defineProperty(result, name, { value, enumerable: true });
  }
  return result;
}

/** Text filters as Pega's own list sends them: CONTAINS, ignoreCase (react-sdk-components ListView.js), named T1…Tn and
 *  joined by `logic`. Empty terms are left out; undefined when nothing is typed. */
export function textFilter(terms: Array<[string, string]>, logic: 'AND' | 'OR'): DataFilter | undefined {
  const used = terms.map(([field, value]) => [String(field ?? '').replace(/^\./, ''), String(value ?? '').trim()]).filter(([field, value]) => field && value);
  if (!used.length) return undefined;
  const filterConditions: Record<string, DataCondition> = {};
  used.forEach(([field, value], index) => { filterConditions[`T${index + 1}`] = { lhs: { field }, comparator: 'CONTAINS', rhs: { value }, ignoreCase: true }; });
  return { filterConditions, logic: Object.keys(filterConditions).join(` ${logic} `) };
}
/** "Rows only after a filter is filled" applies: a table or list with filter boxes and the setting on. */
export function waitsForFilter(spec: Pick<DataSpec, 'kind' | 'filters' | 'filterFirst'>): boolean {
  return !!spec.filterFirst && (spec.kind === 'datatable' || spec.kind === 'table' || spec.kind === 'list') && !!spec.filters?.length;
}
/** A target's first load: when the part waits for a filter and the target can ask Pega for a filtered page (query),
 *  nothing is read from the data page (an empty, live list; no request); the first filter asks Pega through the query.
 *  Without a query (rows in hand only) the target's load stays and the part shows its rows once a filter is filled. */
export function firstLoad(spec: Pick<DataSpec, 'kind' | 'filters' | 'filterFirst'>, load: (() => Promise<DataLoad>) | null, query: DataQuery | undefined): (() => Promise<DataLoad>) | null {
  if (!load || !query || !waitsForFilter(spec)) return load;
  return async () => [];
}
/** The same filter on rows in hand (the design's sample, or rows Pega already sent): contains, any case. */
export function filterRows(rows: readonly unknown[], filter?: DataFilter): unknown[] {
  if (!filter) return [...rows];
  const conditions = Object.values(filter.filterConditions);
  const any = / OR /.test(filter.logic);
  const match = (row: unknown, condition: DataCondition) => displayValue(valueAt(row, condition.lhs.field)).toLowerCase().includes(String(condition.rhs.value).toLowerCase())
    || valueAt(row, condition.lhs.field).toLowerCase().includes(String(condition.rhs.value).toLowerCase());
  return rows.filter(row => (any ? conditions.some(condition => match(row, condition)) : conditions.every(condition => match(row, condition))));
}
/**
 * One page of a list data page inside Pega (and the runner), filtered on the server: getDataAsync(page, context,
 * parameters, { pageNumber, pageSize }, { filter }, { additionalApiParams: { includeTotalCount: true } })
 * (pcore-pconnect-typedefs datapage/index.d.ts; a query holding only a filter is what Pega's PromotedFilters sends;
 * includeTotalCount: probe 13, live 26.1.1). Filtering needs a queryable data page ("Allow querying" on the data page;
 * a report definition source alone is not enough, live 26.1.1).
 */
/** The row properties a filtered query selects: Pega refuses a query with a filter but no select ("Query does not
 *  contain select", live 26.1.1, 2026-11-27), and every selected property must exist on the rows' class. The part's own
 *  fields, its filter properties and the key its click or bulk action reads (pzInsKey unless one is named). */
export function querySelect(spec: Pick<DataSpec, 'fields' | 'filters' | 'action' | 'actionField'> & { bulk?: { keyField?: string } }): { field: string }[] {
  const action = spec.action && spec.action !== 'none' ? [spec.actionField || 'pzInsKey'] : [];
  const bulk = spec.bulk ? [spec.bulk.keyField || 'pzInsKey'] : [];
  return [...new Set([...spec.fields, ...(spec.filters ?? []), ...action, ...bulk].map(field => field.trim().replace(/^\./, '')).filter(Boolean))].map(field => ({ field }));
}
/** A failed PCore data call in words people can read: Pega's own message when its answer carries one (already in the
 *  user's language: the DX error's localizedValue), else the part's words "{0}: HTTP {1}." (translated when shown),
 *  never the HTTP library's English ("Request failed with status code 404", seen live on 26.1.1, 2026-12-05). */
export function pegaFailure(error: unknown, dataPage: string): Error {
  const failed = error as { words?: unknown; status?: unknown; response?: { status?: unknown; data?: { localizedValue?: unknown } } } | null;
  if (!failed || typeof failed !== 'object' || typeof failed.words === 'string') return error instanceof Error ? error : new Error(String(error));
  const pega = failed.response?.data?.localizedValue;
  if (typeof pega === 'string' && pega.trim()) return new Error(`${dataPage}: ${pega.trim()}`);
  const status = Number(failed.response?.status ?? failed.status);
  if (Number.isInteger(status) && status > 0) return new WordsError('{0}: HTTP {1}.', [dataPage, status]);
  return error instanceof Error ? error : new Error(String(error));
}
/** A PCore data call whose failure reads as pegaFailure says. */
export async function pegaData<T>(dataPage: string, call: () => Promise<T>): Promise<T> {
  try { return await call(); } catch (error: unknown) { throw pegaFailure(error, dataPage); }
}
export function pegaQuery(dataPage: string, context: string, params: Record<string, unknown>, select: { field: string }[] = []): DataQuery {
  return async ({ pageNumber, pageSize, filter }) => {
    const pcore = (window as unknown as { PCore?: any }).PCore;
    if (!pcore?.getDataPageUtils) throw new WordsError('This works inside Pega only.');
    const response: any = await pegaData(dataPage, () => pcore.getDataPageUtils().getDataAsync(dataPage, context, params, { pageNumber, pageSize }, filter ? { filter, select } : null, { additionalApiParams: { includeTotalCount: true } }));
    if (!Array.isArray(response?.data)) throw new WordsError('{0} did not return a list.', [dataPage]);
    const total = typeof response.totalCount === 'number' && Number.isFinite(response.totalCount) ? response.totalCount : undefined;
    return { rows: response.data as unknown[], ...(total !== undefined ? { total } : {}) };
  };
}
/** The same through DX API v2 (an exported app): POST data_views/{ID} with paging, includeTotalCount and query.filter
 *  (src/dx-api.ts dataViewBody / the dataviews.query catalogue entry). */
export function dxQuery(call: DxCall, dataPage: string, params: Record<string, unknown>, select: { field: string }[] = []): DataQuery {
  const run: DataQuery = async ({ pageNumber, pageSize, filter, sortBy }) => {
    // Pega refuses a query without select ("Query does not contain select", HTTP 400, live 26.1.1 2026-12-23).
    const inner = { ...(filter || sortBy?.length ? { select } : {}), ...(filter ? { filter } : {}), ...(sortBy?.length ? { sortBy } : {}) };
    const ask = (query: Record<string, unknown>) => call('POST', `data_views/${encodeURIComponent(dataPage)}`, { dataViewParameters: params, includeTotalCount: true, paging: { pageNumber, pageSize }, ...(Object.keys(query).length ? { query } : {}) });
    let response = await ask(inner);
    // A sort Pega refuses (HTTP 400): the same page again without it, so paging, totals and filters stay Pega's; the
    // table sorts that page and says so. Any other failure stays a failure (review 2026-12-23).
    let unsorted = false;
    if (response.status === 400 && sortBy?.length) {
      const { sortBy: refused, ...rest } = inner;
      response = await ask(filter ? rest : {});
      unsorted = !!refused;
    }
    if (response.status < 200 || response.status >= 300) throw filter ? new WordsError('{0}: HTTP {1} (filtering needs a data page Pega can query: "Allow querying" on the data page).', [dataPage, response.status]) : new WordsError('{0}: HTTP {1}.', [dataPage, response.status]);
    const rows = Array.isArray(response.data?.data) ? response.data.data : [];
    return { rows, ...(typeof response.data?.totalCount === 'number' ? { total: response.data.totalCount } : {}), ...(unsorted ? { unsorted } : {}) };
  };
  // Pega sorts only a query that names its columns: without them the table sorts the rows it has.
  if (select.length) run.sorts = true;
  return run;
}

const CASE_REFERENCE = /^@P\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/;
const RECORD_REFERENCE = /^@R\s+\.?([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/;
/**
 * Parameters with "@P .Property" values (the Pega way of referring to a case property) replaced from `lookup`.
 * `missing` lists references without a value yet: wait for them instead of querying with an empty parameter.
 */
export function resolveParameters(text: string, lookup: (path: string) => unknown, record?: (path: string) => unknown): { params: Record<string, string | number | null>; missing: string[] } {
  const parsed = parseParameters(text);
  const params: Record<string, string | number | null> = {};
  const missing: string[] = [];
  for (const [name, value] of Object.entries(parsed)) {
    Object.defineProperty(params, name, { value, enumerable: true, writable: true, configurable: true });
    // "@R .X": the record of the record layout around (StudioRecord.tsx); without one the part waits.
    const fromRecord = typeof value === 'string' ? RECORD_REFERENCE.exec(value.trim()) : null;
    const match = fromRecord ?? (typeof value === 'string' ? value.trim().match(CASE_REFERENCE) : null);
    if (!match) continue;
    let found: unknown;
    try { found = fromRecord ? record?.(match[1]) : lookup(match[1]); } catch { found = undefined; }
    // A page or a list is no parameter value (it would be sent as "[object Object]"): the part waits.
    if (found === undefined || found === null || found === '' || typeof found === 'object') { missing.push(match[1]); continue; }
    Object.defineProperty(params, name, { value: typeof found === 'number' ? found : String(found), enumerable: true, writable: true, configurable: true });
  }
  return { params, missing };
}

/** A loader key's scope: every target's key is a JSON array whose last entry is the reload counter. */
export function scopeOf(key: string): string {
  try { const parts: unknown = JSON.parse(key); return Array.isArray(parts) ? JSON.stringify(parts.slice(0, -1)) : key; } catch { return key; }
}
/**
 * Loads rows once per `key`. Without a loader the sample rows are shown (marked not live). Load errors are shown,
 * never silently replaced by sample data.
 */
/** Runs a load in turn with others (StudioRecord's limited: a data part inside a record layout row shares the record
 *  layouts' limit of four requests); `alive` false by its turn: it never runs. */
export type DataQueue = <T>(task: () => Promise<T>, alive: () => boolean) => Promise<T>;
export function useDataRows(load: (() => Promise<DataLoad>) | null, key: string, sample: unknown[], queue?: DataQueue): DataState {
  const [state, setState] = useState<DataState & { key: string }>({ key: '', status: 'loading', rows: [], live: true });
  useEffect(() => {
    if (!load) return undefined;
    let active = true;
    setState({ key, status: 'loading', rows: [], live: true });
    (queue ? queue(load, () => active) : load()).then(loaded => {
      if (!active) return;
      let rows: unknown[] = [];
      if (Array.isArray(loaded)) rows = loaded;
      else if (Array.isArray(loaded?.rows)) rows = loaded.rows;
      const total = !Array.isArray(loaded) && typeof loaded?.total === 'number' && Number.isFinite(loaded.total) ? loaded.total : undefined;
      const unsorted = !Array.isArray(loaded) && loaded?.unsorted === true;
      setState({ key, status: 'ready', rows, live: true, scope: scopeOf(key), ...(total !== undefined ? { total } : {}), ...(unsorted ? { unsorted } : {}) });
    })
      .catch((error: unknown) => { if (active) setState({ key, status: 'error', rows: [], live: true, ...failureOf(error, 'Unable to load data. Check the data page, parameters and access.') }); });
    return () => { active = false; };
    // `key` captures the loader's inputs; loaders are recreated every render.
  }, [key]);
  if (!load) return { status: 'ready', rows: sample, live: false };
  return state.key === key ? state : { status: 'loading', rows: [], live: true };
}

/** A cell's colour from the table's rules (the same matching as rich.ts cellToneOf): the first rule of its column that
 *  matches, an exact value (any case) or a number comparison. */
const TONE_CLASS: Record<CellToneRule['tone'], string> = { success: 'sd-ok', warn: 'sd-warn', pending: 'sd-warn', urgent: 'sd-bad', info: 'sd-neutral' };
/** The tone of the first matching rule ('' when none). */
export function cellToneName(rules: readonly CellToneRule[] | undefined, index: number, value: string): CellToneRule['tone'] | '' {
  const text = value.trim();
  if (!Array.isArray(rules) || !text) return '';
  const number = rowNumber(text);
  const hit = rules.find(rule => {
    if (!rule || typeof rule !== 'object' || rule.index !== index || typeof rule.value !== 'string' || !Object.prototype.hasOwnProperty.call(TONE_CLASS, String(rule.tone))) return false;
    if (rule.op === '=') return rule.value.toLowerCase() === text.toLowerCase();
    if (Number.isNaN(number)) return false;
    const limit = Number(rule.value);
    if (rule.op === '>') return number > limit;
    if (rule.op === '<') return number < limit;
    return rule.op === '>=' ? number >= limit : number <= limit;
  });
  return hit ? hit.tone as CellToneRule['tone'] : '';
}
export function cellTone(rules: readonly CellToneRule[] | undefined, index: number, value: string): string {
  const hit = cellToneName(rules, index, value);
  return hit ? TONE_CLASS[hit] : '';
}
/** The icon beside a coloured cell (the same shapes as rich.ts cellToneIcon: Lucide's, ISC licence). Drawn with SVG
 *  elements only (no inline style), so it passes Pega's strict content policy. */
const TONE_ICON: Record<CellToneRule['tone'], string[]> = {
  success: ['M20 6 9 17l-5-5'],
  warn: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4M12 17h.01'],
  pending: ['M12 7v5l3 2'],
  urgent: ['M18 6 6 18M6 6l12 12'],
  info: ['M12 16v-4M12 8h.01'],
};
function ToneIcon({ kind }: { kind: CellToneRule['tone'] }) {
  return <svg className='sd-tone-icon' viewBox='0 0 24 24' width='12' height='12' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'>
    {(kind === 'pending' || kind === 'info') && <circle cx='12' cy='12' r={kind === 'pending' ? 9 : 10} />}
    {TONE_ICON[kind].map(d => <path key={d} d={d} />)}
  </svg>;
}
const initials = (text: string) => text.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
/** Bad news is looked for first: Pega's "Resolved-Rejected" and "Resolved-Cancelled" are resolved, but not good news. */
function tone(status: string): string {
  if (/reject|fail|overdue|error|cancel|withdraw|denied|declin|disapprov|abandon|revok|fraud/i.test(status)) return 'sd-bad';
  if (/\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved)|duplicate/i.test(status)) return 'sd-warn';
  if (/resolved|complete|approved|closed|done|active|open-ok/i.test(status)) return 'sd-ok';
  return /pending|wait|review|hold|new|open/i.test(status) ? 'sd-warn' : 'sd-neutral';
}
/** React keys from the content (repeats numbered), so a reloaded list keeps each row's element. */
function keyed<T>(items: readonly T[], keyOf: (item: T) => string): Array<{ item: T; key: string; index: number }> {
  const seen = new Map<string, number>();
  return items.map((item, index) => {
    const base = keyOf(item);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { item, key: count > 1 ? `${base}#${count}` : base, index };
  });
}
/** A row's identity: its Pega key or ID when the data page has one, else its content. */
const rowKey = (row: unknown) => valueAt(row, 'pzInsKey') || valueAt(row, 'pyID') || valueAt(row, 'pyGUID') || JSON.stringify(row) || '';

/** A selected table row: its key (what the selection is kept by) and the row as it was when picked, so the selection
 *  and the bulk action do not need the rows of other pages. */
export interface Picked { id: string; row: unknown }
/** The key a table keeps a row's selection by: the case key the bulk action reads (its key property, else pzInsKey,
 *  pxRefObjectKey, pyID), else the row's identity. By key, not by position, so it survives paging, filters and reloads
 *  (Pega's own bulk actions keep the selection by the row's key too). */
export function selectionKey(row: unknown, keyField?: string): string {
  return caseKeyOf(row, keyField) || rowKey(row);
}
/** Picks or unpicks one row. One-row selection: picking a row (on any page) replaces the earlier one. */
export function pickRow(selected: readonly Picked[], picked: Picked, on: boolean, mode: 'single' | 'multi'): Picked[] {
  const others = selected.filter(entry => entry.id !== picked.id);
  if (!on) return others;
  return mode === 'single' ? [picked] : [...others, picked];
}
/** "Select all on this page": picks the page's rows (keeping those of other pages); unticked, unpicks only them. */
export function pickPage(selected: readonly Picked[], page: readonly Picked[], on: boolean): Picked[] {
  const ids = new Set(page.map(entry => entry.id));
  const others = selected.filter(entry => !ids.has(entry.id));
  if (!on) return others;
  const added: Picked[] = [];
  for (const entry of page) if (!added.some(other => other.id === entry.id)) added.push(entry);
  return [...others, ...added];
}
/** After a bulk action: the cases it changed leave the selection; refused ones stay, to try again. */
export function unpickChanged(selected: readonly Picked[], results: readonly BulkResult[], keyField?: string): Picked[] {
  const changed = new Set(results.filter(result => result.ok).map(result => result.key));
  return selected.filter(entry => !changed.has(caseKeyOf(entry.row, keyField)));
}

/** One bar of a column chart: an SVG rect as tall as its share (attributes, not inline styles). */
function Column({ share }: { share: number }) {
  const height = Math.max(2, Math.min(100, share * 100));
  return <svg className='sd-col' viewBox='0 0 10 100' preserveAspectRatio='none' aria-hidden='true'><rect y={100 - height} width='10' height={height} /></svg>;
}

/** The chart's points: one per row, or one per Label when the design groups rows (same rule as the studio's canvas). */
export function chartPointsOf(rows: unknown[], spec: DataSpec): { label: string; value: number }[] {
  // A row without a label is its own category; "Not set" says so in a legend or an axis, where "—" reads as a gap.
  const label = (row: unknown) => displayValue(valueAt(row, spec.fields[0] ?? '')) || 'Not set';
  const valued = (row: unknown) => valueAt(row, spec.fields[1] ?? '') !== '';
  if (!spec.group) return rows.filter(valued).map(row => ({ label: label(row), value: Math.max(0, toNumber(valueAt(row, spec.fields[1] ?? ''))) }));
  const totals = new Map<string, number>();
  const counting = spec.group === 'count';
  for (const row of rows) {
    if (counting || valued(row)) totals.set(label(row), (totals.get(label(row)) ?? 0) + (counting ? 1 : Math.max(0, toNumber(valueAt(row, spec.fields[1] ?? '')))));
  }
  // Largest first, so the bars read as a ranking (claims per status).
  return [...totals].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
}
/** One number format across a screen (unslop pass 2026-12-24: "21000" beside the stat's "48,200"): the reader's
 *  locale grouping, at most two decimals, the same as the stat tile. */
const figureFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const figure = (value: number) => figureFormat.format(value);
/** A column label breaks after a hyphen ("Resolved-" / "Unspecified"), never before it. */
export const breakAfterHyphens = (label: string) => label.replace(/-(?=\S)/g, '-\u200b');
function Chart({ spec, rows }: { spec: DataSpec; rows: unknown[] }) {
  // Rows without a value are left out (not drawn as 0).
  const points = chartPointsOf(rows, spec);
  const max = Math.max(1, ...points.map(point => point.value));
  if (spec.chartType === 'pie' || spec.chartType === 'donut') {
    const total = points.reduce((sum, point) => sum + point.value, 0) || 1;
    // Slices are SVG strokes (dash length = share of the circle), not CSS gradients: nothing inline under a strict policy.
    const donut = spec.chartType === 'donut';
    const radius = donut ? 35.5 : 25;
    const width = donut ? 29 : 50;
    const round = 2 * Math.PI * radius;
    let at = 0;
    const slices = keyed(points, point => point.label).map(({ item: point, key, index }) => { const start = at; at += point.value / total * round; return { key, index, start, length: point.value / total * round }; });
    return <div className='sd-pie-wrap'>
      <svg className='sd-pie' viewBox='0 0 100 100' role='img' aria-label={spec.title}>{slices.map(slice => <circle key={slice.key} cx='50' cy='50' r={radius} fill='none' stroke={`var(--sd-c${slice.index % 6})`} strokeWidth={width} strokeDasharray={`${slice.length} ${round}`} strokeDashoffset={-slice.start} transform='rotate(-90 50 50)' />)}</svg>
      <ul className='sd-legend'>{keyed(points, point => point.label).map(({ item: point, key, index }) => <li key={key}><i className={`sd-c${index % 6}`} />{point.label} <b>{figure(point.value)}</b></li>)}</ul>
    </div>;
  }
  if (spec.chartType === 'line' || spec.chartType === 'area') {
    const width = 300, height = 120;
    const xy = points.map((point, index) => [points.length > 1 ? index / (points.length - 1) * width : width / 2, height - point.value / max * (height - 8) - 4]);
    const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    return <figure className='sd-figure'>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio='none' role='img' aria-label={spec.title}>
        {spec.chartType === 'area' && <polygon points={`0,${height} ${line} ${width},${height}`} fill='var(--sd-c0)' opacity='0.18' />}
        <polyline points={line} fill='none' stroke='var(--sd-c0)' strokeWidth='2.5' vectorEffect='non-scaling-stroke' />
      </svg>
      <figcaption className='sd-axis'>{keyed(points, point => point.label).map(({ item: point, key }) => <span key={key}>{point.label}</span>)}</figcaption>
    </figure>;
  }
  if (spec.chartType === 'horizontal') return <div className='sd-hbars' role='img' aria-label={spec.title}>{keyed(points, point => point.label).map(({ item: point, key }) => <div key={key} className='sd-hbar'>
    <span className='sd-bar-label' title={point.label}>{breakAfterHyphens(point.label)}</span><i><svg viewBox='0 0 100 12' preserveAspectRatio='none' aria-hidden='true'><rect width={Math.max(2, point.value / max * 100)} height='12' /></svg></i><span className='sd-bar-value'>{figure(point.value)}</span>
  </div>)}</div>;
  if (spec.chartType === 'bubble') {
    const width = 300, height = 140, step = width / Math.max(points.length, 1);
    return <figure className='sd-figure'>
      <svg viewBox={`0 0 ${width} ${height}`} role='img' aria-label={spec.title}>{keyed(points, point => point.label).map(({ item: point, key, index }) => <circle key={key} cx={step * index + step / 2} cy={height - 16 - point.value / max * (height - 40)} r={5 + Math.sqrt(point.value / max) * Math.min(20, step * 0.45)} fill={`var(--sd-c${index % 6})`} fillOpacity={0.75}><title>{`${point.label}: ${point.value}`}</title></circle>)}</svg>
      <figcaption className='sd-axis'>{keyed(points, point => point.label).map(({ item: point, key }) => <span key={key}>{point.label}</span>)}</figcaption>
    </figure>;
  }
  if (spec.chartType === 'pareto') {
    // Largest first; each bar also shows the running share of the total.
    const sorted = [...points].sort((a, b) => b.value - a.value);
    const total = sorted.reduce((sum, point) => sum + point.value, 0) || 1;
    let running = 0;
    return <div className='sd-bars' role='img' aria-label={spec.title}>{keyed(sorted, point => point.label).map(({ item: point, key }) => { running += point.value; return <div key={key} className='sd-bar'>
      <span className='sd-bar-value'>{figure(point.value)} · {Math.round(running / total * 100)}%</span><Column share={point.value / max} /><span className='sd-bar-label sd-col-label' title={point.label}>{breakAfterHyphens(point.label)}</span>
    </div>; })}</div>;
  }
  return <div className='sd-bars' role='img' aria-label={spec.title}>{keyed(points, point => point.label).map(({ item: point, key }) => <div key={key} className='sd-bar'>
    <span className='sd-bar-value'>{figure(point.value)}</span><Column share={point.value / max} /><span className='sd-bar-label sd-col-label' title={point.label}>{breakAfterHyphens(point.label)}</span>
  </div>)}</div>;
}

/** An item that runs its target when one is set (a button), else plain content. */
function Item({ target, label, act, children }: { target: string; label: string; act?: Act; children: ReactNode }) {
  if (!target || !act) return <>{children}</>;
  return <button type='button' className='sd-item' onClick={() => act(target, label)}>{children}</button>;
}

function Carousel({ spec, rows, at, act }: { spec: DataSpec; rows: unknown[]; at: (row: unknown, index: number) => string; act?: Act }) {
  const [index, setIndex] = useState(0);
  const shown = Math.min(index, rows.length - 1);
  const row = rows[shown];
  return <div className='sd-carousel' role='group' aria-roledescription='carousel' aria-label={spec.title || undefined}>
    <div className='sd-slide' aria-live='polite'><Item target={rowTarget(spec, row)} label={at(row, 0)} act={act}><b>{at(row, 0) || '—'}</b>{at(row, 1) && <span>{at(row, 1)}</span>}</Item></div>
    <div className='sd-carousel-nav'>
      <button type='button' disabled={shown <= 0} onClick={() => setIndex(shown - 1)}>Previous</button>
      <span>{shown + 1} / {rows.length}</span>
      <button type='button' disabled={shown >= rows.length - 1} onClick={() => setIndex(shown + 1)}>Next</button>
    </div>
  </div>;
}

/** Rows grouped by one field, in first-seen order. */
function grouped(rows: unknown[], field: string): Array<[string, unknown[]]> {
  const groups = new Map<string, unknown[]>();
  for (const row of rows) { const name = displayValue(valueAt(row, field)) || 'Other'; groups.set(name, [...(groups.get(name) ?? []), row]); }
  return [...groups];
}

type Say = (text: string) => string;
const fillIn = (text: string, ...values: unknown[]) => text.replace(/\{(\d)\}/g, (_, index: string) => String(values[Number(index)] ?? ''));
/** A table's selection and bulk action state. Kept by StudioData (always mounted), so the selection and the results
 * stay while the rows load again after a bulk action. */
function useTableUi(scope?: string) {
  const [group] = useState(() => `sd-pick-${Math.random().toString(36).slice(2, 8)}`);
  const [chosen, setChosen] = useState<Picked[]>([]);
  const [step, setStep] = useState<'idle' | 'confirm' | 'running' | 'done'>('idle');
  const [results, setResults] = useState<BulkResult[]>([]);
  const [note, setNote] = useState('');
  // Another data page or other parameters (e.g. a case value the parameters read changed): a different list, so the
  // selection of the old one must never reach a bulk action.
  const [seen, setSeen] = useState(scope);
  if (scope !== undefined && scope !== seen) {
    setSeen(scope);
    if (seen !== undefined) { setChosen([]); setStep('idle'); setResults([]); setNote(''); }
  }
  return { group, chosen, setChosen, step, setStep, results, setResults, note, setNote };
}
type TableUi = ReturnType<typeof useTableUi>;
/** What the last bulk action did to each case. */
function BulkResults({ ui, say }: { ui: TableUi; say: Say }) {
  if (ui.step !== 'done') return null;
  const changed = ui.results.filter(result => result.ok).length;
  return <div className='sd-results' role='status'>
    <p>{fillIn(say('{0} changed, {1} not changed.'), changed, ui.results.length - changed)}</p>
    <ul>{keyed(ui.results, result => result.key).map(({ item: result, key }) => <li key={key} className={result.ok ? 'sd-ok' : 'sd-bad'}><b>{result.key.split(' ').pop() || result.key}</b> {say(result.message)}</li>)}</ul>
  </div>;
}
/** How a table selects rows: 'single', 'multi' or none (a bulk action needs several). */
function selectMode(spec: DataSpec): 'single' | 'multi' | undefined {
  if (spec.select === 'single' || spec.select === 'multi') return spec.select;
  return spec.bulk ? 'multi' : undefined;
}
const bulkOf = (spec: DataSpec) => (spec.bulk && (spec.bulk.kind === 'stage' || spec.bulk.kind === 'action') && SAFE_ID.test(spec.bulk.id) ? spec.bulk : undefined);
/** The case IDs a confirmation names: the end of each key, ten at most. */
function caseList(keys: readonly string[], say: Say): string {
  const ids = keys.map(key => key.split(' ').pop() || key);
  return ids.length > 10 ? `${ids.slice(0, 10).join(', ')} ${fillIn(say('and {0} more'), ids.length - 10)}` : ids.join(', ');
}
/** The selection bar (count, Clear selection, the bulk action and its confirmation). Drawn beside the table, also while
 *  it loads or a filter matches nothing, so a selection is never held out of sight. pageIds: the rows shown now. */
function SelectionBar({ spec, pageIds, say, run, reload, onSelect, ui }: { spec: DataSpec; pageIds: string[]; say: Say; run?: BulkRun; reload?: () => void; onSelect?: (picked: unknown[]) => void; ui: TableUi }) {
  const { chosen, setChosen, step, setStep, setResults, note, setNote } = ui;
  const bulk = bulkOf(spec);
  const busy = step === 'running' || step === 'confirm';
  const elsewhere = chosen.filter(entry => !pageIds.includes(entry.id)).length;
  const keys = bulk ? chosen.map(entry => caseKeyOf(entry.row, bulk.keyField)) : [];
  const clear = () => { setChosen([]); setNote(''); onSelect?.([]); };
  const start = () => {
    if (!run) { setNote(say('This runs live in Pega, Run in Pega and the exported app on a Pega backend.')); return; }
    if (keys.some(key => !key)) { setNote(say('Some selected rows have no case key: set the case key property of the bulk action.')); return; }
    setStep('confirm');
  };
  const confirm = async () => {
    if (!run || !bulk) return;
    setStep('running');
    let done: BulkResult[];
    try { done = await run(bulk, keys); } catch (error: unknown) { done = keys.map(key => ({ key, ok: false, message: `${error instanceof Error ? error.message : 'No answer from Pega'}. Not changed.` })); }
    setResults(done);
    setStep('done');
    // Changed cases leave the selection (also those on other pages); the ones Pega refused stay selected, to try again.
    const left = unpickChanged(chosen, done, bulk.keyField);
    setChosen(left);
    onSelect?.(left.map(entry => entry.row));
    if (done.some(result => result.ok)) reload?.();
  };
  let count = fillIn(say('{0} selected'), chosen.length);
  if (elsewhere) count = fillIn(say('{0} selected ({1} on other pages or not shown)'), chosen.length, elsewhere);
  return <>
    <div className='sd-bulkbar' role='group' aria-label={say('Selection')}>
      <span role='status'>{count}</span>
      <button type='button' className='sd-btn' aria-disabled={!chosen.length || busy} onClick={() => { if (chosen.length && !busy) clear(); }}>{say('Clear selection')}</button>
      {bulk && <button type='button' className='sd-btn sd-primary-btn' disabled={!chosen.length || busy} onClick={start}>{say(bulk.label || 'Run')}</button>}
    </div>
    {note && <p className='sd-note' role='status'>{note}</p>}
    {bulk && step === 'confirm' && <div className='sd-confirm' role='alertdialog' aria-label={say(bulk.label || 'Run')}>
      <p>{fillIn(say('{0} for {1} selected cases ({2})? Each case is changed as you, one at a time; any case Pega cannot change is listed below.'), say(bulk.label || 'Run'), keys.length, caseList(keys, say))}</p>
      <div className='sd-confirm-actions'>
        <button type='button' className='sd-btn' onClick={() => setStep('idle')}>{say('Cancel')}</button>
        <button type='button' className='sd-btn sd-primary-btn' onClick={() => void confirm()}>{say(bulk.label || 'Run')}</button>
      </div>
    </div>}
    {step === 'running' && <p className='sd-note' role='status'>{fillIn(say('Working on {0} cases…'), keys.length)}</p>}
  </>;
}
/** The header checkbox: ticked when every row of the page is picked, part-ticked when some are. */
function PageCheckbox({ label, all, some, disabled, onChange }: { label: string; all: boolean; some: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (box.current) box.current.indeterminate = some && !all; }, [some, all]);
  return <input ref={box} type='checkbox' aria-label={label} checked={all} disabled={disabled} onChange={event => onChange(event.target.checked)} />;
}
/** A table row's selection id, or '' when the row cannot take part (a bulk action needs the row's case key). */
export function pickableId(row: unknown, bulkKeyField: string | undefined, hasBulk: boolean): string {
  if (hasBulk && !caseKeyOf(row, bulkKeyField)) return '';
  return selectionKey(row, bulkKeyField);
}
/** A table's selection bar (when it selects rows) and the last bulk action's results. */
function TableSelection({ spec, rows, say, run, reload, onSelect, ui }: { spec: DataSpec; rows: unknown[]; say: Say; run?: BulkRun; reload?: () => void; onSelect?: (picked: unknown[]) => void; ui: TableUi }) {
  const pageIds = rows.map(row => pickableId(row, spec.bulk?.keyField, !!bulkOf(spec))).filter(Boolean);
  return <>
    <BulkResults ui={ui} say={say} />
    {selectMode(spec) && <SelectionBar spec={spec} pageIds={pageIds} say={say} run={run} reload={reload} onSelect={onSelect} ui={ui} />}
  </>;
}
/** A heading's sort: what it says and what the next click does (ascending, descending, then the data page's order).
 *  A table, not nested ternaries: Pega's lint refuses those. */
const SORT_STEPS: Record<'ASC' | 'DESC' | 'NONE', { aria: 'ascending' | 'descending' | 'none'; mark: string; next: 'ASC' | 'DESC' | null }> = {
  NONE: { aria: 'none', mark: '↕', next: 'ASC' },
  ASC: { aria: 'ascending', mark: '▲', next: 'DESC' },
  DESC: { aria: 'descending', mark: '▼', next: null },
};
/** A data table: link column, status badges, and (when the design asks for it) row selection; the selection bar and
 *  bulk action are drawn beside it by StudioData. */
function Table({ spec, rows, at, item, say, onSelect, ui, sort, onSort }: { sort?: TableSort | null; onSort?: (next: TableSort | null) => void; spec: DataSpec; rows: unknown[]; at: (row: unknown, index: number) => string; item: (row: unknown, label: string, content: ReactNode) => ReactNode; say: Say; onSelect?: (picked: unknown[]) => void; ui: TableUi }) {
  const fill = fillIn;
  const { group, chosen, setChosen, step, setNote } = ui;
  const linkColumn = spec.action && spec.action !== 'none' ? Math.max(0, Math.min(spec.fields.length - 1, spec.linkColumn ?? 0)) : -1;
  const statusColumn = spec.plainStatus ? -1 : spec.fields.findIndex((field, index) => /status/i.test(spec.labels[index] || field));
  // A rule written for a column finds it by header, then property; App Studio may have reordered the columns.
  const tones = (Array.isArray(spec.cellTones) ? spec.cellTones : []).map(rule => {
    const want = String(rule?.column ?? '').trim().replace(/^\./, '').toLowerCase();
    if (!want) return rule;
    const byLabel = spec.labels.findIndex(label => (label ?? '').trim().toLowerCase() === want);
    return { ...rule, index: byLabel >= 0 ? byLabel : spec.fields.findIndex(field => field.replace(/^\./, '').toLowerCase() === want) };
  });
  const cellOf = (text: string, index: number) => {
    const ruled = cellToneName(tones, index, text);
    if (ruled) return <span className={`sd-badge ${TONE_CLASS[ruled]}`}>{spec.cellIcons && <ToneIcon kind={ruled} />}{text}</span>;
    return index === statusColumn && text ? <span className={`sd-badge ${tone(text)}`}>{text}</span> : text || '—';
  };
  const select = selectMode(spec);
  const busy = step === 'running' || step === 'confirm';
  // The selection is kept by each row's key (also for rows on other pages, filtered out or reloaded); this page's rows
  // show it. Rows without a case key cannot be picked when a bulk action needs one.
  const entries = keyed(rows, rowKey).map(entry => ({ ...entry, id: pickableId(entry.item, spec.bulk?.keyField, !!bulkOf(spec)) }));
  const page = entries.filter(entry => entry.id).map(entry => ({ id: entry.id, row: entry.item }));
  const isPicked = (id: string) => !!id && chosen.some(entry => entry.id === id);
  const choose = (next: Picked[]) => { setChosen(next); setNote(''); if (step === 'done') ui.setStep('idle'); onSelect?.(next.map(entry => entry.row)); };
  const all = page.length > 0 && page.every(entry => isPicked(entry.id));
  const some = page.some(entry => isPicked(entry.id));
  return <div className='sd-tablewrap'>
    <div className={spec.stickyHeader ? 'sd-scroll sd-sticky' : 'sd-scroll'} tabIndex={0} role='region' aria-label={spec.title || say('Table')}><table className='sd-table'>
      <thead><tr>
        {select && <th scope='col' className='sd-select'>{select === 'multi' ? <PageCheckbox label={say('Select all on this page')} all={all} some={some} disabled={busy || !page.length} onChange={on => choose(pickPage(chosen, page, on))} /> : <span className='sd-sr'>{say('Select')}</span>}</th>}
        {keyed(spec.fields, field => field).map(({ item: field, key, index }) => {
          const label = spec.labels[index] ? say(spec.labels[index]) : field;
          // Sorting: live rows only (sample rows keep the designed order). Ascending, descending, then the data page's order.
          if (!onSort) return <th key={key} scope='col'>{label}</th>;
          const now = sort?.field === field ? sort.type : undefined;
          const sortStep = SORT_STEPS[now ?? 'NONE'];
          return <th key={key} scope='col' aria-sort={sortStep.aria}>
            <button type='button' className='sd-sort' onClick={() => onSort(sortStep.next ? { field, type: sortStep.next } : null)}>{label}<span className='sd-sort-mark' aria-hidden>{sortStep.mark}</span></button></th>;
        })}
      </tr></thead>
      <tbody>{entries.map(({ item: row, key: rowId, id }) => <tr key={rowId} aria-selected={select ? isPicked(id) : undefined}>
        {select && <td className='sd-select'><input type={select === 'multi' ? 'checkbox' : 'radio'} name={select === 'single' ? group : undefined} aria-label={fill(say('Select {0}'), at(row, 0) || rowId)} title={id ? undefined : say('This row has no case key, so the bulk action cannot use it.')} disabled={busy || !id} checked={isPicked(id)} onChange={event => choose(pickRow(chosen, { id, row }, event.target.checked, select ?? 'multi'))} /></td>}
        {keyed(spec.fields, field => field).map(({ key, index }) => { const text = at(row, index); const shown = cellOf(text, index); return <td key={key}>{index === linkColumn ? item(row, text, shown) : shown}</td>; })}
      </tr>)}</tbody>
    </table></div>
  </div>;
}

/** A stat's value. A count is how many records the data page has: Pega's totalCount when the loader got one (exported
 *  app, runner live parts), else the rows loaded (reviews 968ebb8, 7220105); a count that fills the row limit without
 *  Pega's total says "At least" on hover and to screen readers (reviews ac1a34c, 47f119c). Its own function: Pega's
 *  lint caps a function's complexity, and no nested ternary. */
function StatValue({ spec, current, first, say }: { spec: DataSpec; current: { live?: boolean; rows: readonly unknown[]; total?: number }; first: string; say: (words: string) => string }) {
  const counting = spec.aggregate === 'count';
  let value = NaN;
  if (current.live) value = counting ? current.total ?? current.rows.length : aggregateRows(current.rows, spec);
  const shown = Number.isNaN(value) ? first || '—' : figure(value);
  const atLimit = counting && current.live && current.total === undefined && spec.limit > 0 && current.rows.length >= spec.limit;
  const limitNote = atLimit ? say('At least {0}: the data page may hold more than the rows read').replace('{0}', shown) : '';
  // T0-6: one line, cut with "…" when it does not fit; the full value is on hover.
  return <p className='sd-stat' title={limitNote || shown}>{shown}{limitNote && <span className='sd-sr'>{` (${limitNote})`}</span>}</p>;
}

/** An image address a data page gives: https only (nothing else is drawn). */
const imageAddress = (text: string) => (/^https:\/\/[^\s"'<>]+$/i.test(text.trim()) ? text.trim() : '');
/** Pictures from a data page (Caption, Image address): one large, thumbnails to step through. */
function Lightbox({ spec, rows, at, say }: { spec: DataSpec; rows: unknown[]; at: (row: unknown, index: number) => string; say: Say }) {
  const [index, setIndex] = useState(0);
  const shots = rows.map(row => ({ caption: at(row, 0), url: imageAddress(valueAt(row, spec.fields[1] ?? '')) }));
  const shown = Math.min(index, shots.length - 1);
  const shot = shots[shown];
  return <div className='sd-lightbox' role='group' aria-roledescription='gallery' aria-label={spec.title || undefined}>
    <figure className='sd-shot'>
      {shot?.url ? <img src={shot.url} alt={shot.caption || ''} /> : <p className='sd-note'>{say('No picture for this item.')}</p>}
      {shot?.caption && <figcaption>{shot.caption}</figcaption>}
    </figure>
    <div className='sd-carousel-nav'>
      <button type='button' disabled={shown <= 0} onClick={() => setIndex(shown - 1)}>{say('Previous')}</button>
      <span>{shown + 1} / {shots.length}</span>
      <button type='button' disabled={shown >= shots.length - 1} onClick={() => setIndex(shown + 1)}>{say('Next')}</button>
    </div>
    <ul className='sd-thumbs'>{keyed(shots, shotItem => shotItem.url || shotItem.caption).map(({ item: shotItem, key, index: position }) => <li key={key}>
      <button type='button' aria-current={position === shown ? 'true' : undefined} aria-label={shotItem.caption || fillIn(say('Picture {0}'), position + 1)} onClick={() => setIndex(position)}>
        {shotItem.url ? <img src={shotItem.url} alt='' /> : <span aria-hidden='true'>{position + 1}</span>}
      </button>
    </li>)}</ul>
  </div>;
}

/** Filter boxes (tables, lists) or the search box: typed text applies on Enter or the button (never per keystroke:
 *  each change is a request to Pega). Not a <form>: inside Pega's own form, Enter would submit Pega's form. */
function FilterBar({ spec, say, apply }: { spec: DataSpec; say: Say; apply: (terms: string[]) => void }) {
  const searching = spec.kind === 'search';
  const fields = searching ? [''] : spec.filters ?? [];
  const [typed, setTyped] = useState<string[]>(() => fields.map(() => ''));
  const labelOf = (field: string) => { const index = spec.fields.indexOf(field); return (index >= 0 && spec.labels[index]) || field.split('.').pop() || field; };
  const go = () => apply(typed);
  return <div className='sd-filters' role='search' aria-label={searching ? (spec.title || say('Search')) : say('Filters')}>
    {fields.map((field, index) => <input key={field || 'search'} type='search' className='sd-input' value={typed[index] ?? ''}
      aria-label={searching ? (spec.title || say('Search')) : fillIn(say('Filter by {0}'), say(labelOf(field)))}
      placeholder={searching ? (spec.caption || say('Search')) : say(labelOf(field))}
      onChange={event => { const next = [...typed]; next[index] = event.target.value; setTyped(next); }}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); go(); } }} />)}
    <button type='button' className='sd-btn sd-primary-btn' onClick={go}>{say(searching ? 'Search' : 'Filter')}</button>
    {typed.some(Boolean) && <button type='button' className='sd-btn' onClick={() => { setTyped(fields.map(() => '')); apply([]); }}>{say('Clear')}</button>}
  </div>;
}
/** Previous / Next through the pages of a data part. pages: the number of pages when Pega said how many records there
 *  are (0: unknown); more: whether a next page may exist. */
/** Stays drawn while a page loads (busy), so the focused Previous / Next button keeps the keyboard focus. */
function Pager({ page, pages, more, busy, say, go }: { page: number; pages: number; more: boolean; busy: boolean; say: Say; go: (next: number) => void }) {
  return <nav className='sd-pager' aria-label={say('Pages')}>
    <button type='button' className='sd-btn' aria-disabled={busy || page <= 1} onClick={() => { if (!busy && page > 1) go(page - 1); }}>{say('Previous')}</button>
    <span role='status'>{pages ? fillIn(say('Page {0} of {1}'), page, pages) : fillIn(say('Page {0}'), page)}</span>
    <button type='button' className='sd-btn' aria-disabled={busy || !more} onClick={() => { if (!busy && more) go(page + 1); }}>{say('Next')}</button>
  </nav>;
}

/** The rows a part shows: one page, filtered. The first unfiltered page is what the target loaded; another page or a
 *  filter asks Pega again through `query` (when the target gives one), else pages and filters the rows in hand. */
/** Rows in a column's order: numbers as numbers, dates and text as text (natural order, "M-9" before "M-10"); empty
 *  values last either way. */
export function sortRows(rows: unknown[], sort: TableSort | null): unknown[] {
  if (!sort) return rows;
  // The stored value, not the shown one: ISO dates and Pega's stamps sort as text, "11 Dec 2026" would not.
  const value = (row: unknown) => valueAt(row, sort.field).trim();
  const number = (text: string) => text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : NaN;
  const sign = sort.type === 'DESC' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const left = value(a), right = value(b);
    if (!left && !right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    const x = number(left), y = number(right);
    const order = !Number.isNaN(x) && !Number.isNaN(y) ? x - y : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
    return order * sign;
  });
}
/** Who sorts a table's page, and whether the table must say it sorted only the rows it has:
 *  - Pega sorts (a query that can, DX with its columns): its sorted page, nothing to say;
 *  - Pega refused the sort (sent the page unsorted) or cannot sort (PCore's getDataAsync): the page sorted here, said
 *    only when the result has more than this page (`partial`);
 *  - all rows in hand: sorted here; said only when Pega has more than are loaded (`beyond`). */
export function sortPlan(at: { remote: boolean; pegaSorts: boolean; refused: boolean; sorted: boolean; beyond: boolean; partial: boolean }) {
  const pegaSorted = at.pegaSorts && !at.refused;
  const sortHere = at.sorted && (!at.remote || !pegaSorted);
  const sortedLoadedOnly = at.sorted && (at.remote ? !pegaSorted && at.partial : at.beyond);
  return { remote: at.remote, sortHere, sortedLoadedOnly };
}
/** The page asked is not the whole result: a later page, or Pega counts (or may have) more than it sent. */
const partialPage = (page: number, asked: DataState, step: number) => page > 1 || (asked.total === undefined ? asked.rows.length >= step : asked.total > asked.rows.length);
/** A table's column sort: the choice, what Pega is asked (sortBy, when the query can sort) and a setter that starts again
 *  at page 1. Its own hook: Pega's lint caps usePagedRows' complexity. */
function useTableSort(query: DataQuery | undefined, setPage: (page: number) => void) {
  const [sort, setSortState] = useState<TableSort | null>(null);
  const sortBy = sort && query?.sorts ? [{ field: sort.field, type: sort.type }] : undefined;
  const setSort = (next: TableSort | null) => { setSortState(next); setPage(1); };
  return { sort, sortBy, setSort };
}
function usePagedRows(spec: DataSpec, state: DataState, query?: DataQuery) {
  const [page, setPage] = useState(1);
  const [terms, setTerms] = useState<string[]>([]);
  const { sort, sortBy, setSort } = useTableSort(query, setPage);
  const filterFields = spec.filters ?? [];
  const searchFields = filterFields.length ? filterFields : spec.fields.slice(0, 1);
  const filter = spec.kind === 'search' ? textFilter(searchFields.map(field => [field, terms[0] ?? '']), 'OR') : textFilter(filterFields.map((field, index) => [field, terms[index] ?? '']), 'AND');
  const size = Math.max(0, Math.min(100, Math.round(Number(spec.pageSize) || 0)));
  const step = size || spec.limit;
  // Ask Pega for another page or a filtered page only when Pega said it has more rows than are loaded (its total); with
  // every row in hand (or no total), page and filter those. A search asks Pega unless every row is known to be loaded
  // (also when its first, unfiltered load failed).
  const beyond = state.total !== undefined && state.total > state.rows.length;
  // Rows only after a filter (firstLoad left the first load empty): every filter asks Pega.
  const waits = waitsForFilter(spec);
  let remote = false;
  if (query && waits) remote = state.live && state.status === 'ready' && !!filter;
  else if (query) remote = spec.kind === 'search'
    ? !!filter && !(state.status === 'ready' && state.total !== undefined && !beyond)
    : state.live && state.status === 'ready' && (page > 1 || !!filter || (!!sort && !!query.sorts)) && beyond;
  const request: DataRequest = { pageNumber: page, pageSize: step, ...(filter ? { filter } : {}), ...(sortBy ? { sortBy } : {}) };
  const asked = useDataRows(remote && query ? () => query(request) : null, JSON.stringify([request, state.status, state.rows.length, state.total]), []);
  let current: DataState = state;
  let rows: unknown[];
  let total: number;
  const plan = sortPlan({ remote, pegaSorts: !!sortBy, refused: !!asked.unsorted, sorted: !!sort, beyond, partial: partialPage(page, asked, step) });
  if (remote) {
    current = asked;
    rows = plan.sortHere ? sortRows(asked.rows, sort).slice(0, step) : asked.rows.slice(0, step);
    total = Math.max(asked.total ?? 0, (page - 1) * step + asked.rows.length);
  } else {
    const kept = sortRows(filter ? filterRows(state.rows, filter) : state.rows, sort);
    total = filter ? kept.length : Math.max(state.total ?? 0, state.rows.length);
    rows = size ? kept.slice((page - 1) * size, page * size) : kept.slice(0, spec.limit);
  }
  const known = !remote || asked.total !== undefined;
  const pages = size && known ? Math.max(1, Math.ceil(total / size)) : 0;
  let more = false;
  if (size) more = pages ? page < pages : rows.length >= size;
  const apply = (next: string[]) => { setTerms(next); setPage(1); };
  // Waiting for a filter: no rows (those in hand stay hidden until one is filled).
  if (waits && !filter) { rows = []; total = 0; more = false; }
  const { sortedLoadedOnly } = plan;
  return { current, rows, total, page, pages, more, size, filter, setPage, apply, waiting: waits && !filter, sort, setSort, sortedLoadedOnly };
}

/** Renders one data component from rows. `t` translates its own words, title and column names (Pega's localization in
 * published templates); text with "{0}" gets the value put in after translating. `query` reads another page or a
 * filtered page from the data page (paging, filters, search); without it the part pages and filters the rows it has. */
/** Keys in a bound list whose record is not among the loaded rows (the part loads at most its limit of the data page). */
function unseenOf(spec: DataSpec, state: DataState, chosen: string[] | undefined): number {
  if (spec.kind !== 'selecteditems' || !spec.list || !chosen || !state.live) return 0;
  const keyField = spec.list.keyField;
  return chosen.filter(key => !state.rows.some(row => valueAt(row, keyField) === key)).length;
}
/** Selected items as chips; × takes the record out of the case's list (live rows only; the target writes the list the
 *  way Pega does). Records of the list beyond the loaded rows are said, never silently left out. */
function Chips({ spec, rows, at, item, say, remove: removeKey, live, unseen }: { spec: DataSpec; rows: unknown[]; at: (row: unknown, index: number) => string; item: (row: unknown, label: string, content: ReactNode) => ReactNode; say: (text: string) => string; remove?: (key: string) => void; live?: boolean; unseen: number }) {
  const keyField = spec.list?.keyField ?? '';
  const remove = spec.list && live ? removeKey : undefined;
  const title = spec.title ? say(spec.title) : spec.title;
  return <>
    <ul className='sd-chips' aria-label={title || undefined}>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), at(row, 0) || '—')}{remove && valueAt(row, keyField) && <button type='button' className='sd-chip-remove' aria-label={say('Remove {0}').replace('{0}', at(row, 0) || valueAt(row, keyField))} onClick={() => remove(valueAt(row, keyField))}>×</button>}</li>)}</ul>
    {unseen > 0 && <p className='sd-note' role='status'>{say('{0} more selected, not among the records loaded here.').replace('{0}', String(unseen))}</p>}
  </>;
}
/** While a part's rows load: grey shapes like the part (bars, rows or a number), one "Loading…" for screen readers. */
export function LoadingShape({ kind, label }: { kind: string; label: string }) {
  // Shapes drawn by CSS only (nth-child sizes): templates published into Pega run under a strict CSP, no inline styles.
  const SHAPES: Record<string, string> = { stat: 'stat', chart: 'chart' };
  const shape = SHAPES[kind] ?? 'rows';
  const bars = { stat: ['a', 'b'], chart: [], rows: ['a', 'b', 'c', 'd'] }[shape] ?? [];
  return <div className={`sd-skeleton sd-skeleton-${shape}`} role='status' aria-busy='true'>
    <span className='sd-sr'>{label}</span>
    {shape === 'chart' && <div className='sd-skel-bars' aria-hidden>{['a', 'b', 'c', 'd', 'e'].map(name => <i key={name} />)}</div>}
    {bars.map(name => <i key={name} aria-hidden />)}
  </div>;
}
/** Selected items bound to a list: only the live rows whose record key is in it (the design's sample shows as it is). */
function inList(spec: DataSpec, state: DataState, chosen: string[] | undefined): DataState {
  if (spec.kind !== 'selecteditems' || !spec.list || !chosen || !state.live) return state;
  const keyField = spec.list.keyField;
  return { ...state, rows: state.rows.filter(row => chosen.includes(valueAt(row, keyField))), total: undefined };
}
/** chosen: selected items bound to a list (spec.list): the record keys in it now (undefined: not readable here, every
 *  row shows); remove: takes one key out of the list (given only where the list can be written: the runner's step form
 *  and the exported app's step screen), which shows a × on each chip. */
export function StudioData({ spec, state, source, t, act, run, onSelect, reload, query, chosen, remove }: { spec: DataSpec; state: DataState; source?: string; t?: (text: string) => string; act?: Act; run?: BulkRun; onSelect?: (rows: unknown[]) => void; reload?: () => void; query?: DataQuery; chosen?: string[]; remove?: (key: string) => void }) {
  const say = t ?? ((text: string) => text);
  const title = spec.title ? say(spec.title) : spec.title;
  const ui = useTableUi(state.scope);
  // Selected items bound to a list: only the live rows whose record key is in it (the design's sample shows as it is).
  const listed = inList(spec, state, chosen);
  const { current, rows, total, page, pages, more, size, filter, setPage, apply, waiting, sort, setSort, sortedLoadedOnly } = usePagedRows(spec, listed, query);
  const searching = spec.kind === 'search';
  const filterFields = spec.filters ?? [];
  // Live data cut to the part's limit (or one page of a larger data page): said, never silently partial.
  const partial = !size && current.live && current.status === 'ready' && rows.length > 0 && total > rows.length;
  const at = (row: unknown, index: number) => displayValue(valueAt(row, spec.fields[index] ?? ''));
  const item = (row: unknown, label: string, content: ReactNode) => <Item target={rowTarget(spec, row)} label={label} act={act}>{content}</Item>;
  let body: ReactElement;
  // Loading: a placeholder shaped like the part (never the data page's name: people using the app do not know it);
  // a message Pega or the part gives (a parameter still to fill) is said as it is.
  if (current.status === 'loading') body = shownMessage(current, say) ? <p className='sd-note' role='status'>{shownMessage(current, say)}</p> : <LoadingShape kind={spec.kind} label={say('Loading…')} />;
  else if (current.status === 'error') body = <p className='sd-error' role='alert'>{shownMessage(current, say)}</p>;
  else if (waiting) body = <p className='sd-note' role='status'>{say('Fill a filter to see rows.')}</p>;
  else if (searching && !filter) body = <p className='sd-note'>{say('Type what you are looking for, then press Enter.')}</p>;
  else if (spec.kind !== 'stat' && !rows.length) body = <p className='sd-note' role='status'>{say(filter ? 'Nothing matches.' : 'No items to show.')}</p>;
  else switch (spec.kind) {
    // A bulk action runs on live rows only (never on the design's sample rows).
    case 'datatable': case 'table': body = <>{sortedLoadedOnly && <p className='sd-note' role='status'>{say('Sorted within the rows loaded here; Pega has more.')}</p>}<Table spec={spec} rows={rows} at={at} item={item} say={say} onSelect={onSelect} ui={ui} sort={current.live ? sort : null} onSort={current.live ? setSort : undefined} /></>; break;
    // Search results: a list of the matching rows; each runs the item action (opens its case…).
    case 'list': case 'search': body = <ul className={`sd-list${spec.kind === 'list' && spec.look ? ` sd-look-${spec.look.toLowerCase()}` : ''}`}>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><span className='sd-avatar' aria-hidden>{initials(at(row, 0))}</span><span><b>{at(row, 0) || '—'}</b><small>{at(row, 1)}</small></span></>)}</li>)}</ul>; break;
    case 'lightbox': body = <Lightbox spec={spec} rows={rows} at={at} say={say} />; break;
    case 'todo': body = <ul className='sd-list'>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><span className='sd-check' aria-hidden>✓</span><span><b>{at(row, 0) || '—'}</b><small>{[at(row, 1), at(row, 2)].filter(Boolean).join(' · ')}</small></span></>)}</li>)}</ul>; break;
    case 'timeline': body = <ol className={`sd-timeline${spec.look ? ` sd-look-${spec.look.toLowerCase()}` : ''}`}>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><b>{at(row, 0) || '—'}</b>{at(row, 1) && <time>{at(row, 1)}</time>}</>)}</li>)}</ol>; break;
    case 'kanban': body = <div className='sd-kanban'>{grouped(rows, spec.fields[1] ?? '').map(([column, cards]) => <section key={column} aria-label={column}>
      <h4>{column} <span>{cards.length}</span></h4>
      <ul>{keyed(cards, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <b>{at(row, 0) || '—'}</b>)}</li>)}</ul>
    </section>)}</div>; break;
    case 'calendar': {
      const dated = [...rows].sort((a, b) => valueAt(a, spec.fields[1] ?? '').localeCompare(valueAt(b, spec.fields[1] ?? '')));
      body = <ol className='sd-agenda'>{keyed(dated, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><time>{at(row, 1) || '—'}</time><b>{at(row, 0) || '—'}</b></>)}</li>)}</ol>;
      break;
    }
    case 'carousel': body = <Carousel spec={spec} rows={rows} at={at} act={act} />; break;
    case 'tree': body = <ul className='sd-tree'>{grouped(rows, spec.fields[1] ?? '').map(([group, items]) => <li key={group}><details open><summary>{group}</summary>
      <ul>{keyed(items, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), at(row, 0) || '—')}</li>)}</ul>
    </details></li>)}</ul>; break;
    case 'quicklinks': body = <ul className='sd-links'>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><b>{at(row, 0) || '—'}</b>{at(row, 1) && <small>{at(row, 1)}</small>}</>)}</li>)}</ul>; break;
    case 'accordion': body = <div className='sd-accordion'>{keyed(rows, rowKey).map(({ item: row, key }) => <details key={key}><summary>{at(row, 0) || '—'}</summary>{at(row, 1) && <p>{at(row, 1)}</p>}</details>)}</div>; break;
    // Knowledge articles from a data page: title, summary, and the link (Link field) that opens the article.
    case 'articles': body = <ul className='sd-links'>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), <><b>{at(row, 0) || '—'}</b>{at(row, 1) && <small>{at(row, 1)}</small>}</>)}</li>)}</ul>; break;
    case 'selecteditems': body = <Chips spec={spec} rows={rows} at={at} item={item} say={say} remove={remove} live={state.live} unseen={unseenOf(spec, state, chosen)} />; break;
    case 'menubutton': body = <details className='sd-menu'><summary>{title || say('Actions')}</summary>
      <ul>{keyed(rows, rowKey).map(({ item: row, key }) => <li key={key}>{item(row, at(row, 0), at(row, 0) || '—')}</li>)}</ul>
    </details>; break;
    case 'chart': body = <Chart spec={spec} rows={rows} />; break;
    case 'stat': {
      body = <StatValue spec={spec} current={current} first={at(rows[0], 0)} say={say} />;
      break;
    }
  }
  return <section className={`sd sd-${spec.kind}`} aria-label={title || undefined} aria-busy={current.status === 'loading'}>
    {/* Live data needs no label (the data page's name means nothing to people using the app); sample rows say so. */}
    {(title || (source && !state.live)) && <header className='sd-head'>{title && <h3>{title}</h3>}{source && !state.live && <span className='sd-chip' title={say('Sample data')}>{say('Sample')}</span>}</header>}
    {(searching || filterFields.length > 0) && <FilterBar spec={spec} say={say} apply={apply} />}
    {(spec.kind === 'datatable' || spec.kind === 'table') && <TableSelection spec={spec} rows={current.status === 'ready' ? rows : []} say={say} run={current.live ? run : undefined} reload={reload} onSelect={onSelect} ui={ui} />}
    {body}
    {partial && <p className='sd-note' role='status'>{say('Showing {0} of {1} records.').replace('{0}', String(rows.length)).replace('{1}', String(total))}</p>}
    {size > 0 && current.status !== 'error' && (page > 1 || more) && <Pager page={page} pages={pages} more={more} busy={current.status === 'loading'} say={say} go={setPage} />}
  </section>;
}

/** @container only inside @supports, after the rules it changes: Pega's portal runs styled-components 5, which cannot
 *  write @container and drops the rule after it (the table lost its width, 2026-12-28). There the narrow look is skipped. */
/** Scoped styles. Colours come from --sd-* variables, falling back to shadcn tokens, then neutral defaults. */
export const STUDIO_DATA_CSS = `
.sd{--sd-fg:var(--foreground,#18181b);--sd-muted:var(--muted-foreground,#71717a);--sd-border:var(--border,#e4e4e7);--sd-bg:var(--card,#fff);--sd-soft:var(--muted,#f4f4f5);--sd-primary:var(--primary,#6d28d9);--sd-radius:var(--radius,10px);--sd-edge:color-mix(in srgb,var(--sd-fg) 55%,transparent);
--sd-c0:var(--sd-primary);--sd-c1:#0ea5e9;--sd-c2:#10b981;--sd-c3:#f59e0b;--sd-c4:#ef4444;--sd-c5:#8b5cf6;
display:grid;gap:10px;min-width:0;max-width:100%;color:var(--sd-fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:break-word}
.sd *{box-sizing:border-box;min-width:0}
.sd-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sd-head h3{margin:0;font-size:14px;font-weight:600}
.sd-chip{flex-shrink:0;font-size:11px;padding:2px 8px;border-radius:999px;background:var(--sd-soft);color:var(--sd-muted)}

.sd-note{margin:0;color:var(--sd-muted)}
.sd-sort{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font:inherit;color:inherit}.sd-sort:focus-visible{outline:2px solid var(--sd-c0);outline-offset:2px;border-radius:4px}.sd-sort-mark{font-size:10px;color:var(--sd-muted)}th[aria-sort=ascending] .sd-sort-mark,th[aria-sort=descending] .sd-sort-mark{color:var(--sd-c0)}
.sd-skeleton{display:grid;gap:10px;padding:4px 0}.sd-skeleton i{display:block;height:12px;border-radius:6px;background:color-mix(in srgb,var(--sd-muted) 18%,transparent)}.sd-skeleton .sd-skel-bars{display:flex;align-items:flex-end;gap:12px;height:140px}.sd-skel-bars i{flex:1;height:auto;border-radius:6px 6px 0 0}.sd-skeleton-stat>i:nth-of-type(1){width:40%}.sd-skeleton-stat>i:nth-of-type(2){width:60%;height:28px}.sd-skeleton-rows>i:nth-of-type(1){width:92%}.sd-skeleton-rows>i:nth-of-type(2){width:78%}.sd-skeleton-rows>i:nth-of-type(3){width:85%}.sd-skeleton-rows>i:nth-of-type(4){width:64%}.sd-skel-bars i:nth-child(1){height:70%}.sd-skel-bars i:nth-child(2){height:45%}.sd-skel-bars i:nth-child(3){height:90%}.sd-skel-bars i:nth-child(4){height:30%}.sd-skel-bars i:nth-child(5){height:60%}
.sd-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:no-preference){.sd-skeleton i{animation:sd-skel 1.4s ease-in-out 3}@keyframes sd-skel{0%,100%{opacity:1}50%{opacity:.45}}}
.sd-error{margin:0;padding:10px 12px;border-radius:8px;background:#fef2f2;color:#b91c1c}
.sd-scroll{overflow-x:auto;border:1px solid var(--sd-border);border-radius:var(--sd-radius);container-type:inline-size}
.sd-table{width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap}
.sd-table th{text-align:left;font-weight:500;color:var(--sd-muted);background:var(--sd-soft)}
.sd-table th,.sd-table td{padding:8px 12px;border-bottom:1px solid var(--sd-border)}
.sd-table tr:last-child td{border-bottom:0}
@supports (container-type:inline-size){@container (max-width: 440px){.sd-table{white-space:normal;font-size:12px}.sd-table th,.sd-table td{padding:6px 8px;overflow-wrap:anywhere}}}
.sd-sticky{max-height:28rem;overflow-y:auto}.sd-sticky thead th{position:sticky;top:0;z-index:1;background:linear-gradient(var(--sd-soft),var(--sd-soft)),linear-gradient(var(--sd-bg),var(--sd-bg)),Canvas;box-shadow:inset 0 -1px var(--sd-border)}
.sd-badge{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:500}
.sd-badge .sd-tone-icon{display:inline-block;vertical-align:-1px;margin-right:4px}
.sd-ok{background:#ecfdf5;color:#047857}.sd-bad{background:#fef2f2;color:#b91c1c}.sd-warn{background:#fffbeb;color:#b45309}.dark .sd-ok{background:#022c22;color:#a7f3d0}.dark .sd-bad{background:#450a0a;color:#fecaca}.dark .sd-warn{background:#451a03;color:#fde68a}.sd-neutral{background:var(--sd-soft);color:var(--sd-muted)}
.sd-list{list-style:none;margin:0;padding:0;border:1px solid var(--sd-border);border-radius:var(--sd-radius)}
.sd-list li{display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid var(--sd-border)}
.sd-list li:last-child{border-bottom:0}
.sd-list li>span:last-child{display:grid;gap:1px}
.sd-list small{color:var(--sd-muted);font-size:12px}
.sd-avatar,.sd-check{flex-shrink:0;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--sd-soft);font-size:12px;font-weight:600}
.sd-check{color:var(--sd-primary)}
.sd-timeline{list-style:none;margin:0 0 0 6px;padding:0 0 0 18px;border-left:2px solid var(--sd-border);display:grid;gap:12px}
.sd-timeline li{position:relative;display:grid;gap:1px}
.sd-timeline li:before{content:'';position:absolute;left:-24px;top:5px;width:10px;height:10px;border-radius:50%;background:var(--sd-primary)}
.sd-timeline time{color:var(--sd-muted);font-size:12px}
.sd-timeline.sd-look-cards{border-left:0;margin:0;padding:0;gap:8px}
.sd-timeline.sd-look-cards li{grid-template-columns:1fr auto;align-items:start;gap:12px;padding:12px 16px;border:1px solid var(--sd-border);border-radius:8px}
.sd-timeline.sd-look-cards li:before,.sd-timeline.sd-look-compact li:before{content:none}
.sd-timeline.sd-look-compact{border-left:0;margin:0;padding:0;gap:0}
.sd-timeline.sd-look-compact li{display:flex;flex-direction:row-reverse;justify-content:flex-end;align-items:baseline;gap:12px;padding:6px 0;border-bottom:1px dashed var(--sd-border)}
.sd-timeline.sd-look-compact li:last-child{border-bottom:0}
.sd-timeline.sd-look-compact time{width:6rem;flex:none}
.sd-list.sd-look-cards{border:0;display:grid;gap:8px}
.sd-list.sd-look-cards > li{border:1px solid var(--sd-border);border-radius:8px;padding:10px 12px}
.sd-list.sd-look-compact .sd-avatar{display:none}
.sd-list.sd-look-compact > li{padding-block:4px}
.sd-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sd-stat{margin:0;font-size:30px;font-weight:600;letter-spacing:-.02em;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sd-bars{display:flex;align-items:flex-end;gap:8px;height:160px;padding-top:16px}.sd-hbars{display:grid;gap:8px}.sd-hbar{display:grid;grid-template-columns:minmax(0,9rem) 1fr auto;align-items:center;gap:8px;font-size:12px}.sd-hbar>i{display:block;height:12px;border-radius:999px;background:var(--sd-soft)}.sd-hbar>i>svg{display:block;width:100%;height:12px}.sd-hbar rect{fill:var(--sd-c0)}
.sd-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%}
.sd-col{display:block;flex:1;width:100%;max-width:48px;min-height:0}.sd-col rect{fill:var(--sd-c0)}
.sd-bar-value{font-size:11px;color:var(--sd-muted)}
.sd-bar-label{font-size:11px;color:var(--sd-muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* Bars across: a long status wraps after its hyphen ("Resolved-" / "Completed") instead of being cut (unslop pass 2026-12-24). */
.sd-hbar>.sd-bar-label{white-space:normal;overflow-wrap:anywhere;line-height:1.25}
.sd-col-label{white-space:normal;overflow-wrap:break-word;text-align:center;line-height:1.25;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;flex:none;height:2.5em;align-self:stretch}
.sd-figure{margin:0;display:grid;gap:6px}.sd-figure svg{width:100%;height:140px}
.sd-axis{display:flex;justify-content:space-between;gap:4px;font-size:11px;color:var(--sd-muted)}
.sd-pie-wrap{display:flex;flex-wrap:wrap;align-items:center;gap:16px}
.sd-pie{width:140px;height:140px;flex-shrink:0}
.sd-legend{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:12px;color:var(--sd-muted)}
.sd-legend li{display:flex;align-items:center;gap:6px}.sd-legend i{width:10px;height:10px;border-radius:3px;display:inline-block}
.sd-legend .sd-c0{background:var(--sd-c0)}.sd-legend .sd-c1{background:var(--sd-c1)}.sd-legend .sd-c2{background:var(--sd-c2)}.sd-legend .sd-c3{background:var(--sd-c3)}.sd-legend .sd-c4{background:var(--sd-c4)}.sd-legend .sd-c5{background:var(--sd-c5)}
.sd-legend b{color:var(--sd-fg);font-weight:600}
.sd-item{all:unset;box-sizing:border-box;display:inherit;align-items:inherit;gap:inherit;width:100%;cursor:pointer;color:inherit;border-radius:6px}
.sd-item:hover{background:var(--sd-soft)}.sd-item:focus-visible{outline:2px solid var(--sd-primary);outline-offset:2px}
td .sd-item{display:inline;width:auto;color:var(--sd-primary);text-decoration:underline}
.sd-list li>.sd-item{display:flex;align-items:center;gap:12px}
.sd-kanban{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(11rem,1fr);gap:10px;overflow-x:auto}
.sd-kanban section{background:var(--sd-soft);border-radius:var(--sd-radius);padding:8px;display:grid;gap:6px;align-content:start}
.sd-kanban h4{margin:0;font-size:12px;font-weight:600;color:var(--sd-muted);display:flex;justify-content:space-between}
.sd-kanban ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.sd-kanban li{background:var(--sd-bg);border:1px solid var(--sd-border);border-radius:8px;padding:8px 10px;font-size:13px}
.sd-agenda{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.sd-agenda li,.sd-agenda li>.sd-item{display:grid;grid-template-columns:minmax(7rem,auto) 1fr;gap:10px;align-items:baseline}
.sd-agenda time{color:var(--sd-muted);font-size:12px}
.sd-carousel{display:grid;gap:8px}
.sd-slide{border:1px solid var(--sd-border);border-radius:var(--sd-radius);padding:16px;min-height:5rem}
.sd-slide b,.sd-slide span{display:block}.sd-slide span{color:var(--sd-muted);margin-top:4px}
.sd-carousel-nav{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--sd-muted)}
.sd-carousel-nav button,.sd-menu summary{font:inherit;padding:4px 10px;border:1px solid var(--sd-border);border-radius:8px;background:var(--sd-bg);color:var(--sd-fg);cursor:pointer}
.sd-carousel-nav button:disabled{opacity:.5;cursor:default}
.sd-tree,.sd-tree ul{list-style:none;margin:0;padding:0 0 0 14px;display:grid;gap:4px}.sd-tree{padding:0}
.sd-tree summary{cursor:pointer;font-weight:600}
.sd-links{list-style:none;margin:0;padding:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(11rem,1fr))}
.sd-links li{border:1px solid var(--sd-border);border-radius:var(--sd-radius);padding:10px 12px}
.sd-links b,.sd-links small{display:block}.sd-links small{color:var(--sd-muted);font-size:12px}
.sd-menu{position:relative;display:inline-block}.sd-menu summary{list-style:none;display:inline-block}
.sd-menu ul{list-style:none;margin:4px 0 0;padding:4px;border:1px solid var(--sd-border);border-radius:8px;background:var(--sd-bg);display:grid;gap:2px;min-width:12rem}
.sd-menu li{padding:6px 8px;border-radius:6px}
.sd-accordion{display:grid;gap:6px}.sd-accordion details{border:1px solid var(--sd-border);border-radius:var(--sd-radius);padding:8px 12px}
.sd-accordion summary{cursor:pointer;font-weight:600}.sd-accordion p{margin:6px 0 0;color:var(--sd-muted)}
.sd-tablewrap{display:grid;gap:8px}
.sd-bulkbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px;color:var(--sd-muted)}
.sd-btn{font:inherit;font-size:13px;padding:4px 12px;border:1px solid var(--sd-border);border-radius:8px;background:var(--sd-bg);color:var(--sd-fg);cursor:pointer}
.sd-btn:disabled,.sd-btn[aria-disabled=true]{opacity:.5;cursor:default}.sd-btn:focus-visible{outline:2px solid var(--sd-primary);outline-offset:2px}
.sd-primary-btn{background:var(--sd-primary);border-color:var(--sd-primary);color:var(--primary-foreground,#fff)}
.sd-select{width:2.25rem;text-align:center}.sd-select input{width:16px;height:16px;margin:0;accent-color:var(--sd-primary);cursor:pointer}
.sd-table tr[aria-selected=true] td{background:var(--sd-soft)}
.sd-confirm{border:1px solid var(--sd-border);border-radius:var(--sd-radius);padding:10px 12px;display:grid;gap:8px}.sd-confirm p{margin:0}
.sd-confirm-actions{display:flex;justify-content:flex-end;gap:8px}
.sd-results{display:grid;gap:4px;font-size:13px}.sd-results p{margin:0}.sd-results ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.sd-results li{padding:4px 8px;border-radius:6px}
.sd-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.sd-input{font:inherit;font-size:13px;flex:1 1 9rem;min-width:0;padding:5px 10px;border:1px solid var(--sd-edge);border-radius:8px;background:var(--sd-bg);color:var(--sd-fg)}
.sd-input:focus-visible{outline:2px solid var(--sd-primary);outline-offset:1px}
.sd-pager{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--sd-muted)}
.sd-lightbox{display:grid;gap:8px}.sd-shot{margin:0;display:grid;gap:6px;border:1px solid var(--sd-border);border-radius:var(--sd-radius);padding:8px;background:var(--sd-soft)}
.sd-shot img{display:block;width:100%;max-height:22rem;object-fit:contain;border-radius:6px}.sd-shot figcaption{font-size:13px;color:var(--sd-muted)}
.sd-thumbs{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.sd-thumbs button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;width:56px;height:42px;border:1px solid var(--sd-border);border-radius:6px;overflow:hidden;font-size:12px;color:var(--sd-muted)}
.sd-thumbs button[aria-current=true]{outline:2px solid var(--sd-primary);outline-offset:1px}.sd-thumbs button:focus-visible{outline:2px solid var(--sd-primary)}
.sd-thumbs img{width:100%;height:100%;object-fit:cover}
.sd-chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}.sd-chips li{padding:2px 10px;border:1px solid var(--sd-border);border-radius:999px;font-size:12px}
.sd-chips li{display:inline-flex;align-items:center;gap:4px}.sd-chip-remove{border:0;background:none;padding:0 2px;font:inherit;line-height:1;cursor:pointer;color:inherit;opacity:.7}.sd-chip-remove:hover,.sd-chip-remove:focus-visible{opacity:1}
`;
