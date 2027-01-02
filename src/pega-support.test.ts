import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode } from './studio.ts';
import { checkDesign } from './guidelines.ts';
import { guardrailLine, liveUpdateNote, liveUpdateNotes, partLevel, pegaSupport, supportLabel, unverifiedFeatures, pegaAdvice, pegaWaySince, pegaWays } from './pega-support.ts';
import { exportFormTemplate, templateDefaults, templateRegions } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { fieldGroupChecklist } from './pega-setup.ts';

test('a case preview bound to a case ID property shows that case live: Pega template, exported app, runtime key', async () => {
  const preview = { ...createNode('casepreview'), property: 'OtherCase', options: { ...createNode('casepreview').options, panel: true } };
  assert.equal(pegaSupport(createNode('casepreview')).level, 'needs');
  assert.equal(pegaSupport(preview).level, 'live');
  assert.match(pegaSupport(preview).note, /\.OtherCase/);
  const { requirementsOf } = await import('./pega-requirements.ts');
  assert.deepEqual(requirementsOf(preview).map(item => item.id), [], 'bound: in place, no 26.1 preview panel needed');
  assert.deepEqual(requirementsOf({ ...preview, property: '' } as never).map(item => item.id), ['previewpanel']);
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [preview] } };
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  assert.match(files['index.tsx'], /<CaseLive spec=\{\{"kind":"casepreview".*"property":"OtherCase"\}\} getPConnect=\{getPConnect\} \/>/);
  assert.ok(files['StudioCaseLive.tsx'].includes('function PreviewView'));
  assert.ok(!Object.keys(files).some(name => name.startsWith('EmbeddedPreview')), 'not the PreviewPanel sample');
  // The key the runtime loads: a full key as it is, a business ID of the open case's type, nothing when empty.
  const { transpileModule, ModuleKind, ScriptTarget } = await import('typescript');
  const { STUDIO_CASE_LIVE_TSX } = await import('./runtime/studio-case-live-source.ts');
  const { STUDIO_CASE_TSX } = await import('./runtime/studio-case-source.ts');
  for (const [source, name] of [[STUDIO_CASE_LIVE_TSX, 'previewKey'], [STUDIO_CASE_TSX, 'previewCaseKey']]) {
    const code = new RegExp(`export function ${name}[\\s\\S]*?\\n}\\n`).exec(source)![0].replace('export ', '');
    const key = new Function(`${transpileModule(code, { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2020 } }).outputText}; return ${name};`)() as (value: unknown, open: string) => string;
    assert.equal(key('rc-12', 'MYORG-APP-WORK-CASE RC-1'), 'MYORG-APP-WORK-CASE RC-12', name);
    assert.equal(key('MYORG-APP-WORK-OTHER O-3', 'MYORG-APP-WORK-CASE RC-1'), 'MYORG-APP-WORK-OTHER O-3');
    assert.equal(key('', 'MYORG-APP-WORK-CASE RC-1'), '');
    assert.equal(key({ nested: 1 }, 'MYORG-APP-WORK-CASE RC-1'), '');
  }
  // Exported app on a Pega backend: the case widget gets the property and the case page can look the case up.
  const { exportReactApp } = await import('./react-export.ts');
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /<CaseWidget node=\{CASE_NODES\[/);
  assert.match(view, /"property": "OtherCase"/);
  assert.ok(STUDIO_CASE_TSX.includes("node.kind === 'casepreview' && node.property && live?.info && live.lookup"));
  const { portalAppSource } = await import('./portal-export.ts');
  assert.match(portalAppSource({ name: 'X', caseTypeID: 'A-B-Work-C', stages: [] }, [], [], '', '', { home: false, casePage: true }), /lookup: async key => \{ const result = await dx\('cases\/'/);
});

test('articles, guidance, interaction and call pop are live components: unbound they need data, a data page / {.Property} make them live', async () => {
  assert.equal(pegaSupport(createNode('articles')).level, 'needs');
  assert.equal(partLevel(createNode('articles')).level, 'custom', 'not a mockup any more');
  assert.match(pegaSupport(createNode('articles')).note, /once bound to a list data page with a link field \(Data section → Data source\)/);
  const articles = { ...createNode('articles'), source: { dataPage: 'D_Articles' } as never };
  assert.equal(pegaSupport(articles).level, 'live');
  assert.equal(partLevel(articles).level, 'custom');
  const guidance = createNode('guidance');
  assert.equal(pegaSupport(guidance).level, 'needs');
  const bound = { ...guidance, text: 'Next best action for {.CustomerName}' };
  assert.equal(pegaSupport(bound).level, 'live');
  assert.equal(partLevel(bound).level, 'custom');
  assert.equal(pegaSupport({ ...createNode('mailcompose'), text: '{.Caller}' }).level, 'mockup', 'the other mockups stay mockups');
  // An interaction's facts and a call pop's caller lines take case values the same way.
  assert.equal(pegaSupport(createNode('callpop')).level, 'needs');
  assert.equal(partLevel(createNode('callpop')).level, 'custom');
  assert.equal(partLevel(createNode('aicoach')).level, 'mockup', 'GenAI coach stays a mockup');
  assert.match(pegaSupport(createNode('interaction')).note, /write \{\.Property\} in its text or lines/);
  const caller = { ...createNode('callpop'), text: '{.CustomerName}', detail: '{.Phone}\nAbout {.pyID}' };
  assert.equal(pegaSupport(caller).level, 'live');
  assert.match(pegaSupport(caller).note, /Accept and Decline stay a picture/);
  const facts = { ...createNode('interaction'), detail: 'Customer | {.CustomerName}\nChannel | Phone' };
  assert.equal(pegaSupport(facts).level, 'live');
  // In the exported app their lines are filled from the case like any text.
  const { exportReactApp: exportApp } = await import('./react-export.ts');
  const view = exportApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [caller, facts] } })['src/StudioView.tsx'];
  assert.equal(view.match(/filledMarkup\(CASE_NODES/g)?.length, 2);
  // Exported app: the case values fill the placeholders at run time (rich parts without a library component).
  const { exportReactApp } = await import('./react-export.ts');
  const files = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [bound] } });
  assert.match(files['src/StudioView.tsx'], /dangerouslySetInnerHTML=\{\{ __html: filledMarkup\(CASE_NODES\["[^"]+"\], read\) \}\}/);
  assert.match(files['src/StudioView.tsx'], /import \{ filledMarkup \} from '\.\/StudioCase';/);
  assert.ok(files['src/rich.ts'] && files['src/StudioCase.tsx'].includes('export function filledMarkup'));
});

test('a classification marking bound to a property shows the case value in the template and the exported app', async () => {
  const marking = { ...createNode('classification'), text: 'Confidential', property: 'Sensitivity' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [marking] } };
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const config = JSON.parse(files['config.json']);
  const flat = (entries: { name?: string; format?: string; properties?: unknown[] }[]): { name?: string; format?: string }[] => entries.flatMap(entry => [entry, ...(Array.isArray(entry.properties) ? flat(entry.properties as never) : [])]);
  const setting = flat(config.properties).find(entry => /^marking.*Value$/.test(entry.name ?? ''));
  assert.equal(setting?.format, 'PROPERTY');
  assert.equal(config.defaultConfig[setting!.name!], '@P .Sensitivity');
  const source = Object.entries(files).find(([name]) => /^EmbeddedMarking.*\.tsx$/.test(name))![1];
  assert.match(source, /const marking = value === undefined \|\| value === null \|\| String\(value\)\.trim\(\) === '' \? label : String\(value\);/);
  assert.match(source, /<ClassificationMarking label=\{marking\}/);
  // Unbound: no property setting.
  const plain = exportFormTemplate({ ...design, root: { ...design.root, children: [{ ...marking, property: '' }] } }, resolveTheme(design.theme), templateDefaults(design));
  assert.ok(!flat(JSON.parse(plain['config.json']).properties).some(entry => /^marking.*Value$/.test(entry.name ?? '')));
  const { exportReactApp } = await import('./react-export.ts');
  assert.match(exportReactApp(design)['src/StudioView.tsx'], /filledMarkup\(CASE_NODES\[/);
});

test('a field group list bound to a page list is Pega\'s own field group in a region of its own', () => {
  const group = { ...createNode('fieldgroups'), text: 'Ingredients', property: 'Ingredients' };
  assert.equal(pegaSupport(createNode('fieldgroups')).level, 'needs');
  assert.equal(partLevel(createNode('fieldgroups')).level, 'custom');
  assert.equal(pegaSupport(group).level, 'needs');
  assert.equal(partLevel(group).level, 'pega');
  assert.match(partLevel(group).note, /page list \.Ingredients shown as a field group/);
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [group] } };
  const region = templateRegions(design).find(entry => entry.nodeId === group.id)!;
  assert.equal(region.label, 'Ingredients (.Ingredients)');
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const config = JSON.parse(files['config.json']);
  assert.ok(config.properties.some((entry: { name: string; format: string }) => entry.name === region.name && entry.format === 'CONTENTPICKER'));
  // The design is drawn in the region until Pega's field group is placed there.
  assert.match(files['index.tsx'], new RegExp(`renderRegion\\("${region.name}", "Ingredients \\(\\.Ingredients\\)", <StaticPart`));
  const checklist = fieldGroupChecklist(design, 'UploadPhotos');
  assert.match(checklist, /region "Ingredients \(\.Ingredients\)" → Add → Fields → Ingredients \(the page list\) → its gear → Display as: Repeating view \(Record label source/);
  assert.equal(fieldGroupChecklist({ ...design, root: { ...design.root, children: [createNode('fieldgroups')] } }, 'X'), '');
  // Unbound: no region, still a picture.
  assert.equal(templateRegions({ ...design, root: { ...design.root, children: [createNode('fieldgroups')] } }).length, 0);
});

test('pictures and mockups are named as such; fields, content and bound data are not', () => {
  assert.equal(pegaSupport(createNode('input')).level, 'works');
  assert.equal(pegaSupport(createNode('heading')).level, 'works');
  assert.equal(pegaSupport(createNode('tabs')).level, 'works');
  // Step 4 (2026-11-24): the board is live once bound to a data page; pagination is only a picture (retired from the palette 2026-11-29).
  assert.equal(pegaSupport(createNode('kanban')).level, 'needs');
  assert.equal(pegaSupport(createNode('pagination')).level, 'picture');
  assert.equal(pegaSupport(createNode('attachments')).level, 'live');
  assert.match(pegaSupport(createNode('attachments')).note, /download and add files/);
  assert.equal(pegaSupport(createNode('mailcompose')).level, 'mockup');
  assert.equal(pegaSupport({ ...createNode('datatable'), source: { dataPage: 'D_RecipeList' } as never }).level, 'live');
  assert.equal(pegaSupport({ ...createNode('gauge'), property: 'Servings' }).level, 'live');
});

test('the check is information while designing and a warning when publishing', () => {
  const design = createDesign('blank');
  const tabs = createNode('kanban');
  design.root = { ...design.root, children: [tabs] };
  const find = (atPublish: boolean) => checkDesign(design, { atPublish }).find(issue => issue.rule === 'picture-in-pega' && issue.nodeId === tabs.id);
  assert.equal(find(false)?.severity, 'info');
  assert.equal(find(true)?.severity, 'warning');
});

test('a case widget on its own publishes as a live widget, and says so', async () => {
  const { publishAs } = await import('./publish-kinds.ts');
  const node = createNode('attachments');
  const result = publishAs([node]);
  assert.equal(result.live, true);
  assert.match(result.reason, /live on the open case/);
});

test('a data part says it needs a data page, then counts as live once it has one', () => {
  assert.equal(pegaSupport(createNode('timeline')).level, 'needs');
  assert.equal(pegaSupport({ ...createNode('timeline'), source: { dataPage: 'D_pyWorkHistory' } as never }).level, 'live');
});

test('every part has a level: Pega fields and controls, custom parts, the app menu, mockups', async () => {
  const { partLevel, levelSummary, levelIn, guardrailLine } = await import('./pega-support.ts');
  assert.equal(partLevel(createNode('input')).level, 'pega');
  assert.equal(partLevel(createNode('input'), { fieldsMode: 'editable' }).level, 'custom');
  assert.match(partLevel(createNode('input'), { fieldsMode: 'editable' }).note, /Fields drawn by the template/);
  assert.equal(partLevel(createNode('reference'), { fieldsMode: 'editable' }).level, 'pega');
  assert.equal(partLevel(createNode('region')).level, 'pega');
  assert.equal(partLevel(createNode('heading')).level, 'custom');
  assert.match(partLevel(createNode('heading')).note, /guardrail warning/);
  assert.equal(partLevel(createNode('heading')).pegaWay, "the view's own heading");
  assert.equal(partLevel(createNode('kanban')).level, 'custom');
  assert.equal(partLevel(createNode('kanban')).state, 'needs');
  assert.equal(partLevel(createNode('pagination')).state, 'picture');
  assert.equal(partLevel(createNode('appnav')).level, 'app');
  assert.equal(partLevel(createNode('aicoach')).level, 'mockup');
  assert.equal(partLevel(createNode('fileupload')).level, 'custom');
  assert.equal(partLevel({ ...createNode('fileupload'), property: 'Evidence' }).level, 'pega');
  assert.equal(partLevel(createNode('slider')).level, 'custom');

  const design = createDesign('blank');
  const chat = createNode('conversation');
  const asked = createNode('input');
  chat.children = [asked];
  const field = createNode('select');
  design.root = { ...design.root, children: [createNode('heading'), field, chat, createNode('appnav')] };
  assert.equal(levelIn(design, asked.id)?.level, 'custom');
  assert.match(levelIn(design, asked.id)!.note, /conversation/);
  assert.equal(levelIn(design, field.id)?.level, 'pega');
  const summary = levelSummary(design);
  assert.deepEqual([summary.pega.length, summary.custom.length, summary.app.length, summary.mockup.length], [1, 3, 1, 0]);
  assert.match(guardrailLine(1), /1 custom component rule in Pega/);
  assert.match(guardrailLine(3), /3 custom component rules/);
});

test('a range without an upper value property is never bound to an invented property (Pega refused the submit live)', async () => {
  const { fieldDefinitions } = await import('./pega-fields.ts');
  const range = { ...createNode('range'), property: 'EstimatedPreparationTime' };
  const upper = (node: typeof range) => fieldDefinitions(node, node.property).find(([name]) => name === 'upperValue')?.[3];
  assert.equal(upper(range), '');
  assert.equal(upper({ ...range, options: { ...range.options, upperProperty: 'EstimatedCookingTime' } }), '@P .EstimatedCookingTime');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column', children: [range] };
  const issue = checkDesign(design, { usedFor: 'step', atPublish: true }).find(item => item.nodeId === range.id && /upper value property/.test(item.message));
  assert.equal(issue?.severity, 'error');
});

test("Infinity '26: the guardrail line names the warning for older components too; Pega's 26.1 options are offered, not imposed", () => {
  // C8 (Constellation 101 t/13677; Pega docs creating-custom-dx-components-con): from '26, raised where a component is used.
  assert.match(guardrailLine(1), /From Infinity '26, Pega raises a guardrail warning wherever it is used, and your team maintains it/);
  assert.match(partLevel(createNode('heading')).note, /from Infinity '26 Pega raises a guardrail warning wherever a custom DX component is used/);
  assert.match(partLevel(createNode('signature')).pegaWay, /26\.1\.2 and later, a Paragraph property shown as a signature/);
  assert.match(partLevel(createNode('stepper')).pegaWay, /pyEnableMultistepFormJump/, 'spelled as in pyC11nFeatureMap (live 26.1.1)');
  assert.match(partLevel(createNode('alert')).pegaWay, /Message Banner/);
  assert.match(partLevel(createNode('datatable')).pegaWay, /bulk actions .*pyID/);
});

test('a bound table with a bulk action is custom with the guardrail note and points at Pega\'s own bulk actions', () => {
  const source = { dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID'], labels: [], limit: 10, aggregate: 'count' as const };
  const bulk = { ...createNode('datatable'), source: { ...source, bulk: { label: 'Close selected', kind: 'stage' as const, id: 'ALT3' } } };
  const info = partLevel(bulk);
  assert.equal(info.level, 'custom');
  assert.match(info.note, /Bulk action on selected rows/);
  assert.match(info.note, /guardrail warning/);
  assert.match(info.note, /Pega's own bulk actions/);
  assert.match(pegaSupport(bulk).note, /move to stage ALT3 through DX, one at a time, after a confirmation, with a result per case/);
  assert.match(pegaSupport({ ...createNode('datatable'), source: { ...source, action: 'action' as const, actionName: 'pyUpdateCaseDetails' } }).note, /opens the case action pyUpdateCaseDetails on its case/);
});

// QA matrix finding 4b (live 26.1.1): the attachments widget did not show files the same template's upload and
// signature parts attached until Refresh. They now announce them through Pega's PubSubUtils and the widget re-reads.
test('the template\'s own upload and signature parts tell its attachments widgets to reload after attaching', async () => {
  const { ATTACHMENTS_CHANGED } = await import('./studio.ts');
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('fileupload'), property: '' }, createNode('signature'), createNode('attachments')] } };
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const index = files['index.tsx'];
  assert.match(index, /<StudioUpload [^\n]*chatUpload\(getPConnect, files\)/, 'upload part attaches through chatUpload');
  assert.match(index, /<StudioWidget [^\n]*"kind":"signature"[^\n]*upload=\{readOnly \? undefined : files => chatUpload\(getPConnect, files\)\}/, 'signature attaches through chatUpload');
  // After Pega linked the files (never before), the documented PubSubUtils publish(eventType, payload) with the case.
  const linked = index.indexOf("await utils.linkAttachmentsToCase(caseID, category ? uploaded.map((item: any) => ({ ...item, category })) : uploaded, 'File', context);");
  const announced = index.indexOf(`PCore.getPubSubUtils?.()?.publish?.('${ATTACHMENTS_CHANGED}', { caseID })`);
  assert.ok(linked > 0 && announced > linked, 'announced after the link');
  // The attachments widget listens for the same event name, for its own case only.
  const live = files['StudioCaseLive.tsx'];
  assert.ok(live.includes(`export const ATTACHMENTS_CHANGED = '${ATTACHMENTS_CHANGED}';`), 'same event name in the runtime');
  assert.match(live, /spec\.kind === 'attachments'\) \{\n\s+try \{ pubsub\.subscribe\(ATTACHMENTS_CHANGED, \(payload: unknown\) => \{ if \(announcedFor\(payload, caseId\)\) refresh\(\); \}, id\); stops\.push\(\(\) => pubsub\.unsubscribe\?\.\(ATTACHMENTS_CHANGED, id\)\);/);
  assert.match(live, /linkAttachmentsToCase\(caseId, category \? uploaded\.map\(\(item: Json\) => \(\{ \.\.\.item, category \}\)\) : uploaded, 'File', context\);\n\s+announceAttachments\(caseId\);/, 'its own Add announces too');
  // Forum t/13772 (live 26.1.1, 2026-12-06): attachments added elsewhere arrive only as a messaging-service push
  // (matcher ATTACHMENTS, criteria ID = case key); the widget subscribes through the documented
  // MessagingServiceManager.subscribe and unsubscribes on unmount.
  assert.ok(live.includes("messaging?.subscribe?.({ matcher: 'ATTACHMENTS', criteria: { ID: caseId } }, refresh, pConnect?.getContextName?.(), `${id}-messaging`)"), 'subscribes to Pega\'s attachment pushes');
  assert.ok(live.includes('stops.push(() => messaging.unsubscribe?.(subscription))'), 'and unsubscribes');
  // C3: uploads go into a category the operator may create in (Pega's getAttachmentCategories; live 26.1.1).
  assert.ok(index.includes("utils.getAttachmentCategories(caseID, 'File', context)"), 'the template reads the categories');
  // Run the runtime's helpers against a stand-in PubSubUtils: publish reaches the subscriber, the case filter holds.
  const { transpileModule, ModuleKind, ScriptTarget } = await import('typescript');
  const pick = (name: string) => new RegExp(`export function ${name}[\\s\\S]*?\\n}\\n`).exec(live)![0].replace('export ', '');
  const code = `const pcore = () => globalThis.PCore; const ATTACHMENTS_CHANGED = '${ATTACHMENTS_CHANGED}';\n${pick('announceAttachments')}${pick('announcedFor')}`;
  const [announce, announcedFor] = new Function(`${transpileModule(code, { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2020 } }).outputText}; return [announceAttachments, announcedFor];`)() as [(caseID: string) => void, (payload: unknown, caseId: string) => boolean];
  const handlers = new Map<string, Array<(payload: unknown) => void>>();
  const pubsub = { subscribe: (type: string, handler: (payload: unknown) => void) => handlers.set(type, [...(handlers.get(type) ?? []), handler]), publish: (type: string, payload?: unknown) => (handlers.get(type) ?? []).forEach(handler => handler(payload)) };
  const heard: string[] = [];
  pubsub.subscribe(ATTACHMENTS_CHANGED, payload => { if (announcedFor(payload, 'W RC-1')) heard.push('RC-1'); });
  const host = globalThis as { PCore?: unknown };
  host.PCore = { getPubSubUtils: () => pubsub };
  try {
    announce('W RC-1');
    announce('W RC-2');
    assert.deepEqual(heard, ['RC-1'], 'only the widget of the announced case reloads');
    assert.equal(announcedFor(undefined, 'W RC-1'), true, 'an announcement without a case reaches every widget');
    delete host.PCore;
    assert.doesNotThrow(() => announce('W RC-1'), 'no Pega: nothing to announce, no error');
  } finally { delete host.PCore; }
});

// Product extension 2a (backlog "Product extensions" 2, 2026-12-07): live updates wherever Pega pushes the change.
// The case widgets subscribe to Pega's case push (matcher CASE, criteria { caseId }: the catalog's cookbook
// realtime-case-subscription.md and the filter of Pega's own getCaseSubscription), the data parts and record layouts to
// DataPageUtils.subscribeToDataPageUpdates; each unsubscribes on unmount. The help says which are proven and which not.
test('live updates: case widgets listen for Pega\'s case push, data parts for their data page\'s; the help says what is proven', async () => {
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [createNode('casesummary'), createNode('attachments')] } };
  const live = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design))['StudioCaseLive.tsx'];
  assert.ok(live.includes("casePushFilters(target).forEach(filter => {\n        const subscription = messaging?.subscribe?.(filter, refresh, pConnect?.getContextName?.(),"), 'every case widget subscribes for the case it shows, once per push');
  assert.ok(live.includes("subscriptions.forEach(subscription => { try { messaging.unsubscribe?.(subscription); } catch { /* gone */ } }); };\n  }, [target, spec.kind]);"), 'and unsubscribes every one when it goes or its case changes');
  // The filter itself, run: Pega's matcher and criteria for one case key.
  const { transpileModule, ModuleKind, ScriptTarget } = await import('typescript');
  const pick = (text: string, name: string) => new RegExp(`export function ${name}[\\s\\S]*?\\n}\\n`).exec(text)![0].replace('export ', '');
  const filter = new Function(`${transpileModule(pick(live, 'casePushFilter'), { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2020 } }).outputText}; return casePushFilter;`)() as (key: string) => unknown;
  assert.deepEqual(filter('MYORG-APP-WORK RC-7'), { matcher: 'CASE', criteria: { caseId: 'MYORG-APP-WORK RC-7' } });
  // Live 26.1.1 (2026-12-08, RC-27010): Pega's server pushes TASKLIST { ID: case key } on every submit and stage move.
  const filters = new Function(`${transpileModule(pick(live, 'casePushFilter') + pick(live, 'casePushFilters'), { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2020 } }).outputText}; return casePushFilters;`)() as (key: string) => unknown;
  assert.deepEqual(filters('MYORG-APP-WORK RC-7'), [{ matcher: 'CASE', criteria: { caseId: 'MYORG-APP-WORK RC-7' } }, { matcher: 'TASKLIST', criteria: { ID: 'MYORG-APP-WORK RC-7' } }]);
  // Data parts (published widgets, templates, the runner) and record layouts listen for their data page with its parameters.
  const { STUDIO_DATA_TSX } = await import('./runtime/studio-data-source.ts');
  const { STUDIO_RECORD_TSX } = await import('./runtime/studio-record-source.ts');
  for (const [name, text] of [['StudioData', STUDIO_DATA_TSX], ['StudioRecord', STUDIO_RECORD_TSX]]) {
    assert.match(text, /subscribed = utils\.subscribeToDataPageUpdates\(id, later, page, parameters\) === true;/, `${name} subscribes`);
    assert.match(text, /if \(subscribed\) \{ try \{ utils\.unsubscribeToDataPageUpdates\?\.\(id, page, parameters\); \}/, `${name} unsubscribes with the same id, page and parameters`);
  }
  // Help: attachments proven live, the others say they are not proven yet, the exported app says why it does not update.
  assert.match(pegaSupport(createNode('attachments')).note, /Updates by itself when a file is added anywhere/);
  assert.doesNotMatch(pegaSupport(createNode('attachments')).note, /not proven/);
  for (const kind of ['casesummary', 'details', 'stages', 'todo', 'pulse', 'relatedcases', 'stakeholders', 'casehierarchy'] as const) {
    assert.ok(pegaSupport(createNode(kind)).note.endsWith(`${liveUpdateNotes.case} ${liveUpdateNotes.exported}`), kind);
  }
  assert.match(pegaSupport({ ...createNode('casepreview'), property: 'OtherCase' }).note, /when the case moves on anywhere/);
  const source = { dataPage: 'D_pyMyWorkList', parameters: '{}', fields: ['pyLabel'], labels: [], limit: 10, aggregate: 'count' as const };
  assert.match(pegaSupport({ ...createNode('list'), source }).note, /announces its data page changed \(Set up: "Announce list changes after this step"; Pega's messaging service\)\. In the exported app it does not update by itself/);
  assert.match(liveUpdateNote({ kind: 'card', source: undefined, property: '', record: { dataPage: 'D_Recipe', mode: 'single', parameters: '{}', limit: 1, sample: '{}' } } as never), /data page changed/);
  assert.match(liveUpdateNotes.case, /when the case moves on anywhere/);
  assert.doesNotMatch(`${liveUpdateNotes.case} ${liveUpdateNotes.data}`, /not proven/);
  // Parts with nothing that changes by themselves say nothing about it.
  assert.equal(liveUpdateNote(createNode('heading')), '');
  assert.equal(liveUpdateNote(createNode('list')), '', 'a list without a data page shows its sample');
});

test('level notes say what a part really is (review 2026-11-29): Cosmos inside a custom component, the Pega way Set up offers, unverified parts', () => {
  assert.match(partLevel(createNode('inlineedit')).note, /Pega's own InlineEdit component inside the studio's custom component/);
  assert.match(partLevel(createNode('classification')).note, /ClassificationMarking/);
  assert.doesNotMatch(partLevel(createNode('heading')).note, /Cosmos|Pega's own .* component inside/);
  assert.match(partLevel(createNode('attachments')).pegaWay, /Set up in Pega can add it/);
  assert.match(partLevel(createNode('relatedcases')).pegaWay, /Set up in Pega can add it/);
  assert.ok(partLevel(createNode('stakeholders')).pegaWay && partLevel(createNode('casehierarchy')).pegaWay);
  // Forum review 2026-12-07, checked against Pega's "Widgets in Constellation" and "Configuring list Views" docs.
  assert.match(partLevel(createNode('casehierarchy')).pegaWay ?? '', /Case hierarchy widget in the case page's Utilities/);
  assert.match(partLevel(createNode('casehierarchy')).pegaWay ?? '', /not on mobile; Set up in Pega can add it/);
  assert.doesNotMatch(partLevel(createNode('casehierarchy')).pegaWay ?? '', /not proven live yet/, 'proven live 2026-12-21');
  assert.match(partLevel(createNode('timeline')).pegaWay ?? '', /list view shown as a Timeline/);
  assert.match(partLevel(createNode('list')).pegaWay ?? '', /promoted filters/);
  // Review A4: a part nobody has seen working live is its own level, said in Checks and the publish summary.
  const related = pegaSupport(createNode('relatedcontent'));
  assert.equal(related.level, 'unverified');
  assert.match(related.note, /not checked live yet/);
  assert.equal(partLevel(createNode('relatedcontent')).state, 'unverified');
  assert.equal(supportLabel.unverified, 'Not proven live yet');
  const withRelated = createDesign('blank');
  const panel = createNode('relatedcontent');
  withRelated.root.children.push(panel);
  const flagged = checkDesign(withRelated, { atPublish: true }).filter(issue => issue.nodeId === panel.id);
  assert.deepEqual(flagged.filter(issue => issue.rule === 'unverified-in-pega').map(issue => issue.severity), ['info']);
  assert.ok(!flagged.some(issue => issue.rule === 'picture-in-pega'), 'not called a picture');
  // Features that are not parts carry the same words where they are offered.
  for (const note of Object.values(unverifiedFeatures)) assert.match(note, /^Not proven live yet: /);
  // Case hierarchy in Set up was proven live 2026-12-21 (Work Portal), so it is no longer listed.
  assert.equal(unverifiedFeatures.caseHierarchyUtility, undefined);
  // Checks names the fix for a look-alike part that is not bound yet.
  const design = createDesign('blank');
  const guidance = createNode('guidance');
  design.root.children = [guidance];
  const issue = checkDesign(design).find(item => item.rule === 'picture-in-pega' && item.nodeId === guidance.id);
  assert.equal(issue?.title, 'Needs data to be live in Pega');
  assert.match(String(issue?.fix), /Write \{\.Property\} in its text or lines/);
});

test('C5 / C10: drawn fields and case widgets follow Pega\'s feature map (getFeatureMap, Pega\'s PCore catalog)', async () => {
  const { readFileSync } = await import('node:fs');
  const live = readFileSync(new URL('./runtime/StudioCaseLive.tsx', import.meta.url), 'utf8');
  assert.match(live, /getFeatureMap\?\.\(\)\?\.pyHideFollowAction === true/);
  assert.match(live, /on\(spec, 'follow'\) && !followHidden\(\)/, 'Follow hidden when Pega hides it');
  const fields = readFileSync(new URL('./pega-fields.ts', import.meta.url), 'utf8');
  assert.match(fields, /getFeatureMap\?\.\(\)\?\.pyEnableAdditionalInfoIconForDetailsView === true/);
  assert.match(fields, /props\.info && \(!displayOnly \|\| infoInDetails\(\)\)/, 'ⓘ in read-only views only when Pega shows it');
});

test('Pega\'s own way follows the version in use: built in, after an upgrade, or both when not connected', () => {
  const info = partLevel(createNode('signature'), { fieldsMode: 'pega' });
  assert.equal(info.level, 'custom');
  const has = pegaAdvice(info, '26.1.2')!;
  assert.equal(has.state, 'has');
  assert.equal(has.title, 'Your Pega (Infinity 26.1.2) has this built in:');
  assert.match(has.text, /^a Paragraph property shown as a signature\. Worth a look first/);
  for (const older of ['26.1.1', '25.1.5']) {
    const lacks = pegaAdvice(info, older)!;
    assert.equal(lacks.state, 'lacks');
    assert.match(lacks.text, /^This part fills the gap\. From Infinity 26\.1\.2 Pega has its own way: a Paragraph/);
  }
  const unknown = pegaAdvice(info)!;
  assert.equal(unknown.state, 'unknown');
  assert.match(unknown.text, /^on 26\.1\.2 and later, a Paragraph property/);
  // In every supported version: no version talk, whatever is connected.
  const heading = partLevel(createNode('heading'));
  assert.equal(pegaAdvice(heading, '25.1.0')!.state, 'always');
  assert.deepEqual(pegaAdvice(heading, '25.1.0'), pegaAdvice(heading, '26.1.2'));
  // A part that is only a picture inside Pega never "fills the gap" there.
  assert.doesNotMatch(pegaAdvice({ ...info, state: 'picture' }, '25.1.5')!.text, /fills the gap/);
  assert.equal(pegaAdvice({ ...info, pegaWay: '' }, '26.1.2'), null);
  // Its way mixes a 26.1 feature with one older versions have: never "does not have this built in" on 25.1.
  assert.equal(pegaAdvice(partLevel(createNode('stepper')), '25.1.5')!.state, 'always');
  // Every version entry belongs to a known way, whose text does not repeat a version of its own.
  for (const [kind, since] of Object.entries(pegaWaySince)) {
    assert.match(since, /^\d+\.\d+\.\d+$/);
    assert.ok(pegaWays[kind], kind);
    assert.doesNotMatch(pegaWays[kind], /^on ('?2\d)/, kind);
  }
  assert.equal(partLevel(createNode('badge')).pegaWay.startsWith('on 26.1 and later, a field displayed as a Badge'), true);
});
