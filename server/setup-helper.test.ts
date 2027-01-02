import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { authorised, expireIdle, helperHandler, hostOk, newCode, pair, TOKEN_IDLE_MS } from './setup-helper.ts';
import type { HelperState } from './setup-helper.ts';

const studio = 'https://formfetti.vercel.app';
const fresh = (port = 5199): HelperState => ({ studio, port, code: 'ABCD-EFGH', token: '', attempts: 0 });

test('pairing codes are short, readable and random', () => {
  const codes = new Set(Array.from({ length: 50 }, newCode));
  assert.ok(codes.size > 45);
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
});

test('the code pairs once; wrong codes count and five stop pairing', () => {
  const state = fresh();
  assert.ok(pair(state, 'wrong').error);
  const ok = pair(state, 'abcd efgh');
  assert.match(ok.token ?? '', /^[0-9a-f]{64}$/, 'case and separators do not matter');
  assert.equal(state.code, '', 'the code is used up');
  assert.match(pair(state, 'ABCD-EFGH').error ?? '', /already paired/);
  const locked = fresh();
  for (let i = 0; i < 5; i++) pair(locked, 'nope');
  assert.match(pair(locked, 'ABCD-EFGH').error ?? '', /Too many wrong codes/);
  assert.equal(locked.token, '');
});

test('only the studio, on the loopback address, with the paired token may call', () => {
  const state = fresh();
  const token = pair(state, 'ABCD-EFGH').token!;
  const headers = { host: '127.0.0.1:5199', origin: studio, 'x-helper-token': token };
  assert.equal(authorised(state, { headers }), true);
  assert.equal(authorised(state, { headers: { ...headers, host: 'evil.example:5199' } }), false, 'DNS rebinding');
  assert.equal(authorised(state, { headers: { ...headers, origin: 'https://evil.example' } }), false);
  assert.equal(authorised(state, { headers: { ...headers, 'x-helper-token': 'x'.repeat(64) } }), false);
  assert.equal(authorised(fresh(), { headers: { ...headers, 'x-helper-token': '' } }), false, 'unpaired');
  assert.equal(hostOk('localhost:5199', 5199), true);
  assert.equal(hostOk('127.0.0.1:5200', 5199), false);
});

test('a paired token lapses after 12 hours without use; then a new code pairs again', () => {
  const state = fresh();
  const token = pair(state, 'ABCD-EFGH', 0).token!;
  const headers = { host: '127.0.0.1:5199', origin: studio, 'x-helper-token': token };
  assert.equal(authorised(state, { headers }, TOKEN_IDLE_MS - 1), true, 'used: the idle clock restarts');
  assert.equal(authorised(state, { headers }, 2 * TOKEN_IDLE_MS - 2), true);
  assert.equal(authorised(state, { headers }, 3 * TOKEN_IDLE_MS), false, 'idle too long');
  assert.equal(state.token, '');
  assert.match(state.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/, 'pairing again with a new code');
  assert.equal(expireIdle(state, 4 * TOKEN_IDLE_MS), false, 'nothing to lapse');
  assert.match(pair(state, state.code, 4 * TOKEN_IDLE_MS).token ?? '', /^[0-9a-f]{64}$/);
});

test('the server refuses other sites, answers the studio\'s preflight and keeps Pega\'s tool behind the token', async () => {
  const server = createServer((req, res) => handler(req, res));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const state = { ...fresh(port) };
  const handler = helperHandler(state, '/tmp/never-used');
  const base = `http://127.0.0.1:${port}`;
  try {
    assert.equal((await fetch(`${base}/hello`, { headers: { origin: 'https://evil.example' } })).status, 403);
    const preflight = await fetch(`${base}/call`, { method: 'OPTIONS', headers: { origin: studio, 'access-control-request-private-network': 'true' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), studio);
    assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true');
    const hello = await (await fetch(`${base}/hello`, { headers: { origin: studio } })).json();
    assert.deepEqual(hello, { helper: 'constellation-studio-setup', version: 1, paired: false, pairing: true });
    const before = await fetch(`${base}/call`, { method: 'POST', headers: { origin: studio, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'get-application' }) });
    assert.equal(before.status, 403, 'no token, no tool');
    const paired = await fetch(`${base}/pair`, { method: 'POST', headers: { origin: studio, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'ABCD-EFGH' }) });
    const { token } = await paired.json() as { token: string };
    assert.equal(paired.status, 200);
    // With the token, the authoring server's own allow-list still applies (a tool the studio never calls).
    const refused = await fetch(`${base}/call`, { method: 'POST', headers: { origin: studio, 'content-type': 'application/json', 'x-helper-token': token }, body: JSON.stringify({ server: 'https://pega.example', name: 'delete-rule', arguments: {} }) });
    assert.equal(refused.status, 400);
    assert.match((await refused.json() as { error: string }).error, /does not call delete-rule/);
  } finally { server.close(); }
});

test('the studio shows Pega\'s sign-in link only when it points at the connected Pega server', async () => {
  const { signInUrlOf } = await import('../src/setup-helper-client.ts');
  const text = 'status: auth-required\nreason: browser-auth-pending\nauthorize-url: https://pega.example/prweb/PRRestService/oauth2/v1/authorize?response_type=code&client_id=1&code_challenge_method=S256\n';
  assert.equal(signInUrlOf(text, 'https://pega.example'), 'https://pega.example/prweb/PRRestService/oauth2/v1/authorize?response_type=code&client_id=1&code_challenge_method=S256');
  assert.equal(signInUrlOf(text, 'https://other.example'), '', 'another server');
  assert.equal(signInUrlOf(text.replace('https://pega', 'http://pega'), 'https://pega.example'), '', 'not https');
  assert.equal(signInUrlOf('status: failed', 'https://pega.example'), '');
});

test('through the helper, a create the server cannot confirm (no explicit "not locked") is refused with 403 and never reaches Pega\'s tool', async () => {
  const { mkdtempSync, writeFileSync, existsSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const folder = mkdtempSync(join(tmpdir(), 'helper-'));
  const marker = join(folder, 'create-rule-called');
  // A stand-in for Pega's tool (MCP over stdio): the application has branch BP-1, D_pxBranchForAI leaves out pyIsLocked,
  // and a create-rule that got through would leave a marker file.
  const tool = join(folder, 'fake-tool.mjs');
  writeFileSync(tool, `import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const answer = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
const text = value => ({ content: [{ type: 'text', text: value }] });
createInterface({ input: process.stdin }).on('line', line => {
  const message = JSON.parse(line);
  if (message.id === undefined) return;
  if (message.method === 'initialize') return answer(message.id, {});
  const { name, arguments: args } = message.params;
  if (name === 'get-application') return answer(message.id, text('AppName: DIYRecipe\\nDataClass: MyOrg-DIYRecipe-Data\\npyBranchList[1]{pzIndexOwnerKey,pyBranchID,pyEditAtRuntime}:\\n  RULE-APPLICATION DIYRECIPE 01.01.01,BP-1,false'));
  // The guard refuses right after this answer: the stand-in then stops, so the test process can end.
  if (name === 'run-data-page' && args.dataPage === 'D_pxBranchForAI') { answer(message.id, text('pzLoadTime: "x"\\npxResults[0]:')); setTimeout(() => process.exit(0), 500); return; }
  if (name === 'create-rule') writeFileSync(${JSON.stringify(marker)}, 'x');
  return answer(message.id, text('ok'));
});
`);
  const state = { ...fresh() };
  // The helper's tool signs in with the person's own OAuth client, from the helper's environment.
  process.env.PEGA_AUTHORING_CLIENT_ID = 'test-client';
  const handler = helperHandler(state, folder, async () => ({ command: process.execPath, args: [tool], env: {} }));
  const server = createServer((req, res) => handler(req, res));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  state.port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${state.port}`;
  try {
    const { token } = await (await fetch(`${base}/pair`, { method: 'POST', headers: { origin: studio, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'ABCD-EFGH' }) })).json() as { token: string };
    const content = JSON.stringify({ pyPropertyName: 'Servings', pyClassName: 'MyOrg-DIYRecipe-Data-Recipe' });
    const response = await fetch(`${base}/call`, { method: 'POST', headers: { origin: studio, 'content-type': 'application/json', 'x-helper-token': token }, body: JSON.stringify({ server: 'https://pega.example', name: 'create-rule', arguments: { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content } }) });
    assert.equal(response.status, 403);
    assert.match((await response.json() as { error: string }).error, /did not say whether branch BP-1 is locked/);
    assert.equal(existsSync(marker), false, 'Pega\'s tool never got the create');
  } finally {
    server.closeAllConnections(); server.close();
    await new Promise(resolve => setTimeout(resolve, 700));
    rmSync(folder, { recursive: true, force: true });
  }
});
