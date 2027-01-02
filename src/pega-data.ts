// Live data components for Pega: every data-bound node (table, list, chart, KPI, timeline, to-do) is
// 1. embedded in the editable FORM template, loading rows with PCore.getDataPageUtils().getDataAsync, and
// 2. published as a standalone PAGE/CASE Widget so it can be placed in any widget-capable view region.
// Both render with the shared runtime (src/runtime/StudioData.tsx, shipped as StudioData.tsx).
import { configuredExport } from './pega-configuration.ts';
import { actionKinds, dataSpec, isBindable, isTableKind, sampleRows, valueAt } from './data-source.ts';
import type { BindableKind } from './data-source.ts';
import { STUDIO_DATA_TSX } from './runtime/studio-data-source.ts';
import { literal, nodeHash, nonce, property } from './pega-components.ts';
import type { ComponentProperty, PublishComponent } from './pega-components.ts';
import type { Design, StudioNode, TemplateOptions } from './studio.ts';
import { PEGA_BACKGROUNDS, THEME_EDGE, generateReadable, keptColoursOf, readableEdge, readablePlan } from './readable-colours.ts';

const nodesOf = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(nodesOf)];
const pascal = (value: string, fallback: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || fallback;
const hex = (value: string | undefined, fallback: string) => /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value ?? '') ? value! : fallback;
const kindLabel: Record<BindableKind, string> = { datatable: 'Table', list: 'List', chart: 'Chart', stat: 'KPI', timeline: 'Timeline', todo: 'ToDo', kanban: 'Board', calendar: 'Calendar', carousel: 'Carousel', tree: 'Tree', quicklinks: 'Links', menubutton: 'Menu', accordion: 'Accordion', selecteditems: 'Selected', articles: 'Articles', table: 'SimpleTable', search: 'Search', lightbox: 'Lightbox' };

/** Data-bound nodes, i.e. the ones that render live rows in Pega. */
export const boundDataNodes = (design: Design) => nodesOf(design.root).filter(node => isBindable(node.kind) && node.source && node.source.dataPage);

export type DataProp = 'title' | 'dataPageName' | 'dataPageParameters' | 'fields' | 'labels' | 'limit' | 'aggregate' | 'chartType' | 'action' | 'actionField' | 'linkColumn';
export interface EmbeddedData {
  nodeId: string;
  componentName: string;
  sourceFile: string;
  files: Record<string, string>;
  properties: ComponentProperty[];
  propNames: Record<DataProp, string>;
}

/** App Studio settings and their defaults, from the node's data source (row action settings only where items can act). */
function settings(node: StudioNode): Record<DataProp, string | number> {
  const spec = dataSpec(node);
  const all: Record<DataProp, string | number> = {
    title: spec.title, dataPageName: node.source!.dataPage, dataPageParameters: node.source!.parameters,
    fields: spec.fields.join(', '), labels: spec.labels.join(', '), limit: spec.limit, aggregate: spec.aggregate, chartType: spec.chartType,
    action: spec.action ?? 'none', actionField: spec.actionField ?? '', linkColumn: spec.linkColumn ?? -1,
  };
  if (!actionKinds.has(node.kind)) { delete (all as Partial<typeof all>).action; delete (all as Partial<typeof all>).actionField; }
  if (!isTableKind(node.kind)) delete (all as Partial<typeof all>).linkColumn;
  return all;
}
const labels: Record<DataProp, string> = {
  title: 'Title', dataPageName: 'List data page name (D_...)', dataPageParameters: 'Data page parameters (JSON object; "@P .Property" reads the case)',
  fields: 'Properties, comma separated (in order)', labels: 'Column headings, comma separated (tables)', limit: 'Maximum rows',
  aggregate: 'KPI value: count, sum, average or first', chartType: 'Chart type: bar, line, area, pie or donut',
  action: 'Clicking an item: none, open (its case), link (its https address) action (the case action set in the design, on its case) or assignment (a worklist row\'s assignment)', actionField: 'Property with the case key/ID, the address or the assignment key (empty: pzInsKey)',
  linkColumn: 'Tables: column number that opens the row (0 = first)',
};
const formats: Record<DataProp, string> = { title: 'TEXT', dataPageName: 'TEXT', dataPageParameters: 'TEXT', fields: 'TEXT', labels: 'TEXT', limit: 'NUMBER', aggregate: 'TEXT', chartType: 'TEXT', action: 'TEXT', actionField: 'TEXT', linkColumn: 'NUMBER' };

/** Styled wrapper: runtime CSS (from StudioData) themed with the studio colours via --sd-* variables. */
/** followPage ("Follow the app's Pega theme"): text, muted text, borders and soft fills take the colour of the Pega page
 *  around the part (currentColor) and its background stays the page's, so it reads in the portal's light and dark mode
 *  like the template's fields do (followThemeField). Seen live 2026-12-07 on 26.1.1 in dark mode: the design's fixed
 *  dark text and light header drew a data widget in the Utilities pane almost unreadable. */
/** Search and filter boxes get an edge that reaches 3:1 against what they sit on (Readable by default, point 3):
 *  `edgeOn` = the template's card (inside a form template) or Pega's page and card in both modes (a widget). */
function dataStyles(node: StudioNode, colors: Record<string, string>, design: Design, followPage = false, edgeOn: readonly (string | undefined)[] = PEGA_BACKGROUNDS): string {
  const radius = Math.max(0, Math.min(24, design.theme.radius || 10));
  const vars = followPage ? {
    '--sd-fg': 'currentColor', '--sd-muted': 'color-mix(in srgb, currentColor 68%, transparent)',
    '--sd-border': 'color-mix(in srgb, currentColor 20%, transparent)', '--sd-bg': 'transparent',
    '--sd-soft': 'color-mix(in srgb, currentColor 8%, transparent)', '--sd-primary': hex(colors.primary, '#4f46e5'), '--sd-radius': `${radius}px`,
    '--sd-edge': THEME_EDGE,
  } : {
    '--sd-fg': hex(node.color, hex(colors.foreground, '#18181b')), '--sd-muted': hex(colors['muted-foreground'], '#71717a'),
    '--sd-border': hex(node.borderColor, hex(colors.border, '#e4e4e7')), '--sd-bg': hex(node.background, hex(colors.card, '#ffffff')),
    '--sd-soft': hex(colors.muted, '#f4f4f5'), '--sd-primary': hex(colors.primary, '#4f46e5'), '--sd-radius': `${radius}px`,
    '--sd-edge': readableEdge(hex(node.borderColor, hex(colors.input, '#e4e4e7')), edgeOn),
  };
  return `import styled from 'styled-components';
import { STUDIO_DATA_CSS } from './StudioData';

export default styled.div\`
  min-width: 0;
  \${STUDIO_DATA_CSS}
  /* After the shared stylesheet: its own .sd defaults have the same specificity, so the part's colours come last
     (seen live 2026-12-07: published widgets drew the stylesheet's fallbacks, never the design's or the page's). */
  .sd { ${Object.entries(vars).map(([name, value]) => `${name}: ${value};`).join(' ')} }
\`;
`;
}

/** The React component that loads rows from the data page and renders them. */
function dataSource(componentName: string, node: StudioNode, embedded: boolean, styleModule: string): string {
  const spec = dataSpec(node);
  const sample = sampleRows(node.kind as BindableKind, node.source!, node.text, node.detail);
  const defaults = settings(node);
  return `import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
${embedded ? '' : "import { Card, CardContent, Configuration } from '@pega/cosmos-react-core';\nimport './create-nonce';"}
import StyledWrapper from ${literal(styleModule)};
import { StudioData, WordsError, bulkRun, failureOf, firstLoad, listKeys, pegaAct, pegaCall, pegaData, pegaQuery, querySelect, resolveParameters, useDataRows, useReload, valueAt, withCaseInfo } from './StudioData';
import type { DataQueue, DataSpec, DataState } from './StudioData';

interface Props {
  getPConnect: typeof GetPConnect;
  /** Inside a record layout: its record ("@R .X" parameters read it). */
  record?: Record<string, unknown>;
  /** Inside a record layout: the record layouts' request limit (StudioRecord's limited), shared with every row. */
  queue?: DataQueue;
  action?: string;
  actionField?: string;
  linkColumn?: number | string;
  title?: string;
  dataPageName?: string;
  dataPageParameters?: string;
  fields?: string;
  labels?: string;
  limit?: number | string;
  aggregate?: string;
  chartType?: string;
}
const list = (text: string) => text.split(',').map(item => item.trim()).filter(Boolean);
const AGGREGATES = ['count', 'sum', 'average', 'first'];
const ACTIONS = ['none', 'open', 'link', 'action', 'assignment'];
/** Design snapshot, shown only in authoring previews without a data page (never instead of a failed load). */
const DESIGN_SAMPLE: unknown[] = ${literal(sample)};
/** Set in the design: the case action a row opens, row selection and the bulk action on selected rows. */
const DESIGN_ROWS: Partial<Pick<DataSpec, 'actionName' | 'select' | 'bulk' | 'list' | 'pageSize' | 'filters' | 'caption' | 'reloadOnCase' | 'filterFirst' | 'group' | 'stickyHeader' | 'cellTones' | 'cellIcons' | 'plainStatus'>> = ${literal(rowExtras(spec))};

function ${componentName}({
  getPConnect, record, queue, title = ${literal(defaults.title)}, dataPageName = ${literal(defaults.dataPageName)},
  dataPageParameters = ${literal(defaults.dataPageParameters)}, fields = ${literal(defaults.fields)}, labels = ${literal(defaults.labels)},
  limit = ${literal(defaults.limit)}, aggregate = ${literal(defaults.aggregate)}, chartType = ${literal(defaults.chartType)},
  action = ${literal(defaults.action ?? 'none')}, actionField = ${literal(defaults.actionField ?? '')}, linkColumn = ${literal(defaults.linkColumn ?? -1)}
}: Props) {
  const context = getPConnect().getContextName();
  // Its own words, title and column names in the user's language (Pega's localization; English where Pega has none).
  const localization = (() => { try { return getPConnect().getLocalizationService() as { getLocalizedText?: (text: string) => string } | undefined; } catch { return undefined; } })();
  const t = (text: string): string => (localization?.getLocalizedText ? localization.getLocalizedText(text) || text : text);
  const spec: DataSpec = {
    kind: ${literal(spec.kind)}, title, caption: '', fields: list(fields), labels: list(labels),
    limit: Math.max(1, Math.min(500, Number(limit) || ${spec.limit})),
    aggregate: (AGGREGATES.includes(aggregate) ? aggregate : 'count') as DataSpec['aggregate'], chartType,
    action: (ACTIONS.includes(action) ? action : 'none') as DataSpec['action'], actionField: actionField.trim().replace(/^\\./, ''), linkColumn: Number(linkColumn),
    ...DESIGN_ROWS,
  };
  const name = dataPageName.trim();
  // "@P .Property" parameter values come from the case this component is on (re-read on every render).
  let resolved: { params: Record<string, string | number | null>; missing: string[] } = { params: {}, missing: [] };
  // A parameter problem in the part's own words (translated when shown, review A7).
  let problem: ReturnType<typeof failureOf> | undefined;
  // "@R .Property" values come from the record of the record layout around it (none outside one: the part waits).
  try { resolved = resolveParameters(dataPageParameters, withCaseInfo(path => getPConnect().getValue(\`.\${path}\`), key => getPConnect().getValue(\`caseInfo.\${key}\`)), record ? path => valueAt(record, path) : undefined); }
  catch (error: unknown) { problem = failureOf(error, 'Invalid data page parameters.'); }
  // After a bulk action the rows load again, so the table shows the cases' new state; so they do when Pega's own
  // modals finish (a local or bulk action, a data object; plan A16), the data page's cached instance marked stale first.
  // "Reload when the case moves on" (spec.reloadOnCase): also after a step is submitted or a case created on this page.
  const [tick, reload] = useReload(name, resolved.params, !!spec.reloadOnCase);
  const ready = !!name && !problem && !resolved.missing.length;
  // Installed PCore API: getDataAsync(dataPageName, context, parameters) resolves { data: [] }.
  const load = ready ? async () => {
    const response = await pegaData(name, () => PCore.getDataPageUtils().getDataAsync(name, context, resolved.params));
    if (!Array.isArray(response?.data)) throw new WordsError('{0} did not return a list.', [name]);
    return response.data as unknown[];
  } : null;
  // Another page, a filter or a search: one page of the data page, filtered by Pega.
  const query = ready && (spec.pageSize || spec.filters?.length || spec.kind === 'search') ? pegaQuery(name, context, resolved.params, querySelect(spec)) : undefined;
  // "Rows only after a filter is filled": nothing is read until a filter box has a value (firstLoad).
  const state = useDataRows(firstLoad(spec, load, query), JSON.stringify([context, name, resolved.params, tick]), DESIGN_SAMPLE, queue);
  let shown: DataState = state;
  if (problem) shown = { status: 'error', rows: [], live: true, ...problem };
  else if (name && resolved.missing.length) shown = { status: 'loading', rows: [], live: true, message: t('Waiting for {0} on the case.').replace('{0}', resolved.missing.map(path => \`.\${path}\`).join(', ')) };
  // Items open their case or link, run a case action, as the signed-in user (PCore inside Pega); a bulk action changes
  // each selected case through Pega's rest client.
  const act = pegaAct(getPConnect);
  const run = spec.bulk ? bulkRun(pegaCall()) : undefined;
  // Selected items bound to a list of the case: the chips are the records in it (read here; removing one is Pega's own
  // multi-select's job inside Pega, the template has no way to write the list).
  let chosen: string[] | undefined;
  try { chosen = spec.list ? listKeys(getPConnect().getValue(\`.\${spec.list.property}\`), spec.list.keyField) : undefined; } catch { chosen = undefined; }
  return ${embedded ? '<StyledWrapper><StudioData spec={spec} state={shown} source={name || undefined} t={t} act={act} run={run} reload={reload} query={query} chosen={chosen} /></StyledWrapper>'
    // On a landing page or Home a widget sits beside Pega's own widgets, which are Cosmos cards.
    : "<Card><CardContent><StyledWrapper><StudioData spec={spec} state={shown} source={name || undefined} t={t} act={act} run={run} reload={reload} query={query} chosen={chosen} /></StyledWrapper></CardContent></Card>"};
}
${embedded ? `export default ${componentName};` : configuredExport(componentName)}
`;
}

/** Role names for DATASOURCE column labels when a table has no headings. */
function roleLabel(node: StudioNode, index: number): string {
  return isTableKind(node.kind) ? `Column ${index + 1}` : ['Label', 'Value', 'Detail', 'Date'][index] ?? `Property ${index + 1}`;
}

/** A standalone data widget fed by Pega's DATASOURCE: Pega resolves the data page and maps each row to column1…N. */
function nativeDataWidget(componentName: string, node: StudioNode): string {
  const spec = dataSpec(node);
  // Pega maps each row to column1…N only, so the property an item opens rides along as one more column, and so does
  // the case key of a bulk action.
  const opens = actionField(node);
  const keyed = bulkKeyField(node);
  const extra = [...(opens ? [opens] : []), ...(keyed ? [keyed] : [])];
  const columns = [...spec.fields, ...extra].map((_, index) => columnName(index));
  const sample = sampleRows(node.kind as BindableKind, node.source!, node.text, node.detail)
    .map(row => Object.fromEntries([...spec.fields, ...extra].map((field, index) => [columns[index], valueAt(row, field)])));
  const rows = rowExtras(spec);
  // Filters name row properties; Pega's DATASOURCE renames them to column1…N, so a filter keeps only mapped properties.
  const filters = (rows.filters ?? []).flatMap(field => { const index = spec.fields.indexOf(field); return index >= 0 ? [columnName(index)] : []; });
  const extras = { ...rows, ...(rows.bulk && keyed ? { bulk: { ...rows.bulk, keyField: columnName(spec.fields.length + (opens ? 1 : 0)) } } : {}), ...(rows.filters ? { filters } : {}) };
  const defaults = settings(node);
  return `import { Card, CardContent, Configuration } from '@pega/cosmos-react-core';
import './create-nonce';
import StyledWrapper from './styles';
import { StudioData, bulkRun, pegaAct, pegaCall, useDataRows, useReload } from './StudioData';
import type { DataSpec } from './StudioData';

interface Props {
  getPConnect?: () => any;
  action?: string;
  actionField?: string;
  linkColumn?: number | string;
  title?: string;
  /** Pega resolves the data page chosen in App Studio and maps each row to the column properties. */
  datasource?: { source?: unknown[] };
  labels?: string;
  limit?: number | string;
  aggregate?: string;
  chartType?: string;
}
const list = (text: string) => text.split(',').map(item => item.trim()).filter(Boolean);
const AGGREGATES = ['count', 'sum', 'average', 'first'];
const COLUMNS: string[] = ${literal(columns)};
/** Design snapshot, shown only in authoring previews (no Pega to read from). */
const DESIGN_SAMPLE: unknown[] = ${literal(sample)};
/** The data page and row properties the design was bound to: read live until a data page is chosen in App Studio
 *  (a new placement starts with an empty data page setting, and Pega's picker is optional then). */
const DESIGN_PAGE = ${literal(node.source!.dataPage)};
const DESIGN_FIELDS: string[] = ${literal([...spec.fields, ...extra])};
/** The column holding what an item opens (case key or address); '' without a row action. */
const OPENS_COLUMN = ${literal(opens ? columnName(spec.fields.length) : '')};
/** Set in the design: the case action a row opens, row selection and the bulk action (its case key column). */
const DESIGN_ROWS: Partial<Pick<DataSpec, 'actionName' | 'select' | 'bulk' | 'list' | 'pageSize' | 'filters' | 'caption' | 'reloadOnCase' | 'filterFirst' | 'group' | 'stickyHeader' | 'cellTones' | 'cellIcons' | 'plainStatus'>> = ${literal(extras)};
const valueOf = (row: unknown, path: string): unknown => path.split('.').reduce<unknown>((value, part) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined), row);
async function designRows(): Promise<unknown[]> {
  const pega = (window as unknown as { PCore?: { getDataPageUtils: () => { getDataAsync: (page: string, context: string, params: object) => Promise<{ data?: unknown[] }> } } }).PCore;
  if (!pega) return DESIGN_SAMPLE;
  const result = await pega.getDataPageUtils().getDataAsync(DESIGN_PAGE, 'app/primary', {});
  return (result?.data ?? []).map(row => Object.fromEntries(DESIGN_FIELDS.map((field, index) => [COLUMNS[index], valueOf(row, field)])));
}
/** Pega fills the DATASOURCE rows when the view loads and never again while it stays open (seen live on 26.1.1,
 *  2026-12-07: a submit fired assignmentSubmission and the rows stayed the same). A reload reads the data page App
 *  Studio set again: its name and column properties come from the placement's own settings,
 *  getPConnect().getRawMetadata().config.datasource { source: "@DATASOURCE D_X.pxResults", fields: { column1: "@P .prop" } }
 *  (catalog references/pconnect-state-config.md getRawMetadata), the cached instance marked stale first
 *  (markDataInstanceDirty, as useReload does). Null when the settings cannot be read: the rows Pega gave stay. */
async function sourceRows(getPConnect?: () => any): Promise<unknown[] | null> {
  let setting: { source?: unknown; fields?: Record<string, unknown> } | undefined;
  try { setting = getPConnect?.()?.getRawMetadata?.()?.config?.datasource; } catch { setting = undefined; }
  const page = typeof setting?.source === 'string' ? setting.source.replace(/^@DATASOURCE\\s+/, '').replace(/\\.pxResults$/, '').trim() : '';
  const fields = Object.entries(setting?.fields ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && /^@P \\./.test(entry[1]));
  const pega = (window as unknown as { PCore?: any }).PCore;
  if (!page || !/^D_\\w+$/.test(page) || !fields.length || !pega) return null;
  let context = 'app/primary';
  try { context = getPConnect?.()?.getContextName?.() || context; } catch { /* the portal's own context */ }
  try { pega.getDataPageUtils().markDataInstanceDirty?.(page, {}); } catch { /* the next read decides */ }
  const result = await pega.getDataPageUtils().getDataAsync(page, context, {});
  return ((result?.data ?? []) as unknown[]).map(row => Object.fromEntries(fields.map(([column, ref]) => [column, valueOf(row, ref.replace(/^@P \\./, ''))])));
}

function ${componentName}({ getPConnect, title = ${literal(defaults.title)}, datasource, labels = ${literal(defaults.labels)}, limit = ${literal(defaults.limit)}, aggregate = ${literal(defaults.aggregate)}, chartType = ${literal(defaults.chartType)}, action = ${literal(defaults.action ?? 'none')}, actionField = ${literal(defaults.actionField ?? '')}, linkColumn = ${literal(defaults.linkColumn ?? -1)} }: Props) {
  const spec: DataSpec = {
    kind: ${literal(spec.kind)}, title, caption: '', fields: COLUMNS, labels: list(labels),
    limit: Math.max(1, Math.min(500, Number(limit) || ${spec.limit})),
    aggregate: (AGGREGATES.includes(aggregate) ? aggregate : 'count') as DataSpec['aggregate'], chartType,
    action: (['none', 'open', 'link', 'action', 'assignment'].includes(action) ? action : 'none') as DataSpec['action'], actionField: OPENS_COLUMN || actionField.trim().replace(/^\\./, ''), linkColumn: Number(linkColumn),
    ...DESIGN_ROWS,
  };
  const rows = Array.isArray(datasource?.source) ? datasource!.source! : null;
  // After a bulk action the design's data page is read again (Pega's own DATASOURCE refreshes with the view); so it is
  // when Pega's own modals finish (plan A16). Only the design's own read is marked stale: DATASOURCE rows are Pega's.
  const [tick, reload] = useReload(rows ? '' : DESIGN_PAGE, {}, !!spec.reloadOnCase);
  // Pega's rows on the first load; after a reload (a switch event, a bulk action, Refresh) the data page is read again.
  const state = useDataRows(rows ? async () => (tick > 0 ? (await sourceRows(getPConnect)) ?? rows : rows) : designRows, JSON.stringify([rows ?? DESIGN_PAGE, tick]), DESIGN_SAMPLE);
  // Its own words, title and column names in the user's language (Pega's localization; English where Pega has none).
  const localization = (() => { try { return getPConnect?.().getLocalizationService?.(); } catch { return undefined; } })();
  const t = (text: string): string => (localization?.getLocalizedText ? localization.getLocalizedText(text) || text : text);
  return <Card><CardContent><StyledWrapper><StudioData spec={spec} state={state} t={t} act={pegaAct(getPConnect)} run={spec.bulk ? bulkRun(pegaCall()) : undefined} reload={reload} /></StyledWrapper></CardContent></Card>;
}
${configuredExport(componentName)}
`;
}

/** Inline data components for the FORM template; settings are prefixed per node so several can coexist. */
export function exportEmbeddedData(design: Design, colors: Record<string, string>, _options: TemplateOptions): EmbeddedData[] {
  return boundDataNodes(design).map(node => {
    const suffix = nodeHash(node.id);
    const componentName = `EmbeddedData${suffix}`;
    const sourceFile = `${componentName}.tsx`;
    const styleName = `${componentName}Styles`;
    const defaults = settings(node);
    const propNames = Object.fromEntries((Object.keys(defaults) as DataProp[]).map(prop => [prop, `data${suffix}${prop[0].toUpperCase()}${prop.slice(1)}`])) as Record<DataProp, string>;
    const owner = node.text || node.name;
    return {
      nodeId: node.id, componentName, sourceFile, propNames,
      files: { [sourceFile]: dataSource(componentName, node, true, `./${styleName}`), [`${styleName}.ts`]: dataStyles(node, colors, design, _options.look === 'theme', [node.background || colors.card || '#ffffff']), 'StudioData.tsx': STUDIO_DATA_TSX },
      properties: (Object.keys(defaults) as DataProp[]).map(prop => property(propNames[prop], `${owner} — ${labels[prop].toLowerCase()}`, formats[prop], defaults[prop])),
    };
  });
}

export function dataComponentKey(options: TemplateOptions, node: StudioNode): string {
  return `${pascal(options.organization, 'Studio')}_${pascal(options.library, 'Forms')}_${pascal(options.name, 'Form')}${kindLabel[node.kind as BindableKind] ?? 'Data'}${nodeHash(node.id)}`;
}

/** A standalone PAGE/CASE Widget for one data-bound node (published next to the FORM, or on its own). */
/** A data page without parameters is chosen with Pega's own data page picker (DATASOURCE: data page + one property
 * picker per column, rows resolved by Pega), like Pega's widget starters; with parameters it keeps the name + JSON
 * settings (Pega's own gallery does the same, DATASOURCE has no parameter mapping). */
export function nativeDataSource(node: StudioNode): boolean {
  const text = node.source?.parameters.trim() ?? '';
  if (!text || text === '{}') return true;
  try { const parsed: unknown = JSON.parse(text); return !!parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !Object.keys(parsed).length; } catch { return false; }
}
/** The extra settings a DATASOURCE widget of this kind uses. */
function nativeSettings(node: StudioNode): DataProp[] {
  // Row action settings only when the design set an action: Pega maps rows to the columns chosen here, so what an item
  // opens must be one of them (added as an extra column at publish).
  const acting = !!actionField(node);
  return [...(isTableKind(node.kind) ? ['labels'] as DataProp[] : []), ...(isTableKind(node.kind) && acting ? ['linkColumn'] as DataProp[] : []), ...(node.kind === 'stat' ? ['aggregate'] as DataProp[] : ['limit'] as DataProp[]), ...(node.kind === 'chart' ? ['chartType'] as DataProp[] : []), ...(acting ? ['action'] as DataProp[] : [])];
}
/** Column names Pega's DATASOURCE maps each row to (one per role). */
const columnName = (index: number) => `column${index + 1}`;
/** The row property an item's action reads ('' when the kind has no row action or none is set). */
function actionField(node: StudioNode): string {
  const spec = dataSpec(node);
  if (!actionKinds.has(node.kind) || !spec.action) return '';
  return spec.actionField || (spec.action === 'open' || spec.action === 'action' || spec.action === 'assignment' ? 'pzInsKey' : '');
}
/** The row property with the case key a bulk action changes ('' without one). */
function bulkKeyField(node: StudioNode): string {
  const bulk = dataSpec(node).bulk;
  return bulk ? bulk.keyField || 'pzInsKey' : '';
}
/** The design's row extras the runtime spec carries as they are (not App Studio settings): the case action a row
 *  opens, row selection, the bulk action, rows per page and filter boxes. Empty for kinds without them. */
function rowExtras(spec: ReturnType<typeof dataSpec>): Partial<Pick<ReturnType<typeof dataSpec>, 'actionName' | 'select' | 'bulk' | 'list' | 'pageSize' | 'filters' | 'caption' | 'reloadOnCase' | 'filterFirst' | 'group' | 'stickyHeader' | 'cellTones' | 'cellIcons' | 'plainStatus'>> {
  return {
    ...(spec.actionName ? { actionName: spec.actionName } : {}), ...(spec.select ? { select: spec.select } : {}), ...(spec.bulk ? { bulk: spec.bulk } : {}), ...(spec.list ? { list: spec.list } : {}),
    ...(spec.pageSize ? { pageSize: spec.pageSize } : {}), ...(spec.filters?.length ? { filters: spec.filters } : {}), ...(spec.kind === 'search' && spec.caption ? { caption: spec.caption } : {}),
    ...(spec.reloadOnCase ? { reloadOnCase: true } : {}), ...(spec.filterFirst ? { filterFirst: true } : {}),
    ...(spec.group ? { group: spec.group } : {}),
    // The table's look (fixed headers, cell colours by column name, plain Status) travels with the widget too.
    ...(spec.stickyHeader ? { stickyHeader: true } : {}), ...(spec.cellTones?.length ? { cellTones: spec.cellTones } : {}), ...(spec.cellIcons ? { cellIcons: true } : {}), ...(spec.plainStatus ? { plainStatus: true } : {}),
  };
}

/** A data widget placed straight in a Pega view paints no background: published with the design's own colours, its
 *  text and edges are corrected for Pega's page and card in both modes (readable-colours.ts, context 'page'); without a
 *  wrapper to carry the mode it takes the page's colours instead (as under "Follow the app's Pega theme"). */
export function dataWidget(design: Design, colors: Record<string, string>, options: TemplateOptions, node: StudioNode, componentKey = dataComponentKey(options, node)): PublishComponent {
  if (options.look !== 'design') return dataWidgetWith(design, colors, options, node, componentKey);
  const files = generateReadable(colors, readablePlan(colors, { context: 'page', keep: keptColoursOf(design) }), palette => dataWidgetWith(design, palette, options, node, componentKey).files);
  return files ? { componentKey, files } : dataWidgetWith(design, colors, { ...options, look: 'theme' }, node, componentKey);
}
function dataWidgetWith(design: Design, colors: Record<string, string>, options: TemplateOptions, node: StudioNode, componentKey: string): PublishComponent {
  if (!isBindable(node.kind) || !node.source) throw new Error('Only data-bound components become live data widgets.');
  const [organization, library] = componentKey.split('_');
  const defaults = settings(node);
  const label = node.text || node.detail || node.name;
  const native = nativeDataSource(node);
  const spec = dataSpec(node);
  const config = {
    name: componentKey, componentKey, organization, library, version: '1.0.0', label,
    description: `${label} — live ${kindLabel[node.kind as BindableKind].toLowerCase()} from ${node.source.dataPage} (${design.name}, Formfetti)`,
    type: 'Widget', subtype: ['PAGE', 'CASE'], icon: 'icon.svg',
    properties: native ? [
      property('title', labels.title, 'TEXT', defaults.title),
      { name: 'datasource', label: 'Data page', format: 'DATASOURCE', required: true, defaultValue: `@DATASOURCE ${node.source.dataPage}.pxResults`,
        properties: [...spec.fields.map((field, index) => ({ name: columnName(index), label: spec.labels[index] || roleLabel(node, index), defaultValue: `@P .${field}` })),
          ...(actionField(node) ? [{ name: columnName(spec.fields.length), label: spec.action === 'link' ? 'Address an item opens' : spec.action === 'assignment' ? 'Assignment an item opens (its key)' : 'Case an item opens (key or ID)', defaultValue: `@P .${actionField(node)}` }] : []),
          ...(bulkKeyField(node) ? [{ name: columnName(spec.fields.length + (actionField(node) ? 1 : 0)), label: 'Case key the bulk action changes', defaultValue: `@P .${bulkKeyField(node)}` }] : [])] },
      // Only the settings this kind uses: headings for tables, the KPI value for KPIs, the chart type for charts.
      ...nativeSettings(node).map(prop => property(prop, labels[prop], formats[prop], defaults[prop])),
      property('visibility', 'Visibility', 'VISIBILITY'),
    ] : [...(Object.keys(defaults) as DataProp[]).map(prop => property(prop, labels[prop], formats[prop], defaults[prop])), property('visibility', 'Visibility', 'VISIBILITY')],
    defaultConfig: native ? { ...Object.fromEntries((['title', ...nativeSettings(node)] as DataProp[]).map(prop => [prop, defaults[prop]])), datasource: `@DATASOURCE ${node.source.dataPage}.pxResults` } : defaults,
  };
  return {
    componentKey,
    files: {
      'config.json': JSON.stringify(config, null, 2),
      'index.tsx': native ? nativeDataWidget(componentKey, node) : dataSource(componentKey, node, false, './styles'),
      'styles.ts': dataStyles(node, colors, design, options.look === 'theme'),
      'StudioData.tsx': STUDIO_DATA_TSX,
      'create-nonce.ts': nonce,
      'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
    },
  };
}
