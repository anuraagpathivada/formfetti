// The dev server hands out what the page loads and nothing else of the project folder (src/dev-files.ts).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { build, createServer } from 'vite';
import { SERVED, servedFiles } from './dev-files.ts';
import { tempDir } from './temp-dirs.ts';

const root = path.resolve(import.meta.dirname, '..');

test('everything the three pages load is served', async () => {
  const loaded = new Set<string>();
  await build({ root, configFile: false, logLevel: 'silent', build: { write: false, minify: false, rollupOptions: { input: ['index.html', 'component-sandbox.html', 'prototype.html'].map(name => path.join(root, name)) } },
    plugins: [{ name: 'loaded', enforce: 'pre', load(id) { const file = id.split('?')[0]; if (path.isAbsolute(file)) loaded.add(path.relative(root, file).split(path.sep).join('/')); return file.endsWith('.css') ? '' : null; } }] });
  assert.ok(loaded.size > 100);
  assert.deepEqual([...loaded].filter(file => !file.includes('node_modules/') && !SERVED.some(name => file === name || file.startsWith(`${name}/`))), []);
});

test('backups, exports, notes and the person\'s own files are not', async () => {
  const dir = tempDir('dev-files-');
  const secret = ['.db-backups/1/data.sql', 'migration/storage.json', 'docs/history.md', 'CLAUDE.md', 'package.json', 'redesigns/mine/a/brief.json', 'screens/mine/a.json', 'components/mine/a/Component.tsx', 'scripts/other.ts', 'logs/a.txt', 'pega-runner/x.json', 'notes.html'];
  for (const file of [...secret, 'src/main.ts']) { mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); writeFileSync(path.join(dir, file), file.endsWith('.ts') || file.endsWith('.tsx') ? "export const a = 'private-text';" : 'private-text'); }
  const server = await createServer({ root: dir, configFile: false, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: servedFiles(dir) } } });
  await server.listen();
  try {
    const base = server.resolvedUrls!.local[0], ask = async (url: string) => (await fetch(base + url)).text();
    assert.match(await ask('src/main.ts'), /private-text/);
    for (const file of secret) for (const url of [file, `${file}?raw`, `${file}?import&raw`, `${file}?url`, `@fs${dir}/${file}`]) assert.doesNotMatch(await ask(url), /private-text/, url);
  } finally { await server.close(); }
});
