import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import { withoutFontFaces } from './constellation-preview.ts';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

test('the studio CSS entry points load no font (or anything) from Google Fonts (N-1)', () => {
  // Every stylesheet the studio bundle imports from src/ (index.css pulls in fonts.css, styles.css, chrome.css …).
  const sheets = readdirSync(new URL('src/', root)).filter(name => name.endsWith('.css'));
  assert.ok(sheets.includes('index.css') && sheets.includes('fonts.css'));
  for (const sheet of sheets) assert.doesNotMatch(read(`src/${sheet}`), /fonts\.(googleapis|gstatic)\.com/, `src/${sheet} reaches Google Fonts`);
  assert.doesNotMatch(read('index.html'), /fonts\.(googleapis|gstatic)\.com/);
  assert.match(read('src/index.css'), /^@import "\.\/fonts\.css" layer\(studio\);$/m);
});

test('the studio fonts are served from its own @fontsource-variable packages, at exactly pinned versions', () => {
  const fonts = read('src/fonts.css');
  const files = [...fonts.matchAll(/url\('@fontsource-variable\/([^']+)'\)/g)].map(match => match[1]);
  assert.equal(files.length, 8);
  for (const file of files) assert.ok(existsSync(new URL(`node_modules/@fontsource-variable/${file}`, root)), file);
  const dev = JSON.parse(read('package.json')).devDependencies as Record<string, string>;
  for (const font of ['geist', 'geist-mono', 'dm-sans', 'manrope']) assert.match(dev[`@fontsource-variable/${font}`] ?? '', /^\d+\.\d+\.\d+$/, `${font} pinned exactly (src/fonts.css names its files)`);
});

test('the CSS copied to the runners and prototypes has no studio-relative font address (N-1 review)', () => {
  // As a browser serialises the built sheet: the @font-face rules inside @layer studio, with Vite's /assets/ address.
  const copied = `@layer studio { @font-face { font-family: "DM Sans"; font-style: normal; font-display: swap; font-weight: 100 1000; src: url("/assets/dm-sans-latin-wght-normal-Xz1IZZA0.woff2") format("woff2"); unicode-range: U+0-FF; } }
@layer studio { :root { font-family: "DM Sans", system-ui, sans-serif; } }
.p-4 { padding: calc(var(--spacing) * 4); }`;
  const sent = withoutFontFaces(copied);
  assert.doesNotMatch(sent, /@font-face|\.woff2|\/assets\//);
  assert.match(sent, /:root \{ font-family: "DM Sans"/);
  assert.match(sent, /\.p-4 \{ padding/);
  // And the source sheet as written: nothing of it is left.
  assert.doesNotMatch(withoutFontFaces(read('src/fonts.css')), /@font-face|url\(/);
});

test('the runner declares the same studio font files and ranges as src/fonts.css', () => {
  const faces = (css: string) => [...css.matchAll(/@font-face\{font-family:'([^']+)';[^}]*?font-weight:([^;]+);src:url\('@fontsource-variable\/([^']+)'\)[^}]*unicode-range:([^}]+)\}/g)].map(m => `${m[1]}|${m[2]}|${m[3]}|${m[4]}`).sort();
  const runner = read('pega-runner/src/studio/studio-fonts.ts');
  const imports = Object.fromEntries([...runner.matchAll(/^import (\w+) from 'studio-fonts\/([^']+)';$/gm)].map(m => [m[1], m[2]]));
  const rows = [...runner.matchAll(/^ {2}\['([^']+)', '([^']+)', (\w+), '([^']+)'\],$/gm)].map(m => `${m[1]}|${m[2]}|${imports[m[3]]}|${m[4]}`).sort();
  assert.equal(rows.length, 8);
  assert.deepEqual(rows, faces(read('src/fonts.css')));
  // The runner's webpack alias points at the studio's packages.
  assert.match(read('pega-runner/webpack.config.js'), /'studio-fonts': path\.resolve\(__dirname, '\.\.', 'node_modules', '@fontsource-variable'\)/);
});

test('the online sign-in page brings its own look: loaded by main.tsx, before the studio files (live 2026-12-29)', () => {
  assert.match(read('src/main.tsx'), /^import '\.\/gate\.css';$/m);
  assert.match(read('src/gate.css'), /html \.gate \.button\.primary/);
  assert.doesNotMatch(read('src/tactile.css'), /\.gate \{/);
});
