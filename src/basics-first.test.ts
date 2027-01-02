import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstThree } from './basics-first.ts';
import type { Kind } from './studio.ts';

const tones = new Set<Kind>(['text', 'alert', 'button']);
const ids = (kind: Kind) => firstThree({ kind }, tones).map(item => `${item.id}:${item.label}`);

test('fields lead with Field label, Saves to and Required', () => {
  for (const kind of ['input', 'select', 'date'] as Kind[]) assert.deepEqual(ids(kind), ['text:Field label', 'saves:Saves to', 'required:Required']);
});
test('layouts lead with their name and spacing; content with its words', () => {
  assert.deepEqual(ids('conversation'), ['text:Opening message', 'detail:Assistant name', 'name:Name']);
  assert.deepEqual(ids('card'), ['name:Name', 'gap:Gap', 'padding:Padding']);
  assert.deepEqual(ids('alert'), ['text:Title', 'detail:Message', 'tone:Semantic tone']);
  assert.deepEqual(ids('heading'), ['text:Content', 'level:Level', 'name:Name']);
  assert.ok(ids('datatable').includes('text:Table title'));
  for (const kind of ['divider', 'spacer'] as Kind[]) assert.ok(firstThree({ kind }, tones).length >= 1);
});
