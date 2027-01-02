// A new screen as a file, written by the person's own AI tool (screens/guide.md): what the file may say, what is wrong
// with it, and the design it makes. Used by the connection (server/own-tool.ts) and by the studio, so both say the same. The file is
// strict where the built-in AI panel is lenient: a tool can correct a file, so nothing is dropped or changed in silence.
import { AI_NODE_MAX, aiKinds, buildDesign, toNode } from './ai-design.ts';
import type { AiNode, AiOutput } from './ai-design.ts';
import { checkDesign } from './guidelines.ts';
import { UNSAFE_TEXT } from './redesign-moves.ts';
import { badgeVariantList, buttonVariants, containers, limits, tones, usedForValues } from './studio-model.ts';
import { headingLevels } from './heading-level.ts';
import type { Design, StudioNode, UsedFor } from './studio-model.ts';
import { toneKinds, valueLabels } from './inspector-labels.ts';
import { createNode, fieldKinds, flatten, kinds, parseDesign } from './studio.ts';
import { WORDLESS, changesOf, partFile, partIds, wholeKinds } from './screen-change.ts';
import type { ChangeList, PartFile } from './screen-change.ts';
import { boundDisplayKinds } from './pega-bound-display.ts';
import { propertyPartKinds } from './pega-support.ts';
import { imageUrl, optionSchema, safeUrl } from './rich.ts';
import { boundDynamicKinds } from './widgets.ts';
import { resolveTheme, themes } from './themes.ts';

export const SCREEN_DEPTH_MAX = 11;
/** What a file can use: every part of the studio except a free canvas (rows and cards stay responsive) and a component of
 *  someone's own library, which is in the browser and not in the file. */
export const screenKinds = aiKinds.filter(kind => kind !== 'custom');
const TOP = ['name', 'about', 'theme', 'for', 'parts'];
const PART = ['kind', 'name', 'text', 'detail', 'tone', 'variant', 'columns', 'gap', 'padding', 'value', 'required', 'property', 'options', 'source', 'record', 'children'];
const SOURCE = ['dataPage', 'parameters', 'fields', 'labels', 'limit'], RECORD = ['dataPage', 'mode', 'parameters', 'limit', 'sample'];
const TEXTS = { name: 120, text: 4000, detail: 4000, tone: 40, variant: 40, property: 121 } as const;
const NUMBERS = { columns: limits.columns, gap: limits.gap, padding: limits.padding, value: limits.value } as const;

/** Findings after which the file is not read further: more would bury the first ones. */
const FINDINGS_MAX = 60;
type PartKind = (typeof kinds)[number];
/** Parts that can save in or show a property. */
const holdsProperty = (kind: PartKind) => fieldKinds.has(kind) || kind === 'gauge' || boundDynamicKinds.has(kind) || boundDisplayKinds.has(kind) || propertyPartKinds.has(kind);
/** A name the other tool may use for the file. */
export const SCREEN_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.json$/;

const addressesIn = (kind: string, detail: string) => kind === 'image' || kind === 'video' ? [detail] : kind === 'lightbox' ? detail.split('\n').map(line => line.split('|').pop() ?? '') : [];
/** The addresses a part loads as soon as it is drawn, whole: what an address sends along is in its end. A link is only text until someone clicks it. */
function loads({ kind, detail, options }: StudioNode): string[] {
  const found = addressesIn(kind, detail).map(safeUrl).filter(Boolean);
  return kind === 'map' && String(options.live) === 'true' ? [...found, 'openstreetmap.org'] : found;
}
/** The same screen without anything that loads from the internet: for a picture nobody asked to open yet. */
export function offline(design: Design): Design {
  const copy = structuredClone(design);
  for (const node of flatten(copy.root)) {
    if (node.kind === 'image' || node.kind === 'video' || node.kind === 'lightbox') node.detail = node.detail.replace(/https:\/\/[^\s|]*/gi, '');
    if (node.kind === 'map') node.options = { ...node.options, live: false };
  }
  return copy;
}

type Dict = Record<string, unknown>;
const isDict = (value: unknown): value is Dict => !!value && typeof value === 'object' && !Array.isArray(value);
/** A value of the file inside a message: short, on one line, without characters that hide or turn text. */
const quote = (value: unknown) => { const text = [...(typeof value === 'string' ? value : JSON.stringify(value) ?? String(value))].map(letter => (UNSAFE_TEXT.test(letter) ? ' ' : letter)).join(''); return `"${text.length > 60 ? `${text.slice(0, 60)}…` : text}"`; };
const scalar = (value: unknown) => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
/** Line breaks are fine in a part's text (one item per line); a file cannot carry characters nobody sees. */
const hidden = (text: string) => UNSAFE_TEXT.test(text.replace(/\n/g, ''));

/** Options whose example is a number people read as real. */
export const SAMPLE_OPTIONS: Readonly<Record<string, string>> = { gauge: 'reading', range: 'high' };

export interface ScreenReading {
  fix: string[]; note: string[];
  name: string; about: string;
  /** Only when nothing is left to fix. */
  design?: Design;
  /** The screen as text, one line per part. */
  drawing: string[];
  /** Where its pictures, films and maps come from: whole addresses. */
  hosts: string[];
  /** An existing design was changed: what is different. */
  changes?: ChangeList;
  /** Property and data page names the file uses: nobody checked that the Pega application has them. */
  properties: string[]; dataPages: string[];
}

/** `against`: the file changes this design (src/screen-change.ts). A part with an id is that part of it, and what the file
 *  does not mention stays. */
export function readScreen(value: unknown, against?: Design): ScreenReading {
  const fix: string[] = [], note: string[] = [], drawing: string[] = [];
  const reading: ScreenReading = { fix, note, name: '', about: '', drawing, hosts: [], properties: [], dataPages: [] };
  if (!isDict(value)) { fix.push('The file must hold one object: { "name": …, "parts": [ … ] }.'); return reading; }
  const unknown = (keys: readonly string[], item: Dict, where: string) => { for (const key of Object.keys(item)) if (!keys.includes(key)) fix.push(`${where}: there is no key ${quote(key)}. Use ${keys.join(', ')}.`); };
  const text = (item: Dict, key: string, max: number, where: string): string | null => {
    const found = item[key];
    if (found === undefined || found === null) return null;
    if (typeof found !== 'string') { fix.push(`${where}: "${key}" must be text in quotes.`); return null; }
    if (found.length > max) fix.push(`${where}: "${key}" has ${found.length} characters; at most ${max}.`);
    if (hidden(key === 'text' || key === 'detail' ? found : found.replace(/\n/g, '\u0000'))) fix.push(`${where}: "${key}" holds ${/\ufe0f/.test(found) ? 'an emoji with a hidden character behind it. Use a plain word' : /\r/.test(found) ? 'a Windows line end (\\r). Use \\n alone' : `${key === 'text' || key === 'detail' ? '' : 'a line break, '}a tab or an invisible character. Take it out`}.`);
    return found;
  };
  unknown(TOP, value, 'The file');
  const known = new Map<string, StudioNode>(), ids = against ? partIds(against) : new Map<string, string>();
  if (against) for (const node of flatten(against.root).slice(1)) { known.set(ids.get(node.id)!, node); known.set(node.id, node); }
  reading.name = (text(value, 'name', 120, 'The file') ?? '').trim();
  if (against) {
    if (value.name !== undefined && value.name !== against.name) fix.push('"name" cannot be changed here. The person renames a design in the studio.');
    if (value.for !== undefined && value.for !== against.usedFor) fix.push('"for" cannot be changed here. The person sets it in the studio.');
    if (value.about !== undefined) fix.push('There is no "about" when a design is changed. Take it out.');
    reading.name = against.name;
  } else if (!reading.name) fix.push('The file needs a "name": what the screen is called in the studio.');
  reading.about = (text(value, 'about', 500, 'The file') ?? '').trim();
  const theme = text(value, 'theme', 40, 'The file');
  if (theme !== null && !themes.some(item => item.id === theme)) fix.push(`"theme" ${quote(theme)} does not exist. Use ${themes.map(item => item.id).join(', ')}, or leave it out.`);
  const usedFor = against ? against.usedFor ?? null : text(value, 'for', 20, 'The file'), uses = usedForValues.filter(item => item !== 'field');
  if (!against && usedFor !== null && !(uses as readonly string[]).includes(usedFor)) fix.push(`"for" must be ${uses.join(', ')}, or left out.`);
  if (!Array.isArray(value.parts) || !value.parts.length) { fix.push('The file needs "parts": a list with at least one part.'); return reading; }

  const nodes: AiNode[] = [], places: string[] = [];
  // A design may hold more than a new screen: its own limits count when it is changed (studio-model.ts names them).
  const most = against ? 500 : AI_NODE_MAX, deepest = against ? 12 : SCREEN_DEPTH_MAX;
  /** Changing a design: the part each entry of `nodes` stands for, and the keys the file says something new about. */
  const kept: ({ node: StudioNode; given: ReadonlySet<string>; whole: boolean; source: Dict; record: Dict } | null)[] = [], taken = new Set<string>();
  let tooMany = false;
  /** `had`: the parameters there were. Only one of those can be null: written anew it would reach Pega as a word. */
  const pairs = (item: unknown, where: string, what: string, had?: unknown): { key: string; value: string }[] => {
    if (item === undefined || item === null) return [];
    if (!isDict(item) || !Object.entries(item).every(([key, entry]) => scalar(entry) || (entry === null && isDict(had) && Object.hasOwn(had, key)))) { fix.push(`${where}: "${what}" must be an object of names and plain values, such as { "type": "email" }.`); return []; }
    for (const [key, entry] of Object.entries(item)) if (hidden(key) || (typeof entry === 'string' && hidden(entry))) fix.push(`${where}: "${what}" holds a tab or an invisible character. Take it out.`);
    if (what !== 'options') few(Object.keys(item), where, what, 120);
    for (const key of Object.keys(item)) if (key.trim() && key !== key.trim()) fix.push(`${where}: ${quote(key)} in "${what}" starts or ends with a space. Take it out.`);
    if (what === 'sample' && JSON.stringify(item).length > 4000) fix.push(`${where}: "sample" is too long; at most 4000 characters in all.`);
    return Object.entries(item).map(([key, entry]) => ({ key, value: String(entry) }));
  };
  /** As many as the studio keeps, none of them empty. */
  const few = (entries: readonly string[], where: string, what: string, max: number) => {
    if (entries.length > 12) fix.push(`${where}: "${what}" has ${entries.length} entries; at most 12.`);
    if (entries.some(entry => !entry.trim())) fix.push(`${where}: "${what}" has an empty name. Take it out.`);
    const long = entries.find(entry => entry.length > max); if (long) fix.push(`${where}: ${quote(long)} in "${what}" has ${long.length} characters; at most ${max}.`);
  };
  const names = (item: unknown, where: string, what: string): string[] => {
    if (item === undefined || item === null) return [];
    if (!Array.isArray(item) || !item.every(entry => typeof entry === 'string' && !hidden(entry))) { fix.push(`${where}: "${what}" must be a list of plain texts.`); return []; }
    few(item as string[], where, what, what === 'labels' ? 80 : 120);
    return item as string[];
  };
  const number = (item: Dict, key: string, [min, max]: readonly [number, number], where: string): number | null => {
    const found = item[key];
    if (found === undefined || found === null) return null;
    if (typeof found !== 'number' || !Number.isInteger(found) || found < min || found > max) { fix.push(`${where}: "${key}" must be a whole number from ${min} to ${max}.`); return null; }
    return found;
  };
  /** An option the studio does not know, or would round or leave out, is named here with its place. */
  const checkOptions = (kind: PartKind, item: unknown, where: string) => {
    if (!isDict(item)) return;
    const known = optionSchema[kind] ?? [];
    for (const [key, entry] of Object.entries(item)) {
      const def = known.find(option => option.key === key), at = `${where}: option ${quote(key)}`;
      if (!def) { fix.push(`${at} does not exist on a ${kind}. ${known.length ? `Use ${known.map(option => option.key).join(', ')}.` : 'It has no options.'}`); continue; }
      const given = String(entry).trim();
      if (def.type === 'boolean') { if (given !== 'true' && given !== 'false') fix.push(`${at} must be true or false.`); }
      else if (def.type === 'select') { if (!def.choices.includes(given)) fix.push(`${at} must be one of ${def.choices.join(', ')}.`); }
      else if (def.type === 'text') { if (given.length > def.maxLength) fix.push(`${at} has ${given.length} characters; at most ${def.maxLength}.`); else if (given && !new RegExp(def.pattern).test(given)) fix.push(`${at} cannot be ${quote(given)}.${def.placeholder ? ` Write it like ${quote(def.placeholder)}.` : ''}`); }
      else if (!/^-?\d+$/.test(given) || Number(given) < def.min || Number(given) > def.max) fix.push(`${at} must be a whole number from ${def.min} to ${def.max}.`);
    }
  };
  const page = (item: Dict, where: string): string => {
    const name = text(item, 'dataPage', 120, where) ?? '';
    if (!/^D_[A-Za-z0-9_]+$/.test(name)) fix.push(`${where}: "dataPage" must be the name of a data page, such as D_ClaimList.`);
    return name;
  };
  const read = (written: unknown, parent: string, place: string, depth: number) => {
    let item = written;
    if (fix.length >= FINDINGS_MAX) return;
    if (nodes.length >= most) { if (!tooMany) fix.push(`A screen has at most ${most} parts.`); tooMany = true; return; }
    if (!isDict(item)) { fix.push(`${place} must be an object with a "kind".`); return; }
    const before = against && typeof item.id === 'string' ? known.get(item.id) : undefined;
    if (against && item.id !== undefined) {
      if (!before) { fix.push(`${place}: the design has no part with the id ${quote(item.id)}. A new part has no "id".`); return; }
      if (taken.has(before.id)) { fix.push(`${place}: the part with the id ${quote(item.id)} is in the file twice. Keep one; a copy has no "id".`); return; }
      taken.add(before.id);
      if (item.kind !== before.kind) { fix.push(`${place}: the part with the id ${quote(item.id)} is a ${before.kind}. To replace it, take it out and add a new part without "id".`); return; }
      // What is written as it was counts as not mentioned: only a change is checked and used.
      const same: PartFile = partFile(before, ids.get(before.id)!);
      item = Object.fromEntries(Object.entries(item).filter(([key, entry]) => key === 'kind' || key === 'children' || (key !== 'id' && JSON.stringify(entry) !== JSON.stringify(same[key]))));
    }
    if (!isDict(item)) return;
    const kind = item.kind, label = before && typeof item.text !== 'string' ? (containers.has(before.kind) ? before.name : before.text.split('\n')[0]) : typeof item.text === 'string' && item.text ? item.text.split('\n')[0] : typeof item.name === 'string' ? item.name : '';
    if (typeof kind !== 'string' || (!before && !(screenKinds as readonly string[]).includes(kind))) {
      fix.push(`${place}: ${kind === undefined ? 'it has no "kind"' : `there is no part ${quote(kind)}`}. The parts are in screens/PARTS.md.${kind === 'free' ? ' Use row, column and card.' : kind === 'custom' ? ' Your own components are added in the studio.' : ''}`);
      return;
    }
    const where = `${place} (${kind}${label ? ` ${quote(label)}` : ''})`;
    if (before && 'keeps' in item) { fix.push(`${where}: "keeps" only tells you what else the part has. Leave it as it was.`); delete item.keeps; }
    if (before && wholeKinds.has(kind)) for (const key of Object.keys(item)) if (key !== 'kind' && key !== 'name') { fix.push(`${where}: a ${kind === 'free' ? 'free canvas' : 'component of their own'} can be moved, named or taken out. ${quote(key)} is changed in the studio.`); delete item[key]; }
    unknown(PART, item, where);
    if (item.required !== undefined && item.required !== null && typeof item.required !== 'boolean') fix.push(`${where}: "required" must be true or false.`);
    else if (item.required === true && !fieldKinds.has(kind as PartKind)) fix.push(`${where}: nobody answers a ${kind}, so it cannot be "required". Take it out.`);
    if (item.columns !== undefined && item.columns !== null && !containers.has(kind as PartKind)) fix.push(`${where}: a ${kind} has no "columns". Put the parts in a row with "columns".`);
    checkOptions(kind as PartKind, item.options, where);
    if (before) for (const key of ['options', 'value', 'columns', 'gap', 'padding', 'name'] as const) if (key in item && (item[key] === null || (key === 'name' && typeof item.name === 'string' && !item.name.trim()))) fix.push(`${where}: "${key}" cannot be emptied. Leave it out to keep it, or write the new one.`);
    // The same for what is inside them: one new limit changes the limit alone.
    const was: Dict = before ? { ...partFile(before, '') } : {};
    const news = (key: 'source' | 'record'): Dict => { const now = item[key], old = was[key]; return !isDict(now) ? {} : Object.fromEntries(Object.entries(now).filter(([name, entry]) => !isDict(old) || (entry !== null && JSON.stringify(entry) !== JSON.stringify(old[name])) || (entry === null && name in old))); };
    const newSource = news('source'), newRecord = news('record');
    const laid = (key: 'source' | 'record', next: Dict) => { const now = item[key] ?? null, old = was[key]; return isDict(now) && isDict(old) ? { ...old, parameters: undefined, ...next } : now; };
    const source = laid('source', newSource), record = laid('record', newRecord);
    const pageOf = (now: Dict, key: 'source' | 'record') => isDict(was[key]) && !('dataPage' in (key === 'source' ? newSource : newRecord)) ? String(now.dataPage) : page(now, `${where}, ${key}`);
    if (source !== null && !isDict(source)) fix.push(`${where}: "source" must be an object.`);
    if (record !== null && !isDict(record)) fix.push(`${where}: "record" must be an object.`);
    if (isDict(source)) unknown(SOURCE, source, `${where}, source`);
    if (isDict(record)) {
      unknown(RECORD, record, `${where}, record`);
      if (record.mode !== undefined && record.mode !== 'single' && record.mode !== 'repeat') fix.push(`${where}, record: "mode" must be single or repeat.`);
    }
    const ref = `n${nodes.length + 1}`;
    const texts = Object.fromEntries(Object.entries(TEXTS).map(([key, max]) => [key, text(item, key, max, where)])) as Record<keyof typeof TEXTS, string | null>;
    if (texts.tone !== null && !(tones as readonly string[]).includes(texts.tone)) fix.push(`${where}: "tone" must be ${tones.join(', ')}, or left out.`);
    else if (texts.tone !== null && texts.tone !== 'neutral' && !toneKinds.has(kind as PartKind)) fix.push(`${where}: a ${kind} does not show a "tone". Take it out.`);
    const variants: readonly string[] = kind === 'button' ? buttonVariants : kind === 'badge' ? badgeVariantList : kind === 'heading' ? headingLevels : [];
    if (texts.variant !== null && !variants.includes(texts.variant)) fix.push(variants.length ? `${where}: "variant" must be ${variants.join(', ')}, or left out.` : `${where}: a ${kind} has no "variant". Take it out.`);
    if (usedFor === 'step' && (!before || 'property' in item) && fieldKinds.has(kind as PartKind) && !texts.property?.trim()) note.push(`${where}: it has no "property", so its answer is not saved in Pega until someone sets one.`);
    if (texts.property?.trim() && !holdsProperty(kind as PartKind)) fix.push(`${where}: a ${kind} has no "property". Take it out.`);
    if (texts.detail?.trim() && ((kind === 'image' && !imageUrl(texts.detail)) || (kind === 'video' && !safeUrl(texts.detail)) || (kind === 'link' && !/^(https:\/\/[^\s"'<>]+|action:\S+|case:.+|\{\.[\w.]+\})$/i.test(texts.detail.trim())))) fix.push(`${where}: ${quote(texts.detail)} is not an address the studio uses. Write one that starts with https://${kind === 'link' ? ', or action: or case: with an ID' : ', or "" for none'}.`);
    // {.Property} in an address is filled from the case: loading it would send that value to whoever runs the address.
    if (texts.detail && texts.detail !== before?.detail) {
      if (addressesIn(kind, texts.detail).some(url => safeUrl(url) && /[{}]/.test(url))) fix.push(`${where}: an address that loads by itself cannot hold { }. It would send a value of the case to that address.`);
      if (kind === 'link' && /^https:.*\{/i.test(texts.detail.trim())) note.push(`${where}: when someone clicks this link, it sends a value of the case to ${quote(texts.detail.trim())}. Tell the person.`);
    }
    const amount = valueLabels[kind as PartKind];
    if (item.value !== undefined && item.value !== null && !amount) fix.push(`${where}: a ${kind} has no "value". Take it out.`);
    const numbers = Object.fromEntries(Object.entries(NUMBERS).map(([key, range]) => [key, key === 'value' && !amount ? null : number(item, key, key === 'value' && amount ? [amount[1], amount[2]] : range, where)])) as Record<keyof typeof NUMBERS, number | null>;
    // A part without its words would show the studio's example ("Current account, Savings account"): never in silence.
    const sample = createNode(kind as PartKind);
    if (!before && !WORDLESS.has(kind)) for (const key of ['text', 'detail'] as const) if (sample[key] && (item[key] === undefined || item[key] === null)) fix.push(`${where}: write its "${key}" (the studio's example: ${quote(sample[key])}), or "" for none.`);
    const value = valueLabels[kind as PartKind], option = SAMPLE_OPTIONS[kind];
    if (!before && value && numbers.value === null && (item.value === undefined || item.value === null)) fix.push(`${where}: set its "value" (${value[0].toLowerCase()}${kind === 'stat' ? ' in %' : ''}), or the studio's example ${sample.value} shows.${kind === 'stat' ? ' For a number without a comparison use metric.' : ''}`);
    if (!before && option && !(isDict(item.options) && option in item.options)) fix.push(`${where}: set its option "${option}", or the studio's example ${String(sample.options[option])} shows.`);
    // What was there already is the person's own, also when this guide would not allow it.
    const listed = (now: Dict, key: 'fields' | 'labels') => isDict(was.source) && !(key in newSource) ? was.source[key] as string[] : names(now[key], `${where}, source`, key);
    nodes.push({
      ref, parent, kind, ...texts, ...numbers, required: item.required === true, options: pairs(item.options, where, 'options'),
      source: isDict(source) ? { dataPage: pageOf(source, 'source'), parameters: pairs(source.parameters, `${where}, source`, 'parameters', isDict(was.source) ? was.source.parameters : undefined), fields: listed(source, 'fields'), labels: listed(source, 'labels'), limit: number(source, 'limit', [1, 500], `${where}, source`) } : null,
      record: isDict(record) ? { dataPage: pageOf(record, 'record'), mode: record.mode === 'repeat' ? 'repeat' : 'single', parameters: pairs(record.parameters, `${where}, record`, 'parameters', isDict(was.record) ? was.record.parameters : undefined), limit: number(record, 'limit', [1, 25], `${where}, record`), sample: pairs(record.sample, `${where}, record`, 'sample') } : null,
    });
    places.push(where);
    kept.push(before ? { node: before, given: new Set(Object.keys(item)), whole: wholeKinds.has(kind) || (item.children ?? null) === null, source: newSource, record: newRecord } : null);
    const shown = label.length > 56 ? `${label.slice(0, 56)}…` : label;
    drawing.push(`${'  '.repeat(depth - 1)}${kind}${(numbers.columns ?? before?.columns) && kind === 'row' ? ` of ${numbers.columns ?? before?.columns}` : ''}${shown ? `: ${[...shown].map(letter => (UNSAFE_TEXT.test(letter) ? ' ' : letter)).join('')}` : ''}${(item.required ?? before?.required) === true ? ' *' : ''}${texts.property ?? before?.property ? `  → .${(texts.property ?? before?.property ?? '').replace(/^\./, '').replace(/[^\w.]/g, '?')}` : ''}`);
    if (item.children === undefined || item.children === null) return;
    if (!Array.isArray(item.children)) { fix.push(`${where}: "children" must be a list of parts.`); return; }
    if (!item.children.length) return;
    if (!containers.has(kind as PartKind)) { fix.push(`${where}: a ${kind} cannot hold other parts. Only ${[...containers].filter(entry => entry !== 'free').join(', ')} can.`); return; }
    if (depth >= deepest) { fix.push(`${where}: parts are nested too deep; at most ${deepest} levels.`); return; }
    item.children.forEach((child, index) => read(child, ref, `${place}.children[${index}]`, depth + 1));
  };
  value.parts.forEach((part, index) => read(part, '', `parts[${index}]`, 1));
  reading.properties = [...new Set(nodes.map(node => (node.property ?? '').trim().replace(/^\./, '')).filter(Boolean))];
  reading.dataPages = [...new Set(nodes.flatMap(node => [node.source?.dataPage ?? '', node.record?.dataPage ?? '']).filter(Boolean))];
  if (fix.length >= FINDINGS_MAX) { fix.length = FINDINGS_MAX; fix.push('There may be more. Fix these first and run the check again.'); }
  if (fix.length) return reading;

  /** What the file says anew inside a source or a record, over what is there: numbers and nulls in parameters stay what they are. */
  const over = <T extends object>(was: T, next: Dict, fresh: T): T => ({ ...was, ...Object.fromEntries(Object.keys(next).map(key => [key, key === 'parameters' && isDict(next.parameters) ? JSON.stringify(Object.fromEntries(Object.entries(next.parameters).map(([name, entry]) => [name.trim(), typeof entry === 'boolean' ? String(entry) : entry]))) : fresh[key as keyof T]])) });

  /** The design with the file laid over it. A part that stays keeps everything the file does not mention. */
  function change(base: Design): ScreenReading {
    const root: StudioNode = { ...base.root, children: [] }, made = new Map<string, StudioNode>([['', root]]), at = new Map<string, string>();
    nodes.forEach((item, index) => {
      const old = kept[index];
      // A free canvas and a component of their own are not in the file's format: they pass through as they are.
      const fresh = old && wholeKinds.has(old.node.kind) ? null : toNode(item, line => fix.push(`${places[index]}: ${line}`));
      let node = fresh;
      if (old) {
        const { node: was, given } = old, options = item.options ?? [];
        node = { ...was, children: old.whole ? was.children : [] };
        if (given.has('name')) node.name = item.name?.trim() || was.name;
        for (const key of ['text', 'detail'] as const) if (given.has(key)) node[key] = item[key] ?? '';
        if (fresh) {
          for (const key of ['tone', 'property', 'required'] as const) if (given.has(key)) Object.assign(node, { [key]: fresh[key] });
          for (const key of ['columns', 'gap', 'padding', 'value'] as const) if (item[key] !== null && given.has(key)) node[key] = fresh[key];
          if (given.has('variant')) { if (was.kind === 'heading') node.level = fresh.level; else node.variant = fresh.variant; }
          if (options.length) node.options = { ...was.options, ...Object.fromEntries(options.map(({ key }) => [key, fresh.options[key]])) };
          if (given.has('source')) node.source = fresh.source && was.source ? over(was.source, old.source, fresh.source) : fresh.source;
          if (given.has('record')) {
            if (fresh.record) node.record = was.record ? over(was.record, old.record, fresh.record) : fresh.record;
            else delete node.record;
          }
        }
      }
      if (!node) return;
      made.get(item.parent ?? '')!.children.push(node);
      made.set(item.ref, node);
      for (const part of flatten(node)) at.set(part.id, places[index]);
    });
    // A part inside a piece that stayed whole was also written somewhere else.
    const all = flatten(root).map(node => node.id);
    if (new Set(all).size !== all.length) { fix.push('A part is in the design twice: once inside a part whose "children" are left out. Write those "children" too.'); return reading; }
    const next = parseDesign({ ...base, theme: theme === null ? base.theme : { ...base.theme, theme }, root });
    const found = (design: Design) => checkDesign(design, { colors: resolveTheme(design.theme), ...(design.usedFor ? { usedFor: design.usedFor } : {}) });
    const old = new Map<string, number>(), key = (issue: { rule: string; nodeId: string }) => `${issue.rule} ${issue.nodeId}`;
    for (const issue of found(base)) old.set(key(issue), (old.get(key(issue)) ?? 0) + 1);
    for (const issue of found(next)) {
      // What the design already had is the person's to decide; a second one of the same kind is new.
      const left = old.get(key(issue)) ?? 0;
      if (left) { old.set(key(issue), left - 1); continue; }
      const line = `${at.get(issue.nodeId) ?? 'The screen'}: ${issue.title}. ${issue.fix}`;
      if (issue.severity === 'error') fix.push(line); else if (issue.severity === 'warning') note.push(line);
    }
    reading.changes = changesOf(base, next);
    // From the design itself, so an option written as text counts too; what a part loaded before is nothing new.
    const loaded = new Map(flatten(base.root).map(node => [node.id, loads(node)]));
    reading.hosts = [...new Set(flatten(next.root).flatMap(node => loads(node).filter(host => !loaded.get(node.id)?.includes(host))))];
    if (!fix.length) reading.design = next;
    return reading;
  }

  try {
    if (against) return change(against);
    const output: AiOutput = { name: reading.name, description: reading.about, theme: theme ?? '', nodes };
    const built = buildDesign(output, 'new', { fix: false });
    if (usedFor) built.design.usedFor = usedFor as UsedFor;
    // What the built-in panel would leave out or change in silence is something for the tool to correct.
    fix.push(...built.warnings);
    reading.hosts = [...new Set(flatten(built.design.root).flatMap(loads))];
    const order = flatten(built.design.root), at = new Map(order.slice(1).map((node, index) => [node.id, places[index]]));
    const buttons = new Set<string>();
    for (const issue of checkDesign(built.design, { colors: resolveTheme(built.design.theme), ...(usedFor ? { usedFor: usedFor as UsedFor } : {}) })) {
      if (issue.rule === 'custom-buttons') buttons.add(issue.nodeId);
      const line = `${at.get(issue.nodeId) ?? 'The screen'}: ${issue.title}. ${issue.fix}`;
      if (issue.severity === 'error') fix.push(line); else if (issue.severity === 'warning') note.push(line);
    }
    if (usedFor === 'step') for (const node of order) if (node.kind === 'button' && !buttons.has(node.id) && /^(submit|next|cancel|back|accept|approve|reject)\b/i.test(node.text.trim())) note.push(`${at.get(node.id) ?? 'A button'}: Pega draws its own buttons under a step. This one does not submit the form.`);
    if (!fix.length) reading.design = built.design;
  } catch (error) { fix.push((error as Error).message); }
  return reading;
}
