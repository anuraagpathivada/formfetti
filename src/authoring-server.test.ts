import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTHORING_HEADER, authoringMiddleware, callProblem, pegaRoot, trustedAuthoring } from './authoring-server.ts';
import type { ToolLaunch } from './authoring-server.ts';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const write = { branchID: 'BP-1', changeDescription: 'Formfetti: x' };
const CLS = 'MyOrg-DIYRecipe-Work-RecipeCapture';
/** Content as the builders send it: the rule's class always, a test's rule under test on the same class. */
const contentOf = (ruleType: string, extra: Record<string, unknown> = {}) => JSON.stringify({ pyLabel: 'x', pyClassName: CLS, ...(ruleType === 'Rule-Test-Unit-Case' ? { pyRuleUnderTest: { pyDetails: { pyRuleUnderTestObjClass: CLS } } } : {}), ...extra });
const create = (ruleType: string, extra: Record<string, unknown> = {}) => ({ ruleType, ...write, ruleSet: 'App', content: contentOf(ruleType), ...extra });
const page = (dataPage: string, payload?: unknown) => ({ dataPage, dataPageType: 'page', ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }) });

test('only reads, branch setup and rule create/update reach Pega’s authoring tool (E3 allow-list)', () => {
  assert.equal(callProblem('get-rule', { key: 'X' }), '');
  assert.match(callProblem('update-rule', {}), /only updates/);
  for (const key of ['RULE-UI-VIEW MYORG-APP-WORK-CASE UPLOADPHOTOS #1', 'RULE-OBJ-VALIDATE MYORG-APP-WORK-CASE STUDIOCHECKS #3', 'RULE-OBJ-FLOWACTION MYORG-APP-WORK-CASE UPLOADPHOTOS #2', 'RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE SERVINGS #1', 'RULE-OBJ-WHEN MYORG-APP-WORK-CASE ISADVANCED #1', 'RULE-DECLARE-PAGES D_RECIPELIST #1', 'RULE-OBJ-REPORT-DEFINITION MYORG-APP-WORK-CASE RECIPEREPORT #1']) assert.equal(callProblem('update-rule', { key, ...write, updates: '{"pyLabel":"x"}' }), '', key);
  for (const key of ['RULE-OBJ-ACTIVITY MYORG-APP-WORK-CASE DOIT #1', 'RULE-ACCESS-ROLE-OBJ X #1', 'RULE-OBJ-CASETYPE MYORG-APP-WORK-CASE PYDEFAULT #1', 'RULE-OBJ-MODEL X Y #1', 'RULE-RULESET-VERSION APP 01-01-01', 'RULE-OBJ-CLASS X #1']) assert.match(callProblem('update-rule', { key, ...write }), /only updates/, key);
  for (const ruleType of ['Rule-Obj-Property', 'Rule-UI-View', 'Rule-Declare-Pages', 'Rule-Obj-Report-Definition', 'Rule-Obj-When', 'Rule-Obj-Validate', 'Rule-Test-Unit-Case']) assert.equal(callProblem('create-rule', create(ruleType)), '', ruleType);
  for (const ruleType of ['Rule-RuleSet-Version', 'Rule-RuleSet-Name', 'Rule-Obj-Class', 'Rule-Obj-CaseType', 'Rule-Ruleset-Branch']) assert.match(callProblem('create-rule', create(ruleType)), /does not create/, ruleType);
  // Data transforms only as a declaration list (C6b): a plain one is refused by its content check.
  assert.match(callProblem('create-rule', create('Rule-Obj-Model')), /data transform/);
  // Activities only as the list announcement: a plain one is refused by its content check.
  assert.match(callProblem('create-rule', create('Rule-Obj-Activity')), /announcement/);
  assert.match(callProblem('create-rule', {}), /does not create/);
  // Pega's multi-step form ("Split into steps", 2026-12-11): a flow action per screen, the step's screen flow updated.
  assert.equal(callProblem('create-rule', create('Rule-Obj-FlowAction')), '');
  assert.equal(callProblem('update-rule', { key: 'RULE-OBJ-FLOW MYORG-APP-WORK-CASE CLAIMREPORT_FLOW #1', ...write, updates: '{"pyLabel":"x"}' }), '');
  assert.match(callProblem('create-rule', create('Rule-Obj-Flow')), /does not create/, 'never a new flow');
  for (const name of ['perform-action', 'create-case', 'copy-rule']) assert.match(callProblem(name, {}), /does not call/, name);
  assert.match(callProblem('run-data-page', page('D_pxExecutePegaUnits', {})), /branch data pages/);
  assert.match(callProblem('run-data-page', page('D_pxCreateBranchAndAddToTopApplication', { branchID: 'New' })), /branch data pages/, 'never creates branches');
  assert.match(callProblem('run-data-page', page('D_pxAddExistingBranchToTopApplication', { branchID: 'BP-1' })), /branch data pages/, 'never attaches branches');
  assert.match(callProblem('get-rule', 'x'), /object/);
});

test('C11b retired: Pega\'s create-rule refuses Rule-UI-Format (live 26.1.1, 2026-12-21), so the studio never creates one or sets pyInputFormat', () => {
  const format = callProblem('create-rule', { ruleType: 'Rule-UI-Format', ...write, ruleSet: 'App', content: JSON.stringify({ pyClassName: CLS, pyRuleName: 'StudioClaimRefFormat', pyLabel: 'StudioClaimRefFormat', pyPattern: 'AA{-}000' }) });
  assert.notEqual(format, '', 'not a type the studio creates');
  const update = (key: string, updates: unknown) => callProblem('update-rule', { key, ...write, updates: JSON.stringify(updates) });
  const property = 'RULE-OBJ-PROPERTY MYORG-APP-WORK-CASE CLAIMREF #1';
  for (const value of ['StudioClaimRefFormat', '', 'PhoneFormat']) assert.match(update(property, { pyInputFormat: value }), /never sets a property's Input format/);
  assert.match(callProblem('update-rule', { key: 'RULE-UI-FORMAT MYORG-APP-WORK-CASE STUDIOCLAIMREFFORMAT #1', ...write, updates: '{"pyPattern":"0"}' }), /only updates/, 'an Input Format is never changed');
});

test('every write names a valid branch, a change description and (create) the base ruleset; content of its own type', () => {
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { branchID: 'pxBranch' })), /valid existing branch/, 'Pega: no px/py/pz');
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { branchID: 'ab' })), /valid existing branch/, '3-16 characters');
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { branchID: '-BP' })), /valid existing branch/);
  assert.match(callProblem('update-rule', { key: 'RULE-UI-VIEW X Y #1', changeDescription: 'x' }), /valid existing branch/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { changeDescription: '' })), /change description/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { changeDescription: 'x'.repeat(201) })), /change description/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { ruleSet: '' })), /base ruleset/, 'a blank ruleSet is refused, not guessed');
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { ruleSet: undefined })), /base ruleset/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { ruleSet: 'App_Branch_Other' })), /base ruleset/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: 'not json' })), /JSON/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: '[1]' })), /JSON object/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: contentOf('Rule-Obj-Property', { pxObjClass: 'Rule-Obj-Activity' }) })), /another rule type/);
  assert.equal(callProblem('create-rule', create('Rule-Obj-Property', { content: contentOf('Rule-Obj-Property', { pxObjClass: 'Rule-Obj-Property' }) })), '');
});

test('branch data pages take only Pega\'s documented parameters (AGENTS.md:40-96)', () => {
  const prefs = (payload: unknown) => callProblem('run-data-page', page('D_pxSetBranchDevelopmentPreferences', payload));
  assert.equal(prefs({ BranchDevelopment: 'true', Branch: 'BP-1' }), '');
  assert.equal(prefs({ BranchDevelopment: 'false' }), '');
  assert.equal(prefs({ BranchDevelopment: 'true', Branch: 'BP-1', Application: 'DIYRecipe' }), '');
  assert.match(prefs({ BranchDevelopment: true, Branch: 'BP-1' }), /"true" or "false"/, 'a string, as Pega documents');
  assert.match(prefs({ BranchDevelopment: 'yes' }), /"true" or "false"/);
  assert.match(prefs({ BranchDevelopment: 'true' }), /valid branch/);
  assert.match(prefs({ BranchDevelopment: 'true', Branch: 'pyX' }), /valid branch/);
  assert.match(prefs({ BranchDevelopment: 'false', Branch: 'BP-1' }), /names no branch/);
  assert.match(prefs({ BranchDevelopment: 'true', Branch: 'BP-1', CreateBranch: 'true' }), /takes BranchDevelopment, Branch and Application only/);
  assert.match(callProblem('run-data-page', { dataPage: 'D_pxSetBranchDevelopmentPreferences', dataPageType: 'list', payload: '{}' }), /page data page/);
  assert.match(callProblem('run-data-page', { dataPage: 'D_pxSetBranchDevelopmentPreferences', payload: 'nope' }), /JSON object/);
  for (const name of ['D_pxBranchForAI', 'D_pxBranchContext']) {
    assert.equal(callProblem('run-data-page', page(name, { branchID: 'BP-1' })), '', name);
    assert.match(callProblem('run-data-page', page(name, { branchID: 'BP-1', extra: 1 })), /one valid branch/, name);
    assert.match(callProblem('run-data-page', page(name, {})), /one valid branch/, name);
  }
  const context = (payload: unknown) => callProblem('run-data-page', page('D_pxUpdateBranchContext', payload));
  assert.equal(context({ branchID: 'BP-1', taskListOperation: 'replace', taskListContent: '- Create Servings' }), '');
  assert.equal(context({ branchID: 'BP-1', taskListOperation: 'clear', completedSummaryOperation: 'append', completedSummaryContent: 'Done' }), '');
  assert.match(context({ branchID: 'BP-1' }), /at least one/);
  assert.match(context({ branchID: 'BP-1', taskListOperation: 'delete' }), /replace, append or clear/);
  assert.match(context({ branchID: 'BP-1', taskListOperation: 'append' }), /must be text/);
  assert.match(context({ branchID: 'BP-1', taskListOperation: 'clear', taskListContent: 'x' }), /takes no content/);
  assert.match(context({ branchID: 'BP-1', taskListContent: 'x' }), /needs taskListOperation/);
  assert.match(context({ branchID: 'BP-1', futureNotesOperation: 'replace', futureNotesContent: 'x'.repeat(4001) }), /at most 4000/);
  assert.match(context({ branchID: 'BP-1', pyTaskList: 'x', taskListOperation: 'clear' }), /operations only/);
  assert.equal(callProblem('run-data-page', page('D_pxRuleReview', { ruleInsKey: 'RULE-OBJ-PROPERTY X Y #1' })), '');
  assert.match(callProblem('run-data-page', page('D_pxRuleReview', { ruleInsKey: 'DATA-X Y' })), /rule key/);
  assert.equal(callProblem('get-data-view-metadata', { dataPage: 'D_RecipeList' }), '');
  assert.match(callProblem('get-data-view-metadata', { dataPage: '../x' }), /one data page/);
  assert.equal(callProblem('list-application-objects', {}), '');
  assert.equal(callProblem('list-application-objects', { type: 'data' }), '');
  assert.match(callProblem('list-application-objects', { type: 'rules' }), /case or data/);
});

import { WRITE_BUDGET, writeGuard } from './authoring-server.ts';
import type { ToolCall } from './authoring-server.ts';

/** Pega as the guard reads it: the application's branches, lock state, branch rulesets, a rule's ruleset. */
function guardPega(options: { branches?: string[]; locked?: string[]; lockAnswer?: string; ruleSets?: string[]; ruleSetOf?: Record<string, string>; failing?: string; delay?: number } = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const call: ToolCall = async (name, args) => {
    calls.push({ name, args });
    if (options.delay) await new Promise(resolve => setTimeout(resolve, options.delay));
    if (options.failing === name) return { text: 'Error executing: 500 Internal Server Error', error: true };
    if (name === 'get-application') return { text: `AppName: DIYRecipe\nDataClass: MyOrg-DIYRecipe-Data\nCaseTypes[1]{name,implementationClass,prefix,poolName}:\n  RecipeCapture,MyOrg-DIYRecipe-Work-RecipeCapture,RC-,MyOrg-DIYRecipe-Work\npxCurrentAppStack[1]:\n  - pyRAInsName: DIYRecipe!01.01.01\n    pyBranchList[${(options.branches ?? ['BP-1']).length}]{pzIndexOwnerKey,pyBranchID,pyEditAtRuntime}:\n${(options.branches ?? ['BP-1']).map(id => `      RULE-APPLICATION DIYRECIPE 01.01.01,${id},false`).join('\n')}`, error: false };
    if (name === 'run-data-page' && args.dataPage === 'D_pxBranchForAI') {
      const id = JSON.parse(String(args.payload)).branchID;
      if (options.lockAnswer !== undefined) return { text: options.lockAnswer, error: options.lockAnswer.startsWith('Error') };
      return { text: `pzLoadTime: "x"\npyIsLocked: ${(options.locked ?? []).includes(id)}\npxResults[0]:`, error: false };
    }
    if (name === 'search') {
      const rows = (options.ruleSets ?? ['DIYRecipe_Branch_BP-1']).filter(item => item.toLowerCase() === String(args.searchText).toLowerCase());
      return { text: `results[${rows.length}]{item,insName}:\n${rows.map(item => `  ${item} 01-01-01,${item.toUpperCase()}!01-01-01`).join('\n')}`, error: false };
    }
    if (name === 'get-rule') return { text: `pyLabel: x\npyRuleSet: ${(options.ruleSetOf ?? {})[String(args.key)] ?? ''}`, error: false };
    return { text: 'ok', error: false };
  };
  return { call, calls };
}

test('the server checks every write against Pega first: branch in the app, not locked, branch ruleset already there', async () => {
  const createIn = (ruleSet: string, branchID = 'BP-1') => ({ ruleType: 'Rule-Obj-Property', branchID, ruleSet, changeDescription: 'x', content: contentOf('Rule-Obj-Property') });
  const pega = guardPega({ branches: ['BP-1', 'Locked'], locked: ['Locked'], ruleSets: ['DIYRecipe_Branch_BP-1'] });
  const guard = writeGuard();
  assert.equal(await guard(pega.call, 'create-rule', createIn('DIYRecipe')), '');
  assert.deepEqual(pega.calls.map(item => item.name === 'run-data-page' ? String(item.args.dataPage) : item.name), ['get-application', 'D_pxBranchForAI', 'search']);
  assert.match(await guard(pega.call, 'create-rule', createIn('DIYRecipeTests')), /no ruleset DIYRecipeTests_Branch_BP-1.*never creates rulesets/);
  assert.match(await guard(pega.call, 'create-rule', createIn('DIYRecipe', 'Unknown')), /not in the application.*never creates or adds branches/);
  assert.match(await guard(pega.call, 'create-rule', createIn('DIYRecipe', 'Locked')), /locked/);
  // Reads (and the branch preference being cleared) are not checked.
  assert.equal(await guard(pega.call, 'get-rule', { key: 'X' }), '');
  assert.equal(await guard(pega.call, 'run-data-page', { dataPage: 'D_pxSetBranchDevelopmentPreferences', payload: '{"BranchDevelopment":"false"}' }), '');
});

test('D_pxBranchForAI says "not locked" for a branch that does not exist (live 26.1.1): existence comes from get-application', async () => {
  const pega = guardPega({ branches: ['BP-1'] });
  assert.match(await writeGuard()(pega.call, 'update-rule', { key: 'RULE-UI-VIEW X Y #1', branchID: 'NoSuchBr42', changeDescription: 'x', updates: '{}' }), /not in the application/);
  assert.ok(!pega.calls.some(item => item.args.dataPage === 'D_pxBranchForAI'), 'no lock check needed once the branch is unknown');
});

test('update-rule: the rule\'s ruleset is read first; a base rule is copied into the branch only when it has the matching branch ruleset; a rule in another branch is refused (P-6)', async () => {
  const update = (key: string) => ({ key, branchID: 'BP-1', changeDescription: 'x', updates: '{}' });
  const pega = guardPega({ ruleSets: ['DIYRecipe_Branch_BP-1'], ruleSetOf: { A: 'DIYRecipe_Branch_BP-1', B: 'DIYRecipe_Branch_Studio', C: 'DIYRecipe', D: 'Other', E: '', F: 'Other_Branch_Studio' } });
  const guard = writeGuard();
  assert.equal(await guard(pega.call, 'update-rule', update('A')), '');
  // Pega refuses to copy a rule from another branch ("Branch ruleset not candidate", live 2026-12-12).
  assert.match(await guard(pega.call, 'update-rule', update('B')), /lives in branch Studio \(ruleset DIYRecipe_Branch_Studio\).*only from its base ruleset/);
  assert.match(await guard(pega.call, 'update-rule', update('F')), /lives in branch Studio/);
  assert.equal(await guard(pega.call, 'update-rule', update('C')), '', 'a base rule with DIYRecipe_Branch_BP-1');
  assert.match(await guard(pega.call, 'update-rule', update('D')), /ruleset Other.*no Other_Branch_BP-1/);
  assert.match(await guard(pega.call, 'update-rule', update('E')), /did not say which ruleset/);
});

test('the branch preference and the branch context update name a checked branch; Application is the current one', async () => {
  const pega = guardPega({ branches: ['BP-1', 'Locked'], locked: ['Locked'] });
  const guard = writeGuard();
  const run = (dataPage: string, payload: unknown) => guard(pega.call, 'run-data-page', { dataPage, dataPageType: 'page', payload: JSON.stringify(payload) });
  assert.equal(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: 'BP-1' }), '');
  assert.match(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: 'Elsewhere' }), /not in the application/);
  assert.match(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: 'BP-1', Application: 'OtherApp' }), /current application \(DIYRecipe\)/);
  assert.equal(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: 'BP-1', Application: 'diyrecipe' }), '');
  assert.match(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'false', Application: 'OtherApp' }), /current application/);
  assert.match(await run('D_pxUpdateBranchContext', { branchID: 'Locked', taskListOperation: 'clear' }), /locked/);
  assert.equal(await run('D_pxUpdateBranchContext', { branchID: 'BP-1', taskListOperation: 'clear' }), '');
});

test('a failed check writes nothing; branch checks are reused for a minute; a write budget stops a runaway page', async () => {
  const failing = guardPega({ failing: 'get-application' });
  assert.match(await writeGuard()(failing.call, 'create-rule', { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: contentOf('Rule-Obj-Property') }), /could not check the branch.*nothing was written/);
  let clock = 0;
  const pega = guardPega();
  const guard = writeGuard({ now: () => clock });
  const one = { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: contentOf('Rule-Obj-Property') };
  for (let index = 0; index < WRITE_BUDGET; index++) assert.equal(await guard(pega.call, 'create-rule', one), '');
  assert.equal(pega.calls.filter(item => item.name === 'get-application').length, 1, 'one branch check within the minute');
  assert.match(await guard(pega.call, 'create-rule', one), /stopped after 120 writes/);
  clock = 16 * 60_000;
  assert.equal(await guard(pega.call, 'create-rule', one), '', 'the budget frees up after 15 minutes');
  assert.equal(pega.calls.filter(item => item.name === 'get-application').length, 2, 'and the branch is checked again');
});

test('the middleware refuses a write it cannot check (403) and writes an audit line without the rule\'s content', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'authoring-'));
  const audited: Record<string, unknown>[] = [];
  const launch: ToolLaunch = async () => { throw new Error('not started in tests'); };
  const handler = authoringMiddleware(folder, () => true, { launch, java: () => 21, clientId: 'test-client', audit: entry => audited.push(entry) });
  const body = Buffer.from(JSON.stringify({ server: 'https://pega.example', name: 'create-rule', arguments: { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: contentOf('Rule-Obj-Property', { pyPropertyName: 'Secret' }) } }));
  const req = { method: 'POST', url: '/call', headers: {}, async *[Symbol.asyncIterator]() { yield body; } };
  const out = { status: 0, body: '' };
  const res = { set statusCode(value: number) { out.status = value; }, setHeader() {}, end(text: string) { out.body = text; } };
  try {
    await handler(req as never, res as never, () => undefined);
    assert.equal(out.status, 403);
    assert.match(JSON.parse(out.body).error, /could not check the branch/);
    assert.equal(audited.length, 1);
    assert.deepEqual([audited[0].tool, audited[0].rule, audited[0].branch, audited[0].ruleSet, audited[0].outcome], ['create-rule', 'Rule-Obj-Property', 'BP-1', 'DIYRecipe', 'refused']);
    assert.doesNotMatch(JSON.stringify(audited), /Secret/, 'never the rule content');
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('Explain and the AI grounding add only reads: case types and Pega’s skills', () => {
  assert.equal(callProblem('list-casetypes', {}), '');
  assert.equal(callProblem('get-skill', { name: 'rules-rule-ui-view/references/field-type-selection' }), '');
  assert.equal(callProblem('get-skill', { name: 'methodology-explain-application' }), '');
  assert.match(callProblem('get-skill', {}), /Pega’s skills/);
  assert.match(callProblem('get-skill', { name: '../../etc/passwd' }), /Pega’s skills/);
  assert.match(callProblem('get-skill', { name: '/abs/path' }), /Pega’s skills/);
  assert.equal(callProblem('search-skills', { query: 'view field types' }), '');
  assert.match(callProblem('search-skills', { query: '' }), /short question/);
  assert.match(callProblem('search-skills', { query: 'x'.repeat(301) }), /short question/);
  assert.equal(callProblem('list-skills', {}), '');
  assert.equal(callProblem('list-skills', { parent: 'rules-rule-ui-view', childCategory: 'References' }), '');
  for (const name of ['copy-rule', 'set-application-alias', 'clear-application-alias', 'trigger-optional-process', 'get-case-details', 'list-cases']) assert.match(callProblem(name, {}), /does not call/, name);
});

test('Set up\'s checks (2a) add only reads: the effective version of a search hit and Pega\'s rule review', () => {
  assert.equal(callProblem('get-rule-resolve-handle', { pzInsKey: 'RULE-UI-PARAGRAPH MYORG-APP-WORK-CASE STEPBANNER #1', detail: 'full' }), '');
  assert.match(callProblem('get-rule-resolve-handle', {}), /rule key/);
  assert.match(callProblem('get-rule-resolve-handle', { pzInsKey: 'DATA-ADMIN-OPERATOR-ID X' }), /rule key/);
  assert.equal(callProblem('run-data-page', { dataPage: 'D_pxRuleReview', dataPageType: 'page', payload: '{"ruleInsKey":"RULE-OBJ-PROPERTY X Y #1"}' }), '');
  assert.match(callProblem('update-rule', { key: 'RULE-OBJ-CASETYPE MYORG-APP-WORK-CASE PYDEFAULT #1' }), /only updates/, 'case types are not a supported rule type');
});

test('the tool runs against the https environment root only', () => {
  assert.equal(pegaRoot('https://pega.example.com/prweb/app/x'), 'https://pega.example.com');
  assert.equal(pegaRoot('http://example.com'), '');
  assert.equal(pegaRoot('not a url'), '');
});

test('only the local studio page with the studio header may call', () => {
  const ok = { method: 'POST', headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'sec-fetch-site': 'same-origin', [AUTHORING_HEADER]: '1' } };
  assert.ok(trustedAuthoring(ok));
  assert.ok(!trustedAuthoring({ ...ok, headers: { ...ok.headers, [AUTHORING_HEADER]: undefined } }));
  assert.ok(!trustedAuthoring({ ...ok, headers: { ...ok.headers, origin: 'https://evil.example' } }));
  assert.ok(!trustedAuthoring({ ...ok, headers: { ...ok.headers, host: 'example.com' } }));
  assert.ok(!trustedAuthoring({ ...ok, headers: { ...ok.headers, origin: undefined } }));
  assert.ok(!trustedAuthoring({ ...ok, headers: { ...ok.headers, 'sec-fetch-site': 'cross-site' } }));
});

test('the tool stays on the first Pega environment it was used with', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'authoring-'));
  // A launch that fails at once: the call is refused after the allow-list and pinning checks, without starting anything.
  const launch: ToolLaunch = async () => { throw new Error('not started in tests'); };
  const handler = authoringMiddleware(folder, () => true, { launch, java: () => 21, clientId: 'test-client' });
  const call = async (server: string) => {
    const body = Buffer.from(JSON.stringify({ server, name: 'get-application', arguments: {} }));
    const req = { method: 'POST', url: '/call', headers: {}, async *[Symbol.asyncIterator]() { yield body; } };
    const out = { status: 0, body: '' };
    const res = { set statusCode(value: number) { out.status = value; }, setHeader() {}, end(text: string) { out.body = text; } };
    await handler(req as never, res as never, () => undefined);
    return out;
  };
  try {
    assert.equal((await call('https://pega.example/prweb')).status, 502, 'first server: the tool is started (fails here)');
    const other = await call('https://evil.example');
    assert.equal(other.status, 409);
    assert.match(JSON.parse(other.body).error, /set up for https:\/\/pega\.example/);
    assert.equal((await call('https://pega.example')).status, 502, 'the same server still works');
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("the tool signs in with the person's own OAuth client: none set, nothing starts and the reply says what to set", async () => {
  const { NO_AUTHORING_CLIENT } = await import('./authoring-server.ts');
  const folder = mkdtempSync(join(tmpdir(), 'authoring-'));
  let started = 0;
  const launch: ToolLaunch = async () => { started++; throw new Error('not started in tests'); };
  const before = process.env.PEGA_AUTHORING_CLIENT_ID;
  delete process.env.PEGA_AUTHORING_CLIENT_ID;
  const call = async (clientId?: string) => {
    const handler = authoringMiddleware(folder, () => true, { launch, java: () => 21, ...(clientId === undefined ? {} : { clientId }) });
    const body = Buffer.from(JSON.stringify({ server: 'https://pega.example/prweb', name: 'get-application', arguments: {} }));
    const req = { method: 'POST', url: '/call', headers: {}, async *[Symbol.asyncIterator]() { yield body; } };
    const out = { status: 0, body: '' };
    const res = { set statusCode(value: number) { out.status = value; }, setHeader() {}, end(text: string) { out.body = text; } };
    await handler(req as never, res as never, () => undefined);
    return out;
  };
  try {
    const none = await call();
    assert.equal(none.status, 412);
    assert.equal(JSON.parse(none.body).error, NO_AUTHORING_CLIENT);
    assert.match(NO_AUTHORING_CLIENT, /PEGA_AUTHORING_CLIENT_ID/);
    assert.equal(started, 0, 'the tool is not started without a client');
    assert.equal((await call('bad id!')).status, 412, 'a malformed ID is refused too');
    assert.equal((await call('12345')).status, 502, 'with one, the tool is started (fails here)');
    assert.equal(JSON.parse(readFileSync(join(folder, 'config.json'), 'utf8')).pega_oauth_client_id, '12345', 'the configured client goes into the tool\'s config');
  } finally {
    if (before === undefined) delete process.env.PEGA_AUTHORING_CLIENT_ID; else process.env.PEGA_AUTHORING_CLIENT_ID = before;
    rmSync(folder, { recursive: true, force: true });
  }
});

// ── Review fixes (2026-11-28) ──

test('identity fields: an update never names the rule\'s ruleset, class or key; new content only its class and own type', () => {
  const update = (updates: unknown, extra: Record<string, unknown> = {}) => callProblem('update-rule', { key: 'RULE-UI-VIEW X Y #1', ...write, updates: typeof updates === 'string' ? updates : JSON.stringify(updates), ...extra });
  assert.equal(update({ pyLabel: 'x', pyContent: [{ pxObjClass: 'Pega-UI-Content-Region' }] }), '', 'nested pxObjClass is content, not identity');
  for (const key of ['pyRuleSet', 'pyRuleSetVersion', 'pyRuleSetName', 'pyClassName', 'pxObjClass', 'pzInsKey', 'pxInsName']) assert.match(update({ pyLabel: 'x', [key]: 'Other' }), /never changes/, key);
  assert.match(update('not json'), /JSON object/);
  assert.match(update('[1]'), /JSON object/);
  assert.match(callProblem('update-rule', { key: 'RULE-UI-VIEW X Y #1', ...write }), /JSON object/, 'updates are required');
  assert.match(update({}, { listUpdateMode: 'merge' }), /patch or replace/);
  assert.match(update({}, { listUpdateModeOverrides: '{"pyContent":"wipe"}' }), /patch or replace/);
  assert.equal(update({}, { listUpdateMode: 'replace', listUpdateModeOverrides: '{"pySteps.pySteps":"replace"}' }), '');
  for (const key of ['pyRuleSet', 'pyRuleSetVersion', 'pyRuleSetName', 'pzInsKey', 'pxInsName']) assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: contentOf('Rule-Obj-Property', { [key]: 'X' }) })), /never names/, key);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: '{"pyLabel":"x"}' })), /class it is created on/, 'pyClassName is required');
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { content: contentOf('Rule-Obj-Property', { pyClassName: '@baseclass' }) })), /class it is created on/);
});

test('arguments outside each tool\'s schema are refused', () => {
  assert.match(callProblem('get-rule', { key: 'X', detail: 'full', ruleSet: 'App' }), /get-rule takes detail, key only, not ruleSet/);
  assert.match(callProblem('create-rule', create('Rule-Obj-Property', { force: true })), /not force/);
  assert.match(callProblem('list-casetypes', { all: true }), /no arguments/);
  assert.match(callProblem('run-data-page', { ...page('D_pxBranchForAI', { branchID: 'BP-1' }), extra: 1 }), /not extra/);
  assert.equal(callProblem('list-rules', { ruleType: 'Rule-Obj-Property', className: 'A-B', ruleName: 'X', ownership: 'stack', pageSize: 100 }), '');
  assert.equal(callProblem('search', { searchText: 'X', ruleType: 'Rule-RuleSet-Version', pageSize: '50' }), '');
});

test('a PegaUnit test has no setup or cleanup, and is created on the class of the rule it tests', () => {
  const unitTest = (extra: Record<string, unknown>) => callProblem('create-rule', create('Rule-Test-Unit-Case', { content: contentOf('Rule-Test-Unit-Case', { pyCleanUpTestData: 'true', ...extra }) }));
  assert.equal(unitTest({}), '', 'pyCleanUpTestData is the test\'s own clean-up, allowed');
  for (const key of ['pySetup', 'pySetupPages', 'pySetupParams', 'pyCleanup', 'pyTypeOfSetupPageSelection']) assert.match(unitTest({ [key]: 'x' }), /no setup or cleanup/, key);
  assert.match(unitTest({ pyExpectedResults: [{ pySetupPageName: 'P' }] }), /no setup or cleanup \(pySetupPageName\)/, 'nested too');
  assert.match(unitTest({ pyRuleUnderTest: { pyDetails: { pyRuleUnderTestObjClass: 'Other-Class' } } }), /class of the rule it tests/);
});

test('the lock check fails closed: only an explicit pyIsLocked false passes (form read live on 26.1.1)', async () => {
  const createIn = { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: contentOf('Rule-Obj-Property') };
  // The live answer (D_pxBranchForAI, branchID StudioAuthoring, 2026-11-28): top-level `pyIsLocked: false` before pxResults.
  assert.equal(await writeGuard()(guardPega({ lockAnswer: 'pzLoadTime: "November 28, 2026"\npzPageNameHash: _pa1\npyIsLocked: false\npxResults[1]{pyRuleName,pyClass,pzInsKey}:\n  X,Rule-Obj-Property,K' }).call, 'create-rule', createIn), '');
  assert.equal(await writeGuard()(guardPega({ lockAnswer: 'pyIsLocked: "false"' }).call, 'create-rule', createIn), '');
  assert.match(await writeGuard()(guardPega({ lockAnswer: 'pzLoadTime: "x"\npxResults[0]:' }).call, 'create-rule', createIn), /did not say whether branch BP-1 is locked.*without pyIsLocked/, 'field absent');
  assert.match(await writeGuard()(guardPega({ lockAnswer: 'pyIsLocked: maybe' }).call, 'create-rule', createIn), /did not say whether.*pyIsLocked: maybe/, 'malformed');
  assert.match(await writeGuard()(guardPega({ lockAnswer: 'pxResults[1]:\n  - pyIsLocked: false' }).call, 'create-rule', createIn), /did not say whether/, 'a nested value does not count');
  assert.match(await writeGuard()(guardPega({ lockAnswer: 'Error executing: 500 Internal Server Error' }).call, 'create-rule', createIn), /could not check the branch/, 'error text');
  assert.match(await writeGuard()(guardPega({ lockAnswer: 'pyIsLocked: true' }).call, 'create-rule', createIn), /is locked/);
});

test('create-rule: the content\'s class must be one of the application\'s classes', async () => {
  const pega = guardPega();
  const guard = writeGuard();
  const createOn = (pyClassName: string) => guard(pega.call, 'create-rule', { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: JSON.stringify({ pyClassName }) });
  assert.equal(await createOn('MyOrg-DIYRecipe-Work-RecipeCapture'), '');
  assert.equal(await createOn('myorg-diyrecipe-data-recipe'), '', 'below the data class, case-insensitive');
  assert.match(await createOn('Other-App-Work'), /not one of the application's classes/);
  assert.match(await createOn('MyOrg-DIYRecipe-WorkX'), /not one of the application's classes/, 'a class name prefix is not a parent class');
});

test('run-pegaunits runs only a valid branch of the application', async () => {
  assert.match(callProblem('run-pegaunits', {}), /valid existing branch/);
  assert.match(callProblem('run-pegaunits', { branchID: 'pyX' }), /valid existing branch/);
  assert.equal(callProblem('run-pegaunits', { branchID: 'BP-1' }), '');
  const pega = guardPega({ branches: ['BP-1', 'Locked'], locked: ['Locked'] });
  const guard = writeGuard();
  assert.equal(await guard(pega.call, 'run-pegaunits', { branchID: 'BP-1' }), '');
  assert.equal(await guard(pega.call, 'run-pegaunits', { branchID: 'Locked' }), '', 'tests change nothing: a locked branch may run them');
  assert.match(await guard(pega.call, 'run-pegaunits', { branchID: 'Elsewhere' }), /not in the application/);
});

test('the write budget is reserved before the checks: concurrent writes cannot pass it; refusals give the slot back; branch writes count', async () => {
  const one = { ruleType: 'Rule-Obj-Property', branchID: 'BP-1', ruleSet: 'DIYRecipe', changeDescription: 'x', content: contentOf('Rule-Obj-Property') };
  const slow = guardPega({ delay: 2 });
  const guard = writeGuard();
  const results = await Promise.all(Array.from({ length: WRITE_BUDGET + 10 }, () => guard(slow.call, 'create-rule', one)));
  assert.equal(results.filter(result => result === '').length, WRITE_BUDGET);
  assert.equal(results.filter(result => /stopped after 120 writes/.test(result)).length, 10);
  // Refused writes do not use the budget up.
  const pega = guardPega({ ruleSets: [] });
  const refusing = writeGuard();
  for (let index = 0; index < WRITE_BUDGET + 5; index++) assert.match(await refusing(pega.call, 'create-rule', one), /no ruleset/);
  const ok = guardPega();
  assert.equal(await refusing(ok.call, 'create-rule', one), '', 'still within the budget');
  // The branch preference and the branch context are writes too.
  const context = writeGuard();
  const run = (dataPage: string, payload: unknown) => context(ok.call, 'run-data-page', { dataPage, dataPageType: 'page', payload: JSON.stringify(payload) });
  for (let index = 0; index < WRITE_BUDGET / 2; index++) {
    assert.equal(await run('D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'false' }), '');
    assert.equal(await run('D_pxUpdateBranchContext', { branchID: 'BP-1', taskListOperation: 'clear' }), '');
  }
  assert.match(await context(ok.call, 'create-rule', one), /stopped after 120 writes/);
  assert.equal(await context(ok.call, 'get-rule', { key: 'X' }), '', 'reads are never budgeted');
});

test('C6b: the studio creates only declaration data transforms (SET .Property to "" and nothing else)', async () => {
  const { submitFieldsTransform } = await import('./pega-authoring.ts');
  const good = submitFieldsTransform({ className: 'MyOrg-App-Work-Case', name: 'StudioSubmitFieldsStep', label: 'Studio: submit Step', properties: ['.RiskScore', '.Items(1).Cost'] });
  const args = (content: unknown) => ({ ruleType: 'Rule-Obj-Model', branchID: 'BP-1', ruleSet: 'App', changeDescription: 'x', content: JSON.stringify(content) });
  assert.equal(callProblem('create-rule', args(good)), '');
  assert.match(callProblem('create-rule', args({ ...good, pyProperties: [{ pyActionName: 'SET', pyPropertiesName: '.RiskScore', pyPropertiesValue: '"0.9"' }] })), /only declares properties/);
  assert.match(callProblem('create-rule', args({ ...good, pyProperties: [{ pyActionName: 'APPLY_MODEL', pyPropertiesName: 'Other', pyPropertiesValue: '""' }] })), /only declares properties/);
  assert.match(callProblem('create-rule', args({ ...good, pyProperties: [{ pyActionName: 'SET', pyPropertiesName: '.A', pyPropertiesValue: '""', pyRelationNameWhen: 'X' }] })), /only declares properties/);
  assert.match(callProblem('create-rule', args({ ...good, pyDataModelFormat: 'JSON' })), /only its name, label, class and SET steps/);
  assert.match(callProblem('create-rule', args({ ...good, pyProperties: [] })), /1 to 50/);
  assert.match(callProblem('create-rule', args({ ...good, pyProperties: [{ pyActionName: 'SET', pyPropertiesName: '.Items(2).Cost', pyPropertiesValue: '""' }] })), /only declares properties/, 'page lists at index 1 only');
});

test('"Announce list changes": the studio creates only announcement activities, and points post-processing only at them', async () => {
  const { announceActivity } = await import('./pega-authoring.ts');
  const good = announceActivity({ className: 'MyOrg-App-Work-Case', name: 'StudioAnnounceStep', label: 'Studio: announce D_pyMyWorkList', dataPages: ['D_pyMyWorkList', 'D_RecipeList'] });
  const args = (content: unknown) => ({ ruleType: 'Rule-Obj-Activity', branchID: 'BP-1', ruleSet: 'App', changeDescription: 'x', content: JSON.stringify(content) });
  assert.equal(callProblem('create-rule', args(good)), '');
  const step = good.pySteps[0];
  assert.match(callProblem('create-rule', args({ ...good, pyActivityName: 'DoAnything' })), /only creates its list announcements/);
  assert.match(callProblem('create-rule', args({ ...good, pySteps: [{ ...step, pyStepsActivityName: 'Property-Set' }] })), /only calls pxC11NPublishDatapageUpdate/);
  assert.match(callProblem('create-rule', args({ ...good, pySteps: [{ ...step, pyStepsActivityName: 'Call Obj-Delete' }] })), /only calls pxC11NPublishDatapageUpdate/);
  assert.match(callProblem('create-rule', args({ ...good, pySteps: [{ ...step, pyStepsCallParams: { ...step.pyStepsCallParams, datapageName: 'D_X; Obj-Delete' } }] })), /only calls/);
  assert.match(callProblem('create-rule', args({ ...good, pySteps: [{ ...step, pyStepsWhen: 'x' }] })), /only calls/);
  assert.match(callProblem('create-rule', args({ ...good, pySteps: [] })), /1 to 20/);
  assert.match(callProblem('create-rule', args({ ...good, pyParameters: [] })), /only its name, label, class, type/);
  const write = { branchID: 'BP-1', changeDescription: 'x' };
  const action = 'RULE-OBJ-FLOWACTION MYORG-APP-WORK-CASE STEP #1';
  assert.equal(callProblem('update-rule', { key: action, ...write, updates: '{"pyLocalActionActivity":"StudioAnnounceStep"}' }), '');
  assert.equal(callProblem('update-rule', { key: action, ...write, updates: '{"pyLocalActionActivity":""}' }), '', 'clearing it (restore) is allowed');
  assert.match(callProblem('update-rule', { key: action, ...write, updates: '{"pyLocalActionActivity":"SomeoneElses"}' }), /only to a studio announcement/);
});

// Every rule Set up creates names its base ruleset (the server refuses one without: 2026-12-11 a new Set up step forgot
// it and the refusal was first seen live). A plain source check, so a new step cannot leave it out unnoticed.
test('every create-rule call in Set up names its base ruleset', () => {
  const source = readFileSync(new URL('./pega-setup.ts', import.meta.url), 'utf8');
  const calls = [...source.matchAll(/'create-rule', \{[^}]*\}/g)].map(match => match[0]);
  assert.ok(calls.length >= 5, `found ${calls.length}`);
  for (const call of calls) assert.match(call, /\bruleSet\b/, call.slice(0, 120));
});

test("skill names as Pega's manifest writes them, mixed-case folders included (examples/pxViewMetadata/text-input)", async () => {
  const { SKILL_NAME } = await import('./authoring-server.ts');
  assert.ok(SKILL_NAME.test('rules-rule-ui-view/references/field-type-selection'));
  assert.ok(SKILL_NAME.test('rules-rule-ui-view/examples/pxViewMetadata/text-input'));
  assert.ok(SKILL_NAME.test('rules-rule-ui-view/examples/pyContent/checkbox'));
  assert.ok(!SKILL_NAME.test('../etc/passwd'));
  assert.ok(!SKILL_NAME.test('Rules-rule-ui-view'), 'the top name stays lower case');
  assert.ok(!SKILL_NAME.test('rules/a/b/c/d'), 'at most three levels');
});

test('a dev server restart ends the authoring tool of the time before', async () => {
  const { replaceAuthoring } = await import('./authoring-server.ts');
  const stopped: string[] = [];
  const first = { stop: () => { stopped.push('first'); } }, second = { stop: () => { stopped.push('second'); } };
  assert.equal(replaceAuthoring(first), first);
  assert.deepEqual(stopped, []);
  replaceAuthoring(second);
  assert.deepEqual(stopped, ['first']);
  replaceAuthoring({ stop: () => undefined });
  assert.deepEqual(stopped, ['first', 'second']);
});
