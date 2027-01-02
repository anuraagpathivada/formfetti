import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_KEY_HEADER, aiKeyHeaders, forgetAiKeys, keepAiKey } from './ai-key-browser.ts';
import { snapshotEntries } from './backup.ts';

function memory() {
  const map = new Map<string, string>();
  return { get length() { return map.size; }, key: (index: number) => [...map.keys()][index] ?? null, getItem: (name: string) => map.get(name) ?? null, setItem: (name: string, value: string) => { map.set(name, value); }, removeItem: (name: string) => { map.delete(name); } };
}
test('the AI key stays with its account, leaves at sign-out and never enters a backup', () => {
  const storage = memory();
  storage.setItem('constellation-studio.ai', '{}');
  keepAiKey('ana', 'sk-ant-made-up', storage);
  assert.deepEqual(aiKeyHeaders('ana', storage), { [AI_KEY_HEADER]: 'sk-ant-made-up' });
  assert.deepEqual(aiKeyHeaders('bo', storage), {});
  assert.deepEqual(aiKeyHeaders(undefined, storage), {});
  assert.ok(!JSON.stringify(snapshotEntries(storage)).includes('sk-ant'));
  forgetAiKeys(storage);
  assert.deepEqual(aiKeyHeaders('ana', storage), {});
  assert.equal(storage.getItem('constellation-studio.ai'), '{}', 'settings stay');
});
