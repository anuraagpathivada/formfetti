import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_PREFS_CSS } from './app-prefs-css.ts';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function prefsRuntime(): Promise<Record<string, any>> {
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const built = await esbuild.build({ entryPoints: [path.join(root, 'src/runtime/AppPrefs.tsx')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react-dom'] });
  esbuild.stop();
  const module = { exports: {} as Record<string, any> };
  new Function('module', 'exports', 'require', built.outputFiles![0].text)(module, module.exports, require);
  return module.exports;
}
/** A stand-in for <html>: its classes and inline style properties. */
function fakeRoot() {
  const classes = new Set<string>(); const style = new Map<string, string>();
  return { classes, style, el: { classList: { toggle: (name: string, on: boolean) => { if (on) classes.add(name); else classes.delete(name); } }, style: { setProperty: (name: string, value: string) => style.set(name, value), removeProperty: (name: string) => style.delete(name) } } };
}

test('personal settings: stored values are read safely, unknown ones fall back to the app look', async () => {
  const { readPrefs, DEFAULT_PREFS } = await prefsRuntime();
  assert.deepEqual(readPrefs(null), DEFAULT_PREFS);
  assert.deepEqual(readPrefs('not json'), DEFAULT_PREFS);
  assert.deepEqual(readPrefs('{"mode":"dark","accent":"teal","size":"larger","collapsed":true}'), { mode: 'dark', accent: 'teal', size: 'larger', collapsed: true });
  assert.deepEqual(readPrefs('{"mode":"neon","accent":"constructor","size":"huge","collapsed":"yes"}'), DEFAULT_PREFS, 'nothing unknown gets through');
});

test('personal settings: light/dark against the designed look, accent per mode, size and fold classes', async () => {
  const { applyPrefs, isDark, ACCENTS } = await prefsRuntime();
  assert.equal(isDark({ mode: 'designed' }, true, false), true);
  assert.equal(isDark({ mode: 'designed' }, false, true), false, 'as designed ignores the device');
  assert.equal(isDark({ mode: 'device' }, false, true), true);
  assert.equal(isDark({ mode: 'light' }, true, true), false);
  const light = fakeRoot();
  (globalThis as any).window = { matchMedia: () => ({ matches: false }) };
  applyPrefs({ mode: 'dark', accent: 'teal', size: 'large', collapsed: true }, false, light.el);
  assert.deepEqual([...light.classes].sort(), ['dark', 'ff-collapsed', 'ff-dark', 'ff-size-large']);
  assert.equal(light.style.get('--primary'), ACCENTS.teal.dark[0], 'dark mode takes the lighter accent');
  assert.equal(light.style.get('--primary-foreground'), ACCENTS.teal.dark[1]);
  applyPrefs({ mode: 'light', accent: '', size: 'default', collapsed: false }, true, light.el);
  assert.deepEqual([...light.classes], ['ff-light'], 'a light page on a dark look');
  assert.equal(light.style.size, 0, "no accent: the app's own colour");
  applyPrefs({ mode: 'designed', accent: 'rose', size: 'default', collapsed: false }, true, light.el);
  assert.deepEqual([...light.classes], ['dark'], 'as designed: no palette of its own');
  delete (globalThis as any).window;
});

test('personal settings: every accent reads at 4.5:1 with its text and on the page', async () => {
  const { ACCENTS } = await prefsRuntime();
  const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Every look's page, card and muted colours (shells.ts LOOK_ARGS; Aurora's see-through card on its page), the person's
  // own light palette, and both dark palettes (the person's and Dusk's).
  const light = ['#ffffff', '#f7f9fc', '#eef3f9', '#eef0ff', '#eceae6', '#f5f3ef', '#e4e1dc', '#fff8f3', '#fff1ea', '#eef2f7'];
  const dark = ['#0f141c', '#161c26', '#1d2532', '#0e1524', '#151e30', '#1c2740'];
  for (const [name, accent] of Object.entries(ACCENTS) as [string, any][]) {
    assert.ok(ratio(accent.light[0], accent.light[1]) >= 4.5, `${name} light button`);
    for (const page of light) assert.ok(ratio(accent.light[0], page) >= 4.5, `${name} on ${page}: ${ratio(accent.light[0], page).toFixed(2)}`);
    assert.ok(ratio(accent.dark[0], accent.dark[1]) >= 4.5, `${name} dark button`);
    for (const page of dark) assert.ok(ratio(accent.dark[0], page) >= 4.5, `${name} dark on ${page}`);
  }
});

test('personal settings: the menu draws its choices as labelled radio groups; CSS folds only on wide screens', async () => {
  const runtime = await prefsRuntime();
  const { renderToStaticMarkup } = require('react-dom/server') as typeof import('react-dom/server');
  const { createElement } = require('react') as typeof import('react');
  const closed = renderToStaticMarkup(createElement(runtime.YouMenu, { name: 'Sam Lee', prefs: runtime.DEFAULT_PREFS, change: () => {} }));
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, />SL</, 'initials');
  assert.doesNotMatch(closed, /Appearance/, 'closed until clicked');
  const toggle = renderToStaticMarkup(createElement(runtime.MenuToggle, { collapsed: true, onToggle: () => {} }));
  assert.match(toggle, /aria-pressed="true" aria-label="Fold the menu" title="Show the menu"/, "one state: pressed = folded");
  assert.match(APP_PREFS_CSS, /@media \(min-width: 761px\) \{\n:root\.ff-collapsed \.studio-app-side \{ grid-template-columns: 72px 1fr; \}/);
  assert.match(APP_PREFS_CSS, /@media \(max-width: 760px\) \{ \.ff-fold \{ display: none; \} \}/);
  // A folded menu that hides entirely leaves ONE full-width column: never a 0-wide first track the page would fall into
  // (the body has no grid-column; review 2026-12-23).
  assert.doesNotMatch(APP_PREFS_CSS, /grid-template-columns: 0 1fr/);
  assert.equal(APP_PREFS_CSS.split('grid-template-columns: minmax(0, 1fr)').length - 1, 2);
  assert.doesNotMatch(APP_PREFS_CSS, /\.ff-av\b/, "the look rail's avatar class is not restyled");
  assert.doesNotMatch(APP_PREFS_CSS, /infinite/);
  assert.match(APP_PREFS_CSS, /:root\.ff-size-larger \.studio-app-rail \{ top: calc\(var\(--ff-bar, 0px\) \/ 1\.25\); max-height: calc\(\(100vh - var\(--ff-bar, 0px\)\) \/ 1\.25\); \}/, 'the zoomed rail still fits the screen');
  const { hashed } = runtime;
  const id = await hashed('sam.lee@example.com');
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.doesNotMatch(id, /sam|example/, 'the operator ID is not kept');
  assert.equal(await hashed(''), '');
  assert.notEqual(await hashed('sam.lee@example.com'), await hashed('alex.kim@example.com'), 'one key per person');
  assert.equal(await hashed('sam.lee@example.com'), id, 'the same person finds their settings again');
  assert.notEqual(await hashed('sam.lee@example.com', 'Claims@a.example'), await hashed('sam.lee@example.com', 'Claims@b.example'), 'one key per app address');
  assert.match(APP_PREFS_CSS, /:root\.ff-size-larger \.studio-app-main, :root\.ff-size-larger \.studio-app-rail \{ zoom: 1\.25; \}/);
});

test("personal settings: one person's settings are never saved under another's name (shared device)", async () => {
  const { ownerChange, savesFor, DEFAULT_PREFS } = await prefsRuntime();
  const stored: Record<string, string> = { sam: '{"mode":"dark","accent":"rose","size":"large","collapsed":false}' };
  const read = (who: string) => stored[who] ?? null;
  const lastPerson = { owner: '', prefs: { mode: 'light', accent: 'teal', size: 'larger', collapsed: true } };
  assert.equal(savesFor(lastPerson.owner, ''), false, 'nothing saved before Pega names the operator');
  assert.equal(savesFor(lastPerson.owner, 'sam'), false, "the last person's settings are not saved as Sam's");
  const sam = ownerChange(lastPerson, 'sam', read);
  assert.deepEqual(sam, { owner: 'sam', prefs: { mode: 'dark', accent: 'rose', size: 'large', collapsed: false } });
  assert.equal(savesFor(sam.owner, 'sam'), true);
  assert.equal(ownerChange(sam, 'sam', read), sam, 'same person: unchanged (no loop)');
  assert.deepEqual(ownerChange(sam, 'alex', read), { owner: 'alex', prefs: DEFAULT_PREFS }, "someone new starts from the app's look");
  assert.equal(ownerChange(sam, '', read), sam);
});
