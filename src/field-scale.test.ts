// A slider's and range's Minimum, Maximum and Step, and a choice field's data page
// parameters (tags: its data page, key and label too) can be set in the studio and reach every place that draws them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, parseDesign } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { DATA_PAGE_PARAMETERS_PATTERN, checkOptions, defaultOptions, isPegaOption, optionSchema, richMarkup, scaleOf, withinScale } from './rich.ts';
import { fieldDefinitions } from './pega-fields.ts';
import { exportReactApp } from './react-export.ts';
import { blueprintFiles, exportReactSdk } from './studio-export.ts';
import { chatFields } from './chat.ts';
import { choiceParametersOf, choiceSourceOf } from './widgets.ts';
import { previewPayload } from './constellation-preview.ts';

const definition = (node: StudioNode, name: string) => fieldDefinitions(node, node.property || 'Value').find(([key]) => key === name)?.[3];

test('slider and range: Minimum, Maximum and Step are options (validated), rating keeps its number of stars', () => {
  for (const kind of ['slider', 'range']) {
    const keys = (optionSchema[kind] ?? []).map(def => def.key);
    assert.ok(['min', 'max', 'step'].every(key => keys.includes(key)), kind);
    assert.deepEqual({ min: defaultOptions(kind).min, max: defaultOptions(kind).max, step: defaultOptions(kind).step }, { min: 0, max: 100, step: 1 });
    assert.deepEqual(checkOptions(kind, { min: -10, max: 500, step: 5 }).max, 500);
    assert.throws(() => checkOptions(kind, { step: 0 }), /Step/);
    assert.throws(() => checkOptions(kind, { max: 0.5 }), /Maximum/);
  }
  assert.deepEqual((optionSchema.rating ?? []).map(def => def.key), ['max']);
  // A design saved before these options keeps loading (defaults filled in).
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('slider'), options: { min: 10, max: 50, step: 5 } }];
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.deepEqual(scaleOf(parsed.root.children[0]), { min: 10, max: 50, step: 5 });
});

test('scaleOf: defaults, a maximum below the minimum, and a sample kept inside the scale', () => {
  assert.deepEqual(scaleOf({ kind: 'slider', options: {} }), { min: 0, max: 100, step: 1 });
  assert.deepEqual(scaleOf({ kind: 'rating', options: {} }), { min: 1, max: 5, step: 1 });
  assert.deepEqual(scaleOf({ kind: 'range', options: { min: 40, max: 10 } }), { min: 40, max: 40, step: 1 });
  assert.equal(withinScale(75, { min: 0, max: 10 }), 10);
  assert.equal(withinScale(-5, { min: 0, max: 10 }), 0);
});

test('published template: the field settings Minimum, Maximum and Step take the options', () => {
  const slider = { ...createNode('slider'), property: 'LoanTerm', options: { min: 5, max: 40, step: 5 } };
  assert.equal(definition(slider, 'min'), 5);
  assert.equal(definition(slider, 'max'), 40);
  assert.equal(definition(slider, 'step'), 5);
  const range = { ...createNode('range'), property: 'Low', options: { ...defaultOptions('range'), min: 100, max: 2000, step: 50, upperProperty: 'High' } };
  assert.deepEqual([definition(range, 'min'), definition(range, 'max'), definition(range, 'step')], [100, 2000, 50]);
});

test('canvas, static HTML, React SDK and every library export draw the slider on its scale', () => {
  const slider = { ...createNode('slider'), id: 'term', text: 'Loan term', property: 'LoanTerm', value: 30, options: { min: 5, max: 25, step: 5 } };
  const design = createDesign('blank');
  design.root.children = [slider];
  assert.match(Object.values(blueprintFiles(design, false)).join('\n'), /type="range" min="5" max="25" step="5" value="25"/);
  const sdk = Object.values(exportReactSdk(design)).join('\n');
  assert.match(sdk, /min=\{5\} max=\{25\} step=\{5\}/);
  for (const library of ['shadcn', 'mui', 'antd', 'fluent', 'mantine', 'carbon', 'bootstrap'] as const) {
    const view = exportReactApp({ ...design, root: { ...design.root, children: [{ ...slider, library }] } })['src/StudioView.tsx'];
    assert.match(view, /min=\{5\}/, library);
    assert.match(view, /max=\{25\}/, library);
    assert.match(view, /step=\{5\}/, library);
    assert.doesNotMatch(view, /\? 0 : 30\)/, `${library}: the sample 30 is outside 5–25 and shows at 25`);
  }
  // A conversation asks for a number within the scale.
  const chat = { ...createNode('conversation'), children: [slider] };
  assert.deepEqual(chatFields(chat).map(field => [field.min, field.max]), [[5, 25]]);
});

test('canvas range: thumbs where the values are on the scale', () => {
  const range = { ...createNode('range'), text: 'Budget', value: 200, options: { ...defaultOptions('range'), high: 600, min: 0, max: 1000, step: 50 } };
  const markup = richMarkup(range);
  assert.match(markup, /200 – 600/);
  assert.match(markup, /left:20%/);
  assert.match(markup, /left:60%/);
});

test('runner payload carries the scale options (the runner draws Cosmos sliders with them)', () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('slider'), property: 'Term', options: { min: 1, max: 12, step: 1 } }];
  const payload = previewPayload(design, {}, { dark: false });
  assert.deepEqual((payload.root.children[0].options as Record<string, unknown>).max, 12);
});

test('choice fields and tags: data page parameters are an option, a JSON object of fixed values', () => {
  for (const kind of ['select', 'radio', 'togglegroup', 'tags']) {
    const keys = (optionSchema[kind] ?? []).map(def => def.key);
    assert.ok(['dataPageName', 'dataPageParameters', 'keyProperty', 'labelProperty'].every(key => keys.includes(key)), kind);
  }
  const def = (optionSchema.select ?? []).find(item => item.key === 'dataPageParameters')!;
  assert.ok(isPegaOption(def), 'shown with the data page, in the data section');
  const valid = (text: string) => new RegExp(DATA_PAGE_PARAMETERS_PATTERN).test(text);
  assert.ok(valid('{}'));
  assert.ok(valid('{"Category": "Dessert"}'));
  assert.ok(valid('{"Category":"Dessert","Limit":10,"From":null,"Rate":-1.5}'));
  assert.ok(!valid('{"Category": "@P .Cuisine"}'), 'no "@P": the template sends the text as it is');
  assert.ok(!valid('["Dessert"]'));
  assert.ok(!valid('{"Category": Dessert}'));
  assert.ok(!valid('{"a": "<script>"}'));
  assert.equal(checkOptions('select', { dataPageName: 'D_Cuisines', dataPageParameters: '{"Region": "EU"}' }).dataPageParameters, '{"Region": "EU"}');
  assert.throws(() => checkOptions('select', { dataPageParameters: 'Region=EU' }), /Data page parameters/);
});

test('data page parameters reach the published template, the runner and the exported app', () => {
  const select = { ...createNode('select'), id: 'cuisine', property: 'Cuisine', options: { ...defaultOptions('select'), dataPageName: 'D_Cuisines', dataPageParameters: '{"Region": "EU", "Limit": 5}' } };
  assert.equal(definition(select, 'dataPageParameters'), '{"Region": "EU", "Limit": 5}');
  // Empty = none: the template keeps its "{}".
  assert.equal(definition({ ...select, options: { ...select.options, dataPageParameters: '' } }, 'dataPageParameters'), '{}');
  assert.deepEqual(choiceParametersOf(select), { Region: 'EU', Limit: 5 });
  assert.deepEqual(choiceSourceOf(select)?.parameters, { Region: 'EU', Limit: 5 });
  const design = createDesign('blank');
  design.root.children = [select];
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /"parameters": \{\s*"Region": "EU",\s*"Limit": 5\s*\}/);
  assert.equal((previewPayload(design, {}, { dark: false }).root.children[0].options as Record<string, unknown>).dataPageParameters, '{"Region": "EU", "Limit": 5}');
});

test('tags: choices from a data page in the published template and the exported app', () => {
  const tags = { ...createNode('tags'), id: 'labels', property: 'Labels', options: { ...defaultOptions('tags'), dataPageName: 'D_Labels', keyProperty: 'Code', labelProperty: 'Name' } };
  assert.equal(definition(tags, 'dataPageName'), 'D_Labels');
  assert.equal(definition(tags, 'keyProperty'), 'Code');
  assert.equal(definition(tags, 'labelProperty'), 'Name');
  assert.deepEqual(choiceSourceOf(tags), { dataPage: 'D_Labels', labelProperty: 'Name', keyProperty: 'Code', columns: [] });
  const design = createDesign('blank');
  design.root.children = [tags];
  assert.match(exportReactApp(design)['src/StudioView.tsx'], /CHOICES\("labels"\)/);
});
