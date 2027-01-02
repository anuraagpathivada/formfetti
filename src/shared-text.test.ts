import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hostsOf, mdCode, mdText, shareSafe } from './shared-text.ts';

// What a shared file must never show (reviews of d7924df and d5fc6b7, rounds 1–4).
const SECRET = /10\.20|192\.168|::1|fe80|jane|j\u00e4ne|dXNlc|ABCDEF0|H1234|hunter2|abc123|eyJabc|Zx9kQ2|s3cr3t|abcd1234efgh|lab1234|pega-dev|evil\.x1|intranet|9f86d081|abcdefghijklmnop|e\.com/;

test('shared files: shapes that are always an address or a credential are hidden', () => {
  for (const text of [
    'POST https://h.example/prweb failed', '//lab.example.xyz/prweb', 'Connect to 10.20.30.40:8443 refused', 'host 192.168.1.5 down',
    '[::1]:8080 and [fe80::1]', 'fe80::1ff:fe23:4567:890a', 'www.intranet/prweb',
    'Locked by jane.doe@corp.example', 'mailto:jane@evil.x1', 'xmpp:jane@evil.x1/chat', 'jane@localhost',
    'Authorization: Basic dXNlcjpwYXNzd29yZA==', 'Cookie: JSESSIONID=ABCDEF0123456789ABCDEF', 'Bearer eyJabcdefghij.klmnopqrstu',
    'pwd=hunter2', 'password=hunter2', 'access_token=abc123', '"password": "my pass phrase hunter2"', "client_secret = 'hunter2 x'",
    '{"accessToken":"Zx9kQ2mB7","clientSecret":"s3cr3tValue"}', '"token":"abc123"', 'secret=hunter22', 'X-Pega-Token: abc12345',
    'PegaRULES=H1234ABCD5678EFGH', '?code=abcd1234efgh&x=1',
    // Round 5: a space after the colon, escaped JSON, Pega's cookie, prefixed names, Bearer without digits, short Basic.
    'access_token: 9f86d081884c7d659a2feaa0', 'access_token= abc123', '{\\"access_token\\":\\"abc123xyz\\"}', 'Pega-RULES=H1234ABCD5678EFGH',
    'user_password=hunter2', 'pyPassword=hunter2', 'pyAccessToken=abc123', 'OAuthToken=abc123', 'Bearer abcdefghijklmnopqrstuvwx',
    'Basic dXNlcjpwYXNz', 'j\u00e4ne@corp.example', 'jane.doe%40corp.example', '_http://e.com/x', '1http://e.com', 'x_www.e.com/x',
  ]) assert.doesNotMatch(shareSafe(text), SECRET, text);
  // Each pattern on its own (round 5: lines that could be removed without a test failing).
  assert.equal(shareSafe('ftp://files.example/x'), '<address>');
  assert.equal(shareSafe('mailto:jane'), '<address>');
  assert.equal(shareSafe('[2001:db8::1]:8443'), '<address>');
  assert.equal(shareSafe('Authorization: Bearer abc'), 'Authorization: <hidden>');
  assert.equal(shareSafe('Cookie: JSESSIONID=ABCDEF0123'), 'Cookie: <hidden>');
  assert.equal(shareSafe('Basic dXNlcjpwYXNz'), 'Basic <hidden>');
  // Round 6: each remaining pattern and name on its own.
  assert.equal(shareSafe('X-Pega-Token: abc12345'), 'X-Pega-Token: <hidden>');
  assert.equal(shareSafe('Proxy-Authorization: Basic x'), 'Proxy-Authorization: <hidden>');
  assert.equal(shareSafe('Set-Cookie: SID=ab12cd34ef'), 'Set-Cookie: <hidden>');
  assert.equal(shareSafe('t eyJabcdefghij.klmnopqrstu x'), 't <hidden> x');
  assert.equal(shareSafe('k sk-ant-abc_123 x'), 'k <hidden> x');
  assert.equal(shareSafe('xmpp:a sip:b tel:+44'), '<address> <address> <address>');
  assert.equal(shareSafe('Pega-RULES=H1234ABCD'), 'Pega-RULES=<hidden>');
  for (const name of ['passwd', 'passphrase', 'api_key', 'private_key', 'session_id', 'credentials', 'jsessionid', 'pwd', 'secret', 'token']) assert.equal(shareSafe(`${name}=v`), `${name}=<hidden>`, name);
  assert.equal(shareSafe('access_token: 9f86d081884c7d659a2feaa0'), 'access_token: <hidden>');
  assert.equal(shareSafe('client_secret: Ab12'), 'client_secret: <hidden>');
  assert.equal(shareSafe('session token: 9f86d081884c7d659a2f'), 'session token: <hidden>');
  assert.equal(shareSafe('Basic RecipeDetails'), 'Basic RecipeDetails', 'not base64 of user:password');
  assert.equal(shareSafe('?code=abcd1234efgh'), '?code=<hidden>');
  assert.equal(shareSafe('2001:db8:0:0:0:0:0:1'), '<address>');
  assert.equal(shareSafe('[fe80::1]'), '<address>');
  assert.equal(shareSafe("o'brien@corp.example and j\u00e4ne@corp.example"), '<email> and <email>');
  assert.equal(shareSafe('jane.doe%40corp.example'), '<email>');
  // Round 7: emails with capitals, a doubly encoded redirect, a token in a sentence, short Bearer, other auth schemes.
  for (const email of ['Locked by Jane.Doe@AcmeCorp.com', 'John.Smith@Acme.com', 'jane.doe@acme.co.UK']) assert.doesNotMatch(shareSafe(email), /Jane|John|jane/, email);
  assert.equal(shareSafe('redirect_uri=https%253A%252F%252Flab.example.com%252Fprweb', hostsOf('https://lab.example.com/prweb')), 'redirect_uri=<address>');
  assert.equal(shareSafe('The token 9f86d081884c7d659a2feaa0 has expired'), 'The token <hidden> has expired');
  assert.equal(shareSafe('Bearer abc123def456'), 'Bearer <hidden>');
  assert.equal(shareSafe('Bearer token'), 'Bearer token');
  for (const scheme of ['Digest', 'Negotiate', 'NTLM']) assert.equal(shareSafe(`Authorization: ${scheme} x`), 'Authorization: <hidden>', scheme);
  assert.equal(shareSafe('jwt eyJabcdefghij.klmnopqrstu.SIGNATUREabc'), 'jwt <hidden>', 'the signature too');
  for (const name of ['access_token', 'refresh_token', 'id_token', 'client_secret', 'api_key', 'private_key', 'accessToken', 'refresh-token']) assert.equal(shareSafe(`${name}: Ab12`), `${name}: <hidden>`, name);
  for (const name of ['code', 'state', 'token', 'access_token', 'id_token', 'refresh_token', 'client_secret', 'api_key', 'apikey', 'key', 'password', 'sig', 'signature']) assert.equal(shareSafe(`?${name}=abcd1234efgh`), `?${name}=<hidden>`, name);
  assert.equal(shareSafe('a'.repeat(40) + 'http://evil.example/x'), 'a'.repeat(40) + '<address>', 'a scheme glued to a word');
  assert.equal(shareSafe('https://docs.pega.com.evil.example/x'), '<address>', 'only Pega\u2019s own public hosts are kept');
  assert.equal(shareSafe('getaddrinfo ENOTFOUND pegalab; Could not reach pegalab', hostsOf('http://pegalab:8080')), 'getaddrinfo ENOTFOUND <address>; Could not reach <address>');
  assert.equal(shareSafe('connect to 203.0.113.9 and 172.20.1.1'), 'connect to <address> and <address>');
  // Round 8: a long JWT after Bearer in a JSON dump is hidden whole; values that only start like a word; a literal \n.
  const jwt = `eyJ${'a'.repeat(30)}.${'eXl5'.repeat(1200)}.${'s'.repeat(40)}`;
  for (const text of [`headers: {"Authorization":"Bearer ${jwt}"}`, `Request failed (Bearer ${jwt})`]) assert.doesNotMatch(shareSafe(text), /eXl5|aaaa|ssss/, 'no tail of the token');
  assert.equal(shareSafe('access_token: AbCdEfGhIjKlMnOp.QrStUvWx0123'), 'access_token: <hidden>');
  assert.equal(shareSafe('refresh_token: set-9f8a7b6c5d4e3f2a1b0c'), 'refresh_token: <hidden>');
  assert.equal(shareSafe('Error:\\nlab.example.com refused\\tlab.example.com', ['lab.example.com']), 'Error:\\n<address> refused\\t<address>');
  assert.equal(shareSafe('locked by Jane.Doe@Acme.Com'), 'locked by <email>');
  // Round 9: a long redirect, any-case bearer, Basic with an accented password; a one-word server is never "Pega".
  assert.equal(shareSafe(`GET https://x.example/a?q=${'a'.repeat(2100)}/prweb/api?UserIdentifier=jane.doe`), 'GET <address>');
  assert.equal(shareSafe('"authorization":"bearer abcdefghijklmnopqrstuvwxyz"'), '"authorization":"bearer <hidden>"');
  assert.equal(shareSafe(`"Authorization":"Basic ${Buffer.from('jane:p\u00e4ssword1').toString('base64')}"`), '"Authorization":"Basic <hidden>"');
  assert.equal(shareSafe('pyLabel LIKE %41bc% at https%3A%2F%2Fx.example'), 'pyLabel LIKE %41bc% at <address>', 'only address-like encodings are decoded');
  // Round 10: when in doubt, hide. A credential after a comma or [, a capitalised password, IPs after other words,
  // a one-word server in any case and in a fetch error, %3D, a JWT after _ or -.
  for (const text of ['{grant_type=password, username=admin, password=hunter2}', 'user=admin,password=hunter2', '[password=hunter2]', 'password=Welcome', 'password%3Dhunter2', 'client_secret%3Dabc123']) assert.doesNotMatch(shareSafe(text), /hunter2|Welcome|abc123/, text);
  for (const text of ['cannot reach dev 10.0.0.5:8443', 'Pega 10.0.0.12:8443 refused', 'node 172.16.0.4']) assert.doesNotMatch(shareSafe(text), /10\.0\.0|172\.16/, text);
  const srv = hostsOf('http://pegasrv:8080/prweb');
  for (const text of ['Could not connect to pegasrv: ETIMEDOUT', 'java.net.UnknownHostException: pegasrv: Name or service not known', "{ code: 'ENOTFOUND', hostname: 'pegasrv' }", 'ENOTFOUND PEGASRV']) assert.doesNotMatch(shareSafe(text, srv), /pegasrv/i, text);
  for (const text of ['x%3DeyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJqYW5lIn0.sig', 'a_eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJqYW5lIn0.sig']) assert.doesNotMatch(shareSafe(text), /eyJ/, text);
  assert.equal(shareSafe('bearer authorization_required'), 'bearer authorization_required');
  // Round 11: a public IP in a fetch dump, in brackets, before a full stop; an email glued to a word or file ending;
  // JSON-escaped slashes; a quoted property reference kept; four numbers after a plain word count as an address.
  for (const text of ["address: '52.1.2.3', port: 443", 'lab (52.1.2.3) refused', 'Could not reach 10.0.0.5.', 'connect ETIMEDOUT 52.1.2.3.', 'Step 1.2.3.4 done']) assert.doesNotMatch(shareSafe(text), /52\.1|10\.0\.0|1\.2\.3/, text);
  assert.equal(shareSafe('Operator jane@acme.com.The record is locked'), 'Operator <email>.The record is locked');
  assert.equal(shareSafe('export-jane@acme.com.zip'), '<email>.zip');
  // Round 12: an IP glued to / _ -, an email glued to - or a digit or a word, a host after %20, %0A, %22.
  const lab12 = ['lab-x1.pegacloud.example.net'];
  for (const text of ['Connection refused: lab-x1.pegacloud.example.net/10.0.0.5:443', 'Connect to /10.0.0.5:8443 timed out', 'localhost/127.0.0.1:8080', 'node 10.0.0.5_pegaweb']) assert.doesNotMatch(shareSafe(text, lab12), /10\.0\.0|127\.0|pegacloud/, text);
  for (const text of ['Operator jane@acme.com- not found', 'Locked by jane@acme.com-admin', 'jane@acme.com2', 'jane@acme.comThe record']) assert.doesNotMatch(shareSafe(text), /jane/, text);
  for (const text of ['error_description=getaddrinfo%20ENOTFOUND%20lab-x1.pegacloud.example.net', 'x%0Alab-x1.pegacloud.example.net', 'x%22lab-x1.pegacloud.example.net%22']) assert.doesNotMatch(shareSafe(text, lab12), /pegacloud/, text);
  assert.equal(shareSafe('"password": "OperatorID.pyPassword"'), '"password": "OperatorID.pyPassword"');
  // Round 13: an unclosed or long quoted credential, a one-word server in Java's shapes, a dotted name in any case,
  // LIKE filters kept, a capitalised Pega name not cut.
  for (const text of [`{"access_token":"${'Zx9kQ2mB7a'.repeat(41)}","token_type":"bearer"}`, '{"access_token":"Zx9kQ2mB7abcdefgh']) assert.doesNotMatch(shareSafe(text), /Zx9k/, text);
  const one = hostsOf('http://pegalab:8080');
  for (const text of ['Connect to pegalab:8080 [pegalab/10.0.0.5] failed', 'Connection refused: pegalab/10.0.0.5:8080', 'Connection timed out: pegalab', "Certificate for <pegalab> doesn't match", "Host name 'pegalab'"]) assert.doesNotMatch(shareSafe(text, one), /pegalab|10\.0/, text);
  for (const text of ['Locked by Jane.Doe@Acme.Ie', 'John.Smith@Company.Tech', 'jane.doe@acme.ie-admin']) assert.doesNotMatch(shareSafe(text), /Doe|Smith|doe/, text);
  for (const text of ['pyLabel LIKE %2026%', 'CreateDateTime LIKE %2026-12%', 'Is@Risk.Indicator', 'Manager@Bank.Corp']) assert.equal(shareSafe(text), text);
  assert.equal(shareSafe('Uses @pega/cosmos-react-core with Pega', hostsOf('http://pega:8080')), 'Uses @pega/cosmos-react-core with Pega');
  // Round 14: a server IP after an encoded space or quote, a PKCE verifier; Pega expressions and packages kept.
  for (const text of ['Could%20not%20connect%20to%20192.168.1.20%3A8443', 'x%27192.168.1.20%27']) assert.doesNotMatch(shareSafe(text, ['192.168.1.20']), /192\.168/, text);
  assert.doesNotMatch(shareSafe('&code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), /dBjft/);
  for (const text of ['Expression .Qty-@Math.floor(.Total) is not valid', '.Name+@String.toUpperCase(.X)', 'lodash.debounce@4.0.8']) assert.equal(shareSafe(text), text);
  assert.equal(shareSafe('at com.pega.pegarules.Engine', hostsOf('http://pega:8080')), 'at com.pega.pegarules.Engine');
  assert.equal(shareSafe('pyLabel LIKE %2026%'), 'pyLabel LIKE %2026%');
  // Round 15.
  assert.doesNotMatch(shareSafe('error_description=Authentication+failed+for+the+operator+with+the+identifier+jane.doe%40acme.com'), /jane/);
  for (const text of ['error_description=Unable+to+connect+%28lab-xyz01.pegatrial.io%29', 'Invalid+host%2Clab-xyz01.pegatrial.io']) assert.doesNotMatch(shareSafe(text, ['lab-xyz01.pegatrial.io']), /pegatrial/, text);
  for (const text of ['UnknownHostException: pegalab.corp.local', 'jane@pegalab', '\\npegalab refused']) assert.doesNotMatch(shareSafe(text, ['pegalab']), /pegalab/, text);
  assert.doesNotMatch(shareSafe('password=My%20Pass%26word1'), /Pass|word1/);
  assert.doesNotMatch(shareSafe('code_verifier: dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), /dBjft/);
  for (const text of ['pyNote LIKE "%2026"', "LIKE '%2024 claims%'"]) assert.equal(shareSafe(text), text);
  // Round 16: any JSON \uXXXX escape, an OAuth authorization code, a suffix after a credential word, demo@pegalab/prweb.
  for (const text of ['Unable to connect to \\u0027lab.example.com\\u0027', 'Host\\u003dlab.example.com']) assert.doesNotMatch(shareSafe(text, ['lab.example.com']), /lab\.example/, text);
  for (const text of ['\\u0027pegalab\\u0027', 'demo@pegalab/prweb']) assert.doesNotMatch(shareSafe(text, ['pegalab']), /pegalab/, text);
  for (const text of ['connect ECONNREFUSED \\u002710.0.0.5:443\\u0027', '\\u0027eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJqYW5lIn0.QUJD', 'access_token\\u003dtGzv3JOkF0XG5Qx2TlKWIA', 'code=SplxlOBeZQQYbYS6WxSbIA&grant_type=authorization_code', '"code":"SplxlOBeZQQYbYS6WxSbIA9"', '/callback?code=SplxlOBeZQQYbYSWxSbIA&state=x', 'pyPwdCurrent=rules12']) assert.doesNotMatch(shareSafe(text), /10\.0\.0|eyJ|tGzv|Splx|rules12/, text);
  assert.equal(shareSafe('Error code=PEGA0001'), 'Error code=PEGA0001', 'a short error code stays');
  // Round 17: an escaped quote inside a secret, other code spellings, a public IP after node or Pega, name suffixes.
  for (const text of ['{"password":"ab\\u0022cd-hunter2"}', '{"code":"AbCd+EfGh/1234567890abcdefXYZ=="}', 'Authorization Code: 9aK2mPq7Lx0Zr4Tt8Vb1Nc3', 'auth_code=9aK2mPq7Lx0Zr4Tt8Vb1Nc3', 'Requestor on node 52.14.3.9', 'Pega 52.14.3.9', 'secret_key=wJalrXUtnFEMI', 'password-confirm=hunter2', 'pyPassword_Confirm=hunter2']) assert.doesNotMatch(shareSafe(text), /hunter2|AbCd|9aK2|52\.14|wJal/, text);
  assert.equal(shareSafe('code: MyOrg-DIYRecipe-Work-RecipeCapture'), 'code: MyOrg-DIYRecipe-Work-RecipeCapture');
  // Round 18: doubly stringified JSON, the parent domain in a certificate error, pyAuthCode, "authorization code X".
  assert.doesNotMatch(shareSafe(String.raw`{\\\"access_token\\\":\\\"abc123xyz\\\"}`), /abc123/);
  assert.doesNotMatch(shareSafe("Host: lab-x1.pegacloud.example.io. is not in the cert's altnames: DNS:*.pegacloud.example.io", ['lab-x1.pegacloud.example.io']), /pegacloud/);
  for (const text of ['pyAuthCode=AbCdEfGhIjKlMnOp12', 'The authorization code AbCdEfGhIjKlMnOp12 expired']) assert.doesNotMatch(shareSafe(text), /AbCd/, text);
  assert.equal(shareSafe("{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }"), "{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }");
  // Round 19: upper-case codes with digits, other servers of the same domain, error codes and references kept, speed.
  for (const text of ['"code":"A1B2C3D4E5F6A7B8C9D0"', 'pyAuthCode=JBSWY3DPEHPK3PXPJBSW', 'The authorization code A1B2C3D4E5F6A7B8C9D0 has expired']) assert.doesNotMatch(shareSafe(text), /A1B2|JBSW/, text);
  assert.doesNotMatch(shareSafe('altnames: DNS:*.pegacloud.example.io, DNS:pegacloud.example.io', ['lab01.acme.pegacloud.example.io']), /pegacloud/);
  assert.doesNotMatch(shareSafe('DNS:pega-prod.acme.com, DNS:*.apps.acme.com', ['pega-dev.acme.com']), /pega-prod|apps\.acme/);
  for (const text of ['Error code: StudioChecksEnterRecipeDetails', 'Error code: Pega_API_055_InvalidAssignment', 'code = .pyAddress.pyCountryCode', 'pyAuthCode = Param.AuthorizationCode']) assert.equal(shareSafe(text), text);
  // Round 20: the bare domain and its wildcard, a host before a hyphen, Node's error codes kept, Pega's docs kept.
  assert.doesNotMatch(shareSafe('altnames: DNS:*.acme.com, DNS:acme.com; CN=*.acme.com', ['pega.acme.com']), /acme/);
  assert.equal(shareSafe('pega.acme.com-node1', ['pega.acme.com']), '<address>-node1');
  for (const text of ["code: 'ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE'", "code: 'ERR_HTTP2_STREAM_CANCEL'"]) assert.equal(shareSafe(text), text);
  assert.equal(shareSafe('https://docs.pega.com/bundle/x', ['lab1.dev.pega.com']), 'https://docs.pega.com/bundle/x');
  // Round 21: error codes before . or /, siblings before a hyphen, servers under pega.com, a two-part known host.
  for (const text of ['request failed, code: ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE.', 'code: ERR_HTTP2_STREAM_CANCEL.']) assert.equal(shareSafe(text), text);
  assert.doesNotMatch(shareSafe('sso.acme.io-2 and acme.io-backup', ['lab.pegacloud.acme.io']), /acme/);
  assert.doesNotMatch(shareSafe('DNS:*.trial.pega.com, lab2.trial.pega.com', ['lab1.trial.pega.com']), /trial/);
  assert.equal(shareSafe('sso.acme.com', ['acme.com']), '<address>');
  const slashes = Date.now();
  mdText('\\'.repeat(100000));
  assert.ok(Date.now() - slashes < 500, `backslashes took ${Date.now() - slashes} ms`);
  assert.doesNotMatch(shareSafe(String.raw`{\"password\":\"My Pass word\"}`), /My Pass/, 'twice-escaped JSON');
  assert.equal(shareSafe('node 172.16.0.4 and pega 10.0.0.5'), 'node <address> and pega <address>', 'a private range is an address after any word');
  assert.equal(shareSafe('https:\\u002f\\u002flab.example.com\\u002fprweb', ['lab.example.com']), '<address>');
  assert.equal(shareSafe("authorization: 'Bearer abcd_efgh-1234567890abcdefXYZ'"), "authorization: 'Bearer <hidden>'");
  for (const text of ['"password": ".pyPassword"', 'apiKey: "Param.Key"', '"token": "D_Auth.Token"']) assert.equal(shareSafe(text), text);
  assert.equal(shareSafe('"password": "Welcome"'), '"password": <hidden>');
  assert.equal(shareSafe('StatusToken = "Open"'), 'StatusToken = <hidden>', 'without its dot a property named like a credential is hidden');
  assert.equal(shareSafe('D_Claim[ClaimToken=CT-1001]'), 'D_Claim[ClaimToken=<hidden>]', 'a parameter named like a credential is hidden; the bracket stays');
  assert.equal(shareSafe('Could not connect to Pega: timeout; UnknownHostException: pega', hostsOf('http://pega:8080')), 'Could not connect to Pega: timeout; UnknownHostException: <address>');
  // A percent-encoded redirect naming the server (round 6), and the rest of the server's address with it.
  const lab = hostsOf('https://lab.example.com/prweb');
  assert.equal(shareSafe('redirect https%3A%2F%2Flab.example.com%2Fprweb%2FPRAuth', lab), 'redirect <address>');
  assert.equal(shareSafe('GET https://lab.example.com/prweb/api/v2/cases?UserIdentifier=jane.doe', lab), 'GET <address>');
  assert.equal(shareSafe('mail jane.doe@lab.example.com', lab), 'mail <email>');
  // The rest of a query string stays; the value after an escaped quote is hidden too.
  assert.equal(shareSafe('?client_secret=abc&x=1'), '?client_secret=<hidden>&x=1');
  assert.equal(shareSafe('client_secret = "a\\"b c"'), 'client_secret = <hidden>');
});

test('the connected server is hidden by its exact host, in any form; other host names are not guessed', () => {
  const known = hostsOf('https://pega-dev.acme.se/prweb');
  assert.deepEqual(known, ['pega-dev.acme.se']);
  for (const text of ['Could not connect to pega-dev.acme.se', 'pega-dev.acme.se:8443/prweb', 'PEGA-DEV.ACME.SE refused']) assert.doesNotMatch(shareSafe(text, known), /pega-dev|acme/i, text);
  // Without a scheme, an @ or www., a name is not guessed to be a host (that hid Java classes and property paths).
  assert.equal(shareSafe('Could not connect to pega-dev.acme.se'), 'Could not connect to pega-dev.acme.se');
  assert.deepEqual(hostsOf(''), []);
  assert.deepEqual(hostsOf(undefined), []);
  // Case, user info, port and spaces are dropped; the host stays whole (round 6: these could be removed untested).
  assert.deepEqual(hostsOf(' https://Ops:pw@LAB.Example.com:8443/prweb '), ['lab.example.com']);
  assert.equal(shareSafe('at LAB.EXAMPLE.COM. and sublab.example.com.x and lab.example.community', hostsOf('https://lab.example.com/prweb')), 'at <address> and <address>.x and lab.example.community', 'another server of the same domain is hidden too');
  assert.equal(shareSafe('a (lab.example.com)', ['lab.example.com']), 'a (<address>)');
  assert.equal(shareSafe('labxexample.com', ['lab.example.com']), 'labxexample.com', 'a host is matched as text, not as a pattern');
  // A trailing dot, an accented name (punycode and typed form), an IP server.
  assert.doesNotMatch(shareSafe('refused by pega-dev.acme.se', hostsOf('https://pega-dev.acme.se./prweb')), /pega-dev/);
  const accented = hostsOf('https://P\u00e9g\u00e4.example/prweb');
  assert.equal(accented.length, 2);
  assert.doesNotMatch(shareSafe('host p\u00e9g\u00e4.example down', accented), /example/);
  assert.equal(shareSafe('Connect to 10.1.2.3:8080 refused', hostsOf('http://10.1.2.3:8080/prweb')), 'Connect to <address>:8080 refused');
  // A one-word server is hidden where it is used as a host, never as the word.
  const pega = hostsOf('http://pega:8080/prweb');
  assert.equal(shareSafe('Pega refused the rule on pega:8080 and //pega/prweb; Pega-RULES cookie', pega), 'Pega refused the rule on <address>:8080 and //<address>/prweb; Pega-RULES cookie');
  assert.equal(shareSafe('@pega/cosmos-react-core and Pega/Constellation; pega/prweb; UnknownHostException: pega', pega), '@pega/cosmos-react-core and Pega/Constellation; <address>/prweb; UnknownHostException: <address>');
  assert.equal(shareSafe('Label is available at lab/prweb', hostsOf('http://lab/prweb')), 'Label is available at <address>/prweb');
  assert.equal(shareSafe('reach pg:443', hostsOf('http://pg/prweb')), 'reach <address>:443');
});

test('Pega names, messages and versions are kept', () => {
  for (const text of [
    '.Customer.Address.City', 'Customer.Info is not a valid property', 'pyWorkPage.Claim.Info', 'D_Customer.Org', 'caseInfo.content.pyStatusWork',
    'java.net.SocketTimeoutException: Read timed out', 'com.pega.pegarules.exec.internal.util.Foo', 'index.test.ts', 'localizations.de.json',
    'Error code:400 from Pega', 'Status:404', 'pyDefault@baseclass', 'When rule Is@Risk', 'Tel:01234 567', 'Cookie: policy=accepted for the claim',
    'Basic RecipeDetails2026Version1', 'jane@corp.x1',
    // Round 6: rulesets, roles, messages after a credential word, npm and file names, versions, Pega lists, states.
    'Pega-RULES:08-04-01', 'PegaRULES:SysAdm4', 'Unexpected token: StudioRel1216TitleIsNo', '.AccessToken = .Property1234', 'SessionID=.pyID',
    'access_token: expired', 'id_token: invalid', 'client_secret: missing', '@pega/cosmos-react-core@7.0.0-build.14.0', 'react@19.0.0-rc.1',
    'icon@2x.png', 'Is@Risk.Flag', 'version 8.23.1.123', 'Chrome/131.0.0.0', 'D_List[a:1:b:2:c:3]', '&state=Resolved-Completed', '&code=A1',
    'https://docs.pega.com/bundle/x', 'forums.pega.com/t/8287',
    // Round 7: four-part versions, conditions on properties named with a credential word, OAuth error codes, "a :: b".
    'Pega Platform 8.23.1.123', 'Infinity 24.1.0.2 required', 'build 8.8.0.427', '.AuthToken = "Granted"', 'When .HasPassword = "true"',
    'pyPassword=Param.Password', 'Keystore passphrase=required', 'client_secret: invalid_client', 'a :: b',
    // Round 8: versions after from/to/server, a condition on a property without its dot.
    'Upgraded Pega Platform 8.23.1.123 to version 24.1.2.0', 'admin@MyOrg',
    // Round 9: versions starting with 10, a LIKE filter.
    'build 11.2.3.4', 'pyLabel LIKE %41bc%',  'Max length:256', 'CustomConstellation:01-01-01', 'RC-34001',
    'Rule key: Studio_Forms_Claim', 'Rule key Studio_Forms_Claim read back', 'Primary key = pyGUID', 'Sort key=Name', 'Secret: none needed',
    'Password: required field', 'Authorization: you are not allowed to update rule X', 'Unexpected token StudioRel1216TitleIsNo',
    'Basic RecipeDetails', 'Session: MotorClaims2026 ended', 'RecipeUpdateRecordedUpdateCookingDetails20261222',
    'MyOrg-MotorClaims-Work-MotorClaim-RU-20261217', 'Studio_Forms_QAOpenRecordRunner1222V2_20261222T1015', '9.48.3-3', '26.1.1',
    '@pega/cosmos-react-core@9.48.3-3', 'react@18', 'at 10:15:30 UTC', 'MYORG-MOTORCLAIMS-WORK M-12004!20261222T101500.123 GMT',
  ]) assert.equal(shareSafe(text), text);
});

test('Markdown text cannot become a link, image, heading or HTML; long runs stay fast', () => {
  const out = mdText('[pay](//evil.example/x) # h ![i](j) <img src=x> a|b');
  assert.doesNotMatch(out, /(?<!\\)[[<|]/);
  assert.match(out, /\\# h/);
  assert.equal(mdText('Studio_Forms_Claim'), 'Studio_Forms_Claim', 'underscores inside a name stay');
  assert.equal(mdText('_Draft_ a # h'), '\\_Draft\\_ a \\# h');
  assert.equal(mdText('a\\'), 'a\\\\', 'a trailing backslash cannot escape the next table pipe');
  assert.equal(mdCode('a\n```\nb'), "a\n'''\nb");
  assert.equal(mdCode('see https://x.example/y'), 'see <address>', 'code blocks are cleaned too');
  assert.equal(mdCode('on lab.example.com', ['lab.example.com']), 'on <address>');
  assert.equal(mdText('on lab.example.com', ['lab.example.com']), 'on \\<address\\>');
  assert.equal(mdText('a]b>c'), 'a\\]b\\>c');
  assert.equal(mdText('see https://docs.pega.com/x'), 'see https\\://docs.pega.com/x', 'no live link, even to Pega\u2019s docs');
  // Code, emphasis and strikethrough characters, and an @ that GFM would turn into a mailto link (round 5).
  assert.equal(mdText('`a` *b* ~c~'), '\\`a\\` \\*b\\* \\~c\\~');
  assert.equal(mdText('@pega/cosmos-react-core@9.48.3-3'), '\\@pega/cosmos-react-core\\@9.48.3-3');
  assert.equal(shareSafe('x'.repeat(9000)).length, 9000, 'nothing is cut');
  // Round 4: long runs without spaces took 8–17 s; every pattern is bounded now.
  const started = Date.now();
  for (const run of ['a'.repeat(100000), 'a.'.repeat(50000), '_'.repeat(100000), 'www.'.repeat(25000), '1'.repeat(100000), 'a@'.repeat(50000), '%'.repeat(100000), 'ab:'.repeat(33000), 'eyJ'.repeat(33334), `eyJ${'a'.repeat(50000)}.${'b'.repeat(50000)}`, 'pwd='.repeat(25000), 'token: '.repeat(14000)]) mdText(run);
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
  // A run of eyJ is one token start, not 33,000 (round 9: about a second before).
  const jwtStart = Date.now();
  mdText('eyJ'.repeat(33334));
  assert.ok(Date.now() - jwtStart < 500, `eyJ run took ${Date.now() - jwtStart} ms`);
});

test('both shared files get the connected server: the proof at Apply, the report at download', () => {
  assert.match(readFileSync(new URL('./PegaSetup.tsx', import.meta.url), 'utf8'), /setApplied\(dryRun \? null : \{[^}]*known: hostsOf\(pega\.server\)/);
  assert.match(readFileSync(new URL('./PublishedComponentsPanel.tsx', import.meta.url), 'utf8'), /reportMarkdown\(report\(\), new Date\(\), hostsOf\(loadConfig\(\)\.server\), reportedPatch\(/);
});
