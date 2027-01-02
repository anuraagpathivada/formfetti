// Runs the exported app's live-case code (runtime/StudioCase.tsx, bundled with esbuild) on a case summary: which lines
// it shows for the open case (known issue 2026-12-20: a summary of only property lines filled up with case facts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function runtime(): Promise<{ liveNode: (node: Record<string, unknown>, live: Record<string, unknown>) => { node: { detail: string } } | null }> {
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const built = await esbuild.build({
    entryPoints: [path.join(root, 'src/runtime/StudioCase.tsx')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent',
    nodePaths: [path.join(root, 'node_modules')], external: ['react', 'react-dom'],
    // In the exported app rich.ts sits beside StudioCase.tsx; here it is the studio's own.
    plugins: [{ name: 'beside', setup(build: any) { build.onResolve({ filter: /^\.\/(rich|studio)$/ }, (args: { path: string }) => ({ path: path.join(root, 'src', args.path.slice(2) + '.ts') })); } }],
  });
  esbuild.stop();
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', built.outputFiles![0].text)(module, module.exports, require);
  return module.exports;
}

const info = { name: 'Claim', ID: 'ORG-WORK M-1', businessID: 'M-1', status: 'Open', urgency: 10, stageLabel: 'Report', createTime: '2026-12-20T10:00:00.000Z', createdBy: 'operator.id', lastUpdateTime: '2026-12-20T11:00:00.000Z', content: { Vehicle: 'Car', Policy: 'P-9' } };

test('case summary: only property lines show only those lines; facts are added only when the design names them or uses samples', async () => {
  const { liveNode } = await runtime();
  const shown = (detail: string) => liveNode({ kind: 'casesummary', text: 'x', detail }, { info })!.node.detail.split('\n');
  // Every line names a property: no "Stage", "Created", "Created by", "Updated" added.
  assert.deepEqual(shown('Vehicle | .Vehicle\nPolicy | .Policy'), ['Vehicle | Car', 'Policy | P-9']);
  // Only property lines, all empty on the case: "—", never the sample lines or nothing at all.
  assert.deepEqual(shown('Make | .Make'), ['Make | —']);
  // Facts named by the design: exactly those, after the property lines (unchanged).
  assert.deepEqual(shown('Vehicle | .Vehicle\nStage | x'), ['Vehicle | Car', 'Stage | Report']);
  // Sample lines (the default): the facts fill up to six lines, as before.
  const filled = shown('Customer | Alex Morgan\nVehicle | .Vehicle');
  assert.ok(filled.includes('Vehicle | Car'));
  assert.ok(filled.some(line => line.startsWith('Created by | ')), 'the default summary keeps its case facts');
  // No lines at all: the facts as before.
  assert.ok(shown('').some(line => line.startsWith('Stage | Report')));
});

test('case summary: "Created by" is the creator\'s name from the history, never the operator ID (live 2026-12-23)', async () => {
  const { liveNode } = await runtime();
  const by = (live: Record<string, unknown>) => liveNode({ kind: 'casesummary', text: 'x', detail: 'Created by | x' }, { info, ...live })!.node.detail;
  assert.equal(by({ createdByName: 'Sam Lee' }), 'Created by | Sam Lee');
  assert.equal(by({}), 'Created by | —');
  assert.doesNotMatch(by({}), /operator\.id/);
});

test('exported app: the creator is the performer of the history\'s "Item created" row', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  const flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const pega = exportFlowApp(updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), { s: screen })['src/pega.ts'];
  const source = /export function creatorOf[\s\S]*?\n\}/.exec(pega)?.[0] ?? '';
  const creatorOf = new Function(`${source.replace(/^export /, '').replace(/\(history: readonly any\[\]\): string/, '(history)')}; return creatorOf;`)() as (rows: unknown[]) => string;
  const row = (message: string, who: string, memo = '') => ({ pyMessageKey: message, pyMemo: memo, pyPerformer: who });
  assert.equal(creatorOf([row('Status changed to Pending-Review', 'Jo'), row('Item created', 'Sam Lee')]), 'Sam Lee');
  // Only the exact "Item created" line: another line that starts the same does not count.
  assert.equal(creatorOf([row('Item created by import job', 'Batch')]), '');
  assert.equal(creatorOf([row('', 'Ann', 'Item created.')]), 'Ann');
  assert.equal(creatorOf([row('Item created', 'null')]), '');
  assert.equal(creatorOf([]), '');
});

test('case summary: the status and urgency pills stay on one line in a narrow pane (live 2026-12-23)', async () => {
  const source = (await import('node:fs')).readFileSync(new URL('./rich.ts', import.meta.url), 'utf8');
  const summary = source.slice(source.indexOf("case 'casesummary'"), source.indexOf("case 'stages'"));
  assert.match(summary, /whitespace-nowrap rounded-full px-2\.5 py-0\.5 text-xs font-semibold \$\{statusTone/);
  assert.match(summary, /class="flex flex-wrap items-center gap-2"/);
});

async function dataRuntime(): Promise<Record<string, any>> {
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const built = await esbuild.build({ entryPoints: [path.join(root, 'src/runtime/StudioData.tsx')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', nodePaths: [path.join(root, 'node_modules')], external: ['react', 'react-dom'] });
  esbuild.stop();
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', built.outputFiles![0].text)(module, module.exports, require);
  return module.exports;
}

test('dashboards: a row without a label counts as "Not set"; column labels wrap to two lines (live 2026-12-23)', async () => {
  const { chartPointsOf } = await dataRuntime();
  const points = chartPointsOf([{ ClaimType: 'Theft', Loss: 5 }, { ClaimType: '', Loss: 2 }, { Loss: 1 }], { fields: ['ClaimType', 'Loss'], group: 'sum' });
  assert.deepEqual(points.map((point: { label: string }) => point.label).sort(), ['Not set', 'Theft']);
  const source = (await import('node:fs')).readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8');
  assert.equal(source.split("className='sd-bar-label sd-col-label'").length - 1, 2, 'both column charts');
  // Every label takes the same two-line box, so one- and two-line labels leave the bars on one baseline.
  assert.match(source, /\.sd-col-label\{white-space:normal;overflow-wrap:break-word;[^}]*-webkit-line-clamp:2;flex:none;height:2\.5em;align-self:stretch\}/);
});

test('data parts: loading draws a shape, never the data page name; live data has no source chip, sample data says "Sample"', async () => {
  const runtime = await dataRuntime();
  const { renderToStaticMarkup } = require('react-dom/server') as typeof import('react-dom/server');
  const { createElement } = require('react') as typeof import('react');
  const draw = (kind: string, state: Record<string, unknown>) => renderToStaticMarkup(createElement(runtime.StudioData, { spec: { kind, title: 'Claims by status', fields: ['Status', 'Count'], labels: ['Status', 'Count'], chartType: 'column' }, state: { rows: [], ...state }, source: 'D_MotorClaimList' }));
  for (const kind of ['chart', 'stat', 'datatable']) {
    const html = draw(kind, { status: 'loading', live: true });
    assert.doesNotMatch(html, /D_MotorClaimList/, kind);
    assert.match(html, /class="sd-skeleton sd-skeleton-(chart|stat|rows)" role="status" aria-busy="true"><span class="sd-sr">Loading…<\/span>/, kind);
  }
  assert.match(draw('chart', { status: 'loading', live: true }), /sd-skeleton-chart/);
  assert.match(draw('stat', { status: 'loading', live: true }), /sd-skeleton-stat/);
  // A message the part gives while it waits (a parameter to fill) is said as it is.
  assert.match(draw('chart', { status: 'loading', live: true, message: 'Fill in Region to load the list.' }), /Fill in Region to load the list\./);
  const live = draw('datatable', { status: 'ready', live: true, rows: [{ Status: 'New', Count: 1 }] });
  assert.doesNotMatch(live, /D_MotorClaimList|sd-chip/);
  assert.match(draw('datatable', { status: 'ready', live: false, rows: [{ Status: 'New', Count: 1 }] }), /<span class="sd-chip" title="Sample data">Sample<\/span>/);
  const source = (await import('node:fs')).readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8');
  assert.match(source, /@media \(prefers-reduced-motion:no-preference\)\{\.sd-skeleton i\{animation:sd-skel/, 'the pulse only without reduced motion');
  // "Resolved-Unspecified" breaks after its hyphen (live 2026-12-23 it showed "Resolved / -…").
  assert.equal(runtime.breakAfterHyphens('Resolved-Unspecified'), 'Resolved-\u200bUnspecified');
  assert.equal(runtime.breakAfterHyphens('Pending - Review'), 'Pending - Review', 'a spaced dash already breaks');
  assert.equal(source.split('{breakAfterHyphens(point.label)}').length - 1, 3, 'columns, pareto and bars across (unslop pass 2026-12-24)');
  // Pages: placeholder lines while loading, and none over a menu page or designed home whose parts have their own.
  const { portalAppSource } = await import('./portal-export.ts');
  const app = portalAppSource({ name: 'Claim', caseTypeID: 'X', stages: [] }, [], ['Screen1'], '', 'test');
  assert.match(app, /loading \? <div className="studio-app-skeleton" role="status" aria-busy="true"><span className="sr-only">Loading…<\/span>/);
  assert.doesNotMatch(app, /<p className="studio-flow-note">Loading…<\/p> : null;/);
  assert.match(app, /return <section aria-label=\{entry\.title\}>\n    <Status error=\{work\.error\} loading=\{false\} \/>/);
});

test('exported app: My work and My cases show 20 rows a page with Previous / Next', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  const flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const app = exportFlowApp(updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), { s: screen })['src/FlowApp.tsx'];
  const paged = /function usePaged[\s\S]*?\n\}/.exec(app)?.[0] ?? '';
  assert.match(paged, /all\.slice\(at \* PAGE_ROWS, \(at \+ 1\) \* PAGE_ROWS\)/);
  assert.match(app, /const PAGE_ROWS = 20;/);
  assert.equal(app.split('<tbody>{shown.map(').length - 1, 3, 'My work, My cases and Work queues draw the page, not every row');
  assert.match(app, /rows\('D_WorkBasket', \{\}, 100\)/);
  assert.match(app, /rows\('D_pyMyWorkList', \{\}, 100\)/);
});

test('live tables sort by a column: Pega sorts when it can, else the loaded rows, and says so', async () => {
  const runtime = await dataRuntime();
  const rows = [{ ID: 'M-10', Loss: '250' }, { ID: 'M-9', Loss: '' }, { ID: 'M-100', Loss: '1200.5' }];
  assert.deepEqual(runtime.sortRows(rows, { field: 'ID', type: 'ASC' }).map((row: any) => row.ID), ['M-9', 'M-10', 'M-100'], 'natural order');
  assert.deepEqual(runtime.sortRows(rows, { field: 'Loss', type: 'DESC' }).map((row: any) => row.ID), ['M-100', 'M-10', 'M-9'], 'numbers as numbers, empty last');
  assert.deepEqual(runtime.sortRows(rows, { field: 'Loss', type: 'ASC' }).map((row: any) => row.ID), ['M-10', 'M-100', 'M-9'], 'empty last both ways');
  assert.equal(runtime.sortRows(rows, null), rows);
  // Dates sort by the stored value (ISO / Pega stamps), not the shown "11 Dec 2026" (review 2026-12-23).
  const dated = [{ ID: 'a', At: '2026-12-11T10:00:00.000Z' }, { ID: 'b', At: '2026-02-28T10:00:00.000Z' }, { ID: 'c', At: '2025-12-31T10:00:00.000Z' }];
  assert.deepEqual(runtime.sortRows(dated, { field: 'At', type: 'ASC' }).map((row: any) => row.ID), ['c', 'b', 'a']);
  const plan = runtime.sortPlan;
  assert.deepEqual(plan({ remote: true, pegaSorts: true, refused: false, sorted: true, beyond: true, partial: true }), { remote: true, sortHere: false, sortedLoadedOnly: false }, 'Pega sorts');
  assert.deepEqual(plan({ remote: true, pegaSorts: true, refused: true, sorted: true, beyond: true, partial: true }), { remote: true, sortHere: true, sortedLoadedOnly: true }, 'refused: still Pega\'s page (paging, filters), sorted here, said');
  assert.deepEqual(plan({ remote: true, pegaSorts: false, refused: false, sorted: true, beyond: true, partial: true }), { remote: true, sortHere: true, sortedLoadedOnly: true }, "a page Pega can't sort: within itself, said");
  assert.deepEqual(plan({ remote: true, pegaSorts: false, refused: false, sorted: true, beyond: true, partial: false }), { remote: true, sortHere: true, sortedLoadedOnly: false }, 'a filtered result on one page: nothing more to say (review 2026-12-23)');
  assert.deepEqual(plan({ remote: false, pegaSorts: false, refused: false, sorted: true, beyond: false, partial: false }), { remote: false, sortHere: true, sortedLoadedOnly: false }, 'every row in hand');
  assert.deepEqual(plan({ remote: false, pegaSorts: false, refused: false, sorted: true, beyond: true, partial: false }), { remote: false, sortHere: true, sortedLoadedOnly: true }, 'loaded rows only, Pega has more');
  // DX: sortBy reaches data_views as query.sortBy (src/dx-api.ts DvSort { field, type }).
  const sent: any[] = [];
  const call = async (_method: string, _path: string, body: unknown) => { sent.push(body); return { status: 200, data: { data: [] } }; };
  const query = runtime.dxQuery(call, 'D_MotorClaimList', {}, [{ field: 'ID' }, { field: 'Loss' }]);
  assert.equal(query.sorts, true);
  await query({ pageNumber: 1, pageSize: 10, sortBy: [{ field: 'ID', type: 'DESC' }] });
  // Pega answers HTTP 400 "Query does not contain select" without the columns (live 26.1.1 2026-12-23).
  assert.deepEqual(sent[0].query, { select: [{ field: 'ID' }, { field: 'Loss' }], sortBy: [{ field: 'ID', type: 'DESC' }] });
  assert.equal(runtime.dxQuery(call, 'D_X', {}).sorts, undefined, 'no columns: no sort by Pega');
  // A refused sort (HTTP 400): the same page again without sortBy, still Pega's paging and filter; other errors stay errors.
  const asks: any[] = [];
  const refusing = async (_m: string, _p: string, body: any) => { asks.push(body); return body.query?.sortBy ? { status: 400, data: {} } : { status: 200, data: { data: [{ ID: 'M-1' }], totalCount: 40 } }; };
  const refusedQuery = runtime.dxQuery(refusing, 'D_X', {}, [{ field: 'ID' }]);
  const filterSpec = { filterConditions: { F1: { lhs: { field: 'ID' }, comparator: 'CONTAINS', rhs: { value: 'M' } } }, logic: 'F1' };
  assert.deepEqual(await refusedQuery({ pageNumber: 3, pageSize: 10, filter: filterSpec, sortBy: [{ field: 'ID', type: 'ASC' }] }), { rows: [{ ID: 'M-1' }], total: 40, unsorted: true });
  assert.deepEqual(asks[1].paging, { pageNumber: 3, pageSize: 10 }, 'same page');
  assert.deepEqual(asks[1].query, { select: [{ field: 'ID' }], filter: filterSpec }, 'same filter, no sort');
  const failing = runtime.dxQuery(async () => ({ status: 500, data: {} }), 'D_X', {}, [{ field: 'ID' }]);
  await assert.rejects(failing({ pageNumber: 1, pageSize: 10, sortBy: [{ field: 'ID', type: 'ASC' }] }), /HTTP 500/, 'a server error is not hidden');
  await query({ pageNumber: 1, pageSize: 10 });
  assert.equal(sent[1].query, undefined, 'no sort, no query');
  assert.equal(runtime.pegaQuery('D_X', 'app/primary', {}).sorts, undefined, "PCore's getDataAsync documents no sort: loaded rows only");
  const source = readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8');
  assert.match(source, /aria-sort=\{sortStep\.aria\}/);
  assert.deepEqual(runtime.SORT_STEPS ?? null, null, 'kept private');
  assert.match(source, /NONE: \{ aria: 'none', mark: '↕', next: 'ASC' \},\n  ASC: \{ aria: 'ascending', mark: '▲', next: 'DESC' \},\n  DESC: \{ aria: 'descending', mark: '▼', next: null \},/, 'up, down, then the data page order');
  // Published into Pega under a strict CSP: the loading shapes use no inline styles.
  const shapeStart = source.indexOf('export function LoadingShape(');
  assert.doesNotMatch(source.slice(shapeStart, source.indexOf('\n}\n', shapeStart)), /style=/);
  assert.match(source, /sort=\{current\.live \? sort : null\} onSort=\{current\.live \? setSort : undefined\}/, 'sample rows keep the designed order');
  assert.match(source, /Sorted within the rows loaded here; Pega has more\./);
});
