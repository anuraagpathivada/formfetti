import assert from 'node:assert/strict';
import test from 'node:test';
import { HISTORY_LIMIT, mergesWith, pushHistory, redoHistory, undoHistory } from './history.ts';

test('undo history: push, undo, redo, and a new edit clears the redo steps', () => {
  let history = { past: [] as number[], present: 0, future: [] as number[] };
  history = pushHistory(history, 1, false);
  history = pushHistory(history, 2, false);
  assert.deepEqual(history, { past: [0, 1], present: 2, future: [] });
  history = undoHistory(history);
  assert.deepEqual(history, { past: [0], present: 1, future: [2] });
  history = redoHistory(history);
  assert.deepEqual(history, { past: [0, 1], present: 2, future: [] });
  history = undoHistory(undoHistory(history));
  assert.deepEqual(history, { past: [], present: 0, future: [1, 2] });
  assert.equal(undoHistory(history), history, 'nothing to undo: unchanged');
  history = pushHistory(history, 5, false);
  assert.deepEqual(history, { past: [0], present: 5, future: [] });
  assert.equal(redoHistory(history), history, 'nothing to redo: unchanged');
});

test('undo history: a merged edit replaces the present; at most HISTORY_LIMIT steps are kept', () => {
  const merged = pushHistory({ past: [0], present: 1, future: [9] }, 2, true);
  assert.deepEqual(merged, { past: [0], present: 2, future: [] });
  assert.deepEqual(pushHistory({ past: [], present: 0, future: [] }, 1, true), { past: [0], present: 1, future: [] }, 'nothing to merge into yet');
  let history = { past: [] as number[], present: 0, future: [] as number[] };
  for (let step = 1; step <= HISTORY_LIMIT + 20; step++) history = pushHistory(history, step, false);
  assert.equal(history.past.length, HISTORY_LIMIT);
  assert.equal(history.past.at(-1), HISTORY_LIMIT + 19);
});

test('edits merge only with the same key within a second', () => {
  assert.equal(mergesWith({ key: 'a', at: 1000 }, 'a', 1999), true);
  assert.equal(mergesWith({ key: 'a', at: 1000 }, 'a', 2000), false);
  assert.equal(mergesWith({ key: 'a', at: 1000 }, 'b', 1500), false);
  assert.equal(mergesWith({ key: 'a', at: 1000 }, undefined, 1500), false);
  assert.equal(mergesWith(null, 'a', 1500), false);
});
