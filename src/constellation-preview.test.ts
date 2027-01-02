import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PREVIEW_VERSION, previewPayload } from './constellation-preview.ts';
import type { PreviewNode } from './constellation-preview.ts';
import { createDesign, createNode, exportFormTemplate, flatten, freeName, placeFree, templateDefaults, templates } from './studio.ts';
import { cosmosTheme, resolveTheme } from './themes.ts';

const all = (node: PreviewNode): PreviewNode[] => [node, ...node.children.flatMap(all)];

test('Constellation preview payload mirrors every template node with studio layout rules', () => {
  for (const { id } of templates) {
    const design = createDesign(id);
    const colors = resolveTheme(design.theme);
    const payload = previewPayload(design, colors, { dark: false });
    assert.equal(payload.type, 'studio-preview');
    assert.equal(payload.version, PREVIEW_VERSION);
    assert.deepEqual(payload.theme, cosmosTheme(colors, design.theme.radius));
    const nodes = all(payload.root);
    assert.deepEqual(nodes.map(node => node.id), flatten(design.root).map(node => node.id), id);
    for (const node of nodes) {
      if (node.kind === 'row') assert.match(node.grid ?? '', /minmax/);
      if (['input', 'select', 'checkbox', 'date', 'textarea'].includes(node.kind)) assert.match(node.property, /^[A-Za-z]\w*$/);
      if (['heading', 'card', 'row'].includes(node.kind)) assert.equal(node.property, '');
    }
    // JSON-safe (it travels by postMessage) and small enough to send on every edit.
    assert.deepEqual(JSON.parse(JSON.stringify(payload)), payload);
  }
});

test('Constellation preview: rich components carry markup from the studio (live rows pass through), free canvases their stacking CSS', () => {
  const design = createDesign('blank');
  const chart = createNode('chart');
  design.root = placeFree(design.root, design.root.id, chart, 40, 40);
  const payload = previewPayload(design, resolveTheme(design.theme), { dark: true, css: '.x{}', live: item => item.kind === 'chart' ? { ...item, detail: 'Live, 7' } : item });
  assert.equal(payload.dark, true);
  assert.equal(payload.css, '.x{}');
  assert.match(payload.themeCss, /--sc-primary/);
  const free = payload.root;
  assert.equal(free.kind, 'free');
  assert.ok((free.minHeight ?? 0) > 40);
  assert.equal(free.scope, freeName(design.root));
  assert.ok(free.css?.includes(`[data-free="${free.scope}"] > .cp-free-inner`));
  assert.equal(free.children[0].detail, 'Live, 7');
  assert.match(free.children[0].html ?? '', /Live/);
  assert.deepEqual(free.children[0].options, chart.options);
  assert.equal(free.html, undefined);
});

test('FORM template keeps the same Cosmos theme after the shared helper refactor', () => {
  const design = createDesign('approval');
  const colors = resolveTheme(design.theme);
  const theme = JSON.stringify(cosmosTheme(colors, design.theme.radius));
  assert.ok(exportFormTemplate(design, colors, templateDefaults(design))['index.tsx'].includes(`const theme = ${theme};`));
  assert.ok(exportFormTemplate(design, colors, { ...templateDefaults(design), mode: 'snapshot' })['index.tsx'].includes(JSON.stringify(JSON.parse(theme), null, 2)));
});

test('Constellation preview rejects invalid designs instead of sending them', () => {
  const design = createDesign('blank');
  assert.throws(() => previewPayload({ ...design, name: '' }, resolveTheme(design.theme), { dark: false }));
});

test('Constellation preview marks bound components so sample-only extras (a KPI trend) are hidden', async () => {
  const { defaultSource } = await import('./data-source.ts');
  const design = createDesign('blank');
  const bound = { ...createNode('stat'), source: { ...defaultSource('stat'), dataPage: 'D_pyMyWorkList' } };
  const sample = createNode('stat');
  design.root = { ...createNode('column'), children: [bound, sample] };
  const payload = previewPayload(design, resolveTheme(design.theme), { dark: false });
  const [first, second] = payload.root.children;
  assert.equal(first.options.bound, true);
  assert.equal(second.options.bound, undefined);
});

test('a gauge bound to a property carries it, so the runner can show the case value', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('gauge'), property: 'OrganizationCompleteness' }, createNode('gauge')];
  const payload = previewPayload(design, resolveTheme(design.theme), { dark: false });
  assert.deepEqual(payload.root.children.map(node => node.property), ['OrganizationCompleteness', '']);
});

test('a data part bound to a data page and a bound case preview carry what the template loads live (runner R9–R11)', async () => {
  const { dataSpec, defaultSource } = await import('./data-source.ts');
  const design = createDesign('blank');
  const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_RecipeList', parameters: '{"cuisine":"@P .CuisineType"}' } };
  const caseView = { ...createNode('casepreview'), property: 'OtherCase' };
  design.root = { ...createNode('column'), children: [table, createNode('datatable'), caseView, createNode('casepreview')] };
  const [bound, sample, live, unbound] = previewPayload(design, resolveTheme(design.theme), { dark: false }).root.children;
  assert.deepEqual(bound.data, { spec: dataSpec(table), dataPage: 'D_RecipeList', parameters: '{"cuisine":"@P .CuisineType"}' });
  assert.equal(sample.data, undefined);
  assert.equal(live.caseProperty, 'OtherCase');
  assert.equal(live.property, '', 'not a field the runner would write');
  assert.equal(unbound.caseProperty, undefined);
});

test('the runner draws with the template\'s own live runtimes (npm run sync:runtime)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const name of ['StudioCaseLive.tsx', 'StudioInteractive.tsx']) {
    assert.equal(readFileSync(new URL(`../pega-runner/src/studio/${name}`, import.meta.url), 'utf8'), readFileSync(new URL(`./runtime/${name}`, import.meta.url), 'utf8'), name);
  }
});

test('a bound display outside a record layout carries its property, so the runner shows the case value (live RC-14012)', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('metric'), property: 'Servings' }, { ...createNode('avatar'), property: 'RecipeTitle' }, createNode('badge')];
  const payload = previewPayload(design, resolveTheme(design.theme), { dark: false });
  assert.deepEqual(payload.root.children.map(node => node.boundProperty), ['Servings', 'RecipeTitle', undefined]);
});

test('an attachment area without a property gets none in the run payload (the runner attaches its files to the case)', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('fileupload'), text: 'QA file upload', property: '' }, { ...createNode('fileupload'), property: 'Evidence' }];
  const payload = previewPayload(design, resolveTheme(design.theme), { dark: false });
  assert.deepEqual(payload.root.children.map(node => node.property), ['', 'Evidence']);
});

test('a classification marking bound to a property keeps it in the runner payload (live 2026-11-30, RC-17004: Run in Pega showed the designed marking)', () => {
  const design = createDesign('blank');
  const bound = { ...createNode('classification'), text: 'QA classification', property: 'RecipeValidationResult' };
  const plain = createNode('classification');
  design.root = { ...design.root, children: [bound, plain] };
  const nodes = all(previewPayload(design, resolveTheme(design.theme), { dark: false }).root);
  assert.equal(nodes.find(node => node.id === bound.id)?.property, 'RecipeValidationResult');
  assert.equal(nodes.find(node => node.id === plain.id)?.property, '', 'unbound: the designed marking');
});

test('React components go to the runner as code, plain settings and the case property each Pega property setting reads', async () => {
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const code = "import * as React from 'react';\nexport default function Component() { return null; }";
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Time needed', kind: 'react', code, settings: [{ key: 'label', label: 'Label', type: 'text', default: 'Time' }, { key: 'prepTime', label: 'Prep', type: 'property', default: 'EstimatedPreparationTime' }], sample: { prepTime: 15 } }), status: 'approved' as const };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  design.custom = { [pkg.id]: pkg };
  const node = JSON.parse(JSON.stringify(previewPayload(design, resolveTheme(design.theme), { dark: false }))).root.children[0];
  assert.deepEqual([node.react.name, node.react.code, node.react.settings, node.react.properties, node.react.sample], ['Time needed', code, { label: 'Time' }, { prepTime: 'EstimatedPreparationTime' }, { prepTime: 15 }]);
});

test('template components go to the runner with {.Property} for each Pega property setting, not the sample (live 2026-12-05)', async () => {
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Title tile', markup: '<p>{{heading}}: {{title}}</p>', settings: [{ key: 'heading', label: 'Heading', type: 'text', default: 'Recipe' }, { key: 'title', label: 'Title', type: 'property', default: 'RecipeTitle' }], sample: { title: 'Sample title' } }), status: 'approved' as const };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('custom'), custom: { id: pkg.id, values: { heading: 'Dish', title: '@P .CookingDetails.CookingNotes' } } }, { ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  design.custom = { [pkg.id]: pkg };
  const [bound, plain] = JSON.parse(JSON.stringify(previewPayload(design, resolveTheme(design.theme), { dark: false }))).root.children;
  assert.match(bound.html, /<p>Dish: \{\.CookingDetails\.CookingNotes\}<\/p>/, 'the bound property, for the runner to fill from the case');
  assert.match(plain.html, /<p>Recipe: \{\.RecipeTitle\}<\/p>/, 'the setting\'s own default property');
  assert.doesNotMatch(bound.html + plain.html, /Sample title/);
});

test('Run in Pega gets what Pega gets: no conditions on the signed-in person, Classic parts (review 2026-12-23)', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const design = createDesign('blank');
  const managers = { match: 'all' as const, when: [{ property: 'OperatorID.pyAccessGroup', op: 'is' as const, value: 'App:Managers' }] };
  const field = { ...createNode('input'), property: 'Title', text: 'Title', rules: { visible: managers, required: managers } };
  const timeline = { ...createNode('timeline'), source: { dataPage: 'D_History', fields: ['.Title', '.When'], labels: [], limit: 10, aggregate: 'count' }, options: { ...createNode('timeline').options, look: 'Cards' } };
  design.root.children = [field as never, timeline as never];
  const sent = JSON.stringify(previewPayload(design, resolveTheme(design.theme), { dark: false }));
  assert.ok(!/OperatorID/.test(sent), 'no rule on the person');
  assert.ok(!/"look":"Cards"/.test(sent), 'the bound timeline is Classic');
});
