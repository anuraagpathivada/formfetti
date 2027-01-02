import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchOf, branchPreference, changedSince, earlierThemeFor, earlierThemeKey, findThemeRules, planPush, pushTarget, targetText, parseThemeRule, pushProblem, readThemeRule, saveThemeRule, themeKeysOf, themeNameOf, themeSaveBody, themeSummary } from './pega-theme-push.ts';

const KEY = 'RULE-UI-THEME STUDIORECIPEORGANIZATION #20261119T191018.804 GMT';
// Shape seen live on 26.1 (2026-11-22): the rule service wraps the rule as JSON text in pyResponseData.
const ruleJson = (overrides: Record<string, unknown> = {}) => JSON.stringify({
  pxObjClass: 'Rule-UI-Theme', pxUpdateOperator: 'DemoUser', pxUpdateDateTime: '20261119T191018.804 GMT', pxCommitDateTime: 'x', pxSaveDateTime: 'y', pxInstanceLockedKey: 'z',
  pyRuleName: 'StudioRecipeOrganization', pyLabel: 'Studio Recipe Organization', pyRuleSet: 'CustomConstellation', pyRuleSetVersion: '01-01-01',
  pyIsOTBTheme: 'false', pyDefinition: '{"base":{"palette":{"brand-primary":"#7c5cc4"}}}', pzInsKey: KEY, ...overrides,
});

test('theme rule keys and names from search results', () => {
  assert.deepEqual(themeKeysOf([KEY, 'RULE-UI-VIEW MYORG X #1', 'rule-ui-theme ARIES #2']), [KEY, 'rule-ui-theme ARIES #2']);
  assert.equal(themeNameOf(KEY), 'STUDIORECIPEORGANIZATION');
});

test('reads a theme rule from the rule service and refuses other rules', () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  assert.equal(rule.label, 'Studio Recipe Organization');
  assert.equal(rule.ruleSet, 'CustomConstellation');
  assert.equal(rule.pegaOwned, false);
  assert.equal(pushProblem(rule), '');
  assert.equal(themeSummary(rule.definition), '#7c5cc4');
  assert.throws(() => parseThemeRule(KEY, { pyResponseData: ruleJson({ pxObjClass: 'Rule-UI-View' }) }), /not a theme rule/);
  assert.throws(() => parseThemeRule(KEY, { pyResponseData: 'nope' }), /not a rule/);
});

test("Pega's own themes are never replaced", () => {
  // A copy made with Save as keeps Pega's "own theme" flag: the ruleset decides (seen live on 26.1).
  assert.equal(pushProblem(parseThemeRule(KEY, { pyResponseData: ruleJson({ pyIsOTBTheme: 'true' }) })), '');
  assert.match(pushProblem(parseThemeRule(KEY, { pyResponseData: ruleJson({ pyRuleSet: '' }) })), /Pega's own themes/);
  assert.match(pushProblem(parseThemeRule(KEY, { pyResponseData: ruleJson({ pyRuleSet: 'Theme-Cosmos' }) })), /Save it as a copy/);
  assert.match(pushProblem(parseThemeRule(KEY, { pyResponseData: ruleJson({ pyRuleSet: 'Pega-UIEngine' }) })), /Pega's own themes/);
});

test('the save body changes only the Theme Json and drops the fields Pega fills on save', () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const body = JSON.parse(themeSaveBody(rule, '{"base":{"palette":{"brand-primary":"#0f766e"}}}', 'From Formfetti'));
  assert.equal(body.data.pyRuleInsKey, KEY);
  const schema = JSON.parse(body.data.pyRuleSchema);
  assert.equal(schema.pyDefinition, '{"base":{"palette":{"brand-primary":"#0f766e"}}}');
  assert.equal(schema.pyLabel, 'Studio Recipe Organization');
  assert.equal(schema.pyRuleSet, 'CustomConstellation');
  for (const gone of ['pxUpdateOperator', 'pxUpdateDateTime', 'pxCommitDateTime', 'pxSaveDateTime', 'pxInstanceLockedKey']) assert.equal(gone in schema, false, gone);
  assert.equal(JSON.parse(body.data.pyActionMetadata).changeDescription, 'From Formfetti');
  // No branch: the theme stays in its own ruleset (the studio never creates branches or branch rulesets).
  assert.equal('pyBranchID' in JSON.parse(body.data.pyActionMetadata), false);
});

test('summaries', () => {
  assert.equal(themeSummary(''), 'empty');
  assert.equal(themeSummary('{'), 'not valid JSON');
  assert.equal(themeSummary('{"base":{"font-family":"\'Inter\', sans-serif","palette":{"brand-primary":"#111"}}}'), '#111, Inter');
  assert.equal(themeSummary('{"components":{}}'), 'no colour or font set');
});

test('find, read and save through the DX API (mocked Pega)', async () => {
  const calls: { path: string; method?: string; body?: string }[] = [];
  let saved = '';
  const dx = async (path: string, init: { method?: string; body?: string } = {}) => {
    calls.push({ path, ...init });
    if (path === 'data_views/D_pxAIAssistantRuleSearch') return { status: 200, data: { data: [{ pzInsKey: KEY }, { pzInsKey: 'RULE-RULESET-VERSION CUSTOMCONSTELLATION 01-01-01' }] } };
    if (path.startsWith('data_views/D_pxRuleService')) return { status: 200, data: { pyResponseData: ruleJson() } };
    if (path === 'data_views/D_pxSessionDetails') return { status: 200, data: { pxRecordManagementPreferences: { pyApplication: 'DIYRecipe', pyBranch: '', pyBranchDevToggle: false } } };
    if (path.startsWith('data/D_pxRuleService') && init.method === 'PUT') { saved = init.body ?? ''; return { status: 200, data: {} }; }
    return { status: 404, data: {} };
  };
  assert.deepEqual(await findThemeRules(dx, ' Studio '), [KEY]);
  assert.equal(JSON.parse(calls[0].body ?? '{}').dataViewParameters.searchText, 'Studio');
  const rule = await readThemeRule(dx, KEY);
  assert.ok(calls[1].path.includes(encodeURIComponent(JSON.stringify({ pyRuleInsKey: KEY }))));
  await saveThemeRule(dx, rule, '{"base":{}}', 'note');
  assert.equal(JSON.parse(JSON.parse(saved).data.pyRuleSchema).pyDefinition, '{"base":{}}');
  assert.equal(calls[2].path, 'data_views/D_pxSessionDetails');
  assert.ok(calls[3].path.startsWith('data/D_pxRuleService?dataViewParameters='));
});

test("Pega's refusals reach the person in Pega's words", async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const refuse = async (path: string) => path === 'data_views/D_pxSessionDetails'
    ? { status: 200, data: { pxRecordManagementPreferences: { pyBranchDevToggle: false } } }
    : { status: 403, data: { errorDetails: [{ localizedValue: 'Ruleset version is locked' }] } };
  await assert.rejects(saveThemeRule(refuse, rule, '{}', 'n'), /did not save Studio Recipe Organization \(403\): Ruleset version is locked/);
  await assert.rejects(readThemeRule(refuse, KEY), /did not return STUDIORECIPEORGANIZATION \(403: Ruleset version is locked\)/);
  await assert.rejects(findThemeRules(refuse, 'x'), /rule search answered 403/);
  const pega = parseThemeRule(KEY, { pyResponseData: ruleJson({ pyRuleSet: 'Theme-Cosmos' }) });
  let called = false;
  await assert.rejects(saveThemeRule(async () => { called = true; return { status: 200, data: {} }; }, pega, '{}', 'n'), /Pega's own themes/);
  assert.equal(called, false);
});

test('where a push lands: ruleset, branch, or (opt-in) straight into the ruleset', () => {
  const base = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const copy = parseThemeRule(KEY, { pyResponseData: ruleJson({ pyRuleSet: 'CustomConstellation_Branch_BP-1' }) });
  assert.equal(branchOf('CustomConstellation_Branch_BP-1'), 'BP-1');
  assert.deepEqual(pushTarget(base, { on: false, branch: '' }), { mode: 'ruleset', ruleSet: 'CustomConstellation', branch: '' });
  assert.deepEqual(pushTarget(base, { on: true, branch: 'BP-1' }), { mode: 'branch', ruleSet: 'CustomConstellation_Branch_BP-1', branch: 'BP-1' });
  assert.deepEqual(pushTarget(base, { on: true, branch: 'BP-1' }, true), { mode: 'bypass', ruleSet: 'CustomConstellation', branch: 'BP-1' });
  assert.deepEqual(pushTarget(copy, { on: true, branch: 'BP-1' }, true), { mode: 'branch', ruleSet: 'CustomConstellation_Branch_BP-1', branch: 'BP-1' });
  assert.match((pushTarget(copy, { on: true, branch: 'BP-2' }) as { problem: string }).problem, /works in branch BP-2/);
  assert.match((pushTarget(copy, { on: false, branch: '' }) as { problem: string }).problem, /branch development is off/);
  assert.match((pushTarget(base, { on: true, branch: '' }) as { problem: string }).problem, /did not say which branch/);
  assert.match(targetText(base, { mode: 'branch', ruleSet: 'CustomConstellation_Branch_BP-1', branch: 'BP-1' }), /Merge the branch in Pega to put it into CustomConstellation/);
  assert.match(targetText(base, { mode: 'bypass', ruleSet: 'CustomConstellation', branch: 'BP-1' }), /skipping branch BP-1/);
});

/** A mocked Pega with branch development on (BP-1); `branchRuleSets` exist; the preference can be switched. */
function pegaWithBranch(branchRuleSets: string[], options: { refuseOff?: boolean; refuseBack?: boolean; copies?: Record<string, string> } = {}) {
  const calls: { path: string; method?: string; body?: string }[] = [];
  const state = { on: true, branch: 'BP-1' };
  const dx = async (path: string, init: { method?: string; body?: string } = {}) => {
    calls.push({ path, ...init });
    if (path === 'data_views/D_pxSessionDetails') return { status: 200, data: { pxRecordManagementPreferences: { pyBranch: state.branch, pyBranchDevToggle: state.on } } };
    if (path === 'data_views/D_pxAIAssistantRuleSearch') return { status: 200, data: { data: [...branchRuleSets.map(name => ({ pzInsKey: `RULE-RULESET-VERSION ${name.toUpperCase()} 01-01-01` })), ...Object.keys(options.copies ?? {}).map(key => ({ pzInsKey: key }))] } };
    const copy = Object.entries(options.copies ?? {}).find(([key]) => path.startsWith('data_views/D_pxRuleService') && decodeURIComponent(path).includes(key));
    if (copy) return { status: 200, data: { pyResponseData: ruleJson({ pyRuleSet: copy[1], pzInsKey: copy[0] }) } };
    if (path.startsWith('data_views/D_pxSetBranchDevelopmentPreferences')) {
      const asked = JSON.parse(decodeURIComponent(path.split('dataViewParameters=')[1]));
      const on = asked.BranchDevelopment === 'true';
      if ((!on && options.refuseOff) || (on && options.refuseBack)) return { status: 200, data: {} };
      state.on = on; state.branch = on ? asked.Branch : state.branch;
      return { status: 200, data: {} };
    }
    if (path.startsWith('data/D_pxRuleService') && init.method === 'PUT') return { status: 200, data: { savedWhileBranchOn: state.on } };
    return { status: 404, data: {} };
  };
  return { dx, calls, state, puts: () => calls.filter(call => call.method === 'PUT') };
}

test('with branch development on, the theme goes into the existing branch ruleset (pyBranchID set)', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const pega = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1']);
  assert.deepEqual(await saveThemeRule(pega.dx, rule, '{"base":{}}', 'n'), { mode: 'branch', ruleSet: 'CustomConstellation_Branch_BP-1', branch: 'BP-1' });
  assert.equal(pega.puts().length, 1);
  assert.equal(JSON.parse(JSON.parse(pega.puts()[0].body ?? '{}').data.pyActionMetadata).pyBranchID, 'BP-1');
  assert.equal(pega.calls.some(call => call.path.includes('D_pxSetBranchDevelopmentPreferences')), false);
});

test('never makes Pega create a branch ruleset', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const pega = pegaWithBranch(['CustomConstellation']);
  await assert.rejects(planPush(pega.dx, rule), /Branch BP-1 has no CustomConstellation_Branch_BP-1 ruleset yet.*never creates rulesets/);
  await assert.rejects(saveThemeRule(pega.dx, rule, '{}', 'n'), /never creates rulesets/);
  assert.equal(pega.puts().length, 0);
});

test('skipping the branch (opt-in): off for the save, checked off, then back on', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const pega = pegaWithBranch([]);
  assert.deepEqual(await saveThemeRule(pega.dx, rule, '{}', 'n', true), { mode: 'bypass', ruleSet: 'CustomConstellation', branch: 'BP-1' });
  assert.deepEqual(pega.state, { on: true, branch: 'BP-1' });
  assert.equal(pega.puts().length, 1);
  assert.equal('pyBranchID' in JSON.parse(JSON.parse(pega.puts()[0].body ?? '{}').data.pyActionMetadata), false);
  const order = pega.calls.map(call => call.method === 'PUT' ? 'save' : call.path.includes('BranchDevelopment%22%3A%22false') ? 'off' : call.path.includes('BranchDevelopment%22%3A%22true') ? 'on' : '').filter(Boolean);
  assert.deepEqual(order, ['off', 'save', 'on']);
  // Pega kept branch development on: nothing is saved (it would land in the branch), and the setting stays as it was.
  const stuck = pegaWithBranch([], { refuseOff: true });
  await assert.rejects(saveThemeRule(stuck.dx, rule, '{}', 'n', true), /did not switch branch development off/);
  assert.equal(stuck.puts().length, 0);
  // Pega did not switch it back on: the person is told to do it.
  const notBack = pegaWithBranch([], { refuseBack: true });
  await assert.rejects(saveThemeRule(notBack.dx, rule, '{}', 'n', true), /Saved into CustomConstellation, but Pega did not switch branch development back on/);
});

test('never saves when the branch setting cannot be read', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const session = (preferences: unknown, status = 200) => async (path: string, init: { method?: string } = {}) => {
    if (init.method === 'PUT') throw new Error('must not save');
    return path === 'data_views/D_pxSessionDetails' ? { status, data: preferences } : { status: 404, data: {} };
  };
  // Shape seen live on 26.1 (2026-11-22) for the studio's client-credentials operator.
  const on = { pxRecordManagementPreferences: { pyApplication: 'DIYRecipe', pyBranch: 'BP-1', pyBranchDevToggle: true } };
  assert.deepEqual(await branchPreference(session(on)), { on: true, branch: 'BP-1' });
  await assert.rejects(saveThemeRule(session({}), rule, '{}', 'n'), /did not say whether branch development is on/);
  await assert.rejects(saveThemeRule(session(on, 500), rule, '{}', 'n'), /Could not read your branch settings in Pega \(500\)/);
});

test('the earlier Theme Json survives a re-select: same server, same ruleset, rule unchanged since the push (known issue 2026-12-19, review)', () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson({ pyDefinition: '{"pushed":1}' }) });
  const record = { server: 'https://dev.example', ruleSet: 'CustomConstellation', key: KEY, pushed: '{"pushed":1}\n', earlier: '{"old":1}' };
  assert.equal(earlierThemeKey('https://Dev.example ', rule), 'constellation-studio.pega-theme-earlier.https://dev.example|CustomConstellation|STUDIORECIPEORGANIZATION');
  assert.notEqual(earlierThemeKey('https://dev.example', { ...rule, ruleSet: 'Other' }), earlierThemeKey('https://dev.example', rule), 'one record per ruleset');
  assert.notEqual(earlierThemeKey('https://prod.example', rule), earlierThemeKey('https://dev.example', rule), 'one record per server');
  assert.equal(earlierThemeFor(record, 'https://dev.example', rule), '{"old":1}');
  // Another server (the rule promoted, or the same look pushed there): nothing is offered.
  assert.equal(earlierThemeFor(record, 'https://prod.example', rule), null);
  // The rule found again in another ruleset (a branch copy): nothing is offered.
  assert.equal(earlierThemeFor(record, 'https://dev.example', { ...rule, ruleSet: 'CustomConstellation_Branch_BP-1' }), null);
  // Another instance of the rule (a later ruleset version) holding the same theme: nothing is offered (review).
  assert.equal(earlierThemeFor(record, 'https://dev.example', { ...rule, key: 'RULE-UI-THEME STUDIORECIPEORGANIZATION #20270101T000000.000 GMT' }), null);
  assert.equal(earlierThemeFor({ ...record, key: undefined }, 'https://dev.example', rule), null);
  // Someone changed it in Pega since the push: nothing is offered.
  assert.equal(earlierThemeFor({ ...record, pushed: '{"pushed":2}' }, 'https://dev.example', rule), null);
  for (const bad of [null, 'x', {}, { ...record, server: undefined }, { ...record, ruleSet: 1 }, { ...record, pushed: 1 }, { ...record, earlier: undefined }]) assert.equal(earlierThemeFor(bad, 'https://dev.example', rule), null);
  // An empty earlier Theme Json is still a value to put back.
  assert.equal(earlierThemeFor({ ...record, earlier: '' }, 'https://dev.example', rule), '');
  // The click re-reads the rule: a change since the read refuses the save.
  assert.equal(changedSince(rule, { definition: ' {"pushed":1} ' }), '');
  assert.match(changedSince(rule, { definition: '{"someone":1}' }), /changed in Pega since/);
});

test('a put back goes only into the ruleset the push went to: a branch copy it never read is refused, nothing saved (review)', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const pega = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1']);
  await assert.rejects(saveThemeRule(pega.dx, rule, '{"old":1}', 'n', false, 'CustomConstellation'), /would save this into CustomConstellation_Branch_BP-1, not CustomConstellation/);
  assert.equal(pega.puts().length, 0);
  // Into the same ruleset it goes through.
  assert.deepEqual(await saveThemeRule(pega.dx, rule, '{"old":1}', 'n', false, 'CustomConstellation_Branch_BP-1'), { mode: 'branch', ruleSet: 'CustomConstellation_Branch_BP-1', branch: 'BP-1' });
});

test('a push from the base rule refuses when the branch already holds a copy of the theme (it would be replaced unread; review)', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const copyKey = 'RULE-UI-THEME STUDIORECIPEORGANIZATION #20261221T101010.000 GMT';
  const pega = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1'], { copies: { [copyKey]: 'CustomConstellation_Branch_BP-1' } });
  await assert.rejects(saveThemeRule(pega.dx, rule, '{"base":{}}', 'n'), /already has a copy in CustomConstellation_Branch_BP-1/);
  assert.equal(pega.puts().length, 0);
  // A copy in another branch is not in the way.
  const other = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1'], { copies: { [copyKey]: 'CustomConstellation_Branch_BP-9' } });
  assert.equal((await saveThemeRule(other.dx, rule, '{"base":{}}', 'n')).ruleSet, 'CustomConstellation_Branch_BP-1');
});

test('the branch-copy check ignores letter case and refuses when the search may have left rules out (review)', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const copyKey = 'RULE-UI-THEME STUDIORECIPEORGANIZATION #20261221T101010.000 GMT';
  const pega = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1'], { copies: { [copyKey]: 'CUSTOMCONSTELLATION_BRANCH_bp-1' } });
  await assert.rejects(saveThemeRule(pega.dx, rule, '{"base":{}}', 'n'), /already has a copy/);
  const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`RULE-UI-THEME OTHER${i} #1`, 'X']));
  const full = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1'], { copies: many });
  await assert.rejects(saveThemeRule(full.dx, rule, '{"base":{}}', 'n'), /too many rules/);
  assert.equal(pega.puts().length + full.puts().length, 0);
});

test('the save goes where the person was shown or nowhere: branch development switched since the plan (review)', async () => {
  const rule = parseThemeRule(KEY, { pyResponseData: ruleJson() });
  const pega = pegaWithBranch(['CustomConstellation', 'CustomConstellation_Branch_BP-1']);
  const shown = await planPush(pega.dx, rule);
  assert.equal(shown.mode, 'branch');
  pega.state.on = false;
  await assert.rejects(saveThemeRule(pega.dx, rule, '{"base":{}}', 'n', false, '', shown), /would now save this into CustomConstellation, not CustomConstellation_Branch_BP-1 as shown/);
  assert.equal(pega.puts().length, 0);
  pega.state.on = true;
  assert.equal((await saveThemeRule(pega.dx, rule, '{"base":{}}', 'n', false, '', shown)).ruleSet, 'CustomConstellation_Branch_BP-1');
});
