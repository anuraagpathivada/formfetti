import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeAll } from './redesign-change.ts';
import { createFlow } from './flow.ts';
import type { CaseFlow } from './flow.ts';
import { createDesign } from './studio.ts';

const flows = () => ['Claim', 'Complaint', 'Inspection'].map(name => createFlow(name));
function store(room = 99) {
  const kept = new Set<string>(); let count = 0;
  return { kept, designs: { create: () => { if (count >= room) throw new Error('Storage is full.'); const id = `d${count++}`; kept.add(id); return id; }, remove: (id: string) => { kept.delete(id); } } };
}
const two = (flow: CaseFlow, keep: (design: ReturnType<typeof createDesign>) => string): CaseFlow => ({ ...flow, pages: { home: keep(createDesign('blank')), shell: keep(createDesign('blank')) } });

test('a case type is changed whole or not at all, and no design is left alone', () => {
  const list = flows(), { kept, designs } = store(3); let saved: CaseFlow[] = [];
  const result = changeAll(list, two, designs, changed => { saved = changed; });
  assert.deepEqual([...result.saved], [list[0].id]); assert.equal(saved.length, 1);
  assert.deepEqual([...kept], ['d0', 'd1']);
  assert.deepEqual(result.problems, ['Complaint was not changed: Storage is full. Not tried: Inspection.']);
});

test('when saving fails nothing stays, and an unchanged case type is not reported', () => {
  const list = flows(), { kept, designs } = store();
  const failed = changeAll(list, two, designs, () => { throw new Error('Storage is full.'); });
  assert.equal(failed.saved.size, 0); assert.equal(kept.size, 0); assert.match(failed.problems[0], /Nothing was changed/);
  const none = changeAll(list, (flow, keep) => { keep(createDesign('blank')); return flow; }, designs, () => assert.fail('nothing to save'));
  assert.deepEqual([none.saved.size, none.problems.length, kept.size], [0, 0, 0]);
});
