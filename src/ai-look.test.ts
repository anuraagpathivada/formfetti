import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradientKind, hasEmoji, hasTrailingPeriod, hypeWord, isGreeting, isStickerBadge, withoutEmoji, withoutExclamation } from './ai-look.ts';
import { applyAllAutofixes, checkDesign, rules } from './guidelines.ts';
import { createDesign, createNode, flatten, templates } from './studio.ts';
import type { Design, Kind, StudioNode } from './studio.ts';
import { sections } from './sections.ts';

const n = (kind: Kind, props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });
const design = (...children: StudioNode[]): Design => ({ ...createDesign('application'), root: n('column', { id: 'root', name: 'Page', padding: 32 }, children) });
const look = (value: Design) => checkDesign(value).filter(issue => issue.rule.startsWith('look-'));

test('text helpers find emoji, hype, greetings, shouting and stray periods', () => {
  assert.ok(hasEmoji('Launch 🚀')); assert.ok(!hasEmoji('Step 1 of 3 #2'));
  assert.equal(withoutEmoji('🚀 Launch now  ✨'), 'Launch now');
  assert.equal(withoutEmoji('Welcome back 👋🏽!'), 'Welcome back!');
  assert.equal(hypeWord('Supercharge your claims'), 'Supercharge'); assert.equal(hypeWord('Approve the claim'), '');
  assert.ok(isGreeting('Welcome back, Sam')); assert.ok(isGreeting('Good morning')); assert.ok(!isGreeting('Hiring plan'));
  assert.equal(withoutExclamation('Saved!!'), 'Saved');
  assert.ok(hasTrailingPeriod('Save changes.')); assert.ok(!hasTrailingPeriod('Loading...')); assert.ok(!hasTrailingPeriod('First. Second.'));
  assert.ok(isStickerBadge('New ✨')); assert.ok(isStickerBadge('PRO')); assert.ok(!isStickerBadge('Pending approval'));
});

test('gradients: one hue is fine, colour to colour is flagged, purple most of all', () => {
  assert.equal(gradientKind('#3730a3', '#4338ca'), 'neutral');
  assert.equal(gradientKind('#111827', '#ffffff'), 'neutral');
  assert.equal(gradientKind('#6d28d9', '#2563eb'), 'violet');
  assert.equal(gradientKind('#15803d', '#0369a1'), 'hue');
});

test('a generated-looking screen gets findings with fixes, and the fixes clear them', () => {
  const value = design(
    n('heading', { id: 'h', text: 'Welcome back, Sam! 👋' }),
    n('text', { id: 't', text: 'Supercharge your workflow' }),
    n('button', { id: 'b', text: 'GET STARTED' }),
    n('badge', { id: 'badge', text: 'New ✨' }),
    n('card', { id: 'c', gradient: '#7c3aed,#2563eb,135', padding: 13, interaction: { hover: 'glow', enter: 'zoom', hide: [], sticky: false, tooltip: '' } }, [n('text', { text: 'Body' })]),
    n('input', { id: 'i', text: 'Full name.', property: 'FullName' }),
  );
  const found = new Set(look(value).map(issue => issue.rule));
  for (const rule of ['look-emoji', 'look-exclamation', 'look-hype', 'look-greeting', 'look-caps-heading', 'look-sticker-badge', 'look-hue-gradient', 'look-glow', 'look-off-grid', 'look-trailing-period']) assert.ok(found.has(rule), rule);
  const issue = look(value).find(item => item.rule === 'look-hue-gradient')!;
  assert.match(issue.message, /purple/);
  assert.match(issue.docs ?? '', /heydamir\/unslop/);
  const fixed = applyAllAutofixes(value, checkDesign(value));
  const left = new Set(look(fixed).map(item => item.rule));
  for (const rule of ['look-emoji', 'look-exclamation', 'look-caps-heading', 'look-hue-gradient', 'look-glow', 'look-off-grid', 'look-trailing-period']) assert.ok(!left.has(rule), `${rule} fixed`);
  assert.equal(flatten(fixed.root).find(node => node.id === 'b')!.text, 'Get started');
  assert.equal(flatten(fixed.root).find(node => node.id === 'i')!.text, 'Full name');
});

test('style effects stacked together and sparklines on every KPI are design-level findings', () => {
  const value = design(n('stat', { id: 's1' }), n('stat', { id: 's2' }), n('stat', { id: 's3' }));
  value.theme = { ...value.theme, style: { ...(value.theme.style ?? {}), surface: 'glass', backdrop: 'mesh', gradientButtons: true } as never };
  const found = look(value).map(issue => issue.rule);
  assert.ok(found.includes('look-effects')); assert.ok(found.includes('look-sparklines'));
  const fixed = applyAllAutofixes(value, checkDesign(value));
  assert.deepEqual(look(fixed).map(issue => issue.rule).filter(rule => rule === 'look-effects' || rule === 'look-sparklines'), []);
});

test('every look rule is listed for the Checks panel, and the built-in templates and sections pass them', () => {
  for (const rule of rules.filter(item => item.id.startsWith('look-'))) assert.equal(rule.category, 'Looks AI-made');
  for (const template of templates) assert.deepEqual(look(createDesign(template.id as never)).map(issue => issue.id), [], template.id);
  for (const section of sections) assert.deepEqual(look(design(section.build())).map(issue => issue.id), [], section.id);
});
