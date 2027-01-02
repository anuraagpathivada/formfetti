import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cellToneOf, cellToneRules, checkOptions, richMarkup, rowNumber as richNumber } from './rich.ts';
import { aggregate, checkSource, dataSpec, defaultSource, displayValue, parseParameters, sampleRows, snapshot, valueAt } from './data-source.ts';
import { createDesign, createNode, exportFormTemplate, insertNode, parseDesign, templateDefaults, templateRegions } from './studio.ts';
import { exportBoundComponents } from './pega-components.ts';
import { STUDIO_DATA_TSX } from './runtime/studio-data-source.ts';

const rows = [
  { pyID: 'C-1', pyLabel: 'Loan, Alex', Amount: '1200', Customer: { Name: 'Alex' }, pyStatusWork: 'Open' },
  { pyID: 'C-2', pyLabel: 'Loan Sam', Amount: 800, Customer: { Name: 'Sam' }, pyStatusWork: 'Resolved' },
];

test('data sources validate and default per kind', () => {
  assert.equal(checkSource('datatable', null), null);
  const table = checkSource('datatable', { dataPage: 'D_CaseList' })!;
  assert.deepEqual(table.fields, defaultSource('datatable').fields);
  assert.throws(() => checkSource('heading', defaultSource('list')), /cannot be bound/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), dataPage: 'D bad' }), /Data page names/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), parameters: '[1]' }), /JSON object/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), fields: ['has space'] }), /fields/);
  assert.throws(() => checkSource('stat', { ...defaultSource('stat'), aggregate: 'median' }), /aggregate/);
  assert.deepEqual(parseParameters('{"Status":"Open","Max":3,"X":null}'), { Status: 'Open', Max: 3, X: null });
  // Saved designs keep the binding; older designs without `source` load as sample data.
  const design = createDesign('blank');
  const node = { ...createNode('list'), source: { ...defaultSource('list'), dataPage: 'D_Team' } };
  design.root = insertNode(design.root, design.root.id, node);
  const copy = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(copy.root.children[0].source?.dataPage, 'D_Team');
  const legacy = JSON.parse(JSON.stringify(design)); delete legacy.root.children[0].source;
  assert.equal(parseDesign(legacy).root.children[0].source, null);
});

test('rows map to snapshots, aggregates and sample rows', () => {
  assert.equal(valueAt(rows[0], 'Customer.Name'), 'Alex');
  assert.equal(valueAt(rows[0], '.pyID'), 'C-1');
  assert.equal(valueAt(rows[0], 'Customer'), '');
  const table = { ...defaultSource('datatable'), fields: ['pyID', 'pyLabel', 'Customer.Name'], labels: ['Case', '', 'Customer'] };
  assert.equal(snapshot('datatable', table, rows).detail, 'Case, pyLabel, Customer\nC-1, Loan  Alex, Alex\nC-2, Loan Sam, Sam');
  assert.equal(snapshot('chart', { ...defaultSource('chart'), fields: ['pyID', 'Amount'] }, rows).detail, 'C-1, 1200\nC-2, 800');
  assert.equal(snapshot('stat', { ...defaultSource('stat'), fields: ['Amount'], aggregate: 'sum' }, rows).text, '2,000');
  assert.equal(aggregate(rows, { aggregate: 'average', fields: ['Amount'] }), 1000);
  assert.equal(aggregate(rows, { aggregate: 'count', fields: [] }), 2);
  assert.deepEqual(sampleRows('list', { ...defaultSource('list'), fields: ['pyLabel', 'pyStatusWork'] }, '', 'Alex | Open\nSam | Done'), [{ pyLabel: 'Alex', pyStatusWork: 'Open' }, { pyLabel: 'Sam', pyStatusWork: 'Done' }]);
  const spec = dataSpec({ ...createNode('chart'), source: { ...defaultSource('chart'), fields: ['.pyLabel', 'Amount'] } });
  assert.deepEqual(spec.fields, ['pyLabel', 'Amount']);
});

test('bound components render live in the FORM template and publish as widgets', () => {
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_CaseList' } };
  const plain = createNode('datatable');
  design.root = insertNode(insertNode(insertNode(design.root, design.root.id, table), design.root.id, plain), design.root.id, createNode('region'));
  const regions = templateRegions(design).map(region => region.nodeId);
  assert.ok(!regions.includes(table.id), 'bound table is not a native slot');
  assert.ok(regions.includes(plain.id), 'sample table stays a native slot');
  const options = templateDefaults(design);
  const files = exportFormTemplate(design, {}, options);
  const embedded = Object.keys(files).find(name => /^EmbeddedData\w+\.tsx$/.test(name))!;
  assert.match(files[embedded], /PCore\.getDataPageUtils\(\)\.getDataAsync\(name, context/);
  assert.equal(files['StudioData.tsx'], STUDIO_DATA_TSX);
  assert.ok(JSON.parse(files['config.json']).properties.some((entry: { defaultValue?: unknown }) => entry.defaultValue === 'D_CaseList'));
  const widgets = exportBoundComponents(design, {}, options);
  const widget = widgets.find(entry => JSON.parse(entry.files['config.json']).type === 'Widget' && entry.files['StudioData.tsx'])!;
  assert.deepEqual(JSON.parse(widget.files['config.json']).subtype, ['PAGE', 'CASE']);
});

test('the runtime renderer copies are in sync (run npm run sync:runtime)', () => {
  const source = readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8');
  assert.equal(STUDIO_DATA_TSX, source);
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/StudioData.tsx', import.meta.url), 'utf8'), source);
});

test('the React SDK export\'s README keeps Pega\'s assignment buttons and names Pega\'s documented actions for a designed one (B5)', async () => {
  const { exportReactSdk } = await import('./studio.ts');
  const design = createDesign('blank');
  design.root = insertNode({ ...design.root, kind: 'column' }, design.root.id, { ...createNode('button'), text: 'Approve' });
  const readme = exportReactSdk(design)['README.txt'];
  assert.doesNotMatch(readme, /visual only/);
  assert.match(readme, /keep Pega's own assignment buttons \(Submit, Next, Previous, Cancel\)/);
  // Catalog pconnect-actions-api.md:94,186,240,312 (signatures as documented).
  for (const call of ['finishAssignment(containerItemID)', 'saveAssignment(containerItemID)', 'cancelAssignment(containerItemID, false)', 'navigateToStep(stepID, containerItemID)']) assert.ok(readme.includes(call), call);
  assert.match(readme, /saveAssignment before navigateToStep/);
});

test('React SDK and React app exports load bound components live', async () => {
  const { exportReactSdk } = await import('./studio.ts');
  const { exportReactApp } = await import('./react-export.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const chart = { ...createNode('chart'), source: { ...defaultSource('chart'), dataPage: 'D_Sales', fields: ['Month', 'Total'] } };
  design.root = insertNode(design.root, design.root.id, chart);
  const sdk = exportReactSdk(design);
  const view = Object.entries(sdk).find(([name]) => name.endsWith('.tsx') && name !== 'StudioData.tsx')![1];
  assert.match(view, /PCore\.getDataPageUtils\(\)\.getDataAsync\(dataPage, context/);
  assert.match(view, /"dataPage": "D_Sales"/);
  assert.equal(sdk['StudioData.tsx'], STUDIO_DATA_TSX);
  const app = exportReactApp(design);
  assert.match(app['src/StudioView.tsx'], /fetch\(`\/pega-api\/\$\{path\}`/);
  assert.match(app['src/StudioView.tsx'], /caller\('POST', `data_views\/\$\{encodeURIComponent\(dataPage\)\}`/);
  assert.match(app['vite.config.ts'], /'\/pega-api'/);
  assert.ok(app['.env.example'].includes('VITE_PEGA_TOKEN='));
  // Unbound designs stay lean.
  const plain = exportReactApp(createDesign('blank'));
  assert.equal(plain['src/StudioData.tsx'], undefined);
});

test('Run in Pega receives every non-field component: data (live or sample) and static snapshots', async () => {
  const { runPayload } = await import('./studio.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const bound = { ...createNode('list'), source: { ...defaultSource('list'), dataPage: 'D_Team' } };
  const sample = createNode('datatable');
  design.root = [bound, sample, createNode('hero'), createNode('input'), createNode('heading')].reduce((root, node) => insertNode(root, design.root.id, node), design.root);
  const payload = runPayload(design, {}, false, 'ORG-Work', '.x{}');
  assert.deepEqual(payload.components.map(item => item.kind), ['list', 'datatable', 'hero']);
  assert.equal(payload.components[0].data?.dataPage, 'D_Team');
  const table = payload.components[1].data!;
  assert.equal(table.dataPage, '');
  assert.deepEqual(table.spec.labels, ['Case ID', 'Customer', 'Status', 'Amount', 'Updated']);
  assert.equal((table.sample[0] as Record<string, string>).col1, 'Alex Morgan');
  assert.match(payload.components[2].html ?? '', /<div class=/);
  assert.ok(payload.theme.includes('--sc-primary'));
  // Without studio CSS (SDK starter export) static snapshots are left out.
  assert.equal(runPayload(design, {}, false).components.some(item => item.html), false);
});

test('live values are readable: Pega dates formatted, empty chart values skipped', () => {
  const when = displayValue('2026-11-13T13:05:41.579Z');
  assert.match(when, /2026/); assert.doesNotMatch(when, /T13:05/);
  assert.equal(displayValue('20261113T123514.699 GMT'), displayValue('2026-11-13T12:35:14Z'));
  assert.match(displayValue('2026-11-13'), /13/); assert.doesNotMatch(displayValue('2026-11-13'), /:/); // date only, no time
  assert.equal(displayValue(' Assigned to Sam '), 'Assigned to Sam');
  assert.equal(displayValue('RC-12'), 'RC-12');
  const source = { dataPage: 'D_List', parameters: '{}', fields: ['RecipeTitle', 'Servings'], labels: [], limit: 10, aggregate: 'count' as const };
  assert.equal(snapshot('chart', source, [{ RecipeTitle: 'Pho', Servings: 4 }, { RecipeTitle: 'Draft', Servings: null }]).detail, 'Pho, 4');
  const timeline = snapshot('timeline', { ...source, fields: ['pyMessageKey', 'pxTimeCreated'] }, [{ pyMessageKey: 'Item created.', pxTimeCreated: '2026-11-13T12:34:42.470Z' }]).detail ?? '';
  assert.doesNotMatch(timeline, /T12:34/);
});

test('a data widget without parameters uses Pega\'s data page picker (DATASOURCE), with parameters it keeps its settings', async () => {
  const { dataWidget, nativeDataSource } = await import('./pega-data.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const table = { ...createNode('datatable'), id: 'cases', source: { ...defaultSource('datatable'), dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID', 'pyLabel'], labels: ['Case', 'Title'] } };
  const timeline = { ...createNode('timeline'), id: 'history', source: { ...defaultSource('timeline'), dataPage: 'D_pyWorkHistory', parameters: '{"CaseInstanceKey":"@P .pzInsKey"}' } };
  design.root.children = [table, timeline];
  const options = templateDefaults(design);
  assert.equal(nativeDataSource(table), true);
  assert.equal(nativeDataSource(timeline), false);
  const native = dataWidget(design, {}, options, table);
  const config = JSON.parse(native.files['config.json']);
  const source = config.properties.find((entry: { format: string }) => entry.format === 'DATASOURCE');
  assert.equal(source.defaultValue, '@DATASOURCE D_CaseList.pxResults');
  assert.deepEqual(source.properties, [{ name: 'column1', label: 'Case', defaultValue: '@P .pyID' }, { name: 'column2', label: 'Title', defaultValue: '@P .pyLabel' }]);
  assert.ok(!config.properties.some((entry: { name?: string }) => entry.name === 'dataPageName' || entry.name === 'dataPageParameters' || entry.name === 'fields'), 'no free-text data page settings');
  assert.equal(config.defaultConfig.datasource, '@DATASOURCE D_CaseList.pxResults');
  assert.deepEqual(config.properties.filter((entry: { format: string }) => entry.format !== 'DATASOURCE').map((entry: { name: string }) => entry.name), ['title', 'labels', 'limit', 'visibility'], 'a table has no KPI or chart settings');
  assert.match(native.files['index.tsx'], /datasource\?\.source/);
  assert.match(native.files['index.tsx'], /const DESIGN_PAGE = "D_CaseList"/, 'until a data page is picked in App Studio it reads the design\'s own page');
  assert.match(native.files['index.tsx'], /rows \? async \(\) => \(tick > 0 \? \(await sourceRows\(getPConnect\)\) \?\? rows : rows\) : designRows/, 'a picked data page wins; after a reload it is read again');
  // Pega fills DATASOURCE rows only when the view loads (live 2026-12-07): a reload re-reads the placement's own data
  // page and columns from its settings (getRawMetadata), marked stale first.
  assert.match(native.files['index.tsx'], /getRawMetadata\?\.\(\)\?\.config\?\.datasource/);
  assert.match(native.files['index.tsx'], /markDataInstanceDirty\?\.\(page, \{\}\)/);
  const classic = JSON.parse(dataWidget(design, {}, options, timeline).files['config.json']);
  assert.ok(classic.properties.some((entry: { name?: string }) => entry.name === 'dataPageParameters'));
  assert.ok(!classic.properties.some((entry: { format: string }) => entry.format === 'DATASOURCE'));
});

// ── Data-page lists with item actions (product direction step 4, 2026-11-23) ─────────────────────────────────────
test('kanban, calendar, tree, carousel, quick links and menus bind to a data page and round-trip their sample', () => {
  const work = [
    { pxRefObjectInsName: 'RC-1', pyAssignmentStatus: 'New', pxDeadlineTime: '2026-06-03T10:00:00.000Z', pzInsKey: 'MYORG-WORK RC-1' },
    { pxRefObjectInsName: 'RC-2', pyAssignmentStatus: 'Pending', pxDeadlineTime: '2026-06-12T10:00:00.000Z', pzInsKey: 'MYORG-WORK RC-2' },
    { pxRefObjectInsName: 'RC-3', pyAssignmentStatus: 'New', pxDeadlineTime: '2026-06-24T10:00:00.000Z', pzInsKey: 'MYORG-WORK RC-3' },
  ];
  const kanban = snapshot('kanban', defaultSource('kanban'), work);
  assert.equal(kanban.detail, 'New: RC-1, RC-3\nPending: RC-2');
  assert.deepEqual(sampleRows('kanban', defaultSource('kanban'), '', kanban.detail!).map(row => row.pyAssignmentStatus), ['New', 'New', 'Pending']);
  const calendar = snapshot('calendar', { ...defaultSource('calendar'), fields: ['pxRefObjectInsName', 'pxDeadlineTime'] }, work);
  assert.equal(calendar.detail, '3 | RC-1\n12 | RC-2\n24 | RC-3');
  const tree = snapshot('tree', defaultSource('tree'), work);
  assert.equal(tree.detail, 'New\n> RC-1\n> RC-3\nPending\n> RC-2');
  assert.deepEqual(sampleRows('tree', defaultSource('tree'), '', 'Docs\n> A\n>> deep\n> B\nOther\n> C').map(row => [row.pxRefObjectInsName, row.pyAssignmentStatus]), [['A', 'Docs'], ['B', 'Docs'], ['C', 'Other']]);
  const links = snapshot('quicklinks', defaultSource('quicklinks'), [{ pyLabel: 'Open RC-1', pyDescription: 'The case', pyURL: 'RC-1' }]);
  assert.equal(links.detail, 'Open RC-1 | The case | case:RC-1', 'a case ID becomes a case target');
  assert.equal(snapshot('menubutton', defaultSource('menubutton'), [{ pyLabel: 'Edit', pyURL: 'action:pyUpdateCaseDetails' }]).detail, 'Edit | action:pyUpdateCaseDetails');
});

test('row actions are validated and reach the runtime spec', () => {
  const source = checkSource('kanban', { ...defaultSource('kanban'), action: 'open', actionField: '.pzInsKey' });
  assert.equal(source?.action, 'open');
  assert.equal(dataSpec({ kind: 'kanban', text: 'Board', detail: '', options: {}, source }).actionField, 'pzInsKey');
  assert.equal(checkSource('datatable', { ...defaultSource('datatable'), action: 'link', actionField: 'pyURL', linkColumn: 2 })?.linkColumn, 2);
  // No action: nothing extra is stored (older designs stay byte-identical).
  assert.deepEqual(Object.keys(checkSource('list', defaultSource('list'))!).sort(), ['aggregate', 'dataPage', 'fields', 'labels', 'limit', 'parameters']);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), action: 'delete' }), /row action/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), action: 'open', actionField: 'x y' }), /row action property/);
  assert.throws(() => checkSource('datatable', { ...defaultSource('datatable'), linkColumn: 40 }), /link column/);
});

test('the runtime works out what each item opens', async () => {
  // The runtime is a .tsx file shipped to every target: compile it and load it from the repo (react resolves there).
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { rowTarget } = await import(out.href);
  const row = { pzInsKey: 'MYORG-WORK RC-1', pyID: 'RC-1', Link: 'https://example.org/a', Bad: 'javascript:alert(1)' };
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'open' }, row), 'case:MYORG-WORK RC-1');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'open', actionField: 'pyID' }, row), 'case:RC-1');
  // A case action names the row's full key where the row has one, so the open case's own row is recognised (review of
  // b17b4cc, #2); a key column naming another case is kept.
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'action', actionField: 'pyID', actionName: 'pyUpdateCaseDetails' }, row), 'action:pyUpdateCaseDetails@MYORG-WORK RC-1');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'action', actionField: 'Parent', actionName: 'pyUpdateCaseDetails' }, { ...row, Parent: 'RC-9' }), 'action:pyUpdateCaseDetails@RC-9');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'action', actionField: 'pyID', actionName: 'pyUpdateCaseDetails' }, { pyID: 'RC-3' }), 'action:pyUpdateCaseDetails@RC-3');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'link', actionField: 'Link' }, row), 'https://example.org/a');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'link', actionField: 'Bad' }, row), '', 'only https addresses open');
  assert.equal(rowTarget({ kind: 'list', fields: [] }, row), '');
  assert.equal(rowTarget({ kind: 'quicklinks', fields: ['a', 'b', 'Link'] }, row), 'https://example.org/a');
  assert.equal(rowTarget({ kind: 'menubutton', fields: ['a', 'pyID'] }, row), 'case:RC-1', 'a case ID from the data page opens that case');
  assert.equal(rowTarget({ kind: 'menubutton', fields: ['a', 'pzInsKey'] }, row), 'case:MYORG-WORK RC-1');
  assert.equal(rowTarget({ kind: 'menubutton', fields: ['a', 'Bad'] }, row), '', 'anything else does nothing');
  // A worklist row (D_pyMyWorkList): pzInsKey is its assignment's key; only an assignment key opens an assignment.
  const work = { pzInsKey: 'ASSIGN-WORKLIST MYORG-DIYRECIPE-WORK RC-7!APPROVE_FLOW', pxRefObjectKey: 'MYORG-DIYRECIPE-WORK RC-7', Other: 'ASSIGN-WORKBASKET MYORG-WORK RC-8!F' };
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'assignment' }, work), 'assignment:ASSIGN-WORKLIST MYORG-DIYRECIPE-WORK RC-7!APPROVE_FLOW');
  // "Open the case" on a worklist row opens the assignment's case: the assignment key under cases/ is a 404 (live
  // 2026-11-28, QA matrix design 3: table, list, timeline, to do, board, tree and search opened nothing).
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'open' }, work), 'case:MYORG-DIYRECIPE-WORK RC-7');
  assert.equal(rowTarget({ kind: 'list', fields: [], action: 'open' }, { pzInsKey: 'ASSIGN-WORKLIST odd-shape', pxRefObjectKey: 'MYORG-WORK RC-9' }), 'case:MYORG-WORK RC-9', 'an unreadable assignment key falls back to pxRefObjectKey');
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'assignment', actionField: 'Other' }, work), 'assignment:ASSIGN-WORKBASKET MYORG-WORK RC-8!F', 'the key property is the user\'s setting');
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'assignment' }, row), '', 'a case key is not an assignment');
  const { assignmentCase } = await import(out.href);
  assert.equal(assignmentCase(work.pzInsKey), 'MYORG-DIYRECIPE-WORK RC-7');
  assert.equal(assignmentCase('RC-7'), '');
});

test('a bound kanban with an action publishes settings for it, and its Pega data column carries the case key', () => {
  const design = createDesign('blank');
  const board = { ...createNode('kanban'), source: { ...defaultSource('kanban'), action: 'open' as const } };
  design.root.children = [board];
  const [widget] = exportBoundComponents(parseDesign(design), {}, { organization: 'Qa', library: 'Forms', name: 'Board', label: 'Board', columns: 1 });
  const config = JSON.parse(widget.files['config.json']);
  const datasource = config.properties.find((property: { name: string }) => property.name === 'datasource');
  assert.deepEqual(datasource.properties.map((column: { defaultValue: string }) => column.defaultValue), ['@P .pxRefObjectInsName', '@P .pyAssignmentStatus', '@P .pzInsKey']);
  assert.ok(config.properties.some((property: { name: string }) => property.name === 'action'));
  assert.match(widget.files['index.tsx'], /OPENS_COLUMN = "column3"/);
  assert.match(widget.files['index.tsx'], /act=\{pegaAct\(getPConnect\)\}/);
  // The leading dot of a property is stripped (a lost backslash once stripped any first character).
  assert.ok(widget.files['index.tsx'].includes("actionField.trim().replace(/^\\./, '')"));
});

test('case actions are refused while the case is being created (its dialog would be replaced and the step lost)', async () => {
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime-act.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { pegaAct } = await import(out.href);
  const opened: string[] = [];
  (globalThis as unknown as { window: unknown }).window = { PCore: { getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' } }) } };
  const pConnect = (context: string) => () => ({ getContextName: () => context, getValue: () => 'MYORG-WORK RC-1', getActionsApi: () => ({ openLocalAction: (id: string) => opened.push(`${context}:${id}`) }) });
  pegaAct(pConnect('app/modal_1'))('action:pyUpdateCaseDetails', 'Edit details');
  pegaAct(pConnect('app/primary_1/workarea_3'))('action:pyUpdateCaseDetails', 'Edit details');
  assert.deepEqual(opened, ['app/primary_1/workarea_3:pyUpdateCaseDetails']);
});

test('accordion and selected items read a data page too', () => {
  const rows = [{ pyLabel: 'Eligibility', pyDescription: 'Who can apply' }, { pyLabel: 'Documents', pyDescription: '' }];
  assert.equal(snapshot('accordion', defaultSource('accordion'), rows).detail, 'Eligibility | Who can apply\nDocuments | ');
  assert.equal(snapshot('selecteditems', defaultSource('selecteditems'), rows).detail, 'Eligibility\nDocuments');
  assert.deepEqual(sampleRows('accordion', defaultSource('accordion'), '', 'A | body').map(row => [row.pyLabel, row.pyDescription]), [['A', 'body']]);
});

test('knowledge articles read a data page (title, summary, link) and each opens its link', async () => {
  const articles = [{ pyLabel: 'Reset a password', pyDescription: 'Steps for agents', pyURL: 'https://kb.example.com/reset' }, { pyLabel: 'Refunds', pyDescription: '', pyURL: 'not a link' }];
  const source = defaultSource('articles');
  assert.deepEqual(source.fields, ['pyLabel', 'pyDescription', 'pyURL']);
  assert.equal(snapshot('articles', source, articles).detail, 'Reset a password | Steps for agents | https://kb.example.com/reset\nRefunds |  | ');
  assert.ok(checkSource('articles', { ...source, dataPage: 'D_Articles' }));
  const ts = (await import('typescript')).default;
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime-articles.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { rowTarget, StudioData } = await import(out.href);
  const spec = dataSpec({ kind: 'articles', text: 'Knowledge', detail: '', options: {}, source: { ...source, dataPage: 'D_Articles' } });
  assert.equal(rowTarget(spec, articles[0]), 'https://kb.example.com/reset');
  assert.equal(rowTarget(spec, articles[1]), '');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const html = renderToStaticMarkup(createElement(StudioData, { spec, state: { status: 'ready', rows: articles, live: true }, act: () => undefined }));
  assert.match(html, /Reset a password/);
  assert.match(html, /Steps for agents/);
});

// ── Round 2 (2026-11-26): row selection, bulk action on selected rows, a column that runs a case action ─────────────
const loadRuntime = async (name: string) => {
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL(`../node_modules/.cache/${name}.test.mjs`, import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(out.href);
};

test('row selection, bulk action and case-action columns are validated and reach the runtime spec', () => {
  const table = checkSource('datatable', { ...defaultSource('datatable'), select: 'multi', bulk: { label: 'Close selected', kind: 'stage', id: 'ALT3', keyField: '.pxRefObjectKey' }, action: 'action', actionName: 'pyUpdateCaseDetails', linkColumn: 1 })!;
  assert.equal(table.select, 'multi');
  assert.deepEqual(table.bulk, { label: 'Close selected', kind: 'stage', id: 'ALT3', keyField: '.pxRefObjectKey' });
  const spec = dataSpec({ kind: 'datatable', text: 'Cases', detail: '', options: {}, source: table });
  assert.equal(spec.select, 'multi');
  assert.equal(spec.bulk?.keyField, 'pxRefObjectKey', 'the leading dot is dropped for the runtime');
  assert.equal(spec.actionName, 'pyUpdateCaseDetails');
  // A bulk action alone, or the drawn "Row selection" option, selects several rows.
  assert.equal(dataSpec({ kind: 'datatable', text: '', detail: '', options: {}, source: { ...defaultSource('datatable'), bulk: { label: '', kind: 'action', id: 'Withdraw' } } }).select, 'multi');
  assert.equal(dataSpec({ kind: 'datatable', text: '', detail: '', options: { selectable: true }, source: defaultSource('datatable') }).select, 'multi');
  assert.equal(dataSpec({ kind: 'datatable', text: '', detail: '', options: {}, source: defaultSource('datatable') }).select, undefined);
  assert.equal(checkSource('datatable', { ...defaultSource('datatable'), bulk: { label: '', kind: 'stage', id: 'ALT3' } })?.bulk?.label, 'Move selected');
  assert.throws(() => checkSource('list', { ...defaultSource('list'), select: 'multi' }), /row selection/);
  assert.throws(() => checkSource('datatable', { ...defaultSource('datatable'), select: 'all' }), /row selection/);
  assert.throws(() => checkSource('datatable', { ...defaultSource('datatable'), bulk: { label: 'x', kind: 'delete', id: 'ALT3' } }), /bulk action/);
  assert.throws(() => checkSource('datatable', { ...defaultSource('datatable'), bulk: { label: 'x', kind: 'stage', id: 'ALT3; drop' } }), /bulk action/);
  assert.throws(() => checkSource('datatable', { ...defaultSource('datatable'), action: 'action', actionName: 'a b' }), /case action ID/);
  // Older designs stay byte-identical.
  assert.deepEqual(Object.keys(checkSource('datatable', defaultSource('datatable'))!).sort(), ['aggregate', 'dataPage', 'fields', 'labels', 'limit', 'parameters']);
});

test('a row can run a case action: on the open case Pega\'s express local action (documented options only), another case opens so its Actions menu offers it (plan A14)', async () => {
  const { rowTarget, pegaAct } = await loadRuntime('studio-data-runtime-rowaction');
  const row = { pzInsKey: 'MYORG-WORK RC-7', pyID: 'RC-7' };
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'action', actionName: 'pyUpdateCaseDetails' }, row), 'action:pyUpdateCaseDetails@MYORG-WORK RC-7');
  assert.equal(rowTarget({ kind: 'datatable', fields: [], action: 'action', actionName: '' }, row), '', 'no action ID: nothing');
  const opened: unknown[] = [];
  const reads: string[] = [];
  (globalThis as unknown as { window: unknown }).window = { PCore: {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID', AVAILABLEACTIONS: 'caseInfo.availableActions' } }),
    getRestClient: () => ({ invokeCustomRestApi: async (path: string) => { reads.push(path); return { data: { data: { caseInfo: { ID: 'MYORG-WORK RC-7', caseTypeID: 'MyOrg-Work-Recipe' } } } }; } }),
  } };
  const available = [{ ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'Case' }];
  const pConnect = () => ({ getContextName: () => 'app/primary_1/workarea_1', getValue: (path: string) => (path === 'caseInfo.availableActions' ? available : 'MYORG-WORK RC-1'), getActionsApi: () => ({
    openLocalAction: (id: string, options: unknown) => opened.push(['local', id, options]),
    openWorkByHandle: (key: string, type: string) => opened.push(['case', key, type]),
  }) });
  pegaAct(pConnect)('action:pyUpdateCaseDetails@MYORG-WORK RC-7', 'Edit');
  pegaAct(pConnect)('action:pyUpdateCaseDetails@myorg-work rc-1', 'Edit');
  pegaAct(pConnect)('action:pyUpdateCaseDetails', 'Edit');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(reads, ['/api/application/v2/cases/MYORG-WORK%20RC-7?viewType=none']);
  assert.deepEqual(opened, [
    // As Pega's own Actions menu: the available action spread in (its name titles the dialog), modal, type 'express'.
    ['local', 'pyUpdateCaseDetails', { ID: 'pyUpdateCaseDetails', name: 'Edit details', containerName: 'modal', type: 'express' }],
    ['local', 'pyUpdateCaseDetails', { ID: 'pyUpdateCaseDetails', name: 'Edit details', containerName: 'modal', type: 'express' }],
    ['case', 'MYORG-WORK RC-7', 'MyOrg-Work-Recipe'],
  ]);
});

test('a bulk action changes each case through DX with its eTag and reports every case, locked ones included', async () => {
  const { bulkRun, bulkMessage, caseKeyOf } = await loadRuntime('studio-data-runtime-bulk');
  const calls: unknown[][] = [];
  const answers: Record<string, { status: number; data?: unknown; eTag?: string }> = {
    'GET cases/MYORG-WORK%20RC-1?viewType=none': { status: 200, eTag: 'e1' },
    'PUT cases/MYORG-WORK%20RC-1/stages/ALT3': { status: 200 },
    'GET cases/MYORG-WORK%20RC-2?viewType=none': { status: 200, eTag: 'e2' },
    'PUT cases/MYORG-WORK%20RC-2/stages/ALT3': { status: 423, data: { errorDetails: [{ localizedValue: 'This case is locked by Sam' }] } },
    'GET cases/MYORG-WORK%20RC-3?viewType=none': { status: 404, data: {} },
  };
  const call = async (method: string, path: string, body?: object, eTag?: string) => {
    calls.push([method, path, body, eTag]);
    if (path.includes('RC-4')) throw new Error('Network down');
    const answer = answers[`${method} ${path}`] ?? { status: 500, data: { localizedValue: 'Unexpected' } };
    return { status: answer.status, data: answer.data ?? {}, eTag: answer.eTag ?? '' };
  };
  const results = await bulkRun(call)({ label: 'Close', kind: 'stage', id: 'ALT3' }, ['MYORG-WORK RC-1', 'MYORG-WORK RC-2', 'MYORG-WORK RC-3', 'MYORG-WORK RC-4']);
  assert.deepEqual(results.map((result: { ok: boolean }) => result.ok), [true, false, false, false]);
  assert.match(results[1].message, /^Locked: .*locked by Sam.*Not changed\./);
  assert.match(results[2].message, /^Not found/);
  assert.match(results[3].message, /Network down\. Not changed\./);
  assert.deepEqual(calls.slice(0, 2), [['GET', 'cases/MYORG-WORK%20RC-1?viewType=none', undefined, undefined], ['PUT', 'cases/MYORG-WORK%20RC-1/stages/ALT3', undefined, 'e1']]);
  // A case action: the action's own eTag, then PATCH with empty content.
  calls.length = 0;
  const action = await bulkRun(async (method: string, path: string, body?: object, eTag?: string) => { calls.push([method, path, body, eTag]); return { status: method === 'GET' ? 200 : 409, data: {}, eTag: 'a1' }; })({ label: 'Withdraw', kind: 'action', id: 'Withdraw' }, ['MYORG-WORK K-1']);
  assert.deepEqual(calls, [['GET', 'cases/MYORG-WORK%20K-1/actions/Withdraw?viewType=none', undefined, undefined], ['PATCH', 'cases/MYORG-WORK%20K-1/actions/Withdraw?viewType=none', { content: {} }, 'a1']]);
  // A short case ID is never sent: DX needs the full key, and it cannot be built from the ID without guessing.
  calls.length = 0;
  const short = await bulkRun(async (method: string, path: string) => { calls.push([method, path]); return { status: 200, data: {}, eTag: '' }; })({ label: 'Close', kind: 'stage', id: 'ALT3' }, ['RC-9']);
  assert.deepEqual(calls, []);
  assert.match(short[0].message, /"RC-9" is a case ID, not its full key/);
  assert.match(action[0].message, /^Changed by someone else meanwhile/);
  assert.match((await bulkRun(call)({ label: 'x', kind: 'stage', id: '../x' }, ['K']))[0].message, /not valid/);
  assert.match(bulkMessage(403, {}), /^No access/);
  assert.equal(caseKeyOf({ pxRefObjectKey: 'MYORG-WORK RC-9', pzInsKey: 'ASSIGN-WORKLIST X' }, 'pxRefObjectKey'), 'MYORG-WORK RC-9');
  assert.equal(caseKeyOf({ pyID: 'RC-2' }), 'RC-2');
});

test('row selection is kept by the row\'s key across pages: select all on a page, single replaces, changed cases leave', async () => {
  const { selectionKey, pickRow, pickPage, unpickChanged } = await loadRuntime('studio-data-runtime-selection');
  const ids = (list: Array<{ id: string }>) => list.map(entry => entry.id);
  // The key the bulk action reads: its key property, else pzInsKey, pxRefObjectKey (worklists), pyID; else the row.
  assert.equal(selectionKey({ pzInsKey: 'W C-1', pxRefObjectKey: 'W C-9' }, 'pxRefObjectKey'), 'W C-9');
  assert.equal(selectionKey({ pzInsKey: 'W C-1', pyID: 'C-1' }), 'W C-1');
  assert.equal(selectionKey({ pyID: 'C-2' }), 'C-2');
  assert.equal(selectionKey({ Name: 'No key' }), '{"Name":"No key"}', 'a row without a key is kept by its content');
  const at = (id: string) => ({ id, row: { pzInsKey: id } });
  const page1 = [at('W C-1'), at('W C-2')];
  const page2 = [at('W C-3'), at('W C-4')];
  // Several: picking on page 2 keeps page 1's picks; unpicking takes out only that row.
  let picked = pickRow([], page1[0], true, 'multi');
  picked = pickRow(picked, page2[1], true, 'multi');
  assert.deepEqual(ids(picked), ['W C-1', 'W C-4']);
  assert.deepEqual(ids(pickRow(picked, page1[0], false, 'multi')), ['W C-4']);
  assert.equal(pickRow(picked, page1[0], true, 'multi').length, 2, 'picking a picked row twice adds nothing');
  // Select all on this page adds the page's rows (no repeats) and keeps the others; unticked, removes only this page.
  const all = pickPage(picked, [...page2, page2[0]], true);
  assert.deepEqual(ids(all), ['W C-1', 'W C-3', 'W C-4']);
  assert.deepEqual(ids(pickPage(all, page2, false)), ['W C-1']);
  // One row: a row picked on another page replaces the earlier one.
  assert.deepEqual(ids(pickRow([page1[0]], page2[0], true, 'single')), ['W C-3']);
  // After a bulk action: changed cases leave the selection (also those on other pages), refused ones stay.
  const after = unpickChanged(all, [{ key: 'W C-1', ok: true, message: '' }, { key: 'W C-3', ok: false, message: 'Locked' }, { key: 'W C-4', ok: true, message: '' }]);
  assert.deepEqual(ids(after), ['W C-3']);
  // The key property of the bulk action decides which key a result is matched by.
  const worklist = [{ id: 'W C-5', row: { pzInsKey: 'ASSIGN-WORKLIST W C-5!FLOW', pxRefObjectKey: 'W C-5' } }];
  assert.equal(unpickChanged(worklist, [{ key: 'W C-5', ok: true, message: '' }], 'pxRefObjectKey').length, 0);
});

test('published table widgets carry selection and the bulk action; the native widget adds the case key column', async () => {
  const { dataWidget } = await import('./pega-data.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const table = { ...createNode('datatable'), id: 'cases', source: { ...defaultSource('datatable'), dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID', 'pyLabel'], labels: ['Case', 'Title'], bulk: { label: 'Close selected', kind: 'stage' as const, id: 'ALT3' } } };
  design.root.children = [table];
  const native = dataWidget(design, {}, templateDefaults(design), table);
  const config = JSON.parse(native.files['config.json']);
  const columns = config.properties.find((entry: { format: string }) => entry.format === 'DATASOURCE').properties;
  assert.deepEqual(columns[2], { name: 'column3', label: 'Case key the bulk action changes', defaultValue: '@P .pzInsKey' });
  assert.match(native.files['index.tsx'], /"keyField":"column3"|"keyField": "column3"/);
  assert.match(native.files['index.tsx'], /run=\{spec\.bulk \? bulkRun\(pegaCall\(\)\) : undefined\} reload=\{reload\}/);
  const withParams = { ...table, source: { ...table.source, parameters: '{"Status":"Open"}' } };
  const classic = dataWidget(design, {}, templateDefaults(design), withParams);
  assert.match(classic.files['index.tsx'], /const DESIGN_ROWS: Partial<Pick<DataSpec, 'actionName' \| 'select' \| 'bulk' \| 'list' \| 'pageSize' \| 'filters' \| 'caption' \| 'reloadOnCase' \| 'filterFirst' \| 'group' \| 'stickyHeader' \| 'cellTones' \| 'cellIcons' \| 'plainStatus'>> = \{"select":"multi","bulk":\{"label":"Close selected","kind":"stage","id":"ALT3"\}\}|"select": "multi"/);
  assert.match(classic.files['index.tsx'], /JSON\.stringify\(\[context, name, resolved\.params, tick\]\)/, 'rows load again after a bulk action');
  // "Reload when the case moves on": the switch rides in DESIGN_ROWS and reaches useReload (both widget kinds).
  assert.doesNotMatch(classic.files['index.tsx'], /"reloadOnCase"/);
  const moving = { ...withParams, source: { ...withParams.source, reloadOnCase: true } };
  for (const widget of [dataWidget(design, {}, templateDefaults(design), moving), dataWidget(design, {}, templateDefaults(design), { ...table, source: { ...table.source, reloadOnCase: true } })]) {
    assert.match(widget.files['index.tsx'], /"reloadOnCase":\s?true/);
    assert.match(widget.files['index.tsx'], /useReload\([^)]*, !!spec\.reloadOnCase\)/);
  }
});


test('selected items bound to a list of the case: its records as chips, × only where the list can be written', async () => {
  const { StudioData, listKeys } = await loadRuntime('studio-data-runtime-selected');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const node = { ...createNode('selecteditems'), property: 'PairedRecipes', options: { ...createNode('selecteditems').options, keyProperty: 'RecipeID' }, source: { ...defaultSource('selecteditems'), dataPage: 'D_RecipeList', fields: ['RecipeName'] } };
  const spec = dataSpec(node);
  assert.deepEqual(spec.list, { property: 'PairedRecipes', keyField: 'RecipeID' }, 'the list and its key are the user\'s settings');
  assert.equal(dataSpec({ ...node, property: '' }).list, undefined, 'no list without a property');
  assert.deepEqual(listKeys([{ RecipeID: 'R-1' }, { RecipeID: 'R-3' }], 'RecipeID'), ['R-1', 'R-3']);
  assert.deepEqual(listKeys(['R-2'], 'RecipeID'), ['R-2']);
  assert.equal(listKeys(undefined, 'RecipeID'), undefined);
  const rows = [{ RecipeID: 'R-1', RecipeName: 'Pho' }, { RecipeID: 'R-2', RecipeName: 'Pad thai' }, { RecipeID: 'R-3', RecipeName: 'Laksa' }];
  const state = { status: 'ready', rows, live: true };
  const shown = renderToStaticMarkup(createElement(StudioData, { spec, state, chosen: ['R-1', 'R-3'], remove: () => undefined }));
  assert.match(shown, /Pho/);
  assert.match(shown, /Laksa/);
  assert.doesNotMatch(shown, /Pad thai/, 'only the records in the list');
  assert.equal(shown.match(/sd-chip-remove/g)?.length, 2);
  assert.match(shown, /aria-label="Remove Pho"/);
  const readOnly = renderToStaticMarkup(createElement(StudioData, { spec, state, chosen: ['R-1'] }));
  assert.doesNotMatch(readOnly, /sd-chip-remove/, 'no × where the list cannot be written (Pega\'s template)');
  const sample = renderToStaticMarkup(createElement(StudioData, { spec, state: { ...state, live: false }, chosen: [], remove: () => undefined }));
  assert.match(sample, /Pad thai/, 'the design sample shows as it is');
  assert.doesNotMatch(sample, /sd-chip-remove/);
  // The published data component reads the list from the case (no ×); the exported app writes it on a step.
  const { dataWidget } = await import('./pega-data.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column', children: [{ ...node, source: { ...node.source, parameters: '{"x":"@P .X"}' } }] };
  const widget = dataWidget(design, {}, templateDefaults(design), design.root.children[0]);
  assert.match(widget.files['index.tsx'], /listKeys\(getPConnect\(\)\.getValue\(`\.\$\{spec\.list\.property\}`\), spec\.list\.keyField\)/);
  assert.match(widget.files['index.tsx'], /chosen=\{chosen\} \/>/);
  const { exportReactApp } = await import('./react-export.ts');
  const app = exportReactApp(design);
  const view = Object.entries(app).find(([name]) => name.endsWith('.tsx') && app[name].includes('BoundData'))?.[1] ?? '';
  assert.match(view, /list=\{read\("PairedRecipes"\)\} setList=\{onChange \? set\("PairedRecipes"\) : undefined\}/);
  assert.match(view, /"PairedRecipes":"RecipeID"/, 'the list is submitted under its record key property');
});

test('live data cut to the limit or to one page says how many records there are (Pega totalCount); samples never do', async () => {
  const { StudioData } = await loadRuntime('studio-data-runtime-total');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const spec = dataSpec({ kind: 'list', text: 'Recipes', detail: '', options: {}, source: { ...defaultSource('list'), dataPage: 'D_RecipeList', limit: 2 } });
  const rows = [{ pyLabel: 'A' }, { pyLabel: 'B' }, { pyLabel: 'C' }];
  const draw = (state: object) => renderToStaticMarkup(createElement(StudioData, { spec, state }));
  // Loaded more than the limit (Pega templates load the whole data page): 2 of 3.
  assert.match(draw({ status: 'ready', rows, live: true }), /Showing 2 of 3 records\./);
  // One page of a larger data page (exported app: includeTotalCount): 2 of 40.
  assert.match(draw({ status: 'ready', rows: rows.slice(0, 2), live: true, total: 40 }), /Showing 2 of 40 records\./);
  assert.doesNotMatch(draw({ status: 'ready', rows: rows.slice(0, 2), live: true, total: 2 }), /Showing/);
  assert.doesNotMatch(draw({ status: 'ready', rows, live: false }), /Showing/);
});

test('tables and lists page and filter; search and lightbox read a data page; the simple table binds like Table', () => {
  const list = checkSource('list', { ...defaultSource('list'), dataPage: 'D_RecipeList', pageSize: 10, filters: ['pyLabel', '.Cuisine'] });
  assert.equal(list?.pageSize, 10);
  assert.deepEqual(list?.filters, ['pyLabel', '.Cuisine']);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), pageSize: 0 }), /Rows per page/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), pageSize: 101 }), /Rows per page/);
  assert.throws(() => checkSource('chart', { ...defaultSource('chart'), pageSize: 5 }), /Rows per page/);
  assert.throws(() => checkSource('chart', { ...defaultSource('chart'), filters: ['pyLabel'] }), /Only tables, lists and search/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), filters: ['bad field'] }), /filters/);
  // Paged: the first page is the target's load (its limit), so the limit becomes the page size.
  const spec = dataSpec({ kind: 'list', text: 'Recipes', detail: '', options: {}, source: list });
  assert.equal(spec.pageSize, 10);
  assert.equal(spec.limit, 10);
  assert.deepEqual(spec.filters, ['pyLabel', 'Cuisine']);
  assert.equal(dataSpec({ kind: 'list', text: '', detail: '', options: {}, source: defaultSource('list') }).pageSize, undefined);
  // Search: its text is the placeholder (kept), it has no sample rows; results open their case.
  const search = checkSource('search', { ...defaultSource('search'), dataPage: 'D_RecipeList', action: 'open', filters: ['pyLabel', 'Cuisine'] })!;
  assert.deepEqual(snapshot('search', search, [{ pyLabel: 'Pho' }]), {});
  assert.deepEqual(sampleRows('search', search, 'Search', 'Find a recipe…'), []);
  assert.equal(dataSpec({ kind: 'search', text: 'Recipes', detail: 'Find a recipe…', options: {}, source: search }).caption, 'Find a recipe…');
  // Lightbox: "Caption | https address" lines; anything but https is left out.
  const pictures = checkSource('lightbox', { ...defaultSource('lightbox'), dataPage: 'D_Photos', fields: ['Caption', 'Url'] })!;
  assert.equal(snapshot('lightbox', pictures, [{ Caption: 'Cake', Url: 'https://example.org/cake.jpg' }, { Caption: 'Bad', Url: 'javascript:alert(1)' }]).detail, 'Cake | https://example.org/cake.jpg\nBad');
  assert.deepEqual(sampleRows('lightbox', pictures, '', 'Cake | https://example.org/cake.jpg'), [{ Caption: 'Cake', Url: 'https://example.org/cake.jpg' }]);
  // The simple table: columns with headings, a link column, the same snapshot as Table.
  const table = checkSource('table', { ...defaultSource('table'), dataPage: 'D_CaseList', fields: ['pyID', 'pyLabel'], labels: ['Case', 'Title'], action: 'open', linkColumn: 1 })!;
  assert.equal(snapshot('table', table, [{ pyID: 'C-1', pyLabel: 'One' }]).detail, 'Case, Title\nC-1, One');
  assert.deepEqual(sampleRows('table', table, '', 'Case, Title\nC-1, One'), [{ pyID: 'C-1', pyLabel: 'One' }]);
  assert.equal(dataSpec({ kind: 'table', text: '', detail: '', options: {}, source: table }).linkColumn, 1);
  assert.throws(() => checkSource('table', { ...table, select: 'multi' }), /row selection/i, 'selection and bulk actions stay on Table');
});

test('filters are sent the way Pega\'s own list sends them; paging and filtering go to Pega, else work on the rows in hand', async () => {
  const runtime = await loadRuntime('studio-data-runtime-query');
  const { textFilter, filterRows, pegaQuery, dxQuery, querySelect, StudioData } = runtime;
  // react-sdk-components ListView.js: CONTAINS with ignoreCase, named T1…Tn, joined by the logic.
  assert.deepEqual(textFilter([['pyLabel', ' cake '], ['.Cuisine', '']], 'AND'), { filterConditions: { T1: { lhs: { field: 'pyLabel' }, comparator: 'CONTAINS', rhs: { value: 'cake' }, ignoreCase: true } }, logic: 'T1' });
  assert.equal(textFilter([['pyLabel', 'a'], ['Cuisine', 'b']], 'OR').logic, 'T1 OR T2');
  assert.equal(textFilter([['pyLabel', '']], 'AND'), undefined);
  const rows = [{ pyLabel: 'Lemon cake', Cuisine: 'British' }, { pyLabel: 'Pho', Cuisine: 'Vietnamese' }, { pyLabel: 'Cheesecake', Cuisine: 'American' }];
  assert.deepEqual(filterRows(rows, textFilter([['pyLabel', 'CAKE']], 'AND')).map((row: { pyLabel: string }) => row.pyLabel), ['Lemon cake', 'Cheesecake']);
  assert.equal(filterRows(rows, textFilter([['pyLabel', 'pho'], ['Cuisine', 'american']], 'OR')).length, 2);
  assert.equal(filterRows(rows, textFilter([['pyLabel', 'cake'], ['Cuisine', 'american']], 'AND')).length, 1);
  // Inside Pega: getDataAsync with paging, the filter as the query, and Pega's total count (probe 13).
  const calls: unknown[][] = [];
  (globalThis as { window?: unknown }).window = { PCore: { getDataPageUtils: () => ({ getDataAsync: async (...args: unknown[]) => { calls.push(args); return { data: [rows[2]], totalCount: 7 }; } }) } };
  const filter = textFilter([['pyLabel', 'cake']], 'AND');
  try {
    // Pega refuses a filter without a select (live 26.1.1): the part's fields, filters and its action's key.
    const select = querySelect({ fields: ['pyLabel', '.pxRefObjectInsName'], filters: ['pyLabel'], action: 'assignment' });
    assert.deepEqual(select, [{ field: 'pyLabel' }, { field: 'pxRefObjectInsName' }, { field: 'pzInsKey' }]);
    assert.deepEqual(await pegaQuery('D_RecipeList', 'app/primary_1', { Status: 'Open' }, select)({ pageNumber: 2, pageSize: 5, filter }), { rows: [rows[2]], total: 7 });
    assert.deepEqual(calls[0], ['D_RecipeList', 'app/primary_1', { Status: 'Open' }, { pageNumber: 2, pageSize: 5 }, { filter, select }, { additionalApiParams: { includeTotalCount: true } }]);
    await pegaQuery('D_RecipeList', 'app/primary_1', {})({ pageNumber: 1, pageSize: 5 });
    assert.equal(calls[1][4], null, 'no filter: no query');
  } finally { delete (globalThis as { window?: unknown }).window; }
  // Exported app: POST data_views with paging, includeTotalCount and query.filter.
  const sent: unknown[][] = [];
  const result = await dxQuery(async (...args: unknown[]) => { sent.push(args); return { status: 200, data: { data: [rows[0]], totalCount: 3 }, eTag: '' }; }, 'D_RecipeList', {}, [{ field: 'pyLabel' }])({ pageNumber: 3, pageSize: 1, filter });
  assert.deepEqual(sent[0], ['POST', 'data_views/D_RecipeList', { dataViewParameters: {}, includeTotalCount: true, paging: { pageNumber: 3, pageSize: 1 }, query: { filter, select: [{ field: 'pyLabel' }] } }]);
  assert.deepEqual(result, { rows: [rows[0]], total: 3 });
  await assert.rejects(dxQuery(async () => ({ status: 400, data: {}, eTag: '' }), 'D_RecipeList', {})({ pageNumber: 1, pageSize: 5, filter }), /Allow querying/);
  // Drawn: a paged list says which page it is on; a search asks first; a lightbox shows its picture and thumbnails.
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const paged = dataSpec({ kind: 'list', text: 'Recipes', detail: '', options: {}, source: { ...defaultSource('list'), fields: ['pyLabel', 'Cuisine'], pageSize: 2, filters: ['Cuisine'] } });
  const html = renderToStaticMarkup(createElement(StudioData, { spec: paged, state: { status: 'ready', rows, live: true } }));
  assert.match(html, /Page 1 of 2/);
  assert.match(html, /aria-label="Filter by Cuisine"/);
  assert.match(html, /Lemon cake/);
  assert.doesNotMatch(html, /Cheesecake/, 'one page at a time');
  assert.doesNotMatch(html, /Showing/, 'paged: the pager says it, not "Showing n of m"');
  const searchSpec = dataSpec({ kind: 'search', text: 'Find recipes', detail: 'Recipe name…', options: {}, source: { ...defaultSource('search'), fields: ['pyLabel', 'Cuisine'] } });
  const searchHtml = renderToStaticMarkup(createElement(StudioData, { spec: searchSpec, state: { status: 'ready', rows, live: true } }));
  assert.match(searchHtml, /role="search"/);
  assert.match(searchHtml, /placeholder="Recipe name…"/);
  assert.match(searchHtml, /Type what you are looking for/);
  assert.doesNotMatch(searchHtml, /Lemon cake/, 'no results before a search');
  const gallery = dataSpec({ kind: 'lightbox', text: 'Photos', detail: '', options: {}, source: { ...defaultSource('lightbox'), fields: ['Caption', 'Url'] } });
  const galleryHtml = renderToStaticMarkup(createElement(StudioData, { spec: gallery, state: { status: 'ready', rows: [{ Caption: 'Cake', Url: 'https://example.org/cake.jpg' }, { Caption: 'Bad', Url: 'javascript:alert(1)' }], live: true } }));
  assert.match(galleryHtml, /<img src="https:\/\/example.org\/cake.jpg" alt="Cake"\/>/);
  assert.doesNotMatch(galleryHtml, /javascript:/);
  assert.match(galleryHtml, /1 \/ 2/);
});

test('Table selection belongs to one list: a new data page or parameters start it again; keyless rows cannot join a bulk action', async () => {
  const { scopeOf, pickableId } = await loadRuntime('studio-data-runtime-scope');
  assert.equal(scopeOf(JSON.stringify(['ctx', 'D_Cases', { Cuisine: 'Thai' }, 0])), scopeOf(JSON.stringify(['ctx', 'D_Cases', { Cuisine: 'Thai' }, 3])), 'a reload (counter) keeps the scope');
  assert.notEqual(scopeOf(JSON.stringify(['ctx', 'D_Cases', { Cuisine: 'Thai' }, 0])), scopeOf(JSON.stringify(['ctx', 'D_Cases', { Cuisine: 'Thai food' }, 0])), 'other parameters, another list');
  assert.equal(pickableId({ Name: 'no key' }, undefined, true), '', 'a bulk action needs the case key');
  assert.notEqual(pickableId({ Name: 'no key' }, undefined, false), '', 'selection alone keeps keyless rows by content');
  assert.equal(pickableId({ pzInsKey: 'W C-1' }, undefined, true), 'W C-1');
});

test('review A7: the runtimes\' own error words go through the part\'s translate, then get their values', async () => {
  const runtime = await loadRuntime('studio-data-runtime-words');
  const { WordsError, failureOf, shownMessage, pegaQuery, dxQuery, StudioData, parseParameters } = runtime;
  const german: Record<string, string> = { '{0} did not return a list.': '{0} hat keine Liste geliefert.', '{0}: HTTP {1}.': '{0}: HTTP-Fehler {1}.', 'This works inside Pega only.': 'Das geht nur in Pega.', 'Unable to load data. Check the data page, parameters and access.': 'Daten nicht geladen.', 'Data page parameters must be a JSON object.': 'Parameter müssen ein JSON-Objekt sein.' };
  const say = (text: string) => german[text] ?? text;
  const error = new WordsError('{0} did not return a list.', ['D_Recipes']);
  assert.equal(error.message, 'D_Recipes did not return a list.', 'the message stays the English text');
  const state = failureOf(error, 'unused');
  assert.equal(shownMessage(state, say), 'D_Recipes hat keine Liste geliefert.');
  assert.equal(shownMessage(state), 'D_Recipes did not return a list.');
  // Pega's own message (already in the reader's language) is shown as it is; nothing thrown at all: the part's words.
  assert.deepEqual(failureOf(new Error('Zugriff verweigert'), 'x'), { message: 'Zugriff verweigert' });
  assert.equal(shownMessage(failureOf('nothing', 'Unable to load data. Check the data page, parameters and access.'), say), 'Daten nicht geladen.');
  // The loaders throw them.
  (globalThis as { window?: unknown }).window = {};
  try { await assert.rejects(pegaQuery('D_Recipes', 'app/primary', {})({ pageNumber: 1, pageSize: 5 }), (thrown: { words?: string }) => thrown.words === 'This works inside Pega only.'); } finally { delete (globalThis as { window?: unknown }).window; }
  await assert.rejects(dxQuery(async () => ({ status: 500, data: {}, eTag: '' }), 'D_Recipes', {})({ pageNumber: 1, pageSize: 5 }), (thrown: { words?: string; args?: unknown[] }) => thrown.words === '{0}: HTTP {1}.' && JSON.stringify(thrown.args) === '["D_Recipes",500]');
  assert.throws(() => parseParameters('[1]'), (thrown: { words?: string }) => thrown.words === 'Data page parameters must be a JSON object.');
  // Drawn in the reader's language.
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const spec = dataSpec({ kind: 'list', text: 'Recipes', detail: '', options: {}, source: { ...defaultSource('list'), fields: ['pyLabel'] } });
  const html = renderToStaticMarkup(createElement(StudioData, { spec, state: { status: 'error', rows: [], live: true, ...state }, t: say }));
  assert.match(html, /role="alert">D_Recipes hat keine Liste geliefert\.</);
  // The published data part (pega-data.ts) throws the same words.
  const source = readFileSync(new URL('./pega-data.ts', import.meta.url), 'utf8');
  assert.match(source, /throw new WordsError\('\{0\} did not return a list\.', \[name\]\)/);
});

test('review A7: the record layout translates its own error words', async () => {
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-record-runtime-words.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioRecord.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { recordFailure, fillWords, dxRecordLoader, pegaRecordLoader } = await import(out.href);
  await assert.rejects(dxRecordLoader(async () => ({ status: 403, data: {} }))({ mode: 'repeat', dataPage: 'D_Recipes', limit: 5 }, {}), (thrown: { words?: string; args?: unknown[] }) => thrown.words === '{0}: HTTP {1}. Check the sign-in and access to the data page.' && JSON.stringify(thrown.args) === '["D_Recipes",403]');
  (globalThis as { window?: unknown }).window = {};
  try { await assert.rejects(pegaRecordLoader()({ mode: 'single', dataPage: 'D_Recipe', limit: 1 }, {}), (thrown: { words?: string }) => thrown.words === 'Records load inside Pega only.'); } finally { delete (globalThis as { window?: unknown }).window; }
  assert.deepEqual(recordFailure(new Error('Zugriff verweigert')), { message: 'Zugriff verweigert' }, 'Pega\'s own message stays as it is');
  const failed = recordFailure(Object.assign(new Error('D_Recipes did not return a list.'), { words: '{0} did not return a list.', args: ['D_Recipes'] }));
  const german: Record<string, string> = { '{0} did not return a list.': '{0} hat keine Liste geliefert.' };
  assert.equal(fillWords(german[failed.words] ?? failed.words, failed.args), 'D_Recipes hat keine Liste geliefert.');
  assert.deepEqual(recordFailure(undefined), { words: 'The record could not be read.', args: [] });
});

test('a failed PCore data call shows Pega\'s own message or the part\'s words, never the HTTP library\'s English (live 2026-12-05)', async () => {
  const runtime = await loadRuntime('studio-data-runtime-pega-failure');
  const { pegaFailure, pegaData, failureOf, shownMessage } = runtime;
  const german: Record<string, string> = { '{0}: HTTP {1}.': '{0}: HTTP-Fehler {1}.' };
  const say = (text: string) => german[text] ?? text;
  // What PCore's getDataAsync rejected with on 26.1.1 for a data page that does not exist (an AxiosError).
  const axios = Object.assign(new Error('Request failed with status code 404'), { name: 'AxiosError', status: 404, response: { status: 404, data: { errorClassification: 'Resource not found', localizedValue: 'The resource cannot be found.' } } });
  assert.equal(shownMessage(failureOf(pegaFailure(axios, 'D_Missing'), 'x'), say), 'D_Missing: The resource cannot be found.', 'Pega\'s own localized message');
  const bare = Object.assign(new Error('Request failed with status code 500'), { response: { status: 500 } });
  assert.equal(shownMessage(failureOf(pegaFailure(bare, 'D_Missing'), 'x'), say), 'D_Missing: HTTP-Fehler 500.', 'the part\'s words, translated, values after');
  const own = new runtime.WordsError('{0} did not return a list.', ['D_A']);
  assert.equal(pegaFailure(own, 'D_A'), own, 'the part\'s own failure is kept');
  await assert.rejects(pegaData('D_Missing', async () => { throw axios; }), (error: Error) => error.message === 'D_Missing: The resource cannot be found.');
  assert.equal(await pegaData('D_A', async () => 7), 7);
  // The record layout runtime has the same.
  const record = readFileSync(new URL('./runtime/StudioRecord.tsx', import.meta.url), 'utf8');
  assert.match(record, /export function pegaFailure/);
  assert.doesNotMatch(record, /await utils\.get(Page)?DataAsync/, 'every PCore data call in the record runtime goes through pegaData');
});

test('a data part\'s colours come after the shared stylesheet; with the app\'s Pega theme they follow the page (dark mode, live 2026-12-07)', async () => {
  const { dataWidget } = await import('./pega-data.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const table = { ...createNode('datatable'), id: 'cases', source: { ...defaultSource('datatable'), dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID'], labels: ['Case'] } };
  design.root.children = [table];
  const own = dataWidget(design, { foreground: '#112233' }, templateDefaults(design), table).files['styles.ts'];
  // The shared stylesheet declares .sd defaults too: the part's own rule must come last to win.
  assert.ok(own.indexOf('${STUDIO_DATA_CSS}') < own.indexOf('--sd-fg: #112233'), 'design colours after the shared stylesheet');
  const theme = dataWidget(design, { foreground: '#112233' }, { ...templateDefaults(design), look: 'theme' }, table).files['styles.ts'];
  assert.match(theme, /--sd-fg: currentColor;/);
  assert.match(theme, /--sd-bg: transparent;/);
  assert.match(theme, /--sd-soft: color-mix\(in srgb, currentColor 8%, transparent\);/);
  assert.ok(!theme.includes('#112233'), 'no fixed design text colour under the theme look');
});

test('"Rows only after a filter is filled": tables and lists with filter boxes read nothing until a box has a value', async () => {
  // Model: a table and list setting; it reaches the runtime spec only with filter boxes.
  const table = checkSource('datatable', { ...defaultSource('datatable'), dataPage: 'D_CaseList', filters: ['pyLabel'], filterFirst: true })!;
  assert.equal(table.filterFirst, true);
  assert.throws(() => checkSource('chart', { ...defaultSource('chart'), filterFirst: true }), /table and list setting/);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), filterFirst: 'yes' }), /table and list setting/);
  assert.equal(checkSource('list', { ...defaultSource('list'), filterFirst: false })!.filterFirst, undefined);
  const spec = dataSpec({ kind: 'datatable', text: 'Cases', detail: '', options: {}, source: table });
  assert.equal(spec.filterFirst, true);
  assert.equal(dataSpec({ kind: 'datatable', text: 'Cases', detail: '', options: {}, source: { ...table, filters: undefined } }).filterFirst, undefined, 'no filter box: off');
  // First load: with a query nothing is read (an empty list, no request); without one the target's load stays.
  const { StudioData, firstLoad, waitsForFilter } = await loadRuntime('studio-data-runtime-filter-first');
  let reads = 0;
  const load = async () => { reads += 1; return rows; };
  const query = async () => ({ rows: [rows[0]], total: 1 });
  const first = firstLoad(spec, load, query);
  assert.deepEqual(await first(), []);
  assert.equal(reads, 0, 'the data page is not read');
  assert.equal(firstLoad(spec, load, undefined), load, 'rows in hand only: the load stays');
  assert.equal(firstLoad({ ...spec, filterFirst: undefined }, load, query), load);
  assert.equal(firstLoad(spec, null, query), null);
  assert.equal(waitsForFilter({ kind: 'search', filters: ['pyLabel'], filterFirst: true }), false, 'a search already waits for its box');
  // Drawn: the prompt instead of rows (also rows already in hand); the filter boxes stay.
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const html = renderToStaticMarkup(createElement(StudioData, { spec, state: { status: 'ready', rows, live: true } }));
  assert.match(html, /Fill a filter to see rows\./);
  assert.match(html, /aria-label="Filter by/);
  assert.doesNotMatch(html, /Loan/, 'no rows before a filter');
  const off = renderToStaticMarkup(createElement(StudioData, { spec: { ...spec, filterFirst: undefined }, state: { status: 'ready', rows, live: true } }));
  assert.match(off, /Loan/);
  assert.doesNotMatch(off, /Fill a filter/);
  // The generated targets take their first load through firstLoad.
  assert.match(STUDIO_DATA_TSX, /export function firstLoad/);
});

test('a chart groups data page rows per Label: counted or summed, largest first; one bar per row by default', async () => {
  const { chartPoints, checkSource, snapshot, defaultSource, dataSpec } = await import('./data-source.ts');
  const rows = [{ S: 'Open', A: '100' }, { S: 'Closed', A: '50' }, { S: 'Open', A: '25' }, { S: 'Open', A: '' }];
  assert.deepEqual(chartPoints(rows, ['S', 'A'], 'count'), [{ label: 'Open', value: 3 }, { label: 'Closed', value: 1 }]);
  assert.deepEqual(chartPoints([{ S: 'A', A: '1' }, { S: 'B', A: '1' }, { S: 'B', A: '1' }], ['S', 'A'], 'count').map(point => point.label), ['B', 'A'], 'largest first');
  const { aggregate } = await import('./data-source.ts');
  assert.equal(aggregate(rows, { aggregate: 'average', fields: ['A'] }), 175 / 3, 'an average skips rows without a value');
  assert.deepEqual(chartPoints(rows, ['S', 'A'], 'sum'), [{ label: 'Open', value: 125 }, { label: 'Closed', value: 50 }]);
  assert.equal(chartPoints(rows, ['S', 'A']).length, 3, 'a row without a value is left out, as before');
  const source = { ...defaultSource('chart'), dataPage: 'D_X', fields: ['S', 'A'], group: 'count' as const, limit: 500 };
  assert.equal(snapshot('chart', source, rows).detail, 'Open, 3\nClosed, 1');
  assert.equal(dataSpec({ kind: 'chart', text: '', detail: '', options: {}, source }).group, 'count');
  assert.equal(dataSpec({ kind: 'datatable', text: '', detail: '', options: {}, source: { ...source, group: undefined } }).group, undefined);
  assert.throws(() => checkSource('chart', { ...source, group: 'average' }), /chart setting/);
  assert.throws(() => checkSource('datatable', { ...source }), /chart setting/);
  assert.equal(checkSource('chart', source)?.group, 'count');
});

test('cell colours: one line per column, values and number comparisons (forum t/14375)', () => {
  const rules = cellToneRules('Status: Approved=success, Rejected=urgent\nAmount: >=1000=urgent, >100=warn, <0=info\nbad line\nX: =nothing, ><5=warn, 3=purple');
  assert.deepEqual(rules.map(rule => [rule.column, rule.op, rule.value, rule.tone]), [
    ['Status', '=', 'Approved', 'success'], ['Status', '=', 'Rejected', 'urgent'],
    ['Amount', '>=', '1000', 'urgent'], ['Amount', '>', '100', 'warn'], ['Amount', '<', '0', 'info'],
  ], 'unknown tones, empty values and broken comparisons are dropped');
  assert.equal(cellToneOf(rules, 'status', ' approved '), 'success', 'header and value ignore case and spaces');
  assert.equal(cellToneOf(rules, 'Amount', '1,200'), 'urgent', 'the first rule that holds wins');
  assert.equal(cellToneOf(rules, 'Amount', '500'), 'warn');
  assert.equal(cellToneOf(rules, 'Amount', '50'), undefined);
  assert.equal(cellToneOf(rules, 'Amount', 'n/a'), undefined, 'text is no number');
  assert.equal(cellToneOf(rules, 'Amount', ''), undefined, 'an empty cell is not 0');
  assert.deepEqual(cellToneRules(undefined), []);
});

test('table look: the runtime spec carries sticky headers, cell colours by column and plain status (forum t/14507, t/14375)', async () => {
  const node = { kind: 'datatable' as const, text: 'Claims', detail: '', options: { stickyHeader: true, statusBadges: false, cellTones: 'Status: Open=warn\nPayout: >1000=urgent\nNot a column: x=success' }, source: { ...defaultSource('datatable'), dataPage: 'D_Claims', fields: ['pyID', 'pyStatusWork', '.Payout'], labels: ['ID', 'Status', 'Payout'] } };
  const spec = dataSpec(node);
  assert.equal(spec.stickyHeader, true);
  assert.equal(spec.plainStatus, true);
  assert.deepEqual(spec.cellTones, [{ index: 1, column: 'Status', op: '=', value: 'Open', tone: 'warn' }, { index: 2, column: 'Payout', op: '>', value: '1000', tone: 'urgent' }], 'a column by its header or its property; unknown columns left out');
  assert.equal(dataSpec({ ...node, options: {} }).stickyHeader, undefined, 'off by default');
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime-tones.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { cellTone, StudioData } = await import(out.href);
  assert.equal(cellTone(spec.cellTones, 2, '1500'), 'sd-bad');
  assert.equal(cellTone(spec.cellTones, 2, '900'), '');
  assert.equal(cellTone(spec.cellTones, 1, 'open'), 'sd-warn');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const rows = [{ pyID: 'M-1', pyStatusWork: 'Open', Payout: 1500 }, { pyID: 'M-2', pyStatusWork: 'Resolved', Payout: 20 }];
  const html = renderToStaticMarkup(createElement(StudioData, { spec, state: { status: 'ready', rows, live: true }, act: () => undefined }));
  assert.match(html, /sd-sticky/);
  assert.match(html, /role="region"/, 'the scrolling box can be reached by keyboard and is named');
  assert.match(html, /sd-bad[^>]*>1500|sd-bad[^>]*>1,500/);
  assert.doesNotMatch(html, /sd-[a-z]+[^>]*>Resolved/, 'plain status: no badge without a rule');
  const plain = renderToStaticMarkup(createElement(StudioData, { spec: dataSpec({ ...node, options: {} }), state: { status: 'ready', rows, live: true }, act: () => undefined }));
  assert.doesNotMatch(plain, /sd-sticky/);
});

test('table look on the canvas: sticky header and cell colour badges in the static markup', () => {
  const base = createNode('datatable');
  const markup = richMarkup({ ...base, text: 'Claims', detail: 'ID, Status, Payout\nM-1, Open, 1500\nM-2, Resolved, 20', options: { ...base.options, stickyHeader: true, cellTones: 'Payout: >1000=urgent' } });
  assert.match(markup, /sticky top-0/);
  assert.match(markup, /bg-destructive\/15[^>]*>1500/);
  assert.doesNotMatch(markup, /bg-destructive\/15[^>]*>20</);
});

test('cell colours can be typed in the inspector: comparisons pass the option check, a semicolon starts the next column', () => {
  const saved = checkOptions('datatable', { cellTones: 'Status: Open=warn; Amount: >1000=urgent, <=0=info' });
  assert.equal(saved.cellTones, 'Status: Open=warn; Amount: >1000=urgent, <=0=info');
  assert.deepEqual(cellToneRules(saved.cellTones).map(rule => `${rule.column} ${rule.op} ${rule.value} ${rule.tone}`), ['Status = Open warn', 'Amount > 1000 urgent', 'Amount <= 0 info']);
  assert.deepEqual(cellToneRules('Status: a<b=warn, x>y=urgent'), [], 'a value with < or > is no comparison and no value');
  assert.throws(() => checkOptions('datatable', { cellTones: 'Status: "Open"=warn' }), /Cell colours/);
});

test('a published widget keeps the table look and finds a cell colour rule by its column name (App Studio can reorder columns)', async () => {
  const node = { kind: 'datatable' as const, text: 'Claims', detail: '', options: { stickyHeader: true, cellTones: 'Payout: >1000=urgent' }, source: { ...defaultSource('datatable'), dataPage: 'D_Claims', fields: ['pyID', '.Payout'], labels: ['ID', 'Payout'] } };
  const spec = dataSpec(node);
  assert.deepEqual(spec.cellTones, [{ index: 1, column: 'Payout', op: '>', value: '1000', tone: 'urgent' }]);
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime-reorder.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { StudioData, cellTone } = await import(out.href);
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  // App Studio put Payout first (Pega's DATASOURCE renames properties to column1…N, the labels stay).
  const moved = { ...spec, fields: ['column1', 'column2'], labels: ['Payout', 'ID'] };
  const html = renderToStaticMarkup(createElement(StudioData, { spec: moved, state: { status: 'ready', rows: [{ column1: 2000, column2: 'M-1' }], live: true }, act: () => undefined }));
  assert.match(html, /sd-bad[^>]*>2000/);
  assert.equal(cellTone('x', 0, '5'), '', 'not a list: no colour, no crash');
  assert.equal(cellTone([null, { index: 0, op: '=', value: '5', tone: 'purple' }], 0, '5'), '', 'unknown shapes are skipped');
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('datatable'), text: 'Claims', options: { ...createNode('datatable').options, ...node.options }, source: node.source }];
  const [widget] = exportBoundComponents(parseDesign(design), {}, { organization: 'Qa', library: 'Forms', name: 'Claims', label: 'Claims', columns: 1 });
  assert.match(widget.files['index.tsx'], /"stickyHeader": ?true/, 'the widget carries the look');
  assert.match(widget.files['index.tsx'], /"column": ?"Payout"/);
});

test('icons with the colours (community research R2, WCAG 1.4.1): each coloured cell gets its tone icon in the canvas, the spec and the live runtime', async () => {
  const base = createNode('datatable');
  const options = { ...base.options, cellTones: 'Payout: >1000=urgent; Status: Open=success, Held=pending', cellIcons: true };
  const markup = richMarkup({ ...base, text: 'Claims', detail: 'ID, Status, Payout\nM-1, Open, 1500\nM-2, Held, 20', options });
  assert.match(markup, /bg-destructive\/15[^>]*><svg[^>]*aria-hidden="true"[^>]*><path d="M18 6 6 18M6 6l12 12"\/><\/svg>1500/);
  assert.match(markup, /bg-success\/15[^>]*><svg[^>]*><path d="M20 6 9 17l-5-5"\/><\/svg>Open/);
  assert.match(markup, /<svg[^>]*><circle cx="12" cy="12" r="9"\/><path d="M12 7v5l3 2"\/><\/svg>Held/);
  assert.doesNotMatch(richMarkup({ ...base, text: 'Claims', detail: 'ID, Payout\nM-1, 1500', options: { ...options, cellIcons: false } }), /<svg[^>]*><path d="M18 6 6 18/);
  const node = { kind: 'datatable' as const, text: 'Claims', detail: '', options: { cellIcons: true, cellTones: 'Payout: >1000=warn' }, source: { ...defaultSource('datatable'), dataPage: 'D_Claims', fields: ['pyID', '.Payout'], labels: ['ID', 'Payout'] } };
  const spec = dataSpec(node);
  assert.equal(spec.cellIcons, true);
  assert.equal(dataSpec({ ...node, options: { cellIcons: true } }).cellIcons, undefined, 'no colours, no icons');
  assert.equal(dataSpec({ ...node, options: { cellTones: 'Payout: >1000=warn' } }).cellIcons, undefined, 'off by default');
  const ts = await import('typescript');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const out = new URL('../node_modules/.cache/studio-data-runtime-icons.test.mjs', import.meta.url);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  const { StudioData, cellToneName, rowNumber } = await import(out.href);
  assert.equal(cellToneName(spec.cellTones, 1, '1500'), 'warn');
  assert.equal(cellToneName(spec.cellTones, 1, '20'), '');
  // However a page writes its numbers, the two copies read them the same.
  for (const [text, number] of [['1206.5', 1206.5], ['1.206,50', 1206.5], ['1,206.50', 1206.5], ['1,206', 1206], ['12,5', 12.5], ['1.206', 1.206], ['1.206.000', 1206000], ['1 206,5', 1206.5], ['-3', -3], ['12,34,567.5', 1234567.5], ['.5', 0.5], ['1e5', 100000], ['+5', 5], ['\u22125', -5]] as const) { assert.equal(rowNumber(text), number, text); assert.equal(richNumber(text), number, text); }
  for (const text of ['', '-', 'abc', 'R-1', '2027-01-01', '12.05.2026', '192.168.1.1', '1.2.3', '12,345.678.9']) { assert.ok(Number.isNaN(rowNumber(text)), text); assert.ok(Number.isNaN(richNumber(text)), text); }
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const rows = [{ pyID: 'M-1', Payout: 1500 }, { pyID: 'M-2', Payout: 20 }];
  const html = renderToStaticMarkup(createElement(StudioData, { spec, state: { status: 'ready', rows, live: true }, act: () => undefined }));
  assert.match(html, /sd-warn"><svg class="sd-tone-icon"[^>]*aria-hidden="true"[^>]*>(<path d="[^"]+"><\/path>){2}<\/svg>1,?500/);
  assert.doesNotMatch(html, /style=/, 'no inline style (Pega\'s content policy)');
  const without = renderToStaticMarkup(createElement(StudioData, { spec: { ...spec, cellIcons: undefined }, state: { status: 'ready', rows, live: true }, act: () => undefined }));
  assert.doesNotMatch(without, /sd-tone-icon/);
});
