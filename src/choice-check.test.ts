import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkChoiceSources, choiceCheckLine, repeatedValues } from './choice-check.ts';
import { createDesign, createNode } from './studio.ts';

const dropdown = (keyProperty: string) => ({ ...createNode('select'), text: 'Recipe', property: 'SelectedRecipe', options: { ...createNode('select').options, dataPageName: 'D_RecipeCaptureList', keyProperty, labelProperty: 'RecipeTitle' } });
// Shaped like the live D_RecipeCaptureList read on 26.1.1 (2026-12-04): RecipeTitle repeats, pyID does not.
const rows = [
  { pyID: 'RC-1', RecipeTitle: 'Roasted Mediterranean Vegetables' }, { pyID: 'RC-2', RecipeTitle: 'Roasted Mediterranean Vegetables' },
  { pyID: 'RC-3', RecipeTitle: 'Roasted Mediterranean Vegetables' }, { pyID: 'RC-4', RecipeTitle: 'Lemon ricotta pasta' },
  { pyID: 'RC-5', RecipeTitle: 'Lemon ricotta pasta' }, { pyID: 'RC-6', RecipeTitle: '' }, { pyID: 'RC-7', RecipeTitle: 'Bean soup' },
];

test('repeated values are counted, most frequent first; empty values apart', () => {
  assert.deepEqual(repeatedValues(rows, 'RecipeTitle'), { repeats: [{ value: 'Roasted Mediterranean Vegetables', count: 3 }, { value: 'Lemon ricotta pasta', count: 2 }], empty: 1 });
  assert.deepEqual(repeatedValues(rows, 'pyID'), { repeats: [], empty: 0 });
  assert.deepEqual(repeatedValues([{ Recipe: { pyGUID: 'a' } }, { Recipe: { pyGUID: 'a' } }], 'Recipe.pyGUID').repeats, [{ value: 'a', count: 2 }]);
});

test('Set up reads each choice list once and says whether its value field is unique, with what to do', async () => {
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [dropdown('RecipeTitle'), dropdown('pyID')] };
  const asked: string[][] = [];
  const [bad, good] = await checkChoiceSources(design, async (page, fields) => { asked.push([page, ...fields]); return rows; });
  assert.deepEqual(asked[0], ['D_RecipeCaptureList', 'RecipeTitle']);
  const badLine = choiceCheckLine(bad);
  assert.equal(badLine.status, 'todo');
  assert.match(badLine.detail, /value field RecipeTitle repeats in D_RecipeCaptureList \(2 values, e\.g\. "Roasted Mediterranean Vegetables" ×3/);
  assert.match(badLine.detail, /usually pyGUID or pyID/);
  assert.equal(choiceCheckLine(good).status, 'done');
  const [failed] = await checkChoiceSources({ ...design, root: { ...design.root, children: [dropdown('pyID')] } }, async () => { throw new Error('403 Forbidden'); });
  assert.deepEqual([choiceCheckLine(failed).status, /could not read/.test(choiceCheckLine(failed).detail)], ['skipped', true]);
});
