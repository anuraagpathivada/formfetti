// A Figma frame as a screen file (src/screen-file.ts), by fixed rules and without AI: a text with a box under it is a
// field, a filled box with a word in it is a button, boxes side by side are a row. A drawing does not say what a part IS,
// so what had to be guessed or left out is told in the notes. Node fields as in Figma's REST API description
// (github.com/figma/rest-api-spec, openapi.yaml).
import { UNSAFE_TEXT } from './redesign-moves.ts';
import { readScreen } from './screen-file.ts';

export interface FigmaBox { x: number; y: number; width: number; height: number }
interface Paint { type?: string; visible?: boolean; opacity?: number; color?: { r: number; g: number; b: number; a?: number } }
export interface FigmaNode {
  id?: string; name?: string; type?: string; visible?: boolean; opacity?: number; children?: FigmaNode[];
  absoluteBoundingBox?: FigmaBox | null; fills?: Paint[]; strokes?: Paint[]; strokeWeight?: number; cornerRadius?: number; rectangleCornerRadii?: number[];
  effects?: { type?: string; visible?: boolean }[]; characters?: string; style?: { fontSize?: number; fontWeight?: number };
  clipsContent?: boolean; componentId?: string; componentProperties?: Record<string, { type?: string; value?: unknown }>;
}
export type FigmaUse = 'step' | 'page';
type Part = Record<string, unknown> & { kind: string; children?: Part[] };
/** Something drawn, in the order people read it: words on their own, a finished part, or a box still to be understood. */
interface Item { box: FigmaBox; part?: Part; words?: FigmaNode; field?: boolean; /** What an open menu below a dropdown lists. */ choices?: string[] }

/** Parts one frame may become; a file holds 300 (ai-design.ts AI_NODE_MAX). */
export const NODES_MAX = 15_000;
const PARTS_MAX = 280, DEPTH_MAX = 9, LABEL_MAX = 120;
const FIELDS = new Set(['input', 'textarea', 'select', 'date', 'checkbox', 'radio', 'switch', 'slider', 'fileupload']);
const TICKS = new Set(['checkbox', 'radio', 'switch']);
/** What a layer is called, as design libraries name them. First match wins, so the narrow names come first. */
const NAMES: readonly (readonly [RegExp, string])[] = [
  [/\btool ?tip\b/, 'tooltip'],
  [/\b(text ?area|multi ?line)\b/, 'textarea'], [/\b(date ?picker|date ?field|date ?input|calendar ?input)\b/, 'date'],
  [/\b(select|drop ?down|combo ?box|picker)\b/, 'select'], [/\bcheck ?box\b/, 'checkbox'], [/\bradio\b/, 'radio'], [/\b(switch|toggle)\b/, 'switch'],
  [/\b(file ?upload|drop ?zone|uploader|upload)\b/, 'fileupload'], [/\b(slider)\b/, 'slider'], [/\b(input|text ?field|text ?box|form ?field|field)\b/, 'input'],
  [/\b(button|btn|cta)\b/, 'button'], [/\b(badge|chip|pill|tag|status)\b/, 'badge'], [/\b(alert|banner|callout|notification|notice)\b/, 'alert'],
  [/\b(table|data ?grid)\b/, 'datatable'], [/\b(divider|separator)\b/, 'divider'],
];
const PEGA_BUTTONS = /^(submit|next|continue|cancel|back|previous|accept|approve|reject)$/i;

/** `RadioButton_Group/Large` → `radio button group large`. */
const spoken = (name = '') => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[^A-Za-z\d]+/g, ' ').trim().toLowerCase();
/** Plain words: no hidden characters (the file refuses them), and no line breaks. */
export function words(value: unknown, max = LABEL_MAX): string {
  // A Persian word may hold a joiner that keeps its halves apart; a space is the way to write it without one.
  const plain = [...String(value ?? '').replace(/(?<=\p{Script=Arabic})\u200c(?=\p{Script=Arabic})/gu, ' ').replace(/\r\n?|\u2028|\u2029/g, '\n')].filter(letter => letter === '\n' || (!UNSAFE_TEXT.test(letter) && letter !== '\ufe0f')).join('').replace(/\s+/g, ' ').trim();
  return [...plain].length > max ? `${[...plain].slice(0, max - 1).join('').trimEnd()}…` : plain;
}
const shows = (node: FigmaNode) => node.visible !== false && node.opacity !== 0;
const paints = (list?: Paint[]) => (Array.isArray(list) ? list : []).filter(paint => paint && paint.visible !== false && paint.opacity !== 0);
const solid = (node: FigmaNode) => paints(node.fills).find(paint => paint.type === 'SOLID')?.color;
const NONE: FigmaBox = { x: 0, y: 0, width: 0, height: 0 };
const boxOf = (node: FigmaNode): FigmaBox => { const box = node.absoluteBoundingBox; return box && [box.x, box.y, box.width, box.height].every(Number.isFinite) ? box : NONE; };
/** What people see of a node's children: nothing hidden or cut off, and a "*" on its own belongs to the words beside it. */
function kids(node: FigmaNode): FigmaNode[] {
  const frame = boxOf(node), cut = (box: FigmaBox) => node.clipsContent === true && frame !== NONE && box !== NONE && (box.x >= frame.x + frame.width || box.y >= frame.y + frame.height || box.x + box.width <= frame.x || box.y + box.height <= frame.y);
  const list = (Array.isArray(node.children) ? node.children : []).filter(child => child && typeof child === 'object' && shows(child) && !cut(boxOf(child)));
  for (const star of list.filter(child => child.type === 'TEXT' && /^\s*\*\s*$/.test(child.characters ?? ''))) {
    const at = boxOf(star), beside = list.map((child, index) => ({ child, index, box: boxOf(child) })).filter(({ child, box }) => child.type === 'TEXT' && child !== star && Math.abs(box.y + box.height / 2 - at.y - at.height / 2) < 12 && Math.abs(at.x - box.x - box.width) < 40)[0];
    list.splice(list.indexOf(star), 1);
    if (beside) list[list.indexOf(beside.child)] = { ...beside.child, characters: `${beside.child.characters} *` };
  }
  return list;
}
const union = (boxes: FigmaBox[]): FigmaBox => {
  const real = boxes.filter(box => box !== NONE); if (!real.length) return NONE;
  const x = Math.min(...real.map(box => box.x)), y = Math.min(...real.map(box => box.y));
  return { x, y, width: Math.max(...real.map(box => box.x + box.width)) - x, height: Math.max(...real.map(box => box.y + box.height)) - y };
};
const textsIn = (node: FigmaNode): FigmaNode[] => node.type === 'TEXT' ? (words(node.characters) ? [node] : []) : kids(node).flatMap(textsIn);
const roleOf = (node: FigmaNode) => NAMES.find(([pattern]) => pattern.test(spoken(node.name)))?.[1];
/** Is one of these drawn inside this box? */
const holds = (node: FigmaNode, wanted: (role: string, child: FigmaNode) => boolean, depth = 4): boolean => depth > 0 && kids(node).some(child => child.type !== 'TEXT' && (wanted(roleOf(child) ?? '', child) || holds(child, wanted, depth - 1)));
const holdsControl = (node: FigmaNode) => holds(node, role => FIELDS.has(role) || role === 'button');
const within = (box: FigmaBox, outer: FigmaBox) => box.x >= outer.x - 1 && box.y >= outer.y - 1 && box.x + box.width <= outer.x + outer.width + 1 && box.y + box.height <= outer.y + outer.height + 1;
/** In older files a box is a rectangle with its content on top of it, not around it: put the content in. */
function nested(node: FigmaNode): FigmaNode[] {
  let list = kids(node); const outer = boxOf(node), size = (box: FigmaBox) => box.width * box.height;
  for (const back of list.filter(child => child.type === 'RECTANGLE' && framed(child) && boxOf(child).height >= 24 && boxOf(child).width >= 60 && !paints(child.fills).some(paint => paint.type === 'IMAGE')).sort((a, b) => size(boxOf(a)) - size(boxOf(b)))) {
    const box = boxOf(back), at = list.indexOf(back), on = list.filter((child, index) => index > at && boxOf(child) !== NONE && within(boxOf(child), box));
    if (!on.length) continue;
    if (size(box) >= size(outer) * 0.95) { list = list.filter(child => child !== back); continue; }
    list = list.flatMap(child => child === back ? [{ ...back, type: 'FRAME', children: on }] : on.includes(child) ? [] : [child]);
  }
  return list;
}
/** Counted without recursion, so a hostile file cannot exhaust the stack. */
export function tooLarge(root: FigmaNode): boolean {
  const open: [FigmaNode, number][] = [[root, 0]]; let count = 0;
  for (let next = open.pop(); next; next = open.pop()) { count += 1; if (count > NODES_MAX || next[1] > 200) return true; for (const child of Array.isArray(next[0]?.children) ? next[0].children : []) open.push([child, next[1] + 1]); }
  return false;
}
const hex = (color: { r: number; g: number; b: number }) => `#${[color.r, color.g, color.b].map(part => Math.round(Math.max(0, Math.min(1, part)) * 255).toString(16).padStart(2, '0')).join('')}`;
const colourful = (color: { r: number; g: number; b: number }) => Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b) > 0.15;
/** A box people can see: a line around it, a shadow, or a colour of its own. */
const framed = (node: FigmaNode) => paints(node.strokes).length > 0 || (node.effects ?? []).some(effect => effect.visible !== false && effect.type === 'DROP_SHADOW') || paints(node.fills).length > 0;
const median = (list: number[]) => { const sorted = [...list].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)] ?? 14; };

export interface FigmaScreen { /** For readScreen. */ file: Record<string, unknown>; /** What was guessed or left out, for the person. */ notes: string[] }

/** A frame with fields is a step form, one without is a page: a page cannot save what people fill in. */
export function figmaScreen(root: FigmaNode): FigmaScreen {
  const form = convert(root, 'step'), screen = form.fields ? form : convert(root, 'page');
  // One part the studio refuses must not cost the whole frame: its words stay.
  for (let turn = 0; turn < 20 && (screen.file.parts as Part[]).length; turn += 1) {
    const bad = readScreen(screen.file).fix.map(line => /^parts((?:\[\d+\]|\.children)+)/.exec(line)).find(Boolean);
    if (!bad) break;
    let list = screen.file.parts as Part[], part: Part | undefined, at = 0;
    for (const [, index] of bad[1].matchAll(/\[(\d+)\]/g)) { if (part) list = part.children ?? []; at = Number(index); part = list[at]; }
    if (!part || part.children || part.kind === 'text') break;
    const text = words(part.text) || 'Part'; list[at] = { kind: 'text', text };
    screen.notes.push(`“${text}” came along as words only.`);
  }
  return screen;
}
function convert(root: FigmaNode, use: FigmaUse): FigmaScreen & { fields: number } {
  const all = textsIn(root), body = median(all.map(node => node.style?.fontSize ?? 14)), names = new Set<string>();
  const sizes = [...new Set(all.map(node => node.style?.fontSize ?? 14).filter(size => size >= body * 1.15))].sort((a, b) => b - a);
  const left = { icons: 0, pictures: 0, buttons: [] as string[], placeholders: 0, more: 0, boxes: 0, loose: [] as string[], unnamed: 0, commas: false, tips: [] as string[], helps: [] as string[], cut: [] as string[] }, guessed: string[] = [], accents = new Map<string, number>();
  let count = 0, fields = 0;

  /** A property name from a label, as the guide asks: capitals, no spaces, each once. */
  const property = (label: string) => {
    const latin = label.replace(/ß/g, 'ss').replace(/æ/gi, 'ae').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/đ/gi, 'd');
    const base = (latin.normalize('NFKD').replace(/[^\p{ASCII}]/gu, '').match(/[A-Za-z\d]+/g) ?? []).slice(0, 5).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^\d+/, '').slice(0, 40) || 'Answer';
    if (base === 'Answer' && !/answer/i.test(label)) left.unnamed += 1;
    let name = base; for (let next = 2; names.has(name.toLowerCase()); next += 1) name = `${base}${next}`;
    names.add(name.toLowerCase()); return name;
  };
  const made = (part: Part): Part | undefined => { if (count >= PARTS_MAX) { left.more += 1; return undefined; } count += 1; return part; };

  function field(kind: string, label: string, hint: string, options: string[] = []): Part | undefined {
    const choices = [...new Map(options.filter(Boolean).map(choice => [choice.toLowerCase(), choice])).values()];
    const required = /\*\s*$|\(required\)\s*$/i.test(label), text = words(label.replace(/\s*(\*|\(required\)|\(optional\))\s*$/i, '')) || words(hint) || 'Answer';
    let is = kind;
    if (is === 'input' && (/\b(date|birthday)\b/i.test(text) || /^(dd|mm|yyyy)[/.\- ](dd|mm|yyyy)/i.test(hint))) is = 'date';
    if (is === 'input' && /^(select|choose|pick)\b/i.test(hint)) is = 'select';
    const type = is !== 'input' ? '' : /\be-?mail\b/i.test(text) ? 'email' : /\b(phone|mobile|telephone)\b/i.test(text) ? 'phone' : /\b(amount|price|cost|salary|income)\b/i.test(text) ? 'currency' : '';
    if (is !== kind || type) guessed.push(`“${text}” is ${is === 'date' ? 'a date' : is === 'select' ? 'a dropdown' : type === 'email' ? 'an email address' : type === 'phone' ? 'a phone number' : 'an amount of money'}`);
    const part: Part = { kind: is, text, property: property(text), ...(required ? { required: true } : {}), ...(type ? { options: { type } } : {}) };
    if (is === 'select' || is === 'radio') part.detail = choices.length ? choices.join('\n') : 'First choice\nSecond choice';
    else if (is !== 'slider') part.detail = '';
    if (is === 'select' && !choices.length) left.placeholders += 1;
    if (is === 'slider') part.value = 50;
    fields += 1;
    return made(part);
  }
  function button(node: FigmaNode, label: string): Part | undefined {
    const color = solid(node), text = words(label, 60);
    if (color && colourful(color)) accents.set(hex(color), (accents.get(hex(color)) ?? 0) + 1);
    if (use === 'step' && PEGA_BUTTONS.test(text)) { left.buttons.push(text); return undefined; }
    return made({ kind: 'button', text, detail: '', variant: color && (colourful(color) || Math.max(color.r, color.g, color.b) < 0.4) ? 'default' : paints(node.strokes).length ? 'outline' : color ? 'secondary' : 'ghost' });
  }
  function text(node: FigmaNode): Part | undefined {
    const size = node.style?.fontSize ?? 14, weight = node.style?.fontWeight ?? 400, label = String(node.characters ?? '').split(/\r\n?|[\n\u2028\u2029]/).map(line => words(line, 2000)).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000), at = sizes.indexOf(size);
    const heading = label.length <= 90 && (at >= 0 || (weight >= 600 && label.length <= 60));
    if (!heading) return made({ kind: 'text', text: label });
    const variant = use === 'page' && at === 0 ? 'page' : at === -1 || (at > (use === 'page' ? 1 : 0) && sizes.length > 1) ? 'subsection' : 'section';
    return made({ kind: 'heading', text: words(label), variant });
  }
  /** Rows of a table: words on one height are one row, and a cell belongs to the column it stands under. */
  function table(node: FigmaNode): Part | undefined {
    const rows: FigmaNode[][] = [], across = (entry: FigmaNode) => boxOf(entry).x, middle = (entry: FigmaNode) => boxOf(entry).y + boxOf(entry).height / 2;
    for (const entry of textsIn(node).sort((a, b) => middle(a) - middle(b))) { const last = rows.at(-1); if (last && Math.abs(middle(last[0]) - middle(entry)) < 8) last.push(entry); else rows.push([entry]); }
    const often = new Map<number, number>(); for (const row of rows) if (row.length > 1) often.set(row.length, (often.get(row.length) ?? 0) + 1);
    const wide = [...often].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0], top = rows.findIndex(row => row.length === wide);
    if (!wide || rows.length - top < 2) return undefined;
    const header = [...rows[top]].sort((a, b) => across(a) - across(b)), plain = (value: string) => { if (value.includes(',')) left.commas = true; return value.replace(/,/g, ''); };
    const nearest = (entry: FigmaNode) => { const box = boxOf(entry); let best = 0, far = Infinity; header.forEach((head, index) => { const other = boxOf(head), away = Math.min(Math.abs(box.x - other.x), Math.abs(box.x + box.width - other.x - other.width), Math.abs(box.x + box.width / 2 - other.x - other.width / 2)); if (away < far) { far = away; best = index; } }); return best; };
    const lines = rows.slice(top + 1).filter(row => row.length > 1 || header.length < 3).map(row => { const cells = header.map(() => ''); for (const entry of [...row].sort((a, b) => across(a) - across(b))) { const at = nearest(entry); cells[at] = `${cells[at]} ${words(entry.characters, 60)}`.trim(); } return cells; });
    if (!lines.length) return undefined;
    const before = rows.slice(0, top).flat(), title = before.length ? words(before[0].characters) : 'Table';
    const gone = [...(header.length > 8 ? [`${header.length - 8} columns`] : []), ...(lines.length > 7 ? [`${lines.length - 7} example rows`] : []), ...before.slice(1).map(entry => `“${words(entry.characters, 40)}”`)];
    if (gone.length) left.cut.push(`table “${title}”: ${gone.slice(0, 4).join(', ')}`);
    return made({ kind: 'datatable', text: title, detail: [header.map(entry => words(entry.characters, 60)), ...lines.slice(0, 7)].map(row => row.slice(0, 8).map(plain).join(', ')).join('\n') });
  }
  /** Rows under each other with their words in the same columns are a table, whatever the layer is called. */
  function tabular(node: FigmaNode): boolean {
    const rows = kids(node), cells = rows.map(row => row.type === 'TEXT' ? [] : textsIn(row).sort((a, b) => boxOf(a).x - boxOf(b).x));
    return rows.length >= 3 && cells[0].length >= 3 && cells.every(row => row.length === cells[0].length && row.every((entry, index) => Math.abs(boxOf(entry).x - boxOf(cells[0][index]).x) < 12 && Math.abs(boxOf(entry).y - boxOf(row[0]).y) < 8)) && rows.every((row, index) => !index || boxOf(row).y >= boxOf(rows[index - 1]).y + boxOf(rows[index - 1]).height - 2) && !holdsControl(node);
  }

  /** What a box is, when its name or its looks say so. `undefined`: look inside; `null`: nothing to show. */
  function known(node: FigmaNode, options = ''): Item | null | undefined {
    const box = boxOf(node), texts = textsIn(node), type = node.type ?? '', pictures = paints(node.fills).some(paint => paint.type === 'IMAGE');
    const as = (part: Part | undefined, isField = false): Item | null => part ? { box, part, field: isField } : null;
    if (type === 'TEXT') return texts.length ? { box, words: node } : null;
    if (!texts.length) {
      if (pictures && box.width >= 48 && box.height >= 48) { left.pictures += 1; return as(made({ kind: 'image', text: words(node.name) || 'Picture', detail: '' })); }
      if (type === 'LINE' || ((type === 'RECTANGLE' || type === 'VECTOR') && box.width >= 80 && box.height <= 2)) return as(made({ kind: 'divider' }));
    }
    const drawn = ['FRAME', 'INSTANCE', 'COMPONENT', 'GROUP', 'RECTANGLE', 'COMPONENT_SET'].includes(type);
    if (!drawn) { left.icons += 1; return null; }
    // A plain frame may be called after what it is about ("Select plan"), so its looks must agree with its name.
    const named = roleOf(node), component = type === 'INSTANCE' || type === 'COMPONENT', control = holdsControl(node), first = texts.length ? words(texts[0].characters) : '';
    const fieldlike = framed(node) ? box.height <= 72 || ((named === 'textarea' || named === 'fileupload') && box.height <= 240) : kids(node).some(child => child.type !== 'TEXT' && framed(child));
    const role = component || !named || TICKS.has(named) || named === 'datatable' || (named === 'fileupload' && !holds(node, other => FIELDS.has(other))) || (!control && (!FIELDS.has(named) || fieldlike)) ? named : undefined;
    // "Option" in a group called Radio or Checkbox: a mark and its words.
    if (options && !named && texts.length === 1 && kids(node).some(child => child.type !== 'TEXT' && !textsIn(child).length)) return { box, field: true, part: { kind: options, text: first } };
    const inside = holds(node, (other, child) => FIELDS.has(other) && (textsIn(child).length > 0 || boxOf(child).width > box.width * 0.6 || (TICKS.has(other) && other !== role)));
    if (role === 'tooltip') { if (first) left.tips.push(first); return null; }
    if (role === 'button' && texts.length >= 1 && texts.length <= 2) return as(button(node, first));
    if (role === 'badge' && texts.length === 1 && first.length <= 40) return as(made({ kind: 'badge', text: first, variant: 'secondary' }));
    if (role === 'alert' && !holds(node, other => FIELDS.has(other)) && texts.length >= 1 && texts.length <= 3) return as(made({ kind: 'alert', text: first, detail: words(texts.slice(1).map(entry => words(entry.characters, 400)).join(' '), 400) }));
    if (role === 'divider' && !texts.length) return as(made({ kind: 'divider' }));
    if (role === 'datatable') { const part = table(node); if (part) return as(part); }
    if (!role && !framed(node) || !role && texts.length >= 9) { if (tabular(node)) { const part = table(node); if (part) return as(part); } }
    if (role && TICKS.has(role) && texts.length > 1) return undefined;
    if (role && TICKS.has(role) && texts.length === 1 && !inside) return { box, field: true, part: { kind: role, text: first } };
    if (role && TICKS.has(role) && !texts.length) return { box, field: true, part: { kind: role, text: '' } };
    // A whole field as libraries draw it: its label above the box, a hint in it. Several fields in one box are looked at one by one.
    if (role && FIELDS.has(role) && !inside && texts.length <= 4) {
      const inner = kids(node).find(child => child.type !== 'TEXT' && framed(child) && boxOf(child).height >= 24 && boxOf(child).width > box.width * 0.6);
      const above = inner ? texts.filter(entry => boxOf(entry).y + boxOf(entry).height <= boxOf(inner).y + 2) : [], within = inner ? texts.filter(entry => !above.includes(entry) && boxOf(entry).y < boxOf(inner).y + boxOf(inner).height) : texts;
      const labelled = above[0] ?? texts.find(entry => /\blabel\b/.test(spoken(entry.name))), hint = within.find(entry => entry !== labelled);
      if (role === 'fileupload') for (const entry of texts.slice(1)) if (entry !== labelled && entry !== hint) left.helps.push(words(entry.characters));
      for (const entry of texts) if (role !== 'fileupload' && entry !== labelled && !within.includes(entry) && !above.includes(entry)) left.helps.push(words(entry.characters));
      return { box, field: true, part: { kind: role, text: labelled ? words(labelled.characters) : '', hint: hint ? words(hint.characters) : '' } };
    }
    if (control || (role && !['input', 'datatable'].includes(role))) return undefined;
    // No name to go by: only the looks. One word in a filled, button-high box; an empty or nearly empty framed box as wide as a field.
    const flat = box.height >= 24 && box.height <= 64, rounded = (node.cornerRadius ?? node.rectangleCornerRadii?.[0] ?? 0) > 0, color = solid(node);
    if (flat && texts.length === 1 && first.length <= 32 && framed(node)) {
      const word = boxOf(texts[0]), middle = Math.abs(word.x + word.width / 2 - box.x - box.width / 2) < Math.max(6, box.width * 0.06);
      if (middle && rounded && (color && (colourful(color) || Math.max(color.r, color.g, color.b) < 0.4) || box.width < 220)) return as(button(node, first));
    }
    if (framed(node) && box.width >= 100 && texts.length <= 1 && (flat || (box.height > 64 && box.height <= 220 && !kids(node).some(child => child.type !== 'TEXT'))) && (paints(node.strokes).length > 0 || rounded) && !pictures && !(color && colourful(color))) {
      if (texts.length && boxOf(texts[0]).width > box.width * 0.95 && box.height > 64) return undefined;
      return { box, field: true, part: { kind: flat ? 'input' : 'textarea', text: '', hint: first, loose: true } };
    }
    if (type === 'RECTANGLE') return null;
    return undefined;
  }

  /** The label of a box: the words right above it, or beside a tick box. They are used up. */
  function label(items: Item[], target: Item, beside: boolean): string {
    const { x, y, width, height } = target.box;
    const above = (item: Item, far: number) => !!item.words && item.box.y + item.box.height <= y + 4 && y - (item.box.y + item.box.height) < far && item.box.x < x + width && item.box.x >= x - 12 && words(item.words.characters).length <= 90;
    const near = items.filter(item => item.words && (beside
      ? item.box.x >= x && item.box.x - (x + width) < 40 && Math.abs(item.box.y + item.box.height / 2 - y - height / 2) < Math.max(10, height / 2)
      : above(item, 28)))
      .sort((a, b) => beside ? a.box.x - b.box.x : b.box.y - a.box.y)[0]
      // Not right above it: to its left on the same line, or a little higher.
      ?? (beside ? undefined : items.filter(item => item.words && words(item.words.characters).length <= 60 && item.box.x + item.box.width <= x + 2 && x - item.box.x - item.box.width < 240 && Math.abs(item.box.y + item.box.height / 2 - y - Math.min(height, 48) / 2) < 12).sort((a, b) => b.box.x - a.box.x)[0]
        ?? items.filter(item => above(item, 40)).sort((a, b) => b.box.y - a.box.y)[0]);
    if (!near) return '';
    items.splice(items.indexOf(near), 1); target.box = union([near.box, target.box]);
    return words(near.words!.characters);
  }

  function settle(items: Item[]): void {
    // Words first: what belongs to a field must not become a text of its own.
    for (const item of items.filter(entry => entry.field && entry.part)) {
      const { kind, hint = '', loose } = item.part as Part & { hint?: string; loose?: boolean }, beside = TICKS.has(kind);
      const found = String(item.part!.text ?? '') || label(items, item, beside);
      if (beside && !found) { items.splice(items.indexOf(item), 1); left.icons += 1; continue; }
      // A plain box without a label near it is a decoration, unless words in it ask for something.
      if (loose && !found && !/^(enter|type|search|select|choose|e\.g|dd)/i.test(String(hint))) { items.splice(items.indexOf(item), 1); if (hint) items.push({ box: item.box, part: made({ kind: 'text', text: String(hint) }) }); if (hint) left.loose.push(String(hint)); else left.boxes += 1; continue; }
      item.part = kind === 'radio' ? { kind, text: found } : field(kind, found, String(hint), item.choices);
    }
    // Radio buttons that follow each other are one question; the words above them ask it.
    const radios = items.filter(item => item.part?.kind === 'radio' && item.part.property === undefined).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    const groups: Item[][] = [], asked = (item: Item, since = -Infinity) => items.some(other => other.words && other.box.y >= since && Math.abs(other.box.x - item.box.x) < 12 && other.box.y < item.box.y && item.box.y - other.box.y - other.box.height < 28);
    for (const item of radios) {
      const group = groups.find(list => list.some(other => Math.abs(other.box.y - item.box.y) < 8
        ? item.box.x - other.box.x - other.box.width < 64 && !asked(item)
        : Math.abs(other.box.x - item.box.x) < 12 && item.box.y - other.box.y - other.box.height < 28 && !asked(item, other.box.y)));
      if (group) group.push(item); else groups.push([item]);
    }
    for (const group of groups) {
      const target: Item = { box: union(group.map(item => item.box)) };
      const at = items.indexOf(group[0]); for (const item of group) items.splice(items.indexOf(item), 1);
      const question = label(items, target, false);
      target.part = field('radio', question || 'Choose one', '', group.map(item => words(item.part!.text, 80))); items.splice(Math.min(at, items.length), 0, target);
    }
    for (const item of items) if (item.words && !item.part) { item.part = text(item.words); delete item.words; }
  }

  /** Boxes on one height are a row; the rest stand under each other. */
  function arrange(items: Item[]): Part[] {
    const real = items.filter(item => item.part), lines: Item[][] = [];
    for (const item of [...real].sort((a, b) => a.box.y - b.box.y)) {
      const line = lines.find(entry => { const box = union(entry.map(other => other.box)), shared = Math.min(box.y + box.height, item.box.y + item.box.height) - Math.max(box.y, item.box.y); return item.box !== NONE && shared > Math.min(box.height, item.box.height) * 0.5 && entry.every(other => other.box.x + other.box.width <= item.box.x + 2 || item.box.x + item.box.width <= other.box.x + 2); });
      if (line) line.push(item); else lines.push([item]);
    }
    return lines.flatMap((line): Part[] => {
      const parts = line.sort((a, b) => a.box.x - b.box.x).map(item => item.part!);
      if (parts.length === 1) return parts;
      const row = made({ kind: 'row', columns: Math.min(4, parts.length), children: parts }); return row ? [row] : parts;
    });
  }

  function inside(node: FigmaNode, depth: number, options = ''): Part[] {
    const items: Item[] = [], children = nested(node), menus = new Map<FigmaNode, string[]>();
    // An open menu right below a dropdown holds its choices.
    for (const menu of children.filter(child => child.type !== 'TEXT' && /\b(menu|list ?box|options|popover)\b/.test(spoken(child.name)) && !holdsControl(child))) {
      const box = boxOf(menu), list = textsIn(menu).map(entry => words(entry.characters, 80)), owner = children.find(child => roleOf(child) === 'select' && Math.abs(boxOf(child).x - box.x) < 16 && box.y - boxOf(child).y - boxOf(child).height > -4 && box.y - boxOf(child).y - boxOf(child).height < 20);
      if (owner && list.length > 1) { menus.set(owner, list); menus.set(menu, []); }
    }
    for (const child of children) {
      if (menus.get(child)?.length === 0) continue;
      const item = known(child, options);
      if (item) items.push(menus.has(child) ? { ...item, choices: menus.get(child) } : item);
      if (item !== undefined) continue;
      if (depth >= DEPTH_MAX) { for (const entry of textsIn(child)) items.push({ box: boxOf(entry), words: entry }); continue; }
      const card = framed(child) && !(use === 'step' && depth === 0 && boxOf(child).width >= boxOf(root).width * 0.98 && boxOf(child).height >= boxOf(root).height * 0.9) && depth < DEPTH_MAX - 1;
      const role = roleOf(child), parts = inside(child, depth + 1, role === 'radio' || role === 'checkbox' ? role : options);
      if (!parts.length) continue;
      if (card && parts.length > 1) { const part = made({ kind: 'card', name: words(child.name, 80).replace(/^(frame|group|rectangle|instance|component) ?\d*$/i, '') || 'Card', children: parts }); if (part) { items.push({ box: boxOf(child), part }); continue; } }
      const stack = parts.length === 1 ? parts[0] : made({ kind: 'column', children: parts }) ?? parts[0];
      items.push({ box: boxOf(child), part: stack });
    }
    settle(items);
    return arrange(items).flatMap((part, _, list) => part.kind === 'column' && list.length > 0 && part.children ? part.children : [part]);
  }

  const parts = inside(root, 0), list = (entries: string[]) => `${entries.slice(0, 6).join(', ')}${entries.length > 6 ? ` and ${entries.length - 6} more` : ''}`, notes: string[] = [];
  if (left.buttons.length) notes.push(`Left out, because Pega draws its own: ${list([...new Set(left.buttons)])}.`);
  if (guessed.length) notes.push(`Guessed from the words: ${list(guessed)}.`);
  if (left.placeholders) notes.push(`${left.placeholders === 1 ? 'A dropdown has' : `${left.placeholders} dropdowns have`} example choices, because Figma shows only the closed box.`);
  if (left.pictures) notes.push(`${left.pictures === 1 ? 'A picture is' : `${left.pictures} pictures are`} an empty frame. Upload ${left.pictures === 1 ? 'it' : 'them'} in the studio.`);
  if (left.boxes) notes.push(`${left.boxes === 1 ? 'An empty box without a label was' : `${left.boxes} empty boxes without a label were`} left out. If ${left.boxes === 1 ? 'it is a field' : 'they are fields'}, add ${left.boxes === 1 ? 'it' : 'them'} by hand.`);
  if (left.loose.length) notes.push(`In a box without a label, so they came along as text: ${list(left.loose.map(entry => `“${entry}”`))}.`);
  if (left.unnamed) notes.push(`${left.unnamed === 1 ? 'A property is' : `${left.unnamed} properties are`} called “Answer”, because a Pega name needs Latin letters. Rename ${left.unnamed === 1 ? 'it' : 'them'} under Data.`);
  if (left.helps.length) notes.push(`Help texts that did not come along: ${list(left.helps.map(help => `“${help}”`))}.`);
  if (left.tips.length) notes.push(`Tooltips that did not come along: ${list(left.tips.map(tip => `“${tip}”`))}.`);
  if (left.cut.length) notes.push(`Left out of the ${left.cut.join('; of the ')}.`);
  if (left.commas) notes.push('Commas in table cells were taken out. Cells are examples until you connect the table.');
  if (left.icons) notes.push(`${left.icons === 1 ? 'An icon or shape was' : `${left.icons} icons and shapes were`} left out.`);
  if (left.more) notes.push(`The frame is large: ${left.more} parts were left out. Choose a smaller frame.`);
  const accent = [...accents].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (accent) notes.push(`Colours and fonts stay as the theme has them. The buttons in Figma are ${accent}: you can set it as the brand colour under Look.`);
  return { file: { name: words(root.name, 120) || 'From Figma', for: use, theme: 'neutral', parts }, notes, fields };
}

/** The file and the frame a Figma link points at. The link from "Copy link to selection" has both. */
export function figmaLink(value: string): { key: string; node: string } {
  let url: URL; try { url = new URL(value.trim()); } catch { throw new Error('Paste the whole link, starting with https://www.figma.com/.'); }
  if (url.protocol !== 'https:' || !['www.figma.com', 'figma.com'].includes(url.hostname)) throw new Error('This is not a link to figma.com.');
  // A branch has its own key after the file's: /design/<file>/branch/<branch>/…
  const path = /^\/(?:design|file)\/([A-Za-z0-9]{10,64})(?:\/branch\/([A-Za-z0-9]{10,64}))?(?:\/|$)/.exec(url.pathname);
  if (!path) throw new Error('The link must open a design file. In Figma, right-click the frame and choose Copy link to selection.');
  const node = (url.searchParams.get('node-id') ?? '').replace(/-/g, ':');
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(node)) throw new Error('The link does not say which frame. In Figma, right-click the frame and choose Copy link to selection.');
  return { key: path[2] ?? path[1], node };
}
