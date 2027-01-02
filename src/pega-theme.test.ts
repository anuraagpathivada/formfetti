import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { builtInKits } from './design-kits.ts';
import { fontScaleFor, pegaTheme, pegaThemeFileName, schemaProblems } from './pega-theme.ts';
import { neutralStyle } from './style.ts';

// Pega's own schema ships with Cosmos (installed by `npm run setup:publish`); both Pega versions are checked when present.
const schemas = ['25', '26'].map(version => `.publish-modules/${version}/node_modules/@pega/cosmos-react-core/lib/theme/themeOverrides.schema.json`).filter(existsSync);

test('every starting kit becomes a Pega theme that Pega’s schema accepts', { skip: !schemas.length && !process.env.CI && 'Pega packages not installed' }, () => {
  for (const file of schemas) {
    const schema = JSON.parse(readFileSync(file, 'utf8'));
    for (const kit of builtInKits) assert.deepEqual(schemaProblems(pegaTheme(kit.theme).theme, schema), [], `${kit.name} (${file})`);
  }
});

test('the schema check reports unknown keys and wrong types', () => {
  const schema = { type: 'object', properties: { base: { type: 'object', properties: { spacing: { type: 'string' } }, additionalProperties: false } } };
  assert.deepEqual(schemaProblems({ base: { spacing: 4, colour: 'x' } }, schema), ['base.spacing: integer, Pega expects string', 'base.colour: not in Pega\'s theme schema']);
});

test('colours, type, spacing and shapes map to Pega theme keys', () => {
  const { theme, mode } = pegaTheme({
    theme: 'ocean', radius: 8, primary: '', overrides: { primary: '#123456' },
    style: { ...neutralStyle, font: 'inter', buttonShape: 'pill', inputStyle: 'filled', components: { type: { base: 15, ratio: 120, lineHeight: 150 }, space: { unit: 4 }, input: { radius: 4 }, heading: { weight: 700 } } },
  });
  assert.equal(mode, 'light');
  const base = theme.base as Record<string, unknown>, palette = base.palette as Record<string, string>;
  assert.equal(palette['brand-primary'], '#123456');
  assert.equal(palette.interactive, '#123456');
  assert.equal(base['border-radius'], '0.5rem');
  assert.equal(base['font-size'], '0.9375rem');
  assert.equal(base['font-scale'], 'minorThird');
  assert.equal(base['line-height'], '1.5');
  assert.equal(base.spacing, '0.5rem');
  assert.match(String(base['font-family']), /Inter/);
  const components = theme.components as Record<string, Record<string, unknown>>;
  assert.equal(components.button['border-radius'], 9999);
  // Form-control radius is a multiple of the base radius in Cosmos.
  assert.equal(components['form-control']['border-radius'], 0.5);
  assert.ok(components['form-control']['background-color']);
  assert.deepEqual((components.text as Record<string, unknown>).h1, { 'font-weight': 700 });
});

test('dark kits give a dark Pega theme and notes explain what Pega cannot take', () => {
  const result = pegaTheme({ theme: 'midnight', radius: 0, primary: '', style: { ...neutralStyle, backdrop: 'mesh', components: { button: { radius: 12 } } } });
  assert.equal(result.mode, 'dark');
  assert.equal((result.theme.base.palette as Record<string, string>).dark, '#fafafa');
  assert.ok(result.notes.some(note => /Gradients/.test(note)));
  assert.ok(result.notes.some(note => /square/.test(note)));
});

test('helpers', () => {
  assert.equal(fontScaleFor(1.13), 'majorSecond');
  assert.equal(fontScaleFor(1), 'linear');
  assert.equal(pegaThemeFileName('My kit / v2'), 'My-kit-v2-pega-theme.json');
});

test('like Pega\'s own themes: brand focus rings, case header and stages, navigation colours, button text and labels', async () => {
  const { builtInKits } = await import('./design-kits.ts');
  const { resolveTheme } = await import('./themes.ts');
  const kit = builtInKits.find(item => item.name === 'Fintech indigo')!;
  const colors = resolveTheme(kit.theme);
  const { theme } = pegaTheme(kit.theme) as { theme: any };
  assert.equal(theme.base.shadow['focus-solid'], `0 0 0 0.0625rem ${colors.primary}`);
  assert.equal(theme.components['case-view'].header.background, colors.primary);
  assert.equal(theme.components['case-view'].stages.status.current['foreground-color'], colors['primary-foreground']);
  assert.match(theme.components['case-view'].stages.status.completed.background, /^#[0-9a-f]{6}$/);
  assert.equal(theme.components['app-shell'].nav.background, colors.secondary);
  assert.equal(theme.components.button['foreground-color'], colors['primary-foreground']);
  assert.equal(theme.components.label['foreground-color'], colors['card-foreground']);
});

test('font notes: a font Pega 26.1 ships needs nothing, another one is uploaded to the application', async () => {
  const { fontNote } = await import('./pega-theme.ts');
  assert.match(fontNote('Inter', 'system-ui, sans-serif', 'The text'), /Pega 26\.1 ships: nothing to add/);
  assert.match(fontNote('Geist', 'system-ui, sans-serif', 'Headings'), /does not ship: upload its font files .*pyC11nCustomFonts.*otherwise Pega shows system-ui/);
});

test('a font Pega does not ship blocks the theme, with the nearest font Pega ships to use instead', async () => {
  const { pegaFontProblems } = await import('./pega-theme.ts');
  const { normalizeStyle } = await import('./style.ts');
  assert.deepEqual(pegaFontProblems(normalizeStyle({ font: 'inter' } as never)), []);
  assert.deepEqual(pegaFontProblems(normalizeStyle({ font: 'geist', headingFont: 'playfair-display' } as never)).map(problem => [problem.part, problem.family, problem.useFamily]),
    [['font', 'Geist', 'Inter'], ['headingFont', 'Playfair Display', 'Lora']]);
  assert.deepEqual(pegaFontProblems(normalizeStyle({ font: 'system' } as never)), [], 'system fonts need no files');
});
