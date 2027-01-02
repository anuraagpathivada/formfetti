import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROBE_FAIL_MS, appRootOf, isPegaServer, pegaShaped } from './pega-probe.ts';
import type { PinnedAnswer } from './pinned-request.ts';

const answer = (status: number, type: string, body: string): PinnedAnswer => ({ status, headers: { get: name => (name === 'content-type' ? type : null) }, body: Buffer.from(body) });
// What Pega 26.1.1 answered live (2026-12-05) to GET /prweb/api/application/v2/casetypes without credentials.
const PEGA = answer(401, 'application/json;charset=UTF-8', '{"errors":[{"ID":"invalid_authorization_header","message":"Invalid Authentication Data."}]}');

test('review F9: the app path of a relayed Pega path', () => {
  assert.equal(appRootOf('/prweb/api/application/v2/casetypes'), '/prweb');
  assert.equal(appRootOf('/prweb/app/diy-recipe-tracker/api/application/v2/cases'), '/prweb');
  assert.equal(appRootOf('/prweb/PRRestService/oauth2/v1/token'), '/prweb');
  assert.equal(appRootOf('/somewhere/else'), null);
});

test('review F9: only Pega\'s unauthenticated answer counts as Pega', () => {
  assert.ok(pegaShaped(PEGA.status, 'application/json;charset=UTF-8', PEGA.body.toString()));
  assert.ok(pegaShaped(403, 'application/json', '{"errors":[{"message":"Forbidden"}]}'));
  assert.ok(!pegaShaped(200, 'application/json', '{"errors":[{"ID":"x"}]}'), 'a 200 is not Pega\'s refusal');
  assert.ok(!pegaShaped(401, 'text/html', '<html>401</html>'), 'an HTML page is not');
  assert.ok(!pegaShaped(401, 'application/json', '{"error":"unauthorized"}'), 'another API\'s shape is not');
  assert.ok(!pegaShaped(401, 'application/json', '{"errors":[]}'), 'an empty list is not');
  assert.ok(!pegaShaped(401, 'application/json', 'not json'));
});

test('review F9: the relay asks once per host and app path, keeps a pass and retries a fail after a minute', async () => {
  let clock = 1_000_000, calls = 0, next: PinnedAnswer | Error = PEGA;
  const asked: string[] = [];
  const request = async (url: string) => { calls++; asked.push(url); if (next instanceof Error) throw next; return next; };
  assert.equal(await isPegaServer('https://pega.example.net', '/prweb', request, () => clock), true);
  assert.deepEqual(asked, ['https://pega.example.net/prweb/api/application/v2/casetypes']);
  assert.equal(await isPegaServer('https://pega.example.net', '/prweb', request, () => clock), true);
  assert.equal(calls, 1, 'a pass is kept');
  next = answer(200, 'text/html', '<html>hello</html>');
  assert.equal(await isPegaServer('https://site.example.org', '/prweb', request, () => clock), false);
  assert.equal(await isPegaServer('https://site.example.org', '/prweb', request, () => clock), false);
  assert.equal(calls, 2, 'a fail is kept for a while');
  clock += PROBE_FAIL_MS + 1;
  next = PEGA;
  assert.equal(await isPegaServer('https://site.example.org', '/prweb', request, () => clock), true, 'then asked again');
  next = new Error('unreachable');
  assert.equal(await isPegaServer('https://down.example.org', '/prweb', request, () => clock), false, 'an unreachable host is not relayed to');
  assert.equal(await isPegaServer('https://pega.example.net', '/../x', request, () => clock), false, 'no path tricks in the app path');
});

test('review F9: every relay checks the host before forwarding', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['pega-function.ts', 'runner-function.ts', 'publish-function.ts']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.match(source, /await isPegaServer\(target\.origin, /, file);
    assert.ok(source.indexOf('isPegaServer(target.origin') < source.lastIndexOf('pinnedRequest('), `${file}: before forwarding`);
  }
});
