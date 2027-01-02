/**
 * Checks every Pega patch the studio publishes for (scripts/publish-packages.mjs pegaPatches), not only the base patch
 * of each release line: for each patch, Pega's lint over every generated component kind (scripts/dx-samples.ts
 * lintPackages) and a real bundle of each verify:dx package with that patch's Cosmos (the bundler confirms the Cosmos
 * it resolved). Run: npm run verify:patches [-- 25.1.0 26.1.2 …]   (all patches by default; installs what is missing)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundlerEnv, removeWorkspace, workspace } from '../server/publish-workspace.ts';
import { lintPackages, requirementPackages, verifyPackages } from './dx-samples.ts';
import { meets, requirements } from '../src/pega-requirements.ts';
import { lintSamples } from './lint-dx.ts';
// @ts-expect-error plain JavaScript module
import { isBasePatch, lineOfPatch, patchesOf, pegaPatches } from './publish-packages.mjs';
// @ts-expect-error plain JavaScript module
import { overlayFolder } from './publish-lock.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = path.join(root, 'pega-runner');
const node = process.allowedNodeEnvironmentFlags.has('--use-system-ca') ? ['--use-system-ca'] : [];
const all: string[] = [...patchesOf('25'), ...patchesOf('26')];
const asked = process.argv.slice(2).filter(arg => all.includes(arg));
const patches = asked.length ? asked : all;
// Each patch is checked in its own process: ESLint and TypeScript keep a program per patch in memory, and nine of them
// exceed Node's heap. The parent installs once, runs the children one after another and sums up.
if (!process.argv.includes('--child')) {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'install-publish-packages.mjs'), ...new Set(patches.map(patch => lineOfPatch(patch)))], { stdio: 'inherit' });
  const summary: string[] = [];
  let anyFailed = false;
  for (const patch of patches) {
    const child = spawnSync(process.execPath, ['--experimental-strip-types', fileURLToPath(import.meta.url), '--child', patch], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    process.stdout.write(child.stdout);
    const line = child.stdout.split('\n').find(text => /^[✓✗] Pega /.test(text));
    summary.push(line ?? `✗ Pega ${patch}: the check stopped (exit ${child.status})`);
    anyFailed ||= child.status !== 0;
  }
  console.log(`\n${summary.join('\n')}`);
  console.log(anyFailed ? 'verify:patches FAILED' : `verify:patches passed for ${patches.length} Pega patches.`);
  process.exit(anyFailed ? 1 : 0);
}

const samples = lintPackages();
const packages = verifyPackages();
const rows: string[] = [];
let failed = false;
for (const patch of patches) {
  const line = lineOfPatch(patch) as '25' | '26';
  const cosmos = pegaPatches[line][patch] as string;
  const modules = path.join(root, '.publish-modules', line, 'node_modules');
  const overlay = isBasePatch(patch) ? null : overlayFolder(path.join(root, '.publish-modules', line), patch);
  const lint = await lintSamples(samples, line, overlay);
  if (lint.report) console.log(lint.report);
  const broken: string[] = [];
  for (const pkg of packages) {
    const dir = workspace(modules, overlay);
    const run = spawnSync(process.execPath, [...node, path.join(runner, 'scripts', 'bundle-template.mjs')], {
      cwd: dir, input: JSON.stringify({ componentKey: pkg.componentKey, files: pkg.files, sdk: Number(line) }), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
      env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, ...(overlay ? { BUNDLE_OVERLAY: overlay } : {}), BUNDLE_COSMOS: cosmos, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
    });
    removeWorkspace(dir);
    const last = run.stdout.trim().split('\n').pop() ?? '';
    const result = (() => { try { return JSON.parse(last); } catch { return { ok: false, error: last || run.stderr.slice(-500) }; } })();
    if (!result.ok || result.cosmos !== cosmos) {
      broken.push(pkg.componentKey);
      console.log(`✗ ${patch} ${pkg.componentKey}: ${result.error ?? `built with Cosmos ${result.cosmos}`}\n${(run.stdout + run.stderr).split('\n').filter(text => /error|Error/.test(text)).slice(0, 15).join('\n')}`);
    }
  }
  // Components that need a newer patch (src/pega-requirements.ts): built where the patch meets the requirement,
  // refused (the build fails) where it does not.
  const needing: string[] = [];
  for (const pkg of requirementPackages()) {
    const requirement = requirements.find(item => item.id === pkg.requirement)!;
    const expected = meets(patch, requirement);
    const dir = workspace(modules, overlay);
    const run = spawnSync(process.execPath, [...node, path.join(runner, 'scripts', 'bundle-template.mjs')], {
      cwd: dir, input: JSON.stringify({ componentKey: pkg.componentKey, files: pkg.files, sdk: Number(line) }), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
      env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, ...(overlay ? { BUNDLE_OVERLAY: overlay } : {}), BUNDLE_COSMOS: cosmos, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
    });
    removeWorkspace(dir);
    const result = (() => { try { return JSON.parse(run.stdout.trim().split('\n').pop() ?? ''); } catch { return { ok: false }; } })();
    needing.push(`${pkg.componentKey} ${result.ok ? 'built' : 'refused'}${result.ok === expected ? '' : ' (UNEXPECTED)'}`);
    if (result.ok !== expected) { broken.push(pkg.componentKey); console.log(`✗ ${patch} ${pkg.componentKey}: expected ${expected ? 'a build' : 'a refusal'}; ${result.error ?? ''}\n${result.lint ?? ''}`); }
  }
  const ok = lint.errors + lint.warnings === 0 && !broken.length;
  failed ||= !ok;
  rows.push(`${ok ? '✓' : '✗'} Pega ${patch} (Cosmos ${cosmos}): lint ${samples.length} components ${lint.errors} errors ${lint.warnings} warnings; bundled ${packages.length - broken.filter(key => packages.some(pkg => pkg.componentKey === key)).length}/${packages.length}; needs a newer patch: ${needing.join(', ')}`);
  console.log(rows.at(-1));
}
process.exit(failed ? 1 : 0);
