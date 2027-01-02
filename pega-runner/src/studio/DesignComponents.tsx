// Shows the studio design's non-field components next to the live case: data components load their Pega data
// page through PCore (sample rows when not bound), other components render as static snapshots in sandboxed frames.
import { useEffect, useRef, useState } from 'react';
import { StudioData, STUDIO_DATA_CSS, WordsError, bulkRun, firstLoad, pegaAct, pegaWords, pegaCall, pegaData, pegaQuery, querySelect, resolveParameters, useDataRows, useReload, withCaseInfo } from './StudioData';
import type { StudioComponent } from './design';
import { SandboxComponent } from './SandboxComponent';
import { studioFontsCss } from './studio-fonts';

/** Reads a property of the case open in the runner ('' when no case is open yet). */
export function caseValue(path: string): unknown {
  const PCore = (window as any).PCore;
  if (!PCore) return undefined;
  // The data context of the active item under app/primary (each new case is a new item). Pega's documented calls
  // (catalog pcore-case-collaboration-details.md:17-18: getActiveContainerItemName(target), getDataContextName(name));
  // constellation-core's own getActiveContainerItemContext is exactly these two, so the context is the same.
  const utils = PCore.getContainerUtils?.();
  const item = utils?.getActiveContainerItemName?.('app/primary');
  const context = (item && utils?.getDataContextName?.(item)) || 'app/primary_1';
  // getStoreValue(prop, 'caseInfo.content', context): catalog pcore-store-context-state.md:30-44.
  // pzInsKey, pyID, status… live beside the content in caseInfo (DX API v2).
  return withCaseInfo(item => PCore.getStoreValue?.(`.${item}`, 'caseInfo.content', context), key => PCore.getStoreValue?.(`.${key}`, 'caseInfo', context))(path);
}
/** Re-renders when the case data in the Pega store changes, so "@P" parameters follow edits and new assignments. */
function useCaseChanges(pegaReady: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!pegaReady) return undefined;
    const store = (window as any).PCore?.getStore?.();
    return store?.subscribe ? store.subscribe(() => setTick(tick => (tick + 1) % 1_000_000)) : undefined;
  }, [pegaReady]);
}

function LiveData({ item, pegaReady }: { item: StudioComponent; pegaReady: boolean }) {
  const data = item.data!;
  useCaseChanges(pegaReady && data.parameters.includes('@P'));
  let resolved: { params: Record<string, string | number | null>; missing: string[] } = { params: {}, missing: [] };
  let problem = '';
  try { resolved = resolveParameters(data.parameters, caseValue); } catch (error) { problem = error instanceof Error ? error.message : 'Invalid data page parameters.'; }
  const load = pegaReady && data.dataPage && !problem && !resolved.missing.length ? async () => {
    // Installed PCore API: getDataAsync(dataPageName, context, parameters) resolves { data: [] }.
    const response: any = await pegaData(data.dataPage, () => (window as any).PCore.getDataPageUtils().getDataAsync(data.dataPage, 'app/primary', resolved.params));
    if (!Array.isArray(response?.data)) throw new WordsError('{0} did not return a list.', [data.dataPage]);
    return response.data as unknown[];
  } : null;
  // A bulk action reloads the rows, so the table shows the cases' new state; so do Pega's own modals (plan A16).
  const [tick, reload] = useReload(data.dataPage, resolved.params, data.spec.reloadOnCase === true);
  // Another page, a filter or a search: one page of the data page, filtered by Pega.
  const query = load && (data.spec.pageSize || data.spec.filters?.length || data.spec.kind === 'search') ? pegaQuery(data.dataPage, 'app/primary', resolved.params, querySelect(data.spec)) : undefined;
  // "Rows only after a filter is filled": nothing is read until a filter box has a value (firstLoad).
  const state = useDataRows(firstLoad(data.spec, load, query), JSON.stringify([pegaReady, data.dataPage, resolved.params, tick]), data.sample);
  const shown = !data.dataPage ? state
    : problem ? { status: 'error' as const, rows: [], live: true, message: problem }
    : !pegaReady ? { status: 'loading' as const, rows: [], live: true }
    : resolved.missing.length ? { status: 'loading' as const, rows: [], live: true, message: `Waiting for ${resolved.missing.map(path => '.' + path).join(', ')} on the case.` }
    : state;
  // Selected rows' cases change through Pega's rest client as the signed-in user (only once Pega is ready).
  return <StudioData spec={data.spec} state={shown} source={data.dataPage || undefined} t={pegaWords()} act={pegaAct()} run={pegaReady && data.dataPage && data.spec.bulk ? bulkRun(pegaCall()) : undefined} reload={reload} query={query} />;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
/** `{.Property}` in a part drawn from its studio markup (a snapshot) shows the case's value, escaped (R12), as designed
 *  text does everywhere else; an unknown or empty property shows nothing. */
export const htmlWithCaseValues = (html: string, lookup: (property: string) => unknown, caseLookup: (property: string) => unknown = lookup): string =>
  html.replace(/\{(@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found, marker: string | undefined, property: string) => {
    let value: unknown;
    // "{@P .Property}" is always the case's (inside a record layout `lookup` reads the record).
    try { value = (marker ? caseLookup : lookup)(property); } catch { value = undefined; }
    return value === undefined || value === null || typeof value === 'object' ? '' : escapeHtml(String(value));
  });
/** A snapshot beside the case: its `{.Property}` placeholders follow the open case. */
function CaseSnapshot({ item, css, theme, pegaReady }: { item: StudioComponent; css: string; theme: string; pegaReady: boolean }) {
  const html = item.html ?? '';
  useCaseChanges(pegaReady && html.includes('{.'));
  return <SnapshotFrame html={pegaReady ? htmlWithCaseValues(html, caseValue) : html} title={item.title} css={css} theme={theme} />;
}

/** Static snapshot styled with the studio CSS and the studio's fonts served by the runner (studio-fonts.ts). No scripts run; same-origin only so the frame can be sized (and follows content size changes). */
export function SnapshotFrame({ html, title, css, theme }: { html: string; title: string; css: string; theme: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${studioFontsCss()}</style><style>${css}</style><style>${theme}html,body{margin:0;background:transparent}body{padding:2px}</style></head><body class="sc-scope"><div class="rich-node">${html}</div></body></html>`;
  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    let observer: ResizeObserver | undefined;
    const measure = () => { const body = element.contentDocument?.body; if (body) setHeight(Math.min(2000, body.scrollHeight + 4)); };
    const onLoad = () => {
      measure();
      observer?.disconnect();
      const body = element.contentDocument?.body;
      if (body && typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(measure); observer.observe(body); }
    };
    element.addEventListener('load', onLoad);
    return () => { element.removeEventListener('load', onLoad); observer?.disconnect(); };
  }, [doc]);
  return <iframe ref={frame} title={`${title} (design snapshot)`} sandbox='allow-same-origin' srcDoc={doc} style={{ width: '100%', height, border: 0, display: 'block' }} />;
}

export default function DesignComponents({ components, css, theme, pegaReady }: { components: StudioComponent[]; css: string; theme: string; pegaReady: boolean }) {
  if (!components.length) return null;
  const live = components.filter(item => item.data?.dataPage).length;
  return <section className='sr-components' aria-label='Design components'>
    <style>{STUDIO_DATA_CSS}</style>
    <header><h2>Design components</h2><span>{live ? `${live} live from Pega data pages · ` : ''}{components.length - live} from the design</span></header>
    <div className='sr-components-grid'>
      {components.map(item => <article key={item.id} className={`sr-component sr-component-${item.kind}`}>
        {item.data ? <LiveData item={item} pegaReady={pegaReady} /> : item.react ? <SandboxComponent spec={item.react} read={caseValue} /> : item.html && css ? <CaseSnapshot item={item} css={css} theme={theme} pegaReady={pegaReady} /> : <p className='sr-hint'>{item.title}: open Run in Pega from the studio to show this component.</p>}
      </article>)}
    </div>
  </section>;
}
