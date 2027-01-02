// The local studio's Publish to Pega bundling path, end to end without a Pega server: Pega's recommended packages in
// .publish-modules (installed if missing), a temporary workspace linked to them (a junction on Windows), the bundler
// with the minimal environment, then removal. Checks the bundle builds, resolves React 18 and that removing the
// workspace leaves the installed packages untouched. Usage: node --experimental-strip-types scripts/verify-publish-local.ts [25|26]
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createDesign, flatten } from '../src/studio.ts';
import { exportDxComponent } from '../src/pega-dx.ts';
import { bundlerEnv, removeWorkspace, workspace } from '../server/publish-workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const version = process.argv.includes('25') ? 25 : 26;
execFileSync(process.execPath, [path.join(root, 'scripts', 'install-publish-packages.mjs'), String(version)], { stdio: 'inherit' });
const modules = path.join(root, '.publish-modules', String(version), 'node_modules');
const app = createDesign('application');
const pkg = exportDxComponent(app, {}, [flatten(app.root).find(node => node.kind === 'input')!.id], { organization: 'StudioLocal', library: 'Check', name: 'Field', label: 'Field' });

const dir = workspace(modules);
const result = await new Promise<{ ok: boolean; error?: string }>(resolve => {
  const child = spawn(process.execPath, [path.join(root, 'pega-runner', 'scripts', 'bundle-template.mjs')], {
    cwd: dir, env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
  });
  let out = '';
  child.stdout.on('data', data => { out += data; });
  child.stderr.on('data', data => { process.stderr.write(data); });
  child.on('error', error => resolve({ ok: false, error: error.message }));
  child.on('close', () => {
    const lines = out.trim().split(/\r?\n/);
    const line = [...lines].reverse().find(text => text.startsWith('{"ok"'));
    // The builder reports compile errors on stdout: show them when the build fails (CI on Windows needs them).
    if (!line?.startsWith('{"ok":true')) console.log(lines.filter(text => !text.startsWith('{"ok"')).slice(-40).join('\n'));
    try { resolve(JSON.parse(line ?? '{"ok":false,"error":"no result line"}')); } catch { resolve({ ok: false, error: 'unreadable result' }); }
  });
  child.stdin.end(JSON.stringify({ componentKey: pkg.componentKey, files: pkg.files, devBuild: false, sdk: version }));
});
removeWorkspace(dir);

const survived = existsSync(path.join(modules, '@pega', 'dx-component-builder-sdk', 'package.json')) && existsSync(path.join(modules, 'react', 'package.json'));
const removed = !existsSync(dir);
console.log(`bundle: ${result.ok ? 'ok' : result.error}; workspace removed: ${removed}; installed packages intact: ${survived}`);
process.exit(result.ok && survived && removed ? 0 : 1);
