import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDesign, createNode, exportFormTemplate, parseDesign, templateDefaults } from './studio.ts';
import { widgetSpec } from './widgets.ts';
import { exportReactApp } from './react-export.ts';
import { previewPayload } from './constellation-preview.ts';
import { checkDesign } from './guidelines.ts';
import { resolveTheme } from './themes.ts';
import { richMarkup } from './rich.ts';
import { STUDIO_WIDGETS_TSX } from './runtime/studio-widgets-source.ts';

const added = ['link', 'confirmation', 'errorstate', 'stakeholders', 'casehierarchy', 'articles', 'guidance', 'sentiment', 'timer', 'countdown', 'signature', 'ranking'] as const;

function every() {
  const design = createDesign('blank');
  const timer = { ...createNode('timer'), property: 'HandlingSeconds' };
  const ranking = { ...createNode('ranking'), property: 'Priorities' };
  const chat = { ...createNode('conversation'), children: [{ ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', required: true }, { ...createNode('fileupload'), text: 'Photo' }] };
  design.root = { ...createNode('column'), children: [{ ...createNode('heading'), text: 'Every new component' }, chat, ...added.map(kind => kind === 'timer' ? timer : kind === 'ranking' ? ranking : createNode(kind))] };
  return design;
}

test('dynamic components: settings for the runtime from the node', () => {
  assert.deepEqual(widgetSpec({ ...createNode('timer'), property: 'Seconds', options: { warnAt: 3, alertAt: 8 } }), { kind: 'timer', label: 'Call handling time', property: 'Seconds', warnAt: 3, alertAt: 8 });
  assert.deepEqual((widgetSpec(createNode('ranking')) as { options: string[] }).options, ['Price', 'Taste', 'Preparation time', 'Healthiness']);
  assert.equal(widgetSpec(createNode('ranking')).property, '', 'unbound until a property is set');
  assert.equal(widgetSpec({ ...createNode('signature'), property: 'X' }).property, '', 'a signature attaches a file, never a property');
  for (const kind of added) assert.ok(richMarkup(createNode(kind)).length > 40, kind);
});

test('required marks on toggle groups and choices widgets; fixed choices show their labels (T0-1, T0-7)', () => {
  const multi = { ...createNode('multiselect'), text: 'Diet', detail: 'Easy|E\nHard|H', required: true };
  const checks = { ...createNode('checkboxgroup'), text: 'Needs', detail: 'Easy|E\nHard|H', required: true };
  const toggle = { ...createNode('togglegroup'), text: 'Level', detail: 'Easy|E\nHard|H', required: true };
  assert.equal((widgetSpec(multi) as { required?: boolean }).required, true);
  assert.equal((widgetSpec(checks) as { required?: boolean }).required, true);
  assert.equal((widgetSpec(createNode('multiselect')) as { required?: boolean }).required, undefined);
  assert.deepEqual((widgetSpec(multi) as { choices: unknown }).choices, [{ label: 'Easy', value: 'E' }, { label: 'Hard', value: 'H' }]);
  for (const node of [multi, checks]) assert.match(richMarkup(node), /<span aria-hidden="true" class="text-destructive"> \*<\/span>/, `${node.kind} required mark (not read out)`);
  const toggleHtml = richMarkup(toggle);
  assert.match(toggleHtml, /Level<span aria-hidden="true" class="text-destructive"> \*<\/span>/);
  assert.match(toggleHtml, />Easy</);
  assert.match(toggleHtml, />Hard</);
  assert.doesNotMatch(toggleHtml, /Easy\|E|Hard\|H/);
  const tags = richMarkup({ ...createNode('tags'), detail: 'Easy|E\nHard|H' });
  assert.match(tags, />Easy</);
  assert.doesNotMatch(tags, /Easy\|E/);
  const multiHtml = richMarkup({ ...multi, required: false });
  assert.match(multiHtml, />Easy</);
  assert.doesNotMatch(multiHtml, /Easy\|E/);
});

test('T0-5, T0-6: breadcrumb label follows its text; a stat value truncates with the full value on hover, clamped percents', () => {
  const crumbs = richMarkup({ ...createNode('breadcrumb'), text: 'You are here', detail: 'Home | case:1\nHere' });
  assert.match(crumbs, /<nav aria-label="You are here">/);
  assert.match(richMarkup({ ...createNode('breadcrumb'), text: '' }), /<nav aria-label="Breadcrumb">/);
  const stat = richMarkup({ ...createNode('stat'), text: 'A very long KPI value that must not spill out of its column' });
  assert.match(stat, /class="min-w-0 truncate text-3xl font-semibold tracking-tight" title="A very long KPI value that must not spill out of its column">A very long KPI value that must not spill out of its column<\/p>/);
  assert.match(richMarkup({ ...createNode('stat'), text: '£1,234,567,890,123.00' }), /class="min-w-0 truncate text-3xl font-semibold tracking-tight" title="£1,234,567,890,123.00"/);
  assert.match(richMarkup({ ...createNode('stat'), value: 150 }), />▲ 100%<\/span>/);
  assert.match(richMarkup({ ...createNode('progress'), value: 150 }), /aria-valuenow="100"/);
  assert.match(richMarkup({ ...createNode('progressring'), value: 150 }), />100%<\/text>/);
  assert.match(richMarkup({ ...createNode('rating'), value: 99, options: { max: 5 } }), /aria-label="5 of 5 stars"/);
});

test('every new component passes the Pega checks without errors, and they are explained', () => {
  const design = parseDesign(JSON.parse(JSON.stringify(every())));
  const issues = checkDesign(design, { colors: resolveTheme(design.theme) });
  assert.deepEqual(issues.filter(issue => issue.severity === 'error').map(issue => `${issue.rule}: ${issue.message}`), []);
  // Pega has its own Stakeholders, case hierarchy and confirmation: the Checks say so.
  for (const kind of ['stakeholders', 'casehierarchy', 'confirmation']) assert.ok(issues.some(issue => issue.rule === 'custom-widget' && design.root.children.find(node => node.kind === kind)?.id === issue.nodeId), kind);
});

test('exports and the runner draw dynamic components with the shared runtime, bound by property', () => {
  const design = every();
  const colors = resolveTheme(design.theme);
  const view = exportReactApp(design);
  assert.match(view['src/StudioView.tsx'], /<StudioWidget \{\.\.\.WIDGETS\[/);
  assert.match(view['src/StudioView.tsx'], /value=\{read\("HandlingSeconds"\)\} set=\{set\("HandlingSeconds"\)\}/);
  assert.equal(view['src/StudioWidgets.tsx'], STUDIO_WIDGETS_TSX);
  const payload = previewPayload(design, colors, { dark: false });
  assert.ok(payload.root.children.some(node => node.widget?.spec.kind === 'timer' && node.widget.spec.property === 'HandlingSeconds'));
  const files = exportFormTemplate(design, colors, templateDefaults(design));
  const config = JSON.parse(files['config.json']);
  const settings = config.properties.filter((entry: { name: string }) => /^widget.*Value$/.test(entry.name));
  assert.deepEqual(settings.map((entry: { defaultValue?: string }) => entry.defaultValue).sort(), ['@P .HandlingSeconds', '@P .Priorities']);
  for (const entry of settings) assert.ok(files['index.tsx'].includes(`props.${entry.name}`));
  assert.equal(files['StudioWidgets.tsx'], STUDIO_WIDGETS_TSX);
  assert.match(files['index.tsx'], /chatUpload\(getPConnect, files\)/);
});

test('rich text shows the case value even when empty; the design sample only without a value (live RC-15001)', () => {
  const source = readFileSync(new URL('./runtime/StudioWidgets.tsx', import.meta.url), 'utf8');
  const rich = source.slice(source.indexOf('function RichText('), source.indexOf('function RichText(') + 1500);
  assert.match(rich, /const initial = typeof value === 'string' \? sanitizeRich\(value\) : textToRich\(spec\.sample\);/);
  assert.doesNotMatch(rich, /typeof value === 'string' && value \?/, 'an empty case value must not fall back to the sample');
});

test('the widgets runtime copies match the source', () => {
  const source = readFileSync(new URL('./runtime/StudioWidgets.tsx', import.meta.url), 'utf8');
  assert.equal(STUDIO_WIDGETS_TSX, source);
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/StudioWidgets.tsx', import.meta.url), 'utf8'), source);
});

test('field types: Pega\'s Currency, Number, Email, Phone, URL, DateTime and Time on every target', async () => {
  const { htmlInputType, pegaSubtype, isNumericInput } = await import('./field-types.ts');
  const { exportDxComponent } = await import('./pega-dx.ts');
  const { chatFields } = await import('./chat.ts');
  const input = (type: string) => ({ ...createNode('input'), text: type, property: type[0].toUpperCase() + type.slice(1), options: { type } });
  const date = (type: string) => ({ ...createNode('date'), text: type, property: 'When' + type, options: { type } });
  assert.deepEqual(['text', 'number', 'currency', 'percentage', 'email', 'phone', 'url'].map(type => htmlInputType(input(type))), ['text', 'number', 'number', 'number', 'email', 'tel', 'url']);
  assert.deepEqual(['date', 'datetime', 'time'].map(type => htmlInputType(date(type))), ['date', 'datetime-local', 'time']);
  assert.deepEqual(['currency', 'percentage', 'email', 'phone', 'url'].map(type => pegaSubtype(input(type))), ['Decimal-Currency', 'Decimal-Percentage', 'Text-Email', 'Text-Phone', 'Text-URL']);
  assert.equal(pegaSubtype(date('time')), 'TimeOfDay');
  assert.ok(isNumericInput(input('currency')) && !isNumericInput(input('email')));
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [input('currency'), input('email'), date('datetime')] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  const view = exportReactApp(parsed)['src/StudioView.tsx'];
  assert.match(view, /type="number"[^\n]*Number\(e\.target\.value\)/);
  assert.match(view, /type="email"/);
  assert.match(view, /type="datetime-local"/);
  const field = exportDxComponent(parsed, {}, [parsed.root.children[0].id], { organization: 'Org', library: 'Lib', name: 'Amount', label: 'Amount' });
  assert.equal(JSON.parse(field.files['config.json']).subtype, 'Decimal-Currency');
  assert.deepEqual(chatFields({ ...createNode('conversation'), children: parsed.root.children }).map(question => [question.type, question.format]), [['number', undefined], ['text', 'email'], ['date', 'datetime']]);
  assert.deepEqual(checkDesign(parsed, { colors: resolveTheme(parsed.theme) }).filter(issue => issue.severity === 'error'), []);
});

test('Icon component: every choice exists in the icon set; label for screen readers or decorative; passes the checks', async () => {
  const { ICON_NAMES, iconNames, richMarkup } = await import('./rich.ts');
  for (const name of ICON_NAMES) assert.ok(iconNames.includes(name), name);
  const icon = { ...createNode('icon'), options: { ...createNode('icon').options, name: 'utensils', size: 48, tone: 'success' } };
  assert.match(richMarkup(icon), /<span class="inline-flex text-success"><svg [^>]*width="48"[^>]*aria-hidden="true"/);
  assert.match(richMarkup({ ...icon, text: 'Recipe' }), /role="img" aria-label="Recipe"/);
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [icon, { ...icon, id: 'icon-labelled', text: 'Recipe' }] };
  assert.deepEqual(checkDesign(parseDesign(JSON.parse(JSON.stringify(design))), { colors: {} } as never).filter(issue => issue.severity === 'error'), []);
});

test('several choices: list Data Reference in Pega, live everywhere else, recorded from Pega views', async () => {
  const { runPayload, templateRegions } = await import('./studio.ts');
  const { parseFields } = await import('./pega.ts');
  const multi = { ...createNode('multiselect'), id: 'multi-1', property: 'PairedRecipes', detail: 'Lemon cake|R-1\nThai curry|R-2' };
  const checks = { ...createNode('checkboxgroup'), id: 'checks-1', property: 'DietaryNeeds' };
  assert.deepEqual(widgetSpec(multi), { kind: 'multiselect', label: 'Paired recipes', property: 'PairedRecipes', choices: [{ label: 'Lemon cake', value: 'R-1' }, { label: 'Thai curry', value: 'R-2' }], keyProperty: 'pyGUID' });
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [multi, checks] };
  assert.deepEqual(checkDesign(parseDesign(JSON.parse(JSON.stringify(design))), { colors: {} } as never).filter(issue => issue.severity === 'error'), []);
  // Pega template: a region for Pega's own list control (a custom Field binds one value only), never a StudioWidget.
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  assert.deepEqual(templateRegions(design).map(region => region.kind), ['multiselect', 'checkboxgroup']);
  assert.doesNotMatch(files['index.tsx'], /StudioWidget/);
  // Run in Pega: Pega draws its control; the studio does not send them as its own fields.
  assert.equal(runPayload(design, {}, false).fields.length, 0);
  // React app: the shared runtime, bound by property (a list of keys).
  const app = exportReactApp(design);
  assert.match(app['src/StudioView.tsx'], /<StudioWidget \{\.\.\.WIDGETS\["multi-1"\]\} value=\{read\("PairedRecipes"\)\} set=\{set\("PairedRecipes"\)\}/);
  // Constellation preview: runs live as a widget.
  assert.equal(previewPayload(design, resolveTheme(design.theme), { dark: false }).root.children[0].widget?.spec.kind, 'multiselect');
  // Record from Pega: a list Data Reference in Multi-select mode shown as Combobox / Checkbox group.
  const view = { type: 'View', config: {}, children: [{ type: 'Region', children: [
    { type: 'ObjectReference', config: { mode: 'multi', componentType: 'Combobox', pagelistValue: '@P .PairedRecipes', label: 'Paired recipes', referenceList: 'D_RecipeList' } },
    { type: 'ObjectReference', config: { mode: 'multi', componentType: 'CheckboxGroup', pagelistValue: '@P .DietaryNeeds', label: 'Dietary needs' } },
    { type: 'ObjectReference', config: { mode: 'multi', componentType: 'Table', pagelistValue: '@P .RecipePhotos', label: 'Photos' } },
  ] }] };
  const fields = parseFields({ uiResources: { resources: { views: { Form: [view] }, fields: {} }, root: { type: 'reference', config: { name: 'Form' } } } });
  // A list shown as a table is Pega's own list editor: a region (never sent), not a value field.
  assert.deepEqual(fields.map(field => [field.property, field.kind, !!field.readOnly]), [['PairedRecipes', 'multiselect', false], ['DietaryNeeds', 'checkboxgroup', false], ['RecipePhotos', 'region', true]]);
});

test('Constellation UX kit pieces and the new chart types draw, pass the checks, and stay safe', async () => {
  const kinds = ['counter', 'menubutton', 'dialog', 'toast', 'popover', 'lightbox', 'fieldgroups', 'filters', 'interaction', 'callpop', 'mailcompose', 'aicoach'] as const;
  const design = createDesign('blank');
  const charts = ['horizontal', 'pareto', 'bubble'].map((type, index) => ({ ...createNode('chart'), id: `chart-${index}`, options: { ...createNode('chart').options, type } }));
  design.root = { ...createNode('column'), children: [...kinds.map(kind => createNode(kind)), ...charts] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.deepEqual(checkDesign(parsed, { colors: {} } as never).filter(issue => issue.severity === 'error'), []);
  for (const kind of kinds) {
    const html = richMarkup(createNode(kind));
    assert.ok(html.length > 80, kind);
    assert.doesNotMatch(html, /<script|on[a-z]+=/i, kind);
  }
  assert.match(richMarkup({ ...createNode('dialog'), options: { variant: 'confirm', danger: true } }), /role="dialog"[\s\S]*bg-destructive/);
  assert.match(richMarkup({ ...createNode('counter'), value: 150 }), />99\+</);
  // Lightbox images: https only (an http or javascript address is dropped).
  assert.doesNotMatch(richMarkup({ ...createNode('lightbox'), detail: 'Bad | javascript:alert(1)\nPlain | http://example.com/a.png' }), /javascript:|http:\/\//);
  assert.match(richMarkup(charts[0]), /role="img"[\s\S]*bg-primary/);
  assert.match(richMarkup(charts[1]), /100%<\/text>/);  // the cumulative share scale
  assert.match(richMarkup(charts[2]), /<circle /);
  // Exports and Pega templates build from the same markup.
  assert.ok(exportReactApp(parsed)['src/StudioView.tsx'].includes('Waiting for you'));
  assert.ok(Object.values(JSON.parse(exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed))['static-markup.json']) as Record<string, { html: string }>).some(part => part.html.includes('GenAI Coach')));
});

test('images: https or an uploaded image embedded in the design; anything else is dropped', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const image = { ...createNode('image'), text: 'Finished dish' };
  assert.match(richMarkup({ ...image, detail: png }), /<img src="data:image\/png;base64,/);
  assert.match(richMarkup({ ...image, detail: 'https://example.com/dish.jpg' }), /<img src="https:\/\/example\.com\/dish\.jpg"/);
  for (const bad of ['http://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:text/html;base64,PGgxPg==', 'javascript:alert(1)', `data:image/png;base64,${'A'.repeat(1_500_000)}`]) assert.doesNotMatch(richMarkup({ ...image, detail: bad }), /<img /, bad.slice(0, 30));
  assert.match(richMarkup({ ...createNode('lightbox'), detail: `Dish | ${png}` }), /<img src="data:image\/png/);
});

test('an uploaded picture fits in an Image component; a design refuses one that is too large', () => {
  const big = 'data:image/jpeg;base64,' + 'A'.repeat(400_000);
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('image'), detail: big }];
  assert.equal(parseDesign(JSON.parse(JSON.stringify(design))).root.children[0].detail.length, big.length);
  design.root.children = [{ ...createNode('image'), detail: big + 'A'.repeat(200_000) }];
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify(design))), /Invalid component detail/);
  design.root.children = [{ ...createNode('text'), detail: 'x'.repeat(5000) }];
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify(design))), /Invalid component detail/);
});

test("Pega's field types rich text, user reference, location and reference: live in the studio, Pega's own control in templates", async () => {
  const { runPayload } = await import('./studio.ts');
  const { parseFields } = await import('./pega.ts');
  const design = createDesign('blank');
  const reference = { ...createNode('reference'), id: 'ref-1', property: 'RecipeCollection.pyGUID', options: { ...createNode('reference').options, display: 'table', dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', columns: 'Cuisine, Servings' } };
  design.root.children = [
    { ...createNode('richtext'), id: 'rt-1', property: 'Method' },
    { ...createNode('userref'), id: 'ur-1', property: 'Reviewer' },
    { ...createNode('location'), id: 'loc-1', property: 'PickupLocation' },
    reference,
    { ...createNode('region'), name: 'Details' },
  ];
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  // Specs: the reference carries its data page, label, key and columns.
  const spec = widgetSpec(parsed.root.children[3]);
  assert.deepEqual(spec, { kind: 'reference', label: 'Recipe collection', property: 'RecipeCollection.pyGUID', display: 'table', choices: [{ label: 'Weeknight dinners', value: 'COL-1', extra: ['12 recipes'] }, { label: 'Baking basics', value: 'COL-2', extra: ['8 recipes'] }, { label: 'Summer salads', value: 'COL-3', extra: ['5 recipes'] }], columns: ['Cuisine', 'Servings'], source: { dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID', columns: ['Cuisine', 'Servings'] } });
  // Options: data page and property names are checked.
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify({ ...parsed, root: { ...parsed.root, children: [{ ...reference, options: { ...reference.options, dataPage: 'D_x"><script>' } }] } }))), /Invalid value for option "Data page"/);
  // No check errors; each gets a note on what to place in Pega.
  const issues = checkDesign(parsed, { colors: resolveTheme(parsed.theme) } as never);
  assert.equal(issues.filter(issue => issue.severity === 'error').length, 0);
  assert.match(issues.find(issue => issue.nodeId === 'ref-1' && issue.rule === 'custom-widget')!.fix, /Data reference \(single record\) shown as Table from D_RecipeCollectionList/);
  // Published template: regions for Pega's controls, no embedded widget; Run in Pega leaves them to Pega.
  const template = exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed))['index.tsx'];
  assert.doesNotMatch(template, /StudioWidget \{\.\.\./);
  assert.equal(runPayload(parsed, resolveTheme(parsed.theme), false).fields.filter((field: { property: string }) => ['Method', 'Reviewer', 'PickupLocation', 'RecipeCollection.pyGUID'].includes(field.property)).length, 0);
  // Exported app: the runtime draws them, and pickers get the data page loader.
  const app = exportReactApp(parsed)['src/StudioView.tsx'];
  assert.match(app, /loadOptions=\{\(liveCase as \{ options\?: WidgetProps\['loadOptions'\] \} \| undefined\)\?\.options\}/);
  assert.equal((app.match(/<StudioWidget /g) ?? []).length, 4);
  // Constellation preview: specs without the data page (the preview never loads data).
  const preview = previewPayload(parsed, resolveTheme(parsed.theme), { dark: false });
  const node = preview.root.children.find(child => child.id === 'ref-1') as { widget?: { spec: Record<string, unknown> } };
  assert.equal(node.widget?.spec.source, undefined);
  // Canvas pictures.
  assert.match(richMarkup(parsed.root.children[0]), /role="toolbar" aria-label="Formatting"/);
  assert.match(richMarkup(parsed.root.children[1]), /Priya Shah/);
  assert.match(richMarkup(parsed.root.children[2]), /Use my location/);
  assert.match(richMarkup(parsed.root.children[3]), /<th class="px-3 py-2 text-left font-medium text-muted-foreground">Cuisine<\/th>/);
  // Record from Pega: the single Data Reference exactly as Pega 26.1 sends it (Recipe Capture's Recipe collection).
  const fields = parseFields({ uiResources: { resources: {
    fields: { RecipeCollection: [{ classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', label: 'Recipe collection', type: 'Page' }] },
    views: { Create: [{ classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', name: 'Create', type: 'View', config: {}, children: [{ type: 'Region', children: [
      { type: 'ObjectReference', config: { allowCreatingRecords: false, componentType: 'Combobox', contextPage: '@P .RecipeCollection', displayField: '@P .RecipeCollection.RecipeCollectionName', label: '@FL .RecipeCollection', mode: 'single', referenceList: 'D_RecipeCollectionList', targetObjectClass: 'MyOrg-DIYRecipe-Data-RecipeCollection', targetObjectType: 'data', value: '@P .RecipeCollection.pyGUID' } },
      { type: 'RichText', config: { value: '@P .Method', label: 'Method' } },
      { type: 'UserReference', config: { value: '@P .Reviewer', label: 'Reviewer' } },
      { type: 'Location', config: { value: '@P .PickupLocation', label: 'Pickup location' } },
    ] }] }] },
  } } });
  assert.deepEqual(fields.map(field => [field.property, field.kind]), [['RecipeCollection.pyGUID', 'reference'], ['Method', 'richtext'], ['Reviewer', 'userref'], ['PickupLocation', 'location']]);
  assert.equal(fields[0].label, 'Recipe collection');
  assert.deepEqual(fields[0].nodeOptions, { display: 'combobox', dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID' });
});

test('tables group rows by a column; the kit pieces keyboard shortcut, case preview and selected items draw', () => {
  const table = { ...createNode('datatable'), detail: 'Name, Status\nA, Open\nB, Done\nC, Open' };
  const grouped = richMarkup({ ...table, options: { ...table.options, groupBy: 'status' } });
  assert.match(grouped, /Done <span class="font-normal text-muted-foreground">\(1\)<\/span>[\s\S]*Open <span class="font-normal text-muted-foreground">\(2\)<\/span>/);
  assert.doesNotMatch(richMarkup(table), /\(2\)<\/span>/);
  assert.match(richMarkup(createNode('kbd')), /<kbd[^>]*>Ctrl<\/kbd><span class="text-muted-foreground">\+<\/span><kbd[^>]*>K<\/kbd>/);
  assert.match(richMarkup(createNode('casepreview')), /aria-label="Preview of Lemon ricotta pasta"[\s\S]*RC-4012[\s\S]*Open/);
  assert.match(richMarkup(createNode('selecteditems')), /3 selected[\s\S]*Clear all/);
});

test('links never hand the opener or referrer to the page they open, and are inert on the canvas while editing', () => {
  const link = { ...createNode('link'), detail: 'https://design.pega.com/' };
  for (const external of [true, false]) assert.match(richMarkup({ ...link, options: { ...link.options, external } }), /href="https:\/\/design\.pega\.com\/" rel="noopener noreferrer"/);
  assert.match(readFileSync(new URL('./styles.css', import.meta.url), 'utf8'), /\.studio:not\(\.is-preview\) \.canvas-document a\[href\] \{ pointer-events: none; \}/);
});


test('a ranking can take its items from a data page: Pega template, exported app and Run in Pega load them', () => {
  const ranking = { ...createNode('ranking'), id: 'rank-1', property: 'Priorities', options: { dataPageName: 'D_CuisineList', labelProperty: 'CuisineName' } };
  assert.deepEqual((widgetSpec(ranking) as { source?: unknown }).source, { dataPage: 'D_CuisineList', labelProperty: 'CuisineName', keyProperty: 'CuisineName', columns: [] });
  assert.equal((widgetSpec(createNode('ranking')) as { source?: unknown }).source, undefined, 'fixed items: no source');
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [ranking] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify({ ...parsed, root: { ...parsed.root, children: [{ ...ranking, options: { dataPageName: 'D_x"><b>' } }] } }))), /Invalid value for option "Items from a data page"/);
  // Pega template: the widget reads its items through PCore in the case's context.
  const template = exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed))['index.tsx'];
  assert.match(template, /loadOptions=\{source => widgetRows\(getPConnect, source\)\}/);
  assert.match(template, /async function widgetRows\(getPConnect: Props\['getPConnect'\], source/);
  assert.match(template, /PCore\.getDataPageUtils\(\)\.getDataAsync\(source\.dataPage, \(getPConnect\(\) as any\)\.getContextName\(\), \{\}\)/);
  assert.doesNotMatch(exportFormTemplate(every(), resolveTheme(every().theme), templateDefaults(every()))['index.tsx'], /widgetRows/, 'only when a ranking reads a data page');
  // Exported app: the spec carries the source and the app's data page loader.
  const app = exportReactApp(parsed)['src/StudioView.tsx'];
  assert.match(app, /"dataPage": "D_CuisineList"/);
  assert.match(app, /loadOptions=\{\(liveCase as \{ options\?: WidgetProps\['loadOptions'\] \} \| undefined\)\?\.options\}/);
  // Constellation preview: no source in the payload (Run in Pega adds it from the options).
  const node = previewPayload(parsed, resolveTheme(parsed.theme), { dark: false }).root.children[0] as { widget?: { spec: Record<string, unknown> }; options?: Record<string, unknown> };
  assert.equal(node.widget?.spec.source, undefined);
  assert.equal(node.options?.dataPageName, 'D_CuisineList');
});

test('breadcrumb and stepper bound to the case are live in Pega, Run in Pega and the exported app; fixed ones stay as designed', async () => {
  const { liveNavigationOf } = await import('./studio.ts');
  const crumbs = { ...createNode('breadcrumb'), id: 'crumbs', options: { from: 'hierarchy' } };
  const linked = { ...createNode('breadcrumb'), id: 'linked', detail: 'Home | https://example.org\nRecipes | case:RC-1\nThis recipe' };
  const plain = { ...createNode('breadcrumb'), id: 'plain' };
  const stages = { ...createNode('stepper'), id: 'stages', options: { ...createNode('stepper').options, from: 'stages' } };
  const position = { ...createNode('stepper'), id: 'position', options: { ...createNode('stepper').options, from: 'property', positionProperty: 'CurrentStep' } };
  const fixed = { ...createNode('stepper'), id: 'fixed' };
  assert.deepEqual([crumbs, linked, plain, stages, position, fixed].map(node => liveNavigationOf(node)), [true, true, false, true, true, false]);
  assert.equal(liveNavigationOf({ ...position, options: { ...position.options, positionProperty: '' } }), false, 'a position needs its property');
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [crumbs, linked, plain, stages, position, fixed] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify({ ...parsed, root: { ...parsed.root, children: [{ ...stages, options: { ...stages.options, from: 'elsewhere' } }] } }))), /Invalid value for option "Steps and position"/);
  // Canvas: a crumb's target is not shown.
  assert.doesNotMatch(richMarkup(linked), /https:|case:RC-1/);
  // Pega template: the bound ones are StudioInteractive (live), the fixed ones the designed picture.
  const template = exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed))['index.tsx'];
  const live = [...template.matchAll(/<StudioInteractive spec=\{(\{.*?\})\} getPConnect/g)].map(match => JSON.parse(match[1]).kind);
  assert.deepEqual(live, ['breadcrumb', 'breadcrumb', 'stepper', 'stepper']);
  // Exported app: the bound ones go through CaseWidget with the open case.
  const app = exportReactApp(parsed)['src/StudioView.tsx'];
  for (const id of ['crumbs', 'linked', 'stages', 'position']) assert.match(app, new RegExp(`<CaseWidget node=\\{CASE_NODES\\["${id}"\\]\\} live=\\{liveCase\\}>`));
  for (const id of ['plain', 'fixed']) assert.doesNotMatch(app, new RegExp(`CASE_NODES\\["${id}"\\]`));
});

test('a lightbox can show the open case\'s picture attachments (in place in Pega, Run in Pega and the exported app)', () => {
  const pictures = { ...createNode('lightbox'), id: 'pics', options: { from: 'attachments' } };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [pictures, { ...createNode('lightbox'), id: 'drawn' }] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  const template = exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed))['index.tsx'];
  assert.match(template, /<StudioInteractive spec=\{\{"kind":"lightbox","text":"[^"]*","detail":"[^"]*","options":\{"from":"attachments","files":"pictures","opens":"in a window"\}\}\}/);
  const inPage = richMarkup({ ...pictures, options: { from: 'attachments', files: 'pictures and PDFs', opens: 'in the page' } });
  assert.match(inPage, /Repair estimate\.pdf[\s\S]*The file shows here/);
  const app = exportReactApp(parsed)['src/StudioView.tsx'];
  assert.match(app, /<CaseWidget node=\{CASE_NODES\["pics"\]\} live=\{liveCase\}>/);
  assert.match(app, /<ActivePart node=\{\{ \.\.\.ACTIVE_NODES\["drawn"\]/, 'designed pictures stay the app\'s own lightbox');
});

// QA matrix finding 10 (live 26.1.1): the call pop showed "Content | true" with the pipe; the interaction summary
// splits the same "Label | Value" format into a label and a value. Both now read it with the same summaryRow.
test('call pop splits "Label | Value" lines into label and value, as the interaction summary does', async () => {
  const { summaryRow } = await import('./rich.ts');
  assert.deepEqual(summaryRow('Content | {.RecipeContentConfirmed}'), ['Content', '{.RecipeContentConfirmed}']);
  assert.deepEqual(summaryRow('Just a line'), ['Just a line', '']);
  const call = { ...createNode('callpop'), text: 'Priya Shah', detail: 'Content | {.RecipeContentConfirmed}\nReason | Shared recipe\nVerified customer' };
  const markup = richMarkup(call);
  assert.doesNotMatch(markup, /Content \| /, 'no raw pipe');
  assert.match(markup, /<span class="text-muted-foreground">Content<\/span> <span class="font-medium text-foreground">\{\.RecipeContentConfirmed\}<\/span>/);
  assert.match(markup, /<p class="m-0 text-sm"><span class="text-muted-foreground">Reason<\/span> <span class="font-medium">Shared recipe<\/span><\/p>/);
  assert.match(markup, /Verified customer<\/p>/, 'a line without "|" shows as written');
  // The sample call pop (no pipes) draws as before.
  assert.match(richMarkup(createNode('callpop')), /<span class="text-xs text-muted-foreground">\+44 20 7946 0958<\/span>/);
  // The interaction summary reads the same rows.
  const facts = richMarkup({ ...createNode('interaction'), detail: 'Content | {.RecipeContentConfirmed}' });
  assert.match(facts, /<dt class="text-muted-foreground">Content<\/dt><dd class="m-0">\{\.RecipeContentConfirmed\}<\/dd>/);
});

test('exported app: an Attachments part on a live case can add files, as Pega\'s own Attachments widget does (live M-17007)', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const path = await import('node:path');
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const root = path.resolve(import.meta.dirname, '..');
  // The runtime file as the exported app has it (its './rich' and './studio' are the studio's own files).
  const built = await esbuild.build({ entryPoints: [path.join(root, 'src/runtime/StudioCase.tsx')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react-dom'],
    plugins: [{ name: 'studio', setup(build: any) { build.onResolve({ filter: /^\.\/(rich|studio)$/ }, (args: any) => ({ path: path.join(root, 'src', args.path.slice(2) + '.ts') })); } }] });
  esbuild.stop();
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', built.outputFiles![0].text)(module, module.exports, require);
  const { renderToStaticMarkup } = require('react-dom/server') as typeof import('react-dom/server');
  const { createElement } = require('react') as typeof import('react');
  const { createNode } = await import('./studio-model.ts');
  const node = createNode('attachments');
  const pulseNode = createNode('pulse');
  const draw = (live: unknown) => renderToStaticMarkup(createElement(module.exports.CaseWidget, { node, live, children: 'sample' }));
  const withUpload = draw({ attachments: [], upload: async () => {} });
  assert.match(withUpload, /No attachments yet\./);
  assert.match(withUpload, /type="file"[^>]*aria-label="Add files to this case"/);
  assert.match(withUpload, /\+ Add files/);
  assert.doesNotMatch(draw({ attachments: [] }), /Add files/, 'no upload wired: a list only');
  const todo = createNode('todo');
  // The Pulse box shows the signed-in person's initials (D_OperatorID pyUserName), "ME" when unknown.
  const pulseBox = (live: Record<string, unknown>) => renderToStaticMarkup(createElement(module.exports.CaseWidget, { node: pulseNode, live: { pulse: [], post: async () => {}, ...live }, children: '' }));
  assert.match(pulseBox({ meName: 'Claims Manager (test)' }), /aria-hidden="true">CM</);
  assert.match(pulseBox({}), /aria-hidden="true">ME</);
  assert.doesNotMatch(renderToStaticMarkup(createElement(module.exports.CaseWidget, { node: todo, live: { info: { ID: 'X M-1', assignments: [] }, upload: async () => {} }, children: '' })), /Add files/, 'another part with upload wired: no Add files');
  // The To do part on a case page: someone else's task (a manager may open it) says whose it is, not "Assigned to you".
  const tasks = (me?: string) => module.exports.liveNode(todo, { me, info: { ID: 'X M-1', assignments: [{ ID: 'A1', name: 'Pay', canPerform: 'true', assigneeInfo: { ID: 'Ada', name: 'Ada Adjuster', type: 'worklist' } }, { ID: 'A2', name: 'Approve', canPerform: 'true', assigneeInfo: { ID: 'mcmanager', name: 'Claims Manager', type: 'worklist' } }, { ID: 'A3', name: 'Triage', canPerform: 'true', assigneeInfo: { ID: 'MCManager', name: 'Claims queue', type: 'workbasket' } }] } }).node.detail;
  assert.match(tasks('MCManager'), /Pay \| With Ada Adjuster/);
  assert.match(tasks('MCManager'), /Approve \| Assigned to you/);
  assert.match(tasks('MCManager'), /Triage \| With Claims queue/);
  assert.match(tasks(), /Pay \| Assigned to you/, 'no operator known: as before');
  assert.doesNotMatch(renderToStaticMarkup(createElement(module.exports.CaseWidget, { node: pulseNode, live: { pulse: [], upload: async () => {} }, children: '' })), /Add files/, 'only the Attachments part');
});
