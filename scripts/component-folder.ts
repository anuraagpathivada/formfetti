/**
 * A component kept as files, so any AI tool or editor can write it: component.json (name, settings, sample, states) next
 * to Component.tsx (React) or template.html (HTML/SVG). components/guide.md describes the format.
 *
 * The studio's own reader (src/custom-components.ts parseCustom) repairs what it can: an unknown setting type becomes
 * text, a wrong default is replaced. That is right for an old file and wrong here, where the author should hear about
 * it, so everything parseCustom would change or drop without a word is named in `problems`.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { CUSTOM_FORMAT, DESCRIPTION_MAX, MAX_MARKUP, PEGA_PROPERTY_TYPES, THEME_TOKENS, parseCustom } from '../src/custom-components.ts';
import type { CustomPackage } from '../src/custom-components.ts';

export const CODE_FILE = { react: 'Component.tsx', template: 'template.html' } as const;
export const STATES_MAX = 8;
export const SETTINGS_MAX = 40;
const TYPES = ['text', 'number', 'boolean', 'colour', 'select', 'property'];
const TOP = ['name', 'description', 'kind', 'settings', 'sample', 'states'];
const SETTING = ['key', 'label', 'type', 'default', 'choices', 'pegaType'];
const STATE = ['name', 'shows', 'values', 'readOnly'];
const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;
/** Object names every value already has: a setting called "constructor" would read the wrong thing. */
const TAKEN = ['constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty'];
const PROPERTY = /^\.?[A-Za-z_][\w.]{0,120}$/;

export interface FolderRead { pkg?: CustomPackage; problems: string[]; advice: string[] }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (items: readonly string[]) => items.map(item => `"${item}"`).join(', ');
const unknownKeys = (value: Record<string, unknown>, known: readonly string[], where: string) => Object.keys(value).filter(key => !known.includes(key))
  .map(key => `${where} has "${key}", which the format does not know. Use only ${list(known)}.`);
function textProblem(value: unknown, where: string, max: number): string[] {
  if (typeof value !== 'string' || !value.trim()) return [`${where} must be a text that is not empty.`];
  return value.trim().length > max ? [`${where} is ${value.trim().length} characters long; the limit is ${max}.`] : [];
}

/** What is wrong with a value for a setting of this type ('' when it fits). A property's value may be empty. */
function valueProblem(setting: Record<string, unknown>, value: unknown, where: string): string {
  const choices = Array.isArray(setting.choices) ? setting.choices : [];
  switch (setting.type) {
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? '' : `${where} must be a number without quotes, because the setting's type is "number".`;
    case 'boolean': return typeof value === 'boolean' ? '' : `${where} must be true or false without quotes, because the setting's type is "boolean".`;
    case 'select': return choices.includes(value) ? '' : `${where} must be one of the choices: ${list(choices.map(String))}.`;
    case 'colour': return (THEME_TOKENS as readonly unknown[]).includes(value) ? '' : `${where} must be the name of a theme colour: ${list(THEME_TOKENS)}.`;
    case 'property': return ['string', 'number', 'boolean'].includes(typeof value) ? '' : `${where} must be a text, a number, or true/false: what Pega would send.`;
    default: return typeof value === 'string' ? '' : `${where} must be a text in quotes.`;
  }
}

function settingProblems(entry: unknown, index: number): string[] {
  const where = `Setting ${index + 1}`;
  if (!isObject(entry)) return [`${where} must be an object with a key, a label, a type and a default.`];
  const key = entry.key;
  const at = typeof key === 'string' && key ? `Setting "${key}"` : where;
  const found = unknownKeys(entry, SETTING, at);
  if (typeof key !== 'string' || !KEY.test(key)) found.push(`${at}: the key must be one short word that starts with a small letter, such as "amountPaid" (letters and digits, at most 40).`);
  else if (TAKEN.includes(key)) found.push(`${at}: this name is taken by JavaScript itself. Choose another key.`);
  found.push(...textProblem(entry.label, `${at}: the label`, 80));
  if (!TYPES.includes(entry.type as string)) return [...found, `${at}: the type must be one of ${list(TYPES)}.`];
  if (entry.type === 'select') {
    const choices = entry.choices;
    if (!Array.isArray(choices) || !choices.length || choices.length > 30 || choices.some(choice => typeof choice !== 'string' || !choice || choice.length > 80)) return [...found, `${at}: a "select" needs "choices", a list of 1 to 30 texts of at most 80 characters.`];
  } else if (entry.choices !== undefined) found.push(`${at}: only a "select" has "choices".`);
  const pegaTypes = PEGA_PROPERTY_TYPES.map(type => type.id);
  if (entry.type !== 'property') {
    if (entry.pegaType !== undefined) found.push(`${at}: only a "property" has a "pegaType".`);
    const problem = valueProblem(entry, entry.default, `${at}: the default`);
    return problem ? [...found, problem] : found;
  }
  if (!pegaTypes.includes(entry.pegaType as never)) found.push(`${at}: say which Pega type the property has: "pegaType" must be one of ${list(pegaTypes)}. Set up in Pega creates the property with it when it is missing.`);
  if (typeof entry.default !== 'string' || (entry.default && !PROPERTY.test(entry.default))) found.push(`${at}: the default of a "property" is the name of the Pega property, such as "AmountPaid", not a value. Put an example value in "sample".`);
  return found;
}

function valuesProblems(values: unknown, settings: Map<string, Record<string, unknown>>, where: string): string[] {
  if (!isObject(values)) return [`${where} must be an object with a value per setting key.`];
  return Object.entries(values).flatMap(([key, value]) => {
    const setting = settings.get(key);
    if (!setting) return [`${where} has a value for "${key}", but there is no setting with that key.`];
    if (typeof value === 'string' && value.length > 500) return [`${where}: the value of "${key}" is longer than 500 characters.`];
    const problem = valueProblem(setting, value, `${where}: "${key}"`);
    return problem ? [problem] : [];
  });
}

/** Every problem of component.json, in plain words (an empty list when the studio reads it exactly as written). */
export function manifestProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ['component.json must be one object: { "name": …, "kind": …, "settings": [ … ] }.'];
  const found = unknownKeys(raw, TOP, 'component.json');
  found.push(...textProblem(raw.name, '"name"', 80), ...textProblem(raw.description, '"description"', DESCRIPTION_MAX));
  if (raw.kind !== 'react' && raw.kind !== 'template') found.push('"kind" must be "react" (Component.tsx) or "template" (template.html).');
  const settings = Array.isArray(raw.settings) ? raw.settings : null;
  if (!settings) return [...found, '"settings" must be a list. Use [] when there is nothing to set.'];
  if (settings.length > SETTINGS_MAX) found.push(`There are ${settings.length} settings; the limit is ${SETTINGS_MAX}.`);
  found.push(...settings.flatMap(settingProblems));
  const keys = settings.filter(isObject).map(setting => String(setting.key));
  for (const key of new Set(keys.filter((key, at) => keys.indexOf(key) !== at))) found.push(`Two settings have the key "${key}".`);
  const byKey = new Map(settings.filter(isObject).map(setting => [String(setting.key), setting]));
  if (raw.sample !== undefined) found.push(...valuesProblems(raw.sample, byKey, '"sample"'));
  if (raw.states === undefined) return found;
  if (!Array.isArray(raw.states)) return [...found, '"states" must be a list.'];
  if (raw.states.length > STATES_MAX) found.push(`There are ${raw.states.length} states; the limit is ${STATES_MAX}.`);
  raw.states.forEach((state, index) => {
    if (!isObject(state)) { found.push(`State ${index + 1} must be an object with a name, what it shows, and values.`); return; }
    const at = typeof state.name === 'string' && state.name ? `State "${state.name}"` : `State ${index + 1}`;
    found.push(...unknownKeys(state, STATE, at), ...textProblem(state.name, `${at}: the name`, 60), ...textProblem(state.shows, `${at}: "shows"`, 300), ...valuesProblems(state.values, byKey, `${at}: "values"`));
    if (isObject(state.values) && !Object.keys(state.values).length) found.push(`${at} has no values, so it looks the same as the sample.`);
    if (state.readOnly !== undefined && typeof state.readOnly !== 'boolean') found.push(`${at}: "readOnly" must be true or false.`);
  });
  return found;
}

/** The same component always gets the same id, so building it twice gives the same file. */
const stableId = (name: string) => createHash('sha256').update(`formfetti-component:${name}`).digest('hex').slice(0, 32);

/** The component of a folder as the studio's package, or what stops it from being read. */
export function readComponentFolder(folder: string): FolderRead {
  const advice: string[] = [];
  const stop = (...problems: string[]): FolderRead => ({ problems, advice });
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return stop(`There is no folder ${folder}.`);
  // A link could bring in any file on this computer, and what it holds would end up in the import file.
  const linked = ['component.json', ...Object.values(CODE_FILE)].find(name => lstatSync(path.join(folder, name), { throwIfNoEntry: false })?.isSymbolicLink());
  if (linked) return stop(`${linked} is a link. Put the file itself here.`);
  const manifest = path.join(folder, 'component.json');
  if (!existsSync(manifest)) return stop(`${folder} has no component.json. Copy a folder from components/examples to start.`);
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(manifest, 'utf8').replace(/^\uFEFF/, '')); } catch (error) { return stop(`component.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`); }
  const problems = manifestProblems(raw);
  const value = (isObject(raw) ? raw : {}) as Record<string, unknown>;
  if (value.kind !== 'react' && value.kind !== 'template') return stop(...problems);
  const file = CODE_FILE[value.kind];
  const code = path.join(folder, file);
  const source = existsSync(code) ? readFileSync(code, 'utf8') : '';
  if (!source.trim()) problems.push(existsSync(code) ? `${file} is empty.` : `There is no ${file}, which a component of kind "${value.kind}" needs.`);
  if (source.length > MAX_MARKUP) problems.push(`${file} is ${Math.round(source.length / 1000)} KB; the limit is ${MAX_MARKUP / 1000} KB.`);
  const other = CODE_FILE[value.kind === 'react' ? 'template' : 'react'];
  if (existsSync(path.join(folder, other))) advice.push(`${other} is not used, because "kind" is "${value.kind}".`);
  if (problems.length) return stop(...problems);
  const settings = value.settings as { key: string; label: string; type: string }[];
  const sample = (value.sample ?? {}) as Record<string, unknown>;
  for (const setting of settings) if (setting.type === 'property' && !(setting.key in sample)) advice.push(`"sample" has no example value for the Pega property "${setting.key}", so the preview shows nothing there.`);
  const states = (value.states ?? []) as { name: string; shows: string; values: Record<string, unknown>; readOnly?: boolean }[];
  const pkg = parseCustom({
    format: CUSTOM_FORMAT, id: stableId(String(value.name).trim()), name: value.name, description: value.description, kind: value.kind,
    ...(value.kind === 'react' ? { code: source } : { markup: source.trim() }), settings, sample, source: 'import', status: 'draft',
    // The studio keeps the states with the plan: its preview then offers each one.
    ...(states.length ? { plan: { brief: [`- **Purpose:** ${value.description}`, ...states.map(state => `- **State ${state.name}:** ${state.shows}`)].join('\n'), states } } : {}),
  });
  return { pkg, problems: [], advice };
}
