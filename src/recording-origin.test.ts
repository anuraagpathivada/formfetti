// Recorded baseline integrity and the server/application binding (src/recording-origin.ts), incl. a planted host that
// must never reach what sync uploads.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  map = new Map<string, string>();
  get length() { return this.map.size; }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
  clear() { this.map.clear(); }
}
const storage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

const { baselineOf, bindRecording, originOf, recordingProblem, recordingStatus } = await import('./recording-origin.ts');
const { localItems } = await import('./sync.ts');
const scope = await import('./scope.ts');
const store = await import('./store.ts');
const { saveFlows } = await import('./flow.ts');
const { designFromFields } = await import('./flow.ts');
const { flatten } = await import('./studio.ts');

const HOST = 'https://planted-host-7f3a.pegace.example:8443';
const at = (server: string, appAlias = 'motor-claims', appPath = '/prweb') => ({ server, appPath, appAlias });
const recorded = () => designFromFields('Report the incident', [
  { property: 'IncidentDate', label: 'Date of incident', kind: 'date', required: true, options: [] },
  { property: 'PoliceReported', label: 'Reported to the police?', kind: 'select', required: false, options: ['Yes', 'No'] },
], 'Motor Claim');

test('recording origin: ok, other server, other application, changed, unbound', () => {
  storage.clear();
  const design = recorded();
  bindRecording('d1', design, at(HOST), storage, 1);
  assert.equal(recordingStatus('d1', design, at(HOST), storage), 'ok');
  // The same server written differently (path, trailing slash, case) is the same origin.
  assert.equal(recordingStatus('d1', design, at('https://PLANTED-host-7f3a.pegace.example:8443/', 'motor-claims', '/prweb/'), storage), 'ok');
  assert.equal(recordingStatus('d1', design, at('https://new-instance.pegace.example'), storage), 'other-server');
  assert.equal(recordingStatus('d1', design, at(HOST, 'diy-recipe-tracker'), storage), 'other-server');
  assert.equal(recordingStatus('d1', design, at('https://planted-host-7f3a.pegace.example:9443'), storage), 'other-server', 'another port');
  assert.equal(recordingStatus('d2', design, at(HOST), storage), 'unbound');
  // Renaming the recording is not a change; any change to the screen is.
  assert.equal(recordingStatus('d1', { ...design, name: 'Renamed' }, at(HOST), storage), 'ok');
  const changes: Array<[string, (d: ReturnType<typeof recorded>) => void]> = [
    ['required dropped', d => { flatten(d.root).find(n => n.property === 'IncidentDate')!.required = false; }],
    ['option added', d => { flatten(d.root).find(n => n.property === 'PoliceReported')!.detail += '\nMaybe'; }],
    ['property rebound', d => { flatten(d.root).find(n => n.property === 'IncidentDate')!.property = 'Other'; }],
    ['field removed', d => { d.root.children[0].children[0].children.pop(); }],
    ['theme changed', d => { d.theme = { ...d.theme, accent: '#ff0000' } as typeof d.theme; }],
    ['condition added', d => { flatten(d.root).find(n => n.property === 'PoliceReported')!.rules = { visible: { match: 'all', when: [] } } as never; }],
  ];
  for (const [name, change] of changes) {
    const copy = structuredClone(design); change(copy);
    assert.equal(recordingStatus('d1', copy, at(HOST), storage), 'changed', name);
  }
  // Key order does not matter (a design read back from storage may order keys differently).
  const reverse = (value: unknown): unknown => Array.isArray(value) ? value.map(reverse)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).reverse().map(key => [key, reverse((value as Record<string, unknown>)[key])])) : value;
  const reordered = reverse(design) as typeof design;
  assert.notEqual(JSON.stringify(reordered), JSON.stringify(design), 'really reordered');
  assert.equal(baselineOf(reordered), baselineOf(design));
  assert.equal(recordingStatus('d1', design, at(HOST, 'motor-claims', '/prweb2'), storage), 'other-server', 'another prweb on the same host');
  // Not an http(s) address: never bound, never matched (review: "old.example.com:8443" parsed to origin "null").
  for (const bad of ['old.example.com:8443', 'localhost:8080', 'ftp://x.example', 'javascript:alert(1)', '']) {
    assert.equal(originOf(at(bad)), '', bad);
    storage.clear(); bindRecording('x', design, at(bad), storage);
    assert.equal(recordingStatus('x', design, at(bad), storage), 'unbound', bad);
  }
  storage.clear(); bindRecording('d1', design, at(HOST), storage);
  assert.equal(recordingStatus('d1', design, at('new.example.com:8443'), storage), 'other-server', 'a scheme-less current server never matches');
  for (const status of ['unbound', 'other-server', 'changed'] as const) assert.match(recordingProblem(status), /record it again/);
  assert.equal(recordingProblem('ok'), '');
});

test('recording origin: nothing is bound without a server and an application, and a broken store reads as unbound', () => {
  storage.clear();
  const design = recorded();
  bindRecording('d1', design, at(''), storage);
  assert.equal(recordingStatus('d1', design, at(HOST), storage), 'unbound');
  // An empty alias means "the operator's default application" (differs per operator): never bound, never matched.
  bindRecording('d2', design, at(HOST, ''), storage);
  assert.equal(recordingStatus('d2', design, at(HOST, ''), storage), 'unbound');
  bindRecording('d3', design, at(HOST), storage);
  assert.equal(recordingStatus('d3', design, at(HOST, ''), storage), 'other-server');
  // The parts cannot be forged across a separator.
  assert.notEqual(originOf(at(HOST, 'b', '/prweb|a')), originOf(at(HOST, 'a|b', '/prweb')));
  storage.setItem('constellation-studio.recording-origin.v1', '{not json');
  assert.equal(recordingStatus('d1', design, at(HOST), storage), 'unbound');
  for (const entry of [{ server: 5 }, { where: '', baseline: 'x' }, { where: 5, baseline: 'x' }, { baseline: 'x' }])
    { storage.setItem('constellation-studio.recording-origin.v1', JSON.stringify({ d1: entry })); assert.equal(recordingStatus('d1', design, at(HOST), storage), 'unbound', JSON.stringify(entry)); }
  storage.setItem('constellation-studio.recording-origin.v1', JSON.stringify({ d1: { server: 5 } }));
  assert.equal(recordingStatus('d1', design, at(HOST), storage), 'unbound');
});

test('recording origin: the planted host never reaches what sync uploads (this device and a team space)', () => {
  storage.clear();
  for (const space of [null, '11111111-2222-4333-8444-555555555555']) {
    scope.setActiveSpace(space ? { user: 'u1', space, name: 'Team', role: 'owner', personal: false } : null);
    const design = recorded();
    store.saveDesign('rec-1', design);
    saveFlows([{ id: 'f1', name: 'Motor Claim', caseTypeID: 'MyOrg-Motor-Work-Claim', updatedAt: 1, stages: [{ id: 's1', name: 'Create', steps: [{ id: 'st1', name: 'Report the incident', kind: 'assignment', designId: 'rec-1', actionId: 'Report', viewId: 'Report' }] }] }]);
    bindRecording('rec-1', store.loadStoredDesign('rec-1'), at(HOST));
    assert.ok(JSON.stringify([...storage.map.values()]).includes('planted-host-7f3a'), 'planted (the test would be hollow otherwise)');
    const uploaded = JSON.stringify(localItems());
    assert.ok(uploaded.includes('Report the incident'), 'the recording itself syncs');
    assert.ok(!uploaded.includes('planted-host-7f3a'), `host in the sync payload (${space ?? 'device'})`);
    assert.ok(!uploaded.includes('motor-claims'), `alias in the sync payload (${space ?? 'device'})`);
    // The binding is device-level, whichever space is open.
    assert.ok(storage.getItem('constellation-studio.recording-origin.v1')?.includes('rec-1'));
  }
  scope.setActiveSpace(null);
});

test('recording origin: a stored recording, loaded back, reads ok (the binding is taken on the stored design)', () => {
  storage.clear();
  store.saveDesign('rec-2', recorded());
  bindRecording('rec-2', store.loadStoredDesign('rec-2'), at(HOST));
  assert.equal(recordingStatus('rec-2', store.loadStoredDesign('rec-2'), at(HOST)), 'ok');
  // The trap the review found: binding the in-memory copy makes the loaded one read as changed.
  bindRecording('rec-3', recorded(), at(HOST));
  store.saveDesign('rec-3', recorded());
  const loaded = store.loadStoredDesign('rec-3');
  if (baselineOf(loaded) !== baselineOf(recorded())) assert.equal(recordingStatus('rec-3', loaded, at(HOST)), 'changed', 'why the wiring binds the stored design');
});

test('recording origin: recording a step again keeps every screen (redesign kept, or the old screen becomes the redesign)', async () => {
  const { recordStepAgain } = await import('./flow.ts');
  const step = { id: 'st1', name: 'Report', kind: 'assignment' as const, designId: 'old', actionId: 'Report', viewId: 'OldView' };
  const flow = { id: 'f', name: 'F', caseTypeID: 'C', updatedAt: 1, stages: [{ id: 's', name: 'Create', steps: [step] }] };
  const again = recordStepAgain(flow, step, 'fresh', 'Report', 'NewView', true).stages[0].steps[0];
  assert.deepEqual([again.designId, again.redesignId, again.viewId, again.actionId], ['fresh', 'old', 'NewView', 'Report'], 'old screen becomes the redesign');
  const withRedesign = { ...step, redesignId: 'mine' };
  const kept = recordStepAgain({ ...flow, stages: [{ id: 's', name: 'Create', steps: [withRedesign] }] }, withRedesign, 'fresh', '', '', true).stages[0].steps[0];
  assert.deepEqual([kept.designId, kept.redesignId, kept.viewId, kept.actionId], ['fresh', 'mine', 'OldView', 'Report'], 'redesign kept, ids kept when none given');
});

test('recording origin: round 3 (path case, missing old screen, no alias never records again)', async () => {
  const { recordStepAgain } = await import('./flow.ts');
  const { shouldRecordAgain } = await import('./recording-origin.ts');
  storage.clear();
  const design = recorded();
  bindRecording('p1', design, at(HOST), storage);
  assert.equal(recordingStatus('p1', design, at(HOST, 'motor-claims', '/PRWeb'), storage), 'other-server', 'context paths are case-sensitive');
  const step = { id: 'st1', name: 'Report', kind: 'assignment' as const, designId: 'gone', actionId: 'Report', viewId: 'V' };
  const flow = { id: 'f', name: 'F', caseTypeID: 'C', updatedAt: 1, stages: [{ id: 's', name: 'Create', steps: [step] }] };
  const after = recordStepAgain(flow, step, 'fresh', '', '', false).stages[0].steps[0];
  assert.equal(after.redesignId, undefined, 'a missing old screen is not promoted');
  assert.equal(after.designId, 'fresh');
  for (const status of ['unbound', 'changed', 'other-server'] as const) {
    assert.equal(shouldRecordAgain(status, at(HOST, '')), false, `no alias: never records again (${status})`);
    assert.equal(shouldRecordAgain(status, null), false, `runner window: never (${status})`);
    assert.equal(shouldRecordAgain(status, at('localhost:8080')), false, `not http(s): never (${status})`);
    assert.equal(shouldRecordAgain(status, at(HOST)), true, status);
  }
  assert.equal(shouldRecordAgain('ok', at(HOST)), false, 'an ok recording is never replaced');
});

test('an option added later does not make an older recording read as changed', async () => {
  const { createDesign, createNode, parseDesign } = await import('./studio.ts');
  const { optionSchema } = await import('./rich.ts');
  const { olderBaselineOf } = await import('./recording-origin.ts');
  const where = { server: 'https://pega.example.com', appAlias: 'claims', appPath: '' };
  const design = createDesign('blank');
  design.root.children = (['card', 'input', 'button', 'textarea', 'datatable', 'alert', 'timeline', 'lightbox'] as const).map(kind => createNode(kind));
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value));
  const today = copy(parseDesign(copy(design)));
  // The screen as a studio stored it on that day: without the options that came later.
  const came: [string, string][][] = [[['card', 'startsClosed']], [['textarea', 'rewrite'], ['lightbox', 'opens'], ['lightbox', 'files']], [['input', 'sensitive']], [['datatable', 'cellIcons']],
    [['datatable', 'stickyHeader'], ['datatable', 'cellTones']], [['timeline', 'look'], ['alert', 'look']], [['button', 'hold']]];
  const stored = [copy(today)];
  for (const options of came) {
    const before = copy(stored.at(-1));
    for (const [kind, option] of options) { const node = before.root.children.find((child: any) => child.kind === kind); assert.ok(option in node.options, `${kind}.${option}`); delete node.options[option]; }
    stored.push(before);
  }
  const bound = (baseline: string) => storage.setItem('constellation-studio.recording-origin.v1', JSON.stringify({ r1: { where: originOf(where), baseline, at: 1 } }));
  const changed = copy(today); changed.root.children[0].options.startsClosed = true;
  const moved = copy(today); moved.root.children[1].required = true;
  // 99: nothing left out, which is how the fingerprint was taken on the day.
  for (const day of stored) for (const baseline of [olderBaselineOf(day, 99), baselineOf(day)]) {
    bound(baseline);
    assert.equal(recordingStatus('r1', parseDesign(copy(day)), where), 'ok');
    for (const other of [changed, moved]) assert.equal(recordingStatus('r1', other, where), 'changed');
  }
  // Every option there is. A new one fails here: add it to ADDED_OPTIONS in recording-origin.ts, then raise the count.
  assert.equal(Object.values(optionSchema).flat().length, 196);
});
