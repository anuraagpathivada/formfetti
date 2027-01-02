import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designFormRefreshes, refreshSettingsOf, refreshSettingsUpdate } from './behaviour.ts';
import { checkSource, dataSpec, defaultSource } from './data-source.ts';
import { createDesign, createNode, parseDesign } from './studio.ts';
import type { Design } from './studio.ts';
import { setupInPega } from './pega-setup.ts';
import type { AuthoringCall } from './pega-setup.ts';
import { checkDesign } from './guidelines.ts';

const withFields = (...children: Design['root']['children']): Design => ({ ...createDesign('blank'), root: { ...createNode('column'), children } });

test('"Reload when the case moves on": kept by the data source, carried in the runtime spec, off by default', () => {
  const source = checkSource('datatable', { ...defaultSource('datatable'), dataPage: 'D_RecipeList', reloadOnCase: true });
  assert.equal(source?.reloadOnCase, true);
  assert.equal(checkSource('datatable', { ...defaultSource('datatable'), dataPage: 'D_RecipeList' })?.reloadOnCase, undefined);
  assert.equal(checkSource('datatable', { ...defaultSource('datatable'), dataPage: 'D_RecipeList', reloadOnCase: false })?.reloadOnCase, undefined);
  assert.throws(() => checkSource('list', { ...defaultSource('list'), reloadOnCase: 'yes' }), /Reload when the case moves on/);
  const node = { ...createNode('datatable'), source };
  assert.equal(dataSpec(node).reloadOnCase, true);
  assert.equal(dataSpec({ ...node, source: { ...source!, reloadOnCase: undefined } }).reloadOnCase, undefined);
});

test('"When this field changes, refresh the form": a data transform name on a field only, validated on load', () => {
  const field = { ...createNode('input'), text: 'Difficulty', property: 'DifficultyLevel', refreshForm: ' StudioQARefreshNotes ' };
  const parsed = parseDesign(structuredClone(withFields(field, { ...createNode('heading'), refreshForm: 'X' })));
  assert.equal(parsed.root.children[0].refreshForm, 'StudioQARefreshNotes');
  assert.equal(parsed.root.children[1].refreshForm, undefined, 'only form fields keep it');
  assert.throws(() => parseDesign(structuredClone(withFields({ ...field, refreshForm: 'Bad name!' }))), /data transform name/);
  assert.deepEqual(designFormRefreshes(parsed), [{ nodeId: field.id, label: 'Difficulty', property: 'DifficultyLevel', transform: 'StudioQARefreshNotes' }]);
});

test('form refresh entries are read in both of the tool\'s list forms; a list that does not add up is unreadable', () => {
  const dashes = 'pyAdditionalSubmitFieldsDataTransform: ""\npxFARefreshSettingsOfView[2]:\n  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: StudioQARefreshNotes\n    pyPropertyName: .DifficultyLevel\n    pyDataTransformCallParams:\n      Mode: "1"\n  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: Other\n    pyPropertyName: ".CuisineType"\npyViewReference: X';
  assert.deepEqual(refreshSettingsOf(dashes), { entries: [{ property: '.DifficultyLevel', transform: 'StudioQARefreshNotes' }, { property: '.CuisineType', transform: 'Other' }], readable: true });
  const table = 'pxFARefreshSettingsOfView[1]{pxObjClass,pyDataTransform,pyPropertyName}:\n  Embed-FARefreshSettingsOfView,UpdatePreview,.Location\npyViewReference: X';
  assert.deepEqual(refreshSettingsOf(table).entries, [{ property: '.Location', transform: 'UpdatePreview' }]);
  assert.deepEqual(refreshSettingsOf('pyViewReference: X'), { entries: [], readable: true });
  assert.equal(refreshSettingsOf('pxFARefreshSettingsOfView[2]:\n  - pyPropertyName: .A\npyX: 1').readable, false);
});

test('the update keeps every existing entry ({} by position), adds new ones at the end and never replaces another transform', () => {
  const existing = [{ property: '.CuisineType', transform: 'Other' }, { property: '.DifficultyLevel', transform: 'StudioQARefreshNotes' }];
  const wanted = [
    { nodeId: 'a', label: 'Difficulty', property: 'DifficultyLevel', transform: 'StudioQARefreshNotes' },
    { nodeId: 'b', label: 'Cuisine', property: 'CuisineType', transform: 'Mine' },
    { nodeId: 'c', label: 'Servings', property: 'Servings', transform: 'Mine' },
  ];
  const plan = refreshSettingsUpdate(existing, wanted);
  assert.deepEqual(plan.update, { pxFARefreshSettingsOfView: [{}, {}, { pxObjClass: 'Embed-FARefreshSettingsOfView', pyPropertyName: '.Servings', pyDataTransform: 'Mine', pyDataTransformCallParams: {} }] });
  assert.deepEqual(plan.present.map(item => item.property), ['DifficultyLevel']);
  assert.deepEqual(plan.conflicts, [{ wanted: wanted[1], current: 'Other' }]);
  assert.equal(refreshSettingsUpdate(existing, [wanted[0]]).update, null);
});

test('Checks: a field with form refresh says it is a Pega setting; a reload switch without a data page says it does nothing', () => {
  const field = { ...createNode('input'), text: 'Difficulty', property: 'DifficultyLevel', refreshForm: 'StudioQARefreshNotes' };
  const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: '', reloadOnCase: true } };
  const issues = checkDesign(withFields(field, table));
  assert.match(issues.find(issue => issue.rule === 'form-refresh')?.message ?? '', /StudioQARefreshNotes when \.DifficultyLevel changes/);
  assert.doesNotMatch(issues.find(issue => issue.rule === 'form-refresh')!.message, /inside another property/);
  assert.ok(issues.some(issue => issue.rule === 'reload-on-case-unbound'));
  const nested = checkDesign(withFields({ ...field, property: 'Details.Level' })).find(issue => issue.rule === 'form-refresh')!;
  assert.match(nested.message, /\.Details\.Level is inside another property: Pega users report/);
  const bound = { ...table, source: { ...table.source, dataPage: 'D_RecipeList' } };
  assert.ok(!checkDesign(withFields(bound)).some(issue => issue.rule === 'reload-on-case-unbound'));
});

// A fake Pega for Set up's form refresh step: the flow action EnterRecipeDetails with one condition already, the data
// transform StudioQARefreshNotes on the case class; update-rule applies the positional patch the way the tool describes.
function fakePega(models: string[]) {
  const actionKey = 'RULE-OBJ-FLOWACTION MYORG-APP-WORK-CASE ENTERRECIPEDETAILS #1';
  let refresh: { property: string; transform: string }[] = [{ property: '.CuisineType', transform: 'Other' }];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const row = (name: string, className: string, type: string, key: string) => `  ${name},${name},${className},${type},null,App_Branch_BP-1,"01-01-01",${key}`;
  const call: AuthoringCall = async (name, args) => {
    calls.push({ name, args });
    if (name === 'get-application') return '  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\nRuleSet: App';
    if (name === 'search' && args.ruleType === 'Rule-RuleSet-Version') return 'results[1]{item,insName}:\n  App_Branch_BP-1 01-01-01,APP_BRANCH_BP-1!01-01-01';
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-FlowAction') return `results[1]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n${row('EnterRecipeDetails', 'MyOrg-App-Work-Case', 'Rule-Obj-FlowAction', actionKey)}`;
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Model') {
      const found = models.filter(model => model.toLowerCase() === String(args.ruleName).toLowerCase());
      return `results[${found.length}]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n${found.map(model => row(model, 'MyOrg-App-Work', 'Rule-Obj-Model', `RULE-OBJ-MODEL MYORG-APP-WORK ${model.toUpperCase()} #1`)).join('\n')}`;
    }
    if (name === 'list-rules') return 'results[0]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:';
    if (name === 'get-rule' && args.key === actionKey) return `pyAdditionalSubmitFieldsDataTransform: ""\npxFARefreshSettingsOfView[${refresh.length}]:\n${refresh.map(entry => `  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: ${entry.transform}\n    pyPropertyName: ${entry.property}`).join('\n')}\npyRuleSet: App_Branch_BP-1`;
    if (name === 'update-rule') {
      const list = (JSON.parse(String(args.updates)) as { pxFARefreshSettingsOfView: Record<string, string>[] }).pxFARefreshSettingsOfView;
      refresh = list.map((entry, index) => (Object.keys(entry).length ? { property: entry.pyPropertyName, transform: entry.pyDataTransform } : refresh[index]));
      return 'ok';
    }
    if (name === 'run-data-page' && args.dataPage === 'D_pxRuleReview') return 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[0]:';
    return 'ok';
  };
  return { call, calls, refresh: () => refresh };
}
const options = (design: Design, extra: Record<string, unknown> = {}) => ({ design, className: 'MyOrg-App-Work-Case', viewName: 'EnterRecipeDetails', branch: 'BP-1', conditions: false, validation: false, properties: false, dataPages: false, formRefresh: true, ...extra });

test('Set up: the preview plans the form refresh, Apply adds it with the existing condition kept and reads it back', async () => {
  const design = withFields({ ...createNode('input'), text: 'Difficulty', property: 'DifficultyLevel', refreshForm: 'StudioQARefreshNotes' });
  const pega = fakePega(['StudioQARefreshNotes']);
  const preview = await setupInPega(pega.call, options(design, { dryRun: true }));
  const planned = preview.find(step => step.label === 'Form refresh when a field changes');
  assert.equal(planned?.status, 'planned', JSON.stringify(preview));
  assert.equal(planned?.area, 'formrefresh');
  assert.match(planned!.detail, /\.DifficultyLevel runs StudioQARefreshNotes/);
  assert.match(planned!.detail, /1 existing condition stay/);
  assert.ok(!pega.calls.some(item => item.name === 'update-rule'), 'a preview writes nothing');
  const applied = await setupInPega(pega.call, options(design, { only: new Set(['formrefresh']) }));
  const done = applied.find(step => step.label === 'Form refresh when a field changes');
  assert.equal(done?.status, 'done', JSON.stringify(applied));
  const write = pega.calls.find(item => item.name === 'update-rule')!;
  assert.equal(write.args.listUpdateMode, 'patch');
  assert.deepEqual(JSON.parse(String(write.args.updates)), { pxFARefreshSettingsOfView: [{}, { pxObjClass: 'Embed-FARefreshSettingsOfView', pyPropertyName: '.DifficultyLevel', pyDataTransform: 'StudioQARefreshNotes', pyDataTransformCallParams: {} }] });
  assert.deepEqual(pega.refresh(), [{ property: '.CuisineType', transform: 'Other' }, { property: '.DifficultyLevel', transform: 'StudioQARefreshNotes' }]);
});

test('Set up: a data transform Pega does not have is refused in plain words; nothing is written', async () => {
  const design = withFields({ ...createNode('input'), text: 'Difficulty', property: 'DifficultyLevel', refreshForm: 'NoSuchTransform' });
  const pega = fakePega([]);
  const steps = await setupInPega(pega.call, options(design, { only: new Set(['formrefresh']) }));
  const missing = steps.find(step => step.label === 'Form refresh when a field changes: data transform not found');
  assert.equal(missing?.status, 'todo');
  assert.match(missing!.detail, /no data transform NoSuchTransform on MyOrg-App-Work-Case or a class it inherits from/);
  assert.ok(!pega.calls.some(item => item.name === 'update-rule'));
});

test('Set up: a field that already refreshes with another data transform is left alone and named on the checklist', async () => {
  const design = withFields({ ...createNode('input'), text: 'Cuisine', property: 'CuisineType', refreshForm: 'StudioQARefreshNotes' });
  const pega = fakePega(['StudioQARefreshNotes']);
  const steps = await setupInPega(pega.call, options(design, { dryRun: true }));
  const conflict = steps.find(step => step.label === 'Form refresh when a field changes: .CuisineType');
  assert.equal(conflict?.status, 'todo', JSON.stringify(steps));
  assert.match(conflict!.detail, /already refreshes the form with Other/);
  assert.ok(!steps.some(step => step.status === 'planned' && step.area === 'formrefresh'));
});
