#!/usr/bin/env node
/**
 * Cross-platform launcher (macOS, Windows, Linux).
 *
 *   node scripts/dev.mjs            Studio (5173) + Pega 25.1 runner (3502) + Pega 26.1 runner (3503, when installed)
 *   node scripts/dev.mjs studio     Studio only
 *   node scripts/dev.mjs runner     25.1 runner only
 *   node scripts/dev.mjs runner26   26.1 runner only
 *
 * Uses `--use-system-ca` when this Node supports it, so corporate TLS inspection roots in the
 * macOS Keychain / Windows certificate store are trusted. TLS verification is never disabled.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runnerDir = path.join(root, 'pega-runner');
const which = (process.argv[2] ?? 'all').toLowerCase();
if (!['all', 'studio', 'runner', 'runner26'].includes(which)) {
  console.error('Usage: node scripts/dev.mjs [all|studio|runner|runner26]');
  process.exit(2);
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 15)) {
  console.error(`Node ${process.versions.node} is too old. Install Node 24 LTS (https://nodejs.org) — 22.15+ is the minimum.`);
  process.exit(1);
}
// Pega's DX Component Builder (publish) calls fs.rmdir(…, { recursive: true }), which Node 25+ removed: publishing fails
// with "The property 'options.recursive' is no longer supported" (seen 2026-12-12 on Node 26). Everything else runs.
if (major >= 25) console.warn(`\n⚠ Node ${process.versions.node}: Pega's component builder needs Node 24 (or 22.15+), so Publish to Pega will fail. Start with Node 24 (.nvmrc), e.g. nvm use, or PATH=/opt/homebrew/opt/node@24/bin:$PATH npm start.\n`);
const systemCa = process.allowedNodeEnvironmentFlags.has('--use-system-ca') ? ['--use-system-ca'] : [];

const apps = {
  studio: { cwd: root, entry: path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), args: ['--host', process.env.STUDIO_BIND_HOST || '127.0.0.1', '--port', '5173', '--strictPort'], url: 'http://127.0.0.1:5173/', install: 'npm install', colour: 35 },
  runner: { cwd: runnerDir, entry: path.join(runnerDir, 'node_modules', 'webpack', 'bin', 'webpack.js'), args: ['serve', '--mode=development'], url: 'http://localhost:3502/studio', install: 'npm --prefix pega-runner install', colour: 36 },
  // Same runner source and build tools; the Pega 26.1 packages come from pega-runner/sdk26.
  runner26: { cwd: runnerDir, entry: path.join(runnerDir, 'node_modules', 'webpack', 'bin', 'webpack.js'), args: ['serve', '--mode=development', '--env', 'sdk=26'], url: 'http://localhost:3503/studio', install: 'npm --prefix pega-runner/sdk26 install', colour: 33, requires: path.join(runnerDir, 'sdk26', 'node_modules', '@pega', 'react-sdk-components') },
};
const sdk26Installed = existsSync(apps.runner26.requires);
const selected = which === 'all' ? ['studio', 'runner', ...(sdk26Installed ? ['runner26'] : [])] : [which];
if (which === 'all' && !sdk26Installed) console.log('Pega 26.1 runner not installed (npm run setup installs it); starting the 25.1 runner only.');
// Corporate networks with an explicit proxy: Node's fetch (Pega calls, token exchange, Anthropic) only uses
// HTTP(S)_PROXY when NODE_USE_ENV_PROXY is set (Node 24+). Proxy settings are never invented, only passed on.
const proxyEnv = (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy) && !process.env.NODE_USE_ENV_PROXY ? { NODE_USE_ENV_PROXY: '1' } : {};
if (proxyEnv.NODE_USE_ENV_PROXY) console.log('Using the HTTP(S)_PROXY settings for outgoing requests.');

const missing = selected.filter(name => !existsSync(apps[name].entry) || (apps[name].requires && !existsSync(apps[name].requires)));
if (missing.length) {
  console.error(`Dependencies missing for: ${missing.join(', ')}. Run "npm run setup" first (or: ${missing.map(name => apps[name].install).join(' && ')}).`);
  process.exit(1);
}

const children = [];
let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // Windows has no SIGINT for child processes; end the whole tree so no vite/webpack helper keeps a port open.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGINT');
  }
  setTimeout(() => process.exit(code), 1500).unref();
}
for (const name of selected) {
  const app = apps[name];
  const label = `\x1b[${app.colour}m[${name}]\x1b[0m `;
  const child = spawn(process.execPath, [...systemCa, app.entry, ...app.args], { cwd: app.cwd, env: { ...process.env, ...proxyEnv, FORCE_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const pipe = (stream, out) => {
    let buffer = '';
    stream.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) out.write(label + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', code => {
    console.log(`${label}exited with code ${code}`);
    if (!stopping) stopAll(code ?? 1);
  });
  children.push(child);
  console.log(`${label}starting → ${app.url}`);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
