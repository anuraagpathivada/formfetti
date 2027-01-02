// Builds the hosted studio in Vercel's Build Output format (.vercel/output), deployed with `vercel deploy --prebuilt`.
// What is deployed is exactly what this script builds (and what scripts/serve-hosted.mjs serves locally for tests):
//   static/            the studio (vite build, VITE_HOSTED=1)
//   functions/api/pega.func        the hosted Pega proxy (server/pega-function.ts, rules in src/hosted-proxy.ts)
//   functions/api/ai.func          AI assist with each person's own API key, sent by their browser (server/ai-function.ts)
//   functions/api/activity.func    the activity log stream (server/activity-function.ts)
//   functions/api/local-only.func  501 + a clear message for features that need the local studio
//   config.json        routes and security headers (CSP, HSTS, no framing, no sniffing)
// Needs VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (from the environment or .env.local); STUDIO_ORIGIN (the public address) pins CORS.
// PUBLISHER_ORIGIN (review F8): Publish to Pega runs in its own Vercel project, separate from the studio's
// sign-in and settings; its functions are written to .vercel-publisher/.vercel/output and the studio forwards
// /publish-template there (same page address for the browser, so the publisher's same-origin and Origin checks hold).
// Without it the publish functions stay in the studio's output (local tests, scripts/serve-hosted.mjs).
import { vendorPath } from './fetch-pega-vendor.mjs';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { packFolder } from '../server/pack.ts';
import { installFromLock, installPatch, overlayFolder } from './publish-lock.mjs';
import { isBasePatch, patchesOf } from './publish-packages.mjs';

const out = '.vercel/output';
const publisherOut = '.vercel-publisher/.vercel/output';
const env = { ...Object.fromEntries(readEnvFile('.env.local')), ...process.env };
const supabase = env.VITE_SUPABASE_URL;
if (!supabase || !env.VITE_SUPABASE_PUBLISHABLE_KEY) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (in .env.local or the environment).');
const supabaseOrigin = new URL(supabase).origin;
// The docs site (its search index): DOCS_URL, else Formfetti's own; the studio is built with the same VITE_DOCS_URL.
const docsOrigin = new URL(process.env.DOCS_URL || process.env.VITE_DOCS_URL || 'https://formfetti-docs.vercel.app').origin;
// The studio's public address (STUDIO_ORIGIN): Vercel answers static files with `Access-Control-Allow-Origin: *`
// by default; naming the studio itself keeps other sites from reading the pages from a visitor's browser.
const studioOrigin = env.STUDIO_ORIGIN ? new URL(env.STUDIO_ORIGIN).origin : null;
// The online runners (scripts/build-runner-hosted.mjs): Run in Pega, the Constellation preview, recording as the
// signed-in user. Without them the studio falls back to the local runners (npm start).
const publisher = env.PUBLISHER_ORIGIN ? new URL(env.PUBLISHER_ORIGIN).origin : '';
const runners = { 25: env.RUNNER_25_ORIGIN ? new URL(env.RUNNER_25_ORIGIN).origin : '', 26: env.RUNNER_26_ORIGIN ? new URL(env.RUNNER_26_ORIGIN).origin : '' };

function readEnvFile(file) {
  try { return readFileSync(file, 'utf8').split('\n').flatMap(line => { const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); return match ? [[match[1], match[2].replace(/^["']|["']$/g, '')]] : []; }); }
  catch { return []; }
}

rmSync(out, { recursive: true, force: true });
if (publisher) rmSync(publisherOut, { recursive: true, force: true });
/** Where the publish functions are written: the publisher's own project, else the studio's. */
const functionsOut = publisher ? publisherOut : out;
execFileSync('npx', ['vite', 'build', '--outDir', `${out}/static`, '--emptyOutDir'], { stdio: 'inherit', env: { ...process.env, VITE_HOSTED: '1', VITE_RUNNER_25_ORIGIN: runners[25], VITE_RUNNER_26_ORIGIN: runners[26], VITE_SUPABASE_URL: supabase, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY } });
// The setup helper people download for Set up in Pega (server/setup-helper.ts), pinned to this studio's address.
execFileSync(process.execPath, ['scripts/build-helper.mjs', `${out}/static/setup-helper.mjs`, studioOrigin ?? 'https://formfetti.vercel.app'], { stdio: 'inherit' });

for (const [name, entry, maxDuration = 30] of [['pega', 'server/pega-function.ts'], ['local-only', 'server/local-only-function.ts'], ['ai', 'server/ai-function.ts', 300], ['keepalive', 'server/keepalive-function.ts', 15], ['health', 'server/health-function.ts', 15], ['activity', 'server/activity-function.ts', 15]]) {
  const dir = `${out}/functions/api/${name}.func`;
  mkdirSync(dir, { recursive: true });
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: `${dir}/index.mjs`, legalComments: 'none' });
  writeFileSync(`${dir}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration }, null, 2));
}

// Publish to Pega (server/publish-function.ts): one function per Pega version, each with the DX Component Builder of
// that version and the packages the generated components bundle, installed for Vercel's Linux (cached in
// .vercel-publish-cache until the list changes). The bundler is pega-runner/scripts/bundle-template.mjs itself.

/** What goes into a publisher pack (bump PACK_RULES when it changes, so cached packs are rebuilt). */
const PACK_RULES = 'v2-no-pdf-fonts';
export const packable = rel => !/\.(map|md|markdown)$/i.test(rel) && !rel.startsWith('.bin/')
  && !rel.startsWith('@pega/dx-component-builder-sdk/tests/') && !/^@embedpdf\/fonts-[a-z]+\/fonts\//.test(rel);
/** Vercel refuses any single file over 100 MB: stop the build here instead of at deploy. */
function sizeChecked(file) {
  const size = statSync(file).size;
  if (size > 95 * 1024 * 1024) throw new Error(`${file} is ${Math.round(size / 1048576)} MB; Vercel refuses files over 100 MB. Leave more out of the pack (packable).`);
  return file;
}

for (const version of process.env.SKIP_PUBLISH ? [] : [25, 26]) {
  const cache = `.vercel-publish-cache/${version}`;
  // The locked tree (publish-locks/<v>), installed for Vercel's Linux; reused while the lock is unchanged.
  const { id: lockId, installed } = installFromLock(version, cache, ['--os=linux', '--cpu=x64', '--libc=glibc']);
  if (installed) console.log(`Installed the ${version === 26 ? '26.1' : '25.1'} component builder for Linux from its lock.`);
  const stamp = `${lockId} linux`;
  const dir = `${functionsOut}/functions/api/publish-${version}.func`;
  mkdirSync(`${dir}/studio/src`, { recursive: true });
  await build({ entryPoints: ['server/publish-function.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: `${dir}/index.mjs`, legalComments: 'none' });
  cpSync('pega-runner/scripts/bundle-template.mjs', `${dir}/bundle-template.mjs`);
  // Its guards against submitted code that would run at build time (loader requests, files outside the component).
  cpSync('pega-runner/scripts/publish-guard.mjs', `${dir}/publish-guard.mjs`);
  cpSync('pega-runner/scripts/static-css.mjs', `${dir}/static-css.mjs`);
  // Pega's starter eslint.config.mjs + tsconfig.json: the bundler lints every component with them before it builds it.
  cpSync(vendorPath('lint', String(version)), `${dir}/pega-lint/${version}`, { recursive: true });
  for (const file of ['index.css', 'styles.css']) cpSync(`src/${file}`, `${dir}/studio/src/${file}`);
  // One pack instead of ~30,000 files (Vercel refuses deployments listing that many); unpacked into /tmp on first use.
  // Source maps, readmes and the builder's own tests are left out (the unpacked size must stay well under /tmp's 512 MB).
  // Also left out: the PDF viewer's font files (@embedpdf/fonts-*/fonts, ~150 MB from Cosmos 9.47 / Infinity 26.1.2):
  // data the viewer fetches at run time, never imported by code (the packages' JavaScript only lists file names).
  const id = createHash('sha256').update(`${stamp} ${PACK_RULES}`).digest('hex').slice(0, 16);
  if (!existsSync(`${cache}/modules-${id}.pack.gz`)) writeFileSync(`${cache}/modules-${id}.pack.gz`, packFolder(`${cache}/node_modules`, packable));
  cpSync(sizeChecked(`${cache}/modules-${id}.pack.gz`), `${dir}/modules.pack.gz`);
  // Every other patch of this line: only the packages that differ from the base (Cosmos of that patch and what comes
  // with it), one small pack each, unpacked on demand by server/publish-function.ts prepareOverlay.
  mkdirSync(`${dir}/patches`, { recursive: true });
  const patchPacks = {};
  for (const patch of patchesOf(String(version)).filter(patch => !isBasePatch(patch))) {
    const { id: patchLock } = installPatch(patch, cache, ['--os=linux', '--cpu=x64', '--libc=glibc']);
    const patchId = createHash('sha256').update(`${stamp} ${patchLock} ${PACK_RULES}`).digest('hex').slice(0, 16);
    const file = `${cache}/patches/${patch}-${patchId}.pack.gz`;
    if (!existsSync(file)) writeFileSync(file, packFolder(overlayFolder(cache, patch), packable));
    cpSync(sizeChecked(file), `${dir}/patches/${patch}.pack.gz`);
    patchPacks[patch] = patchId;
  }
  writeFileSync(`${dir}/pack.json`, JSON.stringify({ id, patches: patchPacks }));
  writeFileSync(`${dir}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 300, memory: 2048, environment: { PUBLISH_SDK: String(version) } }, null, 2));
}

export const securityHeaders = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    // The studio and its canvas set many inline styles (themes, positions); no inline scripts are allowed. Google Fonts
    // only for a web font a design picks (Style → Type, the canvas); the studio's own fonts are bundled (src/fonts.css).
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    // The setup helper on the person's own computer (server/setup-helper.ts) for Set up in Pega; Google Fonts for the
    // font package for Pega (src/pega-font-package.ts: the stylesheet, then the WOFF2 files; no credentials are sent).
    // The docs site's search index (Studio guide → Ask the docs).
    `connect-src 'self' ${supabaseOrigin} http://127.0.0.1:5199 https://fonts.googleapis.com https://fonts.gstatic.com ${docsOrigin}`,
    // Preview frames (srcdoc/blob), the runners' Constellation preview (online, else local), the opt-in live map.
    `frame-src 'self' blob: data: ${runners[25] || 'http://localhost:3502'} ${runners[26] || 'http://localhost:3503'} https://www.openstreetmap.org`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; '),
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // Run in Pega opens the runner window and talks to it with postMessage, so popups keep their opener.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  ...(studioOrigin ? { 'Access-Control-Allow-Origin': studioOrigin, Vary: 'Origin' } : {}),
};
// The component sandbox may evaluate component code but never connect anywhere, and only the studio may frame it
// (it runs in a frame with sandbox="allow-scripts", so its origin is opaque: the studio's address is named explicitly).
export const sandboxHeaders = {
  'Content-Security-Policy': [
    // The page sandboxes itself: an opaque origin even if a page frames it without the sandbox attribute.
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'self' ${studioOrigin || ''} 'unsafe-eval'`.replace(/\s+/g, ' '),
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com data:",
    // Component pictures are data: URLs (uploads); no outside address, so a component cannot signal out by loading one.
    "img-src data: blob:",
    "connect-src 'none'",
    // The studio, and the runners (Run in Pega draws your React components in this frame).
    `frame-ancestors 'self' ${studioOrigin || ''} ${runners[25]} ${runners[26]}`.replace(/\s+/g, ' ').trim(),
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const config = {
  version: 3,
  // Daily at 06:00 UTC: keeps the free Supabase project from pausing (server/keepalive-function.ts).
  crons: [{ path: '/api/keepalive', schedule: '0 6 * * *' }],
  routes: [
    { src: '/component-sandbox.html', headers: sandboxHeaders, continue: true },
    { src: '/((?!component-sandbox\\.html).*)', headers: securityHeaders, continue: true },
    // Static, public scripts and styles; the component sandbox (opaque origin) loads them with CORS.
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' }, continue: true },
    { src: '/pega/(.*)', dest: '/api/pega?__path=$1' },
    { src: '/ai/(.*)', dest: '/api/ai?__path=$1' },
    { src: '/publish-template/26\\.1', dest: `${publisher}/api/publish-26` },
    { src: '/publish-template(?:/25\\.1)?', dest: `${publisher}/api/publish-25` },
    // The activity log (server/activity-function.ts): the same address as the local studio's (src/activity-server.ts).
    { src: '/activity-log', dest: '/api/activity' },
    { src: '/((?:backup|runner-payload)(?:/.*)?)', dest: '/api/local-only?__path=$1' },
    { src: '/api/keepalive', dest: '/api/keepalive' },
    { src: '/api/health', dest: '/api/health' },
    { src: '/api/publish-(25|26)/health', dest: `${publisher}/api/publish-$1?__health=1` },
    { src: '/api/(.*)', status: 404, dest: '/404' },
    { handle: 'filesystem' },
    // A file that is not part of this version is "not found", never the start page served as a script.
    { src: '/assets/(.*)', status: 404, dest: '/404' },
    { src: '/(.*)', dest: '/index.html' },
  ],
};
writeFileSync(`${out}/config.json`, JSON.stringify(config, null, 2));
if (publisher) {
  // The publisher project serves its two functions and nothing else; no page, no framing, never cached.
  const headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };
  writeFileSync(`${publisherOut}/config.json`, JSON.stringify({ version: 3, routes: [
    { src: '/(.*)', headers, continue: true },
    { src: '/api/publish-(25|26)', dest: '/api/publish-$1' },
    { src: '/api/publish-(25|26)/health', dest: '/api/publish-$1?__health=1' },
    { src: '/(.*)', status: 404, dest: '/404' },
  ] }, null, 2));
  console.log(`Publisher build ready in ${publisherOut} (studio forwards /publish-template to ${publisher}).`);
}
console.log(`Hosted build ready in ${out} (Supabase ${supabaseOrigin}; runners ${runners[25] || 'local'}, ${runners[26] || 'local'}).`);
