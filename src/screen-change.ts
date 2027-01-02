// An existing design as a file for the person's own AI tool (server/own-tool-guide.ts, "change"). Every part carries its
// id. What the file does not mention stays as it was: rules, colours, sizes and pictures cannot be changed through it. src/screen-file.ts reads the answer back against the design, and this file says in words what changed.
import type { Design, StudioNode } from './studio-model.ts';
import { catalogue, containers, createNode, parseDesign } from './studio-model.ts';
import { headingLevels } from './heading-level.ts';
import { toneKinds, valueLabels } from './inspector-labels.ts';
import { fieldKinds, flatten } from './studio.ts';
import { themes } from './themes.ts';
import { UNSAFE_TEXT } from './redesign-moves.ts';
import { boundDynamicKinds } from './widgets.ts';
import { optionSchema } from './rich.ts';
import { defaultSource } from './data-source.ts';
import type { BindableKind } from './data-source.ts';

export type PartFile = Record<string, unknown>;
/** Shown as one piece: a free canvas is placed by hand, and a component of someone's own has its own settings. */
export const wholeKinds: ReadonlySet<string> = new Set(['free', 'custom']);
/** Parts whose text is never shown: nothing to ask for, and nothing to show a tool. */
export const WORDLESS: ReadonlySet<string> = new Set([...containers, 'spacer', 'divider', 'region']);
const dict = (json: string): Record<string, unknown> | undefined => { try { const value = JSON.parse(json || '{}') as unknown; return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined; } catch { return undefined; } };

/** Short ids are easier on the tool; the whole id where two would look the same. */
export function partIds(design: Design): Map<string, string> {
  const all = flatten(design.root).slice(1).map(node => node.id), short = new Map<string, number>();
  for (const id of all) short.set(id.slice(0, 8), (short.get(id.slice(0, 8)) ?? 0) + 1);
  return new Map(all.map(id => [id, short.get(id.slice(0, 8)) === 1 ? id.slice(0, 8) : id]));
}

/** What a part has that the file does not hold, in the tool's words. It stays. */
function keeps(node: StudioNode): string[] {
  const plain = createNode(node.kind), saves = wholeKinds.has(node.kind) ? [...new Set(flatten(node).map(part => part.property).filter(Boolean))].map(name => `.${name}`).join(', ') : '';
  return [node.rules && Object.keys(node.rules).length && 'rules', (node.color || node.background || node.borderColor || node.gradient) && 'own colours', node.detail.includes('data:image/') && 'an uploaded picture', node.backgroundImage && 'a background picture',
    (node.width !== plain.width || node.height !== plain.height) && 'its size', (node.helper || node.info) && 'help text', node.interaction && Object.keys(node.interaction).length && 'effects', node.kind === 'free' && node.children.length && 'the parts on it', saves && `what it saves in Pega: ${saves}`].filter((item): item is string => !!item);
}

/** One part without its children. Only what differs from a new part of its kind, and no example record (it can come from a case). */
export function partFile(node: StudioNode, id: string): PartFile {
  const file: PartFile = { id, kind: node.kind }, plain = createNode(node.kind), put = (key: string, value: unknown, when: unknown) => { if (when) file[key] = value; };
  put('name', node.name, node.name && node.name !== plain.name);
  if (!wholeKinds.has(node.kind)) {
    put('text', node.text, (node.text || plain.text) && !WORDLESS.has(node.kind));
    put('detail', node.detail, (node.detail || plain.detail) && !WORDLESS.has(node.kind) && !node.detail.includes('data:image/'));
    put('tone', node.tone, toneKinds.has(node.kind) && node.tone !== 'neutral');
    put('variant', node.kind === 'heading' ? node.level : node.variant, node.kind === 'heading' ? node.level && headingLevels.includes(node.level) : node.variant);
    put('columns', node.columns, node.kind === 'row');
    put('value', node.value, valueLabels[node.kind]);
    put('required', true, node.required && fieldKinds.has(node.kind));
    put('property', node.property, node.property);
    const options = Object.fromEntries(Object.entries(node.options ?? {}).filter(([key, value]) => value !== plain.options[key]));
    put('options', options, Object.keys(options).length);
    if (node.source?.dataPage) { const parameters = dict(node.source.parameters); put('source', { dataPage: node.source.dataPage, ...(parameters && Object.keys(parameters).length ? { parameters } : {}), fields: node.source.fields, labels: node.source.labels, limit: node.source.limit }, true); }
    if (node.record?.dataPage) { const parameters = dict(node.record.parameters); put('record', { dataPage: node.record.dataPage, mode: node.record.mode, ...(parameters && Object.keys(parameters).length ? { parameters } : {}), limit: node.record.limit }, true); }
  }
  const kept = keeps(node);
  put('keeps', kept, kept.length);
  return file;
}

/** The whole design for the tool. `name` and `for` are there to read, not to change. */
export function changeFile(design: Design): PartFile {
  const ids = partIds(design);
  const part = (node: StudioNode): PartFile => ({ ...partFile(node, ids.get(node.id)!), ...(containers.has(node.kind) && !wholeKinds.has(node.kind) ? { children: node.children.map(part) } : {}) });
  return { name: design.name, ...(design.usedFor ? { for: design.usedFor } : {}), ...(themes.some(theme => theme.id === design.theme.theme) ? { theme: design.theme.theme } : {}), parts: design.root.children.map(part) };
}

/** The design that lies beside the file, to compare with: without example records. */
export function changeBase(design: Design): Design {
  const copy = structuredClone(design);
  for (const node of flatten(copy.root)) if (node.record) node.record = { ...node.record, sample: '{}' };
  return parseDesign(copy);
}

/** Changes when anything of the design does. Not a secret: it only says "you changed this design since". */
export function designStamp(design: Design): string {
  let hash = 5381;
  const { theme, usedFor, root } = parseDesign(JSON.parse(JSON.stringify(design)));
  const text = JSON.stringify([theme, usedFor ?? '', root]);
  for (let index = 0; index < text.length; index++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(index)) >>> 0;
  return `${hash.toString(36)}-${text.length.toString(36)}`;
}

export interface ChangeList { added: string[]; removed: string[]; changed: string[]; moved: string[]; /** Fields that go, with their property. */ lostFields: string[]; /** Changed or moved parts that have rules. */ rules: string[] }
const WORDS: Partial<Record<keyof StudioNode, string>> = { text: 'text', detail: 'content', property: 'property', options: 'settings', source: 'data page', record: 'record', required: 'required', tone: 'colour meaning', variant: 'style', level: 'heading level', columns: 'columns', value: 'value', name: 'name', gap: 'space between', padding: 'space inside' };
/** On one line, without characters that hide or turn text. */
const plainLine = (text: string) => [...text].map(letter => (UNSAFE_TEXT.test(letter) ? ' ' : letter)).join('').replace(/\s+/g, ' ');
/** A value inside a line: short. */
const short = (value: unknown, max = 40) => { if (typeof value === 'boolean') return value ? 'on' : 'off'; const text = value === '' || value === '{}' || value === undefined || value === null || (Array.isArray(value) && !value.length) ? 'none' : plainLine(Array.isArray(value) ? value.join(', ') : String(value)); return typeof value !== 'number' && text !== 'none' ? `“${text.length > max ? `${text.slice(0, max)}…` : text}”` : text; };
/** Parts whose content is an address: the new one is shown. */
const ADDRESSED: ReadonlySet<string> = new Set(['link', 'image', 'video', 'lightbox']);
const INSIDE: Record<string, string> = { dataPage: 'name', parameters: 'parameters', fields: 'fields', labels: 'labels', limit: 'limit', mode: 'mode', sample: 'example' };
/** Names in Pega are always written whole: two long ones can differ at the end only. */
const whole = (value: unknown) => short(value, Number.MAX_SAFE_INTEGER);
/** "old → new". Long texts are cut around the first place where they differ, so the two never look the same. */
const swap = (from: unknown, to: unknown): string => {
  const a = plainLine(String(from ?? '')), b = plainLine(String(to ?? ''));
  if (typeof from !== 'string' || typeof to !== 'string' || !a || !b || (a.length <= 40 && b.length <= 40)) return `${short(from)} → ${short(to)}`;
  let at = 0; while (at < a.length && a[at] === b[at]) at++;
  const start = at > 30 ? at - 15 : 0, part = (text: string) => `“${start ? '…' : ''}${text.slice(start, start + 40)}${text.length > start + 40 ? '…' : ''}”`;
  return `${part(a)} → ${part(b)}`;
};
/** The lines of a part's content that are new or gone: a dropdown's choices, a table's rows. */
const inContent = (word: string, from: string, to: string): string => {
  const a = from.split('\n'), b = to.split('\n'), come = b.filter(line => line.trim() && !a.includes(line)), gone = a.filter(line => line.trim() && !b.includes(line));
  const few = (lines: string[]) => `${lines.slice(0, 4).map(line => short(line)).join(', ')}${lines.length > 4 ? ` and ${lines.length - 4} more` : ''}`;
  return come.length || gone.length ? `${word}${come.length ? ` new ${few(come)}` : ''}${come.length && gone.length ? ';' : ''}${gone.length ? ` gone ${few(gone)}` : ''}` : `${word} in another order, or repeated lines`;
};
/** The options that name a data page or a property of Pega. */
const pegaOptions = (kind: string) => (optionSchema[kind] ?? []).filter(option => option.key === 'target' || ('list' in option && option.list)); // and where a click goes
const optionWord = (kind: string, key: string) => (optionSchema[kind]?.find(option => option.key === key)?.label ?? key).replace(/^./, first => first.toLowerCase());
/** Where an answer is saved and where rows come from are read first. */
const weight = (words: Iterable<string>, kind: string) => { const first = ['property', 'data page', 'record', ...pegaOptions(kind).map(option => optionWord(kind, option.key)), optionWord(kind, 'dataPageParameters')]; return [...words].some(word => first.some(start => word.startsWith(`${start} `))) ? 0 : [...words].some(word => /required$/.test(word)) ? 1 : 2; };
const given = (value: unknown) => value === null ? 'null' : value === '' ? 'empty' : whole(value);
/** Parameters one by one: a new value at the end of a long list must not hide. */
const inParameters = (word: string, from: unknown, to: unknown): string[] => {
  const a = dict(String(from ?? '')), b = dict(String(to ?? ''));
  return a && b ? [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key])).map(key => `${word} parameter ${plainLine(key)} ${Object.hasOwn(a, key) ? given(a[key]) : 'none'} → ${Object.hasOwn(b, key) ? given(b[key]) : 'none'}`) : [`${word} parameters ${whole(from)} → ${whole(to)}`];
};
/** What differs inside a source or a record. One that is new is compared with the studio's own start values. */
function inBinding(word: string, kind: string, from: unknown, to: unknown): string[] {
  const a = (from ?? {}) as Record<string, unknown>, b = (to ?? {}) as Record<string, unknown>;
  if (!b.dataPage) return [`${word} ${whole(a.dataPage)} → none`];
  const start: Record<string, unknown> = a.dataPage ? a : word === 'record' ? { mode: 'single', limit: 10, parameters: '{}', sample: '{}' } : { ...defaultSource(kind as BindableKind), dataPage: '' };
  return [...new Set([...Object.keys(b), ...(a.dataPage ? Object.keys(a) : [])])].filter(name => JSON.stringify(start[name]) !== JSON.stringify(b[name]))
    .flatMap(name => name === 'parameters' ? inParameters(word, start[name], b[name]) : [`${word} ${INSIDE[name] ?? name} ${name === 'sample' ? '' : `${name === 'dataPage' || name === 'fields' ? whole(a[name]) : short(start[name])} → `}${name === 'dataPage' || name === 'fields' ? whole(b[name]) : name === 'sample' ? 'changed' : short(b[name])}`]);
}
/** What a new part has to do with Pega. */
const bound = (node: StudioNode) => [node.property && `.${node.property}`, node.required && 'required', ...(node.source?.dataPage ? [`rows from ${node.source.dataPage}`, ...inBinding('', node.kind, undefined, node.source).filter(line => !line.startsWith(' name ')).map(line => line.trim())] : []),
  ...(node.record?.dataPage ? [`record from ${node.record.dataPage}`, ...inBinding('record', node.kind, undefined, node.record).filter(line => !line.startsWith('record name ')).map(line => line.replace(/^record /, ''))] : []),
  ...pegaOptions(node.kind).filter(option => node.options?.[option.key] && node.options[option.key] !== createNode(node.kind).options[option.key]).map(option => `${optionWord(node.kind, option.key)} ${String(node.options[option.key])}`),
  node.options?.dataPageParameters && `${optionWord(node.kind, 'dataPageParameters')} ${String(node.options.dataPageParameters)}`].filter(Boolean).join(', ');
/** An address inside a part's content; an uploaded picture is named, not written out. */
const inAddress = (from: string, to: string) => {
  const lines = (text: string) => text.replace(/data:image\/[^\s|]*/g, '(uploaded picture)').split('\n'), a = lines(from), b = lines(to);
  const gone = a.filter(line => line && !b.includes(line)), come = b.filter(line => line && !a.includes(line));
  return `address ${gone.length ? short(gone.join(', '), 400) : a.join('') ? 'the same' : 'none'} → ${come.length ? short(come.join(', '), 2000) : b.join('') ? 'the same, in another order or fewer' : 'none'}`;
};
/** A part in a person's words. */
export function partWords(node: StudioNode): string {
  const kind = catalogue.find(item => item.kind === node.kind)?.label ?? node.kind, words = plainLine(containers.has(node.kind) || node.kind === 'custom' ? node.name : node.text.split('\n')[0]).trim();
  return words && words !== kind ? `${kind} “${words.length > 50 ? `${words.slice(0, 50)}…` : words}”` : kind;
}

export function changesOf(before: Design, after: Design): ChangeList {
  const list: ChangeList = { added: [], removed: [], changed: [], moved: [], lostFields: [], rules: [] };
  const old = new Map(flatten(before.root).map(node => [node.id, node])), now = new Map(flatten(after.root).map(node => [node.id, node]));
  const parents = (root: StudioNode) => new Map(flatten(root).flatMap(node => node.children.map(child => [child.id, node.id] as const)));
  const oldParent = parents(before.root), newParent = parents(after.root);
  if (before.theme.theme !== after.theme.theme) list.changed.push(`Theme: ${themes.find(theme => theme.id === after.theme.theme)?.label ?? after.theme.theme}`);
  const changed: { line: string; weight: number }[] = [];
  // Two parts with the same words: the property tells them apart.
  const twice = new Map<string, number>(); for (const node of now.values()) twice.set(partWords(node), (twice.get(partWords(node)) ?? 0) + 1);
  const named = (node: StudioNode) => `${partWords(node)}${(twice.get(partWords(node)) ?? 0) > 1 && node.property ? ` (.${node.property})` : ''}`;
  for (const node of now.values()) {
    const was = old.get(node.id);
    if (!was) { // The outermost new part, and every one inside it that has to do with Pega.
      const pega = bound(node); if (pega || old.has(newParent.get(node.id) ?? '')) list.added.push(`${partWords(node)}${pega ? ` (${pega})` : ''}`); continue; }
    const words = new Set<string>();
    for (const key of Object.keys({ ...was, ...node }) as (keyof StudioNode)[]) {
      if (key === 'children' || JSON.stringify(was[key]) === JSON.stringify(node[key])) continue;
      const from = was[key], to = node[key], word = WORDS[key] ?? key;
      if (key === 'required') words.add(to ? 'now required' : 'no longer required');
      else if (key === 'options') for (const option of Object.keys({ ...was.options, ...node.options })) { if (was.options[option] !== node.options[option]) { const pega = pegaOptions(node.kind).some(item => item.key === option), label = optionWord(node.kind, option); if (option === 'dataPageParameters') inParameters(label, was.options[option], node.options[option]).forEach(line => words.add(line)); else words.add(`${label} ${pega ? `${whole(was.options[option])} → ${whole(node.options[option])}` : swap(was.options[option], node.options[option])}`); } }
      else if (key === 'source' || key === 'record') inBinding(word, node.kind, from, to).forEach(line => words.add(line));
      else if (key === 'property') words.add(`${word} ${whole(from)} → ${whole(to)}`);
      else if (key === 'detail' && ADDRESSED.has(node.kind)) words.add(inAddress(String(from), String(to)));
      else if (key === 'detail') words.add(inContent(word, String(from), String(to)));
      else words.add(typeof to === 'object' || typeof from === 'object' ? word : `${word} ${swap(from, to)}`);
    }
    if (was.rules && Object.keys(was.rules).length && (words.size || oldParent.get(node.id) !== newParent.get(node.id))) list.rules.push(partWords(node));
    if (words.size) changed.push({ line: `${named(node)}: ${[...words].sort((a, b) => weight([a], node.kind) - weight([b], node.kind)).join(', ')}`, weight: weight(words, node.kind) });
    if (node.id !== after.root.id && oldParent.get(node.id) !== newParent.get(node.id)) list.moved.push(partWords(node));
    const order = (children: readonly StudioNode[], other: ReadonlyMap<string, string>) => children.map(child => child.id).filter(id => other.get(id) === node.id).join();
    if (order(was.children, newParent) !== order(node.children, oldParent)) list.moved.push(node.id === after.root.id ? 'The order on the page' : `The order in ${partWords(node)}`);
  }
  for (const node of old.values()) if (!now.has(node.id)) {
    // What saves or shows a property is always named; of anything else only the outermost part.
    const field = node.property && (fieldKinds.has(node.kind) || boundDynamicKinds.has(node.kind) || node.kind === 'custom');
    if (field) list.lostFields.push(`${partWords(node)} (.${node.property})`);
    else if (node.property || now.has(oldParent.get(node.id) ?? '')) list.removed.push(`${partWords(node)}${node.property ? ` (.${node.property})` : ''}`);
  }
  list.changed.push(...changed.sort((a, b) => a.weight - b.weight).map(item => item.line));
  return list;
}
export const nothingChanged = (list: ChangeList) => !list.added.length && !list.removed.length && !list.changed.length && !list.moved.length && !list.lostFields.length;
