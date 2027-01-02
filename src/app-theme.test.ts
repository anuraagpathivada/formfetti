import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import { resolveTheme, themes } from './themes.ts';
import { themeGaps } from './app-theme.ts';
import { cosmosColors } from './themes.ts';

const styled = (font = 'inter', design = createDesign('approval')) => {
  design.theme.style = { ...(design.theme.style ?? {}), font } as typeof design.theme.style;
  return design;
};

for (const [mode, font] of [['pega', 'inter'], ['editable', 'inter'], ['snapshot', 'inter'], ['pega', 'system']] as const) {
  test(`follow the app's theme (${mode}, ${font} font): no own palette, no font loader, colours read from Pega's theme`, () => {
    const design = styled(font);
    const colors = resolveTheme(design.theme);
    const own = exportFormTemplate(design, colors, { ...templateDefaults(design), mode });
    const app = exportFormTemplate(design, colors, { ...templateDefaults(design), mode, look: 'theme' });
    // The design's look (default) is unchanged: its own Configuration theme.
    assert.match(own['index.tsx'], /<Configuration theme=\{theme\} disableDefaultFontLoading>/);
    // Follow the app's theme: the bundled Cosmos draws with the application's theme (PCore), not the design's palette.
    assert.doesNotMatch(app['index.tsx'], /const theme =|theme=\{theme\}/);
    assert.match(app['index.tsx'], /<Configuration theme=\{appTheme\(useThemeMode\(\)\)\} disableDefaultFontLoading>/);
    assert.match(app['index.tsx'], /environment\?\.getTheme\?\.\(\)/);
    assert.match(app['index.tsx'], /import \{ Configuration, useTheme\b/);
    assert.match(app['index.tsx'], /import type \{ ComponentProps, ReactNode \} from 'react';/);
    // The studio styling gets Cosmos's resolved theme as a prop (Cosmos 9 nests its own styled-components context).
    assert.match(app['index.tsx'], /<StyledWrapper \$appTheme=\{resolved\}>/);
    assert.match(app['index.tsx'], /<ThemedWrapper>[\s\S]*<\/ThemedWrapper>/);
    assert.doesNotMatch(app['index.tsx'], /FONT_HREF/);
    assert.doesNotMatch(app['index.tsx'], /withConfiguration/);
    // The studio's own styling reads the theme, with the design's colour as fallback only.
    const styles = app['styles.ts'];
    assert.match(styles, /styled\.div<\{ \$appTheme\?: unknown \}>\(\(\{ \$appTheme \}\) => css`/);
    assert.match(styles, /--studio-primary: \$\{fromTheme\(\$appTheme, \['base', 'palette', 'brand-primary'\]/);
    assert.match(styles, /var\(--studio-primary\)|var\(--studio-surface\)/);
    const primary = cosmosColors(colors).primary;
    // The styles stay intact CSS (an empty font stack once spread "inherit" between every character).
    assert.doesNotMatch(styles, /inherit[a-z]inherit/);
    assert.match(styles, /`\);\s*$/);
    const outsideFallbacks = styles.replace(/fromTheme\([^)]*\)/g, '');
    assert.equal(outsideFallbacks.toLowerCase().includes(primary.toLowerCase()), false, 'primary colour only as a theme fallback');
  });
}

test("controls take the theme's corners: form-control and button multiples of the base radius", () => {
  const design = styled();
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable', look: 'theme' });
  const styles = files['styles.ts'];
  assert.match(styles, /const themeCorner = /);
  assert.match(styles, /--studio-control-radius: \$\{themeCorner\(\$appTheme, 'form-control', '\d+px'\)\};/);
  assert.match(styles, /--studio-button-radius: \$\{themeCorner\(\$appTheme, 'button', '\.375rem'\)\};/);
  assert.match(styles, /:is\(input, select, textarea\)[^{]*\{[^}]*border-radius: var\(--studio-control-radius\)/);
  const fieldStyles = Object.keys(files).filter(name => /^EmbeddedField\w*Styles\.ts$/.test(name));
  assert.ok(fieldStyles.length > 0);
  for (const name of fieldStyles) {
    assert.match(files[name], /transparent\); border-radius: var\(--studio-control-radius, \.375rem\);/);
    assert.match(files[name], /\n  button \{ border: 1px solid currentColor; border-radius: var\(--studio-button-radius, \.375rem\);/);
  }
  // The design's own look keeps its fixed corners.
  const own = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  for (const name of fieldStyles) assert.doesNotMatch(own[name], /--studio-control-radius/);
});

test('read-only display templates follow the theme too', () => {
  const design = styled();
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), details: true, look: 'theme' });
  assert.match(files['index.tsx'], /<Configuration theme=\{appTheme\(useThemeMode\(\)\)\} disableDefaultFontLoading>/);
});

test('themeGaps names what a Pega theme cannot hold', () => {
  const design = createDesign('approval');
  assert.deepEqual(themeGaps(design).filter(gap => gap.startsWith('gradients')), []);
  const first = design.root.children[0];
  first.gradient = '#1d4ed8,#7c3aed,135';
  first.color = '#ffffff';
  const gaps = themeGaps(design);
  assert.ok(gaps.includes('gradients'));
  assert.ok(gaps.includes('colours set on single components'));
});

test("a template's own text goes through Pega's localization service", () => {
  const design = createDesign('approval');
  design.root = { ...design.root, children: [{ ...createNode('heading'), text: 'Recipe review' }, ...design.root.children] };
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega' });
  assert.match(files['index.tsx'], /\{t\("Recipe review"\)\}/);
  assert.match(files['index.tsx'], /getLocalizationService\(\)/);
  // Without designed text the template defines no translator (Pega's lint refuses unused code).
  const plain = createDesign('approval');
  plain.root = { ...plain.root, children: plain.root.children.filter(node => !['heading', 'text', 'badge'].includes(node.kind)) };
  const without = exportFormTemplate(plain, resolveTheme(plain.theme), { ...templateDefaults(plain), mode: 'pega' })['index.tsx'];
  assert.equal(without.includes('{t(') || without.includes(' t={t}'), without.includes('const t = '));
});

test("pictures, conversations and widgets in a template get Pega's translator", () => {
  const design = createDesign('approval');
  const index = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega' })['index.tsx'];
  // The approval template draws static pictures: their words are looked up in Pega's localization before drawing.
  assert.match(index, /<StaticPart [^>]*t=\{t\} \/>/);
  assert.match(index, /const t = \(text: string\): string =>/);
  // A conversation and a widget take the same translator.
  const talk = createDesign('approval');
  talk.root = { ...talk.root, children: [{ ...createNode('conversation'), children: [createNode('input')] }, createNode('timer'), ...talk.root.children] };
  const chatIndex = exportFormTemplate(talk, resolveTheme(talk.theme), { ...templateDefaults(talk), mode: 'editable' })['index.tsx'];
  assert.match(chatIndex, /<StudioChat [^\n]*t=\{t\}[^\n]*\/>[^\n]*<\/section>/);
  assert.match(chatIndex, /<StudioWidget [^\n]*t=\{t\} \/><\/section>/);
});

test("following the app's theme never leaves a variable that refers to itself (a custom component's border, seen live)", async () => {
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const code = "import * as React from 'react';\nimport styled from 'styled-components';\nimport type { StudioComponentProps } from './studio-component';\n\nconst Box = styled.div`border: 1px solid var(--studio-border);`;\nexport default function Component({ value }: StudioComponentProps) { return <Box>{String(value)}</Box>; }";
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Box', kind: 'react', code, settings: [{ key: 'votes', label: 'Votes', type: 'property', default: 'Votes' }] }), status: 'approved' as const };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('custom'), custom: { id: pkg.id, values: { votes: 'TastingVotes' } } }] };
  design.custom = { [pkg.id]: pkg };
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), look: 'theme' });
  const all = Object.values(files).join('\n');
  const selfReferences = [...all.matchAll(/(--studio-[a-z-]+):\s*var\((--studio-[a-z-]+)\)/g)].filter(match => match[1] === match[2]).map(match => match[0]);
  assert.deepEqual(selfReferences, []);
  // D8 (live 2026-12-09): a part's own tokens take the theme's value itself, never var() of a name the part may redefine
  // (--studio-muted is muted text in the template, a muted background for the part).
  assert.match(all, /--studio-foreground: \$\{fromTheme\(\$appTheme, \['base', 'palette', 'foreground-color'\]/);
  assert.match(all, /--studio-muted-foreground: color-mix\(in srgb, var\(--studio-fg\) 68%, var\(--studio-surface\)\)/);
  assert.doesNotMatch(all, /--studio-muted-foreground: var\(--studio-muted\)/);
});

test('C14: a followed theme takes the portal\'s light or dark mode (explicit choice, else the computer) through getTheme({ type })', () => {
  const design = styled('inter');
  const index = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega', look: 'theme' })['index.tsx'];
  assert.match(index, /getTheme\?\.\(\{ type: 'dark' \}\)/);
  assert.match(index, /getPortalName\?\.\(\)/);
  assert.match(index, /`\$\{portal\}-theme-mode`/);
  assert.match(index, /prefers-color-scheme: dark/);
  assert.match(index, /^import \{[^}]*\buseEffect\b[^}]*\buseState\b[^}]*\} from 'react';$/m);
  assert.equal((index.match(/from 'react';/g) ?? []).length, (index.match(/^import[^\n]*from 'react';$/gm) ?? []).length);
});

test('C14: the snapshot template (no React value import) gets the hooks useThemeMode needs', () => {
  const design = styled('inter');
  const index = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'snapshot', look: 'theme' })['index.tsx'];
  assert.match(index, /useThemeMode\(\)/);
  assert.match(index, /^import \{[^}]*\buseState\b[^}]*\} from 'react';$/m);
  assert.match(index, /^import \{[^}]*\buseEffect\b[^}]*\} from 'react';$/m);
});

test("App Studio's template list says what a form template draws: Pega's fields in Pega fields mode, its own in editable", () => {
  const design = createDesign('application');
  const description = (mode: 'pega' | 'editable') => JSON.parse(exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode })['config.json']).description;
  assert.match(description('pega'), /\(Formfetti layout of Pega's fields\)$/);
  assert.match(description('editable'), /\(editable Formfetti layout\)$/);
});

test("no light or dark preset has a button colour equal to its text colour: following the app's theme would mix them up", () => {
  for (const theme of themes) {
    const colors = resolveTheme({ theme: theme.id, radius: 10, primary: '' });
    assert.notEqual(colors.primary.toLowerCase(), colors.foreground.toLowerCase(), theme.id);
    assert.notEqual(colors.primary.toLowerCase(), colors['card-foreground'].toLowerCase(), theme.id);
  }
});

// Live 2027-01-01 (26.1.2, M-5003): the form's own label colour won over a component's, so its chosen option was dark on blue.
test('the form\'s rules for labels and inputs stay out of your own components', () => {
  const design = styled();
  const styles = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design))['styles.ts'];
  const wide = styles.split('\n').filter(line => /^\s*(label|input|select|textarea|:is\(input)/.test(line));
  assert.ok(wide.length >= 3);
  for (const line of wide) assert.match(line, /:where\(:not\(\.studio-native-custom \*\)\)/, line);
});
