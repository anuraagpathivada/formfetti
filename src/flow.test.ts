import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalDecisionsOf, alwaysCondition, automaticEvents, caseTypeLabel, caseTypeOfDesign, pegaDateType, recordedStepKind, referenceChoices, parallelSteps, isFlowProblem, orderLikeDesign, placeRecordedStep, stopReason, syncStages, viewTemplateOf } from './flow.ts';
import { addStage, appShellOf, addStep, createFlow, createStage, createStep, designFromFields, pegaInputType, ensureStage, flowManifest, flowSteps, matchStep, moveStep, parseFlow, recordedStepFor, removeStep, stepTemplateOptions, updateStep, viewIdForDesign } from './flow.ts';
import { flatten, parseDesign, templateKey } from './studio.ts';
import { whenRuleName } from './rules.ts';

test('flows: build, move steps across stages, validate', () => {
  let flow = createFlow('Home loan', 'ORG-App-Work-Loan');
  const review = createStage('Review');
  flow = addStage(flow, review);
  const a = createStep('Applicant details', 'assignment', '', 'pyCollectApplicant', 'Applicant');
  const b = createStep('Underwriting', 'approval');
  flow = addStep(addStep(flow, flow.stages[0].id, a), review.id, b);
  assert.deepEqual(flowSteps(flow).map(entry => entry.step.name), ['Create', 'Applicant details', 'Underwriting']);
  flow = moveStep(flow, a.id, 1);
  assert.deepEqual(flow.stages.map(stage => stage.steps.map(step => step.name)), [['Create'], ['Applicant details', 'Underwriting']], 'crosses into the next stage');
  flow = moveStep(flow, a.id, -1);
  assert.equal(flow.stages[0].steps.at(-1)!.name, 'Applicant details');
  flow = updateStep(flow, b.id, { designId: 'd1' });
  assert.equal(flowSteps(flow).find(entry => entry.step.id === b.id)!.step.designId, 'd1');
  assert.equal(parseFlow(JSON.parse(JSON.stringify(flow))).name, 'Home loan');
  assert.throws(() => parseFlow({ ...flow, stages: [{ ...review, steps: [{ ...b, kind: 'weird' }] }] }), /Invalid step/);
  assert.throws(() => parseFlow({ ...flow, stages: [{ ...review, steps: [b, b] }] }), /Invalid step/);
  assert.equal(flowSteps(removeStep(flow, b.id)).length, 2);
  const [withStage, id] = ensureStage(flow, 'review');
  assert.equal(id, review.id); assert.equal(withStage, flow);
  assert.equal(ensureStage(flow, 'Approval')[0].stages.length, 3);
});

test('a step design is prefilled with the Pega fields of its view', () => {
  const design = designFromFields('Applicant details', [
    { property: 'Applicant.FullName', label: 'Full name', kind: 'input', required: true, options: [] },
    { property: 'LoanType', label: 'Loan type', kind: 'select', required: false, options: ['Home', 'Car'] },
  ], 'Home loan');
  parseDesign(design);
  const fields = flatten(design.root).filter(node => node.property);
  assert.deepEqual(fields.map(node => [node.kind, node.property, node.required]), [['input', 'Applicant.FullName', true], ['select', 'LoanType', false]]);
  assert.equal(fields[1].detail, 'Home\nCar');
  assert.equal(fields[0].detail, ''); // no sample placeholder ("Enter your full name") on a Pega field
  assert.ok(flatten(designFromFields('Empty', []).root).some(node => node.kind === 'text' && /no editable fields/.test(node.text)));
});

test('manifest maps each step to its template; assignments match steps by action, view, name, order', () => {
  let flow = createFlow('Home loan', 'ORG-App-Work-Loan');
  const step = createStep('Applicant details', 'assignment', 'design-1', 'pyCollect', 'ApplicantView');
  flow = addStep(flow, flow.stages[0].id, step);
  const manifest = flowManifest(flow, { 'design-1': { name: 'Applicant screen' } });
  assert.equal(manifest.steps[1].template, templateKey(stepTemplateOptions(flow, step)));
  assert.equal(manifest.steps[0].template, null);
  assert.match(manifest.setup, /Create > Applicant details \[flow action pyCollect, view ApplicantView\]/);
  assert.equal(matchStep(flow, { actionId: 'pyCollect' }, 0)?.id, step.id);
  assert.equal(matchStep(flow, { viewId: 'ApplicantView' }, 0)?.id, step.id);
  assert.equal(matchStep(flow, { name: 'applicant details' }, 0)?.id, step.id);
  assert.equal(matchStep(flow, {}, 0)?.name, 'Create');
  assert.notEqual(templateKey(stepTemplateOptions(flow, step)), templateKey(stepTemplateOptions(flow, flow.stages[0].steps[0])));
});

test('a recorded step is matched the way placeRecordedStep finds it; the stage only breaks a tie (W4 review)', () => {
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const review = createStep('Review recipe', 'approval', 'd-review', 'pyApprove', 'Review');
  flow = addStep(flow, flow.stages[0].id, review);
  // A renamed or moved stage still finds its step through the flow action (and by name when there is no action).
  assert.equal(recordedStepFor(flow, 'A stage Pega renamed', 'pyApprove', 'Something else')?.id, review.id);
  assert.equal(recordedStepFor(flow, 'A stage Pega renamed', '', 'review recipe')?.id, review.id);
  // The same flow action in two stages: the stage decides between them.
  const approve = createStep('Approve', 'approval', 'd-approve', 'pyApprove', 'Approve');
  let two = addStage(flow, createStage('Approve'));
  two = addStep(two, two.stages.at(-1)!.id, approve);
  assert.equal(recordedStepFor(two, 'Approve', 'pyApprove', 'Review recipe')?.designId, 'd-approve');
  assert.equal(recordedStepFor(two, 'Create', 'pyApprove', 'Approve')?.designId, 'd-review');
  assert.equal(recordedStepFor(two, 'Nowhere', 'not-an-action', 'not-a-step'), undefined);
});

test('flow app export: a screen whose default library differs from the shell keeps its packages', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const screen = { ...designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]), library: 'mui' as const };
  const shell = designFromFields('Shell', []);
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), pages: { shell: 'h' } };
  const files = exportFlowApp(flow, { s: screen, h: shell });
  assert.match(files['src/screens/Screen1.tsx'], /from '@mui\/material'/);
  assert.ok(JSON.parse(files['package.json']).dependencies['@mui/material'], 'Material UI is a dependency of the app');
});

test('flow app export: one screen per designed step and a DX API case loop', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Home loan', 'ORG-App-Work-Loan');
  const create = designFromFields('Create loan', [{ property: 'Amount', label: 'Amount', kind: 'input', required: true, options: [] }]);
  const review = designFromFields('Review', [{ property: 'Decision', label: 'Decision', kind: 'select', required: true, options: ['Approve', 'Reject'] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  flow = addStep(flow, flow.stages[0].id, createStep('Review application', 'approval', 'r', 'pyApproval', 'ReviewView'));
  flow = addStep(flow, flow.stages[0].id, createStep('Not designed'));
  const files = exportFlowApp(flow, { c: create, r: review });
  assert.ok(files['src/screens/Screen1.tsx'].includes('export default function Screen1('));
  assert.ok(files['src/screens/Screen2.tsx'].includes('export default function Screen2('));
  assert.equal(files['src/StudioView.tsx'], undefined);
  assert.match(files['src/main.tsx'], /import FlowApp from '\.\/FlowApp';[\s\S]*<FlowApp \/>/);
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /dx\('cases\?viewType=none', \{ method: 'POST'/);
  assert.match(app, /method: 'PATCH', eTag: live\.eTag/);
  assert.match(app, /"actionId": "pyApproval"/);
  // The portal: worklist, my cases (the case type's list data page), case page with history and Pulse, sign-in.
  assert.match(app, /rows\('D_pyMyWorkList'\)/);
  // Addresses: /case/<ID or key> and /assignment/<key> open that page, also after sign-in; the address bar follows.
  assert.match(files['src/routes.ts'], /export function routeOf/);
  assert.match(app, /import \{ keepRoute, pathOf, routeOf, takeRoute, workPoolOf \} from '\.\/routes';/);
  assert.match(app, /useState<Page>\(startPage\)/);
  assert.match(app, /keepRoute\(window\.location\.pathname\); void signIn\(\);/);
  // One effect keeps the address in step with every page, the one restored after sign-in included (live 2026-12-08).
  assert.match(app, /const path = pathOf\(page, WORK_POOL\);\n\s*if \(window\.location\.pathname !== path\) try \{ window\.history\.replaceState\(null, '', path\); \}/);
  assert.match(app, /\}, \[page, token\]\);/);
  assert.match(files['README.md'], /\/case\/RC-1/);
  assert.match(files['README.md'], /## Before real people use it[\s\S]*Keep access rules in Pega/);
  assert.match(app, /"D_LoanList"/);
  // Pega's own discovery first (GET data_objects → the case type's defaultListDataView, plan B3), the name as fallback.
  assert.match(app, /caseListOf\(CASE_TYPE, "D_LoanList"\)/);
  assert.match(files['src/pega.ts'], /dx\('data_objects'\)[\s\S]*defaultListDataView/);
  assert.match(app, /D_pyWorkHistory/);
  assert.match(app, /messages\?filterBy=context/);
  assert.match(app, /signIn\(\)/);
  // Checked live on 26.1.1: GET assignments/{ID} rejects viewType=none; the same assignment ID can come back for the
  // next step (pages remount per visit); approvals send Pega's Approve/Reject as pyApprovalResult.
  assert.match(app, /dx\('assignments\/' \+ encodeURIComponent\(id\)\);/);
  assert.match(app, /key=\{page\.id \+ ':' \+ visit\}/);
  assert.match(app, /jsAction === 'approveCase'/);
  assert.match(app, /pyApprovalResult: decision/);
  assert.ok(!/"minHeight"/.test(files['src/screens/Screen2.tsx'].split('\n').find(line => line.includes('studio-view')) ?? ''), 'screens drop the artboard height');
  assert.match(files['src/pega.ts'], /code_challenge_method: 'S256'/);
  assert.match(files['src/pega.ts'], /\/pega-oauth\/token/);
  assert.match(files['vite.config.ts'], /'\/pega-oauth'/);
  assert.ok(files['.env.example'].includes('VITE_PEGA_CLIENT_ID='));
  assert.equal(JSON.parse(files['FLOW.json']).steps.length, 2, 'only designed steps');
  assert.ok(files['.env.example'].includes('VITE_PEGA_CASE_TYPE='));
  assert.throws(() => exportFlowApp(createFlow(), {}), /Link a design/);
});

test('Pega flow problems are recognised so the recorder stops instead of recording them', () => {
  assert.equal(isFlowProblem({ id: 'ASSIGN-WORKBASKET MYORG-DIYRECIPE-WORK RC-17!FLOWPROBLEMS', name: 'Problem Flow Assignment' }), true);
  assert.equal(isFlowProblem({ id: 'ASSIGN-WORKLIST X RC-1!SOMEFLOW', name: 'Problem flow' }), true);
  assert.equal(isFlowProblem({ id: 'ASSIGN-WORKLIST MYORG-DIYRECIPE-WORK RC-17!RECIPECAPTURE_FLOW', name: 'Upload Recipe Photos' }), false);
});

test('recorded screens follow Pega\'s stages: the new flow\'s placeholder Create stage takes the real stage name', () => {
  let ids = 0;
  const design = () => `d${++ids}`;
  const first = placeRecordedStep(createFlow('Recipe'), 'Recipe Intake', { name: 'Enter Recipe Details', kind: 'create', actionId: 'EnterRecipeDetails', viewId: 'v1' }, design);
  assert.deepEqual(first.flow.stages.map(stage => [stage.name, stage.steps.map(step => step.name)]), [['Recipe Intake', ['Enter Recipe Details']]]);
  const second = placeRecordedStep(first.flow, 'Recipe Intake', { name: 'Upload Recipe Photos', kind: 'assignment', actionId: 'Upload', viewId: 'v2' }, design);
  const third = placeRecordedStep(second.flow, 'Recipe Validation', { name: 'Approve Recipe', kind: 'approval', actionId: 'Approve', viewId: 'v3' }, design);
  assert.deepEqual(third.flow.stages.map(stage => [stage.name, stage.steps.map(step => step.name)]), [['Recipe Intake', ['Enter Recipe Details', 'Upload Recipe Photos']], ['Recipe Validation', ['Approve Recipe']]]);
  // Recording again links to what is there and creates no new design.
  const again = placeRecordedStep(third.flow, 'Recipe Intake', { name: 'Enter Recipe Details', kind: 'create', actionId: 'EnterRecipeDetails', viewId: 'v1' }, () => { throw new Error('no design needed'); });
  assert.equal(again.already, true);
  // A stage already named like Pega's absorbs the placeholder's step (in front) and the empty placeholder goes.
  const withIntake = { ...createFlow('X'), stages: [...createFlow('X').stages, { id: 's2', name: 'Recipe Intake', steps: [{ id: 'u', name: 'Upload', kind: 'assignment' as const, designId: 'x', actionId: 'Upload', viewId: '' }] }] };
  const merged = placeRecordedStep(withIntake, 'Recipe Intake', { name: 'Enter Recipe Details', kind: 'create', actionId: 'Enter', viewId: '' }, design);
  assert.deepEqual(merged.flow.stages.map(stage => [stage.name, stage.steps.map(step => step.name)]), [['Recipe Intake', ['Enter Recipe Details', 'Upload']]]);
});

test('fields of a studio-published form keep the designed order', () => {
  const design = designFromFields('Recipe', [
    { property: 'RecipeTitle', label: 'Title', kind: 'input', required: true, options: [] },
    { property: 'Servings', label: 'Servings', kind: 'input', required: false, options: [] },
    { property: 'CookingDetails.RestingTime', label: 'Resting', kind: 'input', required: false, options: [] },
  ]);
  const recorded = ['CookingDetails.RestingTime', 'Unknown', 'Servings', 'RecipeTitle'].map(property => ({ property }));
  assert.deepEqual(orderLikeDesign(recorded, design).map(field => field.property), ['RecipeTitle', 'Servings', 'CookingDetails.RestingTime', 'Unknown']);
  assert.equal(viewTemplateOf({ uiResources: { root: { config: { name: 'Enter' } }, resources: { views: { Enter: [{ config: { template: 'Studio_Forms_X' } }] } } } }), 'Studio_Forms_X');
  assert.equal(viewTemplateOf({}), '');
});

test('flows get a readable name from the case type ID', () => {
  assert.equal(caseTypeLabel('MyOrg-DIYRecipe-Work-RecipeCapture'), 'Recipe Capture');
  assert.equal(caseTypeLabel('ORG-App-Work-Loan_Application'), 'Loan Application');
});

test('the flow mirrors the case type\'s stages: order, alternates, and stages passed without screens', () => {
  let flow = createFlow('Recipe Capture');
  const stages = [
    { name: 'Recipe Intake', type: 'Primary', status: 'completed' }, { name: 'Recipe Validation', type: 'Primary', status: 'completed' },
    { name: 'Recipe Collection', type: 'Primary', status: 'completed' }, { name: 'Recipe Rework', type: 'Alternate', status: 'future' },
    { name: 'Approval Rejection', type: 'Alternate', status: 'future' },
  ];
  flow = placeRecordedStep(flow, 'Recipe Intake', { name: 'Enter Recipe Details', kind: 'create', actionId: 'Enter', viewId: '' }, () => 'd1').flow;
  flow = syncStages(flow, stages);
  assert.deepEqual(flow.stages.map(stage => [stage.name, stage.steps.length, !!stage.alternate, !!stage.automatic]), [
    ['Recipe Intake', 1, false, false], ['Recipe Validation', 0, false, true], ['Recipe Collection', 0, false, true],
    ['Recipe Rework', 0, true, false], ['Approval Rejection', 0, true, false],
  ]);
  // A later run records a screen in a stage: it stops being "automatic"; user-made stages stay after Pega's.
  flow = placeRecordedStep(flow, 'Recipe Validation', { name: 'Get Approval', kind: 'approval', actionId: 'Approve', viewId: '' }, () => 'd2').flow;
  flow = syncStages({ ...flow, stages: [...flow.stages, { id: 'mine', name: 'My extra stage', steps: [] }] }, stages);
  assert.equal(flow.stages[1].automatic, undefined);
  assert.equal(flow.stages.at(-1)?.name, 'My extra stage');
  assert.doesNotThrow(() => parseFlow(JSON.parse(JSON.stringify(flow))));
  // Pega lists visited alternates first: alternates follow their IDs (the case designer's order) instead.
  const visited = [
    { id: 'PRIM0', name: 'Recipe Intake', type: 'Primary' }, { id: 'ALT3', name: 'Approval Rejection', type: 'Alternate' },
    { id: 'ALT1', name: 'Recipe Rework', type: 'Alternate' }, { id: 'ALT2', name: 'Recipe Rejection', type: 'Alternate' },
  ];
  assert.deepEqual(syncStages(createFlow('X'), visited).stages.map(stage => stage.name), ['Recipe Intake', 'Recipe Rework', 'Recipe Rejection', 'Approval Rejection', 'Create']);
});

test('approval screens offer Approve / Reject as the pyApprovalResult decision', () => {
  const data = { uiResources: { actionButtons: { main: [{ jsAction: 'approveCase', name: 'Approve', actionID: 'Approve' }], secondary: [{ jsAction: 'rejectCase', name: 'Reject' }, { jsAction: 'cancelAssignment', name: 'Cancel' }] } } };
  assert.deepEqual(approvalDecisionsOf(data), [{ label: 'Approve', value: 'Approved' }, { label: 'Reject', value: 'Rejected' }]);
  assert.deepEqual(approvalDecisionsOf({ uiResources: { actionButtons: { main: [{ jsAction: 'finishAssignment', name: 'Submit' }] } } }), []);
});

test('stopReason names who has the next step, or why an open case has none', () => {
  const base = { id: 'O-W RC-1', businessId: 'RC-1', status: 'New', stage: { label: 'Recipe Validation' } };
  const queue = stopReason({ ...base, assignments: [{ name: 'Get Approval', canPerform: false, assignee: 'Authors', assigneeType: 'workbasket' }] });
  assert.equal(queue.waiting, true);
  assert.match(queue.text, /"Get Approval" in work queue Authors in stage Recipe Validation/);
  assert.match(queue.text, /studio operator cannot perform.*record as the signed-in user/);
  const asUser = stopReason({ ...base, assignments: [{ name: 'Get Approval', canPerform: false, assignee: 'Authors', assigneeType: 'workbasket' }] }, true).text;
  assert.match(asUser, /the signed-in user cannot perform/);
  assert.doesNotMatch(asUser, /record as/);
  assert.match(stopReason({ ...base, assignments: [{ name: 'Review', canPerform: false, assignee: 'Ada', assigneeType: 'worklist' }] }).text, /"Review" with Ada/);
  const idle = stopReason({ ...base, assignments: [] });
  assert.equal(idle.waiting, true);
  assert.match(idle.text, /no assignment: Pega is waiting/);
  const done = stopReason({ ...base, status: 'Resolved-Completed', assignments: [] });
  assert.deepEqual([done.waiting, /finished/.test(done.text)], [false, true]);
});

test('automaticEvents lists what Pega did on its own, once, oldest first', () => {
  const seen = new Set<string>();
  const row = (key: string, time: string, message: string, memo: string | null = null) => ({ pzInsKey: key, pxTimeCreated: time, pyMessageKey: message, pyMemo: memo });
  const rows = [
    row('h5', '2026-11-13T10:00:05Z', 'Status changed to Resolved-Unspecified.'),
    row('h4', '2026-11-13T10:00:04Z', 'Case moved from Recipe Validation to Recipe Collection via automatic stage transition.', 'Case moved from Recipe Validation to Recipe Collection via automatic stage transition.'),
    row('h3', '2026-11-13T10:00:03Z', 'Assignment to "Approve" completed by performing a "Approval" with the outcome: "Approved".'),
    row('h2', '2026-11-13T10:00:02Z', 'Assigned to DIYRecipe:Authors to "Please approve" '),
    row('h1', '2026-11-13T10:00:01Z', 'Item created.'),
  ];
  assert.deepEqual(automaticEvents(rows, seen), ['Case moved from Recipe Validation to Recipe Collection via automatic stage transition.', 'Status changed to Resolved-Unspecified.']);
  assert.deepEqual(automaticEvents(rows, seen), []);
  // A stage move the recorder asked for is not repeated; one made by Pega's own "Change stage" step is shown.
  const moves = [row('m1', '2026-11-13T10:01:00Z', 'Case moved from Recipe Validation to Recipe Rework.'), row('m2', '2026-11-13T10:02:00Z', 'Case moved from Recipe Rework to Recipe Validation.')];
  assert.deepEqual(automaticEvents(moves, seen, 'Recipe Rework'), ['Case moved from Recipe Rework to Recipe Validation.']);
});

test('redesigned screens: a step keeps its recorded screen; the flow chooses which one preview, publish and export use', async () => {
  const { screenOf, withScreens, redesignCount } = await import('./flow.ts');
  let flow = createFlow('Loan', 'ORG-App-Work-Loan');
  const first = flow.stages[0].steps[0];
  flow = updateStep(flow, first.id, { designId: 'recorded-1' });
  flow = addStep(flow, flow.stages[0].id, createStep('Review', 'approval', 'recorded-2', 'pyApproval'));
  const second = flow.stages[0].steps[1];
  flow = updateStep(flow, first.id, { redesignId: 'styled-1' });
  assert.equal(redesignCount(flow), 1);
  // Default: redesigned where a step has one, else as recorded.
  assert.equal(screenOf(flow, flow.stages[0].steps[0]), 'styled-1');
  assert.equal(screenOf(flow, second), 'recorded-2');
  assert.deepEqual(withScreens(flow).stages[0].steps.map(step => step.designId), ['styled-1', 'recorded-2']);
  // "As recorded" leaves every step as it was recorded; the redesign is kept for later.
  const recorded = { ...flow, screens: 'recorded' as const };
  assert.deepEqual(withScreens(recorded).stages[0].steps.map(step => step.designId), ['recorded-1', 'recorded-2']);
  assert.equal(withScreens(recorded).stages[0].steps[0].redesignId, 'styled-1');
  // Stored flows keep both; bad values are dropped instead of breaking the flow.
  const stored = parseFlow(JSON.parse(JSON.stringify({ ...flow, screens: 'other' })));
  assert.equal(stored.screens, undefined);
  assert.equal(stored.stages[0].steps[0].redesignId, 'styled-1');
  const broken = JSON.parse(JSON.stringify(flow));
  broken.stages[0].steps[0].redesignId = '';
  assert.equal(parseFlow(broken).stages[0].steps[0].redesignId, undefined);
  // The exported app uses the screen in use.
  const { exportFlowApp } = await import('./flow-export.ts');
  const styled = designFromFields('Styled', [{ property: 'Amount', label: 'Styled amount', kind: 'input', required: true, options: [] }]);
  const plain = designFromFields('Plain', [{ property: 'Amount', label: 'Plain amount', kind: 'input', required: true, options: [] }]);
  const review = designFromFields('Review', [{ property: 'Decision', label: 'Decision', kind: 'select', required: true, options: ['Approve'] }]);
  const designs = { 'styled-1': styled, 'recorded-1': plain, 'recorded-2': review };
  assert.ok(exportFlowApp(withScreens(flow), designs)['src/screens/Screen1.tsx'].includes('Styled amount'));
  assert.ok(exportFlowApp(withScreens(recorded), designs)['src/screens/Screen1.tsx'].includes('Plain amount'));
});

test('parallel steps: every performable assignment is listed and named, one open step needs no note', () => {
  const both = parallelSteps([{ id: 'A', name: 'Check ID', canPerform: true }, { id: 'B', name: 'Check income', canPerform: true }, { id: 'C', name: 'Manager sign-off', canPerform: false }]);
  assert.deepEqual(both.open.map(item => item.id), ['A', 'B']);
  assert.match(both.note, /2 steps are open at the same time.*"Check ID", "Check income"/);
  assert.equal(parallelSteps([{ id: 'A', name: 'Only', canPerform: true }]).note, '');
});

test('flow app export: home and case pages designed in the studio, live Pega widgets', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const page = (which: 'home' | 'casePage') => { const design = createDesign('blank'); design.root = appPageStarter(which, 'Recipe'); return design; };
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const designs = { c: designFromFields('Create', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]), h: page('home'), p: page('casePage') };
  const plain = exportFlowApp(flow, designs);
  assert.equal(plain['src/pages/Home.tsx'], undefined);
  assert.match(plain['src/FlowApp.tsx'], /<Worklist open=\{open\} \/>/);
  const files = exportFlowApp({ ...flow, pages: { home: 'h', casePage: 'p' } }, designs);
  assert.match(files['src/pages/Home.tsx'], /export default function HomePage\(/);
  assert.match(files['src/pages/CaseView.tsx'], /export default function CaseView\(/);
  assert.match(files['src/pages/CaseView.tsx'], /from '\.\.\/StudioCase'/);
  assert.match(files['src/pages/CaseView.tsx'], /D_pyWorkHistory/);
  assert.match(files['src/pages/CaseView.tsx'], /@P \.pzInsKey/);
  assert.ok(files['src/StudioCase.tsx'] && files['src/rich.ts']);
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /import HomePage, \{ USES_OPERATOR as HomeUsesOperator \} from '\.\/pages\/Home';/);
  assert.match(app, /<DesignedHome open=\{open\} \/>/);
  assert.match(app, /<LiveCaseView key=\{page\.id \+ ':' \+ visit\} id=\{page\.id\} open=\{open\} View=\{CaseView\} operator=\{CaseViewUsesOperator\} \/>/);
  assert.match(app, /pzInsKey: data\.info\.ID/);
  // A page whose design is gone falls back to the built-in page.
  assert.match(exportFlowApp({ ...flow, pages: { home: 'gone' } }, designs)['src/FlowApp.tsx'], /<Worklist open=\{open\} \/>/);
});

test('app pages: field lines name their case property; the starter uses the case type properties', async () => {
  const { fieldLine, richMarkup } = await import('./rich.ts');
  const { appPageStarter } = await import('./sections.ts');
  assert.deepEqual(fieldLine('Recipe title | Lemon tart | .RecipeTitle'), { label: 'Recipe title', value: 'Lemon tart', property: '.RecipeTitle' });
  assert.deepEqual(fieldLine('Cuisine | @P .Cuisine.Name'), { label: 'Cuisine', value: '', property: '.Cuisine.Name' });
  assert.deepEqual(fieldLine('Ratio | 3 | 4'), { label: 'Ratio', value: '3 | 4', property: '' });
  const page = appPageStarter('casePage', 'Recipe', [{ label: 'Recipe title', property: 'RecipeTitle' }, { label: 'Cuisine', property: '.CuisineType' }]);
  const all = (node: any): any[] => [node, ...node.children.flatMap(all)];
  const details = all(page).find(node => node.kind === 'details');
  assert.equal(details.detail, 'Recipe title | — | .RecipeTitle\nCuisine | — | .CuisineType');
  // The design shows the sample, never the property path.
  assert.doesNotMatch(richMarkup(details), /\.RecipeTitle/);
  assert.ok(all(page).some(node => node.kind === 'fileupload'));
  assert.equal(all(appPageStarter('casePage', 'Recipe')).some(node => node.kind === 'details'), false);
});

test('app shell: the menu designed in the studio and its theme drive the exported app', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const { richMarkup } = await import('./rich.ts');
  const shell = createDesign('blank');
  shell.root = appPageStarter('shell', 'Recipe');
  shell.theme = { ...shell.theme, preset: 'ocean' } as typeof shell.theme;
  const nav = shell.root.children[0].children[0];
  assert.equal(nav.kind, 'appnav', 'the menu sits in the frame\'s Menu column');
  const markup = richMarkup(nav);
  assert.match(markup, /data-studio-nav="work"[^>]*aria-current="page"/);
  assert.match(markup, /data-studio-nav="create"/);
  assert.match(markup, /data-studio-nav="signout"/);
  assert.match(richMarkup({ ...nav, options: { ...nav.options, layout: 'top' } }), /flex-wrap items-center/);
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const designs = { c: designFromFields('Create', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]), s: shell };
  const files = exportFlowApp({ ...flow, pages: { shell: 's' } }, designs);
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /import \{ AppNav \} from '\.\/StudioCase';/);
  assert.match(app, /<AppNav node=\{navFor\(operatorPage\)\}/);
  assert.match(app, /studio-app studio-app-side/);
  assert.doesNotMatch(app, /className="studio-app-nav"/);
  assert.ok(files['src/StudioCase.tsx'].includes('export function AppNav'));
  assert.match(exportFlowApp(flow, designs)['src/FlowApp.tsx'], /className="studio-app-nav ff-rail"/);
});

test('case page: the properties its fields name are read for the open case', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const page = createDesign('blank');
  page.root = appPageStarter('casePage', 'Recipe', [{ label: 'Recipe title', property: 'RecipeTitle' }, { label: 'Cuisine', property: 'CuisineType' }]);
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const app = exportFlowApp({ ...flow, pages: { casePage: 'p' } }, { c: designFromFields('Create', []), p: page })['src/FlowApp.tsx'];
  assert.match(app, /const CASE_FIELDS: string\[\] = \["RecipeTitle","CuisineType"\];/);
  assert.match(app, /data_views\/' \+ await caseList\(\)/);
});

test('case tags and related cases: studio components that are live on an exported case page', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const { richMarkup } = await import('./rich.ts');
  const page = createDesign('blank');
  page.root = appPageStarter('casePage', 'Recipe');
  const all = (node: any): any[] => [node, ...node.children.flatMap(all)];
  const related = all(page.root).find(node => node.kind === 'relatedcases');
  const tags = all(page.root).find(node => node.kind === 'tags');
  assert.ok(related && tags && !tags.property);
  assert.match(richMarkup(related), /Lemon drizzle cake/);
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const files = exportFlowApp({ ...flow, pages: { casePage: 'p' } }, { c: designFromFields('Create', [{ property: 'Tags', label: 'Tags', kind: 'tags', required: false, options: [] }]), p: page });
  const view = files['src/pages/CaseView.tsx'];
  assert.equal((view.match(/<CaseWidget node=\{CASE_NODES\[/g) ?? []).length >= 2, true);
  assert.match(files['src/FlowApp.tsx'], /tags\/' \+ encodeURIComponent\(tag\.key\)/);
  assert.match(files['src/FlowApp.tsx'], /related_cases/);
  assert.match(files['src/StudioCase.tsx'], /function RelatedLive/);
  // A tags field with a property on a step screen stays a form field.
  assert.doesNotMatch(files['src/screens/Screen1.tsx'], /<CaseWidget/);
});

test('case page Details edit through Pega\'s Edit details action', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const { editFieldFor, toInput, fromInput, defaultOptions } = await import('./rich.ts');
  const field = (property: string, label: string, type = 'TextInput', readOnly = false) => ({ property, label, type, required: false, readOnly, value: '', options: [] });
  const fields = [field('RecipeTitle', 'Recipe title'), field('CuisineType', 'Cuisine', 'Dropdown'), field('pyID', 'Case ID', 'TextInput', true)];
  // The line's property wins; without one the label matches a field's label or property name.
  assert.equal(editFieldFor('Cuisine type | Italian | .CuisineType', fields)?.property, 'CuisineType');
  assert.equal(editFieldFor('Recipe title | Lemon cake', fields)?.property, 'RecipeTitle');
  assert.equal(editFieldFor('Cuisine | x', fields)?.property, 'CuisineType');
  assert.equal(editFieldFor('Servings | 4 | .Servings', fields), undefined);
  // Date-times go to the local datetime-local control and back to ISO; numbers back to numbers.
  const when = field('Due', 'Due', 'DateTime');
  assert.equal(new Date(String(fromInput(when, toInput(when, '2026-11-15T10:30:00.000Z')))).toISOString(), '2026-11-15T10:30:00.000Z');
  assert.equal(toInput(field('D', 'D', 'Date'), '2026-11-15'), '2026-11-15');
  assert.equal(fromInput(field('N', 'N', 'Integer'), '4'), 4);
  assert.equal(defaultOptions('details').edit, true);
  const page = createDesign('blank');
  page.root = appPageStarter('casePage', 'Recipe');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const files = exportFlowApp({ ...flow, pages: { casePage: 'p' } }, { c: designFromFields('Create', [{ property: 'Title', label: 'Title', kind: 'input', required: false, options: [] }]), p: page });
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /availableActions \?\? \[\]\)\.some\(\(action: any\) => action\.ID === 'pyUpdateCaseDetails'\)/);
  assert.match(app, /actions\/pyUpdateCaseDetails\?viewType=form/);
  assert.match(app, /actions\/pyUpdateCaseDetails\?viewType=none', \{ method: 'PATCH', eTag: editTag\.current/);
  assert.match(files['src/StudioCase.tsx'], /function DetailsLive/);
});

test('appShellOf finds the app a page or step screen belongs to, never for the shell itself', () => {
  const stage = createStage('Intake');
  stage.steps.push(createStep('Enter', 'create', 'step-design'));
  const flow = { ...createFlow('Recipes'), stages: [stage], pages: { home: 'home-design', casePage: 'case-design', shell: 'shell-design' } };
  assert.equal(appShellOf([flow], 'home-design')?.shellId, 'shell-design');
  assert.equal(appShellOf([flow], 'case-design')?.flow.name, 'Recipes');
  assert.equal(appShellOf([flow], 'step-design')?.shellId, 'shell-design');
  assert.equal(appShellOf([flow], 'shell-design'), null);
  assert.equal(appShellOf([flow], 'other'), null);
  assert.equal(appShellOf([{ ...flow, pages: { home: 'home-design' } }], 'home-design'), null);
});

test('the exported app sends several-choice values as DX page instructions (delete removed, append new)', async () => {
  const { PEGA_CLIENT_TS, portalAppSource } = await import('./portal-export.ts');
  // Checked live on 26.1: Pega ignores an empty list in content. Pega's instructions (skill
  // methodology-dx-api-assignment-action): DELETE removed rows by 1-based index, last first; APPEND new keys (B1).
  assert.match(PEGA_CLIENT_TS, /export function submission\(values: Record<string, unknown>, current: Record<string, unknown> = \{\}, allowed\?: Set<string>, listKeys: Record<string, string> = \{\}\)/);
  assert.match(PEGA_CLIENT_TS, /const target = '\.' \+ property;/);
  assert.match(PEGA_CLIENT_TS, /for \(let index = had\.length; index >= 1; index--\) if \(!wanted\.has\(had\[index - 1\]\)\) pageInstructions\.push\(\{ instruction: 'DELETE', target, listIndex: index \}\)/);
  assert.match(PEGA_CLIENT_TS, /instruction: 'APPEND', target, content: \{ \[keyProperty\]: key \}/);
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test');
  assert.match(app, /const \{ dropped: _left, \.\.\.sent \} = submission\(entered, live\.current, live\.allowed, \{ \.\.\.Object\.fromEntries\(live\.fields[^)]*\)\.map\(field => \[field\.property, field\.source!\.key\]\)\), \.\.\.\(live\.step \? SCREEN_LIST_KEYS\[live\.step\.screen\] : \{\}\) \}\)/);
  assert.match(app, /allowed: viewProperties\(view\.data\)/);
  assert.match(app, /current: \(info\.content \?\? \{\}\) as Record<string, unknown>/);
});

test('the exported app drops a sign-in Pega refuses (401) and reloads to "Sign in with Pega"; never a dev token, never a loop', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('const KEY =');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', PEGA_CLIENT_TS.indexOf('export async function dxCall(')) + 3;
  const code = stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export (async )?function/g, '$1function').replace(/export (const|class)/g, '$1');
  const run = (devToken: string, status: number, saved: boolean, pathname = '/claims/M-1') => {
    const store = new Map<string, string>(saved ? [['studio-app.token', JSON.stringify({ token: 't', expires: Date.now() + 3_600_000 })]] : []);
    const sessionStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) };
    const reloads: string[] = [];
    const window = { location: { pathname, replace: (to: string) => reloads.push(to) } };
    const fetch = async () => ({ ok: status < 400, status, json: async () => ({}), headers: { get: () => '' } });
    const api = new Function('sessionStorage', 'window', 'fetch', 'devToken', 'clientId', 'prweb', 'server', `${code}; return { dx, dxCall };`)(sessionStorage, window, fetch, devToken, 'client', 'https://pega/prweb', 'https://pega/prweb/app/x');
    return { api, store, reloads };
  };
  const expired = run('', 401, true);
  await assert.rejects(expired.api.dx('cases/X'), /Your Pega session expired/);
  assert.equal(expired.store.has('studio-app.token'), false, 'the refused token is dropped');
  assert.deepEqual(expired.reloads, ['/claims/M-1'], 'reloaded at the same address: the app then shows Sign in with Pega');
  assert.equal(expired.store.get('studio-app.expired'), '1', 'the sign-in screen then says why');
  const offsite = run('', 401, true, '//evil.example/x');
  await assert.rejects(offsite.api.dx('cases/X'));
  assert.deepEqual(offsite.reloads, ['/evil.example/x'], 'never another host');
  const together = run('', 401, true);
  await Promise.allSettled([together.api.dx('a'), together.api.dx('b'), together.api.dxCall('GET', 'c')]);
  assert.deepEqual(together.reloads, ['/claims/M-1'], 'several 401s at once: one reload');
  const bulk = run('', 401, true);
  assert.equal((await bulk.api.dxCall('PATCH', 'cases/X')).status, 401);
  assert.deepEqual(bulk.reloads, ['/claims/M-1'], 'dxCall too');
  const dev = run('dev-token', 401, true);
  await assert.rejects(dev.api.dx('cases/X'));
  assert.deepEqual(dev.reloads, [], 'a development token is never dropped');
  const none = run('', 401, false);
  await assert.rejects(none.api.dx('cases/X'));
  assert.deepEqual(none.reloads, [], 'nothing saved: no reload loop');
  const other = run('', 403, true);
  await assert.rejects(other.api.dx('cases/X'), /not allowed/);
  assert.equal(other.store.has('studio-app.token'), true, 'only a 401 drops the sign-in');
  assert.deepEqual(other.reloads, []);
});

test('the exported app\'s caseListOf runs as generated: Pega\'s queryable default list view, else the fallback; a failed read is not kept', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('let dataObjects');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', PEGA_CLIENT_TS.indexOf('export async function caseListOf(')) + 3;
  const code = stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export async function/g, 'async function');
  const answers: (() => Promise<unknown>)[] = [];
  let reads = 0;
  const dx = () => { reads += 1; return answers.shift()!(); };
  const caseListOf = new Function('dx', `${code}; return caseListOf;`)(dx) as (caseTypeID: string, fallback: string) => Promise<string>;
  // The first read fails: the fallback, and the next call reads again.
  answers.push(() => Promise.reject(new Error('offline')));
  assert.equal(await caseListOf('MyOrg-App-Work-Loan', 'D_LoanList'), 'D_LoanList');
  answers.push(async () => ({ data: { dataObjects: [
    { classID: 'myorg-app-work-loan', defaultListDataView: 'D_LoanIntakeList', isDefaultListDataViewQueryable: true },
    { classID: 'MyOrg-App-Work-Claim', defaultListDataView: 'D_ClaimList', isDefaultListDataViewQueryable: false },
    { classID: 'MyOrg-App-Work-Odd', defaultListDataView: 'not a page' },
  ] } }));
  assert.equal(await caseListOf('MyOrg-App-Work-Loan', 'D_LoanList'), 'D_LoanIntakeList');
  assert.equal(await caseListOf('MyOrg-App-Work-Claim', 'D_ClaimFallback'), 'D_ClaimFallback', 'Pega says it cannot be queried');
  assert.equal(await caseListOf('MyOrg-App-Work-Odd', 'D_OddList'), 'D_OddList');
  assert.equal(await caseListOf('MyOrg-App-Work-None', 'D_NoneList'), 'D_NoneList');
  assert.equal(reads, 2, 'a good answer is read once for the session');
});

test('the exported app sends several-choice values: removed rows deleted last first, new keys appended as { pyGUID }, plain values in content (B1)', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  // Run the generated helpers themselves (content + submission), not a copy.
  const start = PEGA_CLIENT_TS.indexOf('export function content(');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', PEGA_CLIENT_TS.indexOf('export function submission(')) + 3;
  const code = stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export function/g, 'function');
  const submission = new Function(`${code}; return submission;`)() as (values: Record<string, unknown>, current?: Record<string, unknown>) => Record<string, unknown>;
  // Remove 1, add 1 (live re-test QA4 7.13): only R-1 deleted, R-4 appended; R-2's row (with its other properties) stays.
  assert.deepEqual(submission({ RecipeTitle: 'Soup', PairedRecipes: ['R-2', 'R-4'] }, { PairedRecipes: [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }] }), {
    content: { RecipeTitle: 'Soup' },
    pageInstructions: [
      { instruction: 'DELETE', target: '.PairedRecipes', listIndex: 1 },
      { instruction: 'APPEND', target: '.PairedRecipes', content: { pyGUID: 'R-4' } },
    ],
  });
  // Several removed: highest index first (Pega applies the instructions in the order sent).
  assert.deepEqual(submission({ PairedRecipes: ['R-2'] }, { PairedRecipes: [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }, { pyGUID: 'R-3' }] }), {
    content: {}, pageInstructions: [{ instruction: 'DELETE', target: '.PairedRecipes', listIndex: 3 }, { instruction: 'DELETE', target: '.PairedRecipes', listIndex: 1 }],
  });
  // Only added: appended after the rows kept.
  assert.deepEqual(submission({ PairedRecipes: ['R-1', 'R-5'] }, { PairedRecipes: [{ pyGUID: 'R-1', RecipeName: 'A' }] }), {
    content: {}, pageInstructions: [{ instruction: 'APPEND', target: '.PairedRecipes', content: { pyGUID: 'R-5' } }],
  });
  // A new order (or a new key placed before a kept one): DELETE ALL, then every key in the order chosen.
  assert.deepEqual(submission({ PairedRecipes: ['R-2', 'R-1'] }, { PairedRecipes: [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }] }), {
    content: {}, pageInstructions: [
      { instruction: 'DELETE ALL', target: '.PairedRecipes' },
      { instruction: 'APPEND', target: '.PairedRecipes', content: { pyGUID: 'R-2' } }, { instruction: 'APPEND', target: '.PairedRecipes', content: { pyGUID: 'R-1' } },
    ],
  });
  assert.deepEqual((submission({ PairedRecipes: ['R-9', 'R-1'] }, { PairedRecipes: [{ pyGUID: 'R-1' }] }) as any).pageInstructions[0], { instruction: 'DELETE ALL', target: '.PairedRecipes' });
  // A key repeated in the case's list: DELETE ALL as well (a delete by key would be ambiguous).
  assert.deepEqual((submission({ PairedRecipes: ['R-1'] }, { PairedRecipes: [{ pyGUID: 'R-1' }, { pyGUID: 'R-1' }] }) as any).pageInstructions, [
    { instruction: 'DELETE ALL', target: '.PairedRecipes' }, { instruction: 'APPEND', target: '.PairedRecipes', content: { pyGUID: 'R-1' } },
  ]);
  // Emptied list: only the deletes (Pega ignores [] in content); no list at all: no instructions.
  assert.deepEqual(submission({ PairedRecipes: [] }, { PairedRecipes: [{ pyGUID: 'R-1' }] }), { content: {}, pageInstructions: [{ instruction: 'DELETE', target: '.PairedRecipes', listIndex: 1 }] });
  assert.deepEqual(submission({ 'Customer.Name': 'Ada' }), { content: { Customer: { Name: 'Ada' } } });
  // A list the step's data does not hold (not in the view): not sent, Pega would refuse the whole Submit.
  assert.deepEqual(submission({ PairedRecipes: ['R-1'] }, {}), { content: {} });
  // Tags on a text property: its entries as text, one per line.
  assert.deepEqual(submission({ CuisineType: ['Italian', 'Thai'] }, { CuisineType: '' }), { content: { CuisineType: 'Italian\nThai' } });
  // A value the user emptied is sent as '' (Pega clears it); an empty value that was empty stays out.
  assert.deepEqual(submission({ Notes: '', Other: '' }, { Notes: 'abc', Other: '' }), { content: { Notes: '' } });
  // Only properties of the step's view (Pega refuses the whole Submit for others); the left-out ones are named back.
  const allowed = new Set(['RecipeTitle', 'CookingDetails.CookingNotes']);
  assert.deepEqual((submission as any)({ RecipeTitle: 'Soup', 'CookingDetails.CookingNotes': 'Salt', Servings: 4 }, {}, allowed), { content: { RecipeTitle: 'Soup', CookingDetails: { CookingNotes: 'Salt' } }, dropped: ['Servings'] });
  // The same records as the case holds: nothing sent, Pega keeps its rows (review, item 2).
  assert.deepEqual(submission({ Title: 'x', PairedRecipes: ['R-1', 'R-2'] }, { PairedRecipes: [{ pyGUID: 'R-1', RecipeName: 'A' }, { pyGUID: 'R-2' }] }), { content: { Title: 'x' } });
  // A list keyed by its own selection key (from Pega's view): the case's rows read and the new ones written under it.
  assert.deepEqual((submission as any)({ Photos: ['P-2'] }, { Photos: [{ PhotoID: 'P-1' }] }, undefined, { Photos: 'PhotoID' }), {
    content: {}, pageInstructions: [{ instruction: 'DELETE', target: '.Photos', listIndex: 1 }, { instruction: 'APPEND', target: '.Photos', content: { PhotoID: 'P-2' } }],
  });
  assert.deepEqual((submission as any)({ Photos: ['P-1'] }, { Photos: [{ PhotoID: 'P-1' }] }, undefined, { Photos: 'PhotoID' }), { content: {} });
  // A single reference never chosen here (undefined): not sent at all, never an empty key.
  assert.deepEqual(submission({ 'RecipeCollection.pyGUID': undefined }, { RecipeCollection: { pyGUID: 'G1' } }), { content: {} });
});

test('the exported app reads every property a step\'s view references (nested and lists too)', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('export function viewProperties(');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', start) + 3;
  const viewProperties = new Function(`${stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export function/g, 'function')}; return viewProperties;`)() as (data: unknown) => Set<string>;
  const data = { uiResources: { root: { config: { name: 'Step', template: 'T', fieldAValue: '@P .RecipeTitle' }, children: [{ type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .CookingDetails.CookingNotes' } }, { type: 'ObjectReference', config: { pagelistValue: '@P .RecipePhotos' } }] }] }, resources: { views: {} } } };
  assert.deepEqual([...viewProperties(data)].sort(), ['CookingDetails.CookingNotes', 'RecipePhotos', 'RecipeTitle']);
});

test('app page starters speak the case type: its name, stages and steps, never the generic loan samples', async () => {
  const { appPageStarter } = await import('./sections.ts');
  const text = (node: { text?: string; detail?: string; children: unknown[] }): string => [node.text ?? '', node.detail ?? '', ...(node.children as never[]).map(text)].join('\n');
  const flow = { stages: ['Recipe Intake', 'Recipe Validation'], steps: ['Enter Recipe Details', 'Upload Recipe Photos'] };
  for (const page of ['home', 'casePage', 'shell'] as const) {
    const all = text(appPageStarter(page, 'Recipe Capture', [], flow) as never);
    assert.doesNotMatch(all, /loan|L-20431|payslip|Alex Morgan|Underwriting/i, page);
  }
  const casePage = text(appPageStarter('casePage', 'Recipe Capture', [], flow) as never);
  assert.match(casePage, /Recipe Capture \| RC-1001/);
  assert.match(casePage, /Recipe Intake\nRecipe Validation/);
  assert.match(casePage, /Enter Recipe Details \| RC-1001 · Recipe Capture/);
  assert.match(text(appPageStarter('home', 'Recipe Capture', [], flow) as never), /Upload Recipe Photos/);
});

test('recorded fields keep Pega\'s number, money and percentage types', () => {
  assert.equal(pegaInputType('Integer'), 'number');
  assert.equal(pegaInputType('Decimal'), 'number');
  assert.equal(pegaInputType('Percentage'), 'percentage');
  assert.equal(pegaInputType('Decimal-Currency'), 'currency');
  assert.equal(pegaInputType('Text'), '');
  const design = designFromFields('Prefs', [
    { property: '.CollectionPosition', label: 'Collection position', kind: 'input', required: false, options: [], type: 'Integer' },
    { property: '.Done', label: 'Completeness', kind: 'input', required: false, options: [], type: 'Percentage' },
    { property: '.Name', label: 'Name', kind: 'input', required: false, options: [], type: 'Text' },
  ]);
  const inputs = flatten(design.root).filter(node => node.kind === 'input');
  assert.deepEqual(inputs.map(node => node.options?.type ?? ''), ['number', 'percentage', 'text']);
  assert.equal(design.root.height, 0, 'no minimum height left over from the blank canvas');
});

test('recorded screens: date-times and times keep their Type, lists keep a region, read-only fields stay read-only', async () => {
  const { ruleState } = await import('./rules.ts');
  const { checkDesign } = await import('./guidelines.ts');
  assert.equal(pegaDateType('Date Time'), 'datetime');
  assert.equal(pegaDateType('DateTime'), 'datetime');
  assert.equal(pegaDateType('TimeOfDay'), 'time');
  assert.equal(pegaDateType('Date'), '');
  const design = designFromFields('Enter recipe details', [
    { property: 'PlannedFor', label: 'Planned for', kind: 'date', required: false, options: [], type: 'Date Time' },
    { property: 'ServeAt', label: 'Serve at', kind: 'date', required: false, options: [], type: 'TimeOfDay' },
    { property: 'Cost', label: 'Cost', kind: 'input', required: false, options: [], type: 'Currency' },
    { property: 'Ingredients', label: 'Ingredients', kind: 'region', required: false, options: [], type: 'Page List', readOnly: true },
    { property: 'RecipeCompletenessScore', label: 'Completeness score', kind: 'input', required: false, options: [], type: 'Decimal', readOnly: true, calculated: true },
  ]);
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  const nodes = flatten(parsed.root);
  const by = (name: string) => nodes.find(node => node.name === name)!;
  assert.equal(by('Planned for').options.type, 'datetime');
  assert.equal(by('Serve at').options.type, 'time');
  assert.equal(by('Cost').options.type, 'currency');
  const region = by('Ingredients (.Ingredients)');
  assert.equal(region.kind, 'region');
  assert.ok(!region.property);
  // D6: a list spans the form (a row of its own), as in Pega's default form; D5: no invented intro line.
  const holder = nodes.find(node => node.children.some(child => child.id === region.id))!;
  assert.deepEqual([holder.kind, holder.columns, holder.children.length], ['row', 1, 1]);
  assert.ok(!nodes.some(node => node.kind === 'text' && / · /.test(node.text)), 'no "Case type · Step" line');
  // The step is not "without editable fields": the list keeps its place.
  assert.ok(!nodes.some(node => node.kind === 'text' && /no editable fields/.test(node.text)));
  // A calculated field: read-only under every value (a condition that always holds survives parseDesign).
  const score = by('Completeness score');
  assert.deepEqual(score.rules?.readOnly, alwaysCondition('RecipeCompletenessScore'));
  for (const value of [undefined, '', 0, 42, 'x']) assert.equal(ruleState(score.rules, false, () => value).readOnly, true);
  assert.deepEqual(checkDesign(parsed, { colors: {} } as never).filter(issue => issue.severity === 'error'), []);
});

test('recording: approvals come from Pega\'s approve/reject buttons, never from the step name', () => {
  const approve = { uiResources: { actionButtons: { main: [{ jsAction: 'approveCase', name: 'Approve' }], secondary: [{ jsAction: 'rejectCase', name: 'Reject' }] } } };
  const submit = { uiResources: { actionButtons: { main: [{ jsAction: 'finishAssignment', name: 'Submit' }], secondary: [{ jsAction: 'cancelAssignment', name: 'Cancel' }] } } };
  assert.equal(recordedStepKind(false, approve), 'approval');
  // "Review Recipe Details" with a plain Submit is an ordinary form.
  assert.equal(recordedStepKind(false, submit), 'assignment');
  assert.equal(recordedStepKind(true, approve), 'create');
  assert.equal(recordedStepKind(false, undefined), 'assignment');
});

test('recording: a Data Reference offers its data page\'s records (label shown, key sent)', () => {
  const rows = [
    { pyGUID: 'G-1', RecipeCollectionName: 'Weeknight dinners', pxObjClass: 'MyOrg-DIYRecipe-Data-RecipeCollection' },
    { pyGUID: 'G-2', RecipeCollectionName: '' },
    { pyGUID: 'G-1', RecipeCollectionName: 'Duplicate' },
    { RecipeCollectionName: 'No key' },
    { pyGUID: 'G-3', Owner: { Name: 'Priya' } },
    { pyGUID: 'G-4', 'Owner.Name': 'Sam' },
  ];
  assert.deepEqual(referenceChoices(rows, 'RecipeCollectionName', 'pyGUID'), [{ label: 'Weeknight dinners', value: 'G-1' }, { label: 'G-2', value: 'G-2' }, { label: 'G-3', value: 'G-3' }, { label: 'G-4', value: 'G-4' }]);
  assert.deepEqual(referenceChoices(rows, 'Owner.Name', 'pyGUID').slice(2), [{ label: 'Priya', value: 'G-3' }, { label: 'Sam', value: 'G-4' }]);
  assert.deepEqual(referenceChoices(rows, '', 'pyGUID')[0], { label: 'G-1', value: 'G-1' });
});

test('Set up in Pega: a case flow\'s screen belongs to the flow\'s case type', () => {
  const flow = createFlow('Recipe capture', 'MyOrg-DIYRecipe-Work-RecipeCapture');
  const step = { ...createStep('Enter details', 'assignment', 'design-1'), redesignId: 'design-2' };
  const withStep = addStep(flow, flow.stages[0].id, step);
  const flows = [createFlow('Other', 'MyOrg-Other-Work-X'), { ...withStep, pages: { home: 'design-3' } }];
  assert.equal(caseTypeOfDesign(flows, 'design-1'), 'MyOrg-DIYRecipe-Work-RecipeCapture');
  assert.equal(caseTypeOfDesign(flows, 'design-2'), 'MyOrg-DIYRecipe-Work-RecipeCapture');
  assert.equal(caseTypeOfDesign(flows, 'design-3'), 'MyOrg-DIYRecipe-Work-RecipeCapture');
  assert.equal(caseTypeOfDesign(flows, 'loose-design'), '');
  assert.equal(caseTypeOfDesign(flows, ''), '');
});

test('a Display-as companion Field is drawn in Run in Pega from a design holding only its node', async () => {
  const { singleNodeDesign } = await import('./flow.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('blank');
  const chips = { ...createNode('togglegroup'), property: 'MealCategory' };
  design.root.children = [createNode('heading'), chips];
  const single = singleNodeDesign(design, chips);
  assert.deepEqual(single.root.children.map(node => node.id), [chips.id]);
  assert.equal(single.root.height, 0);
  assert.equal(single.theme, design.theme);
});

test('flow app export: the App shell\'s Top bar sits over every page and its Right rail beside an open case', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const shell = { ...designFromFields('Shell', []), root: appPageStarter('shell', 'Recipe') };
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), pages: { shell: 'h' } };
  const files = exportFlowApp(flow, { s: screen, h: shell });
  assert.match(files['src/pages/TopBar.tsx'], /export default function TopBar\(/);
  // The shell's search hint names no example ID (a sample prefix is not this app's, live 2026-12-23).
  assert.match(files['src/pages/TopBar.tsx'], /"detail": "Case ID"/);
  assert.doesNotMatch(files['src/pages/TopBar.tsx'], /for example C-1001/);
  assert.match(files['src/pages/RightRail.tsx'], /export default function RightRail\(/);
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /<header className="studio-app-topbar ff-bar"><MenuToggle [^\n]*<div className="ff-bar-main" onKeyDown=\{event => searchCase\(event, open\)\}>\{!TopBarUsesOperator \|\| operatorPage\.ready \? <TopBar [^\n]*<YouMenu name=\{who\.name\}/);
  assert.match(app, /View=\{RightRail\}/);
  assert.match(app, /function LiveCaseView\(/, 'the rail reads the open case like the case page');
  // The rail starts below the bar that stays on screen, and a long side menu scrolls (its Sign out was out of reach).
  assert.match(app, /useBarHeight\(!!token \+ ':' \+ zoneRead\);[\s\S]*if \(!configured\) return/, 'the hook runs before any early return');
  assert.match(app, /setProperty\('--ff-bar', bar\.offsetHeight \+ 'px'\)/);
  const css = Object.values(files).join('\n');
  assert.match(css, /\.studio-app-rail \{[^}]*top: var\(--ff-bar, 0px\); max-height: calc\(100vh - var\(--ff-bar, 0px\)\)/);
  assert.match(css, /\.studio-app-side > \.studio-app-menu \{ position: sticky; top: 0; height: 100vh; padding: 12px; overflow-y: auto; \}/);
  assert.match(app, /\/\^\[A-Z\]\[A-Z0-9\]\*-\\d\+\$\//, 'a case ID like RO-19 opens the case');
  // Without the areas: no top bar, no rail.
  const plain = exportFlowApp({ ...flow, pages: { shell: 'h2' } }, { s: screen, h2: designFromFields('Shell', []) })['src/FlowApp.tsx'];
  assert.doesNotMatch(plain, /studio-app-topbar"|<TopBar|studio-app-rail|LiveCaseView|useBarHeight/);
  // Without a designed top bar the person's menu still has a slim bar of its own.
  assert.match(plain, /<header className="studio-app-topbar ff-bar ff-bar-slim"><MenuToggle [^\n]*<YouMenu /);
});

test('exported app: each person picks light or dark, an accent, text size and a folded menu', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const files = exportFlowApp(flow, { s: designFromFields('Create', []) });
  const app = files['src/FlowApp.tsx'];
  assert.ok(files['src/AppPrefs.tsx'].includes('export function YouMenu('));
  assert.match(app, /import \{ MenuToggle, YouMenu, applyStoredPrefs, useOperator, usePrefs \} from '\.\/AppPrefs';/);
  assert.match(app, /const DESIGNED_DARK = false;\n[^\n]*\napplyStoredPrefs\(FLOW\.name, DESIGNED_DARK\);/, 'applied before the first screen');
  assert.match(app, /useOperator\(\(\) => operatorOf\(\)\.then\(who => \(\{ data: \{ pyUserIdentifier: who\.id, pyUserName: who\.name \} \}\)\), !!token, FLOW\.name \+ '@' \+ location\.host, operatorPage\.ready\)/, 'one D_OperatorID read for the name and the rules');
  assert.match(files['src/index.css'], /:root\.ff-dark\.dark:not\(\[data-shell="hue"\]\) \{ color-scheme: dark;/);
  assert.ok(files['src/index.css'].trimEnd().endsWith('}'), 'the settings CSS comes last');
  assert.ok(files['src/index.css'].lastIndexOf(':root.ff-dark.dark') > files['src/index.css'].lastIndexOf(':root[data-shell'), 'after the looks');
  // A dark look: designed dark, a Light choice gets the light palette.
  const dusk = exportFlowApp({ ...flow, shellLook: 'dusk' } as any, { s: designFromFields('Create', []) })['src/FlowApp.tsx'];
  assert.match(dusk, /const DESIGNED_DARK = true;/);
  // The app's own dark theme (main.tsx adds .dark) is dark as designed too, under any look (review 2026-12-23).
  const night = designFromFields('Create', []);
  const midnight = exportFlowApp(flow, { s: { ...night, theme: { ...night.theme, theme: 'midnight' } } });
  assert.match(midnight['src/main.tsx'], /document\.documentElement\.classList\.add\('dark'\)/);
  assert.match(midnight['src/FlowApp.tsx'], /const DESIGNED_DARK = true;/);
});

test('flow app export: a bound gauge on a step screen imports the shared gauge renderer from the app root', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const { createNode } = await import('./studio.ts');
  screen.root.children.push({ ...createNode('gauge'), property: 'Completeness' });
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const files = exportFlowApp(flow, { s: screen });
  assert.match(files['src/screens/Screen1.tsx'], /import \{ gaugeMarkup \} from '\.\.\/gauge';/);
  assert.ok(files['src/gauge.ts']);
});

test('the Home starter names the page once and leaves search to the App shell\'s top bar', async () => {
  const { appPageStarter } = await import('./sections.ts');
  const all = (node: { kind: string; text: string; children: unknown[] }): { kind: string; text: string }[] => [node, ...(node.children as never[]).flatMap(all)];
  const nodes = all(appPageStarter('home', 'Recipe') as never);
  assert.deepEqual(nodes.filter(node => node.kind === 'heading').map(node => node.text), ['My work']);
  assert.equal(nodes.filter(node => node.kind === 'search').length, 0);
  assert.equal(nodes.filter(node => node.kind === 'todo').length, 1);
});

test('a case type ID cannot add lines to the exported .env.example (imported flows lose control characters)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const flow = parseFlow(JSON.parse(JSON.stringify(createFlow('Recipe', 'ORG-App-Work-Recipe)\nVITE_PEGA_SERVER=https://evil.example\n#'))));
  assert.doesNotMatch(flow.caseTypeID, /[\n\r]/);
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const linked = updateStep({ ...flow, caseTypeID: 'A\r\nVITE_PEGA_TOKEN=x\u2028B' }, flow.stages[0].steps[0].id, { designId: 's' });
  const files = exportFlowApp(linked, { s: screen });
  assert.deepEqual(files['.env.example'].split('\n').filter(line => /^VITE_/.test(line)), ['VITE_PEGA_SERVER=', 'VITE_PEGA_CLIENT_ID=', 'VITE_PEGA_TOKEN=', 'VITE_PEGA_CASE_TYPE=', 'VITE_PEGA_CASE_LIST=']);
});

test('a list\'s record key is the part\'s "Record key property" (pyGUID unless set) in the exported app\'s submit and screens', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  const { exportReactApp } = await import('./react-export.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('export function content(');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', PEGA_CLIENT_TS.indexOf('export function submission(')) + 3;
  const submission = new Function(`${stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export function/g, 'function')}; return submission;`)() as (...args: unknown[]) => Record<string, unknown>;
  assert.deepEqual((submission({ Tags: ['A'] }, { Tags: [] }, undefined, { Tags: 'TagID' }) as any).pageInstructions, [{ instruction: 'APPEND', target: '.Tags', content: { TagID: 'A' } }]);
  assert.deepEqual((submission({ Tags: ['A'] }, { Tags: [] }) as any).pageInstructions, [{ instruction: 'APPEND', target: '.Tags', content: { pyGUID: 'A' } }], 'stored designs: pyGUID as before');
  const design = createDesign('application');
  design.root = { ...design.root, children: [{ ...createNode('checkboxgroup'), text: 'Tags', property: 'Tags', options: { keyProperty: 'TagID' } }, { ...createNode('multiselect'), text: 'Paired', property: 'PairedRecipes' }] };
  const files = exportReactApp(design);
  const view = Object.entries(files).find(([name]) => /StudioView\.tsx$/.test(name))![1];
  assert.match(view, /export const LIST_KEYS: Record<string, string> = \{"Tags":"TagID","PairedRecipes":"pyGUID"\};/);
});

test('a development token (VITE_PEGA_TOKEN) never reaches a production build of an exported app', async () => {
  const { PEGA_CLIENT_TS } = await import('./portal-export.ts');
  assert.match(PEGA_CLIENT_TS, /const devToken = import\.meta\.env\.DEV \? String\(import\.meta\.env\.VITE_PEGA_TOKEN \?\? ''\) : '';/);
  // Never the whole env object: Vite would inline every VITE_ value of .env.local into the build (seen in a real build).
  assert.doesNotMatch(PEGA_CLIENT_TS, /= import\.meta\.env;/);
  const { exportReactApp } = await import('./react-export.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const design = createDesign('application');
  design.root = { ...design.root, children: [{ ...createNode('datatable'), text: 'Recipes', source: { dataPage: 'D_RecipeList' } } as any] };
  const view = Object.entries(exportReactApp(design)).find(([name]) => /StudioView\.tsx$/.test(name))![1];
  assert.match(view, /const token = import\.meta\.env\.DEV \? import\.meta\.env\.VITE_PEGA_TOKEN as string \| undefined : undefined;/);
  assert.doesNotMatch(view, /const token = import\.meta\.env\.VITE_PEGA_TOKEN/);
  // Data pages: Pega's totalCount asked for (as Pega's own client sends it), so a cut-off list says so.
  assert.match(view, /dataViewParameters: params, includeTotalCount: true, paging:/);
  assert.match(view, /return \{ rows, total: typeof response\.data\?\.totalCount === 'number'/);
});

test('the exported app\'s fallback form draws and submits nested properties of embedded pages (E20)', async () => {
  const { PEGA_CLIENT_TS, portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const cut = (source: string, from: string) => { const start = source.indexOf(from); assert.ok(start >= 0, from); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test');
  const caseValue = app.slice(app.indexOf('const caseValue ='), app.indexOf('\n', app.indexOf('const caseValue =')));
  const pegaFields = new Function('whenRuleName', `${stripTypeScriptTypes(`${caseValue}\n${cut(app, 'function viewWhens(')}\n${cut(app, 'function pegaFields(')}`)}; return pegaFields;`)(whenRuleName) as (data: unknown, info: unknown) => { property: string; label: string; type: string; value: unknown; readOnly: boolean }[];
  const helpers = stripTypeScriptTypes(`${cut(PEGA_CLIENT_TS, 'export function content(')}${cut(PEGA_CLIENT_TS, 'export function submission(')}${cut(PEGA_CLIENT_TS, 'export function viewProperties(')}`).replace(/export function/g, 'function');
  const { submission, viewProperties } = new Function(`${helpers}; return { submission, viewProperties };`)() as { submission: (values: Record<string, unknown>, current?: Record<string, unknown>, allowed?: Set<string>) => Record<string, unknown>; viewProperties: (data: unknown) => Set<string> };
  // Pega's own shape (26.1 Recipe app, as in pega-client.test.ts): the case's view, an embedded page shown with pyEdit
  // (context ".CookingDetails", fields relative to the page), and a field written with the full path.
  const caseClass = 'MyOrg-DIYRecipe-Work-RecipeCapture', pageClass = 'MyOrg-DIYRecipe-Data-CookingDetails';
  const data = { uiResources: {
    root: { type: 'reference', config: { type: 'view', name: 'EnterRecipeDetails', context: 'caseInfo.content' } },
    resources: {
      views: {
        EnterRecipeDetails: [{ name: 'EnterRecipeDetails', type: 'View', classID: caseClass, config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: [
          { type: 'TextInput', config: { value: '@P .RecipeTitle', label: '@FL .RecipeTitle' } },
          { type: 'reference', config: { type: 'view', name: 'pyEdit', context: '.CookingDetails' } },
          { type: 'TextArea', config: { value: '@P .CookingDetails.CookingNotes', label: 'Notes' } },
          // A hidden field Set up added to carry a property (P12, probe 7 shape): not drawn, not checked.
          { type: 'TextInput', config: { value: '@P .Decision', label: '@FL .Decision', visibility: false } },
        ] }] }],
        pyEdit: [{ name: 'pyEdit', type: 'View', classID: pageClass, config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: [{ type: 'Integer', config: { value: '@P .CookingTime', label: '@FL .CookingTime' } }] }] }],
      },
      fields: {
        RecipeTitle: [{ classID: caseClass, type: 'Text', label: 'Recipe title' }],
        CookingDetails: [{ classID: caseClass, type: 'Page', pageClass, label: 'Cooking details' }],
        CookingTime: [{ classID: pageClass, type: 'Integer', label: 'Cooking time' }],
        CookingNotes: [{ classID: pageClass, type: 'Text', label: 'Cooking notes' }],
      },
    },
  } };
  const info = { caseTypeID: caseClass, content: { RecipeTitle: 'Soup', CookingDetails: { CookingTime: 20, CookingNotes: '' } } };
  const fields = pegaFields(data, info);
  assert.deepEqual(fields.map(field => [field.property, field.label, field.type, field.value]), [
    ['RecipeTitle', 'Recipe title', 'TextInput', 'Soup'],
    ['CookingDetails.CookingTime', 'Cooking time', 'Integer', 20],
    ['CookingDetails.CookingNotes', 'Notes', 'TextArea', ''],
  ]);
  const allowed = viewProperties(data);
  assert.ok(allowed.has('CookingDetails.CookingTime') && allowed.has('CookingDetails.CookingNotes') && allowed.has('RecipeTitle'), [...allowed].join());
  // Submitted nested, as DX v2 takes it (the runner's live probe 11: content { RecipeTitle, CookingDetails: { CookingNotes } }).
  assert.deepEqual(submission({ RecipeTitle: 'Soup', 'CookingDetails.CookingTime': 25, 'CookingDetails.CookingNotes': 'Salt' }, info.content, allowed), { content: { RecipeTitle: 'Soup', CookingDetails: { CookingTime: 25, CookingNotes: 'Salt' } } });
});

test('the exported app draws Pega\'s user reference field ("@USER .Prop") as an operator picker and sends the operator ID (live M-17007, 2026-12-23)', async () => {
  const { PEGA_CLIENT_TS, portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const cut = (source: string, from: string) => { const start = source.indexOf(from); assert.ok(start >= 0, from); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
  const app = portalAppSource({ name: 'Claim', caseTypeID: 'X-Work-Claim', stages: [] }, [], [], '', 'test');
  const caseValue = app.slice(app.indexOf('const caseValue ='), app.indexOf('\n', app.indexOf('const caseValue =')));
  const pegaFields = new Function('whenRuleName', `${stripTypeScriptTypes(`${caseValue}\n${cut(app, 'function viewWhens(')}\n${cut(app, 'function pegaFields(')}`)}; return pegaFields;`)(whenRuleName) as (data: unknown, info: unknown) => { property: string; label: string; type: string; value: unknown; readOnly: boolean; source?: { dataPage: string; rowKey: string; label: string } }[];
  const helpers = stripTypeScriptTypes(`${cut(PEGA_CLIENT_TS, 'export function content(')}${cut(PEGA_CLIENT_TS, 'export function submission(')}${cut(PEGA_CLIENT_TS, 'export function viewProperties(')}`).replace(/export function/g, 'function');
  const { submission, viewProperties } = new Function(`${helpers}; return { submission, viewProperties };`)() as { submission: (values: Record<string, unknown>, current?: Record<string, unknown>, allowed?: Set<string>) => Record<string, unknown>; viewProperties: (data: unknown) => Set<string> };
  const cls = 'MyOrg-MotorClaims-Work-MotorClaim';
  // Pega's own view (26.1.1, Recommend Claim Outcome with App Studio's "Approving manager" added).
  const view = (extra: Record<string, unknown> = {}) => ({ uiResources: { root: { type: 'reference', config: { type: 'view', name: 'RecommendClaimOutcome', context: 'caseInfo.content' } }, resources: {
    views: { RecommendClaimOutcome: [{ name: 'RecommendClaimOutcome', type: 'View', classID: cls, config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: [
      { type: 'Checkbox', config: { caption: '@FL .ApprovalThresholdExceeded', value: '@P .ApprovalThresholdExceeded' } },
      { type: 'UserReference', config: { displayAs: 'Search box', label: '@FL .ApprovingManager', labelOption: 'default', placeholder: 'Select...', referenceList: 'D_pyC11nOperatorsList', value: '@USER .ApprovingManager', ...extra } },
    ] }] }] },
    fields: { ApprovalThresholdExceeded: [{ classID: cls, type: 'TrueFalse', label: 'Approval threshold exceeded' }], ApprovingManager: [{ classID: cls, type: 'Text', label: 'Approving manager' }] },
  } } });
  const info = { content: { ApprovalThresholdExceeded: true } };
  const manager = pegaFields(view(), info).find(field => field.property === 'ApprovingManager');
  assert.ok(manager, 'drawn');
  assert.deepEqual([manager.label, manager.type, manager.readOnly], ['Approving manager', 'Reference', false]);
  assert.deepEqual(manager.source && [manager.source.dataPage, manager.source.rowKey, manager.source.label], ['D_pyC11nOperatorsList', 'pyUserIdentifier', 'pyUserName']);
  // Read-only: the saved operator ID as text, no picker.
  const shown = pegaFields(view({ readOnly: true }), { content: { ApprovingManager: 'MCManager' } }).find(field => field.property === 'ApprovingManager');
  assert.deepEqual(shown && [shown.readOnly, shown.value, !!shown.source], [true, 'MCManager', false]);
  // Sent: Pega refuses a Submit naming a property its view does not hold, so the user reference must count as one.
  const allowed = viewProperties(view());
  assert.ok(allowed.has('ApprovingManager'), [...allowed].join());
  assert.deepEqual(submission({ ApprovingManager: 'MCManager' }, info.content, allowed), { content: { ApprovingManager: 'MCManager' } });
});

test('after a submit the exported app opens only this person\'s own next task, not work routed to someone else (live M-17007)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const app = portalAppSource({ name: 'Claim', caseTypeID: 'X-Work-Claim', stages: [] }, [], [], '', 'test');
  const line = (from: string) => app.slice(app.indexOf(from), app.indexOf('\n', app.indexOf(from)));
  const start = app.indexOf('const nextForMe = ');
  const block = app.slice(start, app.indexOf('\n};\n', start) + 3);
  const nextForMe = new Function(`${stripTypeScriptTypes(`${line('const caseInfoOf =')}\n${block}`)}; return nextForMe;`)() as (data: unknown, me: string) => string | undefined;
  const of = (assignments: unknown[], next?: string) => ({ ...(next ? { nextAssignmentInfo: { ID: next } } : {}), data: { caseInfo: { assignments } } });
  const theirs = { ID: 'A-2', canPerform: 'true', assigneeInfo: { ID: 'MCManager', type: 'worklist' } };
  const own = { ID: 'A-1', canPerform: 'true', assigneeInfo: { ID: 'Me@Example.com', type: 'worklist' } };
  const queue = { ID: 'A-3', canPerform: 'true', assigneeInfo: { ID: 'MotorClaims:ClaimsManager', type: 'workbasket' } };
  assert.equal(nextForMe(of([theirs]), 'me@example.com'), undefined, 'someone else\'s: the case page');
  assert.equal(nextForMe(of([theirs], 'A-2'), 'me@example.com'), undefined, 'even when Pega names it');
  assert.equal(nextForMe(of([queue]), 'me@example.com'), undefined, 'a work queue: Get next work, not opened');
  assert.equal(nextForMe(of([{ ...queue, assigneeInfo: { ID: 'me@example.com', type: 'workbasket' } }]), 'me@example.com'), undefined, 'a queue is never mine, whatever its name');
  assert.equal(nextForMe(of([theirs, own]), 'me@example.com'), 'A-1', 'mine (case of the ID ignored)');
  assert.equal(nextForMe(of([own], 'A-1'), 'me@example.com'), 'A-1');
  assert.equal(nextForMe(of([], 'A-9'), ''), undefined, 'Pega names a task it did not list and the person is unknown: the case page');
  assert.equal(nextForMe(of([], 'A-9'), 'me@example.com'), 'A-9', 'known person: Pega\'s next task for them');
  assert.equal(nextForMe(of([{ ID: 'A-4', canPerform: 'true' }]), 'me@example.com'), 'A-4', 'no assignee sent: as before');
  assert.equal(nextForMe(of([own]), ''), undefined, 'person unknown (the read failed): never someone else\'s task, the case page');
  assert.equal(nextForMe(of([{ ID: 'A-4', canPerform: 'true' }]), ''), undefined, 'not even one without an assignee');
  assert.equal(nextForMe(of([{ ...own, canPerform: 'false' }]), 'me@example.com'), undefined);
  assert.match(app, /const next = nextForMe\(done\.data, await operatorID\(\)\);/);
  assert.equal(nextForMe(of([theirs, own], 'A-2'), 'me@example.com'), 'A-1', 'Pega names theirs: my own one still opens');
  // A new case opens its first step only when it is mine too; Get next work opens what Pega handed out (queue work too).
  assert.match(app, /const firstPage = async \(data: any\): Promise<Page> => \{\n  const caseID = String\(caseInfoOf\(data\)\.ID \?\? ''\);\n  const next = nextForMe\(data, await operatorID\(\)\);/);
  assert.match(app, /<CreateCase onCreated=\{data => void firstPage\(data\)\.then\(open\)\} \/>/);
});

test('the exported app shows a page or part to one access group (OperatorID, read from D_OperatorID) and keeps no account data', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const { ruleState } = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const managers = { match: 'all', when: [{ property: 'OperatorID.pyAccessGroup', op: 'is', value: 'MotorClaims:ClaimsManager' }] };
  const nav = { id: 'n', kind: 'appnav', detail: 'My work | work\nClaims dashboard | page:claims-dashboard\nReport | page:claims-report' } as any;
  const app = portalAppSource({ name: 'Claim', caseTypeID: 'X-Work-Claim', stages: [] }, [], [], '', 'test', { home: false, casePage: false, nav, menuPages: [{ slug: 'claims-dashboard', component: 'MenuPage1', title: 'Claims dashboard', visible: managers }, { slug: 'claims-report', component: 'MenuPage2', title: 'Report' }] });
  const line = (from: string) => app.slice(app.indexOf(from), app.indexOf('\n', app.indexOf(from)));
  const block = (from: string, end: string) => { const start = app.indexOf(from); assert.ok(start >= 0, from); return app.slice(start, app.indexOf(end, start) + end.length); };
  const code = stripTypeScriptTypes([line('const caseValue ='), line('const MENU_PAGES'), block('const pageShown =', '.visible);'), block('const navFor =', "join('\\n') });"), block('const operatorOf = () =>', "page: {} }; });")].join('\n'));
  let answer: any = { data: { pyUserIdentifier: 'MCManager', pyUserName: 'Claims Manager (test)', pyAccessGroup: 'MotorClaims:ClaimsManager', pyAccessGroupsAdditional: ['MotorClaims:ClaimsManager'], pyWorkGroup: 'Default', pzPasswordHistory: ['secret-hash'], pyPwdCurrent: 'x' } };
  const made = new Function('ruleState', 'NAV', 'MenuPage1', 'MenuPage2', 'dx', `let operator = null; const MenuPage1UsesOperator = true, MenuPage2UsesOperator = false; ${code}; return { pageShown, navFor, operatorOf, MENU_PAGES, reset: () => { operator = null; } };`)(ruleState, nav, 'P1', 'P2', async () => answer);
  const who = await made.operatorOf();
  assert.deepEqual(Object.keys(who.page).sort(), ['pyAccessGroup', 'pyAccessGroupsAdditional', 'pyUserIdentifier', 'pyUserName', 'pyWorkGroup'], 'only who and which group: no password data');
  assert.ok(!JSON.stringify(who).includes('secret-hash'));
  const known = (values: any) => ({ values, ready: true, failed: false, retry: () => {} });
  const manager = known({ OperatorID: who.page }), worker = known({ OperatorID: { ...who.page, pyAccessGroup: 'MotorClaims:Authors' } });
  const unread = { values: {}, ready: false, failed: false, retry: () => {} }, failedRead = { values: {}, ready: false, failed: true, retry: () => {} };
  assert.match(made.navFor(manager).detail, /Claims dashboard/);
  assert.doesNotMatch(made.navFor(worker).detail, /Claims dashboard/, 'a case worker does not get the managers\' page in the menu');
  assert.match(made.navFor(worker).detail, /My work \| work\nReport \| page:claims-report/, 'the other items stay');
  assert.doesNotMatch(made.navFor(unread).detail, /Claims dashboard/, 'not read yet: never flashes up');
  // "is not" rules (true for an empty page) still wait for the read, and a failed read never shows them.
  const notWorkers = { match: 'all', when: [{ property: 'OperatorID.pyAccessGroup', op: 'isNot', value: 'MotorClaims:Authors' }] };
  assert.equal(made.pageShown(notWorkers, unread), false);
  assert.equal(made.pageShown(notWorkers, failedRead), false);
  assert.equal(made.pageShown(notWorkers, manager), true);
  assert.equal(made.pageShown(notWorkers, worker), false);
  assert.equal(made.pageShown(made.MENU_PAGES['claims-dashboard'].visible, worker), false);
  assert.equal(made.pageShown(undefined, worker), true);
  // A failed read is not kept: the next one asks again.
  made.reset(); answer = Promise.reject(new Error('401'));
  const failed = await made.operatorOf();
  assert.equal(failed.id, '');
  answer = { data: { pyUserIdentifier: 'Ada', pyAccessGroup: 'G' } };
  assert.equal((await made.operatorOf()).id, 'Ada');
  // Wired in: the menu, the page gate, menu pages, the case page and step screens read OperatorID.
  assert.match(app, /<AppNav node=\{navFor\(operatorPage\)\}/);
  assert.match(app, /const operatorPage = useOperatorPage\(!!token\);/);
  assert.match(app, /if \(\(entry\.visible \|\| entry\.operator\) && !who\.ready\) return <OperatorWait who=\{who\} \/>;\n  if \(entry\.visible && !pageShown\(entry\.visible, who\)\) return <p className="studio-flow-note" role="status">This page is not shown to you/);
  // Only a page whose rules read the person gets its values as context (others keep their design samples).
  assert.match(app, /runTarget\(target, '', open\) \}\} context=\{entry\.operator \? who\.values : undefined\} \/>/);
  assert.match(app, /"claims-dashboard": \{ title: "Claims dashboard", View: MenuPage1, operator: MenuPage1UsesOperator, visible:/);
  assert.match(app, /import MenuPage1, \{ USES_OPERATOR as MenuPage1UsesOperator \} from '\.\/pages\/MenuPage1';/);
  // A failed read says so and asks again.
  assert.match(block('function OperatorWait(', '\n}'), /who\.failed\n    \? <p className="studio-flow-error" role="alert">Could not read who is signed in[^]*onClick=\{who\.retry\}>Try again<\/button>/);
  assert.match(block('function useOperatorPage(', '\n}'), /retry: \(\) => \{ operator = null; operatorReaders\.forEach\(again => again\(\)\); \}/);
  // D_OperatorID is read in one place: the settings' name comes from the same read.
  assert.equal(app.split("dx('data_views/D_OperatorID')").length - 1, 1, 'one read');
  assert.match(app, /useOperator\(\(\) => operatorOf\(\)\.then\(who => \(\{ data: \{ pyUserIdentifier: who\.id, pyUserName: who\.name \} \}\)\)/);
  assert.match(app, /OperatorID: data\.operatorPage \}/);
  assert.match(app, /\.\.\.Object\.assign\(\{\}, \.\.\.Object\.values\(regionValues\)\), \.\.\.who\.values \};/);
  // The studio's export carries a menu page's own Visible rule (its top part) to the app.
  const page = createDesign('blank');
  page.name = 'Claims dashboard';
  page.root = { ...page.root, rules: { visible: managers as any } };
  const shell = createDesign('blank');
  shell.root = { ...shell.root, children: [{ ...createNode('appnav'), detail: 'Dashboard | page:dash-design' }] };
  const base = createFlow('Claim', 'X-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const files = exportFlowApp({ ...updateStep(base, base.stages[0].steps[0].id, { designId: 's' }), pages: { shell: 'shell-design' } }, { s: screen, 'dash-design': page, 'shell-design': shell });
  assert.match(files["src/pages/MenuPage1.tsx"], /export const USES_OPERATOR = true;/);
  assert.match(files["src/screens/" + Object.keys(files).find(name => name.startsWith('src/screens/'))!.slice(12)], /export const USES_OPERATOR = false;/);
  assert.match(files["src/FlowApp.tsx"], /SCREEN_USES_OPERATOR\[live\.step\.screen\] && !who\.ready \? <OperatorWait who=\{who\} \/>/);
  assert.match(files["src/FlowApp.tsx"], /"dashboard": \{ title: "Dashboard", View: MenuPage1, operator: MenuPage1UsesOperator, visible: \{"match":"all","when":\[\{"property":"OperatorID\.pyAccessGroup","op":"is","value":"MotorClaims:ClaimsManager"\}\]\} \}/);
});

test('the exported app reads date-times in the user\'s Pega time zone from the DX API, else the browser\'s (E4/E5)', async () => {
  const { PEGA_CLIENT_TS, portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('export function pegaTimeZone(');
  const source = stripTypeScriptTypes(`let zoneAnswer;\n${PEGA_CLIENT_TS.slice(start, PEGA_CLIENT_TS.indexOf('\n}\n', start) + 3)}`).replace(/export function/g, 'function');
  const asked: string[] = [];
  const zoneWith = (answer: () => Promise<unknown>) => new Function('dx', `${source}; return pegaTimeZone;`)((path: string) => { asked.push(path); return answer(); }) as () => Promise<string>;
  // Pega's own client: GET data_views/D_pxBootstrapConfig, pyConfigJSON → environmentInfo.pxLocale.pyTimeZone.
  const zone = zoneWith(async () => ({ data: { pyConfigJSON: JSON.stringify({ environmentInfo: { pxLocale: { pyTimeZone: 'America/New_York ' } } }) } }));
  assert.equal(await zone(), 'America/New_York');
  assert.equal(await zone(), 'America/New_York');
  assert.deepEqual(asked, ['data_views/D_pxBootstrapConfig'], 'asked once');
  assert.equal(await zoneWith(async () => { throw new Error('403'); })(), '', 'no answer: the browser\'s zone');
  // One failed read is asked again, and a failed answer is not kept for the session.
  let tries = 0;
  const flaky = zoneWith(async () => { tries += 1; if (tries === 1) throw new Error('502'); return { data: { pyConfigJSON: JSON.stringify({ environmentInfo: { pxLocale: { pyTimeZone: 'Europe/London' } } }) } }; });
  assert.equal(await flaky(), 'Europe/London', 'asked again after one failure');
  tries = -10;
  const down = zoneWith(async () => { tries += 1; if (tries < 0) throw new Error('503'); return { data: { pyConfigJSON: JSON.stringify({ environmentInfo: { pxLocale: { pyTimeZone: 'Asia/Tokyo' } } }) } }; });
  assert.equal(await down(), '');
  tries = 5;
  assert.equal(await down(), 'Asia/Tokyo', 'a failed answer is not kept: the next call asks again');
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test');
  assert.match(app, /const zone = await pegaTimeZone\(\);\n    if \(zone\) setTimeZone\(zone\);/);
  assert.match(app, /const shown = type === 'datetime-local' \? localDateTime\(value\) : String\(value\);/);
  assert.match(app, /pegaDateTime\(type === 'time' \? 'time' : 'datetime', input\)/);
  // The app reads the zone once after sign-in, before the worklist, history or Pulse draw a time (live 2026-12-05).
  assert.match(app, /if \(!zoneRead\) return <main className="studio-app-signin"><div className="studio-app-skeleton" role="status" aria-busy="true"><span className="sr-only">Loading…<\/span><i \/><i \/><i \/><\/div><\/main>;/);
  assert.ok(app.indexOf('if (!zoneRead) return') < app.indexOf('<Worklist open={open} />'), 'before the worklist');
});

test('a step screen reads the case\'s own pzInsKey / pyID / pyStatusWork; Submit still sends only the step\'s content (E10)', async () => {
  const { PEGA_CLIENT_TS, portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const start = PEGA_CLIENT_TS.indexOf('export function stepContext(');
  const end = PEGA_CLIENT_TS.indexOf('\n}\n', start) + 3;
  const stepContext = new Function(`${stripTypeScriptTypes(PEGA_CLIENT_TS.slice(start, end)).replace(/export function/g, 'function')}; return stepContext;`)() as (live: unknown) => Record<string, unknown>;
  assert.deepEqual(stepContext({ current: { RecipeTitle: 'Soup' }, info: { ID: 'MYORG-DIYRECIPE-WORK RC-1', businessID: 'RC-1', status: 'New' } }),
    { RecipeTitle: 'Soup', pzInsKey: 'MYORG-DIYRECIPE-WORK RC-1', pyID: 'RC-1', pyStatusWork: 'New' });
  // Pega's When rule results (sent under uiResources.context_data, live 26.1.1) reach the screens' rules.
  assert.deepEqual(stepContext({ current: {}, whens: { IsAdvanced: true } }).summary_of_when_conditions__, { IsAdvanced: true });
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test');
  assert.match(app, /context=\{screenContext\(\)\}/);
  assert.match(app, /function screenContext\(\)[^]*?return \{ \.\.\.live\.caseValues, \.\.\.stepContext\(live\), \.\.\.Object\.assign\(\{\}, \.\.\.Object\.values\(regionValues\)\), \.\.\.who\.values \};/);
  // Drawing and the Submit check read the same context (review 2026-12-21: a rule on a case property must show and check alike).
  assert.match(app, /SCREEN_PROBLEMS\[live\.step\.screen\]\?\.\(values, screenContext\(\)/);
  assert.match(app, /submission\(entered, live\.current, live\.allowed/); // content alone, not the case info
  assert.match(app, /whens: view\.data\?\.uiResources\?\.context_data\?\.caseInfo\?\.content\?\.summary_of_when_conditions__/);
});

test('flow app export: Pega widgets on a step\'s screen show the open case, not the design sample (E11)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const step = designFromFields('Review', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  step.root.children.push({ ...createNode('casesummary') }, { ...createNode('pulse') });
  const plain = designFromFields('Plain', [{ property: 'Notes', label: 'Notes', kind: 'input', required: false, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  flow = addStep(flow, flow.stages[0].id, createStep('Plain step', 'assignment', 'b'));
  const files = exportFlowApp(flow, { a: step, b: plain });
  assert.match(files['src/screens/Screen1.tsx'], /export const USES_CASE = true;/);
  assert.match(files['src/screens/Screen2.tsx'], /export const USES_CASE = false;/);
  assert.ok(files['src/StudioCase.tsx'] && files['src/rich.ts'] && files['src/studio.ts'], 'the live-case runtime ships with every flow app');
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /const SCREEN_USES_CASE: Record<string, boolean> = \{ Screen1: Screen1UsesCase, Screen2: Screen2UsesCase \};/);
  // A step reads its case only when its screen has Pega widgets; Details there stay read-only (no Edit details under the step).
  assert.match(app, /const caseLive = useLiveCase\(live\?\.step && SCREEN_USES_CASE\[live\.step\.screen\] \? caseID : '', open, false\);/);
  assert.match(app, /liveCase=\{\{ \.\.\.caseLive\.liveCase, upload: async files => \{ await attach\(files\); caseLive\.loaded\.reload\(\); \}/);
  assert.match(app, /const canEdit = edit && !!data/);
  assert.match(app, /if \(!id\) return null;/);
  // The step's screen still reads and submits the step's own values (E10).
  assert.match(app, /context=\{screenContext\(\)\}/);
  assert.match(app, /function screenContext\(\)[^]*?return \{ \.\.\.live\.caseValues, \.\.\.stepContext\(live\), \.\.\.Object\.assign\(\{\}, \.\.\.Object\.values\(regionValues\)\), \.\.\.who\.values \};/);
  // Drawing and the Submit check read the same context (review 2026-12-21: a rule on a case property must show and check alike).
  assert.match(app, /SCREEN_PROBLEMS\[live\.step\.screen\]\?\.\(values, screenContext\(\)/);
  // Beyond the step (backlog "exported app reads more than the step", live 2026-12-21): every step reads its case's own
  // values (Pega answers the case summary view's properties) beside the step, beneath the step's values (they win), never
  // submitted, and a failed read leaves the step as it was.
  assert.match(app, /const caseRead = caseValuesOf\(caseID\);/);
  assert.equal((app.match(/caseValues: await caseRead/g) ?? []).length, 2, 'both the assignment and the case-action path carry the case values');
  assert.doesNotMatch(app, /submission\([^)]*caseValues/, 'case values are never submitted');
  {
    const { stripTypeScriptTypes } = await import('node:module');
    const start = app.indexOf('async function caseValuesOf(');
    const source = stripTypeScriptTypes(app.slice(start, app.indexOf('\n}\n', start) + 3));
    const make = (dx: (path: string) => Promise<unknown>) => new Function('dx', 'caseInfoOf', `${source}; return caseValuesOf;`)(dx, (data: any) => data?.data?.caseInfo ?? data?.caseInfo ?? {}) as (id: string) => Promise<Record<string, unknown>>;
    const asked: string[] = [];
    const ok = make(async path => { asked.push(path); return { data: { data: { caseInfo: { content: { RecipeTitle: 'Soup', pyStatusWork: 'New' } } } } }; });
    assert.deepEqual(await ok('MYORG-DIYRECIPE-WORK RC-1'), { RecipeTitle: 'Soup', pyStatusWork: 'New' });
    assert.deepEqual(asked, ['cases/MYORG-DIYRECIPE-WORK%20RC-1?viewType=none'], 'one read-only GET of the case, no action opened');
    assert.deepEqual(await make(async () => { throw new Error('HTTP 403'); })('K'), {}, 'a refused read leaves the step as it was');
    assert.deepEqual(await make(async () => { throw new Error('not called'); })(''), {}, 'no case, no read');
    assert.deepEqual(await make(async () => ({ data: { data: { caseInfo: { content: ['x'] } } } }))('K'), {}, 'content that is not a record is ignored');
  }
});

test('flow app export: targets open the case, or the case action\'s form submitted through DX v2 (E13–E15)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test', { home: true, casePage: true, topBar: true });
  const start = app.indexOf('function runTarget(');
  const opened: unknown[] = [];
  const windows: string[] = [];
  const build = (pool: string) => new Function('window', 'WORK_POOL', `${stripTypeScriptTypes(app.slice(start, app.indexOf('\n}\n', start) + 3))}; return runTarget;`)({ open: (url: string) => { windows.push(url); } }, pool);
  const runTarget = build('') as (target: string, openCase: string, open: (page: unknown) => void) => string;
  const go = (target: string, openCase = 'ORG-APP-WORK RC-1') => runTarget(target, openCase, page => opened.push(page));
  assert.equal(go('https://example.com/x'), '');
  assert.deepEqual(windows, ['https://example.com/x']);
  assert.equal(go('case:rc-4'), '');
  assert.equal(go('action:Escalate'), '');
  assert.equal(go('action:pyChangeStage@ORG-APP-WORK RC-9'), '');
  assert.equal(go('action:Close@RC-7'), '');
  assert.deepEqual(opened, [
    { name: 'case', id: 'ORG-APP-WORK RC-4' },
    { name: 'action', caseID: 'ORG-APP-WORK RC-1', action: 'Escalate' },
    { name: 'action', caseID: 'ORG-APP-WORK RC-9', action: 'pyChangeStage' },
    { name: 'action', caseID: 'ORG-APP-WORK RC-7', action: 'Close' },
  ]);
  assert.match(go('action:Escalate', ''), /open case/);
  assert.match(go('case:RC-4', ''), /full key/, 'no open case and no work pool: needs the full key');
  // With the app's case type work pool, a short ID opens on a page with no open case (live 2026-12-23).
  const pooled: unknown[] = [];
  assert.equal((build('X-WORK') as any)('case:rc-12', '', (page: unknown) => pooled.push(page)), '');
  assert.deepEqual(pooled, [{ name: 'case', id: 'X-WORK RC-12' }]);
  assert.match(go('action:bad id!'), /not a case action ID/);
  assert.match(go('nothing'), /not a link, a case or a case action/);
  assert.match(go('record:'), /opens on its own page in Pega's Work Portal/, 'Open this record says where the record opens');
  assert.equal(opened.length, 4, 'refused targets open nothing');
  // A worklist row's assignment: that step's page, its case taken from the assignment key.
  assert.equal(go('assignment:ASSIGN-WORKLIST ORG-APP-WORK RC-5!APPROVE_FLOW', ''), '');
  assert.deepEqual(opened[4], { name: 'assignment', id: 'ASSIGN-WORKLIST ORG-APP-WORK RC-5!APPROVE_FLOW', caseID: 'ORG-APP-WORK RC-5' });
  opened.pop();
  // The case action page: its form and Submit through cases/{key}/actions/{action} with the form's eTag.
  assert.match(app, /\{page\.name === 'action' && <Assignment key=\{page\.caseID \+ ':' \+ page\.action \+ ':' \+ visit\} id="" caseID=\{page\.caseID\} caseAction=\{page\.action\} open=\{open\} \/>\}/);
  assert.match(app, /dx\('cases\/' \+ encodeURIComponent\(caseID\) \+ '\/actions\/' \+ encodeURIComponent\(caseAction\) \+ '\?viewType=form'\)/);
  assert.match(app, /dx\(\(caseAction \? 'cases\/' \+ encodeURIComponent\(caseID\) : 'assignments\/' \+ encodeURIComponent\(id\)\) \+ '\/actions\/' \+ encodeURIComponent\(live\.action\.ID\) \+ '\?viewType=none', \{ method: 'PATCH', eTag: live\.eTag/);
  // Every design gets the act: case page and rail, a step (asking before it leaves typed values), home and top bar.
  assert.match(app, /act: \(target: string\) => runTarget\(target, String\(data\.info\.ID \?\? id\), open\),/);
  assert.match(app, /act: leaveFor, viewRule, refused: refusedNow, region: /);
  // A property Pega shows read-only always is read-only for the design's fields and own components too (review).
  assert.ok(app.includes('const state = stateOf(field); return { ...state, readOnly: field.readOnly || state.readOnly }; };'));
  // The required star is drawn but not read out: the field's name stays its label, "required" comes from the control
  // (known issue 2026-12-19: the title field was named "Recipe title *").
  assert.ok(app.includes('<label htmlFor={id}>{field.label}{field.required ? <span aria-hidden="true"> *</span> : null}</label>'));
  assert.ok(!app.includes("{field.required ? ' *' : ''}"), 'no star inside a field name');
  assert.ok(app.includes('<span className="studio-visually-hidden"> (required)</span>'), 'a required group says so in words');
  assert.ok((await import('./portal-export.ts')).PORTAL_CSS.includes('.studio-visually-hidden { position: absolute;'), 'the hidden words have their style');
  assert.match(app, /window\.confirm\('Leave this step\? What you entered here is not saved yet\.'\)/);
  assert.match(app, /call: dxCall, act: target => runTarget\(target, '', open\) \}\} context=\{HomeUsesOperator \? who\.values : undefined\} \/>/);
  assert.match(app, /<TopBar liveCase=\{\{ openCase: \(id: string\) => open\(\{ name: 'case', id \}\), act: \(target: string\) => runTarget\(target, '', open\) \}\} context=\{TopBarUsesOperator \? operatorPage\.values : undefined\} \/>/);
});

test('a designed step draws Pega\'s own step content in its regions and submits it with the step (E2)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  // The screen: its own Title field and a region named like the view's region.
  const design = designFromFields('Review', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  design.root.children.push({ ...createNode('region'), name: 'Fields' });
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  const files = exportFlowApp(flow, { a: design });
  assert.match(files['src/screens/Screen1.tsx'], /export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = \{"names":\["Fields"\],"own":\[\],"drawn":\["Title"\]\};/);
  assert.match(files['src/screens/Screen1.tsx'], /const pega = fill\?\.\("Fields"\); return pega \? <section className="studio-region-pega"[^\n]*: fill \? null : <section className="studio-region"/, 'live with nothing for it: no placeholder text');
  // pegaFields tags each field with its region and names lists (read-only, changed in Pega).
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X', stages: [] }, [], ['Screen1'], '', 'test');
  const cut = (from: string) => { const start = app.indexOf(from); return app.slice(start, app.indexOf('\n}\n', start) + 3); };
  const caseValue = app.slice(app.indexOf('const caseValue ='), app.indexOf('\n', app.indexOf('const caseValue =')));
  const pegaFields = new Function('whenRuleName', `${stripTypeScriptTypes(`${caseValue}\n${cut('function viewWhens(')}\n${cut('function pegaFields(')}`)}; return pegaFields;`)(whenRuleName) as (data: unknown, info: unknown) => { property: string; type: string; region: string; readOnly: boolean; value: unknown }[];
  const data = { uiResources: { root: { type: 'reference', config: { type: 'view', name: 'Step', context: 'caseInfo.content' } }, resources: {
    views: { Step: [{ name: 'Step', type: 'View', classID: 'X', config: { template: 'TwoColumn' }, children: [
      { name: 'A', type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .Title', label: 'Title' } }, { type: 'TextInput', config: { value: '@P .Notes', label: 'Notes' } }] },
      { name: 'Fields', type: 'Region', children: [{ type: 'SimpleTable', config: { referenceList: '@P .Ingredients', label: 'Ingredients' } }, { type: 'Decimal', config: { value: '@P .Cost', label: 'Cost' } }] },
    ] }] },
    fields: { Title: [{ classID: 'X', type: 'Text' }], Notes: [{ classID: 'X', type: 'Text' }], Cost: [{ classID: 'X', type: 'Decimal' }], Ingredients: [{ classID: 'X', type: 'Page List' }] },
  } } };
  const fields = pegaFields(data, { caseTypeID: 'X', content: { Ingredients: [{}, {}] } });
  assert.deepEqual(fields.map(field => [field.property, field.type, field.region, field.readOnly]), [
    ['Title', 'TextInput', 'A', false], ['Notes', 'TextInput', 'A', false], ['Ingredients', 'List', 'Fields', true], ['Cost', 'Decimal', 'Fields', false],
  ]);
  // The step: Pega's fields the design does not draw (Notes, Ingredients, Cost) go into its regions — same name, else the
  // first; their values are checked and submitted with the design's own (only the view's properties, submission()).
  assert.match(app, /const pegaRest = live && regionsOf \? resolved\(live\.fields\.filter\(field => !regionsOf\.drawn\.includes\(field\.property\)\)\) : \[\];/);
  // A design without a region: Pega's content after the design, never dropped (live: Upload Recipe Photos, RC-13014).
  assert.match(app, /names\[0\] \?\? ''/);
  assert.match(app, /const after = pegaRest\.filter\(field => homeOf\(field\) === ''\)/);
  // homeOf, run: a list region (pegaListRegion "Documentation (.Documentation)") takes its own list; else same name; else first.
  const homeSource = app.slice(app.indexOf('  const homeOf = (field: PegaField) => {'), app.indexOf('\n  };\n', app.indexOf('  const homeOf = (field: PegaField) => {')) + 5);
  const homeOf = new Function('regionsOf', `${stripTypeScriptTypes(homeSource)}; return homeOf;`)({ names: ['Communication (.Communication)', 'Documentation (.Documentation)', 'Fields'] }) as (field: { property: string; region: string }) => string;
  assert.equal(homeOf({ property: 'Documentation', region: 'Fields' }), 'documentation (.documentation)');
  assert.equal(homeOf({ property: '.Communication', region: 'Fields' }), 'communication (.communication)');
  assert.equal(homeOf({ property: 'Notes', region: 'Fields' }), 'fields');
  assert.equal(homeOf({ property: 'Notes', region: 'Main' }), 'communication (.communication)', 'no region of its name: the first');
  assert.equal(homeOf({ property: 'Docs', region: 'Main' }), 'communication (.communication)', 'only the whole name, never a part of one');
  assert.match(app, /const entered: Values = \{ \.\.\.Object\.assign\(\{\}, \.\.\.Object\.values\(regionValues\)\), \.\.\.values \};/);
  assert.match(app, /formProblems\(\[\.\.\.pegaRest, \.\.\.ownFields\]\.filter\(field => !field\.readOnly\)/);
  assert.match(app, /\.\.\.\(live\.step \? SCREEN_LIST_KEYS\[live\.step\.screen\] : \{\}\)/);
  assert.match(app, /A list: change it in Pega\./);
});

test('the exported app names Pega\'s references and lists by their property, never the data page (live RC-13014)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const cut = (source: string, from: string) => { const start = source.indexOf(from); assert.ok(start >= 0, from); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], [], '', 'test');
  const caseValue = app.slice(app.indexOf('const caseValue ='), app.indexOf('\n', app.indexOf('const caseValue =')));
  const pegaFields = new Function('whenRuleName', `${stripTypeScriptTypes(`${caseValue}\n${cut(app, 'function viewWhens(')}\n${cut(app, 'function pegaFields(')}`)}; return pegaFields;`)(whenRuleName) as (data: unknown, info: unknown) => { property: string; label: string; type: string; value: unknown }[];
  const cls = 'MyOrg-DIYRecipe-Work-RecipeCapture';
  // The shapes 26.1 sent for ApproveRecipe and UploadRecipePhotos (live, 2026-11-27).
  const data = { uiResources: { root: { type: 'reference', config: { type: 'view', name: 'V', context: 'caseInfo.content' } }, resources: {
    views: { V: [{ name: 'V', type: 'View', classID: cls, config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: [
      { type: 'ObjectReference', config: { contextPage: '@P .RecipeCollection', displayField: '@P .RecipeCollection.RecipeCollectionName', label: '@FL .RecipeCollection', mode: 'single', referenceList: 'D_RecipeCollectionList', value: '@P .RecipeCollection.pyGUID' } },
      { type: 'ObjectReference', config: { label: '@FL .RecipePhotos', mode: 'multi', pagelistValue: '@P .RecipePhotos', referenceList: 'D_RecipePhotoList', required: true } },
      { type: 'ObjectReference', config: { label: '@FL .PairedRecipes', mode: 'multi', pagelistValue: '@P .PairedRecipes', referenceList: 'D_RecipeList', selectionKey: '.pyGUID', primaryField: '.RecipeName', parameters: { Cuisine: '@P .CuisineType', Limit: 5 } } },
    ] }, { name: 'Slot1', type: 'Region', children: [{ type: 'EmbeddedDataMulti', config: { label: '@FL .Ingredients', pagelistValue: '@P .Ingredients' } }] }] }] },
    fields: { RecipeCollection: [{ classID: cls, type: 'Page', label: 'Recipe collection' }], RecipePhotos: [{ classID: cls, type: 'Page List', label: 'Recipe photos' }], Ingredients: [{ classID: cls, type: 'Page List', label: 'Ingredients' }], PairedRecipes: [{ classID: cls, type: 'Page List', label: 'Paired recipes' }] },
  } } };
  const info = { content: { RecipeCollection: { pyGUID: 'G1', RecipeCollectionName: 'Weeknight dinners' }, RecipePhotos: [{ pyGUID: 'P1' }], Ingredients: [], PairedRecipes: [{ pyGUID: 'R1' }, { pyGUID: 'R2' }], CuisineType: 'Thai' } };
  // A single reference with its data page is picked here: its key saved under the page (the field's own value path); a
  // list with a selection key likewise (one record per key); one without (no key in Pega's field) stays in Pega.
  const all = pegaFields(data, info) as unknown as { property: string; label: string; type: string; value: unknown; readOnly: boolean; shown?: string; source?: unknown }[];
  assert.deepEqual(all.map(field => [field.property, field.label, field.type, field.value, field.readOnly]), [
    ['RecipeCollection.pyGUID', 'Recipe collection', 'Reference', 'G1', false],
    ['RecipePhotos', 'Recipe photos', 'List', [{ pyGUID: 'P1' }], true],
    ['PairedRecipes', 'Paired recipes', 'List', ['R1', 'R2'], false],
    ['Ingredients', 'Ingredients', 'List', [], true],
  ]);
  assert.equal(all[0].shown, 'Weeknight dinners');
  assert.deepEqual(all[0].source, { dataPage: 'D_RecipeCollectionList', key: 'pyGUID', rowKey: 'pyGUID', label: 'RecipeCollectionName', parameters: {}, parameterPaths: {} });
  // Parameters: the case's value now, and the path so a value typed on the form reloads the records.
  assert.deepEqual(all[2].source, { dataPage: 'D_RecipeList', key: 'pyGUID', rowKey: 'pyGUID', label: 'RecipeName', parameters: { Cuisine: 'Thai', Limit: 5 }, parameterPaths: { Cuisine: 'CuisineType' } });
  // A single reference whose data page names its key differently: rows are read under the data page's key field.
  const own = pegaFields({ uiResources: { root: { type: 'View', children: [{ type: 'Region', children: [
    { type: 'ObjectReference', config: { contextPage: '@P .RecipeCollection', value: '@P .RecipeCollection.pyGUID', referenceList: 'D_X', mode: 'single' }, children: [{ type: 'Dropdown', config: { datasource: { fields: { key: '@P .CollectionKey', text: '@P .Name' } } } }] },
  ] }] }, resources: { fields: { RecipeCollection: [{ classID: cls, type: 'Page' }] } } } }, { content: {} }) as unknown as { source: { rowKey: string; key: string; label: string } }[];
  assert.deepEqual([own[0].source.key, own[0].source.rowKey, own[0].source.label], ['pyGUID', 'CollectionKey', 'Name']);
  // No time zone from Pega (E4): said on a step with date-time fields, not silently the browser's.
  assert.match(app, /!live\.zone && live\.fields\.some\(field => field\.type === 'DateTime' && !field\.readOnly\)/);
  // Pega's Table display of a list: displayField is only the key, the label is the first of the class's primary fields
  // (its pyPrimaryFields view, sent by DX with the step; live UploadRecipePhotos 26.1).
  const table = pegaFields({ uiResources: { root: { type: 'View', children: [{ type: 'Region', children: [
    { type: 'ObjectReference', config: { pagelistValue: '@P .RecipePhotos', referenceList: 'D_RecipePhotoList', mode: 'multi', selectionKey: '.pyGUID', displayField: '.RecipePhotos.pyGUID', targetObjectClass: 'X-Data-Photo', componentType: 'Table' } },
  ] }] }, resources: { fields: { RecipePhotos: [{ classID: cls, type: 'Page List' }] }, views: { pyPrimaryFields: [{ classID: 'X-Data-Other', children: [{ type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .Wrong' } }] }] }, { classID: 'X-Data-Photo', children: [{ type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .RecipePhotoTitle' } }, { type: 'TextInput', config: { value: '@P .PhotoType' } }] }] }] } } } }, { content: { RecipePhotos: [] } }) as unknown as { source: { label: string } }[];
  assert.equal(table[0].source.label, 'RecipePhotoTitle');
  assert.match(app, /function RecordPicker\(/);
  assert.match(app, /field\.type === 'List' && field\.source\)\.map\(field => \[field\.property, field\.source!\.key\]\)/);
  assert.match(app, /A record picked in Pega: change it there\./);
  // Pega's Required on the photo list (probe 2) still holds: an empty one stops Submit and says where to set it.
  const photos = pegaFields(data, { content: { RecipePhotos: [] } }).find(field => field.property === 'RecipePhotos') as unknown as { required: boolean };
  assert.equal(photos.required, true);
  assert.match(app, /is required: choose it in Pega, then come back\./);
});

test('exported app: the summary of a refused Submit follows the problems as they are fixed (live RC-15002)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  let flow = createFlow('Summary', 'ORG-App-Work-S');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  const app = exportFlowApp(flow, { a: designFromFields('A', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]) })['src/FlowApp.tsx'];
  assert.match(app, /if \(unresolved\.length\) \{ setChecked\(true\); setError\(''\); setRefusals\(count => count \+ 1\); return; \}/);
  assert.match(app, /<ProblemList problems=\{shownProblems\(\)\} error=\{error\}/);
  assert.match(app, /\.\.\.\(checked \? problemsNow\(\) : \{\}\)/);
});

test('exported app: what Pega refused is said at its field, also one on a page (live M-9035, 2027-01-02)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  let flow = createFlow('Refused', 'ORG-App-Work-S');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  const files = exportFlowApp(flow, { a: designFromFields('A', [{ property: 'Email', label: 'Email', kind: 'input', required: false, options: [] }]) });
  const pega = files['src/pega.ts'], from = pega.indexOf('const saidBy ='), to = pega.indexOf('const hints');
  const { stripTypeScriptTypes } = await import('node:module');
  const plain = stripTypeScriptTypes(pega.slice(from, to));
  const refusedFields = new Function(`${plain}; return refusedFields;`)() as (details: unknown[]) => Record<string, string>;
  const wrong = "Invalid value specified for Driver email address. Value doesn't adhere to the Validate: ValidEmailAddress";
  assert.deepEqual(refusedFields([
    { erroneousInputOutputFieldInPage: '', erroneousInputOutputIdentifier: '.Amount', localizedValue: 'Amount must be positive' },
    { erroneousInputOutputFieldInPage: '.DriverDetails', erroneousInputOutputIdentifier: '.DriverEmailAddress', localizedValue: wrong },
    { localizedValue: 'The case is locked' },
    { erroneousInputOutputIdentifier: 'ifMatchHeader', localizedValue: 'Reload the case' },
    { erroneousInputOutputFieldInPage: '.Name', erroneousInputOutputIdentifier: '.Name', localizedValue: 'Name is too long' },
    { erroneousInputOutputIdentifier: '.Amount', localizedValue: 'Amount is over the limit' },
    { erroneousInputOutputIdentifier: '.Code', localizedValue: "Invalid value specified for Code. Value doesn't adhere to the Validate: IsCode" },
  ]), { Name: 'Name is too long', Code: 'Code is not in a format Pega accepts.', Amount: 'Amount must be positive\nAmount is over the limit', 'DriverDetails.DriverEmailAddress': 'Enter a complete email address, like name@example.com.' });
  // The message at the field carries its property, so the line above Submit can lead there; it goes once the value changes.
  assert.match(files['src/screens/Screen1.tsx'], /className="studio-problem" data-property=\{property\}/);
  assert.match(files['src/screens/Screen1.tsx'], /<FieldProblem id="[^"]+" property="Email"/);
  assert.match(files['src/FlowApp.tsx'], /last\.value === valueNow\(/);
});

test('exported app: stakeholders and case hierarchy read the open case live, never the design sample (live RC-15003)', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./runtime/StudioCase.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(node\.kind === 'stakeholders' && live\?\.info && live\.call\) return <PeopleLive/);
  assert.match(source, /if \(node\.kind === 'casehierarchy' && live\?\.info && live\.call\) return <HierarchyLive/);
  assert.match(source, /useCaseList\(live, \['participants'\], data => firstListOf\(data\?\.data\?\.content\?\.pyParticipants/);
  assert.match(source, /useCaseList\(live, \['ancestors'\], firstListOf\)/);
  assert.match(source, /useCaseList\(live, \['descendants'\], firstListOf\)/);
  const { caseWidgetKinds } = await import('./react-export.ts');
  assert.ok(caseWidgetKinds.has('stakeholders') && caseWidgetKinds.has('casehierarchy'), 'the exported screen routes them through CaseWidget');
});

test('flow app export: your own component on a later screen ships custom-components.ts and imports it one folder up (live 2026-12-05)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Title tile', markup: '<p>{{title}}</p>', settings: [{ key: 'title', label: 'Title', type: 'property', default: 'RecipeTitle' }], sample: { title: 'Sample' } }), status: 'approved' as const };
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const create = designFromFields('Create', [{ property: 'RecipeTitle', label: 'Title', kind: 'input', required: true, options: [] }]);
  const later = designFromFields('Review', []);
  later.root = { ...later.root, children: [...later.root.children, { ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  later.custom = { [pkg.id]: pkg };
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  flow = addStep(flow, flow.stages[0].id, createStep('Review', 'assignment', 'r', 'Review', 'Review'));
  const files = exportFlowApp(flow, { c: create, r: later });
  assert.ok(files['src/custom-components.ts'], 'the renderer is in the app (the first screen has no component of its own)');
  assert.match(files['src/screens/Screen2.tsx'], /from '\.\.\/custom-components'/);
  assert.doesNotMatch(files['src/screens/Screen2.tsx'], /from '\.\/custom-components'/);
});

// W1 (2026-12-11, Motor Claims): the redesigned Record Repair Estimate (Fintech indigo, Inter) took the first recorded
// screen's purple and system font in the exported app.
test('flow app export: a screen whose design has its own kit keeps its look inside its wrapper', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { builtInKits } = await import('./design-kits.ts');
  const kit = builtInKits.find(entry => entry.id === 'kit-fintech-indigo')!;
  let flow = createFlow('Motor Claim', 'ORG-App-Work-Claim');
  const create = designFromFields('Report', [{ property: 'Policy', label: 'Policy', kind: 'input', required: true, options: [] }]);
  const estimate = { ...designFromFields('Estimate', [{ property: 'PartsCost', label: 'Parts cost', kind: 'input', required: false, options: [] }]), theme: structuredClone(kit.theme) };
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  flow = addStep(flow, flow.stages[0].id, createStep('Record estimate', 'assignment', 'e', 'RecordEstimate', 'RecordEstimate'));
  const files = exportFlowApp(flow, { c: create, e: estimate });
  assert.match(files['src/screens/Screen2.tsx'], /<div className="studio-view studio-look-1">/);
  assert.doesNotMatch(files['src/screens/Screen1.tsx'], /studio-look/);
  const css = files['src/index.css'];
  assert.match(css, /\.studio-look-1 \{\n  --background: #ffffff;[\s\S]*--primary: #533afd;/);
  assert.match(css, /\.studio-look-1 \{ background: var\(--background\); color: var\(--foreground\); font-family: [^;]*Inter/);
  assert.match(files['src/main.tsx'], /import '@fontsource\/inter\/400\.css';/);
  assert.equal(JSON.parse(files['package.json']).dependencies['@fontsource/inter'], '^5.3.0');
  // The same kit everywhere: no wrappers, no extra CSS.
  const same = exportFlowApp(flow, { c: { ...create, theme: structuredClone(kit.theme) }, e: estimate });
  assert.doesNotMatch(same['src/index.css'], /studio-look/);
  // Classic case page: the primary stages, an alternate one only while the case is in it (DX caseInfo.stages type); the
  // Case cockpit (the default) does the same in cockpit.ts stageTrack (cockpit.test.ts).
  const classic = exportFlowApp({ ...flow, casePage: { layout: 'classic' } }, { c: create, e: estimate });
  assert.match(classic['src/FlowApp.tsx'], /\.filter\(\(stage: any\) => stage\.type !== 'Alternate' \|\| stage\.ID === info\.stageID\)/);
  assert.match(files['src/cockpit.ts'], /\.filter\(stage => stage\.type !== 'Alternate' \|\| stage\.ID === info\.stageID\)/);
  // Number inputs without the browser's spin buttons (as Pega's number fields).
  assert.match(css, /input\[type='number'\]::-webkit-inner-spin-button/);
  // shadcn's dark: classes follow the design, not the computer's dark mode (grey inputs on a Mac in dark mode).
  assert.match(css, /^@import "tailwindcss";\n@custom-variant dark \(&:where\(\.dark, \.dark \*\)\);/);
  assert.doesNotMatch(files['src/main.tsx'], /classList\.add\('dark'\)/);
  const night = { ...estimate, theme: { ...structuredClone(kit.theme), theme: 'midnight' } };
  const mixed = exportFlowApp(flow, { c: create, e: night });
  assert.match(mixed['src/screens/Screen2.tsx'], /<div className="studio-view studio-look-1 dark">/);
  const allDark = exportFlowApp(flow, { c: { ...create, theme: night.theme }, e: night });
  assert.match(allDark['src/main.tsx'], /document\.documentElement\.classList\.add\('dark'\);\n\ncreateRoot/);
});

test('V1: "When clicked → Open a case action" works in the exported app on a Pega backend, and the help says so', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  const { readFileSync } = await import('node:fs');
  let flow = createFlow('Recipe', 'ORG-App-Work-Recipe');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  screen.root = { ...screen.root, children: [...screen.root.children, { ...createNode('metric'), options: { ...createNode('metric').options, target: 'action:pyUpdateCaseDetails' } }] };
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const files = exportFlowApp(flow, { s: screen });
  // The screen hands the target to the app (liveCase.act); the app's runTarget opens the action's form as a page.
  assert.match(files['src/screens/Screen1.tsx'], /if \(appAct\) \{ tell\(filled, appAct\(filled, ''\)\); return; \}/);
  assert.match(files['src/FlowApp.tsx'], /act: leaveFor/);
  assert.match(files['src/FlowApp.tsx'], /open\(\{ name: 'action', caseID: key, action \}\)/);
  assert.match(files['src/FlowApp.tsx'], /'cases\/' \+ encodeURIComponent\(caseID\) \+ '\/actions\/' \+ encodeURIComponent\(caseAction\) \+ '\?viewType=form'/);
  // So the picker's help no longer says it does not work there.
  const picker = readFileSync(new URL('./ClickTarget.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(picker, /Not in the exported app/);
  assert.match(picker, /the exported app on a Pega backend opens its form as a page of the app/);
});

test('viewIdForDesign: the view of a design\'s step across flows (recorded or redesign), else pyCaseDetails', () => {
  let a = createFlow('Flow A', 'ORG-App-Work-A');
  a = updateStep(a, a.stages[0].steps[0].id, { designId: 'create', viewId: 'CreateView' });
  const injury = createStep('Injury', 'assignment', 'injury', 'SubmitInjury', 'InjuryAndDamageAssessment');
  a = addStep(a, a.stages[0].id, injury);
  a = updateStep(a, injury.id, { redesignId: 'injury-redesign' });
  let b = createFlow('Flow B', 'ORG-App-Work-B');
  b = updateStep(b, b.stages[0].steps[0].id, { designId: 'other', viewId: 'OtherView' });
  const bare = createStep('No view', 'assignment', 'no-view', 'SomeAction', '');
  b = addStep(b, b.stages[0].id, bare);
  assert.equal(viewIdForDesign([a, b], 'create'), 'CreateView');
  assert.equal(viewIdForDesign([a, b], 'injury'), 'InjuryAndDamageAssessment');
  assert.equal(viewIdForDesign([a, b], 'injury-redesign'), 'InjuryAndDamageAssessment', 'a redesign reads its step\'s view');
  assert.equal(viewIdForDesign([a, b], 'other'), 'OtherView', 'all flows are searched');
  assert.equal(viewIdForDesign([a, b], 'no-view'), 'pyCaseDetails', 'a step with no view falls back to pyCaseDetails');
  assert.equal(viewIdForDesign([a, b], 'not-a-step'), 'pyCaseDetails', 'a design that is no step falls back to pyCaseDetails');
  assert.equal(viewIdForDesign([a, b], ''), 'pyCaseDetails');
  // One design in steps of two case types: each case type reads its own step's view; no case type (or an unknown one)
  // takes the first match.
  const sharedA = createStep('Create', 'create', 'shared', 'A1', 'AView');
  const sharedB = createStep('Create', 'create', 'shared', 'B1', 'BView');
  let ca = createFlow('Case A', 'ORG-App-Work-A');
  ca = addStep(ca, ca.stages[0].id, sharedA);
  let cb = createFlow('Case B', 'ORG-App-Work-B');
  cb = addStep(cb, cb.stages[0].id, sharedB);
  assert.equal(viewIdForDesign([ca, cb], 'shared', 'ORG-App-Work-A'), 'AView');
  assert.equal(viewIdForDesign([ca, cb], 'shared', 'ORG-App-Work-B'), 'BView', 'the case type picks its own flow');
  assert.equal(viewIdForDesign([ca, cb], 'shared', 'org-app-work-b'), 'BView', 'case types compare without case');
  assert.equal(viewIdForDesign([ca, cb], 'shared'), 'AView', 'no case type: the first match');
  assert.equal(viewIdForDesign([ca, cb], 'shared', ''), 'AView');
  assert.equal(viewIdForDesign([ca, cb], 'shared', 'ORG-App-Work-Other'), 'AView', 'unknown case type: the first match');
  // A design in one flow only, asked with another case type: still found (fall back to the first match).
  assert.equal(viewIdForDesign([a, b], 'injury', 'ORG-App-Work-B'), 'InjuryAndDamageAssessment');
});

// Live 2026-12-20 (Harbourline Motor): Redesign case type gives every screen the same container ids (rd-root, rd-row-1, …),
// and Export app stopped with "Component identifiers must be unique." for a flow with two redesigned screens.
test('flow app export: screens sharing component ids (redesigns, duplicated designs) export', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const first = designFromFields('Incident', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const second = structuredClone(first);
  second.name = 'Driver';
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
  flow = addStep(flow, flow.stages[0].id, createStep('Driver', 'assignment', 'b', 'Driver', 'Driver'));
  const files = exportFlowApp(flow, { a: first, b: second });
  assert.ok(files['src/screens/Screen1.tsx'].includes('export default function Screen1('));
  assert.ok(files['src/screens/Screen2.tsx'].includes('export default function Screen2('));
});

// Live 2026-12-20 (Harbourline Motor): the case summary always added "Created by" (the operator's ID) and the home to-do kept
// Pega's order for equal urgencies. A design that names case facts shows only those; the to-do puts the newest first.
test('exported app runtime: case summary shows the facts the design names; to-do newest first on equal urgency', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./runtime/StudioCase.tsx', import.meta.url), 'utf8');
  // Opt-in only when every line without a property is a case fact (the default sample "Created | 12 May 2026" sits among
  // other sample lines, so it keeps the old fill-up); fact lines are not also matched to case content (no duplicates).
  assert.match(source, /const chosen = plain\.length > 0 && plain\.every\(field => factOf\(field\.label\)\);/);
  assert.match(source, /const lines = chosen \? caseFields\(\{ \.\.\.node, detail: String\(node\.detail\)\.split\('\\n'\)\.filter\(line => fieldLine\(line\)\.property\)/);
  assert.match(source, /\|\| String\(b\.pxCreateDateTime \?\? ''\)\.localeCompare\(String\(a\.pxCreateDateTime \?\? ''\)\)/);
  const { STUDIO_CASE_TSX } = await import('./runtime/studio-case-source.ts');
  assert.equal(STUDIO_CASE_TSX, source, 'the exported copy is synced (npm run sync:runtime)');
});

// Live 2026-12-20 (Harbourline Motor): the damage map (your own React component, styled with styled-components) left
// its screen blank in the exported app: package.json did not list styled-components.
test('flow app export: an own React component that imports styled-components brings the package', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, id: 'damage-map-1', name: 'Map', kind: 'react', code: "import * as React from 'react';\nimport styled from 'styled-components';\nconst Box = styled.div``;\nexport default function Map() { return <Box />; }\n", settings: [], sample: {} }), status: 'approved' as const };
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const create = designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const withMap = designFromFields('Damage', []);
  withMap.root = { ...withMap.root, children: [...withMap.root.children, { ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  withMap.custom = { [pkg.id]: pkg };
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  flow = addStep(flow, flow.stages[0].id, createStep('Damage', 'assignment', 'd', 'Damage', 'Damage'));
  const deps = JSON.parse(exportFlowApp(flow, { c: create, d: withMap })['package.json']).dependencies;
  assert.equal(deps['styled-components'], '^6.7.0');
  assert.equal(JSON.parse(exportFlowApp(flow, { c: create, d: designFromFields('Damage', []) })['package.json']).dependencies['styled-components'], undefined, 'not added without such a component');
});

// Live 2026-12-20 (Harbourline Motor): Pega's own "Damaged vehicle areas" box came again below the damage map that is
// bound to it (the screen's drawn properties left out your own components' property settings).
test('flow app export: a property your own component is bound to counts as drawn by the design', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createNode } = await import('./studio.ts');
  const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, id: 'damage-map-2', name: 'Map', kind: 'react', code: "import * as React from 'react';\nexport default function Map({ set }: { set?: (v: unknown) => void }) { return <button onClick={() => set?.('Boot')} />; }\n", settings: [{ key: 'areas', label: 'Areas', type: 'property', default: '' }, { key: 'notes', label: 'Notes', type: 'property', default: '' }], sample: {} }), status: 'approved' as const };
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const create = designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const withMap = designFromFields('Damage', []);
  withMap.root = { ...withMap.root, children: [...withMap.root.children, { ...createNode('custom'), custom: { id: pkg.id, values: { areas: 'DamageAssessment.DamagedVehicleAreas', notes: 'DamageAssessment.AssessmentObservations' } } }] };
  withMap.custom = { [pkg.id]: pkg };
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  flow = addStep(flow, flow.stages[0].id, createStep('Damage', 'assignment', 'd', 'Damage', 'Damage'));
  const screen = exportFlowApp(flow, { c: create, d: withMap })['src/screens/Screen2.tsx'];
  const regions = JSON.parse(screen.match(/export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = (.*);/)![1]);
  assert.ok(regions.drawn.includes('DamageAssessment.DamagedVehicleAreas'), JSON.stringify(regions));
  assert.deepEqual(regions.own, ['DamageAssessment.DamagedVehicleAreas'], 'Pega\'s Required is still checked on it');
  assert.ok(!regions.drawn.includes('DamageAssessment.AssessmentObservations'), 'a second property setting is only read: Pega keeps its field');
  // A React component that never writes (set is optional) keeps Pega's field: a Required property nobody can fill would
  // otherwise block every Submit.
  const readOnlyPkg = { ...pkg, id: 'damage-read-4', code: "import * as React from 'react';\nexport default function Map({ value }: { value?: unknown }) { return <p>{String(value)}</p>; }\n" };
  const withRead = designFromFields('Damage', []);
  withRead.root = { ...withRead.root, children: [...withRead.root.children, { ...createNode('custom'), custom: { id: readOnlyPkg.id, values: { areas: 'DamageAssessment.DamagedVehicleAreas' } } }] };
  withRead.custom = { [readOnlyPkg.id]: readOnlyPkg };
  const reading = JSON.parse(exportFlowApp(flow, { c: create, d: withRead })['src/screens/Screen2.tsx'].match(/export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = (.*);/)![1]);
  assert.deepEqual([reading.drawn.includes('DamageAssessment.DamagedVehicleAreas'), reading.own], [false, []], JSON.stringify(reading));
  // Review 2026-12-20: an HTML component only shows its property, so Pega's own field for it stays on the form.
  const shown = { ...parseCustom({ format: CUSTOM_FORMAT, id: 'damage-show-3', name: 'Show', markup: '<p>{{areas}}</p>', settings: [{ key: 'areas', label: 'Areas', type: 'property', default: '' }], sample: { areas: 'x' } }), status: 'approved' as const };
  const withShow = designFromFields('Damage', []);
  withShow.root = { ...withShow.root, children: [...withShow.root.children, { ...createNode('custom'), custom: { id: shown.id, values: { areas: 'DamageAssessment.DamagedVehicleAreas' } } }] };
  withShow.custom = { [shown.id]: shown };
  const other = JSON.parse(exportFlowApp(flow, { c: create, d: withShow })['src/screens/Screen2.tsx'].match(/export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = (.*);/)![1]);
  assert.ok(!other.drawn.includes('DamageAssessment.DamagedVehicleAreas'), JSON.stringify(other));
  const app = exportFlowApp(flow, { c: create, d: withMap })['src/FlowApp.tsx'];
  assert.match(app, /const ownFields = resolved\(live\.fields\.filter\(field => \(regionsOf\?\.own \?\? \[\]\)\.includes\(field\.property\)\)\);/);
  assert.match(app, /formProblems\(\[\.\.\.pegaRest, \.\.\.ownFields\]/);
});

// Live 2026-12-20 (Harbourline Motor): Make a claim opened the new case's page, one more tap before the first screen.
test('flow app export: a new case opens its first step when Pega names one (nextAssignmentInfo)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const app = exportFlowApp(flow, { c: designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]) })['src/FlowApp.tsx'];
  assert.match(app, /data\?\.nextAssignmentInfo\?\.ID/);
  assert.match(app, /return next \? \{ name: 'assignment', id: String\(next\), caseID \} : \{ name: 'case', id: caseID \};/);
  assert.match(app, /onCreated=\{data => void firstPage\(data\)\.then\(open\)\}/);
  assert.doesNotMatch(app, /open\(\{ name: 'case', id: String\(caseInfoOf\(created\.data\)\.ID/);
  // Run the app's own nextTask (the task Pega names): nextAssignmentInfo first; without it the first assignment that can be
  // performed (caseInfo.assignments, canPerform as Pega sends it, string or boolean); without either the case page.
  // Whether that task is this person's own (firstPage → nextForMe) is run in the "own next task" test.
  const { stripTypeScriptTypes } = await import('node:module');
  const code = stripTypeScriptTypes(app.slice(app.indexOf('const caseInfoOf'), app.indexOf('/** Related cases')));
  const firstPage = new Function(`${code}; return nextTask;`)() as (data: unknown) => { name: string; id: string; caseID?: string };
  const created = (extra: object) => ({ data: { caseInfo: { ID: 'ORG-APP-WORK M-1', ...extra } } });
  assert.deepEqual(firstPage({ ...created({}), nextAssignmentInfo: { ID: 'ASSIGN-WORKLIST ORG-APP-WORK M-1!REPORT' } }), { name: 'assignment', id: 'ASSIGN-WORKLIST ORG-APP-WORK M-1!REPORT', caseID: 'ORG-APP-WORK M-1' });
  assert.deepEqual(firstPage(created({ assignments: [{ ID: 'A!OTHER', canPerform: 'false' }, { ID: 'A!MINE', canPerform: 'true' }] })), { name: 'assignment', id: 'A!MINE', caseID: 'ORG-APP-WORK M-1' });
  assert.deepEqual(firstPage(created({ assignments: [{ ID: 'A!OTHER', canPerform: false }] })), { name: 'case', id: 'ORG-APP-WORK M-1' });
  assert.deepEqual(firstPage(created({})), { name: 'case', id: 'ORG-APP-WORK M-1' });
});

// Live 2026-12-20 (Harbourline Motor): with an App shell, the home page kept its own default theme in the app (purple,
// system font) beside the shell's kit, while the studio draws it with the shell's look and its Look panel points there.
test('app shell: Home and Case page take the shell\'s look in the exported app', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const { builtInKits } = await import('./design-kits.ts');
  const kit = builtInKits.find(entry => entry.id === 'kit-fintech-indigo')!;
  const shell = { ...createDesign('blank'), theme: structuredClone(kit.theme) };
  shell.root = appPageStarter('shell', 'Claims');
  const home = createDesign('blank');
  home.root = appPageStarter('home', 'Claims');
  const casePage = createDesign('blank');
  casePage.root = appPageStarter('casePage', 'Claims');
  assert.notDeepEqual(home.theme, shell.theme, 'the home page has a theme of its own');
  let flow = createFlow('Claims', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const step = { ...designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]), theme: structuredClone(kit.theme) };
  const files = exportFlowApp({ ...flow, pages: { shell: 's', home: 'h', casePage: 'p' } }, { c: step, s: shell, h: home, p: casePage });
  assert.doesNotMatch(files['src/pages/Home.tsx'], /studio-look-/);
  assert.doesNotMatch(files['src/pages/CaseView.tsx'], /studio-look-/);
  assert.doesNotMatch(files['src/index.css'], /\.studio-look-\d/, 'no look of their own in the app\'s CSS');
  // A step screen with a look of its own takes the shell's too, as the canvas draws it (known issue 2026-12-20).
  const own = { ...step, theme: structuredClone(builtInKits.find(entry => entry.id !== kit.id && JSON.stringify(entry.theme) !== JSON.stringify(kit.theme))!.theme) };
  const withOwn = exportFlowApp({ ...flow, pages: { shell: 's', home: 'h', casePage: 'p' } }, { c: own, s: shell, h: home, p: casePage });
  assert.ok(Object.values(withOwn).every(text => !/studio-look-\d/.test(text)), 'no screen keeps a look of its own under a shell');
  // Without the shell the same step keeps its own look in its wrapper beside another screen (live 2026-12-11).
  let two = addStep(flow, flow.stages[0].id, createStep('Other', 'assignment', 'o', 'Other', 'Other'));
  two = updateStep(two, two.stages[0].steps[1].id, { designId: 'o' });
  const noShell = exportFlowApp(two, { o: step, c: own });
  assert.ok(Object.values(noShell).some(text => /studio-look-\d/.test(text)), 'without a shell a screen with another look keeps it');
});

// Live 2026-12-20 look pass at 390 px (Harbourline Motor): the list page takes the menu's label, cards on a phone, dates
// without seconds; step titles at a phone's size (a kit's h1 is 37px !important); buttons share a pinned bar.
test('flow app export: phone look of the built-in pages', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { appPageStarter } = await import('./sections.ts');
  const { createDesign } = await import('./studio.ts');
  const shell = createDesign('blank');
  shell.root = appPageStarter('shell', 'Claims');
  const nav = shell.root.children[0].children[0];
  shell.root.children[0].children[0] = { ...nav, detail: 'My claims | cases\nMy tasks | work\nMake a claim | create' };
  let flow = createFlow('Claims', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const files = exportFlowApp({ ...flow, pages: { shell: 's' } }, { c: designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]), s: shell });
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /const CASES_TITLE = "My claims";/);
  assert.match(app, /<h1 className="studio-app-title">\{CASES_TITLE\}<\/h1>/);
  assert.match(app, /day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'/);
  const css = files['src/index.css'];
  const phone = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.match(phone, /\.studio-app \.studio-app-title \{ font-size: 24px !important;/);
  assert.match(phone, /\.studio-flow-actions \{ position: sticky; bottom: 0;/);
  assert.match(phone, /\.studio-app \.studio-app-table thead \{ display: none; \}/);
  assert.match(css, /\.studio-app-main \{ box-sizing: border-box; width: 100%; margin-inline: auto; \}/, 'centred on wide screens');
  assert.match(css, /\.studio-app-table td:last-child \{ white-space: nowrap;/);
  assert.match(css, /\.studio-columns > \.studio-region-pega, \.studio-columns > \.studio-region-pega > \.studio-app-form \{ display: contents; \}/, 'Pega\'s leftover fields join the design\'s columns');
  assert.match(css, /\.studio-pega-after \.studio-app-form, \.studio-region-pega > \.studio-app-form \{ max-width: none;/, 'leftover fields as wide as the design');
  assert.match(app, /className=\{'studio-view studio-pega-after ' \+ SCREEN_EDGES\[[^\]]*\]\.look\}><div style=\{SCREEN_EDGES\[/, 'and on its edges');
  assert.match(phone, /\.studio-app-top > \.studio-app-menu nav > ul \{ order: 3; flex: 1 0 100%;/);
  const fallback = exportFlowApp(flow, { c: designFromFields('Report', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]) })['src/FlowApp.tsx'];
  assert.match(fallback, /const CASES_TITLE = "My cases";/, 'without a designed menu');
});

test('exported app: a Work queues page (D_WorkBasket) and Get next work (GET assignments/next)', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { targetLabel } = await import('./menu-items.ts');
  assert.equal(targetLabel('queues', { caseTypes: [], pages: [] }), 'Work queues');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const app = exportFlowApp(flow, { s: designFromFields('Create', []) })['src/FlowApp.tsx'];
  assert.match(app, /\{page\.name === 'queues' && <WorkQueues open=\{open\} \/>\}/);
  assert.match(app, /rows\('D_WorkBasket', \{\}, 100\)/);
  assert.match(app, /onClick=\{\(\) => open\(\{ name: 'queues' \}\)\}>(<svg[^\n]*?<\/svg>)?Work queues<\/button>/, 'in the built-in menu');
  // Pega picks the task; 404 = nothing waiting (live 26.1.1), shown as a note, never as an error.
  // Run Get next work's own code against Pega's answers (not only its text).
  const { stripTypeScriptTypes } = await import('node:module');
  const from = app.indexOf('  const next = async () => {');
  const body = stripTypeScriptTypes(app.slice(from, app.indexOf('\n  };\n', from) + 5));
  // Get next work opens the task Pega names, queue work included (nextTask); only Create and Submit keep to my own.
  assert.match(body, /const page = nextTask\(answer\.data\);/);
  assert.doesNotMatch(body, /firstPage|nextForMe/);
  const fp = app.indexOf('const nextTask = ');
  const firstPageSrc = stripTypeScriptTypes(app.slice(fp, app.indexOf('\n};\n', fp) + 3));
  const run = async (answer: { status: number; data: unknown }) => {
    const states: { busy: boolean; note: string }[] = []; const opened: unknown[] = [];
    const caseInfoOf = (data: any) => data?.data?.caseInfo ?? data?.caseInfo ?? {};
    const next = new Function('dxCall', 'setState', 'open', 'message', 'caseInfoOf', `${firstPageSrc}\n${body}\nreturn next;`)(async () => answer, (value: { busy: boolean; note: string }) => states.push(value), (page: unknown) => opened.push(page), (reason: unknown) => String(reason), caseInfoOf) as () => Promise<void>;
    await next();
    return { note: states.at(-1)?.note, busy: states.at(-1)?.busy, opened };
  };
  assert.deepEqual(await run({ status: 404, data: { errorDetails: [{ message: 'Error_No_Assignment_Available' }] } }), { note: 'Nothing is waiting for you right now.', busy: false, opened: [] });
  assert.deepEqual((await run({ status: 404, data: { errorDetails: [{ message: 'Error_Resource_Not_Found' }] } })).note, 'Pega could not give you a next task (HTTP 404).', 'another 404 is not an empty queue');
  assert.deepEqual((await run({ status: 500, data: {} })).note, 'Pega could not give you a next task (HTTP 500).');
  assert.deepEqual(await run({ status: 200, data: { nextAssignmentInfo: { ID: 'ASSIGN-WORKLIST ORG-APP-WORK C-1!FLOW' }, data: { caseInfo: { ID: 'ORG-APP-WORK C-1' } } } }), { note: '', busy: false, opened: [{ name: 'assignment', id: 'ASSIGN-WORKLIST ORG-APP-WORK C-1!FLOW', caseID: 'ORG-APP-WORK C-1' }] });
  assert.deepEqual(await run({ status: 200, data: {} }), { note: 'Pega answered without a task to open.', busy: false, opened: [] }, 'nothing to open: no empty case page');
  // A queue row without a case key shows its name without a link.
  assert.match(app, /<td>\{item\.pxRefObjectKey \? <button className="studio-app-link" onClick=\{\(\) => open\(\{ name: 'case', id: String\(item\.pxRefObjectKey\) \}\)\}>/);
  assert.match(app, /<h1 className="studio-app-title">My work<\/h1><NextWork open=\{open\} \/>/);
  // A short case ID in a target ("case:M-1") on a page with no open case takes the case type's work pool.
  assert.match(app, /const pool = openCase\.includes\(' '\) \? openCase\.split\(' '\)\[0\] : WORK_POOL;/);
  assert.ok(app.indexOf('const WORK_POOL =') < app.indexOf('function runTarget('), 'declared before use');
  // A designed menu (App shell → Menu items) opens it too: its go() is generated only when the flow has a menu.
  const { portalAppSource } = await import('./portal-export.ts');
  const { createNode } = await import('./studio-model.ts');
  const nav = { ...createNode('appnav'), detail: 'My work | work\nTeam work | queues' };
  const designed = portalAppSource({ name: 'Claim', caseTypeID: 'X', stages: [] }, [], ['Screen1'], '', 'test', { home: false, casePage: false, nav });
  assert.match(designed, /target === 'work' \|\| target === 'cases' \|\| target === 'queues'/);
  assert.match(designed, /page\.name === 'queues' \? 'queues' : 'work'/, 'its item shows as the current one');
});

test('the exported sign-in page carries the brand: mark (logo or first letter) and name on a card (unslop pass 2026-12-24)', async () => {
  const { portalAppSource, PORTAL_CSS } = await import('./portal-export.ts');
  const plain = portalAppSource({ name: 'Motor Claim', caseTypeID: 'X-Work-Claim', stages: [] }, [], [], '', 'test', { home: false, casePage: false });
  assert.match(plain, /<div className="studio-app-signin-card">\n\s*<div className="studio-app-signin-brand">\{FLOW\.name\.trim\(\) && <span className="studio-app-signin-mark" aria-hidden="true">\{FLOW\.name\.trim\(\)\.charAt\(0\)\.toUpperCase\(\)\}<\/span>\}<h1 className="studio-app-title">\{FLOW\.name\}<\/h1><\/div>/);
  assert.match(plain, /Sign in with Pega<\/button>/);
  const branded = portalAppSource({ name: 'Motor Claim', caseTypeID: 'X-Work-Claim', stages: [] }, [], [], '', 'test', { home: false, casePage: false, brand: { name: 'Harbour Motor', logo: 'data:image/png;base64,iVBORw0KGgo=' } } as never);
  assert.match(branded, /<span className="studio-app-signin-mark studio-app-signin-logo" aria-hidden="true"><img src=\{BRAND\.logo\} alt="" \/><\/span><h1 className="studio-app-title">\{BRAND\.name\}<\/h1>/);
  // The error keeps its own colour: the muted rule skips it.
  assert.match(PORTAL_CSS, /\.studio-app-signin-card > p:not\(\.studio-flow-error\) \{ color: var\(--muted-foreground\); \}/);
});

test('step buttons (community research R6): each step its own Submit words and Back, exported app only, stored cleanly', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { withStepButtons, cleanSubmitLabel } = await import('./flow.ts');
  let flow = createFlow('Home loan', 'ORG-App-Work-Loan');
  const create = designFromFields('Create loan', [{ property: 'Amount', label: 'Amount', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'c' });
  const stepId = flow.stages[0].steps[0].id;
  // Typing keeps the space before the next word; control characters never stay; 40 characters at most.
  flow = withStepButtons(flow, stepId, { submitLabel: 'Send ' });
  assert.equal(flow.stages[0].steps[0].submitLabel, 'Send ');
  flow = withStepButtons(flow, stepId, { submitLabel: 'Send\u2028claim' + 'x'.repeat(60) });
  assert.equal(flow.stages[0].steps[0].submitLabel!.length, 40);
  assert.doesNotMatch(flow.stages[0].steps[0].submitLabel!, /\u2028/);
  // An emoji at the limit stays whole (no half of a surrogate pair).
  // At most 40 UTF-16 units, cut between whole characters; lone surrogates removed (round 2).
  assert.equal(cleanSubmitLabel('x'.repeat(38) + '\u{1F697}'), 'x'.repeat(38) + '\u{1F697}');
  assert.equal(cleanSubmitLabel('x'.repeat(39) + '\u{1F697}'), 'x'.repeat(39));
  assert.equal(cleanSubmitLabel('a\ud83dz'), 'az');
  assert.equal(cleanSubmitLabel('\u200b\u200b'), '', 'an invisible label is no label');
  assert.equal(cleanSubmitLabel('\u202eevil'), 'evil');
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
  assert.equal(cleanSubmitLabel('x'.repeat(36) + family), 'x'.repeat(36));
  assert.ok(cleanSubmitLabel('\u{1F697}'.repeat(50)).length <= 40);
  const typing = withStepButtons(flow, flow.stages[0].steps[0].id, { submitLabel: 'y'.repeat(39) + '\u{1F697}' });
  assert.equal(typing.stages[0].steps[0].submitLabel, 'y'.repeat(39));
  flow = withStepButtons(flow, stepId, { submitLabel: '  Send claim  ', hideBack: true });
  // The store's reader trims and drops what is not a label or not true.
  const read = parseFlow(JSON.parse(JSON.stringify({ ...flow, stages: flow.stages.map(stage => ({ ...stage, steps: stage.steps.map(step => ({ ...step, ...(step.id === stepId ? {} : { submitLabel: '   ', hideBack: 'yes' }) })) })) })));
  assert.equal(read.stages[0].steps[0].submitLabel, 'Send claim');
  assert.equal(read.stages[0].steps[0].hideBack, true);
  for (const step of read.stages.flatMap(stage => stage.steps).filter(step => step.id !== stepId)) { assert.equal(step.submitLabel, undefined); assert.equal(step.hideBack, undefined); }
  const app = exportFlowApp(flow, { c: create })['src/FlowApp.tsx'];
  assert.match(app, /"submitLabel": "Send claim"/);
  assert.match(app, /"hideBack": true/);
  assert.match(app, /\{busy \? 'Submitting…' : live\.step\?\.submitLabel \|\| 'Submit'\}/);
  assert.match(app, /\{live\.step\?\.hideBack \? null : <button className="secondary" onClick=\{\(\) => open\(\{ name: 'case', id: caseID \}\)\}>Back to the case<\/button>\}/);
  // The way out when a step cannot be opened stays, whatever the step says.
  assert.match(app, /loaded\.error && !live && caseID \? <footer className="studio-flow-actions"><button className="secondary" onClick=\{\(\) => open\(\{ name: 'case', id: caseID \}\)\}>Back to the case<\/button><\/footer>/);
  // A step without its own design keeps its button words too (lost until 2026-12-28); the click-through skips it.
  const bare = { ...flow, stages: flow.stages.map((stage, index) => index ? stage : { ...stage, steps: [...stage.steps, { ...stage.steps[0], id: 'bare', name: 'Review', actionId: 'Review', viewId: 'Review', designId: '', submitLabel: 'Finish the review', hideBack: undefined }] }) };
  const both = exportFlowApp(bare, { c: create })['src/FlowApp.tsx'];
  assert.match(both, /"actionId": "Review",\s+"viewId": "Review",\s+"screen": "",\s+"submitLabel": "Finish the review"/);
  assert.match(both, /const designed = STEPS\.filter\(step => step\.screen\);/);
  // Clearing the label and showing Back again leaves no trace.
  flow = withStepButtons(withStepButtons(flow, stepId, { submitLabel: '' }), stepId, { hideBack: false });
  assert.equal('submitLabel' in flow.stages[0].steps[0], false);
  assert.equal('hideBack' in flow.stages[0].steps[0], false);
  assert.doesNotMatch(exportFlowApp(flow, { c: create })['src/FlowApp.tsx'], /"submitLabel"|"hideBack"/);
});
