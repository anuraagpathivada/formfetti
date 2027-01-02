// The /runner-payload hand-over: only the studio page may leave a design, only runner pages may read it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerPayloadMiddleware } from './runner-payload-server.ts';
import { tempDir } from './temp-dirs.ts';

function call(handler: ReturnType<typeof runnerPayloadMiddleware>, method: string, headers: Record<string, string>, body?: unknown) {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
  const req = { method, headers, async *[Symbol.asyncIterator]() { yield* chunks; } };
  const out: { status: number; headers: Record<string, string>; body: string } = { status: 0, headers: {}, body: '' };
  const res = {
    get statusCode() { return out.status; }, set statusCode(value: number) { out.status = value; },
    setHeader: (name: string, value: string) => { out.headers[name.toLowerCase()] = value; },
    end: (text?: string) => { out.body = text ?? ''; },
  };
  return handler(req as never, res as never).then(() => out);
}
const studio = { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'sec-fetch-site': 'same-origin', 'x-studio-run': '1' };
const runner = { host: '127.0.0.1:5173', origin: 'http://localhost:3503', 'sec-fetch-site': 'cross-site' };
const design = { type: 'studio-design', library: 'shadcn', fields: [], colors: {} };

test('the studio leaves the Run in Pega design; runner pages read the latest one', async () => {
  let clock = 1000;
  const handler = runnerPayloadMiddleware(() => clock);
  assert.equal((await call(handler, 'GET', runner)).status, 204, 'nothing handed over yet');
  assert.equal((await call(handler, 'POST', studio, design)).status, 200);
  const read = await call(handler, 'GET', runner);
  assert.equal(read.status, 200);
  assert.deepEqual(JSON.parse(read.body), { at: 1000, payload: design });
  assert.equal(read.headers['access-control-allow-origin'], 'http://localhost:3503');
  assert.equal(read.headers['cache-control'], 'no-store');
  clock = 2000;
  await call(handler, 'POST', studio, { ...design, library: 'mui' });
  assert.equal(JSON.parse((await call(handler, 'GET', runner)).body).at, 2000, 'the newest design wins');
});

test('only the studio may post and only runner pages may read', async () => {
  const handler = runnerPayloadMiddleware(() => 1);
  assert.equal((await call(handler, 'POST', { ...studio, 'x-studio-run': '' }, design)).status, 403, 'custom header required');
  assert.equal((await call(handler, 'POST', { ...studio, origin: 'http://evil.example' }, design)).status, 403);
  assert.equal((await call(handler, 'POST', { ...studio, host: 'evil.example:5173' }, design)).status, 403, 'DNS rebinding');
  assert.equal((await call(handler, 'POST', studio, { type: 'other' })).status, 400);
  assert.equal((await call(handler, 'POST', studio, 'not json')).status, 400);
  await call(handler, 'POST', studio, design);
  assert.equal((await call(handler, 'GET', { ...runner, origin: 'http://evil.example' })).status, 403);
  assert.equal((await call(handler, 'GET', { host: '127.0.0.1:5173' })).status, 403, 'no Origin (e.g. a script outside a browser page)');
  assert.equal((await call(handler, 'GET', { ...runner, host: 'evil.example:5173' })).status, 403, 'DNS rebinding');
});

// The local studio's key (src/studio-token.ts, review F6) and the component sandbox rules (src/dev-sandbox.ts).
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STUDIO_KEY_COOKIE, cookieValue, loadStudioKey, needsStudioToken, newStudioToken, studioKeyFile, studioLink, studioTokenGate, tokenMatches } from './studio-token.ts';
import { sandboxModule, sandboxPolicy, studioFramePolicy } from './dev-sandbox.ts';

const runGate = (gate: ReturnType<typeof studioTokenGate>, method: string, url: string, headers: Record<string, string>) => {
  const out = { status: 0, passed: false, body: '', headers: {} as Record<string, string> };
  gate({ method, url, headers }, { set statusCode(value: number) { out.status = value; }, setHeader(name: string, value: string) { out.headers[name.toLowerCase()] = value; return undefined as never; }, end(text?: string) { out.body = text ?? ''; return undefined as never; } } as never, () => { out.passed = true; });
  return out;
};

test('the studio endpoints need the key cookie; the runner\'s read of the hand-over does not', () => {
  for (const path of ['/ai/generate', '/ai', '/backup', '/backup/backup-1.json', '/team-folder', '/pega/api/v1', '/pega-authoring/call', '/publish-template/26.1', '/publish-library', '/publish-library/26.1']) assert.ok(needsStudioToken('POST', path), path);
  assert.ok(needsStudioToken('GET', '/ai/status?x=1'));
  assert.ok(needsStudioToken('GET', '/team-folder'));
  assert.ok(needsStudioToken('POST', '/runner-payload'));
  assert.ok(!needsStudioToken('GET', '/runner-payload'));
  for (const path of ['/', '/index.html', '/src/main.tsx', '/pegasus', '/aim', '/component-sandbox.html']) assert.ok(!needsStudioToken('GET', path), path);
  const token = newStudioToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.notEqual(token, newStudioToken());
  assert.ok(tokenMatches(token, token));
  assert.ok(!tokenMatches(token.slice(1), token));
  assert.ok(!tokenMatches(undefined, token));
  assert.ok(!tokenMatches('', ''));
  assert.equal(cookieValue(`a=1; ${STUDIO_KEY_COOKIE}=${token}; b=2`, STUDIO_KEY_COOKIE), token);
  assert.equal(cookieValue('a=1', STUDIO_KEY_COOKIE), undefined);
  const gate = studioTokenGate(token);
  const studioHeaders = { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'x-studio-ai': '1' };
  assert.equal(runGate(gate, 'POST', '/ai/generate', studioHeaders).status, 403, 'the studio\'s headers alone are not enough');
  assert.equal(runGate(gate, 'POST', '/ai/generate', { ...studioHeaders, 'x-studio-token': token }).status, 403, 'the old header is not accepted: only the cookie');
  assert.ok(runGate(gate, 'POST', '/ai/generate', { ...studioHeaders, cookie: `${STUDIO_KEY_COOKIE}=${token}` }).passed);
  assert.equal(runGate(gate, 'POST', '/pega/x', { cookie: `${STUDIO_KEY_COOKIE}=${'f'.repeat(64)}` }).status, 403);
  assert.ok(runGate(gate, 'GET', '/runner-payload', { origin: 'http://localhost:3502' }).passed);
  assert.ok(runGate(gate, 'GET', '/src/main.tsx', {}).passed);
  assert.ok(runGate(gate, 'GET', '/', {}).passed, 'the page itself loads (it carries no key)');
});

test('F6: the key is never in a page; the printed link sets an HttpOnly SameSite=Strict cookie and leaves the address bar', () => {
  const token = 'a'.repeat(64);
  const gate = studioTokenGate(token);
  assert.equal(studioLink(token), `http://127.0.0.1:5173/link-browser?key=${token}`);
  const linked = runGate(gate, 'GET', `/link-browser?key=${token}`, { host: '127.0.0.1:5173' });
  assert.equal(linked.status, 303);
  assert.equal(linked.headers.location, '/');
  assert.equal(linked.headers['set-cookie'], `${STUDIO_KEY_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000`);
  assert.equal(linked.headers['cache-control'], 'no-store');
  assert.equal(linked.headers['referrer-policy'], 'no-referrer');
  for (const url of ['/link-browser', `/link-browser?key=${'b'.repeat(64)}`, '/link-browser?key=']) {
    const refused = runGate(gate, 'GET', url, {});
    assert.equal(refused.status, 403, url);
    assert.equal(refused.headers['set-cookie'], undefined, url);
  }
  assert.equal(runGate(gate, 'POST', `/link-browser?key=${token}`, {}).status, 403, 'GET only');
});

test('F6: the key file is made once, readable by this account only, and reused on the next start', () => {
  const root = tempDir('studio-key-');
  const first = loadStudioKey(root);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(loadStudioKey(root), first, 'same key on the next start: a linked browser stays linked');
  if (process.platform !== 'win32') {
    assert.equal(statSync(studioKeyFile(root)).mode & 0o777, 0o600);
    assert.equal(statSync(join(root, '.studio-local')).mode & 0o777, 0o700);
  }
  assert.equal(readFileSync(studioKeyFile(root), 'utf8').trim(), first);
  writeFileSync(studioKeyFile(root), 'not a key');
  assert.notEqual(loadStudioKey(root), first, 'a damaged file is replaced by a new key');
});

test('an opaque origin (any site\'s sandboxed frame) may only load the component sandbox\'s own modules', () => {
  for (const url of ['/component-sandbox.html', '/src/sandbox/main.tsx', '/node_modules/.vite/deps/react.js?v=1', '/@vite/client', '/@react-refresh', '/node_modules/vite/dist/client/env.mjs', '/@fs/Users/x/PegaUI/node_modules/vite/dist/client/env.mjs']) assert.ok(sandboxModule(url), url);
  for (const url of ['/', '/.video/demo-studio.env', '/logs/a.log', '/PegaUI-source.zip', '/supabase/config.toml', '/@fs/Users/x/.ssh/id_rsa', '/src/sandbox/../../.env', '/src/sandbox/%2e%2e/x', '/src/App.tsx', '/ai/status', '/backup', '/@fs/Users/x/.video/node_modules/vite/dist/client/../../../../demo.env', '/@fs/Users/x/secret.mjs']) assert.ok(!sandboxModule(url), url);
  const policy = sandboxPolicy('localhost:5179');
  assert.match(policy, /connect-src 'none'/);
  assert.match(policy, /img-src data: blob:/);
  assert.match(policy, /script-src http:\/\/localhost:5179 /);
  assert.match(policy, /frame-ancestors http:\/\/127\.0\.0\.1:5179 http:\/\/localhost:5179 /);
  assert.match(sandboxPolicy('evil.example'), /script-src http:\/\/127\.0\.0\.1:5173 /);
  // The page sandboxes itself (review F1): opaque origin even when framed without the sandbox attribute.
  assert.match(policy, /^sandbox allow-scripts;/);
});

test('the local studio page may frame only itself, previews, the local runners and the live map (review F2)', () => {
  const sources = /^frame-src ([^;]+)$/.exec(studioFramePolicy('localhost:5173'))![1].split(' ');
  assert.deepEqual(sources.filter(source => !/^('self'|blob:|data:|http:\/\/(127\.0\.0\.1|localhost):(5173|3502|3503))$/.test(source)), ['https://www.openstreetmap.org']);
  assert.match(studioFramePolicy('evil.example'), /http:\/\/127\.0\.0\.1:5173 /);
});

test('the sandbox page may be framed by the studio and by the local runners only', () => {
  const ancestors = /frame-ancestors ([^;]+)/.exec(sandboxPolicy('127.0.0.1:5173'))![1].split(' ');
  for (const origin of ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://localhost:3502', 'http://localhost:3503', 'http://127.0.0.1:3503']) assert.ok(ancestors.includes(origin), origin);
  assert.ok(!ancestors.some(origin => !/^http:\/\/(127\.0\.0\.1|localhost):(5173|3502|3503)$/.test(origin)), ancestors.join(' '));
});

test('review F10: the runner script policy is narrowed to own files, Pega\'s CDN, eval and inline hashes; enforced on the online 26.1 runner', async () => {
  const { createRequire } = await import('node:module');
  const policy = createRequire(import.meta.url)('../pega-runner/runner-policy.cjs') as { ENFORCED_VERSIONS: readonly number[]; PEGA_SCRIPT_HOSTS: readonly string[]; runnerScriptPolicy: (hashes?: string[], options?: { dev?: boolean }) => string };
  // Enforced only where a live Run in Pega showed no report (26.1.1, 2026-12-05); 25.1 waits for a 25.1 server.
  assert.deepEqual([...policy.ENFORCED_VERSIONS], [26]);
  const hosted = policy.runnerScriptPolicy(["'sha256-abc'", "'sha256-abc'"]);
  assert.equal(hosted, "script-src 'self' https://release.constellation.pega.com 'unsafe-eval' 'sha256-abc'; object-src blob:; base-uri 'self'");
  const sources = /^script-src ([^;]+)/.exec(hosted)![1].split(' ');
  assert.ok(!sources.includes('https:'), 'no longer any https address');
  assert.ok(!sources.includes("'unsafe-inline'"), 'the built pages allow their inline scripts by hash only');
  assert.match(policy.runnerScriptPolicy([], { dev: true }), /'unsafe-inline'; object-src blob:/);
  for (const host of policy.PEGA_SCRIPT_HOSTS) assert.match(host, /^https:\/\/[a-z0-9.-]+\.pega\.com$/);
  // The local runners send it report-only (dev builds allow inline scripts); the online build enforces it on the
  // versions listed (script-src inside the one enforced policy, runner page and preview page) and reports elsewhere.
  const { readFileSync } = await import('node:fs');
  const local = readFileSync(new URL('../pega-runner/webpack.config.js', import.meta.url), 'utf8');
  assert.match(local, /res\.setHeader\('Content-Security-Policy-Report-Only', runnerScriptPolicy\(\[\], \{ dev: true, extra: embed\.script \}\)\)/);
  assert.match(local, /res\.setHeader\('Content-Security-Policy', localFramePolicy\(embed\)\)/);
  assert.doesNotMatch(local, /headers: \{ 'Content-Security-Policy/, 'one place sets the local page policy');
  const build = readFileSync(new URL('../scripts/build-runner-hosted.mjs', import.meta.url), 'utf8');
  assert.match(build, /const enforceScripts = runnerPolicy\.ENFORCED_VERSIONS\.includes\(version\);/);
  assert.match(build, /\.\.\.\(enforceScripts \? \{\} : \{ 'Content-Security-Policy-Report-Only': runnerScriptPolicy \}\)/);
  assert.equal((build.match(/\.\.\.\(enforceScripts \? scriptDirectives : \[\]\)/g) ?? []).length, 2, 'runner page and preview page');
});

test('Pega look (Web Embed): the local runner page adds only the sources Pega\'s web embed docs name, and only once it is set up', async () => {
  const { createRequire } = await import('node:module');
  type Sources = { script: string[]; frame: string[] };
  const policy = createRequire(import.meta.url)('../pega-runner/runner-policy.cjs') as {
    LOCAL_FRAME_SOURCES: readonly string[];
    webEmbedSources: (input?: { scriptUrl?: string; server?: string; frameOrigins?: unknown }) => Sources;
    localFramePolicy: (embed?: Sources) => string;
    runnerScriptPolicy: (hashes?: string[], options?: { dev?: boolean; extra?: string[] }) => string;
  };
  // Not set up: the page policy is exactly what it was before the mode existed.
  assert.deepEqual(policy.webEmbedSources(), { script: [], frame: [] });
  assert.deepEqual(policy.webEmbedSources({ scriptUrl: '', server: 'https://pega.example/prweb' }), { script: [], frame: [] });
  assert.equal(policy.localFramePolicy(), "frame-src 'self' blob: data: http://127.0.0.1:5173 http://localhost:5173 https://www.openstreetmap.org");
  assert.equal(policy.runnerScriptPolicy([], { dev: true, extra: [] }), policy.runnerScriptPolicy([], { dev: true }));
  // Only an address of pega-embed.js counts, over https (or http on this machine).
  assert.deepEqual(policy.webEmbedSources({ scriptUrl: 'https://cdn.example/evil.js', server: 'https://pega.example' }), { script: [], frame: [] });
  assert.deepEqual(policy.webEmbedSources({ scriptUrl: 'http://cdn.example/pega-embed.js' }), { script: [], frame: [] });
  // Set up: script origin (report-only list), frame-src = static content origin + Pega server origin (authorize page)
  // + an external identity provider's origins; anything not https is dropped, duplicates once.
  const embed = policy.webEmbedSources({ scriptUrl: 'https://static.pega.com/pega-embed.js', server: 'https://pega.example/prweb', frameOrigins: ['https://idp.example', 'javascript:alert(1)', 'http://idp.example', 'https://static.pega.com'] });
  assert.deepEqual(embed, { script: ['https://static.pega.com'], frame: ['https://static.pega.com', 'https://pega.example', 'https://idp.example'] });
  assert.equal(policy.localFramePolicy(embed), `frame-src ${[...policy.LOCAL_FRAME_SOURCES, 'https://static.pega.com', 'https://pega.example', 'https://idp.example'].join(' ')}`);
  assert.match(policy.runnerScriptPolicy([], { dev: true, extra: embed.script }), /^script-src 'self' https:\/\/release\.constellation\.pega\.com https:\/\/static\.pega\.com 'unsafe-eval'/);
  // review 2026-12-21: a wildcard host or user info never reaches frame-src or the script list.
  assert.deepEqual(policy.webEmbedSources({ scriptUrl: 'https://*/pega-embed.js', server: 'https://pega.example' }), { script: [], frame: [] });
  assert.deepEqual(policy.webEmbedSources({ scriptUrl: 'https://static.pega.com/pega-embed.js', server: 'https://*.example', frameOrigins: ['https://*', 'https://*.example.com', 'https://user:pw@idp.example'] }), { script: ['https://static.pega.com'], frame: ['https://static.pega.com'] });
  // The CDN already listed is not repeated.
  assert.equal((policy.runnerScriptPolicy([], { extra: ['https://release.constellation.pega.com'] }).match(/release\.constellation/g) ?? []).length, 1);
});

test('review F6: the local runner sends the Pega token only to the server that issued it', async () => {
  const { createRequire } = await import('node:module');
  const { createTokenGuard } = createRequire(import.meta.url)('../pega-runner/token-guard.cjs') as { createTokenGuard: () => { issued(server: string): void; switchProblem(server: string): string; sendProblem(server: string, auth: boolean): string; issuer: string } };
  const guard = createTokenGuard();
  // Before sign-in nothing is tied yet.
  assert.equal(guard.switchProblem('https://evil.example'), '');
  assert.equal(guard.sendProblem('https://evil.example', true), '');
  guard.issued('https://pega.example.net/prweb');
  assert.equal(guard.issuer, 'https://pega.example.net');
  // A local program posing as the runner page cannot move the server, and the token never goes elsewhere.
  assert.match(guard.switchProblem('https://evil.example'), /signed in to https:\/\/pega\.example\.net/);
  assert.equal(guard.switchProblem('https://pega.example.net/prweb/'), '', 'the same server may be confirmed again');
  assert.match(guard.sendProblem('https://evil.example', true), /only sent to the server that issued it/);
  assert.equal(guard.sendProblem('https://pega.example.net', true), '');
  assert.equal(guard.sendProblem('https://evil.example', false), '', 'calls without the token are not this guard\'s concern');
  guard.issued('http://plain.example');
  assert.equal(guard.issuer, 'https://pega.example.net', 'only an https server can hold the token');
  // Both runner dev servers use it.
  const { readFileSync } = await import('node:fs');
  const config = readFileSync(new URL('../pega-runner/webpack.config.js', import.meta.url), 'utf8');
  for (const call of ['tokenGuard.switchProblem(server)', 'tokenGuard.issued(server)', 'tokenGuard.sendProblem(match[1], !!req.headers.authorization)']) assert.ok(config.includes(call), call);
});
