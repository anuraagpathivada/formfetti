import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, designInFlow, flowSummary, journeyStatus, neighbourScreen, nextStep, parseJourney } from './case-journey.ts';
import { addRedesign, addStage, addStep, createFlow, createStage, createStep, dropVersion, parseFlow, stepVersions, updateStep, useVersion, withScreens, flowSteps } from './flow.ts';
import type { CaseFlow } from './flow.ts';

const none = { state: 'none' as const };
function recorded(): CaseFlow {
  let flow = createFlow('Motor Claim', 'ORG-App-Work-Claim');
  const assess = createStage('Assessment');
  flow = addStage(flow, assess);
  flow = addStep(flow, flow.stages[0].id, createStep('Report incident', 'assignment', 'd-report', 'Report', 'Report'));
  flow = addStep(flow, assess.id, createStep('Assess damage', 'assignment', 'd-assess', 'Assess', 'Assess'));
  return flow;
}

test('journey: status lines for an empty, a recorded and a redesigned case type', () => {
  const empty = journeyStatus({ flow: null, connection: none });
  assert.equal(empty.connect.text, 'Not connected in this tab');
  assert.equal(empty.record.text, 'Choose a case type');
  assert.equal(empty.publish.text, 'Record first');

  const flow = recorded();
  const plain = journeyStatus({ flow, connection: { state: 'connected', host: 'example.test', version: '26.1', caseTypes: 4 } });
  assert.equal(plain.connect.text, 'Connected · example.test · Infinity 26.1 · 4 case types');
  assert.equal(plain.connect.state, 'done');
  assert.equal(plain.record.text, '2 screens recorded · 2 stages · 1 step without a screen', 'the Create step has no screen');
  assert.equal(plain.redesign.text, 'No screen redesigned yet · 2 as recorded');
  assert.equal(plain.publish.text, 'Nothing to publish: no screen is redesigned');
  assert.equal(plain.export.text, 'Not downloaded yet · 2 screens');
  assert.equal(plain.pages.text, 'Menu: Daylight · Home: My work · Case page: Case cockpit', 'new case types start with Daylight and the cockpit');
  assert.equal(journeyStatus({ flow: { ...flow, shellLook: undefined, casePage: undefined }, connection: none }).pages.text, 'Menu: Original · Home: My work · Case page: Simple lists');
  assert.equal(nextStep(plain), 'Redesign');

  const step = flowSteps(flow).find(entry => entry.step.name === 'Assess damage')!.step;
  const redesigned = addRedesign(flow, step.id, 'r-1');
  const one = journeyStatus({ flow: redesigned, connection: { state: 'signed-out', host: 'example.test' }, toFix: 1 });
  assert.equal(one.connect.text, 'Not signed in · example.test');
  assert.equal(one.redesign.text, '1 of 2 screens redesigned · 1 to fix');
  assert.equal(one.redesign.state, 'attention');
  assert.equal(one.publish.text, 'Not published · 1 redesigned screen ready');
  assert.equal(nextStep(one), 'Publish to Pega or Export app');

  const recordedOnly = journeyStatus({ flow: { ...redesigned, screens: 'recorded' }, connection: none });
  assert.equal(recordedOnly.redesign.text, '1 redesigned, not in use (using screens as recorded)');

  const published = journeyStatus({ flow: redesigned, connection: none, published: { count: 1, ruleset: 'MyAppUI', version: '01-01-01' }, openRun: true });
  assert.equal(published.publish.text, 'A run is open · 1 of 1 published from this browser · MyAppUI 01-01-01');
  assert.equal(published.publish.state, 'attention');
});

test('journey: export status says when the app changed after the download', () => {
  const flow = recorded();
  const now = 10 * 86400000;
  const fresh = journeyStatus({ flow, connection: none, exported: { at: now - 2 * 86400000, screens: 2 }, changedAt: now - 3 * 86400000, now });
  assert.equal(fresh.export.text, 'Downloaded 2 days ago · 2 screens');
  assert.equal(fresh.export.state, 'done');
  const stale = journeyStatus({ flow, connection: none, exported: { at: now - 3600000, screens: 2 }, changedAt: now, now });
  assert.equal(stale.export.text, 'Changed since the download (1 hour ago)');
  assert.equal(ago(now - 30000, now), 'just now');
  // Exported counts as finished: nothing is left to do, and the summary says so.
  assert.equal(nextStep(fresh), 'Redesign');
  const done = journeyStatus({ flow: addRedesign(flow, flowSteps(flow)[1].step.id, 'r'), connection: none, exported: { at: now, screens: 2 }, changedAt: 0, now });
  assert.equal(nextStep(done), '');
  assert.match(flowSummary(flow, fresh), /^2 screens · 0 redesigned · exported 2 days ago · next: Redesign$/);
  assert.equal(flowSummary(createFlow('Empty'), journeyStatus({ flow: createFlow('Empty'), connection: none })), 'Not recorded yet');
});

test('journey: the remembered place survives bad data', () => {
  assert.deepEqual(parseJourney(null), { v: 1, place: 'design', flowId: '', step: 'record' });
  assert.deepEqual(parseJourney({ place: 'case', flowId: 'f1', step: 'publish', exported: { f1: { at: 5, screens: 2 }, bad: { at: 'x' } } }), { v: 1, place: 'case', flowId: 'f1', step: 'publish', exported: { f1: { at: 5, screens: 2 } } });
  assert.equal(parseJourney({ place: 'elsewhere', step: 'nope' }).place, 'design');
  assert.equal(parseJourney({ step: 'nope' }).step, 'record');
});

test('journey: where a design sits, versions included, and the screen before and after', () => {
  let flow = recorded();
  const [first, second] = flowSteps(flow).filter(entry => entry.step.designId).map(entry => entry.step);
  flow = addRedesign(flow, second.id, 'v1');
  flow = addRedesign(flow, second.id, 'v2');
  const other = { ...createFlow('Other'), id: 'other' };
  const place = designInFlow([other, flow], 'v1')!;
  assert.equal(place.role, 'redesign');
  assert.equal(place.step, 'Assess damage');
  assert.equal(place.index, 2);
  assert.equal(place.total, 2);
  assert.equal(designInFlow([flow], 'd-report')!.role, 'recorded');
  assert.equal(neighbourScreen(place, -1), first.designId);
  assert.equal(neighbourScreen(place, 1), '');
  assert.equal(designInFlow([{ ...flow, pages: { home: 'h1' } }], 'h1')!.role, 'home');
  assert.equal(designInFlow([flow], 'nowhere'), null);
  // A design used by two case types: the remembered one wins.
  const copy = { ...flow, id: 'copy' };
  assert.equal(designInFlow([flow, copy], 'v2', 'copy')!.flow.id, 'copy');
});

test('versions: a new redesign keeps the earlier one, one is in use, only it is used', () => {
  let flow = recorded();
  const step = flowSteps(flow)[1].step;
  flow = addRedesign(flow, step.id, 'a');
  assert.equal(flowSteps(flow)[1].step.versions, undefined, 'one redesign needs no version list');
  flow = addRedesign(flow, step.id, 'b');
  let now = flowSteps(flow)[1].step;
  assert.deepEqual(stepVersions(now), ['a', 'b']);
  assert.equal(now.redesignId, 'b');
  flow = useVersion(flow, step.id, 'a');
  now = flowSteps(flow)[1].step;
  assert.equal(now.redesignId, 'a');
  assert.deepEqual(stepVersions(now), ['a', 'b'], 'the order (version numbers) does not change');
  // Only the version in use reaches preview, publish and export.
  assert.equal(flowSteps(withScreens(flow))[1].step.designId, 'a');
  assert.equal(useVersion(flow, step.id, 'stranger'), flow, 'a design that is not a version is refused');
  assert.equal(dropVersion(flow, step.id, 'a'), flow, 'the version in use cannot be dropped');
  flow = dropVersion(flow, step.id, 'b');
  assert.equal(flowSteps(flow)[1].step.versions, undefined);
  assert.equal(flowSteps(flow)[1].step.redesignId, 'a');
  // Stored flows: a bad list is cleaned; the one in use is always a version; the recording never is.
  const stored = JSON.parse(JSON.stringify(updateStep(flow, step.id, { redesignId: 'x', versions: ['y', 'y', 7 as unknown as string, step.designId] })));
  assert.deepEqual(parseFlow(stored).stages.flatMap(stage => stage.steps).find(item => item.id === step.id)!.versions, ['x', 'y']);
});

test('versions: the guard never loses one (review fb890da SAFETY 2)', async () => {
  const { MAX_VERSIONS, useRecorded } = await import('./flow.ts');
  let flow = recorded();
  const step = flowSteps(flow)[1].step;
  flow = addRedesign(flow, step.id, 'only');
  // Back to the recorded screen: the one version stays listed, also after a save and a load.
  flow = useRecorded(flow, step.id);
  const back = flowSteps(parseFlow(JSON.parse(JSON.stringify(flow))))[1].step;
  assert.equal(back.redesignId, undefined);
  assert.deepEqual(back.versions, ['only'], 'a lone unused version is still linked, so still held from Pega');
  // A recorded screen is never made a version of its own step.
  assert.equal(addRedesign(flow, step.id, step.designId), flow);
  // At the limit a new version is refused, never an older one dropped.
  for (let index = 0; index < MAX_VERSIONS + 3; index++) flow = addRedesign(flow, step.id, `v${index}`);
  const full = flowSteps(flow)[1].step;
  assert.equal(stepVersions(full).length, MAX_VERSIONS);
  assert.ok(stepVersions(full).includes('only'), 'the oldest version is kept');
  assert.equal(full.redesignId, `v${MAX_VERSIONS - 2}`, 'the last one that fitted is in use');
});

test('journey: Publish counts only what the run would take', () => {
  let flow = recorded();
  for (const { step } of flowSteps(flow)) if (step.designId) flow = addRedesign(flow, step.id, `r-${step.id}`);
  const held = journeyStatus({ flow, connection: none, ready: 1, held: 1 });
  assert.equal(held.publish.text, 'Not published · 1 redesigned screen ready · 1 held back');
  assert.equal(held.publish.state, 'attention');
  assert.equal(journeyStatus({ flow, connection: none, ready: 0, held: 2 }).publish.text, 'Nothing ready to publish · 2 held back');
  assert.equal(journeyStatus({ flow, connection: none, ready: 2, published: { count: 2 } }).publish.state, 'done');
  assert.equal(journeyStatus({ flow: { ...flow, screens: 'recorded' }, connection: none }).publish.text, 'Nothing to publish: the case type uses screens as recorded');
});

test('journey: a screen changed after its publish is not counted as published', async () => {
  const { publishedRedesigns, redesignTemplateOptions } = await import('./case-redesign.ts');
  const { templateKey } = await import('./studio.ts');
  let flow = recorded();
  const step = flowSteps(flow)[1].step;
  flow = addRedesign(flow, step.id, 'r');
  const inUse = flowSteps(flow)[1].step;
  const records = { [templateKey(redesignTemplateOptions(flow, inUse, 'theme'))]: { designId: 'r', at: 100 } };
  assert.equal(publishedRedesigns(flow, records, () => 50).length, 1);
  assert.equal(publishedRedesigns(flow, records, () => 150).length, 0, 'edited after the publish');
  assert.equal(publishedRedesigns(flow, records, () => 50, 'design').length, 1, 'the look is not part of the template key: the same component counts');
  assert.equal(publishedRedesigns({ ...flow, screens: 'recorded' }, records).length, 0);
});

test('app pages: a page design says which page it is for; App pages lists it only there', async () => {
  const { appPageKinds } = await import('./publish-kinds.ts');
  const { createDesign, parseDesign } = await import('./studio.ts');
  const home = { ...createDesign(), usedFor: 'page' as const, appPage: 'home' as const };
  const any = { ...createDesign(), usedFor: 'page' as const };
  assert.equal(parseDesign(JSON.parse(JSON.stringify(home))).appPage, 'home');
  assert.equal(parseDesign(JSON.parse(JSON.stringify({ ...any, appPage: 'elsewhere' }))).appPage, undefined, 'an unknown page is dropped');
  const kinds = appPageKinds([{ id: 'h', design: home }, { id: 'a', design: any }], []);
  assert.equal(kinds.get('h'), 'home');
  assert.equal(kinds.get('a'), 'page', 'no choice: offered for both pages');
});

test('property suggestions: this case type first, then its recorded screens, then the rest; typing still filters', async () => {
  const { filterSuggestions, groupSuggestions } = await import('./pega-catalog.ts');
  const items = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(value => ({ value, hint: '' }));
  const groups = [{ ids: new Set(['Gamma']) }, { ids: new Set(['Delta']) }];
  assert.deepEqual(groupSuggestions(items, groups).map(entry => `${entry.group}:${entry.item.value}`), ['0:Gamma', '1:Delta', '2:Alpha', '2:Beta']);
  const typed = groupSuggestions(filterSuggestions(groupSuggestions(items, groups).map(entry => entry.item), 'a'), groups).map(entry => entry.item.value);
  assert.deepEqual(typed, ['Gamma', 'Delta', 'Alpha', 'Beta'].filter(value => value.toLowerCase().includes('a')));
});

test('App pages line names a designed shell and its look in plain words', () => {
  const flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const connection = { state: 'none' as const };
  const line = (patch: Partial<CaseFlow>) => journeyStatus({ flow: { ...flow, ...patch }, connection }).pages.text;
  assert.equal(line({ pages: { shell: 's' }, shellDesignLook: 'daylight', casePage: { layout: 'cockpit' } as CaseFlow['casePage'] }).split(' · ')[0], 'Menu: your design, Daylight');
  assert.equal(line({ pages: { shell: 's' } }).split(' · ')[0], 'Menu: your design');
  assert.equal(line({ pages: { home: 'h' } }).split(' · ')[1], 'Home: your design');
});

test('menuLookName: a designed shell names its look, a ready-made shell its own (Export says what step 4 says)', async () => {
  const { menuLookName } = await import('./case-journey.ts');
  const { createFlow } = await import('./flow.ts');
  const flow = createFlow('Claim', 'ORG-App-Work-Claim');
  assert.equal(menuLookName(flow), 'Daylight', 'a new case type starts on Daylight (createFlow)');
  assert.equal(menuLookName({ ...flow, shellLook: undefined } as never), 'Original');
  assert.equal(menuLookName({ ...flow, pages: { shell: 's' }, shellDesignLook: 'daylight' } as never), 'Daylight');
  assert.equal(menuLookName({ ...flow, pages: { shell: 's' } } as never), '', 'a shell with its own colours needs no word');
});

test('journey: a part-published case type says how many, never also "not published" (Projects home 2026-12-24)', () => {
  let flow = recorded();
  const [first, second] = flowSteps(flow);
  flow = addRedesign(addRedesign(flow, first.step.id, 'r1'), second.step.id, 'r2');
  const part = journeyStatus({ flow, connection: none, published: { count: 1, ruleset: 'MyAppUI', version: '01-01-01' } });
  const summary = flowSummary(flow, part);
  assert.match(summary, /· 1 of 2 published$/);
  assert.doesNotMatch(summary, /not published/);
  const all = journeyStatus({ flow, connection: none, published: { count: 2, ruleset: 'MyAppUI', version: '01-01-01' } });
  assert.match(flowSummary(flow, all), /· 2 redesigned · published$/);
  const run = journeyStatus({ flow, connection: none, published: { count: 2, ruleset: 'MyAppUI', version: '01-01-01' }, openRun: true });
  assert.match(flowSummary(flow, run), /· published/, 'an open put-back run still counts what was published');
  const none0 = journeyStatus({ flow, connection: none });
  assert.match(flowSummary(flow, none0), /not published or exported yet$/);
  const held = journeyStatus({ flow, connection: none, published: { count: 2, ruleset: 'MyAppUI', version: '01-01-01' }, held: 1 });
  assert.match(flowSummary(flow, held), /· published · 1 held back/, 'a held redesign is not in Pega: say so');
  const over = journeyStatus({ flow, connection: none, published: { count: 3, ruleset: 'MyAppUI', version: '01-01-01' } });
  assert.doesNotMatch(flowSummary(flow, over), /3 of 2/, 'more published than ready is still "published"');
});
