#!/usr/bin/env node
/**
 * Smoke test for the launcher (used by CI on Windows and Linux): starts `node scripts/dev.mjs <which>`,
 * waits until the studio (and runner) answer, checks the AI endpoint and the preview page, then stops everything.
 *
 *   node scripts/smoke-dev.mjs studio|all
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const which = process.argv[2] === 'all' ? 'all' : 'studio';
const child = spawn(process.execPath, [path.join(root, 'scripts', 'dev.mjs'), which], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
child.stdout.on('data', chunk => { log += chunk; });
child.stderr.on('data', chunk => { log += chunk; });

function stop() {
  if (child.exitCode !== null) return;
  // Windows has no SIGINT for child processes: end the whole tree.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGINT');
}
async function waitFor(url, init, timeoutMs) {
  const until = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`launcher exited with ${child.exitCode}`);
    try {
      const response = await fetch(url, init);
      if (response.ok) return response;
      last = `HTTP ${response.status}`;
    } catch (error) { last = error.message; }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`${url} did not answer (${last})`);
}
const check = (ok, text) => { if (!ok) throw new Error(text); console.log(`✓ ${text}`); };

try {
  const page = await waitFor('http://127.0.0.1:5173/', {}, 120_000);
  check((await page.text()).includes('<div id="root">'), 'studio serves the app on 127.0.0.1:5173');
  // The studio's endpoints need this install's key as a cookie (src/studio-token.ts); this script runs as the same
  // computer account, so it may read the key file the studio wrote on start.
  const key = readFileSync(path.join(root, '.studio-local', 'studio-key'), 'utf8').trim();
  const unlinked = await fetch('http://127.0.0.1:5173/ai/status', { headers: { 'x-studio-ai': '1' } });
  check(unlinked.status === 403, 'studio endpoints refuse a client without the key cookie');
  const status = await (await waitFor('http://127.0.0.1:5173/ai/status', { headers: { 'x-studio-ai': '1', cookie: `constellation-studio-key=${key}` } }, 10_000)).json();
  check(typeof status.configured === 'boolean' && status.backend === (process.platform === 'win32' ? 'dpapi' : process.platform === 'darwin' ? 'keychain' : 'file'), `AI status answers with the ${status.backend} key store`);
  const blocked = await fetch('http://127.0.0.1:5173/ai/status', { headers: { 'x-studio-ai': '1', origin: 'http://localhost:3502', cookie: `constellation-studio-key=${key}` } });
  check(blocked.status === 403, 'AI endpoints refuse other origins');
  if (which === 'all') {
    const preview = await waitFor('http://localhost:3502/preview.html', {}, 600_000);
    check((await preview.text()).includes('preview'), 'runner serves the Constellation preview page on localhost:3502');
    await waitFor('http://localhost:3502/studio', {}, 30_000);
    check(true, 'runner serves /studio');
    if (existsSync(path.join(root, 'pega-runner', 'sdk26', 'node_modules', '@pega', 'react-sdk-components'))) {
      const preview26 = await (await waitFor('http://localhost:3503/preview.html', {}, 600_000)).text();
      check(preview26.includes('preview'), 'Pega 26.1 runner serves the preview page on localhost:3503');
      const studio26 = await (await waitFor('http://localhost:3503/studio', {}, 30_000)).text();
      check(studio26.includes('sdkam_impmap'), 'Pega 26.1 runner page carries the bootstrap-shell integrity map');
    }
  }
  console.log('Smoke test passed.');
  stop();
  process.exit(0);
} catch (error) {
  console.error(`Smoke test failed: ${error.message}\n--- launcher output ---\n${log.slice(-6000)}`);
  stop();
  process.exit(1);
}
