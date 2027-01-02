// Rules of the hosted /pega proxy (src/hosted-proxy.ts): it must never become an open proxy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedPath, allowedTarget, fromHostedStudio, isPrivateAddress, parseAllowList, rateLimiter, registeredHost, sessionToken, upstreamUrl } from './hosted-proxy.ts';

test('allow-list: host names and *.subdomain rules only; never a bare *', () => {
  assert.deepEqual(parseAllowList('pega.example.com, *.pegacloud.net  bad host,*,localhost,10.0.0.1'), ['pega.example.com', '*.pegacloud.net', '10.0.0.1']);
  assert.deepEqual(parseAllowList(undefined), []);
});

test('targets: https on an allowed host only, no credentials, paths, queries or odd ports', () => {
  const allow = parseAllowList('pega.example.com,*.pegacloud.net');
  assert.ok(allowedTarget('https://pega.example.com', allow));
  assert.ok(allowedTarget('https://lab.pegacloud.net/', allow));
  assert.equal(allowedTarget('https://pegacloud.net', allow), null, 'the wildcard needs a subdomain');
  assert.equal(allowedTarget('https://evilpegacloud.net', allow), null);
  assert.equal(allowedTarget('https://pega.example.com.evil.io', allow), null);
  assert.equal(allowedTarget('http://pega.example.com', allow), null, 'https only');
  assert.equal(allowedTarget('https://user:pw@pega.example.com', allow), null);
  assert.equal(allowedTarget('https://pega.example.com:8443', allow), null);
  assert.equal(allowedTarget('https://pega.example.com/prweb', allow), null, 'paths come from the request');
  assert.equal(allowedTarget('https://pega.example.com?x=1', allow), null);
  assert.equal(allowedTarget('https://169.254.169.254', allow), null);
  assert.equal(allowedTarget('file:///etc/passwd', allow), null);
  assert.equal(allowedTarget(undefined, allow), null);
  assert.equal(allowedTarget('https://pega.example.com', []), null, 'nothing is allowed by default');
});

test('paths: Pega REST paths only, no traversal or encoded tricks', () => {
  assert.ok(allowedPath('/prweb/api/application/v2/casetypes'));
  assert.ok(allowedPath('/prweb/app/recipes/api/application/v2/cases/ABC'));
  assert.ok(allowedPath('/prweb/PRRestService/oauth2/v1/token'));
  assert.ok(allowedPath('/prweb/api/v1/data/D_Recipe?x=1'));
  assert.ok(!allowedPath('/admin'));
  assert.ok(!allowedPath('/prweb/../etc/passwd'));
  assert.ok(!allowedPath('/prweb/api/application/v2/../../../x'));
  assert.ok(!allowedPath('/prweb/api/application/v2/%2e%2e/%2e%2e/x'));
  assert.ok(!allowedPath('//evil.com/prweb/api/v1/x'));
  assert.ok(!allowedPath('/prweb/api/application/v2/a\\b'));
  assert.ok(!allowedPath('/prweb/api/application/v2/%0d%0aHost:x'));
  assert.ok(!allowedPath('/prweb/api/application/v2/%E0%A4%A'));
});

test('private addresses are refused (IPv4, IPv6, mapped, metadata)', () => {
  for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1', '198.18.0.1'])
    assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.ok(!isPrivateAddress(ip), ip);
});

test('the address check also refuses special ranges, odd notations and anything it cannot read', () => {
  const blocked = [
    // IPv4: IETF protocol assignments, test nets, 6to4 relay, benchmarking, reserved, broadcast, odd octets.
    '192.0.0.1', '192.0.2.5', '192.88.99.1', '198.19.255.1', '198.51.100.7', '203.0.113.9', '240.0.0.1', '255.255.255.255', '256.1.1.1', '10.0.0.1',
    // IPv6: NAT64 (64:ff9b::/96 and the local-use /48), 6to4, site-local fec0::/10, Teredo, documentation, discard, ULA, multicast.
    '64:ff9b::a9fe:a9fe', '64:ff9b::169.254.169.254', '64:ff9b:1::1', '2002:7f00:1::', '2002::1', 'fec0::1', 'feff::1', '2001::1', '2001:db8::1', '100::1', 'fc00::1', 'ff02::1',
    // Mapped / compatible forms in hex, expanded or with a zone, unspecified.
    '::ffff:7f00:1', '0:0:0:0:0:ffff:7f00:0001', '::ffff:169.254.169.254', '::127.0.0.1', '::', '0:0:0:0:0:0:0:1', 'fe80::1%eth0',
    // Not an address at all.
    '', 'localhost', '1.2.3', '::g', '1::2::3', '1:2:3:4:5:6:7:8:9',
  ];
  for (const ip of blocked) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['1.1.1.1', '93.184.216.34', '::ffff:8.8.8.8', '2a00:1450:4001:80b::200e', '2001:4860:4860::8888']) assert.ok(!isPrivateAddress(ip), ip);
});

test('only the studio page may call the proxy', () => {
  assert.ok(fromHostedStudio({ 'sec-fetch-site': 'same-origin', host: 'studio.example.com' }));
  assert.ok(fromHostedStudio({ 'sec-fetch-site': 'same-origin', origin: 'https://studio.example.com', host: 'studio.example.com' }));
  assert.ok(!fromHostedStudio({ 'sec-fetch-site': 'cross-site', host: 'studio.example.com' }));
  assert.ok(!fromHostedStudio({ 'sec-fetch-site': 'same-site', host: 'studio.example.com' }));
  assert.ok(!fromHostedStudio({ origin: 'https://evil.example', host: 'studio.example.com' }));
  assert.ok(!fromHostedStudio({ origin: 'http://studio.example.com', host: 'studio.example.com' }), 'https only');
  assert.ok(fromHostedStudio({ origin: 'https://studio.example.com' }, 'https://studio.example.com'));
  assert.ok(!fromHostedStudio({ origin: 'https://other.vercel.app' }, 'https://studio.example.com'));
});

test('session tokens: JWT-shaped only', () => {
  assert.equal(sessionToken({ 'x-studio-session': 'aaa.bbb.ccc' }), 'aaa.bbb.ccc');
  assert.equal(sessionToken({ 'x-studio-session': 'not a token' }), null);
  assert.equal(sessionToken({}), null);
  assert.equal(sessionToken({ 'x-studio-session': `${'a'.repeat(9000)}.b.c` }), null);
});

test('rate limit: a fixed budget per person per window', () => {
  let now = 0;
  const allow = rateLimiter(3, 1000, () => now);
  assert.deepEqual([allow('a'), allow('a'), allow('a'), allow('a'), allow('b')], [true, true, true, false, true]);
  now = 1000;
  assert.ok(allow('a'));
});

test('upstream URL keeps the query but drops the routing parameter', () => {
  const target = new URL('https://pega.example.com');
  assert.equal(upstreamUrl(target, '/prweb/api/v1/x', new URLSearchParams('__path=prweb/api/v1/x&a=1&b=2')), 'https://pega.example.com/prweb/api/v1/x?a=1&b=2');
  assert.equal(upstreamUrl(target, '/prweb/api/v1/x', new URLSearchParams('__path=x')), 'https://pega.example.com/prweb/api/v1/x');
});

test('registered servers: exactly https://<host>, nothing else becomes a rule', () => {
  assert.equal(registeredHost('https://pega.example.com'), 'pega.example.com');
  for (const bad of [null, undefined, '', 'http://pega.example.com', 'https://pega.example.com/', 'https://*.example.com', 'https://pega.example.com:8443', 'https://localhost', 'https://a@b.com'])
    assert.equal(registeredHost(bad), null, String(bad));
  // A registered host allows itself only, never its subdomains or look-alikes.
  assert.ok(allowedTarget('https://pega.example.com', ['pega.example.com']));
  assert.equal(allowedTarget('https://x.pega.example.com', ['pega.example.com']), null);
  assert.equal(allowedTarget('https://pega.example.com.evil.io', ['pega.example.com']), null);
});

test("Pega eTags cross the proxies under their own names (hosting edges answer If-Match themselves)", async () => {
  const { carryConditionals, proxyRequestHeaders } = await import('./pega-proxy.ts');
  assert.deepEqual(carryConditionals({ 'If-Match': 'W/"1"', 'If-None-Match': 'W/"2"', Accept: 'application/json' }), { 'x-pega-if-match': 'W/"1"', 'x-pega-if-none-match': 'W/"2"', Accept: 'application/json' });
  const forwarded = proxyRequestHeaders({ 'x-pega-if-match': 'W/"1"', 'x-pega-if-none-match': 'W/"2"', authorization: 'Bearer t', cookie: 'a=b' });
  assert.equal(forwarded['if-match'], 'W/"1"');
  assert.equal(forwarded['if-none-match'], 'W/"2"');
  assert.equal(forwarded['x-pega-if-match'], undefined);
  assert.equal(forwarded.cookie, undefined);
});

test("Pega's exact eTag is passed on as x-pega-etag (compressing edges weaken ETag), and answers are never transformed", async () => {
  const { PROXY_CACHE_CONTROL, proxyResponseHeaders } = await import('./pega-proxy.ts');
  const headers = proxyResponseHeaders(new Headers({ etag: '"20261114T221701.380 GMT"', 'set-cookie': 'a=b', 'content-type': 'application/json' }));
  assert.equal(headers['x-pega-etag'], '"20261114T221701.380 GMT"');
  assert.equal(headers['set-cookie'], undefined);
  assert.match(PROXY_CACHE_CONTROL, /no-transform/);
  assert.equal(proxyResponseHeaders(new Headers({ 'content-type': 'application/json' }))['x-pega-etag'], undefined);
});
