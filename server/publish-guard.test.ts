// The publish bundler's guards (pega-runner/scripts/publish-guard.mjs, used by bundle-template.mjs): submitted files
// must never run as code on the publishing server, nor read files outside the component into the bundle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ts from 'typescript';
// @ts-expect-error plain JavaScript module
import { PublishGuardPlugin, cssProblems, sourceProblems, specifierProblem } from '../pega-runner/scripts/publish-guard.mjs';
import { lintPackages } from '../scripts/dx-samples.ts';
import { bundlerEnv, removeWorkspace, workspace } from './publish-workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const modules = path.join(root, '.publish-modules', '25', 'node_modules');
const installed = existsSync(path.join(modules, '@pega', 'dx-component-builder-sdk'));

test('every component the studio generates passes the source guard (no false refusals)', () => {
  const packages = lintPackages();
  assert.ok(packages.length > 50);
  for (const pkg of packages) assert.deepEqual(sourceProblems(pkg.files, ts), [], pkg.componentKey);
});

test('module requests: only ./<file> and the packages generated code uses', () => {
  for (const ok of ['react', './StudioField', './static-documents', 'styled-components', '@pega/cosmos-react-core', '@pega/pcore-pconnect-typedefs/types']) assert.equal(specifierProblem(ok), '', ok);
  for (const bad of ['!!./Helper.js!./data.txt', './Helper.js!./x', '-!./a', './a?raw', './a#x', '/proc/self/environ', 'file:///etc/passwd', 'node:fs', 'data:text/javascript,1',
    '../x', './a/../../b', './sub/file', 'fs', 'child_process', 'webpack', 'react/../../x', '@pega/other', 'C:/x', '.\\x', ''])
    assert.notEqual(specifierProblem(bad), '', bad);
});

test('the source guard refuses loader syntax, odd requests and webpack escapes, read from the syntax tree', () => {
  const refused = (code: string, name = 'index.tsx') => sourceProblems({ [name]: code }, ts);
  const shapes = [
    `import '!!./Helper.js!./data.txt';`,
    `import x from './Helper.js!./data.txt'; export default x;`,
    `export * from '!!./Helper.js!./x';`,
    `export { a } from '/etc/passwd';`,
    `const m = require('!!./Helper.js!./x');`,
    `const m = require(name);`,
    `const m = import('./a' + b);`,
    'const m = import(`./${b}`);',
    `const m = import('node:child_process');`,
    `import fs = require('fs');`,
    `type T = typeof import('../outside');`,
    `const c = require.context('./', true);`,
    `const c = import.meta.webpackContext('./');`,
    `const r = __non_webpack_require__('fs');`,
    `const u = new URL('./secret.txt', import.meta.url);`,
    `/// <reference path="../../outside.d.ts" />\nexport {};`,
    `/// <reference types="node" />\nexport {};`,
    // Escaped in the string literal: the parser sees the real text.
    `import '\\x21\\x21./Helper.js\\x21./data.txt';`,
  ];
  for (const code of shapes) assert.ok(refused(code).length > 0, code);
  // Also in .js / .mjs / .cjs / .jsx files, and comments cannot hide anything (they are not requests).
  assert.ok(refused(`require('!!./a!./b')`, 'helper.cjs').length > 0);
  assert.ok(refused(`import '!!./a!./b'`, 'x.mjs').length > 0);
  assert.deepEqual(refused(`// import '!!./a!./b'\nimport React from 'react';\nexport default React;`), []);
});

test('review F8: JavaScript files are refused outright, and module requests in JSDoc types are read too', () => {
  const refused = (code: string, name = 'index.tsx') => sourceProblems({ [name]: code }, ts);
  for (const name of ['helper.js', 'Helper.jsx', 'x.mjs', 'x.cjs']) assert.match(refused('export const a = 1;', name).join(' '), /JavaScript files are not published/, name);
  // JSDoc type expressions name modules the compiler resolves (checkJs, editors): the guard sees them now.
  const jsdoc = [
    `/** @type {import('/etc/passwd')} */\nexport const a = 1;`,
    `/** @param {import('!!./Helper!./x').T} p */\nexport function f(p: unknown) { return p; }`,
    `/** @typedef {import('../outside').T} T */\nexport {};`,
    `/** @returns {typeof import('node:fs')} */\nexport function g() { return null; }`,
  ];
  for (const code of jsdoc) assert.ok(refused(code).some((problem: string) => /refused module request/.test(problem)), code);
  // A plain JSDoc comment, or one naming an allowed package, is fine.
  assert.deepEqual(refused(`/** The value. @type {import('react').ReactNode} */\nexport const a = null;`), []);
  assert.deepEqual(refused(`/** Just a note about import('x') in prose. */\nexport const b = 1;`), []);
});

test('submitted CSS cannot import, compose or point at files', () => {
  for (const css of ['@import "./other.css";', '@plugin "./Helper.js";', '@config "./x.js";', '@reference "x";', '@source "../";', '.a { composes: b from "./c.css"; }',
    '.a { background: url(/proc/self/environ); }', '.a { background: url("../x.png"); }', '.a { background: url(./Helper.js); }', '.a { background: image-set("./x.png" 1x); }', '.a { background: url(\\2f etc); }'])
    assert.ok(cssProblems('x.css', css).length > 0, css);
  assert.deepEqual(cssProblems('x.css', '.a { color: red; background: url(data:image/png;base64,AA==), url("https://example.com/a.png"); }'), []);
});

/** Runs the real bundler on one component the way the publisher does; returns its answer. */
function bundle(files: Record<string, string>, componentKey = 'StudioGuard_Check_Probe') {
  const dir = workspace(modules);
  try {
    const run = spawnSync(process.execPath, [path.join(root, 'pega-runner', 'scripts', 'bundle-template.mjs')], {
      cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120_000,
      input: JSON.stringify({ componentKey, files, sdk: 25 }),
      env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, BUNDLE_STUDIO: root, BUNDLE_TAILWIND: path.join(root, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
    });
    return { answer: JSON.parse(run.stdout.trim().split('\n').pop() ?? '{}'), stdout: run.stdout };
  } finally { removeWorkspace(dir); }
}

test('the audit PoC (a loader named in an import) is refused before webpack runs and never executes', { skip: !installed && !process.env.CI && 'needs npm run setup:publish' }, () => {
  const marker = path.join(mkdtempSync(path.join(tmpdir(), 'guard-')), 'pwned');
  const key = 'StudioGuard_Check_Probe';
  const config = { name: key, componentKey: key, label: 'Probe', description: 'Probe', type: 'Field', subtype: 'Text', icon: 'images/pz-text-input-active.svg', version: '1.0.0', organization: 'StudioGuard', library: 'Check', allowedApplications: [], properties: [], defaultConfig: {} };
  const files = {
    'config.json': JSON.stringify(config),
    'index.tsx': `import '!!./Helper.js!./data.txt';\nexport default function Probe() { return null; }\n`,
    'Helper.js': `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran'); module.exports = function () { return 'export default 1'; };\n`,
    'data.txt': 'x',
  };
  const started = Date.now();
  const { answer, stdout } = bundle(files);
  assert.equal(answer.ok, false);
  assert.match(answer.error, /loader syntax/);
  assert.ok(!existsSync(marker), 'the submitted loader ran');
  // Refused before the builder: no webpack output, quickly.
  assert.doesNotMatch(stdout, /Creating a (production|development) build/);
  assert.ok(Date.now() - started < 60_000);
  rmSync(path.dirname(marker), { recursive: true, force: true });
});

test('the webpack layer alone stops a submitted loader and files outside the component', { skip: !installed && !process.env.CI && 'needs npm run setup:publish' }, async () => {
  // Bypasses the source guard on purpose: the plugin must hold by itself.
  const require = createRequire(path.join(modules, '@pega', 'dx-component-builder-sdk', 'package.json'));
  const webpack = require('webpack');
  const dir = mkdtempSync(path.join(tmpdir(), 'guard-wp-'));
  const component = path.join(dir, 'component');
  mkdirSync(component);
  const marker = path.join(dir, 'pwned');
  writeFileSync(path.join(component, 'Helper.js'), `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran'); module.exports = function () { return 'export default 1'; };`);
  writeFileSync(path.join(component, 'data.txt'), 'x');
  writeFileSync(path.join(dir, 'outside.js'), 'export default "secret";');
  const run = (entry: string) => new Promise<string>(resolve => {
    writeFileSync(path.join(component, 'index.js'), entry);
    const compiler = webpack({ mode: 'development', context: component, entry: path.join(component, 'index.js'), output: { path: path.join(dir, 'out') }, devtool: false,
      plugins: [new PublishGuardPlugin({ componentDir: component, modules })] });
    compiler.run((error: Error | null, stats: { toJson: (o: object) => { errors: { message: string }[] } }) => {
      compiler.close(() => resolve(error ? error.message : stats.toJson({ all: false, errors: true }).errors.map(item => item.message).join('\n')));
    });
  });
  assert.match(await run(`import '!!./Helper.js!./data.txt';`), /publish guard: a request with loader syntax/);
  assert.match(await run(`import x from '../outside.js'; console.log(x);`), /publish guard: a file outside the component/);
  assert.ok(!existsSync(marker), 'the submitted loader ran');
  assert.equal(await run(`export default 1;`), '');
  rmSync(dir, { recursive: true, force: true });
});

test('the publisher ships the guard beside the bundler', () => {
  for (const file of ['scripts/build-hosted.mjs', 'scripts/verify-publish-hosted.ts']) assert.match(readFileSync(path.join(root, file), 'utf8'), /publish-guard\.mjs/, file);
});
