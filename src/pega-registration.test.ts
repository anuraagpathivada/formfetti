import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRegistration, listedRules, registrationMessage } from './pega-registration.ts';

// The authoring tool's answers as seen live on 26.1.1 (2026-12-03), trimmed.
const found = (ownership: string) => `outcome: SUCCESS
tool: list-rules
appliedScope:
  application: active
  ownership: ${ownership}
returnedCount: 1
results[1]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:
  "QA Record layouts, 2",Studio_Forms_QARecordLayouts2,null,Rule-UI-Component,null,CustomConstellation,"01-01-01",RULE-UI-COMPONENT STUDIO_FORMS_QARECORDLAYOUTS2 #20261203T172929.820 GMT
[api: 1191 ms | processing: 0 ms]`;
const empty = `outcome: EMPTY
tool: list-rules
returnedCount: 0
emptyReason: NO_VISIBLE_RULES
[api: 440 ms | processing: 4 ms]`;

test("list-rules rows are read from Pega's answer, quoted commas included", () => {
  const [row] = listedRules(found('stack'));
  assert.deepEqual([row.label, row.ruleName, row.ruleSet, row.ruleSetVersion], ['QA Record layouts, 2', 'Studio_Forms_QARecordLayouts2', 'CustomConstellation', '01-01-01']);
  assert.deepEqual(listedRules(empty), []);
});

test('visible through the stack, published but not in the stack, missing, or not known', async () => {
  const key = 'Studio_Forms_QARecordLayouts2';
  const answers = (stack: string, all: string) => async (_name: string, args: Record<string, unknown>) => args.ownership === 'stack' ? stack : all;
  assert.deepEqual(await checkRegistration(answers(found('stack'), found('all')), key), { state: 'visible', ruleSet: 'CustomConstellation', ruleSetVersion: '01-01-01', copies: [{ insKey: 'RULE-UI-COMPONENT STUDIO_FORMS_QARECORDLAYOUTS2 #20261203T172929.820 GMT', ruleSet: 'CustomConstellation', ruleSetVersion: '01-01-01' }] });
  // A whole answer with only longer names says it is not there; a page that may go on does not.
  const longer = found('stack').replace('returnedCount: 1', 'returnedCount: 1\nhasMore: false');
  assert.equal((await checkRegistration(answers(longer, longer), 'Studio_Forms_QARecordLayouts')).state, 'missing');
  assert.equal((await checkRegistration(answers(found('stack'), empty), 'Studio_Forms_QARecordLayouts')).state, 'unknown');
  assert.equal((await checkRegistration(answers(empty, found('all')), key)).state, 'not-in-stack');
  assert.equal((await checkRegistration(answers(empty, empty), key)).state, 'missing');
  assert.equal((await checkRegistration(async () => { throw new Error('not signed in'); }, key)).state, 'unknown');
  const where = { rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01' };
  assert.equal(registrationMessage(key, { state: 'not-in-stack', ruleSet: 'CustomConstellation', ruleSetVersion: '01-01-01' }, where)!.problem, true);
  assert.match(registrationMessage(key, { state: 'not-in-stack' }, where)!.text, /Component Not Found/);
  assert.equal(registrationMessage(key, { state: 'unknown' }, where), null);
});

test('the caching note shows only for components that were already in Pega', async () => {
  const { existedBefore, republishNote } = await import('./pega-registration.ts');
  const answer = (stack: string, all = 'outcome: EMPTY\n') => async (_tool: string, args: Record<string, unknown>) => args.ownership === 'stack' ? stack : all;
  const listed = 'outcome: SUCCESS\nresults[1]{ruleName,ruleSet,ruleSetVersion}:\n  Studio_A,CustomConstellation,"01-01-01"\n';
  assert.equal(await existedBefore(answer(listed), 'Studio_A', false), true);
  assert.equal(await existedBefore(answer('outcome: EMPTY\n'), 'Studio_A', true), false, 'Pega says it is new: the local record does not matter');
  assert.equal(await existedBefore(answer('outcome: TIMEOUT\n'), 'Studio_A', true), true, 'Pega cannot say: this browser\'s record decides');
  assert.equal(await existedBefore(null, 'Studio_A', false), false);
  assert.equal(republishNote([]), null);
  assert.match(republishNote(['Studio_A'])!, /^Republished Studio_A: people who opened it before/);
  assert.match(republishNote(['Studio_A', 'Studio_B', 'Studio_C'])!, /^Republished Studio_A, Studio_B and Studio_C: people who opened them/);
});

test('F6: the "Component Not Found" check runs after Publish to Pega, Export as DX component and a flow publish alike', async () => {
  const { registrationLines } = await import('./pega-registration.ts');
  const { callProblem } = await import('./authoring-server.ts');
  const key = 'Studio_Forms_QARecordLayouts2';
  // Every question passes the authoring server's guard (read only: list-rules over Rule-UI-Component).
  const asked: Record<string, unknown>[] = [];
  const pega = (stack: string, all: string) => async (name: string, args: Record<string, unknown>) => {
    const problem = callProblem(name, args);
    if (problem) throw new Error(`refused by the authoring server: ${problem}`);
    asked.push(args);
    return args.ownership === 'stack' ? stack : all;
  };
  const where = { rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01' };
  const visible = await registrationLines(pega(found('stack'), found('all')), [key, key], where);
  assert.deepEqual(visible.problems, []);
  assert.match(visible.ok[0], /Checked in Pega: your application can use Studio_Forms_QARecordLayouts2/);
  assert.equal(visible.ok.length, 1, 'one line per component');
  assert.deepEqual(asked.map(args => [args.ruleType, args.ownership]), [['Rule-UI-Component', 'stack']]);
  const hidden = await registrationLines(pega(empty, found('all')), [key], where);
  assert.match(hidden.problems[0], /Component Not Found/);
  const unknown = await registrationLines(async () => { throw new Error('not signed in'); }, [key], where);
  assert.deepEqual(unknown, { ok: [], problems: [] }, 'nothing said when Pega cannot be asked');
  // Each publish path runs it after a publish (src/publish-target.ts checkPublished).
  const { readFileSync } = await import('node:fs');
  for (const file of ['./PublishTemplate.tsx', './DxExport.tsx', './FlowEditor.tsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /await checkPublished\((outcome\.published\.map\(entry => entry\.key\)|published|keys), settings\)/, file);
  }
});
