import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNode } from './studio.ts';
import { inspectorChips } from './inspector-chips.ts';

const brief = (chips: ReturnType<typeof inspectorChips>) => chips.map(chip => [chip.id, chip.label, chip.tab, chip.state]);

test('a field says where it saves, whether it is required and when it is shown; each chip opens its tab', () => {
  const field = { ...createNode('select'), property: 'DifficultyLevel', required: true };
  assert.deepEqual(brief(inspectorChips(field, true)), [
    ['saves', '.DifficultyLevel', 'properties', 'set'],
    ['required', 'Required', 'properties', 'set'],
    ['shown', 'Always shown', 'interaction', 'none'],
  ]);
  const loose = { ...createNode('input'), property: '' };
  assert.deepEqual(brief(inspectorChips(loose, false)).slice(0, 2), [['saves', 'Not saved', 'properties', 'none'], ['required', 'Optional', 'properties', 'none']]);
});

test('rules show as conditions or Pega When rules, read-only only when set; non-fields only say when they are shown', () => {
  const field = { ...createNode('input'), property: 'Notes', rules: {
    visible: { match: 'all' as const, when: [{ property: 'DifficultyLevel', op: 'is' as const, value: 'Advanced' }] },
    pega: { required: '@W StudioQAIsAdvanced', readOnly: '@W IsLocked' },
  } };
  const chips = inspectorChips(field, true);
  assert.deepEqual(brief(chips).slice(1), [
    ['required', 'Required: StudioQAIsAdvanced', 'interaction', 'set'],
    ['shown', 'Shown when…', 'interaction', 'set'],
    ['readonly', 'Read-only: IsLocked', 'interaction', 'set'],
  ]);
  assert.match(chips.find(chip => chip.id === 'shown')!.title, /^Shown when DifficultyLevel .+ Advanced$/);
  assert.deepEqual(brief(inspectorChips(createNode('heading'), true)), [['shown', 'Always shown', 'interaction', 'none']]);
});
