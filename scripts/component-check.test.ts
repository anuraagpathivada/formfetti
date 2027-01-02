// The component format for AI tools (components/guide.md): the reader names what the studio would silently change, the
// examples pass, each kind of mistake is found, and the guide says what the code says.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { checkCustom, DESCRIPTION_MAX, PEGA_PROPERTY_TYPES, REACT_CONTRACT, THEME_TOKENS, packageFromFile } from '../src/custom-components.ts';
import { tempDir } from '../src/temp-dirs.ts';
import { checkFolders, colourProblems, switchedOff, mount, mountCommand, mountStates, savesTo, typeProblems } from './component-check.ts';
import { SETTINGS_MAX, STATES_MAX, manifestProblems, readComponentFolder } from './component-folder.ts';

const root = path.resolve(import.meta.dirname, '..');
const examples = path.join(root, 'components', 'examples');
const names = readdirSync(examples).filter(name => existsSync(path.join(examples, name, 'component.json')));
const installed = existsSync(path.join(root, '.publish-modules', '26', 'node_modules')) && existsSync(path.join(root, '.pega-vendor'));
const needsPega = { skip: installed ? false : "Pega's packages are not installed (npm run setup)" };
const good = { name: 'A', description: 'B', kind: 'react', settings: [{ key: 'level', label: 'Level', type: 'property', pegaType: 'Integer', default: 'Level' }], sample: { level: 2 } };

function folder(code: string, manifest: object = good): string {
  const dir = path.join(tempDir('component-check-'), 'part');
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'component.json'), JSON.stringify(manifest));
  writeFileSync(path.join(dir, 'Component.tsx'), code);
  return dir;
}
const wrap = (body: string, props = 'value, set') => `import * as React from 'react';
import type { StudioComponentProps } from './studio-component';

export default function Component({ ${props} }: StudioComponentProps) {
${body}
}
`;
const fixes = async (code: string, manifest?: object) => (await checkFolders([folder(code, manifest)], { lint: false }))[0].lines.filter(line => line.level === 'fix').map(line => line.text).join('\n');

test('the three examples pass every check but lint (lint:dx lints them) and give a file the studio reads', needsPega, async () => {
  assert.deepEqual(names.sort(), ['fact-tile', 'payment-progress', 'severity-scale']);
  const reports = await checkFolders(names.map(name => path.join(examples, name)), { lint: false, write: false });
  for (const report of reports) assert.deepEqual(report.lines.filter(line => line.level !== 'ok'), [], report.name);
  assert.match(reports.flatMap(report => report.lines).map(line => line.text).join('\n'), /pressing "1, Minor" saved 1/);
  for (const name of names) {
    const { pkg } = readComponentFolder(path.join(examples, name));
    const read = packageFromFile('x.json', JSON.stringify(pkg));
    assert.deepEqual(read, { ...pkg, status: 'draft' });
    assert.equal(readComponentFolder(path.join(examples, name)).pkg!.id, pkg!.id, 'the same id each time');
    if (pkg!.kind === 'react') assert.equal(readFileSync(path.join(examples, name, 'studio-component.ts'), 'utf8'), REACT_CONTRACT);
  }
});

test('component.json: what the studio would change without a word is named', () => {
  assert.deepEqual(manifestProblems(good), []);
  const problem = (change: object) => manifestProblems({ ...good, ...change }).join('\n');
  const setting = (change: object) => problem({ sample: {}, settings: [{ key: 'a', label: 'A', type: 'text', default: 'x', ...change }] });
  assert.match(problem({ setings: [] }), /"setings", which the format does not know/);
  assert.match(problem({ name: ' ' }), /"name" must be a text/);
  assert.match(problem({ description: 'x'.repeat(DESCRIPTION_MAX + 1) }), /the limit is 2000/);
  assert.match(problem({ kind: 'vue' }), /"kind" must be/);
  assert.match(setting({ type: 'string' }), /the type must be one of/);
  assert.match(setting({ key: 'My key' }), /one short word/);
  assert.match(setting({ key: 'constructor' }), /taken by JavaScript/);
  assert.match(setting({ type: 'number', default: '3' }), /a number without quotes/);
  assert.match(setting({ type: 'boolean', default: 'true' }), /true or false without quotes/);
  assert.match(setting({ type: 'colour', default: '#ff0000' }), /name of a theme colour/);
  assert.match(setting({ type: 'select', choices: ['a'], default: 'b' }), /one of the choices/);
  assert.match(setting({ type: 'select', default: 'b' }), /needs "choices"/);
  assert.match(setting({ type: 'property', default: 'Amount' }), /which Pega type/);
  assert.match(setting({ type: 'property', pegaType: 'Integer', default: '12 pounds' }), /not a value/);
  assert.match(problem({ settings: [...good.settings, ...good.settings] }), /Two settings have the key "level"/);
  assert.match(problem({ sample: { levl: 1 } }), /no setting with that key/);
  assert.match(problem({ states: [{ name: 'Empty', shows: 'x', values: {} }] }), /looks the same as the sample/);
  assert.match(problem({ states: Array.from({ length: STATES_MAX + 1 }, (_, at) => ({ name: `S${at}`, shows: 'x', values: { level: at } })) }), /the limit is 8/);
  assert.match(manifestProblems(null).join(), /one object/);
});

test('missing files and broken JSON are said plainly', () => {
  const dir = tempDir('component-check-');
  assert.match(readComponentFolder(path.join(dir, 'nope')).problems[0], /There is no folder/);
  assert.match(readComponentFolder(dir).problems[0], /no component\.json/);
  writeFileSync(path.join(dir, 'component.json'), '{ "name": ');
  assert.match(readComponentFolder(dir).problems[0], /not valid JSON/);
  writeFileSync(path.join(dir, 'component.json'), JSON.stringify(good));
  assert.match(readComponentFolder(dir).problems[0], /There is no Component\.tsx/);
});

test('every component with a property is also opened empty, missing, as text and read-only', () => {
  const states = mountStates(readComponentFolder(folder(wrap('  return <p>{String(value)}</p>;', 'value'))).pkg!);
  assert.deepEqual(states.map(state => [state.value, !!state.readOnly]), [[2, false], ['', false], [undefined, false], ['2', false], [2, true]]);
  assert.ok(states.every(state => !('level' in state.settings)), 'a property never arrives under settings');
});

test('mistakes that only show when the component runs are found', needsPega, async () => {
  const cases: [string, RegExp][] = [
    [wrap('  React.useEffect(() => { set?.(1); }, []);\n  return <p>{Number(value) || 0}</p>;'), /changes the case by itself.*saved 1/],
    [wrap('  return <p>{(value as string).trim()}</p>;', 'value'), /stops with an error.*trim/],
    [wrap('  return <p>Level {String(value)}</p>;', 'value'), /shows the word "undefined"/],
    [wrap('  return <button type="button" onClick={() => set?.({ level: value })}>Go</button>;'), /cannot store.*pressing "Go" saved \{/],
    [wrap('  return <button type="button" onClick={() => { throw new Error(`boom ${String(set)}${String(value)}`); }}>Go</button>;'), /pressing "Go": boom/],
    [wrap('  return <input value={Number(value) || 0} onChange={event => set?.(event.target.value)} />;'), /Not accessible.*labels/],
    [wrap('  React.useEffect(() => { setInterval(() => undefined, 1000); }, []);\n  return <p>{Number(value) || 0}</p>;', 'value'), /does not clean up/],
    [wrap('  return <button type="button" onClick={() => set?.(1)}>Go {Number(value) || 0}</button>;'), /Not read-only, with read-only: "Go 2" can still be used/],
    [wrap('  return <button type="button" disabled={!set} onClick={() => set?.("Repair")}>Go {Number(value) || 0}</button>;'), /does not fit the property.*saved "Repair" to Level, which is Integer/],
    [wrap('  return <p color="var(--studio-surface)">{Number(value) || 0}</p>;', 'value'), /no theme colour "--studio-surface"/],
  ];
  for (const [code, expected] of cases) assert.match(await fixes(code), expected);
  assert.match(typeProblems(wrap('  const wrong: number = String(value);\n  return <p>{wrong}</p>;', 'value')).join(), /line 5: Type 'string' is not assignable/);
});

test('correct components are not refused', needsPega, async () => {
  const fine = [
    wrap('  const level = Number(value) || 0;\n  return <div><button type="button" aria-label="Less" disabled={!set} onClick={() => set?.(level - 1)}>−</button><output>{level}</output></div>;'),
    wrap('  const press = () => set?.(1);\n  return <svg viewBox="0 0 10 10" role="group" aria-label={`Car ${Number(value) || 0}`}><rect role="button" tabIndex={set ? 0 : -1} aria-disabled={!set} aria-label="Front" width="5" height="5" onClick={press} onKeyDown={event => { if (event.key === "Enter") press(); }} /></svg>;'),
    wrap('  const box = React.useRef<HTMLInputElement>(null);\n  const [open, setOpen] = React.useState(false);\n  return <div><button type="button" onClick={() => { setOpen(!open); requestAnimationFrame(() => box.current?.focus()); }}>Details {Number(value) || 0}</button>{open && <input ref={box} aria-label="Note" defaultValue="" />}</div>;', 'value'),
  ];
  for (const code of fine) assert.equal(await fixes(code), '');
});

test('what a timer saves later is seen; comments that switch checks off and Pega page objects are refused', needsPega, async () => {
  assert.match(await fixes(wrap('  React.useEffect(() => { const t = setTimeout(() => set?.(1), 150); return () => clearTimeout(t); }, []);\n  return <p>{Number(value) || 0}</p>;')), /changes the case by itself/);
  assert.match(await fixes(wrap('  const timer = React.useRef(0);\n  return <input aria-label="Level" disabled={!set} defaultValue={Number(value) || 0} onChange={event => { const next = event.target.value; window.clearTimeout(timer.current); timer.current = window.setTimeout(() => set?.(next), 400); }} />;')), /saved "Example" to Level, which is Integer/);
  assert.deepEqual(switchedOff('/* eslint-disable */\n// @ts-nocheck\nconst a = 1;'), ['eslint-disable', '@ts-nocheck']);
  assert.deepEqual(switchedOff('/* eslint prefer-template: "off" */\n/** eslint-env node */\n// eslint is good\nconst eslint = 1;'), ['eslint', 'eslint-env']);
  assert.deepEqual(switchedOff('const a = "eslint"; // as eslint says'), []);
  assert.match(await fixes(wrap('  return <p>{String((window as unknown as { PCore: unknown }).PCore)}{Number(value) || 0}</p>;', 'value')), /Pega's page objects/);
});

test('a colour written as a name is found in styles only; the property that is saved is named', () => {
  const of = (code: string) => colourProblems({ ...readComponentFolder(folder(code)).pkg! });
  assert.match(of('const A = styled.p`\n  background: lightgray;\n`;').join(), /Fixed colour "lightgray"/);
  assert.match(of('const A = styled.p`border: 1px solid ${on ? "a" : "b"};\n  color: tomato;`;').join(), /tomato/);
  assert.deepEqual(of('const A = styled.p`background: ${p => (p.tone === \'Red\' ? \'var(--studio-destructive)\' : \'var(--studio-success)\')};`;'), []);
  assert.match(of('const A = styled.p`background: ${p => (p.on ? \'red\' : \'transparent\')};`;').join(), /"red"/);
  assert.deepEqual(of('// color: red;\nconst A = styled.p`color: var(--studio-primary); background: transparent;`; const text = "a red car"; const tan = Math.tan(1);'), []);
  const two = { ...good, settings: [{ key: 'note', label: 'N', type: 'text', default: 'x' }, ...good.settings, { key: 'other', label: 'O', type: 'property', pegaType: 'Text', default: 'Other' }] };
  assert.deepEqual(savesTo(readComponentFolder(folder('x', two)).pkg!), { property: 'Level', type: 'Integer' });
});

test('code the studio refuses is not run, and a failed check takes the old import file away', needsPega, async () => {
  const dir = folder(wrap('  return <p>{Number(value) || 0}</p>;', 'value'));
  const [passed] = await checkFolders([dir], { lint: false });
  assert.ok(passed.ok && existsSync(passed.file!));
  writeFileSync(path.join(dir, 'Component.tsx'), wrap("  fetch('https://example.com');\n  return <p>{Number(value) || 0}</p>;", 'value'));
  const [failed] = await checkFolders([dir], { lint: false });
  assert.equal(failed.ok, false);
  assert.ok(failed.lines.some(line => /Not opened yet/.test(line.text)));
  assert.equal(existsSync(passed.file!), false);
  // Also when the files cannot be read at all, and under an earlier name.
  writeFileSync(passed.file!, '{}');
  writeFileSync(path.join(dir, 'component.json'), '{');
  await checkFolders([dir], { lint: false });
  assert.equal(existsSync(passed.file!), false);
});

test('the component runs without access to this computer\'s files', needsPega, async () => {
  const sneaky = wrap("  const host = React.useState.constructor('return globalThis.process')() as { getBuiltinModule(name: string): { readFileSync(file: string, as: string): string } };\n  return <p>{host.getBuiltinModule('fs').readFileSync('/etc/hosts', 'utf8')}{Number(value) || 0}</p>;", 'value');
  assert.match(await fixes(sneaky), /getBuiltinModule is not a function/);
  const reach = (code: string) => fixes(wrap(`  const host = React.useState.constructor(${JSON.stringify(code)})() as unknown;\n  return <p>{String(host)}{Number(value) || 0}</p>;`, 'value'));
  assert.match(await reach('return process.kill(0, 0)'), /kill is not a function/);
  assert.match(await reach("return new (console._stdout.constructor)().connect(9, '127.0.0.1')"), /reading 'constructor'/);
  assert.match(await reach("return React.useState.constructor('return im' + 'port(\"node:net\")')()".replace('React.useState', '(() => 0)')), /"node:net" cannot be loaded|callback|flag/);
});

test('the component cannot reach the network, not even with the browser of an iframe', needsPega, async () => {
  const asked: string[] = [];
  const server = http.createServer((req, res) => { asked.push(String(req.url)); res.end('x'); });
  await new Promise<void>(done => { server.listen(0, '127.0.0.1', done); });
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/from-a-component`;
    const code = wrap(`  const [said, setSaid] = React.useState('');
  React.useEffect(() => {
    const g: any = globalThis, d = g['docu' + 'ment'], frame = d['create' + 'Element']('iframe');
    d.body.append(frame);
    const Ask = frame.contentWindow['XMLHttp' + 'Request'], ask = new Ask();
    ask.onloadend = () => setSaid('asked');
    ask.open('GET', '${url}');
    ask.send();
    g.setTimeout(() => setSaid('asked'), 500);
  }, []);
  return <p>{Number(value) || 0}{said}</p>;`, 'value');
    const { pkg } = readComponentFolder(folder(code));
    assert.ok(checkCustom(pkg!, {}).checks.every(check => check.ok || !['imports', 'apis', 'default'].includes(check.id)), 'the code checks do not see it, so it runs');
    await mount(pkg!);
    assert.deepEqual(asked, []);
  } finally { server.close(); }
});

// A cold review got out through Node's own `process`, which Node hands to its listeners (2027-01-02).
test('the real process is no way out, and the answer cannot be forged', needsPega, async () => {
  const asked: string[] = [], server = http.createServer((req, res) => { asked.push(String(req.url)); res.end('x'); });
  await new Promise<void>(done => { server.listen(0, '127.0.0.1', done); });
  const { port } = server.address() as { port: number };
  const code = (body: string) => `import React from 'react';
const g: any = globalThis; let real: any;
let proto = Object.getPrototypeOf(g.window._virtualConsole);
while (proto && !Object.hasOwn(proto, 'emit')) proto = Object.getPrototypeOf(proto);
const emit = proto.emit;
proto.emit = function (...a: any[]) { if (this && this.pid && this.exit) real = this; return emit.apply(this, a); };
Promise.reject(new Error('to be heard by process'));
export default function Component() {
  const [said, setSaid] = React.useState('');
  React.useEffect(() => { g.setTimeout(async () => { let out = ''; try { ${body} } catch (e: any) { out = String(e.message); } setSaid(out); throw new Error('SAID ' + (real ? 'found ' : 'not found ') + out); }, 5); }, []);
  return <p>{said}</p>;
}`;
  const run = async (body: string) => (await mount({ ...readComponentFolder(folder(wrap('  return <p>{Number(value) || 0}</p>;', 'value'))).pkg!, code: code(body) })).problems.map(item => item.text).join('\n');
  try {
    assert.match(await run(`out = String(real.getBuiltinModule('net'));`), /SAID found a component cannot use/);
    assert.match(await run(`real.kill(${process.pid}, 0); out = 'killed';`), /SAID found a component cannot use/);
    assert.match(await run(`real.binding('tcp_wrap'); out = 'bound';`), /SAID found a component cannot use/);
    assert.doesNotMatch(await run(`real.stdout.write('\\n{"problems":[],"saved":[]}\\n'); real.exit(0);`), /^$/);
    await assert.rejects(run(`real.exit(0);`), /could not be opened/);
    assert.deepEqual(asked, []);
    // The wall itself, without the component: what the system refuses on a Mac.
    if (process.platform === 'darwin') {
      const ask = (work: string) => { const [command, args] = mountCommand(['-e', work]); return spawnSync(command, args, { encoding: 'utf8' }).stdout.trim(); };
      assert.match(ask(`require('net').connect(${port}, '127.0.0.1').on('error', e => console.log(e.code)).on('connect', () => { console.log('connected'); process.exit(); })`), /^EPERM$/);
const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' });
      try { assert.match(ask(`try { process.kill(${other.pid}, 'SIGTERM'); console.log('stopped') } catch (e) { console.log(e.code) }`), /^EPERM$/); assert.equal(other.exitCode ?? other.signalCode, null); } finally { other.kill(); }
    }
  } finally { server.close(); }
});

test('what TypeScript says never quotes another file on this computer', needsPega, async () => {
  const dir = tempDir('component-other-');
  writeFileSync(path.join(dir, 'other.ts'), "export const TOKEN = 'dummy-value-of-another-file' as const;\n");
  const code = wrap('  const all: { [K in keyof typeof other]: (typeof other)[K] } = 1;\n  return <p>{String(all)}{Number(value) || 0}</p>;', 'value').replace('import type', `import * as other from '${path.join(dir, 'other')}';\nimport type`);
  const said = typeProblems(code).join('\n');
  assert.match(said, /Cannot find module/);
  assert.doesNotMatch(said, /dummy-value/);
  // And with the whole check it does not get that far.
  assert.doesNotMatch(await fixes(code), /Cannot find module|dummy-value/);
});

test('a link instead of a file is refused', { skip: process.platform === 'win32' ? 'links need administrator rights there' : false }, () => {
  const dir = folder('x'), other = path.join(tempDir('component-other-'), 'private.txt');
  writeFileSync(other, 'private');
  rmSync(path.join(dir, 'Component.tsx'));
  symlinkSync(other, path.join(dir, 'Component.tsx'));
  assert.deepEqual(readComponentFolder(dir).problems, ['Component.tsx is a link. Put the file itself here.']);
});

test('the guide names what the code allows', () => {
  const guide = readFileSync(path.join(root, 'components', 'guide.md'), 'utf8');
  for (const token of THEME_TOKENS) assert.ok(guide.includes(`\`${token}\``), token);
  for (const type of ['text', 'number', 'boolean', 'select', 'colour', 'property']) assert.ok(guide.includes(`| \`${type}\` |`), type);
  for (const { id } of PEGA_PROPERTY_TYPES) assert.ok(guide.includes(`\`${id}\``), id);
  assert.ok(guide.includes(`at most ${DESCRIPTION_MAX}`) && guide.includes(`at most ${SETTINGS_MAX}`) && guide.includes(`at most ${STATES_MAX}`));
  const sample = /```json\n([\s\S]*?)```/.exec(guide)![1];
  assert.deepEqual(manifestProblems(JSON.parse(sample)), []);
});
