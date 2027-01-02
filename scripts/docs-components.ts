// Component reference: renders every studio component on the real canvas (local studio, a fresh headless Chrome
// profile) and writes docs/tutorial/component-<kind>.jpg plus docs/components.md (generated from the catalogue, the options
// schema and what each target does with the component). Usage: start the studio (`npm run dev`), then
// `node --experimental-strip-types scripts/docs-components.ts [http://127.0.0.1:5173]`.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { catalogue, createDesign, createNode, isContainer } from '../src/studio.ts';
import type { StudioNode } from '../src/studio.ts';
import { optionSchema } from '../src/rich.ts';
import { bindableKinds } from '../src/data-source.ts';
import { caseWidgetKinds } from '../src/react-export.ts';
import { embeddedFieldKinds } from '../src/pega-fields.ts';
import { detailLabels, textLabels, valueLabels } from '../src/inspector-labels.ts';
import { groupIntro, notes } from './docs-components-notes.ts';
import { partLevel, versionText } from '../src/pega-support.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';
const sample = (kind: StudioNode['kind']): StudioNode => {
  const node = createNode(kind);
  // Containers are shown holding a few ordinary components, so their layout is visible.
  if (kind === 'row') node.children = [{ ...createNode('metric') }, { ...createNode('metric'), text: '87%', detail: 'On time' }];
  else if (kind === 'column' || kind === 'card') node.children = [{ ...createNode('heading') }, { ...createNode('text') }, { ...createNode('button') }];
  else if (kind === 'free') { node.height = 220; node.children = [{ ...createNode('card'), x: 24, y: 24, w: 300, children: [createNode('heading'), createNode('text')] }, { ...createNode('button'), x: 360, y: 40, w: 180 }]; }
  return node;
};
const items = catalogue.map(item => ({ item, node: sample(item.kind) }));
const design = createDesign('blank');
design.name = 'Component reference';
design.root = { ...createNode('column'), padding: 24, gap: 40, children: items.map(({ node }) => node) };

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1700, height: 1100 }, deviceScaleFactor: 1, colorScheme: 'light' });
await page.goto(studio);
await page.evaluate(raw => {
  localStorage.clear();
  const id = 'component-reference';
  localStorage.setItem('constellation-studio.design.' + id, raw);
  localStorage.setItem('constellation-studio.designs.v1', JSON.stringify([{ id, name: 'Component reference', updatedAt: Date.now(), components: 1 }]));
  localStorage.setItem('constellation-studio.current', id);
  sessionStorage.setItem('constellation-studio.home-shown', '1'); // My work opens by itself once per tab: start on the canvas
  localStorage.setItem('constellation-studio.view.' + id, JSON.stringify({ device: 'desktop', zoom: 1 }));
}, JSON.stringify(design));
await page.reload();
await page.waitForSelector(`[data-node-id="${items[0].node.id}"]`, { timeout: 30000 });
// No selection outlines: nothing selected (Escape), the pointer away from the canvas; the fresh profile's backup notice
// closed so it never covers a component.
await page.keyboard.press('Escape');
await page.mouse.move(5, 5);
await page.addStyleTag({ content: '.toast:not(.canvas-node) { display: none !important; } .canvas-node { outline: none !important; } .node-tag, .resize-handle, .spacing-handle { display: none !important; }' });
await page.waitForTimeout(800);
const shots: string[] = [];
for (const { item, node } of items) {
  const element = page.locator(`[data-node-id="${node.id}"]`).first();
  if (!(await element.count())) { console.warn('not on the canvas:', item.kind); continue; }
  if (!(await element.isVisible())) { console.warn('not visible on the canvas:', item.kind); continue; }
  await element.scrollIntoViewIfNeeded({ timeout: 5000 });
  await element.screenshot({ path: `${process.env.DOCS_OUT ?? 'docs/tutorial'}/component-${item.kind}.jpg`, type: 'jpeg', quality: 82, animations: 'disabled' });
  shots.push(item.kind);
}
await browser.close();

const optionsOf = (kind: string) => ((optionSchema as Record<string, { key: string; label: string }[]>)[kind] ?? []).filter(option => option.key !== 'target').map(option => option.label);
const clickable = (kind: string) => ((optionSchema as Record<string, { key: string }[]>)[kind] ?? []).some(option => option.key === 'target');
const CLICK_LINE = '**When clicked** (Rules): nothing, open a web page, open a case or open one of the case\'s actions.';
const where = (kind: string) => [
  embeddedFieldKinds.has(kind as never) ? 'becomes a real field when published to Pega (bound to the Pega property you set)' : '',
  (bindableKinds as readonly string[]).includes(kind) ? 'can read rows from a Pega data page (Data source)' : '',
  caseWidgetKinds.has(kind) && kind !== 'appnav' && kind !== 'fileupload' ? 'shows the open case live in an exported app on a Pega backend' : '',
  kind === 'fileupload' ? 'adds files to the open case in an exported app on a Pega backend when it has no Pega property' : '',
  kind === 'appnav' ? 'is the menu of an exported app (App pages → App shell)' : '',
  isContainer({ kind } as StudioNode) ? 'holds other components' : '',
].filter(Boolean);
// The Basics settings of a part, with the right-hand pane's own wording.
const settingsOf = (kind: string) => {
  const k = kind as keyof typeof detailLabels;
  const rows = [
    textLabels[k] ? `**${textLabels[k]}** (text)` : '',
    detailLabels[k] ? `**${detailLabels[k]![0]}**${detailLabels[k]![1] ? `: ${detailLabels[k]![1]}` : ''}` : '',
    valueLabels[k] ? `**${valueLabels[k]![0]}** (${valueLabels[k]![1]}–${valueLabels[k]![2]}${valueLabels[k]![3] ? ' ' + valueLabels[k]![3] : ''})` : '',
  ].filter(Boolean);
  return rows.length ? ['', '**Settings** (Basics): ' + rows.join(' · ')] : [];
};
/** What the part is in Pega as added from the palette (unbound, default publishing mode), from the same code the
 *  studio's level badge and ⓘ use (src/pega-support.ts), so this page cannot drift from the product. */
const inPega = (kind: StudioNode['kind']): string => {
  const info = partLevel({ kind, source: null, property: '' });
  // The guardrail sentence every custom part carries is said once, in the page's introduction (CUSTOM_COST).
  const words = [info.note, info.stateNote].filter(Boolean).map(text => text.trim()).join(' ').replace(/^Custom component: .*?through every Pega upgrade\.\s*/, '');
  return `**In Pega:** ${info.label}.${words ? ` ${words}` : ''}${info.pegaWay ? ` Pega can also do this${info.pegaWaySince ? `, on ${versionText(info.pegaWaySince)} and later,` : ''} with ${info.pegaWayText}.` : ''}`;
};
const groups = [...new Set(catalogue.map(item => item.group))];
const CUSTOM_COST = '**What "Custom" costs.** A part marked **Custom** below is drawn by a custom component inside Pega. From Infinity \'26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade. See [the level of every part](designing.md#pega-custom-or-app-only-the-level-of-every-part).';
// The palette and ⌘K leave out retired parts and `custom` (src/App.tsx visibleCatalogue), so the count says what people see.
const palette = catalogue.filter(item => !item.retired && item.kind !== 'custom');
const retired = catalogue.filter(item => item.retired);
const md = [
  '# Component reference',
  '',
  `Every part the studio offers (${palette.length}), as it looks on the canvas with its sample content. Drag one from **Add → Parts**, or`,
  'click it to add it to the selected layout. It starts with the twenty parts most screens need; **Show everything** at the end',
  '(or the search box) is there for the rest. Every text, list and setting below is edited on the right, under **Settings**.',
  '',
  `Also listed: **Your component** (your own components, added from **Add → Yours**) and ${retired.length} retired parts (${retired.map(item => item.label).join(', ')}), which older designs still use but Add no longer offers.`,
  '',
  CUSTOM_COST,
  '',
  ...groups.flatMap(group => [`## ${group}`, '', ...(groupIntro[group] ? [groupIntro[group], ''] : []), ...catalogue.filter(item => item.group === group).flatMap(item => [
    `### ${item.label}`,
    '',
    `${item.description}.${where(item.kind).length ? ' It ' + where(item.kind).join('; ') + '.' : ''}`,
    ...(item.retired ? ['', '**Retired:** kept for older designs only; not in Add or ⌘K.'] : []),
    ...settingsOf(item.kind),
    ...(optionsOf(item.kind).length ? ['', `**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): ${optionsOf(item.kind).join(', ')}.`] : []),
    ...(clickable(item.kind) ? ['', CLICK_LINE] : []),
    ...(inPega(item.kind) ? ['', inPega(item.kind)] : []),
    ...(notes[item.kind] ? ['', notes[item.kind]] : []),
    '',
    shots.includes(item.kind) ? `![${item.label}](tutorial/component-${item.kind}.jpg)` : '',
    '',
  ])]),
].join('\n');
writeFileSync('docs/components.md', md.replace(/\n{3,}/g, '\n\n'));
console.log(`components: ${shots.length}/${catalogue.length} pictures, docs/components.md written`);
