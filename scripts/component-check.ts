/**
 * Checks a component kept as files (scripts/component-folder.ts, components/guide.md) and, when it passes, writes the
 * one file the studio imports. Used by the connection for the person's own AI tool (server/own-tool.ts): every line says what
 * to change, in plain words.
 * In order: the files, the studio's own checks, TypeScript, the component opened in every state (React 18), Pega's
 * component check, and Pega's lint for 25.1 and 26.1.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REACT_CONTRACT, THEME_TOKENS, checkCustom } from '../src/custom-components.ts';
import type { CustomPackage } from '../src/custom-components.ts';
import { lintPackage, parseLintReport } from '../src/pega-lint.ts';
import { themes } from '../src/themes.ts';
import { removeWorkspace, workspace } from '../server/publish-workspace.ts';
import { readComponentFolder } from './component-folder.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSIONS = ['25', '26'] as const;
const modulesOf = (version: string) => path.join(root, '.publish-modules', version, 'node_modules');
const colors = themes.find(theme => theme.id === 'neutral')!.colors as Record<string, string>;

export interface Line { level: 'ok' | 'fix' | 'note'; text: string }
export interface Report { folder: string; name: string; ok: boolean; lines: Line[]; file?: string }
export interface MountState { name: string; settings: Record<string, unknown>; value?: unknown; values: Record<string, unknown>; readOnly?: boolean }

/** The states a component is opened in: the sample, the author's own, and what Pega sends sooner or later anyway. */
export function mountStates(pkg: CustomPackage): MountState[] {
  const properties = pkg.settings.filter(setting => setting.type === 'property').map(setting => setting.key);
  const state = (name: string, own: Record<string, unknown>, change: (value: unknown) => unknown = value => value, readOnly = false): MountState => {
    const all = Object.fromEntries(pkg.settings.map(setting => [setting.key, own[setting.key] ?? pkg.sample[setting.key] ?? (setting.type === 'property' ? '' : setting.default)]));
    const values = Object.fromEntries(properties.map(key => [key, change(all[key])]));
    // Only real settings: in Pega a property never arrives under settings.
    return { name, settings: Object.fromEntries(Object.entries(all).filter(([key]) => !properties.includes(key))), ...(properties.length ? { value: values[properties[0]] } : {}), values, ...(readOnly ? { readOnly } : {}) };
  };
  return [
    state('the sample values', {}),
    ...(pkg.plan?.states ?? []).map(item => state(`the state "${item.name}"`, item.values, undefined, !!item.readOnly)),
    ...(properties.length ? [
      state('no value in Pega yet', {}, () => ''), state('a property Pega did not send', {}, () => undefined),
      state('numbers sent as text', {}, value => typeof value === 'number' || typeof value === 'boolean' ? String(value) : value),
      state('read-only', {}, undefined, true),
    ] : []),
  ];
}

/** The one property a component can save: its first property setting (StudioComponentProps.set). */
export function savesTo(pkg: CustomPackage): { property: string; type: string } | null {
  const first = pkg.settings.find(setting => setting.type === 'property');
  return first ? { property: String(first.default || first.key), type: first.pegaType ?? 'Text' } : null;
}

const CSS_COLOURS = new Set('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' '));
/** Theme mistakes the studio's own checks do not look for: a theme colour that does not exist (it would draw nothing) and
 *  a colour's name in a style. */
// Of an expression inside a style, only the texts it can give, not what it compares with: ${p => (p.tone === 'Red' ? 'a' : 'b')}.
const written = (style: string) => style.replace(/\$\{(.*?)\}/g, (_, code: string) => ` ${[...code.replace(/[!=]==?\s*(['"]).*?\1/g, ' ').matchAll(/(['"])(.*?)\1/g)].map(text => text[2]).join(' ')} `);
/** Comments that switch Pega's lint or TypeScript off: the check would say "passes" without having looked. */
export const switchedOff = (code: string): string[] => [...new Set([...code.matchAll(/\/[/*][\s*]*(eslint(?:-[a-z-]+)?)(?![\w-])|(eslint-disable(?:-next-line|-line)?|@ts-(?:nocheck|ignore|expect-error))/g)].map(match => match[1] ?? match[2]))];
export function colourProblems(pkg: CustomPackage): string[] {
  const source = (pkg.kind === 'react' ? pkg.code ?? '' : pkg.markup).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  const unknown = [...new Set([...source.matchAll(/var\(\s*--studio-([\w-]+)\s*[,)]/g)].map(match => match[1]))].filter(name => !(THEME_TOKENS as readonly string[]).includes(name));
  const named = [...source.matchAll(/(?:^|[\s;"'`{])(?:color|background|background-color|border|border-(?:top|right|bottom|left|color)|outline|outline-color|fill|stroke|box-shadow|accent-color|caret-color|stop-color)(?:\s*:\s*|=")((?:\$\{[^`\n]*?\}|[^;"`}\n])*)/gi)]
    .flatMap(match => written(match[1]).replace(/var\([^)]*\)/g, ' ').toLowerCase().match(/(?<![\w-])[a-z]+(?![\w-])/g) ?? []).filter(word => CSS_COLOURS.has(word));
  return [
    ...unknown.map(name => `There is no theme colour "--studio-${name}". Use one of: ${THEME_TOKENS.join(', ')}.`),
    ...[...new Set(named)].map(name => `Fixed colour "${name}": use a theme colour, such as var(--studio-muted).`),
  ];
}

interface MountResult { problems: { state: string; kind: string; text: string }[]; saved: { doing: string; value: unknown }[] }
/** On a Mac the system keeps the process off the network and away from other programs; Node's own switch for it comes with 25. */
const SEATBELT = '/usr/bin/sandbox-exec';
export const mountCommand = (args: string[], platform = process.platform): [string, string[]] => platform === 'darwin' && existsSync(SEATBELT)
  ? [SEATBELT, ['-p', '(version 1)(allow default)(deny network*)(deny signal)(deny process-fork)(deny file-write*)', process.execPath, ...args]] : [process.execPath, args];
/** What the component's process says is shown to people and to their tool: in words, and not without end. */
function readAnswer(text: string): MountResult {
  const said = JSON.parse(text) as Partial<MountResult>, short = (value: unknown, most: number) => String(value).slice(0, most);
  if (!Array.isArray(said.problems) || !Array.isArray(said.saved)) throw new Error('no answer');
  return { problems: said.problems.slice(0, 100).map(item => ({ state: short(item?.state, 120), kind: short(item?.kind, 20), text: short(item?.text, 600) })), saved: said.saved.slice(0, 3).map(item => ({ doing: short(item?.doing, 120), value: typeof item?.value === 'string' ? short(item.value, 200) : item?.value })) };
}
/** Opens the component in its own process with read access to the installed packages and nothing else. */
export function mount(pkg: CustomPackage, timeout = 60_000): Promise<MountResult> {
  const modules = realpathSync(modulesOf('26'));
  const script = path.join(root, 'scripts', 'component-mount.mjs');
  const readable = [script, path.join(root, 'package.json'), ...[realpathSync(path.join(root, 'node_modules')), path.dirname(modules)].map(folder => path.join(folder, '*'))];
  const mark = randomUUID();
  return new Promise((resolve, reject) => {
    const [command, args] = mountCommand(['--no-warnings', '--permission', ...readable.map(item => `--allow-fs-read=${item}`), script]);
    const child = spawn(command, args, { cwd: root, env: process.platform === 'win32' && process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } as NodeJS.ProcessEnv : {} as NodeJS.ProcessEnv, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let failed = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ problems: [{ state: 'the sample values', kind: 'crash', text: `it did not finish in ${timeout / 1000} seconds: look for an endless loop` }], saved: [] }); }, timeout);
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { failed += chunk; });
    child.stdin.on('error', () => { /* it ended early: reported below */ });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      try { resolve(readAnswer((out.trim().split('\n').pop() ?? '').split(mark)[1] ?? '')); } catch { reject(new Error(`The component could not be opened: ${failed.trim().split('\n').slice(0, 3).join(' ') || `no answer (${signal ?? code})`}`)); }
    });
    child.stdin.end(JSON.stringify({ code: pkg.code, modules, root, theme: colors, states: mountStates(pkg), saves: savesTo(pkg), mark }));
  });
}

/** TypeScript with the version, React types and settings of Pega's builder. */
export function typeProblems(code: string): string[] {
  const modules = modulesOf('26');
  const dir = realpathSync(workspace(modules));
  try {
    const ts = createRequire(path.join(modules, 'anything.js'))('typescript') as typeof import('typescript');
    const file = path.join(dir, 'src', 'Component.tsx');
    writeFileSync(file, code);
    writeFileSync(path.join(dir, 'src', 'studio-component.ts'), REACT_CONTRACT);
    const options: import('typescript').CompilerOptions = {
      strict: true, noImplicitAny: false, noEmit: true, skipLibCheck: true, module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
      moduleResolution: ts.ModuleResolutionKind.Node10, jsx: ts.JsxEmit.ReactJSX, allowSyntheticDefaultImports: true, esModuleInterop: true, types: [],
    };
    // TypeScript quotes what it reads in its messages: it sees this workspace and the builder's packages, no other file.
    const host = ts.createCompilerHost(options), inside = [dir, realpathSync(modules)].map(folder => folder + path.sep);
    const mine = (name: string) => { const full = path.resolve(dir, name) + path.sep; return inside.some(folder => full.startsWith(folder)); };
    const { fileExists, readFile, getSourceFile, directoryExists, getDirectories } = host;
    Object.assign(host, {
      getCurrentDirectory: () => dir,
      fileExists: (name: string) => mine(name) && fileExists.call(host, name),
      readFile: (name: string) => mine(name) ? readFile.call(host, name) : undefined,
      getSourceFile: (name: string, ...rest: [never]) => mine(name) ? getSourceFile.call(host, name, ...rest) : undefined,
      directoryExists: (name: string) => mine(name) && !!directoryExists?.call(host, name),
      getDirectories: (name: string) => mine(name) ? getDirectories?.call(host, name) ?? [] : [],
    });
    const program = ts.createProgram([file], options, host);
    const own = program.getSourceFile(file);
    if (!own) throw new Error('TypeScript could not read the component.');
    return ts.getPreEmitDiagnostics(program, own).filter(item => item.file === own).map(item => {
      const line = item.file!.getLineAndCharacterOfPosition(item.start ?? 0).line + 1;
      return `Component.tsx line ${line}: ${ts.flattenDiagnosticMessageText(item.messageText, ' ').slice(0, 300)}`;
    });
  } finally { removeWorkspace(dir); }
}

/** Pega's lint for one version, in its own process (ESLint works from its current folder), for all components at once. */
function lintAll(packages: readonly CustomPackage[], version: string): Promise<{ problems: string[][]; error?: string }> {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--no-warnings', '--experimental-strip-types', fileURLToPath(import.meta.url), '--lint', version], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let failed = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { failed += chunk; });
    child.stdin.on('error', () => { /* reported below */ });
    child.on('close', () => { try { resolve({ problems: JSON.parse(out.trim().split('\n').pop() ?? '') as string[][] }); } catch { resolve({ problems: [], error: failed.trim().split('\n').slice(0, 3).join(' ') || 'no answer' }); } });
    child.stdin.end(JSON.stringify(packages));
  });
}
async function lintChild(version: '25' | '26') {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { lintSamples } = await import('./lint-dx.ts');
  const samples = (JSON.parse(input) as CustomPackage[]).map((pkg, at) => ({ ...lintPackage(pkg, colors, `Check${at}x`), type: 'Template' }));
  const { report } = await lintSamples(samples, version);
  // ESLint names a file, then lists its problems: each component gets its own.
  const blocks = report.split(/\n(?=\S)/);
  const answer = samples.map(sample => parseLintReport(blocks.filter(block => block.split('\n')[0].includes(`/${sample.componentKey}/`) || block.split('\n')[0].includes(`\\${sample.componentKey}\\`)).join('\n'), sample.file)
    .map(problem => `Component.tsx ${problem.line ? `line ${problem.line}: ` : ''}${problem.message} (${problem.rule})`));
  console.log(JSON.stringify(answer));
}

const message = (error: Error) => error.message.replace(/\.+$/, '').slice(0, 300);
const KINDS: Record<string, string> = {
  crash: 'It stops with an error', react: 'React warns', opening: 'It changes the case by itself', access: 'Not accessible', value: 'Pega cannot store what it saves (only a text, a number, or true/false)', timer: 'It does not clean up', locked: 'Not read-only', type: 'The value does not fit the property. The first "property" in "settings" is the one that is saved: is it the right one? Seen', nowhere: 'It saves, but component.json has no "property" setting to save to. Seen', text: 'A missing value shows as text',
};

export const fileOf = (pkg: CustomPackage) => `${pkg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'component'}.formfetti.json`;

/** Checks the folders together (Pega's lint starts once per version) and writes each passing component's import file. */
export async function checkFolders(folders: readonly string[], options: { lint?: boolean; write?: boolean } = {}): Promise<Report[]> {
  const { lint = true, write = true } = options;
  const { checkSample } = await import('./check-components.ts');
  const reports: Report[] = [];
  const ready: { report: Report; pkg: CustomPackage }[] = [];
  const found = folders.map(folder => ({ folder, read: readComponentFolder(folder) }));
  for (const { folder, read } of found) {
    const report: Report = { folder, name: read.pkg?.name ?? path.basename(folder), ok: false, lines: [] };
    const add = (level: Line['level'], text: string) => { report.lines.push({ level, text }); };
    reports.push(report);
    read.problems.forEach(problem => add('fix', problem));
    read.advice.forEach(text => add('note', text));
    // An import file from an earlier, passing version must not be imported by mistake: it comes back only when this passes.
    if (write && existsSync(path.join(folder, 'component.json'))) for (const name of readdirSync(folder)) if (name.endsWith('.formfetti.json')) rmSync(path.join(folder, name), { force: true });
    if (!read.pkg) continue;
    add('ok', `The files: component.json and ${read.pkg.kind === 'react' ? 'Component.tsx' : 'template.html'} can be read.`);
    for (const check of checkCustom(read.pkg, colors).checks) if (!check.ok) add(check.severity === 'error' ? 'fix' : 'note', check.message);
    const said = report.lines.map(line => line.text).join(' ');
    colourProblems(read.pkg).filter(text => !/^Fixed colour "(.+?)"/.test(text) || !said.includes(`Colour name ${/"(.+?)"/.exec(text)![0]}`)).forEach(text => add('fix', text));
    const off = read.pkg.kind === 'react' ? switchedOff(read.pkg.code ?? '') : [];
    if (off.length) add('fix', `Remove ${off.join(', ')}: these comments switch a check off. Change the code it complains about instead.`);
    if (!report.lines.some(line => line.level === 'fix')) add('ok', "The studio's checks: safe, follows the theme, readable by screen readers.");
    ready.push({ report, pkg: read.pkg });
  }
  // Code the studio refuses (network, storage, other imports) is not compiled, linted or run here either.
  const runnable = ready.filter(({ pkg }) => pkg.kind === 'react').filter(({ pkg }) => checkCustom(pkg, colors).checks.every(check => check.ok || !['imports', 'apis', 'default'].includes(check.id)));
  const linted = lint && runnable.length ? Promise.all(VERSIONS.map(version => lintAll(runnable.map(({ pkg }) => pkg), version))) : Promise.resolve([]);
  const mounts = new Map<CustomPackage, MountResult>();
  for (const { pkg } of runnable) mounts.set(pkg, await mount(pkg).catch((error: Error): MountResult => ({ problems: [{ state: 'the sample values', kind: 'crash', text: message(error) }], saved: [] })));
  for (const { report, pkg } of ready) {
    const add = (level: Line['level'], text: string) => { report.lines.push({ level, text }); };
    if (pkg.kind === 'react') {
      const types = mounts.has(pkg) ? typeProblems(pkg.code ?? '') : [];
      types.slice(0, 12).forEach(text => add('fix', text));
      if (!types.length && mounts.has(pkg)) add('ok', "TypeScript: no errors with the settings of Pega's builder.");
      const result = mounts.get(pkg);
      if (!result) add('note', 'Not opened yet: fix the points above first, then run the check again.');
      else {
        result.problems.forEach(problem => add('fix', `${KINDS[problem.kind] ?? 'Problem'}, with ${problem.state}: ${problem.text}.`));
        if (!result.problems.length) add('ok', `Opened and used in ${mountStates(pkg).length} states, without an error.`);
        if (result.saved.length) add('ok', `It saves to the property ${savesTo(pkg)?.property}: ${result.saved.map(item => `${item.doing} saved ${JSON.stringify(item.value)}`).join('; ')}.`);
        else if (/\bset\b/.test((pkg.code ?? '').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')) && !result.problems.length) add('note', 'The code can save a value, but pressing and typing did not save one, so what it saves was not checked. Try it in the studio.');
      }
    }
    const pegaCheck = checkSample({ ...lintPackage(pkg, colors), type: 'Template' } as never).filter(item => item.status === 'FAIL');
    pegaCheck.forEach(item => add('fix', `Pega's component check: ${item.check}: ${item.detail}.`));
    if (!pegaCheck.length) add('ok', "Pega's component check passes.");
  }
  const lintResults = await linted;
  runnable.forEach(({ report }, at) => {
    const add = (level: Line['level'], text: string) => { report.lines.push({ level, text }); };
    lintResults.forEach((result, which) => { if (result.error) add('fix', `Pega's lint for ${VERSIONS[which]}.1 could not run: ${result.error}`); });
    const problems = [...new Set(lintResults.flatMap(result => result.problems[at] ?? []))];
    problems.forEach(text => add('fix', `Pega's lint: ${text}`));
    if (lintResults.length && !problems.length && lintResults.every(result => !result.error)) add('ok', "Pega's lint passes for 25.1 and 26.1.");
  });
  for (const { report, pkg } of ready) {
    report.ok = !report.lines.some(line => line.level === 'fix');
    const file = path.join(report.folder, fileOf(pkg));
    if (write && report.ok) { writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`); report.file = file; }
  }
  return reports;
}

// Pega's lint runs in a process of its own (lintAll): this file, started with --lint and the Pega version.
if (process.argv[2] === '--lint' && process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await lintChild(process.argv[3] === '25' ? '25' : '26');
