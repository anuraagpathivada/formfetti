// Guards of the publish bundler (bundle-template.mjs) against submitted code that would run on the publishing server.
// The online publisher builds what a browser sends, so the files are untrusted input. webpack runs code at BUILD time
// when a request names a loader (`import '!!./Helper.js!./data.txt'` makes webpack load Helper.js as a loader inside the
// bundler process), and a request may read any file the process can (`import x from '/proc/self/environ'`, CSS
// `url(/etc/passwd)`), which would then ship inside the bundle. Three layers, each enough on its own for the cases above:
//  1. sourceProblems: every script file is parsed with the TypeScript compiler (AST, not text patterns) and every module
//     request must be `./<file>` or one of the packages the studio's generated code imports; no loader syntax, queries,
//     absolute paths, URL schemes, parent folders, computed requests or webpack's context/require escapes;
//  2. cssProblems: submitted CSS may not import, compose, or point url()/image-set() at files;
//  3. guardWebpack: a webpack plugin (on every compiler, child compilers included) refuses requests with `!` from
//     scripts, every loader outside the builder's own packages and every resource outside the component folder or the
//     packages, and resolves loaders only from the packages.
import fs from 'node:fs';
import path from 'node:path';

/**
 * The packages generated components import (src/pega-dx.ts, src/studio.ts exportFormTemplate, src/pega-*.ts, the
 * runtime sources; collected over every kind in scripts/dx-samples.ts lintPackages): the component code, its typedefs,
 * and the demo story/test files that sit beside it (never bundled, but linted).
 */
export const ALLOWED_PACKAGES = Object.freeze([
  'react', 'styled-components', '@pega/cosmos-react-core', '@pega/pcore-pconnect-typedefs',
  // Pega's work components (Stages, Tasks) for the live case widgets (runtime/StudioCaseLive.tsx); in Pega's starter too.
  '@pega/cosmos-react-work',
  '@storybook/react', '@storybook/blocks', '@testing-library/react',
  // The generated demo.test.tsx checks accessibility with axe (Pega's component guidance); tests are never bundled.
  'axe-core',
]);
const SCRIPT = /\.(tsx?|jsx?|mjs|cjs)$/i;
const SAFE_SUBPATH = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;

/** Why a module request is refused, or '' when it is allowed. */
export function specifierProblem(specifier) {
  if (typeof specifier !== 'string' || !specifier) return 'an empty request';
  if (/[!?#\\\0]|[\u0000-\u001f]/.test(specifier)) return 'loader syntax, a query or an unusual character';
  if (specifier.startsWith('/')) return 'an absolute path';
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) return 'a URL scheme (file:, node:, data:, …)';
  if (specifier.split('/').some(part => part === '..')) return 'a parent folder (..)';
  if (specifier.startsWith('.')) return /^\.\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(specifier) && !specifier.includes('..') ? '' : 'a relative path other than ./<file>';
  const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
  if (!ALLOWED_PACKAGES.includes(name)) return `a package the studio does not use (${name})`;
  const rest = specifier.slice(name.length);
  return rest === '' || (rest.startsWith('/') && SAFE_SUBPATH.test(rest.slice(1))) ? '' : 'an unusual package path';
}

/** Problems in one script file, read with the TypeScript compiler `ts` (the builder's own typescript package). */
export function scriptProblems(ts, name, text) {
  const problems = [];
  const kind = /\.tsx$/i.test(name) ? ts.ScriptKind.TSX : /\.jsx$/i.test(name) ? ts.ScriptKind.JSX : /\.(js|mjs|cjs)$/i.test(name) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  const at = node => `${name}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  const request = (node, specifier) => {
    if (!specifier || !ts.isStringLiteralLike(specifier)) { problems.push(`${at(node)}: a module request that is not a plain string`); return; }
    const why = specifierProblem(specifier.text);
    if (why) problems.push(`${at(node)}: refused module request "${specifier.text.slice(0, 80)}" (${why})`);
  };
  // Triple-slash references pull other files into the TypeScript program: only ./<file> and the allowed packages.
  const references = [
    ...source.referencedFiles.map(ref => [ref.fileName, ref.fileName.startsWith('.') ? ref.fileName : `./${ref.fileName}`]),
    ...source.typeReferenceDirectives.map(ref => [ref.fileName, ref.fileName]),
  ];
  for (const [shown, specifier] of references) {
    const why = specifierProblem(specifier);
    if (why) problems.push(`${name}: refused reference "${shown.slice(0, 80)}" (${why})`);
  }
  const visit = node => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) { if (node.moduleSpecifier || ts.isImportDeclaration(node)) request(node, node.moduleSpecifier); }
    else if (ts.isImportEqualsDeclaration(node)) {
      if (ts.isExternalModuleReference(node.moduleReference)) request(node, node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node)) {
      const literal = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : null;
      request(node, literal);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      // import(…), require(…), require.resolve(…) and friends.
      if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) request(node, node.arguments[0]);
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL' && node.arguments?.length > 1) {
      // new URL('./x', import.meta.url) makes webpack bundle that file as an asset.
      problems.push(`${at(node)}: new URL(…, import.meta.url) is not allowed`);
    }
    if (ts.isIdentifier(node) && ['__non_webpack_require__', '__webpack_require__', '__webpack_modules__', '__non_webpack_module__'].includes(node.text)) problems.push(`${at(node)}: ${node.text} is not allowed`);
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && ['require', 'module'].includes(node.expression.text)) problems.push(`${at(node)}: ${node.expression.text}.${node.name.text} is not allowed`);
    if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) problems.push(`${at(node)}: import.meta is not allowed`);
    ts.forEachChild(node, visit);
    // JSDoc is not a child in the syntax tree, but its type expressions can name modules (`@type {import('x')}`,
    // `@import`): read them too (review F8), so a request cannot hide in a comment the compiler reads.
    for (const doc of node.jsDoc ?? []) visit(doc);
  };
  visit(source);
  return problems;
}

/** Problems in a submitted stylesheet: no imports, compositions, plugins or file references. */
export function cssProblems(name, text) {
  const problems = [];
  const css = String(text).replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /@(import|plugin|config|reference|source|use|forward|value|tailwind|apply|custom-media|custom-selector)\b/i.exec(css);
  if (rule) problems.push(`${name}: @${rule[1]} is not allowed in published styles`);
  if (/\bcomposes\s*:/i.test(css)) problems.push(`${name}: composes is not allowed in published styles`);
  if (/\bimage-set\s*\(|\bsrc\s*\(/i.test(css)) problems.push(`${name}: image-set()/src() is not allowed in published styles`);
  for (const match of css.matchAll(/\burl\s*\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
    const target = match[2].trim();
    if (!/^(data:|https:\/\/|#)/i.test(target)) problems.push(`${name}: url(${target.slice(0, 60)}) must be a data: or https: address`);
  }
  // A url( the pattern above could not read (escapes, nesting) is refused too.
  const urls = (css.match(/\burl\s*\(/gi) ?? []).length;
  if (urls !== [...css.matchAll(/\burl\s*\(\s*(['"]?)([^'")]*)\1\s*\)/gi)].length) problems.push(`${name}: an unreadable url() in published styles`);
  return problems;
}

/** Every problem in a set of submitted files ({ name: text }); `ts` is the TypeScript compiler module. */
export function sourceProblems(files, ts) {
  const problems = [];
  for (const [name, text] of Object.entries(files ?? {})) {
    // The studio generates TypeScript only: plain JavaScript files are refused outright (review F8), so nothing relies on
    // how the bundler's tools treat .js (checkJs, JSDoc types, loaders picked by extension).
    if (/\.(jsx?|mjs|cjs)$/i.test(name)) problems.push(`${name}: JavaScript files are not published (the studio generates TypeScript only)`);
    if (SCRIPT.test(name)) problems.push(...scriptProblems(ts, name, String(text)));
    else if (/\.(css|scss|sass|less)$/i.test(name)) problems.push(...cssProblems(name, String(text)));
  }
  return problems;
}

const real = file => { try { return fs.realpathSync(file); } catch { return path.resolve(file); } };
const inside = (file, folders) => folders.some(folder => file === folder || file.startsWith(folder + path.sep));
const NAME = 'StudioPublishGuard';

/** The webpack plugin: see the file header (3). `componentDir` and `modules` (plus a patch's `overlay` of packages,
 * when the build is for one Pega patch) are the only folders a build may read. */
export class PublishGuardPlugin {
  constructor({ componentDir, modules, overlay, marker }) {
    this.marker = marker ?? null;
    this.component = real(componentDir);
    this.modules = real(modules);
    this.packages = overlay ? [this.modules, real(overlay)] : [this.modules];
  }
  apply(compiler) {
    const fail = message => { throw new Error(`Refused by the publish guard: ${message}`); };
    // Library builds run webpack in a child process: the marker tells the parent the guard reached a real compiler.
    if (this.marker) fs.appendFileSync(this.marker, `${process.pid}\n`);
    compiler.resolverFactory.hooks.resolveOptions.for('loader').tap(NAME, options => ({ ...options, modules: [this.modules] }));
    compiler.hooks.normalModuleFactory.tap(NAME, factory => {
      factory.hooks.beforeResolve.tap(NAME, data => {
        const issuer = data.contextInfo?.issuer ?? '';
        if (String(data.request).includes('!') && (!issuer || SCRIPT.test(issuer))) fail(`a request with loader syntax (${path.basename(issuer) || 'entry'})`);
      });
      factory.hooks.afterResolve.tap(NAME, data => {
        const create = data.createData ?? {};
        for (const loader of create.loaders ?? []) {
          const file = String(loader.loader ?? loader);
          if (!path.isAbsolute(file) || !inside(real(file), [this.modules])) fail(`a loader outside the builder's packages (${path.basename(file)})`);
        }
        const resource = String(create.resource ?? '');
        if (!resource || resource.startsWith('data:')) return;
        const file = (create.resourceResolveData?.path) || resource.replace(/[?#].*$/, '');
        if (!path.isAbsolute(file) || !inside(real(file), [this.component, ...this.packages])) fail(`a file outside the component (${path.basename(file)})`);
      });
    });
  }
}

/**
 * Puts the guard on every webpack compiler the builder creates (DXCB calls webpack(config) itself, so the config cannot
 * be passed in): Compiler#run and #watch apply the plugin first; child compilers copy the factory taps.
 */
export function guardWebpack(webpack, options) {
  const { Compiler } = webpack;
  if (Compiler.prototype.__studioGuard) return;
  Compiler.prototype.__studioGuard = true;
  for (const method of ['run', 'watch', 'compile']) {
    const original = Compiler.prototype[method];
    Compiler.prototype[method] = function guarded(...args) {
      if (!this.__studioGuarded && !this.isChild()) { this.__studioGuarded = true; new PublishGuardPlugin(options).apply(this); }
      return original.apply(this, args);
    };
  }
}
