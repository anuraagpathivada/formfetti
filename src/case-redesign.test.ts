import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftOut, batchPlan, compareStructure, redesignChecksOptions, expectedFieldsOf, freshRelease, groupOf, partProperty, redesignScreen, redesignTemplateOptions, releasedName, runBatch, screenOverview, screenPartsOf } from './case-redesign.ts';
import type { RedesignChoice } from './case-redesign.ts';
import { addStage, addStep, createFlow, createStage, createStep, designFromFields } from './flow.ts';
import { builtInKits } from './design-kits.ts';
import { createDesign, createNode, flatten, isContainer, parseDesign, templateKey } from './studio.ts';
import { checkDesign } from './guidelines.ts';
import type { Design } from './studio.ts';
import type { PegaField } from './pega.ts';

const fields: PegaField[] = [
  { property: 'RecipeTitle', label: 'Recipe title', kind: 'input', required: true, options: [], helper: 'As it appears in the cookbook' },
  { property: 'Description', label: 'Description', kind: 'textarea', required: false, options: [] },
  { property: 'Servings', label: 'Servings', kind: 'input', required: false, options: [], type: 'Integer' },
  { property: 'CookingDetails.CookingTime', label: 'Cooking time', kind: 'input', required: true, options: [] },
  { property: 'CookingDetails.Difficulty', label: 'Difficulty', kind: 'select', required: false, options: ['Easy', 'Hard'] },
  { property: 'RecipePhotos', label: 'Recipe photos', kind: 'region', required: false, options: [], readOnly: true },
  { property: 'Cuisine', label: 'Cuisine', kind: 'select', required: false, options: ['Thai'], rules: { visible: { match: 'all', when: [{ property: 'Servings', op: 'filled' }] } } },
];
const recorded = () => designFromFields('Enter recipe', fields, 'Recipe Capture');
const hairline = builtInKits.find(kit => kit.id === 'kit-hairline')!;
const choice = (pattern: RedesignChoice['pattern']): RedesignChoice => ({ pattern, look: { kit: hairline, inPega: 'design' } });
const parts = (design: Design) => flatten(design.root).filter(node => !isContainer(node) && node.kind !== 'heading');

test('redesign: the recorded heading and intro are replaced, every field is kept in order', () => {
  const { title, parts: found } = screenPartsOf(recorded());
  assert.equal(title, 'Enter recipe');
  assert.deepEqual(found.map(partProperty), ['RecipeTitle', 'Description', 'Servings', 'CookingDetails.CookingTime', 'CookingDetails.Difficulty', 'RecipePhotos', 'Cuisine']);
  const original = recorded();
  for (const pattern of ['two-columns', 'one-column', 'sections'] as const) {
    const design = parseDesign(structuredClone(redesignScreen(original, choice(pattern))));
    const kept = parts(design);
    assert.equal(kept.length, 7, pattern);
    const source = flatten(original.root);
    for (const part of kept) {
      const before = source.find(node => node.id === part.id)!;
      assert.ok(before, `${pattern}: ${part.id} keeps its recorded id`);
      assert.deepEqual([part.text, part.property, part.required, part.helper, part.rules, part.detail], [before.text, before.property, before.required, before.helper, before.rules, before.detail]);
    }
    assert.equal(design.usedFor, 'step');
    assert.equal(design.kit?.id, 'kit-hairline');
    // Pega titles the step form with the step's name: the redesign does not repeat it as a heading.
    assert.ok(!flatten(design.root).some(node => node.kind === 'heading' && node.text === 'Enter recipe'), pattern);
    assert.ok(!checkDesign(design, { usedFor: 'step', stepNames: ['Enter recipe'] }).some(issue => issue.rule === 'heading-repeats-step' || issue.rule === 'no-heading'), pattern);
  }
  const sections = redesignScreen(original, choice('sections'));
  // An embedded page gets its heading; a list (Recipe photos) draws its own title in Pega, so no heading above it.
  assert.deepEqual(flatten(sections.root).filter(node => node.kind === 'heading').map(node => node.text), ['Cooking details']);
  assert.ok(sections.root.children.some(card => card.kind === 'card' && card.name === 'Recipe photos' && card.children.every(child => child.kind !== 'heading')), 'the list keeps its own card');
});

test('check: a heading that repeats the step name is flagged, and its fix removes it', () => {
  const design = createDesign('blank');
  const heading = { ...createNode('heading'), text: 'Record repair estimate.' };
  const withHeading: Design = { ...design, root: { ...design.root, children: [heading, ...design.root.children] } };
  const issue = checkDesign(withHeading, { usedFor: 'step', stepNames: ['Record Repair Estimate'] }).find(item => item.rule === 'heading-repeats-step');
  assert.ok(issue, 'flagged');
  assert.equal(issue.nodeId, heading.id);
  const fixed = issue.autofix!.apply(withHeading);
  assert.ok(!flatten(fixed.root).some(node => node.id === heading.id));
  assert.ok(!checkDesign(fixed, { usedFor: 'step', stepNames: ['Record Repair Estimate'] }).some(item => item.rule === 'no-heading'), 'a step needs no heading of its own');
  assert.ok(checkDesign(fixed).some(item => item.rule === 'no-heading'), 'outside a step the heading check still runs');
  assert.ok(!checkDesign(withHeading, { stepNames: ['Approve claim'] }).some(item => item.rule === 'heading-repeats-step'), 'another step name is fine');
});

test('redesign is deterministic: the same input gives the same design', () => {
  const source = recorded();
  for (const pattern of ['two-columns', 'one-column', 'sections'] as const) {
    assert.deepEqual(redesignScreen(source, choice(pattern)), redesignScreen(source, choice(pattern)), pattern);
  }
  // From a redesign again: same parts (nothing is lost on a second pass either).
  const twice = redesignScreen(redesignScreen(source, choice('two-columns')), choice('one-column'));
  assert.deepEqual(parts(twice).map(partProperty), parts(redesignScreen(source, choice('one-column'))).map(partProperty));
});

test('two columns: side-by-side fields share rows; Pega full-width fields and lists get a row each', () => {
  const design = redesignScreen(recorded(), choice('two-columns'));
  const rows = flatten(design.root).filter(node => node.kind === 'row');
  assert.deepEqual(rows.map(row => [row.columns, row.children.map(child => partProperty(child))]), [
    [2, ['RecipeTitle']], [1, ['Description']], [2, ['Servings', 'CookingDetails.CookingTime', 'CookingDetails.Difficulty']], [1, ['RecipePhotos']], [2, ['Cuisine']],
  ]);
  const one = redesignScreen(recorded(), choice('one-column'));
  assert.deepEqual(flatten(one.root).filter(node => node.kind === 'row').map(row => row.columns), [1]);
});

test('sections: one card per group, in Pega order (own fields, embedded page, list)', () => {
  assert.equal(groupOf({ ...recorded().root, kind: 'reference', property: 'RecipeCollection.pyGUID', name: '' }), '', 'a single data reference is the step’s own field');
  const design = redesignScreen(recorded(), choice('sections'));
  const cards = flatten(design.root).filter(node => node.kind === 'card');
  assert.deepEqual(cards.map(card => [card.name, flatten(card).filter(node => partProperty(node)).map(partProperty)]), [
    ['Enter recipe', ['RecipeTitle', 'Description', 'Servings', 'Cuisine']],
    ['Cooking details', ['CookingDetails.CookingTime', 'CookingDetails.Difficulty']],
    ['Recipe photos', ['RecipePhotos']],
  ]);
});

test('overview, plan: step forms only, blockers named, the flow’s template key with Pega fields', () => {
  let flow = createFlow('Recipe Capture', 'MyOrg-DIYRecipe-Work-RecipeCapture');
  const designs: Record<string, Design> = { rec: recorded(), red: redesignScreen(recorded(), choice('two-columns')) };
  const enter = { ...createStep('Enter recipe', 'assignment', 'rec', 'EnterRecipe', 'EnterRecipe'), redesignId: 'red' };
  flow = addStep(flow, flow.stages[0].id, enter);
  flow = addStep(flow, flow.stages[0].id, createStep('Done', 'confirmation', 'rec', '', 'Done'));
  flow = addStep(flow, flow.stages[0].id, createStep('Review', 'approval', 'rec', 'Review', ''));
  const load = (id: string) => designs[id] ?? null;
  const entries = screenOverview(flow, load, () => ({ error: 0, warning: 1, info: 0 }));
  assert.deepEqual(entries.map(entry => [entry.step.name, entry.usedId, entry.fields, !!entry.problem]), [['Create', '', 0, true], ['Enter recipe', 'red', 7, false], ['Review', 'rec', 7, true]]);
  const plans = batchPlan(flow, entries, load, 'theme');
  const plan = plans[1];
  assert.equal(plan.componentKey, templateKey(redesignTemplateOptions(flow, enter, 'theme')));
  assert.equal(redesignTemplateOptions(flow, enter, 'theme').mode, 'pega');
  assert.deepEqual([plan.viewName, plan.flowActionName, plan.blockers], ['EnterRecipe', 'EnterRecipe', []]);
  assert.deepEqual(plan.fields.map(field => field.property), ['RecipeTitle', 'Description', 'Servings', 'CookingDetails.CookingTime', 'CookingDetails.Difficulty', 'RecipePhotos', 'Cuisine']);
  assert.deepEqual(plan.rules, ['Cuisine']);
  assert.match(plans[2].blockers.join(' '), /view .* not known/);
  assert.match(plans[2].blockers.join(' '), /Not redesigned yet/);
});

test('plan: a step laid out by the AI runs in the batch like any redesign (the run itself is guarded, plan 3a)', () => {
  let flow = createFlow('Recipe Capture', 'MyOrg-DIYRecipe-Work-RecipeCapture');
  const designs: Record<string, Design> = { rec: recorded(), red: redesignScreen(recorded(), choice('two-columns')) };
  designs.ai = { ...designs.red, origin: 'ai-layout' };
  flow = addStep(flow, flow.stages[0].id, { ...createStep('Enter recipe', 'assignment', 'rec', 'EnterRecipe', 'EnterRecipe'), redesignId: 'ai' });
  flow = addStep(flow, flow.stages[0].id, { ...createStep('Check recipe', 'assignment', 'rec', 'CheckRecipe', 'CheckRecipe'), redesignId: 'red' });
  const load = (id: string) => designs[id] ?? null;
  const plans = batchPlan(flow, screenOverview(flow, load, () => ({ error: 0, warning: 0, info: 0 })), load, 'theme');
  const byTitle = new Map(plans.map(plan => [plan.title.split(' › ').pop(), plan.blockers]));
  assert.deepEqual(byTitle.get('Enter recipe'), []);
  assert.deepEqual(byTitle.get('Check recipe'), []);
});

test('batch: runs one at a time and stops at the first failure, naming what was done and not tried', async () => {
  const ran: number[] = [];
  const outcome = await runBatch([1, 2, 3, 4], async item => { ran.push(item); if (item === 3) return 'bad'; return 'ok'; }, result => result === 'bad' ? 'Pega refused it' : '');
  assert.deepEqual(ran, [1, 2, 3]);
  assert.deepEqual(outcome.done.map(entry => entry.item), [1, 2]);
  assert.deepEqual([outcome.failed?.item, outcome.failed?.message, outcome.notTried], [3, 'Pega refused it', [4]]);
  const thrown = await runBatch(['a', 'b'], async item => { if (item === 'a') throw new Error('no branch'); return item; });
  assert.deepEqual([thrown.done.length, thrown.failed?.message, thrown.notTried], [0, 'no branch', ['b']]);
  assert.deepEqual((await runBatch([1, 2], async item => item)).done.length, 2);
});

test('structure check: what Pega serves against the redesign', () => {
  const design = redesignScreen(recorded(), choice('sections'));
  const expected = expectedFieldsOf(design);
  assert.deepEqual(expected.map(field => field.property), ['RecipeTitle', 'Description', 'Servings', 'Cuisine', 'CookingDetails.CookingTime', 'CookingDetails.Difficulty', 'RecipePhotos']);
  const served: PegaField[] = expected.map(field => ({ property: field.property, label: field.label, kind: 'input', required: field.required, options: [], ...(field.helper ? { helper: field.helper } : {}) }));
  assert.deepEqual(compareStructure(expected, served, { expected: 'Studio_Flows_X', served: 'Studio_Flows_X' }), []);
  const changed = [
    { ...served[1] }, { ...served[0], required: false, label: 'Title', helper: undefined }, ...served.slice(2, 6), // swapped, RecipePhotos missing
    { property: '.Extra', label: 'Extra', kind: 'input', required: false, options: [] } as PegaField,
  ];
  const differences = compareStructure(expected, changed, { expected: 'Studio_Flows_X', served: 'pyDefaultForm' });
  assert.deepEqual(differences.map(item => [item.kind, item.property ?? '']), [
    ['template', ''], ['required', 'RecipeTitle'], ['label', 'RecipeTitle'], ['helper', 'RecipeTitle'], ['missing', 'RecipePhotos'], ['extra', 'Extra'], ['order', 'RecipeTitle'],
  ]);
  assert.match(differences.at(-1)!.text, /from field 1/);
  assert.deepEqual(compareStructure(expected, [served[1], served[0], ...served.slice(2)], { expected: 'Studio_Flows_X', served: 'Studio_Flows_X' }), [], 'the published template decides the order');
  // An embedded view drawn whole is one line; up to three of its fields are still named.
  const embedded = (page: string, count: number) => Array.from({ length: count }, (_, at) => ({ property: `.${page}.F${at}`, label: `F${at}`, kind: 'input', required: false, options: [] }) as PegaField);
  const many = compareStructure(expected, [...served, ...embedded('DriverDetails', 20), ...embedded('Vehicle', 2)]);
  assert.deepEqual(many.map(item => item.property), ['DriverDetails', 'Vehicle.F0', 'Vehicle.F1']);
  assert.match(many[0].text, /20 fields of \.DriverDetails/);
});

test('recording keeps Pega’s plain helper text (config.helperText), not references Pega resolves itself', async () => {
  const { parseFields } = await import('./pega.ts');
  const view = (helperText: string) => ({ uiResources: { root: { type: 'View', config: { name: 'Enter' }, children: [{ type: 'Region', children: [
    { type: 'TextInput', config: { value: '@P .RecipeTitle', label: 'Recipe title', helperText } },
  ] }] }, resources: { fields: { RecipeTitle: [{ type: 'Text', label: 'Recipe title' }] } } } });
  assert.equal(parseFields(view('As in the cookbook'))[0].helper, 'As in the cookbook');
  assert.equal(parseFields(view('@L RecipeHelp'))[0].helper, undefined);
  const design = designFromFields('Enter', parseFields(view('As in the cookbook')));
  assert.equal(flatten(design.root).find(node => node.property === 'RecipeTitle')?.helper, 'As in the cookbook');
});

test('a template already in Pega is published under its next release (Pega keeps a component at its old address)', async () => {
  assert.equal(releasedName('RecipeUpdateRecordedGetApproval', 1), 'RecipeUpdateRecordedGetApproval');
  assert.equal(releasedName('RecipeUpdateRecordedGetApproval', 2), 'RecipeUpdateRecordedGetApprovalV2');
  assert.equal(releasedName('A'.repeat(60), 12).length, 60);
  assert.match(releasedName('A'.repeat(60), 12), /V12$/);
  const keyOf = (name: string) => `Studio_Flows_${name}`;
  const asked: string[] = [];
  const inPega = (taken: string[]) => async (key: string) => { asked.push(key); return taken.includes(key) ? 'yes' as const : 'no' as const; };
  // Not in Pega yet: keep the current release.
  assert.deepEqual(await freshRelease('Step', 1, keyOf, inPega([])), { release: 1, replaces: null });
  // Release 1 and 2 taken: release 3, replacing release 1 (the current one).
  assert.deepEqual(await freshRelease('Step', 1, keyOf, inPega(['Studio_Flows_Step', 'Studio_Flows_StepV2'])), { release: 3, replaces: 'Studio_Flows_Step' });
  // Current release 3 taken: 4, replacing V3.
  assert.deepEqual(await freshRelease('Step', 3, keyOf, inPega(['Studio_Flows_StepV3'])), { release: 4, replaces: 'Studio_Flows_StepV3' });
  // Pega cannot say: never treated as free.
  assert.equal(await freshRelease('Step', 1, keyOf, async () => 'unknown' as const, 3), null);
  // The plan's key follows the step's release.
  let flow = createFlow('Recipe Update', 'MyOrg-App-Work-RecipeUpdate');
  flow = addStage(flow, createStage('Edit'));
  const step = { ...createStep('Get approval', 'assignment', 'rec', 'ConfirmChanges', 'ConfirmChanges'), templateRelease: 2 };
  assert.match(templateKey(redesignTemplateOptions(flow, step, 'theme')), /GetApprovalV2$/);
});

test('check: a checkbox between fields of a 2-column row is flagged, and its fix gives it a row of its own below', () => {
  const design = createDesign('blank');
  const a = { ...createNode('input'), name: 'Parts cost' }, box = { ...createNode('checkbox'), name: 'Approval threshold exceeded' }, b = { ...createNode('input'), name: 'Estimate number' };
  const row = { ...createNode('row'), columns: 2, gap: 16, children: [a, box, b] };
  const tail = { ...createNode('text'), text: 'After' };
  const withRow: Design = { ...design, root: { ...design.root, children: [row, tail] } };
  const issue = checkDesign(withRow).find(item => item.rule === 'checkbox-in-grid');
  assert.ok(issue, 'flagged');
  assert.equal(issue.nodeId, box.id);
  const fixed = issue.autofix!.apply(withRow);
  assert.deepEqual(fixed.root.children.map(child => child.kind), ['row', 'row', 'text'], 'the checkbox row goes right below, before what followed');
  assert.deepEqual(fixed.root.children[0].children.map(child => child.id), [a.id, b.id]);
  assert.deepEqual([fixed.root.children[1].columns, fixed.root.children[1].children.map(child => child.id)], [1, [box.id]]);
  assert.ok(!checkDesign(fixed).some(item => item.rule === 'checkbox-in-grid'), 'nothing left to fix');
  const onlyBoxes: Design = { ...design, root: { ...design.root, children: [{ ...row, children: [box, { ...createNode('switch') }] }] } };
  assert.ok(!checkDesign(onlyBoxes).some(item => item.rule === 'checkbox-in-grid'), 'a row of checkboxes only is fine');
});

test('the overview counts Checks as the redesign publishes: Pega fields, and the chosen look ("Keep the kit\'s own colours" checked against Pega\'s other mode)', () => {
  assert.deepEqual(redesignChecksOptions('theme'), { usedFor: 'step', atPublish: true, fieldsMode: 'pega', look: 'theme', lookAdjusted: false });
  assert.deepEqual(redesignChecksOptions('design'), { usedFor: 'step', atPublish: true, fieldsMode: 'pega', look: 'design', lookAdjusted: true });
});

test('sections by group: the step\'s own fields come first without a heading, even after an embedded page\'s field', () => {
  const source = createDesign('blank');
  const field = (property: string, label: string) => ({ ...createNode('input'), name: label, text: label, property });
  source.name = 'Record Repair Estimate';
  source.root = { ...source.root, children: [{ ...createNode('card'), name: 'Record Repair Estimate', children: [{ ...createNode('heading'), text: 'Record Repair Estimate' }, { ...createNode('row'), children: [field('RepairEstimate.PartsCost', 'Parts cost'), field('PartsCost', 'Parts cost')] }] }] };
  const design = redesignScreen(source, choice('sections'));
  const [first, second] = design.root.children;
  assert.ok(!first.children.some(child => child.kind === 'heading'), 'no heading on the step\'s own section');
  assert.equal(flatten(first).find(node => node.property)?.property, 'PartsCost');
  assert.equal(second.children.find(child => child.kind === 'heading')?.text, 'Repair estimate');
  assert.ok(!flatten(design.root).some(node => node.kind === 'heading' && node.text === 'Record Repair Estimate'));
});

test('a screen is left out of the run only when its planned view change is unticked', () => {
  const planned = [{ status: 'planned', area: 'view' }];
  assert.equal(leftOut({ steps: planned, ticked: new Set(['view']) }), false);
  assert.equal(leftOut({ steps: planned, ticked: new Set() }), true);
  assert.equal(leftOut({ steps: [{ status: 'done', area: 'view' }], ticked: new Set() }), false, 'nothing to change: still published');
  assert.equal(leftOut(undefined), false);
});
