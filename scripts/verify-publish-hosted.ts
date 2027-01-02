/**
 * Checks the online publisher (server/publish-function.ts) without Pega or Vercel: installs the same pinned packages
 * the function ships (scripts/publish-packages.mjs, for this computer instead of Linux), lays them out like the
 * deployed function, and bundles a Field, a FORM template, a Widget and two bound components through the function's
 * own bundle step (a fresh process and temporary folder each, all five at the same time to show they do not
 * interfere). Run: node --experimental-strip-types scripts/verify-publish-hosted.ts [25|26]
 */
import { vendorPath } from './fetch-pega-vendor.mjs';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { bundle, prepareOverlay, studioCssBeside, usingOverlay } from '../server/publish-function.ts';
import { makeReadOnly, makeWritable, packFolder, unpacked } from '../server/pack.ts';
import { createDesign, createNode, flatten, insertNode } from '../src/studio.ts';
import { defaultSource } from '../src/data-source.ts';
import { exportDxComponent } from '../src/pega-dx.ts';
import { lintPackage } from '../src/pega-lint.ts';
import { CUSTOM_FORMAT, parseCustom } from '../src/custom-components.ts';
import { REACT_STARTER } from '../src/react-starter.ts';
import { resolveTheme } from '../src/themes.ts';
// @ts-expect-error plain JavaScript module
import { installFromLock, installPatch, overlayFolder } from './publish-lock.mjs';
// @ts-expect-error plain JavaScript module
import { isBasePatch, patchesOf, pegaPatches } from './publish-packages.mjs';

const version = process.argv.includes('26') ? 26 : 25;
const cache = path.resolve(`.vercel-publish-cache/local-${version}`);
// The locked tree the online publisher ships (publish-locks/<v>), for this computer instead of Linux.
installFromLock(version, cache);
// The deployed function's layout: node_modules, bundle-template.mjs, publish-guard.mjs, static-css.mjs, pega-lint/<v> (Pega's lint config), studio/src/{index,styles}.css.
const base = path.resolve(`.vercel-publish-cache/base-${version}`);
rmSync(base, { recursive: true, force: true });
mkdirSync(path.join(base, 'studio', 'src'), { recursive: true });
// No node_modules here: like on Vercel, the packages exist only where the pack is unpacked (below).
cpSync('pega-runner/scripts/bundle-template.mjs', path.join(base, 'bundle-template.mjs'));
cpSync('pega-runner/scripts/publish-guard.mjs', path.join(base, 'publish-guard.mjs'));
// As scripts/build-hosted.mjs ships it: widgets' static parts get their CSS from it.
cpSync('pega-runner/scripts/static-css.mjs', path.join(base, 'static-css.mjs'));
for (const version of ['25', '26']) cpSync(vendorPath('lint', version), path.join(base, 'pega-lint', version), { recursive: true });
for (const file of ['index.css', 'styles.css']) cpSync(path.join('src', file), path.join(base, 'studio', 'src', file));

const app = createDesign('application');
const dashboard = createDesign('dashboard');
const nodes = flatten(app.root);
const card = nodes.find(item => item.kind === 'card' && flatten(item).some(child => child.kind === 'input'))!;
const metrics = flatten(dashboard.root).filter(item => item.kind === 'card').slice(0, 2);
const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_pyMyWorkList', fields: ['CaseID', 'Status'], labels: ['Case', 'Status'] } };
const chart = { ...createNode('chart'), source: { ...defaultSource('chart'), dataPage: 'D_CasesByMonth', fields: ['Month', 'Count'] } };
const options = (name: string) => ({ organization: 'StudioOnline', library: 'Pub', name, label: name });
const items = [
  exportDxComponent(app, {}, [nodes.find(item => item.kind === 'input')!.id], options('Field')),
  exportDxComponent(app, {}, [card.id], options('Form')),
  exportDxComponent(dashboard, {}, metrics.map(item => item.id), options('Widget')),
  exportDxComponent({ ...app, root: insertNode(app.root, card.id, table) }, {}, [card.id], options('DataForm')),
  exportDxComponent({ ...dashboard, root: insertNode(dashboard.root, dashboard.root.id, chart) }, {}, [chart.id], options('DataWidget')),
];
// The packages go through the same pack and unpack as on Vercel (with the same files left out).
const packFile = path.join(base, 'modules.pack.gz');
writeFileSync(packFile, packFolder(path.join(cache, 'node_modules'), rel => !/\.(map|md|markdown)$/i.test(rel) && !rel.startsWith('@pega/dx-component-builder-sdk/tests/') && !rel.startsWith('.bin/')));
const unpackedAt = path.join(tmpdir(), `verify-publish-${version}-${Date.now()}`);
const unpackStart = Date.now();
const modules = await unpacked(packFile, path.join(unpackedAt, 'node_modules'));
// Read-only like on the online publisher (prepareModules): the builds must not need to write into the packages.
studioCssBeside(modules, base);
mkdirSync(path.join(path.dirname(modules), 'patches'), { recursive: true });
makeReadOnly(path.dirname(modules));
chmodSync(path.join(path.dirname(modules), 'patches'), 0o755);
console.log(`Pack ${Math.round(readFileSync(packFile).length / 1024 / 1024)} MB, unpacked in ${Math.round((Date.now() - unpackStart) / 1000)} s.`);
const started = Date.now();
const results = await Promise.all(items.map(pkg => bundle({ componentKey: pkg.componentKey, files: pkg.files, devBuild: false, sdk: version }, base, modules)));
let failed = false;
results.forEach(({ result, log }, index) => {
  const pkg = items[index];
  const zip = result.zipContent ? Buffer.from(result.zipContent, 'base64') : null;
  const ok = result.ok && !!zip && zip.subarray(0, 2).toString() === 'PK' && JSON.parse(result.configContent ?? '{}').componentKey === pkg.componentKey;
  console.log(`${ok ? '✓' : '✗'} ${version === 26 ? '26.1' : '25.1'} ${pkg.type} ${pkg.componentKey}${ok ? ` (zip ${Math.round(zip!.length / 1024)} KB)` : `: ${result.error ?? ''}\n${log}`}`);
  failed ||= !ok;
});
// Lint only (x-publish-mode: lint, the component dialog's "Pega's lint" check): the starter passes; nested ternaries
// (seen live 2026-11-26 in an AI-built component) are refused with Pega's report, and nothing is built.
{
  const colors = resolveTheme({ theme: 'constellation', radius: 10, primary: '' });
  const react = (code: string) => parseCustom({ format: CUSTOM_FORMAT, name: 'Lint', kind: 'react', markup: '', code, settings: [{ key: 'label', label: 'Label', type: 'text', default: 'x' }], sample: {} });
  const nested = REACT_STARTER.replace('Counted {count}', "{count > 2 ? 'Many' : count > 0 ? 'Some' : 'None'}");
  for (const [name, code, expectOk] of [['starter', REACT_STARTER, true], ['nested ternary', nested, false]] as const) {
    const { componentKey, files } = lintPackage(react(code), colors);
    const { result } = await bundle({ componentKey, files, sdk: version, lintOnly: true }, base, modules);
    const ok = expectOk ? result.ok && !result.zipContent : !result.ok && /no-nested-ternary/.test(result.lint ?? '');
    console.log(`${ok ? '✓' : '✗'} ${version === 26 ? '26.1' : '25.1'} lint only, ${name}: ${result.ok ? 'passes' : `refused${result.lint ? ` (${(result.lint.match(/\S+$/m) ?? [''])[0]})` : `: ${result.error}`}`}`);
    failed ||= !ok;
  }
}
// Every other patch of the line, through the function's own steps: its pack, unpacked on demand next to the base
// (prepareOverlay; an idle earlier patch is removed first), and a FORM template built with that patch's Cosmos.
const line = String(version);
mkdirSync(path.join(base, 'patches'), { recursive: true });
for (const patch of patchesOf(line).filter((patch: string) => !isBasePatch(patch))) {
  installPatch(patch, cache);
  writeFileSync(path.join(base, 'patches', `${patch}.pack.gz`), packFolder(overlayFolder(cache, patch), rel => !/\.(map|md|markdown)$/i.test(rel) && !rel.startsWith('.bin/')));
  const cosmos = pegaPatches[line][patch] as string;
  const { result, log } = await usingOverlay(patch, async () => bundle({ componentKey: items[1].componentKey, files: items[1].files, devBuild: false, sdk: version }, base, modules, { overlay: await prepareOverlay(modules, patch, base), cosmos }));
  const kept = readdirSync(path.join(path.dirname(modules), 'patches'));
  const ok = result.ok && (result as { cosmos?: string }).cosmos === cosmos && kept.length === 1 && kept[0] === patch;
  console.log(`${ok ? '✓' : '✗'} ${patch} Form with Cosmos ${(result as { cosmos?: string }).cosmos ?? '?'} (expected ${cosmos}); unpacked patches: ${kept.join(', ')}${ok ? '' : `: ${result.error ?? ''}\n${log.slice(-3000)}`}`);
  failed ||= !ok;
}
rmSync(base, { recursive: true, force: true });
makeWritable(unpackedAt);
rmSync(unpackedAt, { recursive: true, force: true });
console.log(`${failed ? 'FAILED' : 'All online publish bundles built'} in ${Math.round((Date.now() - started) / 1000)} s, in parallel.`);
process.exit(failed ? 1 : 0);
