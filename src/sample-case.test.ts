import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDesign, summarize } from './guidelines.ts';
import { builtInKits } from './design-kits.ts';
import { batchPlan, layoutPatterns, redesignScreen, screenOverview } from './case-redesign.ts';
import { flowSummary, journeyStatus } from './case-journey.ts';
import { addRedesign, flowSteps, parseFlow } from './flow.ts';
import { buildSample, sampleDue, SAMPLE_KIT, SAMPLE_NAME, SAMPLE_STEPS } from './sample-case.ts';
import { flatten, parseDesign } from './studio.ts';
import { guardHold } from './redesign-guard.ts';
import { publishBlock } from './component-library.ts';
import { setupInPega } from './pega-setup.ts';
import { loadStoredDesign, saveDesign, writeSyncedDesign } from './store.ts';
import type { Design } from './studio.ts';
import { resolveTheme } from './themes.ts';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); }, key: (at: number) => [...memory.keys()][at] ?? null, get length() { return memory.size; } } });

function sample() {
  const designs = new Map<string, Design>();
  const flow = buildSample(SAMPLE_NAME, design => { const id = `s${designs.size + 1}`; designs.set(id, design); return id; });
  return { flow, designs };
}

test('the sample has every step with its own screen, in stage order, and survives being saved and read', () => {
  const { flow, designs } = sample();
  assert.deepEqual(flow.stages.map(stage => stage.name), ['Report', 'Assess', 'Decide', 'Settle']);
  assert.deepEqual(flowSteps(flow).map(({ step }) => step.name), SAMPLE_STEPS.map(step => step.name));
  assert.equal(designs.size, SAMPLE_STEPS.length);
  assert.equal(new Set(SAMPLE_STEPS.flatMap(step => step.fields.map(field => field.property))).size, SAMPLE_STEPS.flatMap(step => step.fields).length, 'no property twice');
  assert.equal(parseFlow(JSON.parse(JSON.stringify(flow))).sample, true);
  assert.equal(parseFlow({ ...JSON.parse(JSON.stringify(flow)), sample: 'yes' }).sample, undefined);
});

test('the sample screens pass the checks, as recorded and in every layout', () => {
  const { designs } = sample();
  const kits = [builtInKits[0], builtInKits.find(kit => kit.id === SAMPLE_KIT)!];
  for (const design of designs.values()) for (const shown of [design, ...kits.flatMap(kit => layoutPatterns.map(pattern => redesignScreen(design, { pattern: pattern.id, look: { kit, inPega: 'theme' } })))]) {
    const issues = checkDesign(shown, { colors: resolveTheme(shown.theme), usedFor: 'step' });
    assert.equal(summarize(issues).error + summarize(issues).warning, 0, `${design.name}: ${issues.map(issue => issue.message).join(' | ')}`);
  }
});

test('nothing of the sample can go into Pega: the screen itself is marked, not only its case type', async () => {
  memory.clear();
  const { flow, designs } = sample();
  const step = flowSteps(flow)[0].step;
  const recorded = designs.get(step.designId)!;
  const redesign = redesignScreen(recorded, { pattern: 'two-columns', look: { kit: builtInKits[0], inPega: 'theme' } });
  designs.set('r1', redesign);
  const redesigned = addRedesign(flow, step.id, 'r1');
  // No case type is saved here at all: deleting it, or its step, frees nothing.
  for (const design of [...designs.values(), structuredClone(recorded), parseDesign(JSON.parse(JSON.stringify(recorded)))] as Design[]) {
    assert.match(guardHold(design), /sample case type/);
    assert.match(publishBlock(design), /sample case type/);
    assert.match(publishBlock(design, { inRedesignRun: true }), /sample case type/);
  }
  assert.equal(publishBlock({ ...recorded, sample: undefined }), '');
  let calls = 0;
  await assert.rejects(setupInPega(async () => { calls++; return ''; }, { design: recorded, guard: 'preview', dryRun: true } as never), /sample case type/);
  assert.equal(calls, 0, 'Pega is not asked anything');
  // A save or a pull from the space without the mark keeps it.
  saveDesign('s1', recorded);
  const { sample: _mark, ...unmarked } = recorded;
  saveDesign('s1', unmarked as Design);
  assert.equal(loadStoredDesign('s1').sample, true);
  assert.equal(writeSyncedDesign('s1', JSON.stringify(unmarked), 'x', 1, 1), true);
  assert.equal(loadStoredDesign('s1').sample, true);
  const load = (id: string) => designs.get(id) ?? null;
  const plans = batchPlan(redesigned, screenOverview(redesigned, load, () => ({ error: 0, warning: 0 }) as never), load, 'theme');
  assert.ok(plans.length && plans.every(plan => plan.blockers.some(line => /not in Pega/.test(line))));
  memory.clear();
});

test('status lines say it is a sample', () => {
  const { flow } = sample();
  const status = journeyStatus({ flow, connection: { state: 'none' } });
  assert.equal(status.record.text, '6 sample screens · 4 stages');
  assert.equal(status.publish.text, 'Needs a case type of your own');
  assert.equal(flowSummary(flow, status), 'To try without Pega · 6 screens · 0 redesigned');
});

test('it opens by itself only on a first visit with nothing made or connected', () => {
  const fresh = { firstVisit: true, designs: 0, flows: 0, connected: false, space: false };
  assert.equal(sampleDue(fresh), true);
  for (const change of [{ firstVisit: false }, { designs: 1 }, { flows: 1 }, { connected: true }, { space: true }]) assert.equal(sampleDue({ ...fresh, ...change }), false);
});

test('a field Pega shows read-only is not warned about as a rule on itself; a real one still is', () => {
  const { designs } = sample();
  const design = structuredClone([...designs.values()][2]); // Check the cover: Policy holder is read-only
  const rules = () => checkDesign(design, { colors: resolveTheme(design.theme), usedFor: 'step' }).filter(issue => issue.rule === 'field-rules' || issue.rule === 'rule-reads-below').map(issue => issue.rule);
  assert.deepEqual(rules(), []);
  const holder = flatten(design.root).find(node => node.property === 'PolicyHolder')!;
  holder.rules = { readOnly: { match: 'all', when: [{ property: 'PolicyHolder', op: 'filled' }] } };
  assert.deepEqual(rules().sort(), ['field-rules', 'rule-reads-below']);
});
