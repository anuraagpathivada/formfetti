import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNode, findNode, flatten } from './studio.ts';
import type { StudioNode } from './studio.ts';
import {
  alignBoxes, applyPositions, contrastGrade, contrastRatio, distributeBoxes, duplicateMany, nudge,
  parseClipboard, pasteInto, removeMany, serializeClipboard, sharedFreeParent, snapToGuides, topLevel,
} from './editing.ts';

function fixture() {
  const a = { ...createNode('heading'), id: 'a', x: 10, y: 10, w: 100 };
  const b = { ...createNode('text'), id: 'b', x: 200, y: 50, w: 50 };
  const inner = { ...createNode('input'), id: 'inner' };
  const card = { ...createNode('card'), id: 'card', children: [inner] };
  const free = { ...createNode('free'), id: 'free', children: [a, b, card] };
  const stack = { ...createNode('column'), id: 'stack', children: [{ ...createNode('text'), id: 's1' }] };
  const root: StudioNode = { ...createNode('column'), id: 'root', children: [free, stack] };
  return root;
}

test('topLevel drops root, duplicates and descendants of selected ancestors', () => {
  const root = fixture();
  assert.deepEqual(topLevel(root, ['root', 'inner', 'card', 'a', 'a', 'missing']), ['card', 'a']);
});

test('sharedFreeParent only for siblings on one free canvas', () => {
  const root = fixture();
  assert.equal(sharedFreeParent(root, ['a', 'b'])?.id, 'free');
  assert.equal(sharedFreeParent(root, ['a', 's1']), undefined);
  assert.equal(sharedFreeParent(root, ['s1']), undefined);
});

test('align and distribute boxes', () => {
  const boxes = [{ id: '1', x: 0, y: 0, w: 10, h: 10 }, { id: '2', x: 50, y: 30, w: 30, h: 10 }, { id: '3', x: 100, y: 5, w: 20, h: 20 }];
  assert.deepEqual(alignBoxes(boxes, 'left'), { 1: { x: 0 }, 2: { x: 0 }, 3: { x: 0 } });
  assert.deepEqual(alignBoxes(boxes, 'right')['1'], { x: 110 });
  assert.deepEqual(alignBoxes(boxes, 'vcenter')['3'], { y: 10 });
  assert.deepEqual(alignBoxes([boxes[0]], 'left'), {});
  // span 0..120, sizes 60 => gap 30: box2 at 40
  assert.deepEqual(distributeBoxes(boxes, 'x'), { 2: { x: 40 } });
  assert.deepEqual(distributeBoxes(boxes.slice(0, 2), 'x'), {});
});

test('applyPositions and nudge clamp to the canvas and skip non-free items', () => {
  const root = fixture();
  assert.equal(findNode(applyPositions(root, { a: { x: -50, y: 12.6 } }), 'a')!.x, 0);
  const moved = nudge(root, ['a', 's1'], 8, -20);
  assert.equal(findNode(moved, 'a')!.x, 18);
  assert.equal(findNode(moved, 'a')!.y, 0);
  assert.equal(findNode(moved, 's1')!.x, 0);
});

test('removeMany and duplicateMany', () => {
  const root = fixture();
  const removed = removeMany(root, ['a', 'card', 'root']);
  assert.deepEqual(flatten(removed).map(item => item.id), ['root', 'free', 'b', 'stack', 's1']);
  const { root: dup, ids } = duplicateMany(root, ['b', 's1']);
  assert.equal(ids.length, 2);
  const free = findNode(dup, 'free')!;
  assert.deepEqual(free.children.map(item => item.id).slice(0, 2), ['a', 'b']);
  const copy = free.children[2];
  assert.equal(copy.id, ids[0]);
  assert.equal(copy.x, 216);
  assert.match(copy.name, /copy$/);
  assert.equal(findNode(dup, 'stack')!.children.length, 2);
});

test('clipboard round trip validates and pastes fresh ids', () => {
  const root = fixture();
  const text = serializeClipboard([findNode(root, 'card')!]);
  const nodes = parseClipboard(text);
  const { root: pasted, ids } = pasteInto(root, 'free', nodes);
  const copy = findNode(pasted, ids[0])!;
  assert.notEqual(copy.id, 'card');
  assert.notEqual(copy.children[0].id, 'inner');
  assert.equal(copy.x, 16);
  assert.throws(() => pasteInto(root, 'a', nodes), /layout/);
  assert.throws(() => parseClipboard('{"format":"x"}'), /clipboard/);
  assert.throws(() => parseClipboard(serializeClipboard([{ ...createNode('text'), kind: 'evil' } as unknown as StudioNode])), /Unknown component/);
});

test('snapToGuides snaps within threshold and reports guide lines', () => {
  const others = [{ id: 'o', x: 100, y: 100, w: 100, h: 40 }];
  const snapped = snapToGuides({ id: 'm', x: 104, y: 300, w: 50, h: 20 }, others);
  assert.equal(snapped.x, 100);
  assert.equal(snapped.y, 300);
  assert.deepEqual(snapped.guides.v, [100, 150]);
  assert.equal(snapped.snappedY, false);
  const far = snapToGuides({ id: 'm', x: 20, y: 20, w: 10, h: 10 }, others);
  assert.deepEqual([far.x, far.y, far.snappedX], [20, 20, false]);
});

test('contrast ratio follows WCAG', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')! * 10) / 10, 21);
  assert.equal(contrastRatio('#fff', '#fff'), 1);
  assert.equal(contrastRatio('', '#fff'), null);
  assert.equal(contrastGrade(4.6), 'AA');
  assert.equal(contrastGrade(2), 'Fail');
});

test('free-canvas fit helpers: overlap, keep inside the page, find free space', async () => {
  const { overlaps, fitInside, findFreeSpot } = await import('./editing.ts');
  const a = { id: 'a', x: 0, y: 0, w: 200, h: 100 };
  assert.equal(overlaps(a, { id: 'b', x: 150, y: 50, w: 200, h: 100 }), true);
  assert.equal(overlaps(a, { id: 'b', x: 200, y: 0, w: 200, h: 100 }), false, 'touching edges do not overlap');
  assert.deepEqual(fitInside({ id: 'x', x: 900, y: 0, w: 300, h: 50 }, 1000), { x: 700 });
  assert.deepEqual(fitInside({ id: 'x', x: 40, y: 0, w: 1200, h: 50 }, 1000), { x: 0, w: 1000 });
  assert.deepEqual(fitInside({ id: 'x', x: 10, y: 0, w: 100, h: 50 }, 1000), { x: 10 });
  const others = [a, { id: 'c', x: 0, y: 116, w: 200, h: 60 }];
  assert.deepEqual(findFreeSpot({ id: 'n', x: 20, y: 10, w: 100, h: 40 }, others), { x: 20, y: 192 }, 'moves below every box it would cover');
  assert.deepEqual(findFreeSpot({ id: 'n', x: 300, y: 10, w: 100, h: 40 }, others), { x: 300, y: 10 }, 'free spots are kept');
});
