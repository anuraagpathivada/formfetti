// Readable by default, point 3: fields drawn by the template always have an edge that reaches 3:1 (WCAG 2.1 1.4.11)
// against what they sit on, in Pega's light and dark mode. Replays the live finding of 2026-12-07 (26.1.1, Upload
// Recipe Photos / Enter Recipe Details): fields with no visible border and a fill equal to the card, 1–1.1:1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrastOf, mixOver, worstContrast } from './colour-math.ts';
import { PEGA_BACKGROUNDS, THEME_EDGE, THEME_EDGE_MIX } from './readable-colours.ts';
import { PEGA_SURFACES } from './pega-surfaces.ts';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportEmbeddedFields, fieldStyles, followThemeField } from './pega-fields.ts';
import { exportDxComponent } from './pega-dx.ts';
import { dataWidget, exportEmbeddedData } from './pega-data.ts';
import { defaultSource } from './data-source.ts';
import { STUDIO_DATA_TSX as STUDIO_DATA_CSS } from './runtime/studio-data-source.ts';

const designOf = (children: StudioNode[]): Design => { const design = createDesign('blank'); return { ...design, root: { ...design.root, kind: 'column', id: 'root', children } }; };
const edgeOf = (css: string) => /border: 1px solid currentColor; border-color: (#[0-9a-f]{6});/.exec(css)?.[1] ?? '';
const tagsEdgeOf = (css: string) => /\.studio-tags \{[^}]*?border: 1px solid (#[0-9a-f]{6});/.exec(css)?.[1] ?? '';

test('the live finding replayed: a field whose edge was 1.7:1 on the white card (and 1:1 by fill) now reaches 3:1', () => {
  const design = designOf([{ ...createNode('input'), id: 'f' }]);
  const colors = resolveTheme(design.theme);
  // Before: the edge was 25% of the text colour over the card (no border colour of its own), the fill the card's.
  const before = contrastOf(mixOver(colors.foreground, 0.25, colors.card), colors.card)!;
  assert.ok(before < 2, `before ${before}`);
  const css = fieldStyles(design.root.children[0], colors, design);
  const edge = edgeOf(css);
  assert.ok(contrastOf(edge, colors.card)! >= 3, `${edge} on ${colors.card}: ${contrastOf(edge, colors.card)}`);
  assert.equal(tagsEdgeOf(fieldStyles({ ...createNode('tags'), id: 't' }, colors, design)), edge, 'tags boxes too');
  // A dark design's card: the edge is worked out against that card.
  const darkCard = { ...colors, card: '#18181b', input: '#27272a' };
  assert.ok(contrastOf(edgeOf(fieldStyles(design.root.children[0], darkCard, design)), '#18181b')! >= 3);
  // A field with its own background: against that.
  const own = { ...createNode('input'), id: 'g', background: '#e9eef3' };
  assert.ok(contrastOf(edgeOf(fieldStyles(own, colors, design)), '#e9eef3')! >= 3);
});

test("fields drawn inside a form template: the edge reads on the template's card, in every look", () => {
  const design = designOf([{ ...createNode('input'), id: 'f' }, { ...createNode('textarea'), id: 't' }]);
  const colors = resolveTheme(design.theme);
  for (const field of exportEmbeddedFields(design, colors, templateDefaults(design))) {
    const css = Object.entries(field.files).find(([name]) => name.endsWith('Styles.ts'))![1];
    assert.ok(contrastOf(edgeOf(css), colors.card)! >= 3, field.nodeId);
  }
  // Follow the app's Pega theme: the edge and the text take the page's colours (Pega's text as currentColor).
  const themed = exportFormTemplate(design, colors, { ...templateDefaults(design), mode: 'editable', look: 'theme' });
  const embedded = Object.entries(themed).filter(([name]) => /^EmbeddedField\w*Styles\.ts$/.test(name)).map(([, css]) => css);
  assert.ok(embedded.length === 2);
  for (const css of embedded) {
    assert.ok(css.includes(`border-color: ${THEME_EDGE}; border-radius: var(--studio-control-radius, .375rem);`), css.slice(0, 400));
    assert.match(css, /^\s*color: inherit;$/m);
  }
});

test("theme look: the edge's share of Pega's text colour reaches 3:1 on Pega's page and card in light and dark mode", () => {
  assert.equal(THEME_EDGE, `color-mix(in srgb, currentColor ${THEME_EDGE_MIX}%, transparent)`);
  const results = PEGA_SURFACES.flatMap(surface => [surface.page, surface.card].map(bg => contrastOf(mixOver(surface.text, THEME_EDGE_MIX / 100, bg), bg)!));
  assert.ok(results.every(ratio => ratio >= 3), results.join(', '));
  // The old 25% share was 1.6–1.9:1.
  const old = PEGA_SURFACES.flatMap(surface => [surface.page, surface.card].map(bg => contrastOf(mixOver(surface.text, 0.25, bg), bg)!));
  assert.ok(old.every(ratio => ratio < 3), old.join(', '));
  const css = followThemeField(fieldStyles({ ...createNode('tags'), id: 't' }, resolveTheme(createDesign('blank').theme), createDesign('blank')));
  assert.ok(css.includes(`border: 1px solid currentColor; border-color: ${THEME_EDGE};`));
  assert.match(css, new RegExp(`\\.studio-tags \\{[^}]*border: 1px solid ${THEME_EDGE.replace(/[()]/g, '\\$&')};`));
});

test("a field component placed in a Pega view: its edge reads on all four of Pega's surfaces", () => {
  const node = { ...createNode('input'), id: 'f', text: 'Recipe title', property: 'RecipeTitle' };
  const design = designOf([node]);
  const colors = resolveTheme(design.theme);
  const css = exportDxComponent(design, colors, ['f'], { organization: 'Studio', library: 'Fields', name: 'Title', label: 'Title', look: 'design' }).files['StudioFieldStyles.ts'];
  const edge = /border: 1px solid currentColor; border-color: (?:var\(--studio-readable-input, )?(#[0-9a-f]{6})/.exec(css)![1];
  assert.ok(worstContrast(edge, PEGA_BACKGROUNDS) >= 3, `${edge}: ${worstContrast(edge, PEGA_BACKGROUNDS)}`);
});

test('data parts: search and filter boxes get an edge that reads (widget on Pega\'s page, part inside a template, theme look, runtime default)', () => {
  const table = { ...createNode('datatable'), id: 'cases', source: { ...defaultSource('datatable'), dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID'], labels: ['Case'] } } as StudioNode;
  const design = designOf([table]);
  const colors = resolveTheme(design.theme);
  const edgeVar = (css: string) => /--sd-edge: ([^;]+);/.exec(css)?.[1] ?? '';
  const widget = edgeVar(dataWidget(design, colors, templateDefaults(design), table).files['styles.ts']);
  assert.ok(worstContrast(widget, PEGA_BACKGROUNDS) >= 3, widget);
  const inside = edgeVar(Object.entries(exportEmbeddedData(design, colors, templateDefaults(design))[0].files).find(([name]) => name.endsWith('Styles.ts'))![1]);
  assert.ok(contrastOf(inside, colors.card)! >= 3, inside);
  assert.equal(edgeVar(dataWidget(design, colors, { ...templateDefaults(design), look: 'theme' }, table).files['styles.ts']), THEME_EDGE);
  // The shared runtime stylesheet (runner, studio canvas, exported app): 55% of the part's text colour.
  assert.match(STUDIO_DATA_CSS, /--sd-edge:color-mix\(in srgb,var\(--sd-fg\) 55%,transparent\)/);
  assert.match(STUDIO_DATA_CSS, /\.sd-input\{[^}]*border:1px solid var\(--sd-edge\)/);
  for (const [fg, bg] of [['#18181b', '#ffffff'], ['#fafafa', '#09090b'], ['#000000', '#e9eef3'], ['#ffffff', '#333333']]) assert.ok(contrastOf(mixOver(fg, 0.55, bg), bg)! >= 3, `${fg} on ${bg}`);
});

test('a drawn field without a label is named by its property in words, not by its part name (readable point 4)', () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('input'), text: '', property: 'RecipeTitle' }];
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  const field = Object.entries(files).find(([name, text]) => /^EmbeddedField.*\.tsx$/.test(name) && text.includes('props.label ||'))?.[1] ?? '';
  assert.match(field, /props\.label \|\| "Recipe title"/);
  // The field's Label setting (what Pega shows by default) is the same words, not "Text input" (live 26.1.1, 2026-12-08).
  const config = JSON.parse(files['config.json']);
  const labelSetting = Object.entries(config.defaultConfig ?? {}).find(([name]) => /^field.*Label$/.test(name));
  assert.equal(labelSetting?.[1], 'Recipe title');
});

test("a drawn tags field's remove buttons are at least 24px (WCAG 2.5.8; live 26.1.1 2026-12-08 measured 17px)", () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('tags'), text: 'Tags', property: 'Tags' }];
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  const css = Object.values(files).join('\n');
  assert.match(css, /\.studio-tags span button \{[^}]*min-width: 24px; min-height: 24px;/);
  assert.match(css, /\.studio-tags span button:focus-visible \{ outline: 2px solid currentColor;/);
});

test('the tag widget shows where the focus is and its remove buttons are 24px (readable point 4)', async () => {
  const { STUDIO_WIDGETS_TSX } = await import('./runtime/studio-widgets-source.ts');
  assert.match(STUDIO_WIDGETS_TSX, /\.studio-chips:focus-within \{ outline: 2px solid var\(--w-primary\);/);
  assert.match(STUDIO_WIDGETS_TSX, /\.studio-chip button \{[^}]*min-width: 24px; min-height: 24px;/);
});

test('a slider takes a click anywhere on its track; a range with two handles only takes its handles (live 2026-12-29)', () => {
  const design = designOf([{ ...createNode('slider'), id: 's' }]);
  const css = fieldStyles(design.root.children[0], resolveTheme(design.theme), design);
  const all = css.indexOf(".studio-range input[type='range'] {"), single = css.indexOf(".studio-range input[type='range']:enabled:only-of-type { pointer-events: auto;");
  assert.match(css.slice(all, css.indexOf('}', all)), /pointer-events: none/, 'two handles lie over each other: only the handles take the pointer');
  assert.ok(single > all, 'a single slider takes the pointer on its whole length');
  assert.match(css, /\.studio-range-heading \{[^}]*margin-bottom: \.375rem/, 'the focus ring does not touch the label');
});
