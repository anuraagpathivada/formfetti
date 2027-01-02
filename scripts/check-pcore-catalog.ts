/**
 * Pega's PCore / PConnect catalog as a gate (Pega's review item C8 "Every PCore
 * and PConnect method called appears in the API catalog", kit `review-component/references/checklist.md:16`).
 *
 * The catalog is copied verbatim from Pega's `@pega/custom-dx-components` 26.1.12 into
 * .pega-vendor/check/26/catalog (downloaded by scripts/fetch-pega-vendor.mjs) (plan item P1). Pega's rule: "Use only the methods documented in the catalog.
 * Treat anything else on `PCore` or `pConn` as unsupported" (kit `create-dx-component/references/pcore-pconnect-apis.md:8`).
 *
 * What it scans: the code that runs inside Pega or the runner (SCANNED below): src/runtime/*.tsx, the code strings the
 * publishers generate (src/pega-*.ts, src/studio.ts) and the runner's pega-runner/src/studio. Every member reached from
 * `PCore` / `window.PCore` / a PConnect (`getPConnect()`, `pConn`, `pConnect`) or from a sub-API they return
 * (`getActionsApi()`, `getAttachmentUtils()`, …, also through a `const x = …` alias) must be a documented method of that
 * receiver. Members of objects the catalog does not describe (results of data calls, constants) are not checked.
 * Not covered: option keys passed to a documented method (plan A14/A15: fixed by hand) and members of `getConstants()`
 * (case events now come from `getEvents().getCaseEvent()`, plan A4).
 *
 * FAIL: an undocumented method that is not on ALLOWED below, or an ALLOWED entry no code uses any more (remove it, so
 * the list shrinks as the plan's phases land).
 * Usage: node --experimental-strip-types scripts/check-pcore-catalog.ts [--json]
 */
import { vendorPath } from './fetch-pega-vendor.mjs';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
export const CATALOG_DIR = vendorPath('check', '26', 'catalog');

/**
 * Undocumented calls that ship today, each with the plan item that removes it or explains why it stays.
 * `replace`: the plan swaps it for a documented API (delete the entry in the same commit).
 * `keep`: Pega documents no resource for it. None today: the DX reads the plan keeps (A10 read, A11, A12) go through
 *   `PCore.getRestClient().invokeCustomRestApi`, which is documented, so they need no entry.
 * `unplanned`: found by this check (2026-11-28) and not documented yet; give each a documented use.
 */
export type Allowed = Record<string, { plan: string; kind: 'replace' | 'keep' | 'unplanned'; why: string }>;
export const ALLOWED: Allowed = {
  'ContextTreeManager.addFieldNode': { plan: 'none yet', kind: 'unplanned', why: 'rule checks that stop Submit (generated template + runner submitCheck); the catalog says mutation methods such as removeFieldNode "are invoked internally" (references/pcore-store-context-details.md:40)' },
  'ContextTreeManager.removeFieldNode': { plan: 'none yet', kind: 'unplanned', why: 'clean-up of the same rule checks (submitCheck)' },
  'PConnect.getComponent': { plan: 'none yet', kind: 'unplanned', why: "published templates draw Pega's own region children (src/studio-export.ts generated template); the catalog documents pConn.createComponent, not getComponent" },
  'PConnect.getFieldMetadata': { plan: 'none yet', kind: 'unplanned', why: "a value Pega masks (access control policy) is marked isReadOnly only in the field metadata; Pega's own fields read it through the same call (constellation-core updateConfigData), a drawn field must too or the mask overwrites the real value (live 26.1.2, 2026-12-30). In Pega's typedefs, marked private; without it nothing is locked" },
  'PConnect.viewName': { plan: 'none yet', kind: 'unplanned', why: 'runner multi-select reads an undocumented property first (pega-runner/src/studio/StudioTemplate.tsx writeReferenceList); its fallbacks getConfigProps().name / getCurrentView() are documented' },
};

// ---------------------------------------------------------------------------------------------------------------------
// The catalog: receiver → documented member names.

export interface Catalog {
  /** Receiver ('PCore', 'PConnect', or a class such as 'ActionsApi') → documented method names. */
  methods: Map<string, Set<string>>;
  /** `PCore.getX` / `PConnect.getX` → the class it returns, where the catalog documents that class's methods. */
  returns: Map<string, string>;
}

const add = (map: Map<string, Set<string>>, receiver: string, name: string) => {
  if (!map.has(receiver)) map.set(receiver, new Set());
  map.get(receiver)!.add(name);
};

/** `name(` inside backticks, as the catalog writes every method (README "Finding a Specific Method Fast"). */
const namesIn = (text: string): string[] => [...text.matchAll(/`([A-Za-z_$][\w$]*)\s*\(/g)].map(match => match[1]);

/** Reads the catalog's reference files: headings `` `name(…)` `` and the first cell of method tables. */
export function parseCatalog(files: Record<string, string>): Catalog {
  const methods = new Map<string, Set<string>>();
  const returns = new Map<string, string>();
  // The README's "Sub-API Deep Dives" table: file → classes, and which pConn accessor returns each.
  const fileClasses = new Map<string, string[]>();
  for (const line of (files['README.md'] ?? '').split('\n')) {
    const row = line.match(/^\|\s*\[references\/([\w-]+\.md)\][^|]*\|([^|]*)\|([^|]*)\|/);
    if (!row) continue;
    const classes = [...row[2].matchAll(/`(\w+)`/g)].map(match => match[1]);
    const accessors = [...row[3].matchAll(/`pConn\.(\w+)\(\)`/g)].map(match => match[1]);
    if (!classes.length || classes.length !== accessors.length) continue;
    fileClasses.set(row[1], classes);
    classes.forEach((name, index) => returns.set(`PConnect.${accessors[index]}`, name));
  }
  // PCore.getStore() is "a standard Redux store (`getState()`, `dispatch()`, `subscribe()`)"
  // (references/pcore-store-context-state.md:26); the catalog lists those three in prose, not as headings.
  for (const name of ['getState', 'dispatch', 'subscribe']) add(methods, 'Store', name);
  returns.set('PCore.getStore', 'Store');

  for (const [file, text] of Object.entries(files)) {
    const base = file.replace(/^references\//, '');
    if (!file.startsWith('references/') || base === 'architecture-overview.md') continue;
    const classes = fileClasses.get(base);
    const details = base.endsWith('-details.md');
    let receiver = details ? '' : classes ? (classes.length === 1 ? classes[0] : '') : base.startsWith('pcore-') ? 'PCore' : 'PConnect';
    for (const line of text.split('\n')) {
      const via = line.match(/^##\s+(\w+)\s+\(via `PCore\.(\w+)\(\)`\)/);
      if (via) { receiver = via[1]; returns.set(`PCore.${via[2]}`, via[1]); continue; }
      const section = line.match(/^##\s+(\w+)\s*$/);
      if (section && classes?.includes(section[1])) { receiver = section[1]; continue; }
      if (!receiver) continue;
      if (/^#{2,4}\s/.test(line)) for (const name of namesIn(line)) add(methods, receiver, name);
      const cell = line.match(/^\|([^|]*)\|/);
      if (cell) for (const name of namesIn(cell[1])) add(methods, receiver, name);
    }
  }
  return { methods, returns };
}

export function readCatalog(dir = CATALOG_DIR): Catalog {
  const files: Record<string, string> = { 'README.md': readFileSync(path.join(dir, 'README.md'), 'utf8') };
  for (const name of readdirSync(path.join(dir, 'references'))) files[`references/${name}`] = readFileSync(path.join(dir, 'references', name), 'utf8');
  return parseCatalog(files);
}

// ---------------------------------------------------------------------------------------------------------------------
// The code: every member reached from a PCore or PConnect receiver.

export interface Use { file: string; line: number; receiver: string; member: string }

/** Blanks comments (keeps line breaks and offsets); `//` after `:` is a URL, not a comment. */
export function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/g, (match, before: string) => before + ' '.repeat(match.length - before.length));
}

/** Index just past the bracket that closes the one at `open`, or -1. */
function closing(text: string, open: number): number {
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const stack: string[] = [];
  for (let at = open; at < text.length && at < open + 4000; at++) {
    const char = text[at];
    if (pairs[char]) stack.push(pairs[char]);
    else if (char === ')' || char === ']' || char === '}') {
      if (stack.pop() !== char) return -1;
      if (!stack.length) return at + 1;
    }
  }
  return -1;
}

const IDENT = /[A-Za-z_$][\w$]*/y;
const compiled = new Map<string, RegExp>();
const sticky = (pattern: RegExp, text: string, at: number) => {
  let re = compiled.get(pattern.source);
  if (!re) compiled.set(pattern.source, re = new RegExp(pattern.source, 'y'));
  re.lastIndex = at;
  return re.exec(text);
};

/** What a name refers to at a position: `callable` for `name()` (e.g. `const pcore = (): any => window.PCore`). */
type Resolve = (name: string, at: number, callable: boolean) => Set<string> | undefined;

/** A receiver starting at `at`: returns its types and where it ends, or undefined. */
function receiverAt(text: string, at: number, resolve: Resolve): { types: Set<string>; end: number } | undefined {
  const before = at > 0 ? text[at - 1] : '';
  // (window as …).PCore  /  (pConnect as any)  /  (getPConnect() as any)
  if (text[at] === '(') {
    const end = closing(text, at);
    if (end < 0) return undefined;
    const inner = text.slice(at + 1, end - 1);
    if (/^\s*(window|globalThis)\s+as\s/.test(inner)) {
      const member = sticky(/\s*!?\??\.\s*PCore\b/, text, end);
      return member ? { types: new Set(['PCore']), end: end + member[0].length } : undefined;
    }
    const cast = inner.match(/^\s*([\s\S]*?)\s+as\s/);
    if (!cast) return undefined;
    if (/^[\w$.?!\s]*getPConnect\s*(?:\?\.)?\s*\(\s*\)$/.test(cast[1])) return { types: new Set(['PConnect']), end }; // (child.props.getPConnect() as any)
    const innerReceiver = receiverAt(cast[1], 0, (name, _inner, callable) => resolve(name, at, callable));
    return innerReceiver && innerReceiver.end === cast[1].length ? { types: innerReceiver.types, end } : undefined;
  }
  const windowPCore = sticky(/(?:window|globalThis)\s*\??\.\s*PCore\b/, text, at);
  if (windowPCore && !/[\w$.]/.test(before)) return { types: new Set(['PCore']), end: at + windowPCore[0].length };
  const getter = sticky(/getPConnect\s*(?:\?\.)?\s*\(\s*\)/, text, at);
  if (getter && !/[\w$]/.test(before)) return { types: new Set(['PConnect']), end: at + getter[0].length };
  IDENT.lastIndex = at;
  const ident = IDENT.exec(text);
  if (!ident || /[\w$.]/.test(before)) return undefined;
  const name = ident[0];
  const after = at + name.length;
  const call = sticky(/\s*(?:\?\.)?\s*\(\s*\)/, text, after);
  const called = call ? resolve(name, at, true) : undefined;
  if (called) return { types: called, end: after + call![0].length };
  const plain = resolve(name, at, false);
  return plain ? { types: plain, end: after } : undefined;
}

/** Follows `.a(…)?.b?.(…)` after a receiver; records each member on a known receiver. */
function follow(text: string, start: { types: Set<string>; end: number }, catalog: Catalog, found: (receiver: Set<string>, member: string, at: number) => void): Set<string> | undefined {
  let types: Set<string> | undefined = start.types;
  let at = start.end;
  while (types && types.size) {
    const dot = sticky(/\s*!?\s*\??\.\s*(?=[A-Za-z_$])/, text, at);
    if (!dot) return types;
    IDENT.lastIndex = at + dot[0].length;
    const ident = IDENT.exec(text)!;
    const member = ident[0];
    found(types, member, IDENT.lastIndex - member.length);
    at = IDENT.lastIndex;
    const call = sticky(/\s*!?\s*(?:\?\.)?\s*(?=\()/, text, at);
    if (!call) return undefined; // a property (e.g. `getValue ? … : …`): checked above, its value is not followed
    const end = closing(text, at + call[0].length);
    if (end < 0) return undefined;
    at = end;
    const next = new Set<string>();
    for (const type of types) { const returned = catalog.returns.get(`${type}.${member}`); if (returned) next.add(returned); }
    types = next;
  }
  return undefined;
}

const ROOT_START = /[(A-Za-z_$]/g;
const DEFAULT_NAMES: Record<string, Set<string>> = { PCore: new Set(['PCore']), pConn: new Set(['PConnect']), pConnect: new Set(['PConnect']), pconnect: new Set(['PConnect']), pConnectObj: new Set(['PConnect']) };

/** Every member reached from a PCore or PConnect receiver in one source file. */
export function scanSource(source: string, file: string, catalog: Catalog): Use[] {
  const text = stripComments(source);
  // Aliases: `const actions = pConnect?.getActionsApi?.()`, `const pcore = (): any => (window as …).PCore`. A name means
  // what its nearest declaration above says (a rough stand-in for scopes); the usual names mean PCore / a PConnect
  // unless that declaration says otherwise.
  const declarations = [...text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;\n]+?)?(=(?!=|>)\s*|[;,\n])/g)]
    .map(match => ({ name: match[1], at: match.index, init: match[2].startsWith('=') ? match.index + match[0].length : -1, callable: false, types: undefined as Set<string> | undefined }));
  const resolve: Resolve = (name, at, callable) => {
    let found: (typeof declarations)[number] | undefined;
    for (const declaration of declarations) if (declaration.name === name && declaration.at < at) found = declaration; else if (declaration.at >= at) break;
    if (found?.types) return found.callable === callable ? found.types : undefined;
    return callable ? undefined : DEFAULT_NAMES[name];
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const declaration of declarations) {
      if (declaration.init < 0) continue;
      let at = declaration.init;
      const arrow = sticky(/\(\s*\)\s*(?::\s*[\w$<>[\]| ]+)?\s*=>\s*/, text, at);
      if (arrow) at += arrow[0].length;
      const start = receiverAt(text, at, resolve);
      const types = start ? follow(text, start, catalog, () => undefined) : undefined;
      declaration.callable = !!arrow;
      declaration.types = types?.size ? types : undefined;
    }
  }
  const uses = new Map<number, Use>();
  for (const match of text.matchAll(ROOT_START)) {
    const start = receiverAt(text, match.index, resolve);
    if (!start) continue;
    follow(text, start, catalog, (receivers, member, at) => {
      if (uses.has(at)) return;
      const documented = [...receivers].find(receiver => catalog.methods.get(receiver)?.has(member));
      uses.set(at, { file, line: text.slice(0, at).split('\n').length, receiver: documented ?? [...receivers].sort().join('|'), member });
    });
  }
  return [...uses.values()].sort((a, b) => a.line - b.line);
}

export const isDocumented = (use: Use, catalog: Catalog) => use.receiver.split('|').some(receiver => catalog.methods.get(receiver)?.has(use.member));

// ---------------------------------------------------------------------------------------------------------------------
// The files that run inside Pega or the runner.

export const SCANNED = ['src/runtime', 'src/studio.ts', 'src/studio-model.ts', 'src/studio-export.ts', 'src/pega-*.ts', 'pega-runner/src/studio'];

/** Generated copies (`src/runtime/*-source.ts`, checked equal by studio.test.ts) and tests are left out. */
export function scannedFiles(base = root): string[] {
  const out: string[] = [];
  const skip = (file: string) => /\.test\.tsx?$|\.d\.ts$|-source\.ts$/.test(file) || !/\.(ts|tsx)$/.test(file);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (!skip(name)) out.push(path.relative(base, full).split(path.sep).join("/")); // same on Windows (the Windows workflow failed here)
    }
  };
  walk(path.join(base, 'src/runtime'));
  walk(path.join(base, 'pega-runner/src/studio'));
  out.push('src/studio.ts', 'src/studio-model.ts', 'src/studio-export.ts');
  for (const name of readdirSync(path.join(base, 'src')).sort()) if (/^pega-.*\.ts$/.test(name) && !skip(name)) out.push(`src/${name}`);
  return out;
}

export interface Report { uses: number; allowed: (Use & { plan: string; kind: string })[]; failures: Use[]; stale: string[] }

export function check(sources: Record<string, string>, catalog: Catalog, allowed: Allowed = ALLOWED): Report {
  const all = Object.entries(sources).flatMap(([file, text]) => scanSource(text, file, catalog));
  const undocumented = all.filter(use => !isDocumented(use, catalog));
  const keyOf = (use: Use) => `${use.receiver}.${use.member}`;
  const used = new Set(undocumented.map(keyOf));
  return {
    uses: all.length,
    allowed: undocumented.filter(use => allowed[keyOf(use)]).map(use => ({ ...use, plan: allowed[keyOf(use)].plan, kind: allowed[keyOf(use)].kind })),
    failures: undocumented.filter(use => !allowed[keyOf(use)]),
    stale: Object.keys(allowed).filter(key => !used.has(key)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const catalog = readCatalog();
  const sources = Object.fromEntries(scannedFiles().map(file => [file, readFileSync(path.join(root, file), 'utf8')]));
  const report = check(sources, catalog);
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    const where = (list: Use[]) => [...new Set(list.map(use => `${use.file}:${use.line}`))].join(', ');
    const group = <T extends Use>(list: T[]) => [...list.reduce((map, use) => map.set(`${use.receiver}.${use.member}`, [...(map.get(`${use.receiver}.${use.member}`) ?? []), use]), new Map<string, T[]>())];
    for (const [key, list] of group(report.allowed)) console.log(`ALLOWED ${key} (${ALLOWED[key].kind}, plan ${ALLOWED[key].plan}): ${where(list)}`);
    for (const [key, list] of group(report.failures)) console.log(`FAIL ${key} is not in Pega's catalog: ${where(list)}`);
    for (const key of report.stale) console.log(`FAIL allow-list entry ${key} is no longer used: remove it from ALLOWED`);
    console.log(`check-pcore-catalog: ${report.uses} PCore/PConnect member uses in ${Object.keys(sources).length} files; ${report.failures.length} undocumented, ${report.allowed.length} allowed (${new Set(report.allowed.map(use => `${use.receiver}.${use.member}`)).size} entries), ${report.stale.length} stale entries.`);
  }
  if (report.failures.length || report.stale.length) process.exit(1);
}
