import test from 'node:test';
import assert from 'node:assert/strict';
import { PICTURE_SHADES, READABLE_SHADE, contrastOnPicture, onPicture, pictureBehind, textOnPicture, withPicture, withoutPicture } from './picture-background.ts';
import { checkDesign } from './guidelines.ts';
import { createDesign, createNode, exportFormTemplate, flatten, parseDesign } from './studio.ts';
import { exportReactApp } from './react-export.ts';
import type { Design, StudioNode } from './studio.ts';

const URL_ = 'https://example.com/road.jpg';
const made = (kind: Parameters<typeof createNode>[0], more: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), children: [], ...more });
const inner = made('card', { id: 'inner', children: [made('text', { id: 'plain' })] });
const banner = () => made('card', { id: 'banner', children: [made('heading', { id: 'title' }), made('row', { id: 'row', children: [made('text', { id: 'words' }), made('text', { id: 'own', color: '#fde68a' })] }), inner] });
const design = (...children: StudioNode[]): Design => { const base = createDesign('application'); return { ...base, root: { ...base.root, children } }; };
const problems = (of: Design) => checkDesign(of).filter(issue => issue.rule === 'picture-text' || issue.rule === 'contrast');

test('white text passes on any picture at the standard darkening, dark text never does', () => {
  assert.ok(contrastOnPicture('#ffffff', READABLE_SHADE) >= 4.5);
  assert.ok(contrastOnPicture('#ffffff', 40) < 4.5);
  for (const shade of PICTURE_SHADES) assert.ok(contrastOnPicture('#18181b', shade) < 2);
});

test('a picture makes the text straight on it white, leaves a card inside and a chosen colour alone, and taking it away undoes that', () => {
  const on = withPicture(banner(), URL_), colour = (root: StudioNode, id: string) => flatten(root).find(node => node.id === id)!.color;
  assert.deepEqual(onPicture(on).map(node => node.id), ['title', 'row', 'words', 'own']);
  assert.deepEqual(textOnPicture(on).map(node => node.id), ['title', 'words', 'own']);
  assert.deepEqual(['title', 'words', 'own', 'plain'].map(id => colour(on, id)), ['#ffffff', '#ffffff', '#fde68a', '']);
  assert.equal(on.backgroundShade, READABLE_SHADE);
  assert.equal(pictureBehind(on, 'words')?.id, 'banner');
  assert.equal(pictureBehind(on, 'plain'), undefined);
  const off = withoutPicture(on);
  assert.ok(!('backgroundImage' in off) && !('backgroundShade' in off));
  assert.deepEqual(['title', 'words', 'own'].map(id => colour(off, id)), ['', '', '#fde68a']);
});

test('Checks: text that may not read on a picture, with a repair; fields belong on a plain card', () => {
  assert.deepEqual(problems(design(withPicture(banner(), URL_))), []);
  const weak = design({ ...banner(), backgroundImage: URL_ });
  const [finding] = problems(weak);
  assert.equal(finding.rule, 'picture-text');
  assert.match(finding.message, /^3 texts on the background picture/);
  assert.deepEqual(problems(finding.autofix!.apply(weak)), []);
  // Taken away meanwhile: the repair does nothing.
  assert.equal(flatten(finding.autofix!.apply(design(banner())).root).some(node => node.backgroundImage), false);
  const field = design(withPicture(made('card', { name: 'Welcome', children: [made('input', { id: 'field', property: 'Name' })] }), URL_));
  assert.match(problems(field)[0].message, / lies straight on the background picture of Welcome/);
  const apart = design(withPicture(made('column', { children: [made('card', { children: [made('input', { property: 'Name' })] })] }), URL_));
  assert.deepEqual(problems(apart), []);
  // What keeps the theme's colours is named too; a part with a surface of its own is fine.
  const mixed = (...children: StudioNode[]) => problems(design(withPicture(made('card', { children }), URL_)));
  for (const kind of ['link', 'metric', 'timeline', 'tabs', 'avatar'] as const) assert.match(mixed(made(kind))[0]?.message ?? kind, / lies straight on/, kind);
  assert.match(mixed(made('button', { variant: 'outline' }))[0].message, / lies straight on/);
  assert.deepEqual(mixed(made('button', { variant: 'default' }), made('alert'), made('image')), []);
});

test('an address with brackets is written so that every target draws it; the picture takes the place of a gradient', async () => {
  const on = withPicture({ ...banner(), gradient: '120deg|#111111|#222222' }, 'https://example.org/a_(1).jpg');
  assert.equal(on.backgroundImage, 'https://example.org/a_%281%29.jpg');
  assert.equal(on.gradient, '');
  const old = design({ ...banner(), backgroundImage: 'https://example.org/a_(1).jpg', backgroundShade: 60 });
  assert.equal(parseDesign(JSON.parse(JSON.stringify(old))).root.children[0].backgroundImage, 'https://example.org/a_%281%29.jpg');
  const { exportBlueprint } = await import('./studio.ts');
  const html = JSON.stringify(exportBlueprint(design(on, made('region'))));
  assert.match(html, /url\(&quot;https:\/\/example\.org\/a_%281%29\.jpg&quot;\)/);
});

test('the picture and its darkening reach the exported app and the Pega template, in a style sheet there', () => {
  const on = parseDesign(JSON.parse(JSON.stringify(design(withPicture(banner(), URL_), made('input', { property: 'Name' })))));
  const css = /linear-gradient\(rgba\(0,\s*0,\s*0,\s*0\.6\), rgba\(0,\s*0,\s*0,\s*0\.6\)\), url\(\\*"https:\/\/example\.com\/road\.jpg\\*"\)/;
  assert.match(Object.values(exportReactApp(on)).join('\n'), css);
  const files = exportFormTemplate(on, {}, { organization: 'Studio', library: 'Test', name: 'Picture', label: 'Picture', mode: 'pega', columns: 1 } as Parameters<typeof exportFormTemplate>[2]);
  assert.match(Object.values(files).join('\n'), css);
});
