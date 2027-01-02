import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDesigns, groupReleases, pageOf, parsePins, recentDesigns, togglePin } from './my-work.ts';
import type { DesignQuery } from './my-work.ts';
import type { PublishRecord } from './publish-kinds.ts';

const designs = Array.from({ length: 60 }, (_, index) => ({ id: `d${index}`, name: `Screen ${index}`, updatedAt: index, components: 1 }));

test('the side panel shows the pinned designs and five recent others, never more', () => {
  const { pinned, recent } = recentDesigns(designs, ['d3', 'gone', 'd59']);
  assert.deepEqual(pinned.map(item => item.id), ['d59', 'd3']);
  assert.deepEqual(recent.map(item => item.id), ['d58', 'd57', 'd56', 'd55', 'd54']);
  assert.equal(recentDesigns(designs, designs.map(item => item.id)).pinned.length, 5);
});

test('pins survive bad storage and toggle', () => {
  assert.deepEqual(parsePins('{'), []);
  assert.deepEqual(parsePins('["a","a",3]'), ['a']);
  assert.deepEqual(togglePin(['a'], 'b'), ['b', 'a']);
  assert.deepEqual(togglePin(['b', 'a'], 'b'), ['a']);
});

test('designs are found by name or place, project and filter, in either order', () => {
  const about = { place: (id: string) => id === 'd7' ? 'Motor Claim › Report incident' : '', project: (id: string) => id === 'd8' ? 'app' : 'mine', pins: ['d9'] };
  const find = (query: Partial<DesignQuery>) => findDesigns(designs, { text: '', project: 'all', show: 'all', sort: 'changed', ...query }, about).map(item => item.id);
  assert.equal(find({}).length, 60);
  assert.equal(find({})[0], 'd59');
  assert.deepEqual(find({ text: 'incident motor' }), ['d7']);
  assert.deepEqual(find({ show: 'case' }), ['d7']);
  assert.equal(find({ show: 'free' }).length, 59);
  assert.deepEqual(find({ show: 'pinned' }), ['d9']);
  assert.deepEqual(find({ project: 'app' }), ['d8']);
  assert.deepEqual(find({ sort: 'name' }).slice(0, 3), ['d0', 'd1', 'd2']);
});

test('a page past the end becomes the last page', () => {
  assert.deepEqual({ ...pageOf(designs, 0), items: 0 }, { items: 0, page: 0, pages: 3, from: 1, to: 25, total: 60 });
  assert.equal(pageOf(designs, 9).from, 51);
  assert.deepEqual(pageOf([], 4), { items: [], page: 0, pages: 1, from: 0, to: 0, total: 0 });
});

test('releases of one component are one row; another ruleset, kind or design stays apart', () => {
  const record = (at: number, ruleset = 'A', kind = 'form', designId = 'd') => ({ at, ruleset, kind, designId }) as PublishRecord;
  const records = { Org_Forms_Loan: record(1), Org_Forms_LoanV2: record(9), Org_Forms_LoanV10: record(5), Org_Forms_LoanV3: record(4, 'B'), Org_Forms_Quote: record(7), Org_Forms_QuoteV2: record(2, 'A', 'widget'), Org_Forms_QuoteV3: record(1, 'A', 'form', 'other') };
  const groups = groupReleases(Object.keys(records), records);
  assert.deepEqual(groups.map(group => group.keys), [['Org_Forms_LoanV10', 'Org_Forms_LoanV2', 'Org_Forms_Loan'], ['Org_Forms_Quote'], ['Org_Forms_LoanV3'], ['Org_Forms_QuoteV2'], ['Org_Forms_QuoteV3']]);
  assert.equal(groups.flatMap(group => group.keys).length, 7);
});
