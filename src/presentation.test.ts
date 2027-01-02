import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hidePersonal, hidePersonalText, shownServer } from './presentation.ts';

test('presentation mode hides who changed Pega data and any email address, and keeps the rest', () => {
  const row = { RecipeName: 'Rustic Tuscan Bean Soup', pxUpdateOpName: 'Jane Doe', pxUpdateOperator: 'jane@corp.com', pxCreateOperator: 'JaneD', pyOwner: 'x', Notes: 'mail me at jane@corp.com', RecipeRating: 5, nested: [{ pxCreateOpName: 'A B' }] };
  assert.deepEqual(hidePersonal(row), { RecipeName: 'Rustic Tuscan Bean Soup', pxUpdateOpName: '•••', pxUpdateOperator: '•••', pxCreateOperator: '•••', pyOwner: '•••', Notes: 'mail me at •••', RecipeRating: 5, nested: [{ pxCreateOpName: '•••' }] });
  assert.equal(hidePersonalText('From: jane@corp.com'), 'From: •••');
  assert.equal(shownServer('https://pega.corp.com', true), 'your Pega server');
  assert.equal(shownServer('https://pega.corp.com', false), 'https://pega.corp.com');
});
