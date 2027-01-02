/**
 * Set up's payload builders against Pega's own authoring skills.
 *
 * Pega's method: "Read a top-level example… Treat the selected example as a rigid template: preserve its property names,
 * nesting structure, and field patterns. Only change values" and "Do not remove or add fields unless the examples and the
 * user's requirements justify it" (methodology-rule-authoring SKILL.md:97-109). This check builds every payload Set up
 * sends with create-rule (src/pega-authoring.ts) and compares it with the example it is built from:
 *  - shape: the same property names and nesting (values may differ). A key the builder adds or drops is a FAIL unless it
 *    is listed in JUSTIFIED below with the Pega source that justifies it;
 *  - schema: types, enums and constants from the rule type's JSON schema (rules-<type>/schema/*.json). A `required`
 *    entry the chosen example omits too (pxObjClass, pyRuleName… that the tool derives) is listed as information.
 *
 * The skills are Pega's pinned release (server/pega-tool-runtime.ts PEGA_TOOL.skills, SHA-256 checked): taken from Pega's
 * tool cache on this computer when its skills.zip has that checksum, else downloaded from Pega's GitHub release.
 * Usage: npm run check:pega-skills   (exit 1 on a FAIL)   [--zip <path to skills.zip>]
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { PEGA_TOOL, download, sha256 } from '../server/pega-tool-runtime.ts';
import { dataPageContent, dataPageTest, designDataPages, propertyContent, propertyExampleOf, reportDefinitionContent, validateRule, fieldValidations, whenRuleContent, whenRuleTest } from '../src/pega-authoring.ts';
import { createDesign, createNode } from '../src/studio.ts';
import type { StudioNode } from '../src/studio.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const VERSION = '26-1';

/** Keys a builder may add or leave out relative to its example, each with the Pega source that justifies it. Both are
 *  keyed by the example ("<skill>/examples/<name>:<key>"), so a justification never spreads to another example. */
const MAX_LENGTH = 'rules-rule-obj-property SKILL.md:63-68: pzEntryCode sTN256 / sTN0 by length; "If pzEntryCode is missing or shows sTN (no number), pyMaxLength was missing"';
const DESCRIPTION = "rules-rule-obj-property/schema/rule-obj-property.json:39-41 defines pyDescription (string, \"Developer-facing description of the property's purpose\"), and rules-rule-obj-property/examples/stub.md:14 sends it";
const KEPT_REPORT = 'with an empty pyFilter[] Pega 26.1.1 dropped the stub\'s pyFilterLogic "F1" on save (read back "missing" in both layers, live 2026-12-11), although SKILL.md:60,138 say to default it to "F1"; Set up sends what Pega keeps';
export const JUSTIFIED: { extra: Record<string, string>; missing: Record<string, string> } = {
  extra: {
    ...Object.fromEntries(['stub', 'text-textarea', 'paragraph-rich-text', 'dropdown-promptlist'].map(name => [`rules-rule-obj-property/examples/${name}:pyMaxLength`, MAX_LENGTH])),
    ...Object.fromEntries(['currency', 'percentage', 'email', 'phone', 'url', 'date-only', 'date-time', 'time-only'].map(name => [`rules-rule-obj-property/examples/${name}:pyDescription`, DESCRIPTION])),
    'rules-rule-obj-when/examples/stub:pyCondition[].pxObjClass': 'rules-rule-obj-when SKILL.md:33: every condition entry must include pxObjClass, "Always Embed-WhenConditions"',
    'rules-rule-declare-pages/examples/stub:pyIsQueryable': "Pega's own list page D_RecipeCaptureList (26.1.1) holds pyIsQueryable \"true\", and a page saved with it answered isQueryable true and filtered on the server (live 2026-12-05, docs/history.md:2921). The field is in rule-declare-pages.json:159; SKILL.md:261 describes it for Data Object storage pages only",
  },
  missing: {
    ...Object.fromEntries(['pyUI.pyBody.pyUIFilters.pyFilterLogic', 'pyContent.pyFilters.pyFilterLogic'].map(key => [`rules-rule-obj-report-definition/examples/stub:${key}`, KEPT_REPORT])),
    'rules-rule-obj-report-definition/examples/stub:pyContent.pyMaxRecords': 'the stub\'s "" read back as "500" on 26.1.1 (live 2026-12-11): Pega fills its default; with paging on (the stub\'s pyPagingEnabled "true") pyMaxRecords is ignored (SKILL.md:58,145)',
    'rules-rule-obj-validate/examples/stub:pyValidationValues[].pyValidations[].pxListSubscript': 'a row\'s pxListSubscript (property-validations-with-conditions.md) read back missing on 26.1.1 (live 2026-12-11): Pega numbers the rows itself; the group\'s own "1" was kept and is still sent',
    'rules-rule-obj-property/examples/integer:pyEditValidate': 'the example names its own edit validate rule (ValidateMaxRetryCount); the studio has none to name',
  },
};

/** A design node of a kind with options (the builders read only these). */
const node = (kind: StudioNode['kind'], patch: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), text: 'Example', property: 'ExampleField', ...patch, options: { ...createNode(kind).options, ...(patch.options ?? {}) } });

export interface Case { name: string; built: Json; skill: string; template: { file: string; at?: string }[] }

export function cases(): Case[] {
  const cls = 'MyOrg-App-Work-Case';
  const out: Case[] = [];
  const kinds: [string, StudioNode][] = [
    ['text input', node('input')], ['number input', node('input', { options: { type: 'number' } })], ['currency input', node('input', { options: { type: 'currency' } })],
    ['percentage input', node('input', { options: { type: 'percentage' } })], ['email input', node('input', { options: { type: 'email' } })], ['phone input', node('input', { options: { type: 'phone' } })],
    ['url input', node('input', { options: { type: 'url' } })], ['text area', node('textarea')], ['rich text', node('richtext')], ['date', node('date')],
    ['date and time', node('date', { options: { type: 'datetime' } })], ['time', node('date', { options: { type: 'time' } })], ['checkbox', node('checkbox')], ['slider', node('slider')],
    ['dropdown with choices', node('select', { detail: 'Low\nHigh' })], ['dropdown without choices', node('select', { detail: '' })],
  ];
  for (const [name, item] of kinds) {
    const built = propertyContent(item, cls);
    if (!built) throw new Error(`propertyContent gave nothing for ${name}`);
    out.push({ name: `property: ${name}`, built: built as Json, skill: 'rules-rule-obj-property', template: [{ file: `${propertyExampleOf(built)}.md` }] });
  }
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('datatable'), text: 'Open', source: { dataPage: 'D_OpenCasesList', parameters: '{}', fields: ['RecipeTitle'], labels: ['Title'], limit: 10, aggregate: 'count' as const } }] } };
  const [plan] = designDataPages(design as never);
  out.push({ name: 'report definition (list of the case type)', built: reportDefinitionContent(plan, cls) as Json, skill: 'rules-rule-obj-report-definition', template: [{ file: 'rules-rule-obj-report-definition/examples/stub.md' }] });
  out.push({ name: 'list data page from a report definition', built: dataPageContent(plan, cls) as Json, skill: 'rules-rule-declare-pages', template: [{ file: 'rules-rule-declare-pages/examples/stub.md' }, { file: 'rules-rule-declare-pages/examples/pyDataSourceList/report-definition.md', at: 'pyDataSourceList[]' }] });
  out.push({ name: 'PegaUnit test: list data page returns rows', built: dataPageTest(plan, cls) as Json, skill: 'rules-rule-test-unit-case', template: [{ file: 'rules-rule-test-unit-case/examples/data-page-list-test.md' }] });
  out.push({ name: 'validate rule (ACTIVITY mode)', built: validateRule({ className: cls, name: 'StudioChecksX', label: 'Studio checks: X', description: 'Checks.', validations: fieldValidations('Servings', 'Servings', { required: true }) }) as Json, skill: 'rules-rule-obj-validate', template: [{ file: 'rules-rule-obj-validate/examples/stub.md' }, { file: 'rules-rule-obj-validate/examples/pyValidationValues/property-validations-with-conditions.md' }] });
  const condition = { match: 'all' as const, when: [{ property: 'Difficulty', op: 'is' as const, value: 'Advanced' }] };
  out.push({ name: 'When rule from a design condition', built: whenRuleContent({ className: cls, name: 'IsAdvanced', label: 'Is advanced', condition }) as Json, skill: 'rules-rule-obj-when', template: [{ file: 'rules-rule-obj-when/examples/stub.md' }] });
  out.push({ name: 'PegaUnit test: When rule result', built: whenRuleTest({ className: cls, name: 'IsAdvanced', clause: condition.when[0] }) as Json, skill: 'rules-rule-test-unit-case', template: [{ file: 'rules-rule-test-unit-case/examples/when-rule-test.md' }] });
  return out;
}

// ── Reading Pega's skills ──

/** The first ```json block of an example file. */
export function exampleJson(markdown: string): Json {
  const match = /```json\s*\n([\s\S]*?)\n```/.exec(markdown);
  if (!match) throw new Error('no json block');
  return JSON.parse(match[1]) as Json;
}

const isObject = (value: unknown): value is Record<string, Json> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The template a case follows: its example files merged in order (a later one at `at`, e.g. the source entry of a list). */
export function templateOf(parts: { file: string; at?: string }[], read: (file: string) => string): Json {
  let template: Json = {};
  for (const part of parts) {
    const value = exampleJson(read(part.file));
    if (!part.at) { template = isObject(template) && isObject(value) ? { ...template, ...value } : value; continue; }
    const key = part.at.replace(/\[\]$/, '');
    if (isObject(template)) template[key] = part.at.endsWith('[]') ? [value] : value;
  }
  return template;
}

/** Keys the built payload adds (extra) or leaves out (missing) relative to the template, as paths; values are not compared. */
export function shapeDiff(template: Json, built: Json, at = ''): { extra: string[]; missing: string[]; kind: string[] } {
  const out = { extra: [] as string[], missing: [] as string[], kind: [] as string[] };
  const join = (key: string) => at ? `${at}.${key}` : key;
  if (Array.isArray(template)) {
    if (!Array.isArray(built)) { out.kind.push(`${at || '(root)'} is not a list`); return out; }
    if (!template.length) return out;
    for (const item of built) {
      // Each built row against the example row it shares the most keys with (an example list may mix row kinds).
      const best = template.reduce((a, b) => shared(b, item) > shared(a, item) ? b : a, template[0]);
      const diff = shapeDiff(best, item, `${at}[]`);
      out.extra.push(...diff.extra); out.missing.push(...diff.missing); out.kind.push(...diff.kind);
    }
  } else if (isObject(template)) {
    if (!isObject(built)) { out.kind.push(`${at || '(root)'} is not a page`); return out; }
    for (const key of Object.keys(built)) if (!(key in template)) out.extra.push(join(key));
    for (const key of Object.keys(template)) {
      if (!(key in built)) { out.missing.push(join(key)); continue; }
      const diff = shapeDiff(template[key], built[key], join(key));
      out.extra.push(...diff.extra); out.missing.push(...diff.missing); out.kind.push(...diff.kind);
    }
  } else if (isObject(built) || Array.isArray(built)) out.kind.push(`${at} is a value in the example`);
  return { extra: [...new Set(out.extra)], missing: [...new Set(out.missing)], kind: [...new Set(out.kind)] };
}
const shared = (a: Json, b: Json) => isObject(a) && isObject(b) ? Object.keys(b).filter(key => key in a).length : 0;

// ── The rule type's JSON schema (types, enums, constants; if/then conditions) ──

type Schema = { type?: string | string[]; enum?: Json[]; const?: Json; properties?: Record<string, Schema>; items?: Schema; $ref?: string; allOf?: Schema[]; if?: Schema; then?: Schema; required?: string[]; additionalProperties?: boolean | Schema };

export function schemaProblems(schema: Schema, value: Json, root: Schema = schema, at = ''): { problems: string[]; required: string[] } {
  const problems: string[] = [], required: string[] = [];
  const resolve = (item: Schema): Schema => item.$ref?.startsWith('#/$defs/') ? resolve(((root as { $defs?: Record<string, Schema> }).$defs ?? {})[item.$ref.slice(8)] ?? {}) : item;
  const walk = (raw: Schema, data: Json, path: string) => {
    const s = resolve(raw);
    const types = s.type === undefined ? [] : Array.isArray(s.type) ? s.type : [s.type];
    const typeOf = data === null ? 'null' : Array.isArray(data) ? 'array' : typeof data === 'object' ? 'object' : typeof data === 'number' ? (Number.isInteger(data) ? 'integer' : 'number') : typeof data;
    if (types.length && !types.includes(typeOf) && !(typeOf === 'integer' && types.includes('number'))) problems.push(`${path || '(root)'}: ${typeOf}, the schema wants ${types.join(' or ')}`);
    if (s.enum && !s.enum.some(option => JSON.stringify(option) === JSON.stringify(data))) problems.push(`${path}: ${JSON.stringify(data)} is not one of ${JSON.stringify(s.enum)}`);
    if (s.const !== undefined && JSON.stringify(s.const) !== JSON.stringify(data)) problems.push(`${path}: ${JSON.stringify(data)}, the schema wants ${JSON.stringify(s.const)}`);
    if (isObject(data)) {
      for (const [key, child] of Object.entries(data)) if (s.properties?.[key]) walk(s.properties[key], child, path ? `${path}.${key}` : key);
      for (const key of s.required ?? []) if (!(key in data)) required.push(path ? `${path}.${key}` : key);
    }
    if (Array.isArray(data) && s.items) data.forEach(item => walk(s.items!, item, `${path}[]`));
    for (const part of s.allOf ?? []) {
      if (part.if && !matches(resolve(part.if), data)) continue;
      walk(part.then ?? part, data, path);
    }
  };
  const matches = (condition: Schema, data: Json): boolean => {
    if (!isObject(data)) return false;
    if ((condition.required ?? []).some(key => !(key in data))) return false;
    return Object.entries(condition.properties ?? {}).every(([key, rule]) => {
      if (!(key in data)) return true;
      const r = resolve(rule);
      if (r.const !== undefined) return JSON.stringify(r.const) === JSON.stringify(data[key]);
      if (r.enum) return r.enum.some(option => JSON.stringify(option) === JSON.stringify(data[key]));
      if (r.properties) return matches(r, data[key]);
      return true;
    });
  };
  walk(schema, value, at);
  return { problems: [...new Set(problems)], required: [...new Set(required)] };
}

// ── Running the check ──

/** Pega's pinned skills zip: Pega's tool cache on this computer when it has the pinned checksum, else Pega's release. */
async function skillsZip(): Promise<Uint8Array> {
  const flag = process.argv.indexOf('--zip');
  if (flag > 0) {
    const data = readFileSync(process.argv[flag + 1]);
    if (sha256(data) !== PEGA_TOOL.skills.sha256) throw new Error(`${process.argv[flag + 1]} is not Pega's pinned skills release (SHA-256 differs).`);
    return data;
  }
  const cache = path.join(homedir(), '.infinity-rules-mcp', 'dependencies');
  if (existsSync(cache)) for (const folder of readdirSync(cache)) {
    const file = path.join(cache, folder, 'skills.zip');
    if (existsSync(file)) { const data = readFileSync(file); if (sha256(data) === PEGA_TOOL.skills.sha256) { console.log(`Pega's skills: ${file} (pinned SHA-256)`); return data; } }
  }
  console.log(`Pega's skills: downloading ${PEGA_TOOL.skills.url}`);
  return download(PEGA_TOOL.skills.url, PEGA_TOOL.skills.sha256);
}

export function checkAll(read: (file: string) => string, list: Case[] = cases()): { lines: string[]; failed: number } {
  const lines: string[] = [];
  let failed = 0;
  for (const item of list) {
    const template = templateOf(item.template, read);
    const diff = shapeDiff(template, item.built);
    const exampleOfCase = item.template[0].file.replace(/\.md$/, '');
    const extra = diff.extra.filter(key => !JUSTIFIED.extra[`${exampleOfCase}:${key}`]);
    const missing = diff.missing.filter(key => !JUSTIFIED.missing[`${exampleOfCase}:${key}`]);
    const schemaFile = Object.keys(files).find(name => name.startsWith(`${item.skill}/schema/`) && name.endsWith('.json'));
    const schema = schemaFile ? JSON.parse(read(schemaFile)) as Schema : null;
    const checked = schema ? schemaProblems(schema, item.built) : { problems: ['no JSON schema found for the rule type'], required: [] };
    // A schema problem Pega's own example has too is Pega's skills disagreeing with themselves (e.g. time-only.md sends
    // pyStringType "TimeOfDay", which the schema's enum lacks): reported, not failed; Set up does not write that shape.
    const own = schema ? new Set(schemaProblems(schema, template).problems) : new Set<string>();
    const conflicts = checked.problems.filter(problem => own.has(problem));
    checked.problems = checked.problems.filter(problem => !own.has(problem));
    const derived = checked.required.filter(key => !hasPath(template, key));
    const dropped = checked.required.filter(key => hasPath(template, key));
    const problems = [...diff.kind, ...extra.map(key => `adds ${key} (not in the example)`), ...missing.map(key => `leaves out ${key} (in the example)`), ...checked.problems, ...dropped.map(key => `leaves out required ${key}`)];
    if (problems.length) failed++;
    lines.push(`${problems.length ? 'FAIL' : 'PASS'}  ${item.name}  ← ${item.template.map(part => part.file.replace(/\.md$/, '')).join(' + ')}`);
    for (const problem of problems) lines.push(`        ${problem}`);
    const justified = [...diff.extra.filter(key => JUSTIFIED.extra[`${exampleOfCase}:${key}`]).map(key => `adds ${key}: ${JUSTIFIED.extra[`${exampleOfCase}:${key}`]}`), ...diff.missing.filter(key => JUSTIFIED.missing[`${exampleOfCase}:${key}`]).map(key => `leaves out ${key}: ${JUSTIFIED.missing[`${exampleOfCase}:${key}`]}`)];
    for (const note of justified) lines.push(`        ok, ${note}`);
    for (const conflict of conflicts) lines.push(`        Pega's example and schema disagree: ${conflict} (the example has it too); Set up leaves this shape to App Studio`);
    if (derived.length) lines.push(`        info: schema-required ${derived.join(', ')} are not in Pega's example either (the tool derives them)`);
  }
  return { lines, failed };
}
const hasPath = (value: Json, key: string): boolean => key.split('.').reduce<Json | undefined>((at, part) => isObject(at) ? at[part] : undefined, value) !== undefined;

let files: Record<string, Uint8Array> = {};

async function main() {
  const all = unzipSync(await skillsZip());
  const prefix = Object.keys(all).map(name => /^(.*?)skills\/[^/]+\/SKILL\.md$/.exec(name)).find(match => match && match[1].endsWith(`${VERSION}/`))?.[1];
  if (prefix === undefined) throw new Error(`No ${VERSION} skills in Pega's archive.`);
  const root = `${prefix}skills/`;
  files = Object.fromEntries(Object.entries(all).filter(([name]) => name.startsWith(root)).map(([name, data]) => [name.slice(root.length), data]));
  const read = (file: string) => { const data = files[file]; if (!data) throw new Error(`Pega's skills have no ${file}`); return new TextDecoder().decode(data); };
  const { lines, failed } = checkAll(read);
  console.log(lines.join('\n'));
  console.log(failed ? `\n${failed} payload builder${failed === 1 ? '' : 's'} differ from Pega's examples.` : `\nEvery payload builder follows its Pega example (${cases().length} cases).`);
  process.exit(failed ? 1 : 0);
}

/** For tests: use these files (path inside skills/26-1/skills → text) instead of Pega's archive. */
export function useFiles(map: Record<string, string>) { files = Object.fromEntries(Object.entries(map).map(([name, text]) => [name, new TextEncoder().encode(text)])); }

if (import.meta.url === `file://${process.argv[1]}`) main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
