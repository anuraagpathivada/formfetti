/**
 * Strict-CSP browser check (product direction step 2): every kind of component the studio publishes into Pega
 * (scripts/dx-samples.ts lintPackages) is bundled with Pega's own package versions (.publish-modules/<version>) and
 * mounted in Chrome under a strict content security policy like Pega's: styles only with the page's nonce (handed to
 * styled-components through __webpack_nonce__, as Pega's create-nonce does), no inline style attributes, no outside
 * fonts or stylesheets, scripts only from the page itself. It fails on:
 *   - any policy violation (an un-nonced <style>, a style="" attribute, a Google Fonts link, an inline script …),
 *   - any <iframe> (picture frames with srcdoc are not allowed in Pega's strict mode),
 *   - a render error or an empty render.
 * Usage: node --experimental-strip-types scripts/csp-check.ts [--version 25|26] [--only <substring>] [--json] [--strict] [--shots <dir>]
 * Needs Chrome (or Edge, or CHROME_PATH). Bundles land in the system temp folder (constellation-csp-check).
 */
import { createServer } from 'node:http';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { lintPackages } from './dx-samples.ts';
import type { Sample } from './dx-samples.ts';

const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const arg = (name: string) => { const at = argv.indexOf(name); return at >= 0 ? argv[at + 1] : undefined; };
const version = arg('--version') ?? '26';
const only = arg('--only');
const shots = arg('--shots');
const modules = path.join(root, '.publish-modules', version, 'node_modules');
if (!existsSync(modules)) { console.error(`csp-check: ${modules} is missing; run npm run setup:publish first.`); process.exit(2); }
// Outside the repository: inside it, imports would resolve the studio's own React 19 before Pega's React 18.
// The newest patch of the line (its overlay holds only the packages that differ), so every version-gated kind builds.
const patches = path.join(root, '.publish-modules', version, 'patches');
const newest = existsSync(patches) ? readdirSync(patches).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() : undefined;
const overlay = newest ? [path.join(patches, newest, 'node_modules')] : [];
const out = path.join(tmpdir(), 'constellation-csp-check', version);
const NONCE = 'studiocspcheck';
const POLICY = [
  "default-src 'self'", "script-src 'self'", `style-src 'self' 'nonce-${NONCE}'`, "img-src 'self' data: blob: https:",
  "font-src 'self' data:", "connect-src 'self'", "frame-src 'self'", "media-src 'self' https:", "object-src 'none'", "base-uri 'self'",
].join('; ');

export interface CspResult { component: string; type: string; violations: string[]; frames: number; error: string; empty: boolean; skipped?: string }

const harness = `import { createRoot } from 'react-dom/client';
import Component from './index';
import { configProps, getPConnect } from './mock';
const props = { ...configProps, getPConnect } as any;
createRoot(document.getElementById('root')!).render(<Component {...props} />);
`;

async function bundle(sample: Sample): Promise<string> {
  const dir = path.join(out, sample.componentKey);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(sample.files)) writeFileSync(path.join(dir, name), text);
  writeFileSync(path.join(dir, 'csp-harness.tsx'), harness);
  // The compiled Tailwind utilities of the static parts, filled in exactly as the bundler does (bundle-template.mjs).
  if (sample.files['static-markup.json'] && sample.files['static-markup.ts']) {
    const { compile } = await import(pathToFileURL(path.join(root, 'node_modules/@tailwindcss/node/dist/index.mjs')).href);
    const { scopeCss } = await import(pathToFileURL(path.join(root, 'pega-runner/scripts/static-css.mjs')).href);
    const css = readFileSync(path.join(root, 'src', 'index.css'), 'utf8').replace(/@import "\.\/[\w-]+\.css" layer\(studio\);/g, '');
    const compiler = await compile(css, { base: root, onDependency() {} });
    const parts = JSON.parse(sample.files['static-markup.json']) as Record<string, { html: string }>;
    const candidates = [...Object.values(parts).map(part => part.html).join('\n').matchAll(/class="([^"]*)"/g)].flatMap(match => match[1].split(/\s+/));
    const utilities = scopeCss(compiler.build(candidates), '.studio-static');
    writeFileSync(path.join(dir, 'static-markup.ts'), sample.files['static-markup.ts'].replace(/^export const STATIC_UTILITIES = ".*";$/m, () => `export const STATIC_UTILITIES = ${JSON.stringify(utilities)};`));
  }
  // Companion components (live data widgets, range Fields…) ship without a mock: props from config.json's defaults.
  if (!sample.files['mock.ts']) {
    const config = JSON.parse(sample.files['config.json'] ?? '{}') as { properties?: { name?: string; defaultValue?: unknown }[] };
    const props = Object.fromEntries((config.properties ?? []).filter(item => item.name && item.defaultValue !== undefined).map(item => [item.name, item.defaultValue]));
    writeFileSync(path.join(dir, 'mock.ts'), `export const configProps = ${JSON.stringify(props)};
const pConnect = {
  getContextName: () => 'app/primary_1', getValue: () => undefined, getStateProps: () => ({}), getConfigProps: () => configProps,
  getInheritedProps: () => ({}), getChildren: () => [], getRawMetadata: () => ({}), resolveConfigProps: (props: Record<string, unknown>) => props,
  getActionsApi: () => ({ updateFieldValue: () => {}, triggerFieldChange: () => {} }),
  getValidationApi: () => ({ validate: () => ({ status: true, message: '' }) }),
  getLocalizationService: () => ({ getLocalizedText: (text: string) => text }),
};
export const getPConnect = () => pConnect;
`);
  }
  await build({
    entryPoints: [path.join(dir, 'csp-harness.tsx')], bundle: true, outfile: path.join(dir, 'bundle.js'), format: 'iife',
    jsx: 'automatic', nodePaths: [...overlay, modules], logLevel: 'silent', target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.svg': 'text', '.woff2': 'dataurl' },
  });
  return dir;
}

const page = `<!doctype html><html><head><meta charset="utf-8"><title>CSP check</title>
<script src="probe.js"></script></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`;
// Runs first: collects every violation and hands styled-components the nonce the way Pega's page does.
const probe = `window.__violations = [];
document.addEventListener('securitypolicyviolation', e => window.__violations.push(e.violatedDirective + ' ← ' + (e.blockedURI || 'inline') + (e.sample ? ' (' + e.sample.slice(0, 60) + ')' : '')));
window.__webpack_nonce__ = '${NONCE}';`;

async function launch() {
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH });
  try { return await chromium.launch({ channel: 'chrome' }); } catch { return chromium.launch({ channel: 'msedge' }); }
}

export async function cspCheck(samples: Sample[]): Promise<CspResult[]> {
  // Each sample has its own folder and address (/<number>/), so several are checked at once.
  const folders: string[] = [];
  const server = createServer((request, response) => {
    const [, number, file] = /^\/(\d+)\/([\w.]*)$/.exec((request.url ?? '/').split('?')[0]) ?? [];
    const url = `/${file ?? '?'}`;
    const headers = { 'content-security-policy': POLICY, 'cache-control': 'no-store' };
    if (url === '/') { response.writeHead(200, { ...headers, 'content-type': 'text/html' }); response.end(page); return; }
    if (url === '/probe.js') { response.writeHead(200, { ...headers, 'content-type': 'text/javascript' }); response.end(probe); return; }
    if (url === '/bundle.js') { response.writeHead(200, { ...headers, 'content-type': 'text/javascript' }); response.end(readFileSync(path.join(folders[Number(number)], 'bundle.js'))); return; }
    response.writeHead(404, headers); response.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const browser = await launch();
  const results: CspResult[] = [];
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < samples.length; index = next++) {
      const sample = samples[index];
      const result: CspResult = { component: sample.componentKey, type: sample.type, violations: [], frames: 0, error: '', empty: false };
      results[index] = result;
      try { folders[index] = await bundle(sample); } catch (error) {
        const text = String((error as Error).message);
        // A sample that uses a Cosmos component this Pega line does not have yet (the studio refuses it before publishing
        // to such a server: src/pega-requirements.ts) is skipped, not failed.
        if (/No matching export in "[^"]*@pega\/cosmos-react-/.test(text)) { result.skipped = 'uses a component this Pega version does not have'; continue; }
        result.error = `bundle: ${text.slice(0, 300)}`;
        continue;
      }
      const context = await browser.newContext();
      const tab = await context.newPage();
      const console: string[] = [];
      tab.on('console', message => { if (/Content.Security.Policy/i.test(message.text())) console.push(message.text().slice(0, 200)); });
      tab.on('pageerror', error => { result.error ||= String(error.message).slice(0, 300); });
      await tab.goto(`http://127.0.0.1:${port}/${index}/`);
      await tab.waitForTimeout(1500);
      if (shots) { mkdirSync(shots, { recursive: true }); await tab.setViewportSize({ width: 1100, height: 900 }); await tab.screenshot({ path: path.join(shots, `${sample.componentKey}.png`), fullPage: true }); }
      const seen = await tab.evaluate(() => ({ violations: (window as unknown as { __violations: string[] }).__violations, frames: document.querySelectorAll('iframe').length, text: document.getElementById('root')?.innerHTML.length ?? 0 }));
      result.violations = [...new Set([...seen.violations, ...console.filter(text => !seen.violations.some(found => text.includes(found.split(' ')[0])))])];
      result.frames = seen.frames;
      result.empty = seen.text === 0;
      await context.close();
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(4, samples.length) }, worker)); } finally {
    // Chrome does not always report that it closed (seen 2026-12-29): the results do not wait for it.
    await Promise.race([browser.close(), new Promise(resolve => { setTimeout(resolve, 5000); })]);
    server.close(); server.closeAllConnections();
  }
  return results;
}

const failed = (result: CspResult) => !result.skipped && (result.violations.length > 0 || result.frames > 0 || !!result.error || result.empty);

if (import.meta.main) {
  const samples = lintPackages().filter(sample => !only || sample.componentKey.includes(only));
  const results = await cspCheck(samples);
  if (argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
  else for (const result of results) {
    if (result.skipped) { console.log(`skip ${result.component}: ${result.skipped}`); continue; }
    if (!failed(result)) { console.log(`ok   ${result.component}`); continue; }
    console.log(`FAIL ${result.component} (${result.type})${result.error ? ` error: ${result.error}` : ''}${result.empty ? ' empty render' : ''}${result.frames ? ` ${result.frames} iframe(s)` : ''}`);
    for (const violation of result.violations.slice(0, 6)) console.log(`       ${violation}`);
    if (result.violations.length > 6) console.log(`       … ${result.violations.length - 6} more`);
  }
  const bad = results.filter(failed).length;
  const skipped = results.filter(result => result.skipped).length;
  console.log(`csp-check (Pega ${version}): ${results.length - bad - skipped} of ${results.length - skipped} components pass under a strict policy${skipped ? ` (${skipped} skipped: they need a newer Pega)` : ''}.`);
  process.exit(argv.includes('--strict') && bad ? 1 : 0);
}
