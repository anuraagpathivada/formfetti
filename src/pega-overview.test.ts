import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeApplication, explainApplication, explainCaseType, isStudioTemplate, parseCaseTypeList, readinessOf, totalOf } from './pega-overview.ts';
import type { AuthoringCall } from './pega-setup.ts';

// Answers shaped like Pega 26.1.1's tool (0.2.2), read live 2026-11-28: get-application without arguments, list-casetypes.
const APPLICATION = 'AppName: DIYRecipe\nAppVersion: "01.01.01"\nAppKey: RULE-APPLICATION DIYRECIPE 01.01.01\npxCurrentAppStack[1]:\n  - pyRAInsName: DIYRecipe!01.01.01\n    pyBranchList[0]:\nLabel: DIY Recipe Tracker\nDescription: Tracks recipes.\nIsConstellationApp: "true"\nDependsOn[1]{name,version,mode}:\n  Constellation,"01.01",Application\nCaseTypes[2]{name,implementationClass,prefix,poolName}:\n  RecipeCapture,MyOrg-App-Work-RecipeCapture,RC-,MyOrg-App-Work\n  RecipeSharing,MyOrg-App-Work-RecipeSharing,RS-,MyOrg-App-Work\n\n[api: 172 ms | processing: 0 ms]';
const CASE_TYPES = 'Found 3 case types:\n- Recipe Capture (id=MyOrg-App-Work-RecipeCapture, canCreate=yes)\n- Recipe Sharing (id=MyOrg-App-Work-RecipeSharing, canCreate=no)\n- Inherited Thing (id=MyOrg-Base-Work-Thing, canCreate=yes)\n[api: 858 ms | processing: 1 ms]';

function pega(calls: string[], options: { failList?: boolean } = {}): AuthoringCall {
  return async (name, args) => {
    calls.push(`${name}${args.ruleType ? ` ${args.ruleType}` : ''}${args.className ? ` ${args.className}` : ''}`);
    if (name === 'get-application') return APPLICATION;
    if (name === 'list-casetypes') { if (options.failList) throw new Error('DX casetypes refused'); return CASE_TYPES; }
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View') {
      if (args.className === 'MyOrg-App-Work-RecipeSharing') throw new Error('Pega is busy');
      return 'totalResultCount: 3\nresults[3]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n  Enter details,EnterDetails,C,Rule-UI-View,null,R,"01",KEY-1\n  Upload photos,UploadPhotos,C,Rule-UI-View,null,R,"01",KEY-2\n  Summary,pyCaseSummary,C,Rule-UI-View,null,R,"01",KEY-3';
    }
    if (name === 'get-rule') return `pyTemplateName: ${args.key === 'KEY-1' ? 'Studio_Forms_RecipeForm' : 'DefaultForm'}`;
    if (name === 'list-rules') return `totalResultCount: ${{ 'Rule-Obj-Flow': 4, 'Rule-Obj-Property': 48, 'Rule-Declare-Pages': 2 }[args.ruleType as string]}\nresults[0]{label}:`;
    return '';
  };
}

test('the overview is one get-application plus list-casetypes (Pega’s explain skill): no rule reads up front', async () => {
  const calls: string[] = [];
  const app = await explainApplication(pega(calls));
  assert.deepEqual(calls.sort(), ['get-application', 'list-casetypes']);
  assert.equal(app.label, 'DIY Recipe Tracker');
  assert.equal(app.version, '01.01.01');
  assert.deepEqual(app.builtOn, ['Constellation 01.01']);
  assert.deepEqual(app.caseTypes.map(item => [item.label, item.className, item.prefix, item.canCreate]), [
    ['Recipe Capture', 'MyOrg-App-Work-RecipeCapture', 'RC-', true],
    ['Recipe Sharing', 'MyOrg-App-Work-RecipeSharing', 'RS-', false],
    ['Inherited Thing', 'MyOrg-Base-Work-Thing', '', true],
  ]);
  assert.deepEqual(app.candidates, { caseTypes: undefined, dataObjects: undefined, personas: undefined });
  const text = describeApplication(app);
  assert.match(text[0], /DIY Recipe Tracker 01\.01\.01: Tracks recipes\. Built on Constellation 01\.01\./);
  assert.match(text[1], /3 case types: Recipe Capture, Recipe Sharing, Inherited Thing\./);
  assert.match(text[3], /Recipe Sharing \(MyOrg-App-Work-RecipeSharing, RS-, not started directly\)\./);
});

test('a failing list-casetypes keeps get-application’s case types and says so', async () => {
  const app = await explainApplication(pega([], { failList: true }));
  assert.deepEqual(app.caseTypes.map(item => [item.label, item.canCreate]), [['RecipeCapture', null], ['RecipeSharing', null]]);
  assert.match(describeApplication(app).at(-1)!, /Could not list the case types you can start: DX casetypes refused/);
});

test('candidate counts are shown when Pega’s answer has the skill’s pyCandidate lists', async () => {
  const call: AuthoringCall = async name => name === 'get-application' ? `${APPLICATION}\npyCandidateCaseTypes[4]:\n  - a\npyCandidateDataObjects[2]:\n  - b\npyCandidatePersonas[3]:\n  - c` : CASE_TYPES;
  const app = await explainApplication(call);
  assert.deepEqual(app.candidates, { caseTypes: 4, dataObjects: 2, personas: 3 });
  assert.match(describeApplication(app)[0], /Candidates: 4 case types, 2 data objects, 3 personas\./);
});

test('a case type is read in depth only on request: step views (studio forms marked), flows, fields, data pages', async () => {
  const calls: string[] = [];
  const call = pega(calls);
  const app = await explainApplication(call);
  calls.length = 0;
  const capture = await explainCaseType(call, 'MyOrg-App-Work-RecipeCapture');
  assert.ok(calls.every(line => line.includes('MyOrg-App-Work-RecipeCapture') || line === 'get-rule'));
  assert.deepEqual(capture.views.map(view => [view.name, view.studio]), [['EnterDetails', true], ['UploadPhotos', false]], 'py page shells left out');
  assert.deepEqual([capture.flows, capture.fields, capture.dataPages], [4, 48, 2]);
  const sharing = await explainCaseType(call, 'MyOrg-App-Work-RecipeSharing');
  assert.match(sharing.problems[0], /busy/);
  app.caseTypes[0].detail = capture; app.caseTypes[1].detail = sharing;
  const text = describeApplication(app);
  assert.match(text[2], /Recipe Capture \(MyOrg-App-Work-RecipeCapture, RC-\): 2 step views, 1 using studio forms \(Enter details → Studio_Forms_RecipeForm\); 4 flows, 48 fields, 2 data pages\./);
  assert.ok(text.some(line => /Could not read everything: Pega is busy/.test(line)));
});

test('list-casetypes lines, studio template names and list totals', () => {
  assert.deepEqual(parseCaseTypeList(CASE_TYPES)[1], { label: 'Recipe Sharing', id: 'MyOrg-App-Work-RecipeSharing', canCreate: false });
  assert.deepEqual(parseCaseTypeList('Found 0 case types:'), []);
  assert.ok(isStudioTemplate('Studio_Forms_RecipeForm'));
  assert.ok(!isStudioTemplate('DefaultForm'));
  assert.ok(!isStudioTemplate('pyCaseSummary'));
  assert.equal(totalOf('totalResultCount: 16\nresults[0]{a}:'), 16);
});

test("Constellation readiness follows Pega's docs: Page Group, Value List / Group, Percentage storage; others pass", () => {
  assert.equal(readinessOf('Notes', { pyPropertyMode: 'PageGroup' })?.mode, 'Page Group');
  assert.match(readinessOf('Notes', { pyPropertyMode: 'PageGroup' })!.note, /Page List/);
  assert.equal(readinessOf('Tags', { pyPropertyMode: 'StringList' })?.mode, 'Value List');
  assert.equal(readinessOf('Tags', { pyPropertyMode: 'StringGroup' })?.mode, 'Value Group');
  assert.match(readinessOf('Rate', { pyPropertyMode: 'String', pyStreamName: 'pxPercentage' })!.note, /0\.25/);
  assert.equal(readinessOf('Name', { pyPropertyMode: 'String', pyStreamName: 'pxTextInput' }), undefined);
  assert.equal(readinessOf('Items', { pyPropertyMode: 'PageList' }), undefined);
  for (const mode of ['PageGroup', 'StringList']) assert.match(readinessOf('X', { pyPropertyMode: mode })!.source, /^https:\/\/docs\.pega\.com\//);
});
