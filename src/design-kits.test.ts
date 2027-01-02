import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyKit, builtInKits, checkKit, detachKit, flattenTheme, kitFromDesign, kitPasses, kitPrompt, parseKit, resetToKit, screenOverrides, updateToKit } from './design-kits.ts';
import { createDesign, exportFormTemplate, parseDesign, templateDefaults } from './studio.ts';
import { normalizeStyle } from './style.ts';
import { checkDesign } from './guidelines.ts';
import { resolveTheme } from './themes.ts';

test('every starting kit is valid, passes text contrast and credits its source', () => {
  assert.ok(builtInKits.length >= 10);
  assert.equal(new Set(builtInKits.map(kit => kit.id)).size, builtInKits.length);
  for (const kit of builtInKits) {
    assert.deepEqual(parseKit(JSON.parse(JSON.stringify(kit))).theme, kit.theme, kit.name);
    assert.ok(kitPasses(kit.theme), `${kit.name}: ${checkKit(kit.theme).filter(check => !check.ok).map(check => check.message).join(', ')}`);
    assert.ok(kit.principles.length >= 3, kit.name);
    if (kit.id !== 'kit-pega-cosmos') assert.match(kit.source?.url ?? '', /^https:\/\/getdesign\.md\//, kit.name);
  }
});

test('a design on a starting kit has no colour-contrast errors in the Pega checks', () => {
  for (const kit of builtInKits) {
    const design = applyKit(createDesign('application'), kit);
    const errors = checkDesign(design, { colors: resolveTheme(design.theme) }).filter(issue => issue.severity === 'error' && /contrast/i.test(issue.rule));
    assert.deepEqual(errors.map(issue => issue.title), [], kit.name);
  }
});

test('kit → screen overrides: applied, changed, reset, detached', () => {
  const kit = builtInKits.find(item => item.id === 'kit-hairline')!;
  const design = applyKit(createDesign('blank'), kit);
  assert.equal(design.kit?.id, kit.id);
  assert.deepEqual(screenOverrides(design), []);
  const changed = { ...design, theme: { ...design.theme, radius: 12, overrides: { ...design.theme.overrides, primary: '#0070f3' }, style: normalizeStyle({ ...design.theme.style, font: 'inter' }) } };
  assert.deepEqual(screenOverrides(changed), ['colour.primary', 'radius', 'style.font']);
  assert.deepEqual(screenOverrides(resetToKit(changed)), []);
  const detached = detachKit(changed);
  assert.equal(detached.kit, undefined);
  assert.equal(detached.theme.radius, 12);
});

test('updating to a newer kit version keeps what the screen changed', () => {
  const v1 = { ...builtInKits.find(item => item.id === 'kit-paper')!, id: 'team-kit', builtIn: false, version: 1 };
  const onScreen = applyKit(createDesign('blank'), v1);
  const edited = { ...onScreen, theme: { ...onScreen.theme, radius: 2, style: normalizeStyle({ ...onScreen.theme.style, components: { ...normalizeStyle(onScreen.theme.style).components, button: { height: 52 } } }) } };
  const v2 = { ...v1, version: 2, theme: { ...v1.theme, radius: 10, overrides: { ...v1.theme.overrides, primary: '#1f6feb' }, style: normalizeStyle({ ...v1.theme.style, font: 'lato' }) } };
  const updated = updateToKit(edited, v2);
  assert.equal(updated.kit?.version, 2);
  assert.equal(updated.theme.radius, 2, 'screen radius kept');
  assert.equal(normalizeStyle(updated.theme.style).components.button?.height, 52, 'screen button height kept');
  assert.equal(resolveTheme(updated.theme).primary, '#1f6feb', 'new kit colour arrives');
  assert.equal(normalizeStyle(updated.theme.style).font, 'lato', 'new kit font arrives');
  assert.deepEqual(screenOverrides(updated), ['component.button.height', 'radius']);
});

test('designs keep their kit through save/load; a broken kit reference is dropped, not fatal', () => {
  const kit = builtInKits[1];
  const design = applyKit(createDesign('blank'), kit);
  const loaded = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(loaded.kit?.name, kit.name);
  assert.deepEqual(flattenTheme(loaded.kit!.base), flattenTheme(kit.theme));
  const broken = parseDesign({ ...JSON.parse(JSON.stringify(design)), kit: { id: 'x', name: 'X', base: { theme: 'no-such-theme' } } });
  assert.equal(broken.kit, undefined);
});

test('a kit reaches published Pega templates through the theme (font and colours)', () => {
  const kit = builtInKits.find(item => item.id === 'kit-enterprise-square')!;
  const design = applyKit(createDesign('application'), kit);
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const source = Object.values(files).join('\n');
  assert.match(source, /IBM Plex Sans/);
  assert.match(source, /#0f62fe/i);
});

test('kits from a design, parsing limits and the AI prompt', () => {
  const design = applyKit(createDesign('blank'), builtInKits[2]);
  const draft = kitFromDesign(design, '  Team look  ', ['One primary action per screen']);
  assert.equal(draft.name, 'Team look');
  assert.equal(draft.status, 'draft');
  assert.throws(() => parseKit({ id: '', name: 'x' }), /id and a name/);
  assert.throws(() => parseKit({ id: 'a', name: 'b', theme: { theme: 'nope' } }), /base theme/);
  const parsed = parseKit({ ...draft, source: { name: 'x', url: 'javascript:alert(1)' } });
  assert.equal(parsed.source, undefined);
  assert.match(kitPrompt(builtInKits[1]), /Follow its principles/);
  assert.equal(kitPrompt(undefined), '');
});

test('type scale: body size and heading steps reach every target through the style CSS', async () => {
  const { styleCss, canvasHooks, templateHooks, headingSize } = await import('./style.ts');
  const kit = builtInKits.find(item => item.id === 'kit-editorial-cream')!;
  const css = styleCss(kit.theme.style, resolveTheme(kit.theme), canvasHooks('.canvas-sheet'));
  assert.match(css, /\.canvas-sheet \{[^}]*font-size: 16px;[^}]*line-height: 1\.65;/);
  assert.match(css, new RegExp(`\\.canvas-sheet h1 \\{ font-size: ${headingSize(16, 1.33, 4)}px !important;`));
  assert.match(css, new RegExp(`\\.canvas-sheet h4 \\{ font-size: ${headingSize(16, 1.33, 1)}px !important;`));
  assert.match(styleCss(kit.theme.style, resolveTheme(kit.theme), templateHooks), /h2 \{ font-size: \d+px !important;/);
  assert.equal(headingSize(16, 1.25, 4), 39);
});

test('spacing grid: applying a kit snaps padding, gaps and spacing; snapping is idempotent', async () => {
  const { snapSpacing, snapValue, offGrid } = await import('./design-kits.ts');
  assert.equal(snapValue(18, 8), 16); assert.equal(snapValue(21, 8), 24); assert.equal(snapValue(0, 4), 0); assert.equal(snapValue(150, 8), 152); assert.equal(snapValue(13, 4), 12);
  const design = createDesign('application');
  design.root.padding = 30; design.root.gap = 18; design.root.children[0].marginTop = 7;
  const unit8 = builtInKits.find(item => item.id === 'kit-paper')!;
  const applied = applyKit(design, unit8);
  assert.equal(applied.root.padding, 32); assert.equal(applied.root.gap, 16); assert.equal(applied.root.children[0].marginTop, 8);
  assert.equal(offGrid(applied.root, 8), 0);
  assert.deepEqual(snapSpacing(applied, 8), applied);
  assert.ok(offGrid(design.root, 8) > 0);
  parseDesign(JSON.parse(JSON.stringify(applied)));
});

test('publish progress: steps follow the usual time, never reach 100% on their own, and learn from past publishes', async () => {
  const { publishPhase, typicalPublishMs, recordPublishMs } = await import('./publish-timing.ts');
  assert.equal(publishPhase(0, 30_000).step, 'pack');
  assert.equal(publishPhase(10_000, 30_000).step, 'build');
  assert.equal(publishPhase(26_000, 30_000).step, 'upload');
  assert.equal(publishPhase(29_000, 30_000).step, 'confirm');
  assert.ok(Math.abs(publishPhase(30_000, 30_000).fraction - 0.92) < 1e-9);
  assert.ok(publishPhase(300_000, 30_000).fraction < 1 && publishPhase(300_000, 30_000).late);
  assert.ok(!publishPhase(31_000, 30_000).late);
  let last = 0;
  for (let ms = 0; ms < 120_000; ms += 1000) { const { fraction } = publishPhase(ms, 30_000); assert.ok(fraction >= last); last = fraction; }
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  assert.equal(typicalPublishMs('26.1'), 35_000);
  for (const ms of [20_000, 50_000, 22_000]) recordPublishMs('26.1', ms);
  assert.equal(typicalPublishMs('26.1'), 22_000);
  assert.equal(typicalPublishMs('25.1'), 35_000);
});
