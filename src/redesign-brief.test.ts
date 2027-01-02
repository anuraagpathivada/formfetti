import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BRIEF_FORMAT, briefProblem, buildBrief, drawPlan, readPlan } from './redesign-brief.ts';
import type { Brief } from './redesign-brief.ts';
import { buildFromPlan, checkPlan, hardCheck, matchesPlan, resolvePlan } from './redesign-moves.ts';
import { readPlanFile, redesignFolderMiddleware, writeBrief } from './redesign-folder-server.ts';
import { applyKit, builtInKits } from './design-kits.ts';
import { designFromFields, flowSteps } from './flow.ts';
import type { PegaField } from './pega.ts';
import { SAMPLE_NAME, buildSample } from './sample-case.ts';
import type { Design } from './studio.ts';
import { needsStudioToken } from './studio-token.ts';
import { tempDir } from './temp-dirs.ts';
import { planReport } from './own-tool-report.ts';

const kits = builtInKits.map(kit => ({ id: kit.id, name: kit.name, about: kit.description }));
function sample() {
  const designs: Design[] = [];
  const flow = buildSample(SAMPLE_NAME, design => `d${designs.push(design) - 1}`);
  const of = (id: string) => designs[Number(id.slice(1))];
  const sources = flowSteps(flow).map(({ stage, step }) => ({ stepId: step.id, stage: stage.name, step: step.name, kind: step.kind, design: of(step.designId) }));
  return { sources, ...buildBrief(flow.name, sources, kits), design: (stepId: string) => sources.find(item => item.stepId === stepId)!.design };
}
const example = path.resolve('redesigns/examples/motor-claim');
const json = (file: string) => JSON.parse(readFileSync(path.join(example, file), 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

test('the example is the sample claim as the studio writes it, and its plan is ready', () => {
  const { brief } = sample();
  assert.deepEqual(json('brief.json'), JSON.parse(JSON.stringify(brief)), 'run the studio, write the brief of the sample, and copy it to redesigns/examples/motor-claim');
  const { ok, lines } = planReport(json('brief.json') as never, json('plan.json'));
  assert.ok(ok, lines.join('\n'));
  assert.ok(lines.some(line => line.includes('Not in the plan, so unchanged: check-the-cover')));
  assert.ok(lines.some(line => line.includes('│ Injuries')));
});

test('every screen of the example plan builds and passes the checks the studio runs, with and without names', () => {
  const { brief, steps, design } = sample();
  const reading = readPlan(brief, json('plan.json'));
  assert.equal(reading.screens.length, 5);
  for (const screen of reading.screens) for (const names of [true, false]) for (const kit of builtInKits) {
    const source = design(steps.get(screen.id)!), plan = resolvePlan(source, screen), built = applyKit(buildFromPlan(source, plan, names), kit);
    assert.deepEqual(hardCheck(source, built, kit), [], screen.id);
    assert.ok(matchesPlan(source, plan, names, built, kit));
    assert.equal(built.origin, 'ai-layout', 'held from every other way into Pega');
    assert.equal(built.sample, true);
  }
});

test('the brief holds no value, choice, helper text, recorded id, server or class', () => {
  const secret = 'SECRET-VALUE';
  const field = (property: string, label: string, kind: PegaField['kind'], patch: Partial<PegaField> = {}): PegaField => ({ property, label, kind, required: false, options: [], ...patch });
  const design = designFromFields('Step', [field('.A', 'A label', 'select', { options: [secret], helper: secret }), field('.B', 'B label', 'input', { readOnly: true }),
    field('.C', 'C label', 'input', { rules: { visible: { match: 'all', when: [{ property: '.A', op: 'is', value: secret }] } } })]);
  const text = JSON.stringify(buildBrief('Case', [{ stepId: 'step-uid', stage: 'S', step: 'Step', kind: 'assignment', design }], []).brief);
  assert.ok(!text.includes(secret) && !text.includes('step-uid'));
  for (const id of JSON.stringify(design.root).match(/"id":"([^"]+)"/g)!) assert.ok(!text.includes(id), id);
  assert.match(text, /"dependsOn":\["A"\]/);
  assert.match(text, /"property":"B"[^}]*"readOnly":true/);
});

test('two steps with the same name get their own id', () => {
  const { sources } = sample();
  const { brief, steps } = buildBrief('Case', [sources[0], { ...sources[1], step: sources[0].step }, { ...sources[2], step: '確認' }], []);
  assert.deepEqual(brief.screens.map(screen => screen.id), ['report-the-incident', 'report-the-incident-2', 'screen-3']);
  assert.equal(new Set(steps.values()).size, 3);
});

// Each bad plan is refused here in words, and by the studio's own check as well, so neither stands alone.
const bad: [string, RegExp, (sections: any[]) => void][] = [ // eslint-disable-line @typescript-eslint/no-explicit-any
  ['a part left out', /not placed yet: p1 "Policy number"/, sections => { sections[0].parts.shift(); }],
  ['a part twice', /p7 "Describe the incident" is placed 2 times/, sections => { sections[0].parts.push('p7'); }],
  ['an invented part', /there is no part "p99"/, sections => { sections[0].parts.push('p99'); }],
  ['three columns', /"columns" must be 1 or 2/, sections => { sections[0].columns = 3; }],
  ['a name that reads a property', /the name holds \{ \}/, sections => { sections[0].name = '{.Secret}'; }],
  ['an empty section', /"parts" must list at least one/, sections => { sections.push({ columns: 1, parts: [] }); }],
];
for (const [what, says, change] of bad) test(`refused: ${what}`, () => {
  const { brief, steps, design } = sample(), plan = structuredClone(json('plan.json'));
  change(plan.screens[0].sections);
  const reading = readPlan(brief, plan);
  assert.ok(reading.fix.some(line => says.test(line)), reading.fix.join('\n'));
  assert.ok(!reading.screens.some(screen => screen.id === 'report-the-incident'));
  assert.equal(reading.screens.length, 4, 'the other screens still count');
  const source = design(steps.get('report-the-incident')!);
  const same = { sections: plan.screens[0].sections.map((item: { parts: string[] }) => ({ ...item, partIds: item.parts })) };
  assert.ok(checkPlan(source, resolvePlan(source, same), true).length);
});

test('refused: lists with other parts, mixed groups, unknown keys, a screen twice, an unknown kit, not an object', () => {
  const part = (id: string, group: string, kind = 'input') => ({ id, kind, group, label: id, property: id });
  const brief: Brief = { format: BRIEF_FORMAT, stamp: 's', caseType: 'C', kits: [], screens: [{ id: 'one', stage: 'S', step: 'One', kind: 'assignment', parts: [part('p1', 'g0'), part('p2', 'g1'), part('p3', 'g2', 'region')] }] };
  const fix = (screens: unknown, more = {}) => readPlan(brief, { stamp: 's', screens, ...more }).fix.join('\n');
  assert.match(fix([{ id: 'one', sections: [{ columns: 1, parts: ['p1', 'p2'] }, { columns: 1, parts: ['p3'] }] }]), /mixes parts of different groups \(g0, g1\)/);
  assert.match(fix([{ id: 'one', sections: [{ columns: 1, parts: ['p1', 'p3'] }, { columns: 1, parts: ['p2'] }] }]), /a list .* section of its own/);
  const good = { id: 'one', sections: [{ columns: 1, parts: ['p1'] }, { columns: 1, parts: ['p2'] }, { columns: 1, parts: ['p3'] }] };
  assert.equal(fix([good]), '');
  assert.match(fix([{ ...good, title: 'New title' }]), /"title", which the format does not know/);
  assert.match(fix([good, good]), /twice/);
  assert.match(fix([good], { kit: 'nope' }), /"kit" must be/);
  for (const value of [null, [], 'x', 3]) assert.ok(readPlan(brief, value).fix.length);
  for (const value of [null, {}, [null], [{}], [{ id: 'one' }], [{ id: 'one', sections: [null, 3, {}] }], [{ id: 'toString', sections: [] }]]) assert.ok(readPlan(brief, { stamp: 's', screens: value }).fix.length);
});

test('a plan for an older brief gives no screens, and a brief changed by hand is named', () => {
  const { brief } = sample(), plan = { ...json('plan.json'), stamp: 'old' };
  const reading = readPlan(brief, plan);
  assert.equal(reading.screens.length, 0);
  assert.match(reading.fix.join('\n'), /another version of the brief/);
  assert.equal(briefProblem(JSON.parse(JSON.stringify(brief))), '');
  assert.match(briefProblem({ ...brief, screens: brief.screens.slice(1) }), /changed by hand/);
});

test('a part before the one it depends on is a note, not a refusal', () => {
  const { brief } = sample(), plan = structuredClone(json('plan.json'));
  plan.screens[0].sections[2].parts = ['p6', 'p5'];
  const reading = readPlan(brief, plan);
  assert.deepEqual(reading.fix, []);
  assert.ok(reading.note.some(line => /p6 .* depends on AnyoneInjured, which comes after it/.test(line)));
});

test('the drawing keeps its width with long labels', () => {
  const { brief } = sample();
  brief.screens[0].parts[0].label = 'A very long label '.repeat(8);
  for (const columns of [1, 2] as const) for (const line of drawPlan(brief.screens[0], [{ columns, partIds: brief.screens[0].parts.map(part => part.id) }]).slice(1)) assert.equal([...line].length, 76, line);
});

// ---- The folder ------------------------------------------------------------------------------------------------------

test('the brief goes into one folder per case type, kept when it is renamed; the plan is only read', () => {
  const root = path.join(tempDir('redesign-'), 'mine'), { brief } = sample();
  assert.deepEqual(readPlanFile(root, 'flow-1'), { folder: '' });
  const folder = writeBrief(root, 'flow-1', '../../Motor: claim', brief);
  assert.match(folder, /^redesigns\/mine\/motor-claim-[0-9a-f]{8}$/);
  const real = path.join(root, path.basename(folder));
  writeFileSync(path.join(real, 'plan.json'), `\uFEFF${JSON.stringify({ stamp: brief.stamp })}`);
  assert.equal(writeBrief(root, 'flow-1', 'Another name', brief), folder);
  assert.notEqual(writeBrief(root, 'flow-2', 'Motor claim', brief), folder);
  assert.deepEqual(readdirSync(real).sort(), ['brief.json', 'plan.json']);
  const answer = readPlanFile(root, 'flow-1');
  assert.deepEqual(answer.plan, { stamp: brief.stamp });
  writeFileSync(path.join(real, 'plan.json'), '{ "stamp": ');
  assert.match(readPlanFile(root, 'flow-1').problem!, /plan\.json is not valid JSON/);
  assert.throws(() => writeBrief(root, 'flow-1', 'x', { format: 'other' }));
});

test('links are not followed, neither to read nor to write', { skip: process.platform === 'win32' }, () => {
  const base = tempDir('redesign-'), root = path.join(base, 'mine'), { brief } = sample();
  const folder = path.join(root, path.basename(writeBrief(root, 'flow-1', 'Claim', brief)));
  const outside = path.join(base, 'secret.json');
  writeFileSync(outside, '{"secret":1}');
  symlinkSync(outside, path.join(folder, 'plan.json'));
  const answer = readPlanFile(root, 'flow-1');
  assert.equal(answer.plan, undefined);
  assert.match(answer.problem!, /is a link/);
  const other = path.join(base, 'elsewhere');
  mkdirSync(other);
  symlinkSync(other, path.join(base, 'linked'));
  assert.throws(() => writeBrief(path.join(base, 'linked'), 'flow-1', 'Claim', brief), /is a link/);
  assert.deepEqual(readdirSync(other), []);
  assert.equal(readFileSync(outside, 'utf8'), '{"secret":1}');
});

test('only the studio page with the studio key gets to the folder', async () => {
  assert.ok(needsStudioToken('GET', '/redesign-folder?id=x'));
  const root = path.join(tempDir('redesign-'), 'mine'), handler = redesignFolderMiddleware(root);
  const call = async (method: string, headers: Record<string, string>, url = '/?id=flow-1') => {
    const res = { statusCode: 0, body: '', setHeader() {}, end(text: string) { this.body = text; } };
    await handler({ method, url, headers, async *[Symbol.asyncIterator]() { yield Buffer.from('{}'); } } as never, res as never);
    return res.statusCode;
  };
  const page = { host: '127.0.0.1:5173', 'x-studio-redesign': '1' };
  assert.equal(await call('GET', page), 200);
  assert.equal(await call('GET', page, '/'), 400);
  assert.equal(await call('GET', { host: 'evil.example' , 'x-studio-redesign': '1' }), 403);
  assert.equal(await call('GET', { host: '127.0.0.1:5173' }), 403);
  assert.equal(await call('POST', { ...page, origin: 'https://evil.example' }), 403);
  assert.equal(await call('POST', { ...page, origin: 'http://127.0.0.1:5173' }), 400);
  assert.ok(!existsSync(root));
});

test('an empty plan is not ready: a tool told to run the check until Ready would stop there', () => {
  const brief = JSON.parse(readFileSync(new URL('../redesigns/examples/motor-claim/brief.json', import.meta.url), 'utf8')) as Brief;
  const reading = readPlan(brief, { stamp: brief.stamp, screens: [] });
  assert.match(reading.fix.join(' '), /"screens" is empty/);
});

test('the tool\'s words show what its plan says', () => {
  const brief = JSON.parse(readFileSync(path.join(example, 'brief.json'), 'utf8')) as Brief, plan = JSON.parse(readFileSync(path.join(example, 'plan.json'), 'utf8')) as Record<string, unknown>;
  assert.equal(readPlan(brief, { ...plan, about: 'x\u202Egnp\u200B.exe' }).about, 'xgnp.exe');
});

test('a brief of several case types says which one each screen belongs to, and keeps their steps apart', () => {
  const { sources } = sample();
  const both = ['Claim', 'Complaint'].flatMap(caseType => sources.map(source => ({ ...source, stepId: `${caseType} ${source.stepId}`, caseType })));
  const { brief, steps } = buildBrief('Whole application', both, kits);
  assert.equal(brief.screens.length, sources.length * 2); assert.equal(steps.size, sources.length * 2);
  assert.deepEqual([...new Set(brief.screens.map(screen => screen.caseType))], ['Claim', 'Complaint']);
  for (const screen of brief.screens) assert.ok(steps.get(screen.id)!.startsWith(`${screen.caseType} `) && screen.id.startsWith(screen.caseType!.toLowerCase()), screen.id);
  const first = brief.screens[0], plan = { stamp: brief.stamp, screens: [{ id: first.id, sections: first.parts.map(part => ({ columns: 1, parts: [part.id] })) }] };
  assert.deepEqual(readPlan(brief, plan).fix, []);
  assert.match(drawPlan(first, readPlan(brief, plan).screens[0].sections)[0], /^Claim › /);
  assert.equal(briefProblem(JSON.parse(JSON.stringify(brief))), '');
});
