import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportReactApp } from './react-export.ts';
import { previewPayload } from './constellation-preview.ts';
import { LONG_SCREEN, closeLaterSections, foldOf, laterSections } from './closed-sections.ts';
import { checkDesign } from './guidelines.ts';

const field = (name: string, patch: Partial<StudioNode> = {}): StudioNode => ({ ...createNode('input'), id: name, text: name, property: name, ...patch });
const section = (name: string, count: number, first: Partial<StudioNode> = {}): StudioNode => ({ ...createNode('card'), id: name, name, gap: 16,
  children: [{ ...createNode('heading'), id: `h-${name}`, text: name }, ...Array.from({ length: count }, (_, at) => field(`${name}${at}`, at ? {} : first))] });
const long = () => { const design = createDesign('blank'); design.usedFor = 'step'; design.root.children = [section('Policy', 10), section('Driver', 10), section('Vehicle', 6), section('Contact', 3, { required: true })]; return design; };

test('a long step: sections after the first start closed, one with a required field stays open', () => {
  const closed = closeLaterSections(long());
  assert.deepEqual(closed.root.children.map(card => card.options.startsClosed === true), [false, true, true, false]);
  assert.equal(laterSections(closed.root).length, 0, 'not offered twice');
  const short = { ...long() }; short.root = { ...short.root, children: short.root.children.slice(0, 2) };
  assert.ok(20 <= LONG_SCREEN); assert.equal(closeLaterSections(short), short);
  // A required-when rule counts as required; a card without a heading has nothing to press.
  const ruled = long(); ruled.root.children[1].children[1].rules = { required: { match: 'any', when: [{ property: 'Policy0', op: 'filled' }] } } as StudioNode['rules'];
  ruled.root.children[2].children.shift();
  assert.equal(laterSections(ruled.root).length, 0);
});
test('a Pega group and a card without a heading never fold', () => {
  const card = section('A', 2); card.options = { ...card.options, startsClosed: true };
  assert.equal(foldOf(card)?.title, 'A');
  assert.equal(foldOf({ ...card, options: { ...card.options, pegaGroup: true } }), null);
  assert.equal(foldOf({ ...card, children: card.children.slice(1) }), null);
});
test('Checks offers it on a long step and the button does it', () => {
  const finding = checkDesign(long()).find(item => item.rule === 'long-step-closed');
  assert.ok(finding?.autofix);
  assert.equal(finding.autofix.apply(long()).root.children[1].options.startsClosed, true);
});
test('the closed section reaches the published form, the exported app and the runner; an open design ships nothing for it', () => {
  const design = closeLaterSections(long()), theme = resolveTheme(design.theme);
  const published = exportFormTemplate(design, theme, { ...templateDefaults(design), mode: 'pega' });
  assert.equal(published['index.tsx'].match(/<StudioFold /g)?.length, 2);
  assert.match(published['index.tsx'], /<StudioFold t=\{t\} title=\{t\("Driver"\)\}/);
  assert.match(published['styles.ts'], /studio-fold-body\[hidden\]/);
  assert.ok(published['StudioFold.tsx']);
  const app = exportReactApp(design);
  assert.ok(Object.values(app).some(text => (text.match(/<StudioFold /g)?.length ?? 0) === 2));
  assert.match(app['src/index.css'], /studio-fold-body\[hidden\]/);
  assert.ok(app['src/StudioFold.tsx']);
  const payload = previewPayload(design, theme, { dark: false });
  assert.match(JSON.stringify(payload.root), /"fold":"Driver"/);
  assert.match(payload.styleCss ?? '', /studio-fold-body/);
  const open = exportFormTemplate(long(), theme, { ...templateDefaults(design), mode: 'pega' });
  assert.ok(!open['StudioFold.tsx'] && !open['index.tsx'].includes('StudioFold'));
});
test('the only card of a screen never closes, in any renderer, and Checks says why', () => {
  const design = createDesign('blank'), card = section('A', 3); card.options = { ...card.options, startsClosed: true };
  design.root.children = [card];
  assert.equal(foldOf(card, design.root), null);
  const theme = resolveTheme(design.theme);
  assert.ok(!exportFormTemplate(design, theme, { ...templateDefaults(design), mode: 'pega' })['StudioFold.tsx']);
  assert.ok(!exportReactApp(design)['src/StudioFold.tsx']);
  assert.doesNotMatch(JSON.stringify(previewPayload(design, theme, { dark: false }).root), /"fold"/);
  assert.match(checkDesign(design).find(item => item.rule === 'starts-closed-not')?.fix ?? '', /only card/);
  const two = { ...design, root: { ...design.root, children: [section('B', 1), { ...card, children: card.children.slice(1) }] } };
  assert.match(checkDesign(two).find(item => item.rule === 'starts-closed-not')?.fix ?? '', /heading first/);
});
test('an exported case app: every file a screen or page imports is in the app', async () => {
  const { addStep, createFlow, createStep, updateStep } = await import('./flow.ts');
  const { exportFlowApp } = await import('./flow-export.ts');
  const closed = closeLaterSections(long()), other = createDesign('blank');
  other.root.children = [createNode('datatable'), createNode('gauge'), createNode('signature'), createNode('conversation'), createNode('date'), createNode('casesummary'), { ...createNode('button'), detail: 'action:Escalate' }];
  other.root.children[0].source = { dataPage: 'D_List', columns: [], params: '', map: {} } as unknown as StudioNode['source'];
  let flow = createFlow('Claims', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  flow = addStep(flow, flow.stages[0].id, createStep('Decide', 'approval', 'b', 'pyApproval'));
  const files = exportFlowApp(flow, { a: closed, b: other });
  let fold = false, seen = 0;
  for (const [name, text] of Object.entries(files)) {
    if (!/\.tsx?$/.test(name)) continue;
    for (const [, path] of text.matchAll(/^import [^;]*?from ['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const at = new URL(path, `file:///${name}`).pathname.slice(1); seen++;
      fold ||= at === 'src/StudioFold' && name.startsWith('src/screens/');
      assert.ok([at, `${at}.ts`, `${at}.tsx`, `${at}/index.ts`, `${at}/index.tsx`].some(file => file in files), `${name} imports ${path}`);
    }
  }
  assert.ok(fold && seen > 10);
});
