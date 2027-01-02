// Record layouts: a row, stack or card showing a record of a data page, or one per row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECORD_CSS, checkRecord, inRecordLayout, fillScoped, holdsDataParts, parseSample, recordChain, recordForbidden, recordLimitOf, recordReferences, recordScalarAt, recordScopes, recordSpecOf, sampleFromRecord } from './record-source.ts';
import { defaultSource, parameterReferences, resolveParameters } from './data-source.ts';
import { createDesign, createNode, exportFormTemplate, parseDesign, templateRegions } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { exportReactApp } from './react-export.ts';
import { checkDesign } from './guidelines.ts';
import { partLevel, pegaSupport } from './pega-support.ts';
import { designReadProperties, recordChecklist, recordPageProblem, setupInPega } from './pega-setup.ts';
import type { AuthoringCall } from './pega-setup.ts';
import { dxTypeOf } from './pega-dx.ts';
import { previewPayload } from './constellation-preview.ts';
import { STUDIO_RECORD_TSX } from './runtime/studio-record-source.ts';

const single = (parameters = '{"pyGUID": "@P .RecipeID"}', sample = '{"RecipeName": "Bean soup", "Calories": 320, "pyGUID": "R-1"}') => ({ dataPage: 'D_Recipe', mode: 'single' as const, parameters, limit: 10, sample });
const repeat = (parameters = '{}', sample = '{"RecipeName": "Bean soup", "pyGUID": "R-1"}', limit = 10) => ({ dataPage: 'D_RecipeList', mode: 'repeat' as const, parameters, limit, sample });
const node = (kind: Parameters<typeof createNode>[0], extra: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...extra, children });
const designOf = (...children: StudioNode[]): Design => { const design = createDesign('blank'); design.root = { ...createNode('column'), id: 'page', children }; return design; };

test('a record source is validated: layouts only, a data page name, single or repeat, JSON parameters, rows 1–25, a JSON sample', () => {
  assert.deepEqual(checkRecord('card', single()), single());
  assert.equal(checkRecord('card', undefined), undefined);
  assert.equal(checkRecord('row', null), undefined);
  assert.throws(() => checkRecord('free', single()), /row, stack or card/);
  assert.throws(() => checkRecord('heading', single()), /row, stack or card/);
  assert.throws(() => checkRecord('card', { ...single(), dataPage: 'D Recipe' }), /Data page names/);
  assert.throws(() => checkRecord('card', { ...single(), mode: 'many' }), /single|repeat|one record/);
  assert.throws(() => checkRecord('card', { ...single(), parameters: '[1]' }), /JSON object/);
  assert.throws(() => checkRecord('card', { ...repeat(), limit: 26 }), /between 1 and 25/);
  assert.throws(() => checkRecord('card', { ...single(), sample: '"text"' }), /JSON object/);
  assert.deepEqual(parseSample(''), {});
  // A design keeps a valid record source and drops an empty one.
  const design = designOf(node('card', { id: 'c', record: single() }), node('column', { id: 'd', record: undefined }));
  const parsed = parseDesign(structuredClone(design));
  assert.deepEqual(parsed.root.children[0].record, single());
  assert.equal('record' in parsed.root.children[1], false);
  assert.throws(() => parseDesign(designOf(node('text', { record: single() } as Partial<StudioNode>))), /row, stack or card/);
});

test('scoping: {.X} inside a record layout reads the record, {@P .X} the case, no fallback; "@R .X" parameters read the record around', () => {
  const record = { RecipeName: 'Bean soup', Owner: { Name: 'Ana' } };
  const caseValues: Record<string, unknown> = { RecipeName: 'Case title', Name: 'Case owner' };
  const read = (path: string) => path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown>)?.[key], record);
  assert.equal(fillScoped('{.RecipeName} by {.Owner.Name} for {@P .Name}', read, path => caseValues[path]), 'Bean soup by Ana for Case owner');
  // A property the record lacks shows nothing, never the case's value of the same name.
  assert.equal(fillScoped('[{.Name}]', read, path => caseValues[path]), '[]');
  // Outside a record layout both forms are the case's.
  assert.equal(fillScoped('{.RecipeName} / {@P .RecipeName}', undefined, path => caseValues[path]), 'Case title / Case title');
  // Parameters: "@P" from the case, "@R" from the record; without a record "@R" waits (never sent as text).
  assert.deepEqual(resolveParameters('{"Recipe": "@R .pyGUID", "Owner": "@P .OwnerID", "Kind": "Soup"}', path => ({ OwnerID: 'O-1' } as Record<string, unknown>)[path], path => ({ pyGUID: 'R-1' } as Record<string, unknown>)[path]),
    { params: { Recipe: 'R-1', Owner: 'O-1', Kind: 'Soup' }, missing: [] });
  assert.deepEqual(resolveParameters('{"Recipe": "@R .pyGUID"}', () => 'case value').missing, ['pyGUID']);
  // Set up and Checks read the case's references: "@R" is a studio marker, never a case property.
  assert.deepEqual(parameterReferences('{"Recipe": "@R .pyGUID", "Owner": "@P .OwnerID"}'), ['OwnerID']);
  assert.deepEqual(recordReferences('{"Recipe": "@R .pyGUID", "Owner": "@P .OwnerID"}'), ['pyGUID']);
});

test('scopes, nesting chain, row cap and what a record layout may hold', () => {
  const list = node('list', { id: 'list', source: { ...defaultSource('list'), dataPage: 'D_Steps', parameters: '{"Recipe": "@R .pyGUID"}' } });
  const inner = node('column', { id: 'inner', record: single('{"pyGUID": "@R .pyGUID"}') }, [node('metric', { id: 'metric' })]);
  const outer = node('card', { id: 'outer', record: repeat('{}', '{}', 20) }, [node('heading', { id: 'title' }), list, inner]);
  const design = designOf(node('text', { id: 'outside' }), outer);
  const scopes = recordScopes(design.root);
  assert.equal(scopes.get('outer')?.id, 'outer');
  assert.equal(scopes.get('title')?.id, 'outer');
  assert.equal(scopes.get('metric')?.id, 'inner');
  assert.equal(scopes.has('outside'), false);
  assert.deepEqual(recordChain(design.root, 'metric').map(item => item.id), ['inner', 'outer']);
  // Data parts inside: every row queries its own data page, so at most 10 rows.
  assert.equal(holdsDataParts(outer), true);
  assert.equal(recordLimitOf(outer), 10);
  assert.equal(recordLimitOf({ ...outer, children: [node('heading')] }), 20);
  assert.equal(recordSpecOf(outer).label, outer.name);
  assert.deepEqual(recordSpecOf(inner).sample, JSON.parse(single('{"pyGUID": "@R .pyGUID"}').sample));
  for (const kind of ['heading', 'text', 'metric', 'badge', 'alert', 'image', 'avatar', 'divider', 'datatable', 'chart', 'list', 'row', 'card'] as const) assert.equal(recordForbidden(createNode(kind)), '', kind);
  for (const kind of ['input', 'select', 'region', 'conversation', 'free', 'casesummary', 'pulse', 'button', 'tabs'] as const) assert.notEqual(recordForbidden(createNode(kind)), '', kind);
  assert.match(recordForbidden({ ...createNode('card'), options: { pegaGroup: true } }), /Pega group/);
});

test('published template: StudioRecord draws the layout with its record; text, static parts, bound displays and data parts read it', () => {
  const list = node('list', { id: 'steps', source: { ...defaultSource('list'), dataPage: 'D_Steps', parameters: '{"Recipe": "@R .pyGUID"}' } });
  const photos = node('card', { id: 'photos', record: repeat('{"Recipe": "@R .pyGUID"}', '{"Caption": "Front"}', 5) }, [node('text', { id: 'caption', text: 'Photo {.Caption} of {@P .RecipeTitle}' })]);
  const recipe = node('card', { id: 'recipe', record: single() }, [
    node('heading', { id: 'h', text: '{.RecipeName}' }), node('metric', { id: 'm', text: '{.Calories}', detail: 'Calories' }),
    node('badge', { id: 'b', property: 'Status', text: 'Status' }), list, photos,
  ]);
  const design = designOf(node('input', { id: 'i', text: 'Recipe ID', property: 'RecipeID' }), recipe);
  const files = exportFormTemplate(design, {}, { organization: 'Org', library: 'Lib', name: 'Rec', label: 'Rec', columns: 1, mode: 'pega' });
  const index = files['index.tsx'];
  assert.equal(files['StudioRecord.tsx'], STUDIO_RECORD_TSX);
  assert.match(index, /import \{ StudioRecord, pegaCaseValue, pegaRecordLoader, recordText, recordScalar, limited \} from '\.\/StudioRecord';/);
  assert.match(index, /const RECORDS: Record<string, RecordSpec> = \{"recipe":\{"dataPage":"D_Recipe","mode":"single"/);
  // The sample record stays in the design: with a data page named, the published template carries none.
  assert.doesNotMatch(index, /Bean soup/);
  assert.match(index, /"label":"Card","sample":\{\}/);
  assert.match(index, /const recordLoad = pegaRecordLoader\(getPConnect\);\n {2}const recordCase = pegaCaseValue\(getPConnect\);/);
  // Nested record layouts get their own render prop parameter (Pega's lint refuses shadowed names).
  assert.match(index, /<StudioRecord spec=\{RECORDS\["recipe"\]\} load=\{recordLoad\} caseValue=\{recordCase\} t=\{t\}>\{\(record1\) => \(/);
  assert.match(index, /<StudioRecord spec=\{RECORDS\["photos"\]\} load=\{recordLoad\} caseValue=\{recordCase\} t=\{t\}>\{\(record2\) => \(/);
  assert.match(index, /<Text variant='h3' className='studio-level'>\{recordWords\(record1, "\{\.RecipeName\}"\)\}<\/Text>/);
  assert.match(index, /recordWords\(record2, "Photo \{\.Caption\} of \{@P \.RecipeTitle\}"\)/);
  assert.match(index, /<StaticPart id="m" label="[^"]*" t=\{\(text: string\) => recordWords\(record1, text\)\} \/>/);
  // Plain values only: a page of the record never reaches the display as "[object Object]".
  assert.match(index, /value=\{recordScalar\(record1, "Status"\) \?\? null\}/);
  // Data parts inside a record layout share its limit of four requests (queue).
  assert.match(index, /<EmbeddedData\w+ getPConnect=\{getPConnect\} record=\{record1\} queue=\{limited\} /);
  // The bound display's case-property setting is left out (the record is not the case); its label stays.
  const config = JSON.parse(files['config.json']);
  const names = JSON.stringify(config.properties);
  assert.doesNotMatch(names, /bound\w+Value/);
  assert.match(names, /bound\w+Label/);
  // No Pega region inside a record layout (a region there would repeat Pega's content); the field outside keeps its own.
  assert.deepEqual(templateRegions(design).map(region => region.nodeId), ['i']);
  assert.match(files['styles.ts'], /\.studio-record-list \{ display: flex;/);
  assert.match(files['styles.ts'], /\.studio-record-retry/);
  // The data component reads "@R" parameters from the record it is given.
  const data = Object.entries(files).find(([name]) => /^EmbeddedData\w+\.tsx$/.test(name))![1];
  assert.match(data, /record \? path => valueAt\(record, path\) : undefined/);
  assert.match(data, /useDataRows\(firstLoad\(spec, load, query\), JSON\.stringify\(\[context, name, resolved\.params, tick\]\), DESIGN_SAMPLE, queue\)/);
  // A record layout alone publishes as a FORM template (live), not a widget picture.
  assert.equal(dxTypeOf([recipe]), 'Template');
  assert.equal(dxTypeOf([node('card', {}, [node('heading')])]), 'Widget');
});

test('published template: a layout that never reads its record takes no render prop parameter (Pega lint: no unused names)', () => {
  const files = exportFormTemplate(designOf(node('card', { id: 'plain', record: repeat() }, [node('divider')])), {}, { organization: 'Org', library: 'Lib', name: 'Plain', label: 'Plain', columns: 1, mode: 'pega' });
  assert.match(files['index.tsx'], /<StudioRecord spec=\{RECORDS\["plain"\]\}[^>]*>\{\(\) => \(/);
  assert.doesNotMatch(files['index.tsx'], /recordWords|recordValue/);
});

test('the record runtime ships unchanged to the exporters and the runner, with the CSS the template uses (npm run sync:runtime)', () => {
  const source = readFileSync(new URL('./runtime/StudioRecord.tsx', import.meta.url), 'utf8');
  assert.equal(STUDIO_RECORD_TSX, source);
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/StudioRecord.tsx', import.meta.url), 'utf8'), source);
  assert.ok(source.includes(`export const STUDIO_RECORD_CSS = \`${RECORD_CSS}\`;`), 'RECORD_CSS matches STUDIO_RECORD_CSS');
  // Pega's lint: no nested ternaries, no inline styles, no array index keys in the runtime.
  assert.doesNotMatch(source, /style=\{\{/);
  assert.doesNotMatch(source, /key=\{index\}/);
});

test('exported app: StudioRecord loads through the DX caller; inside, read() and fill() are the record\'s and data parts get it', () => {
  const recipes = node('card', { id: 'recipes', name: 'Recipes', record: repeat('{"Owner": "@P .OwnerID"}') }, [
    node('heading', { text: '{.RecipeName} for {@P .Name}' }), node('badge', { property: 'Status' }),
    node('list', { id: 'steps', source: { ...defaultSource('list'), dataPage: 'D_Steps', parameters: '{"Recipe": "@R .pyGUID"}' } }),
  ]);
  const files = exportReactApp(designOf(node('text', { text: 'Hello {@P .Name}' }), recipes));
  const view = files['src/StudioView.tsx'];
  assert.equal(files['src/StudioRecord.tsx'], STUDIO_RECORD_TSX);
  assert.match(view, /import \{ StudioRecord, STUDIO_RECORD_CSS, dxRecordLoader, limited, recordScalar, recordText \} from '\.\/StudioRecord';/);
  assert.match(view, /"label": "Recipes",\n {4}"sample": \{\}/);
  assert.match(view, /const caseRead = read;/);
  assert.match(view, /const recordLoader = recordCaller \? dxRecordLoader\(recordCaller\) : undefined;/);
  assert.match(view, /<StudioRecord spec=\{RECORDS\["recipes"\]\} load=\{recordLoader\} caseValue=\{caseRead\}>\{\(record: RecordRow\) => \{/);
  assert.match(view, /const read = \(property: string\): unknown => recordScalar\(record, property\);/);
  assert.match(view, /const fill = \(text: string\): string => recordText\(text, record, caseRead\);/);
  assert.match(view, /\{fill\("\{\.RecipeName\} for \{@P \.Name\}"\)\}/);
  assert.match(view, /<BoundData \{\.\.\.BOUND\["steps"\]\} values=\{\{ \.\.\.context, \.\.\.values \}\} record=\{record\} queue=\{limited\}/);
  assert.match(view, /useDataRows\(firstLoad\(spec, load, query\), JSON\.stringify\(\[dataPage, params, tick\]\), sample, queue\)/);
  // Outside a record layout "{@P .X}" is the case's, like "{.X}".
  assert.match(view, /\{fill\("Hello \{@P \.Name\}"\)\}/);
  assert.match(view, /const fill = \(text: string\): string => text\.replace\(\/\\\{\(\?:@P\\s\+\)\?\\\./);
  // The shared DX caller comes after the imports, once.
  assert.equal(view.split('const dxCall = ').length, 2);
  assert.ok(view.indexOf("from './StudioData'") < view.indexOf('const dxCall = '));
  assert.match(files['.env.example'], /VITE_PEGA_SERVER=/);
  // A design without data parts but with a record layout still ships the DX caller and the env example.
  const recordOnly = exportReactApp(designOf(node('card', { record: single() }, [node('heading', { text: '{.RecipeName}' })])));
  assert.match(recordOnly['src/StudioView.tsx'], /const dxCall = /);
  assert.equal(recordOnly['src/StudioData.tsx'], undefined);
  assert.match(recordOnly['.env.example'], /VITE_PEGA_TOKEN=/);
});

test('Checks: forbidden parts, repeat in repeat, depth, @R outside, {.X} the sample lacks, mode against the data page, free canvas, Pega group', () => {
  const ids = (design: Design, options = {}) => checkDesign(design, options).filter(issue => issue.rule.startsWith('record-')).map(issue => `${issue.rule}:${issue.nodeId}`);
  const inner = node('card', { id: 'inner', record: repeat() }, [node('heading', { id: 'deep-title', text: '{.RecipeName}' })]);
  const design = designOf(
    node('card', { id: 'outer', record: repeat() }, [
      node('input', { id: 'field', text: 'Name', property: 'Name' }), node('heading', { id: 'title', text: '{.RecipeName} {.Missing} {@P .Name}' }), inner,
      node('column', { id: 'one', record: single('{"pyGUID": "@R .pyGUID"}') }, [node('column', { id: 'three', record: single('{"pyGUID": "@R .Nope"}') }, [])]),
    ]),
    node('list', { id: 'stray', source: { ...defaultSource('list'), dataPage: 'D_Steps', parameters: '{"Recipe": "@R .pyGUID"}' } }),
    node('free', { id: 'canvas' }, [node('card', { id: 'onfree', record: single() })]),
    node('card', { id: 'group', record: single(), options: { ...createNode('card').options, pegaGroup: true } }),
    node('card', { id: 'nopage', record: { ...single(), dataPage: '' } }),
  );
  const found = ids(design);
  for (const expected of ['record-content:field', 'record-placeholder:title', 'record-nesting:inner', 'record-nesting:three', 'record-reference:stray', 'record-content:onfree', 'record-content:group', 'record-source:nopage', 'record-placeholder:three']) assert.ok(found.includes(expected), `${expected} in ${found.join(', ')}`);
  // Allowed parts, values the sample has, and "{@P .X}" are fine.
  assert.ok(!found.includes('record-content:title') && !found.includes('record-reference:one') && !found.includes('record-placeholder:deep-title'));
  // The connected application's data pages: a list data page cannot show one record.
  const modes = ids(designOf(node('card', { id: 'mode', record: { ...single(), dataPage: 'D_RecipeList' } })), { dataPages: [{ id: 'D_RecipeList', structure: 'List', parameters: [] }] }).filter(id => !id.startsWith('record-behaviour'));
  assert.deepEqual(modes, ['record-mode:mode']);
  // "{.X}" inside a record layout is not a case property: the connected app's properties are not asked about it.
  const unknown = checkDesign(designOf(node('card', { record: single() }, [node('heading', { id: 'h', text: '{.RecipeName} {@P .Nowhere}' })])), { knownProperties: ['RecipeID'] }).filter(issue => issue.rule === 'unknown-placeholder');
  assert.equal(unknown.length, 1);
  assert.match(unknown[0].message, /\{\.Nowhere\}/);
  assert.doesNotMatch(unknown[0].message, /RecipeName/);
});

test('level: a record layout is custom (Pega has no layout sourced by a data page), also when set as a Pega group; live once named', () => {
  const card = node('card', { record: single() }, [node('heading')]);
  assert.equal(partLevel(card).level, 'custom');
  assert.match(partLevel(card).note, /Pega's own way/);
  assert.equal(partLevel({ ...card, options: { ...card.options, pegaGroup: true } }, { fieldsMode: 'pega' }).level, 'custom');
  assert.equal(pegaSupport(card).level, 'live');
  assert.equal(pegaSupport({ ...card, record: { ...single(), dataPage: '' } }).level, 'needs');
});

test('Set up: {.X} inside a record layout is not read from the case; {@P .X} and "@P" record parameters are; "@R" never', () => {
  const design = designOf(node('card', { record: single('{"pyGUID": "@P .RecipeID", "Rev": "@R .Rev"}') }, [
    node('heading', { text: '{.RecipeName} for {@P .OwnerName}' }),
    node('list', { source: { ...defaultSource('list'), dataPage: 'D_Steps', parameters: '{"Recipe": "@R .pyGUID", "Lang": "@P .Language"}' } }),
  ]), node('text', { text: 'Case {.CaseTitle} / {@P .Status}' }));
  const read = designReadProperties(design).map(entry => entry.property).sort();
  assert.deepEqual(read, ['CaseTitle', 'Language', 'OwnerName', 'RecipeID', 'Status']);
});

test('Set up: record data pages are checked (exists, page or list, parameters) and Pega\'s own way goes on the checklist', async () => {
  const nested = node('list', { source: { ...defaultSource('list'), dataPage: 'D_RecipePhotos', parameters: '{"Recipe": "@R .pyGUID"}' } });
  const design = designOf(
    node('card', { name: 'Recipe', record: single('{"pyGUID": "@P .RecipeID"}') }, [node('heading', { text: '{.RecipeName}' }), nested]),
    node('column', { name: 'Recipes', record: { ...repeat('{"Owner": "@P .OwnerID"}'), dataPage: 'D_Missing' } }),
  );
  const checklist = recordChecklist(design);
  assert.match(checklist, /- Recipe: a Page property referring to D_Recipe \(parameters pyGUID mapped to case properties\)/);
  assert.match(checklist, /Lists per record \(D_RecipePhotos\): a property on the data class and a tab on its own page \(pyDetails\)/);
  assert.match(checklist, /- Recipes: copy the rows of D_Missing into a case list/);
  const rule = 'pyStructure: page\npyParameters[1]:\n  - pyParametersParamName: pyGUID\n    pyParametersParamType: STRING';
  assert.equal(recordPageProblem({ dataPage: 'D_Recipe', mode: 'single', parameters: ['pyGUID'] }, rule, 'page'), '');
  assert.match(recordPageProblem({ dataPage: 'D_Recipe', mode: 'repeat', parameters: ['ID'] }, rule, 'page'), /page data page, but the layout repeats per row.*takes pyGUID, not ID/);
  // A run: D_Recipe is read (get-rule) and fits; D_Missing is not in Pega; nothing is created.
  const calls: string[] = [];
  const call: AuthoringCall = async (name, args) => {
    calls.push(`${name} ${String(args.ruleType ?? args.key ?? '')}`);
    if (name === 'get-application') return '  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio\nRuleSet: App';
    if (name === 'search' && args.ruleType === 'Rule-RuleSet-Version') return 'results[1]{item,insName}:\n  App_Branch_Studio 01-01-01,APP_BRANCH_STUDIO!01-01-01';
    // The exact rule lookup (list-rules by name), never a text search that may miss it.
    if (name === 'search' && args.ruleType === 'Rule-Declare-Pages') throw new Error('searched instead of the exact lookup');
    if (name === 'list-rules' && args.ruleType === 'Rule-Declare-Pages') return args.ruleName === 'D_Recipe' ? 'results[1]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n  Recipe,D_Recipe,X,Rule-Declare-Pages,null,R,"01",RULE-DECLARE-PAGES D_RECIPE #1' : 'results[0]:';
    if (name === 'get-rule') return rule;
    if (name === 'run-data-page') return '{}';
    return 'results[0]:';
  };
  const steps = await setupInPega(call, { design, className: 'MyOrg-App-Work-Case', viewName: 'X', branch: 'Studio', dataPages: true, conditions: false, validation: false });
  const byLabel = Object.fromEntries(steps.map(step => [step.label, step]));
  assert.equal(byLabel['Record data page D_Recipe']?.status, 'skipped');
  assert.equal(byLabel['Record data page D_Missing']?.status, 'todo');
  assert.match(byLabel['Record data page D_Missing'].detail, /list data page with the parameters Owner/);
  assert.equal(byLabel['Record layouts']?.status, 'todo');
  assert.ok(!calls.some(entry => entry.startsWith('create-rule') || entry.startsWith('update-rule')), calls.join('\n'));
});

test('case flow app: a step screen with a record layout imports the shared runtime one folder up', async () => {
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  const { exportFlowApp } = await import('./flow-export.ts');
  const screen = designFromFields('Recipe', [{ property: 'RecipeID', label: 'Recipe ID', kind: 'input', required: false, options: [] }]);
  screen.root.children.push(node('card', { record: single() }, [node('heading', { text: '{.RecipeName}' })]));
  let flow = createFlow('Recipes', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  const files = exportFlowApp(flow, { a: screen });
  const source = Object.entries(files).find(([name]) => name.startsWith('src/screens/'))![1];
  assert.match(source, /from '\.\.\/StudioRecord'/);
  assert.equal(files['src/StudioRecord.tsx'], STUDIO_RECORD_TSX);
});

test('preview payload: a record layout carries its spec, a display bound inside it the record property it shows', () => {
  const design = designOf(node('card', { id: 'r', record: repeat() }, [node('badge', { id: 'b', property: 'Status' }), node('heading', { id: 'h', text: '{.RecipeName}' })]), node('badge', { id: 'out', property: 'Status' }));
  const payload = previewPayload(design, {}, { dark: false });
  const card = payload.root.children[0];
  assert.deepEqual(card.record, recordSpecOf(design.root.children[0]));
  assert.equal(card.children[0].recordProperty, 'Status');
  assert.equal(payload.root.children[1].recordProperty, undefined);
});

test('review fixes: parts a record layout cannot hold are drawn nowhere (template in both modes, exported app, runner payload), whatever the Checks say', () => {
  const inside = [node('input', { id: 'name', text: 'Name', property: 'Name', required: true }), node('region', { id: 'slot' }), node('casesummary', { id: 'summary' }), node('heading', { id: 'title', text: '{.RecipeName}' })];
  const design = designOf(node('card', { id: 'rows', record: repeat() }, inside));
  for (const mode of ['pega', 'editable'] as const) {
    const files = exportFormTemplate(design, {}, { organization: 'Org', library: 'Lib', name: 'Rec', label: 'Rec', columns: 1, mode });
    const index = files['index.tsx'];
    assert.doesNotMatch(index, /property="Name"/, mode);
    assert.doesNotMatch(index, /<StudioRule|<CaseLive|renderRegion\("Slot/, mode);
    assert.doesNotMatch(files['config.json'], /"Name"|\.Name"/, mode);
    assert.match(index, /recordWords\(record1, "\{\.RecipeName\}"\)/, mode);
  }
  const app = exportReactApp(design);
  assert.doesNotMatch(app['src/StudioView.tsx'], /"Name"/);
  assert.match(app['src/StudioView.tsx'], /\{fill\("\{\.RecipeName\}"\)\}/);
  assert.deepEqual(JSON.parse(app['fields.json']), []);
  const payload = previewPayload(design, {}, { dark: false });
  assert.deepEqual(payload.root.children[0].children.map(child => child.id), ['title']);
  // The studio's own lists decide what a case widget is (no copy of its own).
  assert.match(recordForbidden(node('stakeholders')), /case widget/);
  assert.match(recordForbidden(node('casepreview')), /case widget/);
});

test('review fixes: the typed sample ships only without a data page; a record read from Pega becomes a sample without px/pz, lists or overflow', () => {
  const withPage = exportReactApp(designOf(node('card', { id: 'c', record: single() }, [node('heading', { text: '{.RecipeName}' })])))['src/StudioView.tsx'];
  assert.doesNotMatch(withPage, /Bean soup/);
  const noPage = exportReactApp(designOf(node('card', { id: 'c', record: { ...single(), dataPage: '' } }, [node('heading', { text: '{.RecipeName}' })])))['src/StudioView.tsx'];
  assert.match(noPage, /Bean soup/);
  assert.deepEqual(recordSpecOf(node('card', { record: single() })).sample, { RecipeName: 'Bean soup', Calories: 320, pyGUID: 'R-1' });
  const read = sampleFromRecord({ pxObjClass: 'X', pzInsKey: 'K', RecipeName: 'Pho', Tags: ['a'], Customer: { Name: 'Ana', pxObjClass: 'Y' }, Empty: { pzX: 1 } });
  assert.deepEqual(JSON.parse(read.text), { RecipeName: 'Pho', Customer: { Name: 'Ana' } });
  assert.equal(read.kept, 2);
  const big = sampleFromRecord({ A: 'x'.repeat(3000), B: 'y'.repeat(3000), C: 'z' });
  assert.ok(big.text.length <= 4000);
  assert.deepEqual(Object.keys(JSON.parse(big.text)), ['A', 'C']);
  assert.equal(big.dropped, 1);
});

test('review fixes: a page of the record (or the case) is never a parameter value or a shown value; nested sample values raise no false warning', () => {
  assert.deepEqual(resolveParameters('{"Recipe": "@R .Customer", "Owner": "@P .Owner"}', () => ({ ID: 1 }), path => (path === 'Customer' ? { Name: 'Ana' } : undefined)).missing, ['Customer', 'Owner']);
  assert.equal(recordScalarAt({ Customer: { Name: 'Ana' }, On: true }, 'Customer'), undefined);
  assert.equal(recordScalarAt({ Customer: { Name: 'Ana' }, On: true }, 'Customer.Name'), 'Ana');
  assert.equal(recordScalarAt({ On: true }, 'On'), 'true');
  const warned = (sample: string, text: string) => checkDesign(designOf(node('card', { record: single('{}', sample) }, [node('heading', { id: 'h', text })]))).some(issue => issue.rule === 'record-placeholder' && issue.nodeId === 'h');
  assert.equal(warned('{"Customer": {"Name": "Ana"}}', '{.Customer.Name}'), false);
  assert.equal(warned('{"RecipeName": "Pho"}', '{.Customer.Name}'), false);
  assert.equal(warned('{"Customer": {"Name": "Ana"}}', '{.Customer.City}'), true);
  assert.equal(warned('{"RecipeName": "Pho"}', '{.Missing}'), true);
});

test('review fixes: Checks disclose what a record layout does where it ships, and parts inside that still read the case', () => {
  const hero = node('hero', { id: 'hero', property: 'Banner', text: 'Hello {.Name}' });
  const metric = node('metric', { id: 'click', text: '{.Total}', options: { ...createNode('metric').options, target: 'https://example.com/{.Name}' } });
  const issues = checkDesign(designOf(node('card', { id: 'rows', record: repeat() }, [hero, metric, node('heading', { id: 'plain', text: '{.RecipeName}' })])));
  const behaviour = issues.find(issue => issue.rule === 'record-behaviour');
  assert.equal(behaviour?.severity, 'info');
  assert.match(behaviour!.message, /stacked one under another/);
  assert.match(behaviour!.message, /form template/);
  assert.match(behaviour!.message, /React SDK starter.*without loading its record/);
  assert.deepEqual(issues.filter(issue => issue.rule === 'record-case-reads').map(issue => issue.nodeId).sort(), ['click', 'hero']);
});

test('review fixes: an avatar inside a record layout carries its photo property to the runner', () => {
  const avatar = node('avatar', { id: 'a', property: 'Owner', options: { ...createNode('avatar').options, photoProperty: 'Photo' } });
  const payload = previewPayload(designOf(node('card', { record: single() }, [avatar])), {}, { dark: false });
  assert.equal(payload.root.children[0].children[0].recordProperty, 'Owner');
  assert.equal(payload.root.children[0].children[0].recordPhoto, 'Photo');
});

test('"Open this record": a card in a record layout passes its record, data page and mode to StudioClick; offered inside record layouts only', () => {
  const card = node('card', { id: 'open', options: { ...createNode('card').options, target: 'record:' } }, [node('text', { id: 't', text: '{.RecipeName}' })]);
  const recipes = node('column', { id: 'recipes', record: repeat() }, [card]);
  const one = node('card', { id: 'one', record: single(), options: { ...createNode('card').options, target: 'record:' } }, [node('heading', { id: 'h', text: '{.RecipeName}' })]);
  const design = designOf(node('input', { id: 'i', text: 'Recipe ID', property: 'RecipeID' }), recipes, one);
  const index = exportFormTemplate(design, {}, { organization: 'Org', library: 'Lib', name: 'Rec', label: 'Rec', columns: 1, mode: 'pega' })['index.tsx'];
  assert.match(index, /<StudioClick target="record:" label="" getPConnect=\{getPConnect\} record=\{record1\} recordPage="D_RecipeList" recordMode="repeat">/);
  assert.match(index, /<StudioClick target="record:" label="" getPConnect=\{getPConnect\} record=\{record1\} recordPage="D_Recipe" recordMode="single">/);
  assert.equal(inRecordLayout(design.root, 'open'), true);
  assert.equal(inRecordLayout(design.root, 'one'), true);
  assert.equal(inRecordLayout(design.root, 'i'), false);
});
