import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canvasHooks, defaultStyle, fontHref, fontStacks, safeFontHref, gradientStops, isNeutral, neutralStyle, normalizeStyle, previewHooks, reactHooks, runnerHooks, styleCss, templateHooks } from './style.ts';
import type { StyleSettings } from './style.ts';
import { createDesign, exportFormTemplate, parseDesign, runPayload, templateDefaults, withDesignStyle } from './studio.ts';
import { previewPayload } from './constellation-preview.ts';
import { exportReactApp } from './react-export.ts';
import { resolveTheme } from './themes.ts';

const colors = { primary: '#c2410c', background: '#ffffff', card: '#ffffff', muted: '#f4f4f5' };
const rich: StyleSettings = { ...defaultStyle(), motion: 'expressive', surface: 'glass', backdrop: 'mesh', gradient: 'sunset', gradientButtons: true, gradientAccent: true, density: 'compact', font: 'serif', inputStyle: 'underline', buttonShape: 'pill' };

test('styles are validated, and older designs keep their plain look', () => {
  assert.deepEqual(normalizeStyle(undefined), neutralStyle);
  assert.deepEqual(normalizeStyle({ motion: 'wild', surface: 'glass', gradientFrom: 'red', gradientTo: '#00ff00', gradientButtons: 'yes' }), { ...neutralStyle, surface: 'glass', gradientTo: '#00ff00' });
  assert.equal(styleCss(undefined, colors, canvasHooks('.x')), '');
  assert.equal(styleCss(neutralStyle, colors, canvasHooks('.x')), '');
  // Stored designs: parseDesign normalises; a design without a style stays neutral; new designs start lively.
  const old = createDesign('blank'); delete old.theme.style;
  assert.equal(parseDesign(JSON.parse(JSON.stringify(old))).theme.style, undefined);
  const stored = { ...createDesign('blank'), theme: { ...createDesign('blank').theme, style: { motion: 'expressive', junk: 1 } } };
  assert.deepEqual(parseDesign(JSON.parse(JSON.stringify(stored))).theme.style, { ...neutralStyle, motion: 'expressive' });
  assert.ok(!isNeutral(normalizeStyle(createDesign('blank').theme.style)));
  assert.deepEqual(gradientStops({ ...neutralStyle, gradient: 'custom', gradientFrom: '#111111', gradientTo: '#222222' }, colors), ['#111111', '#222222']);
});

test('one style becomes scoped CSS per target, with motion only for people who allow it', () => {
  const css = styleCss(rich, colors, canvasHooks('.canvas-sheet'));
  for (const piece of ['.canvas-sheet {', "font-family: 'Iowan Old Style'", 'radial-gradient', 'backdrop-filter: blur(16px)', "linear-gradient(135deg, #c2410c, #be185d)", 'border-radius: 999px', 'border-width: 0 0 1.5px', 'min-height: 2rem'])
    assert.ok(css.includes(piece), piece);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\n@keyframes cs-enter/);
  assert.ok(css.split('\n').filter(line => !line.startsWith('@') && line.includes('{') && !line.startsWith('}')).every(line => line.startsWith('.canvas-sheet') || line.startsWith('from')), 'every rule is scoped');
  assert.ok(!styleCss({ ...rich, motion: 'off' }, colors, canvasHooks('.x')).includes('cs-enter'));
  // Published FORM templates nest under the styled-components wrapper; runner, preview and React export use their own markup.
  assert.match(styleCss(rich, colors, templateHooks), /^& \{ font-family/m);
  assert.match(styleCss(rich, colors, runnerHooks), /\.sr \.MuiButton-containedPrimary \{ background: linear-gradient/);
  assert.match(styleCss(rich, colors, previewHooks), /\.cp-page \.cp-card \{/);
  assert.match(styleCss(rich, colors, reactHooks), /body \.ant-btn-primary/);
});

test('motion entrance: every target uses backwards and skips parts with their own entrance (T0-16, batch B)', () => {
  const motion: StyleSettings = { ...neutralStyle, motion: 'subtle' };
  const canvas = styleCss(motion, colors, canvasHooks('.canvas-sheet'));
  assert.ok(canvas.includes('backwards;'), 'the canvas entrance releases transform/opacity after it ends');
  assert.ok(!canvas.includes('both;'), 'the canvas does not keep both');
  for (const hooks of [templateHooks, runnerHooks, reactHooks, previewHooks]) {
    const css = styleCss(motion, colors, hooks);
    assert.ok(css.includes('backwards;'), 'shipped targets release transform/opacity after the design entrance (batch B)');
    assert.ok(!css.includes('both;'), 'shipped targets do not keep both');
  }
  // A part carrying its own fx-enter-* entrance is not also given the design's entrance (where the markup carries them).
  assert.ok(canvas.includes('.root-node > .node-content > .canvas-node:not([class*="fx-enter-"])'));
  assert.ok(styleCss(motion, colors, templateHooks).includes(`.studio-native-field:not([class*="fx-enter-"])`));
  // The part's own entrance is the class on its .studio-native-content wrapper, and its child is what the design's
  // entrance selects: both sides carry the exclusion (T0-16).
  assert.ok(styleCss(motion, colors, templateHooks).includes(`.studio-native-content:not([class*="fx-enter-"]) > *:not([class*="fx-enter-"])`));
  assert.ok(styleCss(motion, colors, reactHooks).includes(`.studio-view > * > *:not([class*="fx-enter-"])`));
  assert.ok(styleCss(motion, colors, previewHooks).includes(`.cp-stack > *:not([class*="fx-enter-"])`));
  assert.ok(!styleCss(motion, colors, runnerHooks).includes('fx-enter-'), 'the runner has no enter selector');
});

test('every target carries the design style', () => {
  const design = createDesign('application');
  design.theme.style = rich;
  const themeColors = resolveTheme(design.theme);
  const form = exportFormTemplate(design, themeColors, templateDefaults(design));
  assert.match(form['styles.ts'], /Design style \(Formfetti\)[\s\S]*@keyframes cs-enter[\s\S]*`\);\s*$/);
  assert.equal(withDesignStyle({ 'styles.ts': 'css`\n`);\n' }, 'a { b: `x` ${y} }')['styles.ts'], 'css`\n\n  /* Design style (Formfetti) */\na { b: \\`x\\` \\${y} }\n`);\n');
  assert.match(previewPayload(design, themeColors, { dark: false }).styleCss ?? '', /\.cp-page/);
  assert.equal((previewPayload(design, themeColors, { dark: false }).theme.base as Record<string, unknown>)['font-family'], "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif");
  assert.match(runPayload(design, themeColors, false).styleCss, /^\.sr /m);
  assert.match(exportReactApp(design)['src/index.css'], /Design style from Formfetti[\s\S]*body \[data-slot='card'\]/);
  const plain = createDesign('application'); delete plain.theme.style;
  assert.ok(!exportFormTemplate(plain, themeColors, templateDefaults(plain))['styles.ts'].includes('Design style'));
});

test('component gradients: validated, readable, and drawn by every target', async () => {
  const { formatGradient, gradientBox, gradientValue, parseGradient, readableOnGradient } = await import('./style.ts');
  const { contrastRatio } = await import('./editing.ts');
  const { checkDesign } = await import('./guidelines.ts');
  const { richMarkup } = await import('./rich.ts');
  const { containers, createNode } = await import('./studio.ts');
  assert.deepEqual(parseGradient('#C2410C,#be185d,135'), { from: '#c2410c', to: '#be185d', angle: 135 });
  for (const bad of ['red,blue,90', '#c2410c,#be185d', '#c2410c,#be185d,999', 'url(x),#000000,90']) assert.equal(parseGradient(bad), null, bad);
  assert.equal(formatGradient({ from: '#111111', to: '#222222', angle: 90 }), '#111111,#222222,90');
  assert.equal(gradientValue('#c2410c,#be185d,135'), 'linear-gradient(135deg, #c2410c, #be185d)');
  assert.equal(readableOnGradient({ from: '#c2410c', to: '#be185d', angle: 0 }, contrastRatio), '#ffffff');
  assert.equal(readableOnGradient({ from: '#fdf2f8', to: '#eef2ff', angle: 0 }, contrastRatio), '#18181b');
  assert.deepEqual(gradientBox({ kind: 'metric', gradient: '#c2410c,#be185d,135' }, containers), { backgroundImage: 'linear-gradient(135deg, #c2410c, #be185d)', padding: '16px', borderRadius: '12px' });
  assert.deepEqual(gradientBox({ kind: 'card', gradient: '#c2410c,#be185d,135' }, containers), { backgroundImage: 'linear-gradient(135deg, #c2410c, #be185d)' });

  const design = createDesign('blank');
  const tile = { ...createNode('stat'), text: '18', detail: 'Recipes', gradient: '#c2410c,#be185d,135', color: '#ffffff' };
  design.root = { ...design.root, children: [tile, { ...createNode('text'), text: 'Low contrast', gradient: '#ffffff,#fde68a,90', color: '#ffffff' }] };
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: [{ ...tile, gradient: 'linear-gradient(red, blue)' }] } }), /Invalid gradient/);
  // The rich card surface turns transparent so the gradient shows; secondary text follows the custom colour.
  const html = richMarkup(tile);
  assert.match(html, /bg-transparent/); assert.doesNotMatch(html, /text-muted-foreground/);
  // Contrast is checked against the weaker end of the gradient.
  const issues = checkDesign(design, { colors: resolveTheme(design.theme) }).filter(issue => issue.rule === 'contrast');
  assert.equal(issues.length, 1); assert.match(issues[0].message, /#ffffff on #ffffff/);
  // Exports and payloads carry it.
  assert.match(exportReactApp(design)['src/StudioView.tsx'], /"backgroundImage":"linear-gradient\(135deg, #c2410c, #be185d\)"/);
  assert.equal(previewPayload(design, resolveTheme(design.theme), { dark: false }).root.children[0].gradient, 'linear-gradient(135deg, #c2410c, #be185d)');
});

test('web fonts: body and heading fonts, one Google Fonts stylesheet, bundled packages in React apps, loaded by templates', () => {
  const style: StyleSettings = { ...neutralStyle, font: 'inter', headingFont: 'lato' };
  assert.equal(normalizeStyle({ font: 'inter', headingFont: 'nope' }).headingFont, 'body');
  assert.equal(normalizeStyle({}).headingFont, 'body');
  // Lato has no 500/600: Google refuses weights a font lacks, so each font asks only for its own.
  assert.equal(fontHref(style), 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lato:wght@400;700&display=swap');
  assert.ok(safeFontHref(fontHref(style)));
  assert.ok(!safeFontHref('https://evil.example/css?family=x'));
  assert.equal(fontHref(neutralStyle), '');
  assert.match(fontStacks['roboto-flex'], /'Roboto Flex', 'Roboto Flex Variable'/);
  const css = styleCss(style, resolveTheme({ theme: 'constellation', radius: 10, primary: '' }), canvasHooks('.canvas-sheet'));
  assert.match(css, /font-family: 'Inter'/);
  assert.match(css, /\.canvas-sheet h1, \.canvas-sheet h2, .*\.canvas-sheet h6 \{ font-family: 'Lato'/);
  const design = createDesign('blank');
  design.theme.style = style;
  const colors = resolveTheme(design.theme);
  assert.equal(previewPayload(design, colors, { dark: false }).fontHref, fontHref(style));
  assert.equal((runPayload(design, colors, false, '') as { fontHref?: string }).fontHref, fontHref(style));
  const app = exportReactApp(design);
  assert.match(app['src/main.tsx'], /import '@fontsource\/inter\/600\.css';/);
  assert.match(app['src/main.tsx'], /import '@fontsource\/lato\/700\.css';/);
  assert.doesNotMatch(app['src/main.tsx'], /lato\/500/);
  assert.equal(JSON.parse(app['package.json']).dependencies['@fontsource/inter'], '^5.3.0');
  const flex = exportReactApp({ ...design, theme: { ...design.theme, style: { ...style, font: 'roboto-flex', headingFont: 'body' } } });
  assert.match(flex['src/main.tsx'], /import '@fontsource-variable\/roboto-flex';/);
  // Inside Pega no outside stylesheet is loaded (Pega's strict policy blocks Google Fonts): the font comes from the app's
  // theme or the font package (Themes → Kit → Use in Pega); the template only names the font family.
  const template = exportFormTemplate(design, colors, templateDefaults(design))['index.tsx'];
  assert.doesNotMatch(template, /fonts\.googleapis\.com|FONT_HREF/);
});

test('component styles: validated, theme-token or fixed colours, rules for every target', async () => {
  const { normalizeComponents } = await import('./style.ts');
  // Unknown parts and keys, out-of-range numbers and bad colours are dropped.
  assert.deepEqual(normalizeComponents({ button: { height: 44, minWidth: 9999, primary: 'accent', primaryText: 'javascript:alert(1)', uppercase: true, extra: 1 }, nope: { a: 1 }, card: { shadow: 'huge', padding: 12 } }),
    { button: { height: 44, primary: 'accent', uppercase: true }, card: { padding: 12 } });
  const colors = resolveTheme({ theme: 'constellation', radius: 10, primary: '' });
  const style: StyleSettings = { ...neutralStyle, components: { button: { height: 48, primary: 'accent', radius: 20 }, input: { focus: '#ff0000' }, slider: { fill: 'success', thumb: 22 }, card: { shadow: 'strong' }, heading: { colour: 'primary', weight: 700 }, badge: { uppercase: true } } };
  assert.ok(!isNeutral(style));
  const canvas = styleCss(style, colors, canvasHooks('.canvas-sheet'));
  assert.match(canvas, /\[data-slot='button'\] \{ min-height: 48px !important;/);
  assert.match(canvas, new RegExp(`\\[data-variant='default'\\] \\{ background: ${colors.accent} !important`));
  assert.match(canvas, /:focus-within, .*border-color: #ff0000 !important/);
  assert.match(canvas, new RegExp(`\\[data-slot='slider-range'\\] \\{ background: ${colors.success}`));
  assert.match(canvas, /\.canvas-sheet h1, .*\{ font-weight: 700 !important; color: /);
  assert.match(canvas, /\[data-slot='badge'\] \{ text-transform: uppercase/);
  for (const hooks of [previewHooks, runnerHooks, templateHooks, reactHooks]) assert.match(styleCss(style, colors, hooks), /min-height: 48px/);
  assert.match(styleCss(style, colors, runnerHooks), /\.MuiSlider-thumb \{ width: 22px !important/);
  assert.match(styleCss(style, colors, templateHooks), /input\[type='range'\] \{ accent-color: /);
  // A saved design keeps them through parseDesign.
  const design = createDesign('blank');
  design.theme.style = style;
  assert.deepEqual(parseDesign(JSON.parse(JSON.stringify(design))).theme.style?.components.button, { height: 48, primary: 'accent', radius: 20 });
});

test('a card inside a card draws no shadow of its own, in every target (one surface per layer)', async () => {
  const { styleCss, templateHooks, reactHooks, normalizeStyle } = await import('./style.ts');
  const style = { ...normalizeStyle(undefined), surface: 'soft' as const };
  const colors = { background: '#ffffff', card: '#ffffff', muted: '#f4f4f5' };
  const template = styleCss(style, colors, templateHooks);
  assert.match(template, /\.studio-native-card:not\(\.studio-native-frame\) \.studio-native-card:not\(\.studio-native-frame\)[^{]*\{ box-shadow: none !important; \}/);
  const react = styleCss(style, colors, reactHooks);
  assert.match(react, /\[data-slot='card'\] \[data-slot='card'\][^{]*\{ box-shadow: none !important; \}/);
  // The nested rule comes after the kit's card rules, so it wins.
  assert.ok(react.indexOf('box-shadow: none !important') > react.indexOf('box-shadow: 0 1px 2px'));
});
