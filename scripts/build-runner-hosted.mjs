// Builds an online Pega runner (Run in Pega, the Constellation preview, recording as the signed-in user) in Vercel's
// Build Output format, deployed with `vercel deploy --prebuilt` from .vercel-runner-<25|26>:
//   static/                     the page before the runner (server/runner-gate.ts) and the licence texts: open to anyone
//   static/<random>/            the runner (webpack production build with --env hosted: it trusts only STUDIO_ORIGIN), with
//                               Pega's components: reached only through the route that asks for the pass (__Host-runner-files)
//   functions/api/runner.func   server/runner-function.ts: runner ticket session, design pickup and the Pega relay
//   config.json                 routes and security headers
// Usage: STUDIO_ORIGIN=https://… RUNNER_ORIGIN=https://… node scripts/build-runner-hosted.mjs 25|26 [--skip-webpack]
// The runner is on its own address on purpose: Pega's scripts run in it, and they never share a page (or storage)
// with the studio's sign-in.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { build } from 'esbuild';
import { RUNNER_FILES_COOKIE } from '../src/hosted-proxy.ts';
import runnerPolicy from '../pega-runner/runner-policy.cjs';

const version = process.argv[2] === '26' ? 26 : process.argv[2] === '25' ? 25 : null;
if (!version) throw new Error('Usage: node scripts/build-runner-hosted.mjs 25|26 [--skip-webpack]');
const origin = name => {
  const value = process.env[name];
  if (!value || !/^https?:\/\/[^/]+$/.test(value)) throw new Error(`Set ${name} (https://host, no path).`);
  return value;
};
const studio = origin('STUDIO_ORIGIN');
const runner = origin('RUNNER_ORIGIN');
const out = `.vercel-runner-${version}/.vercel/output`;

if (!process.argv.includes('--skip-webpack')) {
  execFileSync('npx', ['webpack', '--mode=production', '--env', 'hosted', ...(version === 26 ? ['--env', 'sdk=26'] : [])],
    { cwd: 'pega-runner', stdio: 'inherit', env: { ...process.env, STUDIO_ORIGIN: studio } });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Pega's components are licensed for use with Pega software only: nothing of the runner stands at an address anyone can open.
// Its files are in a folder with a random name, new at every build; only requests with the pass are sent there (config.json).
const locked = `f-${randomBytes(24).toString('hex')}`, filesSecret = randomBytes(32).toString('hex');
// Vercel compresses on its own: the build's pre-compressed copies are left out.
cpSync(`pega-runner/dist-hosted-${version}`, `${out}/static/${locked}`, { recursive: true, filter: source => !/\.(gz|br)$/.test(source) });
// Pega's packages may be passed on only with a copy of their licence (Cosmos License and ConstellationJS Engine License,
// section 4): the texts this runner's own packages carry, readable at /licenses/<name>.txt.
{
  const packages = version === 26 ? 'pega-runner/sdk26/node_modules/@pega' : 'pega-runner/node_modules/@pega';
  mkdirSync(`${out}/static/licenses`, { recursive: true });
  const shipped = ['cosmos-react-core', 'cosmos-react-work', 'cosmos-react-rte', 'cosmos-react-social', 'cosmos-react-condition-builder', 'constellationjs', 'react-sdk-components', 'react-sdk-overrides', 'auth'];
  const found = shipped.filter(name => existsSync(`${packages}/${name}/LICENSE`));
  for (const required of ['cosmos-react-core', 'constellationjs', 'react-sdk-components', 'auth']) if (!found.includes(required)) throw new Error(`No LICENSE in ${packages}/${required}: the runner may not be served without it.`);
  for (const name of found) cpSync(`${packages}/${name}/LICENSE`, `${out}/static/licenses/pega-${name}.txt`);
  for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES']) cpSync(`pega-runner/${file}`, `${out}/static/licenses/runner-${file.toLowerCase()}.txt`);
  writeFileSync(`${out}/static/licenses/index.txt`, ['Licences of the software in this Pega runner.', 'Cosmos and the ConstellationJS engine are Pegasystems software, licensed for use only with Pegasystems Software.', '', ...found.map(name => `@pega/${name}: /licenses/pega-${name}.txt`), 'Runner (based on Pega\'s React SDK): /licenses/runner-license.txt', 'Other parts: /licenses/runner-third-party-notices.txt', ''].join('\n'));
}
// The 26.1 sign-in loads bootstrap-shell.js only if it matches the integrity written into index.html (a minified or
// otherwise changed copy is refused by the browser and the runner hangs on "Signing in"). Fail the build instead.
{
  const html = readFileSync(`${out}/static/${locked}/index.html`, 'utf8');
  const expected = /"(sha384-[A-Za-z0-9+/=]+)"\}\}<\/script>/.exec(html)?.[1];
  if (expected) {
    const actual = `sha384-${createHash('sha384').update(readFileSync(`${out}/static/${locked}/constellation/bootstrap-shell.js`)).digest('base64')}`;
    if (actual !== expected) throw new Error(`bootstrap-shell.js does not match its integrity in index.html (${actual} ≠ ${expected}).`);
  }
}

writeFileSync(`${out}/static/${locked}/files-ready.txt`, 'ready\n');
cpSync(`${out}/static/licenses`, `${out}/static/${locked}/licenses`, { recursive: true });
await build({ entryPoints: ['server/runner-gate.ts'], bundle: true, platform: 'browser', format: 'iife', target: 'es2022', outfile: `${out}/static/gate.js`, legalComments: 'none', define: { __STUDIO_ORIGIN__: JSON.stringify(studio) } });
writeFileSync(`${out}/static/gate.html`, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Formfetti runner</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:48px 24px;color:#18181b;background:#fff}p{max-width:480px;margin:0 auto;text-align:center}</style><script defer src="/gate.js"></script></head><body><p id="message" role="status">Opening the Pega runner…</p></body></html>\n');

const dir = `${out}/functions/api/runner.func`;
mkdirSync(dir, { recursive: true });
await build({ entryPoints: ['server/runner-function.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: `${dir}/index.mjs`, legalComments: 'none', define: { __RUNNER_FILES_SECRET__: JSON.stringify(filesSecret) } });
writeFileSync(`${dir}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2));

// Scripts the runner pages may run: their own files, Pega's CDN (pega-runner/runner-policy.cjs), the inline scripts in
// the built pages (the 26.1 SRI import map; by hash) and eval (Pega's loader evaluates the components it fetches).
// Report-only (review F10): narrowed so the console lists every load an enforced policy would stop; why it is not
// enforced yet and the policy to enforce are in runner-policy.cjs.
const inlineHashes = ['index.html', 'preview.html'].flatMap(page => {
  let html = '';
  try { html = readFileSync(`${out}/static/${locked}/${page}`, 'utf8'); } catch { return []; }
  return [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].filter(match => match[1].trim())
    .map(match => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
});
const runnerScriptPolicy = runnerPolicy.runnerScriptPolicy(inlineHashes);
// Enforced on the 26.1 runner since 2026-12-05 (review F10): a live Run in Pega on 26.1.1 (sign-in, start-up, case
// creation, data pages, Submit, the next step) loaded scripts only from the runner itself and reported no violation (the
// 26.1 runner serves Pega's constellation-core itself). The 25.1 runner stays report-only until a 25.1 server proves it.
const enforceScripts = runnerPolicy.ENFORCED_VERSIONS.includes(version);
// script-src plus the frame and base rules in ONE enforced policy (two policies would both have to allow a load).
const scriptDirectives = runnerScriptPolicy.split(';').map(part => part.trim()).filter(part => part.startsWith('script-src'));
// What the runner pages may frame: your React components run in the studio's sandbox page, design snapshots (srcdoc),
// blob/data previews and the opt-in live map. A sandboxed component that navigates its frame to an outside address
// (to carry the case's values out) is refused.
export const runnerFramePolicy = `frame-src 'self' blob: data: ${studio} https://www.openstreetmap.org`;
const base = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Access-Control-Allow-Origin': runner,
  Vary: 'Origin',
  // Only the studio may show the preview page in a frame; nothing may frame the runner itself.
  'Content-Security-Policy': [`frame-ancestors 'none'`, runnerFramePolicy, ...(enforceScripts ? scriptDirectives : []), "base-uri 'self'", "object-src blob:"].join('; '),
  'X-Frame-Options': 'DENY',
  ...(enforceScripts ? {} : { 'Content-Security-Policy-Report-Only': runnerScriptPolicy }),
};
const preview = { 'Content-Security-Policy': [`frame-ancestors ${studio}`, runnerFramePolicy, ...(enforceScripts ? scriptDirectives : []), "base-uri 'self'", "object-src blob:"].join('; '), 'X-Frame-Options': '' };
// The exact value (`eq`): a pass from an earlier build, or a made-up one, is no pass.
const pass = [{ type: 'cookie', key: RUNNER_FILES_COOKIE, value: { eq: filesSecret } }];
const FILES = '(?:js|css|json|map|png|svg|jpg|gif|woff2?|ttf|ico|txt|html|md|ts)';
const config = {
  version: 3,
  routes: [
    { src: '/(.*)', headers: base, continue: true },
    { src: '/preview\\.html', headers: preview, continue: true },
    { src: '/api/health', dest: '/api/runner?__route=health' },
    { src: '/runner-session', dest: '/api/runner?__route=session' },
    { src: '/runner-payload', dest: '/api/runner?__route=payload' },
    { src: '/pega-token', dest: '/api/runner?__route=token' },
    { src: '/pega/(.*)', dest: '/api/runner?__route=pega&__path=$1' },
    { src: '/runner-log', status: 204 },
    { src: '/api/(.*)', status: 404, dest: '/404' },
    // With the pass: the runner's own files; an address without a file name is its start page.
    { src: `/(.*\\.${FILES})`, has: pass, dest: `/${locked}/$1` },
    { src: '/(?:.*)', has: pass, dest: `/${locked}/index.html` },
    { handle: 'filesystem' },
    // A missing script or asset is "not found", never the start page.
    { src: '/(.*)\\.(js|css|json|map|png|svg|jpg|gif|woff2?|ttf|ico|txt)', status: 404, dest: '/404' },
    // Without it, every page is the one that asks for it.
    { src: '/(.*)', dest: '/gate.html' },
  ],
};
writeFileSync(`${out}/config.json`, JSON.stringify(config, null, 2));
console.log(`Online runner ${version} ready in ${out} (studio ${studio}, runner ${runner}).`);
