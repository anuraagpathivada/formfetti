import test from 'node:test';
import assert from 'node:assert/strict';
import { framedLines, evidencePlan, evidencePrint, evidenceReport, judge, sampleFor } from './evidence.ts';
import type { DrawnNode, EvidenceState, StateAnswer } from './evidence.ts';
import { valueProblem } from './rules.ts';
import { createDesign, createNode } from './studio.ts';
import type { StudioNode } from './studio.ts';

const node = (kind: Parameters<typeof createNode>[0], extra: Partial<StudioNode>): StudioNode => ({ ...createNode(kind), ...extra });
const designOf = (...children: StudioNode[]) => { const design = createDesign('blank'); return { ...design, name: 'Claim', root: { ...design.root, children } }; };
const answer = (nodes: DrawnNode[], findings: StateAnswer['findings'] = []): StateAnswer => ({ nodes, framed: [], findings, picture: { html: '<p>x</p>', css: '', width: 800, height: 200 } });
const drawn = (item: StudioNode, extra: Partial<DrawnNode> = {}): DrawnNode => ({ id: item.id, text: item.text, values: [], editable: true, ...extra });

test('sample values pass the field’s own checks, or are left out', () => {
  const type = (value: string) => ({ ...createNode('input').options, type: value });
  for (const item of [
    node('input', { rules: { check: { minLength: 20 } } }), node('input', { rules: { check: { maxLength: 4 } } }),
    node('input', { options: type('number'), rules: { check: { min: 40, max: 50 } } }), node('select', { detail: 'Approve|A\nReject|R' }),
  ]) assert.equal(valueProblem(sampleFor(item), item.rules?.check, true, 'x'), '', JSON.stringify(item.rules));
  assert.equal(sampleFor(node('select', { detail: 'Approve|A' })), 'A', 'the saved value, not the label');
  assert.equal(sampleFor(node('input', { rules: { check: { pattern: '[A-Z]{3}\\d{9}' } } })), undefined);
});

test('what cannot be tested is listed, never counted as passed', () => {
  const bound = node('input', { text: 'Policy', property: 'Policy', rules: { check: { pattern: '[A-Z]{3}\\d{9}' } } });
  const plan = evidencePlan(designOf(bound, node('input', { text: 'Loose', property: '' }), node('rating', { text: 'Stars', property: 'Stars' })));
  assert.deepEqual(plan.fields.map(field => field.text), ['Policy', 'Loose']);
  assert.deepEqual(plan.values, { Loose: 'Sample text' }, 'an unbound field is tested under the name publishing gives it');
  for (const name of ['Policy', 'Stars']) assert.ok(plan.untested.some(line => line.startsWith(name)), name);
});

test('each state fails when the page draws the wrong thing, and passes when it is right', () => {
  const field = node('input', { text: 'Policy', property: 'Policy', required: true });
  const plan = evidencePlan(designOf(field));
  const problems = (state: EvidenceState, ...nodes: DrawnNode[]) => judge(state, plan, answer(nodes)).problems;
  assert.deepEqual(problems('filled', drawn(field, { values: ['Sample text'] })), []);
  assert.deepEqual(problems('filled', drawn(field)), ['Policy does not show its value']);
  assert.deepEqual(problems('filled'), ['Policy is not drawn']);
  assert.deepEqual(problems('empty', drawn(field)), []);
  assert.deepEqual(problems('empty', drawn(field, { values: ['x'] })), ['Policy is already filled in']);
  assert.deepEqual(problems('readonly', drawn(field, { editable: false, text: 'Policy Sample text' })), []);
  assert.deepEqual(problems('readonly', drawn(field)), ['Policy can still be changed']);
  assert.deepEqual(problems('errors', drawn(field, { text: 'Policy Policy is required.' })), []);
  assert.deepEqual(problems('errors', drawn(field)), ['Policy does not say “Policy is required.”']);
});

test('a read-only field must show its value too', () => {
  const field = node('input', { text: 'Policy', property: 'Policy' });
  assert.deepEqual(judge('readonly', evidencePlan(designOf(field)), answer([drawn(field, { editable: false, text: 'Policy' })])).problems, ['Policy does not show its value']);
});

test('a condition decides whether a field should be there', () => {
  const field = node('input', { text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Agree', op: 'checked' }] } } as unknown as StudioNode['rules'] });
  const plan = evidencePlan(designOf(node('checkbox', { text: 'Agree', property: 'Agree' }), field));
  assert.equal(judge('empty', plan, answer([drawn(plan.fields[0]), drawn(field)])).problems.some(line => line.startsWith('Reason shows')), true);
  assert.deepEqual(judge('empty', plan, answer([drawn(plan.fields[0])])).problems, []);
});

test('the print follows the design, and the report escapes what people typed', () => {
  const field = node('input', { text: '<img src=x>', property: 'Policy' });
  const design = designOf(field);
  assert.notEqual(evidencePrint(design), evidencePrint(designOf({ ...field, text: 'Other' })));
  const plan = evidencePlan(design);
  const report = evidenceReport({ designName: '<b>Claim', print: evidencePrint(design), at: 0, pega: '26.1', width: 880, untested: [], states: [judge('filled', plan, answer([]))] });
  assert.doesNotMatch(report, /<b>Claim|<img src=x>/);
  assert.match(report, /sandbox=""/);
  assert.match(report, /does not prove the published screen on a case/);
});

test('a finding in Pega’s own components is shown apart; one in the design names the part and the fix', () => {
  const field = node('input', { text: 'Policy', property: 'Policy' });
  const finding = (rule: string, title: string) => ({ id: rule, rule, impact: 'serious' as const, title, fix: 'Do this.', nodeId: field.id, target: 'constellation' as const, message: '', help: '', count: 1 });
  const result = judge('empty', evidencePlan(designOf(field)), answer([drawn(field)], [finding('autocomplete-valid', 'autocomplete'), finding('color-contrast', 'Contrast')]));
  assert.deepEqual(result.pega, ['autocomplete']);
  assert.deepEqual(result.problems, ['Policy, accessibility: Contrast. Do this.']);
});

test('a conversation’s questions, rich fields and framed parts are listed, never judged', () => {
  const chat = node('conversation', { children: [node('input', { text: 'Asked', property: 'Asked' })] });
  const stars = node('rating', { text: 'Stars', property: '' });
  const design = designOf(chat, stars);
  const plan = evidencePlan(design);
  assert.deepEqual(plan.fields, []);
  for (const name of ['Asked: asked', 'Stars: its value']) assert.ok(plan.untested.some(line => line.startsWith(name)), `${name} in ${plan.untested}`);
  assert.match(framedLines(design, new Set([stars.id]))[0], /^Stars: drawn in a frame/);
});

test('a label that shows a case value is judged as drawn, and only what was asserted is counted', () => {
  const greeting = node('input', { text: 'Hello {.Name}', property: 'Greeting', required: true });
  const optional = node('input', { text: 'Note', property: 'Note' });
  const result = judge('errors', evidencePlan(designOf(greeting, optional)), answer([drawn(greeting, { text: 'Hello Hello is required.' }), drawn(optional)]));
  assert.deepEqual([result.problems, result.checked], [[], 1]);
});

test('a text field that shows another value than the one it was given fails', () => {
  const field = node('input', { text: 'Policy', property: 'Policy' });
  assert.deepEqual(judge('filled', evidencePlan(designOf(field)), answer([drawn(field, { values: ['Other'] })])).problems, ['Policy does not show its value']);
});

test('amounts, dates and sliders must show the value they were given; a shared property is not judged twice', () => {
  const amount = node('input', { text: 'Amount', property: 'Amount', options: { type: 'number' } }), scale = node('slider', { text: 'Scale', property: 'Scale' }), day = node('date', { text: 'Day', property: 'Day' });
  const plan = evidencePlan(designOf(amount, scale, day));
  const shown = (values: string[][]) => judge('filled', plan, answer([amount, scale, day].map((field, index) => drawn(field, { values: values[index] })))).problems.length;
  assert.equal(shown([[`${plan.values.Amount}.00`], [String(plan.values.Scale)], ['01/15/2027']]), 0);
  assert.equal(shown([['0'], ['0'], ['01/01/1970']]), 3);
  const first = node('input', { text: 'Status', property: 'Status' }), pick = node('select', { text: 'Status pick', property: 'Status', detail: 'Open\nClosed' });
  const both = evidencePlan(designOf(first, pick));
  assert.equal(both.values.Status, 'Sample text');
  assert.ok(both.untested.some(line => /^Status pick, filled in: it shares/.test(line)));
  assert.deepEqual(judge('filled', both, answer([drawn(first, { values: ['Sample text'] }), drawn(pick, { values: [] })])).problems, []);
});
