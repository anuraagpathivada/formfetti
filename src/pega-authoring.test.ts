import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchProblem, mergeContentPatches, samePart, designValidations, fieldValidations, ruleName, renewCompanions, templateViewUpdate, validateRule, viewConditionUpdate, viewUsesTemplate } from './pega-authoring.ts';
import { createDesign, createNode } from './studio.ts';
import type { Design, Kind, StudioNode } from './studio.ts';

const n = (kind: Kind, props: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), ...props, children: [] });
const design = (...children: StudioNode[]): Design => ({ ...createDesign('application'), root: { ...createNode('column'), children } });

test('branch IDs and rule names follow Pega', () => {
  assert.equal(branchProblem('StudioAuthoring'), '');
  assert.match(branchProblem('ab'), /3 to 16/);
  assert.match(branchProblem('pyBranch'), /px, py or pz/);
  assert.match(branchProblem('has space'), /3 to 16/);
  assert.equal(ruleName('Studio checks: upload recipe photos!'), 'StudioChecksUploadRecipePhotos');
  assert.equal(ruleName('123'), 'StudioRule');
});

test('field checks become Pega expressions that are true when the value is wrong', () => {
  const [range] = fieldValidations('Servings', 'Servings', { check: { min: 1, max: 20, message: 'Between 1 and 20 servings.' } });
  assert.equal(range.expression, '.Servings != "" && (.Servings < 1 || .Servings > 20)');
  assert.equal(range.message, 'Between 1 and 20 servings.');
  const [required, length, pattern] = fieldValidations('Code', 'Code', { required: true, check: { maxLength: 8, pattern: '[A-Z]+' } });
  assert.equal(required.expression, '.Code == ""');
  assert.equal(length.expression, '.Code != "" && (@(Pega-RULES:String).length(.Code) > 8)');
  assert.equal(pattern.expression, '.Code != "" && !@(Pega-RulesEngine:String).pxContainsViaRegex(.Code, "^(?:[A-Z]+)$", true)');
  const [when] = fieldValidations('Reason', 'Reason', { requiredWhen: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } });
  assert.equal(when.expression, '(.Decision == "Rejected") && .Reason == ""');
});

test('a design gives one validate rule row per check, in Pega’s declarative form', () => {
  const value = design(
    n('input', { text: 'Servings', property: 'Servings', rules: { check: { min: 1, max: 20 } } }),
    n('input', { text: 'Title', property: 'RecipeTitle', required: true }),
    n('checkbox', { text: 'Agree', property: 'Agree', required: true }),
    n('heading', { text: 'Not a field' }),
  );
  const rows = designValidations(value);
  assert.deepEqual(rows.map(row => row.property), ['Servings', 'RecipeTitle']);
  const rule = validateRule({ className: 'MyOrg-App-Work-Case', name: 'StudioChecks', label: 'Studio checks', description: 'From the studio', validations: rows });
  assert.equal(rule.pyActivityType, 'ACTIVITY');
  const [first] = rule.pyValidationValues[0].pyValidations;
  assert.equal(first.pyPropertyName, '.Servings');
  assert.equal(first.pyMessageValue, '"Servings must be between 1 and 20."');
  assert.equal(first.pyValidWhen.pyCondition[0].pyCallParams.expression, rows[0].expression);
  assert.equal(first.pyValidWhen.pyCondition[0].pyFunctionData.pyParameters[0].pyParametersParamValue, rows[0].expression);
});

test('the validate rule sends what Pega 26.1.1 keeps (live read-back 2026-12-11): no row subscript, pyConditionValue1 = the rendered signature; the guard lets it through', async () => {
  const { callProblem } = await import('./authoring-server.ts');
  const rule = validateRule({ className: 'MyOrg-Claims-Work-Claim', name: 'StudioChecksStudioSmokeStep', label: 'Studio checks: StudioSmokeStep', description: 'Checks.', validations: fieldValidations('PolicyNumber', 'Smoke target', { required: true }) });
  const [group] = rule.pyValidationValues;
  assert.equal(group.pxListSubscript, '1', 'the group\'s own subscript was kept');
  const [row] = group.pyValidations;
  assert.ok(!('pxListSubscript' in row), 'Pega numbers the rows itself (read back missing)');
  const [condition] = row.pyValidWhen.pyCondition;
  // Pega kept ".PolicyNumber == \"\"" where the example's "false" was sent: 1FreeFormExpressionBoolean's pySignature
  // "{expression}" rendered with the expression (embed-whencondition-clause.md, SKILL.md step 3).
  assert.equal(condition.pyConditionValue1, '.PolicyNumber == ""');
  assert.equal(condition.pyFunctionData.pySignature.replace('{expression}', condition.pyCallParams.expression), condition.pyConditionValue1);
  assert.deepEqual([condition.pyConditionFieldName, condition.pyConditionOperation, condition.pyConditionValue1String], ['true', '=', '.PolicyNumber == "" ']);
  assert.equal(callProblem('create-rule', { ruleType: 'Rule-Obj-Validate', branchID: 'SMOKE-1', ruleSet: 'ClaimsApp', changeDescription: 'Formfetti: checks', content: JSON.stringify(rule) }), '');
});

test('a range bound to two properties: the upper end is required and checked too, and may not be below the lower (P13)', () => {
  const rows = designValidations(design(
    n('range', { text: 'Budget', property: 'BudgetLow', required: true, options: { upperProperty: '.BudgetHigh' } }),
    n('range', { text: 'One end', property: 'Only', required: true }),
  ));
  assert.deepEqual(rows.map(row => [row.property, row.expression]), [
    ['BudgetLow', '.BudgetLow == ""'],
    ['BudgetHigh', '.BudgetHigh == ""'],
    ['BudgetHigh', '.BudgetLow != "" && .BudgetHigh != "" && .BudgetLow > .BudgetHigh'],
    ['Only', '.Only == ""'],
  ]);
  assert.equal(rows[2].message, 'Budget: the lower value must not exceed the upper value.');
});

const pegaView = (config: Record<string, unknown>, children: unknown[], extra: Record<string, unknown> = {}) => ({
  pxViewMetadata: JSON.stringify({ type: 'View', name: 'UploadRecipePhotos', config, children }),
  pyJsonConfig: JSON.stringify({}),
  pxContextMetadata: JSON.stringify({ $properties: ['.RecipePhotos.pyGUID'], $views: [] }),
  pxDependencies: JSON.stringify({ components: ['SimpleTable', 'Region'] }),
  ...extra,
});

test('switching a view to a studio template writes the settings App Studio would, and keeps existing content', () => {
  const fields = { type: 'Region', name: 'Fields', children: [{ type: 'ObjectReference', config: { pagelistValue: '@P .RecipePhotos' } }] };
  const view = pegaView({ NumCols: '2', ruleClass: 'MyOrg-App-Work-Case', localeReference: '@LR X', template: 'DefaultForm', timelineOldTitle: 'stale' }, [fields]);
  const update = templateViewUpdate(view, { componentKey: 'Studio_Forms_RulesLiveCheck', properties: [
    { name: 'Fields', format: 'CONTENTPICKER' },
    { name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Servings' },
    { name: 'fieldALabel', format: 'TEXT', defaultValue: 'Servings' },
    { name: 'fieldARequired', format: 'BOOLEAN', defaultValue: false },
    { name: 'SlotA', format: 'CONTENTPICKER' },
  ] });
  const meta = JSON.parse(update.pxViewMetadata);
  assert.equal(meta.config.template, 'Studio_Forms_RulesLiveCheck');
  assert.equal(meta.config.ruleClass, 'MyOrg-App-Work-Case');
  assert.equal(meta.config.fieldAValue, '@P .Servings');
  assert.equal(meta.config.timelineOldTitle, undefined, 'settings of the old template are dropped');
  assert.deepEqual(meta.children.map((child: { name: string }) => child.name), ['Fields', 'SlotA']);
  assert.equal(meta.children[0].children.length, 1, 'the view’s fields stay in Fields');
  assert.deepEqual(JSON.parse(update.pyJsonConfig), { fieldAValue: '@P .Servings', fieldALabel: 'Servings', fieldARequired: false });
  assert.equal(update.pyTemplateName, 'Studio_Forms_RulesLiveCheck');
  assert.deepEqual(JSON.parse(update.pxContextMetadata).$properties, ['.RecipePhotos.pyGUID', '.Servings']);
  assert.deepEqual(JSON.parse(update.pxDependencies).components, ['SimpleTable', 'Region', 'Studio_Forms_RulesLiveCheck']);
  assert.ok(viewUsesTemplate({ pxViewMetadata: update.pxViewMetadata }, 'Studio_Forms_RulesLiveCheck'));
  // The content list keeps the existing Fields region in place and adds the new one.
  assert.equal(update.problem, '');
  assert.deepEqual(update.pyContent[0], {});
  assert.deepEqual(update.pyContent[1], { pxObjClass: 'Pega-UI-Content-Region', pyComponentName: 'Region', pyDisplayLabel: 'Region', pyName: 'SlotA', pyContent: [] });
  assert.match(templateViewUpdate({ ...view, contentRegions: ['Other'] }, { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] }).problem, /App Studio/);
  // Settings the view already has (a developer re-bound a field in App Studio) are kept.
  const again = templateViewUpdate({ ...view, pxViewMetadata: update.pxViewMetadata }, { componentKey: 'Studio_Forms_RulesLiveCheck', properties: [{ name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Other' }] });
  assert.equal(JSON.parse(again.pxViewMetadata).config.fieldAValue, '@P .Servings');
});

test('rules become Pega conditions on the view’s own fields; fields the view lacks are reported', () => {
  const view = pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .Reason', label: '@L Reason' } },
    { type: 'Integer', config: { value: '@P .Servings' } },
  ] }]);
  const value = design(
    n('input', { text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] }, required: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } } }),
    n('input', { text: 'Notes', property: 'Notes', rules: { readOnly: { match: 'all', when: [{ property: 'Locked', op: 'checked' }] } } }),
  );
  const { update, applied, missing } = viewConditionUpdate(view, value);
  assert.deepEqual(applied, ['Reason']);
  assert.deepEqual(missing, ['Notes']);
  const reason = JSON.parse(update!.pxViewMetadata).children[0].children[0].config;
  assert.match(reason.visibility, /^@E \.Decision == .Rejected.$/);
  assert.match(reason.required, /^@E /);
  assert.equal(reason.label, '@L Reason');
  assert.equal(viewConditionUpdate(view, design(n('input', { property: 'Other' }))).update, null);
});

test('Pega\'s data reference fields (single and list) get the design\'s conditions, in metadata and content list (P6)', () => {
  // Live 26.1 shapes (probe 2): a single reference binds its key in value, a list its list in pagelistValue; the content
  // list names both by their page / list property.
  const view = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'ObjectReference', config: { contextPage: '@P .RecipeCollection', value: '@P .RecipeCollection.pyGUID', referenceList: 'D_RecipeCollectionList', mode: 'single' } },
    { type: 'ObjectReference', config: { pagelistValue: '@P .PairedRecipes', referenceList: 'D_RecipeList', mode: 'multi', selectionKey: '.pyGUID' } },
  ] }]), contentFields: [['RecipeCollection', 'PairedRecipes']] };
  const when = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Approved' }] };
  const value = design(
    n('reference', { text: 'Collection', property: 'RecipeCollection.pyGUID', rules: { visible: when } }),
    n('multiselect', { text: 'Paired', property: 'PairedRecipes', rules: { required: when } }),
  );
  const { update, applied, missing, noEntry } = viewConditionUpdate(view, value);
  assert.deepEqual(applied, ['RecipeCollection.pyGUID', 'PairedRecipes']);
  assert.deepEqual([missing, noEntry], [[], []]);
  const [single, list] = JSON.parse(update!.pxViewMetadata).children[0].children.map((child: { config: Record<string, string> }) => child.config);
  assert.match(single.visibility, /^@E \.Decision == .Approved.$/);
  assert.match(list.required, /^@E \.Decision == .Approved.$/);
  const [entries] = (update!.pyContent as { pyContent: Record<string, string>[] }[]).map(region => region.pyContent);
  assert.equal(entries[0].pyVisibilityOption, 'expression');
  assert.equal(entries[1].pyRequiredOption, 'expression');
});

test('a field group placed earlier whose "shown when" changed in the design is reported, not silently skipped (B3)', async () => {
  const { slotNameOf } = await import('./studio.ts');
  const when = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  const card = { ...n('card', { text: 'Cooking', options: { pegaGroup: true }, rules: { visible: when } }), children: [n('input', { text: 'Notes', property: 'Notes' })] };
  const same = { ...n('card', { text: 'Same', options: { pegaGroup: true } }), children: [] };
  const group = (visibility: unknown) => ({ type: 'Group', config: { heading: '@L Cooking', visibility }, children: [{ type: 'TextArea', config: { value: '@P .Notes' } }] });
  const view = pegaView({ template: 'Studio_Forms_X' }, [{ type: 'Region', name: slotNameOf(card.id), children: [group(true)] }, { type: 'Region', name: slotNameOf(same.id), children: [group(true)] }]);
  // A group a developer added in the same region (another heading) is not the studio's: not compared.
  const theirs = { type: 'Group', config: { heading: '@L Their own', visibility: '@E .X == 1' }, children: [] };
  view.pxViewMetadata = JSON.stringify({ ...JSON.parse(view.pxViewMetadata), children: [...JSON.parse(view.pxViewMetadata).children, { type: 'Region', name: slotNameOf(same.id), children: [theirs] }] });
  const { groups } = viewConditionUpdate(view, design(card, same));
  assert.deepEqual(groups, ["Cooking (Pega has always shown, the design @E .Difficulty == 'Advanced')"]);
  // The same condition written with other quotes or spacing is not reported.
  const matching = pegaView({ template: 'Studio_Forms_X' }, [{ type: 'Region', name: slotNameOf(card.id), children: [group('@E .Difficulty=="Advanced"')] }]);
  assert.deepEqual(viewConditionUpdate(matching, design(card)).groups, []);
});

test('T0-11 legacy: an existing group headed by the default card text still matches a card whose text is the default', async () => {
  const { DEFAULT_TEXT, slotNameOf } = await import('./studio.ts');
  const when = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  const card = { ...n('card', { name: 'Cooking details', text: DEFAULT_TEXT, options: { pegaGroup: true }, rules: { visible: when } }), children: [n('input', { text: 'Notes', property: 'Notes' })] };
  const oldGroup = (visibility: unknown) => ({ type: 'Group', config: { heading: `@L ${DEFAULT_TEXT}`, visibility }, children: [{ type: 'TextArea', config: { value: '@P .Notes' } }] });
  const oldView = pegaView({ template: 'Studio_Forms_X' }, [{ type: 'Region', name: slotNameOf(card.id), children: [oldGroup(true)] }]);
  assert.deepEqual(viewConditionUpdate(oldView, design(card)).groups, [`Cooking details (Pega has always shown, the design @E .Difficulty == 'Advanced')`]);
  const matching = pegaView({ template: 'Studio_Forms_X' }, [{ type: 'Region', name: slotNameOf(card.id), children: [oldGroup("@E .Difficulty == 'Advanced'")] }]);
  assert.deepEqual(viewConditionUpdate(matching, design(card)).groups, []);
  // A card whose text is not the default is not matched by the old default heading.
  assert.deepEqual(viewConditionUpdate(oldView, design({ ...card, text: 'Cooking' })).groups, []);
});

test('a When rule chosen in the design goes onto Pega\'s own field as Pega keeps it (option "when", "@W Name"; live 26.1.1)', async () => {
  const { withFieldRules, contentConditions } = await import('./pega-authoring.ts');
  const view = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .Notes' } },
    { type: 'Dropdown', config: { value: '@P .Result', visibility: "@E .A == 'x'" } },
  ] }]), contentFields: [['Notes', 'Result']] };
  const value = design(
    n('input', { text: 'Notes', property: 'Notes', rules: { pega: { visible: '@W IsAdvanced', readOnly: '@W IsLocked' } } }),
    n('select', { text: 'Result', property: 'Result', rules: { pega: { visible: '@W IsAdvanced', required: '@W NeedsResult' } } }),
  );
  const { update, applied, changed } = viewConditionUpdate(view, value);
  assert.deepEqual(applied, ['Notes', 'Result']);
  const [notes, result] = JSON.parse(update!.pxViewMetadata).children[0].children.map((child: { config: Record<string, string> }) => child.config);
  assert.equal(notes.visibility, '@W IsAdvanced');
  assert.equal(notes.readOnly, '@W IsLocked');
  assert.equal(result.required, '@W NeedsResult');
  // An expression Pega had is replaced by the chosen When rule, and reported.
  assert.equal(result.visibility, '@W IsAdvanced');
  assert.deepEqual(changed, ["Result visibility: @E .A == 'x' → @W IsAdvanced"]);
  const [entries] = (update!.pyContent as { pyContent: Record<string, string>[] }[]).map(region => region.pyContent);
  assert.deepEqual([entries[0].pyVisibilityOption, entries[0].pyVisibility, entries[0].pyReadOnlyOption, entries[0].pyReadOnly], ['when', 'IsAdvanced', 'when', 'IsLocked']);
  assert.deepEqual([entries[1].pyRequiredOption, entries[1].pyRequiredValue], ['when', 'NeedsResult']);
  // A field Set up places gets the same; a When rule takes the place of the studio's own condition in Pega.
  const both = n('input', { text: 'X', property: 'X', rules: { visible: { match: 'all', when: [{ property: 'A', op: 'is', value: 'x' }] }, pega: { visible: '@W IsAdvanced' } } });
  const placed = withFieldRules({ meta: { type: 'TextInput', config: { value: '@P .X' } }, content: { pyFieldReference: 'X' } }, both);
  assert.equal(placed.meta.config?.visibility, '@W IsAdvanced');
  assert.equal(contentConditions(both).pyVisibilityOption, 'when');
});

test('warn only (item 5): Set up writes Pega\'s field warning exactly as App Studio saved it (live 26.1.1, 2026-12-07)', async () => {
  const { withFieldRules, contentConditions, fieldWarningShape } = await import('./pega-authoring.ts');
  const view = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextArea', config: { value: '@P .ValidationNotes' } },
    { type: 'TextInput', config: { value: '@P .Reviewer' } },
  ] }]), contentFields: [['ValidationNotes', 'Reviewer']] };
  const expression = n('textarea', { text: 'Validation notes', property: 'ValidationNotes', rules: { warn: { match: 'all', when: [{ property: 'ValidationNotes', op: 'is', value: 'warn' }] }, warnMessage: 'QA warning: check these notes' } });
  const named = n('input', { text: 'Reviewer', property: 'Reviewer', rules: { warnMessage: 'QA warning: check these notes', pega: { warn: '@W StudioQAIsAdvanced' } } });
  const { update, applied } = viewConditionUpdate(view, design(expression, named));
  assert.deepEqual(applied, ['ValidationNotes', 'Reviewer']);
  const [notes, reviewer] = JSON.parse(update!.pxViewMetadata).children[0].children.map((child: { config: Record<string, unknown> }) => child.config);
  assert.equal(notes.showFieldMessage, true);
  assert.deepEqual(notes.messageConfig, { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" });
  assert.deepEqual(reviewer.messageConfig, { content: '@L QA warning: check these notes', visibility: '@W StudioQAIsAdvanced' });
  // Never a blocking condition: required / visibility untouched.
  assert.equal(notes.required, undefined);
  assert.equal(notes.visibility, undefined);
  const [entries] = (update!.pyContent as { pyContent: Record<string, string>[] }[]).map(region => region.pyContent);
  assert.deepEqual(entries[0], { pyShowFieldInputWarning: 'true', pyFieldWarningMessage: 'QA warning: check these notes', pyFieldWarningMessageOption: 'text', pyFieldWarningMessageCondition: ".ValidationNotes == 'warn'", pyFieldWarningMessageConditionOption: 'expression' });
  assert.deepEqual(entries[1], { pyShowFieldInputWarning: 'true', pyFieldWarningMessage: 'QA warning: check these notes', pyFieldWarningMessageOption: 'text', pyFieldWarningMessageCondition: 'StudioQAIsAdvanced', pyFieldWarningMessageConditionOption: 'when' });
  // A field Set up places gets the same in its config and its entry.
  const placed = withFieldRules({ meta: { type: 'TextArea', config: { value: '@P .ValidationNotes' } }, content: { pyFieldReference: 'ValidationNotes' } }, expression);
  assert.equal(placed.meta.config?.showFieldMessage, true);
  assert.deepEqual(placed.meta.config?.messageConfig, { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" });
  assert.equal(contentConditions(expression).pyShowFieldInputWarning, 'true');
  // Nothing to write without a message or without a condition.
  assert.equal(fieldWarningShape({ ...expression, rules: { warn: expression.rules!.warn } }), null);
  assert.equal(fieldWarningShape({ ...expression, rules: { warnMessage: 'X' } }), null);
  // Running Set up again with the same design changes nothing.
  const again = viewConditionUpdate({ ...view, pxViewMetadata: update!.pxViewMetadata }, design(expression, named));
  assert.deepEqual(again.changed, []);
});

test('warn only: a warning the design no longer has is taken off again, in the config and the entry (reported)', () => {
  const view = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextArea', config: { value: '@P .ValidationNotes', showFieldMessage: true, messageConfig: { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" } } },
    { type: 'TextInput', config: { value: '@P .Other', showFieldMessage: true, messageConfig: { content: '@L Not ours', visibility: '@W X' } } },
  ] }]), contentFields: [['ValidationNotes', 'Other']] };
  // Only fields of the design: .Other is not in it, so its warning stays.
  const { update, applied, changed } = viewConditionUpdate(view, design(n('textarea', { text: 'Validation notes', property: 'ValidationNotes' })));
  assert.deepEqual(applied, ['ValidationNotes']);
  const [notes, other] = JSON.parse(update!.pxViewMetadata).children[0].children.map((child: { config: Record<string, unknown> }) => child.config);
  // As App Studio unticks it (live read-back 26.1.1, 2026-12-08): showFieldMessage false, messageConfig kept.
  assert.equal(notes.showFieldMessage, false);
  assert.deepEqual(notes.messageConfig, { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" });
  assert.equal(other.showFieldMessage, true);
  assert.deepEqual(changed, ['ValidationNotes warning: QA warning: check these notes → removed']);
  const [entries] = (update!.pyContent as { pyContent: Record<string, string>[] }[]).map(region => region.pyContent);
  assert.deepEqual(entries, [{ pyShowFieldInputWarning: 'false' }, {}]);
  // The view exactly as App Studio saved it unticked (read-back 2026-12-08): no warning, so nothing to take off again.
  const unticked = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextArea', config: { value: '@P .ValidationNotes', showFieldMessage: false, messageConfig: { content: '@L QA warning: check these notes', visibility: '@W StudioQAIsAdvanced' } } },
  ] }]), contentFields: [['ValidationNotes']] };
  const again = viewConditionUpdate(unticked, design(n('textarea', { text: 'Validation notes', property: 'ValidationNotes' })));
  assert.equal(again.update, null);
  assert.deepEqual(again.changed, []);
  // Ticking it again in the design writes it back on (showFieldMessage true, the design's messageConfig and entry).
  const back = viewConditionUpdate(unticked, design(n('textarea', { text: 'Validation notes', property: 'ValidationNotes', rules: { warnMessage: 'QA warning: check these notes', pega: { warn: '@W StudioQAIsAdvanced' } } })));
  const [config] = JSON.parse(back.update!.pxViewMetadata).children[0].children.map((child: { config: Record<string, unknown> }) => child.config);
  assert.equal(config.showFieldMessage, true);
  assert.equal((back.update!.pyContent as { pyContent: Record<string, string>[] }[])[0].pyContent[0].pyShowFieldInputWarning, 'true');
});

import { branchOfRuleSet, csvRow, parseRuleRows, parseRuleText } from './pega-authoring.ts';

test('reads the tool’s list and rule answers (Pega 26.1 shapes)', () => {
  const list = `outcome: SUCCESS
results[2]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:
  "Upload, Recipe Photos",UploadRecipePhotos,MyOrg-DIYRecipe-Work-RecipeCapture,Rule-UI-View,null,DIYRecipe_Branch_BP-1,"01-01-01",RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPECAPTURE UPLOADRECIPEPHOTOS #20261113T101842.608 GMT
  Preview,pyCasePreview,MyOrg-DIYRecipe-Work-RecipeCapture,Rule-UI-View,null,DIYRecipe,"01-01-01",RULE-UI-VIEW X PYCASEPREVIEW #1
next: none`;
  const rows = parseRuleRows(list);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, 'Upload, Recipe Photos');
  assert.equal(rows[0].ruleName, 'UploadRecipePhotos');
  assert.equal(rows[0].insKey, 'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPECAPTURE UPLOADRECIPEPHOTOS #20261113T101842.608 GMT');
  assert.equal(branchOfRuleSet(rows[0].ruleSet), 'BP-1');
  assert.equal(branchOfRuleSet(rows[1].ruleSet), '');
  assert.deepEqual(csvRow('a,"b ""c"", d",e'), ['a', 'b "c", d', 'e']);
  const rule = `pxViewMetadata: "{\\"config\\":{\\"template\\":\\"DefaultForm\\"}}"
pyTemplateName: DefaultForm
pyContent[2]:
  - pxObjClass: Pega-UI-Content-Region
    pyName: Fields
    pyContent[1]:
      - pyName: NotARegion
  - pxObjClass: Pega-UI-Content-Region
    pyName: SlotA
pyRuleSet: DIYRecipe_Branch_BP-1`;
  const parsed = parseRuleText(rule);
  assert.equal(parsed.fields.pxViewMetadata, '{"config":{"template":"DefaultForm"}}');
  assert.equal(parsed.fields.pyTemplateName, 'DefaultForm');
  assert.equal(parsed.fields.pyRuleSet, 'DIYRecipe_Branch_BP-1');
  assert.deepEqual(parsed.contentRegions, ['Fields', 'SlotA']);
});

import { designProperties, inHierarchy, ownComponentProperties, ownPropertyContent, parseResults, propertyContent } from './pega-authoring.ts';

test('fields become Pega properties of the right type, with choices; reserved and embedded names are left alone', () => {
  const cls = 'MyOrg-App-Work-Case';
  assert.equal(propertyContent(n('input', { text: 'Servings', property: 'Servings', options: { type: 'number' } }), cls)!.pyStringType, 'Decimal');
  assert.equal(propertyContent(n('input', { text: 'Email', property: 'Email', options: { type: 'email' } }), cls)!.pyStreamName, 'pxEmail');
  assert.equal(propertyContent(n('date', { property: 'Due', options: { type: 'datetime' } }), cls)!.pyStringType, 'DateTime');
  assert.equal(propertyContent(n('checkbox', { property: 'Agreed' }), cls)!.pyStringType, 'TrueFalse');
  assert.equal(propertyContent(n('textarea', { property: 'Notes' }), cls)!.pyMaxLength, '0');
  const dropdown = propertyContent(n('select', { text: 'Difficulty', property: 'Difficulty', detail: 'Easy\nHard' }), cls)!;
  assert.equal(dropdown.pyTableOption, 'PromptList');
  assert.deepEqual(dropdown.pyPromptTableList, [{ pyLocalizedValue: 'Easy', pyStandardValue: 'Easy' }, { pyLocalizedValue: 'Hard', pyStandardValue: 'Hard' }]);
  // T0-7: "label|value" lines become the prompt's label and standard value (plain lines are both), split at the first "|".
  const mixed = propertyContent(n('select', { text: 'Level', property: 'Level', detail: 'Easy|E\nHard|H\nPlain' }), cls)!;
  assert.deepEqual(mixed.pyPromptTableList, [
    { pyLocalizedValue: 'Easy', pyStandardValue: 'E' },
    { pyLocalizedValue: 'Hard', pyStandardValue: 'H' },
    { pyLocalizedValue: 'Plain', pyStandardValue: 'Plain' },
  ]);
  // T0-7: a choice with an empty value or label is skipped (Pega's property schema requires both:
  // .studio-authoring/tool/pega-tool-0.2.2/skills/26-1/skills/rules-rule-obj-property/schema/rule-obj-property.json:82),
  // each value is sent once (the studio's own rule mirrors fixedChoices in src/pega-fields.ts:230-238, first wins), and
  // all-empty falls back to text.
  const skipped = propertyContent(n('select', { text: 'Level', property: 'Level', detail: 'Easy|E\nEmpty|\n|\n|E\nA|x\nB|x\nHard|H' }), cls)!;
  assert.deepEqual(skipped.pyPromptTableList, [
    { pyLocalizedValue: 'Easy', pyStandardValue: 'E' },
    { pyLocalizedValue: 'A', pyStandardValue: 'x' },
    { pyLocalizedValue: 'Hard', pyStandardValue: 'H' },
  ]);
  assert.ok(!JSON.stringify(skipped).includes('pyStandardValue":""'));
  assert.ok(!JSON.stringify(skipped).includes('pyLocalizedValue":""'));
  const none = propertyContent(n('select', { text: 'Level', property: 'Level', detail: 'Empty|\n|E' }), cls)!;
  assert.equal(none.pyStreamName, 'pxTextInput');
  // A choice field sourced from a data page keeps its choices there: leftover detail lines never become a prompt list.
  const options = createNode('select').options;
  for (const detail of ['Easy\nHard', 'Empty|']) {
    const sourced = propertyContent(n('select', { text: 'Level', property: 'Level', detail, options: { ...options, dataPageName: ' D_Levels ' } }), cls)!;
    assert.equal(sourced.pyStreamName, 'pxTextInput');
    assert.equal(sourced.pyStringType, 'Text');
    assert.equal(sourced.pyMaxLength, '256');
    assert.equal(sourced.pyTableOption, undefined);
    assert.equal(sourced.pyPromptTableList, undefined);
  }
  // Not a data page name (choiceSourceOf needs D_…): the fixed lines still count, as Checks and the checklist read them.
  const misnamed = propertyContent(n('select', { text: 'Level', property: 'Level', detail: 'Easy\nHard', options: { ...options, dataPageName: 'Levels' } }), cls)!;
  assert.equal(misnamed.pyTableOption, 'PromptList');
  assert.equal(propertyContent(n('input', { property: 'Status' }), cls), null, 'collides with an inherited property');
  assert.equal(propertyContent(n('input', { property: 'Details.Name' }), cls), null, 'embedded');
  assert.equal(propertyContent(n('input', { property: 'pyLabel' }), cls), null);
  assert.equal(propertyContent(n('heading', { text: 'Title' }), cls), null);
  const list = designProperties(design(n('input', { property: 'Servings' }), n('input', { property: 'servings' }), n('textarea', { text: 'Notes', property: 'Notes' })), cls);
  assert.deepEqual(list.map(item => item.property), ['Servings', 'Notes']);
});

test('a property counts as existing on the class or a class it inherits from', () => {
  assert.ok(inHierarchy('MYORG-APP-WORK-CASE', 'MyOrg-App-Work-Case'));
  assert.ok(inHierarchy('MYORG-APP-WORK', 'MyOrg-App-Work-Case'));
  assert.ok(inHierarchy('MYORG-APP-', 'MyOrg-App-Work-Case'));
  assert.ok(inHierarchy('WORK-', 'MyOrg-App-Work-Case'));
  assert.ok(!inHierarchy('MYORG-APP-DATA-RECIPE', 'MyOrg-App-Work-Case'));
  assert.ok(!inHierarchy('MYORG-APP-WORK-CASEX', 'MyOrg-App-Work-Case'));
  const rows = parseResults('results[1]{item,insName,category}:\n  Servings,MYORG-APP-WORK-CASE!SERVINGS,Property\n\n[api: 1 ms]');
  assert.deepEqual(rows, [{ item: 'Servings', insName: 'MYORG-APP-WORK-CASE!SERVINGS', category: 'Property' }]);
});

test('conditions also set the field’s option to "expression" in the content list, by position (Pega ignores them otherwise)', () => {
  const rule = `pxViewMetadata: "{}"
pyContent[2]:
  - pxObjClass: Pega-UI-Content-Region
    pyName: Fields
    pyContent[2]:
      - pxObjClass: Pega-UI-Content-Field-Text
        pyFieldReference: Notes
        pyVisibilityOption: always
      - pxObjClass: Pega-UI-Content-Field-Text
        pyFieldReference: Reason
  - pxObjClass: Pega-UI-Content-Region
    pyName: SlotA
    pyContent[0]:
pyRuleSet: X`;
  const { contentRegions, contentFields } = parseRuleText(rule);
  assert.deepEqual(contentRegions, ['Fields', 'SlotA']);
  assert.deepEqual(contentFields, [['Notes', 'Reason'], []]);
  const view = pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .Notes' } }, { type: 'TextInput', config: { value: '@P .Reason' } },
  ] }], { contentFields });
  const when = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }] };
  const { update } = viewConditionUpdate(view, design(n('input', { property: 'Reason', rules: { visible: when, required: when } })));
  assert.deepEqual(update!.pyContent, [{ pyContent: [{}, { pyVisibilityOption: 'expression', pyVisibility: ".Decision == 'Rejected'", pyRequiredOption: 'expression', pyRequiredValue: ".Decision == 'Rejected'" }] }, {}]);
});

import { dataPageContent, designDataPages, reportDefinitionContent } from './pega-authoring.ts';

test('bound components become report + list data page plans; parameters, embedded columns and built-ins are left out', () => {
  const source = (dataPage: string, fields: string[], extra: Partial<{ parameters: string; labels: string[] }> = {}) => ({ dataPage, parameters: '{}', fields, labels: [], limit: 10, aggregate: 'count' as const, ...extra });
  const plans = designDataPages(design(
    n('datatable', { text: 'Open recipes', source: source('D_OpenRecipesList', ['RecipeTitle', 'pyStatusWork'], { labels: ['Title'] }) }),
    n('chart', { text: 'By cuisine', source: source('D_OpenRecipesList', ['CuisineType', 'Servings']) }),
    n('list', { text: 'Filtered', source: source('D_Filtered', ['A'], { parameters: '{"Status":"Open"}' }) }),
    n('list', { text: 'Embedded', source: source('D_Embedded', ['Customer.Name']) }),
    n('todo', { text: 'Work', source: source('D_pyMyWorkList', ['pyLabel']) }),
  ));
  assert.equal(plans.length, 4);
  const [open, filtered, embedded, builtIn] = plans;
  assert.equal(open.report, 'OpenRecipesReport');
  assert.equal(open.label, 'Open Recipes List');
  assert.deepEqual(open.columns.map(column => column.property), ['RecipeTitle', 'pyStatusWork', 'CuisineType', 'Servings', 'pyID', 'pzInsKey']);
  assert.equal(open.columns[0].label, 'Title');
  assert.equal(open.columns[1].label, 'Status Work');
  assert.deepEqual(open.usedBy, ['Open recipes', 'By cuisine']);
  assert.match(filtered.skipped!, /parameters/);
  assert.match(embedded.skipped!, /embedded/);
  assert.match(builtIn.skipped!, /built-in/);
  const report = reportDefinitionContent(open, 'MyOrg-App-Work-Case');
  assert.equal(report.pyStreamName, 'OpenRecipesReport');
  assert.deepEqual(report.pyContent.pyFields.pyListFields.map(field => field.pyFieldName), ['.RecipeTitle', '.pyStatusWork', '.CuisineType', '.Servings', '.pyID', '.pzInsKey']);
  assert.deepEqual(report.pyUI.pyBody.pyUIFields, report.pyContent.pyFields.pyListFields);
  const page = dataPageContent(open, 'MyOrg-App-Work-Case');
  assert.equal((page as Record<string, unknown>).pyIsQueryable, 'true', 'queryable, as Pega\'s own list pages (C1, live 2026-12-05)');
  assert.equal(page.pyPageName, 'D_OpenRecipesList');
  assert.equal(page.pyDataSourceList[0].pyLoadReportDefinition, 'OpenRecipesReport');
  assert.equal(page.pyDataSourceList[0].pyReportDefinitionClass, 'MyOrg-App-Work-Case');
});

test('the report definition sends what Pega 26.1.1 keeps (live read-back 2026-12-11), and the guard lets it through', async () => {
  const { callProblem } = await import('./authoring-server.ts');
  const { PEGA_KEY_LABEL } = await import('./pega-authoring.ts');
  const [plan] = designDataPages(design(n('datatable', { text: 'Smoke', source: { dataPage: 'D_StudioSmokeList', parameters: '{}', fields: ['StudioSmokeText'], labels: ['Smoke text'], limit: 10, aggregate: 'count' as const } })));
  const report = reportDefinitionContent(plan, 'MyOrg-Claims-Work-Claim');
  // What Pega kept of StudioSmokeReport in SMOKE-1: the key column under Pega's own label, no filter logic without
  // filter rows, pyMaxRecords Pega's default "500" (so the studio sends none).
  const kept = [{ pyFieldName: '.StudioSmokeText', pyFieldLabel: 'Smoke text' }, { pyFieldName: '.pyID', pyFieldLabel: 'Case ID' }, { pyFieldName: '.pzInsKey', pyFieldLabel: 'Instance Handle Key' }];
  assert.equal(PEGA_KEY_LABEL, 'Instance Handle Key');
  assert.deepEqual(report.pyUI.pyBody.pyUIFields, kept);
  assert.deepEqual(report.pyContent.pyFields.pyListFields, kept);
  assert.deepEqual(report.pyUI.pyBody.pyUIFilters, { pyFilter: [] });
  assert.deepEqual(report.pyContent.pyFilters, { pyFilter: [] });
  assert.ok(!('pyMaxRecords' in report.pyContent) && !('pyMaxRecords' in report.pyUI), 'pyMaxRecords is left to Pega (kept "500"; paging is on)');
  assert.equal(report.pyContent.pyPaging.pyPagingEnabled, 'true');
  assert.doesNotMatch(JSON.stringify(report), /pyFilterLogic|"Key"/);
  assert.equal(callProblem('create-rule', { ruleType: 'Rule-Obj-Report-Definition', branchID: 'SMOKE-1', ruleSet: 'ClaimsApp', changeDescription: 'Formfetti: report', content: JSON.stringify(report) }), '');
});

test('Pega fields: field entries copied from the Edit view fill a template\'s new regions', async () => {
  const { viewFieldEntries, pegaFieldRegions } = await import('./pega-authoring.ts');
  // The shape Pega's authoring tool returns for a view (get-rule detail full), with made-up names.
  const meta = { type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'reference', config: { context: '.Details', name: 'pyPrimaryFields', type: 'view' } },
    { type: 'TextInput', config: { label: '@FL .Cuisine', labelOption: 'default', required: false, value: '@P .Cuisine' } },
    { type: 'Integer', config: { label: '@FL .Servings', value: '@P .Servings' } },
    { type: 'Dropdown', config: { label: '@FL .Level', value: '@P .Level' } },
  ] }] };
  const text = [
    'pyRuleName: pyEdit',
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[4]:',
    '      - pxCreateDateTime: "2026-11-16T19:28:33.632Z"',
    '        pxObjClass: Pega-UI-Content-Field-Data-Embedded',
    '        pyComponentName: reference',
    '        pyFieldReference: Details',
    '        pyTargetProperties[1]:',
    '          - pyName: x',
    '      - pxCreateDateTime: "2026-11-16T19:28:33.644Z"',
    '        pxCreateOperator: Someone',
    '        pxObjClass: Pega-UI-Content-Field-Text',
    '        pyComponentName: TextInput',
    '        pyFieldReference: Cuisine',
    '        pyLabelOption: field',
    '        pyRequiredValue: "false"',
    '        pyValue: .Cuisine',
    '      - pxObjClass: Pega-UI-Content-Field-Integer',
    '        pyComponentName: Integer',
    '        pyFieldReference: Servings',
    '        pyValue: .Servings',
    '      - pxObjClass: Pega-UI-Content-Field-Picklist',
    '        pyComponentName: Dropdown',
    '        pyFieldReference: Level',
    '        pyJsonConfig: "{\\"datasource\\":\\"@ASSOCIATED .Level\\"}"',
    'pyLabel: Edit',
  ].join('\n');
  const entries = viewFieldEntries(text);
  assert.deepEqual([...entries.keys()].sort(), ['Cuisine', 'Level', 'Servings']);
  const cuisine = entries.get('Cuisine')!;
  assert.equal(cuisine.meta.type, 'TextInput');
  assert.equal(cuisine.content.pxObjClass, 'Pega-UI-Content-Field-Text');
  assert.equal(cuisine.content.pyRequiredValue, 'false');
  assert.ok(!('pxCreateOperator' in cuisine.content) && !('pxCreateDateTime' in cuisine.content), 'create stamps are dropped');
  assert.equal(entries.get('Level')!.content.pyJsonConfig, '{"datasource":"@ASSOCIATED .Level"}');
  // A Pega fields template: Fields-only regions named after their property.
  const properties = [
    { name: 'Fields', label: 'Additional fields (existing view content)', format: 'CONTENTPICKER' },
    { name: 'SlotA', label: 'Cuisine (.Cuisine)', format: 'CONTENTPICKER', addTypeList: ['Fields'] },
    { name: 'SlotB', label: 'Rating (.Rating)', format: 'CONTENTPICKER', addTypeList: ['Fields'] },
    { name: 'SlotC', label: 'Chart', format: 'CONTENTPICKER', allowCreatingGroup: true },
    { label: 'Rating', format: 'GROUP', properties: [{ name: 'field1Value', format: 'PROPERTY', defaultValue: '@P .Rating' }] },
  ];
  const regions = pegaFieldRegions(properties as never);
  assert.deepEqual([...regions], [['SlotA', 'Cuisine'], ['SlotB', 'Rating']]);
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [] }] }), contentRegions: ['Fields'], className: 'Org-App-Work-Case' };
  const update = templateViewUpdate(view, { componentKey: 'Org_Lib_Form', properties: properties as never }, { SlotA: cuisine });
  assert.equal(update.problem, '');
  const nextMeta = JSON.parse(update.pxViewMetadata);
  const slotA = nextMeta.children.find((region: { name: string }) => region.name === 'SlotA');
  assert.deepEqual(slotA.children, [cuisine.meta]);
  assert.deepEqual(nextMeta.children.find((region: { name: string }) => region.name === 'SlotB').children, []);
  const content = update.pyContent as { pyName?: string; pyContent?: unknown[] }[];
  assert.deepEqual(content.find(entry => entry.pyName === 'SlotA')!.pyContent, [cuisine.content]);
  assert.deepEqual(content.find(entry => entry.pyName === 'SlotB')!.pyContent, []);
  assert.ok(JSON.parse(update.pxContextMetadata).$properties.includes('.Cuisine'));
  assert.equal(JSON.parse(update.pyJsonConfig).field1Value, '@P .Rating', 'settings inside groups are applied');
  assert.deepEqual(update.placed, ['SlotA']);
  // The same template republished in Pega fields mode over a view that already has its (empty) regions: the empty
  // regions get their fields, a region that already holds one is left alone (live on 26.1, 2026-11-18).
  const again = { ...view, pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'Org_Lib_Form' }, children: [
    { type: 'Region', name: 'Fields', children: [] }, { type: 'Region', name: 'SlotA', children: [] }, { type: 'Region', name: 'SlotB', children: [{ type: 'Integer', config: { value: '@P .Rating' } }] }, { type: 'Region', name: 'SlotC', children: [] },
  ] }), contentRegions: ['Fields', 'SlotA', 'SlotB', 'SlotC'] };
  const rating = { meta: { type: 'Integer', config: { value: '@P .Rating' } }, content: { pyComponentName: 'Integer', pyFieldReference: 'Rating' } };
  const refill = templateViewUpdate(again, { componentKey: 'Org_Lib_Form', properties: properties as never }, { SlotA: cuisine, SlotB: rating });
  assert.equal(refill.problem, '');
  assert.deepEqual(refill.placed, ['SlotA']);
  const refilled = JSON.parse(refill.pxViewMetadata).children as { name: string; children: unknown[] }[];
  assert.deepEqual(refilled.find(region => region.name === 'SlotA')!.children, [cuisine.meta]);
  assert.equal(refilled.find(region => region.name === 'SlotB')!.children.length, 1, 'a filled region keeps its field');
  assert.deepEqual(refill.pyContent, [{}, { pyContent: [cuisine.content] }, {}, {}], 'existing regions are patched in place');
  assert.ok(JSON.parse(refill.pxContextMetadata).$properties.includes('.Cuisine'));
  // Regions named after a property of an embedded page are listed too (Set up says to add them by hand).
  assert.deepEqual([...pegaFieldRegions([{ name: 'SlotD', label: 'Resting time (.CookingDetails.RestingTime)', format: 'CONTENTPICKER', addTypeList: ['Fields'] }] as never)], [['SlotD', 'CookingDetails.RestingTime']]);
});

test('withFieldRules puts the design\'s rules on a placed Pega field as its own conditions', async () => {
  const { withFieldRules } = await import('./pega-authoring.ts');
  const entry = { meta: { type: 'Integer', config: { label: '@FL .Minutes', value: '@P .Minutes' } }, content: { pyComponentName: 'Integer', pyFieldReference: 'Minutes', pyRequiredOption: 'never', pyRequiredValue: 'false' } };
  const shown = { ...createNode('input'), property: 'Minutes', rules: { visible: { match: 'all' as const, when: [{ property: 'Level', op: 'is' as const, value: 'Advanced' }] } } };
  const out = withFieldRules(entry, shown);
  assert.equal(out.meta.config!.visibility, "@E .Level == 'Advanced'");
  assert.equal(out.content.pyVisibilityOption, 'expression');
  assert.equal(out.content.pyVisibility, ".Level == 'Advanced'", 'the expression text sits beside the option');
  assert.equal(out.content.pyRequiredOption, 'never', 'no required rule: unchanged');
  const required = withFieldRules(entry, { ...createNode('input'), property: 'Minutes', required: true });
  assert.equal(required.meta.config!.required, true);
  assert.deepEqual([required.content.pyRequiredOption, required.content.pyRequiredValue], ['always', 'true']);
  assert.equal(entry.content.pyRequiredOption, 'never', 'the original entry is not changed');
});

test('embeddedFieldEntry turns a page class field into the case view field App Studio adds (Add → page → Fields)', async () => {
  const { embeddedFieldEntry } = await import('./pega-authoring.ts');
  // The page class's own Edit view entry for the field, and what App Studio stored when the same field was added from
  // the case view (live on 26.1, 2026-11-18, Enter Recipe Details → Method name region).
  const own = { meta: { type: 'TextInput', config: { label: '@FL .CookingDetailName', labelOption: 'default', value: '@P .CookingDetailName' } }, content: { pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyDisplayLabel: 'Text (single line)', pyFieldReference: 'CookingDetailName', pyLabel: '.CookingDetailName', pyLabelOption: 'field', pyPromptClass: 'MyOrg-DIYRecipe-Data-CookingDetail', pyValue: '.CookingDetailName', pyValueWithoutAnnotation: '.CookingDetailName' } };
  const placed = embeddedFieldEntry(own, 'CookingDetails', 'MyOrg-DIYRecipe-Data-CookingDetail');
  assert.deepEqual(placed.meta, { type: 'TextInput', config: { label: '@FL .CookingDetails.CookingDetailName', labelOption: 'default', value: '@P .CookingDetails.CookingDetailName' } });
  assert.deepEqual(placed.content, { pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyDisplayLabel: 'Text (single line)', pyFieldReference: 'CookingDetailName', pyLabel: '.CookingDetails.CookingDetailName', pyLabelOption: 'field', pyPromptClass: 'MyOrg-DIYRecipe-Data-CookingDetail', pyValue: '.CookingDetails.CookingDetailName', pyValueWithoutAnnotation: '.CookingDetails.CookingDetailName' });
  // A dropdown's source follows the path; a similar longer name is left alone.
  const list = embeddedFieldEntry({ meta: { type: 'Dropdown', config: { value: '@P .Method' } }, content: { pyFieldReference: 'Method', pyJsonConfig: '{"datasource":"@ASSOCIATED .Method","x":".MethodName"}' } }, 'CookingDetails', 'C');
  assert.equal(list.content.pyJsonConfig, '{"datasource":"@ASSOCIATED .CookingDetails.Method","x":".MethodName"}');
});

test('Set up places data reference fields: copied from the Edit view by their page, region by .Page.pyGUID', async () => {
  const { viewFieldEntries, pegaFieldRegions } = await import('./pega-authoring.ts');
  // Shapes read live from Recipe Capture's pyEdit on Infinity 26.1.1 (2026-11-21).
  const reference = { type: 'ObjectReference', config: { allowCreatingRecords: false, componentType: 'Combobox', contextPage: '@P .RecipeCollection', displayField: '@P .RecipeCollection.RecipeCollectionName', label: '@FL .RecipeCollection', mode: 'single', referenceList: 'D_RecipeCollectionList', targetObjectClass: 'MyOrg-DIYRecipe-Data-RecipeCollection', targetObjectType: 'data', value: '@P .RecipeCollection.pyGUID', visibility: true } };
  const list = { type: 'ObjectReference', config: { mode: 'multi', componentType: 'Combobox', pagelistValue: '@P .PairedRecipes', label: '@FL .PairedRecipes', referenceList: 'D_RecipeList' } };
  const meta = { type: 'View', children: [{ type: 'Region', name: 'Fields', children: [reference, list] }] };
  const text = [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[2]:',
    '      - pxCreateDateTime: "2026-11-16T19:28:33.732Z"',
    '        pxObjClass: Pega-UI-Content-Field-Data-Reference',
    '        pyAllowCreatingRecords: "false"',
    '        pyComponentName: ObjectReference',
    '        pyContextPage: .RecipeCollection',
    '        pyDataSource: D_RecipeCollectionList',
    '        pyDisplayField: .RecipeCollection.RecipeCollectionName',
    '        pyFieldReference: RecipeCollection',
    '        pyJsonConfig: "{\\"secondaryFields\\":[]}"',
    '        pyMode: single',
    '        pyReferenceComponentType: Combobox',
    '        pyTargetProperty: RecipeCollection',
    '        pyType: Page',
    '        pyValue: .RecipeCollection.pyGUID',
    '      - pxObjClass: Pega-UI-Content-Field-Data-Reference',
    '        pyComponentName: ObjectReference',
    '        pyFieldReference: PairedRecipes',
    '        pyMode: multi',
    '        pyType: PageList',
    'pyLabel: Edit',
  ].join('\n');
  const entries = viewFieldEntries(text);
  assert.deepEqual([...entries.keys()].sort(), ['PairedRecipes', 'RecipeCollection']);
  assert.equal(entries.get('RecipeCollection')!.meta, entries.get('RecipeCollection')!.meta);
  assert.deepEqual(entries.get('RecipeCollection')!.meta, reference);
  assert.equal(entries.get('RecipeCollection')!.content.pyDataSource, 'D_RecipeCollectionList');
  assert.ok(!('pxCreateDateTime' in entries.get('RecipeCollection')!.content));
  // The template's regions for Pega's own controls (no type restriction) map to the page / list property.
  const regions = pegaFieldRegions([
    { name: 'SlotRef', label: 'Recipe collection (.RecipeCollection.pyGUID)', format: 'CONTENTPICKER' },
    { name: 'SlotList', label: 'Paired recipes (.PairedRecipes)', format: 'CONTENTPICKER' },
    { name: 'SlotOther', label: 'Loan term: Pega field instead (optional)', format: 'CONTENTPICKER' },
  ] as never);
  assert.deepEqual([...regions], [['SlotRef', 'RecipeCollection'], ['SlotList', 'PairedRecipes']]);
});

test("a template update keeps the step's own instructions or banner (@PARAGRAPH)", () => {
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'DefaultForm', instructions: '@PARAGRAPH StepBanner', NumCols: '2' }, children: [{ type: 'Region', name: 'Fields', children: [] }] }) };
  const { pxViewMetadata } = templateViewUpdate(view, { componentKey: 'Studio_Forms_X', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] });
  assert.equal(JSON.parse(pxViewMetadata as string).config.instructions, '@PARAGRAPH StepBanner');
});

test('viewConditionUpdate gives Pega\'s field the "shown when" of the card around it', async () => {
  const { viewConditionUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('application');
  const notes = { ...createNode('input'), text: 'Cooking notes', property: 'CookingDetails.CookingNotes' };
  const card = { ...createNode('card'), rules: { visible: { match: 'all' as const, when: [{ property: 'DifficultyLevel', op: 'is' as const, value: 'Advanced' }] } }, children: [notes] };
  design.root = { ...design.root, children: [card] };
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'A', children: [{ type: 'TextInput', config: { value: '@P .CookingDetails.CookingNotes' } }] }] }) };
  const { update, applied } = viewConditionUpdate(view as never, design);
  assert.deepEqual(applied, ['CookingDetails.CookingNotes']);
  assert.match(update!.pxViewMetadata, /"visibility":"@E \.DifficultyLevel == 'Advanced'"/);
});

test('groupEntry: Pega\'s own Group with the layout\'s heading, collapsible and "shown when", its fields inside; the view update lists their properties', async () => {
  const { groupEntry, pegaGroupRegions, templateViewUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode, slotNameOf } = await import('./studio.ts');
  const field = (property: string) => ({ meta: { type: 'TextInput', config: { label: `@FL .${property}`, value: `@P .${property}` } }, content: { pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyFieldReference: property } });
  const card = { ...createNode('card'), text: 'Cooking', options: { pegaGroup: true, pegaGroupCollapsible: true } };
  const advanced = { match: 'all' as const, when: [{ property: 'DifficultyLevel', op: 'is' as const, value: 'Advanced' }] };
  const entry = groupEntry(card, [field('RecipeTitle'), field('CookingDetails.CookingNotes')], 'MyOrg-App-Work-X', advanced);
  // No "type": Pega rebuilds a Group's metadata without it on save (read back live, 26.1.1, 2026-12-11).
  assert.deepEqual(entry.meta.config, { heading: '@L Cooking', showHeading: true, collapsible: true, instructions: 'none', visibility: "@E .DifficultyLevel == 'Advanced'" });
  assert.equal(entry.meta.children!.length, 2);
  const content = entry.content as unknown as Record<string, unknown>;
  assert.equal(content.pxObjClass, 'Pega-UI-Content-Group');
  assert.equal(content.pyVisibilityOption, 'expression');
  assert.equal(content.pyVisibility, ".DifficultyLevel == 'Advanced'");
  assert.equal((content.pyContent as unknown[]).length, 2);
  assert.equal((groupEntry(card, [field('A')], 'C').meta.config as Record<string, unknown>).visibility, true);
  // T0-11: a new card's unused default text does not hide its name as the Pega group heading (the name wins).
  const named = { ...createNode('card'), name: 'Cooking details', text: 'Add your supporting text here.', options: { pegaGroup: true } };
  const namedEntry = groupEntry(named, [field('RecipeTitle')], 'MyOrg-App-Work-X');
  assert.equal((namedEntry.meta.config as Record<string, unknown>).heading, '@L Cooking details');
  assert.equal((namedEntry.content as Record<string, unknown>).pyLabel, 'Cooking details');
  // Set up finds the group's region by the layout's Slot name and "(Pega group)" label.
  const design = createDesign('application');
  design.root = { ...design.root, children: [card] };
  const properties = [{ name: slotNameOf(card.id), label: 'Cooking (Pega group)', format: 'CONTENTPICKER' }, { name: 'Other', label: 'Other (.X)', format: 'CONTENTPICKER' }];
  assert.deepEqual([...pegaGroupRegions(properties, design).keys()], [slotNameOf(card.id)]);
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: {}, children: [{ type: 'Region', name: 'Fields', children: [] }] }), contentRegions: ['Fields'] };
  const update = templateViewUpdate(view as never, { componentKey: 'Studio_Forms_X', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, ...properties] }, { [slotNameOf(card.id)]: entry });
  assert.equal(update.problem, '');
  assert.deepEqual(update.placed, [slotNameOf(card.id)]);
  assert.deepEqual(JSON.parse(update.pxContextMetadata).$properties, ['.RecipeTitle', '.CookingDetails.CookingNotes']);
  assert.match(update.pxViewMetadata, /"type":"Group"/);
});

test('server checks apply only while the field is shown (its own and its layouts\' conditions) and not read-only; lists are left out', async () => {
  const { designValidations } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const advanced = { match: 'all' as const, when: [{ property: 'Level', op: 'is' as const, value: 'Advanced' }] };
  const locked = { match: 'all' as const, when: [{ property: 'Locked', op: 'checked' as const }] };
  const inside = { ...createNode('input'), text: 'Inside', property: 'Inside', required: true, rules: { readOnly: locked } };
  const plain = { ...createNode('input'), text: 'Plain', property: 'Plain', required: true };
  const list = { ...createNode('multiselect'), text: 'Paired', property: 'PairedRecipes', required: true };
  const design = createDesign('application');
  design.root = { ...design.root, children: [{ ...createNode('card'), rules: { visible: advanced }, children: [inside] }, plain, list] };
  const rows = designValidations(design);
  assert.deepEqual(rows.map(row => [row.property, row.expression]), [
    ['Inside', '(.Level == "Advanced") && !(.Locked == true) && (.Inside == "")'],
    ['Plain', '.Plain == ""'],
  ]);
});

test('viewConditionUpdate lists (never removes) conditions on Pega fields that the design no longer has', async () => {
  const { viewConditionUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('application');
  design.root = { ...design.root, children: [{ ...createNode('input'), text: 'Notes', property: 'Notes' }] };
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'A', children: [
    { type: 'TextInput', config: { value: '@P .Notes', visibility: "@E .Level == 'Advanced'", required: true } },
    { type: 'TextInput', config: { value: '@P .Other', visibility: '@W IsAdvanced' } },
  ] }] }) };
  const { update, stale } = viewConditionUpdate(view as never, design);
  assert.equal(update, null, 'nothing written');
  assert.deepEqual(stale, ["Notes (visibility: @E .Level == 'Advanced')"], 'only fields of the design; a plain Required is not a condition');
});

test('templateViewUpdate keeps the view\'s setting values unless they are reset to the design', async () => {
  const { templateViewUpdate } = await import('./pega-authoring.ts');
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'Studio_Forms_X', fieldALabel: 'Changed in App Studio' }, children: [{ type: 'Region', name: 'Fields', children: [] }] }), contentRegions: ['Fields'] };
  const config = { componentKey: 'Studio_Forms_X', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldALabel', format: 'TEXT', defaultValue: 'Recipe title' }] };
  assert.equal(JSON.parse(templateViewUpdate(view as never, config).pyJsonConfig).fieldALabel, 'Changed in App Studio');
  assert.equal(JSON.parse(templateViewUpdate(view as never, config, {}, { resetSettings: true }).pyJsonConfig).fieldALabel, 'Recipe title');
});

test('layoutVisibilityProblem says when a layout\'s "shown when" cannot reach Pega\'s field', async () => {
  const { layoutVisibilityProblem } = await import('./pega-authoring.ts');
  const grouped = { match: 'any' as const, when: [{ match: 'all' as const, when: [{ property: 'A', op: 'filled' as const }, { property: 'B', op: 'filled' as const }] }, { property: 'C', op: 'filled' as const }] };
  const own = { match: 'all' as const, when: [{ property: 'D', op: 'filled' as const }] };
  type Tree = { id: string; rules?: import('./rules.ts').FieldRules; children: Tree[] };
  const field: Tree = { id: 'f', rules: { visible: own }, children: [] };
  const tree = (layout?: Tree['rules']): Tree => ({ id: 'r', children: layout ? [{ id: 'c', rules: layout, children: [field] }] : [field] });
  assert.match(layoutVisibilityProblem(tree({ visible: grouped }), 'f'), /cannot be combined/);
  assert.equal(layoutVisibilityProblem(tree({ visible: own }), 'f'), '');
  assert.equal(layoutVisibilityProblem(tree(), 'f'), '');
});

test('Phase 1 review fixes: a When rule set in Pega is kept, a changed @E is reported, every layout guard reaches the server check, reset lists its changes', async () => {
  const { viewConditionUpdate, designValidations, templateViewUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const advanced = { match: 'all' as const, when: [{ property: 'Level', op: 'is' as const, value: 'Advanced' }] };
  const design = createDesign('application');
  const notes = { ...createNode('input'), text: 'Notes', property: 'Notes', required: true, rules: { visible: advanced, readOnly: advanced } };
  const grouped = { match: 'any' as const, when: [{ match: 'all' as const, when: [{ property: 'A', op: 'filled' as const }, { property: 'B', op: 'filled' as const }] }, { property: 'C', op: 'filled' as const }] };
  design.root = { ...design.root, children: [{ ...createNode('card'), rules: { visible: grouped }, children: [notes] }] };
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'A', children: [{ type: 'TextInput', config: { value: '@P .Notes', visibility: '@W IsManager', readOnly: "@E .Old == 'x'" } }] }] }) };
  const { update, kept, changed } = viewConditionUpdate(view as never, design);
  assert.deepEqual(kept, ['Notes visibility: @W IsManager']);
  assert.equal(changed.length, 1);
  assert.match(changed[0], /Notes readOnly: @E \.Old == 'x' → @E \.Level == 'Advanced'/);
  assert.match(update!.pxViewMetadata, /"visibility":"@W IsManager"/);
  // Server check: the card's grouped Any condition and the field's own, each as its own guard (none dropped).
  const [row] = designValidations(design);
  assert.equal(row.expression, '((.A != "" && .B != "") || .C != "") && (.Level == "Advanced") && !(.Level == "Advanced") && (.Notes == "")');
  const plain = { pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'T', fieldALabel: 'Changed' }, children: [{ type: 'Region', name: 'Fields', children: [] }] }), contentRegions: ['Fields'] };
  assert.deepEqual(templateViewUpdate(plain as never, { componentKey: 'T', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldALabel', format: 'TEXT', defaultValue: 'Title' }] }, {}, { resetSettings: true }).reset, ['fieldALabel: "Changed" → "Title"']);
});

test('the view\'s content list is read in every form the tool writes; a mismatch with the metadata stops the update', async () => {
  const { parseRuleText, templateViewUpdate } = await import('./pega-authoring.ts');
  assert.deepEqual(parseRuleText('pyContent[2]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\n  - pyName: SlotA\n    pxObjClass: Pega-UI-Content-Region').contentRegions, ['Fields', 'SlotA']);
  assert.deepEqual(parseRuleText('pyContent[2]{pxObjClass,pyName,pyComponentName}:\n  Pega-UI-Content-Region,Fields,Region\n  Pega-UI-Content-Region,SlotA,Region\npyLabel: X').contentRegions, ['Fields', 'SlotA']);
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: {}, children: [{ type: 'Region', name: 'Fields', children: [] }, { type: 'Region', name: 'SlotA', children: [] }] }), contentRegions: [] as string[] };
  const update = templateViewUpdate(view as never, { componentKey: 'T', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'SlotA', format: 'CONTENTPICKER' }] });
  assert.match(update.problem, /Could not read the view's content list.*0 regions read, 2 in its metadata/);
});

test('a condition the design dropped for one key is listed even when the field keeps others', async () => {
  const { viewConditionUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('application');
  design.root = { ...design.root, children: [{ ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: { match: 'all', when: [{ property: 'Level', op: 'filled' }] } } }] };
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'A', children: [{ type: 'TextInput', config: { value: '@P .Notes', required: "@E .Level == 'Advanced'" } }] }] }) };
  assert.deepEqual(viewConditionUpdate(view as never, design).stale, ["Notes (required: @E .Level == 'Advanced')"]);
});

test('field entries are read in every form; a field without an entry is left unchanged and reported, one placed in the same run is skipped', async () => {
  const { parseRuleText, viewConditionUpdate } = await import('./pega-authoring.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const text = 'pyContent[2]:\n  - pyName: A\n    pyContent[2]{pxObjClass,pyFieldReference}:\n      Pega-UI-Content-Field-Text,Notes\n      Pega-UI-Content-Field-Text,.Other\n  - pyName: B\n    pyContent[1]:\n      - pyFieldReference: .Third\n        pyComponentName: TextInput';
  assert.deepEqual(parseRuleText(text).contentFields, [['Notes', 'Other'], ['Third']]);
  const shown = { match: 'all' as const, when: [{ property: 'Level', op: 'filled' as const }] };
  const design = createDesign('application');
  design.root = { ...design.root, children: ['Notes', 'Lost', 'Fresh'].map(property => ({ ...createNode('input'), text: property, property, rules: { visible: shown } })) };
  const meta = JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'A', children: ['Notes', 'Lost', 'Fresh'].map(property => ({ type: 'TextInput', config: { value: `@P .${property}` } })) }] });
  const result = viewConditionUpdate({ pxViewMetadata: meta, contentFields: [['Notes']] } as never, design, new Set(['Fresh']));
  assert.deepEqual(result.applied, ['Notes']);
  assert.deepEqual(result.noEntry, ['Lost']);
  assert.deepEqual(result.missing, []);
});

test("Set up leaves a Pega condition the design keeps as written alone, without calling it stale", () => {
  const view = pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .Reason', visibility: '@W IsVegan' } },
    { type: 'TextInput', config: { value: '@P .Other', visibility: '@W Someone' } },
  ] }]);
  const value = design(
    n('input', { text: 'Reason', property: 'Reason', rules: { pega: { visible: '@W IsVegan' } } }),
    n('input', { text: 'Other', property: 'Other' }),
  );
  const { update, stale, missing } = viewConditionUpdate(view, value);
  assert.equal(update, null);
  assert.deepEqual(stale, ['Other (visibility: @W Someone)']);
  assert.deepEqual(missing, [], 'a field whose When rule Pega already has is in the view, not missing');
});

import { contentConditions } from './pega-authoring.ts';
test('content-list conditions use the keys Pega keeps (probe 3, live 26.1): read-only text in pyReadOnly', () => {
  const node = { ...createNode('input'), property: 'ValidationNotes', rules: {
    visible: { match: 'all' as const, when: [{ property: 'Score', op: 'is' as const, value: 'High' }] },
    readOnly: { match: 'all' as const, when: [{ property: 'Score', op: 'is' as const, value: 'High' }] },
  } };
  const out = contentConditions(node);
  assert.equal(out.pyReadOnlyOption, 'expression');
  assert.ok(out.pyReadOnly && out.pyReadOnly.includes('.Score'));
  assert.equal('pyReadOnlyValue' in out, false); // Pega saved "@E " with this key
  assert.equal(out.pyVisibilityOption, 'expression');
});

test('P12: a hidden field has exactly the shape probe 7 saved on 26.1; a nested one follows App Studio\'s embedded field', async () => {
  const { hiddenFieldEntry } = await import('./pega-authoring.ts');
  assert.deepEqual(hiddenFieldEntry('RecipeTitle', 'MyOrg-App-Work-Case'), {
    meta: { type: 'TextInput', config: { label: '@FL .RecipeTitle', labelOption: 'default', value: '@P .RecipeTitle', visibility: false } },
    content: { pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyDisplayLabel: 'Text (single line)', pyFieldReference: 'RecipeTitle', pyLabel: '.RecipeTitle', pyLabelOption: 'field', pyPromptClass: 'MyOrg-App-Work-Case', pyValue: '.RecipeTitle', pyValueWithoutAnnotation: '.RecipeTitle', pyVisibilityOption: 'never', pyVisibility: 'false' },
  });
  const nested = hiddenFieldEntry('Cooking.Time', 'MyOrg-App-Data-Cooking');
  assert.deepEqual([nested.content.pyFieldReference, nested.content.pyPromptClass, nested.content.pyValue, nested.meta.config!.value], ['Time', 'MyOrg-App-Data-Cooking', '.Cooking.Time', '@P .Cooking.Time']);
});

test('P12: properties already in the view are its values and its property index, never its conditions', async () => {
  const { viewPropertySet } = await import('./pega-authoring.ts');
  const meta = JSON.stringify({ type: 'View', config: { template: 'K', fieldAValue: '@P .Servings' }, children: [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { value: '@P .Notes', visibility: "@E .Decision == 'No'" } }] }] });
  assert.deepEqual([...viewPropertySet(meta, JSON.stringify({ $properties: ['.Title'] }))].sort(), ['Notes', 'Servings', 'Title']);
});

test('P12: hidden fields are appended to the Fields region, merged with this run\'s patch; out of step: nothing written', async () => {
  const { hiddenFieldsUpdate, mergeContentPatches } = await import('./pega-authoring.ts');
  const meta = JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { value: '@P .Notes' } }] }, { type: 'Region', name: 'SlotA', children: [] }] });
  const view = { pxViewMetadata: meta, contentRegions: ['Fields', 'SlotA'], contentFields: [['Notes'], []] };
  const pending = [{ pyContent: [{ pyVisibilityOption: 'expression', pyVisibility: '.X == 1' }] }, {}];
  const { update, problem } = hiddenFieldsUpdate(view, [{ property: 'Decision', promptClass: 'C' }], pending);
  assert.equal(problem, '');
  const fields = JSON.parse(update!.pxViewMetadata).children[0].children;
  assert.deepEqual(fields.map((field: { config: { value: string } }) => field.config.value), ['@P .Notes', '@P .Decision']);
  const region = (update!.pyContent[0] as { pyContent: Record<string, string>[] }).pyContent;
  assert.deepEqual(region[0], { pyVisibilityOption: 'expression', pyVisibility: '.X == 1' }, 'the condition patch on the existing field stays');
  assert.equal(region[1].pyVisibilityOption, 'never');
  assert.deepEqual(update!.pyContent[1], {});
  // A Fields region the template adds in this run: its new content entry gets the field.
  const fresh = hiddenFieldsUpdate({ pxViewMetadata: JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'Fields', children: [] }] }), contentRegions: [], contentFields: [] }, [{ property: 'Decision', promptClass: 'C' }], [{ pxObjClass: 'Pega-UI-Content-Region', pyName: 'Fields', pyContent: [] }]);
  assert.equal((fresh.update!.pyContent[0] as { pyName: string; pyContent: unknown[] }).pyContent.length, 1);
  assert.match(hiddenFieldsUpdate({ ...view, contentFields: [[], []] }, [{ property: 'Decision', promptClass: 'C' }]).problem, /1 field in its metadata and 0 in its content list/);
  assert.match(hiddenFieldsUpdate({ ...view, pxViewMetadata: JSON.stringify({ type: 'View', children: [] }) }, [{ property: 'D', promptClass: 'C' }]).problem, /no Fields region/);
  assert.deepEqual(mergeContentPatches(undefined, [{}, { a: 1 }]), [{}, { a: 1 }]);
});

test('review: a field hidden or read-only by a When rule is left out of the server rule (only Pega knows when)', () => {
  const rows = designValidations(design(
    n('input', { text: 'Notes', property: 'Notes', required: true, rules: { pega: { visible: '@W IsAdvanced' } } }),
    n('input', { text: 'Code', property: 'Code', required: true, rules: { pega: { readOnly: '@W IsLocked' } } }),
    n('input', { text: 'Title', property: 'Title', required: true }),
  ));
  assert.deepEqual(rows.map(row => row.property), ['Title']);
});

test('review: Set up keeps a different When rule a developer put on Pega\'s field (reported), and replaces an expression', () => {
  const view = { ...pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .Notes', visibility: '@W IsExpert' } },
  ] }]), contentFields: [['Notes']] };
  const { update, kept, changed } = viewConditionUpdate(view, design(n('input', { text: 'Notes', property: 'Notes', rules: { pega: { visible: '@W IsAdvanced' } } })));
  assert.equal(update, null, 'nothing written over the developer\'s When rule');
  assert.equal(changed.length, 0);
  assert.match(kept.join('\n'), /Notes visibility: @W IsExpert \(the design has @W IsAdvanced/);
});

import { withLayoutVisibility } from './pega-authoring.ts';
test("a layout's When rule goes onto the Pega fields inside that have no visibility of their own", () => {
  const plain = { ...createNode('input'), id: 'a', property: 'A' };
  const own = { ...createNode('input'), id: 'b', property: 'B', rules: { pega: { visible: '@W Other' } } };
  const card = { ...createNode('card'), id: 'c', rules: { pega: { visible: '@W IsAdvanced' } }, children: [plain, own] };
  const root = { ...createNode('column'), id: 'r', children: [card] };
  assert.equal(withLayoutVisibility(root, 'a')?.pega?.visible, '@W IsAdvanced');
  assert.equal(withLayoutVisibility(root, 'b')?.pega?.visible, '@W Other');
  const view = pegaView({ template: 'DefaultForm' }, [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { value: '@P .A', label: '@L A' } }] }]);
  const { update } = viewConditionUpdate(view, { ...createDesign('blank'), root } as Design);
  assert.match(update!.pxViewMetadata, /"visibility":"@W IsAdvanced"/);
});

// ── Checking a write, Pega's way (2a): warnings, rule review, read-back ──
import { PEGA_COMPUTED, readBack, readBackProblems, reviewFindings, ruleIdentity, toonEntries, writeWarnings, propertyExampleOf } from './pega-authoring.ts';

test('the tool\'s lists are read in both forms; empty lists and empty values give nothing', () => {
  assert.deepEqual(toonEntries('pxWarningsToDisplay[0]:\npyRuleReviewGuidelines: ""', 'pxWarningsToDisplay'), []);
  assert.deepEqual(toonEntries('warnings[2]:\n  - message: Field label is empty\n    severity: low\n  - message: Second\nnext: 1', 'warnings'), ['message: Field label is empty; severity: low', 'message: Second']);
  assert.deepEqual(toonEntries('validationWarnings[1]{field,message}:\n  pyLabel,"Too long, trimmed"', 'validationWarnings'), ['field: pyLabel; message: Too long, trimmed']);
  assert.deepEqual(toonEntries('result:\n  warnings[1]:\n    - Deprecated control', 'warnings'), ['Deprecated control'], 'nested under the result');
  assert.deepEqual(writeWarnings('status: created\nwarnings[1]:\n  - A\nvalidationWarnings[1]:\n  - B'), ['A', 'B']);
  assert.deepEqual(reviewFindings('pyRuleReviewGuidelines: "Use a prefix"\npxWarningsToDisplay[1]:\n  - pyLabel: Unused property'), { warnings: ['pyLabel: Unused property'], guidelines: 'Use a prefix' });
  // Live 26.1.1 (2026-11-28) for a clean property: nothing to show.
  assert.deepEqual(reviewFindings('pyRuleReviewGuidelines: ""\npzLoadTime: "x"\npxWarningsToDisplay[0]:\n'), { warnings: [], guidelines: '' });
});

test('read back: what was sent must be there (JSON metadata as JSON), in the branch ruleset', () => {
  const text = ['pyLabel: Recipe title', 'pyMaxLength: "256"', `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'K', extra: 1 }, children: [{ type: 'Region', name: 'A' }] }))}`, 'pyRuleSet: DIYRecipe_Branch_BP-1'].join('\n');
  assert.deepEqual(readBackProblems({ pyLabel: 'Recipe title', pyMaxLength: '256', pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'K' } }), pyPromptTableList: [{ a: 1 }] }, text, 'BP-1'), []);
  assert.deepEqual(readBackProblems({ pyLabel: 'Other' }, text, 'BP-1'), ['pyLabel reads "Recipe title", sent "Other"']);
  assert.deepEqual(readBackProblems({ pxViewMetadata: JSON.stringify({ config: { template: 'Z' } }) }, text, 'BP-1'), ['pxViewMetadata is not as sent']);
  assert.deepEqual(readBackProblems({}, text, 'Studio'), ['it is in ruleset DIYRecipe_Branch_BP-1, not in branch Studio']);
  assert.deepEqual(readBackProblems({ pyValidateActivity: '' }, 'pyRuleSet: App_Branch_BP-1', 'BP-1'), [], 'a cleared value may read as missing');
});

test('read back: pxContextMetadata and pxDependencies are recomputed by Pega on save and never compared (findings 5/4c)', () => {
  // Live 26.1.1: Pega added ObjectReference / RichText itself.
  const sentContext = JSON.stringify({ $properties: ['.RecipeTitle', '.Servings'] });
  const sentDeps = JSON.stringify({ components: ['Region', 'MyOrg_Template'] });
  const text = [`pxContextMetadata: ${JSON.stringify(JSON.stringify({ $properties: ['.Chef', '.RecipeTitle', '.Servings'] }))}`,
    `pxDependencies: ${JSON.stringify(JSON.stringify({ components: ['ObjectReference', 'RichText', 'Region', 'MyOrg_Template'] }))}`,
    'pyTemplateName: MyOrg_Template', 'pyRuleSet: DIYRecipe_Branch_BP-1'].join('\n');
  const result = readBack({ pxContextMetadata: sentContext, pxDependencies: sentDeps, pyTemplateName: 'MyOrg_Template' }, text, 'BP-1');
  assert.deepEqual(result, { problems: [], formatting: [], computed: ['pxContextMetadata', 'pxDependencies'] });
  assert.deepEqual([...PEGA_COMPUTED], ['pxContextMetadata', 'pxDependencies'], 'only the two seen recomputed live');
  // Every other sent value is still compared.
  assert.deepEqual(readBackProblems({ pxContextMetadata: sentContext, pyTemplateName: 'Other' }, text, 'BP-1'), ['pyTemplateName reads "MyOrg_Template", sent "Other"']);
});

test('read back: only spacing inside a JSON text differs = formatting; a dropped key = problem (live 2026-12-21)', () => {
  // Live 26.1.1: Pega saved Email's messageConfig "@L " (its own guide example) as "@L", and a checkbox without caption.
  const saved = JSON.stringify({ type: 'View', children: [{ type: 'Email', config: { messageConfig: { content: '@L' } } }, { type: 'Checkbox', config: { label: '@L ' } }] });
  const text = [`pxViewMetadata: ${JSON.stringify(saved)}`, 'pyRuleSet: DIYRecipe_Branch_BP-1'].join('\n');
  const email = JSON.stringify({ type: 'View', children: [{ type: 'Email', config: { messageConfig: { content: '@L ' } } }] });
  assert.deepEqual(readBack({ pxViewMetadata: email }, text, 'BP-1'), { problems: [], formatting: ['pxViewMetadata (only leading or trailing spaces differ: pxViewMetadata.children[0].config.messageConfig.content "@L " read "@L")'], computed: [] });
  // review: these stay problems.
  const one = (sent: unknown, saved: unknown) => readBack({ pxViewMetadata: JSON.stringify(sent) }, `pxViewMetadata: ${JSON.stringify(JSON.stringify(saved))}\npyRuleSet: DIYRecipe_Branch_BP-1`, 'BP-1').problems;
  assert.deepEqual(one({ a: 'x', label: ' ' }, { a: 'x' }), ['pxViewMetadata is not as sent'], 'a dropped blank key');
  assert.deepEqual(one({ list: ['a', ' '] }, { list: ['a'] }), ['pxViewMetadata is not as sent'], 'a dropped blank list item');
  assert.deepEqual(one({ v: "@E .Code == 'A  B'" }, { v: "@E .Code == 'A B'" }), ['pxViewMetadata is not as sent'], 'inner spacing');
  assert.deepEqual(one({ t: 'Line one\nLine two' }, { t: 'Line one Line two' }), ['pxViewMetadata is not as sent'], 'a line break');
  // review: end line breaks, a blank emptied and a type change beside an end space stay problems.
  assert.deepEqual(one({ a: 'Line one\n\n' }, { a: 'Line one' }), ['pxViewMetadata is not as sent'], 'end line breaks');
  assert.deepEqual(one({ label: ' ' }, { label: '' }), ['pxViewMetadata is not as sent'], 'a blank emptied');
  assert.deepEqual(one({ required: true, c: '@L ' }, { required: 'true', c: '@L' }), ['pxViewMetadata is not as sent'], 'a type change beside an end space');
  assert.deepEqual(one({ n: 1, c: '@L ' }, { n: [1], c: '@L' }), ['pxViewMetadata is not as sent'], 'a value turned into a list');
  // Owner's call 2026-12-21: a difference only in value type is a visible note, not silent and not a stop.
  const both = (sent: unknown, saved: unknown) => readBack({ pxViewMetadata: JSON.stringify(sent) }, `pxViewMetadata: ${JSON.stringify(JSON.stringify(saved))}\npyRuleSet: DIYRecipe_Branch_BP-1`, 'BP-1');
  assert.deepEqual(both({ required: true, n: 5 }, { required: 'true', n: '5' }), { problems: [], formatting: ['pxViewMetadata (only value types differ: pxViewMetadata.required sent true read "true", pxViewMetadata.n sent 5 read "5")'], computed: [] });
  assert.deepEqual(both({ children: [{ label: '' }] }, { children: [{}] }).formatting, ['pxViewMetadata (only value types differ: pxViewMetadata.children[0].label sent "" read missing)']);
  assert.deepEqual(both({ required: true, label: 'A' }, { required: true, label: 'A', extra: 1 }), { problems: [], formatting: [], computed: [] }, 'same types: no note');
  // A text that only looks like JSON is compared as text.
  assert.deepEqual(readBack({ pyLabel: '[Draft] Recipe' }, 'pyLabel: Something else\npyRuleSet: DIYRecipe_Branch_BP-1', 'BP-1').problems, ['pyLabel reads "Something else", sent "[Draft] Recipe"']);
  assert.deepEqual(readBack({ pyLabel: '[Draft] Recipe' }, 'pyLabel: "[Draft] Recipe"\npyRuleSet: DIYRecipe_Branch_BP-1', 'BP-1').problems, []);
  const checkbox = JSON.stringify({ type: 'View', children: [{}, { type: 'Checkbox', config: { label: '@L ', caption: '@FL .X' } }] });
  assert.deepEqual(readBack({ pxViewMetadata: checkbox }, text, 'BP-1').problems, ['pxViewMetadata is not as sent']);
});

test('a created rule is found again by its identity field, as list-rules names it', () => {
  assert.equal(ruleIdentity('Rule-Test-Unit-Case', { pyPurpose: 'TC_D_X_ReturnsRows' }), 'TC_D_X_ReturnsRows');
  assert.equal(ruleIdentity('Rule-Obj-Property', { pyPropertyName: 'Servings' }), 'Servings');
  assert.equal(ruleIdentity('Rule-Obj-When', { pyBlockName: 'IsAdvanced' }), 'IsAdvanced');
  assert.equal(ruleIdentity('Rule-UI-View', {}), '');
});

test('each property payload names the top-level example of Pega\'s property skill it is built from', () => {
  const cls = 'Org-App-Work-Case';
  const of = (kind: string, patch: Record<string, unknown> = {}) => propertyExampleOf(propertyContent(n(kind as never, { text: 'X', property: 'X', ...patch }), cls)!);
  assert.equal(of('input'), 'rules-rule-obj-property/examples/stub');
  assert.equal(of('input', { options: { type: 'number' } }), 'rules-rule-obj-property/examples/currency');
  assert.equal(propertyContent(n('input', { text: 'X', property: 'X', options: { type: 'number' } }), cls)!.pyStreamName, 'pxNumber');
  assert.equal(of('select', { detail: 'A\nB' }), 'rules-rule-obj-property/examples/dropdown-promptlist');
  assert.equal(of('textarea'), 'rules-rule-obj-property/examples/text-textarea');
  assert.equal(of('date', { options: { type: 'time' } }), 'rules-rule-obj-property/examples/time-only');
  assert.equal(propertyContent(n('checkbox', { property: 'Agreed' }), cls)!.pyStreamName, 'pxCheckBox', 'Pega\'s control name (library-rule-html-property)');
});

import { testableClause, whenRuleContent, whenRuleTest } from './pega-authoring.ts';

test('a When rule from a design condition: Pega\'s stub with the condition as its one free-form expression', () => {
  const condition = { match: 'any' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }, { property: 'Servings', op: 'gt' as const, value: '4' }] };
  const rule = whenRuleContent({ className: 'Org-App-Work-Case', name: 'IsBig', label: 'Is big', condition });
  const entry = rule.pyCondition[0];
  assert.equal(rule.pyLogic, 'A');
  assert.equal(entry.pxObjClass, 'Embed-WhenConditions');
  // "true", as Pega stores it: Pega evaluates "<field name> = <expression>"; a property there made the rule always false
  // (live 2026-12-05, StudioQAIsAdvanced on RC-23004).
  assert.equal(entry.pyConditionFieldName, 'true');
  assert.equal(entry.pyConditionValue1, entry.pyCallParams.expression);
  assert.match(entry.pyConditionValue1, /\.Difficulty == "Advanced" \|\| \.Servings > 4/);
  assert.equal(entry.pyConditionValue1String, `${entry.pyConditionValue1} `);
  assert.equal(entry.pyFunctionData.pyClassName, 'Org-App-Work-Case', 'the rule\'s class, not the library placeholder');
  assert.equal(entry.pyFunctionData.pyParameters[0].pxPages.HtmlPropPage.pyExpressionBuilder, entry.pyConditionValue1);
  assert.equal(entry.pyFunctionData.pyUIParameters[0].pyParametersParamValue, '', 'UI rows carry no value');
  assert.equal(testableClause(condition), null, 'two clauses: no test written');
  const one = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  assert.deepEqual(testableClause(one), one.when[0]);
  assert.equal(testableClause({ match: 'all', when: [{ property: 'Notes', op: 'filled' }] }), null);
  const test = whenRuleTest({ className: 'Org-App-Work-Case', name: 'IsAdvanced', clause: one.when[0] });
  assert.equal(test.pyRuleUnderTest.pyDetails.pyRuleUnderTestInsName, 'ORG-APP-WORK-CASE!ISADVANCED');
  assert.equal(test.pyPurpose, 'TC_IsAdvanced');
  assert.deepEqual(test.pyExpectedResults[0].pyExpectedResults.map(row => row.pyExpectedResults.map(cell => `${cell.pyPropertyName}=${cell.pyExpectedValue}`)), [['.Difficulty=Advanced', 'Result=true'], ['.Difficulty=Not Advanced', 'Result=false']]);
});

test('a "required when" that names a When rule: Pega decides; the condition kept next to it (to create the rule from) is not checked again by the server rule', () => {
  const condition = { match: 'all' as const, when: [{ property: 'DifficultyLevel', op: 'is' as const, value: 'Advanced' }] };
  const withWhen = designValidations(design(n('input', { text: 'Notes', property: 'Notes', rules: { required: condition, pega: { required: '@W IsAdvanced' } } })));
  assert.deepEqual(withWhen, [], 'no server check for the When-rule aspect');
  const conditionOnly = designValidations(design(n('input', { text: 'Notes', property: 'Notes', rules: { required: condition } })));
  assert.equal(conditionOnly[0].expression, '(.DifficultyLevel == "Advanced") && .Notes == ""');
});

test('asListDisplay: a list Data Reference follows the design (multi-select → Combobox, checkbox group → CheckboxGroup)', async () => {
  const { asListDisplay } = await import('./pega-authoring.ts');
  // The Edit view's RecipePhotos entry (26.1.1): a multi ObjectReference shown as a Table with columns.
  const table = {
    meta: { type: 'ObjectReference', config: { componentType: 'Table', mode: 'multi', pagelistValue: '@P .RecipePhotos', columns: [{ type: 'reference' }], selectionKey: '.pyGUID' } },
    content: { pyComponentName: 'ObjectReference', pyMode: 'multi', pyReferenceComponentType: 'Table', pyColumns: [{}] as unknown as string },
  };
  const group = asListDisplay(table, 'checkboxgroup');
  assert.equal(group.meta.config?.componentType, 'CheckboxGroup');
  assert.equal(group.content.pyReferenceComponentType, 'CheckboxGroup');
  assert.equal('columns' in (group.meta.config ?? {}), false, 'a Table\'s columns go');
  assert.equal('pyColumns' in group.content, false);
  assert.equal(group.meta.config?.selectionKey, '.pyGUID', 'the rest stays');
  assert.equal(asListDisplay(table, 'multiselect').meta.config?.componentType, 'Combobox');
  // Single references, other kinds and an entry already right are left alone.
  const single = { meta: { type: 'ObjectReference', config: { componentType: 'Combobox', mode: 'single' } }, content: {} };
  assert.equal(asListDisplay(single, 'checkboxgroup'), single);
  assert.equal(asListDisplay(table, 'input'), table);
  assert.equal(asListDisplay(group, 'checkboxgroup'), group);
  // The design's Label property becomes Pega's display field, relative to the record (as App Studio writes it).
  const labelled = asListDisplay(table, 'checkboxgroup', 'RecipePhotoTitle');
  assert.equal(labelled.meta.config?.displayField, '.RecipePhotoTitle');
  assert.equal(labelled.content.pyDisplayField, '.RecipePhotoTitle');
  assert.equal(asListDisplay(group, 'checkboxgroup', '.RecipePhotoTitle').meta.config?.displayField, '.RecipePhotoTitle', 'set on an entry already shown that way too');
  assert.equal(asListDisplay(table, 'checkboxgroup', 'bad name!').meta.config?.displayField, undefined, 'an invalid name is ignored');
});

test('viewFieldEntries finds Pega\'s User reference (@USER) and Location (.Prop.pyAddress) fields', async () => {
  const { viewFieldEntries } = await import('./pega-authoring.ts');
  // As App Studio wrote them on 26.1.1 (ApproveRecipe, 2026-11-30), read with get-rule detail full.
  const meta = { type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'Location', config: { coordinates: '@P .StudioProbeLocation.pyLatLon', label: '@FL .StudioProbeLocation', labelOption: 'default', value: '@P .StudioProbeLocation.pyAddress' } },
    { type: 'UserReference', config: { displayAs: 'Search box', label: '@FL .StudioProbeReviewer', labelOption: 'default', placeholder: 'Select...', referenceList: 'D_pyC11nOperatorsList', value: '@USER .StudioProbeReviewer' } },
  ] }] };
  const text = [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[2]:',
    '      - pxCreateDateTime: "2026-11-30T09:18:49.977Z"',
    '        pxObjClass: Pega-UI-Content-Field-Location',
    '        pyComponentName: Location',
    '        pyCoordinates: .StudioProbeLocation.pyLatLon',
    '        pyFieldReference: StudioProbeLocation',
    '        pyType: Page',
    '        pyValue: .StudioProbeLocation.pyAddress',
    '      - pxCreateDateTime: "2026-11-30T09:18:49.986Z"',
    '        pxObjClass: Pega-UI-Content-Field-Text-UserReference',
    '        pyComponentName: UserReference',
    '        pyDisplayAs: Search box',
    '        pyFieldReference: StudioProbeReviewer',
    '        pyReferenceList: D_pyC11nOperatorsList',
    '        pyValue: .StudioProbeReviewer',
    'pyLabel: Approve Recipe',
  ].join('\n');
  const entries = viewFieldEntries(text);
  assert.deepEqual([...entries.keys()].sort(), ['StudioProbeLocation', 'StudioProbeReviewer']);
  assert.equal(entries.get('StudioProbeLocation')!.meta.type, 'Location');
  assert.equal(entries.get('StudioProbeLocation')!.content.pyCoordinates, '.StudioProbeLocation.pyLatLon');
  assert.equal(entries.get('StudioProbeReviewer')!.meta.config?.value, '@USER .StudioProbeReviewer');
  assert.equal(entries.get('StudioProbeReviewer')!.content.pxObjClass, 'Pega-UI-Content-Field-Text-UserReference');
});

test('duplicateFieldsUpdate removes the earlier copy of a field placed in a design region from "Additional fields"', async () => {
  const { duplicateFieldsUpdate } = await import('./pega-authoring.ts');
  // ApproveRecipe after Set up on 26.1.1 (2026-11-30): the reviewer is in "Fields" (App Studio put it there) and in its
  // design region (Set up placed it).
  const reviewer = { type: 'UserReference', config: { label: '@FL .Reviewer', value: '@USER .Reviewer' } };
  const notes = { type: 'TextInput', config: { label: '@FL .Notes', value: '@P .Notes' } };
  const view = (fieldsChildren: unknown[]) => [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'K' }, children: [{ type: 'Region', name: 'Fields', children: fieldsChildren }, { type: 'Region', name: 'Slot', children: [reviewer] }] }))}`,
    'pyContent[2]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[2]:',
    '      - pxObjClass: Pega-UI-Content-Field-Text',
    '        pyComponentName: TextInput',
    '        pyFieldReference: Notes',
    '        pyValue: .Notes',
    '      - pxObjClass: Pega-UI-Content-Field-Text-UserReference',
    '        pyComponentName: UserReference',
    '        pyFieldReference: Reviewer',
    '        pyValue: .Reviewer',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Slot',
    '    pyContent[1]:',
    '      - pxObjClass: Pega-UI-Content-Field-Text-UserReference',
    '        pyComponentName: UserReference',
    '        pyFieldReference: Reviewer',
    '        pyValue: .Reviewer',
    'pyLabel: Approve',
  ].join('\n');
  const result = duplicateFieldsUpdate(view([notes, reviewer]));
  assert.deepEqual(result.removed, ['Reviewer']);
  assert.equal(result.problem, '');
  const meta = JSON.parse(result.update!.pxViewMetadata);
  assert.deepEqual(meta.children[0].children, [notes], 'only the earlier copy goes');
  assert.deepEqual(meta.children[1].children, [reviewer], 'the placed field stays');
  assert.deepEqual(result.update!.pyContent[1], {}, 'other regions are left as they are');
  assert.deepEqual((result.update!.pyContent[0] as { pyContent: Record<string, string>[] }).pyContent.map(entry => entry.pyFieldReference), ['Notes']);
  // Nothing twice: nothing to do.
  assert.equal(duplicateFieldsUpdate(view([notes])).update, null);
  // A group (or an embedded form, a table) there is now read whole and goes back as it is (2026-12-10, Motor Claims:
  // the Record Repair Estimate view's embedded .RepairEstimate form blocked the removal before).
  const groupView = [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'K' }, children: [{ type: 'Region', name: 'Fields', children: [{ type: 'Group', config: { heading: 'G' }, children: [notes] }, reviewer] }, { type: 'Region', name: 'Slot', children: [reviewer] }] }))}`,
    'pyContent[2]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[2]:',
    '      - pxObjClass: Pega-UI-Content-Group',
    '        pyComponentName: Group',
    '        pyHeading: G',
    '        pyContent[1]:',
    '          - pxObjClass: Pega-UI-Content-Field-Text',
    '            pyComponentName: TextInput',
    '            pyFieldReference: Notes',
    '      - pxObjClass: Pega-UI-Content-Field-Text-UserReference',
    '        pyComponentName: UserReference',
    '        pyFieldReference: Reviewer',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Slot',
    '    pyContent[1]:',
    '      - pxObjClass: Pega-UI-Content-Field-Text-UserReference',
    '        pyComponentName: UserReference',
    '        pyFieldReference: Reviewer',
  ].join('\n');
  const group = duplicateFieldsUpdate(groupView);
  assert.equal(group.problem, '');
  assert.deepEqual((group.update!.pyContent[0] as { pyContent: unknown[] }).pyContent, [{ pxObjClass: 'Pega-UI-Content-Group', pyComponentName: 'Group', pyHeading: 'G', pyContent: [{ pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyFieldReference: 'Notes' }] }]);
  // A content list that does not match the region's fields: nothing is changed, the note says what to do.
  const mismatch = duplicateFieldsUpdate(view([{ type: 'Group', config: { heading: 'G' }, children: [notes] }, notes, reviewer]));
  assert.equal(mismatch.update, null);
  assert.match(mismatch.problem, /^\.Reviewer also stays in "Additional fields" \(the view's content list does not match its fields\): remove it there in App Studio$/);
});

test("readableFinding: Pega's rule-review warning as one plain line (as read live on 26.1.1)", async () => {
  const { readableFinding } = await import('./pega-authoring.ts');
  const raw = 'pxWarningSeverity: 2; pzIndexOwnerKey: RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEORGANIZATION UPDATEPREFERENCES #20261113T101856.620 GMT; pxWarningMessage: \\Studio_Fields_UpdatePreferencesRedesignedMealCategory\\: Custom components may introduce <b>risks</b> related to <b>maintainability</b>, <b>accessibility</b>, <b>usability</b>, and <b>security</b>.; pxWarningType: Maintainability; pxWarningCreateOperator: DemoUser; pxWarningRuleSetType: PEGA; pxWarningName: Custom component warning; pxWarningCreatedTime: 2026-11-19T10:24:23.077Z';
  assert.equal(readableFinding(raw), 'Custom component warning (Studio_Fields_UpdatePreferencesRedesignedMealCategory): Custom components may introduce risks related to maintainability, accessibility, usability, and security');
  assert.equal(readableFinding('pyLabel: Unused property'), 'pyLabel: Unused property', 'other entries stay as they are');
});

import { whenTestRows } from './pega-authoring.ts';

test('When rule test rows: every clause tried both ways, values only from the condition ("is" / "is not" on distinct properties)', () => {
  const is = (property: string, value: string) => ({ property, op: 'is' as const, value });
  const show = (rows: ReturnType<typeof whenTestRows>) => rows!.map(row => `${row.inputs.map(([property, value]) => `${property}=${value}`).join(' ')} -> ${row.result}`);
  // All: everything met is true; each clause missed on its own is false.
  assert.deepEqual(show(whenTestRows({ match: 'all', when: [is('Difficulty', 'Advanced'), { property: 'Diet', op: 'isNot', value: 'Vegan' }] })), [
    '.Difficulty=Advanced .Diet=Not Vegan -> true',
    '.Difficulty=Not Advanced .Diet=Not Vegan -> false',
    '.Difficulty=Advanced .Diet=Vegan -> false',
  ]);
  // Any: each clause met on its own is true; none met is false.
  assert.deepEqual(show(whenTestRows({ match: 'any', when: [is('A', 'x'), is('B', 'y')] })), ['.A=x .B=Not y -> true', '.A=Not x .B=y -> true', '.A=Not x .B=Not y -> false']);
  // One clause: the two rows of Pega's when-rule-test example, whichever match.
  assert.deepEqual(show(whenTestRows({ match: 'any', when: [is('A', 'x')] })), ['.A=x -> true', '.A=Not x -> false']);
  // No guessing: other operators, groups, empty values, a property twice, too many clauses.
  assert.equal(whenTestRows({ match: 'all', when: [{ property: 'Servings', op: 'gt', value: '4' }] }), null);
  assert.equal(whenTestRows({ match: 'all', when: [{ match: 'any', when: [is('A', 'x')] }] }), null);
  assert.equal(whenTestRows({ match: 'all', when: [is('A', '')] }), null);
  assert.equal(whenTestRows({ match: 'all', when: [is('A', 'x'), is('.A', 'y')] }), null);
  assert.equal(whenTestRows({ match: 'all', when: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(name => is(name, 'x')) }), null);
  assert.equal(whenTestRows(undefined), null);
});

test('a When rule test with several inputs: one Decision assertion, each row the inputs then "Result" (decision-table-test shape)', () => {
  const condition = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }, { property: 'Diet', op: 'is' as const, value: 'Vegan' }] };
  const test = whenRuleTest({ className: 'Org-App-Work-Case', name: 'IsAdvancedVegan', condition });
  const assertion = test.pyExpectedResults[0];
  assert.deepEqual([assertion.pyAssertionType, assertion.pyAllowMultipleInputCombinations, assertion.pyPropertyType], ['Decision', 'true', 'Decision Result']);
  assert.equal(assertion.pyExpectedResults.length, 3);
  const first = assertion.pyExpectedResults[0];
  assert.equal(first.pyPageName, 'rowLevelPage');
  assert.deepEqual(first.pyExpectedResults.map(cell => [cell.pyPropertyName, cell.pyPropertyType, cell.pyPropertyMode, cell.pyExpectedValue]), [['.Difficulty', 'input', 'text', 'Advanced'], ['.Diet', 'input', 'text', 'Vegan'], ['Result', 'result', 'text', 'true']]);
  assert.equal(test.pyCleanUpTestData, 'true', 'Constellation apps: set explicitly (rules-rule-test-unit-case)');
  assert.match(test.pyDescription, /\.Difficulty, \.Diet/);
});

test('D4: a component of your own bound to a property: listed for Set up with its stated Pega type, never guessed', () => {
  const cls = 'MyOrg-App-Work-RecipeUpdate';
  const pkg = { format: 'constellation-studio/custom@1', id: 'chilli', name: 'Chilli heat meter', description: '', kind: 'react', markup: '', code: '', version: 1, sample: {},
    settings: [{ key: 'spiceLevel', label: 'Spice level (case property)', type: 'property', default: 'SpiceLevel', pegaType: 'Integer' }, { key: 'note', label: 'Note', type: 'property', default: 'SpiceNote' }] };
  const chilli = n('custom', { custom: { id: 'chilli', values: {} } } as never);
  const own = { ...design(chilli), custom: { chilli: pkg } } as never;
  const list = designProperties(own, cls);
  assert.deepEqual(list.map(item => [item.property, item.label, item.content.pyStringType]), [['SpiceLevel', 'Spice level', 'Integer']], 'the typed one only: the untyped one is reported by Set up, not created');
  assert.deepEqual(ownComponentProperties(own, chilli).map(item => [item.property, item.pegaType ?? '']), [['SpiceLevel', 'Integer'], ['SpiceNote', '']]);
  assert.equal(ownPropertyContent('SpiceLevel', 'Spice level', 'Decimal', cls)!.pyStreamName, 'pxNumber');
  assert.equal(ownPropertyContent('Details.Heat', 'Heat', 'Integer', cls), null, 'embedded');
});

test('D11: a republish keeps the view\'s settings, names every kept binding that differs from the design, and Reset applies the design', () => {
  const view = pegaView({ NumCols: '2', ruleClass: 'MyOrg-App-Work-RecipeUpdate', localeReference: '@LR X', template: 'Studio_Flows_StepV3',
    chilliSpiceLevel: '@P .SpiceLevel', chilliFieldLabel: 'Heat (renamed in App Studio)' }, []);
  const update = templateViewUpdate(view, { componentKey: 'Studio_Flows_StepV4', properties: [
    { name: 'chilliSpiceLevel', format: 'PROPERTY', defaultValue: '@P .HeatLevel' },
    { name: 'chilliFieldLabel', format: 'TEXT', defaultValue: 'Spiciness' },
  ] });
  const config = (JSON.parse(update.pxViewMetadata!) as { config: Record<string, unknown> }).config;
  assert.equal(config.chilliSpiceLevel, '@P .SpiceLevel', 'the view keeps its binding (an App Studio re-bind is respected)');
  assert.equal(config.chilliFieldLabel, 'Heat (renamed in App Studio)', 'a label changed in App Studio stays');
  assert.deepEqual(update.keptBindings, ['chilliSpiceLevel: the view keeps "@P .SpiceLevel", the design binds "@P .HeatLevel"'], 'but never silently');
  const reset = templateViewUpdate(view, { componentKey: 'Studio_Flows_StepV4', properties: [{ name: 'chilliSpiceLevel', format: 'PROPERTY', defaultValue: '@P .HeatLevel' }] }, {}, { resetSettings: true });
  assert.equal((JSON.parse(reset.pxViewMetadata!) as { config: Record<string, unknown> }).config.chilliSpiceLevel, '@P .HeatLevel');
});

test('a published Field is placed on Pega\'s own view: added to Fields with all three surfaces, or swapped where the property already is', async () => {
  const { fieldDisplayUpdate } = await import('./pega-authoring.ts');
  const meta = { type: 'View', name: 'UpdateCookingDetails', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'reference', config: { name: 'pyPrimaryFields', context: '.CookingDetails' } },
    { type: 'EmbeddedDataMulti', config: { pagelistValue: '@P .RecipeTags' } },
  ] }] };
  const view = { pxViewMetadata: JSON.stringify(meta), pxContextMetadata: JSON.stringify({ $properties: ['.Other'], $fields: [{ name: '.Other' }] }), contentRegions: ['Fields'], contentFields: [['CookingDetails', 'RecipeTags']] };
  const options = { property: 'HeatLevel', componentKey: 'Studio_Fields_ChilliHeatMeter', pegaType: 'Integer' as const, promptClass: 'MyOrg-DIYRecipe-Work-RecipeUpdate' };
  const added = fieldDisplayUpdate(view, options);
  assert.equal(added.problem, '');
  assert.equal(added.action, 'added');
  const fields = JSON.parse(added.update!.pxViewMetadata).children[0].children;
  assert.deepEqual(fields[2], { type: 'Studio_Fields_ChilliHeatMeter', config: { label: '@FL .HeatLevel', labelOption: 'default', value: '@P .HeatLevel' } });
  const content = (added.update!.pyContent[0] as { pyContent: Record<string, string>[] }).pyContent;
  assert.deepEqual(content.slice(0, 2), [{}, {}]);
  assert.equal(content[2].pxObjClass, 'Pega-UI-Content-Field-Integer');
  assert.equal(content[2].pyComponentName, 'Studio_Fields_ChilliHeatMeter');
  const context = JSON.parse(added.update!.pxContextMetadata!);
  assert.ok(context.$properties.includes('.HeatLevel') && context.$fields.some((field: { name: string }) => field.name === '.HeatLevel'));
  // Already on the view as Pega's Integer: keeps its place, only the component changes.
  const placed = { ...meta, children: [{ ...meta.children[0], children: [...meta.children[0].children, { type: 'Integer', config: { label: '@FL .HeatLevel', value: '@P .HeatLevel' } }] }] };
  const swapped = fieldDisplayUpdate({ ...view, pxViewMetadata: JSON.stringify(placed), contentFields: [['CookingDetails', 'RecipeTags', 'HeatLevel']] }, options);
  assert.equal(swapped.action, 'replaced');
  assert.deepEqual(swapped.update!.pyContent, [{ pyContent: [{}, {}, { pyComponentName: 'Studio_Fields_ChilliHeatMeter' }] }]);
  assert.equal(swapped.update!.pxContextMetadata, undefined);
  // Out of step: nothing is written.
  assert.match(fieldDisplayUpdate({ ...view, contentFields: [['CookingDetails']] }, options).problem, /lists 2 entries/);
  assert.match(fieldDisplayUpdate(view, { ...options, property: 'CookingDetails.Spice' }).problem, /not a property of the case itself/);
});

test('viewFieldEntries keeps a Currency field with its one-level pyNumberDisplay page (Blueprint view, 26.1.1)', async () => {
  const { viewFieldEntries } = await import('./pega-authoring.ts');
  const meta = { type: 'View', children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'Currency', config: { label: '@FL .PartsCost', value: '@P .PartsCost' } },
    { type: 'TextInput', config: { label: '@FL .Notes', value: '@P .Notes' } },
    { type: 'reference', config: { context: '.Estimate', name: 'pyPrimaryFields', type: 'view' } },
  ] }] };
  const text = [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyContent[3]:',
    '      - pxCreateDateTime: "2026-12-10T19:39:14.002Z"',
    '        pxObjClass: Pega-UI-Content-Field-Decimal-Currency',
    '        pyComponentName: Currency',
    '        pyFieldReference: PartsCost',
    '        pyValue: .PartsCost',
    '        pyNumberDisplay:',
    '          pxObjClass: Pega-UI-Content-Field-NumberDisplay',
    '          pyCurrencyISOCodeType: constant',
    '      - pxObjClass: Pega-UI-Content-Field-Text',
    '        pyComponentName: TextInput',
    '        pyFieldReference: Notes',
    '        pyValue: .Notes',
    '      - pxObjClass: Pega-UI-Content-Field-Data-Embedded',
    '        pyComponentName: reference',
    '        pyFieldReference: Estimate',
    '        pyDeep:',
    '          pyInner:',
    '            pyLeaf: x',
    'pyLabel: Record',
  ].join('\n');
  const entries = viewFieldEntries(text);
  assert.deepEqual([...entries.keys()].sort(), ['Notes', 'PartsCost'], 'a deeper page is still never copied in part');
  const parts = entries.get('PartsCost')!.content as unknown as Record<string, unknown>;
  assert.equal(parts.pyComponentName, 'Currency');
  assert.deepEqual(parts.pyNumberDisplay, { pxObjClass: 'Pega-UI-Content-Field-NumberDisplay', pyCurrencyISOCodeType: 'constant' });
  assert.equal((entries.get('Notes')!.content as Record<string, string>).pyValue, '.Notes', 'the field after the page is read normally');
});

test('embeddedFieldEntry keeps a Currency field\'s pyNumberDisplay page as it is (only text values are rewritten)', async () => {
  const { embeddedFieldEntry } = await import('./pega-authoring.ts');
  const entry = { meta: { type: 'Currency', config: { label: '@FL .PartsCost', value: '@P .PartsCost' } }, content: { pxObjClass: 'Pega-UI-Content-Field-Decimal-Currency', pyComponentName: 'Currency', pyFieldReference: 'PartsCost', pyValue: '.PartsCost', pyNumberDisplay: { pxObjClass: 'Pega-UI-Content-Field-NumberDisplay', pyCurrencyISOCodeType: 'constant' } } };
  const out = embeddedFieldEntry(entry as never, 'RepairEstimate', 'Org-App-Data-RepairEstimate');
  assert.equal(out.meta.config?.value, '@P .RepairEstimate.PartsCost');
  assert.equal(out.content.pyValue, '.RepairEstimate.PartsCost');
  assert.deepEqual((out.content as unknown as Record<string, unknown>).pyNumberDisplay, { pxObjClass: 'Pega-UI-Content-Field-NumberDisplay', pyCurrencyISOCodeType: 'constant' });
});

test('a republish moves the step\'s fields to the new release\'s own part, and only those Pega holds the way the studio reads them (live 2026-12-29)', () => {
  const field = (type: string, property: string) => ({ type, config: { value: `@P .${property}` } });
  const held = (type: string, property: string) => ({ pyComponentName: type, pyValue: `.${property}` });
  const metadata = JSON.stringify({ type: 'View', config: { template: 'Studio_Forms_ClaimV2' }, children: [
    { type: 'Region', name: 'Fields', children: [field('Studio_Fields_ClaimLevel', 'Level')] },
    { type: 'Region', name: 'A', children: [field('Studio_Fields_ClaimRating', 'Rating')] },
    { type: 'Region', name: 'B', children: [{ type: 'Group', children: [field('TextInput', 'Town'), field('Studio_Fields_ClaimLevel', 'Level')] }] },
    { type: 'Region', name: 'C', children: [field('Acme_Fields_Stars', 'Stars')] },
    { type: 'Region', name: 'D', children: [field('Studio_Fields_ClaimMood', 'Mood')] },
  ] });
  const stored = [
    { pyContent: [held('Studio_Fields_ClaimLevel', 'Level')] },
    { pyContent: [held('Studio_Fields_ClaimRating', 'Rating')] },
    { pyContent: [{ pyComponentName: 'Group', pyContent: [held('TextInput', 'Town'), held('Studio_Fields_ClaimLevel', 'Level')] }] },
    { pyContent: [held('Acme_Fields_Stars', 'Stars')] },
    { pyContent: [held('Integer', 'Mood')] },
  ];
  const entry = (type: string, property: string) => ({ meta: field(type, property), content: {} });
  const prefill = {
    A: entry('Studio_Fields_ClaimV2Rating', 'Rating'),
    B: { meta: { type: 'Group', children: [field('TextInput', 'Town'), field('Studio_Fields_ClaimV2Level', 'Level')] }, content: {} },
    C: entry('Studio_Fields_ClaimV2Stars', 'Stars'), D: entry('Studio_Fields_ClaimV2Mood', 'Mood'),
  };
  const out = renewCompanions({ pxViewMetadata: metadata, pyContent: [{}, {}, {}, {}, {}] }, stored, prefill, 'Studio_Forms_ClaimV2');
  assert.deepEqual(out.renewed, ['Rating', 'Level']);
  assert.deepEqual(out.left, ['.Mood (Studio_Fields_ClaimMood)'], 'Pega\'s own list says another control: not touched, named');
  assert.deepEqual(out.pyContent, [{}, { pyContent: [{ pyComponentName: 'Studio_Fields_ClaimV2Rating' }] }, { pyContent: [{ pyContent: [{}, { pyComponentName: 'Studio_Fields_ClaimV2Level' }] }] }, {}, {}]);
  const types = JSON.stringify(JSON.parse(out.pxViewMetadata).children);
  assert.match(types, /ClaimV2Rating.*ClaimV2Level.*Acme_Fields_Stars.*Studio_Fields_ClaimMood/, 'a Display as somebody chose in App Studio stays');
  // Already on this release, or the design's first release: nothing to do. A content list that cannot be read: nothing written.
  assert.deepEqual(renewCompanions({ pxViewMetadata: out.pxViewMetadata, pyContent: [] }, stored, { A: prefill.A }, 'Studio_Forms_ClaimV2').renewed, []);
  const unread = renewCompanions({ pxViewMetadata: metadata, pyContent: [] }, undefined, { A: prefill.A }, 'Studio_Forms_ClaimV2');
  assert.deepEqual([unread.pxViewMetadata, unread.renewed, unread.left], [metadata, [], ['.Rating (Studio_Fields_ClaimRating)']]);
});

test('samePart: only another release of the very same part, never a design whose name starts the same', () => {
  const next = 'Studio_Fields_ClaimV3Rating', template = 'Studio_Forms_ClaimV3';
  for (const before of ['Studio_Fields_ClaimRating', 'Studio_Fields_ClaimV2Rating']) assert.equal(samePart(before, next, template), true, before);
  for (const before of ['Studio_Fields_ClaimReviewRating', 'Studio_Fields_ClaimStars', 'Acme_Fields_ClaimRating', 'Studio_Fields_Claim', 'Rating']) assert.equal(samePart(before, next, template), false, before);
  assert.equal(samePart('Studio_Fields_SurveyorStars', 'Studio_Fields_SurveyV2Stars', 'Studio_Forms_SurveyV2'), false);
  assert.equal(samePart('Studio_Fields_AnyStars', 'Studio_Fields_V3Stars', 'Studio_Forms_V3'), false, 'a name that is only a number matches nothing');
  assert.deepEqual(mergeContentPatches([{ pyContent: [{ pyContent: [{ pyComponentName: 'X' }] }] }], [{ pyContent: [{ pyContent: [{ pyVisibility: 'y' }] }] }]), [{ pyContent: [{ pyContent: [{ pyComponentName: 'X', pyVisibility: 'y' }] }] }]);
});
