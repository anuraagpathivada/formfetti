import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorValue, designTokens, flattenTokens, tokensCss, tokensJson } from './design-tokens.ts';
import type { TokenGroup } from './design-tokens.ts';
import { neutralStyle } from './style.ts';
import { resolveTheme, themeTokens } from './themes.ts';
import type { ThemeSettings } from './themes.ts';

const plain: ThemeSettings = { theme: 'constellation', radius: 10, primary: '', style: { ...neutralStyle } };
const styled: ThemeSettings = {
  theme: 'ocean', radius: 6, primary: '', overrides: { primary: '#0b3d91' },
  style: {
    ...neutralStyle, surface: 'soft', gradientButtons: true, gradient: 'custom', gradientFrom: '#112233', gradientTo: '#445566',
    font: 'inter', headingFont: 'serif',
    components: { type: { base: 16, ratio: 125, lineHeight: 150 }, space: { unit: 4 }, button: { height: 40, radius: 20, primary: 'accent', weight: 600 }, input: { border: '#ff0000' }, card: { shadow: 'soft', padding: 24 } },
  },
};

/** Every token in the document follows the DTCG rules this module relies on. */
function assertWellFormed(group: TokenGroup) {
  for (const token of flattenTokens(group)) {
    assert.ok(token.type, `${token.path.join('.')} has a type`);
    assert.ok(!token.path.some(part => part.startsWith('$') || /[{}.]/.test(part)), `${token.path.join('.')} uses allowed names`);
    if (typeof token.value === 'string' && token.value.startsWith('{')) {
      const target = token.value.slice(1, -1).split('.');
      assert.ok(flattenTokens(group).some(other => other.path.join('.') === target.join('.')), `alias ${token.value} resolves`);
    }
  }
}

test('colours are the resolved theme, in the 2025.10 colour format', () => {
  const tokens = designTokens({ name: 'Plain', theme: plain });
  const colors = resolveTheme(plain);
  const color = tokens.color as Record<string, { $value: { hex: string } }>;
  assert.equal((tokens.color as { $type: string }).$type, 'color');
  for (const token of themeTokens) assert.equal(color[token].$value.hex, colors[token]);
  assert.deepEqual(colorValue('#ff8000'), { colorSpace: 'srgb', components: [1, 0.502, 0], hex: '#ff8000' });
  assert.deepEqual(tokens.radius, { base: { $type: 'dimension', $value: { value: 10, unit: 'px' }, $description: 'Corner radius of the theme (cards, inputs, buttons).' } });
  assertWellFormed(tokens);
});

test('a plain theme writes no font, spacing, gradient or component tokens (nothing invented)', () => {
  const tokens = designTokens({ name: 'Plain', theme: plain });
  assert.equal(tokens.font, undefined);
  assert.equal(tokens.space, undefined);
  assert.equal(tokens.component, undefined);
  assert.equal((tokens.color as Record<string, unknown>).gradient, undefined);
  assert.deepEqual(tokens.$extensions, { 'studio.constellation': { theme: 'constellation', dark: false } });
});

test('style settings become font, type scale, spacing, gradient and component tokens', () => {
  const tokens = designTokens({ name: 'Styled', theme: styled, kit: { id: 'k1', name: 'Bank kit', version: 3, base: plain } });
  const flat = Object.fromEntries(flattenTokens(tokens).map(token => [token.path.join('.'), token]));
  assert.equal((flat['color.primary'].value as { hex: string }).hex, '#0b3d91');
  assert.equal((flat['color.gradient.start'].value as { hex: string }).hex, '#112233');
  assert.equal(flat['color.gradient.start'].type, 'color');
  assert.deepEqual(flat['font.family.body'].value, ['Inter', 'system-ui', 'sans-serif']);
  assert.equal(flat['font.family.heading'].type, 'fontFamily');
  assert.deepEqual(flat['font.size.body'].value, { value: 16, unit: 'px' });
  assert.deepEqual(flat['font.size.h1'].value, { value: 39, unit: 'px' });
  assert.equal(flat['font.line-height'].value, 1.5);
  assert.deepEqual(flat['space.4'].value, { value: 16, unit: 'px' });
  assert.equal(flat['space.4'].type, 'dimension');
  assert.equal(flat['component.button.background'].value, '{color.accent}');
  assert.equal(flat['component.button.font-weight'].type, 'fontWeight');
  assert.equal((flat['component.input.border'].value as { hex: string }).hex, '#ff0000');
  assert.equal(flat['component.card.shadow'].type, 'shadow');
  assert.equal((flat['component.card.shadow'].value as { color: { alpha: number } }[])[1].color.alpha, 0.25);
  assert.deepEqual((tokens.$extensions as Record<string, { kit?: unknown }>)['studio.constellation'].kit, { id: 'k1', name: 'Bank kit', version: 3 });
  assertWellFormed(tokens);
});

test('JSON round-trips; CSS custom properties follow the token paths and resolve aliases', () => {
  const json = tokensJson({ name: 'Styled', theme: styled });
  assert.deepEqual(JSON.parse(json), designTokens({ name: 'Styled', theme: styled }));
  const css = tokensCss({ name: 'Styled */ x', theme: styled });
  assert.match(css, /^\/\* Design tokens of "Styled  x" from Formfetti\. \*\/\n:root \{\n/);
  assert.match(css, /\n {2}--color-primary: #0b3d91;\n/);
  assert.match(css, /\n {2}--radius-base: 6px;\n/);
  assert.match(css, /\n {2}--space-0: 0;\n/);
  assert.match(css, /\n {2}--font-family-body: Inter, system-ui, sans-serif;\n/);
  assert.match(css, /\n {2}--font-family-heading: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif;\n/);
  assert.match(css, /\n {2}--component-button-background: var\(--color-accent\);\n/);
  assert.match(css, /\n {2}--component-card-shadow: 0px 1px 2px 0px rgb\(15 23 42 \/ 0\.06\), 0px 8px 24px -12px rgb\(15 23 42 \/ 0\.25\);\n/);
  assert.match(tokensCss({ name: 'P', theme: plain }, '.studio'), /^\/\*[^\n]*\*\/\n\.studio \{\n/);
});
