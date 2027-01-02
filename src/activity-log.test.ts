import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY_MAX, activityEntries, activityText, clearActivity, cleanActivity, logActivity, pathOnly, subscribeActivity, tracked } from './activity-log.ts';
import { authoringLogStatus, authoringSubject, checkedWrite, loggedAuthoring } from './pega-setup.ts';

test('the activity log keeps no tokens, keys, secrets or addresses, and at most ACTIVITY_MAX entries', () => {
  clearActivity();
  const text = cleanActivity('Bearer abc.def access_token=xyz client_secret: "s3cr3t" sk-ant-api03-zzz at https://pega.example.com/prweb eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig');
  for (const secret of ['abc.def', 'xyz', 's3cr3t', 'sk-ant', 'pega.example.com', 'eyJhbGci']) assert.ok(!text.includes(secret), `${secret} in ${text}`);
  assert.equal(cleanActivity('GET casetypes/MyOrg-DIYRecipe-Work-RecipeCapture/actions/Create'), 'GET casetypes/MyOrg-DIYRecipe-Work-RecipeCapture/actions/Create');
  assert.equal(cleanActivity('code a8F3k29dk3LQ0p1Zx7Yw4Rt5Uv6Bn8Mm9Cc0Dd1Ee2'), 'code <hidden>');
  let calls = 0;
  const stop = subscribeActivity(() => { calls += 1; });
  for (let index = 0; index < ACTIVITY_MAX + 5; index += 1) logActivity({ area: 'pega', status: 'ok', title: `GET cases/${index}` });
  stop();
  assert.equal(activityEntries().length, ACTIVITY_MAX);
  assert.equal(activityEntries().at(-1)!.title, `GET cases/${ACTIVITY_MAX + 4}`);
  assert.equal(calls, ACTIVITY_MAX + 5);
  assert.equal(pathOnly('/cases?search=Alice'), 'cases');
  assert.match(activityText(activityEntries().slice(-1)), new RegExp(`OK\\s+\\[Pega API\\] GET cases/${ACTIVITY_MAX + 4}`));
});

test('tracked calls log their outcome and pass results and errors through; Set up calls name their rule', async () => {
  clearActivity();
  assert.equal(await tracked('ai', 'AI generate', async () => 42, () => ({ detail: 'model: 10 in / 5 out tokens' })), 42);
  await assert.rejects(tracked('publish', 'Publish X', async () => { throw new Error('Pega refused it'); }), /Pega refused it/);
  const [ok, failed] = activityEntries();
  assert.deepEqual([ok.status, ok.detail, failed.status, failed.detail], ['ok', 'model: 10 in / 5 out tokens', 'error', 'Pega refused it']);
  assert.equal(authoringSubject({ key: 'RULE-UI-VIEW MYORG-WORK APPROVERECIPE #20261113T101843.715 GMT' }), 'RULE-UI-VIEW MYORG-WORK APPROVERECIPE');
  assert.equal(authoringSubject({ ruleType: 'Rule-Obj-When', name: 'IsAdvanced' }), 'Rule-Obj-When IsAdvanced');
  const call = loggedAuthoring(async name => name === 'update-rule' ? 'status: updated\nwarnings[1]:\n  - unused field' : 'error handling notes: not found means… '.repeat(2));
  await call('update-rule', { key: 'RULE-UI-VIEW A B #1' });
  await call('get-rule', { key: 'RULE-UI-VIEW A B #1' });
  const [update, read] = activityEntries().slice(-2);
  assert.equal(read.status, 'ok');
  assert.deepEqual([update.area, update.status, update.title], ['setup', 'warning', 'update-rule RULE-UI-VIEW A B']);
  assert.match(update.detail!, /unused field/);
  assert.equal(read.detail, '78 characters back');
});

test('review A10: the log status comes from the tool answer\'s structure, not from words in its text', () => {
  // A write whose text mentions "refused" or "error" but lists no warnings is fine; one with validationWarnings is not.
  assert.equal(authoringLogStatus('update-rule', 'status: updated\npyDescription: "Refused requests are shown in an error banner"'), 'ok');
  assert.equal(authoringLogStatus('create-rule', 'status: created\nwarnings[0]:'), 'ok');
  assert.equal(authoringLogStatus('create-rule', 'status: created\nvalidationWarnings[1]:\n  - Property not found'), 'warning');
  assert.equal(authoringLogStatus('run-pegaunits', 'summary:\n  passed: 3\n  failed: 0'), 'ok');
  assert.equal(authoringLogStatus('run-pegaunits', 'summary:\n  passed: 2\n  failed: 1'), 'warning');
  assert.equal(authoringLogStatus('run-pegaunits', 'no summary'), 'warning', 'an unreadable test result is never ok');
  assert.equal(authoringLogStatus('get-rule', 'warnings: these words are rule content'), 'ok');
  assert.equal(authoringLogStatus('run-data-page', 'status: failed in the description text'), 'ok');
});

test('review A10: checkedWrite logs the write\'s outcome from checkOutcome', async () => {
  clearActivity();
  // Nothing comes back (the rule is not found again): the check fails, and the log says so.
  await checkedWrite(async () => '', 'update-rule', {}, { ruleType: 'Rule-Obj-Property', className: 'C', name: 'Servings', sent: { pyLabel: 'Servings' }, branch: 'B' });
  const last = activityEntries().at(-1)!;
  assert.equal(last.area, 'setup');
  assert.equal(last.status, 'error');
  assert.equal(last.title, 'checked update-rule Servings');
  assert.match(last.detail!, /not found again with list-rules/);
});
