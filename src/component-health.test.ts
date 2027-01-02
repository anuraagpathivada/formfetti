import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_CHANNEL_TEXT, buildFor, currentBuild, movesText, parseBuild, patchOfConnection, readUsage, removalSteps, searchTermsFor, updateCheck, updateDetail, updateLabel, usageAcross, usageChannel, usageLabel, usageOf, viewKeysOf, viewLine, viewRuleOf, whereLine } from './component-health.ts';
import { parsePublishRecord } from './publish-kinds.ts';
// @ts-expect-error plain JavaScript module
import { pegaPatches } from '../scripts/publish-packages.mjs';

// Shapes copied from Pega's authoring tool on 26.1.1 (2026-12-07, read-only): a fullText search for the prefix, and
// get-rule detail 'full' of a step view whose template is a studio component, a case summary with a studio field, and a
// landing page with a studio widget (answers shortened to the fields the usage map reads).
const SEARCH = `source: api
searchText: Studio_
appliedFilters[2]{field,value}:
  fullText,"true"
  ruleType,Rule-UI-View
ignoredFilters[0]:
pageNumber: 1
pageSize: 50
returnedCount: 3
totalCount: 3
hasMore: false
nextPageNumber: null
results[3]{item,insName,category,categoryActionKeys,insKey,section,ranking}:
  RecipeOrganizationPage,MYORG-DIYRECIPE-UIPAGES!RECIPEORGANIZATIONPAGE,Landing Page,Rule-UI-View-LandingPage,RULE-UI-VIEW-LANDINGPAGE MYORG-DIYRECIPE-UIPAGES RECIPEORGANIZATIONPAGE #20261113T101400.899 GMT,Rules,2
  pyCaseSummary,MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION!PYCASESUMMARY,View,Rule-UI-View,RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION PYCASESUMMARY #20261113T101813.289 GMT,Rules,2
  UpdatePreferences,MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION!UPDATEPREFERENCES,View,Rule-UI-View,RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION UPDATEPREFERENCES #20261113T101856.620 GMT,Rules,2

[api: 1842 ms | processing: 1 ms]`;
// Copied from the same tool on 26.1.2 (2026-12-29): the component rules of a prefix.
const COMPONENTS = `source: api
hasMore: false
results[1]{item,insName,category,categoryActionKeys,insKey,section,ranking}:
  Studio_Forms_QACommunityLive1228,STUDIO_FORMS_QACOMMUNITYLIVE1228,Component,Rule-UI-Component,RULE-UI-COMPONENT STUDIO_FORMS_QACOMMUNITYLIVE1228 #20261228T193653.460 GMT,Rules,2
`;
const view = (fields: Record<string, string>) => Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n');
const UPDATE_PREFERENCES = view({
  pxDependencies: JSON.stringify(JSON.stringify({ components: ['Studio_Forms_UpdatePreferencesRedesigned', 'Region', 'TextInput'] })),
  pxObjClass: 'Rule-UI-View', pyClassName: 'MyOrg-DIYRecipe-Work-RecipeOrganization', pyRuleName: 'UpdatePreferences',
  pyRuleSet: 'DIYRecipe_Branch_BP-1', pyRuleSetVersion: '"01-01-01"', pyTemplateName: 'Studio_Forms_UpdatePreferencesRedesigned',
});
const CASE_SUMMARY = view({
  pxDependencies: JSON.stringify(JSON.stringify({ components: ['Studio_Fields_UpdatePreferencesRedesignedMealCategory', 'ObjectReference', 'Region', 'CaseSummary'] })),
  pxObjClass: 'Rule-UI-View', pyClassName: 'MyOrg-DIYRecipe-Work-RecipeOrganization', pyRuleName: 'pyCaseSummary',
  pyRuleSet: 'DIYRecipe_Branch_BP-1', pyRuleSetVersion: '"01-01-01"', pyTemplateName: 'CaseSummary',
});
const LANDING = view({
  pxDependencies: JSON.stringify(JSON.stringify({ components: ['Studio_Widgets_MyWorkWidget', 'Insight', 'Region', 'DefaultPage'] })),
  pxObjClass: 'Rule-UI-View-LandingPage', pyClassName: 'MyOrg-DIYRecipe-UIPages', pyRuleName: 'RecipeOrganizationPage',
  pyRuleSet: 'DIYRecipe', pyRuleSetVersion: '"01-01-01"', pyTemplateName: 'DefaultPage',
});

test('usage: the views a search lists, and what each view uses by Pega’s own dependency list', () => {
  assert.deepEqual(viewKeysOf(SEARCH), [
    'RULE-UI-VIEW-LANDINGPAGE MYORG-DIYRECIPE-UIPAGES RECIPEORGANIZATIONPAGE #20261113T101400.899 GMT',
    'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION PYCASESUMMARY #20261113T101813.289 GMT',
    'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION UPDATEPREFERENCES #20261113T101856.620 GMT',
  ]);
  assert.deepEqual(viewKeysOf('outcome: EMPTY\nresults[0]:\n'), []);
  const rule = viewRuleOf(UPDATE_PREFERENCES)!;
  assert.equal(rule.view, 'UpdatePreferences');
  assert.equal(rule.ruleSetVersion, '01-01-01');
  assert.equal(rule.template, 'Studio_Forms_UpdatePreferencesRedesigned');
  assert.equal(viewRuleOf('pxObjClass: Rule-UI-Component\npyRuleName: X'), null);
  // A broken dependency list counts as no use (never a guess).
  assert.deepEqual(viewRuleOf(view({ pxObjClass: 'Rule-UI-View', pyRuleName: 'V', pxDependencies: '"{oops"' }))!.components, []);

  const keys = ['Studio_Forms_UpdatePreferencesRedesigned', 'Studio_Fields_UpdatePreferencesRedesignedMealCategory', 'Studio_Widgets_MyWorkWidget', 'Studio_Forms_QAB131206', 'Studio_Forms_QAAll2'];
  const extra = viewRuleOf(view({ pxObjClass: 'Rule-UI-View', pyRuleName: 'Other', pyClassName: 'C', pyRuleSet: 'R', pyRuleSetVersion: '"01-01-01"', pxDependencies: JSON.stringify(JSON.stringify({ components: ['Studio_Forms_QAAll2Tablee631a6492329157b'] })) }))!;
  const usage = usageOf(keys, [rule, viewRuleOf(CASE_SUMMARY)!, viewRuleOf(LANDING)!, extra]);
  assert.deepEqual(usage.Studio_Forms_UpdatePreferencesRedesigned.map(use => [use.view, use.as, use.branch]), [['UpdatePreferences', 'template', 'BP-1']]);
  assert.deepEqual(usage.Studio_Fields_UpdatePreferencesRedesignedMealCategory.map(use => [use.view, use.as]), [['pyCaseSummary', 'part']]);
  assert.deepEqual(usage.Studio_Widgets_MyWorkWidget.map(use => [use.view, use.branch, use.ruleType]), [['RecipeOrganizationPage', '', 'Rule-UI-View-LandingPage']]);
  assert.deepEqual(usage.Studio_Forms_QAB131206, []);
  // A longer name that starts with the key is another component, not a use.
  assert.deepEqual(usage.Studio_Forms_QAAll2, []);
  assert.equal(viewLine(usage.Studio_Forms_UpdatePreferencesRedesigned[0]), 'UpdatePreferences (template of the view) · MyOrg-DIYRecipe-Work-RecipeOrganization');
  assert.equal(viewLine(usage.Studio_Widgets_MyWorkWidget[0]), 'RecipeOrganizationPage (landing page) · MyOrg-DIYRecipe-UIPages');
  assert.equal(whereLine(usage.Studio_Forms_UpdatePreferencesRedesigned[0]), 'branch BP-1, ruleset DIYRecipe_Branch_BP-1 01-01-01');
  assert.equal(whereLine(usage.Studio_Widgets_MyWorkWidget[0]), 'ruleset DIYRecipe 01-01-01');
  assert.deepEqual(searchTermsFor(['Studio_Forms_A', 'Studio_Fields_B', 'Acme_Forms_C', 'Plain']), ['Acme_', 'Plain', 'Studio_']);
});

test('usage: read through the authoring tool with reads only, one search per prefix and pages followed', async () => {
  const calls: [string, Record<string, unknown>][] = [];
  const page2 = SEARCH.replace('hasMore: false', 'hasMore: false').replace(/results\[3\][\s\S]*?\n\n/, 'results[0]:\n\n');
  const answers: Record<string, string> = {
    'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION UPDATEPREFERENCES #20261113T101856.620 GMT': UPDATE_PREFERENCES,
    'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION PYCASESUMMARY #20261113T101813.289 GMT': CASE_SUMMARY,
    'RULE-UI-VIEW-LANDINGPAGE MYORG-DIYRECIPE-UIPAGES RECIPEORGANIZATIONPAGE #20261113T101400.899 GMT': LANDING,
  };
  const call = async (name: string, args: Record<string, unknown>) => {
    calls.push([name, args]);
    if (name === 'search' && args.ruleType === 'Rule-UI-Component') return COMPONENTS;
    if (name === 'search') return args.pageNumber === '1' ? SEARCH.replace('hasMore: false', 'hasMore: true') : page2;
    return answers[args.key as string] ?? '';
  };
  const result = await readUsage(call, ['Studio_Forms_UpdatePreferencesRedesigned', 'Studio_Forms_QAB131206'], { now: () => 5 });
  assert.ok(calls.every(([name]) => name === 'search' || name === 'get-rule'), 'reads only');
  assert.deepEqual(result.absent, ['Studio_Forms_QAB131206'], 'Pega has no rule for it here; a used one is never absent');
  assert.deepEqual(calls.filter(([name, args]) => name === 'search' && args.ruleType === 'Rule-UI-View').map(([, args]) => [args.searchText, args.fullText, args.ruleType, args.pageNumber]), [['Studio_', 'true', 'Rule-UI-View', '1'], ['Studio_', 'true', 'Rule-UI-View', '2']]);
  assert.ok(calls.filter(([name]) => name === 'get-rule').every(([, args]) => args.detail === 'full'));
  assert.equal(result.views, 3);
  assert.equal(result.truncated, false);
  assert.equal(result.at, 5);
  assert.equal(usageLabel(result.usage.Studio_Forms_UpdatePreferencesRedesigned), 'Used in 1 view');
  assert.equal(usageLabel(result.usage.Studio_Forms_QAB131206), 'Not used in any view');
  assert.equal(usageLabel([], 'Motor Claims'), 'Not used in Motor Claims');
  assert.equal(usageLabel(undefined), null);
  const broken = await readUsage(async (name, args) => name === 'search' ? SEARCH : (args.key as string).includes('PYCASESUMMARY') ? '' : answers[args.key as string] ?? '', ['Studio_Forms_X'], { now: () => 5 });
  assert.equal((await readUsage(async name => name === 'search' ? 'something else' : '', ['Studio_Forms_X'])).absent, undefined, 'an answer without a result list says nothing is missing');
  assert.equal(broken.truncated, true, 'a view that could not be read makes the reading partial');
  await assert.rejects(readUsage(async () => { throw new Error('Pega is asleep'); }, ['Studio_Forms_X']), /asleep/);
});

test('upgrade check: a stamp of the packages, compared with today’s for the same patch', () => {
  const now = buildFor('26.1.1')!;
  assert.equal(now.packages['@pega/cosmos-react-core'], pegaPatches[26]['26.1.1']);
  assert.equal(now.packages.react, '18.3.1');
  assert.equal(buildFor('24.2.4'), null);
  assert.deepEqual(updateCheck(now), { state: 'current', patch: '26.1.1' });
  // Pega moved the 26.1.1 tag from 9.25.1-29 to 9.25.1-30 on 2026-12-07: a component built before needs an update.
  const before = { patch: '26.1.1', packages: Object.fromEntries(Object.entries(now.packages).map(([name, version]) => [name, name.startsWith('@pega/cosmos-react-') ? '9.25.1-29' : version])) };
  const moved = updateCheck(before, patch => patch === '26.1.1' ? { patch, packages: { ...before.packages, ...Object.fromEntries(Object.keys(before.packages).filter(name => name.startsWith('@pega/cosmos-react-')).map(name => [name, '9.25.1-30'])) } } : null);
  assert.equal(moved.state, 'update');
  assert.equal(updateLabel(moved), 'Update needed');
  assert.deepEqual(movesText(moved.state === 'update' ? moved.moves : []), ['Cosmos 9.25.1-29 → 9.25.1-30']);
  assert.match(updateDetail(moved), /Infinity 26\.1\.1 .*Cosmos 9\.25\.1-29 → 9\.25\.1-30.*Republish/);
  assert.deepEqual(updateCheck({ patch: '24.2.4', packages: { react: '18.3.1' } }), { state: 'retired', patch: '24.2.4' });
  assert.equal(updateLabel(updateCheck(undefined)), 'Unknown — republish to record it');
  assert.equal(updateLabel(updateCheck(now)), 'Up to date');
  assert.deepEqual(movesText([{ name: 'react', from: '18.3.1', to: '18.3.2' }, { name: 'left-pad', from: 'none', to: '1.0.0' }]), ['React 18.3.1 → 18.3.2', 'left-pad none → 1.0.0']);
});

test('upgrade check: the stamp follows the connection’s patch and survives the publish record', () => {
  assert.equal(patchOfConnection({ pegaVersion: '26.1', pegaPatch: '26.1.0' }), '26.1.0');
  assert.equal(patchOfConnection({ pegaVersion: '26.1', pegaPatch: '25.1.0' }), '26.1.1');
  assert.equal(patchOfConnection({}), '25.1.3');
  assert.equal(currentBuild(() => JSON.stringify({ pegaVersion: '26.1', pegaPatch: '26.1.2' }))!.patch, '26.1.2');
  assert.equal(currentBuild(() => 'not json'), null);
  const build = buildFor('26.1.1')!;
  assert.deepEqual(parsePublishRecord({ designId: 'd', kind: 'form', whole: true, selection: [], bindings: [], at: 1, build })!.build, build);
  // Old records and broken stamps read as unknown.
  assert.equal(parsePublishRecord({ designId: 'd', kind: 'form', whole: true, at: 1 })!.build, undefined);
  assert.equal(parseBuild({ patch: 'latest', packages: { react: '18' } }), undefined);
  assert.equal(parseBuild({ patch: '26.1.1', packages: { 'bad name!': '1', react: '<script>' } }), undefined);
});

test('panel states: where usage can be read, and how to remove an unused component', () => {
  assert.equal(usageChannel({ hosted: false, helperPaired: false, server: 'https://pega.example' }), 'local');
  assert.equal(usageChannel({ hosted: true, helperPaired: true, server: 'https://pega.example' }), 'helper');
  assert.equal(usageChannel({ hosted: true, helperPaired: false, server: 'https://pega.example' }), null);
  assert.equal(usageChannel({ hosted: false, helperPaired: false, server: ' ' }), null);
  assert.match(NO_CHANNEL_TEXT, /^Connect Pega's authoring tool to see usage/);
  const steps = removalSteps('Studio_Forms_QAB131206', 'CustomConstellation', '01-01-01');
  assert.match(steps[0], /every other application that uses ruleset CustomConstellation/);
  assert.match(steps[1], /Studio_Forms_QAB131206.*Text File "webwb Studio_Forms_QAB131206 js".*CustomConstellation 01-01-01/);
  assert.ok(steps.some(step => /never deletes rules/.test(step)));
});

test('usage across applications: "not used" needs a complete reading of the application connected now', () => {
  const use = { view: 'V', className: 'C', ruleType: 'Rule-UI-View', ruleSet: 'R', ruleSetVersion: '01-01-01', branch: '', as: 'template' as const };
  const result = (usage: Record<string, (typeof use)[]>, truncated = false) => ({ usage, views: 1, truncated, at: 1 });
  const claims = result({ A: [use], B: [] }), recipes = result({ A: [use], B: [], C: [] });
  const both = [{ app: 'Claims', result: claims }, { app: 'Recipes', result: recipes }];
  assert.deepEqual(usageAcross(both, recipes), { A: [{ ...use, apps: ['Claims', 'Recipes'] }], B: [], C: [] }, 'one shared view counts once');
  assert.deepEqual(Object.keys(usageAcross([both[0]], null)), ['A'], 'read in another application only: unused stays unknown');
  assert.deepEqual(usageAcross([{ app: 'Claims', result: result({ B: [] }, true) }], result({ B: [] }, true)), {}, 'a partial reading says nothing is unused');
  assert.match(whereLine(usageAcross(both, recipes).A[0]), /^Claims, Recipes: ruleset R/);
});
