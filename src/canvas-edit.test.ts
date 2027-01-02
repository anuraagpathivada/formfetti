import test from 'node:test';
import assert from 'node:assert/strict';
import { lineChoice, ownLine, placeAt, placeNear, sideBySide, typedOnPage } from './canvas-edit.ts';
import { createNode, findNode, flatten, parentOf, parseDesign } from './studio.ts';
import type { StudioNode } from './studio.ts';

const named = (kind: Parameters<typeof createNode>[0], name: string, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), name, children });
const page = () => { const [a, b, c] = ['A', 'B', 'C'].map(name => named('input', name)); return { a, b, c, root: named('column', 'Page', [a, b, c]) }; };
const names = (node: StudioNode): unknown => node.children.length ? node.children.map(child => child.children.length ? [child.name, names(child)] : child.name) : [];
const valid = (root: StudioNode) => { parseDesign(structuredClone({ schemaVersion: 1, name: 'T', description: '', theme: { theme: 'neutral', radius: 10, primary: '' }, library: 'shadcn', root })); const ids = flatten(root).map(node => node.id); assert.equal(new Set(ids).size, ids.length); };

test('a new part goes between two parts; an existing one moves there once', () => {
  const { a, b, c, root } = page();
  const added = placeNear(root, a.id, named('date', 'New'), 'after');
  assert.deepEqual(names(added), ['A', 'New', 'B', 'C']);
  assert.deepEqual(names(placeNear(root, a.id, c, 'before')), ['C', 'A', 'B']);
  assert.deepEqual(names(placeAt(root, c.id, a, 'bottom')), ['B', 'C', 'A']);
  assert.equal(placeNear(root, b.id, b, 'after'), root, 'onto itself changes nothing');
  valid(added);
});
test('never the page, never inside itself, never into a free canvas order', () => {
  const inner = named('input', 'Inner'), card = named('card', 'Card', [inner]), free = named('free', 'Free', [named('input', 'F')]);
  const root = named('column', 'Page', [card, free]);
  assert.throws(() => placeNear(root, inner.id, card, 'after'), /inside itself/);
  assert.throws(() => placeNear(root, root.id, inner, 'after'), /not the page/);
  assert.throws(() => placeNear(root, free.children[0].id, inner, 'after'), /free canvas/);
});
test('side by side makes columns, joins existing ones, and own line undoes it', () => {
  const { a, b, c, root } = page();
  assert.equal(lineChoice(root, a.id), null, 'nothing above the first part');
  assert.equal(lineChoice(root, b.id), 'beside');
  const two = sideBySide(root, b.id);
  assert.deepEqual(names(two), [['Columns', ['A', 'B']], 'C']);
  const three = sideBySide(two, c.id);
  assert.deepEqual(names(three), [['Columns', ['A', 'B', 'C']]]);
  assert.equal(parentOf(three, c.id)!.columns, 3);
  const out = ownLine(three, c.id);
  assert.deepEqual(names(out), [['Columns', ['A', 'B']], 'C']);
  assert.equal(parentOf(out, a.id)!.columns, 2);
  assert.deepEqual(names(ownLine(out, b.id)), ['A', 'B', 'C'], 'the columns the studio made go with the last pair');
  [two, three, out].forEach(valid);
});
test('columns someone named are kept when a part leaves them', () => {
  const x = named('input', 'X'), y = named('input', 'Y'), row = named('row', 'Summary', [x, y]);
  const out = ownLine(named('column', 'Page', [row]), y.id);
  assert.deepEqual(names(out), [['Summary', ['X']], 'Y']);
  assert.equal(findNode(out, row.id)!.columns, 1);
});
test('text from the case is not typed over on the page', () => {
  assert.equal(typedOnPage({ ...createNode('heading'), text: 'Claim details' }), true);
  assert.equal(typedOnPage({ ...createNode('heading'), text: 'Claim {.ClaimID}' }), false);
  assert.equal(typedOnPage(createNode('card')), false);
});
