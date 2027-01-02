/**
 * Lints every kind of component the studio publishes (scripts/dx-samples.ts) the way Pega's publish does before it
 * bundles: ESLint with Pega's starter eslint.config.mjs + tsconfig.json (.pega-vendor/lint/<v>), in a
 * publish workspace with Pega's locked packages (.publish-modules/<v>). Pega stops a publish on any error or warning,
 * so this fails on any message. Run: npm run lint:dx [-- 25|26]   (both versions by default)
 */
import { vendorPath } from './fetch-pega-vendor.mjs';
import { copyFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { removeWorkspace, workspace } from '../server/publish-workspace.ts';
import { lintPackages } from './dx-samples.ts';
import type { Sample } from './dx-samples.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Writes the samples into a workspace as bundle-template.mjs does (incl. its generated snapshot modules) and lints
 * them with Pega's config. Returns ESLint's stylish report ('' when clean) and the counts. */
export async function lintSamples(samples: readonly Sample[], version: '25' | '26', overlay?: string | null): Promise<{ report: string; errors: number; warnings: number; files: number }> {
  const modules = path.join(root, '.publish-modules', version, 'node_modules');
  // The real path: ESLint ignores files outside its working folder, and macOS's temp folder is a symlink.
  const dir = realpathSync(workspace(modules, overlay));
  try {
    for (const file of ['eslint.config.mjs', 'tsconfig.json']) copyFileSync(vendorPath('lint', version, file), path.join(dir, file));
    const dirs = samples.map(sample => {
      const folder = path.join(dir, 'src/components/custom-constellation', sample.type.toLowerCase(), sample.componentKey);
      mkdirSync(folder, { recursive: true });
      for (const [name, text] of Object.entries(sample.files)) writeFileSync(path.join(folder, name), text);
      return folder;
    });
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      const { ESLint } = await import(pathToFileURL(createRequire(path.join(dir, 'package.json')).resolve('eslint')).href);
      const eslint = new ESLint();
      const results = await eslint.lintFiles(dirs);
      // LINT_JSON=<file>: ESLint's full results, for working through the findings.
      if (process.env.LINT_JSON) writeFileSync(process.env.LINT_JSON, JSON.stringify(results.map((item: { filePath: string }) => ({ ...item, source: undefined, filePath: item.filePath.split(`${dir}${path.sep}`).join('') }))));
      const report = (await eslint.loadFormatter('stylish')).format(results).split(`${dir}${path.sep}`).join('');
      const count = (key: 'errorCount' | 'warningCount') => results.reduce((sum: number, item: Record<string, number>) => sum + item[key], 0);
      return { report: report.trim(), errors: count('errorCount'), warnings: count('warningCount'), files: results.length };
    } finally { process.chdir(cwd); }
  } finally { if (process.env.LINT_KEEP) console.log(`Kept ${dir}`); else removeWorkspace(dir); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const asked = process.argv.slice(2).filter(arg => arg === '25' || arg === '26') as Array<'25' | '26'>;
  const versions = asked.length ? asked : ['25', '26'] as const;
  execFileSync(process.execPath, [path.join(root, 'scripts', 'install-publish-packages.mjs'), ...versions], { stdio: 'inherit' });
  const samples = lintPackages();
  let failed = false;
  for (const version of versions) {
    const { report, errors, warnings, files } = await lintSamples(samples, version);
    if (report) console.log(report);
    console.log(`lint:dx Pega ${version}.1: ${samples.length} components, ${files} files, ${errors} errors, ${warnings} warnings${errors + warnings ? ' (Pega\'s publish would refuse them)' : ''}.`);
    failed ||= errors + warnings > 0;
  }
  process.exit(failed ? 1 : 0);
}
