import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrastOf, hexAtLightness, mixOver, nearestReadable, oklchOf, worstContrast } from './colour-math.ts';
import { contrastRatio } from './editing.ts';
import {
  PEGA_BACKGROUNDS, STUDIO_MODE_FILE, THEME_EDGE_MIX, THEME_MODE_SOURCE, adjusted, describeFix, describeRisk, generateReadable, isStandIn, needsModeSwitch, readableEdge, readablePlan,
} from './readable-colours.ts';
import { PEGA_SURFACES } from './pega-surfaces.ts';
import { checkDesign } from './guidelines.ts';
import { createDesign, createNode, exportFormTemplate, parseDesign, templateDefaults } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportDxComponent, withStandardFiles } from './pega-dx.ts';
import { dataWidget } from './pega-data.ts';
import { defaultSource } from './data-source.ts';

// The design's colours of the live finding (2026-12-07, 26.1.1, Recipe Capture): zinc text #18181b, white card,
// #e4e4e7 field edges. Pega's surfaces: pega-surfaces.ts (Cosmos 8.5.0 documented values).
const ZINC = { background: '#ffffff', foreground: '#18181b', card: '#ffffff', 'card-foreground': '#18181b', 'muted-foreground': '#71717a', border: '#e4e4e7', input: '#e4e4e7', primary: '#4f46e5' };
const light = PEGA_SURFACES.find(surface => surface.mode === 'light')!;
const dark = PEGA_SURFACES.find(surface => surface.mode === 'dark')!;
const fieldDesign = (children: StudioNode[]): Design => { const design = createDesign('blank'); return { ...design, root: { ...design.root, kind: 'column', id: 'root', children } }; };

test('colour maths: the same contrast as the studio, OKLCH round trip, nearest readable shade keeps the hue', () => {
  for (const [a, b] of [['#18181b', '#222222'], ['#ffffff', '#767676'], ['#7c5cc4', '#ffffff']]) assert.equal(contrastOf(a, b), contrastRatio(a, b));
  const [L, C, h] = oklchOf('#7c5cc4');
  assert.equal(hexAtLightness(L, C, h), '#7c5cc4');
  // Already readable: unchanged.
  assert.equal(nearestReadable('#000000', ['#ffffff'], 4.5), '#000000');
  // A purple too light for white: a darker purple, same hue, just past 4.5:1 (one step less would fail).
  const shade = nearestReadable('#a78bfa', ['#ffffff'], 4.5)!;
  assert.ok(contrastOf(shade, '#ffffff')! >= 4.5 && contrastOf(shade, '#ffffff')! < 4.8, shade);
  assert.ok(Math.abs(oklchOf(shade)[2] - oklchOf('#a78bfa')[2]) < 0.05, 'hue kept');
  // Text that has to read on white AND on Pega's dark page: no shade can (needs both ≤0.18 and ≥0.25 luminance).
  assert.equal(nearestReadable('#18181b', ['#ffffff', '#222222'], 4.5), null);
  assert.equal(mixOver('#000000', 0.5, '#ffffff'), '#808080');
});

test("the live finding, replayed: the design's text on Pega's dark page goes from 1.11:1 to 4.5:1, its light-mode colour stays", () => {
  const plan = readablePlan(ZINC, { context: 'page' });
  const text = plan.fixes.find(fix => fix.token === 'foreground')!;
  assert.equal(text.before.dark, 1.11);
  assert.equal(text.light, '#18181b', 'reads in light mode already: as designed');
  assert.ok(text.after.dark >= 4.5 && worstContrast(text.dark, [dark.page, dark.card]) >= 4.5, `${text.dark} ${text.after.dark}`);
  assert.ok(Math.abs(oklchOf(text.dark)[2] - oklchOf('#18181b')[2]) < 0.3 || oklchOf(text.dark)[1] < 0.02, 'same (near-grey) hue');
  // Field edges #e4e4e7 on Pega's light page: 1.09:1 → one shade that reads on all four of Pega's surfaces.
  const edge = plan.fixes.find(fix => fix.token === 'input')!;
  assert.equal(edge.before.light, 1.09);
  assert.ok(worstContrast(edge.light, [light.page, light.card]) >= 3 && worstContrast(edge.dark, [dark.page, dark.card]) >= 3);
  assert.ok(needsModeSwitch(plan), 'text needs a different shade per mode');
});

test("Pega's own fields in the design's white card: white text on white (1:1) → the card darkens in dark mode, its text follows", () => {
  const plan = readablePlan(ZINC, { context: 'card', pegaFields: true });
  const card = plan.fixes.find(fix => fix.token === 'card')!;
  assert.equal(card.before.dark, 1);
  assert.equal(card.light, '#ffffff');
  assert.ok(contrastOf(card.dark, dark.text)! >= 4.5, `${card.dark}`);
  // Seen live 2026-12-08: the line read "card (card (under …))".
  assert.match(describeFix(card), /^card \(behind Pega’s own field text\) #ffffff → as designed in light mode, #/);
  // Text on the card reads on the card of each mode.
  for (const token of ['card-foreground', 'foreground', 'muted-foreground'] as const) {
    const fix = plan.fixes.find(item => item.token === token)!;
    assert.ok(contrastOf(fix.light, card.light)! >= 4.5 && contrastOf(fix.dark, card.dark)! >= 4.5, token);
  }
  // Without Pega's fields the card stays: only the field edges change (point 3), one shade for both modes.
  const own = readablePlan(ZINC, { context: 'card' });
  assert.deepEqual(own.fixes.map(fix => fix.token), ['input']);
  assert.equal(own.fixes[0].light, own.fixes[0].dark);
  assert.equal(own.fixes[0].before.light, 1.27);
  assert.ok(contrastOf(own.fixes[0].light, '#ffffff')! >= 3);
  assert.ok(!needsModeSwitch(own));
});

test('"Use my colour anyway": the colour is published as designed and listed as kept', () => {
  const plan = readablePlan(ZINC, { context: 'page', keep: ['foreground'] });
  const text = plan.fixes.find(fix => fix.token === 'foreground')!;
  assert.equal(text.kept, true);
  assert.equal(text.light, '#18181b');
  assert.equal(text.dark, '#18181b');
  assert.ok(!adjusted(plan).some(fix => fix.token === 'foreground'));
  assert.match(describeFix(text), /kept as #18181b: 1\.11:1 in dark mode/);
  assert.match(describeFix(plan.fixes.find(fix => fix.token === 'input')!), /^input \(field edges\) #e4e4e7 → #/);
  // A design whose colours read everywhere changes nothing.
  assert.deepEqual(readablePlan({ ...ZINC, input: '#8a8a8f', foreground: '#18181b' }, { context: 'card' }).fixes, []);
});

test("a form template with the design's own colours and Pega fields switches the card by the portal's mode", () => {
  const design = { ...fieldDesign([createNode('input'), createNode('heading')]), readableColours: true as const };
  const colors = { ...resolveTheme(design.theme), ...ZINC };
  const files = exportFormTemplate(design, colors, { ...templateDefaults(design), look: 'design', mode: 'pega' });
  // Without "Make it readable for me" (the default since 2026-12-08) the card is published as designed, no switch.
  const asDesigned = exportFormTemplate({ ...design, readableColours: undefined }, colors, { ...templateDefaults(design), look: 'design', mode: 'pega' });
  assert.ok(!asDesigned[STUDIO_MODE_FILE] && !asDesigned['styles.ts'].includes('--studio-readable-'), 'nothing adjusted by default');
  const plan = readablePlan(colors, { context: 'card', pegaFields: true });
  const card = plan.fixes.find(fix => fix.token === 'card')!;
  assert.match(files['styles.ts'], /background: var\(--studio-readable-card, #ffffff\);/);
  assert.ok(files['styles.ts'].includes(`&[data-studio-mode='dark'] { --studio-readable-card: ${card.dark};`), files['styles.ts'].slice(0, 600));
  // The wrapper carries the mode; the helper reads it the way "Follow the app's Pega theme" does.
  assert.match(files['index.tsx'], /import StudioStyledWrapper from '\.\/styles';\nimport \{ withStudioMode \} from '\.\/studio-mode';/);
  assert.match(files['index.tsx'], /const StyledWrapper = withStudioMode\(StudioStyledWrapper\);/);
  assert.ok(files[STUDIO_MODE_FILE].includes(THEME_MODE_SOURCE) && files[STUDIO_MODE_FILE].includes('-theme-mode'));
  assert.match(files[STUDIO_MODE_FILE], /'data-studio-mode': useThemeMode\(\)/);
  // Cosmos's own theme (Configuration) gets real colours, never a stand-in.
  for (const [name, text] of Object.entries(files)) assert.ok(!/#fe01[a-f0-9]{2}/i.test(text), `${name} still has a stand-in colour`);
  assert.ok(isStandIn('#fe01a0') && !isStandIn('#ffffff'));
});

test('a template with fields drawn by the template: one readable edge shade, nothing switches', () => {
  const design = { ...fieldDesign([createNode('input')]), readableColours: true as const };
  const colors = { ...resolveTheme(design.theme), ...ZINC };
  const files = exportFormTemplate(design, colors, { ...templateDefaults(design), look: 'design', mode: 'editable' });
  const edge = readablePlan(colors, { context: 'card' }).fixes[0].light;
  assert.match(files['styles.ts'], new RegExp(`:is\\(input, select, textarea\\)[^{]*\\{ border-color: ${edge};`));
  assert.ok(!files[STUDIO_MODE_FILE]);
  // The publish recipe rebuilds exactly the same files (online publisher, review F7).
  assert.deepEqual(exportFormTemplate(design, colors, { ...templateDefaults(design), look: 'design', mode: 'editable' }), files);
  // Without a look (exported apps, lint): unchanged; without "Make it readable for me": as designed.
  assert.match(exportFormTemplate(design, colors, templateDefaults(design))['styles.ts'], /:is\(input, select, textarea\)[^{]*\{ border-color: #e4e4e7;/);
  assert.match(exportFormTemplate(fieldDesign([createNode('input')]), colors, { ...templateDefaults(design), look: 'design', mode: 'editable' })['styles.ts'], /:is\(input, select, textarea\)[^{]*\{ border-color: #e4e4e7;/);
});

test("field components and data widgets with the design's own colours read on Pega's page in both modes", () => {
  const input = { ...createNode('input'), id: 'f1', text: 'Recipe title', property: 'RecipeTitle' };
  const design = { ...fieldDesign([input]), readableColours: true as const };
  const colors = { ...resolveTheme(design.theme), ...ZINC };
  const pkg = exportDxComponent(design, colors, ['f1'], { organization: 'Studio', library: 'Fields', name: 'Title', label: 'Title', look: 'design' });
  const plan = readablePlan(colors, { context: 'page' });
  const text = plan.fixes.find(fix => fix.token === 'foreground')!;
  assert.match(pkg.files['StudioFieldStyles.ts'], /color: var\(--studio-readable-foreground, #18181b\);/);
  assert.ok(pkg.files['StudioFieldStyles.ts'].includes(`--studio-readable-foreground: ${text.dark};`));
  assert.match(pkg.files['StudioField.tsx'], /const StyledWrapper = withStudioMode\(StudioStyledWrapper\);/);
  assert.ok(pkg.files[STUDIO_MODE_FILE]);
  // Every file that draws ShadowStyles imports it (verify:dx found a field component that did not compile).
  for (const [name, text] of Object.entries(withStandardFiles(pkg).files)) if (name.endsWith('.tsx') && text.includes('<ShadowStyles')) assert.match(text, /import ShadowStyles from '\.\/shadow-styles';/, name);

  const table = { ...createNode('datatable'), id: 'cases', source: { ...defaultSource('datatable'), dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID'], labels: ['Case'] } } as StudioNode;
  const withTable = { ...fieldDesign([table]), readableColours: true as const };
  const widget = dataWidget(withTable, colors, { ...templateDefaults(withTable), look: 'design' }, table);
  assert.match(widget.files['styles.ts'], /--sd-fg: var\(--studio-readable-foreground, #18181b\);/);
  assert.ok(widget.files[STUDIO_MODE_FILE]);
});

test('no wrapper to carry the mode: generateReadable says so (the caller falls back to the theme look)', () => {
  const plan = readablePlan(ZINC, { context: 'page' });
  assert.equal(generateReadable(ZINC, plan, palette => ({ 'index.tsx': `const x = '${palette.foreground}';`, 'styles.ts': "import styled from 'styled-components';\nexport default styled.div`color: red;`;" })), null);
  // A plan that needs no switch never needs a wrapper.
  const single = readablePlan(ZINC, { context: 'card' });
  assert.deepEqual(generateReadable(ZINC, single, palette => ({ 'a.txt': palette.input })), { 'a.txt': single.fixes[0].light });
});

test('Checks (pega-dark-mode) warn about every colour kept as designed, and only those', () => {
  const design = { ...fieldDesign([createNode('input')]), theme: { ...createDesign('blank').theme, overrides: { foreground: '#18181b', 'card-foreground': '#18181b', card: '#ffffff', input: '#e4e4e7' } } } as Design;
  const colors = resolveTheme(design.theme);
  const rules = (extra: Parameters<typeof checkDesign>[1], on = design) => checkDesign(on, { colors, look: 'design', ...extra }).filter(issue => issue.rule === 'pega-dark-mode');
  // Published before the correction: every failing colour (here the card under Pega's field text, its text, the edges).
  const legacy = rules({});
  assert.ok(legacy.length >= 2, legacy.map(issue => issue.message).join('\n'));
  assert.ok(legacy.some(issue => /The card under Pega's own field text in the design's colour #ffffff \(card\) 1\.00:1/.test(issue.message)));
  // Published with its own colours, nothing asked (the default, 2026-12-08): every failing colour, with the advice
  // to check Pega's light and dark mode and the way to let the studio fix it.
  const asDesigned = rules({ lookAdjusted: true });
  assert.equal(asDesigned.length, legacy.length);
  assert.match(asDesigned[0].message, /Published as designed\./);
  assert.match(asDesigned[0].fix ?? '', /Check the step in Pega's light and dark mode .*Make it readable for me/);
  // "Make it readable for me": nothing left …
  const readable = { ...design, readableColours: true as const };
  assert.deepEqual(rules({ lookAdjusted: true }, readable), []);
  // … unless a colour is kept as designed.
  const kept = rules({ lookAdjusted: true }, { ...readable, keepColours: ['card'] });
  assert.equal(kept.length, 1);
  assert.match(kept[0].message, /Kept as designed/);
  assert.match(kept[0].fix ?? '', /Adjust for readability/);
});

test('the design keeps its "Use my colour anyway" list (known tokens only, empty list removed)', () => {
  const design = createDesign('blank');
  // "Make it readable for me": only true is stored.
  assert.equal(parseDesign(JSON.parse(JSON.stringify({ ...design, readableColours: true }))).readableColours, true);
  assert.equal('readableColours' in parseDesign(JSON.parse(JSON.stringify({ ...design, readableColours: 'yes' }))), false);
  assert.equal(describeRisk(readablePlan(ZINC, { context: 'page', keep: ['foreground'] }).fixes.find(fix => fix.token === 'foreground')!), "In Pega's dark mode: text #18181b (foreground) at 1.11:1; needs 4.5:1.");
  assert.match(describeRisk(readablePlan(ZINC, { context: 'card', pegaFields: true, keep: ['card'] }).fixes.find(fix => fix.token === 'card')!), /^In Pega's dark mode: the card #ffffff \(card\)\. Labels take the design's text colour, but Pega text with a colour of its own stays white there \(1:1; needs 4\.5:1\)\.$/);
  assert.deepEqual(parseDesign(JSON.parse(JSON.stringify({ ...design, keepColours: ['foreground', 'nonsense', 'foreground', 3] }))).keepColours, ['foreground']);
  assert.equal('keepColours' in parseDesign(JSON.parse(JSON.stringify({ ...design, keepColours: [] }))), false);
});

test('field edges that follow the theme: currentColor at a share that reaches 3:1 on all four of Pega\'s surfaces', () => {
  assert.equal(THEME_EDGE_MIX, 45);
  for (const surface of PEGA_SURFACES) for (const bg of [surface.page, surface.card]) {
    assert.ok(contrastOf(mixOver(surface.text, THEME_EDGE_MIX / 100, bg), bg)! >= 3, `${surface.mode} ${bg}`);
  }
  // 40% would not do on the light page.
  assert.ok(contrastOf(mixOver(light.text, 0.4, light.page), light.page)! < 3);
  // A design edge against its card, and against Pega's four surfaces.
  assert.ok(contrastOf(readableEdge('#e4e4e7', ['#ffffff']), '#ffffff')! >= 3);
  assert.ok(worstContrast(readableEdge('#e4e4e7', PEGA_BACKGROUNDS), PEGA_BACKGROUNDS) >= 3);
  assert.equal(readableEdge('#fe01a0', ['#ffffff']), '#fe01a0', 'a mode-switching stand-in is left for the plan');
});
