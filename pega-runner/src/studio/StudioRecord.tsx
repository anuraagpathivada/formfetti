// Formfetti record layouts runtime: a row, stack or card that shows one record
// of a page data page, or repeats per row of a list data page. Self-contained (React only) so the same file ships in
// every live target: published Pega templates, the pega-runner and exported React apps. Targets supply how a record
// loads (PCore's data page API inside Pega and the runner, the DX API in an exported app); this file loads it, ignores
// stale answers, draws the states and hands the record to its content through a render prop and a React context.
// Source of truth: src/runtime/StudioRecord.tsx. `npm run sync:runtime` copies it to the runner and the exporters.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type RecordRow = Record<string, unknown>;
/** A record layout's settings (src/record-source.ts recordSpecOf). */
export interface RecordSpec {
  dataPage: string;
  mode: 'single' | 'repeat';
  /** JSON object: "@P .X" reads the case, "@R .X" the record of the layout around this one. */
  parameters: string;
  /** Repeat: rows drawn at most. */
  limit: number;
  /** The layout's name (the list's accessible name). */
  label: string;
  /** Drawn where no record can load (the studio, a preview without Pega): once, or twice for a repeat. */
  sample: RecordRow;
}
/** What a loader answers: the record (single, one row) or the rows, with Pega's totalCount when it gives one. */
export interface RecordLoad { rows: RecordRow[]; total?: number }
/** refresh: a Retry; the loader then asks Pega again instead of answering from its data page cache. */
export type RecordLoader = (spec: RecordSpec, params: Record<string, string | number | null>, options?: { refresh?: boolean }) => Promise<RecordLoad>;
/** Runs a request through the shared limit (limited); `alive` false by its turn: it never runs. */
export type RecordQueue = <T>(task: () => Promise<T>, alive: () => boolean) => Promise<T>;
export type Lookup = (path: string) => unknown;
/** One DX API v2 call (path relative to /api/application/v2/), as StudioData's DxCall. */
export type RecordCall = (method: string, path: string, body?: object) => Promise<{ status: number; data: any }>;

/** What a record layout hands the parts inside: its record, how deep it sits and whether a repeat is around. */
interface RecordScope { record: RecordRow; depth: number; repeat: boolean }
const RecordContext = createContext<RecordScope | undefined>(undefined);
/** The record of the nearest record layout around (undefined outside one). */
export function useRecord(): RecordRow | undefined { return useContext(RecordContext)?.record; }
/** Record layouts inside record layouts: at most this deep (src/record-source.ts MAX_RECORD_DEPTH). */
export const MAX_RECORD_DEPTH = 2;

/** A value at a property path of a record ("Customer.Name"); undefined when missing. */
export function recordValue(record: unknown, path: string): unknown {
  let value: unknown = record;
  for (const segment of path.replace(/^\./, '').split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, segment)) return undefined;
    value = (value as RecordRow)[segment];
  }
  return value;
}
/** A plain value (text or number; true/false as text) at a path, for what a part shows or a parameter passes; undefined
 *  for a missing value, a page or a list (never "[object Object]"). */
export function recordScalar(record: unknown, path: string): string | number | undefined {
  const value = recordValue(record, path);
  if (typeof value === 'string' || typeof value === 'number') return value;
  return typeof value === 'boolean' ? String(value) : undefined;
}
/** A value as text: date-times in the browser's format, nothing for a missing value or a page. */
function asText(value: unknown): string {
  if (value === undefined || value === null || typeof value === 'object') return '';
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) && !Number.isNaN(new Date(text).getTime()) ? new Date(text).toLocaleString() : text;
}
/** Text with "{@P .X}" from the case and "{.X}" from the record (the case outside a record layout). A missing value
 *  shows nothing, never the other one's value. */
export function recordText(text: string, record: RecordRow | undefined, caseValue: Lookup): string {
  return text.replace(/\{(@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found: string, marker: string | undefined, path: string) => {
    try { return asText(marker || !record ? caseValue(path) : recordValue(record, path)); } catch { return ''; }
  });
}

const REFERENCE = /^@([PR])\s+\.?([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)$/;
/** Parameters with "@P .X" (case) and "@R .X" (the record around) filled in; `missing` names what has no value yet
 *  (the layout waits instead of querying with an empty value), `problem` says why the text is not a JSON object. */
export function resolveRecordParameters(text: string, caseValue: Lookup, outer?: RecordRow): { params: Record<string, string | number | null>; missing: string[]; problem: string } {
  const params: Record<string, string | number | null> = {};
  const missing: string[] = [];
  let parsed: unknown;
  try { parsed = JSON.parse(text.trim() || '{}'); } catch { return { params, missing, problem: 'Data page parameters must be valid JSON.' }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { params, missing, problem: 'Data page parameters must be a JSON object.' };
  const put = (name: string, value: string | number | null) => Object.defineProperty(params, name, { value, enumerable: true, writable: true, configurable: true });
  for (const [name, value] of Object.entries(parsed as RecordRow)) {
    const match = typeof value === 'string' ? REFERENCE.exec(value.trim()) : null;
    if (!match) {
      put(name, typeof value === 'number' || typeof value === 'string' ? value : null);
      continue;
    }
    let found: unknown;
    try { found = match[1] === 'P' ? caseValue(match[2]) : recordValue(outer, match[2]); } catch { found = undefined; }
    if (found === undefined || found === null || found === '' || typeof found === 'object') missing.push(match[1] === 'P' ? `.${match[2]}` : `.${match[2]} (record)`);
    else put(name, typeof found === 'number' ? found : String(found));
  }
  return { params, missing, problem: '' };
}

export const fillWords = (words: string, args: ReadonlyArray<string | number> = []): string => words.replace(/\{(\d+)\}/g, (token: string, at: string) => (args[Number(at)] === undefined ? token : String(args[Number(at)])));
/** A failure in this runtime's own words, so the layout translates it when it shows it (its `t`: Pega's localization
 *  in a published template), like its other words; {0}, {1}… are filled after translating. The message is the English
 *  text. (StudioData has the same; each runtime file stands alone.) Review A7. */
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
/** A failed PCore data call in words people can read: Pega's own message when its answer carries one (the DX error's
 *  localizedValue, already in the user's language), else this runtime's words "{0}: HTTP {1}." (translated when shown),
 *  never the HTTP library's English (seen live on 26.1.1, 2026-12-05). (StudioData has the same.) */
export function pegaFailure(error: unknown, dataPage: string): Error {
  const failed = error as { words?: unknown; status?: unknown; response?: { status?: unknown; data?: { localizedValue?: unknown } } } | null;
  if (!failed || typeof failed !== 'object' || typeof failed.words === 'string') return error instanceof Error ? error : new Error(String(error));
  const pega = failed.response?.data?.localizedValue;
  if (typeof pega === 'string' && pega.trim()) return new Error(`${dataPage}: ${pega.trim()}`);
  const status = Number(failed.response?.status ?? failed.status);
  if (Number.isInteger(status) && status > 0) return new WordsError('{0}: HTTP {1}.', [dataPage, status]);
  return error instanceof Error ? error : new Error(String(error));
}
async function pegaData<T>(dataPage: string, call: () => Promise<T>): Promise<T> {
  try { return await call(); } catch (error: unknown) { throw pegaFailure(error, dataPage); }
}
/** What a failed load shows: the error's own words when it carries them (translated when shown), else its message (Pega's
 *  own, already localized) as it is, else the layout's words. */
export function recordFailure(error: unknown): Pick<Loaded, 'message' | 'words' | 'args'> {
  const carried = error as { words?: unknown; args?: unknown; message?: unknown } | null;
  if (carried && typeof carried.words === 'string') return { message: String(carried.message ?? carried.words), words: carried.words, args: Array.isArray(carried.args) ? carried.args.map(arg => (typeof arg === 'number' ? arg : String(arg))) : [] };
  if (error instanceof Error && error.message) return { message: error.message };
  return { words: 'The record could not be read.', args: [] };
}
// At most four record requests at a time (a repeat with record layouts or data parts inside asks once per row each).
/** A request that has not settled after this long gives up its place (and shows an error with Retry). */
export const REQUEST_TIMEOUT = 30000;
let running = 0;
const waiting: Array<() => void> = [];
function next() {
  while (running < 4 && waiting.length) waiting.shift()!();
}
/** Runs a request when fewer than four are running. One whose row is gone by its turn (`alive` false) never runs; one
 *  that does not settle within `timeout` frees its place and fails, so a lost answer cannot hold the queue. */
export function limited<T>(task: () => Promise<T>, alive: () => boolean = () => true, timeout: number = REQUEST_TIMEOUT): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    waiting.push(() => {
      if (!alive()) { reject(new WordsError('Not needed any more.')); return; }
      running += 1;
      let done = false;
      const free = () => {
        if (done) return;
        done = true;
        running -= 1;
        next();
      };
      const timer = setTimeout(() => { free(); reject(new WordsError('The data page did not answer in time.')); }, timeout);
      let started: Promise<T>;
      try { started = task(); } catch (error) { started = Promise.reject(error); }
      started.then(
        value => { clearTimeout(timer); free(); resolve(value); },
        (error: unknown) => { clearTimeout(timer); free(); reject(error); },
      );
    });
    next();
  });
}

const isRow = (value: unknown): value is RecordRow => !!value && typeof value === 'object' && !Array.isArray(value);
/** One record from a page data page's answer: { data: {…} }, { data: [{…}] } or the record itself (fields flat, as
 *  D_Recipe answers over DX on 26.1). Undefined when there is none. */
export function pageOf(answer: unknown): RecordRow | undefined {
  if (!isRow(answer)) return undefined;
  const { data } = answer as { data?: unknown };
  if (Array.isArray(data)) return data.find(isRow);
  if (isRow(data)) return data;
  return answer;
}
/** A record with a value of its own: a page holding only Pega's px/pz fields (a key that found nothing) is no record. */
const filled = (row: RecordRow | undefined): RecordRow[] => (row && Object.keys(row).some(key => !/^p[xz]/.test(key)) ? [row] : []);
const totalOf = (answer: any): number | undefined => (typeof answer?.totalCount === 'number' && Number.isFinite(answer.totalCount) ? answer.totalCount : undefined);
const rowsOf = (answer: any): RecordRow[] => (Array.isArray(answer?.data) ? (answer.data as unknown[]).filter(isRow) : []);

/** The last total Pega sent per list read (data page, parameters, page size), for answers PCore serves from its cache. */
const knownTotals = new Map<string, number>();
/** Inside Pega and the runner: PCore's data page API in the view's context (getPageDataAsync for a page,
 *  getDataAsync with paging and Pega's totalCount for a list, as the studio's data parts read lists). A Retry asks Pega
 *  again: getPageDataAsync with { invalidateCache: true }, markDataInstanceDirty before getDataAsync (Pega's catalog:
 *  pcore-rest-data-details.md and the refresh-and-update-data cookbook). */
export function pegaRecordLoader(getPConnect?: () => any): RecordLoader {
  return async (spec, params, options = {}) => {
    const pcore = (window as unknown as { PCore?: any }).PCore;
    if (!pcore?.getDataPageUtils) throw new WordsError('Records load inside Pega only.');
    let context = 'app/primary';
    try { context = String(getPConnect?.().getContextName?.() || context); } catch { context = 'app/primary'; }
    const utils = pcore.getDataPageUtils();
    if (spec.mode === 'single') {
      const page = await pegaData(spec.dataPage, () => (options.refresh ? utils.getPageDataAsync(spec.dataPage, context, params, { invalidateCache: true }) : utils.getPageDataAsync(spec.dataPage, context, params)));
      return { rows: filled(pageOf(page)) };
    }
    if (options.refresh) utils.markDataInstanceDirty?.(spec.dataPage, params);
    const answer: any = await pegaData(spec.dataPage, () => utils.getDataAsync(spec.dataPage, context, params, { pageNumber: 1, pageSize: spec.limit }, null, { additionalApiParams: { includeTotalCount: true } }));
    if (!Array.isArray(answer?.data)) throw new WordsError('{0} did not return a list.', [spec.dataPage]);
    // PCore answers a list it already holds from its cache as { data } only, without totalCount (seen live on 26.1.1,
    // 2026-12-03: the second view of a step in the same portal session lost "Showing N of M"). Keep the total of the
    // last full answer for the same data page, parameters and page size, and use it while the rows come from the cache.
    const key = JSON.stringify([spec.dataPage, params, spec.limit]);
    const total = totalOf(answer);
    if (total !== undefined) knownTotals.set(key, total);
    return { rows: rowsOf(answer), total: total ?? knownTotals.get(key) };
  };
}
/** The case's values inside Pega: the view's PConnect (caseInfo for the case's own key, ID and status). */
export function pegaCaseValue(getPConnect?: () => any): Lookup {
  const info: Record<string, string> = { pzInsKey: 'ID', pyID: 'businessID', pyStatusWork: 'status', pyLabel: 'name' };
  return path => {
    let value: unknown;
    try { value = getPConnect?.().getValue(`.${path}`); } catch { value = undefined; }
    if ((value === undefined || value === null || value === '') && info[path]) {
      try { value = getPConnect?.().getValue(`caseInfo.${info[path]}`); } catch { value = undefined; }
    }
    return value;
  };
}
/** An exported app: DX API v2, GET data_views/{page} with dataViewParameters for a page, POST with paging for a list
 *  (the DX API keeps no data page cache in the browser: a Retry simply asks again). */
export function dxRecordLoader(call: RecordCall): RecordLoader {
  return async (spec, params) => {
    const page = encodeURIComponent(spec.dataPage);
    const answer = spec.mode === 'single'
      ? await call('GET', `data_views/${page}?dataViewParameters=${encodeURIComponent(JSON.stringify(params))}`)
      : await call('POST', `data_views/${page}`, { dataViewParameters: params, includeTotalCount: true, paging: { pageNumber: 1, pageSize: spec.limit } });
    if (answer.status === 404 && spec.mode === 'single') return { rows: [] };
    if (answer.status < 200 || answer.status >= 300) throw new WordsError('{0}: HTTP {1}. Check the sign-in and access to the data page.', [spec.dataPage, answer.status]);
    if (spec.mode === 'single') return { rows: filled(pageOf(answer.data)) };
    return { rows: rowsOf(answer.data), total: totalOf(answer.data) };
  };
}

/** A row's identity: its key (pyGUID, pzInsKey, pyID) when the data page has one, else its content; repeats numbered. */
function keyedRows(rows: readonly RecordRow[]): Array<{ row: RecordRow; key: string }> {
  const seen = new Map<string, number>();
  return rows.map(row => {
    const base = asText(row.pyGUID) || asText(row.pzInsKey) || asText(row.pyID) || JSON.stringify(row);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { row, key: count > 1 ? `${base}#${count}` : base };
  });
}
const fillIn = (text: string, ...values: unknown[]) => text.replace(/\{(\d)\}/g, (_found: string, index: string) => String(values[Number(index)] ?? ''));
const same = (text: string) => text;

/** The record(s) with the layout's content: once in its context (single), or a list item per row (repeat). Only the
 *  outermost record layout announces (`announce`): 25 rows would otherwise read out 25 statuses. */
function RecordRows({ spec, rows, total, scope, announce, t, children }: { spec: RecordSpec; rows: RecordRow[]; total?: number; scope: Omit<RecordScope, 'record'>; announce: boolean; t: (text: string) => string; children: (record: RecordRow) => ReactNode }) {
  if (spec.mode === 'single') return <RecordContext.Provider value={{ ...scope, record: rows[0] }}>{children(rows[0])}</RecordContext.Provider>;
  const more = total !== undefined && total > rows.length;
  return <>
    <div className='studio-record-list' role='list' aria-label={t(spec.label)}>
      {keyedRows(rows).map(({ row, key }) => <div className='studio-record-item' role='listitem' key={key}><RecordContext.Provider value={{ ...scope, record: row }}>{children(row)}</RecordContext.Provider></div>)}
    </div>
    {more && <p className='studio-record-more' role={announce ? 'status' : undefined}>{fillIn(t('Showing {0} of {1}'), rows.length, total)}</p>}
  </>;
}

interface Loaded { key: string; status: 'loading' | 'ready' | 'error'; rows: RecordRow[]; total?: number; message?: string; words?: string; args?: Array<string | number> }

/** Why a record layout cannot draw where it is ('' when it can): deeper than MAX_RECORD_DEPTH, or a repeat inside a
 *  repeat (rows × rows queries). The studio's Checks say so too; this holds when they are switched off. */
function misplacedWhy(spec: RecordSpec, scope: RecordScope | undefined): string {
  if ((scope?.depth ?? 0) + 1 > MAX_RECORD_DEPTH) return 'Record layouts nest at most two deep: this one is not shown.';
  if (spec.mode === 'repeat' && scope?.repeat) return 'A layout repeating per row cannot sit inside another one: this one is not shown.';
  return '';
}

/** The record(s), drawn with the layout's content: `children(record)` once (single) or per row (repeat). Without a
 *  loader (the studio, a preview without Pega) the sample shows, twice for a repeat.
 *  Plain elements with the studio's own classes, as the studio's other runtime parts use: Cosmos is not available in
 *  every runtime this file ships to (exported apps). States follow Pega's state matrix: one wrapper keeps the place
 *  (aria-busy while loading or refreshing), a refresh keeps the current rows visible, Retry leaves focus on the wrapper. */
/** A change made in another session reaches the page only as Pega's server notice that the data page changed (matcher
 *  DATAPAGE_UPDATED over its messaging service): listen through the documented DataPageUtils.subscribeToDataPageUpdates
 *  (catalog references/pcore-rest-data-details.md; cookbook data-page-subscription-cleanup.md: the same id, page and
 *  parameters to unsubscribe). Only inside Pega and the runner (PCore); an exported app has no messaging service.
 *  page '' = nothing to listen to. Several notices in a row call onPush once. */
function useDataPagePush(page: string, params: Record<string, unknown>, onPush: () => void): void {
  const latest = useRef(onPush);
  latest.current = onPush;
  const shape = JSON.stringify(params);
  useEffect(() => {
    const utils = (window as unknown as { PCore?: any }).PCore?.getDataPageUtils?.();
    if (!page || !utils?.subscribeToDataPageUpdates) return undefined;
    const parameters = JSON.parse(shape) as Record<string, unknown>;
    const id = `studio-record-push-${Math.random().toString(36).slice(2)}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => latest.current(), 400); };
    let subscribed = false;
    try { subscribed = utils.subscribeToDataPageUpdates(id, later, page, parameters) === true; } catch { /* no messaging service: reads on its other triggers */ }
    return () => { clearTimeout(timer); if (subscribed) { try { utils.unsubscribeToDataPageUpdates?.(id, page, parameters); } catch { /* gone */ } } };
  }, [page, shape]);
}

export function StudioRecord({ spec, load, caseValue, t = same, children }: { spec: RecordSpec; load?: RecordLoader; caseValue: Lookup; t?: (text: string) => string; children: (record: RecordRow) => ReactNode }) {
  const scope = useContext(RecordContext);
  const inner = { depth: (scope?.depth ?? 0) + 1, repeat: spec.mode === 'repeat' || !!scope?.repeat };
  const announce = inner.depth === 1;
  const misplaced = misplacedWhy(spec, scope);
  const [tick, setTick] = useState(0);
  const retried = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const resolved = resolveRecordParameters(spec.parameters, caseValue, scope?.record);
  const live = !!load && !!spec.dataPage;
  const ready = live && !misplaced && !resolved.problem && !resolved.missing.length;
  // `ready` is part of the key: a loader that arrives after the first render (Pega's PConnect) starts the load.
  const key = JSON.stringify([ready, spec.dataPage, spec.mode, spec.limit, resolved.params, tick]);
  const [loaded, setLoaded] = useState<Loaded>({ key: '', status: 'loading', rows: [] });
  useEffect(() => {
    if (!ready || !load) return undefined;
    // A late answer for older parameters is ignored (PCore's data calls cannot be cancelled); a row gone before its
    // turn in the queue never asks.
    let active = true;
    const refresh = retried.current;
    retried.current = false;
    limited(() => load(spec, resolved.params, { refresh }), () => active).then(
      answer => { if (active) setLoaded({ key, status: 'ready', rows: answer.rows.slice(0, spec.mode === 'single' ? 1 : spec.limit), total: answer.total }); },
      (error: unknown) => { if (active) setLoaded({ key, status: 'error', rows: [], ...recordFailure(error) }); },
    );
    return () => { active = false; };
    // `key` captures the loader's inputs; loaders are recreated every render.
  }, [key]);
  // A change made elsewhere: read again as Retry does (a page bypasses Pega's cache).
  useDataPagePush(ready ? spec.dataPage : '', resolved.params, () => { retried.current = true; setTick(value => value + 1); });
  const status = announce ? 'status' : undefined;
  const alert = announce ? 'alert' : undefined;
  const wrap = (content: ReactNode, busy = false) => <div ref={box} className='studio-record' tabIndex={-1} aria-busy={busy ? 'true' : undefined}>{content}</div>;
  const drawRows = (list: RecordRow[], total?: number) => <RecordRows spec={spec} rows={list} total={total} scope={inner} announce={announce} t={t}>{children}</RecordRows>;
  const loading = <div className='studio-record-state studio-record-busy' role={status}>{t('Loading…')}</div>;
  if (misplaced) return wrap(<p className='studio-record-state' role={alert}>{t(misplaced)}</p>);
  if (!live) return wrap(drawRows(spec.mode === 'repeat' ? [spec.sample, spec.sample] : [spec.sample]));
  if (resolved.problem) return wrap(<p className='studio-record-state' role={alert}>{t(resolved.problem)}</p>);
  if (resolved.missing.length) return wrap(<p className='studio-record-state studio-record-busy' role={status}>{fillIn(t('Waiting for {0}.'), resolved.missing.join(', '))}</p>);
  if (loaded.key !== key) {
    // Refreshing (new parameters): the rows shown so far stay, marked busy, until the new ones arrive.
    if (loaded.status === 'ready' && loaded.rows.length) return wrap(drawRows(loaded.rows, loaded.total), true);
    return wrap(loading, true);
  }
  if (loaded.status === 'loading') return wrap(loading, true);
  if (loaded.status === 'error') {
    return wrap(<div className='studio-record-state' role={alert}>
      <p>{loaded.words !== undefined ? fillWords(t(loaded.words), loaded.args) : t(loaded.message ?? 'The record could not be read.')}</p>
      <button type='button' className='studio-record-retry' onClick={() => { retried.current = true; setTick(tick + 1); box.current?.focus(); }}>{t('Retry')}</button>
    </div>);
  }
  if (!loaded.rows.length) return wrap(<p className='studio-record-state' role={status}>{t(spec.mode === 'repeat' ? 'No rows' : 'No record')}</p>);
  return wrap(drawRows(loaded.rows, loaded.total));
}

/** The runtime's CSS (class names only: no inline styles under Pega's strict content security policy). */
export const STUDIO_RECORD_CSS = `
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
