import assert from 'node:assert/strict';
import test from 'node:test';
import { answerFits, DOCK_TABS, holdAnswer, parseEditorLayout } from './editor-layout.ts';

test('the new layout is the default; Classic only for someone who chose it', () => {
  assert.equal(parseEditorLayout(null), 'new');
  assert.equal(parseEditorLayout('classic'), 'classic');
  assert.equal(parseEditorLayout('something else'), 'new');
  assert.equal(parseEditorLayout('new'), 'new');
});

test('the dock holds checks, activity and the API workbench', () => {
  assert.deepEqual(DOCK_TABS.map(([id]) => id), ['checks', 'activity', 'api']);
});

test('an AI answer never replaces edits made while it was working', () => {
  const before = { id: 'a', design: { v: 1 } };
  const same = { ...before, away: false };
  const edited = { id: 'a', design: { v: 2 }, away: false };
  const other = { id: 'b', design: before.design, away: false };
  for (const mode of ['new', 'add', 'edit'] as const) assert.equal(holdAnswer(mode, before, same), '');
  assert.match(holdAnswer('edit', before, edited), /your version was kept/);
  assert.equal(answerFits('edit', before, edited), false);
  // A section is added to the design as it is now, so edits made meanwhile are kept anyway.
  assert.equal(holdAnswer('add', before, edited), '');
  for (const mode of ['add', 'edit'] as const) {
    assert.match(holdAnswer(mode, before, other), /Another design was opened/);
    assert.equal(answerFits(mode, before, other), false);
  }
  // A new design never takes the place of one the person went on working in.
  assert.match(holdAnswer('new', before, edited), /stays open/);
  assert.match(holdAnswer('new', before, other), /stays open/);
});

test('an AI answer waits while a window, Preview or the case type page is open', () => {
  const before = { id: 'a', design: {} };
  for (const mode of ['new', 'add', 'edit'] as const) {
    assert.match(holdAnswer(mode, before, { ...before, away: true }), /ready/);
    assert.equal(answerFits(mode, before, before), true);
  }
});
