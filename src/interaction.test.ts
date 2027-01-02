import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTERACTION_CSS, forPega, fxClasses, noInteraction, normalizeInteraction, usesInteraction, withInteraction } from './interaction.ts';
import { createDesign, createNode, exportFormTemplate, parseDesign, templateDefaults } from './studio.ts';
import { exportReactApp } from './react-export.ts';
import { previewPayload } from './constellation-preview.ts';
import { resolveTheme } from './themes.ts';

test('interaction settings are validated and become fx classes', () => {
  assert.equal(normalizeInteraction(undefined), undefined);
  assert.equal(normalizeInteraction({ hover: 'spin', hide: ['watch'], tooltip: '   ' }), undefined); // nothing valid → dropped
  assert.deepEqual(normalizeInteraction({ hover: 'lift', enter: 'rise', hide: ['mobile', 'tv'], sticky: true, tooltip: 'Open\nthe case' }),
    { hover: 'lift', enter: 'rise', hide: ['mobile'], sticky: true, tooltip: 'Open the case' });
  assert.equal(fxClasses({ hover: 'glow', enter: '', hide: ['tablet', 'desktop'], sticky: false, tooltip: '' }), 'fx-hover-glow fx-hide-tablet fx-hide-desktop');
  // Breakpoints and preferences in the shared CSS.
  assert.match(INTERACTION_CSS, /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\)/);
  assert.match(INTERACTION_CSS, /@media \(max-width: 639\.98px\) \{ \.fx-hide-mobile/);
  assert.doesNotMatch(INTERACTION_CSS, /url\(|@import|var\(/);
  // T0-22: a part's own entrance releases transform/opacity when it ends, so its hover effect shows after.
  assert.match(INTERACTION_CSS, /\.fx-enter-fade \{ animation: fx-fade 500ms ease backwards; \}/);
  assert.match(INTERACTION_CSS, /\.fx-enter-rise \{ animation: fx-rise 560ms cubic-bezier\(0\.2, 0\.7, 0\.2, 1\) backwards; \}/);
  assert.match(INTERACTION_CSS, /\.fx-enter-zoom \{ animation: fx-zoom 460ms cubic-bezier\(0\.2, 0\.7, 0\.2, 1\) backwards; \}/);
  assert.doesNotMatch(INTERACTION_CSS, /\.fx-enter-(?:fade|rise|zoom)[^}]* both;/);
});

test('classes go on the component itself (HTML and JSX), with a wrapper only for computed classNames', () => {
  const fx = { hover: 'lift' as const, enter: '' as const, hide: ['mobile' as const], sticky: false, tooltip: 'Say "hi"' };
  assert.equal(withInteraction('<div class="studio-card" style="padding:1rem">x</div>', fx, false), '<div class="studio-card fx-hover-lift fx-hide-mobile fx-tip" style="padding:1rem" data-tip="Say &quot;hi&quot;" aria-description="Say &quot;hi&quot;">x</div>');
  assert.equal(withInteraction('    <Button variant="default">Go</Button>', fx, true), '    <div className="fx-hover-lift fx-hide-mobile fx-tip" data-tip={"Say \\"hi\\""} aria-description={"Say \\"hi\\""}><Button variant="default">Go</Button></div>');
  assert.equal(withInteraction('    <p style={{ margin: 0 }}>Go</p>', fx, true), '    <p style={{ margin: 0 }} className="fx-hover-lift fx-hide-mobile fx-tip" data-tip={"Say \\"hi\\""} aria-description={"Say \\"hi\\""}>Go</p>');
  assert.equal(withInteraction("<div className='studio-native-content' style={{ padding: 0 }}>x</div>", { ...fx, tooltip: '' }, true), "<div className='studio-native-content fx-hover-lift fx-hide-mobile' style={{ padding: 0 }}>x</div>");
  assert.equal(withInteraction('<img src="a.png" />', { ...fx, tooltip: '' }, false), '<img src="a.png" class="fx-hover-lift fx-hide-mobile" />');
  assert.equal(withInteraction('  <div className={cn("a", b)}>x</div>', { ...fx, tooltip: '' }, true), '  <div className="fx-hover-lift fx-hide-mobile"><div className={cn("a", b)}>x</div></div>');
  assert.equal(withInteraction('<p>unchanged</p>', undefined, false), '<p>unchanged</p>');
});

test('every target carries interaction classes and the shared CSS only when used', () => {
  const design = createDesign('application');
  const plain = JSON.parse(JSON.stringify(design));
  const button = { ...createNode('button'), text: 'Open', interaction: { hover: 'lift', enter: 'zoom', hide: ['mobile'], sticky: false, tooltip: 'Opens the case' } } as ReturnType<typeof createNode>;
  design.root = { ...design.root, children: [...design.root.children, button] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.ok(usesInteraction(parsed.root));
  const colors = resolveTheme(parsed.theme);
  const app = exportReactApp(parsed);
  assert.match(app['src/StudioView.tsx'], /<div className="fx-hover-lift fx-enter-zoom fx-hide-mobile fx-tip" data-tip="Opens the case" aria-description="Opens the case">/);
  assert.match(app['src/index.css'], /\.fx-hide-mobile/);
  assert.doesNotMatch(exportReactApp(plain)['src/index.css'], /fx-hover/);
  const form = exportFormTemplate(parsed, colors, templateDefaults(parsed));
  assert.match(form['styles.ts'], /fx-hover-lift:hover/);
  const preview = previewPayload(parsed, colors, { dark: false });
  assert.equal(preview.root.children.at(-1)?.fx, 'fx-hover-lift fx-enter-zoom fx-hide-mobile fx-tip');
  assert.equal(preview.root.children.at(-1)?.tooltip, 'Opens the case');
  assert.match(preview.styleCss ?? '', /fx-enter-zoom/);
});

test('tooltips: longer text, placement below, drawn by the shared CSS on hover and keyboard focus', () => {
  const fx = normalizeInteraction({ tooltip: 'x'.repeat(400), tipPlacement: 'bottom' })!;
  assert.equal(fx.tooltip.length, 300);
  assert.equal(fxClasses(fx), 'fx-tip fx-tip-bottom');
  assert.equal(normalizeInteraction({ tooltip: 'Hi', tipPlacement: 'left' })!.tipPlacement, undefined);
  assert.match(INTERACTION_CSS, /\.fx-tip:is\(:hover, :focus-within\)::after \{ content: attr\(data-tip\)/);
  assert.match(INTERACTION_CSS, /\.fx-tip-bottom/);
  // Found in Pega: a zero-strength position rule lost to the host's wrapper styles.
  assert.match(INTERACTION_CSS, /\.fx-tip:not\(\.fx-sticky\) \{ position: relative; \}/);
  assert.doesNotMatch(INTERACTION_CSS, /:where\(\.fx-tip\)/);
});

test('surfaces, new motion and attention: exported app draws them; Pega publish and the Pega preview leave the surface out', () => {
  assert.deepEqual(normalizeInteraction({ surface: 'glass', attention: 'pulse', enter: 'pop', hover: 'tilt' }), { hover: 'tilt', enter: 'pop', hide: [], sticky: false, tooltip: '', surface: 'glass', attention: 'pulse' });
  assert.equal(normalizeInteraction({ surface: 'chrome', attention: 'flash' }), undefined, 'unknown values are dropped');
  assert.equal(fxClasses({ hover: 'press', enter: 'slide', hide: [], sticky: false, tooltip: '', surface: 'soft', attention: 'breathe' }), 'fx-hover-press fx-enter-slide fx-surface-soft fx-attention-breathe');
  assert.equal(forPega({ hover: '', enter: '', hide: [], sticky: false, tooltip: '', surface: 'clay' }), undefined, 'a surface alone: nothing for Pega');
  assert.deepEqual(forPega({ hover: 'lift', enter: '', hide: [], sticky: false, tooltip: '', surface: 'glass' }), { hover: 'lift', enter: '', hide: [], sticky: false, tooltip: '' });
  // Three beats at most, only for people who did not ask for reduced motion.
  const motion = INTERACTION_CSS.slice(INTERACTION_CSS.lastIndexOf('@media (prefers-reduced-motion: no-preference) {\n@keyframes fx-fade'));
  assert.match(motion, /\.fx-attention-pulse \{ animation: fx-pulse 1\.4s ease-out 600ms 3; \}/);
  assert.match(motion, /\.fx-attention-breathe \{ animation: fx-breathe 1\.5s ease-in-out 600ms 3; \}/);
  assert.doesNotMatch(INTERACTION_CSS, /infinite/);
  for (const surface of ['glass', 'soft', 'clay', 'raised', 'outline']) assert.match(INTERACTION_CSS, new RegExp(`\\.dark \\.fx-surface-${surface} \\{`), `${surface} has a dark variant`);
  const design = createDesign('application');
  const card = { ...createNode('card'), interaction: { hover: 'lift', enter: '', hide: [], sticky: false, tooltip: '', surface: 'glass' } } as ReturnType<typeof createNode>;
  design.root = { ...design.root, children: [...design.root.children, card] };
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.match(exportReactApp(parsed)['src/StudioView.tsx'], /fx-hover-lift fx-surface-glass/);
  const colors = resolveTheme(parsed.theme);
  const form = exportFormTemplate(parsed, colors, templateDefaults(parsed));
  const published = Object.entries(form).filter(([name]) => !/styles\.ts$/.test(name)).map(([, text]) => text).join('\n');
  assert.match(published, /fx-hover-lift/);
  assert.doesNotMatch(published, /fx-surface-glass/, 'Pega keeps its look');
  assert.equal(previewPayload(parsed, colors, { dark: false }).root.children.at(-1)?.fx, 'fx-hover-lift');
});

test('Checks says a surface shows outside Pega only (rule part-style-app-only)', async () => {
  const { checkDesign } = await import('./guidelines.ts');
  const design = createDesign('application');
  const card = { ...createNode('card'), name: 'Summary', interaction: { hover: '', enter: '', hide: [], sticky: false, tooltip: '', surface: 'soft' } } as ReturnType<typeof createNode>;
  design.root = { ...design.root, children: [...design.root.children, card] };
  const issues = checkDesign(parseDesign(JSON.parse(JSON.stringify(design)))).filter(issue => issue.rule === 'part-style-app-only' && issue.nodeId === card.id);
  assert.equal(issues.length, 1);
  assert.match(issues[0].message, /Soft \(neumorphic\) surface/);
  const plain = createDesign('application');
  plain.root = { ...plain.root, children: [...plain.root.children, { ...card, interaction: undefined }] };
  assert.equal(checkDesign(parseDesign(JSON.parse(JSON.stringify(plain)))).filter(issue => issue.rule === 'part-style-app-only').length, 0);
});

test('a part with an entrance and attention plays both: one animation list (review 2026-12-23)', async () => {
  const { INTERACTION_CSS } = await import('./interaction.ts');
  assert.match(INTERACTION_CSS, /\.fx-enter-rise\.fx-attention-pulse \{ animation: fx-rise 560ms [^;]*backwards, fx-pulse 1\.4s ease-out 600ms 3; \}/);
  assert.equal((INTERACTION_CSS.match(/\.fx-enter-[a-z]+\.fx-attention-[a-z]+ \{/g) ?? []).length, 12, 'six entrances × two attentions');
  const lines = INTERACTION_CSS.split('\n');
  const at = lines.findIndex(line => line.startsWith('.fx-enter-pop.fx-attention-breathe'));
  const opened = lines.slice(0, at).map((line, index) => [line, index] as const).filter(([line]) => line.startsWith('@media')).pop();
  assert.ok(opened && opened[0] === '@media (prefers-reduced-motion: no-preference) {', 'inside the reduced-motion guard');
  assert.ok(!lines.slice(opened![1] + 1, at).includes('}'), 'the guard is still open there');
  // "No animation" entrance with an attention effect: the beats still play (review 2026-12-23).
  assert.match(INTERACTION_CSS, /\.fx-enter-none:not\(\.fx-attention-pulse\):not\(\.fx-attention-breathe\) \{ animation: none !important; \}/);
  assert.doesNotMatch(INTERACTION_CSS, /\.fx-enter-none \{/);
  const studioCss = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.equal((studioCss.match(/\.is-preview \.canvas-node\.fx-enter-[a-z]+\.fx-attention-[a-z]+ \{/g) ?? []).length, 12, 'the studio preview has the same twelve');
  assert.match(studioCss, /\.canvas-node\.fx-enter-none:not\(\.fx-attention-pulse\):not\(\.fx-attention-breathe\)/);
});

test('a plain tooltip is a plain JSX string: Pega lint refuses data-tip={"…"} (react/jsx-curly-brace-presence, live 2026-12-23)', () => {
  const fx = { ...noInteraction, tooltip: 'Tell us what happened' };
  const out = withInteraction("<div className='studio-native-card'>x</div>", fx, true);
  assert.match(out, / data-tip="Tell us what happened" aria-description="Tell us what happened"/);
  assert.doesNotMatch(out, /=\{"/);
  // Only text a plain JSX attribute cannot carry keeps the braces (Pega's lint accepts those, refuses the rest).
  for (const text of ['Say "hi"', 'a &amp; b', 'back\\slash']) assert.match(withInteraction('<div>x</div>', { ...noInteraction, tooltip: text }, true), /data-tip=\{"/, text);
  for (const text of ["It's", 'a & b', 'x {y}', 'a < b > c']) assert.match(withInteraction('<div>x</div>', { ...noInteraction, tooltip: text }, true), / data-tip="[^"]*" /, text);
});

test('a surface replaces only the part\'s own outer card: no card inside a card, children and inner cards keep theirs (unslop pass 2026-12-24)', async () => {
  const css = INTERACTION_CSS;
  const rule = css.split('\n').find(line => line.includes('> div > :is(.bg-card.border, .bg-card.ring-1)'));
  assert.ok(rule, 'the export rule targets surface > fit box > card');
  for (const surface of ['glass', 'soft', 'clay', 'raised', 'outline']) assert.ok(rule.includes(`.fx-surface-${surface}`), surface);
  assert.match(rule, /border-color: transparent !important; background: transparent !important; box-shadow: none !important; padding: 0 !important;/);
  assert.doesNotMatch(css, /fx-surface-[a-z]+(?:, [^)]*)?\) \.bg-card/, 'never every card below a surface (a Row with Raised kept its tiles)');
  const studio = (await import('node:fs')).readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.match(studio, /\.canvas-node\.fx-surface-outline\) > \.rich-node > div > :is\(\.bg-card\.border, \.bg-card\.ring-1\) \{ border-color: transparent !important;/, 'the canvas draws the same');
});
