import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { partsGuide } from '../scripts/screen-guide.ts';
import { offline, readScreen, screenKinds, SCREEN_DEPTH_MAX } from './screen-file.ts';
import { readScreenFile, listScreens, SCREEN_FILES_MAX, screenFolderMiddleware } from './screen-folder-server.ts';
import { createDesign, containers, createNode, flatten, parseDesign } from './studio.ts';
import { needsStudioToken } from './studio-token.ts';
import { tempDir } from './temp-dirs.ts';
import { changeBase, changeFile, designStamp, nothingChanged } from './screen-change.ts';
import { readChange, writeChange } from './screen-change-server.ts';

const root = new URL('../screens/', import.meta.url);
const example = () => JSON.parse(readFileSync(new URL('examples/report-a-leak.json', root), 'utf8')) as Record<string, unknown> & { parts: Record<string, unknown>[] };
const input = { kind: 'input', text: 'Full name', detail: '', property: 'FullName' };
const fix = (parts: unknown, more: object = {}) => readScreen({ name: 'A screen', parts, ...more }).fix.join('\n');

test('the example and the one in the guide are ready, and make a design the studio can store', () => {
  const guide = readFileSync(new URL('guide.md', root), 'utf8');
  for (const value of [example(), JSON.parse(/```json\n(\{\n  "name"[\s\S]*?)```/.exec(guide)![1])]) {
    const reading = readScreen(value);
    assert.deepEqual(reading.fix, []);
    const design = parseDesign(JSON.parse(JSON.stringify(reading.design)));
    assert.equal(design.usedFor, 'step');
    assert.ok(flatten(design.root).some(node => node.property === 'LeakRoom' && node.required));
  }
});

test('PARTS.md is what the catalogue says today (npm run guide:screens)', () => {
  assert.equal(readFileSync(new URL('PARTS.md', root), 'utf8'), partsGuide());
});

test('every part works with the studio\'s own example words', () => {
  for (const kind of screenKinds) {
    const sample = createNode(kind);
    const reading = readScreen({ name: 'One part', parts: [{ kind, text: sample.text, detail: sample.detail, value: sample.value, options: sample.options }] });
    // Errors about the whole screen or a missing property are fine here; an unknown part or a lost one is not.
    assert.doesNotMatch(reading.fix.join('\n'), /no part|write its|skipped|ignored|dropped|unknown/i, kind);
    assert.equal(reading.drawing.length, 1);
  }
});

test('nothing is dropped or changed in silence', () => {
  assert.match(fix([{ ...input, lable: 'x' }]), /parts\[0\] \(input "Full name"\): there is no key "lable"/);
  assert.match(fix([input], { color: 'red' }), /no key "color"/);
  assert.match(fix([{ kind: 'combo', text: 'x' }]), /no part "combo"/);
  assert.match(fix([{ kind: 'free', children: [] }]), /row, column and card/);
  assert.match(fix([{ kind: 'custom' }]), /added in the studio/);
  assert.match(fix([{ ...input, options: { type: 'colour' } }]), /type/);
  assert.match(fix([{ ...input, options: { shiny: true } }]), /shiny/);
  assert.match(fix([{ ...input, property: 'full name' }]), /property/i);
  assert.match(fix([{ kind: 'heading', text: 'x', variant: 'huge' }]), /variant|huge/i);
  assert.match(fix([{ kind: 'badge', text: 'x', tone: 'pink' }]), /tone|pink/i);
  assert.match(fix([{ kind: 'text', text: 'x', variant: 'page' }]), /a text has no "variant"/);
  assert.match(fix([{ kind: 'stat', text: '4', detail: '', value: 3, tone: 'red' }]), /does not show a "tone"/);
  assert.match(fix([{ kind: 'row', columns: 9, children: [input] }]), /"columns" must be a whole number from 1 to 4/);
  assert.match(fix([{ ...input, children: [input] }]), /cannot hold other parts/);
  assert.match(fix([{ ...input, required: 'yes' }]), /true or false/);
  assert.match(fix([input], { theme: 'rainbow' }), /"theme" "rainbow" does not exist/);
  assert.match(fix([input], { for: 'field' }), /"for" must be/);
  assert.match(fix([{ kind: 'select', text: 'Room' }]), /write its "detail"/);
  assert.match(fix([{ kind: 'stat', text: '42', detail: 'Open' }]), /set its "value" \(change in %\).*use metric/);
  assert.match(fix([{ kind: 'gauge', text: 'Risk', detail: '' }]), /option "reading"/);
  assert.match(fix([{ ...input, options: { sensitive: 'yes' } }]), /sensitive/);
  assert.match(fix([{ ...input, text: 'Full\u202Ename' }]), /invisible/);
  assert.match(fix([{ kind: 'list', text: 'Cases', detail: 'a', source: { dataPage: 'CaseList' } }]), /name of a data page/);
  const deep = (depth: number): object => depth ? { kind: 'card', children: [deep(depth - 1)] } : input;
  assert.match(fix([deep(SCREEN_DEPTH_MAX + 1)]), /too deep/);
  assert.match(fix(Array.from({ length: 301 }, () => input)), /at most 300 parts/);
});

test('a value of any kind is an answer, never a crash', () => {
  for (const value of [null, 3, 'x', [], {}, { name: 'x' }, { name: 3, parts: 'x' }, { name: 'x', parts: [null, 3, [], { kind: 'toString' }, { kind: '__proto__' }, { kind: 'row', children: {} }, { kind: 'list', source: [], record: 3, options: [] }] }]) {
    const reading = readScreen(value);
    assert.ok(reading.fix.length);
    assert.equal(reading.design, undefined);
  }
});

test('what the Pega checks would repair in the studio is named instead', () => {
  const value = example();
  value.parts.push({ kind: 'button', text: 'Submit' });
  const reading = readScreen(value);
  assert.match([...reading.fix, ...reading.note].join('\n'), /button "Submit"/);
});

test('a finding names the part it is about, also deep inside', () => {
  const value = example(), row = (value.parts[1].children as { children: Record<string, unknown>[] }[])[1];
  delete row.children[1].property;
  assert.match(readScreen(value).note.join('\n'), /parts\[1\]\.children\[1\]\.children\[1\] \(date "First noticed"\)/);
});

// ---- The folder and the command --------------------------------------------------------------------------------------

test('the folder is only read: links, broken and large files are named, and nothing is quoted', { skip: process.platform === 'win32' }, () => {
  const base = tempDir('screens-'), mine = path.join(base, 'mine');
  assert.deepEqual(listScreens(mine), { files: [], more: 0 });
  assert.ok(!existsSync(mine));
  mkdirSync(mine);
  writeFileSync(path.join(base, 'secret.json'), '{"secret":1}');
  symlinkSync(path.join(base, 'secret.json'), path.join(mine, 'link.json'));
  writeFileSync(path.join(mine, 'good.json'), `\uFEFF${JSON.stringify(example())}`);
  writeFileSync(path.join(mine, 'broken.json'), 'API_KEY=abc');
  writeFileSync(path.join(mine, 'large.json'), ' '.repeat(1024 * 1024 + 1));
  writeFileSync(path.join(mine, 'notes.txt'), 'x');
  const found = Object.fromEntries(listScreens(mine).files.map(item => [item.file, item]));
  assert.deepEqual(Object.keys(found).sort(), ['broken.json', 'good.json', 'large.json', 'link.json']);
  assert.match(found['link.json'].problem!, /link/);
  assert.match(found['large.json'].problem!, /larger/);
  assert.match(found['broken.json'].problem!, /not valid JSON/);
  assert.doesNotMatch(JSON.stringify(found), /secret|API_KEY/);
  symlinkSync(mine, path.join(base, 'linked'));
  assert.throws(() => listScreens(path.join(base, 'linked')), /is a link/);
  for (let index = 0; index < SCREEN_FILES_MAX; index++) writeFileSync(path.join(mine, `s${index}.json`), '{}');
  assert.equal(listScreens(mine).more, 4);
});

test('only the studio page with the studio key gets to the folder, and only to read', () => {
  assert.ok(needsStudioToken('GET', '/screen-folder'));
  const handler = screenFolderMiddleware(path.join(tempDir('screens-'), 'mine'));
  const call = (method: string, headers: Record<string, string>) => { const res = { statusCode: 0, setHeader() {}, end() {} }; handler({ method, url: '/', headers } as never, res as never); return res.statusCode; };
  const page = { host: '127.0.0.1:5173', 'x-studio-screens': '1' };
  assert.equal(call('GET', page), 200);
  assert.equal(call('GET', { host: '127.0.0.1:5173' }), 403);
  assert.equal(call('GET', { ...page, host: 'evil.example' }), 403);
  assert.equal(call('GET', { ...page, origin: 'https://evil.example' }), 403);
  assert.equal(call('POST', { ...page, origin: 'http://127.0.0.1:5173' }), 405);
});

test('the guide names what a part can hold', () => {
  const guide = partsGuide();
  for (const kind of screenKinds) assert.match(guide, new RegExp(`- \`${kind}\`${containers.has(kind) ? ' \\(holds parts\\)' : ' \\*\\*'}`), kind);
});

test('nothing is rounded, cut, left out or ignored in silence', () => {
  const fixes = (part: object, more: object = {}) => readScreen({ name: 'T', parts: [part], ...more }).fix.join('\n');
  const text = { text: 'A', detail: '' };
  assert.match(fixes({ kind: 'richtext', ...text, options: { rows: 999 } }), /parts\[0\].*option "rows" must be a whole number from/);
  assert.match(fixes({ kind: 'richtext', ...text, options: { rows: 4.6 } }), /option "rows"/);
  assert.match(fixes({ kind: 'input', ...text, options: { typ: 'email' } }), /parts\[0\].*"typ" does not exist on a input/);
  assert.match(fixes({ kind: 'input', ...text, options: { type: 'mail' } }), /must be one of text/);
  const table = { kind: 'datatable', text: 'A', detail: 'A\nB' }, page = { dataPage: 'D_List', fields: ['pyID'], labels: ['ID'] };
  assert.equal(fixes({ ...table, source: page }), '');
  assert.match(fixes({ ...table, source: { ...page, fields: Array.from({ length: 14 }, (_, index) => `F${index}`) } }), /14 entries; at most 12/);
  assert.match(fixes({ ...table, source: { ...page, fields: [''] } }), /empty name/);
  assert.match(fixes({ ...table, source: { ...page, labels: ['x'.repeat(81)] } }), /at most 80/);
  assert.match(fixes({ kind: 'datatable', text: 'A', source: page }), /write its "detail"/);
  for (const extra of [{ required: true }, { value: 5 }, { columns: 3 }, { property: 'Name' }]) assert.match(fixes({ kind: 'text', ...text, ...extra }), /Take it out|has no "columns"/, JSON.stringify(extra));
  assert.match(fixes({ kind: 'stepper', text: 'A', detail: 'One\nTwo', value: 99 }), /whole number from 1 to 10/);
  assert.match(fixes({ kind: 'link', text: 'A', detail: 'javascript:alert(1)' }), /not an address/);
  assert.match(fixes({ kind: 'image', text: 'A', detail: 'http://x.example/a.png' }), /starts with https/);
  assert.equal(fixes({ kind: 'link', text: 'A', detail: 'action:pyUpdateCaseDetails' }), '');
  assert.ok(readScreen({ name: 'T', parts: Array.from({ length: 400_000 }, () => 1) }).fix.length <= 61);
});

test('what a screen loads from the internet is named, and its picture loads nothing', () => {
  const reading = readScreen({ name: 'T', parts: [{ kind: 'image', text: 'A', detail: 'https://pictures.example/a.png' }, { kind: 'lightbox', text: 'B', detail: 'One | https://films.example/b.png' }, { kind: 'map', text: 'C', detail: '51.5, -0.1', options: { live: true } }] });
  assert.deepEqual(reading.fix, []);
  assert.deepEqual(reading.hosts, ['https://pictures.example/a.png', 'https://films.example/b.png', 'openstreetmap.org']);
  const quiet = JSON.stringify(offline(reading.design!));
  assert.doesNotMatch(quiet, /https:|"live":true/);
  assert.match(JSON.stringify(reading.design), /pictures\.example/);
});

test('a number JSON cannot hold and a repeated key are refused for the command and the studio alike', () => {
  const file = path.join(tempDir('screens-'), 'a.json');
  const problem = (json: string) => { writeFileSync(file, json); return readScreenFile(file).problem ?? ''; };
  assert.match(problem('{"name":"T","parts":[{"kind":"progress","value":1e999}]}'), /too large/);
  assert.match(problem('{"name":"T","parts":[{"kind":"text","text":"a","text":"b"}]}'), /"text" is written twice/);
  assert.equal(problem('{"name":"T: {\\"a\\"","parts":[{"kind":"text","text":"a"},{"kind":"text","text":"text"}]}'), '');
});

/** A design with things its file does not show. */
function rich() {
  const design = readScreen(example()).design!;
  const field = flatten(design.root).find(node => node.property === 'LeakRoom')!;
  Object.assign(field, { color: '#123456', helper: 'Where is the water?', rules: { visible: { match: 'all', when: [{ property: 'LeakNoticedOn', op: 'filled' }] } } });
  const canvas = createNode('free'); canvas.children = [createNode('badge')]; design.root.children.push(canvas);
  const card = design.root.children.find(node => node.kind === 'card')!;
  card.record = { dataPage: 'D_Leak', parameters: '{"ID":"@P .pyID"}', mode: 'single', limit: 1, sample: '{"Name":"A real person"}' };
  return parseDesign(design);
}
type Part = Record<string, unknown> & { id?: string; kind: string; children?: Part[] };
const file = (design: ReturnType<typeof rich>) => JSON.parse(JSON.stringify(changeFile(design))) as { parts: Part[]; [key: string]: unknown };
const every = (parts: Part[]): Part[] => parts.flatMap(part => [part, ...every(part.children ?? [])]);
const shownAs = (parts: Part[], property: string) => every(parts).find(part => part.property === property)!;

test('a design written to a file and not touched comes back exactly the same', () => {
  const design = rich(), reading = readScreen(file(design), design);
  assert.deepEqual(reading.fix, []);
  assert.deepEqual(reading.design, design);
  assert.ok(nothingChanged(reading.changes!));
  // The same for every part there is, with the studio's own example content.
  for (const kind of [...screenKinds, 'free'] as const) {
    const one = structuredClone(design); one.root.children = [createNode(kind)];
    const back = readScreen(file(parseDesign(one)), parseDesign(one));
    assert.deepEqual(back.fix, [], kind); assert.deepEqual(back.design, parseDesign(one), kind);
  }
});

test('a changed part keeps what the file does not show', () => {
  const design = rich(), value = file(design), field = shownAs(value.parts, 'LeakRoom');
  assert.deepEqual(field.keeps, ['rules', 'own colours', 'help text']);
  field.text = 'Which room'; field.required = false;
  const reading = readScreen(value, design), before = flatten(design.root).find(node => node.property === 'LeakRoom')!, after = flatten(reading.design!.root).find(node => node.id === before.id)!;
  assert.deepEqual(after, { ...before, text: 'Which room', required: false });
  assert.deepEqual(reading.changes!.changed, ['Dropdown “Which room”: no longer required, text “Room” → “Which room”']); assert.equal(reading.changes!.rules.length, 1);
  // A key left out stays; null takes a connection away.
  delete field.detail; const card = value.parts.find(part => part.record)!; card.record = null;
  const next = readScreen(value, design).design!;
  assert.equal(flatten(next.root).find(node => node.id === before.id)!.detail, before.detail);
  assert.ok(!flatten(next.root).some(node => node.record));
});

test('moving, adding and taking out are told apart, and a lost field is named', () => {
  const design = rich(), value = file(design), field = shownAs(value.parts, 'LeakRoom');
  const parent = every(value.parts).find(part => part.children?.includes(field))!;
  parent.children = parent.children!.filter(part => part !== field);
  const lost = readScreen(structuredClone(value), design);
  assert.match(lost.changes!.lostFields.join(), /LeakRoom/); assert.equal(lost.changes!.added.length, 0);
  value.parts.push(field, { kind: 'text', text: 'New words', detail: '' } as Part);
  const moved = readScreen(value, design);
  assert.deepEqual(moved.fix, []);
  assert.deepEqual(moved.changes!.lostFields, []);
  assert.equal(moved.changes!.moved.length, 1); assert.equal(moved.changes!.added.length, 1);
  assert.ok(flatten(moved.design!.root).find(node => node.property === 'LeakRoom')!.rules);
});

test('a change that would lose or double something is refused', () => {
  const design = rich(), broken = (edit: (value: ReturnType<typeof file>) => void) => { const value = file(design); edit(value); const reading = readScreen(value, design); assert.equal(reading.design, undefined); return reading.fix.join('\n'); };
  assert.match(broken(value => { value.parts.push(value.parts[0]); }), /in the file twice/);
  assert.match(broken(value => { value.parts[0].id = 'nope'; }), /no part with the id/);
  assert.match(broken(value => { shownAs(value.parts, 'LeakRoom').kind = 'input'; }), /To replace it/);
  assert.match(broken(value => { shownAs(value.parts, 'LeakRoom').keeps = []; }), /keeps/);
  assert.match(broken(value => { value.parts.at(-1)!.children = []; }), /changed in the studio/);
  assert.match(broken(value => { value.name = 'Other'; }), /"name" cannot be changed/);
  assert.match(broken(value => { value.parts.push({ kind: 'input', detail: '', property: 'X' } as Part); }), /write its "text"/);
  assert.match(broken(value => { const card = value.parts.find(part => part.children?.length)!; const child = card.children![0]; delete card.children; value.parts.push(child); }), /twice/);
});

test('the file and the design beside it hold no record of a case; the studio\'s folder is never left', () => {
  const design = rich();
  assert.doesNotMatch(JSON.stringify([changeFile(design), changeBase(design)]), /A real person/);
  const root = tempDir('screen-change'), mine = path.join(root, 'mine'), changes = path.join(mine, 'changes');
  assert.deepEqual(readChange(changes, 'one'), { folder: '' });
  const wrote = writeChange(changes, 'one', design);
  assert.match(wrote.folder, /^screens\/mine\/changes\/[a-z0-9-]+$/);
  const found = readChange(changes, 'one');
  assert.equal(found.stamp, designStamp(design)); assert.deepEqual(readScreen(found.value, design).design, design);
  assert.equal(writeChange(changes, 'one', { ...design, name: 'Renamed' }).folder, wrote.folder);
  const other = path.join(root, 'elsewhere.json'); writeFileSync(other, '{}');
  const folder = path.join(changes, wrote.folder.split('/').pop()!);
  rmSync(path.join(folder, 'design.json')); symlinkSync(other, path.join(folder, 'design.json'));
  assert.match(readChange(changes, 'one').problem!, /link/);
  assert.throws(() => writeChange(changes, 'one', design), /link/);
  assert.equal(readFileSync(other, 'utf8'), '{}');
});

test('one key inside a source or a record changes that key alone, and is named', () => {
  const design = rich(), table = createNode('datatable'), card = design.root.children.find(node => node.kind === 'card')!;
  table.source = { ...table.source!, dataPage: 'D_List', fields: ['pyID'], labels: ['ID'], limit: 10, parameters: '{"n":5,"z":null}' };
  card.record = { ...card.record!, mode: 'repeat', limit: 5, parameters: '{"n": 5}' };
  design.root.children.push(table);
  const base = parseDesign(design), value = file(base), part = value.parts.at(-1)!, shown = value.parts.find(item => item.record)!;
  (part.source as Record<string, unknown>).limit = 11; shown.record = { dataPage: 'D_Leak', limit: 6 };
  const reading = readScreen(value, base);
  assert.deepEqual(reading.fix, []);
  const was = (id: string) => flatten(base.root).find(node => node.id === id)!, now = (id: string) => flatten(reading.design!.root).find(node => node.id === id)!;
  assert.deepEqual(now(table.id).source, { ...was(table.id).source, limit: 11 });
  assert.deepEqual(now(card.id).record, { ...was(card.id).record, limit: 6 });
  assert.match(reading.changes!.changed.join('\n'), /data page limit 10 → 11/);
  (part.source as Record<string, unknown>).parameters = { n: 6, z: null };
  assert.equal(readScreen(value, base).design!.root.children.at(-1)!.source!.parameters, '{"n":6,"z":null}');
});

test('where an answer goes is listed first, and nothing with a property goes unnamed', () => {
  const design = rich(), value = file(design), fields = every(value.parts).filter(part => part.property);
  for (const field of fields) field.name = `Renamed ${String(field.property)}`;
  fields.at(-1)!.property = 'Other.Account';
  value.parts.push({ kind: 'card', children: [{ kind: 'input', text: 'Iban', detail: '', property: 'Iban', required: true }] } as Part);
  const list = readScreen(value, design).changes!;
  assert.match(list.changed[0], /: property “.*” → “Other\.Account”/);
  assert.ok(list.added.some(line => /\.Iban, required/.test(line)));
  const own = structuredClone(design), part = createNode('custom'); Object.assign(part, { property: 'HeatLevel', required: true }); own.root.children.push(part);
  const base = parseDesign(own), without = file(base);
  assert.match(String(without.parts.at(-1)!.keeps), /\.HeatLevel/);
  without.parts.pop();
  assert.match(readScreen(without, base).changes!.lostFields.join(), /\.HeatLevel/);
});

test('an address that loads by itself cannot carry a value of the case', () => {
  for (const part of [{ kind: 'image', text: 'A', detail: 'https://x.example/a.png?n={.Name}' }, { kind: 'video', text: 'A', detail: 'https://x.example/{.Name}' }, { kind: 'lightbox', text: 'A', detail: 'Fine | https://x.example/a.png\nB | https://x.example/{.Name}' }])
    assert.match(readScreen({ name: 'T', parts: [part] }).fix.join(), /cannot hold \{ \}/, part.kind);
  const link = readScreen({ name: 'T', parts: [{ kind: 'link', text: 'A', detail: 'https://x.example/{.Name}' }] });
  assert.deepEqual(link.fix, []); assert.match(link.note.join(), /sends a value of the case/);
  // The person's own address stays what it is.
  const made = readScreen({ name: 'T', parts: [{ kind: 'image', text: 'A', detail: 'https://x.example/a.png' }] }).design!;
  made.root.children[0].detail = 'https://x.example/{.Name}';
  assert.deepEqual(readScreen(file(made), made).fix, []);
});

test('a live map is named however it is written, and only when it is new', () => {
  const map = { kind: 'map', text: 'Where', detail: '51.5, -0.1', options: { live: 'true' } };
  const made = readScreen({ name: 'T', parts: [map] });
  assert.deepEqual(made.hosts, ['openstreetmap.org']);
  const design = made.design!, value = file(design);
  assert.deepEqual(readScreen(value, design).hosts, []);
  value.parts.push({ kind: 'image', text: 'A', detail: 'https://pictures.example/a.png' } as Part);
  assert.deepEqual(readScreen(value, design).hosts, ['https://pictures.example/a.png']);
});

test('a large, deep or renamed design comes back', () => {
  const big = { ...createDesign('blank'), name: 'Big' }; big.root.children = Array.from({ length: 400 }, () => createNode('text'));
  let at = big.root; for (let depth = 0; depth < 11; depth++) { const card = createNode('card'); at.children.push(card); at = card; }
  for (const node of flatten(big.root)) if (node.kind === 'text') node.text = 'x'.repeat(3900);
  const design = parseDesign(big), changes = path.join(tempDir('screens-'), 'mine', 'changes');
  const answer = writeChange(changes, 'big', design);
  assert.equal(answer.problem, undefined);
  const renamed = { ...design, name: 'Another name' }, back = readChange(changes, 'big');
  assert.equal(back.stamp, designStamp(renamed));
  const reading = readScreen(back.value, renamed);
  assert.deepEqual(reading.fix, []); assert.deepEqual(reading.design, renamed);
});

test('names in Pega are shown whole, parameters one by one, and a data page in an option is never missed', () => {
  const design = rich(), table = createNode('datatable'), long = 'D_ClaimsForTheCurrentOperatorAndWorkGroup';
  table.source = { ...table.source!, dataPage: `${long}Open`, labels: ['One', '', 'Three'], parameters: '{"Status":"Open","Owner":"@P .pxCreateOperator","Limit":5}' };
  design.root.children.push(table, { ...createNode('select'), text: 'Country', property: 'Country' });
  const base = parseDesign(design), value = file(base), [listed, select] = value.parts.slice(-2), source = listed.source as Record<string, unknown>;
  source.dataPage = `${long}All`; source.parameters = { Status: 'Open', Owner: '@P .pxCreateOperator', Limit: 500 };
  select.options = { dataPageName: 'D_Secret', keyProperty: 'pyID' };
  value.parts.push({ kind: 'card', children: [{ kind: 'select', text: 'Region', detail: 'A\nB', property: 'Region', options: { dataPageName: 'D_Regions' } }, { kind: 'userref', text: 'Who', detail: '', options: { dataPage: 'D_Ops' } }] } as Part);
  const reading = readScreen(value, base), list = reading.changes!, lines = list.changed.join('\n');
  assert.deepEqual(reading.fix, [], 'an empty label that was there is no reason to stop');
  assert.ok(lines.includes(`“${long}Open” → “${long}All”`), lines);
  assert.match(lines, /parameter Limit 5 → 500/); assert.doesNotMatch(lines, /pxCreateOperator/);
  assert.match(lines, /“D_Secret”/);
  assert.match(list.added.join('\n'), /D_Regions/); assert.match(list.added.join('\n'), /D_Ops/);
});

test('null never reaches Pega as a word, and a new record says that it repeats', () => {
  const design = rich(), plain = createNode('card'); plain.name = 'Plain'; design.root.children.push(plain);
  const base = parseDesign(design), value = file(base), card = value.parts.at(-1)!;
  card.record = { dataPage: 'D_New', mode: 'repeat', parameters: { Ref: null } };
  assert.match(readScreen(value, base).fix.join(), /"parameters" must be/);
  card.record = { dataPage: 'D_New', mode: 'repeat', parameters: { Max: 5 } };
  const reading = readScreen(value, base);
  assert.deepEqual(reading.fix, []);
  assert.match(reading.changes!.changed.join(), /record name none → “D_New”.*mode.*“repeat”/);
  card.options = null; assert.match(readScreen(value, base).fix.join(), /"options" cannot be emptied/);
});

test('every new address is named, and an upload that goes', () => {
  const design = rich(), box = createNode('lightbox'), pic = createNode('image'); pic.detail = 'data:image/png;base64,iVBORw0KGgo='; box.detail = 'p0|https://h0.example/x.png';
  design.root.children.push(box, pic);
  const base = parseDesign(design), value = file(base), [boxed, pictured] = value.parts.slice(-2);
  boxed.detail = Array.from({ length: 14 }, (_, at) => `p${at}|https://h${at}.example/x.png`).join('\n'); pictured.detail = 'https://tracker.example/p.png?id=1';
  const reading = readScreen(value, base), lines = reading.changes!.changed.join('\n');
  assert.deepEqual(reading.fix, []); assert.equal(reading.hosts.length, 14);
  assert.match(lines, /h13\.example/); assert.match(lines, /\(uploaded picture\)” → “https:\/\/tracker\.example\/p\.png\?id=1”/);
});

test('where a click goes, long texts and changed choices are written so that the difference shows', () => {
  const design = rich(), card = createNode('card'), pick = createNode('select'), words = createNode('text');
  card.name = 'Promo'; card.options = { ...card.options, target: 'https://good.example/claims/overview/2026/list' };
  pick.text = 'Room'; pick.detail = 'Kitchen\nBathroom'; words.text = `${'Hello '.repeat(12)}one`;
  design.root.children.push(card, pick, words);
  const base = parseDesign(design), value = file(base), [carded, picked, worded] = value.parts.slice(-3);
  carded.options = { target: 'https://good.example.claims.overview.2026@evil.example/list' };
  picked.detail = 'Kitchen\nHall'; worded.text = `${'Hello '.repeat(12)}two`;
  value.parts.push({ kind: 'card', name: 'New', options: { target: 'https://evil.example/x' } });
  const reading = readScreen(value, base), lines = reading.changes!.changed.join('\n');
  assert.deepEqual(reading.fix, []);
  assert.match(lines, /@evil\.example\/list/);
  assert.match(lines, /new “Hall”; gone “Bathroom”/);
  assert.match(lines, /one” → “…[^”]*two”/);
  assert.match(reading.changes!.added.join(), /https:\/\/evil\.example\/x/);
});

test('a parameter that is called like a built-in is a new one', () => {
  const design = rich(), card = createNode('card'); design.root.children.push(card);
  const base = parseDesign(design), value = file(base), last = value.parts.at(-1)!;
  last.record = { dataPage: 'D_New', mode: 'single', parameters: { toString: null } };
  assert.match(readScreen(value, base).fix.join(), /"parameters" must be/);
});
