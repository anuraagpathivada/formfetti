import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportDxComponent, displayAsOptions, followThemeField } from './pega-dx.ts';
import { fieldSource } from './pega-fields.ts';

test('C14b: a packaged Field in a theme-following template takes the Pega page\'s colours; the design look keeps its own', () => {
  const design = createDesign('application');
  const node = { ...createNode('togglegroup'), property: 'DifficultyLevel', text: 'Difficulty' };
  design.root = { ...design.root, children: [node] };
  const colors = resolveTheme(design.theme);
  const options = displayAsOptions('Studio_Forms_QA', 'QA', node);
  const own = exportDxComponent(design, colors, [node.id], options).files['StudioFieldStyles.ts'];
  const themed = exportDxComponent(design, colors, [node.id], { ...options, look: 'theme' }).files['StudioFieldStyles.ts'];
  assert.match(own, /^\s*color: #[0-9a-f]{6};$/m);
  assert.match(themed, /^\s*color: inherit;$/m);
  assert.doesNotMatch(themed, /1px solid #e4e4e7/);
  assert.match(themed, /\.studio-help, time \{ color: color-mix\(in srgb, currentColor 68%, transparent\);/);
  assert.equal(followThemeField('x'), 'x');
});

test('C5c: read-only field components draw their label in DISPLAY_ONLY (as Pega\'s own fields), not the value alone', () => {
  const source = fieldSource('StudioField', 'StudioFieldStyles', { ...createNode('togglegroup'), property: 'X' }, {});
  assert.match(source, /if \(enabled\(view\.props\.hideLabel\)\) return <span>\{shownText\(view\)\}<\/span>;/);
  assert.match(source, /view\.props\.displayMode === 'LABELS_LEFT' \|\| view\.props\.displayMode === 'DISPLAY_ONLY'/);
  assert.doesNotMatch(source, /displayMode === 'DISPLAY_ONLY'\) return <span>/);
});
