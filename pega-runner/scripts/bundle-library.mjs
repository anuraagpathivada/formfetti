// Builds a Pega component LIBRARY (library mode, Pega's default since DXCB 25.1.10) from
// components the studio generated, with Pega's own library build (@pega/constellation-dx-components-build-utils, the
// tool DXCB 26.1.12 runs for `buildLib`), and zips it the way DXCB's publish-lib does.
//
// Input (stdin): {"libraryName": "Org_Lib", "version": "1.0.0", "components": [{"componentKey": "Org_Lib_Name", "files": {…}}]}
// Output (last stdout line): {"ok": true, "configContent", "zipContent" (base64), "localizationsContent", "manifestContent",
// "svgContent", "components": [...keys]} or {"ok": false, "error", "lint"?}
//
// Every component is first checked exactly like a standalone publish: bundle-template.mjs in lint mode (with `keep`)
// runs the publisher's source guard, writes the files, fills the static parts' CSS, checks React 18 and the patch's
// Cosmos and runs Pega's config.json check and lint (any error or warning stops). Only then are the checked folders
// copied into the library workspace and built together.
// Environment: BUNDLE_ROOT (the library workspace, server/publish-workspace.ts, its node_modules = the library tree),
// BUNDLE_CHECK_ROOT (a standalone workspace for the checks), BUNDLE_MODULES (standalone builder packages),
// BUNDLE_COSMOS, BUNDLE_STUDIO, BUNDLE_TAILWIND as for bundle-template.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const result = value => process.stdout.write(`\n${JSON.stringify(value)}\n`);
const KEY = /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/;
const LIBRARY = /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/**
 * A component's config.json as Pega's own library build leaves it: the library version and the build date. DXCB 26.1.12
 * build-lib calls updateConfigVersion for every component (src/tasks/build-lib/index.js:40), which sets `version` and
 * `buildDate` (src/util.js:1285-1289); Pega's list of libraries reads `buildDate` (src/tasks/list-pub/index.js:126). Without
 * it Pega showed Build Date 31/12/1969 (live 2026-12-21). DXCB's "About" label is not added (it asks Pega's server).
 */
export function stampConfig(text, version, now = new Date()) {
  const config = JSON.parse(text);
  return `${JSON.stringify({ ...config, version, buildDate: now.toISOString() }, null, 2)}\n`;
}

/** The library's input checked: names, versions and that every component belongs to the library. */
export function libraryInputProblem(input) {
  const { libraryName, version, components } = input ?? {};
  if (!LIBRARY.test(libraryName ?? '')) return 'Invalid library name (Organization_Library).';
  if (!VERSION.test(version ?? '')) return 'Invalid library version (like 1.0.0).';
  if (!Array.isArray(components) || components.length === 0) return 'A library needs at least one component.';
  const keys = components.map(component => component?.componentKey);
  if (keys.some(key => !KEY.test(key ?? ''))) return 'Invalid component key.';
  if (new Set(keys).size !== keys.length) return 'A component is in the library twice.';
  const outside = keys.find(key => !key.startsWith(`${libraryName}_`));
  if (outside) return `${outside} does not belong to the library ${libraryName} (its key must start with ${libraryName}_).`;
  return '';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    const input = JSON.parse(text);
    const problem = libraryInputProblem(input);
    if (problem) throw new Error(problem);
    if (!process.env.BUNDLE_ROOT || !process.env.BUNDLE_CHECK_ROOT) throw new Error('BUNDLE_ROOT and BUNDLE_CHECK_ROOT must name publish workspaces (server/publish-workspace.ts).');
    const root = fs.realpathSync(path.resolve(process.env.BUNDLE_ROOT));
    const checkRoot = fs.realpathSync(path.resolve(process.env.BUNDLE_CHECK_ROOT));
    if (!fs.existsSync(path.join(root, 'node_modules', '@pega', 'constellation-dx-components-build-utils', 'package.json'))) throw new Error('The library build tool is not installed. Run "npm run setup:publish".');
    const target = path.join(root, 'src', 'components');
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });

    const builtAt = new Date();
    // 1. Each component checked like a standalone publish (lint mode keeps the checked folder).
    for (const component of input.components) {
      const run = spawnSync(process.execPath, [path.join(here, 'bundle-template.mjs')], {
        cwd: checkRoot, env: { ...process.env, BUNDLE_ROOT: checkRoot }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
        input: JSON.stringify({ componentKey: component.componentKey, files: component.files, sdk: 26, lintOnly: true, keep: true }),
      });
      const line = (run.stdout ?? '').trim().split('\n').reverse().find(entry => entry.startsWith('{"ok"'));
      const outcome = (() => { try { return JSON.parse(line ?? ''); } catch { return null; } })();
      if (!outcome?.ok) {
        const reason = outcome?.error ?? (run.stderr || 'the check did not run').trim().split('\n').slice(-3).join(' ');
        result({ ok: false, error: `${component.componentKey}: ${reason}`, ...(outcome?.lint ? { lint: outcome.lint } : {}) });
        process.exit(0);
      }
      const config = JSON.parse(component.files['config.json']);
      const type = { Template: 'template', Field: 'field', Widget: 'widget' }[config.type];
      const checked = path.join(checkRoot, 'src/components/custom-constellation', type, component.componentKey);
      // Only what Pega builds: no stories, tests or docs (the library build bundles what index.tsx imports).
      fs.cpSync(checked, path.join(target, component.componentKey), { recursive: true, filter: source => !/\.(stories|test)\.tsx?$|\.mdx$/.test(source) });
      const configFile = path.join(target, component.componentKey, 'config.json');
      fs.writeFileSync(configFile, stampConfig(fs.readFileSync(configFile, 'utf8'), input.version, builtAt));
    }

    // 2. Pega's library build (buildLibV3: component list, component map, webpack, manifest), in this folder.
    const buildUtils = createRequire(path.join(root, 'package.json'))('@pega/constellation-dx-components-build-utils/lib/build/build.js');
    // The webpack guard (second layer, as in a standalone build) in the child process Pega's build starts for webpack.
    const libraryModules = path.dirname(path.dirname(path.dirname(fs.realpathSync(createRequire(path.join(root, 'package.json')).resolve('@pega/constellation-dx-components-build-utils/package.json')))));
    const marker = path.join(root, '.studio-guard-applied');
    fs.rmSync(marker, { force: true });
    process.env.STUDIO_LIBRARY_GUARD = JSON.stringify({ componentDir: root, modules: libraryModules, marker });
    process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --import ${JSON.stringify(pathToFileURL(path.join(here, 'library-guard-preload.mjs')).href)}`.trim();
    process.chdir(root);
    const log = console.log;
    console.log = (...args) => process.stderr.write(`${args.join(' ')}\n`); // the builder's progress stays off the result line
    try { buildUtils.buildLibV3(input.libraryName, input.version); } finally { console.log = log; }
    // Fails closed: no marker means webpack compiled without the guard (another webpack, the preload not loaded).
    if (!fs.existsSync(marker)) throw new Error('The publish guard did not reach the library build\'s webpack. Nothing was sent.');
    const out = path.join(root, input.libraryName, input.version);
    if (!fs.existsSync(path.join(out, 'componentsmap.js'))) throw new Error('The library did not compile. See the log above.');

    // 3. The publish payload, as DXCB 26.1.12 publish-lib zipLibraryComponent builds it: the *.js files and the three
    // JSON files in a zip; the configs, localizations and manifest also as text; each component's SVG icons.
    // archiver 8 (build-utils' own): ZipArchive is a named export, as DXCB 26.1.12 publish-lib imports it.
    const { ZipArchive } = await import(pathToFileURL(createRequire(path.join(root, 'package.json')).resolve('archiver')).href);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const chunks = [];
    archive.on('data', chunk => chunks.push(chunk));
    archive.glob('*.js', { cwd: out });
    for (const name of ['componentsconfig.json', 'componentslocalization.json', 'manifest.json']) if (fs.existsSync(path.join(out, name))) archive.file(path.join(out, name), { name });
    await archive.finalize();
    const read = name => (fs.existsSync(path.join(out, name)) ? fs.readFileSync(path.join(out, name), 'utf8') : '');
    if (!read('componentsconfig.json')) throw new Error('The library build wrote no componentsconfig.json.');
    // DXCB's collectSvgFiles: every .svg of every component as { fileName (without .svg), content (base64) }.
    const svgContent = [];
    for (const component of input.components) {
      for (const [name, body] of Object.entries(component.files)) if (/\.svg$/i.test(name)) svgContent.push({ fileName: name.replace(/\.svg$/i, ''), content: Buffer.from(String(body)).toString('base64') });
    }
    result({
      ok: true, components: input.components.map(component => component.componentKey),
      zipContent: Buffer.concat(chunks).toString('base64'), configContent: read('componentsconfig.json'),
      localizationsContent: read('componentslocalization.json') || '[]', manifestContent: read('manifest.json'), svgContent,
    });
  } catch (error) {
    result({ ok: false, error: error instanceof Error ? error.message : String(error ?? 'The library did not build.') });
  }
}
