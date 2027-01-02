import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limited } from './publish-function.ts';

test('the online publisher runs at most two builds at a time per instance (more exceed its 2 GB); the rest wait', async () => {
  let now = 0;
  let peak = 0;
  const job = (fail: boolean) => limited(async () => {
    now++; peak = Math.max(peak, now);
    await new Promise(resolve => setTimeout(resolve, 20));
    now--;
    if (fail) throw new Error('build failed');
    return 'ok';
  });
  const results = await Promise.allSettled([job(false), job(true), job(false), job(false), job(true), job(false)]);
  assert.equal(peak, 2);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled']);
});

// ---- Security hardening (2026-11-20) --------------------------------------------------------------------------------
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { scrubPaths, spaceOf } from './publish-function.ts';
import { UpstreamError, checkedAddress, pinnedRequest } from './pinned-request.ts';
import { durableBlocks, durableBudget, perPersonSlots } from './rate-limit.ts';
import { cronAllowed } from './keepalive-function.ts';
import { relayResponseHeaders } from '../src/pega-proxy.ts';

test('no server paths reach the caller in the publish log, errors or lint report', () => {
  const text = 'ERROR in /tmp/publish-ab12/src/components/custom-constellation/field/A_B_C/index.tsx\nat /var/task/node_modules/webpack/lib/x.js:1\nsee https://pega.example.com/prweb/x and src/a/b.ts';
  const out = scrubPaths(text, ['/tmp/publish-ab12', '/tmp/studio-publish-1/node_modules', '/var/task', '/tmp']);
  assert.doesNotMatch(out, /\/tmp\/|\/var\/task|publish-ab12/);
  assert.match(out, /index\.tsx/);
  assert.match(out, /https:\/\/pega\.example\.com\/prweb\/x/);
  assert.match(out, /src\/a\/b\.ts/);
});

test('the space for the approval check comes from the design item when the studio names it', async () => {
  const item = '11111111-2222-4333-8444-555555555555', team = '00000000-0000-4000-8000-0000000000aa', personal = '00000000-0000-4000-8000-0000000000bb';
  const read = async () => [{ team_id: team }];
  assert.deepEqual(await spaceOf(item, undefined, 't', read), { id: team });
  assert.deepEqual(await spaceOf(item, team, 't', read), { id: team });
  // Pointing teamId at another (e.g. personal) space than the design's is refused.
  assert.match((await spaceOf(item, personal, 't', read)).error ?? '', /another space/);
  assert.match((await spaceOf(item, team, 't', async () => [])).error ?? '', /not in a space you can open/);
  assert.match((await spaceOf('x; drop', team, 't', read)).error ?? '', /not valid/);
  assert.match((await spaceOf(item, team, 't', async () => { throw new Error('down'); })).error ?? '', /could not check/);
  // Without the design's item there is no space (review F7): a teamId alone is never trusted, so own components are refused.
  assert.deepEqual(await spaceOf(undefined, team, 't', read), {});
  assert.deepEqual(await spaceOf('', personal, 't', read), {});
});

test('durable rate limits: the database decides; a raised error refuses; only a missing function or an outage falls back to memory', async () => {
  process.env.SUPABASE_URL = 'https://db.example.com'; process.env.SUPABASE_PUBLISHABLE_KEY = 'pk';
  const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  let sent: Record<string, unknown> = {};
  const capture = (async (_url: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response('true'); }) as unknown as typeof fetch;
  assert.deepEqual(await durableBudget('publish', 20, 3600, 'no', capture)('u', 'tok'), { ok: true });
  assert.deepEqual(sent, { bucket: 'publish', max_hits: 20, window_seconds: 3600 });
  assert.deepEqual(await durableBudget('publish', 20, 3600, 'Too many', answer(200, false))('u', 't'), { ok: false, status: 429, message: 'Too many' });
  const raised = await durableBudget('publish', 20, 3600, 'Too many', answer(400, { code: 'P0001', message: 'account disabled' }))('u', 't');
  assert.equal(raised.ok, false);
  assert.equal(!raised.ok && raised.status, 403);
  // Not migrated yet: the in-memory budget (2 here) applies.
  const missing = durableBudget('ai', 2, 3600, 'Too many', answer(404, { code: 'PGRST202', message: 'Could not find the function public.take_rate_limit' }));
  assert.deepEqual([(await missing('u', 't')).ok, (await missing('u', 't')).ok, (await missing('u', 't')).ok], [true, true, false]);
  const down = durableBudget('ai', 1, 3600, 'Too many', (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch);
  assert.deepEqual([(await down('u', 't')).ok, (await down('u', 't')).ok], [true, false]);
});

test('review F9: the Pega relay budget holds across instances, with one database call per block of calls', async () => {
  process.env.SUPABASE_URL = 'https://db.example.com'; process.env.SUPABASE_PUBLISHABLE_KEY = 'pk';
  // A shared database counter, like take_rate_limit: two instances, one person.
  let hits = 0, calls = 0;
  const db = (async (_url: string, init: RequestInit) => { calls++; const body = JSON.parse(String(init.body)); hits++; return new Response(JSON.stringify(hits <= body.max_hits)); }) as unknown as typeof fetch;
  let clock = 120_000;
  const one = durableBlocks('pega', 300, 60, 25, 'Too many', db, () => clock);
  const two = durableBlocks('pega', 300, 60, 25, 'Too many', db, () => clock);
  let allowed = 0;
  for (let index = 0; index < 400; index++) if ((await (index % 2 ? one : two)('u', 't')).ok) allowed++;
  assert.equal(allowed, 300, 'never more than the budget across both instances');
  assert.ok(calls <= 14, `about one database call per 25 requests (${calls})`);
  // The next window starts again; a block taken in an old window is not used in the new one.
  clock += 60_000; hits = 0;
  assert.equal((await one('u', 't')).ok, true);
  assert.equal(hits, 1);
  // A disabled account (the database raises) is refused at the next block.
  const raised = durableBlocks('pega', 300, 60, 25, 'Too many', (async () => new Response(JSON.stringify({ code: 'P0001', message: 'disabled' }), { status: 400 })) as unknown as typeof fetch);
  assert.equal((await raised('u', 't')).ok, false);
});

test('one build per person at a time', () => {
  const slots = perPersonSlots(1);
  const release = slots('a');
  assert.ok(release);
  assert.equal(slots('a'), null);
  assert.ok(slots('b'));
  release!(); release!();
  assert.ok(slots('a'));
});

/** A fake https.request: records the options, answers with `respond`. */
function fakeRequest(respond: (options: Record<string, unknown>) => { status: number; headers: Record<string, string>; body: Buffer | (() => PassThrough) }) {
  const seen: Record<string, unknown>[] = [];
  const request = ((options: Record<string, unknown>, callback: (response: PassThrough & { statusCode: number; headers: Record<string, string> }) => void) => {
    seen.push(options);
    const req = Object.assign(new EventEmitter(), { end() {
      const answer = respond(options);
      const response = (typeof answer.body === 'function' ? answer.body() : new PassThrough()) as PassThrough & { statusCode: number; headers: Record<string, string> };
      response.statusCode = answer.status; response.headers = answer.headers;
      callback(response);
      if (Buffer.isBuffer(answer.body)) response.end(answer.body);
    }, destroy(error?: Error) { if (error) req.emit('error', error); } });
    return req;
  }) as never;
  return { request, seen };
}

test('upstream requests connect to the checked address, keep the host name for TLS, and refuse private answers from DNS', async () => {
  const resolve = async () => [{ address: '93.184.216.34', family: 4 }];
  const { request, seen } = fakeRequest(() => ({ status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"a":1}') }));
  const answer = await pinnedRequest('https://pega.example.com/prweb/api/v1/x?y=1', { resolve, request, method: 'POST', body: '{}' });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.toString(), '{"a":1}');
  assert.equal(seen[0].hostname, 'pega.example.com');
  assert.equal(seen[0].servername, 'pega.example.com');
  assert.equal(seen[0].path, '/prweb/api/v1/x?y=1');
  // Whatever DNS says at connect time, the lookup answers the checked address (both callback shapes Node uses).
  const lookup = seen[0].lookup as (host: string, options: object, cb: (...args: unknown[]) => void) => void;
  lookup('pega.example.com', {}, (...args) => assert.deepEqual(args, [null, '93.184.216.34', 4]));
  lookup('pega.example.com', { all: true }, (...args) => assert.deepEqual(args, [null, [{ address: '93.184.216.34', family: 4 }]]));
  await assert.rejects(checkedAddress('evil.example.com', async () => [{ address: '93.184.216.34', family: 4 }, { address: '169.254.169.254', family: 4 }]), (error: UpstreamError) => error.status === 403);
  await assert.rejects(pinnedRequest('http://pega.example.com/', { resolve, request }), (error: UpstreamError) => error.status === 400);
});

test('upstream answers are read with a byte limit (declared or streamed, also after decompression)', async () => {
  const resolve = async () => [{ address: '93.184.216.34', family: 4 }];
  const declared = fakeRequest(() => ({ status: 200, headers: { 'content-length': String(10 * 1024 * 1024) }, body: () => new PassThrough() }));
  await assert.rejects(pinnedRequest('https://p.example.com/', { resolve, request: declared.request }), /too large/);
  const streamed = fakeRequest(() => ({ status: 200, headers: {}, body: () => { const s = new PassThrough(); setImmediate(() => { for (let i = 0; i < 20; i++) s.write(Buffer.alloc(1024)); s.end(); }); return s; } }));
  await assert.rejects(pinnedRequest('https://p.example.com/', { resolve, request: streamed.request, maxBytes: 8 * 1024 }), /too large/);
  const bomb = fakeRequest(() => ({ status: 200, headers: { 'content-encoding': 'gzip' }, body: gzipSync(Buffer.alloc(1024 * 1024)) }));
  await assert.rejects(pinnedRequest('https://p.example.com/', { resolve, request: bomb.request, maxBytes: 64 * 1024 }), /too large/);
  const small = fakeRequest(() => ({ status: 201, headers: { 'content-encoding': 'gzip' }, body: gzipSync('ok') }));
  const answer = await pinnedRequest('https://p.example.com/', { resolve, request: small.request });
  assert.equal(answer.body.toString(), 'ok');
  assert.equal(answer.headers.get('content-encoding'), null);
});

test('relayed answers are sandboxed, carry no sign-in challenge and no redirect to another site', () => {
  const headers = relayResponseHeaders(new Headers({ 'content-type': 'text/html', 'www-authenticate': 'Basic realm="x"', location: 'https://evil.example.com/' }));
  assert.equal(headers['content-security-policy'], 'sandbox');
  assert.equal(headers['www-authenticate'], undefined);
  assert.equal(headers.location, undefined);
  assert.equal(relayResponseHeaders(new Headers({ location: '/prweb/api/application/v2/cases/X' })).location, '/prweb/api/application/v2/cases/X');
  assert.equal(relayResponseHeaders(new Headers({ location: '//evil.example.com/' })).location, undefined);
});

test('the keep-alive needs its secret: refused when CRON_SECRET is unset or different', () => {
  assert.equal(cronAllowed('Bearer s3cret', undefined), false);
  assert.equal(cronAllowed(undefined, 's3cret'), false);
  assert.equal(cronAllowed('Bearer wrong', 's3cret'), false);
  assert.equal(cronAllowed('Bearer s3cret', 's3cret'), true);
});
