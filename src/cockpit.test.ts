import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COCKPIT_TS, CASE_COCKPIT_TSX } from './runtime/studio-cockpit-source.ts';
import { NO_TIME, progressText, propertyName, valueAt, peopleOf, caseTitle, durationText, foldedCount, headerFields, historyDays, historyEntry, humanise, parseFields, settingsProblems, stageTrack, statusOf, valueText } from './cockpit.ts';

// Shapes read live from Pega 26.1.1 on 2026-12-22 (RU-5002, Recipe Update): caseInfo with ?viewType=none and its
// D_pyWorkHistory rows (values shortened, operator names replaced).
const info = {
  ID: 'MYORG-DIYRECIPE-WORK RU-5002', businessID: 'RU-5002', caseTypeName: 'Recipe Update', status: 'Resolved-Rejected', stageID: 'ALT3',
  createTime: '2026-12-22T15:49:29.119Z', lastUpdateTime: '2026-12-22T15:52:27.897Z',
  stages: [
    { ID: 'PRIM0', name: 'Recipe Intake', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T15:49:29.141Z' },
    { ID: 'PRIM1', name: 'Recipe Editing', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T15:50:01.211Z' },
    { ID: 'PRIM2', name: 'Recipe Completion', type: 'Primary', visited_status: 'future' },
    { ID: 'ALT1', name: 'Update Rework', type: 'Alternate', visited_status: 'future' },
    { ID: 'ALT3', name: 'Approval Rejection', type: 'Alternate', visited_status: 'active', entryTime: '2026-12-22T15:52:27.882Z' },
  ],
  content: {
    classID: 'MyOrg-DIYRecipe-Work-RecipeUpdate', pxObjClass: 'MyOrg-DIYRecipe-Work-RecipeUpdate', pyLabel: 'Recipe Update', pyID: 'RU-5002',
    RecipeUpdateTitle: '',
    Recipe: { classID: 'MyOrg-DIYRecipe-Data-Recipe', RecipeName: 'Rustic Tuscan Bean Soup', pyGUID: '1fd639cf' },
    RecipeCollection: { classID: 'MyOrg-DIYRecipe-Data-RecipeCollection', pyGUID: '30ba20bb', RecipeCollectionName: 'Quick Weeknight Dinners' },
    pxCreateOperator: 'op', pyStatusWork: 'Resolved-Rejected', pyCaseLinks: [],
  },
};
const row = (time: string, key: string, memo = 'null') => ({ pxTimeCreated: time, pyPerformer: 'Demo User', pyMessageKey: key, pyMemo: memo });
const history = [
  row('2026-12-22T15:52:27.888Z', 'Unfinished assignments were cleaned up by the system after the completion of  Approval Rej'),
  row('2026-12-22T15:52:27.884Z', 'Status changed to Resolved-Rejected.'),
  row('2026-12-22T15:52:27.882Z', 'Case moved from Recipe Editing to Approval Rejection.'),
  row('2026-12-22T15:50:01.310Z', 'Assigned to DIYRecipe:RecipeContributor to "complete task" '),
  row('2026-12-22T15:50:01.211Z', 'Case moved from Recipe Intake to Recipe Editing via automatic stage transition.'),
  row('2026-12-22T15:50:01.161Z', 'Assignment to "complete task" completed by performing a "Describe Requested Changes".'),
  row('2026-12-22T15:49:42.488Z', 'Assigned to Demo User to "complete task" '),
  row('2026-12-22T15:49:29.127Z', 'Item created.'),
  row('2026-12-22T15:49:29.200Z', 'Note added by a custom activity'),
];

test('history: Pega\'s sentences reworded, routing and clean-up folded, unknown lines kept as written', () => {
  const entries = history.map(row => historyEntry(row));
  assert.deepEqual(entries.map(entry => [entry.kind, entry.text, entry.folded]), [
    ['system', 'Open tasks closed by Pega', true],
    ['status', 'Status: Rejected', false],
    ['stage', 'Moved to Approval Rejection', false],
    ['routing', 'Waiting on DIYRecipe:RecipeContributor', true],
    ['stage', 'Moved to Recipe Editing', false],
    ['done', 'Completed Describe Requested Changes', false],
    ['routing', 'Waiting on Demo User', true],
    ['created', 'Case created', false],
    ['other', 'Note added by a custom activity', false],
  ]);
  assert.equal(entries[2].original, 'Case moved from Recipe Editing to Approval Rejection.');
  assert.equal(historyEntry({ pyMessageKey: 'null', pyMemo: 'From memo' }).text, 'From memo');
  assert.equal(foldedCount(history), 3);
});

test('history: newest first, grouped by day; Show everything adds the folded rows', () => {
  const byHour = (iso: string) => iso.slice(0, 13);
  const short = historyDays(history, byHour);
  assert.deepEqual(short.map(day => [day.day, day.entries.length]), [['2026-12-22T15', 6]]);
  assert.equal(short[0].entries[0].text, 'Status: Rejected');
  assert.equal(historyDays(history, byHour, true)[0].entries.length, 9);
  const twoDays = historyDays([row('2026-12-21T10:00:00.000Z', 'Item created.'), row('2026-12-22T10:00:00.000Z', 'Status changed to Open.')], iso => iso.slice(0, 10));
  assert.deepEqual(twoDays.map(day => day.day), ['2026-12-22', '2026-12-21']);
});

test('stage track: primary stages plus the alternate the case is in; dates and durations only from entryTime', () => {
  const track = stageTrack(info);
  assert.deepEqual(track.map(stage => [stage.name, stage.state]), [['Recipe Intake', 'done'], ['Recipe Editing', 'done'], ['Recipe Completion', 'skipped'], ['Approval Rejection', 'done']]);
  assert.equal(track[0].took, Date.parse('2026-12-22T15:50:01.211Z') - Date.parse('2026-12-22T15:49:29.141Z'));
  assert.equal(track[1].took, Date.parse('2026-12-22T15:52:27.882Z') - Date.parse('2026-12-22T15:50:01.211Z'));
  assert.equal(track[2].took, undefined);
  assert.equal(track[2].entered, undefined);
  assert.equal(track[3].took, undefined, 'the last stage entered has no later stage to measure to');
  const open = stageTrack({ ...info, status: 'Open', stageID: 'PRIM1', stages: info.stages.slice(0, 3).map(stage => stage.ID === 'PRIM1' ? { ...stage, visited_status: 'active' } : stage) });
  assert.deepEqual(open.map(stage => stage.state), ['done', 'current', 'later']);
  assert.equal(open[1].took, undefined, 'the current stage is still running');
  // Even when Pega lists a later entry (a rework stage visited and left), the current stage is still running.
  const rework = stageTrack({ status: 'Open', stageID: 'PRIM1', stages: [
    { ID: 'PRIM0', name: 'A', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T10:00:00Z' },
    { ID: 'PRIM1', name: 'B', type: 'Primary', visited_status: 'active', entryTime: '2026-12-22T11:00:00Z' },
    { ID: 'ALT1', name: 'Rework', type: 'Alternate', visited_status: 'completed', entryTime: '2026-12-22T12:00:00Z' },
  ] });
  assert.equal(rework[1].state, 'current');
  assert.equal(rework[1].took, undefined);
});

test('status: tone and words from Pega\'s work status', () => {
  assert.deepEqual(statusOf('Resolved-Completed'), { tone: 'done', words: 'Completed', finished: true });
  assert.deepEqual(statusOf('Resolved-Rejected'), { tone: 'stopped', words: 'Rejected', finished: true });
  assert.deepEqual(statusOf('Resolved-Withdrawn'), { tone: 'stopped', words: 'Withdrawn', finished: true });
  assert.deepEqual(statusOf('Resolved-Unspecified'), { tone: 'done', words: 'Resolved', finished: true }, 'Motor Claims M-12004 (live): not a red "Unspecified"');
  assert.deepEqual(statusOf('Pending-Approval'), { tone: 'pending', words: 'Pending approval', finished: false });
  assert.deepEqual(statusOf('New'), { tone: 'new', words: 'New', finished: false });
  assert.deepEqual(statusOf('Open-Review'), { tone: 'open', words: 'Open-Review', finished: false });
});

test('title: the set property, else a summary …Title value, else the case ID', () => {
  assert.equal(caseTitle(info, undefined), 'RU-5002', 'RecipeUpdateTitle is empty');
  assert.equal(caseTitle(info, { title: '.Recipe' }), 'Rustic Tuscan Bean Soup');
  assert.equal(caseTitle({ ...info, content: { ...info.content, RecipeUpdateTitle: 'Less salt' } }, undefined), 'Less salt');
  assert.equal(caseTitle(info, { title: '.Missing' }), 'RU-5002');
});

test('header fields: configured lines, else Pega\'s summary without system properties', () => {
  assert.deepEqual(headerFields(info.content, undefined), [
    { label: 'Recipe', property: 'Recipe' }, { label: 'Recipe collection', property: 'RecipeCollection' },
  ], 'an empty summary property (RecipeUpdateTitle) takes no header slot');
  assert.deepEqual(headerFields({ pyramidCode: 'P-7', pyLabel: 'x' }, undefined).map(field => field.property), ['pyramidCode'], 'only px/py/pz + capital is Pega\'s');
  assert.deepEqual(headerFields(info.content, { title: '.RecipeUpdateTitle' }).map(field => field.property), ['Recipe', 'RecipeCollection'], 'the title is not repeated');
  assert.deepEqual(headerFields(info.content, { fields: 'Dish | .Recipe.RecipeName\n.RecipeCollection\nnot a property!' }), [
    { label: 'Dish', property: 'Recipe.RecipeName' }, { label: 'Recipe collection', property: 'RecipeCollection' },
  ]);
  assert.equal(parseFields('.A\n.B\n.C\n.D\n.E\n.F').length, 5);
  assert.deepEqual(parseFields('.A\nX | .A'), [{ label: 'A', property: 'A' }], 'a property once');
});

test('values: records by name, Yes/No, dates through the formatter, lists by count', () => {
  assert.equal(valueText(info.content.Recipe), 'Rustic Tuscan Bean Soup');
  assert.equal(valueText(info.content.RecipeCollection), 'Quick Weeknight Dinners');
  assert.equal(valueText({ pyLabel: 'Label wins', Name: 'x' }), 'Label wins');
  assert.equal(valueText(true), 'Yes');
  assert.equal(valueText('false'), 'No');
  assert.equal(valueText('2026-12-22T15:49:29.119Z', iso => `when ${iso}`), 'when 2026-12-22T15:49:29.119Z');
  assert.equal(valueText([]), '');
  assert.equal(valueText(['a', 'b']), 'a, b');
  assert.equal(valueText([{ Name: 'a' }, { Name: 'b' }, { Name: 'c' }, { Name: 'd' }]), '4 items');
  assert.equal(valueText(null), '');
  assert.equal(valueText({ pyGUID: 'only-an-id' }), '');
});

test('settings problems and labels', () => {
  assert.deepEqual(settingsProblems({ title: 'Claim title', fields: '.A\nB | C D' }), [
    'Title: "Claim title" is not a property name (e.g. .ClaimTitle).',
    'Header fields: "B | C D" is not "Label | .Property" or ".Property".',
  ]);
  assert.deepEqual(settingsProblems({ title: '.ClaimTitle', fields: '' }), []);
  assert.equal(humanise('RecipeCollection'), 'Recipe collection');
  assert.equal(humanise('.Recipe.RecipeName'), 'Recipe name');
  assert.equal(humanise('VIN'), 'VIN');
  assert.equal(humanise('ClaimID'), 'Claim ID');
  assert.equal(durationText(30_000), 'under a minute');
  assert.equal(durationText(146_671), '2 min');
  assert.equal(durationText(3 * 3600_000 + 5 * 60_000), '3 h 5 min');
  assert.equal(durationText(3 * 86_400_000), '3 days');
});

test('the exported app ships the same cockpit files (npm run sync:runtime)', () => {
  assert.equal(COCKPIT_TS, readFileSync(new URL('./cockpit.ts', import.meta.url), 'utf8'));
  assert.equal(CASE_COCKPIT_TSX, readFileSync(new URL('./CaseCockpit.tsx', import.meta.url), 'utf8'));
});

test('flow export: the built-in case page is the cockpit, the classic page when chosen, the designed page when picked', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep, parseFlow } = await import('./flow.ts');
  const screen = designFromFields('Create', [{ property: 'Amount', label: 'Amount', kind: 'input', required: false, options: [] }]);
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });

  const cockpit = exportFlowApp({ ...flow, casePage: { layout: 'cockpit', title: '.ClaimTitle', fields: 'Policy | .PolicyNumber' } }, { s: screen });
  assert.equal(cockpit['src/CaseCockpit.tsx'], CASE_COCKPIT_TSX);
  assert.equal(cockpit['src/cockpit.ts'], COCKPIT_TS);
  assert.match(cockpit['src/FlowApp.tsx'], /import CaseCockpit from '\.\/CaseCockpit';/);
  assert.match(cockpit['src/FlowApp.tsx'], /const COCKPIT = \{"title":"\.ClaimTitle","fields":"Policy \| \.PolicyNumber"\};/);
  assert.match(cockpit['src/FlowApp.tsx'], /<CaseCockpit info=\{data\.info\}/);
  assert.doesNotMatch(cockpit['src/FlowApp.tsx'], /<h2 className="studio-app-section">Waiting<\/h2>/);
  assert.match(cockpit['src/index.css'], /\.ck-track \{/);
  assert.match(cockpit['src/index.css'], /body \.ck \.ck-section-head h2 \{ font-size: 15px !important;/, 'a shell look that sizes every h2 with !important (live M-12004) does not blow up the cockpit headings');
  assert.equal(exportFlowApp(flow, { s: screen })['src/CaseCockpit.tsx'], CASE_COCKPIT_TSX, 'a new flow starts with the cockpit');
  const { casePage: _, ...older } = flow;
  assert.equal(exportFlowApp(older, { s: screen })['src/CaseCockpit.tsx'], undefined, 'a flow saved before the cockpit keeps the classic page');
  assert.match(exportFlowApp(older, { s: screen })['src/FlowApp.tsx'], /<h2 className="studio-app-section">Waiting<\/h2>/);

  const classic = exportFlowApp({ ...flow, casePage: { layout: 'classic' } }, { s: screen });
  assert.equal(classic['src/CaseCockpit.tsx'], undefined);
  assert.doesNotMatch(classic['src/FlowApp.tsx'], /CaseCockpit/);
  assert.match(classic['src/FlowApp.tsx'], /<h2 className="studio-app-section">Waiting<\/h2>/);
  assert.doesNotMatch(classic['src/index.css'], /\.ck-track \{/);

  const designed = exportFlowApp({ ...flow, pages: { casePage: 'c' } }, { s: screen, c: designFromFields('Case page', []) });
  assert.equal(designed['src/CaseCockpit.tsx'], undefined, 'a designed case page replaces the built-in one');

  // Stored settings survive a round trip; anything else is dropped.
  const parsed = parseFlow(JSON.parse(JSON.stringify({ ...flow, casePage: { layout: 'classic', title: '.T', fields: '.A', extra: 1 } })));
  assert.deepEqual(parsed.casePage, { layout: 'classic', title: '.T', fields: '.A' });
  assert.deepEqual(parseFlow(JSON.parse(JSON.stringify({ ...flow, casePage: { layout: 'fancy', title: 5 } }))).casePage, {});
});

test('people: names from Pega\'s history (operator IDs may be email addresses)', () => {
  assert.deepEqual(peopleOf([
    { pxTimeCreated: '2026-12-20T06:23:00Z', pyPerformer: 'Sam Lee', pyMessageKey: 'Status changed to Resolved-Unspecified.' },
    { pxTimeCreated: '2026-12-20T06:15:00Z', pyPerformer: 'Alex Morgan', pyMessageKey: 'Item created.' },
    { pxTimeCreated: 'not a time', pyPerformer: 'Nobody', pyMessageKey: 'x' },
  ]), { opened: 'Alex Morgan', closed: { who: 'Sam Lee', time: '2026-12-20T06:23:00Z' } });
  assert.deepEqual(peopleOf([]), { opened: '' });
  // Activity after the case was resolved does not move "Closed … by …"; without a created row no opener is named.
  assert.deepEqual(peopleOf([
    { pxTimeCreated: '2026-12-20T06:23:00Z', pyPerformer: 'Sam Lee', pyMessageKey: 'Status changed to Resolved-Completed.' },
    { pxTimeCreated: '2027-01-03T09:00:00Z', pyPerformer: 'Kim Park', pyMessageKey: 'Attachment added' },
    { pxTimeCreated: '2026-12-19T09:00:00Z', pyPerformer: 'Oldest Row', pyMessageKey: 'Assigned to X to "complete task" ' },
  ]), { opened: '', closed: { who: 'Sam Lee', time: '2026-12-20T06:23:00Z' } });
  assert.equal(peopleOf([{ pxTimeCreated: '2026-12-20T06:23:00Z', pyPerformer: 'A', pyMessageKey: 'Status changed to Open.' }]).closed, undefined);
});

test('review round 1: stage moves read against the case\'s stage names; Pega\'s clean-up sentence anchored', () => {
  const row = (key: string) => ({ pxTimeCreated: '2026-12-22T10:00:00Z', pyPerformer: 'A', pyMessageKey: key });
  assert.equal(historyEntry(row('Case moved from Intake to Return to Sender.'), ['Intake', 'Return to Sender']).text, 'Moved to Return to Sender');
  assert.equal(historyEntry(row('Case moved from Intake to Return to Sender.')).kind, 'other', 'two " to " and no stage names: shown as written');
  assert.equal(historyEntry(row('Case moved from Intake to Return to Sender.')).text, 'Case moved from Intake to Return to Sender.');
  assert.equal(historyEntry(row('Case moved from A to B via automatic stage transition.')).text, 'Moved to B');
  assert.equal(historyEntry(row('Case moved from A to Unknown.'), ['A', 'B']).kind, 'other');
  const memo = historyEntry(row('Customer said the garage cleaned up by the system they use'));
  assert.equal(memo.kind, 'other');
  assert.equal(memo.folded, false);
});

test('review round 1: a case that ends in an alternate stage takes its final status\'s tone; re-entered stages have no duration', () => {
  const stages = [
    { ID: 'PRIM0', name: 'Report', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T10:00:00Z' },
    { ID: 'ALT1', name: 'Claim Closure', type: 'Alternate', visited_status: 'completed', entryTime: '2026-12-22T11:00:00Z' },
  ];
  assert.equal(stageTrack({ status: 'Resolved-Completed', stageID: 'ALT1', stages }).at(-1)?.ended, 'done');
  assert.equal(stageTrack({ status: 'Resolved-Rejected', stageID: 'ALT1', stages }).at(-1)?.ended, 'stopped');
  assert.equal(stageTrack({ status: 'Resolved-Rejected', stageID: 'ALT1', stages })[0].ended, undefined);
  const loop = [
    { ID: 'PRIM0', name: 'A', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T09:00:00Z' },
    { ID: 'PRIM1', name: 'B', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-22T12:00:00Z' },
    { ID: 'PRIM2', name: 'C', type: 'Primary', visited_status: 'active', entryTime: '2026-12-22T13:00:00Z' },
  ];
  const moves = ['Case moved from A to B.', 'Case moved from B to Rework.', 'Case moved from Rework to B.', 'Case moved from B to C.']
    .map((key, index) => ({ pxTimeCreated: `2026-12-22T1${index}:00:00Z`, pyPerformer: 'A', pyMessageKey: key }));
  const track = stageTrack({ status: 'Open', stageID: 'PRIM2', stages: loop }, moves);
  assert.equal(track[1].took, undefined, 'B was entered twice: its one entryTime cannot say how long');
  assert.equal(track[0].took, 3 * 3600_000, 'A was entered once');
});

test('review round 1: no prototype reads, no arbitrary record text, rows without a time last', () => {
  assert.equal(propertyName('.constructor.name'), '');
  assert.equal(propertyName('__proto__'), '');
  assert.deepEqual(parseFields('X | .constructor.name\n.Real'), [{ label: 'Real', property: 'Real' }]);
  assert.equal(valueAt({ a: {} }, 'a.toString'), undefined);
  assert.equal(valueAt({ a: { b: 'x' } }, 'a.b'), 'x');
  assert.equal(valueText({ Street: '1 High St', pyGUID: 'g' }), '', 'not an arbitrary text of the record');
  assert.equal(valueText({ CityName: 'Leeds', Street: '1 High St' }), 'Leeds');
  const days = historyDays([
    { pxTimeCreated: 'garbled', pyPerformer: 'A', pyMessageKey: 'Status changed to Open.' },
    { pxTimeCreated: '2026-12-22T10:00:00Z', pyPerformer: 'A', pyMessageKey: 'Item created.' },
  ], iso => iso.slice(0, 10));
  assert.deepEqual(days.map(day => day.day), ['2026-12-22', NO_TIME]);
});

test('review round 1: the exported case page reads and writes one case key, and reloads after a failed upload', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep } = await import('./flow.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const files = exportFlowApp(flow, { s: designFromFields('Create', []) });
  assert.equal(flow.casePage?.layout, 'cockpit');
  const app = files['src/FlowApp.tsx'];
  const page = app.slice(app.indexOf('function CasePage('), app.indexOf("/** The case's own values"));
  assert.match(page, /const key = String\(info\.ID \?\? id\);/);
  assert.doesNotMatch(page, /data\.info\.ID/, 'every write uses the key the page read');
  assert.match(page, /cases\/' \+ encodeURIComponent\(data\.key\) \+ '\/attachments'/);
  assert.match(page, /context: data\.key/);
  assert.match(page, /\} finally \{ loaded\.reload\(\); \}/);
  assert.match(files['README.md'], /the Case cockpit: title, status/);
});

test('progress line: stage k of n while open; done, skipped and the time from start to finish once finished', () => {
  const when = (iso: string) => iso.slice(0, 10);
  const stages = [
    { ID: 'PRIM0', name: 'A', type: 'Primary', visited_status: 'completed', entryTime: '2026-12-20T06:15:00Z' },
    { ID: 'PRIM1', name: 'B', type: 'Primary', visited_status: 'active', entryTime: '2026-12-21T06:15:00Z' },
    { ID: 'PRIM2', name: 'C', type: 'Primary' },
  ];
  const open = { status: 'Open', stageID: 'PRIM1', stages, createTime: '2026-12-20T06:15:00Z' };
  assert.equal(progressText(open, stageTrack(open), undefined, when), 'Stage 2 of 3 · since 2026-12-21');
  const done = { ...open, status: 'Resolved-Completed', stageID: 'PRIM1', lastUpdateTime: '2026-12-23T06:15:00Z' };
  assert.equal(progressText(done, stageTrack(done), '2026-12-22T06:15:00Z', when), '2 of 3 stages done (1 skipped) · 2 days from start to finish');
  assert.equal(progressText(done, stageTrack(done), undefined, when), '2 of 3 stages done (1 skipped) · 3 days from start to finish');
  assert.equal(progressText({ status: 'Open', stages: [] }, [], undefined, when), '');
});

test('app shell looks: new flows Daylight, saved flows Classic (unchanged app), designed shells keep their own', async () => {
  const { exportFlowApp } = await import('./flow-export.ts');
  const { createFlow, designFromFields, updateStep, parseFlow } = await import('./flow.ts');
  const { SHELLS, SHELL_CSS, shellLookOf } = await import('./shells.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  assert.equal(flow.shellLook, 'daylight');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const designs = { s: designFromFields('Create', []) };
  const fresh = exportFlowApp(flow, designs);
  assert.match(fresh['src/FlowApp.tsx'], /const SHELL_LOOK = "daylight";/);
  assert.match(fresh['src/FlowApp.tsx'], /className="studio-app-nav ff-rail"/);
  assert.match(fresh['src/FlowApp.tsx'], /data_views\/D_OperatorID/);
  assert.match(fresh['src/FlowApp.tsx'], /includeTotalCount: true/);
  assert.match(fresh['src/FlowApp.tsx'], /className="ff-crumbs"/);
  assert.ok(fresh['src/index.css'].includes(':root[data-shell="daylight"]'));
  const { shellLook: _, ...older } = flow;
  const saved = exportFlowApp(older, designs);
  assert.doesNotMatch(saved['src/FlowApp.tsx'], /SHELL_LOOK|ff-rail|ff-crumbs|setWorkCount|const me = who\.name/, 'a saved flow keeps the classic menu');
  assert.ok(!saved['src/index.css'].replace(/:not\(\[data-shell="hue"\]\)/g, '').includes('data-shell'), 'no shell look (the person-settings CSS only steps aside for One colour)');
  const dusk = exportFlowApp({ ...flow, shellLook: 'dusk' }, designs)['src/FlowApp.tsx'];
  assert.match(dusk, /classList\.add\('dark'\)/);
  const designed = exportFlowApp({ ...flow, pages: { shell: 's' } }, designs)['src/FlowApp.tsx'];
  assert.doesNotMatch(designed, /SHELL_LOOK/, 'a designed App shell brings its own look');
  assert.equal(parseFlow({ ...flow, shellLook: 'neon' }).shellLook, undefined);
  assert.equal(parseFlow({ ...flow, shellLook: 'bloom' }).shellLook, 'bloom');
  assert.equal(shellLookOf('nope'), 'classic');
  for (const shell of SHELLS.filter(item => item.id !== 'classic')) assert.ok(SHELL_CSS.includes(`:root[data-shell="${shell.id}"]`), shell.id);
  assert.match(fresh['src/FlowApp.tsx'], /'studio-app-main studio-app-page-' \+ page\.name/);
  assert.match(fresh['src/index.css'], /\.studio-app\[class\*="shell-"\] \.studio-app-main\.studio-app-page-case \{ max-width: 1600px; \}/, 'lists and the case page grow on a big screen');
  assert.match(fresh['src/index.css'], /studio-app-page-queues, [^{]*\{ max-width: 1600px; \}/, 'Work queues starts on the same line as the other pages');
  assert.doesNotMatch(fresh['src/index.css'], /\.ff-cap \{[^}]*uppercase/, 'menu captions are sentence case');
  assert.doesNotMatch(saved['src/index.css'], /max-width: 1600px/, 'a Classic app keeps its 1100 px pages');
  assert.match(fresh['src/FlowApp.tsx'], /^document\.documentElement\.dataset\.shell = SHELL_LOOK;$/m, 'the look is set before the first paint');
  assert.match(dusk, /^document\.documentElement\.classList\.add\('dark'\);$/m);
  assert.match(fresh['src/FlowApp.tsx'], /let live = true;[\s\S]*\.then\(result => \{ if \(live\) setWorkCount\(typeof[\s\S]*\.catch\(\(\) => \{ if \(live\) setWorkCount\(null\)/);
  assert.match(fresh['src/FlowApp.tsx'], /\{page\.caseID && <><button onClick=\{\(\) => open\(\{ name: 'case', id: page\.caseID \}\)\}>/, 'a task\'s crumb goes back to its case, and is left out without one');
  assert.match(fresh['src/FlowApp.tsx'], /aria-current="page"/);
  assert.match(SHELL_CSS, /:root\[data-shell="dusk"\] \{ color-scheme: dark; --destructive: #f87171; --success: #4ade80; --warning: #fbbf24;/);
  assert.doesNotMatch(SHELL_CSS, /data-shell="dusk"\] \.ck-banner/, 'a stopped case keeps its red banner in Dusk');
  const { cockpitChosen } = await import('./flow.ts');
  assert.equal(cockpitChosen({ casePage: { title: '.ClaimName' } }), true, 'set up between releases without a layout');
  assert.equal(cockpitChosen({ casePage: { layout: 'classic', title: '.ClaimName' } }), false);
  assert.equal(cockpitChosen({}), false);
});

test('part styles: Classic is the part as before; other styles redraw display parts; Pega keeps Classic', async () => {
  const { richMarkup, PART_LOOKS, lookOf, withoutLook, optionSchema } = await import('./rich.ts');
  const { createNode, parseDesign } = await import('./studio.ts');
  for (const [kind, looks] of Object.entries(PART_LOOKS)) {
    const node = createNode(kind as never);
    assert.equal(node.options.look, 'Classic', kind);
    assert.ok(optionSchema[kind]!.some(def => def.key === 'look' && def.label === 'Style'), kind);
    const classic = richMarkup(node);
    assert.equal(richMarkup({ ...node, options: { ...node.options, look: 'Classic' } }), classic);
    for (const look of looks!.slice(1)) {
      const styled = { ...node, options: { ...node.options, look } };
      assert.notEqual(richMarkup(styled), classic, `${kind} ${look} draws differently`);
      assert.equal(richMarkup(withoutLook(styled)), classic, `${kind} ${look}: Pega gets Classic`);
    }
  }
  assert.equal(lookOf({ kind: 'stepper', options: { look: 'Hearts' } }), '', 'a style of another part is ignored');
  assert.equal(lookOf({ kind: 'rating', options: { look: 'Hearts' } }), '', 'fields have no styles (they must stay working controls)');
  const bar = richMarkup({ ...createNode('stepper'), value: 2, detail: 'A\nB\nC', options: { ...createNode('stepper').options, look: 'Progress bar' } });
  assert.match(bar, /role="progressbar"[^>]*aria-valuenow="2"[^>]*aria-valuetext="Step 2 of 3: B"/);
  const { createDesign } = await import('./studio.ts');
  const bad = createDesign('blank');
  bad.root.children = [{ ...createNode('stepper'), options: { ...createNode('stepper').options, look: 'Neon' } }];
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify(bad))), /Style/);
});

test('part styles: the exported app draws a styled part with the studio markup in every library; Pega gets Classic', async () => {
  const { exportReactApp } = await import('./react-export.ts');
  const { createNode, createDesign } = await import('./studio.ts');
  const { runComponents, classicDesign } = await import('./studio-export.ts');
  const design = createDesign('blank');
  const step = { ...createNode('stepper'), detail: 'A\nB\nC', value: 2 };
  design.root.children = [{ ...step, options: { ...step.options, look: 'Dots' } }];
  for (const library of ['antd', 'mantine', 'carbon']) {
    const app = Object.values(exportReactApp({ ...design, library } as never)).join('\n');
    assert.match(app, /Step 2 of 3/, library);
  }
  const pega = JSON.stringify(runComponents(design, true));
  assert.doesNotMatch(pega, /Step 2 of 3/, 'the runner (Pega) draws Classic');
  assert.equal(classicDesign(design).root.children[0].options.look, 'Classic', 'every Pega export starts from the Classic design');
  assert.equal(design.root.children[0].options.look, 'Dots', 'the studio design keeps its style');
});

test('part styles: alert, badge, avatar and timeline take a style in the exported app (library-native in Classic)', async () => {
  const { exportReactApp } = await import('./react-export.ts');
  const { createNode, createDesign } = await import('./studio.ts');
  const { classicDesign } = await import('./studio-export.ts');
  const styled = (kind: string, look: string, extra: Record<string, unknown> = {}) => { const node = createNode(kind as never); return { ...node, ...extra, options: { ...node.options, look } }; };
  const design = createDesign('blank');
  design.root.children = [
    styled('alert', 'Soft', { text: 'Payment held', detail: 'Waiting on the bank', tone: 'red' }),
    styled('badge', 'Dot', { text: 'Approved', tone: 'green' }),
    styled('avatar', 'Ring', { text: 'Ada Lovelace', detail: 'Adjuster' }),
    styled('timeline', 'Compact', { text: 'History', detail: 'Claim made | 2 Dec\nPaid | 9 Dec' }),
  ] as never;
  for (const library of ['shadcn', 'antd', 'mui']) {
    const app = Object.values(exportReactApp({ ...design, library } as never)).join('\n');
    assert.match(app, /role="alert" className="flex items-start gap-3 rounded-xl px-4 py-3 text-foreground bg-destructive\/10"><span className="mt-0\.5 shrink-0 text-destructive"/, library);
    assert.match(app, /<p className="text-sm">Waiting on the bank<\/p>/, library + ': the detail in the page text colour (4.5:1 on the tint)');
    assert.match(app, /<span className="size-2 rounded-full bg-success" aria-hidden="true"><\/span>Approved/, library);
    assert.match(app, /ring-2 ring-primary ring-offset-2 ring-offset-background" aria-hidden="true">AL<\/span>/, library);
    assert.match(app, /<ol className="m-0 list-none p-0" aria-label="History">[^]*2 Dec<\/span><span>Claim made/, library);
  }
  for (const node of classicDesign(design).root.children) assert.equal(node.options.look, 'Classic', `${node.kind}: Pega draws Classic`);
});

test('part styles: a list or timeline bound to a data page keeps its style with live rows in the exported app only', async () => {
  const { dataSpec, BOUND_LOOKS } = await import('./data-source.ts');
  const { PART_LOOKS } = await import('./rich.ts');
  const { createNode, createDesign } = await import('./studio.ts');
  const { classicDesign } = await import('./studio-export.ts');
  for (const [kind, looks] of Object.entries(BOUND_LOOKS)) for (const look of looks) assert.ok(PART_LOOKS[kind]?.includes(look), `${kind} ${look} is a style of the part`);
  for (const kind of ['list', 'timeline'] as const) {
    const node = { ...createNode(kind), source: { dataPage: 'D_ClaimHistory', fields: ['.Title', '.When'], labels: [], limit: 10, aggregate: 'count' }, options: { ...createNode(kind).options, look: 'Cards' } };
    assert.equal(dataSpec(node as never).look, 'Cards', kind);
    const design = createDesign('blank'); design.root.children = [node as never];
    assert.equal(dataSpec(classicDesign(design).root.children[0] as never).look, undefined, `${kind}: Pega's runner draws Classic`);
    assert.equal(dataSpec({ ...node, options: { ...node.options, look: 'Neon' } } as never).look, undefined, 'only known styles');
  }
  const { readFileSync } = await import('node:fs');
  const data = readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8');
  assert.match(data, /<ol className=\{`sd-timeline\$\{spec\.look \? ` sd-look-\$\{spec\.look\.toLowerCase\(\)\}` : ''\}`\}>/);
  assert.match(data, /\.sd-timeline\.sd-look-cards li\{/);
  assert.match(data, /\.sd-list\.sd-look-compact \.sd-avatar\{display:none\}/);
});

test('part styles: Checks say a style shows outside Pega only', async () => {
  const { checkDesign } = await import('./guidelines.ts');
  const { createNode, createDesign } = await import('./studio.ts');
  const design = createDesign('blank');
  const stat = createNode('stat');
  design.root.children = [stat, { ...createNode('stat'), options: { ...stat.options, look: 'Big number' } }];
  const found = checkDesign(design).filter(item => item.rule === 'part-style-app-only');
  assert.equal(found.length, 1);
  assert.match(found[0].message, /Big number style[\s\S]*drawn Classic/);
});

test('App pages: the App shell row offers menus only; Home and Case page offer page designs only', async () => {
  const { appPageKinds } = await import('./publish-kinds.ts');
  const { createNode, createDesign } = await import('./studio.ts');
  const { createFlow } = await import('./flow.ts');
  const menu = createDesign('blank'); menu.root.children = [createNode('appnav')];
  const form = createDesign('blank'); form.root.children = [createNode('input'), createNode('textarea')];
  const page = createDesign('blank'); page.usedFor = 'page'; page.root.children = [createNode('heading')];
  const linked = createDesign('blank'); linked.root.children = [createNode('input')];
  const flow = { ...createFlow('Claims'), pages: { home: 'linked' } };
  const kinds = appPageKinds([{ id: 'menu', design: menu }, { id: 'form', design: form }, { id: 'page', design: page }, { id: 'linked', design: linked }], [flow]);
  assert.equal(kinds.get('menu'), 'shell');
  assert.equal(kinds.get('page'), 'page');
  assert.equal(kinds.get('linked'), 'page', 'a design already an app page of a flow');
  assert.equal(kinds.has('form'), false, 'a step screen is offered for neither');
});

test('history: an approval reads as its outcome; a reassignment names no operator ID (Motor Claims, live 2026-12-23)', () => {
  const row = (key: string) => ({ pxTimeCreated: '2026-12-23T02:42:00Z', pyPerformer: 'A', pyMessageKey: key });
  const approval = historyEntry(row('Assignment to "Please approve or reject this Motor Claim" completed by performing a "Approval" with the outcome: "Approved".'));
  assert.deepEqual([approval.kind, approval.text], ['done', 'Approval: Approved']);
  assert.equal(historyEntry(row('Assignment to "Review details" completed by performing a "Submit".')).text, 'Completed Submit');
  const moved = historyEntry(row('This assignment has been reassigned to Operator ops@example.com, as ops@example.com is unavailable.'));
  assert.deepEqual([moved.kind, moved.folded], ['routing', true]);
  assert.doesNotMatch(moved.text, /@|Operator/);
});

test('case page: one compact progress line; "Waiting on" only when it says more than Continue', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const path = await import('node:path');
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const root = path.resolve(import.meta.dirname, '..');
  const built = await esbuild.build({ entryPoints: [path.join(root, 'src/CaseCockpit.tsx')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react-dom'] });
  esbuild.stop();
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', built.outputFiles![0].text)(module, module.exports, require);
  const { renderToStaticMarkup } = require('react-dom/server') as typeof import('react-dom/server');
  const { createElement } = require('react') as typeof import('react');
  const stages = [{ ID: 'PRIM1', name: 'Claim Report', visited_status: 'active', type: 'Primary' }, { ID: 'PRIM2', name: 'Claim Assessment', visited_status: 'future', type: 'Primary' }];
  const draw = (assignments: unknown[], me?: string) => renderToStaticMarkup(createElement(module.exports.default, { me, info: { ID: 'X M-1', businessID: 'M-1', caseTypeName: 'Motor Claim', status: 'New', stages, stageID: 'PRIM1', assignments, content: {} }, history: [], pulse: [], attachments: [], when: (iso: string) => iso, onOpen: () => {} }));
  const one = draw([{ ID: 'A1', name: 'Driver', canPerform: true }]);
  assert.match(one, /Continue: Driver/);
  assert.doesNotMatch(one, /Waiting on/, 'one task of mine: Continue says it already');
  assert.doesNotMatch(one, /Not yet/, 'later stages are not spelled out');
  assert.match(one, /You are here/);
  assert.match(draw([{ ID: 'A1', name: 'Driver', canPerform: true }, { ID: 'A2', name: 'Approve', canPerform: false, assigneeInfo: { name: 'Claims team', type: 'workbasket' } }]), /Waiting on[\s\S]*Claims team \(work queue\)/, 'someone else holds a task: said');
  assert.match(draw([{ ID: 'A2', name: 'Approve', canPerform: false, assigneeInfo: { name: 'Sam' } }]), /Waiting on[\s\S]*with Sam/);
  // Someone else's task this person may still open (a manager, live M-17007): no Continue, it says who has it, Open stays.
  const adjusters = draw([{ ID: 'A3', name: 'Confirm Settlement Payee', canPerform: 'true', assigneeInfo: { ID: 'Adjuster1', name: 'Ada Adjuster', type: 'worklist' } }], 'MCManager');
  assert.doesNotMatch(adjusters, /Continue:/);
  assert.match(adjusters, /Waiting on[\s\S]*Confirm Settlement Payee<\/b> with Ada Adjuster[\s\S]*>Open</);
  assert.match(draw([{ ID: 'A3', name: 'Confirm Settlement Payee', canPerform: 'true', assigneeInfo: { ID: 'mcmanager', name: 'Claims Manager', type: 'worklist' } }], 'MCManager'), /Continue: Confirm Settlement Payee/, 'my own (any case of the ID)');
  assert.doesNotMatch(draw([{ ID: 'A4', name: 'Triage', canPerform: 'true', assigneeInfo: { ID: 'MCManager', name: 'Claims queue', type: 'workbasket' } }], 'MCManager'), /Continue:/, 'a queue named like me is still a queue');
  assert.match(draw([{ ID: 'A3', name: 'Pay', canPerform: 'true', assigneeInfo: { ID: 'Adjuster1', type: 'worklist' } }]), /Continue: Pay/, 'no operator known (studio preview): as before');
});
