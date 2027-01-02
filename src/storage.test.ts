import assert from 'node:assert/strict';
import test from 'node:test';
import { readStored, readStoredJson, removeStored, writeStored, writeStoredJson } from './storage.ts';

function memory(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: key => items.get(key) ?? null,
    key: index => [...items.keys()][index] ?? null,
    removeItem: key => { items.delete(key); },
    setItem: (key, value) => { items.set(key, String(value)); },
  };
}
const blocked = (): Storage => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
const full = (): Storage => ({ ...memory(), setItem: () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); } });

test('storage helpers read and write text and JSON', () => {
  const store = memory();
  const at = () => store;
  assert.equal(readStored('a', at), null);
  assert.equal(writeStored('a', 'one', at), true);
  assert.equal(readStored('a', at), 'one');
  assert.deepEqual(readStoredJson('b', { fallback: true }, at), { fallback: true });
  assert.equal(writeStoredJson('b', { size: 2 }, at), true);
  assert.deepEqual(readStoredJson('b', {}, at), { size: 2 });
  assert.equal(removeStored('a', at), true);
  assert.equal(readStored('a', at), null);
});

test('storage helpers never throw: blocked or full storage gives the fallback or false', () => {
  assert.equal(readStored('a', blocked), null);
  assert.deepEqual(readStoredJson('a', [1], blocked), [1]);
  assert.equal(writeStored('a', 'x', blocked), false);
  assert.equal(writeStoredJson('a', {}, blocked), false);
  assert.equal(removeStored('a', blocked), false);
  assert.equal(writeStored('a', 'x', full), false);
  assert.equal(writeStoredJson('a', { big: true }, full), false);
});

test('a stored value that is not JSON (or empty) reads as the fallback', () => {
  const store = memory();
  store.setItem('bad', '{not json');
  store.setItem('empty', '');
  assert.deepEqual(readStoredJson('bad', { ok: false }, () => store), { ok: false });
  assert.deepEqual(readStoredJson('empty', 'none', () => store), 'none');
});
