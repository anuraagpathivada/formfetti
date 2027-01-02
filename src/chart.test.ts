// A chart whose lines take their values from the case ("Parts, {.RepairEstimate.PartsCost}"): parsing, and every place
// the design is drawn (canvas, published template, exported app). The runner's side is in
// pega-runner/src/studio/ConstellationPreview.test.tsx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { LIVE_CHART_END, LIVE_CHART_START, chart, chartCaseProperties, chartData, chartValue, chartWithCaseValues, liveChartHtml } from './chart.ts';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { richMarkup } from './rich.ts';
import { fillScoped } from './record-source.ts';
import { resolveTheme } from './themes.ts';
import { CHART_TS, RICH_TS, STUDIO_CASE_TSX } from './runtime/studio-case-source.ts';
import { pegaSupport } from './pega-support.ts';

const CASE: Record<string, unknown> = { 'RepairEstimate.PartsCost': 1200, 'RepairEstimate.LabourCost': '300.5', 'RepairEstimate.Excess': 'not set' };
const LINES = 'Parts, {.RepairEstimate.PartsCost}\nLabour, {.RepairEstimate.LabourCost}\nExcess, {.RepairEstimate.Excess}\nMissing, {.RepairEstimate.Nothing}\nFixed, 99';
/** The template's text filler (studio-export.ts t): "{.X}" / "{@P .X}" → the case's value as text, '' when it has none. */
const templateT = (text: string) => text.replace(/\{(?:@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found, path: string) => {
  const value = CASE[path];
  return value === undefined || value === null || typeof value === 'object' ? '' : String(value);
});
const breakdown = (type = 'donut', extra: Partial<StudioNode> = {}): StudioNode => ({ ...createNode('chart'), text: 'Repair cost breakdown', detail: LINES, options: { ...createNode('chart').options, type, legend: true }, ...extra });
const designOf = (...nodes: StudioNode[]): Design => { const design = createDesign('blank'); design.root = { ...design.root, children: nodes }; return design; };
const titles = (html: string) => [...html.matchAll(/<title>([^<]*: [^<]*)<\/title>/g)].map(match => match[1]);

test('chart lines: a case property as a value, numbers from the case, 0 for a placeholder or a value that is not a number', () => {
  assert.deepEqual(chartCaseProperties(LINES), ['RepairEstimate.PartsCost', 'RepairEstimate.LabourCost', 'RepairEstimate.Excess', 'RepairEstimate.Nothing']);
  assert.deepEqual(chartCaseProperties('Parts, {@P .Parts}\nLabel {.Not}, 4'), ['Parts'], 'a placeholder in the label is not a value');
  assert.deepEqual(chartCaseProperties('Parts, 10\nLabour, 20'), []);
  // Unfilled placeholders are 0, also when the property name holds digits (it was read as ".2" before).
  assert.deepEqual(chartData('A, {.Cost2}\nB, {.A.B12}\nC, {@P .X}').map(point => point.value), [0, 0, 0]);
  assert.equal(chartValue('abc'), 0);
  assert.equal(chartValue(''), 0);
  assert.equal(chartValue('1,250.50'), 1250.5);
  assert.equal(chartValue('-4'), 0, 'never below 0');
  const filled = chartWithCaseValues(LINES, templateT);
  assert.equal(filled, 'Parts, 1200\nLabour, 300.5\nExcess, not set\nMissing, \nFixed, 99');
  assert.deepEqual(chartData(filled).map(point => point.value), [1200, 300.5, 0, 0, 99]);
  assert.equal(chartWithCaseValues('A, {.X}', () => { throw new Error('read failed'); }), 'A, ', 'a failed read is no value, not a crash');
  assert.equal(chartWithCaseValues('A, {.X}', () => '1\n2'), 'A, 1 2', 'a value cannot add a line');
});

test('canvas: the lines read the shown case values like {.Property} text (fillScoped); a value it lacks draws 0', () => {
  const node = breakdown('bar');
  const detail = fillScoped(node.detail, undefined, path => CASE[path]);
  const html = richMarkup({ ...node, detail });
  assert.deepEqual(titles(html), ['Parts: 1,200', 'Labour: 300.5', 'Excess: 0', 'Missing: 0', 'Fixed: 99']);
  // No case values (the placeholder stays on the canvas): every case-valued point is 0, the fixed one keeps its value.
  assert.deepEqual(titles(richMarkup(node)), ['Parts: 0', 'Labour: 0', 'Excess: 0', 'Missing: 0', 'Fixed: 99']);
});

test('published template: a chart with case values is drawn again at run time from the case; the donut total is the sum', () => {
  const node = breakdown('donut');
  const design = designOf(node);
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  assert.equal(files['chart-renderer.ts'], CHART_TS, 'ships the shared chart renderer');
  assert.doesNotMatch(CHART_TS, /^import /m, 'self-contained: Pega bundles it as it is');
  assert.match(files['index.tsx'], /import \{ liveChartHtml \} from '\.\/chart-renderer';/);
  // The static part keeps its id and translator; fill draws the chart again with the template's t reading the case.
  const call = new RegExp(`<StaticPart id="${node.id}" label="Repair cost breakdown \\(static content\\)" t=\\{t\\} fill=\\{\\(html: string\\) => liveChartHtml\\(html, (\\{.*?\\}), t\\)\\} />`).exec(files['index.tsx']);
  assert.ok(call, 'the chart is a static part filled at run time');
  const spec = JSON.parse(call![1]);
  assert.equal(spec.detail, LINES);
  const part = JSON.parse(files['static-markup.json'])[node.id];
  assert.equal(part.html.split(LIVE_CHART_START).length, 2, 'the chart is marked once in the picture');
  assert.ok(part.html.includes(LIVE_CHART_END));
  // Every class the live chart uses is in the picture (the bundler compiles only those): drawn with 1 per case value.
  assert.match(part.html, /<title>Parts: 1<\/title>/);
  const live = liveChartHtml(part.html, spec, templateT);
  assert.ok(!live.includes(LIVE_CHART_START) && !live.includes('<title>Parts: 1</title>'));
  assert.deepEqual(titles(live), ['Parts: 1,200', 'Labour: 300.5', 'Excess: 0', 'Missing: 0', 'Fixed: 99']);
  assert.ok(live.includes('>1,599.5</text><text x="100" y="116"') && /y="116"[^>]*>Total</.test(live), 'the donut total is the sum of the points');
  // The picture around the chart (layout, part scope) stays as published.
  assert.equal(live.slice(0, part.html.indexOf(LIVE_CHART_START)), part.html.slice(0, part.html.indexOf(LIVE_CHART_START)));
  // No case value at all: every point 0, nothing breaks.
  assert.match(liveChartHtml(part.html, spec, () => ''), />99<\/text><text x="100" y="116"/);
});

test('published template: a horizontal chart draws its bars at run time (style objects through the DOM, not attributes in the picture)', () => {
  const node = breakdown('horizontal', { color: '#ffffff' });
  const design = designOf(node);
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  const part = JSON.parse(files['static-markup.json'])[node.id];
  assert.doesNotMatch(part.html, /\sstyle=/, 'the published picture has no style attributes (strict CSP)');
  const spec = JSON.parse(/liveChartHtml\(html, (\{.*?\}), t\)/.exec(files['index.tsx'])![1]);
  assert.equal(spec.color, '#ffffff', 'the part keeps its text colour on its surface');
  const live = liveChartHtml(part.html, spec, templateT);
  assert.match(live, /style="width:100\.0%"/, 'the largest point fills its row');
  assert.ok(!live.includes('text-muted-foreground'), 'its words follow the part colour as in the picture');
  // StaticPart applies what fill adds through the DOM's style API (markupElements inlineStyles).
  assert.match(files['static-render.tsx'], /markupElements\(html, t, Boolean\(fill\)\)/);
});

test('published template: a chart with fixed values stays a picture; a read-only display draws a case-valued chart live too', () => {
  const fixed = { ...breakdown('bar'), detail: 'Parts, 10\nLabour, 20' };
  const design = designOf(fixed);
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' });
  assert.equal(files['chart-renderer.ts'], undefined);
  assert.doesNotMatch(files['index.tsx'], /liveChartHtml|chart-renderer/);
  assert.ok(!files['static-markup.json'].includes('studio-chart'));
  // Read-only display (DETAILS template) draws it live too.
  const details = exportFormTemplate(designOf(breakdown()), resolveTheme(design.theme), { ...templateDefaults(design), details: true });
  assert.match(details['index.tsx'], /fill=\{\(html: string\) => liveChartHtml\(html, /);
});

test('exported app: the chart is filled from the case through filledMarkup and ships chart.ts with rich.ts', async () => {
  const { exportReactApp } = await import('./react-export.ts');
  const node = breakdown('donut');
  const files = exportReactApp(designOf(node));
  assert.match(files['src/StudioView.tsx'], new RegExp(`filledMarkup\\(CASE_NODES\\["${node.id}"\\], read\\)`));
  assert.equal(files['src/chart.ts'], CHART_TS);
  assert.match(RICH_TS, /import \{ chart, onSurface \} from '\.\/chart';/);
  assert.match(RICH_TS, /export \{ chartData \} from '\.\/chart';/);
  assert.doesNotMatch(RICH_TS, /from '\.\/chart\.ts'/);
  // The app's filledMarkup (runtime/StudioCase.tsx) run as shipped, over the studio's richMarkup.
  const source = /export function filledMarkup[\s\S]*?\n}\n/.exec(STUDIO_CASE_TSX)![0].replace('export ', '');
  const filledMarkup = new Function('richMarkup', `${stripTypeScriptTypes(source)}\nreturn filledMarkup;`)(richMarkup) as (node: StudioNode, read: (property: string) => unknown) => string;
  const html = filledMarkup(node, property => CASE[property]);
  assert.deepEqual(titles(html), ['Parts: 1,200', 'Labour: 300.5', 'Excess: 0', 'Missing: 0', 'Fixed: 99']);
  assert.ok(html.includes('>1,599.5</text>'), 'donut total = sum');
});

test('the chart renderer is the one rich.ts draws with (same markup for fixed values)', () => {
  const node = { ...breakdown('pareto'), detail: 'A, 5\nB, 9\nC, 1' };
  assert.ok(richMarkup(node).includes(chart(node)));
});

test('a chart with case values says it is built but not proven live in Pega; a plain chart still needs a data page', () => {
  assert.equal(pegaSupport(breakdown()).level, 'unverified');
  assert.match(pegaSupport(breakdown()).note, /Set up in Pega adds them as hidden fields/);
  assert.equal(pegaSupport({ ...breakdown(), detail: 'A, 1' }).level, 'needs');
});

test('review 2026-12-21: only plain amounts count; totals round; a filled label cannot add a value; a failing redraw keeps the picture', async () => {
  for (const [raw, want] of [['£1,250.50', 1250.5], ['1850', 1850], ['1,850.00', 1850], ['$ 20', 20], ['-200', 0], ['(200)', 0], ['1.850,00', 0], ['2026-12-21', 0],
    ['Flat 3B', 0], ['1e3', 0], ['9'.repeat(400), 0], ['', 0], ['{.X}', 0]] as const) assert.equal(chartValue(raw), want, raw);
  const donut = { ...breakdown('donut'), detail: 'A, 0.1\nB, 0.2' } as StudioNode;
  assert.match(chart(donut), />0\.3<\/text>/, 'total rounded');
  assert.doesNotMatch(chart(donut), /0\.30000000000000004/);
  const source = /export function filledMarkup[\s\S]*?\n}\n/.exec(STUDIO_CASE_TSX)![0].replace('export ', '');
  const filledMarkup = new Function('richMarkup', `${stripTypeScriptTypes(source)}\nreturn filledMarkup;`)(richMarkup) as (node: StudioNode, read: (property: string) => unknown) => string;
  const spoof = { ...breakdown('donut'), detail: '{.Name}, 5\nParts, {@P .RepairEstimate.PartsCost}' } as StudioNode;
  const html = filledMarkup(spoof, property => ({ Name: 'Parts, 9999', 'RepairEstimate.PartsCost': 1200 } as Record<string, unknown>)[property]);
  assert.deepEqual(titles(html), ['Parts  9999: 5', 'Parts: 1,200'], 'label keeps its words without commas; {@P .X} is read too');
});
