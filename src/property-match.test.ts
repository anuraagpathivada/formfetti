import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNode } from './studio.ts';
import { catalogMatch, propertyMatchText } from './property-match.ts';

const props = [{ id: 'MealCategory', label: 'Meal category' }, { id: 'CuisineType', label: 'Cuisine type' }];
const field = (text: string, property = '') => ({ ...createNode('input'), text, property });

test('a field named like a Pega property binds to it from its label', () => {
  assert.equal(catalogMatch(props, field('Meal category'))?.id, 'MealCategory');
  assert.match(propertyMatchText(props, field('Meal category')), /Matches Pega's \.MealCategory from the label/);
  assert.match(propertyMatchText(props, field('Anything', 'CuisineType')), /✓ Pega property \.CuisineType \(Cuisine type\)/);
});

test('an unknown name says it is new; a different case points at Pega\'s spelling', () => {
  assert.match(propertyMatchText(props, field('Spice level')), /New property \.SpiceLevel/);
  assert.match(propertyMatchText(props, field('x', 'mealcategory')), /Pega calls it \.MealCategory/);
});

test('a label that matches a Pega picklist property brings Pega\'s choices while the sample ones are still there', async () => {
  const { choicesFromLabel } = await import('./property-match.ts');
  const { createNode } = await import('./studio.ts');
  const props = [{ id: 'MealCategory', label: 'Meal category', options: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] }];
  const toggle = { ...createNode('togglegroup'), property: '' };
  assert.deepEqual(choicesFromLabel(props, toggle, 'Meal category'), { detail: 'Breakfast\nLunch\nDinner\nSnack' });
  assert.deepEqual(choicesFromLabel(props, { ...toggle, detail: 'Mine\nYours' }, 'Meal category'), {}, 'own choices are kept');
  assert.deepEqual(choicesFromLabel(props, { ...toggle, property: 'Other' }, 'Meal category'), {}, 'an explicit property wins');
  assert.deepEqual(choicesFromLabel(props, toggle, 'Something else'), {});
});

test('a property inside a known page is not called new: Pega does not list every property inside pages', () => {
  const known = [{ id: 'CookingDetails.CookingTime', label: 'Cooking time', type: 'Integer', caseTypes: [], options: [], description: '', system: false }];
  const node = { ...createNode('input'), text: 'Main ingredient', property: 'CookingDetails.MainIngredient.IngredientName' };
  assert.match(propertyMatchText(known, node), /^Inside the page \.CookingDetails: .* cannot confirm/);
  assert.match(propertyMatchText(known, { ...node, property: 'Other.Thing' }), /^New property \.Other\.Thing/);
});
