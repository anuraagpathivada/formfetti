// The parts a published template draws live inside Pega, drawn the same way in the runner with the runner's own
// PConnect (R9–R11): case widgets (StudioCaseLive.tsx), data parts bound to a list data page (StudioData.tsx) and
// interactive controls (StudioInteractive.tsx). The runtimes are the template's own files, copied here by
// scripts/sync-runtime.mjs; how each kind is wired follows the studio's src/studio.ts (editableFormFiles: CaseLive for
// caseLiveKinds without a data page and a bound case preview, the data component for a part with a data page, and
// StudioInteractive for interactiveKinds).
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { CASE_LIVE_KINDS, CaseLive } from './StudioCaseLive';
import { INTERACTIVE_KINDS, StudioInteractive, liveNavigation } from './StudioInteractive';
import { StudioData, WordsError, bulkRun, firstLoad, listKeys, pegaAct, pegaWords, pegaCall, pegaData, pegaQuery, querySelect, resolveParameters, useDataRows, useReload, valueAt, withCaseInfo } from './StudioData';
import type { DataLoad, DataSpec } from './StudioData';
import { limited } from './StudioRecord';

/** What the studio sends for a data part bound to a list data page (src/constellation-preview.ts `data`). */
export interface LiveDataSpec { spec: DataSpec; dataPage: string; parameters: string }
type GetPConnect = () => any;

const DATA_PAGE = /^D_[A-Za-z0-9_]{1,100}$/;
const DATA_KINDS = new Set(['datatable', 'list', 'chart', 'stat', 'timeline', 'todo', 'kanban', 'calendar', 'carousel', 'tree', 'quicklinks', 'menubutton', 'accordion', 'selecteditems', 'articles', 'table', 'search', 'lightbox']);
const strings = (value: unknown) => Array.isArray(value) && value.length <= 50 && value.every(item => typeof item === 'string' && item.length <= 200);
/** A data part's settings as the studio sends them: a list data page, parameters as text, a plain spec. */
export function validLiveData(data: any): data is LiveDataSpec {
  const spec = data?.spec;
  return !!data && typeof data === 'object' && typeof data.dataPage === 'string' && DATA_PAGE.test(data.dataPage)
    && typeof data.parameters === 'string' && data.parameters.length <= 4000
    && !!spec && typeof spec === 'object' && DATA_KINDS.has(spec.kind) && typeof spec.title === 'string' && strings(spec.fields) && strings(spec.labels)
    && Number.isFinite(spec.limit) && tableLookOk(spec);
}
const TONE_OPS = new Set(['=', '>', '<', '>=', '<=']);
const TONES = new Set(['success', 'warn', 'urgent', 'pending', 'info']);
/** The table's look as data-source.ts tableLook builds it: booleans, and at most 50 cell colour rules of known shape. */
function tableLookOk(spec: any): boolean {
  if (spec.stickyHeader !== undefined && typeof spec.stickyHeader !== 'boolean') return false;
  if (spec.cellIcons !== undefined && typeof spec.cellIcons !== 'boolean') return false;
  if (spec.plainStatus !== undefined && typeof spec.plainStatus !== 'boolean') return false;
  if (spec.cellTones === undefined) return true;
  return Array.isArray(spec.cellTones) && spec.cellTones.length <= 50 && spec.cellTones.every((rule: any) => !!rule && typeof rule === 'object'
    && Number.isInteger(rule.index) && rule.index >= 0 && rule.index < 50 && TONE_OPS.has(rule.op) && TONES.has(rule.tone)
    && typeof rule.value === 'string' && rule.value.length <= 200 && (rule.op === '=' || Number.isFinite(Number(rule.value)) && rule.value.trim() !== '')
    && (rule.column === undefined || (typeof rule.column === 'string' && rule.column.length <= 200)));
}

const pcore = (): any => (window as unknown as { PCore?: any }).PCore;
/** The view's context (the data page loads in the case's context, as the template does with getPConnect). */
const contextOf = (getPConnect: GetPConnect): string => { try { return String(getPConnect().getContextName?.() || 'app/primary'); } catch { return 'app/primary'; } };
/** A case property for "@P .Property" parameters: the content, or caseInfo for pzInsKey, pyID… (as the template). */
export const caseLookup = (getPConnect: GetPConnect) => withCaseInfo(path => { try { return getPConnect().getValue(`.${path}`); } catch { return undefined; } }, key => { try { return getPConnect().getValue(`caseInfo.${key}`); } catch { return undefined; } });

/**
 * One page of a list data page, with Pega's totalCount: getDataAsync(page, context, parameters, { pageNumber, pageSize },
 * null, { additionalApiParams: { includeTotalCount: true } }) answers data, pageNumber, pageSize and totalCount (probe
 * 13, live 26.1.1: hasMoreResults was false with 2 of 5 rows, so paging goes by totalCount only; the option is in the
 * 25.1 typedefs too, @pega/pcore-pconnect-typedefs datapage/types.d.ts PageDataAsyncOptions).
 */
export async function loadDataPage(dataPage: string, context: string, params: Record<string, unknown>, pageNumber: number, pageSize: number): Promise<{ rows: unknown[]; total?: number }> {
  const response: any = await pegaData(dataPage, () => pcore().getDataPageUtils().getDataAsync(dataPage, context, params, { pageNumber, pageSize }, null, { additionalApiParams: { includeTotalCount: true } }));
  if (!Array.isArray(response?.data)) throw new WordsError('{0} did not return a list.', [dataPage]);
  const total = typeof response.totalCount === 'number' && Number.isFinite(response.totalCount) ? response.totalCount : undefined;
  return { rows: response.data as unknown[], ...(total !== undefined ? { total } : {}) };
}
/** Every record of a list data page up to `max`, page by page by totalCount (probe 13). Without a totalCount only the
 *  first page is read: a data page that ignores paging would return the same rows again on every page. */
export async function loadAllPages(dataPage: string, context: string, params: Record<string, unknown>, max = 500, pageSize = 100): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let page = 1; rows.length < max; page += 1) {
    const { rows: found, total } = await loadDataPage(dataPage, context, params, page, Math.min(pageSize, max));
    rows.push(...found);
    if (!found.length || total === undefined || rows.length >= total) break;
  }
  return rows.slice(0, max);
}

/** A data part bound to a data page, live on the open case (the template's data component, studio.ts / pega-data.ts):
 *  "@P .Property" parameters read the case and wait for a value; one page of the part's limit, with Pega's total. */
/** Pega's store changes (nothing when there is no PCore, e.g. in tests). */
const listen = (listener: () => void) => { try { return (window as any).PCore?.getStore?.()?.subscribe?.(listener) ?? (() => undefined); } catch { return () => undefined; } };
function LiveData({ data, getPConnect, onValue, record }: { data: LiveDataSpec; getPConnect: GetPConnect; onValue?: (property: string, value: unknown) => void; record?: Record<string, unknown> }) {
  let resolved: { params: Record<string, string | number | null>; missing: string[] } = { params: {}, missing: [] };
  let problem = '';
  // "@R .Property" reads the record of the record layout around (StudioRecord); outside one the part waits.
  try { resolved = resolveParameters(data.parameters, caseLookup(getPConnect), record ? path => valueAt(record, path) : undefined); } catch (error) { problem = error instanceof Error ? error.message : 'Invalid data page parameters.'; }
  const context = contextOf(getPConnect);
  // Selected items bound to a list: as many records as can be read, so the list's records are found among them.
  const limit = data.spec.kind === 'selecteditems' && data.spec.list ? 500 : Math.max(1, Math.min(500, Number(data.spec.limit) || 10));
  const load = problem || resolved.missing.length ? null : async (): Promise<DataLoad> => loadDataPage(data.dataPage, context, resolved.params, 1, limit);
  // Reloads after a bulk action and when Pega's own modals finish (local or bulk action, data object; plan A16).
  const [tick, reload] = useReload(data.dataPage, resolved.params, data.spec.reloadOnCase === true);
  // Drawn again on every store change (StudioTemplate subscribes), so "@P" parameters follow the case.
  // Inside a record layout every row's query waits its turn with the record layouts' (at most four at a time).
  // Another page, a filter or a search: one page of the data page, filtered by Pega (as the template does).
  const query = load && (data.spec.pageSize || data.spec.filters?.length || data.spec.kind === 'search') ? pegaQuery(data.dataPage, context, resolved.params, querySelect(data.spec)) : undefined;
  // "Rows only after a filter is filled": nothing is read until a filter box has a value (firstLoad).
  const state = useDataRows(firstLoad(data.spec, load, query), JSON.stringify([context, data.dataPage, resolved.params, tick]), [], record ? limited : undefined);
  const shown = problem ? { status: 'error' as const, rows: [], live: true, message: problem }
    : resolved.missing.length ? { status: 'loading' as const, rows: [], live: true, message: `Waiting for ${resolved.missing.map(path => '.' + path).join(', ')} on the case.` }
      : state;
  // Selected items bound to a list of references: the chips are the records in it; on a step form × takes one out
  // through the form's onValue, which writes the list with Pega's list actions (StudioTemplate writeReferenceList).
  const list = data.spec.kind === 'selecteditems' && data.spec.list && PATH.test(data.spec.list.property) && PATH.test(data.spec.list.keyField) ? data.spec.list : undefined;
  let chosen: string[] | undefined;
  try { chosen = list ? listKeys(getPConnect().getValue(`.${list.property}`), list.keyField) : undefined; } catch { chosen = undefined; }
  // Re-read when Pega's store changes (Pega's own multi-select for the same list may change it) and no × beside Pega's
  // own control for that list: Pega's form tree already holds the field (ContextTreeManager isFieldExists, as the
  // template's submit check asks), so removing stays with it.
  useSyncExternalStore(listen, () => { try { return list ? JSON.stringify(getPConnect().getValue(`.${list.property}`) ?? null) : ''; } catch { return ''; } });
  let pegaHolds = false;
  try { const pConnect = getPConnect() as any; pegaHolds = !!list && !!(window as any).PCore?.getContextTreeManager?.()?.isFieldExists?.(pConnect.getContextName(), `${pConnect.getPageReference()}.${list.property}`); } catch { pegaHolds = false; }
  const remove = list && chosen && onValue && !pegaHolds ? (key: string) => onValue(list.property, chosen!.filter(item => item !== key)) : undefined;
  // The part's own words in the user's language, as the published template says them (Pega's localization for the
  // view: getLocalizationService().getLocalizedText; English where Pega has no translation). Seen live 2026-12-05: the
  // runner showed "D_RecipeList did not return a list." untranslated where the portal translated it.
  return <StudioData spec={data.spec} state={shown} source={data.dataPage} t={pegaWords(getPConnect)} act={pegaAct(getPConnect)} run={data.spec.bulk ? bulkRun(pegaCall()) : undefined} reload={reload} query={query} chosen={chosen} remove={remove} />;
}
const PATH = /^[A-Za-z_][\w.]{0,120}$/;

const caseLive = new Set(CASE_LIVE_KINDS);
const interactive = new Set(INTERACTIVE_KINDS);
/** The node fields a live part needs (a subset of the preview's PreviewNode). */
export interface LiveNode { kind: string; text: string; detail: string; value: number; options?: Record<string, unknown>; data?: LiveDataSpec; caseProperty?: string }
/** Which runtime draws a node live, as the published template decides (studio.ts editableFormFiles), else ''. */
export function liveKindOf(node: LiveNode): 'data' | 'case' | 'interactive' | '' {
  if (node.data) return 'data';
  if (node.kind === 'casepreview') return node.caseProperty ? 'case' : '';
  // A progress bar or ring with "Stage progress of the case": the open case's stages (src/pega-bound-display.ts isStageProgress).
  if ((node.kind === 'progress' || node.kind === 'progressring') && node.options?.stageProgress === true) return 'case';
  if (caseLive.has(node.kind)) return 'case';
  // A breadcrumb or stepper bound to the case (or with targets) is live, as the template draws it (liveNavigationOf).
  return interactive.has(node.kind) || liveNavigation({ kind: node.kind, detail: node.detail, options: node.options ?? {} }) ? 'interactive' : '';
}
/** The node drawn live with the runner's PConnect, or null when the template draws it as designed. onValue: the step
 *  form's writer (a selected items part takes records out of its list through it). */
export function livePart(node: LiveNode, getPConnect: GetPConnect, onValue?: (property: string, value: unknown) => void, record?: Record<string, unknown>): ReactNode {
  const options = node.options ?? {};
  switch (liveKindOf(node)) {
    case 'data': return <LiveData data={node.data!} getPConnect={getPConnect} onValue={onValue} record={record} />;
    case 'case': return <CaseLive spec={{ kind: node.kind, text: node.text, detail: node.detail, value: node.value, options, ...(node.caseProperty ? { property: node.caseProperty } : {}) }} getPConnect={getPConnect} />;
    case 'interactive': return <StudioInteractive spec={{ kind: node.kind, text: node.text, detail: node.detail, options }} getPConnect={getPConnect} />;
    default: return null;
  }
}
