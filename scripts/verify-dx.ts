/**
 * End-to-end check of Roadmap 2 without a Pega server: generates a Field, a Template (FORM), a Read-only display (Template DETAILS) and a Widget
 * from the built-in templates (scripts/dx-samples.ts), bundles each exactly as Publish to Pega does (Pega's recommended,
 * locked packages in .publish-modules, a temporary workspace; Pega's config check and lint first, which block on any
 * finding) and runs each package's generated demo.test.tsx with Jest in pega-runner
 * (the generated sources are copied there for the tests). Run: npm run verify:dx
 */
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { bundlerEnv, removeWorkspace, workspace } from '../server/publish-workspace.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPackages } from './dx-samples.ts';
import type { DxPackage } from '../src/pega-dx.ts';

/** `npm run verify:dx -- 26` checks the Pega 26.1 component builder (pega-runner/sdk26). */
const sdk = process.argv.includes('26') ? 26 : 25;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = path.join(root, 'pega-runner');
const node = [...(process.allowedNodeEnvironmentFlags.has('--use-system-ca') ? ['--use-system-ca'] : [])];
execFileSync(process.execPath, [path.join(root, 'scripts', 'install-publish-packages.mjs'), String(sdk)], { stdio: 'inherit' });
const modules = path.join(root, '.publish-modules', String(sdk), 'node_modules');
const packages: DxPackage[] = verifyPackages() as DxPackage[];
const directories = packages.map(pkg => path.join(runner, 'src/components/custom-constellation', pkg.type.toLowerCase(), pkg.componentKey));
/** Bundles one package exactly as Publish to Pega does; `copy` keeps its sources for the demo tests. */
function bundle(pkg: DxPackage, copy: boolean): { ok: boolean; error?: string; lint?: string; zipContent?: string; log: string } {
  const dir = workspace(modules);
  const run = spawnSync(process.execPath, [...node, path.join(runner, 'scripts', 'bundle-template.mjs')], {
    cwd: dir, input: JSON.stringify({ componentKey: pkg.componentKey, files: pkg.files, devBuild: true, keep: true, sdk }), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
  });
  // The generated sources (incl. the compiled snapshot documents) go to pega-runner for the Jest demo tests.
  const type = pkg.type.toLowerCase();
  if (copy) cpSync(path.join(dir, 'src/components/custom-constellation', type, pkg.componentKey), path.join(runner, 'src/components/custom-constellation', type, pkg.componentKey), { recursive: true });
  removeWorkspace(dir);
  const last = run.stdout.trim().split('\n').pop() ?? '';
  const result = (() => { try { return JSON.parse(last); } catch { return { ok: false, error: last }; } })();
  return { ...result, log: run.stdout };
}
let failed = false;
try {
  for (const pkg of packages) {
    process.stdout.write(`Bundling ${pkg.type} ${pkg.componentKey} with DXCB... `);
    const result = bundle(pkg, true);
    console.log(result.ok ? `ok (zip ${Math.round((result.zipContent ?? '').length * 0.75 / 1024)} KB)` : 'FAILED');
    if (!result.ok) {
      failed = true;
      // A config or lint stop names Pega's findings; a build failure is in the builder's log.
      console.log(result.lint ? `${result.error}\n${result.lint}` : result.error ?? '');
      if (!result.lint) console.log(result.log.split('\n').filter(line => /ERROR|TS\d{4}/.test(line)).slice(0, 20).join('\n'));
    }
  }
  // Pega's own checks run before the bundle and stop it: a lint finding (here a nested ternary) and a config.json Pega's
  // validator refuses (an empty description) must never reach the builder.
  const field = packages[0];
  const linted = bundle({ ...field, files: { ...field.files, 'index.tsx': `${field.files['index.tsx']}\nexport const studioLintProbe = (a: number) => (a > 1 ? 'b' : a > 0 ? 'c' : 'd');\n` } }, false);
  const lintStopped = !linted.ok && /no-nested-ternary/.test(linted.lint ?? '') && !/[/\\]publish-/.test(linted.lint ?? '');
  console.log(`Pega's lint stops a component with a finding (report without temporary paths): ${lintStopped ? 'ok' : `FAILED (${linted.error ?? 'published'})`}`);
  const config = JSON.parse(field.files['config.json']);
  const refused = bundle({ ...field, files: { ...field.files, 'config.json': JSON.stringify({ ...config, description: '' }) } }, false);
  const configStopped = !refused.ok && /config\.json check/.test(refused.error ?? '') && /description/.test(refused.error ?? '');
  console.log(`Pega's config.json check stops an invalid config: ${configStopped ? 'ok' : `FAILED (${refused.error ?? 'published'})`}`);
  failed ||= !lintStopped || !configStopped;
  const jest = spawnSync(process.execPath, [path.join(runner, 'node_modules/jest/bin/jest.js'), '-c', sdk === 26 ? 'jest.dx26.config.cjs' : 'jest.dx.config.cjs'], { cwd: runner, stdio: 'inherit' });
  failed ||= jest.status !== 0;
} finally {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true });
  rmSync(path.join(runner, 'dist/components'), { recursive: true, force: true });
}
console.log(failed ? `verify:dx (Pega ${sdk}.1) FAILED` : `verify:dx passed for Pega ${sdk}.1: all packages bundle with DXCB and their demo tests pass.`);
process.exit(failed ? 1 : 0);
