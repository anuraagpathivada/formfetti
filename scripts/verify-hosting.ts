// Builds an exported case type app with its own Dockerfile and checks the running container: links, files, security
// headers, what is forwarded to Pega (a stand-in with its own certificate) and that an unknown certificate is refused.
// Needs Docker, openssl and npm. Usage: npm run verify:hosting [-- <folder of an exported app>]
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createDesign } from '../src/studio.ts';
import { addStep, createFlow, createStep } from '../src/flow.ts';
import { exportFlowApp } from '../src/flow-export.ts';
import { SECURITY_HEADERS } from '../src/hosting-export.ts';

const TAG = 'formfetti-hosting-check';
const given = process.argv[2];
const temp = mkdtempSync(join(tmpdir(), 'studio-hosting-'));
const dir = given ? resolve(given) : join(temp, 'app');
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const started: string[] = [];
let failed = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(seen)}`}`); };

const calls: { method?: string; url?: string; host?: string; auth?: string; match?: string; body: string; cookie?: string; forwardedHost?: unknown; forwardedFor?: unknown }[] = [];
try {
  if (!given) {
    let flow = createFlow('Hosting check', 'ORG-App-Work-Check');
    flow = addStep(flow, flow.stages[0].id, createStep('Enter', 'assignment', 'a', 'Enter'));
    for (const [name, text] of Object.entries(exportFlowApp(flow, { a: createDesign('blank') }))) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
    if (/"ui:add"/.test(exportFlowApp(flow, { a: createDesign('blank') })['package.json'])) {
      execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, stdio: 'inherit' });
      execFileSync('npm', ['run', 'ui:add', '--', '--yes', '--overwrite'], { cwd: dir, stdio: 'inherit' });
    }
    // A developer's own settings must stay out of the image.
    writeFileSync(join(dir, '.env.local'), 'VITE_PEGA_TOKEN=token-leak-check\n');
  }
  // The stand-in for Pega, with a certificate for the name the container knows this computer by.
  const host = 'host.docker.internal';
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', join(temp, 'key.pem'), '-out', join(temp, 'cert.pem'), '-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`], { stdio: 'ignore' });
  const pega = createServer({ key: readFileSync(join(temp, 'key.pem')), cert: readFileSync(join(temp, 'cert.pem')) }, (request, response) => {
    let body = ''; request.on('data', part => { body += part; }).on('end', () => {
      calls.push({ method: request.method, url: request.url, host: request.headers.host, auth: request.headers.authorization, match: String(request.headers['if-match'] ?? ''), body, cookie: request.headers.cookie, forwardedHost: request.headers['x-forwarded-host'], forwardedFor: request.headers['x-forwarded-for'] });
      response.writeHead(200, { 'Content-Type': 'application/json', ETag: '"e1"', 'Set-Cookie': 'JSESSIONID=1' }).end(JSON.stringify({ long: 'x'.repeat(5000) }));
    });
  });
  await new Promise<void>(done => pega.listen(0, '0.0.0.0', done));
  const port = (pega.address() as { port: number }).port;
  const server = `https://${host}:${port}/prweb/app/myapp`;

  const refused = spawnSync('docker', ['build', '-q', dir], { encoding: 'utf8' });
  check('the build stops without the Pega address', refused.status !== 0 && /VITE_PEGA_SERVER/.test(refused.stderr), refused.stderr.slice(-300));
  const built = spawn('docker', ['build', '-t', TAG, '--build-arg', `VITE_PEGA_SERVER=${server}/`, '--build-arg', 'VITE_PEGA_CLIENT_ID=public-client', dir], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = ''; built.stderr.on('data', part => { log += part; });
  if (await new Promise(done => built.on('close', done)) !== 0) { console.error(log.slice(-3000)); throw new Error('docker build failed'); }

  const run = async (...extra: string[]) => {
    const id = docker('run', '-d', '--read-only', '--tmpfs', '/tmp', '--tmpfs', '/etc/nginx/conf.d:uid=101', '--cap-drop', 'ALL', '--add-host', `${host}:host-gateway`, '-p', '127.0.0.1::8080', ...extra, TAG);
    started.push(id);
    const base = `http://${docker('port', id, '8080').split('\n')[0]}`;
    for (let i = 0; i < 40; i += 1) { try { if ((await fetch(`${base}/healthz`)).ok) return { id, base }; } catch { /* starting */ } await new Promise(done => setTimeout(done, 250)); }
    throw new Error(`The container did not start: ${docker('logs', id)}`);
  };
  const [{ id, base }, unknown] = await Promise.all([run('-v', `${join(temp, 'cert.pem')}:/etc/ssl/certs/ca-certificates.crt:ro`), run()]);

  for (const path of ['/', '/case/RC-1', '/case/MYORG-APP-WORK%20RC-1', '/assignment/ASSIGN-WORKLIST%20X!FLOW']) {
    const answer = await fetch(base + path); const html = await answer.text();
    check(`${path} opens the app with every security header`, answer.status === 200 && html.includes('id="root"') && SECURITY_HEADERS.every(([name, value]) => answer.headers.get(name) === value) && answer.headers.get('cache-control') === 'no-cache', [answer.status, Object.fromEntries(answer.headers)]);
  }
  const script = /src="(\/assets\/[^"]+)"/.exec(await (await fetch(base)).text())![1];
  const asset = await fetch(base + script); const code = await asset.text();
  check('scripts are kept for a year, with the headers', /immutable/.test(asset.headers.get('cache-control') ?? '') && !!asset.headers.get('content-security-policy'));
  check("a developer's token is not in the app", !code.includes('token-leak-check'));
  check('the address and the client ID are in the app', code.includes(server) && code.includes('public-client'));
  for (const path of ['/assets/none.js', '/.env.local', '/.git/config', '/pega-oauth/authorize', '/pega-oauth/revoke']) check(`${path} is not found`, (await fetch(base + path)).status === 404);

  const answer = await fetch(`${base}/pega-api/cases/MYORG%20RC-1/actions/A%2FB?viewType=page&x=a%20b`, { method: 'PATCH', headers: { Authorization: 'Bearer t', 'If-Match': '"v1"', 'Accept-Encoding': 'gzip', Cookie: 'a=b', 'X-Forwarded-Host': 'made-up', 'X-Forwarded-For': '6.6.6.6' }, body: '{"a":1}' });
  const call = calls.at(-1);
  check('a call reaches Pega unchanged: method, address, token, version and body', call?.method === 'PATCH' && call.url === '/prweb/app/myapp/api/application/v2/cases/MYORG%20RC-1/actions/A%2FB?viewType=page&x=a%20b' && call.host === `${host}:${port}` && call.auth === 'Bearer t' && call.match === '"v1"' && call.body === '{"a":1}', call);
  check("Pega's version header comes back", answer.headers.get('etag') === '"e1"', Object.fromEntries(answer.headers));
  check("no cookie or made-up address reaches Pega", !call?.cookie && !call?.forwardedHost && !String(call?.forwardedFor).includes('6.6.6.6'), call);
  check("Pega's answer cannot act as a page of the app", /sandbox/.test(answer.headers.get('content-security-policy') ?? '') && answer.headers.get('x-content-type-options') === 'nosniff' && !answer.headers.get('set-cookie'), Object.fromEntries(answer.headers));
  check('scripts are compressed', (await fetch(base + new URL(asset.url).pathname, { headers: { 'Accept-Encoding': 'gzip' } })).headers.get('content-encoding') === 'gzip');
  await fetch(`${base}/pega-api/data_views/.hidden`);
  check('a name that starts with a dot reaches Pega', calls.at(-1)?.url?.endsWith('/data_views/.hidden') === true, calls.at(-1)?.url);
  await fetch(`${base}/pega-oauth/token`, { method: 'POST', body: 'code=1' });
  check('the sign-in code goes to the token address', calls.at(-1)?.url === '/prweb/PRRestService/oauth2/v1/token' && calls.at(-1)?.body === 'code=1', calls.at(-1));
  const before = calls.length;
  // curl, because fetch cleans such an address before sending it.
  for (const path of ['/pega-api/../pega-api/cases', '/pega-api/..;/x', '/pega-api/a;b/x', '/pega-api/%2e%2e/pega-api/x', '/pega-api/a%2F..%2Fx']) {
    const climb = execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '--path-as-is', `${base}${path}`], { encoding: 'utf8' });
    check(`${path} is refused`, climb === '400' && calls.length === before, climb);
  }
  const bad = await fetch(`${unknown.base}/pega-api/cases`);
  check('a certificate nobody vouches for is refused', bad.status === 502 && calls.length === before, bad.status);
  check('it does not run as root', docker('exec', id, 'id', '-u') !== '0');
  pega.close();
} finally {
  if (started.length) docker('rm', '-f', ...started);
  spawnSync('docker', ['rmi', '-f', TAG], { stdio: 'ignore' });
  rmSync(temp, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : '\nThe exported app can be hosted: every check passed.');
process.exit(failed ? 1 : 0);
