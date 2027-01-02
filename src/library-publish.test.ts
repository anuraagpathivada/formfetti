import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, templateDefaults, templateKey } from './studio.ts';
import type { Design, TemplateOptions } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { DEFAULT_LIBRARY_VERSION, LIBRARY_STORAGE, formRunComponents, libraryId, libraryOf, libraryRecords, libraryVersionProblem, planLibraries, rebuiltMemberRecords, saveLibraryRecord } from './library-publish.ts';
import type { LibraryRecord } from './library-publish.ts';
// @ts-expect-error plain JavaScript module
import { libraryInputProblem, stampConfig } from '../pega-runner/scripts/bundle-library.mjs';

const SERVER = 'https://pega.example.com/prweb';
function form(name: string, mode: TemplateOptions['mode'] = 'editable'): { design: Design; options: TemplateOptions; key: string } {
  const design = createDesign('application');
  const options: TemplateOptions = { ...templateDefaults(design), organization: 'Formfetti', library: 'Forms', name, label: name, mode };
  return { design, options, key: templateKey(options) };
}
const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } }; };

test('library of a key, version check, storage round trip', () => {
  assert.equal(libraryOf('Formfetti_Forms_Claim'), 'Formfetti_Forms');
  assert.equal(libraryVersionProblem('1.0.0'), '');
  assert.notEqual(libraryVersionProblem('01-01-01'), '');
  const storage = memory();
  const record: LibraryRecord = { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', libraryName: 'Formfetti_Forms', version: '1.0.0', members: {}, at: 1 };
  saveLibraryRecord(record, storage);
  assert.deepEqual(libraryRecords(storage)[libraryId(SERVER, 'formfetti', '01-01-01', 'formfetti_forms')], record);
  assert.ok(storage.getItem(LIBRARY_STORAGE));
});

test('a first publish: one library with this form, the default version, this design as its member', () => {
  const one = form('Claim');
  const components = formRunComponents(one.design, resolveTheme(one.design.theme), one.options, one.key);
  const { plans, problems } = planLibraries({ server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', designId: 'd1', designName: 'Claim', options: one.options, key: one.key, components, loadDesign: () => { throw new Error('none'); } });
  assert.deepEqual(problems, []);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].libraryName, 'Formfetti_Forms');
  assert.equal(plans[0].version, DEFAULT_LIBRARY_VERSION);
  assert.ok(plans[0].components.some(component => component.componentKey === one.key));
  assert.deepEqual(Object.keys(plans[0].members), ['d1']);
});

test('a second design: the library keeps the first one (rebuilt from its saved design), Pega replaces the whole version', () => {
  const first = form('Claim');
  const second = form('Review');
  const records = { [libraryId(SERVER, 'FormFetti', '01-01-01', 'Formfetti_Forms')]: { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', libraryName: 'Formfetti_Forms', version: '1.0.0', at: 1, members: { d1: { designId: 'd1', designName: 'Claim', key: first.key, options: first.options } } } };
  const components = formRunComponents(second.design, resolveTheme(second.design.theme), second.options, second.key);
  const inPega = [{ label: 'Formfetti_Forms 1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', components: [first.key], readable: true }];
  const { plans, problems } = planLibraries({ server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', designId: 'd2', designName: 'Review', options: second.options, key: second.key, components, records, inPega, loadDesign: id => { assert.equal(id, 'd1'); return first.design; } });
  assert.deepEqual(problems, []);
  const keys = plans[0].components.map(component => component.componentKey);
  assert.ok(keys.includes(first.key) && keys.includes(second.key), keys.join());
  assert.deepEqual(Object.keys(plans[0].members).sort(), ['d1', 'd2']);
});

test('refused: a member whose design is gone, a name used by standalone components, one key from two designs', async () => {
  const first = form('Claim');
  const record = (members: LibraryRecord['members']) => ({ [libraryId(SERVER, 'FormFetti', '01-01-01', 'Formfetti_Forms')]: { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', libraryName: 'Formfetti_Forms', version: '1.0.0', at: 1, members } });
  const second = form('Review');
  const components = formRunComponents(second.design, resolveTheme(second.design.theme), second.options, second.key);
  const base = { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', designId: 'd2', designName: 'Review', options: second.options, key: second.key, components, inPega: [{ label: 'Formfetti_Forms 1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', components: [first.key], readable: true }] };
  const gone = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: first.key, options: first.options } }), loadDesign: () => { throw new Error('gone'); } });
  assert.match(gone.problems.join(), /no longer on this device/);
  const clash = planLibraries({ ...base, standaloneKeys: ['Formfetti_Forms_Old'], loadDesign: () => first.design });
  assert.match(clash.problems.join(), /standalone components/);
  assert.equal(clash.plans.length, 0);
  const twice = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: second.key, options: second.options } }), loadDesign: () => second.design });
  assert.match(twice.problems.join(), /comes from both/);
  const renamed = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: 'Formfetti_Forms_Other', options: first.options } }), loadDesign: () => first.design });
  assert.match(renamed.problems.join(), /no longer give/);
  // A member laid out by the AI since: not rebuilt into Pega before the batch safety checks (plan 3a).
  const ai = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: first.key, options: first.options } }), loadDesign: () => ({ ...first.design, origin: 'ai-layout' as const }) });
  assert.match(ai.problems.join(), /laid out by the AI/);
  const rule = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: first.key, options: first.options } }), loadDesign: () => ({ ...first.design, origin: 'redesign' as const }) });
  assert.match(rule.problems.join(), /redesigned step screen/);
  // An older redesign without the mark: refused through the flow step that uses it (review r2 C5).
  (globalThis as { localStorage?: unknown }).localStorage ??= memory();
  const { saveFlows, createFlow, createStep } = await import('./flow.ts');
  const linked = createFlow('Flow', 'MyOrg-App-Work-Case');
  linked.stages[0].steps.push({ ...createStep('Enter', 'assignment', 'rec'), redesignId: 'd1' });
  saveFlows([linked]);
  const unmarked = planLibraries({ ...base, records: record({ d1: { designId: 'd1', designName: 'Claim', key: first.key, options: first.options } }), loadDesign: () => ({ ...first.design }) });
  assert.match(unmarked.problems.join(), /redesigned step screen/);
  saveFlows([]);
});

test('Pega fields mode: the Display-as Fields go into their own library (Organization_Fields)', () => {
  const one = form('Claim', 'pega');
  const components = formRunComponents(one.design, resolveTheme(one.design.theme), one.options, one.key);
  const { plans } = planLibraries({ server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', designId: 'd1', designName: 'Claim', options: one.options, key: one.key, components, loadDesign: () => one.design });
  for (const plan of plans) assert.ok(plan.components.every(component => libraryOf(component.componentKey) === plan.libraryName), plan.libraryName);
});

test('the library bundler refuses bad input before building', () => {
  const ok = { libraryName: 'Formfetti_Forms', version: '1.0.0', components: [{ componentKey: 'Formfetti_Forms_A', files: {} }] };
  assert.equal(libraryInputProblem(ok), '');
  assert.match(libraryInputProblem({ ...ok, libraryName: 'Bad' }), /library name/);
  assert.match(libraryInputProblem({ ...ok, version: '01-01-01' }), /version/);
  assert.match(libraryInputProblem({ ...ok, components: [] }), /at least one/);
  assert.match(libraryInputProblem({ ...ok, components: [{ componentKey: 'Other_Lib_A', files: {} }] }), /does not belong/);
  assert.match(libraryInputProblem({ ...ok, components: [ok.components[0], ok.components[0]] }), /twice/);
  assert.match(libraryInputProblem({ ...ok, components: [{ componentKey: '../x', files: {} }] }), /Invalid component key/);
});

test("Pega's list decides: nothing Pega holds may go missing, no split across rulesets, one version per ruleset version", () => {
  const first = form('Claim');
  const renamed = form('ClaimV2');
  const components = formRunComponents(renamed.design, resolveTheme(renamed.design.theme), renamed.options, renamed.key);
  const base = { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', designId: 'd1', designName: 'Claim', options: renamed.options, key: renamed.key, components, loadDesign: () => first.design };
  const lib = (extra: Partial<{ label: string; ruleset: string; rulesetVersion: string; components: string[]; readable: boolean }>) => ({ label: 'Formfetti_Forms 1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', components: [first.key], readable: true, ...extra });
  // S1: the same design re-released under a new name would drop the old component from Pega's library.
  assert.match(planLibraries({ ...base, inPega: [lib({})] }).problems.join(), new RegExp(`holds ${first.key}, which this publish would remove`));
  // S2: no record in this browser, but Pega has the library with another component.
  assert.match(planLibraries({ ...base, inPega: [lib({ components: ['Formfetti_Forms_FromElsewhere'] })] }).problems.join(), /would remove/);
  // Short names in Pega's list count as the same component.
  assert.deepEqual(planLibraries({ ...base, inPega: [lib({ components: [renamed.key.replace('Formfetti_Forms_', '')] })] }).problems, []);
  // S3: the same library in another ruleset version.
  assert.match(planLibraries({ ...base, inPega: [lib({ rulesetVersion: '01-01-02', components: [] })] }).problems.join(), /already has a library Formfetti_Forms in FormFetti:01-01-02/);
  // One library version per ruleset version.
  assert.match(planLibraries({ ...base, version: '2.0.0', inPega: [lib({ components: [renamed.key] })] }).problems.join(), /one library version per ruleset version/);
  assert.equal(planLibraries({ ...base, inPega: [lib({ components: [renamed.key] })] }).plans[0].version, '1.0.0');
  // A listed library whose components cannot be read is refused.
  assert.match(planLibraries({ ...base, inPega: [lib({ readable: false })] }).problems.join(), /cannot make sure/);
  // Capitals: the record's name wins.
  const records = { [libraryId(SERVER, 'FormFetti', '01-01-01', 'Formfetti_Forms')]: { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', libraryName: 'FormFetti_forms', version: '1.0.0', at: 1, members: {} } };
  assert.match(planLibraries({ ...base, records, inPega: [] }).problems.join(), /differs only in capitals/);
  // This browser published the library, but Pega's list does not show it: refuse (the list is not the whole picture).
  const held = { [libraryId(SERVER, 'FormFetti', '01-01-01', 'Formfetti_Forms')]: { server: SERVER, ruleset: 'FormFetti', rulesetVersion: '01-01-01', libraryName: 'Formfetti_Forms', version: '1.0.0', at: 1, members: { d9: { designId: 'd9', designName: 'Other', key: first.key, options: first.options } } } };
  assert.match(planLibraries({ ...base, records: held, inPega: [] }).problems.join(), /does not show it/);
});

test('library publish refreshes the marks of members rebuilt from their saved designs, never creates one', () => {
  const record = (designId: string) => ({ designId, kind: 'form' as const, whole: true, selection: [], designName: designId, bindings: [], at: 5, build: { patch: 'old' } as never, savedVersionId: 'v-old' });
  const member = (designId: string, memberKey: string) => ({ designId, designName: designId, key: memberKey, options: {} as never });
  const plans = [{ libraryName: 'Formfetti_Forms', version: '1.0.0', components: [], members: { a: member('a', 'Formfetti_Forms_A'), b: member('b', 'Formfetti_Forms_B'), c: member('c', 'Formfetti_Forms_C') } }];
  const marked0 = (designId: string, name: string) => ({ ...record(designId), library: { name, version: '0.9.0' } });
  const fieldsPlan = { ...plans[0], libraryName: 'Formfetti_Fields', members: { b: member('b', 'Formfetti_Forms_B') } };
  assert.equal('tested' in rebuiltMemberRecords(plans, { Formfetti_Forms_B: { ...marked0('b', 'Formfetti_Forms'), tested: { at: 1, problems: 0 } } }, 'x')[0][1], false, 'a rebuilt member was not tested');
  assert.deepEqual(rebuiltMemberRecords(plans, { Formfetti_Forms_B: record('b') }, 'Formfetti_Forms_A'), [], 'a standalone record is never marked (review round 6)');
  assert.deepEqual(rebuiltMemberRecords([fieldsPlan], { Formfetti_Forms_B: marked0('b', 'Formfetti_Forms') }, 'x'), [], 'another library never re-marks a record');
  assert.deepEqual(rebuiltMemberRecords([fieldsPlan], { Formfetti_Forms_B: marked0('b', 'Formfetti_Fields') }, 'x'), [], 'a form key is never marked for the shared Fields library');
  const out = rebuiltMemberRecords(plans, { Formfetti_Forms_A: record('a'), Formfetti_Forms_B: marked0('b', 'Formfetti_Forms') }, 'Formfetti_Forms_A');
  assert.deepEqual(out.map(([memberKey]) => memberKey), ['Formfetti_Forms_B'], 'the published key is recorded by its own publish; members without a mark are left alone');
  const [, marked] = out[0];
  assert.deepEqual(marked.library, { name: 'Formfetti_Forms', version: '1.0.0' });
  assert.equal(marked.build, undefined, 'fresh build stamp');
  assert.equal(marked.savedVersionId, undefined, 'fresh saved version');
  assert.equal(marked.designId, 'b');
});

test('library build: every component config carries the library version and the build date (Pega read 31/12/1969 without it)', () => {
  const stamped = JSON.parse(stampConfig(JSON.stringify({ name: 'Formfetti_Forms_A', version: '0.0.1', type: 'Template', properties: [{ name: 'x' }] }), '1.2.0', new Date('2026-12-21T20:00:00Z')));
  assert.deepEqual(stamped, { name: 'Formfetti_Forms_A', version: '1.2.0', type: 'Template', properties: [{ name: 'x' }], buildDate: '2026-12-21T20:00:00.000Z' });
});

test('library publish names the application Pega listed the libraries for (the sign-in default, not always the connected app)', async () => {
  const { libraryListNote } = await import('./library-publish.ts');
  assert.match(libraryListNote('ClaimsApp'), /for the application ClaimsApp \(the application your Pega sign-in's token names\)/);
});

test('library publish: standalone components Pega holds under the library name refuse it, from any browser (list-rules, live shape 2026-12-21)', async () => {
  const { pegaStandaloneCheck } = await import('./library-publish.ts');
  const answer = (rows: string[], more = false) => async () => [
    'outcome: SUCCESS', 'tool: list-rules', `returnedCount: ${rows.length}`, `hasMore: ${more}`, `results[${rows.length}]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:`,
    ...rows.map(name => `  Label,${name},,Rule-UI-Component,true,FormFetti,"01-01-01",RULE-UI-COMPONENT ${name.toUpperCase()}`),
  ].join('\n');
  const inPega = [{ label: 'Formfetti_Forms 1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', components: ['Formfetti_Forms_QAPilotLib'], readable: true }];
  assert.equal((await pegaStandaloneCheck(answer(['Formfetti_Forms_QAPilotLib']), 'Formfetti_Forms', inPega)).problem, undefined, 'a member of a listed library is not standalone');
  const refused = await pegaStandaloneCheck(answer(['Formfetti_Forms_QAPilotLib', 'Formfetti_Forms_Other']), 'Formfetti_Forms', inPega);
  assert.match(refused.problem ?? '', /already has standalone components in Pega: Formfetti_Forms_Other \(FormFetti 01-01-01\)/);
  assert.equal((await pegaStandaloneCheck(answer(['formfetti_forms_qapilotlib']), 'Formfetti_Forms', inPega)).problem, undefined, 'names compare without case');
  assert.equal((await pegaStandaloneCheck(answer(['Formfetti_FormsExtra_A']), 'Formfetti_Forms', inPega)).problem, undefined, 'another library name that only starts alike');
  assert.match((await pegaStandaloneCheck(async () => 'outcome: EMPTY', 'Formfetti_Forms', inPega, 'diy-recipe-tracker')).note ?? '', /in the application it checked \(diy-recipe-tracker\)/);
  // Fails closed on answers it cannot fully read (review 2026-12-21).
  const good = await answer(['Formfetti_Forms_Other'])();
  for (const [why, text] of [
    ['list form header', good.replace(/results\[1\]\{[^}]*\}:/, 'results[1]:')],
    ['tab-indented row', good.replace('\n  Label,', '\n\tLabel,')],
    ['no hasMore line', good.replace(/hasMore: false\n/, '')],
    ['count differs', good.replace('returnedCount: 1', 'returnedCount: 2')],
    ['no ruleName column', good.replace('{label,ruleName,', '{label,name,')],
    ['a label with an unquoted comma shifts the columns', good.replace('\n  Label,', '\n  6 pipe, fitting,')],
    ['an open quote', good.replace('\n  Label,', '\n  "6 pipe,')],
    ['a row with a cell missing', good.replace(/,RULE-UI-COMPONENT [^\n]*/, '')],
    ['another rule type', good.replace(',Rule-UI-Component,', ',Rule-HTML-Section,')],
    ['total differs from returned', good.replace('returnedCount: 1', 'returnedCount: 1\ntotalResultCount: 99')],
    ['a nested hasMore only', good.replace('hasMore: false', '  hasMore: false')],
    ['two results blocks', `${good}\nresults[0]{label}:`],
  ] as const) assert.match((await pegaStandaloneCheck(async () => text, 'Formfetti_Forms', inPega)).problem ?? '', /cannot fully read/, why);
  assert.match((await pegaStandaloneCheck(answer(['Formfetti_Forms_QAPilotLib'], true), 'Formfetti_Forms', inPega)).problem ?? '', /more components named/);
  assert.match((await pegaStandaloneCheck(async () => 'outcome: ERROR', 'Formfetti_Forms', inPega)).problem ?? '', /answered ERROR/);
  const unreachable = await pegaStandaloneCheck(async () => { throw new Error('no client id'); }, 'Formfetti_Forms', inPega);
  assert.equal(unreachable.problem, undefined);
  assert.match(unreachable.note ?? '', /only this browser's publishes were checked/);
});

test('list-rules rows: a quoted label with commas or an escaped quote keeps the columns', async () => {
  const { listedRulesStrict } = await import('./pega-registration.ts');
  const rows = listedRulesStrict('outcome: SUCCESS\nresults[2]{label,ruleName}:\n  "6\\" pipe, fitting",Org_Lib_A\n  "Say ""hi"", ok",Org_Lib_B\n');
  assert.deepEqual(rows, [{ label: '6" pipe, fitting', ruleName: 'Org_Lib_A' }, { label: 'Say "hi", ok', ruleName: 'Org_Lib_B' }]);
});
