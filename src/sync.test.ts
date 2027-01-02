// Space storage and sync planning (src/scope.ts, src/sync.ts, src/saved-components.ts). The database side of the
// same rules is tested in supabase/tests (npm run test:db).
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

const { plan, hashText, localItems, readState, pendingImport, importDeviceWork, workFile, readWorkFile, addWorkFile } = await import('./sync.ts');
const { roomProblem } = await import('./limits.ts');
const scope = await import('./scope.ts');
const store = await import('./store.ts');
const flows = await import('./flow.ts');
const saved = await import('./saved-components.ts');
const { createDesign, createNode } = await import('./studio.ts');
type LocalItem = import('./sync.ts').LocalItem;
type RemoteItem = import('./sync.ts').RemoteItem;

const local = (id: string, raw = `{"v":"${id}"}`): LocalItem => ({ id, kind: 'design', name: id, raw, summary: {} });
const remote = (id: string, revision: number, deleted = false): RemoteItem => ({ id, kind: 'design', name: id, revision, deleted, updatedAt: '', updatedBy: null, summary: {} });
const synced = (item: LocalItem, rev: number) => ({ kind: item.kind, rev, hash: hashText(item.raw) });
const types = (actions: ReturnType<typeof plan>) => actions.map(action => action.type).join(',');

test('a new local item is inserted; a new remote item is pulled', () => {
  assert.equal(types(plan([local('a')], [], {}, true)), 'insert');
  assert.equal(types(plan([], [remote('b', 1)], {}, true)), 'pull');
});

test('in sync: nothing to do; a teammate edit is pulled; a local edit is pushed from the synced revision', () => {
  const item = local('a');
  assert.equal(types(plan([item], [remote('a', 3)], { a: synced(item, 3) }, true)), '');
  assert.equal(types(plan([item], [remote('a', 4)], { a: synced(item, 3) }, true)), 'pull');
  const edited = local('a', '{"v":"edited"}');
  const actions = plan([edited], [remote('a', 3)], { a: synced(item, 3) }, true);
  assert.deepEqual(actions, [{ type: 'update', item: edited, base: 3 }]);
});

test('both sides changed: the local version is kept as a copy and the space version is pulled (no lost work)', () => {
  const item = local('a'), edited = local('a', '{"v":"mine"}');
  assert.equal(types(plan([edited], [remote('a', 5)], { a: synced(item, 3) }, true)), 'copy,pull');
});

test('deleted locally: trashed in the space, unless a teammate changed it since (then it comes back)', () => {
  const item = local('a');
  assert.equal(types(plan([], [remote('a', 3)], { a: synced(item, 3) }, true)), 'trash');
  assert.equal(types(plan([], [remote('a', 4)], { a: synced(item, 3) }, true)), 'pull');
});

test('deleted in the space: forgotten here; unsaved local edits survive as a copy', () => {
  const item = local('a'), edited = local('a', '{"v":"mine"}');
  assert.equal(types(plan([item], [remote('a', 3, true)], { a: synced(item, 3) }, true)), 'forget');
  assert.equal(types(plan([item], [], { a: synced(item, 3) }, true)), 'forget');
  assert.equal(types(plan([edited], [remote('a', 3, true)], { a: synced(item, 3) }, true)), 'copy,forget');
  assert.equal(types(plan([], [], { a: synced(item, 3) }, true)), 'drop');
});

test('viewers and read-only items never push: their local edits are reverted from the space', () => {
  const item = local('a'), edited = local('a', '{"v":"mine"}');
  assert.equal(types(plan([edited], [remote('a', 3)], { a: synced(item, 3) }, false)), 'pull');
  assert.equal(types(plan([local('new')], [], {}, false)), '');
  assert.equal(types(plan([], [remote('a', 3)], { a: synced(item, 3) }, false)), 'pull');
  assert.equal(types(plan([edited], [remote('a', 3)], { a: synced(item, 3) }, true, new Set(['a']))), 'pull');
});

test('hashText is stable and sensitive to changes', () => {
  assert.equal(hashText('abc'), hashText('abc'));
  assert.notEqual(hashText('abc'), hashText('abd'));
  assert.match(hashText(''), /^[0-9a-f]{16}$/);
});

test('uniqueName adds a number when the name is taken (case-insensitive)', () => {
  assert.equal(scope.uniqueName('Claims', []), 'Claims');
  assert.equal(scope.uniqueName('Claims', ['claims']), 'Claims 2');
  assert.equal(scope.uniqueName('Claims 2', ['Claims', 'claims 2']), 'Claims 3');
  assert.equal(scope.uniqueName('  ', []), 'Untitled');
});

const SPACE = '11111111-2222-4333-8444-555555555555';
test('each space keeps its own designs, flows and components; this device keeps the original keys', () => {
  storage.clear();
  store.saveDesign('device-design', { ...createDesign(), name: 'On this device' });
  assert.ok(storage.getItem('constellation-studio.design.device-design'));
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'owner', personal: true });
  assert.equal(store.listDesigns().length, 0, 'the space starts empty');
  store.saveDesign('space-design', { ...createDesign(), name: 'In the space' });
  assert.ok(storage.getItem(`constellation-studio.space.${SPACE}.design.space-design`));
  assert.deepEqual(localItems().map(item => item.name), ['In the space']);
  scope.setActiveSpace(null);
  assert.deepEqual(store.listDesigns().map(entry => entry.name), ['On this device']);
});

test('local edits notify the sync engine; identical saves do not', () => {
  storage.clear();
  let changes = 0;
  const off = scope.onLocalChange(() => { changes++; });
  const design = { ...createDesign(), name: 'Notify' };
  store.saveDesign('n1', design);
  store.saveDesign('n1', design);
  flows.saveFlows([flows.createFlow('Flow')]);
  scope.quietly(() => store.saveDesign('n2', design));
  off();
  assert.equal(changes, 2);
});

test('importing this device into a space copies everything with new ids, unique names and re-pointed flow steps', () => {
  storage.clear();
  store.saveDesign('d1', { ...createDesign(), name: 'Claims' });
  const flow = flows.createFlow('Claims flow');
  flow.stages[0].steps[0].designId = 'd1';
  flows.saveFlows([flow]);
  saved.saveComponent('Header', [createNode('heading')]);
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'owner', personal: true });
  store.saveDesign('existing', { ...createDesign(), name: 'Claims' });
  assert.deepEqual(pendingImport(), { designs: 1, flows: 1, components: 1 });
  assert.deepEqual(importDeviceWork(), { designs: 1, flows: 1, components: 1 });
  assert.deepEqual(pendingImport(), { designs: 0, flows: 0, components: 0 }, 'a second import adds nothing');
  const names = store.listDesigns().map(entry => entry.name).sort();
  assert.deepEqual(names, ['Claims', 'Claims 2']);
  const copied = store.listDesigns().find(entry => entry.name === 'Claims 2')!;
  assert.notEqual(copied.id, 'd1');
  assert.equal(flows.loadFlows()[0].stages[0].steps[0].designId, copied.id);
  assert.notEqual(flows.loadFlows()[0].id, flow.id);
  assert.equal(saved.listComponents()[0].name, 'Header');
  assert.equal(readState() && typeof readState(), 'object');
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'viewer', personal: true });
  assert.throws(() => importDeviceWork(), /Viewers/);
  scope.setActiveSpace(null);
  assert.equal(store.listDesigns().length, 1, 'the originals stay on this device');
});

test('saved components: validated, unique names, file round trip, fresh ids on insert', () => {
  storage.clear();
  const card = createNode('card');
  const one = saved.saveComponent('Card', [card]);
  const two = saved.saveComponent('card', [createNode('button'), createNode('input')]);
  assert.equal(two.name, 'card 2');
  assert.equal(two.node.kind, 'column');
  assert.equal(two.node.children.length, 2);
  assert.throws(() => saved.renameComponent(two.id, 'CARD'), /already exists/);
  const imported = saved.importComponentFile(saved.componentFile(one), 'file.json');
  assert.equal(imported.name, 'Card 3', '"Card" and "card 2" are taken');
  assert.throws(() => saved.importComponentFile('{"kind":"nope"}', 'x'), /./);
  assert.throws(() => saved.importComponentFile('not json', 'x'), /not JSON/);
  const copy = saved.instantiate(one);
  assert.notEqual(copy.id, one.node.id);
  saved.deleteComponent(one.id);
  assert.equal(saved.listComponents().length, 2);
});

test('the open space is only restored for the same signed-in user', () => {
  storage.clear();
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'owner', personal: true });
  storage.setItem('sb-abc-auth-token', JSON.stringify({ user: { id: 'u1' } }));
  assert.equal(scope.storedUserId(), 'u1');
  storage.setItem('sb-abc-auth-token', JSON.stringify({ user: { id: 'someone-else' } }));
  assert.equal(scope.storedUserId(), 'someone-else');
  scope.dropSpaceCache(SPACE);
  assert.deepEqual(scope.cachedSpaces(), []);
  scope.setActiveSpace(null);
});

test('review c7da33c B1/B2: only the redesign mark differs: push when allowed, pull a newer copy, never loop or copy', () => {
  const spaceText = '{"name":"D","v":1}';
  const mine = local('d', '{"name":"D","v":1,"origin":"redesign"}');
  const state = { d: { kind: 'design' as const, rev: 4, hash: hashText(spaceText) } };
  assert.equal(types(plan([mine], [remote('d', 4)], state, true)), 'update', 'editable, space unchanged: the mark is pushed');
  assert.equal((plan([mine], [remote('d', 4)], state, true)[0] as { quiet?: boolean }).quiet, true, 'a refusal is not announced every round');
  assert.equal(types(plan([mine], [remote('d', 4)], state, true, new Set(['d']))), '', 'a teammate holds it: wait, no pull every round');
  assert.equal(types(plan([mine], [remote('d', 5)], state, true)), 'pull', 'the space moved on: take it (the mark is kept again), no "(my copy)"');
  assert.equal(types(plan([mine], [remote('d', 5)], state, false)), 'pull');
  // A real local edit besides the mark still follows the usual rules.
  const edited = local('d', '{"name":"D","v":2,"origin":"redesign"}');
  assert.equal(types(plan([edited], [remote('d', 5)], state, true)), 'copy,pull');
});

test('review c7da33c S1: a redesign removed from a step stays held by the case type, also after a restore', () => {
  storage.clear();
  const flow = flows.createFlow('Held', 'O-W-Held');
  flow.stages[0].steps[0].designId = 'rec';
  let next = flows.addRedesign(flow, flow.stages[0].steps[0].id, 'v1');
  next = flows.addRedesign(next, next.stages[0].steps[0].id, 'v2');
  next = flows.dropVersion(next, next.stages[0].steps[0].id, 'v1');
  assert.deepEqual(next.heldRedesigns, ['v1']);
  flows.saveFlows([next]);
  assert.ok(flows.isStepRedesign('v1') && flows.linkedRedesignIds().includes('v1'));
  // An older copy without the hold (a restore, a teammate's older build) is saved: the hold stays.
  flows.saveFlows([{ ...flow, stages: flow.stages }]);
  assert.ok(flows.isStepRedesign('v1'), 'v1 still held');
  assert.ok(flows.isStepRedesign('v2'), 'v2 left the steps with the restore: held too');
  assert.deepEqual(flows.parseFlow(JSON.parse(JSON.stringify(flows.loadFlows()[0]))).heldRedesigns?.sort(), ['v1', 'v2']);
});

test('review 3927c68: a save from a tab with an older list keeps a case type with redesigns in a space; pulls keep holds', () => {
  storage.clear();
  const base = flows.createFlow('With redesign', 'O-W-A');
  base.stages[0].steps[0].designId = 'rec';
  const linked = flows.addRedesign(base, base.stages[0].steps[0].id, 'r1');
  const plain = flows.createFlow('Plain', 'O-W-B');
  scope.setActiveSpace({ user: 'u1', space: 'held-space', name: 'Team', role: 'owner', personal: false });
  try {
    flows.saveFlows([linked, plain]);
    flows.saveFlows([plain]);
    assert.ok(flows.loadFlows().some(flow => flow.id === linked.id), 'in a space the case type with a redesign stays');
  } finally { scope.setActiveSpace(null); }
  flows.saveFlows([linked, plain]);
  flows.saveFlows([plain]);
  assert.ok(!flows.loadFlows().some(flow => flow.id === linked.id), 'on this device alone a case type can still be deleted');
  const pulled = flows.withLocalHolds({ ...linked, stages: base.stages }, linked);
  assert.deepEqual(pulled.heldRedesigns, ['r1'], 'a pulled older copy keeps what this device held');
});

test('a downloaded copy comes back as copies, linked to each other; what is still here is left out', () => {
  storage.clear();
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'owner', personal: true });
  store.saveDesign('d1', { ...createDesign(), name: 'Claims' });
  store.saveDesign('d2', { ...createDesign(), name: 'Kept' });
  const flow = flows.createFlow('Claim');
  flow.stages[0].steps = [{ ...flow.stages[0].steps[0], id: 's1', name: 'Report', kind: 'assignment', designId: 'd1' } as (typeof flow.stages)[0]['steps'][0]];
  flows.saveFlows([flow]);
  const text = workFile();
  let read = readWorkFile(text);
  assert.deepEqual([read.designs, read.flows, read.components], [0, 0, 0], 'nothing to add while all is here');
  store.deleteDesign('d1'); flows.saveFlows([]);
  read = readWorkFile(text);
  assert.deepEqual([read.designs, read.flows], [1, 1]);
  assert.deepEqual(addWorkFile(read), { designs: 1, flows: 1, components: 0 });
  const back = store.listDesigns().find(entry => entry.name === 'Claims')!;
  assert.ok(back && back.id !== 'd1');
  assert.equal(flows.loadFlows()[0].stages[0].steps[0].designId, back.id, 'the case type opens the copy');
  assert.equal(store.listDesigns().filter(entry => entry.name.startsWith('Kept')).length, 1);
  assert.throws(() => readWorkFile('{"name":"a design"}'), /not a copy made with/);
  assert.throws(() => readWorkFile('nope'), /could not be read/);
});

test('the limit is said before the work is made', () => {
  const now = { designs: 28, flows: 1, maxDesigns: 30, maxFlows: 1 };
  assert.equal(roomProblem('design', 2, now, 0), null);
  assert.match(roomProblem('design', 8, now, 1)!, /needs 8 and you have room for 1/);
  assert.match(roomProblem('flow', 1, now, 0)!, /keeps 1 case type per person/);
  assert.equal(roomProblem('flow', 5, { ...now, maxFlows: null }, 0), null, 'no number, no limit');
  assert.equal(roomProblem('design', 99, null, 0), null);
});

test('a case type with redesigns starts over empty and keeps every hold; a restored one goes into the empty one', () => {
  storage.clear();
  scope.setActiveSpace({ user: 'u1', space: SPACE, name: 'Personal space', role: 'owner', personal: true });
  const flow = flows.createFlow('Claim', 'MyOrg-Claim');
  flow.stages[0].steps = [{ ...flow.stages[0].steps[0], designId: 'd1', redesignId: 'r1', versions: ['r0', 'r1'] }];
  flow.heldRedesigns = ['h1'];
  flows.saveFlows([flow]);
  const text = workFile();
  const empty = flows.startOver(flow, 'New case type');
  assert.equal(empty.id, flow.id);
  assert.deepEqual([...empty.heldRedesigns!].sort(), ['h1', 'r0', 'r1']);
  assert.ok(flows.isEmptyFlow(empty) && !flows.isEmptyFlow(flow));
  assert.equal(flows.startOver(flows.createFlow('Plain'), 'x').heldRedesigns, undefined, 'nothing held: it can simply be deleted');
  flows.saveFlows([empty]);
  assert.equal(addWorkFile(readWorkFile(text)).flows, 1);
  const [back, ...rest] = flows.loadFlows();
  assert.equal(rest.length, 0, 'no second case type');
  assert.deepEqual([back.id, back.name, back.caseTypeID], [flow.id, 'Claim', 'MyOrg-Claim']);
  assert.ok(['h1', 'r0', 'r1'].every(id => back.heldRedesigns!.includes(id)));
  const broken = JSON.stringify({ file: 'formfetti-work', version: 1, items: [{ id: 'k', kind: 'library', name: 'K', data: { nope: true } }] });
  assert.equal(readWorkFile(broken).unreadable, 1, 'a broken component is left out before anything is added');
});
