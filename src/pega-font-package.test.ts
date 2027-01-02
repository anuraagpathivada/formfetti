import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontFaceCss, fontFileName, fontFiles, fontSteps, googleCss, latinFiles, packageFonts, setUploaded, uploadedFonts } from './pega-font-package.ts';
import { pegaFontProblems } from './pega-theme.ts';
import { normalizeStyle } from './style.ts';

const style = (font: string, headingFont = 'body') => normalizeStyle({ font, headingFont } as never);

test('only fonts Pega does not ship go in the package, with their weights', () => {
  assert.deepEqual(packageFonts(style('inter')), []);
  assert.deepEqual(packageFonts(style('lato')), [{ id: 'lato', family: 'Lato', weights: [400, 700] }]);
  assert.deepEqual(packageFonts(style('dm-sans', 'merriweather')).map(font => font.family), ['DM Sans', 'Merriweather']);
  assert.deepEqual(packageFonts(style('lato', 'lato')).length, 1);
});

test('file names are rule-safe and the CSS reads them from webwb', () => {
  assert.equal(fontFileName('DM Sans', 500), 'DMSans500');
  assert.equal(fontFileName('Source Sans 3', 400), 'SourceSans3400');
  const css = fontFaceCss([{ id: 'lato', family: 'Lato', weights: [400, 700] }]);
  assert.equal((css.match(/@font-face/g) ?? []).length, 2);
  assert.match(css, /font-family: 'Lato';\n  font-style: normal;\n  font-weight: 700;\n  font-display: swap;\n  src: url\(webwb\/Lato700\.woff2\) format\('woff2'\);/);
});

test('steps name every file, the directory and the ruleset', () => {
  const steps = fontSteps([{ id: 'lato', family: 'Lato', weights: [400, 700] }], 'CustomConstellation');
  assert.match(steps, /Binary File, once for each file below \(2 in all\)/);
  assert.match(steps, /App Name \(Directory\): webwb · File type \(extension\): woff2/);
  assert.match(steps, /Ruleset: CustomConstellation/);
  assert.match(steps, /- Lato400\.woff2\n {3}- Lato700\.woff2/);
  assert.match(steps, /pyC11nCustomFonts/);
  assert.match(steps, /I uploaded the font to Pega/);
});

// A Google Fonts css2 answer (shape as served to current browsers: one block per subset, latin last).
const SAMPLE = `/* latin-ext */
@font-face { font-family: 'Lato'; font-style: normal; font-weight: 400; font-display: swap; src: url(https://fonts.gstatic.com/s/lato/v24/ext400.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Lato'; font-style: normal; font-weight: 400; font-display: swap; src: url(https://fonts.gstatic.com/s/lato/v24/latin400.woff2) format('woff2'); }
/* latin-ext */
@font-face { font-family: 'Lato'; font-style: normal; font-weight: 700; font-display: swap; src: url(https://fonts.gstatic.com/s/lato/v24/ext700.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Lato'; font-style: normal; font-weight: 700; font-display: swap; src: url(https://fonts.gstatic.com/s/lato/v24/latin700.woff2) format('woff2'); }`;

test('reads the Latin WOFF2 file of each weight from Google Fonts', async () => {
  assert.equal(googleCss({ id: 'dm-sans', family: 'DM Sans', weights: [400, 500] }), 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500&display=swap');
  assert.deepEqual([...latinFiles(SAMPLE)], [[400, 'https://fonts.gstatic.com/s/lato/v24/latin400.woff2'], [700, 'https://fonts.gstatic.com/s/lato/v24/latin700.woff2']]);
  const asked: string[] = [];
  const get = async (url: string) => { asked.push(url); return { ok: true, status: 200, text: async () => SAMPLE, arrayBuffer: async () => new Uint8Array([1, 2, url.length % 256]).buffer }; };
  const files = await fontFiles([{ id: 'lato', family: 'Lato', weights: [400, 700] }], get);
  assert.deepEqual(Object.keys(files), ['Lato400.woff2', 'Lato700.woff2']);
  assert.equal(asked.filter(url => url.includes('gstatic')).length, 2);
  await assert.rejects(fontFiles([{ id: 'lato', family: 'Lato', weights: [300] }], get), /no Lato 300 file/);
  await assert.rejects(fontFiles([{ id: 'lato', family: 'Lato', weights: [400] }], async () => ({ ok: false, status: 503, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) })), /did not answer for Lato \(503\)/);
});

test('"uploaded" is remembered per Pega server and lets the theme use the font', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  assert.deepEqual(uploadedFonts('https://pega.example.com', storage), []);
  assert.deepEqual(setUploaded('https://pega.example.com', 'Lato', true, storage), ['Lato']);
  assert.deepEqual(uploadedFonts('https://other.example.com', storage), []);
  assert.equal(pegaFontProblems(style('lato')).length, 1);
  assert.equal(pegaFontProblems(style('lato'), uploadedFonts('https://pega.example.com', storage)).length, 0);
  assert.deepEqual(setUploaded('https://pega.example.com', 'Lato', false, storage), []);
});

test('a variable font is one file with a weight range (one Binary File rule)', async () => {
  const geist = packageFonts(style('geist'));
  assert.deepEqual(geist, [{ id: 'geist', family: 'Geist', weights: [400, 500, 600, 700], variable: true }]);
  const css = fontFaceCss(geist);
  assert.equal((css.match(/@font-face/g) ?? []).length, 1);
  assert.match(css, /font-weight: 400 700;\n  font-display: swap;\n  src: url\(webwb\/Geist\.woff2\)/);
  assert.match(fontSteps(geist), /\(1 in all\)[\s\S]*- Geist\.woff2/);
  const sample = SAMPLE.replace(/Lato/g, 'Geist').replace(/latin700/g, 'latin400').replace(/weight: 700/g, 'weight: 500');
  let fetched = 0;
  const files = await fontFiles(geist.map(font => ({ ...font, weights: [400, 500] })), async (url: string) => { if (url.includes('gstatic')) fetched += 1; return { ok: true, status: 200, text: async () => sample, arrayBuffer: async () => new ArrayBuffer(4) }; });
  assert.deepEqual(Object.keys(files), ['Geist.woff2']);
  assert.equal(fetched, 1);
});
