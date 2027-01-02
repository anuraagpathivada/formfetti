import assert from 'node:assert/strict';
import test from 'node:test';
import { createDesign, createNode, parseDesign } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { exportFormTemplate } from './studio-export.ts';
import { exportReactApp } from './react-export.ts';
import { applyAllAutofixes, checkDesign } from './guidelines.ts';
import { libraries } from './studio-model.ts';

const heading = (text: string, level?: StudioNode['level']): StudioNode => { const { level: _new, ...node } = createNode('heading'); return { ...node, text, ...(level ? { level } : {}) }; };
const designOf = (...children: StudioNode[]) => { const design = createDesign('blank'); design.root = { ...createNode('column'), children }; return design; };
const three = () => designOf(heading('One', 'page'), heading('Two', 'section'), heading('Three', 'subsection'));
const options = { organization: 'Studio', library: 'Forms', name: 'Levels', label: 'Levels', columns: 1 as const };

test('a heading made before levels is drawn as before, everywhere', () => {
  const old = designOf(heading('Old'));
  const files = exportFormTemplate(old, {}, options);
  assert.match(files['index.tsx'], /<h2>/);
  assert.doesNotMatch(files['styles.ts'], /\.studio-native-content h3/);
  assert.match(exportReactApp(old)['src/StudioView.tsx'], /<h2 className="text-xl font-semibold tracking-tight"/);
  assert.equal(parseDesign(structuredClone(old)).root.children[0].level, undefined);
  assert.equal(checkDesign(old, { usedFor: 'step', atPublish: true }).some(issue => issue.rule === 'heading-level'), false);
});
test('in Pega a Section is h3 and a Subsection h4, under Pega\'s own title', () => {
  const files = exportFormTemplate(three(), {}, options);
  for (const [tag, text] of [['h2', 'One'], ['h3', 'Two'], ['h4', 'Three']]) assert.match(files['index.tsx'], new RegExp(`<Text variant='${tag}' className='studio-level'>[^<]*${text}[^<]*</Text>`));
  assert.match(files['index.tsx'], /import \{ Configuration, Text \} from '@pega\/cosmos-react-core'/);
  assert.doesNotMatch(files['styles.ts'], /studio-level[^}]*font-size/); // the application's theme decides
  assert.match(files['styles.ts'], /\.studio-level \{[^}]*zoom: 1 !important/);
});
test('an exported page uses h1, h2, h3 in every library; a step screen starts at h2', () => {
  for (const library of libraries) {
    const view = exportReactApp({ ...three(), library })['src/StudioView.tsx'];
    for (const rank of [1, 2, 3]) assert.match(view, new RegExp(`<h${rank}[ >]|component="h${rank}"|aria-level=\\{${rank}\\}|as="h${rank}"|order=\\{${rank}\\}`), `${library} h${rank}`);
  }
  assert.doesNotMatch(exportReactApp(three(), 'step')['src/StudioView.tsx'], /<h1/);
});
test('levels are checked: Pega\'s title, a second page title, a skipped level; each has a fix', () => {
  const found = (design: ReturnType<typeof three>, extra = {}) => checkDesign(design, extra).filter(issue => issue.rule === 'heading-level');
  assert.equal(found(three()).length, 0);
  const inPega = found(three(), { usedFor: 'step', atPublish: true });
  assert.match(inPega[0].message, /already shows a title/);
  assert.deepEqual(applyAllAutofixes(three(), inPega).root.children.map(node => node.level), ['section', 'subsection', 'subsection']);
  const twice = designOf(heading('A', 'page'), heading('B', 'page'));
  assert.deepEqual(applyAllAutofixes(twice, found(twice)).root.children.map(node => node.level), ['page', 'section']);
  const skipped = designOf(heading('A', 'page'), heading('B', 'subsection'));
  assert.deepEqual(applyAllAutofixes(skipped, found(skipped)).root.children.map(node => node.level), ['page', 'section']);
});
test('a level this studio does not know is left out, and the design opens', () => {
  const bad = three() as any; bad.root.children[0].level = 'h1';
  assert.equal(parseDesign(bad).root.children[0].level, undefined);
});
