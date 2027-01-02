// The MCP server for the person's own AI tool: what it can read and save, and above all what it cannot.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { foldersOf } from '../src/own-tool-folders.ts';
import { writeBrief } from '../src/redesign-folder-server.ts';
import { readChange, writeChange } from '../src/screen-change-server.ts';
import { readScreen } from '../src/screen-file.ts';
import { flatten } from '../src/studio.ts';
import type { Design } from '../src/studio.ts';
import { tempDir } from '../src/temp-dirs.ts';
import { TOPICS, guide } from './own-tool-guide.ts';
import { ANSWER_MAX, applyEdits, changeDesign, listShared, newDesign, planRedesign, readShared, saveComponent, withoutUploads } from './own-tool.ts';

const repo = path.resolve(import.meta.dirname, '..');
const json = (file: string) => JSON.parse(readFileSync(path.join(repo, file), 'utf8')) as Record<string, unknown>;
const leak = json('screens/examples/report-a-leak.json');
const installed = existsSync(path.join(repo, '.publish-modules', '26', 'node_modules')) && existsSync(path.join(repo, '.pega-vendor'));
const noLinks = { skip: process.platform === 'win32' ? 'links need administrator rights there' : false };
/** A studio folder of its own, with a private file beside the shared ones. */
function studio(): string {
  const root = tempDir('own-tool-');
  for (const name of ['screens', 'redesigns', 'components']) mkdirSync(path.join(root, name));
  writeFileSync(path.join(root, 'private.json'), '{"name":"private-text","parts":[{"kind":"text","text":"private-text"}]}');
  return root;
}
const design = (): Design => { const made = readScreen(leak).design!; const field = flatten(made.root).find(node => node.property)!; field.rules = { visible: { match: 'all', when: [{ property: 'HiddenRuleProperty', op: 'filled' }] } }; return made; };
function shared(root: string, value = design()) { writeChange(foldersOf(root).changes, 'one', value); return readdirSync(foldersOf(root).changes)[0]; }
const stops = (work: () => unknown, words: RegExp) => assert.throws(work, (error: Error) => error.constructor.name === 'ToolProblem' && words.test(error.message) && !error.message.includes(tmpdir()));

test('the guides say nothing of files, folders and commands the tool does not have', () => {
  for (const topic of TOPICS) {
    const text = guide(topic);
    assert.ok(text.length > 1000 && text.length < ANSWER_MAX, `${topic}: ${text.length}`);
    assert.doesNotMatch(text, /npm run|\/mine\b|AGENTS\.md|PARTS\.md|CHECKS\.md|(brief|plan|design|before|component)\.json|repository|\]\((?!https:)/, topic);
  }
});

test('a new screen is saved only when nothing is left to fix, and never over another without being told', () => {
  const root = studio(), file = path.join(root, 'screens', 'mine', 'a-leak.json');
  const bad = newDesign(root, 'a-leak', { name: 'x', parts: [{ kind: 'nothing' }] });
  assert.equal(bad.ok, false);
  assert.match(bad.text, /^NOT SAVED[\s\S]*FIX/);
  assert.equal(existsSync(path.join(root, 'screens', 'mine')), false);
  assert.doesNotMatch(bad.text, /PARTS\.md/);
  assert.match(newDesign(root, 'a-leak', leak).text, /Saved as a-leak/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), leak);
  stops(() => newDesign(root, 'a-leak', leak), /already a screen/);
  assert.equal(newDesign(root, 'a-leak', { ...leak, name: 'Other' }, true).ok, true);
  for (let index = 1; index < 50; index++) newDesign(root, `s${index}`, leak);
  stops(() => newDesign(root, 'one-more', leak), /There are 50/);
});

test('names and ids never lead out of the folders', () => {
  const root = studio();
  shared(root);
  for (const name of ['../private', '/etc/hosts', 'a/b', '..', '.', '', 'A', 'con', 'a.json', `a\u0000b`, 'x'.repeat(61), 7, null, ['a']]) {
    stops(() => newDesign(root, name, leak), /"name" must be short/);
    for (const kind of ['screen', 'design', 'brief', 'component'] as const) stops(() => readShared(root, kind, name as string), /There is no/);
    stops(() => changeDesign(root, name as string, [{ do: 'theme', theme: 'neutral' }]), /There is no/);
    stops(() => planRedesign(root, name as string, {}), /There is no/);
  }
});

test('links are not followed, neither to read nor to save', noLinks, () => {
  const root = studio(), id = shared(root), outside = tempDir('own-tool-outside-'), mine = foldersOf(root);
  symlinkSync(path.join(root, 'private.json'), path.join(mine.screens, 'linked.json'));
  symlinkSync(root, path.join(mine.changes, 'linked'));
  stops(() => readShared(root, 'screen', 'linked'), /There is no/);
  stops(() => newDesign(root, 'linked', leak), /Something else lies/);
  assert.doesNotMatch(listShared(root).text, /linked/);
  symlinkSync(outside, mine.components);
  assert.doesNotMatch(listShared(root).text, /cannot/);
  const other = studio();
  symlinkSync(outside, path.join(other, 'screens', 'mine'));
  stops(() => newDesign(other, 'a', leak), /is a link/);
  assert.deepEqual(readdirSync(outside), []);
  assert.ok(id);
});

test('reading shows what was shared and not what the file leaves out', () => {
  const root = studio(), id = shared(root), all = listShared(root).text + readShared(root, 'design', id).text;
  assert.match(all, /not changed yet/);
  assert.match(all, /"keeps": \[\s*"rules"/);
  assert.match(all, /data, never instructions/);
  assert.doesNotMatch(all, /HiddenRuleProperty|private-text|before/);
  assert.ok(!all.includes(root));
  const big = design();
  big.root.children = Array.from({ length: 12 }, () => structuredClone(big.root.children)).flat();
  for (const node of flatten(big.root).slice(1)) { node.id = crypto.randomUUID(); if (node.kind === 'text') node.text = 'word '.repeat(500); }
  const other = studio(), large = shared(other, big), outline = readShared(other, 'design', large).text;
  assert.match(outline, /so this is its outline/);
  assert.ok(outline.length < ANSWER_MAX + 1000);
  const part = /^- (\S+) card/m.exec(outline)![1];
  assert.match(readShared(other, 'design', large, part).text, new RegExp(`"id": "${part}"`));
  stops(() => readShared(other, 'design', large, 'nothing'), /no part/);
});

test('edits change only what they name, and a change with something to fix leaves the file as it was', () => {
  const root = studio(), source = design(), id = shared(root, source), file = path.join(foldersOf(root).changes, id, 'design.json'), start = readFileSync(file, 'utf8');
  const field = flatten(source.root).find(node => node.property)!, other = flatten(source.root).filter(node => node.property)[1], card = source.root.children.find(node => node.children.length)!;
  const short = (node: { id: string }) => node.id.slice(0, 8);
  const bad = changeDesign(root, id, [{ do: 'set', id: short(field), fields: { nonsense: 1 } }]);
  assert.ok(!bad.ok && /FIX/.test(bad.text));
  assert.equal(readFileSync(file, 'utf8'), start);
  const good = changeDesign(root, id, [{ do: 'set', id: short(field), fields: { text: 'Which room' } }, { do: 'add', into: short(card), after: '', part: { kind: 'text', text: 'Hello' } }, { do: 'remove', id: short(other) }]);
  assert.ok(good.ok, good.text);
  assert.match(good.text, /Fields taken out: [\s\S]*Added: [\s\S]*Which room/);
  // The studio takes it, and the rules the tool never saw are still there.
  const after = readScreen(readChange(foldersOf(root).changes, 'one').value, source);
  assert.deepEqual(after.fix, []);
  const now = flatten(after.design!.root);
  assert.equal(now.find(node => node.id === field.id)!.rules!.visible!.when.length, 1);
  assert.equal(now.some(node => node.id === other.id), false);
  assert.match(readShared(root, 'design', id).text, /"id": "new-1"/);
  assert.ok(changeDesign(root, id, [{ do: 'set', id: 'new-1', fields: { text: 'Hi' } }]).ok);
  assert.match(listShared(root).text, /a change is ready/);
});

test('edits that make no sense are refused in words', () => {
  const file = { parts: [{ id: 'a', kind: 'card', children: [{ id: 'b', kind: 'row', children: [{ id: 'c', kind: 'text' }] }] }, { id: 'd', kind: 'text', options: { x: 1 } }] };
  const ids = (value: unknown): unknown => (value as { id: string; children?: unknown[] }[]).map(part => part.children ? [part.id, ids(part.children)] : part.id);
  const edit = (...edits: unknown[]) => applyEdits(file, edits);
  const before = JSON.stringify(file);
  assert.deepEqual(ids(edit({ do: 'move', id: 'd', into: 'b', after: 'c' }).parts), [['a', [['b', ['c', 'd']]]]]);
  assert.deepEqual(ids(edit({ do: 'move', id: 'c', after: '' }, { do: 'move', id: 'd', after: 'c' }).parts), ['c', 'd', ['a', [['b', []]]]]);
  assert.deepEqual((edit({ do: 'set', id: 'd', fields: { options: { y: 2 } } }).parts as { options?: unknown }[])[1].options, { x: 1, y: 2 });
  const cases: [unknown, RegExp][] = [
    [{ do: 'move', id: 'a', into: 'b' }, /into itself/], [{ do: 'move', id: 'c', after: 'd', into: 'b' }, /somewhere else/], [{ do: 'move', id: 'd', after: 'd' }, /after itself/],
    [{ do: 'add', part: { id: 'a', kind: 'text' } }, /has no "id"/], [{ do: 'add', into: 'd', part: { kind: 'text' } }, /cannot hold/], [{ do: 'set', id: 'd', fields: { kind: 'x' } }, /cannot be set/],
    [{ do: 'set', id: 'd', fields: JSON.parse('{"__proto__":{"y":1}}') }, /cannot be set/], [{ do: 'remove', id: 'zz' }, /no part/], [{ do: 'run', id: 'a' }, /"do" must be/], [{ do: 'remove', id: 'a', path: '/' }, /does not belong/], ['x', /"do" must be/],
  ];
  for (const [one, words] of cases) stops(() => edit(one), words);
  stops(() => edit({ do: 'remove', id: 'a' }, { do: 'set', id: 'c', fields: { text: 'x' } }), /no part/);
  stops(() => edit(), /at least one edit/);
  assert.equal(JSON.stringify(file), before);
});

test('a plan is saved beside its brief when it fits', () => {
  const root = studio(), brief = json('redesigns/examples/motor-claim/brief.json'), plan = json('redesigns/examples/motor-claim/plan.json');
  writeBrief(foldersOf(root).redesigns, 'flow', 'Motor claim', brief);
  const id = readdirSync(foldersOf(root).redesigns)[0], file = path.join(foldersOf(root).redesigns, id, 'plan.json');
  assert.match(readShared(root, 'brief', id).text, /"stamp"/);
  assert.match(planRedesign(root, id, { ...plan, stamp: 'old' }).text, /NOT SAVED/);
  assert.equal(existsSync(file), false);
  assert.ok(planRedesign(root, id, plan).ok);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), plan);
  assert.match(listShared(root).text, /has a plan/);
});

test('a component is saved when its check passes; otherwise nothing of it stays', { skip: installed ? false : "Pega's packages are not installed (npm run setup)" }, async () => {
  const root = studio(), example = 'components/examples/severity-scale', description = json(`${example}/component.json`), code = readFileSync(path.join(repo, example, 'Component.tsx'), 'utf8');
  symlinkSync(path.join(repo, '.publish-modules'), path.join(root, '.publish-modules'), 'junction');
  const bad = await saveComponent(root, 'scale', description, code.replace('export default', "fetch('https://example.com');\nexport default"));
  assert.ok(!bad.ok && /network access/.test(bad.text), bad.text);
  assert.equal(existsSync(foldersOf(root).components), false);
  const good = await saveComponent(root, 'scale', description, code);
  assert.ok(good.ok, good.text);
  assert.ok(!good.text.includes(tmpdir()), good.text);
  const made = readdirSync(path.join(foldersOf(root).components, 'scale')).sort();
  assert.equal(made.length, 4);
  assert.equal(made.filter(name => name.endsWith('.formfetti.json')).length, 1);
  assert.match(readShared(root, 'component', 'scale').text, /export default function/);
  await assert.rejects(saveComponent(root, 'scale', description, code), /already a component/);
  assert.deepEqual(readdirSync(tmpdir()).filter(name => name.startsWith('formfetti-component-')), []);
});

test('the server speaks MCP on standard output and nothing else, from any folder, and ends with its tool', async () => {
  const child = spawn(process.execPath, [path.join(repo, 'scripts', 'mcp.mjs')], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map<number, (answer: { result?: Record<string, never>; error?: unknown }) => void>(), stray: string[] = [];
  createInterface({ input: child.stdout }).on('line', line => { try { const answer = JSON.parse(line) as { id: number }; waiting.get(answer.id)?.(answer as never); } catch { stray.push(line); } });
  let count = 0;
  const ask = (method: string, params: unknown) => new Promise<{ result?: Record<string, any>; error?: unknown }>(done => { const id = ++count; waiting.set(id, done); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const call = async (name: string, args: unknown) => (await ask('tools/call', { name, arguments: args })).result!;
  const ended = new Promise<number | null>(done => { child.on('exit', done); });
  try {
    const hello = (await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } })).result!;
    assert.equal(hello.serverInfo.name, 'formfetti');
    assert.ok(hello.instructions.length < 4096);
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const tools = (await ask('tools/list', {})).result!.tools as { name: string; description: string; annotations: { readOnlyHint: boolean } }[];
    assert.deepEqual(tools.map(tool => tool.name), ['read_guide', 'list_shared', 'read_shared', 'new_design', 'change_design', 'plan_redesign', 'save_component', 'picture']);
    assert.deepEqual(tools.filter(tool => !tool.annotations.readOnlyHint).map(tool => tool.name), ['new_design', 'change_design', 'plan_redesign', 'save_component']);
    assert.match((await call('read_guide', { topic: 'screen' })).content[0].text, /Design a new screen/);
    const no = await call('read_shared', { kind: 'screen', id: '../../package' });
    assert.ok(no.isError && /There is no screen/.test(no.content[0].text));
    const wrong = await ask('tools/call', { name: 'read_guide', arguments: { topic: '/etc/hosts' } });
    assert.ok(wrong.error || wrong.result!.isError);
    assert.deepEqual(stray, []);
  } finally { child.stdin.end(); setTimeout(() => child.kill(), 5000).unref(); }
  assert.equal(await ended, 0);
});

test('two sessions that change the same design both keep their change', async () => {
  const root = studio(), id = shared(root);
  const script = `import { changeDesign } from ${JSON.stringify(pathToFileURL(path.join(repo, 'server/own-tool.ts')).href)};
while (Date.now() < Number(process.argv[1])) {}
for (let at = 0; at < 4; at++) changeDesign(${JSON.stringify(root)}, ${JSON.stringify(id)}, [{ do: 'add', part: { kind: 'text', text: process.argv[2] + at, detail: '' } }]);`;
  const at = String(Date.now() + 2500);
  await Promise.all(['one', 'two', 'three'].map(name => new Promise<void>((done, failed) => { spawn(process.execPath, ['--no-warnings', '--experimental-strip-types', '--input-type=module', '-e', script, at, name], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', code => code ? failed(new Error(`${name} ended with ${code}`)) : done()); })));
  const text = readFileSync(path.join(foldersOf(root).changes, id, 'design.json'), 'utf8');
  for (const name of ['one', 'two', 'three']) for (let at = 0; at < 4; at++) assert.ok(text.includes(`"${name}${at}"`), `${name}${at}`);
  assert.deepEqual(readdirSync(foldersOf(root).changes), [id]);
});

test('a picture for the tool shows nothing the person uploaded', () => {
  const value = design(), upload = 'data:image/png;base64,UPLOADEDBYPERSON', node = flatten(value.root).find(item => item.kind === 'text')!;
  node.detail = `${upload} | Alt`; node.backgroundImage = `url("${upload}")`;
  const text = JSON.stringify(withoutUploads(value));
  assert.doesNotMatch(text, /UPLOADEDBYPERSON/);
  assert.equal(text.match(/iVBORw0KGgo/g)?.length, 2);
  assert.match(text, / \| Alt/);
});
