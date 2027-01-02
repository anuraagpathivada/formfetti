import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, flatten, parseDesign } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { dxDefaults, dxFieldSubtypes, dxKey, dxSelection, dxStandardFiles, dxTypeOf, exportDxComponent, exportDxTarget, selectionDesign } from './pega-dx.ts';

const options = { organization: 'Acme', library: 'Ui', name: 'Thing', label: 'Thing' };
const first = (design: Design, kind: string) => flatten(design.root).find(node => node.kind === kind)!;

function freeDesign(): Design {
  const design = createDesign('blank');
  const a = { ...createNode('heading'), id: 'a', x: 40, y: 100, w: 200 };
  const b = { ...createNode('stat'), id: 'b', x: 300, y: 140, w: 200 };
  const c = { ...createNode('input'), id: 'c', x: 40, y: 300, w: 200 };
  return { ...design, root: { ...design.root, kind: 'free', children: [a, b, c] } as StudioNode };
}

test('picks Field for a single field, Template for groups with fields, Widget otherwise', () => {
  const design = createDesign('application');
  assert.equal(dxTypeOf(dxSelection(design, [first(design, 'input').id])), 'Field');
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  assert.equal(dxTypeOf(dxSelection(design, [card.id])), 'Template');
  assert.equal(dxTypeOf(dxSelection(design, [first(design, 'heading').id])), 'Widget');
  // A dual range binds two properties, so on its own it publishes as a FORM template.
  const range = { ...createNode('range'), id: 'r' };
  assert.equal(dxTypeOf([range]), 'Template');
  assert.equal(dxTypeOf(dxSelection(design, [design.root.id, card.id])), 'Template');
});

test('selection keeps top-level nodes in document order', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  const input = first(design, 'input');
  const heading = first(design, 'heading');
  assert.deepEqual(dxSelection(design, [input.id, card.id, heading.id]).map(node => node.id), [heading.id, card.id]);
  assert.deepEqual(dxSelection(design, [design.root.id, input.id]).map(node => node.id), [design.root.id]);
});

test('every package has the standard DX files and a matching config', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  for (const ids of [[first(design, 'select').id], [card.id], [first(design, 'heading').id]]) {
    const pkg = exportDxComponent(design, {}, ids, options);
    for (const file of dxStandardFiles) assert.ok(pkg.files[file], `${pkg.type} has ${file}`);
    const config = JSON.parse(pkg.files['config.json']);
    assert.equal(config.componentKey, 'Acme_Ui_Thing');
    assert.equal(config.name, config.componentKey);
    assert.equal(config.type, pkg.type);
    assert.deepEqual(config.subtype, pkg.subtype);
    assert.match(pkg.files['index.tsx'], /disableDefaultFontLoading[\s\S]*export default Acme_Ui_Thing(Configured)?;/);
    assert.doesNotMatch(pkg.files['index.tsx'], /withConfiguration/);
    assert.match(pkg.files['demo.stories.tsx'], /from '\.\/mock'/);
    assert.match(pkg.files['demo.test.tsx'], /composeStories\(DemoStories\)/);
    assert.match(pkg.files['Docs.mdx'], /<Meta of=\{DemoStories\} \/>/);
    for (const name of Object.keys(pkg.files)) assert.match(name, /^[A-Za-z0-9._-]+$/);
  }
});

test('field package follows the standard Field contract', () => {
  const design = createDesign('application');
  const select = first(design, 'select');
  const pkg = exportDxComponent(design, {}, [select.id], options);
  const config = JSON.parse(pkg.files['config.json']);
  assert.equal(config.subtype, 'Picklist');
  assert.equal(config.defaultConfig.label, '@L $this.label'); // the property's label, like Pega's Field templates
  const formats = JSON.stringify(config.properties);
  for (const format of ['READONLY', 'REQUIRED', 'DISABLED', 'VISIBILITY']) assert.ok(formats.includes(`"${format}"`), format);
  assert.ok(!formats.includes('"VALUE"'), 'the field value is the property placed in the view, not a setting');
  assert.match(pkg.files['index.tsx'], /valueName='value'/);
  assert.match(pkg.files['mock.ts'], /"value": "\.[A-Za-z]/);
  for (const kind of Object.keys(dxFieldSubtypes)) {
    const node = { ...createNode(kind as StudioNode['kind']), id: `n-${kind}` };
    const own = { ...design, root: { ...design.root, children: [node] } };
    assert.equal(exportDxComponent(own, {}, [node.id], options).type, 'Field', kind);
  }
});

test('DX samples stay inside each kind\'s range and fixed choices use the value after the first | (T0-8, nits)', () => {
  const design = createDesign('blank');
  const slider = { ...createNode('slider'), id: 'slider', text: 'Slider', property: 'Level', value: 150, options: { ...createNode('slider').options, max: 100 } };
  const rating = { ...createNode('rating'), id: 'rating', text: 'Stars', property: 'Stars', value: 9, options: { ...createNode('rating').options, max: 5 } };
  const select = { ...createNode('select'), id: 'choice', text: 'Choice', property: 'Choice', detail: 'Easy|E|Extra\nHard|H' };
  const picky = { ...createNode('select'), id: 'picky', text: 'Picky', property: 'Picky', detail: '|\nEmpty|\n|NoLabel\nEasy|E|Extra\nHard|H' };
  const unusable = { ...createNode('select'), id: 'unusable', text: 'Unusable', property: 'Unusable', detail: '|\nEmpty|\n|NoLabel' };
  const range = { ...createNode('range'), id: 'range', text: 'Budget', property: 'BudgetLow', value: 150, options: { ...createNode('range').options, high: 200, max: 100 } };
  const own = { ...design, root: { ...design.root, kind: 'column' as const, children: [slider, rating, select, picky, unusable, range] } };
  assert.match(exportDxComponent(own, {}, [slider.id], options).files['mock.ts'], /"value": 100/);
  assert.match(exportDxComponent(own, {}, [rating.id], options).files['mock.ts'], /"value": 5/);
  assert.match(exportDxComponent(own, {}, [select.id], options).files['mock.ts'], /"value": "E\|Extra"/, 'the first "|" splits label from value');
  assert.match(exportDxComponent(own, {}, [picky.id], options).files['mock.ts'], /"value": "E\|Extra"/, 'the first usable choice: label and value both filled in');
  const unusableMock = exportDxComponent(own, {}, [unusable.id], options).files['mock.ts'];
  const unusableConfig = JSON.parse(/export const configProps = ([\s\S]*?);\n\nexport const stateProps/.exec(unusableMock)![1]) as Record<string, unknown>;
  assert.equal(unusableConfig.value, '', 'no usable choice: empty sample');
  const pickyCard = { ...createNode('card'), id: 'picky-card', children: [picky] };
  const pickyDetails = { ...design, root: { ...design.root, kind: 'column' as const, children: [pickyCard] } };
  assert.match(exportDxTarget('details', pickyDetails, {}, [pickyCard.id], options).files['mock.ts'], /:\s*"E\|Extra"/, 'read-only display sample: first usable choice');
  const card = { ...createNode('card'), id: 'card', children: [range] };
  const withCard = { ...design, root: { ...design.root, kind: 'column' as const, children: [card] } };
  for (const pkg of [exportDxComponent(withCard, {}, [card.id], options), exportDxTarget('details', withCard, {}, [card.id], options)]) {
    const mock = pkg.files['mock.ts'];
    assert.equal((mock.match(/Value": 100/g) ?? []).length, 2, `${pkg.subtype}: range lower and upper samples clamped to the scale`);
    assert.ok(!mock.includes(': 150') && !mock.includes(': 200'), `${pkg.subtype}: no sample above the scale`);
  }
});

test('template package reuses the editable FORM generator with standard files', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  const pkg = exportDxComponent(design, {}, [card.id], options);
  assert.equal(pkg.subtype, 'FORM');
  assert.ok(Object.keys(pkg.files).some(name => /^EmbeddedField[0-9a-f]{16}\.tsx$/.test(name)));
  const mock = pkg.files['mock.ts'];
  assert.match(mock, /stateProps: Record<string, string> = \{\n\s+"field[0-9a-f]{16}Value": "\./);
});

test('widget package is static, sandboxed and sized', () => {
  const design = freeDesign();
  const pkg = exportDxComponent(design, {}, ['a', 'b'], { ...options, label: 'KPIs' });
  assert.equal(pkg.type, 'Widget');
  assert.deepEqual(pkg.subtype, ['PAGE', 'CASE']);
  // Drawn in the page (no frame, no inline styles): works under Pega's strict content security policy.
  assert.doesNotMatch(pkg.files['index.tsx'], /<iframe|srcDoc|style=\{\{/);
  assert.match(pkg.files['index.tsx'], /<StaticPart id='canvas'/);
  assert.ok(JSON.parse(pkg.files['static-markup.json']).canvas.html.includes('studio-sample'));
  assert.match(pkg.files['index.tsx'], /<CardHeader><Text variant='h2'>\{title\}<\/Text><\/CardHeader>/);
  assert.equal(JSON.parse(pkg.files['config.json']).defaultConfig.title, 'KPIs');
});

test('selection design is valid and keeps free positions relative', () => {
  const design = freeDesign();
  const sub = selectionDesign(design, dxSelection(design, ['b', 'a']));
  parseDesign(structuredClone(sub));
  assert.equal(sub.root.kind, 'free');
  assert.deepEqual(sub.root.children.map(node => [node.id, node.x, node.y]), [['a', 0, 0], ['b', 260, 40]]);
  const stack = createDesign('application');
  const nested = selectionDesign(stack, [first(stack, 'input'), first(stack, 'heading')]);
  assert.equal(nested.root.kind, 'column');
  assert.throws(() => selectionDesign(stack, []), /Select a component/);
});

test('keys, defaults and escaping', () => {
  assert.equal(dxKey({ organization: 'my org', library: '2 lib', name: 'a-b c', label: '' }), 'MyOrg_Lib_ABC');
  const design = createDesign('application');
  const input = { ...first(design, 'input'), text: 'Name <script>{x}</script>' };
  const own = { ...design, root: { ...design.root, children: [input] } };
  assert.equal(dxDefaults(own, [input]).name, 'NameScriptXScript');
  const card = { ...createNode('card'), name: 'Customer details' };
  assert.equal(dxDefaults(own, [card]).name, 'CustomerDetails');
  const pkg = exportDxComponent(own, {}, [input.id], { ...options, label: '' });
  assert.ok(!pkg.files['Docs.mdx'].includes('<script>'));
  assert.ok(!pkg.files['mock.ts'].includes('<script>'));
});

test('Field subtypes are the ones Pega matches under Display as (not the builder template folder names)', () => {
  // Pega's builder writes Text-Input as "Text" and the Picklist variants as "Picklist"; anything else keeps a Field
  // out of the property's Display as list.
  assert.equal(dxFieldSubtypes.input, 'Text');
  assert.equal(dxFieldSubtypes.radio, 'Picklist');
  for (const subtype of Object.values(dxFieldSubtypes)) assert.ok(['Text', 'Text-Paragraph', 'Date', 'Picklist', 'Boolean', 'Decimal', 'Integer'].includes(subtype!), subtype);
});

test('a published Field leaves view-author settings to Pega: property label, no preset required/placeholder', () => {
  const app = createDesign('application');
  const input = flatten(app.root).find(node => node.kind === 'input')!;
  input.required = true;
  const pkg = exportDxComponent(app, {}, [input.id], options);
  const config = JSON.parse(pkg.files['config.json']);
  assert.equal(config.defaultConfig.label, '@L $this.label');
  for (const name of ['required', 'placeholder', 'helperText', 'disabled']) assert.equal(config.defaultConfig[name], undefined, name);
  const settings = JSON.stringify(config.properties);
  assert.doesNotMatch(settings, /"name":"placeholder"[^}]*defaultValue/);
  // The runtime does not fall back to the design's required flag or placeholder either.
  assert.doesNotMatch(pkg.files['StudioField.tsx'], /"required":true/);
});

/** A card with a text input, a select and a static component (what verify:dx bundles as a Read-only display). */
function detailsDesign(): { design: Design; card: StudioNode } {
  const design = createDesign('blank');
  const card = { ...createNode('card'), id: 'card', children: [
    { ...createNode('input'), id: 'title', text: 'Recipe title', property: 'RecipeTitle', rules: { visible: { match: 'all' as const, when: [{ property: 'Archived', op: 'unchecked' as const }] }, required: { match: 'all' as const, when: [{ property: 'Locked', op: 'checked' as const }] }, check: { minLength: 3, message: 'Say a bit more.' } } },
    { ...createNode('select'), id: 'cuisine', text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai' },
    { ...createNode('metric'), id: 'kpi' },
  ] } as StudioNode;
  return { design: parseDesign({ ...design, root: { ...design.root, kind: 'column', children: [card] } as StudioNode }), card };
}

test('read-only display: Template DETAILS with the field property settings and region A only', () => {
  const { design, card } = detailsDesign();
  const key = dxKey({ organization: 'Studio', library: 'Details', name: 'Recipe', label: 'Recipe' });
  assert.equal(key, 'Studio_Details_Recipe');
  const pkg = exportDxTarget('details', design, {}, [card.id], { organization: 'Studio', library: 'Details', name: 'Recipe', label: 'Recipe' });
  assert.equal(pkg.type, 'Template');
  assert.equal(pkg.subtype, 'DETAILS');
  const config = JSON.parse(pkg.files['config.json']);
  assert.equal(config.type, 'Template');
  assert.equal(config.subtype, 'DETAILS');
  assert.equal(config.icon, 'OneColumnDetails.svg');
  assert.ok(pkg.files['OneColumnDetails.svg'], 'the icon the config names ships with it');
  assert.equal(config.componentKey, key);
  assert.equal(config.name, key);
  for (const file of dxStandardFiles) assert.ok(pkg.files[file], file);
  const settings = config.properties.slice(0, -1);
  assert.equal(settings.length, 2, 'one property setting per field');
  for (const setting of settings) {
    assert.equal(setting.format, 'PROPERTY');
    assert.match(setting.name, /^field[0-9a-f]{16}Value$/);
    assert.match(setting.defaultValue, /^@P \.(RecipeTitle|CuisineType)$/);
  }
  assert.deepEqual(config.properties.at(-1), { name: 'A', label: 'Region A', format: 'CONTENTPICKER', addTypeList: ['Fields', 'Views'], allowCreatingGroup: true });
  const text = JSON.stringify(config);
  assert.doesNotMatch(text, /"Slot|NumCols|templateOverrideMode|showHighlightedData|UIComponents/);
  assert.deepEqual(Object.keys(config.defaultConfig).sort(), settings.map((setting: { name: string }) => setting.name).sort());
  // The bundler (bundle-template.mjs) checks exactly these: key shape, type → folder, componentKey and name.
  assert.match(pkg.componentKey, /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/);
  assert.equal(({ Template: 'template', Field: 'field', Widget: 'widget' } as Record<string, string>)[config.type], 'template');
  // FIELDS.json stays, so the publish record lists the bindings.
  assert.equal(JSON.parse(pkg.files['FIELDS.json']).length, 2);
  assert.deepEqual(JSON.parse(pkg.files['BINDINGS.json']), []);
});

test('read-only display: fields forced read-only, no writes, checks or validators in the generated source', () => {
  const { design, card } = detailsDesign();
  const pkg = exportDxTarget('details', design, {}, [card.id], options);
  const index = pkg.files['index.tsx'];
  assert.match(index, /const readOnly = true as boolean;/);
  assert.match(index, /const displayMode: string = 'LABELS_LEFT';/);
  assert.doesNotMatch(index, /const \{ children, readOnly, displayMode/);
  // Nothing in the layout or the rules runtime it ships checks, validates or writes (rules.ts, the shared evaluator,
  // ships as before and is only asked whether a component is shown).
  assert.deepEqual(Object.keys(pkg.files).filter(name => name.startsWith('StudioRule')), ['StudioRuleDisplay.tsx']);
  for (const [name, source] of Object.entries(pkg.files).filter(([name]) => name === 'index.tsx' || name.startsWith('StudioRule'))) for (const banned of ['studioSubmitCheck', 'setCustomValidator', 'addFieldNode', 'valueProblem', 'getMessageManager', 'StudioChat']) assert.ok(!source.includes(banned), `${banned} in ${name}`);
  // Visibility rules stay ("shown when"); required and checks are dropped.
  assert.match(index, /<StudioRule getPConnect=\{getPConnect\} rules=\{RULES\["title"\]\}>/);
  assert.match(index, /const RULES: Record<string, FieldRules> = \{"title":\{"visible":/);
  assert.doesNotMatch(index, /"required":|"check":/);
  // Region A is where Pega's own content draws; the static component draws as designed.
  assert.match(index, /regions\.has\('a'\) && !fieldsPlaced && renderRegion\('A', 'additional fields'\)/);
  assert.match(index, /setInheritedProp\?\.\('readOnly', true\)/);
  assert.match(index, /<StaticPart /);
  assert.match(pkg.files['demo.test.tsx'], /expect\(updates\)\.toEqual\(\[\]\)/);
  assert.match(pkg.files['demo.test.tsx'], /Case value [0-9a-f]{6}/);
  assert.match(pkg.files['Docs.mdx'], /Details view/);
  assert.match(pkg.files['Docs.mdx'], /not yet verified/);
});

test('read-only display: a designed region holds region A; a conversation shows its answers as lines', () => {
  const design = createDesign('blank');
  const chat = { ...createNode('conversation'), id: 'chat', children: [
    { ...createNode('input'), id: 'q1', text: 'Recipe title', property: 'RecipeTitle' },
    { ...createNode('fileupload'), id: 'q2', text: 'Photo' },
  ] } as StudioNode;
  const region = { ...createNode('region'), id: 'more', name: 'More' } as StudioNode;
  const own = parseDesign({ ...design, root: { ...design.root, kind: 'column', children: [chat, region] } as StudioNode });
  const index = exportDxTarget('details', own, {}, [own.root.id], options).files['index.tsx'];
  assert.ok(!index.includes('StudioChat'));
  assert.ok(!index.includes('StudioUpload'), 'nothing is uploaded from a read-only display');
  assert.match(index, /className='studio-native-conversation studio-box-\w+'/);
  assert.match(index, /aria-label='Region A'>\{renderRegion\('A', 'Region A'\)\}/);
  assert.ok(!index.includes('studio-extra-fields\'>'), 'region A is drawn once, at the designed region');
});

test('explicit targets match exportDxComponent for the kind it would pick, and refuse content that does not fit', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  const input = first(design, 'input');
  const heading = first(design, 'heading');
  assert.deepEqual(exportDxTarget('form', design, {}, [card.id], options), exportDxComponent(design, {}, [card.id], options));
  assert.deepEqual(exportDxTarget('field', design, {}, [input.id], options), exportDxComponent(design, {}, [input.id], options));
  assert.deepEqual(exportDxTarget('widget', design, {}, [heading.id], options), exportDxComponent(design, {}, [heading.id], options));
  // A single field also publishes as a form template or a read-only display.
  assert.equal(exportDxTarget('form', design, {}, [input.id], options).subtype, 'FORM');
  assert.equal(exportDxTarget('details', design, {}, [input.id], options).subtype, 'DETAILS');
  // A static step screen: a form template without fields.
  const screen = exportDxTarget('static-form', design, {}, [heading.id], options);
  assert.equal(screen.type, 'Template');
  assert.equal(screen.subtype, 'FORM');
  assert.throws(() => exportDxTarget('details', design, {}, [heading.id], options), /needs at least one field/);
  assert.throws(() => exportDxTarget('widget', design, {}, [card.id], options), /has fields/);
  assert.throws(() => exportDxTarget('field', design, {}, [card.id], options), /single form field/);
  assert.throws(() => exportDxTarget('edit-widget', design, {}, [heading.id], options), /needs at least one field/);
});

test('editable widget: a PAGE/CASE Widget saving through Edit details with If-Match, never handling tokens', () => {
  // The template's fields bound to Pega properties (unbound fields are never saved by an editable widget).
  const bindAll = (node: StudioNode): StudioNode => ({ ...node, property: ['input', 'textarea', 'select', 'date', 'checkbox'].includes(node.kind) ? (node.text || 'Field').replace(/[^A-Za-z]/g, '') : node.property, children: node.children.map(bindAll) });
  const template = createDesign('application');
  const design = { ...template, root: bindAll(template.root) };
  const card = flatten(design.root).find(node => node.kind === 'card')!;
  const pkg = exportDxTarget('edit-widget', design, {}, [card.id], { organization: 'Studio', library: 'Widgets', name: 'Recipe', label: 'Recipe' });
  assert.equal(pkg.componentKey, 'Studio_Widgets_Recipe');
  assert.equal(pkg.type, 'Widget');
  assert.deepEqual(pkg.subtype, ['PAGE', 'CASE']);
  const config = JSON.parse(pkg.files['config.json']);
  assert.equal(config.type, 'Widget');
  assert.deepEqual(config.subtype, ['PAGE', 'CASE']);
  for (const name of dxStandardFiles) assert.ok(pkg.files[name], name);
  const index = pkg.files['index.tsx'];
  assert.match(index, /getRestClient\(\)\.invokeCustomRestApi\(`\/api\/application\/v2\/cases\/\$\{encodeURIComponent\(caseId\)\}\/actions\/pyUpdateCaseDetails\?viewType=\$\{viewType\}`/);
  assert.match(index, /'If-Match': eTag/);
  assert.match(index, /editDetails\(caseId, 'none', 'PATCH', \{ content: changed \}, phase\.eTag\)/);
  assert.match(index, /CASE_INFO_ID/);
  assert.doesNotMatch(index, /Authorization|access_token|Bearer|localStorage|sessionStorage/i);
  // The helpers ship as-is; the layout is the FORM generator's, with nothing added to Pega's form.
  assert.ok(pkg.files['edit-widget.ts'].includes('export function saveProblem'));
  assert.ok(pkg.files['EditLayout.tsx']);
  assert.doesNotMatch(pkg.files['EditLayout.tsx'], /studioSubmitCheck|addFieldNode|getMessageManager|in this region in App Studio/);
  // Its rules runtime draws by the rules only: nothing is added to Pega's form (StudioRule.tsx does not ship).
  assert.ok(!pkg.files['StudioRule.tsx']);
  for (const name of ['StudioRuleDisplay.tsx', 'StudioRuleField.tsx']) if (pkg.files[name]) assert.doesNotMatch(pkg.files[name], /studioSubmitCheck|addFieldNode|getMessageManager/, name);
  // Where it goes and what was checked, in the docs and the widget itself.
  for (const file of ['index.tsx', 'Docs.mdx']) assert.match(pkg.files[file].replace(/&#\d+;/g, ''), /Checked on Pega 26\.1/, file);
  assert.match(index, /add it to a case-page tab or to Utilities/);
  assert.doesNotMatch(Object.values(pkg.files).join('\n'), /Region A → Add → Widgets/);
  // Demo test: render, save, lock, stale eTag, landing page, no Edit details action.
  const test = pkg.files['demo.test.tsx'];
  for (const name of ['shows the case values', 'Save sends If-Match', 'a locked case', 'a stale eTag (409)', '403 Pega_API_021', 'on a landing page', 'without the Edit details action']) assert.ok(test.includes(name), name);
  // The generated regex keeps its escaped dots (a template literal used to drop the backslash: /26.1/).
  assert.ok(test.includes('/Checked on Pega 26\\.1; not yet on 25\\.1/'));
});

test('editable widget: keeps the design layout and draws fields it cannot save read-only with the reason', () => {
  const design = createDesign('blank');
  const title = { ...createNode('input'), id: 'w-title', text: 'Recipe title', property: 'RecipeTitle' };
  const cuisine = { ...createNode('select'), id: 'w-cuisine', text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai' };
  const photos = { ...createNode('fileupload'), id: 'w-photos', text: 'Photos', property: 'Photos' };
  const signature = { ...createNode('signature'), id: 'w-sign', text: 'Signature', property: '' };
  const chat = { ...createNode('conversation'), id: 'w-chat', children: [{ ...createNode('input'), id: 'w-chat-q', text: 'Notes', property: 'Notes' }] };
  const row = { ...createNode('row'), id: 'w-row', columns: 2, children: [title, cuisine] };
  const root = { ...design.root, kind: 'column', children: [row, photos, signature, chat] } as StudioNode;
  const own = parseDesign({ ...design, root });
  const pkg = exportDxTarget('edit-widget', own, {}, [root.id], options);
  const layout = pkg.files['EditLayout.tsx'];
  // The columns design keeps its grid.
  const rowBox = /className='studio-native-row (studio-box-\w+)'/.exec(layout)?.[1];
  assert.ok(rowBox, 'the row has its layout class');
  assert.match(pkg.files['styles.ts'], new RegExp(`\\.${rowBox} \\{ [^}]*display: grid; grid-template-columns: repeat\\(auto-fill`));
  const fields = JSON.parse(/const FIELDS: StudioField\[\] = (.*);\n/.exec(pkg.files['index.tsx'])![1]);
  const byProperty = Object.fromEntries(fields.map((field: { property: string }) => [field.property, field]));
  assert.equal(byProperty.RecipeTitle.locked, undefined);
  assert.equal(byProperty.CuisineType.locked, undefined);
  // Attachments and conversation questions become read-only stand-ins with the reason; a signature without a
  // property is a line of text.
  assert.equal(byProperty.Photos.locked, 'This field cannot be saved from a widget.');
  assert.equal(byProperty.Notes.locked, 'This field cannot be saved from a widget.');
  assert.match(layout, /Signature: This field cannot be saved from a widget\./);
  assert.doesNotMatch(layout, /StudioChat|StudioUpload|StudioWidget /);
  // Read-only per field at run time: its readOnly and helper text settings.
  assert.match(pkg.files['index.tsx'], /props\[field\.readOnly\] = true; props\[field\.helperText\] = reason;/);
  // The demo checks a field outside the Edit details view says why it cannot be saved.
  assert.match(pkg.files['demo.test.tsx'], /Not in this case type's Edit details view, so it cannot be saved here\./);
});

test('editable widget: a field without a Pega property is never bound to a guess and never saved', () => {
  const design = createDesign('blank');
  const bound = { ...createNode('input'), id: 'u-bound', text: 'Cuisine', property: 'CuisineType' };
  const unbound = { ...createNode('input'), id: 'u-title', text: 'Recipe title', property: '' };
  const range = { ...createNode('range'), id: 'u-range', text: 'Servings', property: 'ServingsLow', options: {} };
  const root = { ...design.root, kind: 'column', children: [bound, unbound, range] } as StudioNode;
  const own = parseDesign({ ...design, root });
  const pkg = exportDxTarget('edit-widget', own, {}, [root.id], options);
  const index = pkg.files['index.tsx'];
  const fields = JSON.parse(/const FIELDS: StudioField\[\] = (.*);\n/.exec(index)![1]);
  const bindings = JSON.parse(/const BINDINGS: Record<string, string> = (.*);\n/.exec(index)![1]);
  // The label-derived property (RecipeTitle) and the guessed upper value (ServingsLowHigh) appear nowhere.
  assert.doesNotMatch(index, /RecipeTitle|ServingsLowHigh/);
  assert.ok(!Object.values(bindings).includes('RecipeTitle'));
  assert.deepEqual(fields.map((field: { property: string }) => field.property).sort(), ['CuisineType', 'ServingsLow']);
  // The unbound field is a line of text with the reason; the range shows its lower value read-only, never writable.
  assert.match(pkg.files['EditLayout.tsx'], /Recipe title: No Pega property was chosen for this field, so it cannot be saved\./);
  const lower = fields.find((field: { property: string }) => field.property === 'ServingsLow');
  assert.equal(lower.locked, 'No Pega property was chosen for the upper value, so this range cannot be saved.');
  assert.equal(lower.upper, undefined);
  assert.equal(fields.find((field: { property: string }) => field.property === 'CuisineType').locked, undefined);
});

test('editable widget: Save runs the design checks first and sends nothing while one fails', () => {
  const design = createDesign('blank');
  const title = { ...createNode('input'), id: 'c-title', text: 'Recipe title', property: 'RecipeTitle', rules: { check: { minLength: 3 } } };
  const notes = { ...createNode('input'), id: 'c-notes', text: 'Notes', property: 'Notes' };
  const root = { ...design.root, kind: 'column', children: [title, notes] } as StudioNode;
  const own = parseDesign({ ...design, root });
  const pkg = exportDxTarget('edit-widget', own, {}, [root.id], options);
  const index = pkg.files['index.tsx'];
  assert.ok(pkg.files['rules.ts'].includes('export function formProblems'));
  assert.match(index, /import \{ formProblems \} from '\.\/rules';/);
  const fields = JSON.parse(/const FIELDS: StudioField\[\] = (.*);\n/.exec(index)![1]);
  assert.deepEqual(fields.find((field: { property: string }) => field.property === 'RecipeTitle').check, { label: 'Recipe title', required: false, rules: { check: { minLength: 3 } } });
  assert.equal(fields.find((field: { property: string }) => field.property === 'Notes').check, undefined);
  // The check runs before the PATCH, and a refusal returns before anything is sent.
  const save = index.slice(index.indexOf('const save = async'));
  assert.ok(save.indexOf('openProblems()') < save.indexOf("editDetails(caseId, 'none', 'PATCH'"));
  assert.match(save, /if \(problems\.length\) \{ setDone\(''\); setProblem\(\[NOT_SAVED, \.\.\.problems\]\.join\(' '\)\); return; \}/);
  // The generated demo test types a value the check refuses and expects no PATCH.
  const test = pkg.files['demo.test.tsx'];
  assert.ok(test.includes(`test("Save waits for the design's checks`));
  assert.ok(test.includes('{ value: "xx" }'), 'types two characters');
  assert.ok(test.includes('"Not saved. Recipe title needs at least 3 characters."'));
  // Without checks, nothing extra ships.
  const plain = exportDxTarget('edit-widget', parseDesign({ ...design, root: { ...root, children: [notes] } }), {}, [root.id], options);
  assert.equal(plain.files['rules.ts'], undefined);
  assert.doesNotMatch(plain.files['demo.test.tsx'], /Save waits/);
});

test('a Display-as companion is published with the subtype of the property it shows', async () => {
  const { companionSubtype } = await import('./pega-dx.ts');
  const chips = { kind: 'togglegroup' as const, options: {} };
  assert.equal(companionSubtype(chips, { type: 'Text', options: [] }), 'Text');
  assert.equal(companionSubtype(chips, { type: 'Text', options: ['Breakfast', 'Dinner'] }), 'Picklist');
  assert.equal(companionSubtype(chips, undefined), undefined);
  assert.equal(companionSubtype({ kind: 'rating' as const, options: {} }, { type: 'Integer', options: [] }), undefined);
});

test('a card with a heading around one bound data component publishes as that live widget, not a snapshot', async () => {
  const { createNode } = await import('./studio.ts');
  const { dxDecision, liveNodeOf } = await import('./pega-dx.ts');
  const timeline = { ...createNode('timeline'), source: { dataPage: 'D_pyWorkHistory', parameters: '{}', fields: [], labels: [], limit: 8, aggregate: 'count' } } as never as ReturnType<typeof createNode>;
  const card = { ...createNode('card'), children: [createNode('heading'), timeline] };
  assert.equal(liveNodeOf([card]), timeline);
  assert.equal(dxDecision([card]).live, true);
  const two = { ...card, children: [...card.children, { ...timeline, id: 'other' }] };
  assert.equal(dxDecision([two]).live, false, 'two data components stay a static widget');
  assert.equal(dxDecision([{ ...card, children: [createNode('heading'), createNode('image'), timeline] }]).live, false, 'other content stays static');
});

// ── Pega's component rules (product direction step 2, 2026-11-23) ────────────────────────────────────────────────
test('stories cover each state with a control per authoring property; tests draw every state', async () => {
  const { exportDxComponent, storyControls, storyStates, withWidth, withStandardFiles, formWidthKinds } = await import('./pega-dx.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('blank');
  const field = { ...createNode('tags'), property: 'Notes' };
  design.root.children = [field];
  const pkg = exportDxComponent(design, {}, [field.id], { organization: 'Qa', library: 'Fields', name: 'Notes', label: 'Notes' });
  const config = JSON.parse(pkg.files['config.json']);
  assert.equal(config.defaultConfig.isFormWidth, true, 'wide fields declare the full form width');
  for (const name of Object.keys(storyControls(config.properties))) assert.match(pkg.files['demo.stories.tsx'], new RegExp(`"${name}"`));
  for (const state of storyStates('Field')) assert.match(pkg.files['demo.stories.tsx'], new RegExp(`export const ${state.name}: Story`));
  assert.match(pkg.files['demo.test.tsx'], /test\.each\(Object\.entries\(composeStories\(DemoStories\)\)\)/);
  assert.ok(formWidthKinds.has('signature') && !formWidthKinds.has('input'));
  // A plain input keeps Pega's own width.
  const input = { ...createNode('input'), property: 'Title' };
  design.root.children = [input];
  const plain = withWidth(exportDxComponent(design, {}, [input.id], { organization: 'Qa', library: 'Fields', name: 'Title', label: 'Title' }), [input]);
  assert.equal(JSON.parse(plain.files['config.json']).defaultConfig.isFormWidth, undefined);
  // Published as-is (form templates, companions): the standard files are added, nothing else changes.
  const added = withStandardFiles({ componentKey: 'Qa_Forms_Step', files: { 'index.tsx': 'x', 'config.json': JSON.stringify({ type: 'Template', label: 'Step', properties: [{ name: 'heading', format: 'TEXT' }, { name: 'Fields', format: 'CONTENTPICKER' }], defaultConfig: { heading: 'Hi', value: '@P .Title' } }) } as Record<string, string> });
  assert.match(added.files['demo.stories.tsx'], /"heading"/);
  assert.doesNotMatch(added.files['demo.stories.tsx'], /"Fields"/, 'Pega-handled formats get no control');
  assert.match(added.files['mock.ts'], /"value": "\.Title"/);
  assert.equal(withStandardFiles(added), added, 'a package with stories is left alone');
});

test('embedded template fields carry Pega test IDs', async () => {
  const { createDesign, createNode, exportFormTemplate } = await import('./studio.ts');
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('input'), property: 'RecipeTitle' }];
  const files = exportFormTemplate(design, {}, { organization: 'Qa', library: 'Forms', name: 'Ids', label: 'Ids', columns: 1 });
  assert.match(files['index.tsx'], /testId="RecipeTitle"/);
  const field = Object.entries(files).find(([name]) => /^EmbeddedField.*\.tsx$/.test(name))?.[1] ?? '';
  assert.match(field, /const testType: string = "input";/);
  assert.match(field, /:\$\{testType\}:control/);
  assert.match(field, /:\$\{testType\}:label/);
});

test('your own React component on an Integer property publishes as a Pega Field (Display as in Pega\'s own form)', async () => {
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const { publishAs } = await import('./publish-kinds.ts');
  const code = "import * as React from 'react';\nimport type { StudioComponentProps } from './studio-component';\n\nexport default function Meter(props: StudioComponentProps) { return <p>{String(props.value)}</p>; }\n";
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Heat meter', kind: 'react', code, settings: [{ key: 'level', label: 'Level', type: 'property', default: 'HeatLevel', pegaType: 'Integer' }, { key: 'fieldLabel', label: 'Field label', type: 'text', default: 'Spiciness' }] }), status: 'approved' as const };
  const design = createDesign('blank');
  const node = { ...createNode('custom'), id: 'own', custom: { id: pkg.id, values: {} } };
  design.root = { ...createNode('column'), children: [node] };
  design.custom = { [pkg.id]: pkg };
  assert.equal(publishAs([node], { design }).kind, 'field');
  const out = exportDxComponent(design, {}, ['own'], options);
  assert.equal(out.type, 'Field');
  assert.equal(out.subtype, 'Integer');
  const config = JSON.parse(out.files['config.json']);
  assert.equal(config.type, 'Field');
  assert.equal(config.subtype, 'Integer');
  const index = out.files['index.tsx'];
  assert.match(index, /getActionsApi\(\)/);
  assert.match(index, /actions\.updateFieldValue\(property, next\)/);
  assert.match(index, /actions\.triggerFieldChange\(property, next\)/);
  // Pega's label fills the component's own label setting; read-only/disabled/display mode give no set.
  assert.match(index, /"fieldLabel": props\.label/);
  // Pega's lint (react/no-unused-prop-types, live 2026-12-09) refused a declared but unused \`required\` prop.
  for (const prop of [...index.matchAll(/^  (\w+)\?: /gm)].map(match => match[1])) assert.match(index, new RegExp(`props\\.${prop}\\b`), prop);
  assert.match(index, /const editable = !on\(props\.readOnly\) && !on\(props\.disabled\) && !props\.displayMode/);
  assert.ok(Object.keys(out.files).some(name => /^Own[\w]+\.tsx$/.test(name) && out.files[name] === code));
  assert.doesNotMatch(Object.values(out.files).join('\n'), /style=\{\{/);
  // Without a stated Pega type it stays what it was (a widget).
  const untyped = { ...pkg, settings: pkg.settings.map(setting => ({ ...setting, pegaType: undefined })) };
  assert.notEqual(publishAs([node], { design: { ...design, custom: { [pkg.id]: untyped } } }).kind, 'field');
});

test("a step form template draws no frame of its own inside Pega's assignment card (live 26.1.1, 2026-12-10)", async () => {
  const { createDesign, createNode, exportFormTemplate } = await import('./studio.ts');
  const design = createDesign('blank');
  // A recorded or redesigned screen: the page holds one card that wraps the whole screen.
  const card = { ...createNode('card'), text: 'Record Repair Estimate', children: [{ ...createNode('input'), property: 'PartsCost' }] };
  design.root.children = [card];
  const files = exportFormTemplate(design, {}, { organization: 'Qa', library: 'Forms', name: 'Frame', label: 'Frame', columns: 1 });
  assert.doesNotMatch(files['styles.ts'], /border-top: 4px/, 'the wrapper is no second card');
  assert.match(files['styles.ts'], /\.studio-native-frame \{ border: 0 !important;/);
  assert.match(files['index.tsx'], /studio-native-card studio-native-frame/, 'the screen-wide card draws frameless');
  // Two cards side by side are the design's own: they keep their frame.
  design.root.children = [card, { ...createNode('card'), text: 'Second', children: [{ ...createNode('input'), property: 'LabourCost' }] }];
  const two = exportFormTemplate(design, {}, { organization: 'Qa', library: 'Forms', name: 'Frame', label: 'Frame', columns: 1 });
  assert.doesNotMatch(two['index.tsx'], /studio-native-card studio-native-frame/);
  // A kit with card shadows and padding (Fintech indigo, as on M-8004): its card rules are !important, so they must not
  // reach the wrapper or a frameless card (live 26.1.1, 2026-12-11: a shadowed box with its edge on the fields).
  const { builtInKits, applyKit } = await import('./design-kits.ts');
  const kit = builtInKits.find(item => item.id === 'kit-fintech-indigo')!;
  design.root.children = [card];
  const kitted = applyKit(design, kit);
  const styles = exportFormTemplate(kitted, {}, { organization: 'Qa', library: 'Forms', name: 'Frame', label: 'Frame', columns: 1 })['styles.ts'];
  const shadowRules = styles.split('\n').filter(line => /box-shadow: (?!none)/.test(line) && /studio-native-card|^\s*&[ ,{]/.test(line));
  assert.ok(shadowRules.length > 0, 'the kit styles cards');
  for (const line of shadowRules) {
    assert.match(line, /\.studio-native-card:not\(\.studio-native-frame\)/, line);
    assert.doesNotMatch(line, /(^|,)\s*&\s*(,|\{)/, `the wrapper is no card: ${line}`);
  }
});

test('a design used as a single field may hold your own component on a typed Pega property (it publishes as a Field)', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { checkDesign } = await import('./guidelines.ts');
  const pkg = { format: 'constellation-studio/custom@1' as const, id: 'dm', name: 'Damage map', description: '', kind: 'react' as const, markup: '', code: 'export default function Component() { return null; }', settings: [{ key: 'areas', label: 'Areas', type: 'property' as const, default: '', pegaType: 'Text' as const }], sample: {}, version: 1, source: 'ai' as const, status: 'approved' as const };
  const design = { ...createDesign('blank'), usedFor: 'field' as const, custom: { dm: pkg } };
  design.root.children = [{ ...createNode('custom'), custom: { id: 'dm', values: { areas: 'DamageAssessment.DamagedVehicleAreas' } } }];
  assert.ok(!checkDesign(design, { usedFor: 'field' }).some(issue => issue.rule === 'used-for-field-shape'));
  const untyped = { ...design, custom: { dm: { ...pkg, settings: [{ ...pkg.settings[0], pegaType: undefined }] } } };
  assert.ok(checkDesign(untyped, { usedFor: 'field' }).some(issue => issue.rule === 'used-for-field-shape'), 'without a Pega type it is no Field');
});

test("an own-component Field draws Pega's field anatomy (label, required, helper, message) unless the component draws its label", async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { exportDxComponent } = await import('./pega-dx.ts');
  const pkg = { format: 'constellation-studio/custom@1' as const, id: 'dm', name: 'Damage map', description: '', kind: 'react' as const, markup: '', code: 'export default function Component() { return null; }', settings: [{ key: 'areas', label: 'Areas', type: 'property' as const, default: '', pegaType: 'Text' as const }], sample: {}, version: 1, source: 'ai' as const, status: 'approved' as const };
  const design = { ...createDesign('blank'), custom: { dm: pkg } };
  const node = { ...createNode('custom'), custom: { id: 'dm', values: { areas: 'DamageAssessment.DamagedVehicleAreas' } } };
  design.root.children = [node];
  const files = exportDxComponent(design, {}, [node.id], { organization: 'Studio', library: 'Fields', name: 'DamageMap', label: 'Damage map' }).files;
  assert.match(files['index.tsx'], /import \{ Configuration, FieldValueList, FormField \} from '@pega\/cosmos-react-core'/);
  for (const prop of [...files['index.tsx'].matchAll(/^  (\w+)\?: /gm)].map(match => match[1])) assert.match(files['index.tsx'], new RegExp(`props\\.${prop}\\b`), prop);
  assert.match(files['index.tsx'], /<FormField as='fieldset' label=\{label\}/);
  assert.match(files['index.tsx'], /required=\{on\(props\.required\)\}/);
  assert.match(files['index.tsx'], /<FieldValueList variant='stacked'/);
  const labelled = { ...design, custom: { dm: { ...pkg, settings: [...pkg.settings, { key: 'fieldLabel', label: 'Label', type: 'text' as const, default: '' }] } } };
  const own = exportDxComponent(labelled, {}, [node.id], { organization: 'Studio', library: 'Fields', name: 'DamageMap', label: 'Damage map' }).files['index.tsx'];
  assert.doesNotMatch(own, /<FormField/, 'a component with its own label setting draws it');
  // A screen-reader name (ariaLabel) is no visible label: Pega's label is still drawn (live 2026-12-11, damage map).
  const aria = { ...design, custom: { dm: { ...pkg, settings: [...pkg.settings, { key: 'ariaLabel', label: 'Name for screen readers', type: 'text' as const, default: 'Damaged areas' }] } } };
  assert.match(exportDxComponent(aria, {}, [node.id], { organization: 'Studio', library: 'Fields', name: 'DamageMap', label: 'Damage map' }).files['index.tsx'], /<FormField/);
});
