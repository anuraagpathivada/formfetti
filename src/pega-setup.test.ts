import { test } from 'node:test';
import assert from 'node:assert/strict';

test('choice fields with a data page get a checklist line (Pega\'s own field takes its choices from the property)', async () => {
  const { createDesign: create, createNode: make } = await import('./studio.ts');
  const radio = { ...make('radio'), text: 'Diet', property: 'Diet', options: { ...make('radio').options, dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' } };
  const plain = { ...make('select'), text: 'Plain', property: 'Plain' };
  const withChoices = { ...create('blank'), root: { ...make('column'), children: [radio, plain] } };
  const note = choiceSourceNote(withChoices);
  assert.match(note, /- Diet \(\.Diet\): D_DietList, value Code, label Name\./);
  assert.doesNotMatch(note, /Plain/);
  assert.match(note, /picklist source/);
  assert.equal(choiceSourceNote({ ...withChoices, root: { ...withChoices.root, children: [plain] } }), '');
});
import { bannerChecklist, bannerViewUpdate, choiceSourceNote, designBanner, placeFieldInPega, preferenceOf, setupInPega, unsubmittedFieldsNote } from './pega-setup.ts';
import { viewPropertySet as viewPropertySetOf } from './pega-authoring.ts';
import { callProblem } from './authoring-server.ts';
import type { AuthoringCall, SetupStep } from './pega-setup.ts';
import { cleanupChecklist, runWrite } from './pega-setup.ts';
import { createDesign, createNode, flatten } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';

const design: Design = { ...createDesign('application'), name: 'Rules live check', root: { ...createNode('column'), children: [
  { ...createNode('input'), text: 'Servings', property: 'Servings', rules: { check: { min: 1, max: 20 } } },
] } };
/** An apply after a preview with every write area ticked (nothing is written without a preview). */
const ALL: ReadonlySet<string> = new Set(['view', 'validation', 'tests', 'casepage']);
const viewRow = 'RULE-UI-VIEW MYORG-APP-WORK-CASE UPLOADPHOTOS #1';
const actionRow = 'RULE-OBJ-FLOWACTION MYORG-APP-WORK-CASE UPLOADPHOTOS #2';
const componentRow = (name: string) => `outcome: SUCCESS\n${list('', [`x,${name},null,Rule-UI-Component,null,CustomConstellation,"01-01-01",RULE-UI-COMPONENT ${name}`])}`;
const list = (_ruleType: string, rows: string[]) => `results[${rows.length}]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n${rows.map(row => `  ${row}`).join('\n')}`;

/**
 * Pega's rule store over a fake: every call still reaches `call` (and is recorded there), and a rule written through it
 * is found again by list-rules and reads back with what was written (get-rule), in the branch ruleset the write named.
 * D_pxRuleReview answers like 26.1.1 did for a clean rule.
 */
export function withRules(call: AuthoringCall, options: { review?: string; warnings?: string } = {}): AuthoringCall & { rules: Map<string, { ruleType: string; name: string; className: string; ruleSet: string; fields: Record<string, unknown> }> } {
  const rules = new Map<string, { ruleType: string; name: string; className: string; ruleSet: string; fields: Record<string, unknown> }>();
  const identity: Record<string, string> = { 'Rule-Obj-Property': 'pyPropertyName', 'Rule-Obj-Validate': 'pyActivityName', 'Rule-Obj-Report-Definition': 'pyStreamName', 'Rule-Declare-Pages': 'pyPageName', 'Rule-Obj-When': 'pyBlockName', 'Rule-Test-Unit-Case': 'pyPurpose', 'Rule-Obj-Activity': 'pyActivityName', 'Rule-Obj-Model': 'pyModelName', 'Rule-UI-View': 'pyRuleName', 'Rule-Obj-FlowAction': 'pyActionName', 'Rule-UI-Format': 'pyRuleName' };
  const wrapped = (async (name: string, args: Record<string, unknown>) => {
    // The authoring server's own guard in front of every call (2026-12-11: two writes it refuses were first seen live).
    const problem = callProblem(name, args);
    if (problem) throw new Error(`refused by the authoring server: ${problem} [${name} ${String(args.key ?? args.ruleType ?? '')}]`);
    const answer = await call(name, args);
    if (name === 'create-rule') {
      const content = JSON.parse(String(args.content)) as Record<string, unknown>;
      const ruleType = String(args.ruleType), ruleName = String(content[identity[ruleType]] ?? '');
      const className = String(content.pyClassName ?? '');
      // Pega derives a text property's entry code from its length (property skill: sTN256 / sTN0).
      // A prompt-list dropdown is stored as stN<length> (seen live 26.1.1, 2026-12-11, StudioQAMode).
      const derived = ruleType === 'Rule-Obj-Property' && content.pyStringType === 'Text' ? { pzEntryCode: `${content.pyTableOption === 'PromptList' ? 'stN' : 'sTN'}${content.pyMaxLength ?? ''}` } : {};
      rules.set(`${ruleType.toUpperCase()} ${className.toUpperCase()} ${ruleName.toUpperCase()} #NEW`, { ruleType, name: ruleName, className, ruleSet: `${args.ruleSet || 'App'}_Branch_${args.branchID}`, fields: { ...content, ...derived } });
      return options.warnings ?? answer;
    }
    if (name === 'update-rule') {
      const key = String(args.key);
      const before = rules.get(key);
      const base = /^RULE-[A-Z-]+ \S+ (\S+)/.exec(key)?.[1] ?? '';
      rules.set(key, { ruleType: before?.ruleType ?? '', name: before?.name ?? base, className: before?.className ?? '', ruleSet: `${/_Branch_/.test(before?.ruleSet ?? '') ? before!.ruleSet.split('_Branch_')[0] : 'App'}_Branch_${args.branchID}`, fields: { ...(before?.fields ?? {}), ...JSON.parse(String(args.updates)) } });
      return options.warnings ?? answer;
    }
    // Published components: Pega holds every one asked for.
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-Component') return componentRow(String(args.ruleName));
    if (name === 'list-rules') {
      const own = [...rules.entries()].filter(([, rule]) => rule.ruleType === args.ruleType && rule.name.toLowerCase() === String(args.ruleName ?? '').toLowerCase() && (!args.className || rule.className === args.className));
      if (own.length) return `results[${own.length}]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n${own.map(([key, rule]) => `  ${rule.name},${rule.name},${rule.className},${rule.ruleType},null,${rule.ruleSet},"01-01-01",${key}`).join('\n')}`;
    }
    if (name === 'get-rule' && rules.has(String(args.key))) {
      const rule = rules.get(String(args.key))!;
      const lines = Object.entries(rule.fields).filter(([, value]) => typeof value !== 'object').map(([field, value]) => `${field}: ${JSON.stringify(String(value))}`);
      // An activity's steps as Pega prints them (read live 2026-12-08): the call's datapageName as a quoted literal.
      const steps = Array.isArray(rule.fields.pySteps) ? rule.fields.pySteps as { pyStepsActivityName?: string; pyStepsCallParams?: Record<string, string> }[] : [];
      if (steps.length) lines.push(`pySteps[${steps.length}]:`, ...steps.flatMap(step => [`  - pyStepsActivityName: ${step.pyStepsActivityName}`, '    pyStepsCallParams:', `      datapageName: ${JSON.stringify(JSON.stringify(step.pyStepsCallParams?.datapageName ?? ''))}`]));
      return `${rule.ruleType ? '' : `${answer}\n`}${lines.join('\n')}\npyRuleSet: ${rule.ruleSet}`;
    }
    if (name === 'run-data-page' && args.dataPage === 'D_pxRuleReview') return options.review ?? 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[0]:';
    return answer;
  }) as AuthoringCall & { rules: typeof rules };
  wrapped.rules = rules;
  return wrapped;
}

/** A fake Pega: answers like the 26.1 tool did, records every call. */
function fakePega(appText: string, existingValidate = false, ruleSets: string[] = [...appText.matchAll(/pyBranchID: (\S+)/g)].map(match => `App_Branch_${match[1]}`), actionValidate = '', studioRuleText = 'pyDescription: Checks. Studio rows: 1 (.Servings)\npyValidations[1]:\n  - pyPropertyName: .Servings') {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const call: AuthoringCall = async (name, args) => {
    calls.push({ name, args });
    if (name === 'get-application') return `${appText}\nRuleSet: App`;
    if (name === 'search' && args.ruleType === 'Rule-RuleSet-Version') {
      const rows = ruleSets.filter(item => item.toLowerCase() === String(args.searchText).toLowerCase());
      return `results[${rows.length}]{item,insName}:\n${rows.map(item => `  ${item} 01-01-01,${item.toUpperCase()}!01-01-01`).join('\n')}`;
    }
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') return list('Rule-UI-View', [`Upload photos,UploadPhotos,MyOrg-App-Work-Case,Rule-UI-View,null,App,"01-01-01",${viewRow}`]);
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-FlowAction') return list('Rule-Obj-FlowAction', [`Upload photos,UploadPhotos,MyOrg-App-Work-Case,Rule-Obj-FlowAction,null,App,"01-01-01",${actionRow}`]);
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Validate') return list('Rule-Obj-Validate', existingValidate ? ['Studio checks,StudioChecksUploadPhotos,MyOrg-App-Work-Case,Rule-Obj-Validate,null,App_Branch_Studio,"01-01-01",RULE-OBJ-VALIDATE X #3'] : []);
    if (name === 'get-rule' && args.key === 'RULE-OBJ-VALIDATE X #3') return studioRuleText;
    if (name === 'get-rule' && args.key === actionRow) return `pyValidateActivity: ${actionValidate || '""'}\npyRuleSet: App`;
    if (name === 'get-rule') return `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'DefaultForm', ruleClass: 'MyOrg-App-Work-Case' }, children: [{ type: 'Region', name: 'Fields', children: [] }] }))}\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\npyRuleSet: App`;
    return 'ok';
  };
  return { call, calls };
}

test('Set up never writes a condition on the signed-in person (OperatorID) into Pega: the whole condition is left out', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const managers = { match: 'all' as const, when: [{ property: 'OperatorID.pyAccessGroup', op: 'is' as const, value: 'MotorClaims:ClaimsManager' }, { property: 'Servings', op: 'filled' as const }] };
  const field = flatten(design.root).find(node => node.property)!;
  const withOperator = { ...design, root: JSON.parse(JSON.stringify(design.root)) as typeof design.root };
  const target = flatten(withOperator.root).find(node => node.id === field.id)!;
  target.rules = { ...(target.rules ?? {}), visible: managers, readOnly: managers };
  await setupInPega(withRules(pega.call), { only: ALL, design: withOperator, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true });
  const sent = JSON.stringify(pega.calls.map(item => item.args));
  assert.ok(!/OperatorID/.test(sent), 'no OperatorID in any call');
  // Not cut down to the rest either ("manager AND Servings filled" is not "Servings filled").
  // A required field the exported app hides from some people: Pega's server check leaves it out (they could never fill it).
  const { designValidations, operatorGatedFields } = await import('./pega-authoring.ts');
  const { withoutOperatorRules } = await import('./pega-setup.ts');
  const required = { ...withOperator, root: JSON.parse(JSON.stringify(withOperator.root)) as typeof design.root };
  const gated = flatten(required.root).find(node => node.id === field.id)!;
  gated.required = true;
  gated.rules = { visible: managers };
  const prop = String(gated.property).replace(/^\./, '');
  assert.ok(designValidations(withoutOperatorRules(required)).some(item => JSON.stringify(item).includes(prop)), 'stripped alone, the field would be checked for everyone');
  assert.deepEqual([...operatorGatedFields(required)], [field.id]);
  assert.ok(!designValidations(withoutOperatorRules(required), operatorGatedFields(required)).some(item => JSON.stringify(item).includes(prop)), 'left out of the server check');
  const inLayout = { ...required, root: { ...required.root, children: [{ ...createNode('column'), rules: { readOnly: managers }, children: [{ ...gated, rules: undefined }] }] } } as typeof required;
  assert.deepEqual([...operatorGatedFields(inLayout)], [field.id], 'a layout locked by person counts too');
  const pega2 = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  gated.rules = { visible: managers };
  await setupInPega(withRules(pega2.call), { only: ALL, design: required, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true });
  assert.ok(!pega2.calls.some(item => /Rule-Obj-Validate/i.test(JSON.stringify(item.args)) && JSON.stringify(item.args).includes(prop)), 'Set up writes no check for it');
  assert.ok(!pega.calls.some(item => /create-rule|update-rule/.test(item.name) && /Rule-Obj-When/i.test(JSON.stringify(item.args)) && /Servings/.test(JSON.stringify(item.args))), 'no When rule from the cut-down condition');
});

test('branch preference and branches are read from get-application', () => {
  assert.deepEqual(preferenceOf('pxRecordManagementPreferences:\n  pyBranch: BP-1\n  pyBranchDevToggle: true\n  pyBranchList[1]:\n    - pyBranchID: BP-1'), { on: true, branch: 'BP-1', branches: ['BP-1'] });
  assert.deepEqual(preferenceOf('  pyBranch: ""\n  pyBranchDevToggle: false'), { on: false, branch: '', branches: [] });
});

test('set up in Pega: view, validate rule and flow action all in the chosen branch (Pega copies the view there, P-6), preference restored', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const steps = await setupInPega(withRules(pega.call), { only: ALL,
    design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true,
    template: { componentKey: 'Studio_Forms_Rules', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Servings' }, { name: 'SlotA', format: 'CONTENTPICKER' }] },
  });
  assert.deepEqual(steps.map(step => step.status), ['done', 'done', 'done', 'done'], JSON.stringify(steps));
  // The validate rule it created is in the hand-over list (F3).
  assert.equal(steps.at(-1)!.label, 'Created in Pega');
  assert.match(steps.at(-1)!.detail, /1 new rule in branch Studio:\n- RULE-OBJ-VALIDATE MYORG-APP-WORK-CASE STUDIOCHECKSUPLOADPHOTOS #NEW/);
  const names = pega.calls.map(item => item.name === 'run-data-page' ? `${item.name}:${item.args.dataPage}:${item.args.dataPage === 'D_pxUpdateBranchContext' ? Object.keys(JSON.parse(String(item.args.payload))).join(',') : item.args.payload}` : item.name === 'update-rule' || item.name === 'create-rule' ? `${item.name}:${item.args.branchID}` : item.name);
  assert.deepEqual(names, [
    // The branch's context first (methodology-rule-authoring SKILL.md:16-18).
    // The application can use the template (Component Not Found check), before anything else.
    // list-rules + get-rule: the template is there, and its settings are this design's.
    'get-application', 'list-rules', 'get-rule', 'search', 'run-data-page:D_pxBranchContext:{"branchID":"Studio"}', 'list-rules', 'get-rule',
    'run-data-page:D_pxSetBranchDevelopmentPreferences:{"BranchDevelopment":"true","Branch":"Studio"}', 'update-rule:Studio',
    // Each write: found again with list-rules, read back with get-rule(detail="full"), then Pega's rule review.
    'list-rules', 'get-rule', 'run-data-page:D_pxRuleReview:{"ruleInsKey":"RULE-UI-VIEW MYORG-APP-WORK-CASE UPLOADPHOTOS #1"}',
    // The view read again for fields left twice in "Additional fields" (none here, so no second write).
    'get-rule',
    'list-rules', 'get-rule', 'list-rules',
    'list-rules', 'create-rule:Studio',
    'list-rules', 'get-rule', 'run-data-page:D_pxRuleReview:{"ruleInsKey":"RULE-OBJ-VALIDATE MYORG-APP-WORK-CASE STUDIOCHECKSUPLOADPHOTOS #NEW"}',
    'update-rule:Studio',
    'list-rules', 'get-rule', 'run-data-page:D_pxRuleReview:{"ruleInsKey":"RULE-OBJ-FLOWACTION MYORG-APP-WORK-CASE UPLOADPHOTOS #2"}',
    // Completion recorded on the branch (SKILL.md:22-40); no task list was recorded, so none is cleared.
    'run-data-page:D_pxUpdateBranchContext:branchID,completedSummaryOperation,completedSummaryContent',
    'run-data-page:D_pxSetBranchDevelopmentPreferences:{"BranchDevelopment":"false"}',
  ]);
  const viewUpdate = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  assert.equal(JSON.parse(viewUpdate.pxViewMetadata).config.template, 'Studio_Forms_Rules');
  assert.deepEqual(viewUpdate.pyContent.map((entry: { pyName?: string }) => entry.pyName ?? '{}'), ['{}', 'SlotA']);
  const created = JSON.parse(pega.calls.find(item => item.name === 'create-rule')!.args.content as string);
  assert.equal(created.pyActivityName, 'StudioChecksUploadPhotos');
  const attach = pega.calls.filter(item => item.name === 'update-rule')[1];
  assert.equal(JSON.parse(attach.args.updates as string).pyValidateActivity, 'StudioChecksUploadPhotos');
});

test('a failed view stops the later writes; an existing validate rule that cannot be read is never replaced blindly', async () => {
  const pega = fakePega('  pyBranch: Studio\n  pyBranchDevToggle: true\n    - pyBranchID: Studio\n    - pyBranchID: BP-1', true);
  const failing: typeof pega.call = async (name, args) => { if (name === 'get-rule') throw new Error('Pega is asleep'); return pega.call(name, args); };
  const stoppedRun = await setupInPega(withRules(failing), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true });
  assert.equal(stoppedRun[0].status, 'failed');
  assert.match(stoppedRun[0].detail, /asleep/);
  assert.equal(stoppedRun.find(step => step.label === 'Validate rule')!.status, 'skipped', 'the view failed: server checks wait');
  assert.match(stoppedRun.find(step => step.label === 'Validate rule')!.detail, /Not run: an earlier change did not pass \(View UploadPhotos: Pega is asleep\)/);
  pega.calls.length = 0;
  const steps = await setupInPega(withRules(failing), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  // The studio's existing rule could not be read (every get-rule fails here): it is not replaced blindly.
  assert.ok(!pega.calls.some(item => item.name === 'update-rule' && item.args.listUpdateMode === 'replace'), 'not replaced unread');
  assert.ok(steps.some(step => step.status === 'todo' && /Not replaced: it has content that could not be read/.test(step.detail)));
  assert.ok(!pega.calls.some(item => item.name === 'create-rule'));
  const preferences = pega.calls.filter(item => item.name === 'run-data-page' && item.args.dataPage === 'D_pxSetBranchDevelopmentPreferences');
  assert.ok(!preferences.length || preferences.at(-1)!.args.payload === '{"BranchDevelopment":"true","Branch":"Studio"}', 'preference left on Studio');
  assert.ok(!pega.calls.some(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates))), 'nothing attached');
});

test('fields are checked as Pega\'s view skill does (list-rules by class and name), never created here: missing ones go on the developer checklist', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [...design.root.children, { ...createNode('textarea'), text: 'Chef notes', property: 'ChefNotes' }, { ...createNode('input'), text: 'Owner', property: 'OwnerName' }] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
  // Servings on the case class itself; OwnerName inherited from the case type's parent class (found through the stack).
  const asked: Record<string, unknown>[] = [];
  const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Obj-Property' && asked.push(args)
    ? (args.ruleName === 'Servings' && args.className === 'MyOrg-App-Work-Case' ? list('', ['Servings,Servings,MyOrg-App-Work-Case,Rule-Obj-Property,null,App,"01-01-01",RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE SERVINGS #1'])
      : args.ruleName === 'OwnerName' && args.ownership === 'stack' ? list('', ['Owner,OwnerName,MyOrg-App-Work,Rule-Obj-Property,null,App,"01-01-01",RULE-OBJ-PROPERTY MYORG-APP-WORK OWNERNAME #1', 'Owner,OwnerName,Other-App-Work,Rule-Obj-Property,null,Other,"01-01-01",X'])
      : args.ruleName === 'ChefNotes' && args.ownership === 'stack' ? list('', ['Notes,ChefNotes,Other-App-Work,Rule-Obj-Property,null,Other,"01-01-01",Y']) : 'outcome: EMPTY\nresults[0]:')
    : pega.call(name, args);
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', properties: true, conditions: false, validation: false });
  assert.equal(steps[0].label, 'Fields');
  assert.equal(steps[0].status, 'todo');
  assert.match(steps[0].detail, /Not in Pega yet: ChefNotes\. .*In Pega: Servings, OwnerName/, 'a property of an unrelated class does not count');
  assert.deepEqual(asked.filter(item => item.ruleName === 'Servings'), [{ ruleType: 'Rule-Obj-Property', className: 'MyOrg-App-Work-Case', ruleName: 'Servings', pageSize: 100 }]);
  assert.ok(!pega.calls.some(item => item.name === 'search' && item.args.ruleType === 'Rule-Obj-Property'), 'no text search for properties');
  assert.equal(pega.calls.filter(item => item.name === 'create-rule' || item.name === 'update-rule').length, 0, 'nothing written');
  const checklist = steps.at(-1)!;
  assert.equal(checklist.label, 'Developer checklist');
  assert.match(checklist.detail, /Chef notes \(\.ChefNotes\): Paragraph/);
});

test('a property whose type changed in Pega is named before anything is written; an unreadable or fitting one is not', async () => {
  const run = async (typeText: string) => {
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
    const value: Design = { ...design, root: { ...design.root, children: [{ ...createNode('date'), text: 'Start', property: 'Start' }] } };
    const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Obj-Property' ? list('', ['Start,Start,MyOrg-App-Work-Case,Rule-Obj-Property,null,App,"01-01-01",RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE START #1'])
      : name === 'get-rule' && String(args.key).startsWith('RULE-OBJ-PROPERTY') ? typeText : pega.call(name, args);
    return setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', properties: true, conditions: false, validation: false });
  };
  const steps = await run('pyPropertyMode: String\npyStringType: Integer');
  assert.match(steps.find(item => item.label === 'Field types')!.detail, /\.Start is a number in Pega, but the design's field holds a date\./);
  assert.match((await run('pyPropertyMode: PageList')).find(item => item.label === 'Field types')!.detail, /is a list in Pega/);
  assert.equal((await run('pyPropertyMode: String\npyStringType: Date')).find(item => item.label === 'Field types'), undefined);
  assert.equal((await run('')).find(item => item.label === 'Field types'), undefined);
});

test('a preview reads Pega and writes nothing; it lists each change with the tick that applies it', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const steps = await setupInPega(withRules(pega.call), { design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true, dryRun: true,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] } });
  assert.deepEqual(steps.map(step => [step.status, step.area]), [['planned', 'view'], ['planned', 'validation']]);
  assert.match(steps[1].detail, /Would create it with 1 check .*validate flow action UploadPhotos/);
  assert.ok(!pega.calls.some(item => ['create-rule', 'update-rule', 'run-pegaunits'].includes(item.name) || (item.name === 'run-data-page' && item.args.dataPage !== 'D_pxBranchContext')), 'a preview never writes or switches the branch');
});

test('a template switch and conditions together send one merged content-list patch', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [{ ...createNode('input'), text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } } }] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const call: AuthoringCall = async (name, args) => name === 'get-rule'
    ? `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { value: '@P .Reason' } }] }] }))}\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\n    pyContent[1]:\n      - pxObjClass: Pega-UI-Content-Field-Text\n        pyFieldReference: Reason\npyRuleSet: App`
    : pega.call(name, args);
  await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'SlotA', format: 'CONTENTPICKER' }] } });
  const updates = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  assert.deepEqual(updates.pyContent[0], { pyContent: [{ pyVisibilityOption: 'expression', pyVisibility: ".Decision == 'Rejected'" }] });
  assert.equal(updates.pyContent[1].pyName, 'SlotA');
  assert.match(JSON.parse(updates.pxViewMetadata).children[0].children[0].config.visibility, /^@E \.Decision == 'Rejected'$/);
});

test('data pages are checked, never created: missing ones go on the checklist, existing ones are reported', async () => {
  const src = (dataPage: string, fields: string[], parameters = '{}') => ({ dataPage, parameters, fields, labels: [], limit: 10, aggregate: 'count' as const });
  const value: Design = { ...design, root: { ...design.root, children: [
    { ...createNode('datatable'), text: 'Open recipes', source: src('D_OpenRecipesList', ['RecipeTitle']) },
    { ...createNode('list'), text: 'Known', source: src('D_RecipeList', ['RecipeTitle']) },
  ] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
  const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Declare-Pages'
    ? (args.ruleName === 'D_RecipeList' ? list('', ['Recipes,D_RecipeList,MyOrg-App-Data-Recipe,Rule-Declare-Pages,null,App,"01-01-01",RULE-DECLARE-PAGES D_RECIPELIST #1']) : 'results[0]:')
    : pega.call(name, args);
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'X', branch: 'Studio', dataPages: true, conditions: false, validation: false });
  assert.deepEqual(steps.map(step => `${step.label}: ${step.status}`), ['Data page D_OpenRecipesList: todo', 'Data page D_RecipeList: skipped', 'Developer checklist: todo']);
  assert.equal(pega.calls.filter(item => item.name === 'create-rule').length, 0);
  assert.match(steps.at(-1)!.detail, /D_OpenRecipesList: list of MyOrg-App-Work-Case, columns RecipeTitle/);
});

import { pegaUnitSummary } from './pega-setup.ts';

test('PegaUnit: tests go to the named test ruleset and run in the branch; without one, the step explains why', async () => {
  assert.deepEqual(pegaUnitSummary('fetchDateTime: "x"\nresultCount: 2\nsummary:\n  passed: 2\n  failed: 0\n  other: 0\ndata[2]:'), { passed: 2, failed: 0 });
  // Pega 26.1's real answer (2026-11-18, test in ruleset DIYRecipeTests)
  assert.deepEqual(pegaUnitSummary("fetchDateTime: \"2026-11-18T08:15:29.067Z\"\nresultCount: 1\nsummary:\n  passed: 1\n  failed: 0\n  other: 0\ndata[1]{label,purpose,result,elapsedTimeSeconds,ruleUnderTestType,isInactive,pxInsName,pzInsKey,createdBy,createdDateTime}:\n  D_StudioProbeRecipesList returns rows,TC_D_StudioProbeRecipesList_ReturnsRows,Passed,null,Rule-Declare-Pages,null,MYORG-DIYRECIPE-WORK-RECIPECAPTURE!TC_D_STUDIOPROBERECIPESLIST_RETURNSROWS,RULE-TEST-UNIT-CASE MYORG-DIYRECIPE-WORK-RECIPECAPTURE TC_D_STUDIOPROBERECIPESLIST_RETURNSROWS #20261118T081520.902 GMT,adaP,\"2026-11-18T08:15:20.902Z\"\n"), { passed: 1, failed: 0 });
  const src = { dataPage: 'D_OpenRecipesList', parameters: '{}', fields: ['RecipeTitle'], labels: [], limit: 10, aggregate: 'count' as const };
  const value: Design = { ...design, root: { ...design.root, children: [{ ...createNode('datatable'), text: 'Open', source: src }] } };
  const run = async (testRuleSet?: string, ruleSets = ['App_Branch_Studio', 'AppTests_Branch_Studio']) => {
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio', false, ruleSets);
    // D_OpenRecipesList exists in Pega: the studio tests it (it never creates data pages).
    const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Declare-Pages' ? (args.ruleName === 'D_OpenRecipesList' ? list('', ['Open,D_OpenRecipesList,MyOrg-App-Work-Case,Rule-Declare-Pages,null,App,"01-01-01",RULE-DECLARE-PAGES D_OPENRECIPESLIST #1']) : 'results[0]:') : name === 'run-pegaunits' ? 'summary:\n  passed: 1\n  failed: 0' : pega.call(name, args);
    const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'X', branch: 'Studio', dataPages: true, tests: true, testRuleSet, conditions: false, validation: false });
    return { steps, pega };
  };
  const withTests = await run('AppTests');
  const created = withTests.pega.calls.filter(item => item.name === 'create-rule');
  assert.deepEqual(created.map(item => item.args.ruleType), ['Rule-Test-Unit-Case'], 'only the test is created');
  const testRule = created.find(item => item.args.ruleType === 'Rule-Test-Unit-Case')!;
  assert.equal(testRule.args.ruleSet, 'AppTests');
  assert.equal(JSON.parse(testRule.args.content as string).pyPurpose, 'TC_D_OpenRecipesList_ReturnsRows');
  // One change, then its tests (methodology-rule-authoring SKILL.md:186-197): run right after the test is added.
  const row = withTests.steps.find(step => step.label === 'Data page D_OpenRecipesList')!;
  assert.match(row.detail, /added a test that it returns rows.*Ran the branch's tests: 1 passed, 0 failed/);
  assert.equal(withTests.steps.at(-1)!.label, 'Created in Pega', 'every created key is listed (AC4)');
  assert.match(withTests.steps.at(-1)!.detail, /RULE-TEST-UNIT-CASE MYORG-APP-WORK-CASE TC_D_OPENRECIPESLIST_RETURNSROWS #NEW/);
  const without = await run();
  assert.ok(!without.pega.calls.some(item => item.args.ruleType === 'Rule-Test-Unit-Case'));
  assert.match(without.steps.find(item => item.label === 'PegaUnit tests')!.detail, /test ruleset/);
  // The test's branch ruleset (AppTests_Branch_Studio) is missing: Pega would create it, so no test is added.
  const missing = await run('AppTests', ['App_Branch_Studio']);
  assert.ok(!missing.pega.calls.some(item => item.args.ruleType === 'Rule-Test-Unit-Case'));
  assert.match(missing.steps.find(item => item.label === 'PegaUnit tests')!.detail, /AppTests_Branch_Studio.*does not create rulesets/);
});

test('never creates a branch or ruleset: an unknown branch stops before any write', async () => {
  for (const app of ['  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1', '  pyBranch: ""\n  pyBranchDevToggle: false']) {
    const pega = fakePega(app);
    await assert.rejects(setupInPega(withRules(pega.call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', properties: true, dataPages: true, conditions: true, validation: true }), /does not create branches or rulesets/);
    assert.deepEqual(pega.calls.map(item => item.name), ['get-application'], 'only the read happened');
  }
});

test('never writes into a ruleset Pega would have to create: an empty branch stops before any write', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio', false, []);
  await assert.rejects(setupInPega(withRules(pega.call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true }), /App_Branch_Studio.*does not create rulesets/);
  assert.ok(!pega.calls.some(item => (['create-rule', 'update-rule'].includes(item.name) || (item.name === 'run-data-page' && !['D_pxBranchContext', 'D_pxRuleReview'].includes(String(item.args.dataPage))))), 'nothing written');
});

import { publishTargetProblem, rulesetVersionExists } from './pega-setup.ts';
import type { DxRequest } from './pega-setup.ts';
test('publish only into a ruleset version that already exists, checked with the person\'s own Pega sign-in', async () => {
  const call: AuthoringCall = async () => 'results[2]{item,insName}:\n  CustomConstellation 01-01-01,CUSTOMCONSTELLATION!01-01-01\n  CustomConstellation_Branch_X 01-01-01,X';
  assert.ok(await rulesetVersionExists(call, 'CustomConstellation', '01-01-01'));
  assert.ok(!await rulesetVersionExists(call, 'Custom', '01-01-01'), 'no prefix matches');
  const sent: unknown[] = [];
  // Pega 26.1's answer for "CustomConstellation" (2026-11-18, trimmed).
  const dx: DxRequest = async (path, init) => { sent.push([path, init?.method, JSON.parse(init?.body ?? '{}')]); return { status: 200, data: { resultCount: 2, data: [{ pzInsKey: 'RULE-RULESET-NAME CUSTOMCONSTELLATION' }, { pzInsKey: 'RULE-RULESET-VERSION CUSTOMCONSTELLATION 01-01-01' }] } }; };
  assert.equal(await publishTargetProblem(dx, 'CustomConstellation', '01-01-01'), '');
  assert.deepEqual(sent[0], ['data_views/D_pxAIAssistantRuleSearch', 'POST', { dataViewParameters: { searchText: 'CustomConstellation', targetSource: 'Rules', matchType: 'contains', pageSize: '200' } }]);
  assert.match(await publishTargetProblem(dx, 'CustomConstellation', '01-01-02'), /does not exist.*never creates rulesets/);
  assert.match(await publishTargetProblem(dx, 'Custom', '01-01-01'), /does not exist/, 'no prefix matches');
  const refused: DxRequest = async () => ({ status: 500, data: { errorDetails: [{ localizedValue: 'Rule retrieval could not be completed' }] } });
  assert.match(await publishTargetProblem(refused, 'CustomConstellation', '01-01-01'), /nothing was published \(Pega answered 500: Rule retrieval/);
  const failing: DxRequest = async () => { throw new Error('Pega is asleep'); };
  assert.match(await publishTargetProblem(failing, 'CustomConstellation', '01-01-01'), /nothing was published: Pega is asleep/);
});

test('preferenceOf reads branches from Pega\'s table form too', async () => {
  const { preferenceOf } = await import('./pega-setup.ts');
  const text = ['pxRecordManagementPreferences:', '  pyBranchDevToggle: false', '  pyBranch: ""', 'pxCurrentAppStack[2]:', '  - pyRAInsName: App!01.01.01',
    '    pyBranchList[2]{pzIndexOwnerKey,pyBranchID,pyEditAtRuntime}:', '      RULE-APPLICATION APP 01.01.01,StudioAuthoring,false', '      RULE-APPLICATION APP 01.01.01,BP-1,false',
    '  - pyRAInsName: Other!01.01', '    pyBranchList[0]:'].join('\n');
  assert.deepEqual(preferenceOf(text), { on: false, branch: '', branches: ['StudioAuthoring', 'BP-1'] });
});

test('fields of nested embedded pages are placed: each level\'s class is read from its property rule', async () => {
  const fieldNodes = [
    { ...createNode('input'), text: 'Cooking time', property: 'Cooking.Time' },
    { ...createNode('input'), text: 'Oven brand', property: 'Cooking.Oven.Brand' },
    { ...createNode('input'), text: 'Lost', property: 'Cooking.Missing.Field' },
    { ...createNode('input'), text: 'In a list', property: 'Recipes.Time' },
  ];
  const value: Design = { ...design, root: { ...design.root, children: fieldNodes } };
  const { slotNameOf } = await import('./studio.ts');
  const [SlotA, SlotB, SlotC, SlotD] = fieldNodes.map(node => slotNameOf(node.id));
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const views: Record<string, string> = { 'MyOrg-App-Work-Case': 'RULE-UI-VIEW MYORG-APP-WORK-CASE PYEDIT #1', 'MyOrg-App-Data-Cooking': 'RULE-UI-VIEW MYORG-APP-DATA-COOKING PYEDIT #1', 'MyOrg-App-Data-Oven': 'RULE-UI-VIEW MYORG-APP-DATA-OVEN PYEDIT #1' };
  const props: Record<string, string> = { 'MyOrg-App-Work-Case Cooking': 'MyOrg-App-Data-Cooking', 'MyOrg-App-Data-Cooking Oven': 'MyOrg-App-Data-Oven' };
  const editView = (field: string) => `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { label: `@FL .${field}`, value: `@P .${field}` } }] }] }))}\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\n    pyContent[1]:\n      - pxObjClass: Pega-UI-Content-Field-Text\n        pyComponentName: TextInput\n        pyFieldReference: ${field}\n        pyValue: .${field}`;
  let cookingLookups = 0;
  const call: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property' && args.ruleName === 'Cooking') cookingLookups++;
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View' && args.ruleName === 'pyEdit') return list('Rule-UI-View', views[args.className as string] ? [`Edit,pyEdit,${args.className},Rule-UI-View,null,App,"01-01-01",${views[args.className as string]}`] : []);
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property' && args.ruleName === 'Recipes') return list('Rule-Obj-Property', [`x,Recipes,${args.className},Rule-Obj-Property,null,App,"01-01-01",LIST MyOrg-App-Data-Cooking`]);
    if (name === 'get-rule' && String(args.key).startsWith('LIST ')) return `pyPageClass: ${String(args.key).slice(5)}\npyPropertyMode: PageList`;
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property') { const page = props[`${args.className} ${args.ruleName}`]; return list('Rule-Obj-Property', page ? [`x,${args.ruleName},${args.className},Rule-Obj-Property,null,App,"01-01-01",PROP ${page}`] : []); }
    if (name === 'get-rule' && String(args.key).startsWith('PROP ')) return `pyPageClass: ${String(args.key).slice(5)}\npyPropertyMode: Page`;
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE PYEDIT #1') return editView('Servings');
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-DATA-COOKING PYEDIT #1') return editView('Time');
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-DATA-OVEN PYEDIT #1') return editView('Brand');
    return pega.call(name, args);
  };
  const slot = (name: string, label: string) => ({ name, label, format: 'CONTENTPICKER', addTypeList: ['Fields'] });
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, slot(SlotA, 'Cooking time (.Cooking.Time)'), slot(SlotB, 'Oven brand (.Cooking.Oven.Brand)'), slot(SlotC, 'Lost (.Cooking.Missing.Field)'), slot(SlotD, 'In a list (.Recipes.Time)')] as never } });
  assert.equal(steps[0].status, 'done', JSON.stringify(steps));
  assert.match(steps[0].detail, /placed 2 fields/);
  assert.match(steps[0].detail, /add in App Studio: Cooking\.Missing\.Field \(its page is a list or is not in Pega\), Recipes\.Time \(its page is a list or is not in Pega\)/, 'a field inside a list is not placed');
  const updates = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const regions = JSON.parse(updates.pxViewMetadata).children as { name: string; children: { config: { value: string; label: string } }[] }[];
  assert.deepEqual(regions.find(region => region.name === SlotB)!.children[0].config, { label: '@FL .Cooking.Oven.Brand', value: '@P .Cooking.Oven.Brand' });
  const content = updates.pyContent as { pyName?: string; pyContent?: Record<string, string>[] }[];
  const brand = content.find(entry => entry.pyName === SlotB)!.pyContent![0];
  assert.deepEqual([brand.pyFieldReference, brand.pyValue, brand.pyPromptClass], ['Brand', '.Cooking.Oven.Brand', 'MyOrg-App-Data-Oven']);
  assert.equal(content.find(entry => entry.pyName === SlotA)!.pyContent![0].pyPromptClass, 'MyOrg-App-Data-Cooking');
  assert.equal(cookingLookups, 1, 'each page class is looked up once');
});

test('a property on no view gets Pega\'s field built from its own type (Pega\'s guide shapes); others are named', async () => {
  const fieldNodes = [
    { ...createNode('input'), text: 'Police report', property: 'PoliceReportNumber' },
    { ...createNode('checkbox'), text: 'Injured', property: 'WasAnyoneInjured' },
    { ...createNode('input'), text: 'Parts cost', property: 'PartsCost' },
    { ...createNode('date'), text: 'Settled on', property: 'SettlementDate' },
    { ...createNode('input'), text: 'Gone', property: 'NotThere' },
  ];
  const value: Design = { ...design, root: { ...design.root, children: fieldNodes } };
  const { slotNameOf } = await import('./studio.ts');
  const slots = fieldNodes.map(node => slotNameOf(node.id));
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  // Each property rule's type fields as get-rule(detail="full") showed them on 26.1.1 (Motor Claims, 2026-12-20).
  const rules: Record<string, string> = {
    PoliceReportNumber: 'pyPropertyMode: String\npyStringType: Text\npyStreamName: pxTextInput\npyTableOption: ""',
    WasAnyoneInjured: 'pyPropertyMode: String\npyStringType: TrueFalse\npyStreamName: pxCheckbox\npyTableOption: ""',
    PartsCost: 'pyPropertyMode: String\npyStringType: Decimal\npyStreamName: pxCurrency\npyTableOption: ""',
    SettlementDate: 'pyPropertyMode: String\npyStringType: Date\npyStreamName: pxDateTime\npyTableOption: ""',
  };
  const call: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View' && args.ruleName === 'pyEdit') return list('Rule-UI-View', []);
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property') return list('Rule-Obj-Property', rules[args.ruleName as string] ? [`x,${args.ruleName},${args.className},Rule-Obj-Property,null,App,"01-01-01",PROP ${args.ruleName}`] : []);
    if (name === 'get-rule' && String(args.key).startsWith('PROP ')) return rules[String(args.key).slice(5)];
    return pega.call(name, args);
  };
  const slot = (name: string, label: string) => ({ name, label, format: 'CONTENTPICKER', addTypeList: ['Fields'] });
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, ...fieldNodes.map((node, index) => slot(slots[index], `${node.text} (.${node.property})`))] as never } });
  assert.equal(steps[0].status, 'done', JSON.stringify(steps));
  assert.match(steps[0].detail, /placed 3 fields/);
  assert.match(steps[0].detail, /built from the property's own type \(no view had it yet\): \.PoliceReportNumber, \.WasAnyoneInjured, \.SettlementDate/);
  assert.match(steps[0].detail, /add in App Studio: PartsCost \(a currency: [^)]*\), NotThere \(not in Pega\)/);
  const updates = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const regions = JSON.parse(updates.pxViewMetadata).children as { name: string; children: Record<string, unknown>[] }[];
  const content = updates.pyContent as { pyName?: string; pyContent?: Record<string, unknown>[] }[];
  const at = (index: number) => ({ meta: regions.find(region => region.name === slots[index])!.children[0], content: content.find(entry => entry.pyName === slots[index])!.pyContent![0] });
  // As Pega saved .ApprovalThresholdExceeded on the Motor Claim's own pyEdit view (26.1.2, read 2027-01-01).
  const box = slots[fieldNodes.findIndex(node => node.property === 'WasAnyoneInjured')];
  assert.deepEqual(regions.find(region => region.name === box)!.children[0], { type: 'Checkbox', config: { caption: '@FL .WasAnyoneInjured', captionOption: 'default', falseLabel: '@L No', hideLabel: true, labelOption: 'default', trueLabel: '@L Yes', value: '@P .WasAnyoneInjured' } });
  assert.equal(content.find(entry => entry.pyName === box)!.pyContent![0].pxObjClass, 'Pega-UI-Content-Field-Boolean');
  // rules-rule-ui-view/examples/pxViewMetadata/text-input + pyContent/text-input, with this property.
  assert.deepEqual(at(0).meta, { type: 'TextInput', config: { value: '@P .PoliceReportNumber', label: '@FL .PoliceReportNumber', labelOption: 'default' } });
  assert.deepEqual(at(0).content, { pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyFieldReference: 'PoliceReportNumber', pyLabel: '.PoliceReportNumber', pyLabelOption: 'field', pyPromptClass: 'MyOrg-App-Work-Case', pyValue: '.PoliceReportNumber', pyValueWithoutAnnotation: '.PoliceReportNumber' });
  // examples/pxViewMetadata/date + pyContent/date.
  assert.deepEqual(at(3).meta, { type: 'Date', config: { value: '@P .SettlementDate', label: '@FL .SettlementDate', labelOption: 'default' } });
  assert.equal(at(3).content.pxObjClass, 'Pega-UI-Content-Field-Date');
  assert.equal(regions.find(region => region.name === slots[2])!.children.length, 0, 'the currency region stays empty');

  // review: a rich-text design on that text property gets Pega's RichText in the paragraph class (pyContent/richtext).
  const richNode = { ...createNode('richtext'), text: 'Police report', property: 'PoliceReportNumber' };
  const richSlot = slotNameOf(richNode.id);
  const pega2 = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const call2: AuthoringCall = async (name, args) => name === 'update-rule' || name === 'get-rule' && !String(args.key).startsWith('PROP ') || name === 'list-rules' && args.ruleType !== 'Rule-Obj-Property' && args.ruleName !== 'pyEdit' || !['list-rules', 'get-rule'].includes(name) ? pega2.call(name, args) : call(name, args);
  await setupInPega(withRules(call2), { only: ALL, design: { ...design, root: { ...design.root, children: [richNode] } }, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, slot(richSlot, 'Police report (.PoliceReportNumber)')] as never } });
  const richUpdates = JSON.parse(pega2.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const richEntry = (richUpdates.pyContent as { pyName?: string; pyContent?: Record<string, unknown>[] }[]).find(entry => entry.pyName === richSlot)!.pyContent![0];
  assert.deepEqual([richEntry.pyComponentName, richEntry.pxObjClass], ['RichText', 'Pega-UI-Content-Field-Text-Paragraph']);
});

test('propertyFieldEntry follows Pega\'s field-type table and builds nothing from a rule it could not read', async () => {
  const { propertyFieldEntry } = await import('./pega-authoring.ts');
  const kind = (rule: Record<string, string>, property = 'P') => { const { entry, reason } = propertyFieldEntry(property, 'C', { pyPropertyMode: 'String', pyStreamName: '', ...rule }); return entry ? `${entry.meta.type}/${entry.content.pxObjClass}` : `- ${reason}`; };
  assert.equal(kind({ pyStringType: 'Text', pyStreamName: 'pxTextArea' }), 'TextArea/Pega-UI-Content-Field-Text-Paragraph');
  assert.equal(kind({ pyStringType: 'Text', pyStreamName: 'pxRichTextEditor' }), 'RichText/Pega-UI-Content-Field-Text-Paragraph');
  assert.equal(kind({ pyStringType: 'Text', pyStreamName: 'pxEmail' }), 'Email/Pega-UI-Content-Field-Text-Email');
  assert.equal(kind({ pyStringType: 'Text', pyStreamName: 'pxURL' }), 'URL/Pega-UI-Content-Field-Text-URL');
  assert.equal(kind({ pyStringType: 'Integer', pyStreamName: 'pxInteger' }), 'Integer/Pega-UI-Content-Field-Integer');
  assert.equal(kind({ pyStringType: 'Decimal', pyStreamName: 'pxNumber' }), 'Decimal/Pega-UI-Content-Field-Decimal');
  assert.equal(kind({ pyStringType: 'DateTime', pyStreamName: 'pxDateTime' }), 'DateTime/Pega-UI-Content-Field-Date-Time');
  assert.match(kind({ pyStringType: 'Text', pyStreamName: 'pxPhone' }), /^- a phone number/);
  assert.match(kind({ pyStringType: 'Text', pyTableOption: 'PromptList' }), /^- a list of choices/);
  assert.match(kind({ pyPropertyMode: 'PageList' }), /^- a list of records/);
  assert.match(kind({ pyStringType: 'TimeOfDay' }), /^- type TimeOfDay/);
  // Fail closed (review): an unread rule, a missing type or control, other controls on numbers, Pega's own properties.
  assert.match(propertyFieldEntry('P', 'C', {}).reason!, /could not read its property type/);
  assert.match(propertyFieldEntry('P', 'C', { pyPropertyMode: 'String' }).reason!, /could not read its property type/);
  assert.match(propertyFieldEntry('P', 'C', { pyPropertyMode: 'String', pyStringType: 'Text' }).reason!, /could not read its property type/);
  assert.equal(propertyFieldEntry('P', 'C', { pyPropertyMode: 'String', pyStringType: 'Integer' }).entry?.meta.type, 'Integer', 'an Integer property without a control (StudioQARating, live)');
  assert.match(kind({ pyStringType: 'Decimal', pyStreamName: 'pxPercentage' }), /^- type Decimal shown as pxPercentage/);
  assert.match(kind({ pyStringType: 'Integer', pyStreamName: 'pxSlider' }), /^- type Integer shown as pxSlider/);
  assert.match(kind({ pyStringType: 'Text', pyStreamName: 'pxSomethingNew' }), /^- type Text shown as pxSomethingNew/);
  assert.match(kind({ pyStringType: 'Integer' }, 'pxUrgencyWork'), /^- Pega's own property/);
  const nested = propertyFieldEntry('Page.Leaf', 'PageClass', { pyPropertyMode: 'String', pyStringType: 'Text', pyStreamName: 'pxTextInput' }).entry!;
  assert.deepEqual([nested.content.pyFieldReference, nested.content.pyValue, nested.content.pyPromptClass, nested.meta.config!.value], ['Leaf', '.Page.Leaf', 'PageClass', '@P .Page.Leaf']);
});

test("hidden or read-only fields get a developer note: before '26 Pega does not submit their values", () => {
  const when = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }] };
  const shown = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), property: 'Servings' }] } };
  assert.equal(unsubmittedFieldsNote(shown), '');
  const hidden = { ...createDesign('blank'), root: { ...createNode('column'), children: [
    { ...createNode('input'), property: 'Servings', rules: { readOnly: when } },
    { ...createNode('card'), rules: { visible: when }, children: [{ ...createNode('date'), property: 'CookedOn' }] },
    { ...createNode('heading'), rules: { visible: when } },
  ] } };
  const note = unsubmittedFieldsNote(hidden);
  assert.match(note, /^\.Servings, \.CookedOn can be hidden or read-only/);
  assert.match(note, /before Infinity '26/);
  assert.match(note, /Properties to submit \(Data Transform\)/);
  assert.match(note, /one Set step per property, the property as Target and "" as Source/);
  assert.match(note, /Do not declare a field the form shows as editable, including one that is read-only only sometimes/, 'C6: Pega\'s rule');
});

// Pega's own step banner (26.1): read back live on 26.1.1 on 2026-11-26 from what App Studio writes for "Override case
// step instructions" → "Source from Library"; a Dynamic Text rule with "Display as message banner" showed as the banner.
test("step banner: the design's first Alert, its tone as Pega's message type", () => {
  const withAlert = (tone: StudioNode['tone']) => ({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('alert'), tone, text: 'Before you continue', detail: 'Check the photos.' }] } });
  assert.deepEqual(designBanner(withAlert('amber')), { title: 'Before you continue', text: 'Check the photos.', type: 'Caution' });
  assert.equal(designBanner(withAlert('green'))!.type, 'Good');
  assert.equal(designBanner(withAlert('neutral'))!.type, 'Information');
  assert.equal(designBanner({ ...createDesign('blank'), root: createNode('column') }), null);
});

test('step banner: the view points at the Dynamic Text rule like App Studio does (keeping its other settings)', () => {
  const view = { pxViewMetadata: JSON.stringify({ type: 'View', config: { template: 'DefaultForm', NumCols: '2' }, children: [] }), pxContextMetadata: JSON.stringify({ $properties: ['.A'], $paragraphs: [{ name: 'Other' }] }) };
  const update = bannerViewUpdate(view, 'StepBanner');
  assert.deepEqual([update.pyInstructions, update.pyInstructionsOption, update.pyInstructionsType], ['StepBanner', 'overridden', 'paragraph']);
  assert.deepEqual(JSON.parse(update.pxViewMetadata).config, { template: 'DefaultForm', NumCols: '2', instructions: '@PARAGRAPH StepBanner' });
  const context = JSON.parse(update.pxContextMetadata);
  assert.deepEqual(context.$paragraphs, [{ name: 'Other' }, { name: 'StepBanner' }]);
  assert.deepEqual(context.$properties, ['.A']);
  assert.deepEqual(JSON.parse(bannerViewUpdate({ ...view, pxContextMetadata: update.pxContextMetadata }, 'StepBanner').pxContextMetadata).$paragraphs, [{ name: 'Other' }, { name: 'StepBanner' }], 'no duplicate');
});

test('step banner checklist: only the steps still to do, with the text and type', () => {
  const banner = { title: 'Before you continue', text: 'Check the photos.', type: 'Caution' as const };
  const all = bannerChecklist(banner, 'UploadPhotos');
  assert.match(all, /Create new: name UploadPhotosBanner, text "Before you continue: Check the photos."/);
  assert.match(all, /Display as message banner" → Message type: Caution/);
  assert.match(all, /remove the Alert from the design and republish/);
  const linked = bannerChecklist(banner, 'UploadPhotos', { ruleName: 'MyBanner', linked: true });
  assert.doesNotMatch(linked, /Create new/);
  assert.match(linked, /^Pega's own banner[\s\S]*1\. Open MyBanner/);
  assert.equal(bannerChecklist(banner, 'UploadPhotos', { ruleName: 'MyBanner', linked: true, isBanner: true, messageType: 'Caution' }), "The step shows MyBanner as Pega's Caution banner.");
  // Seen live: the rule was an Information banner while the design's amber Alert suggests Caution.
  assert.match(bannerChecklist(banner, 'UploadPhotos', { ruleName: 'MyBanner', linked: true, isBanner: true, messageType: 'Information' }), /^The step shows MyBanner as Pega's Information banner\. The design's Alert suggests Caution/);
  assert.match(bannerChecklist(banner, 'UploadPhotos', { ruleName: 'MyBanner', exists: true }), /1\. MyBanner exists: Set up in Pega with this option points the step at it/);
});

test('set up in Pega: the banner option points the view at an existing Dynamic Text rule; it never creates one', async () => {
  const alertDesign: Design = { ...design, root: { ...design.root, children: [{ ...createNode('alert'), tone: 'amber', text: 'Heads up', detail: 'Check it.' }, ...design.root.children] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const call: AuthoringCall = async (name, args) => {
    if (name === 'search' && args.ruleType === 'Rule-UI-Paragraph') { pega.calls.push({ name, args }); return 'results[1]{item,insName,insKey}:\n  StepBanner,MYORG-APP-WORK-CASE!STEPBANNER,RULE-UI-PARAGRAPH MYORG-APP-WORK-CASE STEPBANNER #1'; }
    if (name === 'get-rule' && String(args.key).startsWith('RULE-UI-PARAGRAPH')) { pega.calls.push({ name, args }); return 'pyIsBanner: "false"'; }
    return pega.call(name, args);
  };
  const steps = await setupInPega(withRules(call), { only: ALL, design: alertDesign, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false, banner: 'StepBanner' });
  const view = steps.find(step => step.label.startsWith('View'))!;
  assert.equal(view.status, 'done', JSON.stringify(steps));
  assert.match(view.detail, /shows StepBanner as the step's instructions/);
  const update = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  assert.equal(update.pyInstructions, 'StepBanner');
  assert.equal(JSON.parse(update.pxViewMetadata).config.instructions, '@PARAGRAPH StepBanner');
  assert.ok(!pega.calls.some(item => item.name === 'create-rule'), 'no rule is created');
  const banner = steps.find(step => step.label === 'Step banner')!;
  assert.equal(banner.status, 'todo');
  assert.doesNotMatch(banner.detail, /Create new/);
  assert.match(banner.detail, /Open StepBanner .*Message type: Caution/);
});

// ── Optional: auto-save, Pega's case page widgets, existing Insights (shapes read live on 26.1.1, 2026-11-26) ──
import { caseUtilitiesUpdate, caseUtilityOf, contentListOf, designCaseWidgets, designInsightParts, insightChecklist, matchInsight } from './pega-setup.ts';

const caseRow = 'RULE-OBJ-CASETYPE MYORG-APP-WORK-CASE PYDEFAULT #1';
test('auto-save is read only: Pega\'s tool cannot change case types (Rule-Obj-CaseType is not a supported rule type), so a checklist line', async () => {
  const run = async (value: string, dryRun = false) => {
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
    const call: AuthoringCall = async (name, args) => {
      if (name === 'list-rules' && args.ruleType === 'Rule-Obj-CaseType') { pega.calls.push({ name, args }); return list('', [`Case,pyDefault,MyOrg-App-Work-Case,Rule-Obj-CaseType,null,App,"01-01-01",${caseRow}`]); }
      if (name === 'get-rule' && args.key === caseRow) { pega.calls.push({ name, args }); return `pyLabel: Case\npyEnableFormAutoSave: "${value}"`; }
      return pega.call(name, args);
    };
    const steps = await setupInPega(withRules(call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, autoSave: true, dryRun });
    return { steps, writes: pega.calls.filter(item => item.name === 'update-rule' || item.name === 'create-rule' || (item.name === 'run-data-page' && item.args.dataPage === 'D_pxSetBranchDevelopmentPreferences')) };
  };
  for (const dryRun of [false, true]) {
    const off = await run('false', dryRun);
    assert.deepEqual(off.steps.map(step => [step.label, step.status, step.area]), [['Auto-save', 'todo', undefined]]);
    assert.match(off.steps[0].detail, /cannot change case types.*App Studio → Case types → Case → Settings/);
    assert.equal(off.writes.length, 0, 'never written, not even the branch preference');
  }
  const on = await run('true');
  assert.equal(on.steps[0].status, 'skipped');
  assert.match(on.steps[0].detail, /Already on/);
  assert.equal(on.writes.length, 0);
});

const utilities = [{ type: 'FileUtility', config: { label: '@L Attachments', iconName: 'paper-clip' } }, { type: 'Followers', config: { label: '@L Followers', iconName: 'user-star' } }];
const detailsMeta = JSON.stringify({ type: 'View', config: { template: 'CaseView' }, children: [{ name: 'Summary', type: 'Region', children: [] }, { name: 'Utilities', type: 'Region', children: utilities }] });
const detailsText = (meta = detailsMeta, content = true) => [`pxViewMetadata: ${JSON.stringify(meta)}`, `pxDependencies: ${JSON.stringify(JSON.stringify({ components: ['FileUtility', 'Followers'] }))}`, `pxContextMetadata: ${JSON.stringify('{"$properties":[]}')}`,
  ...(content ? ['pyContent[2]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Summary', '    pyContent[0]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Utilities',
    '    pyContent[2]{pxObjClass,pyComponentName,pyDisplayLabel,pyLabel,pxIcon,pyPromptClass}:', '      Pega-UI-Content-Widget,FileUtility,FileUtility,Attachments,paper-clip,MyOrg-App-Work-Case', '      Pega-UI-Content-Widget,Followers,Followers,Followers,user-star,MyOrg-App-Work-Case'] : ['pyDisplayMode: clone']),
  'pyRuleSet: App'].join('\n');

test('case page widgets: the design\'s attachments and related cases map to Pega\'s utilities; the rest go on the checklist', () => {
  const value: Design = { ...createDesign('blank'), root: { ...createNode('column'), children: [createNode('attachments'), createNode('relatedcases'), createNode('pulse'), createNode('input')] } };
  const found = designCaseWidgets(value);
  assert.deepEqual(found.widgets.map(widget => widget.type), ['FileUtility', 'RelatedCases']);
  assert.equal(found.others.length, 1);
  assert.match(found.others[0], /Pulse/);
  assert.deepEqual(designCaseWidgets(design), { widgets: [], others: [] });
});

test('case page widgets: Case hierarchy is written as App Studio wrote it, read back live on 26.1.1 (2026-12-21)', () => {
  // Type, label and icon exactly as Pega's own code has them: changing any of them breaks what Pega draws.
  assert.deepEqual(caseUtilityOf.casehierarchy, { type: 'CaseHierarchy', label: 'Case hierarchy', icon: 'folder-nested', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } });
  assert.deepEqual(caseUtilityOf.attachments, { type: 'FileUtility', label: 'Attachments', icon: 'paper-clip' });
  const value: Design = { ...createDesign('blank'), root: { ...createNode('column'), children: [createNode('casehierarchy')] } };
  const found = designCaseWidgets(value);
  assert.deepEqual(found.widgets, [{ type: 'CaseHierarchy', label: 'Case hierarchy', icon: 'folder-nested', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } }]);
  assert.deepEqual(found.others, [], 'no longer a checklist line');
  // A widget entry with its icon in pyContent, as for Attachments.
  const view = { pxViewMetadata: detailsMeta, pxDependencies: JSON.stringify({ components: ['FileUtility', 'Followers'] }), pxContextMetadata: '{"$properties":[]}', content: contentListOf(detailsText()), className: 'MyOrg-App-Work-Case' };
  const result = caseUtilitiesUpdate(view, found.widgets);
  assert.equal(result.reason, '');
  assert.deepEqual([result.added, result.present], [['Case hierarchy'], []]);
  const update = result.update as { pxViewMetadata: string; pyContent: unknown[]; pxDependencies: string };
  const region = JSON.parse(update.pxViewMetadata).children[1];
  // A view with a content list: Pega rebuilds its metadata from the list on save, as { label, iconName } (live 2026-12-21).
  assert.deepEqual(region.children, [...utilities, { type: 'CaseHierarchy', config: { label: '@L Case hierarchy', iconName: 'folder-nested' } }]);
  // The case page as Pega keeps it (no content list): exactly App Studio's entry, read back live 2026-12-21.
  const page = caseUtilitiesUpdate({ ...view, content: null }, found.widgets).update as { pxViewMetadata: string };
  assert.deepEqual(JSON.parse(page.pxViewMetadata).children[1].children, [...utilities, { type: 'CaseHierarchy', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } }]);
  assert.deepEqual(update.pyContent, [{}, { pyContent: [{}, {}, { pxObjClass: 'Pega-UI-Content-Widget', pyComponentName: 'CaseHierarchy', pyDisplayLabel: 'CaseHierarchy', pyLabel: 'Case hierarchy', pxIcon: 'folder-nested', pyPromptClass: 'MyOrg-App-Work-Case' }] }]);
  assert.deepEqual(JSON.parse(update.pxDependencies).components, ['FileUtility', 'Followers', 'CaseHierarchy']);
  // Already on the case page: nothing to write.
  const withIt = JSON.stringify({ ...JSON.parse(detailsMeta), children: [{ name: 'Summary', type: 'Region', children: [] }, { name: 'Utilities', type: 'Region', children: [...utilities, { type: 'CaseHierarchy', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } }] }] });
  assert.deepEqual(caseUtilitiesUpdate({ ...view, pxViewMetadata: withIt, content: null }, found.widgets), { update: null, added: [], present: ['Case hierarchy'], reason: '' });
});

test('case page widgets: content list read in both forms; only missing widgets are appended, by position', () => {
  assert.deepEqual(contentListOf(detailsText()), [{ name: 'Summary', count: 0 }, { name: 'Utilities', count: 2 }]);
  assert.equal(contentListOf(detailsText(detailsMeta, false)), null);
  assert.deepEqual(contentListOf('pyContent[2]{pxObjClass,pyName}:\n  Pega-UI-Content-Region,A\n  Pega-UI-Content-Region,B'), [{ name: 'A', count: 0 }, { name: 'B', count: 0 }]);
  const widgets = [{ type: 'FileUtility', label: 'Attachments', icon: 'paper-clip' }, { type: 'RelatedCases', label: 'Related cases' }];
  const view = { pxViewMetadata: detailsMeta, pxDependencies: JSON.stringify({ components: ['FileUtility', 'Followers'] }), pxContextMetadata: '{"$properties":[]}', content: contentListOf(detailsText()), className: 'MyOrg-App-Work-Case' };
  const result = caseUtilitiesUpdate(view, widgets);
  assert.equal(result.reason, '');
  assert.deepEqual([result.added, result.present], [['Related cases'], ['Attachments']]);
  const update = result.update as { pxViewMetadata: string; pyContent: unknown[]; pxDependencies: string; pxContextMetadata: string };
  const region = JSON.parse(update.pxViewMetadata).children[1];
  assert.deepEqual(region.children.map((child: { type: string }) => child.type), ['FileUtility', 'Followers', 'RelatedCases'], 'existing kept in place');
  assert.deepEqual(region.children[2].config, { label: '@L Related cases' });
  assert.deepEqual(update.pyContent, [{}, { pyContent: [{}, {}, { pxObjClass: 'Pega-UI-Content-Widget', pyComponentName: 'RelatedCases', pyDisplayLabel: 'RelatedCases', pyLabel: 'Related cases', pyPromptClass: 'MyOrg-App-Work-Case' }] }]);
  assert.deepEqual(JSON.parse(update.pxDependencies).components, ['FileUtility', 'Followers', 'RelatedCases']);
  assert.equal(update.pxContextMetadata, '{"$properties":[]}');
  // Already there: nothing to write.
  assert.deepEqual(caseUtilitiesUpdate(view, [widgets[0]]), { update: null, added: [], present: ['Attachments'], reason: '' });
  // A case page with no content list (pyDisplayMode clone; Pega draws it from its metadata, live 2026-12-05): the
  // metadata (and dependencies) only.
  const page = caseUtilitiesUpdate({ ...view, content: null }, widgets);
  assert.equal(page.reason, '');
  const pageUpdate = page.update as Record<string, string>;
  assert.ok(!('pyContent' in pageUpdate), 'no content list written');
  assert.deepEqual(JSON.parse(pageUpdate.pxViewMetadata).children[1].children.map((child: { type: string }) => child.type), ['FileUtility', 'Followers', 'RelatedCases']);
  assert.match(caseUtilitiesUpdate({ ...view, content: null }, widgets, 'A').reason, /no region A/);
  // Out of step: never written.
  assert.match(caseUtilitiesUpdate({ ...view, content: [{ name: 'Summary', count: 0 }, { name: 'Utilities', count: 1 }] }, widgets).reason, /2 widgets in its metadata and 1/);
  assert.match(caseUtilitiesUpdate(view, widgets, 'A').reason, /no region A/);
});

test('set up in Pega: case page widgets go into pyDetails and pyUtilities together; a case page without a content list gets its metadata only', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [createNode('attachments'), createNode('relatedcases'), createNode('casehierarchy'), createNode('pulse')] } };
  const utilitiesMeta = JSON.stringify({ type: 'View', config: { template: 'OneColumnPage' }, children: [{ name: 'A', type: 'Region', children: utilities }] });
  const utilitiesText = () => detailsText(utilitiesMeta).replace('pyContent[2]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Summary\n    pyContent[0]:\n', 'pyContent[1]:\n').replace('pyName: Utilities', 'pyName: A');
  const run = async (detailsContent: boolean, dryRun = false) => {
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
    const call: AuthoringCall = async (name, args) => {
      if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') { pega.calls.push({ name, args }); return list('', [`x,${args.ruleName},MyOrg-App-Work-Case,Rule-UI-View,null,App,"01-01-01",RULE-UI-VIEW MYORG-APP-WORK-CASE ${args.ruleName} #1`]); }
      if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyDetails #1') { pega.calls.push({ name, args }); return detailsText(detailsMeta, detailsContent); }
      if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyUtilities #1') { pega.calls.push({ name, args }); return utilitiesText(); }
      return pega.call(name, args);
    };
    const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, caseWidgets: true, dryRun });
    return { steps, writes: pega.calls.filter(item => item.name === 'update-rule') };
  };
  const ok = await run(true);
  assert.deepEqual(ok.steps.map(step => [step.label, step.status]), [['Case page widgets', 'done'], ['Other case widgets', 'todo']], JSON.stringify(ok.steps));
  assert.deepEqual(ok.writes.map(item => [item.args.key, item.args.branchID, item.args.listUpdateMode]), [['RULE-UI-VIEW MYORG-APP-WORK-CASE pyDetails #1', 'Studio', 'patch'], ['RULE-UI-VIEW MYORG-APP-WORK-CASE pyUtilities #1', 'Studio', 'patch']], 'copied into the chosen branch (P-6)');
  const details = JSON.parse(ok.writes[0].args.updates as string);
  assert.deepEqual(details.pyContent, [{}, { pyContent: [{}, {}, { pxObjClass: 'Pega-UI-Content-Widget', pyComponentName: 'RelatedCases', pyDisplayLabel: 'RelatedCases', pyLabel: 'Related cases', pyPromptClass: 'MyOrg-App-Work-Case' }, { pxObjClass: 'Pega-UI-Content-Widget', pyComponentName: 'CaseHierarchy', pyDisplayLabel: 'CaseHierarchy', pyLabel: 'Case hierarchy', pxIcon: 'folder-nested', pyPromptClass: 'MyOrg-App-Work-Case' }] }]);
  assert.deepEqual(JSON.parse(details.pxViewMetadata).children[1].children.slice(2), [{ type: 'RelatedCases', config: { label: '@L Related cases' } }, { type: 'CaseHierarchy', config: { label: '@L Case hierarchy', iconName: 'folder-nested' } }]);
  assert.match(ok.steps[0].detail, /Related cases, Case hierarchy/);
  assert.match(ok.steps[0].detail, /not show Case hierarchy on mobile/);
  const utilitiesUpdate = JSON.parse(ok.writes[1].args.updates as string);
  assert.equal(utilitiesUpdate.pyContent.length, 1);
  assert.deepEqual(JSON.parse(utilitiesUpdate.pxViewMetadata).children[0].children.map((child: { type: string }) => child.type), ['FileUtility', 'Followers', 'RelatedCases', 'CaseHierarchy']);
  assert.deepEqual(JSON.parse(utilitiesUpdate.pxViewMetadata).children[0].children[3], { type: 'CaseHierarchy', config: { label: '@L Case hierarchy', iconName: 'folder-nested' } }, 'pyUtilities: the shape Pega rebuilt from its content list live');
  assert.match(ok.steps[1].detail, /Pulse/);
  assert.doesNotMatch(ok.steps[1].detail, /Case hierarchy/, 'no longer on the checklist');
  // pyDetails as Pega stores a Constellation case page (no pyContent; Pega draws it from pxViewMetadata, live 2026-12-05).
  const clone = await run(false);
  assert.equal(clone.writes.length, 2, 'both views written');
  assert.equal(clone.steps[0].status, 'done');
  const cloneDetails = JSON.parse(clone.writes[0].args.updates as string);
  assert.ok(!('pyContent' in cloneDetails), 'the case page gets its metadata only');
  assert.deepEqual(JSON.parse(cloneDetails.pxViewMetadata).children[1].children.map((child: { type: string }) => child.type), ['FileUtility', 'Followers', 'RelatedCases', 'CaseHierarchy']);
  assert.deepEqual(JSON.parse(cloneDetails.pxViewMetadata).children[1].children[3], { type: 'CaseHierarchy', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } }, 'the case page: App Studio\'s own entry');
  const preview = await run(true, true);
  assert.deepEqual([preview.steps[0].status, preview.steps[0].area], ['planned', 'casepage']);
  assert.equal(preview.writes.length, 0);
});

test('set up in Pega: case page widgets are written only when "the case page" is ticked; the Case hierarchy note only when Set up adds it, also in the preview', async () => {
  const followers = { type: 'Followers', config: { label: '@L Followers', iconName: 'user-star' } };
  const hierarchy = { type: 'CaseHierarchy', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } };
  const meta = (region: string, children: unknown[]) => JSON.stringify(region === 'A'
    ? { type: 'View', config: { template: 'OneColumnPage' }, children: [{ name: 'A', type: 'Region', children }] }
    : { type: 'View', config: { template: 'CaseView' }, children: [{ name: 'Summary', type: 'Region', children: [] }, { name: 'Utilities', type: 'Region', children }] });
  const run = async (kinds: string[], have: unknown[], only: ReadonlySet<string>, dryRun = false) => {
    const value: Design = { ...design, root: { ...design.root, children: kinds.map(kind => createNode(kind as StudioNode['kind'])) } };
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
    const call: AuthoringCall = async (name, args) => {
      if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') { pega.calls.push({ name, args }); return list('', [`x,${args.ruleName},MyOrg-App-Work-Case,Rule-UI-View,null,App,"01-01-01",RULE-UI-VIEW MYORG-APP-WORK-CASE ${args.ruleName} #1`]); }
      if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyDetails #1') { pega.calls.push({ name, args }); return detailsText(meta('Utilities', have), false); }
      if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyUtilities #1') { pega.calls.push({ name, args }); return detailsText(meta('A', have), false); }
      return pega.call(name, args);
    };
    const steps = await setupInPega(withRules(call), { only, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, caseWidgets: true, dryRun });
    return { steps, writes: pega.calls.filter(item => item.name === 'update-rule') };
  };
  const note = /Pega does not show Case hierarchy on mobile\./;
  // Not ticked: nothing reaches pyDetails or pyUtilities.
  const unticked = await run(['attachments', 'casehierarchy'], [followers], new Set(['view', 'validation', 'tests']));
  assert.deepEqual(unticked.steps.map(step => [step.label, step.status]), [['Case page widgets', 'skipped']], JSON.stringify(unticked.steps));
  assert.equal(unticked.writes.length, 0, 'no update-rule without the case page tick');
  // Ticked, with Case hierarchy added: the note.
  const both = await run(['attachments', 'casehierarchy'], [followers], ALL);
  assert.equal(both.steps[0].status, 'done');
  assert.equal(both.writes.length, 2);
  assert.match(both.steps[0].detail, note);
  // Attachments only: no note.
  const attachments = await run(['attachments'], [followers], ALL);
  assert.equal(attachments.steps[0].status, 'done');
  assert.match(attachments.steps[0].detail, /Added Pega's Attachments/);
  assert.doesNotMatch(attachments.steps[0].detail, /Case hierarchy|mobile|proven live/);
  // Case hierarchy already on the case page: only Attachments is added, no note.
  const present = await run(['attachments', 'casehierarchy'], [followers, hierarchy], ALL);
  assert.equal(present.steps[0].status, 'done');
  assert.match(present.steps[0].detail, /Added Pega's Attachments to/);
  assert.doesNotMatch(present.steps[0].detail, /Case hierarchy|mobile|proven live/);
  // The preview (dry run) says it before anything is written.
  const preview = await run(['attachments', 'casehierarchy'], [followers], ALL, true);
  assert.deepEqual([preview.steps[0].status, preview.steps[0].area], ['planned', 'casepage']);
  assert.match(preview.steps[0].detail, note);
  assert.equal(preview.writes.length, 0);
});

test('insights: each chart and KPI gets the existing Insight whose label shares most words with its title', () => {
  const insights = ['Recipes Captured by Difficulty Level', 'Recipe Completeness Score Analysis', 'Recipes by Cuisine Type Distribution', 'Recipe Capture'].map(label => ({ label }));
  assert.equal(matchInsight('Recipes per cuisine', insights)!.label, 'Recipes by Cuisine Type Distribution');
  assert.deepEqual(matchInsight('Difficulty of captured recipes', insights), { label: 'Recipes Captured by Difficulty Level', shared: ['recipe', 'captured', 'difficulty'] });
  assert.equal(matchInsight('Monthly revenue', insights), null);
  const value: Design = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('chart'), text: 'Recipes by cuisine' }, { ...createNode('stat'), text: '12', detail: 'Monthly revenue' }] } };
  assert.deepEqual(designInsightParts(value), [{ kind: 'chart', title: 'Recipes by cuisine' }, { kind: 'stat', title: 'Monthly revenue' }]);
  const checklist = insightChecklist('MyOrg-DIYRecipe-Work-RecipeCapture', designInsightParts(value), insights, true);
  assert.match(checklist, /Chart "Recipes by cuisine": closest Insight "Recipes by Cuisine Type Distribution".*Add → Insights/);
  assert.match(checklist, /KPI "Monthly revenue": no Insight fits\. Create one: App Studio → Explore Data → RecipeCapture/);
  assert.match(checklist, /never creates Insights/);
});

test('set up in Pega: Insights are only read (case type first, then the whole app), never written', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [{ ...createNode('chart'), text: 'Recipes by cuisine' }] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
  const call: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-Insight') { pega.calls.push({ name, args }); return args.className ? 'results[0]:' : list('', ['Recipes by Cuisine Type Distribution,8f2a-guid,MyOrg-App-Work-Case,Rule-UI-Insight,null,App,"01-01-01",RULE-UI-INSIGHT X']); }
    return pega.call(name, args);
  };
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, insights: true });
  assert.deepEqual(steps.map(step => [step.label, step.status]), [['Insights', 'todo']]);
  assert.match(steps[0].detail, /none for this case type.*Recipes by Cuisine Type Distribution/);
  assert.deepEqual(pega.calls.filter(item => item.name === 'list-rules').map(item => item.args.className ?? 'all'), ['MyOrg-App-Work-Case', 'all']);
  assert.ok(!pega.calls.some(item => (['create-rule', 'update-rule'].includes(item.name) || (item.name === 'run-data-page' && !['D_pxBranchContext', 'D_pxRuleReview'].includes(String(item.args.dataPage))))), 'nothing written');
});

test('tables with selection or a bulk action get Pega\'s bulk action steps on the Set up checklist', async () => {
  const { bulkActionChecklist } = await import('./pega-setup.ts');
  const { createDesign: create, createNode: make } = await import('./studio.ts');
  const design = create('blank');
  design.root.children = [];
  assert.equal(bulkActionChecklist(design), '');
  const source = { dataPage: 'D_CaseList', parameters: '{}', fields: ['pyID'], labels: [], limit: 10, aggregate: 'count' as const };
  design.root.children = [{ ...make('datatable'), text: 'Open cases', source: { ...source, bulk: { label: 'Close selected', kind: 'stage' as const, id: 'ALT3' } } }];
  const text = bulkActionChecklist(design);
  assert.match(text, /Open cases \(D_CaseList; studio bulk action: move to stage ALT3, custom\)/);
  assert.match(text, /Allow bulk actions/);
  assert.match(text, /returns pyID/);
  assert.match(text, /same stage or step/);
  assert.match(text, /up to 250 rows/);
});

test('a table bound to a page list: Pega level, its own editable table, and Set up lists the App Studio steps', async () => {
  const { createDesign: create, createNode: make } = await import('./studio.ts');
  const { editableTableChecklist } = await import('./pega-setup.ts');
  const { partLevel } = await import('./pega-support.ts');
  const design = create('application');
  const table = { ...make('datatable'), text: 'Ingredients', property: 'Ingredients' };
  const sourced = { ...make('datatable'), text: 'Cases', property: 'Ingredients', source: { dataPage: 'D_pyMyWorkList', parameters: '{}', fields: ['pyID'], labels: ['ID'], limit: 25, aggregate: 'count' as const } };
  design.root = { ...design.root, children: [table, sourced] };
  const steps = editableTableChecklist(design, 'UploadRecipePhotos');
  assert.match(steps, /region "Ingredients \(\.Ingredients\)" → Add → Fields → Ingredients .* click its name \(not the gear\) → Mode: Editable, Display as: Table/);
  assert.equal(steps.match(/^\d\./gm)?.length, 1); // a table with a data page reads it, it is not the editable list
  assert.equal(partLevel(table).level, 'pega');
  assert.notEqual(partLevel(sourced).level, 'pega');
  assert.equal(editableTableChecklist({ ...design, root: { ...design.root, children: [] } }, 'X'), '');
});

test('a map bound to a property: Pega level, its own region (Pega\'s Location field read-only with its map)', async () => {
  const { createDesign, createNode, templateRegions } = await import('./studio.ts');
  const { partLevel, pegaSupport } = await import('./pega-support.ts');
  const map = { ...createNode('map'), text: 'Pickup point', property: 'PickupLocation' };
  const design = createDesign('application');
  design.root = { ...design.root, children: [map, { ...createNode('map'), text: 'Unbound' }] };
  const regions = templateRegions(design).filter(region => region.kind === 'map');
  assert.deepEqual(regions.map(region => region.label), ['Pickup point (.PickupLocation)']);
  assert.equal(partLevel(map).level, 'pega');
  assert.equal(pegaSupport({ ...createNode('map') }).level, 'needs');
  assert.equal(pegaSupport(map).level, 'needs');
});

test('Set up never replaces a validate rule it did not create: the studio rule is saved but not attached, with the chaining steps', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio', false, undefined, 'MyOwnChecks');
  const steps = await setupInPega(withRules(pega.call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  const attachCalls = pega.calls.filter(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates)));
  assert.deepEqual(attachCalls, [], 'the flow action is not changed');
  const todo = steps.find(step => step.status === 'todo');
  assert.match(todo!.detail, /already validates with MyOwnChecks \(not created by the studio\): it is left as it is.*pyAddValidates.*StudioChecksUploadPhotos/);
  // The preview says the same before anything is written.
  const preview = await setupInPega(fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio', false, undefined, 'MyOwnChecks').call, { design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true, dryRun: true });
  assert.match(preview.find(step => /Validate rule/.test(step.label))!.detail, /not attach it: Flow action UploadPhotos already validates with MyOwnChecks/);
});

test('with no checks left, Set up detaches its own validate rule from the flow action', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio', false, undefined, 'StudioChecksUploadPhotos');
  const none = { ...design, root: { ...design.root, children: [{ ...createNode('input'), text: 'Notes', property: 'Notes' }] } };
  const steps = await setupInPega(withRules(pega.call), { only: ALL, design: none, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  const detach = pega.calls.find(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates)));
  assert.equal(JSON.parse(detach!.args.updates as string).pyValidateActivity, '');
  assert.match(steps.find(step => step.status === 'done')!.detail, /No longer validates with StudioChecksUploadPhotos/);
});

test('Set up places fields only in field regions, never in the region of a bound display the template does not draw', async () => {
  const { slotNameOf, createNode: make } = await import('./studio.ts');
  const { placeableFieldRegions } = await import('./pega-setup.ts');
  const metric = { ...make('metric'), text: 'Servings', property: 'Servings' };
  const field = { ...make('input'), text: 'Title', property: 'RecipeTitle' };
  const withBoth: Design = { ...design, root: { ...design.root, children: [metric, field] } };
  const properties = [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: slotNameOf(metric.id), label: 'Servings (.Servings)', format: 'CONTENTPICKER' }, { name: slotNameOf(field.id), label: 'Title (.RecipeTitle)', format: 'CONTENTPICKER', addTypeList: ['Fields'] }];
  assert.deepEqual([...placeableFieldRegions(properties as never, withBoth)], [[slotNameOf(field.id), 'RecipeTitle']]);
});

test('Set up never touches an inherited flow action (a rule of another class with the same name)', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Obj-FlowAction'
    ? list('Rule-Obj-FlowAction', ['Upload photos,UploadPhotos,MyOrg-App-Work,Rule-Obj-FlowAction,null,App,"01-01-01",RULE-OBJ-FLOWACTION MYORG-APP-WORK UPLOADPHOTOS #9'])
    : pega.call(name, args);
  const steps = await setupInPega(withRules(call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  assert.ok(!pega.calls.some(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates))), 'the parent class\'s flow action is not changed');
  assert.ok(steps.some(step => step.status === 'failed' && /No flow action named UploadPhotos/.test(step.detail)));
});

test('a rule in another ruleset is not saved into a branch ruleset that does not exist (Pega would create it)', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const call: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Obj-FlowAction'
    ? list('Rule-Obj-FlowAction', [`Upload photos,UploadPhotos,MyOrg-App-Work-Case,Rule-Obj-FlowAction,null,OtherRS,"01-01-01",${actionRow}`])
    : pega.call(name, args);
  const steps = await setupInPega(withRules(call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  assert.ok(!pega.calls.some(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates))), 'the flow action is not saved');
  assert.ok(steps.some(step => step.status === 'failed' && /ruleset OtherRS.*OtherRS_Branch_Studio.*does not create rulesets/.test(step.detail)), JSON.stringify(steps));
});

test('developerAdditions compares with the studio\'s own record, in both list forms', async () => {
  const { developerAdditions } = await import('./pega-setup.ts');
  const own = 'pyDescription: Checks. Studio rows: 1 (.Servings)\npyValidations[1]:\n  - pyPropertyName: .Servings';
  assert.equal(developerAdditions(own), '');
  // A check removed from the design: the studio's own earlier row is not someone else's.
  assert.equal(developerAdditions('pyDescription: x Studio rows: 2 (.Servings, .Old)\npyValidations[2]:\n  - pyPropertyName: .Servings\n  - pyPropertyName: .Old'), '');
  assert.equal(developerAdditions(own + '\n  - pyPropertyName: ".Budget"'), 'rows for .Budget');
  assert.equal(developerAdditions(own + '\n  - pyPropertyName: .Servings'), '2 rows where the studio wrote 1');
  assert.equal(developerAdditions('pyDescription: x Studio rows: 1 (.Servings)\npyValidations[2]{pxListSubscript,pyPropertyName}:\n  1,.Servings\n  2,.Budget'), 'rows for .Budget');
  assert.equal(developerAdditions(own + '\npyAddValidates[1]:\n  - pyRuleName: TheirChecks'), '1 chained validate rule');
});

test('the studio\'s own validate rule is replaced in place, and detached when the design has no checks left', async () => {
  const pega = fakePega('  pyBranch: Studio\n  pyBranchDevToggle: true\n    - pyBranchID: Studio\n    - pyBranchID: BP-1', true, undefined, 'StudioChecksUploadPhotos');
  await setupInPega(withRules(pega.call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  assert.ok(pega.calls.some(item => item.name === 'update-rule' && item.args.listUpdateMode === 'replace'), 'replaced in place');
  const none = { ...design, root: { ...design.root, children: [{ ...createNode('input'), text: 'Notes', property: 'Notes' }] } };
  const again = fakePega('  pyBranch: Studio\n  pyBranchDevToggle: true\n    - pyBranchID: Studio\n    - pyBranchID: BP-1', true, undefined, 'StudioChecksUploadPhotos');
  const steps = await setupInPega(withRules(again.call), { only: ALL, design: none, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  const detach = again.calls.find(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates)));
  assert.equal(JSON.parse(detach!.args.updates as string).pyValidateActivity, '', JSON.stringify(steps));
  // With a developer's row in it, neither happens.
  const theirs = fakePega('  pyBranch: Studio\n  pyBranchDevToggle: true\n    - pyBranchID: Studio\n    - pyBranchID: BP-1', true, undefined, 'StudioChecksUploadPhotos', 'pyDescription: Studio rows: 1 (.Servings)\npyValidations[2]:\n  - pyPropertyName: .Servings\n  - pyPropertyName: .Budget');
  const kept = await setupInPega(withRules(theirs.call), { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true });
  assert.ok(!theirs.calls.some(item => item.name === 'update-rule' && item.args.listUpdateMode === 'replace'));
  assert.ok(kept.some(step => step.status === 'todo' && /rows for \.Budget/.test(step.detail)));
});

test('P12: properties the design only reads, with the reason; its own fields are left out', async () => {
  const { designReadProperties } = await import('./pega-setup.ts');
  const reason = { ...createNode('input'), text: 'Reason', property: 'Reason', rules: { visible: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }, { property: 'Reason', op: 'filled' as const }] } } };
  const heading = { ...createNode('heading'), text: 'Recipe {.RecipeTitle}' };
  const table = { ...createNode('datatable'), text: 'Similar', source: { dataPage: 'D_Similar', parameters: '{"Cuisine": "@P .Cooking.Cuisine"}', fields: ['A'], labels: [], limit: 10, aggregate: 'count' as const } };
  const read = designReadProperties({ ...createDesign('blank'), root: { ...createNode('column'), children: [reason, heading, table] } });
  assert.deepEqual(read, [
    { property: 'Decision', reasons: ['read by "shown when" on Reason'] },
    { property: 'RecipeTitle', reasons: ['in the text of Recipe'] },
    { property: 'Cooking.Cuisine', reasons: ['a parameter of D_Similar on Similar'] },
  ]);
});

test('P12: Set up adds what the design only reads to the view as hidden fields, only properties Pega has; a preview says why', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [
    { ...createNode('input'), text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }, { property: 'Ghost', op: 'filled' }] } } },
    { ...createNode('heading'), text: 'About {.Cooking.Time}' },
    { ...createNode('heading'), text: 'Listed {.Recipes.Time}' },
    { ...createNode('heading'), text: 'Score {.Score}, tags {.Tags}, case {.pyID}' },
  ] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  // Properties found as Pega's view skill looks them up: list-rules by class and exact name.
  const props: Record<string, string> = { 'MyOrg-App-Work-Case Decision': 'PROP DECISION', 'MyOrg-App-Data-Cooking Time': 'PROP TIME', 'MyOrg-App-Work-Case Score': 'PROP SCORE', 'MyOrg-App-Work-Case Tags': 'PROP TAGS', 'MyOrg-App-Work-Case Cooking': 'PROP COOKING', 'MyOrg-App-Work-Case Recipes': 'PROP RECIPES' };
  const call: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property') {
      const key = props[`${args.className} ${args.ruleName}`];
      return list('Rule-Obj-Property', key ? [`x,${args.ruleName},${args.className},Rule-Obj-Property,null,App,"01-01-01",${key}`] : []);
    }
    // Probe 7 proved a hidden text field: only String/Text properties get one (review: lists, pages, other types do not).
    if (name === 'get-rule' && (args.key === 'PROP DECISION' || args.key === 'PROP TIME')) return 'pyPropertyMode: String\npyStringType: Text';
    if (name === 'get-rule' && args.key === 'PROP SCORE') return 'pyPropertyMode: String\npyStringType: Integer';
    if (name === 'get-rule' && args.key === 'PROP TAGS') return 'pyPropertyMode: PageList\npyPageClass: MyOrg-App-Data-Tag';
    if (name === 'get-rule' && args.key === 'PROP COOKING') return 'pyPageClass: MyOrg-App-Data-Cooking\npyPropertyMode: Page';
    if (name === 'get-rule' && args.key === 'PROP RECIPES') return 'pyPageClass: MyOrg-App-Data-Cooking\npyPropertyMode: PageList';
    if (name === 'get-rule' && args.key === viewRow) return `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [{ type: 'TextInput', config: { value: '@P .Reason' } }] }] }))}\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\n    pyContent[1]:\n      - pxObjClass: Pega-UI-Content-Field-Text\n        pyFieldReference: Reason\npyRuleSet: App`;
    return pega.call(name, args);
  };
  const preview = await setupInPega(withRules(call), { design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: false, dryRun: true });
  assert.equal(preview[0].status, 'planned');
  assert.match(preview[0].detail, /adds hidden fields .*\.Decision \(read by "shown when" on Reason\), \.Cooking\.Time \(in the text of About\)/);
  assert.match(preview[0].detail, /not added as hidden fields: \.Ghost \(not in Pega\), \.Recipes\.Time \(its page is a list or is not in Pega\)/);
  assert.match(preview[0].detail, /\.Score \(type Integer: only text properties are added as hidden fields/);
  assert.match(preview[0].detail, /\.Tags \(type PageList/);
  assert.doesNotMatch(preview[0].detail, /\.pyID/, 'the case info is never a hidden field');
  assert.ok(!pega.calls.some(item => item.name === 'update-rule'), 'a preview writes nothing');
  await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: false });
  const updates = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const fields = JSON.parse(updates.pxViewMetadata).children[0].children as { config: Record<string, unknown> }[];
  assert.deepEqual(fields.map(field => field.config.value), ['@P .Reason', '@P .Decision', '@P .Cooking.Time']);
  assert.deepEqual(fields.slice(1).map(field => field.config.visibility), [false, false]);
  const region = updates.pyContent[0].pyContent as Record<string, string>[];
  assert.equal(region[0].pyVisibilityOption, 'expression', 'the condition on the existing field');
  assert.deepEqual([region[1].pyFieldReference, region[1].pyPromptClass, region[1].pyVisibilityOption], ['Decision', 'MyOrg-App-Work-Case', 'never']);
  assert.deepEqual([region[2].pyFieldReference, region[2].pyPromptClass, region[2].pyValue], ['Time', 'MyOrg-App-Data-Cooking', '.Cooking.Time']);
  // Already in the view (a second run): nothing is added again.
  const again = viewPropertySetOf(updates.pxViewMetadata);
  assert.ok(again.has('Decision') && again.has('Cooking.Time'));
});

// ── 2a: every write checked Pega's way ──
import { checkedWrite, checkOutcome, propertyRow } from './pega-setup.ts';

test('a write is found again with list-rules, read back with get-rule(detail="full") and reviewed with D_pxRuleReview', async () => {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
  const store = withRules(pega.call);
  const content = { pyPropertyName: 'Servings', pyLabel: 'Servings', pyClassName: 'MyOrg-App-Work-Case', pyPropertyMode: 'String', pyStringType: 'Integer' };
  const check = await checkedWrite(store, 'create-rule', { ruleType: 'Rule-Obj-Property', branchID: 'Studio', ruleSet: 'App', changeDescription: 'x', content: JSON.stringify(content) }, { ruleType: 'Rule-Obj-Property', className: 'MyOrg-App-Work-Case', name: 'Servings', sent: content, branch: 'Studio' });
  assert.deepEqual(check, { key: 'RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE SERVINGS #NEW', problems: [], warnings: [], review: [], text: check.text });
  assert.deepEqual(pega.calls.slice(-3).map(item => [item.name, item.args.detail ?? item.args.dataPage ?? item.args.ruleName]), [['list-rules', 'Servings'], ['get-rule', 'full'], ['run-data-page', 'D_pxRuleReview']]);
  assert.deepEqual(checkOutcome(check), { status: 'done', note: 'Top-level values read back as sent.' });
});

test('Pega\'s write warnings flag a write (never "done"); rule-review notes alone keep it "done", shown; a read-back difference fails it', async () => {
  const content = { pyPropertyName: 'Servings', pyLabel: 'Servings', pyClassName: 'MyOrg-App-Work-Case' };
  const args = { ruleType: 'Rule-Obj-Property', branchID: 'Studio', ruleSet: 'App', changeDescription: 'x', content: JSON.stringify(content) };
  const target = { ruleType: 'Rule-Obj-Property', className: 'MyOrg-App-Work-Case', name: 'Servings', sent: content, branch: 'Studio' };
  const warned = await checkedWrite(withRules(fakePega('').call, { warnings: 'status: created\nwarnings[1]:\n  - Label looks generated', review: 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[1]:\n  - pyDescription: Add a description' }), 'create-rule', args, target);
  const flagged = checkOutcome(warned);
  assert.equal(flagged.status, 'todo');
  assert.match(flagged.note, /Top-level values read back as sent\. Pega's warnings: Label looks generated\. Pega's rule review: pyDescription: Add a description\./);
  // The notes Pega's rule review gave on correct rules live (26.1.1, 2026-12-11, docs/qa/setup-smoke-live.md): done, with
  // every note in the row's words.
  const review = 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[2]:\n  - pxWarningSeverity: 2\n    pxWarningMessage: These properties are not optimized: .StudioSmokeText.  Displaying them may result in poor performance.\n    pxWarningName: Not optimized for reporting\n  - pxWarningSeverity: 3\n    pxWarningMessage: You should create a test case for this rule to identify any regression issues that might occur when this rule is modified.\n    pxWarningName: Pega Unit Warning';
  const noted = checkOutcome(await checkedWrite(withRules(fakePega('').call, { review }), 'create-rule', args, target));
  assert.equal(noted.status, 'done');
  assert.match(noted.note, /^Top-level values read back as sent\. Pega's rule review: Not optimized for reporting \(These properties are not optimized\): \.StudioSmokeText\.  Displaying them may result in poor performance; Pega Unit Warning: You should create a test case for this rule/);
  const other = await checkedWrite(withRules(fakePega('').call), 'create-rule', args, { ...target, sent: { ...content, pyLabel: 'Not what Pega kept' } });
  assert.equal(checkOutcome(other).status, 'failed');
  assert.match(checkOutcome(other).note, /Top-level values read back differently: pyLabel reads "Servings"/);
  const lost = await checkedWrite(fakePega('').call, 'create-rule', args, target);
  assert.match(lost.problems[0], /not found again with list-rules/);
  // The rule review is read only: when it cannot run, the write is flagged, not failed.
  const store = withRules(fakePega('').call);
  const partly: AuthoringCall = async (name, a) => name === 'run-data-page' && a.dataPage === 'D_pxRuleReview' ? Promise.reject(new Error('404 Not Found')) : store(name, a);
  const outcome = checkOutcome(await checkedWrite(partly, 'create-rule', args, target));
  assert.equal(outcome.status, 'todo');
  assert.match(outcome.note, /rule review could not run \(404 Not Found\)/);
});

test('a property inherited from a parent class counts; one of an unrelated class does not', async () => {
  const answers: Record<string, string> = {
    own: 'results[0]:',
    stack: list('', ['A,Notes,MyOrg-App-Work,Rule-Obj-Property,null,App,"01-01-01",K1', 'B,Notes,Other-Work,Rule-Obj-Property,null,O,"01-01-01",K2', 'C,Notes,@baseclass,Rule-Obj-Property,null,Pega-RULES,"01",K3']),
  };
  const call: AuthoringCall = async (_name, args) => args.ownership === 'stack' ? answers.stack : answers.own;
  assert.equal((await propertyRow(call, 'MyOrg-App-Work-Case', 'Notes'))?.insKey, 'K1', 'the closest class first');
  answers.stack = list('', ['B,Notes,Other-Work,Rule-Obj-Property,null,O,"01-01-01",K2']);
  assert.equal(await propertyRow(call, 'MyOrg-App-Work-Case', 'Notes'), undefined);
});

test('the banner\'s Dynamic Text rule: with several versions in the search, Pega\'s tool resolves the effective one', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [{ ...createNode('alert'), text: 'Check the photos', tone: 'amber' }] } };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const call: AuthoringCall = async (name, args) => {
    if (name === 'search' && args.ruleType === 'Rule-UI-Paragraph') return 'results[2]{item,insName,insKey}:\n  StepBanner,MYORG-APP-WORK-CASE!STEPBANNER,RULE-UI-PARAGRAPH MYORG-APP-WORK-CASE STEPBANNER #A\n  StepBanner,MYORG-APP-WORK-CASE!STEPBANNER,RULE-UI-PARAGRAPH MYORG-APP-WORK-CASE STEPBANNER #B';
    if (name === 'get-rule-resolve-handle') { pega.calls.push({ name, args }); return 'pyIsBanner: "true"\npyMessageType: Caution'; }
    return pega.call(name, args);
  };
  const steps = await setupInPega(withRules(call), { design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false, banner: 'StepBanner', dryRun: true });
  assert.deepEqual(pega.calls.filter(item => item.name === 'get-rule-resolve-handle').map(item => item.args), [{ pzInsKey: 'RULE-UI-PARAGRAPH MYORG-APP-WORK-CASE STEPBANNER #A', detail: 'full' }]);
  assert.match(steps.find(step => step.label === 'Step banner')!.detail, /StepBanner/);
});

// ── 2c: Set up creates the rules a design needs (plan E1 steps 1-4, 6, 7, 9-12) ──

/** Pega's guides as get-skill returns them: each lists its examples (read live, 26.1.1). */
const GUIDES: Record<string, string> = {
  'methodology-rule-authoring': '# Rule Authoring — General Guide',
  'rules-rule-obj-property': ['stub', 'text-textarea', 'paragraph-rich-text', 'dropdown-promptlist', 'currency', 'percentage', 'email', 'phone', 'url', 'integer', 'date-only', 'date-time', 'time-only'].map(name => `| \`rules-rule-obj-property/examples/${name}\` |`).join('\n'),
  'rules-rule-obj-report-definition': '| `rules-rule-obj-report-definition/examples/stub` |',
  'rules-rule-declare-pages': '| `rules-rule-declare-pages/examples/stub` |\n| `rules-rule-declare-pages/examples/pyDataSourceList/report-definition` |',
  'rules-rule-test-unit-case': '| `rules-rule-test-unit-case/examples/data-page-list-test` |\n| `rules-rule-test-unit-case/examples/when-rule-test` |',
  'rules-rule-obj-when': '| `rules-rule-obj-when/examples/stub` |',
};
/** A Pega with the guides, no properties of its own unless named, a test ruleset and the given branch context. */
function creatingPega(options: { properties?: string[]; dataPages?: string[]; whens?: string[]; context?: string; tests?: string; guides?: Record<string, string> } = {}) {
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio', false, ['App_Branch_BP-1', 'App_Branch_Studio', 'AppTests_Branch_Studio']);
  const base: AuthoringCall = async (name, args) => {
    if (name === 'get-skill') { pega.calls.push({ name, args }); const text = (options.guides ?? GUIDES)[String(args.name)]; if (text === undefined) throw new Error('No such skill'); return text; }
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property' && args.className === 'MyOrg-App-Work-Case' && (options.properties ?? []).includes(String(args.ruleName))) return list('', [`x,${args.ruleName},MyOrg-App-Work-Case,Rule-Obj-Property,null,App,"01-01-01",RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE ${String(args.ruleName).toUpperCase()} #1`]);
    if (name === 'get-rule' && /^RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE \S+ #1$/.test(String(args.key))) return 'pyPropertyMode: String\npyStringType: Text';
    if (name === 'list-rules' && args.ruleType === 'Rule-Declare-Pages' && (options.dataPages ?? []).includes(String(args.ruleName))) return list('', [`x,${args.ruleName},MyOrg-App-Work-Case,Rule-Declare-Pages,null,App,"01-01-01",RULE-DECLARE-PAGES ${String(args.ruleName).toUpperCase()} #1`]);
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-When' && (options.whens ?? []).includes(String(args.ruleName))) return list('', [`x,${args.ruleName},MyOrg-App-Work-Case,Rule-Obj-When,null,App,"01-01-01",RULE-OBJ-WHEN X ${args.ruleName} #1`]);
    if (name === 'run-data-page' && args.dataPage === 'D_pxBranchContext') { pega.calls.push({ name, args }); return options.context ?? 'pySummaryOfCompletedWork: ""\npyTaskList: ""\npyNotesAboutIntendedFutureWork: ""'; }
    if (name === 'run-pegaunits') { pega.calls.push({ name, args }); return options.tests ?? 'summary:\n  passed: 1\n  failed: 0'; }
    return pega.call(name, args);
  };
  return { ...pega, call: withRules(base) };
}
const fieldsDesign = (...children: StudioNode[]): Design => ({ ...design, root: { ...design.root, children } });
const opts = (value: Design, extra: Partial<Parameters<typeof setupInPega>[1]> = {}) => ({ design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, ...extra });

test('E1.4 preview: each missing property is a change of its own with Pega\'s guide named; time fields stay with App Studio; the view needs them', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' }, { ...createNode('select'), text: 'Difficulty', property: 'Difficulty', detail: 'Easy\nAdvanced' }, { ...createNode('date'), text: 'Start', property: 'StartTime', options: { ...createNode('date').options, type: 'time' } }, { ...createNode('input'), text: 'Title', property: 'RecipeTitle' });
  const pega = creatingPega({ properties: ['RecipeTitle'] });
  const steps = await setupInPega(pega.call, opts(value, { properties: true, dryRun: true, template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] } }));
  const rows = steps.filter(step => step.label.startsWith('Field .'));
  assert.deepEqual(rows.map(step => [step.label, step.status, step.area]), [['Field .Servings', 'planned', 'property:Servings'], ['Field .Difficulty', 'planned', 'property:Difficulty'], ['Field .StartTime', 'todo', undefined]]);
  assert.match(rows[0].detail, /Would create the property Servings \(Text\) on MyOrg-App-Work-Case \(ruleset App, branch Studio\)\. Pega's guide: rules-rule-obj-property\/examples\/stub\./);
  assert.match(rows[1].detail, /Picklist \(Easy, Advanced\).*examples\/dropdown-promptlist/);
  assert.match(rows[2].detail, /time-only example and its schema disagree/);
  assert.deepEqual(steps.find(step => step.label.startsWith('View'))!.needs, ['property:Servings', 'property:Difficulty']);
  assert.deepEqual(pega.calls.filter(item => item.name === 'get-skill').map(item => item.args.name), ['methodology-rule-authoring', 'rules-rule-obj-property'], 'each guide read once');
  assert.ok(!pega.calls.some(item => ['create-rule', 'update-rule'].includes(item.name)), 'a preview writes nothing');
  assert.match(steps.find(step => step.label === 'Developer checklist')!.detail, /Start \(\.StartTime\)/, 'only what Set up will not create');
  assert.doesNotMatch(steps.find(step => step.label === 'Developer checklist')!.detail, /Servings/);
});

test('a preview says a field this run creates is placed after that, not to be added by hand', async () => {
  const fields = [{ ...createNode('input'), text: 'Servings', property: 'Servings' }, { ...createNode('input'), text: 'Lost', property: 'Page.Lost' }];
  const value = fieldsDesign(...fields), { slotNameOf } = await import('./studio.ts');
  const slots = fields.map(node => ({ name: slotNameOf(node.id), label: `${node.text} (.${node.property})`, format: 'CONTENTPICKER', addTypeList: ['Fields'] }));
  const steps = await setupInPega(creatingPega({ properties: ['RecipeTitle'] }).call, opts(value, { properties: true, dryRun: true, template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, ...slots] as never } }));
  const view = steps.find(step => step.label.startsWith('View'))!;
  assert.match(view.detail, /then places the new field \.Servings, once created/);
  assert.match(view.detail, /add in App Studio: Page\.Lost/);
  assert.doesNotMatch(view.detail, /add in App Studio:[^;]*Servings/);
});

// Live 2027-01-01 (Claims Management): the preview promised four fields, the run then placed three.
test('a preview does not promise a field the run cannot place once it is created', async () => {
  const fields = [{ ...createNode('input'), text: 'Servings', property: 'Servings' }, { ...createNode('select'), text: 'Difficulty', property: 'Difficulty', detail: 'Easy\nAdvanced' }];
  const { slotNameOf } = await import('./studio.ts');
  const slots = fields.map(node => ({ name: slotNameOf(node.id), label: `${node.text} (.${node.property})`, format: 'CONTENTPICKER', addTypeList: ['Fields'] }));
  const steps = await setupInPega(creatingPega({ properties: ['RecipeTitle'] }).call, opts(fieldsDesign(...fields), { properties: true, dryRun: true, template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, ...slots] as never } }));
  const view = steps.find(step => step.label.startsWith('View'))!;
  assert.match(view.detail, /then places the new field \.Servings, once created/);
  assert.match(view.detail, /add in App Studio: Difficulty \(a list of choices/);
});

test('E1.4 apply: only ticked properties, each created on its own in the app ruleset, re-verified and its entry code checked, before the view', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' }, { ...createNode('textarea'), text: 'Notes', property: 'ChefNotes' });
  const pega = creatingPega();
  const steps = await setupInPega(pega.call, opts(value, { properties: true, only: new Set(['property:Servings', 'view']), tasks: ['Field .Servings'], template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] } }));
  const created = pega.calls.filter(item => item.name === 'create-rule');
  assert.deepEqual(created.map(item => [item.args.ruleType, item.args.ruleSet, item.args.branchID]), [['Rule-Obj-Property', 'App', 'Studio']]);
  assert.equal(JSON.parse(String(created[0].args.content)).pyPropertyName, 'Servings');
  const servings = steps.find(step => step.label === 'Field .Servings')!;
  assert.equal(servings.status, 'done', servings.detail);
  assert.match(servings.detail, /Created on MyOrg-App-Work-Case .*RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE SERVINGS #NEW\. Top-level values read back as sent\./);
  assert.match(steps.find(step => step.label === 'Field .ChefNotes')!.detail, /Not ticked/);
  const names = pega.calls.map(item => item.name === 'run-data-page' ? String(item.args.dataPage) : item.name);
  assert.ok(names.indexOf('create-rule') < names.indexOf('update-rule'), 'properties before the view');
  // The plan went onto the branch before the first write, the completion after the last.
  const contexts = pega.calls.filter(item => item.args.dataPage === 'D_pxUpdateBranchContext').map(item => JSON.parse(String(item.args.payload)));
  assert.deepEqual(contexts[0], { branchID: 'Studio', taskListOperation: 'append', taskListContent: 'Formfetti Set up (UploadPhotos):\n- Field .Servings' });
  assert.equal(contexts[1].completedSummaryOperation, 'append');
  assert.equal(contexts[1].taskListOperation, 'clear');
  assert.ok(names.indexOf('D_pxUpdateBranchContext') < names.indexOf('create-rule'));
  assert.match(steps.find(step => step.label === 'Developer checklist')!.detail, /Notes \(\.ChefNotes\)/);
  assert.match(steps.find(step => step.label === 'Created in Pega')!.detail, /SERVINGS #NEW[\s\S]*App Studio → Branches/);
});

test('Set up does not create a choice field whose options the Checks refuse: the row says to fix them, never a plain Text field', async () => {
  const value = fieldsDesign(
    { ...createNode('select'), text: 'Level', property: 'Level', detail: 'Empty|\n|E' },
    { ...createNode('select'), text: 'Tags', property: 'Tags', detail: 'A|x\nB|x' },
    { ...createNode('input'), text: 'Servings', property: 'Servings' },
  );
  const pega = creatingPega();
  const preview = await setupInPega(pega.call, opts(value, { properties: true, dryRun: true }));
  const level = preview.find(step => step.label === 'Field .Level')!;
  assert.equal(level.status, 'todo');
  assert.equal(level.area, undefined);
  assert.match(level.detail, /^Fix the options first: .*Each option must be a label or label\|value\.$/);
  assert.match(level.detail, /“Level”/);
  assert.doesNotMatch(level.detail, /\(Text\)|Would create/);
  const tags = preview.find(step => step.label === 'Field .Tags')!;
  assert.equal(tags.status, 'todo');
  assert.match(tags.detail, /^Fix the options first: .*Option values must be unique\.$/);
  assert.ok(!pega.calls.some(item => item.name === 'create-rule'), 'no rule written for refused options');
  assert.ok(!preview.some(step => step.label === 'Developer checklist'), 'not listed for a developer as a Text field');
  const servings = preview.find(step => step.label === 'Field .Servings')!;
  assert.equal(servings.status, 'planned');
  assert.match(servings.detail, /Would create the property Servings/);
  // An apply with the properties ticked creates only the valid sibling, nothing for the refused ones.
  const applied = creatingPega();
  const steps = await setupInPega(applied.call, opts(value, { properties: true, only: new Set(['property:Level', 'property:Tags', 'property:Servings']) }));
  const created = applied.calls.filter(item => item.name === 'create-rule');
  assert.deepEqual(created.map(item => JSON.parse(String(item.args.content)).pyPropertyName), ['Servings']);
  assert.equal(steps.find(step => step.label === 'Field .Servings')!.status, 'done');
  assert.match(steps.find(step => step.label === 'Field .Level')!.detail, /^Fix the options first:/);
});

test('a refused choice field is refused whichever node of the property comes first; a data-page-sourced choice field is not refused', async () => {
  const input = { ...createNode('input'), text: 'Level', property: 'Level' };
  const bad = { ...createNode('select'), text: 'Level', property: 'Level', detail: 'A|x\nB|x' };
  for (const children of [[input, bad], [bad, input]]) {
    const pega = creatingPega();
    const preview = await setupInPega(pega.call, opts(fieldsDesign(...children), { properties: true, dryRun: true }));
    const level = preview.find(step => step.label === 'Field .Level')!;
    assert.equal(level.status, 'todo');
    assert.match(level.detail, /^Fix the options first: .*Option values must be unique\.$/);
    assert.doesNotMatch(level.detail, /Would create/);
  }
  const sourced = { ...createNode('select'), text: 'Level', property: 'Level', detail: 'Empty|', options: { ...createNode('select').options, dataPageName: 'D_Levels' } };
  const pega = creatingPega();
  const preview = await setupInPega(pega.call, opts(fieldsDesign(sourced), { properties: true, dryRun: true }));
  const level = preview.find(step => step.label === 'Field .Level')!;
  assert.equal(level.status, 'planned');
  assert.doesNotMatch(level.detail, /Fix the options first/);
});

test('if the Checks cannot run, Set up still creates the other fields and leaves choice fields out', async () => {
  const value = fieldsDesign(
    { ...createNode('select'), text: 'Level', property: 'Level', detail: 'Easy\nHard' },
    { ...createNode('input'), text: 'Servings', property: 'Servings' },
  );
  const broken = { ...value, root: { ...value.root, children: value.root.children } };
  Object.defineProperty(broken, 'theme', { get() { throw new Error('bad theme'); } });
  const pega = creatingPega();
  const preview = await setupInPega(pega.call, opts(broken, { properties: true, dryRun: true }));
  const fields = preview.find(step => step.label === 'Fields')!;
  assert.equal(fields.status, 'todo');
  assert.equal(fields.detail, 'Checks could not run (bad theme); choice fields are not created until they do.');
  const level = preview.find(step => step.label === 'Field .Level')!;
  assert.equal(level.status, 'todo');
  assert.match(level.detail, /Checks could not run \(bad theme\)/);
  const servings = preview.find(step => step.label === 'Field .Servings')!;
  assert.equal(servings.status, 'planned');
  assert.match(servings.detail, /Would create the property Servings/);
  const applied = creatingPega();
  const steps = await setupInPega(applied.call, opts(broken, { properties: true, only: new Set(['property:Level', 'property:Servings']) }));
  const created = applied.calls.filter(item => item.name === 'create-rule');
  assert.deepEqual(created.map(item => JSON.parse(String(item.args.content)).pyPropertyName), ['Servings']);
  assert.equal(steps.find(step => step.label === 'Field .Servings')!.status, 'done');
});

test('without a preview nothing new is created; a guide that no longer lists the example is never written around', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' });
  const direct = creatingPega();
  const steps = await setupInPega(direct.call, opts(value, { properties: true }));
  assert.match(steps.find(step => step.label === 'Field .Servings')!.detail, /preview the changes and tick it/);
  assert.ok(!direct.calls.some(item => item.name === 'create-rule'));
  const changed = creatingPega({ guides: { ...GUIDES, 'rules-rule-obj-property': 'nothing listed' } });
  const preview = await setupInPega(changed.call, opts(value, { properties: true, dryRun: true }));
  assert.equal(preview.find(step => step.label === 'Field .Servings')!.status, 'todo');
  assert.match(preview.find(step => step.label === 'Field .Servings')!.detail, /no longer lists rules-rule-obj-property\/examples\/stub/);
  // Pega's index dropped the example but its tool still serves it (seen 2026-12-09 with examples/integer): still Pega's way.
  const unlisted = creatingPega({ guides: { ...GUIDES, 'rules-rule-obj-property': 'nothing listed', 'rules-rule-obj-property/examples/stub': '{ "pyPropertyName": "X" }' } });
  const served = await setupInPega(unlisted.call, opts(value, { properties: true, dryRun: true }));
  assert.equal(served.find(step => step.label === 'Field .Servings')!.status, 'planned');
});

test('a prompt-list dropdown property passes with the entry code Pega stores for it (stN256, seen live 2026-12-11); plain text keeps sTN256', async () => {
  const value = fieldsDesign({ ...createNode('select'), text: 'Mode', property: 'StudioQAMode', detail: 'None\nHide\nLock\nRequire' }, { ...createNode('input'), text: 'Title', property: 'Title2' });
  const pega = creatingPega();
  const steps = await setupInPega(pega.call, opts(value, { properties: true, only: new Set(['property:StudioQAMode', 'property:Title2']) }));
  assert.equal(steps.find(step => step.label === 'Field .StudioQAMode')!.status, 'done', steps.find(step => step.label === 'Field .StudioQAMode')!.detail);
  assert.equal(steps.find(step => step.label === 'Field .Title2')!.status, 'done');
  // The plain-text rule still holds for a dropdown Pega stored the plain way.
  const wrong = creatingPega();
  const call: AuthoringCall = async (name, args) => { const answer = await wrong.call(name, args); return name === 'get-rule' && String(args.key).includes('STUDIOQAMODE #NEW') ? `${answer}\npzEntryCode: sTN256` : answer; };
  const failed = await setupInPega(call, opts(value, { properties: true, only: new Set(['property:StudioQAMode']) }));
  assert.match(failed.find(step => step.label === 'Field .StudioQAMode')!.detail, /Pega stores a prompt-list dropdown as stN256/);
});

test('a failed property check stops the later changes (one change, then the next) and the stop is noted on the branch', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' }, { ...createNode('input'), text: 'Title', property: 'Title2' });
  const pega = creatingPega();
  // Pega keeps another length than sent: the entry code shows it (sTN100, not sTN256).
  const call: AuthoringCall = async (name, args) => {
    const answer = await pega.call(name, args);
    return name === 'get-rule' && String(args.key).includes('SERVINGS #NEW') ? `${answer}\npzEntryCode: sTN100` : answer;
  };
  const steps = await setupInPega(call, opts(value, { properties: true, validation: true, only: new Set(['property:Servings', 'property:Title2', 'validation']) }));
  assert.equal(steps.find(step => step.label === 'Field .Servings')!.status, 'failed');
  assert.match(steps.find(step => step.label === 'Field .Servings')!.detail, /entry code reads sTN100, Pega's guide expects sTN256/);
  assert.match(steps.find(step => step.label === 'Field .Title2')!.detail, /Not run: an earlier change did not pass/);
  assert.equal(steps.find(step => step.label === 'Validate rule')!.status, 'skipped');
  assert.equal(pega.calls.filter(item => item.name === 'create-rule').length, 1);
  const stop = pega.calls.filter(item => item.args.dataPage === 'D_pxUpdateBranchContext').map(item => JSON.parse(String(item.args.payload))).at(-1)!;
  assert.equal(stop.futureNotesOperation, 'append');
  assert.match(stop.futureNotesContent, /stopped: Field \.Servings/);
  // Review A5: what the stopped run already made is named, with the clean-up steps (Set up has no undo).
  const cleanup = steps.find(step => step.label === 'Created in this run')!;
  assert.equal(cleanup.status, 'todo');
  assert.match(cleanup.detail, /^Set up stopped part-way \(Field \.Servings: .*\), and the changes it already made stay in branch Studio/);
  assert.match(cleanup.detail, /Created in this run:\n- Rule-Obj-Property MyOrg-App-Work-Case Servings\n/);
  assert.doesNotMatch(cleanup.detail, /Changed in this run/);
  assert.match(cleanup.detail, /Delete each rule created in this run/);
});

test('review A5: a run cut off part-way (no answer, or an error that ends the run) still names what it created, with the clean-up steps', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' });
  const pega = creatingPega();
  // The connection drops right after the property was created (its read-back never comes): the run stops there.
  let created = false;
  const call: AuthoringCall = async (name, args) => {
    if (created && name === 'list-rules') throw new Error('Pega did not answer (network)');
    const answer = await pega.call(name, args);
    if (name === 'create-rule') created = true;
    return answer;
  };
  const steps = await setupInPega(call, opts(value, { properties: true, only: new Set(['property:Servings']) }));
  const cleanup = steps.find(step => step.label === 'Created in this run')!;
  assert.match(cleanup.detail, /stopped part-way \(Field \.Servings: Pega did not answer \(network\)\)/);
  assert.match(cleanup.detail, /- Rule-Obj-Property MyOrg-App-Work-Case Servings/);
  // An error that ends the whole run: the list still reaches the dialog (through progress) before the error does.
  let shown: SetupStep[] = [];
  const progress = (current: SetupStep[]) => { shown = current; if (current.at(-1)?.label === 'Created in Pega') throw new Error('The dialog was closed'); };
  await assert.rejects(setupInPega(creatingPega().call, opts(value, { properties: true, only: new Set(['property:Servings']) }), progress), /The dialog was closed/);
  assert.match(shown.find(step => step.label === 'Created in this run')!.detail, /stopped part-way \(The dialog was closed\)[\s\S]*- Rule-Obj-Property MyOrg-App-Work-Case Servings/);
  // A changed rule is named by its key, without the time stamp.
  assert.deepEqual(runWrite('update-rule', { key: 'RULE-UI-VIEW MYORG-APP-WORK-CASE UPLOADPHOTOS #20261113T101843.715 GMT' }), { kind: 'changed', rule: 'RULE-UI-VIEW MYORG-APP-WORK-CASE UPLOADPHOTOS' });
  assert.match(cleanupChecklist([{ kind: 'changed', rule: 'RULE-UI-VIEW X Y' }], 'Studio', 'x'), /Changed in this run:\n- RULE-UI-VIEW X Y[\s\S]*delete its copy in this branch when this run made it/);
  // A run that finishes has nothing to clean up.
  const fine = await setupInPega(creatingPega().call, opts(value, { properties: true, only: new Set(['property:Servings']) }));
  assert.ok(!fine.some(step => step.label === 'Created in this run'));
});

test('E1.6 + E1.10: a missing list data page is a report definition, then the data page, then its test run, each checked before the next', async () => {
  const src = { dataPage: 'D_OpenRecipesList', parameters: '{}', fields: ['RecipeTitle'], labels: ['Title'], limit: 10, aggregate: 'count' as const };
  const value = fieldsDesign({ ...createNode('datatable'), text: 'Open', source: src });
  const preview = await setupInPega(creatingPega({ properties: ['RecipeTitle'] }).call, opts(value, { dataPages: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  const planned = preview.filter(step => step.status === 'planned');
  assert.deepEqual(planned.map(step => [step.label, step.area, step.needs]), [['Report definition OpenRecipesReport', 'report:OpenRecipesReport', []], ['Data page D_OpenRecipesList', 'datapage:D_OpenRecipesList', ['report:OpenRecipesReport']]]);
  assert.match(planned[1].detail, /then a test that it returns rows \(AppTests\).*examples\/data-page-list-test/);
  const pega = creatingPega({ properties: ['RecipeTitle'] });
  const steps = await setupInPega(pega.call, opts(value, { dataPages: true, tests: true, testRuleSet: 'AppTests', only: new Set(['report:OpenRecipesReport', 'datapage:D_OpenRecipesList']) }));
  const order = pega.calls.filter(item => item.name === 'create-rule' || item.name === 'run-pegaunits').map(item => item.name === 'create-rule' ? `${item.args.ruleType}:${item.args.ruleSet}` : 'run-pegaunits');
  assert.deepEqual(order, ['Rule-Obj-Report-Definition:App', 'Rule-Declare-Pages:App', 'Rule-Test-Unit-Case:AppTests', 'run-pegaunits']);
  assert.equal(steps.find(step => step.label === 'Data page D_OpenRecipesList')!.status, 'done');
  assert.match(steps.find(step => step.label === 'Data page D_OpenRecipesList')!.detail, /Added its test \(AppTests\).*1 passed, 0 failed/);
  // A failing test stops what comes after (the view here).
  const failing = creatingPega({ properties: ['RecipeTitle'], tests: 'summary:\n  passed: 0\n  failed: 1' });
  const stopped = await setupInPega(failing.call, opts(value, { dataPages: true, tests: true, testRuleSet: 'AppTests', conditions: true, only: new Set(['report:OpenRecipesReport', 'datapage:D_OpenRecipesList', 'view']) }));
  assert.equal(stopped.find(step => step.label === 'Data page D_OpenRecipesList')!.status, 'failed');
  assert.match(stopped.find(step => step.label === 'View UploadPhotos')!.detail, /Not run: an earlier change did not pass/);
  assert.ok(!failing.calls.some(item => item.name === 'update-rule'));
});

test('E1.6: a data page whose columns Pega lacks, or whose report name is taken, is left to the developer', async () => {
  const src = { dataPage: 'D_OpenRecipesList', parameters: '{}', fields: ['Missing'], labels: [], limit: 10, aggregate: 'count' as const };
  const steps = await setupInPega(creatingPega().call, opts(fieldsDesign({ ...createNode('datatable'), text: 'Open', source: src }), { dataPages: true, dryRun: true }));
  assert.match(steps.find(step => step.label === 'Data page D_OpenRecipesList')!.detail, /columns \.Missing are not in Pega/);
  const pega = creatingPega({ properties: ['RecipeTitle'] });
  const taken: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Obj-Report-Definition' ? list('', ['x,OpenRecipesReport,MyOrg-App-Work-Case,Rule-Obj-Report-Definition,null,App,"01",K']) : pega.call(name, args);
  const again = await setupInPega(taken, opts(fieldsDesign({ ...createNode('datatable'), text: 'Open', source: { ...src, fields: ['RecipeTitle'] } }), { dataPages: true, dryRun: true }));
  assert.match(again.find(step => step.label === 'Data page D_OpenRecipesList')!.detail, /already exists.*never replaces it/);
});

test('E1.7: a When rule the design names is created from the design\'s own condition, with a test; read-only or without a condition it stays a checklist line', async () => {
  const condition = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  const value = fieldsDesign(
    { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: condition, pega: { visible: '@W IsAdvanced' } } },
    { ...createNode('input'), text: 'Locked', property: 'Locked', rules: { readOnly: condition, pega: { readOnly: '@W IsLocked' } } },
    { ...createNode('input'), text: 'Other', property: 'Other', rules: { pega: { required: '@W NeedsOther' } } },
    { ...createNode('input'), text: 'Known', property: 'Known', rules: { pega: { visible: '@W AlreadyThere' } } },
  );
  const preview = await setupInPega(creatingPega({ properties: ['Difficulty'], whens: ['AlreadyThere'] }).call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  const rows = preview.filter(step => step.label.startsWith('When rule'));
  assert.deepEqual(rows.map(step => [step.label, step.status]), [['When rule IsAdvanced', 'planned'], ['When rule IsLocked', 'todo'], ['When rule NeedsOther', 'todo']]);
  assert.match(rows[0].detail, /Would create the When rule IsAdvanced \(\.Difficulty == "Advanced"\) on MyOrg-App-Work-Case .*used by Notes \(\.Notes\), then a test of its result \(AppTests\)/);
  assert.match(rows[1].detail, /never to disable a field through a When rule/);
  assert.match(rows[2].detail, /no condition to build it from/);
  const pega = creatingPega({ properties: ['Difficulty'], whens: ['AlreadyThere'] });
  const steps = await setupInPega(pega.call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', only: new Set(['when:IsAdvanced', 'view']) }));
  const created = pega.calls.filter(item => item.name === 'create-rule').map(item => [item.args.ruleType, JSON.parse(String(item.args.content))]);
  assert.deepEqual(created.map(([type]) => type), ['Rule-Obj-When', 'Rule-Test-Unit-Case']);
  assert.equal(created[0][1].pyBlockName, 'IsAdvanced');
  assert.equal(created[0][1].pyCondition[0].pyConditionValue1, '.Difficulty == "Advanced"');
  assert.deepEqual(created[1][1].pyExpectedResults[0].pyExpectedResults.map((row: { pyExpectedResults: { pyExpectedValue: string }[] }) => row.pyExpectedResults.map(cell => cell.pyExpectedValue)), [['Advanced', 'true'], ['Not Advanced', 'false']]);
  assert.equal(steps.find(step => step.label === 'When rule IsAdvanced')!.status, 'done', steps.find(step => step.label === 'When rule IsAdvanced')!.detail);
  const names = pega.calls.map(item => item.name);
  assert.ok(names.lastIndexOf('run-pegaunits') < names.indexOf('update-rule'), 'its test ran before the view changed');
});

test('E1.1: open tasks and notes left in the branch are shown before planning', async () => {
  const pega = creatingPega({ context: 'pySummaryOfCompletedWork: "Earlier"\npyTaskList: "- Add the Approve step"\npyNotesAboutIntendedFutureWork: "Insights later"' });
  const steps = await setupInPega(pega.call, opts(design, { dryRun: true, validation: true }));
  assert.equal(steps[0].label, 'Branch context');
  assert.match(steps[0].detail, /Open tasks:\n- Add the Approve step\nNotes for later:\nInsights later/);
  const unreadable: AuthoringCall = async (name, args) => name === 'run-data-page' && args.dataPage === 'D_pxBranchContext' ? Promise.reject(new Error('404 Not Found')) : pega.call(name, args);
  const without = await setupInPega(unreadable, opts(design, { dryRun: true, validation: true }));
  assert.match(without[0].detail, /^Notes left in branch Studio by earlier sessions could not be read \(Pega: “404 Not Found”\)\. Nothing else changes\.$/);
  // Pega's 500 with a JSON body: only Pega's own message is shown (live 26.1.1, 2026-12-23, Motor Claims BP-2).
  const pega500: AuthoringCall = async (name, args) => name === 'run-data-page' && args.dataPage === 'D_pxBranchContext' ? Promise.reject(new Error('500 Internal Server Error: "{"errorClassification":"Execution error","errorDetails":[{"message":"The branch BP-2 does not exist.","localizedValue":"The branch BP-2 does not exist."}]}"')) : pega.call(name, args);
  const said = await setupInPega(pega500, opts(design, { dryRun: true, validation: true }));
  assert.equal(said[0].label, 'Branch notes');
  assert.match(said[0].detail, /\(Pega: “The branch BP-2 does not exist\.”\)\. Nothing else changes\.$/);
  assert.doesNotMatch(said[0].detail, /errorClassification|500/);
  assert.equal(without.at(-1)!.status, 'planned', 'the run goes on');
});

// ── Review fixes (2026-11-28) ──

/** Calls that change something in Pega (rules, branch preference, branch context) or run its tests. */
const changing = (calls: { name: string; args: Record<string, unknown> }[]) => calls.filter(item => ['create-rule', 'update-rule', 'run-pegaunits'].includes(item.name) || (item.name === 'run-data-page' && ['D_pxSetBranchDevelopmentPreferences', 'D_pxUpdateBranchContext'].includes(String(item.args.dataPage))));

test('no preview, or nothing ticked in it: no write of any kind (view, flow action, case page, validate rule, tests, new rules)', async () => {
  const src = { dataPage: 'D_OpenRecipesList', parameters: '{}', fields: ['RecipeTitle'], labels: ['Title'], limit: 10, aggregate: 'count' as const };
  const value = fieldsDesign(...design.root.children, { ...createNode('input'), text: 'New', property: 'NewField' }, { ...createNode('datatable'), text: 'Open', source: src }, createNode('attachments'));
  const everything = { properties: true, dataPages: true, tests: true, testRuleSet: 'AppTests', conditions: true, validation: true, caseWidgets: true, template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Servings' }] } };
  for (const only of [undefined, new Set<string>()]) {
    const pega = creatingPega({ properties: ['Servings', 'RecipeTitle'], dataPages: ['D_OpenRecipesList'] });
    const steps = await setupInPega(pega.call, opts(value, { ...everything, only, tasks: ['View UploadPhotos'] }));
    assert.deepEqual(changing(pega.calls).map(item => item.name), [], `nothing written (${only ? 'nothing ticked' : 'no preview'})`);
    assert.match(steps.find(step => step.label === 'View UploadPhotos')!.detail, only ? /Not ticked in the preview/ : /preview the changes and tick the view/);
    assert.match(steps.find(step => step.label === 'Validate rule')!.detail, /server checks/);
    assert.ok(steps.some(step => step.label === 'Case page widgets' && step.status === 'skipped'));
  }
});

test('the branch task list keeps other sessions\' tasks: the plan is appended, and the list read at the start is put back', async () => {
  const value = fieldsDesign({ ...createNode('input'), text: 'Servings', property: 'Servings' });
  const context = 'pySummaryOfCompletedWork: ""\npyTaskList: "- Their task"\npyNotesAboutIntendedFutureWork: ""';
  const payloads = (calls: { name: string; args: Record<string, unknown> }[]) => calls.filter(item => item.args.dataPage === 'D_pxUpdateBranchContext').map(item => JSON.parse(String(item.args.payload)));
  const done = creatingPega({ context });
  await setupInPega(done.call, opts(value, { properties: true, only: new Set(['property:Servings']), tasks: ['Field .Servings'] }));
  const [start, end] = payloads(done.calls);
  assert.equal(start.taskListOperation, 'append', 'never replaced at the start');
  assert.deepEqual([end.taskListOperation, end.taskListContent, end.completedSummaryOperation], ['replace', '- Their task', 'append'], 'their task kept, the studio\'s plan taken off');
  // A stop: their task plus the studio's tasks still open.
  const stopping = creatingPega({ context });
  const call: AuthoringCall = async (name, args) => { const answer = await stopping.call(name, args); return name === 'get-rule' && String(args.key).includes('SERVINGS #NEW') ? `${answer}\npzEntryCode: sTN1` : answer; };
  await setupInPega(call, opts(value, { properties: true, only: new Set(['property:Servings']), tasks: ['Field .Servings'] }));
  const stop = payloads(stopping.calls).at(-1)!;
  assert.deepEqual([stop.taskListOperation, stop.taskListContent, stop.futureNotesOperation], ['replace', '- Their task\n- Field .Servings', 'append']);
  // The list could not be read: the plan is not added, and the list is not touched at the end.
  const unread = creatingPega();
  const blind: AuthoringCall = async (name, args) => name === 'run-data-page' && args.dataPage === 'D_pxBranchContext' ? Promise.reject(new Error('404')) : unread.call(name, args);
  const steps = await setupInPega(blind, opts(value, { properties: true, only: new Set(['property:Servings']), tasks: ['Field .Servings'] }));
  const sent = payloads(unread.calls);
  assert.equal(sent.length, 1, 'only the summary');
  assert.equal(sent[0].taskListOperation, undefined);
  assert.ok(steps.some(step => /never overwrites tasks it has not read/.test(step.detail)));
});

test('an unreadable PegaUnit result counts as failed and stops the later changes', async () => {
  const src = { dataPage: 'D_OpenRecipesList', parameters: '{}', fields: ['RecipeTitle'], labels: ['Title'], limit: 10, aggregate: 'count' as const };
  const value = fieldsDesign({ ...createNode('datatable'), text: 'Open', source: src }, ...design.root.children);
  for (const tests of ['status: done', 'summary:\n  passed: 1', 'Error: timed out']) {
    const pega = creatingPega({ properties: ['RecipeTitle', 'Servings'], dataPages: ['D_OpenRecipesList'], tests });
    const steps = await setupInPega(pega.call, opts(value, { dataPages: true, tests: true, testRuleSet: 'AppTests', conditions: true, only: new Set(['tests', 'view']) }));
    const page = steps.find(step => step.label === 'Data page D_OpenRecipesList')!;
    assert.equal(page.status, 'failed', tests);
    assert.match(page.detail, /could not be read.*count as failed/);
    assert.match(steps.find(step => step.label === 'View UploadPhotos')!.detail, /Not run: an earlier change did not pass/);
    assert.ok(!pega.calls.some(item => item.name === 'update-rule'), 'the view is not changed');
  }
});

test('a view or validate rule that does not read back as sent stops the later writes (validate rule, flow action, case page)', async () => {
  const value: Design = { ...design, root: { ...design.root, children: [...design.root.children, createNode('attachments')] } };
  const template = { componentKey: 'Studio_Forms_Rules', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Servings' }] };
  /** Pega that keeps the written rule in another ruleset than the branch (a read-back difference) for keys matching `bad`. */
  const elsewhere = (bad: RegExp) => {
    const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
    let written = false;
    const store = withRules(async (name, args) => { if (name === 'update-rule' || name === 'create-rule') written = true; return pega.call(name, args); });
    const call: AuthoringCall = async (name, args) => { const answer = await store(name, args); return written && name === 'get-rule' && bad.test(String(args.key)) ? answer.replace(/pyRuleSet: \S+/g, 'pyRuleSet: App') : answer; };
    return { pega, call };
  };
  const view = elsewhere(/^RULE-UI-VIEW .*UPLOADPHOTOS/);
  const afterView = await setupInPega(view.call, { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true, caseWidgets: true, template });
  assert.equal(afterView.find(step => step.label === 'View UploadPhotos')!.status, 'failed');
  assert.match(afterView.find(step => step.label === 'Validate rule')!.detail, /Not run: an earlier change did not pass \(View UploadPhotos: it is in ruleset App/);
  assert.equal(afterView.find(step => step.label === 'Case page widgets')!.status, 'skipped');
  assert.deepEqual(view.pega.calls.filter(item => item.name === 'update-rule' || item.name === 'create-rule').map(item => item.args.key ?? item.args.ruleType), [viewRow], 'only the view was written');
  const validate = elsewhere(/^RULE-OBJ-VALIDATE /);
  const afterValidate = await setupInPega(validate.call, { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: true, caseWidgets: true });
  assert.equal(afterValidate.find(step => step.label.startsWith('Validate rule '))!.status, 'failed');
  assert.match(afterValidate.find(step => step.label === 'Flow action UploadPhotos')!.detail, /was not attached\. Not run: an earlier change did not pass/);
  assert.ok(!validate.pega.calls.some(item => item.name === 'update-rule' && /pyValidateActivity/.test(String(item.args.updates))), 'the flow action is not changed');
  assert.equal(afterValidate.find(step => step.label === 'Case page widgets')!.status, 'skipped');
});

test('findings 5/4c: Pega recomputing pxContextMetadata and pxDependencies on save is no stop and writes no stop note', async () => {
  const template = { componentKey: 'Studio_Forms_Rules', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, { name: 'fieldAValue', format: 'PROPERTY', defaultValue: '@P .Servings' }] };
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  let written = false;
  const store = withRules(async (name, args) => { if (name === 'update-rule') written = true; return pega.call(name, args); });
  // As seen live on 26.1.1: get-rule shows both rebuilt by Pega (other entries added in front of the sent ones).
  const call: AuthoringCall = async (name, args) => {
    const answer = await store(name, args);
    if (!(written && name === 'get-rule' && /^RULE-UI-VIEW .*UPLOADPHOTOS/.test(String(args.key)))) return answer;
    return answer
      .replace(/^pxContextMetadata: .*$/m, `pxContextMetadata: ${JSON.stringify(JSON.stringify({ $properties: ['.Chef', '.Servings'] }))}`)
      .replace(/^pxDependencies: .*$/m, `pxDependencies: ${JSON.stringify(JSON.stringify({ components: ['ObjectReference', 'RichText', 'Region', 'Studio_Forms_Rules'] }))}`);
  };
  const steps = await setupInPega(call, { only: ALL, design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: false, template });
  const view = steps.find(step => step.label === 'View UploadPhotos')!;
  assert.notEqual(view.status, 'failed');
  assert.doesNotMatch(view.detail, /read back differently/);
  assert.match(view.detail, /Not compared \(Pega recomputes them on save\): pxContextMetadata, pxDependencies\./);
  const context = pega.calls.filter(item => item.args.dataPage === 'D_pxUpdateBranchContext').map(item => JSON.parse(String(item.args.payload)));
  assert.ok(context.length > 0, 'the run is recorded on the branch');
  assert.ok(context.every(update => !update.futureNotesContent), 'no "Set up stopped" note');
  assert.equal(context.at(-1).completedSummaryOperation, 'append');
});

test('a When rule is created only when every property its condition reads is in Pega (or created first)', async () => {
  const condition = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  const value = fieldsDesign({ ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: condition, pega: { visible: '@W IsAdvanced' } } });
  const pega = creatingPega();
  const steps = await setupInPega(pega.call, opts(value, { conditions: true, only: new Set(['when:IsAdvanced']) }));
  assert.equal(steps.find(step => step.label === 'When rule IsAdvanced')!.status, 'todo');
  assert.match(steps.find(step => step.label === 'When rule IsAdvanced')!.detail, /its condition reads \.Difficulty, which is not in Pega/);
  assert.ok(!pega.calls.some(item => item.name === 'create-rule'));
  // Created in the same run, first: the When rule may follow it.
  const withField = fieldsDesign({ ...createNode('select'), text: 'Difficulty', property: 'Difficulty', detail: 'Easy\nAdvanced' }, { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: condition, pega: { visible: '@W IsAdvanced' } } });
  const both = creatingPega();
  await setupInPega(both.call, opts(withField, { properties: true, conditions: true, only: new Set(['property:Difficulty', 'when:IsAdvanced']) }));
  assert.deepEqual(both.calls.filter(item => item.name === 'create-rule').map(item => item.args.ruleType), ['Rule-Obj-Property', 'Rule-Obj-When']);
});

test('the dialog applies only a preview of exactly the current fields and design, with a planned change ticked', async () => {
  const { canApply, setupFingerprint } = await import('./pega-setup.ts');
  const choices = { className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', flowActionName: '', branch: 'Studio', testRuleSet: 'AppTests', template: true, validation: true };
  const key = setupFingerprint(choices, design, 'K', '{}');
  const steps = [{ label: 'View UploadPhotos', status: 'planned' as const, area: 'view' as const, detail: '' }, { label: 'Fields', status: 'todo' as const, detail: '' }];
  assert.ok(canApply({ key, steps, ticked: new Set(['view']) }, key));
  assert.ok(!canApply(null, key), 'no preview');
  assert.ok(!canApply({ key, steps, ticked: new Set() }, key), 'nothing ticked');
  assert.ok(!canApply({ key, steps, ticked: new Set(['validation']) }, key), 'a tick that is not a planned change');
  // Any target field, a tick or the design: another fingerprint, so the old preview no longer applies.
  for (const patch of [{ branch: 'BP-1' }, { className: 'MyOrg-App-Work-Other' }, { viewName: 'Other' }, { flowActionName: 'Other' }, { testRuleSet: 'Tests2' }, { validation: false }]) {
    const changed = setupFingerprint({ ...choices, ...patch }, design, 'K', '{}');
    assert.notEqual(changed, key, JSON.stringify(patch));
    assert.ok(!canApply({ key, steps, ticked: new Set(['view']) }, changed), JSON.stringify(patch));
  }
  assert.notEqual(setupFingerprint(choices, { ...design, name: 'Changed' }, 'K', '{}'), key, 'the design');
  assert.notEqual(setupFingerprint(choices, design, 'K2', '{}'), key, 'the published template');
  assert.notEqual(setupFingerprint(choices, design, 'K', '{"properties":[]}'), key, 'its config');
  assert.equal(setupFingerprint({ ...choices }, { ...design }, 'K', '{}'), key, 'the same values: the same preview');
});

test('a read-back difference only in case, spacing or number form is a warning, never a failure that stops the run', async () => {
  const content = { pyPropertyName: 'Servings', pyLabel: 'Servings  count', pyClassName: 'MyOrg-App-Work-Case', pyMaxLength: '256' };
  const store = withRules(fakePega('').call);
  const call: AuthoringCall = async (name, args) => { const answer = await store(name, args); return name === 'get-rule' ? answer.replace('"Servings  count"', '"servings count"').replace('pyMaxLength: "256"', 'pyMaxLength: "256.0"') : answer; };
  const check = await checkedWrite(call, 'create-rule', { ruleType: 'Rule-Obj-Property', branchID: 'Studio', ruleSet: 'App', changeDescription: 'x', content: JSON.stringify(content) }, { ruleType: 'Rule-Obj-Property', className: 'MyOrg-App-Work-Case', name: 'Servings', sent: content, branch: 'Studio' });
  assert.deepEqual(check.problems, []);
  assert.equal(check.formatting?.length, 2);
  const outcome = checkOutcome(check);
  assert.equal(outcome.status, 'todo');
  assert.match(outcome.note, /Top-level values read back as sent\. Read back with a different form only \(not proven to be a change; check it in Pega\): pyLabel reads "servings count", sent "Servings  count"/);
});

test('finding 8: unticking "Data pages Pega does not have yet" unticks its sub-option "With PegaUnit tests"', async () => {
  const { setupChoicesAfter } = await import('./pega-setup.ts');
  const on: { dataPages: boolean; conditions: boolean; tests: boolean; branch: string } = { dataPages: true, conditions: true, tests: true, branch: 'BP-1' };
  assert.deepEqual(setupChoicesAfter(on, { dataPages: false }), { dataPages: false, conditions: true, tests: false, branch: 'BP-1' });
  // Re-ticked by choice afterwards (tests for new When rules): kept.
  assert.equal(setupChoicesAfter<typeof on>({ ...on, dataPages: false, tests: false }, { tests: true }).tests, true);
  // Other changes leave it alone; ticking the parent again does not tick it by itself.
  assert.equal(setupChoicesAfter(on, { branch: 'Studio' }).tests, true);
  assert.equal(setupChoicesAfter<typeof on>({ ...on, dataPages: false, tests: false }, { dataPages: true }).tests, false);
  assert.equal(setupChoicesAfter<typeof on>({ ...on, dataPages: false, tests: true }, { dataPages: false }).tests, true, 'only a change of the parent unticks it');
});

test("Pega fields: a field missing from the Edit view is taken from the step's own view; list fields follow the design's display", async () => {
  const fieldNodes = [
    { ...createNode('userref'), text: 'Reviewer', property: 'Reviewer' },
    { ...createNode('checkboxgroup'), text: 'Photos', property: 'Photos' },
  ];
  const value: Design = { ...design, root: { ...design.root, children: fieldNodes } };
  const { slotNameOf } = await import('./studio.ts');
  const [SlotA, SlotB] = fieldNodes.map(node => slotNameOf(node.id));
  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const viewText = (children: unknown[], content: string) => `pxViewMetadata: ${JSON.stringify(JSON.stringify({ type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children }] }))}\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\n    pyContent[1]:\n${content}`;
  // The step's view (as App Studio wrote it on 26.1.1): Pega's User reference, which the Edit view does not have.
  const step = viewText([{ type: 'UserReference', config: { displayAs: 'Search box', label: '@FL .Reviewer', referenceList: 'D_pyC11nOperatorsList', value: '@USER .Reviewer' } }],
    '      - pxObjClass: Pega-UI-Content-Field-Text-UserReference\n        pyComponentName: UserReference\n        pyFieldReference: Reviewer\n        pyValue: .Reviewer');
  // The Edit view: a multi-select list shown as a Table (Recipe Capture's RecipePhotos on 26.1.1).
  const edit = viewText([{ type: 'ObjectReference', config: { componentType: 'Table', mode: 'multi', pagelistValue: '@P .Photos', columns: [{ type: 'reference' }], selectionKey: '.pyGUID', displayField: '.Photos.pyGUID' } }],
    '      - pxObjClass: Pega-UI-Content-Field-Data-Reference\n        pyComponentName: ObjectReference\n        pyFieldReference: Photos\n        pyMode: multi\n        pyReferenceComponentType: Table\n        pyColumns[1]{pxObjClass,pyRuleName}:\n          Pega-UI-Content-Reference,pyPrimaryFields\n        pySelectionKey: .pyGUID');
  const call: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') return list('Rule-UI-View', [`V,${args.ruleName},${args.className},Rule-UI-View,null,App,"01-01-01",RULE-UI-VIEW MYORG-APP-WORK-CASE ${args.ruleName} #1`]);
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE UploadPhotos #1') return step;
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyEdit #1') return edit;
    return pega.call(name, args);
  };
  const slot = (name: string, label: string) => ({ name, label, format: 'CONTENTPICKER', addTypeList: ['Fields'] });
  const steps = await setupInPega(withRules(call), { only: ALL, design: value, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, slot(SlotA, 'Reviewer (.Reviewer)'), slot(SlotB, 'Photos (.Photos)')] as never } });
  assert.equal(steps[0].status, 'done', JSON.stringify(steps));
  assert.match(steps[0].detail, /placed 2 fields/);
  assert.match(steps[0].detail, /\.Photos shows each record's key as its label: set the part's Label property in the studio/);
  const updates = JSON.parse(pega.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const regions = JSON.parse(updates.pxViewMetadata).children as { name: string; children: { type: string; config: Record<string, unknown> }[] }[];
  assert.equal(regions.find(region => region.name === SlotA)!.children[0].config.value, '@USER .Reviewer');
  const photos = regions.find(region => region.name === SlotB)!.children[0];
  assert.equal(photos.config.componentType, 'CheckboxGroup');
  assert.equal('columns' in photos.config, false);
  const photosContent = (updates.pyContent as { pyName?: string; pyContent?: Record<string, string>[] }[]).find(entry => entry.pyName === SlotB)!.pyContent![0];
  assert.equal(photosContent.pyReferenceComponentType, 'CheckboxGroup');
  assert.equal(photosContent.pySelectionKey, '.pyGUID', 'fields after the columns are read');
  assert.ok(!Object.keys(photosContent).some(key => key.startsWith('__') || key === 'pyColumns'), 'nothing of the studio\'s own and no columns are sent');
  // The same list designed as a plain field stays a Table, now copied whole with its columns (TOON reader, 2026-12-10).
  const tableDesign: Design = { ...value, root: { ...value.root, children: [{ ...createNode('input'), text: 'Photos', property: 'Photos' }] } };
  const pega2 = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1');
  const call2: AuthoringCall = async (name, args) => {
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') return list('Rule-UI-View', [`V,${args.ruleName},${args.className},Rule-UI-View,null,App,"01-01-01",RULE-UI-VIEW MYORG-APP-WORK-CASE ${args.ruleName} #1`]);
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE UploadPhotos #1') return step;
    if (name === 'get-rule' && args.key === 'RULE-UI-VIEW MYORG-APP-WORK-CASE pyEdit #1') return edit;
    return pega2.call(name, args);
  };
  const SlotC = slotNameOf(tableDesign.root.children[0].id);
  const tableSteps = await setupInPega(withRules(call2), { only: ALL, design: tableDesign, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'BP-1', conditions: false, validation: false,
    template: { componentKey: 'K', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }, slot(SlotC, 'Photos (.Photos)')] as never } });
  assert.match(tableSteps[0].detail, /placed 1 field/, JSON.stringify(tableSteps));
  const tableUpdates = JSON.parse(pega2.calls.find(item => item.name === 'update-rule')!.args.updates as string);
  const tableContent = (tableUpdates.pyContent as { pyName?: string; pyContent?: Record<string, unknown>[] }[]).find(entry => entry.pyName === SlotC)!.pyContent![0];
  assert.deepEqual(tableContent.pyColumns, [{ pxObjClass: 'Pega-UI-Content-Reference', pyRuleName: 'pyPrimaryFields' }], 'the Table goes back with its columns');
  assert.equal(tableContent.pyReferenceComponentType, 'Table');
});

test('C5: ⓘ text in the design is listed with Pega\'s place for it (property Additional info) and the read-only When rule', async () => {
  const { additionalInfoChecklist } = await import('./pega-setup.ts');
  const value: Design = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), property: 'RecipeTitle', text: 'Title', info: 'Use the name people search for.' }, { ...createNode('input'), property: 'Notes', text: 'Notes' }] } };
  const text = additionalInfoChecklist(value, 'MyOrg-App-Work-RecipeCapture');
  assert.match(text, /\.RecipeTitle: "Use the name people search for\."/);
  assert.ok(!text.includes('.Notes'), 'only fields with ⓘ text');
  assert.match(text, /RecipeCapture → Data model → the field → Advanced → Additional info/);
  assert.match(text, /pyEnableAdditionalInfoIconForDetailsView/);
  assert.equal(additionalInfoChecklist({ ...createDesign('blank') }, 'X-Work-Y'), '');
});

test('C6b: refresh targets not editable in the view are declared; editable ones never', async () => {
  const { editableInView, refreshTransformsOf } = await import('./pega-setup.ts');
  const { setTargetsOf, submitFieldsTransform } = await import('./pega-authoring.ts');
  const action = 'pyAdditionalSubmitFieldsDataTransform: ""\npxFARefreshSettingsOfView[2]:\n  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: StudioQARefreshNotes\n    pyPropertyName: .DifficultyLevel\n  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: StudioQARefreshNotes\n    pyPropertyName: .CuisineType\npyViewReference: X';
  assert.deepEqual(refreshTransformsOf(action), ['StudioQARefreshNotes']);
  assert.deepEqual(refreshTransformsOf('pyViewReference: X'), []);
  const transform = 'pyProperties[3]:\n  - pyActionName: SET\n    pyPropertiesName: .ValidationNotes\n    pyPropertiesValue: "x"\n  - pyActionName: WHEN\n    pyPropertiesName: .IsHard\n  - pyActionName: SET\n    pyPropertiesName: .RecipeTitle\n    pyPropertiesValue: "y"';
  assert.deepEqual(setTargetsOf(transform), ['.ValidationNotes', '.RecipeTitle']);
  const view = JSON.stringify({ children: [{ type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .RecipeTitle' } }, { type: 'TextInput', config: { value: '@P .Score', readOnly: true } }] }], config: { template: 'Studio_Forms_X', field1Value: '@P .CuisineType', field2Value: '@P .Shown', field2ReadOnly: true } });
  assert.deepEqual([...editableInView(view)].sort(), ['.CuisineType', '.RecipeTitle']);
  const content = submitFieldsTransform({ className: 'C', name: 'N', label: 'L', properties: ['.ValidationNotes'] });
  assert.deepEqual(content.pyProperties, [{ pyActionName: 'SET', pyPropertiesName: '.ValidationNotes', pyPropertiesValue: '""' }]);
});

import { caseWideActionsOf, setupTargetOf } from './pega-setup.ts';
import { withOpensIn } from './studio.ts';

test("case-wide actions: read from the case type rule's pyCaseWideLocalActions, in both of the tool's list forms", () => {
  const dashes = 'pyLabel: Recipe Capture\npyCaseWideLocalActions[2]:\n  - pyActionName: pyUpdateCaseDetails\n    pyActionLabel: Edit details\n  - pyActionLabel: "Change, stage"\n    pyActionName: pyChangeStage\npyRuleSet: App';
  assert.deepEqual(caseWideActionsOf(dashes), [{ name: 'pyUpdateCaseDetails', label: 'Edit details' }, { name: 'pyChangeStage', label: 'Change, stage' }]);
  const table = 'pyCaseWideLocalActions[2]{pxObjClass,pyActionName,pyActionLabel}:\n  Embed-X,pyUpdateCaseDetails,Edit details\n  Embed-X,AddNote,""\npyRuleSet: App';
  assert.deepEqual(caseWideActionsOf(table), [{ name: 'pyUpdateCaseDetails', label: 'Edit details' }, { name: 'AddNote', label: 'AddNote' }]);
  assert.deepEqual(caseWideActionsOf('pyLabel: none'), []);
});

test('Set up target: a page design goes on a step view; a modal design on a case-wide action, its view defaulting to the action', () => {
  const choices = { viewName: '', flowActionName: 'pyUpdateCaseDetails' };
  assert.equal(setupTargetOf(design, choices).kind, 'step');
  assert.match(setupTargetOf(design, choices).problem, /step’s view/);
  const modal = withOpensIn(design, 'modal');
  assert.deepEqual(setupTargetOf(modal, choices), { kind: 'caseAction', viewName: 'pyUpdateCaseDetails', flowActionName: 'pyUpdateCaseDetails', problem: '' });
  assert.equal(setupTargetOf(modal, { viewName: 'EditRecipe', flowActionName: 'pyUpdateCaseDetails' }).viewName, 'EditRecipe');
  assert.match(setupTargetOf(modal, { viewName: 'EditRecipe', flowActionName: '' }).problem, /case action/);
});

test('Set up on a case action: checks it is case-wide, and a view it cannot find is left for a developer (never created)', async () => {
  const caseTypeRow = 'RULE-OBJ-CASETYPE MYORG-APP-WORK-CASE PYDEFAULT #9';
  const fake = (actions: string) => {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const call: AuthoringCall = async (name, args) => {
      calls.push({ name, args });
      if (name === 'get-application') return '  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\nRuleSet: App';
      if (name === 'list-rules' && args.ruleType === 'Rule-Obj-CaseType') return list('Rule-Obj-CaseType', [`Case,pyDefault,MyOrg-App-Work-Case,Rule-Obj-CaseType,null,App,"01-01-01",${caseTypeRow}`]);
      if (name === 'list-rules') return list(String(args.ruleType), []);
      if (name === 'get-rule' && args.key === caseTypeRow) return actions;
      return 'ok';
    };
    return { call, calls };
  };
  const options = { design: withOpensIn(design, 'modal'), className: 'MyOrg-App-Work-Case', viewName: 'pyUpdateCaseDetails', flowActionName: 'pyUpdateCaseDetails', caseAction: true, branch: 'BP-1', conditions: true, validation: false, properties: false, dataPages: false, dryRun: true };
  const found = fake('pyCaseWideLocalActions[1]:\n  - pyActionName: pyUpdateCaseDetails\n    pyActionLabel: Edit details');
  const steps = await setupInPega(found.call, options);
  const action = steps.find(step => step.label === 'Case action pyUpdateCaseDetails');
  assert.equal(action?.status, 'skipped');
  assert.match(action!.detail, /Edit details is a case-wide action/);
  const view = steps.find(step => step.label === 'View pyUpdateCaseDetails');
  assert.equal(view?.status, 'todo', JSON.stringify(steps));
  assert.match(view!.detail, /Open the flow action pyUpdateCaseDetails/);
  assert.ok(!found.calls.some(item => item.name === 'create-rule' || item.name === 'update-rule'));
  const missing = await setupInPega(fake('pyCaseWideLocalActions[1]:\n  - pyActionName: AddNote\n    pyActionLabel: Add a note').call, options);
  const row = missing.find(step => step.label === 'Case action pyUpdateCaseDetails');
  assert.equal(row?.status, 'todo');
  assert.match(row!.detail, /not among the case-wide actions .*Add a note = AddNote.*does not create flow actions/);
});

// ── Product extension 4: one PegaUnit test per rule of the screen ──
const TEST_GUIDES: Record<string, string> = { ...GUIDES, 'rules-rule-test-unit-case': `${GUIDES['rules-rule-test-unit-case']}\n| \`rules-rule-test-unit-case/examples/decision-table-test\` |` };

test('extension 4: a When rule already in Pega gets a PegaUnit test from the design\'s condition, previewed, ticked, written, run', async () => {
  const both = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }, { property: 'Diet', op: 'isNot' as const, value: 'Vegan' }] };
  const value = fieldsDesign(
    { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: both, pega: { visible: '@W ShowNotes' } } },
    { ...createNode('input'), text: 'Big', property: 'Big', rules: { required: { match: 'all', when: [{ property: 'Servings', op: 'gt', value: '4' }] }, pega: { required: '@W IsBig' } } },
    { ...createNode('input'), text: 'Other', property: 'Other', rules: { pega: { visible: '@W NoCondition' } } },
  );
  const setup = { properties: ['Difficulty', 'Diet'], whens: ['ShowNotes', 'IsBig', 'NoCondition'], guides: TEST_GUIDES };
  const pega = creatingPega(setup);
  const preview = await setupInPega(pega.call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  const rows = preview.filter(step => step.label.startsWith('Test for When rule'));
  assert.deepEqual(rows.map(step => [step.label, step.status, step.area]), [
    ['Test for When rule ShowNotes', 'planned', 'test:ShowNotes'],
    ['Test for When rule IsBig', 'todo', undefined],
    ['Test for When rule NoCondition', 'todo', undefined],
  ]);
  assert.match(rows[0].detail, /Would add the PegaUnit test TC_ShowNotes in AppTests \(branch Studio\)\. It runs the existing When rule ShowNotes \(used by Notes \(\.Notes\)\) and expects: \.Difficulty "Advanced", \.Diet "Not Vegan" → true; .*\. Pega's guide: rules-rule-test-unit-case\/examples\/when-rule-test, rules-rule-test-unit-case\/examples\/decision-table-test\./);
  assert.match(rows[1].detail, /"is" \/ "is not" on text fields/);
  assert.match(rows[2].detail, /no condition saying what the rule should answer/);
  assert.ok(!pega.calls.some(item => item.name === 'create-rule'), 'a preview writes nothing');
  // Apply with the test ticked: the test only (no When rule is created: it exists), in the test ruleset, then run.
  const apply = creatingPega(setup);
  const steps = await setupInPega(apply.call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', only: new Set(['test:ShowNotes']) }));
  const created = apply.calls.filter(item => item.name === 'create-rule');
  assert.deepEqual(created.map(item => [item.args.ruleType, item.args.ruleSet, item.args.branchID]), [['Rule-Test-Unit-Case', 'AppTests', 'Studio']]);
  const content = JSON.parse(String(created[0].args.content));
  assert.equal(content.pyPurpose, 'TC_ShowNotes');
  assert.equal(content.pyRuleUnderTest.pyDetails.pyRuleUnderTestInsName, 'MYORG-APP-WORK-CASE!SHOWNOTES');
  assert.equal(content.pyExpectedResults[0].pyExpectedResults.length, 3, 'all met, then each clause missed');
  const row = steps.find(step => step.label === 'Test for When rule ShowNotes')!;
  assert.equal(row.status, 'done', row.detail);
  assert.match(row.detail, /Added its test \(AppTests\)\. .*Ran the branch's tests: 1 passed, 0 failed\./);
  const names = apply.calls.map(item => item.name);
  assert.ok(names.indexOf('create-rule') < names.indexOf('run-pegaunits'), 'run right after it is added');
});

test('extension 4: an existing test is never replaced; unticked, no test ruleset, or a non-text field: nothing written', async () => {
  const one = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  const value = fieldsDesign({ ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: one, pega: { visible: '@W ShowNotes' } } });
  const setup = { properties: ['Difficulty'], whens: ['ShowNotes'], guides: TEST_GUIDES };
  // Already tested in Pega (TC_ShowNotes found with list-rules).
  const pega = creatingPega(setup);
  const tested: AuthoringCall = async (name, args) => name === 'list-rules' && args.ruleType === 'Rule-Test-Unit-Case' ? list('', ['x,TC_ShowNotes,MyOrg-App-Work-Case,Rule-Test-Unit-Case,null,AppTests_Branch_Studio,"01-01-01",K']) : pega.call(name, args);
  const again = await setupInPega(tested, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  assert.match(again.find(step => step.label === 'Test for When rule ShowNotes')!.detail, /already has a test \(TC_ShowNotes\); the studio never replaces it/);
  // Unticked in the preview.
  const unticked = creatingPega(setup);
  const steps = await setupInPega(unticked.call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', only: new Set(['view']) }));
  assert.equal(steps.find(step => step.label === 'Test for When rule ShowNotes')!.status, 'skipped');
  assert.ok(!unticked.calls.some(item => item.name === 'create-rule'));
  // No test ruleset named: no row of its own, the "PegaUnit tests" row says how to make one.
  const none = await setupInPega(creatingPega(setup).call, opts(value, { conditions: true, tests: true, dryRun: true }));
  assert.ok(!none.some(step => step.label.startsWith('Test for When rule')));
  assert.match(none.find(step => step.label === 'PegaUnit tests')!.detail, /Use this ruleset to store test cases/);
  // The condition's field is not a text field in Pega: no values are guessed.
  const integer = creatingPega(setup);
  const typed: AuthoringCall = async (name, args) => name === 'get-rule' && /^RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE DIFFICULTY #1$/.test(String(args.key)) ? 'pyPropertyMode: String\npyStringType: Integer' : integer.call(name, args);
  const numeric = await setupInPega(typed, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  assert.match(numeric.find(step => step.label === 'Test for When rule ShowNotes')!.detail, /\.Difficulty \(Integer\).*only for text fields/);
});

test('extension 4: a new When rule with two "is" clauses is created with its test; the validate rule gets a checklist line, not a guessed test', async () => {
  const both = { match: 'any' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }, { property: 'Diet', op: 'is' as const, value: 'Vegan' }] };
  const value = fieldsDesign({ ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: both, pega: { visible: '@W ShowNotes' } } }, { ...createNode('input'), text: 'Title', property: 'Title', required: true });
  const pega = creatingPega({ properties: ['Difficulty', 'Diet', 'Title'], guides: TEST_GUIDES });
  const preview = await setupInPega(pega.call, opts(value, { conditions: true, validation: true, tests: true, testRuleSet: 'AppTests', dryRun: true }));
  assert.match(preview.find(step => step.label === 'When rule ShowNotes')!.detail, /then a test of its result \(AppTests\).*decision-table-test/);
  assert.match(preview.find(step => step.label === 'Test for the server checks')!.detail, /no rule-under-test block for validate rules/);
  const apply = creatingPega({ properties: ['Difficulty', 'Diet'], guides: TEST_GUIDES });
  await setupInPega(apply.call, opts(value, { conditions: true, tests: true, testRuleSet: 'AppTests', only: new Set(['when:ShowNotes']) }));
  const created = apply.calls.filter(item => item.name === 'create-rule').map(item => [item.args.ruleType, JSON.parse(String(item.args.content))]);
  assert.deepEqual(created.map(([type]) => type), ['Rule-Obj-When', 'Rule-Test-Unit-Case'], 'one test only: the new rule is not tested a second time as an existing one');
  assert.equal(created[1][1].pyExpectedResults[0].pyExpectedResults.length, 3);
});

test('"Announce list changes": an activity calling Pega\'s pxC11NPublishDatapageUpdate per data page, run after the step; never over someone else\'s activity', async () => {
  const { announceActivity, announcedPagesOf } = await import('./pega-authoring.ts');
  const content = announceActivity({ className: 'C', name: 'StudioAnnounceX', label: 'L', dataPages: ['D_pyMyWorkList'] });
  // The shape proven live 2026-12-07 (StudioQAPublishWorklist).
  assert.deepEqual(content.pySteps, [{ pyStepsActivityName: 'Call pxC11NPublishDatapageUpdate', pyStepsDescription: 'Tell open screens that D_pyMyWorkList changed', pyStepsObjectName: '', pyPassCurrentParameterPage: 'false', pyStepsCallParams: { datapageName: 'D_pyMyWorkList', parameters: '', skipConstellationAppCheck: 'false' } }]);
  // As get-rule printed the live activity.
  assert.deepEqual(announcedPagesOf('pySteps[1]:\n  - pxObjClass: Embed-ActivitySteps\n    pyStepsActivityName: Call pxC11NPublishDatapageUpdate\n    pyStepsCallParams:\n      datapageName: "\\"D_pyMyWorkList\\""\n      parameters: "\\"\\""'), ['D_pyMyWorkList']);
  assert.deepEqual(announcedPagesOf('datapageName: "D_X"'), [], 'only steps of the publish call');

  const design = createDesign('blank');
  const options = { design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, announce: ['D_pyMyWorkList', 'D_RecipeList'] };
  const preview = await setupInPega(withRules(fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio').call), { ...options, dryRun: true });
  const planned = preview.find(step => step.label === 'Announce list changes')!;
  assert.equal(planned.status, 'planned');
  assert.equal(planned.area, 'announce');
  assert.match(planned.detail, /StudioAnnounceUploadPhotos .*D_pyMyWorkList, D_RecipeList.*post-processing.*guardrail warning/);

  const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const store = withRules(pega.call);
  const steps = await setupInPega(store, { ...options, only: new Set(['announce']) });
  const done = steps.find(step => step.label === 'Announce list changes')!;
  assert.equal(done.status, 'done', done.detail);
  const created = [...store.rules.values()].find(rule => rule.ruleType === 'Rule-Obj-Activity')!;
  assert.equal(created.name, 'StudioAnnounceUploadPhotos');
  const attach = pega.calls.find(item => item.name === 'update-rule' && /FLOWACTION/.test(String(item.args.key)))!;
  assert.deepEqual(JSON.parse(String(attach.args.updates)), { pyLocalActionActivity: 'StudioAnnounceUploadPhotos' });

  // A flow action that already runs another post-processing activity is left alone: a checklist line instead.
  const busy = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio');
  const busyCall: typeof busy.call = async (name, args) => name === 'get-rule' && /FLOWACTION/.test(String(args.key)) ? 'pyLocalActionActivity: TheirActivity\npyRuleSet: App' : busy.call(name, args);
  const kept = await setupInPega(withRules(busyCall), { ...options, only: new Set(['announce']) });
  const todo = kept.find(step => step.label === 'Announce list changes')!;
  assert.equal(todo.status, 'todo');
  assert.match(todo.detail, /already runs TheirActivity .*Call pxC11NPublishDatapageUpdate/);
  assert.ok(!busy.calls.some(item => item.name === 'create-rule' || (item.name === 'update-rule' && /FLOWACTION/.test(String(item.args.key)))), 'nothing written');

  // Not a data page name: nothing is written.
  const wrong = await setupInPega(withRules(fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio').call), { ...options, announce: ['RecipeList'], dryRun: true });
  assert.match(wrong.find(step => step.label === 'Announce list changes')!.detail, /Not a data page name: RecipeList/);
});

// ── F2 / F3 (docs/qa/test-matrix.md): "Values set by form refresh" and the hand-over list ──
/** A step whose form refresh (RefreshNotes) sets .ValidationNotes, which the view does not show as editable. */
function refreshPega(app = '  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: BP-1\n    - pyBranchID: Studio') {
  const pega = fakePega(app);
  const transformRow = 'RULE-OBJ-MODEL MYORG-APP-WORK-CASE REFRESHNOTES #1';
  const call: AuthoringCall = async (name, args) => {
    if (name === 'get-rule' && args.key === actionRow) { pega.calls.push({ name, args }); return 'pyAdditionalSubmitFieldsDataTransform: ""\npxFARefreshSettingsOfView[1]:\n  - pxObjClass: Embed-FARefreshSettingsOfView\n    pyDataTransform: RefreshNotes\n    pyPropertyName: .Difficulty\npyRuleSet: App'; }
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Model' && String(args.ruleName).toLowerCase() === 'refreshnotes') { pega.calls.push({ name, args }); return list('Rule-Obj-Model', [`Refresh notes,RefreshNotes,MyOrg-App-Work-Case,Rule-Obj-Model,null,App,"01-01-01",${transformRow}`]); }
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Model') { pega.calls.push({ name, args }); return list('Rule-Obj-Model', []); }
    if (name === 'get-rule' && args.key === transformRow) { pega.calls.push({ name, args }); return 'pyProperties[1]:\n  - pyActionName: SET\n    pyPropertiesName: .ValidationNotes\n    pyPropertiesValue: "x"\npyRuleSet: App'; }
    return pega.call(name, args);
  };
  return { call, calls: pega.calls };
}
const refreshOptions = { design: createDesign('blank'), className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: false, validation: false, submitFields: true, only: new Set(['submitfields']) };

test('F2: "Values set by form refresh" is done only when both writes are, and names the branch each rule is in', async () => {
  const clean = refreshPega();
  const steps = await setupInPega(withRules(clean.call), refreshOptions);
  const row = steps.find(step => step.label === 'Values set by form refresh')!;
  assert.equal(row.status, 'done', row.detail);
  // Both in the chosen branch: Pega copies the flow action there from BP-1 (P-6).
  assert.match(row.detail, /UploadPhotos now submits \.ValidationNotes .* through StudioSubmitFieldsUploadPhotos \(branch Studio\)/);
  assert.match(row.detail, /Top-level values read back as sent/);
  const writes = clean.calls.filter(item => item.name === 'create-rule' || item.name === 'update-rule').map(item => `${item.name}:${item.args.branchID}`);
  assert.deepEqual(writes, ['create-rule:Studio', 'update-rule:Studio']);

  // Pega answered with a warning (and its rule review found something): the row is left for a developer, not "done".
  const warned = refreshPega();
  const flagged = await setupInPega(withRules(warned.call, { warnings: 'status: created\nwarnings[1]:\n  - Label looks generated', review: 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[1]:\n  - pyDescription: Add a description' }), refreshOptions);
  const todo = flagged.find(step => step.label === 'Values set by form refresh')!;
  assert.equal(todo.status, 'todo', todo.detail);
  assert.match(todo.detail, /Pega's warnings: Label looks generated/);
  assert.match(todo.detail, /Pega's rule review: .*Add a description/);
});

test('F3: the submit transform and the announce activity are in "Created in Pega" (the validate rule: see the first Set up test)', async () => {
  const both = refreshPega();
  const steps = await setupInPega(withRules(both.call), { ...refreshOptions, announce: ['D_RecipeList'], only: new Set(['submitfields', 'announce']) });
  const handOver = steps.find(step => step.label === 'Created in Pega');
  assert.ok(handOver, JSON.stringify(steps));
  assert.equal(handOver!.status, 'done');
  assert.match(handOver!.detail, /^2 new rules in branch Studio:/);
  assert.match(handOver!.detail, /- RULE-OBJ-MODEL MYORG-APP-WORK-CASE STUDIOSUBMITFIELDSUPLOADPHOTOS #NEW/);
  assert.match(handOver!.detail, /- RULE-OBJ-ACTIVITY MYORG-APP-WORK-CASE STUDIOANNOUNCEUPLOADPHOTOS #NEW/);
  // A changed rule (the flow action) is not a new one.
  assert.doesNotMatch(handOver!.detail, /FLOWACTION/);
});

// ── F4: "Show it on a step" writes the way Set up does ──
/**
 * Pega's rule store for one base view, as 26.1.1 keys it: the base rule in ruleset DIYRecipe; an update into branch BP-1
 * makes the branch copy in DIYRecipe_Branch_BP-1 under a NEW key (new time stamp), and list-rules then lists both. Every
 * call passes the authoring server's guard first.
 */
function placePega(options: { branches?: string[]; branchRuleSets?: string[]; warnings?: string; dropComponent?: boolean; viewRuleSet?: string; copiedTo?: string } = {}) {
  const className = 'MyOrg-DIYRecipe-Work-RecipeUpdate';
  const baseKey = 'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEUPDATE UPDATECOOKINGDETAILS #20261113T101842.608 GMT';
  const copyKey = 'RULE-UI-VIEW MYORG-DIYRECIPE-WORK-RECIPEUPDATE UPDATECOOKINGDETAILS #20261211T120000.001 GMT';
  const propKey = 'RULE-OBJ-PROPERTY MYORG-DIYRECIPE-WORK-RECIPEUPDATE HEATLEVEL #20261209T101010.100 GMT';
  const meta = { type: 'View', name: 'UpdateCookingDetails', config: { template: 'DefaultForm', ruleClass: className }, children: [{ type: 'Region', name: 'Fields', children: [] }] };
  const viewText = (metadata: string, ruleSet: string) => `pxViewMetadata: ${JSON.stringify(metadata)}\npyTemplateName: DefaultForm\npyContent[1]:\n  - pxObjClass: Pega-UI-Content-Region\n    pyName: Fields\npyRuleSet: ${ruleSet}`;
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  // A copy made earlier (options.copiedTo: that branch already has its own copy of the view).
  let copy: string | undefined = options.copiedTo ? JSON.stringify(meta) : undefined;
  // The branch the last update named: Pega changes a rule already in it in place, else makes a copy there (new key).
  let copyBranch = options.copiedTo ?? 'BP-1';
  const viewRuleSet = options.viewRuleSet ?? 'DIYRecipe';
  const copyRuleSet = () => `DIYRecipe_Branch_${copyBranch}`;
  const inPlace = () => viewRuleSet.toLowerCase() === copyRuleSet().toLowerCase();
  const call: AuthoringCall = async (name, args) => {
    const problem = callProblem(name, args);
    if (problem) throw new Error(`refused by the authoring server: ${problem} [${name}]`);
    calls.push({ name, args });
    if (name === 'get-application') return `RuleSet: DIYRecipe\npxRecordManagementPreferences:\n  pyBranch: ""\n  pyBranchDevToggle: false\n  pyBranchList[${(options.branches ?? ['BP-1']).length}]:\n${(options.branches ?? ['BP-1']).map(branch => `    - pyBranchID: ${branch}`).join('\n')}`;
    if (name === 'search' && args.ruleType === 'Rule-RuleSet-Version') {
      const rows = (options.branchRuleSets ?? ['DIYRecipe_Branch_BP-1']).filter(item => item.toLowerCase() === String(args.searchText).toLowerCase());
      return `results[${rows.length}]{item,insName}:\n${rows.map(item => `  ${item} 01-01-01,${item.toUpperCase()}!01-01-01`).join('\n')}`;
    }
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') {
      const rows = [`Update cooking details,UpdateCookingDetails,${className},Rule-UI-View,null,${viewRuleSet},"01-01-01",${baseKey}`, ...(copy !== undefined && !inPlace() ? [`Update cooking details,UpdateCookingDetails,${className},Rule-UI-View,null,${copyRuleSet()},"01-01-01",${copyKey}`] : [])];
      return list('Rule-UI-View', rows);
    }
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Property') return list('Rule-Obj-Property', [`Heat level,HeatLevel,${className},Rule-Obj-Property,null,DIYRecipe_Branch_BP-1,"01-01-01",${propKey}`]);
    if (name === 'get-rule' && args.key === baseKey) return viewText(inPlace() && copy !== undefined ? copy : JSON.stringify(meta), viewRuleSet);
    if (name === 'get-rule' && args.key === copyKey) return viewText(copy ?? '', copyRuleSet());
    if (name === 'update-rule') {
      const updates = JSON.parse(String(args.updates)) as { pxViewMetadata: string };
      // Pega copies the view from its base ruleset into the named branch; a rule already there changes in place. A rule in
      // another branch Pega refuses ("Branch ruleset not candidate", live 2026-12-12).
      const from = args.key === copyKey ? copyRuleSet() : viewRuleSet;
      if (/_Branch_/.test(from) && from.toLowerCase() !== `DIYRecipe_Branch_${String(args.branchID)}`.toLowerCase()) throw new Error('Branch ruleset not candidate');
      copyBranch = String(args.branchID);
      copy = options.dropComponent ? JSON.stringify(meta) : updates.pxViewMetadata;
      return options.warnings ?? 'status: updated';
    }
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-Component') return componentRow(String(args.ruleName));
    if (name === 'run-data-page' && args.dataPage === 'D_pxRuleReview') return 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[0]:';
    return 'ok';
  };
  const place = (apply: boolean, branch = 'BP-1') => placeFieldInPega(call, { className, viewName: 'UpdateCookingDetails', property: 'HeatLevel', componentKey: 'Studio_Fields_ChilliHeatMeter', pegaType: 'Integer', branch, apply });
  return { calls, place, copyKey };
}

test('F4: "Show it on a step" sets the branch, writes with checkedWrite, reads back the branch copy (new key), reviews, and puts the preference back', async () => {
  const pega = placePega();
  const preview = await pega.place(false);
  assert.equal(preview.status, 'planned');
  assert.ok(!pega.calls.some(item => item.name === 'update-rule' || item.name === 'run-data-page'), 'a preview writes nothing');
  pega.calls.length = 0;
  const done = await pega.place(true);
  assert.deepEqual([done.ok, done.status], [true, 'done'], done.text);
  assert.match(done.text, /Added \.HeatLevel .* Read back from Pega in branch BP-1\. Pega saved this change as a copy of the view in branch BP-1; the view in DIYRecipe is unchanged until the branch is merged\. Top-level values read back as sent\./);
  const order = pega.calls.map(item => item.name === 'run-data-page' ? `${item.name}:${item.args.dataPage}:${item.args.payload}` : item.name === 'update-rule' ? `update-rule:${item.args.branchID}` : item.name === 'get-rule' ? `get-rule:${String(item.args.key).split('#')[1]}` : item.name);
  const from = order.indexOf('get-application');
  assert.deepEqual(order.slice(from), [
    'get-application', 'search',
    'run-data-page:D_pxSetBranchDevelopmentPreferences:{"BranchDevelopment":"true","Branch":"BP-1"}',
    'update-rule:BP-1',
    // checkedWrite: found again with list-rules (the branch copy's new key), read back, Pega's rule review on that key.
    'list-rules', 'get-rule:20261211T120000.001 GMT', `run-data-page:D_pxRuleReview:${JSON.stringify({ ruleInsKey: pega.copyKey })}`,
    'run-data-page:D_pxSetBranchDevelopmentPreferences:{"BranchDevelopment":"false"}',
  ]);
});

test('F4: Pega\'s warning leaves it to check; a read-back without the component fails; unknown branches, missing branch rulesets and a view in another branch are refused before any write; a branch’s own copy is the one changed (P-6)', async () => {
  const warned = await placePega({ warnings: 'status: updated\nwarnings[1]:\n  - Field label is generated' }).place(true);
  assert.deepEqual([warned.ok, warned.status], [true, 'todo'], warned.text);
  assert.match(warned.text, /Pega's warnings: Field label is generated/);

  const dropped = await placePega({ dropComponent: true }).place(true);
  assert.deepEqual([dropped.ok, dropped.status], [false, 'failed'], dropped.text);

  const unknown = placePega();
  const notThere = await unknown.place(true, 'BP-9');
  assert.equal(notThere.status, 'failed');
  assert.match(notThere.text, /Branch BP-9 is not in the application\. Use one it already has: BP-1/);
  assert.ok(!unknown.calls.some(item => item.name === 'update-rule' || (item.name === 'run-data-page')), 'nothing written, preference untouched');

  // Pega would create DIYRecipe_Branch_BP-1 on save: refused (the studio never creates rulesets).
  const noRuleSet = placePega({ branchRuleSets: [] });
  const refused = await noRuleSet.place(true);
  assert.equal(refused.status, 'failed');
  assert.match(refused.text, /has no DIYRecipe_Branch_BP-1; Pega would create it on save/);
  assert.ok(!noRuleSet.calls.some(item => item.name === 'update-rule'));

  // A view in another branch: Pega refuses to copy it into the chosen one ("Branch ruleset not candidate", live pilot
  // re-run 2026-12-12), so it is refused before any write, naming the branch it is in.
  const other = placePega({ branches: ['BP-1', 'BP-2'], branchRuleSets: ['DIYRecipe_Branch_BP-1', 'DIYRecipe_Branch_BP-2'], viewRuleSet: 'DIYRecipe_Branch_BP-1' });
  const elsewhere = await other.place(true, 'BP-2');
  assert.equal(elsewhere.status, 'failed', elsewhere.text);
  assert.match(elsewhere.text, /The view lives in branch BP-1 \(ruleset DIYRecipe_Branch_BP-1\).*only from its base ruleset.*Name branch BP-1 here instead, or merge BP-1 in Pega first\. Nothing was changed\./);
  assert.ok(!other.calls.some(item => item.name === 'update-rule' || item.name === 'run-data-page'), 'nothing written, preference untouched');
  // The view in BP-1 and BP-2 at once: Set up reads and changes BP-2's own copy, never BP-1's (review 2026-12-12:
  // findRule took the first branch row).
  const both = placePega({ branches: ['BP-1', 'BP-2'], branchRuleSets: ['DIYRecipe_Branch_BP-1', 'DIYRecipe_Branch_BP-2'], viewRuleSet: 'DIYRecipe_Branch_BP-1', copiedTo: 'BP-2' });
  const again = await both.place(true, 'BP-2');
  assert.equal(again.status, 'done', again.text);
  assert.ok(both.calls.filter(item => item.name === 'get-rule').every(item => item.args.key === both.copyKey), 'only BP-2\'s copy is read');
  assert.deepEqual(both.calls.filter(item => item.name === 'update-rule').map(item => item.args.key), [both.copyKey]);
  // A view in the base ruleset is copied into the chosen branch only when it has the matching branch ruleset.
  const lacking = placePega({ branches: ['BP-1', 'BP-2'] });
  const stopped = await lacking.place(true, 'BP-2');
  assert.equal(stopped.status, 'failed');
  assert.match(stopped.text, /branch BP-2 has no DIYRecipe_Branch_BP-2; Pega would create it on save/);
  assert.ok(!lacking.calls.some(item => item.name === 'update-rule'));
});


test('a call made before the authoring sign-in finished fails in plain words, never with the sign-in link', async () => {
  const { loggedAuthoring, SIGN_IN_PENDING, authoringSignInPending } = await import('./pega-setup.ts');
  const pending = 'status: auth-pending\naction: get-rule\nauth-method: OAuth\nreason: authentication-pending\nretryable: true\nmessage: OAuth login is awaiting browser completion. authorize-url: https://pega.example/prweb/PRRestService/oauth2/v1/authorize?client_id=1';
  const timedOut = 'status: auth-required\naction: get-rule\nreason: callback-timeout\nretryable: true';
  for (const text of [pending, timedOut]) {
    assert.equal(authoringSignInPending(text), true);
    await assert.rejects(loggedAuthoring(async () => text)('get-rule', { key: 'X' }), (error: Error) => error.message === SIGN_IN_PENDING && !/https?:|pega\.example/.test(error.message));
  }
  // Rule content that merely mentions the words is data, not a sign-in status.
  const rule = 'pyLabel: status: auth-pending in a description\npyRuleName: X';
  assert.equal(authoringSignInPending(rule), false);
  assert.equal(await loggedAuthoring(async () => rule)('get-rule', { key: 'X' }), rule);
});

test('review 2026-12-29: Set up and "Show it on a step" write nothing unless Pega says the application can use the component', async () => {
  const empty = 'outcome: EMPTY\ntool: list-rules';
  for (const [answer, says] of [[{ stack: empty, all: empty }, /is not in this Pega/], [{ stack: empty, all: componentRow('Studio_Forms_Gone') }, /this application cannot use it: ruleset CustomConstellation/], [{ stack: 'outcome: ERROR', all: '' }, /could not say/]] as const) {
    for (const dryRun of [true, false]) {
      const pega = fakePega('  pyBranch: ""\n  pyBranchDevToggle: false\n    - pyBranchID: Studio');
      const store = withRules(pega.call), sent: string[] = [];
      const call: AuthoringCall = async (name, args) => { sent.push(name); return name === 'list-rules' && args.ruleType === 'Rule-UI-Component' ? answer[args.ownership as 'stack' | 'all'] : store(name, args); };
      const target = { design, className: 'MyOrg-App-Work-Case', viewName: 'UploadPhotos', branch: 'Studio', conditions: true, validation: true };
      await assert.rejects(setupInPega(call, { ...target, ...(dryRun ? { dryRun } : { only: ALL }), template: { componentKey: 'Studio_Forms_Gone', properties: [] } }), says);
      assert.deepEqual(sent.filter(name => /create|update|run-data/.test(name)), []);
    }
  }
});

// 2026-12-30: Set up printed Pega's whole JSON answer in its result list.
test('a Pega error is shown in Pega\'s own words, never as raw JSON', async () => {
  const { pegaSaid } = await import('./pega-setup.ts');
  const json = '{"errorClassification":"Execution error","localizedValue":"Execution error.","errorDetails":[{"message":"The branch BP-1 does not exist."}]}';
  assert.equal(pegaSaid(new Error(`500 Internal Server Error: ${json}`)), 'The branch BP-1 does not exist.');
  assert.equal(pegaSaid(new Error(`500 Internal Server Error: ${JSON.stringify(json)}`)), 'The branch BP-1 does not exist.');
  assert.equal(pegaSaid(new Error('404 Not Found: no such data page')), 'no such data page');
  assert.equal(pegaSaid('No answer'), 'No answer');
});
