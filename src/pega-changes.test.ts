import test from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, changesFor, changesLine, compareRecordings, firstTicks, offeredChanges, structuralOnly } from './pega-changes.ts';
import { addRedesign, addStep, changedSteps, changesSeen, createFlow, createStep, designFromFields, flowSteps, parseFlow, recordStepAgain } from './flow.ts';
import { compareStructure, expectedFieldsOf, partProperty, redesignScreen } from './case-redesign.ts';
import { designFamily, familiesFit, pegaFamily } from './value-type.ts';
import { builtInKits } from './design-kits.ts';
import { createNode, flatten, parseDesign } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import type { PegaField } from './pega.ts';

const field = (property: string, label: string, extra: Partial<PegaField> = {}): PegaField => ({ property: `.${property}`, label, kind: 'input', required: false, options: [], ...extra });
const FIELDS: PegaField[] = [
  field('FullName', 'Full name', { required: true, type: 'Text' }),
  field('Amount', 'Amount', { type: 'Decimal' }),
  field('Reason', 'Reason', { kind: 'select', options: ['A', 'B'], type: 'Text' }),
  field('Start', 'Start', { kind: 'date', type: 'Date', rules: { visible: { match: 'all', when: [{ property: 'Reason', op: 'is', value: 'A' }] } } }),
  field('Items', 'Items', { kind: 'region', type: 'Page List', readOnly: true, nodeOptions: { pegaList: 'Name\nPrice' } }),
];
const record = (fields: PegaField[]) => parseDesign(structuredClone(designFromFields('Enter', fields)));
const change = (property: string, patch: Partial<PegaField>) => FIELDS.map(item => item.property === `.${property}` ? { ...item, ...patch } : item);
const redesign = (design: Design) => redesignScreen(design, { pattern: 'two-columns', look: { kit: builtInKits[0], inPega: 'theme' } } as never);
const part = (design: Design, property: string) => flatten(design.root).find(node => partProperty(node) === property)!;
const ids = (changes: { id: string }[]) => changes.map(item => item.id);
const properties = (design: Design) => flatten(design.root).map(partProperty).filter(Boolean);
const take = (after: PegaField[], own: (design: Design) => Design = design => design, tick?: string[]) => {
  const before = record(FIELDS), now = record(after), mine = own(redesign(before));
  const changes = changesFor(mine, before, now);
  return { mine, changes, ...applyChanges(mine, before, now, tick ? new Set(tick) : firstTicks(changes)) };
};
const edit = (property: string, patch: Partial<StudioNode>) => (design: Design): Design => {
  const walk = (node: StudioNode): StudioNode => ({ ...node, ...(partProperty(node) === property ? patch : {}), children: node.children.map(walk) });
  return { ...design, root: walk(design.root) };
};

test('the same step recorded twice has no changes', () => {
  assert.deepEqual(compareRecordings(record(FIELDS), record(FIELDS)), []);
  assert.deepEqual(changesFor(redesign(record(FIELDS)), record(FIELDS), record(FIELDS)), []);
});

test('every kind of change is named', () => {
  const after = [
    field('FullName', 'Name of applicant', { type: 'Text', helper: 'As in the passport' }),
    field('Reason', 'Reason', { kind: 'select', options: ['A', 'B', 'C'], type: 'Text' }),
    field('Amount', 'Amount', { type: 'Text' }),
    field('Start', 'Start', { kind: 'date', type: 'Date Time' }),
    field('Items', 'Items', { kind: 'region', type: 'Page List', readOnly: true, nodeOptions: { pegaList: 'Name' } }),
    field('Email', 'Email', { type: 'Email', required: true }),
  ];
  const changes = compareRecordings(record(FIELDS), record(after));
  assert.deepEqual(ids(changes), ['label:FullName', 'required:FullName', 'helper:FullName', 'choices:Reason', 'type:Amount', 'type:Start', 'rules:Start', 'settings:Items', 'added:Email', 'order']);
  assert.match(changesLine(changes), /^10 changes in Pega: Full name: the label is now “Name of applicant”.*and 6 more\.$/);
  assert.equal(changes.find(item => item.id === 'type:Amount')!.text, 'Amount: Number is now Text');
  assert.deepEqual(ids(structuralOnly(changes)), ['type:Amount', 'type:Start', 'added:Email']);
});

test('taking changes keeps the redesign and leaves the original as it was', () => {
  const after = [...change('Amount', { type: 'Text' }).filter(item => item.property !== '.Start'), field('Email', 'Email', { type: 'Email', required: true })];
  const { mine, design, done, changes } = take(after);
  const frozen = structuredClone(mine);
  assert.deepEqual(ids(done).sort(), ['added:Email', 'removed:Start', 'type:Amount']);
  assert.deepEqual(mine, frozen);
  assert.equal(part(design, 'Amount').id, part(mine, 'Amount').id);
  assert.equal(String(part(design, 'Amount').options.type ?? 'text'), 'text');
  assert.equal(part(design, 'Start'), undefined);
  assert.equal(part(design, 'Email').required, true);
  assert.deepEqual([design.theme, design.name], [mine.theme, mine.name]);
  parseDesign(structuredClone(design));
  // Taken: nothing is left to take, and the redesign now has what Pega has.
  assert.deepEqual(changesFor(design, record(FIELDS), record(after)), []);
  assert.equal(changes.length, 3);
});

test('a new field goes beside its neighbour in Pega; a new list gets a row of its own', () => {
  const after = [FIELDS[0], field('Middle', 'Middle name'), ...FIELDS.slice(1), field('More', 'More', { kind: 'region', type: 'Page List', readOnly: true, nodeOptions: { pegaList: 'X' } })];
  const { design } = take(after);
  const order = properties(design);
  assert.equal(order.indexOf('Middle'), order.indexOf('FullName') + 1);
  const row = flatten(design.root).find(node => node.children.some(child => partProperty(child) === 'More'))!;
  assert.deepEqual([row.kind, row.columns, row.children.length], ['row', 1, 1]);
  const first = take([field('Zero', 'Zero'), ...FIELDS]);
  assert.equal(properties(first.design)[0], 'Zero');
});

test('a new field never lands on a free canvas part or inside a repeating record', () => {
  const before = record(FIELDS), after = record([...FIELDS, field('Email', 'Email')]);
  const free: Design = { ...before, root: { ...createNode('free'), height: 200, children: flatten(before.root).filter(node => partProperty(node)).map((node, at) => ({ ...node, x: 0, y: at * 100, w: 200, children: [] })) } };
  const taken = applyChanges(free, before, after, new Set(['added:Email'])).design;
  const added = part(taken, 'Email');
  assert.ok(added.y >= 400 && added.w > 0 && taken.root.height >= added.y);
  const repeat: Design = { ...before, root: { ...before.root, children: [{ ...createNode('row'), record: { mode: 'repeat', dataPage: 'D_X' } as never, children: flatten(before.root).filter(node => partProperty(node)) }] } };
  const outside = applyChanges(repeat, before, after, new Set(['added:Email'])).design;
  assert.equal(outside.root.children.at(-1)!.property, 'Email');
});

test('a rename is a guess: taken it keeps the part and follows its rules; not taken it offers both halves', () => {
  const after = FIELDS.map(item => item.property === '.Reason' ? { ...item, property: '.ReasonCode' } : item.property === '.Start' ? { ...item, rules: { visible: { match: 'all' as const, when: [{ property: 'ReasonCode', op: 'is' as const, value: 'A' }] } } } : item);
  const { mine, design, changes } = take(after, edit('FullName', { helper: 'For {.Reason}, not {.ReasonOther}' }));
  const rename = changes.find(item => item.kind === 'renamed')!;
  assert.deepEqual([rename.was, rename.property, ids(rename.instead!)], ['Reason', 'ReasonCode', ['added:ReasonCode', 'removed:Reason']]);
  assert.equal(part(design, 'ReasonCode').id, part(mine, 'Reason').id);
  assert.equal((part(design, 'Start').rules!.visible!.when[0] as { property: string }).property, 'ReasonCode');
  assert.equal(part(design, 'FullName').helper, 'For {.ReasonCode}, not {.ReasonOther}');
  assert.deepEqual(ids(offeredChanges([rename], new Set())), ['renamed:ReasonCode', 'added:ReasonCode', 'removed:Reason']);
  const split = take(after, undefined, ['removed:Reason']);
  assert.equal(part(split.design, 'Reason'), undefined);
  assert.match(split.notes.join(), /Start still has a rule that reads \.Reason/);
  // Two fields with one label: no guess.
  const two = [...FIELDS.filter(item => item.property !== '.Reason'), { ...FIELDS[2], property: '.R1' }, { ...FIELDS[2], property: '.R2' }];
  assert.ok(!compareRecordings(record(FIELDS), record(two)).some(item => item.kind === 'renamed'));
});

test('what the redesign decided for itself is shown but not ticked', () => {
  const label = take(change('FullName', { label: 'Applicant' }), edit('FullName', { text: 'Your name' }));
  assert.deepEqual([label.changes[0].own, label.done.length, part(label.design, 'FullName').text], [true, 0, 'Your name']);
  // Another control that still fits the new type needs nothing; one that does not fit is offered.
  const slider = edit('Amount', { kind: 'slider' });
  assert.deepEqual(take(change('Amount', { type: 'Currency' }), slider).changes, []);
  assert.deepEqual(take(change('Amount', { type: 'Text' }), slider).changes, []);
  assert.deepEqual(ids(take(change('Amount', { type: 'Date', kind: 'date' }), slider).changes), ['type:Amount']);
  // A field the redesign left out: its changes are not the redesign's business.
  const gone = (design: Design): Design => ({ ...design, root: { ...design.root, children: design.root.children.map(function strip(node): StudioNode { return { ...node, children: node.children.filter(child => partProperty(child) !== 'Amount').map(strip) }; }) } });
  assert.deepEqual(take(change('Amount', { type: 'Text', required: true }), gone).changes, []);
  assert.deepEqual(take(FIELDS.filter(item => item.property !== '.Amount'), gone).changes, []);
});

test('a changed type leaves out the checks made for the old type, and says so', () => {
  const { design, notes } = take(change('Amount', { type: 'Text' }), edit('Amount', { rules: { check: { min: 1 } } }));
  assert.equal(part(design, 'Amount').rules?.check, undefined);
  assert.match(notes.join(), /checks on the value were for the old type/);
});

test('your own component bound to a changed property is left for you to change', () => {
  const own = edit('Amount', { kind: 'custom', property: '', custom: { id: 'c', values: { value: 'Amount' } } });
  const { changes, done } = take(FIELDS.filter(item => item.property !== '.Amount'), own);
  assert.match(changes[0].manual!, /Your own component/);
  assert.equal(done.length, 0);
});

test('recording again: an untouched screen is replaced, a redesign stays in use and remembers where it came from', () => {
  let flow = createFlow('Loan');
  flow = addStep(flow, flow.stages[0].id, createStep('Enter', 'assignment', 'old', 'Enter', 'Enter'));
  const step = () => flowSteps(flow).find(entry => entry.step.actionId === 'Enter')!.step;
  const plain = recordStepAgain(flow, step(), 'new', 'Enter', 'Enter', true, { untouched: true, changed: true });
  assert.deepEqual([flowSteps(plain).at(-1)!.step.designId, flowSteps(plain).at(-1)!.step.redesignId, flowSteps(plain).at(-1)!.step.changedFrom], ['new', undefined, undefined]);
  flow = addRedesign(flow, step().id, 'mine');
  flow = recordStepAgain(flow, step(), 'new', 'Enter', 'Enter', true, { untouched: true, changed: true });
  assert.deepEqual([step().designId, step().redesignId, step().changedFrom], ['new', 'mine', 'old']);
  // Changed once more before anyone looked: still compared with the recording the redesign was made from.
  flow = recordStepAgain(flow, step(), 'newer', 'Enter', 'Enter', true, { untouched: true, changed: true });
  assert.deepEqual([step().designId, step().changedFrom], ['newer', 'old']);
  assert.equal(flowSteps(parseFlow(structuredClone(flow))).at(-1)!.step.changedFrom, 'old');
  assert.equal(changedSteps(flow).length, 1);
  flow = changesSeen(flow, step().id);
  assert.equal(changedSteps(flow).length, 0);
});

test('types: what a part holds against what the property is', () => {
  assert.deepEqual(['True-False', 'TrueFalse', 'Date Time', 'DateTime', 'TimeOfDay', 'Page List', 'PageList', 'Decimal', 'Currency', 'Text (paragraph)', 'Whatever'].map(pegaFamily), ['boolean', 'boolean', 'datetime', 'datetime', 'time', 'list', 'list', 'number', 'number', 'text', '']);
  assert.equal(familiesFit(designFamily({ kind: 'radio', options: {} }), 'boolean'), true);
  assert.equal(familiesFit(designFamily({ kind: 'select', options: {} }), 'date'), false);
  assert.equal(familiesFit('', 'date'), true);
  assert.deepEqual([familiesFit('number', 'text'), familiesFit('date', 'text'), familiesFit('list', 'text'), familiesFit('text', 'number')], [true, true, false, false]);
  const design = redesign(record(FIELDS));
  const served = FIELDS.map(item => item.property === '.Amount' ? { ...item, type: 'Date' } : item);
  const found = compareStructure(expectedFieldsOf(design), served).filter(item => item.kind === 'type');
  assert.deepEqual(found.map(item => item.property), ['Amount']);
  assert.match(found[0].text, /holds a number in the design, but \.Amount is a date in Pega/);
  assert.deepEqual(compareStructure(expectedFieldsOf(design), FIELDS).filter(item => item.kind === 'type'), []);
});

test('a renamed field brings its other changes along', () => {
  const after = FIELDS.map(item => item.property === '.Reason' ? { ...item, property: '.ReasonCode', required: true, helper: 'Pick one', options: ['A', 'B', 'C'] } : item);
  const { design, changes } = take(after);
  assert.deepEqual(ids(changes).slice(0, 4), ['renamed:ReasonCode', 'required:ReasonCode', 'helper:ReasonCode', 'choices:ReasonCode']);
  const node = part(design, 'ReasonCode');
  assert.deepEqual([node.required, node.helper, node.detail], [true, 'Pick one', 'A\nB\nC']);
  // Not taken as a rename: its other changes are not offered on their own.
  assert.deepEqual(ids(offeredChanges(changes, new Set())).slice(0, 3), ['renamed:ReasonCode', 'added:ReasonCode', 'removed:Reason']);
  assert.ok(!ids(offeredChanges(changes, new Set())).includes('required:ReasonCode'));
});

test('a list that becomes one field, and one that becomes a list, keep their binding', () => {
  const single = take(change('Items', { kind: 'input', type: 'Text', nodeOptions: undefined, readOnly: undefined }));
  const node = part(single.design, 'Items');
  assert.deepEqual([node.kind, node.property, node.text], ['input', 'Items', 'Items']);
  const list = take(change('Amount', { kind: 'region', type: 'Page List', readOnly: true, nodeOptions: { pegaList: 'X' } }));
  const row = flatten(list.design.root).find(item => item.children.some(child => partProperty(child) === 'Amount'))!;
  assert.deepEqual([row.kind, row.columns], ['row', 1]);
  assert.deepEqual(changesFor(list.design, record(FIELDS), record(change('Amount', { kind: 'region', type: 'Page List', readOnly: true, nodeOptions: { pegaList: 'X' } }))), []);
});

test('differences from a recording that may have been edited are not called Pega\u2019s', () => {
  const changes = compareRecordings(record(FIELDS), record(change('Amount', { required: true })));
  assert.match(changesLine(changes, false), /^1 difference from the earlier recording: /);
  let flow = createFlow('Loan');
  flow = addStep(flow, flow.stages[0].id, createStep('Enter', 'assignment', 'old', 'Enter', 'Enter'));
  const at = flowSteps(flow).find(entry => entry.step.actionId === 'Enter')!.step;
  flow = recordStepAgain(flow, at, 'new', 'Enter', 'Enter', true, { changed: true });
  const step = flowSteps(flow).at(-1)!.step;
  assert.deepEqual([step.redesignId, step.changedFrom, changedSteps(flow).length], ['old', 'old', 0]);
});
