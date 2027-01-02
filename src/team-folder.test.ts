// The team folder: files on disk (src/team-folder-server.ts) and which side changed (src/team-folder.ts).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const map = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { get length() { return map.size; }, key: (at: number) => [...map.keys()][at] ?? null, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, String(value)); }, removeItem: (key: string) => { map.delete(key); }, clear: () => map.clear() } });
const server = await import('./team-folder-server.ts');
const team = await import('./team-folder.ts');
const store = await import('./store.ts');
const flows = await import('./flow.ts');
const { createDesign, createNode } = await import('./studio.ts');
type Row = import('./team-folder.ts').TeamRow;

const made: string[] = [];
const folder = () => { const root = mkdtempSync(path.join(tmpdir(), 'studio-team-')); made.push(root); return root; };
after(() => made.forEach(root => rmSync(root, { recursive: true, force: true })));
const item = (id: string, name: string, was = '', data: unknown = { v: 1 }) => ({ id, kind: 'design' as const, name, data, was });

test('an item is written as one readable file, found again by its ID, and keeps its file when renamed', () => {
  const root = folder();
  assert.deepEqual(server.writeTeamFolder(root, [item('abcd-1234', 'Report  a Claim!')]).saved, ['abcd-1234']);
  assert.deepEqual(readdirSync(path.join(root, 'designs')), ['report-a-claim-abcd-123.json']);
  const [file] = server.readTeamFolder(root).items;
  assert.equal(server.writeTeamFolder(root, [item('abcd-1234', 'Other name', file.sha)]).saved.length, 1);
  assert.deepEqual(readdirSync(path.join(root, 'designs')), ['report-a-claim-abcd-123.json']);
  assert.equal(server.readTeamFolder(root).items[0].name, 'Other name');
  assert.match(readFileSync(path.join(root, file.file), 'utf8'), /\n {2}"id": "abcd-1234",\n/);
});

test('a file that changed since it was read is not written over, nor one that cannot be read', () => {
  const root = folder();
  server.writeTeamFolder(root, [item('abcd-1234', 'Claim')]);
  const before = server.readTeamFolder(root).items[0];
  server.writeTeamFolder(root, [item('abcd-1234', 'Claim', before.sha, { v: 'theirs' })]);
  const late = server.writeTeamFolder(root, [item('abcd-1234', 'Claim', before.sha, { v: 'mine' })]);
  assert.equal(late.saved.length, 0);
  assert.match(late.refused[0].reason, /changed while/);
  assert.deepEqual(server.readTeamFolder(root).items[0].data, { v: 'theirs' });
  // A conflicted file is unreadable: the same item is saved neither over it nor beside it.
  const full = path.join(root, before.file);
  writeFileSync(full, `<<<<<<< HEAD\n${readFileSync(full, 'utf8')}>>>>>>> other\n`);
  assert.match(server.readTeamFolder(root).problems[0].reason, /merge conflict/);
  assert.match(server.writeTeamFolder(root, [item('abcd-1234', 'Claim')]).refused[0].reason, /merge conflict/);
  assert.match(readFileSync(full, 'utf8'), /^<<<<<<< HEAD/);
  assert.equal(readdirSync(path.join(root, 'designs')).length, 1);
});

test('line endings changed by Git on Windows are not a change', () => {
  const root = folder();
  server.writeTeamFolder(root, [item('abcd-1234', 'Claim')]);
  const [file] = server.readTeamFolder(root).items, full = path.join(root, file.file);
  writeFileSync(full, readFileSync(full, 'utf8').replace(/\n/g, '\r\n'));
  assert.equal(server.readTeamFolder(root).items[0].sha, file.sha);
});

test('links are not followed, neither to read nor to write', () => {
  const root = folder(), outside = folder();
  writeFileSync(path.join(outside, 'secret.json'), JSON.stringify({ formfetti: 1, kind: 'design', id: 'x', name: 'x', data: {} }));
  mkdirSync(path.join(root, 'designs'));
  symlinkSync(path.join(outside, 'secret.json'), path.join(root, 'designs', 'a.json'));
  symlinkSync(outside, path.join(root, 'kits'));
  const read = server.readTeamFolder(root);
  assert.equal(read.items.length, 0);
  assert.equal(read.problems.length, 2);
  assert.match(server.writeTeamFolder(root, [{ ...item('k1', 'Kit'), kind: 'kit' }]).refused[0].reason, /link/);
  assert.deepEqual(readdirSync(outside), ['secret.json']);
});

test('bad files and doubles are named, the rest still works', () => {
  const root = folder();
  server.writeTeamFolder(root, [item('abcd-1234', 'Claim')]);
  const [file] = server.readTeamFolder(root).items, dir = path.join(root, 'designs');
  writeFileSync(path.join(dir, 'z-copy.json'), readFileSync(path.join(root, file.file)));
  writeFileSync(path.join(dir, 'y-broken.json'), '{');
  writeFileSync(path.join(dir, 'x-other.json'), '{"hello":1}');
  const read = server.readTeamFolder(root);
  assert.equal(read.items.length, 1);
  assert.deepEqual(read.problems.map(problem => problem.file), ['designs/x-other.json', 'designs/y-broken.json', 'designs/z-copy.json']);
});

test('the setting: off when empty, and a wrong one says what to do', () => {
  assert.equal(server.teamFolder(' '), null);
  assert.match((server.teamFolder('formfetti') as { problem: string }).problem, /full path/);
  assert.match((server.teamFolder(path.join(tmpdir(), 'not-there-4711')) as { problem: string }).problem, /does not exist/);
});

const HEADERS = { 'content-type': 'application/json', 'x-studio-team-folder': '1' };
async function serving<T>(root: string | undefined, run: (base: string) => Promise<T>): Promise<T> {
  const handle = server.teamFolderMiddleware(() => root);
  const http = createServer((req, res) => { req.headers.host = '127.0.0.1:5173'; if (req.method === 'POST') req.headers.origin ??= 'http://127.0.0.1:5173'; void handle(req, res); }); // as the browser sends it
  await new Promise<void>(done => { http.listen(0, '127.0.0.1', done); });
  try { return await run(`http://127.0.0.1:${(http.address() as AddressInfo).port}`); } finally { http.closeAllConnections(); http.close(); }
}
test('only the studio page may ask, and a request cannot name a path', async () => {
  const root = folder();
  await serving(root, async base => {
    assert.equal((await fetch(base)).status, 403);
    assert.equal((await fetch(base, { headers: { ...HEADERS, origin: 'https://elsewhere.example' } })).status, 403);
    assert.equal((await fetch(base, { headers: HEADERS })).status, 200);
    const post = (items: unknown) => fetch(base, { method: 'POST', headers: HEADERS, body: JSON.stringify({ items }) });
    for (const bad of [{ ...item('a', 'x'), kind: '../..' }, { ...item('a', 'x'), kind: 'constructor' }, { ...item('a', 'x'), was: undefined }]) assert.equal((await post([bad])).status, 400);
    assert.equal((await post([item('a', '../../../escape')])).status, 200);
    assert.match((await (await post([item('../../x', 'x')])).json() as { refused: { reason: string }[] }).refused[0].reason, /ID has characters/);
    assert.deepEqual(readdirSync(root), ['designs']);
    assert.deepEqual(readdirSync(path.join(root, 'designs')), ['escape-a.json']);
  });
  await serving(undefined, async base => { assert.deepEqual(await (await fetch(base, { headers: HEADERS })).json(), { state: 'off' }); });
});

const design = (name: string) => { const made = createDesign('blank'); made.name = name; made.root.children = [createNode('alert')]; return made; };
test('who changed what since both sides agreed', () => {
  const base = design('A');
  const mine = (text: string) => [{ id: 'a', kind: 'design' as const, name: 'A', raw: text }];
  const file = (text: string) => [{ file: 'designs/a.json', id: 'a', kind: 'design' as const, name: 'A', data: JSON.parse(text) as unknown, sha: 's' }];
  const hash = (text: string) => team.contentHash('design', team.shared('design', JSON.parse(text)));
  const [one, two, old] = ['one', 'two', 'old'].map(name => JSON.stringify({ ...base, name }));
  const change = (...args: Parameters<typeof team.compare>) => team.compare(...args).rows[0]?.change;
  assert.equal(change(mine(one), [], {}), 'new-here');
  assert.equal(change(mine(one), [], { a: hash(one) }), 'gone-there');
  assert.equal(change([], file(one), {}), 'new-there');
  assert.equal(change([], file(one), { a: hash(one) }), 'gone-here');
  assert.equal(change(mine(one), file(one), {}), 'same');
  assert.equal(change(mine(two), file(one), { a: hash(one) }), 'changed-here');
  assert.equal(change(mine(one), file(two), { a: hash(one) }), 'changed-there');
  assert.equal(change(mine(one), file(two), { a: hash(old) }), 'both');
  assert.equal(change(mine(one), file(two), {}), 'both');
});

test('a case type takes its screens along, and waits for an undecided one', () => {
  const row = (id: string, change: Row['change'], needs: string[] = []): Row => ({ id, kind: needs.length ? 'flow' : 'design', name: id, change, was: '', here: '', there: '', needs });
  const rows = [row('flow', 'new-here', ['one', 'two', 'gone']), row('one', 'new-here'), row('two', 'both')];
  assert.deepEqual(team.withScreens(rows, new Set(['flow']), 'save', {}), { ids: ['flow', 'one'], added: 1, waiting: ['two'], missing: 1 });
  assert.deepEqual(team.withScreens(rows, new Set(['flow']), 'save', { two: 'save' }), { ids: ['flow', 'one', 'two'], added: 2, waiting: [], missing: 1 });
  assert.deepEqual(team.withScreens(rows, new Set(['one', 'two']), 'get', { two: 'get' }).ids, ['two']);
});

test('two people share a case type: save, get, change, get back', async () => {
  const root = folder();
  await serving(root, async base => {
    const real = globalThis.fetch;
    globalThis.fetch = ((url: string, init?: RequestInit) => real(`${base}${String(url).replace('/team-folder', '/')}`, init)) as typeof fetch;
    try {
      const look = async () => { const answer = await team.lookAtTeamFolder(); assert.equal(answer.state, 'on'); return answer as Extract<typeof answer, { state: 'on' }>; };
      const changes = (view: { rows: Row[] }) => Object.fromEntries(view.rows.map(row => [row.id, row.change]));
      // The first person.
      map.clear();
      store.saveDesign('design-1', design('Report'));
      const flow = flows.parseFlow({ id: 'flow-1', name: 'Claim', caseTypeID: 'A-B-Work-Claim', stages: [{ id: 's', name: 'Intake', steps: [{ id: 'p', name: 'Report', kind: 'create', designId: 'design-1', actionId: '', viewId: '' }] }], updatedAt: 5 });
      flows.writeSyncedFlows([flow]);
      let view = await look();
      assert.deepEqual(changes(view), { 'design-1': 'new-here', 'flow-1': 'new-here' });
      assert.equal((await team.saveToTeamFolder(view, ['design-1', 'flow-1'])).saved, 2);
      assert.deepEqual(changes(await look()), { 'design-1': 'same', 'flow-1': 'same' });
      assert.doesNotMatch(readFileSync(path.join(root, 'case-types', readdirSync(path.join(root, 'case-types'))[0]), 'utf8'), /updatedAt/);
      const first = new Map(map);
      // The second person starts empty, gets both, changes the design and saves it.
      map.clear();
      view = await look();
      assert.equal((await team.getFromTeamFolder(view, ['design-1', 'flow-1'], async () => undefined)).got, 2);
      assert.equal(flows.loadFlows()[0].name, 'Claim');
      assert.deepEqual(changes(await look()), { 'design-1': 'same', 'flow-1': 'same' });
      store.saveDesign('design-1', { ...store.loadStoredDesign('design-1'), name: 'Report, better' });
      view = await look();
      assert.equal(changes(view)['design-1'], 'changed-here');
      await team.saveToTeamFolder(view, ['design-1']);
      // Back at the first person's.
      map.clear(); first.forEach((value, key) => map.set(key, value));
      view = await look();
      assert.equal(changes(view)['design-1'], 'changed-there');
      await assert.rejects(team.getFromTeamFolder(view, ['design-1'], async () => { throw new Error('disk full'); }), /Nothing was brought in/);
      assert.equal(store.loadStoredDesign('design-1').name, 'Report');
      assert.deepEqual(await team.getFromTeamFolder(view, ['design-1'], async () => undefined), { got: 1, load: true, failed: [] });
      assert.equal(store.loadStoredDesign('design-1').name, 'Report, better');
      assert.equal(store.listVersions('design-1').length, 0); // not changed here: the older one is in Git
      // Deleted in Git: offered again here, never deleted here.
      rmSync(path.join(root, 'designs'), { recursive: true });
      view = await look();
      assert.equal(changes(view)['design-1'], 'gone-there');
      assert.ok(!team.startsTicked(view.rows.find(row => row.id === 'design-1')!));
      assert.ok(existsSync(path.join(root, 'case-types')));
      team.stopListing(view.folder, view.rows.find(row => row.id === 'design-1')!);
      assert.equal((await look()).rows.find(row => row.id === 'design-1')!.quiet, true);
      store.saveDesign('design-1', { ...store.loadStoredDesign('design-1'), name: 'Changed again' });
      assert.equal((await look()).rows.find(row => row.id === 'design-1')!.quiet, undefined);
    } finally { globalThis.fetch = real; }
  });
});

/** One person's browser on a folder, with the page's calls going to a real server. */
async function person(run: (root: string, look: () => Promise<Extract<import('./team-folder.ts').TeamAnswer, { state: 'on' }>>, file: (kind: import('./team-folder-server.ts').TeamKind, id: string, name: string, data: unknown) => void) => Promise<void>) {
  const root = folder();
  map.clear();
  await serving(root, async base => {
    const real = globalThis.fetch;
    globalThis.fetch = ((url: string, init?: RequestInit) => real(`${base}${String(url).replace('/team-folder', '/')}`, init)) as typeof fetch;
    try {
      await run(root, async () => { const answer = await team.lookAtTeamFolder(); assert.equal(answer.state, 'on'); return answer as Extract<typeof answer, { state: 'on' }>; },
        (kind, id, name, data) => { const was = server.readTeamFolder(root).items.find(entry => entry.id === id)?.sha ?? ''; assert.equal(server.writeTeamFolder(root, [{ id, kind, name, data, was }]).saved.length, 1); });
    } finally { globalThis.fetch = real; }
  });
}
const noBackup = async () => undefined;
const { CUSTOM_FORMAT, parseCustom } = await import('./custom-components.ts');
const library = await import('./component-library.ts');
const kits = await import('./design-kits.ts');
const part = (markup: string) => parseCustom({ format: CUSTOM_FORMAT, id: 'part-0001', name: 'Part', kind: 'template', markup, settings: [] });

test('a library component is shared, and new code from the team is never approved nor shown as approved', () => person(async (_root, look, file) => {
  library.saveDraft(part('<p>Mine</p>'), {});
  let view = await look();
  assert.equal(view.rows[0].change, 'new-here');
  await team.saveToTeamFolder(view, ['part-0001']);
  assert.equal((await look()).rows[0].change, 'same');
  library.approve('part-0001', {});
  assert.equal((await look()).rows[0].change, 'same'); // approving is personal
  file('library', 'part-0001', 'Part', { ...part('<p>Theirs</p>'), status: 'approved' });
  view = await look();
  assert.equal(view.rows[0].change, 'changed-there');
  assert.equal((await team.getFromTeamFolder(view, ['part-0001'], noBackup)).got, 1);
  const [entry] = library.listLibrary();
  assert.match(JSON.stringify(entry.draft), /Theirs/);
  assert.match(JSON.stringify(entry.approved), /Mine/);
  assert.equal(library.statusOf(entry), 'draft');
  assert.equal((await look()).rows[0].change, 'same');
}));

test('a kit goes there and back unchanged', () => person(async (_root, look) => {
  const kit = kits.parseKit({ id: 'kit.with dots', name: 'Kit', theme: { theme: design('x').theme.theme } });
  kits.writePulledKits([{ id: kit.id, data: kit }]);
  const view = await look();
  assert.equal(view.rows[0].change, 'new-here');
  assert.deepEqual(await team.saveToTeamFolder(view, [kit.id]), { saved: 1, refused: [] });
  assert.equal((await look()).rows[0].change, 'same');
}));

test('a design inside a file that says its component is approved arrives as a draft; a redesign keeps its mark', () => person(async (_root, look, file) => {
  const made = { ...design('With code'), custom: { 'part-0001': { ...part('<p>x</p>'), status: 'approved' } } };
  file('design', 'design-9', 'With code', made);
  await team.getFromTeamFolder(await look(), ['design-9'], noBackup);
  assert.ok(!Object.values(store.loadStoredDesign('design-9').custom ?? {}).some(pkg => pkg.status === 'approved'));
  store.saveDesign('design-8', { ...design('Redesign'), origin: 'redesign' } as never);
  await look();
  file('design', 'design-8', 'Redesign', design('Redesign, mark removed'));
  await team.getFromTeamFolder(await look(), ['design-8'], noBackup);
  assert.equal((store.loadStoredDesign('design-8') as { origin?: string }).origin, 'redesign');
}));

test('changed here after looking: not replaced; changed on both sides: own version kept in History', () => person(async (_root, look, file) => {
  store.saveDesign('design-1', design('One'));
  await team.saveToTeamFolder(await look(), ['design-1']);
  file('design', 'design-1', 'Theirs', { ...design('One'), name: 'Theirs' });
  let view = await look();
  store.saveDesign('design-1', { ...store.loadStoredDesign('design-1'), name: 'Mine, just now' });
  const late = await team.getFromTeamFolder(view, ['design-1'], noBackup);
  assert.equal(late.load, false);
  assert.match(late.failed[0].reason, /changed here/);
  view = await look();
  assert.equal(view.rows[0].change, 'both');
  assert.equal((await team.getFromTeamFolder(view, ['design-1'], noBackup)).got, 1);
  assert.equal(store.loadStoredDesign('design-1').name, 'Theirs');
  assert.equal(store.listVersions('design-1')[0].design.name, 'Mine, just now');
}));

test('storage full halfway: what arrived is said, the rest is named, and the page is loaded again', () => person(async (_root, look, file) => {
  file('design', 'design-1', 'One', design('One'));
  file('flow', 'flow-1', 'Claim', flows.parseFlow({ id: 'flow-1', name: 'Claim', caseTypeID: 'A-B-Work-Claim', stages: [] }));
  const view = await look(), set = localStorage.setItem;
  localStorage.setItem = (key: string, value: string) => { if (key.includes('flows')) throw new Error('QuotaExceededError'); set(key, value); };
  try {
    const result = await team.getFromTeamFolder(view, ['design-1', 'flow-1'], noBackup);
    assert.deepEqual([result.got, result.load, result.failed.map(item => item.name)], [1, true, ['Claim']]);
    assert.match(result.failed[0].reason, /storage full/);
    localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    assert.equal((await look()).rows.length, 2); // looking still works
  } finally { localStorage.setItem = set; }
}));

test('"Stop listing" is no agreement: when the item is on both sides again, a person decides', () => person(async (root, look, file) => {
  const old = { ...design('One'), name: 'Old' }, one = () => look().then(view => ({ view, row: view.rows[0] }));
  // Edited here, deleted by the team, not listed any more, and then the old file comes back.
  store.saveDesign('design-1', old);
  await team.saveToTeamFolder((await one()).view, ['design-1']);
  store.saveDesign('design-1', { ...old, name: 'Mine' });
  rmSync(path.join(root, 'designs'), { recursive: true });
  let at = await one();
  assert.equal(at.row.change, 'gone-there');
  team.stopListing(at.view.folder, at.row);
  file('design', 'design-1', 'Old', old);
  assert.equal((await one()).row.change, 'both');
  // Deleted here, changed by the team, not listed any more, and then the old copy returns from a backup.
  await team.saveToTeamFolder((await one()).view, ['design-1']);
  store.deleteDesign('design-1');
  file('design', 'design-1', 'Theirs', { ...old, name: 'Theirs' });
  at = await one();
  assert.equal(at.row.change, 'gone-here');
  team.stopListing(at.view.folder, at.row);
  assert.equal((await one()).row.quiet, true);
  store.saveDesign('design-1', { ...old, name: 'Mine' });
  assert.equal((await one()).row.change, 'both');
}));

test('a file with a name the language itself uses as its ID is named, and the rest still works', () => {
  const root = folder();
  server.writeTeamFolder(root, [item('abcd-1234', 'Claim')]);
  for (const id of ['constructor', '__proto__', 'toString']) writeFileSync(path.join(root, 'designs', `z-${id}.json`), JSON.stringify({ formfetti: 1, kind: 'design', id, name: 'x', data: { a: 1 } }));
  assert.deepEqual([server.readTeamFolder(root).items.length, server.readTeamFolder(root).problems.length], [1, 3]);
});
