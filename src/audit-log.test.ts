import assert from 'node:assert/strict';
import test from 'node:test';
import { actionText, auditCsv, detailText } from './audit-log.ts';

test('audit entries read in plain words', () => {
  assert.equal(actionText('pega.published'), 'published to Pega');
  assert.equal(actionText('something.new'), 'something.new');
  assert.equal(detailText({ action: 'member.role_changed', details: { from: 'developer', to: 'owner' } }), 'developer → owner');
  assert.equal(detailText({ action: 'pega.published', details: { ruleset: 'CustomConstellation', version: '01-01-01', patch: '26.1.1', ok: false, status: 500 } }), 'CustomConstellation 01-01-01, Infinity 26.1.1, failed (500)');
});

test('CSV export quotes, keeps details as JSON and defuses spreadsheet formulas', () => {
  const csv = auditCsv([{ id: 1, at: '2026-11-21T10:00:00Z', actor_email: 'ada@example.com', action: 'item.renamed', target_type: 'design', target_id: 'x', target_name: '=HYPERLINK("bad")', details: { from: 'Old, name' } }]);
  const [head, row] = csv.trim().split('\r\n');
  assert.equal(head, 'when,who,action,what,type,id,details');
  assert.match(row, /"'=HYPERLINK\(""bad""\)"/);
  assert.match(row, /"\{""from"":""Old, name""\}"/);
});
