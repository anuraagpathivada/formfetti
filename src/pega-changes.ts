// What changed in Pega since a step was recorded, and taking it into a redesign. Recording a step again gives a second
// recorded screen; both come from designFromFields (src/flow.ts), so they compare field by field. A redesign never
// changes on its own: the person ticks the changes, and applyChanges returns a new design (kept as a new version).
// Pure module, tested in pega-changes.test.ts; the panel is src/PegaChanges.tsx.
import { cloneNode, createNode, flatten, isContainer, parentOf } from './studio-model.ts';
import type { Design, StudioNode } from './studio-model.ts';
import { partProperty } from './case-redesign.ts';
import { familiesFit, designFamily } from './value-type.ts';
import { conditionClauses } from './rules.ts';
import type { FieldRules } from './rules.ts';

export type ChangeKind = 'added' | 'removed' | 'renamed' | 'type' | 'label' | 'required' | 'helper' | 'choices' | 'settings' | 'rules' | 'order';
export interface PegaChange {
  /** Stable for one comparison: what a tick refers to. */
  id: string;
  kind: ChangeKind;
  property: string;
  /** The property's earlier name, on a rename and on the other changes to that field. */
  was?: string;
  text: string;
  /** The redesign already differs here on purpose (its own label, another control): shown, not ticked at first. */
  own?: boolean;
  /** The studio cannot make this change; the text says what to do. */
  manual?: string;
  /** Renamed is a guess (Pega only shows one field gone and one new): what it is when it is not a rename. */
  instead?: PegaChange[];
}

interface Field { property: string; node: StudioNode; label: string }
const clean = (text: string) => text.trim().replace(/\s+/g, ' ');
const labelOf = (node: StudioNode) => clean(node.kind === 'region' ? node.name.replace(/\s*\(\.[^)]*\)\s*$/, '') : node.text || node.name);
/** A screen's fields in order, one per property (first part wins). */
function fieldsOf(design: Design): Field[] {
  const seen = new Set<string>();
  return flatten(design.root).flatMap(node => {
    const property = partProperty(node);
    if (!property || node.id === design.root.id || seen.has(property)) return [];
    seen.add(property);
    return [{ property, node, label: labelOf(node) || property }];
  });
}

/** JSON with sorted keys, so two equal settings read the same whatever order they were written in. */
const stable = (value: unknown): string => JSON.stringify(value ?? null, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const TYPE_WORDS: Record<string, string> = { input: 'Text', textarea: 'Long text', richtext: 'Rich text', select: 'Dropdown', radio: 'Radio buttons', checkbox: 'Checkbox', switch: 'Switch', date: 'Date', region: 'List', reference: 'Reference to a record', multiselect: 'Several choices', checkboxgroup: 'Several choices', userref: 'User', location: 'Location' };
const INPUT_WORDS: Record<string, string> = { number: 'Number', currency: 'Currency', percentage: 'Percentage', email: 'Email', phone: 'Phone', url: 'Web address' };
const typeKey = (node: StudioNode) => `${node.kind}:${node.kind === 'input' || node.kind === 'date' ? String(node.options.type ?? '') || (node.kind === 'date' ? 'date' : 'text') : ''}`;
function typeWords(node: StudioNode): string {
  const type = String(node.options.type ?? '');
  if (node.kind === 'input') return INPUT_WORDS[type] ?? 'Text';
  if (node.kind === 'date') return type === 'datetime' ? 'Date and time' : type === 'time' ? 'Time' : 'Date';
  return TYPE_WORDS[node.kind] ?? node.kind;
}
/** Settings that came from Pega, without the type (a change of its own). */
const settingsOf = (node: StudioNode) => Object.fromEntries(Object.entries(node.options).filter(([key]) => key !== 'type'));
const settingKeys = (before: StudioNode, after: StudioNode) => [...new Set([...Object.keys(settingsOf(before)), ...Object.keys(settingsOf(after))])].filter(key => stable(before.options[key]) !== stable(after.options[key]));
const ruleKeys = (before: FieldRules = {}, after: FieldRules = {}) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => stable(before[key as keyof FieldRules]) !== stable(after[key as keyof FieldRules])) as (keyof FieldRules)[];
const quoted = (text: string) => text ? `“${text}”` : 'nothing';
const ruleWords: Partial<Record<keyof FieldRules, string>> = { visible: 'when it is shown', required: 'when it is required', readOnly: 'when it is read-only', warn: 'its warning', warnMessage: 'its warning', pega: 'its Pega conditions', check: 'its checks' };

/** What differs between two recordings of one step, in the new recording's order (removed fields last). */
export function compareRecordings(before: Design, after: Design): PegaChange[] {
  const old = fieldsOf(before), now = fieldsOf(after);
  const oldBy = new Map(old.map(field => [field.property, field])), nowBy = new Map(now.map(field => [field.property, field]));
  const removed = old.filter(field => !nowBy.has(field.property)), added = now.filter(field => !oldBy.has(field.property));
  const removal = (field: Field): PegaChange => ({ id: `removed:${field.property}`, kind: 'removed', property: field.property, text: `${field.label} (.${field.property}) is no longer on this screen in Pega` });
  const addition = (field: Field): PegaChange => ({ id: `added:${field.property}`, kind: 'added', property: field.property, text: `${field.label} (.${field.property}) is new · ${typeWords(field.node)}${field.node.required ? ', required' : ''}` });
  // One gone and one new with the same label and the same type, and no other candidate on either side: probably renamed.
  const key = (field: Field) => `${field.label.toLowerCase()}|${typeKey(field.node)}`;
  const only = (list: Field[], wanted: string) => list.filter(field => key(field) === wanted).length === 1;
  const renames = new Map<string, Field>();
  for (const field of removed) if (only(removed, key(field)) && only(added, key(field))) renames.set(added.find(item => key(item) === key(field))!.property, field);
  const renamedAway = new Set([...renames.values()].map(field => field.property));

  const out: PegaChange[] = [];
  for (const field of now) {
    const was = renames.get(field.property);
    if (was) out.push({ id: `renamed:${field.property}`, kind: 'renamed', property: field.property, was: was.property, text: `${field.label} was .${was.property} and is now .${field.property} (probably renamed)`, instead: [addition(field), removal(was)] });
    const prior = was ?? oldBy.get(field.property);
    if (!prior) { out.push(addition(field)); continue; }
    const a = prior.node, b = field.node, say = (kind: ChangeKind, text: string) => out.push({ id: `${kind}:${field.property}`, kind, property: field.property, ...(was ? { was: was.property } : {}), text: `${prior.label}: ${text}` });
    const retyped = typeKey(a) !== typeKey(b);
    if (retyped) say('type', `${typeWords(a)} is now ${typeWords(b)}`);
    if (prior.label !== field.label) say('label', `the label is now ${quoted(field.label)}`);
    if (!!a.required !== !!b.required) say('required', b.required ? 'now required' : 'no longer required');
    if (clean(a.helper ?? '') !== clean(b.helper ?? '')) say('helper', `the helper text is now ${quoted(clean(b.helper ?? ''))}`);
    if (!retyped && b.kind !== 'region' && a.detail !== b.detail) say('choices', 'its choices changed');
    // A list's columns are in its detail line and its settings.
    if (!retyped && (settingKeys(a, b).length || (b.kind === 'region' && a.detail !== b.detail))) say('settings', b.kind === 'region' ? 'the list’s columns changed' : 'where its records come from, or how they are shown, changed');
    const rules = ruleKeys(a.rules, b.rules);
    if (rules.length) say('rules', `${[...new Set(rules.map(name => ruleWords[name] ?? name))].join(', ')} changed`);
  }
  for (const field of removed) if (!renamedAway.has(field.property)) out.push(removal(field));
  const shared = old.map(field => field.property).filter(property => nowBy.has(property));
  const sharedNow = now.map(field => field.property).filter(property => oldBy.has(property));
  if (shared.join('|') !== sharedNow.join('|')) out.push({ id: 'order', kind: 'order', property: '', text: 'The fields are in another order in Pega', manual: 'Your redesign keeps its own order.' });
  return out;
}

/** Fields, and their types only: for a view that already shows a screen published from the studio, where labels,
 *  helper text and required marks are the redesign's own, sent back by Pega. */
export const structuralOnly = (changes: readonly PegaChange[]): PegaChange[] => changes.filter(change => ['added', 'removed', 'renamed', 'type'].includes(change.kind));

const nodesFor = (design: Design, property: string) => flatten(design.root).filter(node => node.id !== design.root.id && partProperty(node) === property);
/** Your own components bound to a property through their settings: the studio does not change those. */
const customUses = (design: Design, property: string) => flatten(design.root).filter(node => node.kind === 'custom' && Object.values(node.custom?.values ?? {}).some(value => typeof value === 'string' && value.replace(/^\./, '') === property));

/** The changes a redesign does not have yet. `own` marks where it went its own way, `manual` what must be done by hand. */
export function changesFor(redesign: Design, before: Design, after: Design): PegaChange[] {
  const old = new Map(fieldsOf(before).map(field => [field.property, field])), now = new Map(fieldsOf(after).map(field => [field.property, field]));
  const fit = (change: PegaChange): PegaChange[] => {
    const earlier = change.was ?? change.property;
    const node = nodesFor(redesign, change.property)[0] ?? nodesFor(redesign, earlier)[0];
    const custom = customUses(redesign, earlier);
    const byHand = custom.length ? `Your own component “${custom[0].name}” uses it: change its settings by hand.` : '';
    const a = old.get(earlier)?.node, b = now.get(change.property)?.node;
    switch (change.kind) {
      case 'order': return [change];
      case 'added': return node || customUses(redesign, change.property).length ? [] : [change];
      case 'removed': return node ? [change] : byHand ? [{ ...change, manual: byHand }] : [];
      case 'renamed': {
        if (nodesFor(redesign, earlier).length) return [{ ...change, ...(byHand ? { text: `${change.text}. ${byHand}` } : {}), instead: change.instead?.flatMap(fit) }];
        if (byHand) return [{ ...change, manual: byHand, instead: undefined }];
        // The redesign left the old field out: the new name is only a field it does not show.
        return nodesFor(redesign, change.property).length ? [] : change.instead?.filter(item => item.kind === 'added').map(item => ({ ...item, own: true })) ?? [];
      }
    }
    if (!node || !a || !b) return change.kind === 'type' && byHand ? [{ ...change, manual: byHand }] : [];
    switch (change.kind) {
      // Another control the redesign chose needs nothing while it still fits the new type.
      case 'type': return typeKey(node) === typeKey(b) || (typeKey(node) !== typeKey(a) && designFamily(b) !== '' && familiesFit(designFamily(node), designFamily(b))) ? [] : [change];
      case 'label': return labelOf(node) === labelOf(b) ? [] : [{ ...change, ...(labelOf(node) !== labelOf(a) ? { own: true } : {}) }];
      case 'required': return !!node.required === !!b.required ? [] : [change];
      case 'helper': return clean(node.helper ?? '') === clean(b.helper ?? '') ? [] : [{ ...change, ...(clean(node.helper ?? '') !== clean(a.helper ?? '') ? { own: true } : {}) }];
      // Another control holds its choices or settings in its own way: nothing to copy one for one.
      case 'choices': return node.detail === b.detail || node.kind !== b.kind && !['select', 'radio', 'togglegroup'].includes(node.kind) ? [] : [{ ...change, ...(node.detail !== a.detail ? { own: true } : {}) }];
      case 'settings': return node.kind !== b.kind || settingKeys(a, b).every(key => stable(node.options[key]) === stable(b.options[key])) && (b.kind !== 'region' || node.detail === b.detail) ? [] : [change];
      case 'rules': {
        const keys = ruleKeys(a.rules, b.rules);
        if (keys.every(key => stable(node.rules?.[key]) === stable(b.rules?.[key]))) return [];
        return [{ ...change, ...(keys.some(key => stable(node.rules?.[key]) !== stable(a.rules?.[key])) ? { own: true } : {}) }];
      }
      default: return [];
    }
  };
  return compareRecordings(before, after).flatMap(fit);
}

/** Every change that can be ticked: a rename that is not taken offers its two halves instead. */
export const offeredChanges = (changes: readonly PegaChange[], taken: ReadonlySet<string>): PegaChange[] =>
  changes.flatMap(change => change.kind === 'renamed' ? change.instead?.length && !taken.has(change.id) ? [change, ...change.instead] : [change]
    // The field's other changes belong to the rename: a field that is taken as new comes with them.
    : change.was && changes.some(item => item.kind === 'renamed' && item.property === change.property && !taken.has(item.id)) ? [] : [change]);
/** Ticked at first: everything the redesign did not decide for itself. */
export const firstTicks = (changes: readonly PegaChange[]): Set<string> => new Set(changes.filter(change => !change.own && !change.manual).map(change => change.id));

const patchNodes = (root: StudioNode, test: (node: StudioNode) => boolean, patch: (node: StudioNode) => StudioNode): StudioNode => {
  const next = { ...root, children: root.children.map(child => patchNodes(child, test, patch)) };
  return test(root) ? patch(next) : next;
};
/** Takes parts out, and the rows left empty by it. */
function without(root: StudioNode, ids: ReadonlySet<string>): StudioNode {
  const children = root.children.filter(child => !ids.has(child.id)).map(child => without(child, ids))
    .filter(child => !(child.kind === 'row' && !child.children.length && flatten(root).find(item => item.id === child.id)!.children.length));
  return { ...root, children };
}

/** `.Old` as Pega writes a property in text ("{.Old}", "@P .Old"), never part of a longer name or path. */
const renameIn = (value: string, was: string, now: string) => value.replace(new RegExp(`(^|[^\\w.])\\.${was.replace(/\./g, '\\.')}(?![\\w.]*\\w)`, 'g'), `$1.${now}`);
/** Renames a property wherever a part's own words, rules and settings name it (not in your own components). */
function renameEverywhere(node: StudioNode, was: string, now: string): StudioNode {
  const walk = (value: unknown, key: string): unknown => {
    if (typeof value === 'string') return key === 'property' && value.replace(/^\./, '') === was ? (value.startsWith('.') ? `.${now}` : now) : renameIn(value, was, now);
    if (Array.isArray(value)) return value.map(item => walk(item, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)]));
    return value;
  };
  const { children, custom, id, kind, ...rest } = node;
  return { ...(walk(rest, '') as Omit<StudioNode, 'children' | 'id' | 'kind'>), id, kind, ...(custom ? { custom } : {}), children: children.map(child => renameEverywhere(child, was, now)) } as StudioNode;
}

/** Puts a new field after the field it follows in Pega (else before the one it precedes, else at the end). */
function place(root: StudioNode, field: Field, order: readonly Field[]): StudioNode {
  const at = order.findIndex(item => item.property === field.property);
  const find = (property: string) => flatten(root).find(node => node.id !== root.id && partProperty(node) === property);
  let beside: StudioNode | undefined, after = true;
  for (let index = at - 1; index >= 0 && !beside; index--) beside = find(order[index].property);
  if (!beside) { after = false; for (let index = at + 1; index < order.length && !beside; index++) beside = find(order[index].property); }
  let part = cloneNode(field.node);
  if (part.kind === 'region') part = { ...createNode('row'), name: field.label, columns: 1, children: [part] };
  // Not inside something that repeats per record or shows one, nor on a free canvas (it would cover another part), and a
  // list not in a column of a grid: step out to the nearest layout that can take it.
  let parent = beside ? parentOf(root, beside.id) : undefined;
  while (beside && parent && parent.id !== root.id && (!isContainer(parent) || parent.kind === 'free' || parent.kind === 'conversation' || !!parent.record || !!parent.source || (part.kind === 'row' && parent.kind === 'row'))) { beside = parent; parent = parentOf(root, beside.id); }
  if (!beside || !parent || parent.kind === 'free') {
    if (root.kind !== 'free') return { ...root, children: [...root.children, part] };
    // A page that is a free canvas: below everything on it.
    const below = root.children.reduce((end, child) => Math.max(end, child.y + (child.height || 80)), 0) + 16;
    return { ...root, height: Math.max(root.height, below + 104), children: [...root.children, { ...part, x: 24, y: below, w: 360 }] };
  }
  const target = parent.id, spot = beside.id;
  return patchNodes(root, node => node.id === target, node => {
    const index = node.children.findIndex(child => child.id === spot) + (after ? 1 : 0);
    return { ...node, children: [...node.children.slice(0, index), part, ...node.children.slice(index)] };
  });
}

export interface TakenChanges { design: Design; done: PegaChange[]; /** What to look at afterwards, in words. */ notes: string[] }
/** The redesign with the ticked changes: a new design object; `redesign` itself is not changed. */
export function applyChanges(redesign: Design, before: Design, after: Design, ticked: ReadonlySet<string>): TakenChanges {
  const offered = offeredChanges(changesFor(redesign, before, after), ticked).filter(change => !change.manual && ticked.has(change.id));
  const old = new Map(fieldsOf(before).map(field => [field.property, field.node])), order = fieldsOf(after);
  const now = new Map(order.map(field => [field.property, field.node]));
  let root = redesign.root;
  const done: PegaChange[] = [], notes: string[] = [];
  const bound = (property: string) => (node: StudioNode) => node.id !== redesign.root.id && partProperty(node) === property;
  // Renames first (the other changes name the new property), then each field's changes, then new fields, removed last.
  const rank: Record<ChangeKind, number> = { renamed: 0, type: 1, label: 2, required: 2, helper: 2, choices: 2, settings: 2, rules: 2, order: 2, added: 3, removed: 4 };
  for (const change of [...offered].sort((x, y) => rank[x.kind] - rank[y.kind])) {
    const b = now.get(change.property), a = old.get(change.was ?? change.property);
    // A rename that was not taken leaves nothing under the new name to change.
    if (change.kind !== 'added' && change.kind !== 'renamed' && !flatten(root).some(bound(change.property))) continue;
    if (change.kind === 'renamed') {
      const was = change.was!;
      root = patchNodes(root, node => node.kind === 'region' && partProperty(node) === was, node => ({ ...node, name: node.name.replace(/\(\.[^)]*\)\s*$/, `(.${change.property})`) }));
      root = renameEverywhere(root, was, change.property);
    } else if (change.kind === 'removed') {
      const ids = new Set(flatten(root).filter(bound(change.property)).map(node => node.id));
      root = without(root, ids);
      const users = flatten(root).filter(node => (['visible', 'required', 'readOnly', 'warn'] as const).some(key => conditionClauses(node.rules?.[key]).some(clause => clause.property.replace(/^\./, '') === change.property)));
      if (users.length) notes.push(`${users.map(node => labelOf(node) || node.kind).join(', ')} still ${users.length === 1 ? 'has' : 'have'} a rule that reads .${change.property}.`);
    } else if (!b) continue;
    else if (change.kind === 'added') root = place(root, { property: change.property, node: b, label: labelOf(b) || change.property }, order);
    else if (change.kind === 'type' && b.kind === 'region') {
      // One value became a list: Pega's list takes the full width, in a row of its own.
      const node = flatten(root).find(bound(change.property))!;
      root = without(root, new Set(flatten(root).filter(bound(change.property)).map(item => item.id)));
      root = place(root, { property: change.property, node: { ...b, name: `${labelOf(node)} (.${change.property})` }, label: labelOf(node) }, order);
    } else if (change.kind === 'type') root = patchNodes(root, bound(change.property), node => {
      // The new control with the place, words and rules the redesign gave the old one. Checks on the value (a number
      // range, a text length) were for the old type.
      if (node.rules?.check) notes.push(`${labelOf(node)}: its checks on the value were for the old type and were left out.`);
      const { check: _check, ...rules } = node.rules ?? {};
      return { ...node, kind: b.kind, detail: b.detail, options: { ...b.options }, value: b.value, source: b.source, rules: Object.keys(rules).length ? rules : undefined,
        // A list names its property in its own name; a field has it as its binding.
        ...(node.kind === 'region' ? { property: change.property, text: labelOf(node), name: labelOf(node) } : {}), children: [] };
    });
    else if (change.kind === 'label') root = patchNodes(root, bound(change.property), node => node.kind === 'region' ? { ...node, name: b.name } : { ...node, text: b.text, name: b.name });
    else if (change.kind === 'required') root = patchNodes(root, bound(change.property), node => ({ ...node, required: b.required }));
    else if (change.kind === 'helper') root = patchNodes(root, bound(change.property), node => ({ ...node, helper: b.helper }));
    else if (change.kind === 'choices') root = patchNodes(root, bound(change.property), node => ({ ...node, detail: b.detail }));
    else if (change.kind === 'settings' && a) root = patchNodes(root, bound(change.property), node => {
      const options = { ...node.options };
      for (const key of settingKeys(a, b)) { if (b.options[key] === undefined) delete options[key]; else options[key] = b.options[key]; }
      return { ...node, options, ...(b.kind === 'region' ? { detail: b.detail } : {}) };
    });
    else if (change.kind === 'rules') root = patchNodes(root, bound(change.property), node => {
      const rules: FieldRules = { ...node.rules };
      for (const key of ruleKeys(a?.rules, b.rules)) { if (b.rules?.[key] === undefined) delete rules[key]; else (rules as Record<string, unknown>)[key] = b.rules[key]; }
      return { ...node, rules: Object.keys(rules).length ? rules : undefined };
    });
    done.push(change);
  }
  return { design: { ...redesign, root }, done, notes };
}

/** "3 changes in Pega: Loan amount (.LoanAmount) is new; …" for the recording's log. `sure`: the old recording is known
 *  to be untouched; otherwise some differences may be the person's own edits, so they are not called Pega's. */
export function changesLine(changes: readonly PegaChange[], sure = true): string {
  const shown = changes.slice(0, 4).map(change => change.text);
  return `${changes.length} ${sure ? 'change' : 'difference'}${changes.length === 1 ? '' : 's'} ${sure ? 'in Pega' : 'from the earlier recording'}: ${shown.join('; ')}${changes.length > 4 ? `; and ${changes.length - 4} more` : ''}.`;
}
