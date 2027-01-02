// Library mode, end to end without a Pega server: two generated components (a Field and a Form) built into one library
// by pega-runner/scripts/bundle-library.mjs (each checked like a standalone publish, then Pega's library build), in
// temporary workspaces that are removed afterwards. Usage: node --experimental-strip-types scripts/verify-library-local.ts
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDesign, flatten } from '../src/studio.ts';
import { exportDxComponent } from '../src/pega-dx.ts';
import { bundlerEnv, removeWorkspace, workspace } from '../server/publish-workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
execFileSync(process.execPath, [path.join(root, 'scripts', 'install-publish-packages.mjs'), '26', '--base-only'], { stdio: 'inherit' });
const modules = path.join(root, '.publish-modules', '26', 'node_modules');
const libraryModules = path.join(root, '.publish-modules', '26-library', 'node_modules');
const app = createDesign('application');
const field = exportDxComponent(app, {}, [flatten(app.root).find(node => node.kind === 'input')!.id], { organization: 'Formfetti', library: 'Check', name: 'Field', label: 'Field' });
const form = exportDxComponent(app, {}, [app.root.id], { organization: 'Formfetti', library: 'Check', name: 'Form', label: 'Form' });

// As /publish-library does: an empty overlay keeps the build's caches inside the temporary workspace.
const emptyOverlay = mkdtempSync(path.join(tmpdir(), 'publish-overlay-'));
const libraryDir = workspace(libraryModules, emptyOverlay);
const checkDir = workspace(modules);
const result = await new Promise<{ ok: boolean; error?: string; components?: string[]; zipContent?: string; configContent?: string }>(resolve => {
  const child = spawn(process.execPath, [path.join(root, 'pega-runner', 'scripts', 'bundle-library.mjs')], {
    cwd: libraryDir, env: bundlerEnv({ BUNDLE_ROOT: libraryDir, BUNDLE_CHECK_ROOT: checkDir, BUNDLE_MODULES: modules, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
  });
  let out = '';
  child.stdout.on('data', data => { out += data; });
  child.stderr.on('data', () => { /* the builder's progress */ });
  child.on('close', () => {
    const line = out.trim().split(/\r?\n/).reverse().find(text => text.startsWith('{"ok"'));
    try { resolve(JSON.parse(line ?? '{"ok":false,"error":"no result line"}')); } catch { resolve({ ok: false, error: 'unreadable result' }); }
  });
  child.stdin.end(JSON.stringify({ libraryName: 'Formfetti_Check', version: '1.0.0', components: [field, form].map(pkg => ({ componentKey: pkg.componentKey, files: pkg.files })) }));
});
removeWorkspace(libraryDir);
removeWorkspace(checkDir);
rmSync(emptyOverlay, { recursive: true, force: true });
const configs = result.ok ? (JSON.parse(result.configContent ?? '[]') as Array<{ componentKey: string }>).map(config => config.componentKey).sort() : [];
const zipKb = result.zipContent ? Math.round(Buffer.from(result.zipContent, 'base64').length / 1024) : 0;
const fine = result.ok && configs.join() === 'Formfetti_Check_Field,Formfetti_Check_Form' && zipKb > 0 && !existsSync(libraryDir) && !existsSync(checkDir);
console.log(`library: ${result.ok ? `ok, ${configs.join(' + ')}, zip ${zipKb} KB` : result.error}; workspaces removed: ${!existsSync(libraryDir) && !existsSync(checkDir)}`);
process.exit(fine ? 0 : 1);
