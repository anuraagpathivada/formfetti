import assert from 'node:assert/strict';
import test from 'node:test';
import { needsPega } from './pega-parts.ts';

test('Pega\'s components wait for a Pega connection online only', () => {
  assert.equal(needsPega(true, 0), true);
  assert.equal(needsPega(true, 1), false);
  assert.equal(needsPega(false, 0), false);
});
