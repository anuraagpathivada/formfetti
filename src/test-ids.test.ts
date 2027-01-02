import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode } from './studio.ts';
import { testIdType } from './field-types.ts';
import { duplicateTestIds, locatorRows, playwrightLocators } from './test-ids.ts';

const node = (kind: Parameters<typeof createNode>[0], extra: Record<string, unknown> = {}) => ({ ...createNode(kind), ...extra });

test("control types follow Pega's names (skill table + live 26.1.1 RC-22001)", () => {
  assert.equal(testIdType(node('input')), 'input');
  assert.equal(testIdType(node('input', { options: { type: 'number' } })), 'number-input');
  assert.equal(testIdType(node('input', { options: { type: 'percentage' } })), 'number-input');
  assert.equal(testIdType(node('input', { options: { type: 'currency' } })), 'currency-input');
  assert.equal(testIdType(node('input', { options: { type: 'phone' } })), 'phone-input');
  assert.equal(testIdType(node('input', { options: { type: 'email' } })), 'input');
  assert.equal(testIdType(node('textarea')), 'text-area');
  assert.equal(testIdType(node('select')), 'select');
  assert.equal(testIdType(node('checkbox')), 'checkbox');
  assert.equal(testIdType(node('date')), 'date-input');
  assert.equal(testIdType(node('slider')), 'slider');
  assert.equal(testIdType(node('radio')), 'input');
});

test('drawn fields: the property is the Test ID; Pega fields: the label, with fallbacks for date and checkbox', () => {
  const design = createDesign('blank');
  design.root.children = [
    node('input', { text: 'Recipe title', property: 'RecipeTitle' }),
    node('textarea', { text: 'Summary', property: 'Summary' }),
    node('date', { text: 'Cooked on', property: 'CookedOn' }),
    node('checkbox', { text: 'Vegan', property: 'IsVegan' }),
    node('radio', { text: 'Diet', property: 'Diet' }),
  ];
  const drawn = locatorRows(design, 'editable');
  assert.deepEqual(drawn.map(row => row.testId), ['RecipeTitle:input:control', 'Summary:text-area:control', 'CookedOn:date-input:control', 'IsVegan:checkbox:control', 'Diet:input:control']);
  const pega = locatorRows(design, 'pega');
  assert.equal(pega[0].locator, "page.getByTestId('Recipe title:input:control')");
  assert.equal(pega[1].testId, 'Summary:text-area:control');
  assert.equal(pega[2].testId, '');
  assert.match(pega[2].locator, /getByTestId\(':date-input:'\)\.filter\(\{ hasText: 'Cooked on' \}\)/);
  assert.match(pega[2].note ?? '', /no label/);
  assert.match(pega[3].locator, /':checkbox:'/);
  assert.equal(pega[4].locator, `page.locator('fieldset[data-testid="Diet"]')`);
});

test('duplicates are found and named in the file; quotes are escaped', () => {
  const design = createDesign('blank');
  design.name = 'QA "ids"';
  design.root.children = [node('input', { text: "Cook's name", property: 'Name' }), node('input', { text: "Cook's name", property: 'Name' })];
  assert.deepEqual(duplicateTestIds(locatorRows(design, 'pega')), ["Cook's name:input:control"]);
  const file = playwrightLocators(design, 'pega');
  assert.match(file, /getByTestId\('Cook\\'s name:input:control'\)/);
  assert.match(file, /cookSName: \(page: Page\)/);
  assert.match(file, /cookSName2: \(page: Page\)/);
  assert.match(file, /Two or more fields share the test ID/);
  assert.match(file, /assignment-action-buttons:submit/);
});

test('Checks warn about two fields with the same label (same Pega test ID)', async () => {
  const { checkDesign } = await import('./guidelines.ts');
  const design = createDesign('blank');
  design.root.children = [node('input', { text: 'Name', property: 'FirstName' }), node('input', { text: 'name ', property: 'LastName' }), node('input', { text: 'Other', property: 'Other' })];
  const issues = checkDesign(design).filter(issue => issue.rule === 'test-id-unique');
  assert.equal(issues.length, 1);
  assert.equal(issues[0].nodeId, design.root.children[1].id);
});
