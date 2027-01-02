import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate } from './studio.ts';
import { boundDisplayKinds, emptyListOf, isBoundDisplay, isListEmpty, isStageProgress, toneMap } from './pega-bound-display.ts';
import { defaultSource } from './data-source.ts';
import { pegaSupport } from './pega-support.ts';
import { exportReactApp } from './react-export.ts';

const design = () => {
  const value = createDesign('blank');
  value.root.children = [...boundDisplayKinds].map(kind => ({ ...createNode(kind), text: `${kind} label`, property: kind === 'image' ? 'PhotoURL' : 'Servings' }));
  return value;
};

test('display parts bound to a case property are live in Pega: each gets its property and label as template settings', () => {
  const files = exportFormTemplate(design(), {}, { organization: 'Qa', library: 'Forms', name: 'Bound', label: 'Bound', columns: 1 });
  const config = JSON.parse(files['config.json']);
  const settings = JSON.stringify(config.defaultConfig);
  assert.equal((settings.match(/"@P \.Servings"/g) ?? []).length, boundDisplayKinds.size - 1);
  assert.match(settings, /"@P \.PhotoURL"/);
  const sources = Object.entries(files).filter(([name]) => /^EmbeddedBound.*\.tsx$/.test(name)).map(([, text]) => text);
  assert.equal(sources.length, boundDisplayKinds.size);
  assert.ok(sources.some(text => /<Progress variant='ring'/.test(text)));
  assert.ok(sources.some(text => /<Status variant=\{TONES\[shown\] \?\? guess\(shown\)\}/.test(text)));
  assert.ok(sources.every(text => !/style=\{\{/.test(text)), 'no inline styles (strict CSP)');
  assert.ok(sources.some(text => text.includes("/^https:\\/\\/[^\\s\"'<>]+$/i")), 'images only from https');
  assert.match(files['index.tsx'], /<EmbeddedBound\w+ value=\{props\.bound\w+Value\} label=\{props\.bound\w+Label\}/);
  for (const node of design().root.children) assert.equal(pegaSupport(node).level, 'live');
  // Unbound, a metric stays a picture with its sample (works, not live).
  assert.notEqual(pegaSupport(createNode('metric')).level, 'live');
});

test('badge tones come from the design, and the exported app shows the case value', () => {
  assert.deepEqual(toneMap({ options: { tones: 'Approved=success\nRejected=urgent\nOdd=purple' } }), { Approved: 'success', Rejected: 'urgent' });
  const app = exportReactApp(design());
  const view = Object.entries(app).find(([name]) => /StudioView\.tsx$/.test(name))?.[1] ?? '';
  assert.match(view, /<progress max=\{100\} value=\{Math\.max\(0, Math\.min\(100, Number\(read\("Servings"\)\) \|\| 0\)\)\}/);
  assert.match(view, /<img src=\{String\(read\("PhotoURL"\)\)\}/);
});

const options = { organization: 'Qa', library: 'Forms', name: 'Bound', label: 'Bound', columns: 1 } as const;
const one = (...nodes: ReturnType<typeof createNode>[]) => { const value = createDesign('blank'); value.root.children = nodes; return value; };
const sourceOf = (files: Record<string, string>, pattern: RegExp) => Object.entries(files).filter(([name]) => pattern.test(name)).map(([, text]) => text).join('\n');

test('hero, video, avatar photo and alert tone bind case properties in the published template', () => {
  const hero = { ...createNode('hero'), text: 'Hello {.FirstName}', property: 'BannerURL', options: { ...createNode('hero').options, target: 'case:{.OtherID}' } };
  const video = { ...createNode('video'), property: 'TutorialURL' };
  const avatar = { ...createNode('avatar'), property: 'OwnerName', options: { ...createNode('avatar').options, photoProperty: 'OwnerPhoto' } };
  const photoOnly = { ...createNode('avatar'), options: { ...createNode('avatar').options, photoProperty: 'Photo' } };
  const alert = { ...createNode('alert'), tone: 'amber' as const, property: 'Decision', options: { ...createNode('alert').options, tones: 'Approved=success, Rejected=urgent, Waiting=pending' } };
  assert.equal(isBoundDisplay(photoOnly), true, 'a photo alone binds an avatar');
  const files = exportFormTemplate(one(hero, video, avatar, photoOnly, alert), {}, options);
  const settings = JSON.stringify(JSON.parse(files['config.json']).defaultConfig);
  for (const bound of ['BannerURL', 'TutorialURL', 'OwnerName', 'OwnerPhoto', 'Photo', 'Decision']) assert.match(settings, new RegExp(`"@P \\.${bound}"`));
  const sources = sourceOf(files, /^EmbeddedBound.*\.tsx$/);
  assert.match(sources, /<Avatar name=\{shown \|\| label\} imageSrc=\{imageSrc\}/);
  assert.match(sources, /<video className='studio-bound-video' src=\{shown\}/);
  assert.match(sources, /<Banner variant=\{variantOf\(text\(value\)\.trim\(\)\)\}/);
  assert.match(sources, /const TONES: Record<string, Variant> = \{"Approved":"success","Rejected":"urgent","Waiting":"info"\}/);
  assert.match(sources, /const DESIGNED: Variant = "warning"/);
  assert.match(sources, /const HEADING = "Hello \{\.FirstName\}"/, 'the hero keeps its {.Property} words, filled at run time');
  assert.ok(!/style=\{\{|srcDoc|dangerouslySetInnerHTML|<iframe/.test(sources), 'strict CSP: no inline styles, raw HTML or frames');
  const index = files['index.tsx'];
  // Hero and alert read their words through Pega (getPConnect); the bound hero keeps its "When clicked".
  assert.match(index, /<StudioClick target="case:\{\.OtherID\}"[^>]*><section className='studio-native-gauge[^']*'><EmbeddedBound\w+ getPConnect=\{getPConnect\} value=/);
  assert.match(index, /<EmbeddedBound\w+ value=\{props\.bound\w+Value\} label=\{props\.bound\w+Label\} photo=\{props\.bound\w+Photo\}/);
  for (const node of [hero, video, avatar, photoOnly, alert]) assert.equal(pegaSupport(node).level, 'live');
});

test('a bound metric keeps its "When clicked" in the published template (live 2026-11-28: it was lost)', () => {
  const metric = { ...createNode('metric'), text: 'Servings', detail: 'Servings', property: 'Servings', options: { ...createNode('metric').options, target: 'action:pyUpdateCaseDetails' } };
  const plain = { ...createNode('metric'), text: 'Rating', detail: 'Rating', property: 'RecipeRating', options: { ...createNode('metric').options, target: '' } };
  const design = { ...createDesign('blank'), root: { ...createDesign('blank').root, children: [metric, plain] } };
  const index = exportFormTemplate(design, {}, { organization: 'T', library: 'B', name: 'Metric', label: 'Metric', columns: 1, mode: 'editable' })['index.tsx'];
  assert.match(index, /<StudioClick target="action:pyUpdateCaseDetails"[^>]*><section className='studio-native-gauge[^']*'><EmbeddedBound\w+ value=/);
  assert.equal((index.match(/<StudioClick /g) ?? []).length, 1, 'a bound metric without a target is not wrapped');
});

test('a progress bar with "Stage progress of the case" is drawn by the case-live runtime from the open case', () => {
  const bar = { ...createNode('progress'), text: 'Case progress', property: 'Ignored', options: { ...createNode('progress').options, stageProgress: true } };
  const ring = { ...createNode('progressring'), options: { ...createNode('progressring').options, stageProgress: true } };
  assert.equal(isStageProgress(bar), true);
  assert.equal(isBoundDisplay(bar), false, 'stage progress wins over a property');
  const files = exportFormTemplate(one(bar, ring), {}, options);
  assert.match(files['index.tsx'], /<CaseLive spec=\{\{"kind":"progress","text":"Case progress"/);
  assert.match(files['index.tsx'], /<CaseLive spec=\{\{"kind":"progressring"/);
  assert.match(files['StudioCaseLive.tsx'], /progress: StageProgressView, progressring: StageProgressView/);
  assert.ok(!sourceOf(files, /^EmbeddedBound/).length, 'no bound display for stage progress');
  assert.equal(pegaSupport(bar).level, 'live');
  // The exported app reads the same stages (StudioCase liveNode), the design's sample until it has them.
  const view = Object.entries(exportReactApp(one(bar))).find(([name]) => /StudioView\.tsx$/.test(name))?.[1] ?? '';
  assert.match(view, /<CaseWidget node=\{CASE_NODES\["[^"]+"\]\} live=\{liveCase\}>/);
});

test('an empty state follows a data page in Pega, and a page list or a data page in the exported app', () => {
  const list = { ...createNode('empty'), options: { ...createNode('empty').options, emptyWhen: '.Orders' } };
  const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_OrderList', parameters: '{"Customer":"@P .CustomerID"}' } };
  const followsTable = { ...createNode('empty'), options: { ...createNode('empty').options, emptyWhen: 'D_OrderList' } };
  const unknown = { ...createNode('empty'), options: { ...createNode('empty').options, emptyWhen: 'D_Nowhere' } };
  const value = one(list, table, followsTable, unknown);
  assert.equal(emptyListOf(list), '.Orders');
  assert.equal(isListEmpty(value, followsTable), true);
  assert.equal(isListEmpty(value, unknown), false, 'a data page no list of the design shows is ignored');
  const files = exportFormTemplate(value, {}, options);
  const settings = JSON.stringify(JSON.parse(files['config.json']).defaultConfig);
  // A page list is not a template setting in Pega (the step failed to load, live 2026-11-28): drawn as designed there.
  assert.doesNotMatch(settings, /"@P \.Orders"/);
  assert.match(settings, /"D_OrderList"/);
  const index = files['index.tsx'];
  assert.equal((index.match(/<EmbeddedEmpty\w+ getPConnect=\{getPConnect\}/g) ?? []).length, 1);
  assert.doesNotMatch(index, /list=\{props\.empty\w+List\}/);
  assert.equal(pegaSupport(list).level, 'needs');
  assert.equal(pegaSupport(followsTable).level, 'live');
  const wrappers = sourceOf(files, /^EmbeddedEmpty.*\.tsx$/);
  assert.match(wrappers, /PCore\.getDataPageUtils\(\)\.getDataAsync\(name, context, resolved\.params\)/);
  assert.ok(files['StudioData.tsx'], 'the data page wrapper ships the shared data runtime');
  // Exported app: the page list through read(), the data page through ListEmpty (BoundData's DX call).
  const view = Object.entries(exportReactApp(value)).find(([name]) => /StudioView\.tsx$/.test(name))?.[1] ?? '';
  assert.match(view, /const rows = read\("Orders"\); return Array\.isArray\(rows\) && rows\.length > 0;/);
  assert.match(view, /<ListEmpty dataPage=\{"D_OrderList"\}/);
  assert.match(view, /function ListEmpty\(/);
});

test('the exported app shows bound videos, banners, photos, alert tones and a map\'s location from the case', () => {
  const view = Object.entries(exportReactApp(one(
    { ...createNode('video'), property: 'TutorialURL' },
    { ...createNode('hero'), property: 'BannerURL' },
    { ...createNode('avatar'), property: 'OwnerName', options: { ...createNode('avatar').options, photoProperty: 'OwnerPhoto' } },
    { ...createNode('alert'), property: 'Decision', options: { ...createNode('alert').options, tones: 'Approved=success' } },
    { ...createNode('map'), property: 'Address', options: { ...createNode('map').options, live: true } },
  ))).find(([name]) => /StudioView\.tsx$/.test(name))?.[1] ?? '';
  assert.match(view, /const httpsOf = /);
  assert.match(view, /const url = httpsOf\(read\("TutorialURL"\)\)/);
  assert.match(view, /\{httpsOf\(read\("BannerURL"\)\) && <img src=\{httpsOf\(read\("BannerURL"\)\)\}/);
  assert.match(view, /const photo = httpsOf\(read\("OwnerPhoto"\)\)/);
  assert.match(view, /ALERT_TONES\[alertTone\(read\("Decision"\), \{"Approved":"success"\}, "info"\)\]/);
  assert.match(view, /const place = placeOf\(read\("Address"\), 13\)/);
  assert.match(view, /<iframe title=\{"[^"]+"\} src=\{place\.embed\}/);
});
