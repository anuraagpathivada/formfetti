// AI whole-app redesign, row 1 (the redesign plan §3): the AI's answer is a SECTION PLAN for one recorded
// screen (which parts go in which section, in which order, in one or two columns, with an optional section name).
// The studio builds the screen from that plan with its own nodes and checks it; the AI never writes nodes, never adds,
// drops or rebinds a part, and its only text is a section name (a tick per screen, off by default; 2026-12-22:
// layout only). Pure module: no network, no DOM. Tested in redesign-moves.test.ts (with planted bugs).
import { closeLaterSections } from './closed-sections.ts';
import { createDesign, createNode, fieldKinds, flatten } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { fullWidth, groupOf, humanize, isPart, partProperty, screenPartsOf } from './case-redesign.ts';
import { applyKit } from './design-kits.ts';
import type { DesignKit } from './design-kits.ts';

/** One section of the plan: the recorded part ids it holds, in order; 1 or 2 columns; an optional AI section name. */
export interface PlanSection { partIds: string[]; columns: 1 | 2; name?: string }
export interface SectionPlan { sections: PlanSection[] }

export const SECTION_NAME_MAX = 60;
/** Pega's form guidance: "use fewer than ten fields for each form" (Academy, Designing forms in Constellation v2). */
export const FIELDS_PER_SECTION_ADVICE = 10;

/** Characters never sent to or taken from the AI: controls, invisible and direction marks, private use, lone surrogates,
 *  variation selectors (a known way to hide text from a reader) and blank-looking letters. Shared with the server's
 *  payload check (src/ai-moves.ts). */
export const UNSAFE_TEXT = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}\u034f\u115f\u1160\u2800\u3164\uffa0\ufe00-\ufe0f\u{e0000}-\u{e0fff}\p{Cn}]/u;
export const LABEL_MAX = 120;
/** The most parts one AI call takes (the server refuses more: src/ai-moves.ts). */
export const MOVES_PARTS_MAX = 200;
export const PROPERTY_MAX = 200;
/** A label as the AI may see it: unsafe characters and { } < > removed, spaces collapsed, cut by character (never
 *  inside a pair), at most LABEL_MAX. Empty when nothing readable is left. */
export function cleanLabel(text: string): string {
  // Spaces first, so a line break or tab between words keeps them apart.
  const plain = text.replace(/\s+/g, ' ').replace(new RegExp(UNSAFE_TEXT.source, 'gu'), '').replace(/[{}<>]/g, '').replace(/ +/g, ' ').trim();
  return [...plain].slice(0, LABEL_MAX).join('').trim();
}

/** A section name is plain text: Set up reads `{.X}` in any node's text as a property read (designReadProperties,
 *  src/pega-setup.ts), and the name is published as a heading in Pega. */
export function sectionNameProblem(name: string): string {
  if (!name.trim()) return 'is empty';
  if (name.length > SECTION_NAME_MAX) return `is longer than ${SECTION_NAME_MAX} characters`;
  if (/[{}@<>]/.test(name)) return 'holds { } @ < or >, which are not allowed in a section name';
  if (UNSAFE_TEXT.test(name)) return 'holds a control, invisible or direction character';
  if (!/[\p{L}\p{N}]/u.test(name)) return 'has no letter or number';
  return '';
}

export interface PlanProblem { section?: number; text: string }

const LAYOUT_ONLY_KEYS: ReadonlySet<string> = new Set(['id', 'kind', 'level', 'name', 'text', 'columns', 'gap', 'padding', 'height', 'align', 'children', 'width', 'marginTop', 'marginBottom', 'x', 'y', 'w']);

/**
 * Screens the AI may not redesign at all (checked before any AI call): duplicate part ids (a Map would keep the last
 * and drop a field), a layout container or the root carrying anything beyond layout (a condition, a Pega Group, data:
 * flattening would lose it), a step title with { or } (Set up would read it as a property), a design that is not a
 * step screen, and a screen with no bound part (nothing to lay out).
 */
export function screenProblems(recorded: Design): string[] {
  const { title, parts } = screenPartsOf(recorded);
  const problems: string[] = [];
  const all = flatten(recorded.root);
  const ids = all.map(node => node.id);
  if (new Set(ids).size !== ids.length) problems.push('Two nodes of the screen share an id.');
  if (parts.length > MOVES_PARTS_MAX) problems.push(`The screen has ${parts.length} parts; the AI lays out at most ${MOVES_PARTS_MAX} at a time.`);
  if (ids.some(id => id.startsWith('mv-'))) problems.push('A node id starts with "mv-", which the redesign uses for its own nodes.');
  // What screenPartsOf left out may only be the recorded title heading (text = the step name) or the recorder's own
  // intro line ("Complete the fields below."), each a plain node (equal to a fresh one apart from id, name, text and
  // layout). Anything else would be dropped: refused. Descendants of parts are part of their part, not checked here.
  const partSet = new Set(parts);
  const stepName = recorded.name.replace(/\s*\(redesign\)$/, '').trim();
  const plainNode = (node: StudioNode) => {
    const a = node as unknown as Record<string, unknown>, b = createNode(node.kind) as unknown as Record<string, unknown>;
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key => LAYOUT_ONLY_KEYS.has(key) || stable(a[key]) === stable(b[key]));
  };
  const left = (node: StudioNode) => {
    const isTitle = node.kind === 'heading' && node.text.trim() === stepName;
    const isIntro = node.kind === 'text' && /^Complete the fields below\.$/.test(node.text.trim());
    if (!(isTitle || isIntro) || !plainNode(node) || node.children.length) problems.push(`"${node.text.slice(0, 40) || node.kind}" would be left out of the redesign.`);
  };
  const walk = (node: StudioNode) => {
    if (partSet.has(node)) return;
    if (!['row', 'column', 'card'].includes(node.kind)) {
      if (node !== recorded.root && isPart(node)) { left(node); return; }
      problems.push(`A ${node.kind} container holds the fields; redesigning would lose it.`);
    }
    // The root may equal a blank design's root or a fresh node of its own kind: a recorded page is a column, which
    // parsing gives Pega's group flags, all off (live 2026-12-22, Motor Claims recording); both mean "no group".
    const fresh = node === recorded.root ? [createDesign('blank').root, createNode(node.kind)] : [createNode(node.kind)];
    const a = node as unknown as Record<string, unknown>;
    const extra = fresh.map(item => {
      const b = item as unknown as Record<string, unknown>;
      return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => !LAYOUT_ONLY_KEYS.has(key) && stable(a[key]) !== stable(b[key]));
    }).reduce((best, next) => (next.length < best.length ? next : best));
    if (extra.length) problems.push(`Layout node "${node.name || node.id}" carries ${extra.join(', ')}; redesigning would lose it.`);
    node.children.forEach(walk);
  };
  walk(recorded.root);
  if (/[{}]/.test(title)) problems.push('The step title holds { or }.');
  if (recorded.usedFor && recorded.usedFor !== 'step') problems.push('The design is not a step screen.');
  if (!parts.some(part => partProperty(part))) problems.push('The screen has no fields to lay out.');
  return problems;
}

/**
 * Checks a plan against the recorded screen BEFORE anything is built: every part exactly once, no unknown id, each
 * section within one group (the step's own fields, one embedded page or one list: groupOf), columns 1 or 2 (Pega:
 * "Forms should not exceed more than two columns"), section names plain text.
 */
export function checkPlan(recorded: Design, plan: SectionPlan, useAiNames = true): PlanProblem[] {
  const { parts } = screenPartsOf(recorded);
  const screen = screenProblems(recorded);
  if (screen.length) return screen.map(text => ({ text }));
  const known = new Map(parts.map(part => [part.id, part]));
  const seen = new Map<string, number>();
  const problems: PlanProblem[] = [];
  if (!Array.isArray(plan?.sections) || !plan.sections.length) return [{ text: 'The plan has no sections.' }];
  plan.sections.forEach((section, index) => {
    if (!section || typeof section !== 'object') { problems.push({ section: index, text: 'Section is not an object.' }); return; }
    if (!Array.isArray(section.partIds) || !section.partIds.length) { problems.push({ section: index, text: 'Section has no parts.' }); return; }
    if (section.partIds.some(id => typeof id !== 'string')) { problems.push({ section: index, text: 'Section has a part id that is not text.' }); return; }
    if (section.columns !== 1 && section.columns !== 2) problems.push({ section: index, text: `Columns must be 1 or 2 (got ${String(section.columns)}).` });
    if (!useAiNames) { /* the AI's names are not used: they cannot refuse the plan */ }
    else if (section.name !== undefined && typeof section.name !== 'string') problems.push({ section: index, text: 'Section name is not text.' });
    else if (section.name !== undefined) {
      const problem = sectionNameProblem(section.name);
      if (problem) problems.push({ section: index, text: `Section name ${problem}.` });
    }
    const groups = new Set<string>();
    for (const id of section.partIds) {
      const part = known.get(id);
      if (!part) { problems.push({ section: index, text: `Unknown part "${id}" (the AI may only place the screen's own parts).` }); continue; }
      seen.set(id, (seen.get(id) ?? 0) + 1);
      groups.add(groupOf(part));
    }
    if (section.partIds.length > 1 && section.partIds.some(id => known.get(id)?.kind === 'region')) problems.push({ section: index, text: 'A list must have a section of its own.' });
    if (groups.size > 1) problems.push({ section: index, text: 'Section mixes parts of different groups (own fields, an embedded page, a list).' });
  });
  for (const [id, count] of seen) if (count > 1) problems.push({ text: `Part "${id}" is placed ${count} times.` });
  // The deterministic names are published as headings too: no braces (Set up reads {.X}) or control characters.
  if (!problems.length) plan.sections.forEach((section, index) => {
    const name = defaultSectionName(recorded, section);
    if (/[{}]/.test(name) || UNSAFE_TEXT.test(name)) problems.push({ section: index, text: `The section's own name "${name.slice(0, 40)}" holds a brace or a control character.` });
  });
  for (const part of parts) if (!seen.has(part.id)) problems.push({ text: `Part "${part.id}" (${part.name || part.kind}) is missing from the plan.` });
  return problems;
}

/** Advice, never a refusal: sections over Pega's ten-field guidance. */
export function planAdvice(plan: SectionPlan): string[] {
  return plan.sections.flatMap((section, index) => section.partIds.length >= FIELDS_PER_SECTION_ADVICE
    ? [`Section ${index + 1} has ${section.partIds.length} parts; Pega advises fewer than ten fields per form: if the step cannot ask for less, split it into sections.`]
    : []);
}

/** The deterministic name of a section (what the rule layout uses), for when the AI name is not ticked. */
export function defaultSectionName(recorded: Design, section: PlanSection): string {
  const { title, parts } = screenPartsOf(recorded);
  const first = parts.find(part => part.id === section.partIds[0]);
  const key = first ? groupOf(first) : '';
  if (!key) return title;
  // A list without a "(.Prop)" falls back to its id in groupOf: never publish an id as a heading.
  if (key.startsWith('list:')) return first!.name.replace(/\s*\(\.[^)]*\)\s*$/, '').trim() || (partProperty(first!) ? humanize(key.slice(5)) : 'List');
  return humanize(key.slice(5));
}

/**
 * The heading each section shows ('' = none). Pega titles the step form with the step's name: no section repeats it.
 * A section of one list whose name is the list's own label gets none (Pega's list shows that label already; seen in the
 * before/after of 2026-12-22: "Damage photos" twice). A section named like the one before it gets none either: the
 * sections of one embedded page split by the AI read as one group (live 2026-12-22 night: "Incident details" four times).
 */
export function sectionHeadings(recorded: Design, plan: SectionPlan, useAiNames = false): string[] {
  const { title, parts } = screenPartsOf(recorded);
  const byId = new Map(parts.map(part => [part.id, part]));
  let previous = '';
  return plan.sections.map(section => {
    const name = useAiNames && section.name ? section.name.trim() : defaultSectionName(recorded, section);
    const only = section.partIds.length === 1 ? byId.get(section.partIds[0]) : undefined;
    const listLabel = only?.kind === 'region' ? only.name.replace(/\s*\(\.[^)]*\)\s*$/, '').trim() : '';
    const shown = name === title || (listLabel && name === listLabel) || name === previous ? '' : name;
    previous = name;
    return shown;
  });
}

/**
 * Builds the screen from a checked plan (pre-kit: the caller applies the kit, and the hard check runs on this design).
 * Layout nodes get "mv-…" ids in order; parts are copies of the recorded ones with only the layout keys reset.
 * `useAiNames`: the person ticked the AI's section names for this screen (default false: deterministic names).
 */
export function buildFromPlan(recorded: Design, plan: SectionPlan, useAiNames = false): Design {
  const problems = checkPlan(recorded, plan, useAiNames);
  if (problems.length) throw new Error(`The plan does not fit the screen: ${problems.map(problem => problem.text).join(' ')}`);
  const { title, parts } = screenPartsOf(recorded);
  const byId = new Map(parts.map(part => [part.id, part]));
  let counter = 0;
  const make = (kind: StudioNode['kind'], what: string, patch: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), id: `mv-${what}-${++counter}`, ...patch });
  const place = (part: StudioNode): StudioNode => ({ ...structuredClone(part), width: 0, marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0 });
  const headings = sectionHeadings(recorded, plan, useAiNames);
  const cards = plan.sections.map((section, index) => {
    const name = useAiNames && section.name ? section.name.trim() : defaultSectionName(recorded, section);
    const rows: StudioNode[] = [];
    let run: StudioNode[] = [];
    const flush = () => { if (run.length) rows.push(make('row', 'row', { name: 'Fields', columns: section.columns, gap: 16, children: run })); run = []; };
    for (const id of section.partIds) {
      const part = byId.get(id)!;
      if (section.columns > 1 && fullWidth(part)) { flush(); rows.push(make('row', 'row', { name: 'Field', columns: 1, gap: 16, children: [place(part)] })); }
      else run.push(place(part));
    }
    flush();
    const label = headings[index] ? [make('heading', 'heading', { text: headings[index], name: headings[index] })] : [];
    return make('card', 'card', { name, text: name, padding: 24, gap: 16, children: [...label, ...rows] });
  });
  const base = createDesign('blank');
  // A long screen: the sections after the first start closed (closed-sections.ts), the same for every layout.
  return closeLaterSections({
    ...base,
    name: `${title} (redesign)`,
    description: 'Redesigned from a section plan.',
    library: recorded.library,
    ...(recorded.custom ? { custom: structuredClone(recorded.custom) } : {}),
    ...(recorded.opensIn ? { opensIn: recorded.opensIn } : {}),
    theme: structuredClone(recorded.theme),
    ...(recorded.keepColours ? { keepColours: [...recorded.keepColours] } : {}),
    ...(recorded.readableColours ? { readableColours: recorded.readableColours } : {}),
    usedFor: 'step',
    origin: 'ai-layout',
    ...(recorded.sample ? { sample: true as const } : {}),
    root: { ...base.root, id: 'mv-root', kind: 'column', name: 'Page', padding: 24, gap: 16, height: 0, children: cards },
  });
}

/** A design laid out from an AI section plan (buildFromPlan marks it; copies and edits keep the mark). */
export const isAiLayout = (design: Pick<Design, 'origin'> | null | undefined): boolean => design?.origin === 'ai-layout';

/** Keys a move may change on a part: where it sits, never what it is. */
export const LAYOUT_KEYS: ReadonlySet<string> = new Set(['width', 'marginTop', 'marginBottom', 'x', 'y', 'w']);
/** The only keys a layout node the builder makes may differ from its kind's fresh node in (an ALLOWLIST: anything
 *  else, e.g. detail, helper, info, refreshForm, interaction, backgroundImage, required, would reach Pega). */
const LAYOUT_NODE_KEYS: ReadonlySet<string> = new Set(['id', 'name', 'text', 'columns', 'gap', 'padding', 'children']);
const ROOT_KEYS: ReadonlySet<string> = new Set(['id', 'kind', 'name', 'gap', 'padding', 'height', 'children']);
const LAYOUT_KINDS: ReadonlySet<string> = new Set(['row', 'card', 'heading']);

const stable = (value: unknown): string => JSON.stringify(value, (_key, inner) => inner && typeof inner === 'object' && !Array.isArray(inner)
  ? Object.fromEntries(Object.keys(inner).sort().map(key => [key, (inner as Record<string, unknown>)[key]]))
  : inner);
const withoutLayout = (node: StudioNode) => Object.fromEntries(Object.entries(node).filter(([key]) => !LAYOUT_KEYS.has(key)));
/** Keys of `node` that differ from `fresh`, outside `allowed`. */
const extraKeys = (node: StudioNode, fresh: StudioNode, allowed: ReadonlySet<string>) => {
  const a = node as unknown as Record<string, unknown>, b = fresh as unknown as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => !allowed.has(key) && stable(a[key]) !== stable(b[key]));
};

/**
 * The hard check (plan §3), structural: against the recorded screen's parts (screenPartsOf), the built design holds
 * the same multiset of part ids, and every part is deep-equal apart from LAYOUT_KEYS (children included: a bound
 * container is one part and its children are never regrouped). Every other node is a row, card or heading equal to
 * its kind's fresh node except LAYOUT_NODE_KEYS, with columns 1 or 2 and no `{` or `}` in its name or text (Set up
 * reads `{.X}` in any text as a property read); the root differs from a blank design's root only in ROOT_KEYS. At the
 * design level, `custom` equals the recorded one, `usedFor` is "step" and `opensIn` is the recorded one.
 * Returns the problems; empty = passes. Use with matchesPlan at apply.
 */
export function hardCheck(recorded: Design, built: Design, kit?: DesignKit): string[] {
  const { parts } = screenPartsOf(recorded);
  const screen = screenProblems(recorded);
  if (screen.length) return screen;
  const want = new Map(parts.map(part => [part.id, part]));
  const problems: string[] = [];
  const found = new Map<string, number>();
  const blankRoot = createDesign('blank').root;
  const walk = (node: StudioNode, isRoot: boolean) => {
    const original = want.get(node.id);
    if (original && !isRoot) {
      found.set(node.id, (found.get(node.id) ?? 0) + 1);
      // With a kit: the part must equal the recorded part with the kit's own spacing snap applied, nothing else.
      const expected = kit ? applyKit({ ...createDesign('blank'), root: structuredClone(original) }, kit).root : original;
      if (stable(withoutLayout(node)) !== stable(withoutLayout(expected))) problems.push(`Part "${node.id}" changed beyond its position.`);
      return;
    }
    if (isRoot) {
      if (node.kind !== 'column') problems.push('The root is not a column.');
      const extra = extraKeys(node, blankRoot, ROOT_KEYS);
      if (extra.length) problems.push(`The root carries ${extra.join(', ')}.`);
    } else if (!LAYOUT_KINDS.has(node.kind)) {
      problems.push(`Node "${node.id}" (${node.kind}) is not a recorded part and not a layout node.`);
    } else {
      const fresh = createNode(node.kind);
      // A card may start closed; any other option is an extra.
      const extra = extraKeys(node, node.kind === 'card' && node.options.startsClosed === true ? { ...fresh, options: { ...fresh.options, startsClosed: true } } : fresh, LAYOUT_NODE_KEYS);
      if (extra.length) problems.push(`Layout node "${node.id}" carries ${extra.join(', ')}.`);
      if (node.kind === 'row' && node.columns !== 1 && node.columns !== 2) problems.push(`Row "${node.id}" has ${node.columns} columns.`);
    }
    if (/[{}]/.test(node.text) || /[{}]/.test(node.name)) problems.push(`Layout node "${node.id}" has { or } in its text.`);
    node.children.forEach(child => walk(child, false));
  };
  walk(built.root, true);
  for (const [id, count] of found) if (count > 1) problems.push(`Part "${id}" appears ${count} times.`);
  const builtIds = flatten(built.root).map(node => node.id);
  if (new Set(builtIds).size !== builtIds.length) problems.push('Two nodes of the built screen share an id.');
  for (const id of want.keys()) if (!found.has(id)) problems.push(`Part "${id}" is missing.`);
  if (stable(built.custom ?? null) !== stable(recorded.custom ?? null)) problems.push("The design's own component packages differ from the recorded screen's.");
  if (built.usedFor !== 'step') problems.push('The design is not a step screen.');
  if ((built.opensIn ?? null) !== (recorded.opensIn ?? null)) problems.push('The design opens differently from the recorded screen.');
  if (!kit && stable(built.theme) !== stable(recorded.theme)) problems.push('The theme differs from the recorded screen.');
  if (kit && stable(built.theme) !== stable(applyKit(createDesign('blank'), kit).theme)) problems.push("The theme is not the chosen kit's.");
  if (stable(built.keepColours ?? null) !== stable(recorded.keepColours ?? null) || (built.readableColours ?? null) !== (recorded.readableColours ?? null)) problems.push('The colour settings differ from the recorded screen.');
  return problems;
}

/** The design to publish is exactly what the accepted plan builds (no extra heading, card or text slipped in), with
 *  the chosen kit applied when one is given: this is the check on the packaged, kit-applied design. */
export function matchesPlan(recorded: Design, plan: SectionPlan, useAiNames: boolean, built: Design, kit?: DesignKit): boolean {
  if (checkPlan(recorded, plan, useAiNames).length) return false;
  const expected = buildFromPlan(recorded, plan, useAiNames);
  return stable(built) === stable(kit ? applyKit(expected, kit) : expected);
}

/** What goes to the AI for one screen (plan §3): an allowlist, never the design itself. Parts are numbered (p1, p2…),
 *  so recorded ids never leave the studio; `resolvePlan` maps the AI's numbers back. A FIELD part sends its label,
 *  property and required mark; a list region its name (without the "(.Prop)" suffix) and property; any other part its
 *  kind and group number only (its text is content, even when bound). No values, options, samples, design name, server or case class. */
export interface PayloadPart { id: string; kind: string; label?: string; property?: string; required?: boolean; group: string }
export function movesPayload(recorded: Design): { parts: PayloadPart[] } {
  // Groups are numbered too (g0 = the step's own fields): groupOf can fall back to a recorded id.
  const groups = new Map<string, string>([['', 'g0']]);
  const groupId = (key: string) => { if (!groups.has(key)) groups.set(key, `g${groups.size}`); return groups.get(key)!; };
  return {
    parts: screenPartsOf(recorded).parts.map((part, index) => {
      const id = `p${index + 1}`;
      // A property is sent only when it is a plain property path (never a data page reference with parameters).
      const raw = partProperty(part);
      const property = raw.length <= PROPERTY_MAX && /^[A-Za-z_][\w]*(\.[A-Za-z_][\w]*)*$/.test(raw) ? raw : '';
      const group = groupId(groupOf(part));
      // The label the server accepts: cleaned, else the property's own words.
      const label = (text: string) => cleanLabel(text) || cleanLabel(humanize(property.split('.').pop() ?? '')) || 'Field';
      if (fieldKinds.has(part.kind) && property) return { id, kind: part.kind, label: label(part.text), property, required: !!part.required, group };
      if (part.kind === 'region' && property) return { id, kind: part.kind, label: label(part.name.replace(/\s*\(\.[^)]*\)\s*$/, '')), property, group };
      return { id, kind: part.kind, group };
    }),
  };
}

/** Maps the AI's part numbers back to the recorded ids; anything else becomes "?<id>", which checkPlan refuses (a
 *  recorded id the AI was never given is never taken as is). */
export function resolvePlan(recorded: Design, plan: SectionPlan): SectionPlan {
  const ids = screenPartsOf(recorded).parts.map(part => part.id);
  const real = (id: string) => { const match = /^p(\d+)$/.exec(id); const index = match ? Number(match[1]) - 1 : -1; return index >= 0 && index < ids.length && match![1] === String(index + 1) ? ids[index] : `?${id}`; };
  return { sections: (Array.isArray(plan?.sections) ? plan.sections : []).map(section => section && typeof section === 'object' && Array.isArray(section.partIds) ? { ...section, partIds: section.partIds.map(id => typeof id === 'string' ? real(id) : id) } : section) };
}

/** Every node id of a design (for tests and for the "nothing else changed" proofs). */
export const nodeIds = (design: Design) => flatten(design.root).map(node => node.id);
