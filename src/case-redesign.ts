// Redesign a whole case type (first version: step forms only, rules
// first). Pure module, tested in case-redesign.test.ts; the sheet is src/RedesignCaseType.tsx (Case flows → Redesign).
//
// The screens come from Case flows → Record from Pega (src/flow.ts): one recorded design per step, with Pega's own fields,
// labels, required marks, helper text and simple conditions. A redesign is built from the RECORDED screen only (never
// from an earlier redesign), with one look (a design kit) and one layout pattern applied the same way to every screen:
// the same input gives the same output (structure and node ids). Every part of the recorded screen is kept, in Pega's
// order (sections group them, see below); only the recorded heading and intro line are left out (Pega titles the step form with the step's name).
//
// Layout patterns follow what Pega's own view template does: Default form shows its fields in 1, 2 or 3 columns
// (NumCols, @pega/react-sdk-components lib/components/template/DefaultForm/DefaultForm.js), caps a field at 80 / 60 /
// 40 characters, and lets text areas, radio buttons, checkboxes, checkbox groups and attachments take the full width
// (docs.pega.com "Templates for views", as src/studio-model.ts FULL_WIDTH_FIELDS / columnCap already follow).
import { createDesign, createNode, fieldKinds, FULL_WIDTH_FIELDS, flatten, isContainer, templateKey, templateRegions } from './studio.ts';
import type { Design, StudioNode, TemplateOptions } from './studio.ts';
import { applyKit } from './design-kits.ts';
import type { DesignKit } from './design-kits.ts';
import { flowSteps, stepTemplateOptions } from './flow.ts';
import type { CaseFlow, FlowStep, StepKind } from './flow.ts';
import { closeLaterSections } from './closed-sections.ts';
import type { PegaField } from './pega.ts';
import { designFamily, familiesFit, familyWords, pegaFamily } from './value-type.ts';
import type { ValueFamily } from './value-type.ts';

export type LayoutPattern = 'two-columns' | 'one-column' | 'sections';
export const layoutPatterns: readonly { id: LayoutPattern; label: string; about: string }[] = [
  { id: 'two-columns', label: 'Two columns', about: 'Fields side by side in two columns, like Pega’s Default form with 2 columns. Long fields (text areas, choices shown as buttons, checkboxes, uploads, lists) take the full width.' },
  { id: 'one-column', label: 'One column', about: 'Every field on its own line, like Pega’s Default form with 1 column (fields up to 80 characters wide).' },
  { id: 'sections', label: 'Sections by group', about: 'A titled section per group of fields, in the order Pega shows them: the step’s own fields, then one section per embedded page (for example Cooking details) and one per list. Sections with more than four fields use two columns.' },
];
export const patternLabel = (pattern: LayoutPattern) => layoutPatterns.find(item => item.id === pattern)?.label ?? pattern;

/** The look of every screen: a design kit, and whether the published template follows the app's Pega theme in Pega
 *  ('theme', the studio then draws it with the kit, normally Pega Cosmos) or carries the kit's own colours ('design'). */
export interface RedesignLook { kit: DesignKit; inPega: 'theme' | 'design' }
export interface RedesignChoice { pattern: LayoutPattern; look: RedesignLook }

/** Step kinds this first version redesigns: step forms (confirmation screens, case pages and modal actions come later). */
export const STEP_FORM_KINDS: ReadonlySet<StepKind> = new Set(['create', 'assignment', 'approval']);

/** A part's Pega property: its binding, or the "(.Property)" a recorded list region carries in its name. */
export function partProperty(node: Pick<StudioNode, 'kind' | 'property' | 'name'>): string {
  if (node.property) return node.property.replace(/^\./, '');
  if (node.kind === 'region') return /\(\.([A-Za-z_][\w.]*)\)\s*$/.exec(node.name)?.[1] ?? '';
  return '';
}

/** A part (not a layout) of a screen: anything not a container, or a container that is itself bound to data. */
export const isPart = (node: StudioNode) => !isContainer(node) || !!node.property || !!node.record || !!node.source;
const RECORDED_INTRO = /^Complete the fields below\.$/;

/**
 * The recorded screen taken apart: its title (first heading), and its parts in order, without the recorded heading and
 * intro line ("Case type · Step", "Complete the fields below.") that the redesign replaces with its own heading.
 */
export function screenPartsOf(design: Design): { title: string; parts: StudioNode[] } {
  const parts: StudioNode[] = [];
  const walk = (node: StudioNode) => {
    if (node.id !== design.root.id && isPart(node)) { parts.push(node); return; }
    node.children.forEach(walk);
  };
  walk(design.root);
  // Only a plain heading or intro line is the recorded title: a bound one (property, rules, data) is a part to keep.
  const plain = (part: StudioNode) => !part.property && !part.rules && !part.source && !part.record;
  const heading = parts.find(part => part.kind === 'heading' && plain(part));
  const title = heading?.text.trim() || design.name.replace(/\s*\(redesign\)$/, '') || 'Step';
  return {
    title,
    parts: parts.filter(part => part !== heading && !(part.kind === 'text' && plain(part) && (RECORDED_INTRO.test(part.text.trim()) || part.text.trim().endsWith(` · ${title}`)))),
  };
}

/** Parts that take the form's full width (Pega's full-width fields, lists, and anything that is not a field). */
export const fullWidth = (node: StudioNode) => !fieldKinds.has(node.kind) || FULL_WIDTH_FIELDS.has(node.kind);
/** The section a part belongs to: '' for the step's own fields, "page:<Page>" for an embedded page, "list:<Prop>". */
export function groupOf(node: StudioNode): string {
  const property = partProperty(node);
  if (node.kind === 'region') return `list:${property || node.id}`;
  // A single data reference binds ".Page.pyGUID": it is the step's own field, not a field of an embedded page.
  const page = node.kind === 'reference' ? '' : property.split('.').slice(0, -1).join('.');
  return page ? `page:${page}` : '';
}
export const humanize = (path: string) => (path.split('.').pop() ?? path).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, char => char.toUpperCase()).replace(/ ([A-Z])(?=[a-z])/g, (_, char: string) => ` ${char.toLowerCase()}`);

/**
 * One redesigned screen. Deterministic: the same recorded design, pattern and kit give the same design (node ids
 * included: the parts keep their recorded ids, the layout gets "rd-…" ids in order). Nothing is dropped: every part of
 * the recorded screen is in the result, in order, with its label, property, required mark, helper text and rules.
 */
export function redesignScreen(source: Design, choice: RedesignChoice): Design {
  const { title, parts } = screenPartsOf(source);
  let counter = 0;
  const id = (what: string) => `rd-${what}-${++counter}`;
  const make = (kind: StudioNode['kind'], what: string, patch: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), id: id(what), ...patch });
  // A copy of a part with the layout's own sizing reset (the pattern places it); everything Pega-related is kept.
  const place = (part: StudioNode): StudioNode => ({ ...structuredClone(part), width: 0, marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0 });
  const heading = (text: string) => make('heading', 'heading', { text, name: text });
  /** Rows for a run of parts: side-by-side fields share a row of `columns`; a full-width part gets a row of its own. */
  const rows = (items: StudioNode[], columns: number): StudioNode[] => {
    const out: StudioNode[] = [];
    let run: StudioNode[] = [];
    const flush = () => { if (run.length) out.push(make('row', 'row', { name: 'Fields', columns, gap: 16, children: run })); run = []; };
    for (const part of items) {
      if (columns > 1 && fullWidth(part)) { flush(); out.push(make('row', 'row', { name: part.name || 'Field', columns: 1, gap: 16, children: [place(part)] })); }
      else run.push(place(part));
    }
    flush();
    return out;
  };
  const card = (name: string, children: StudioNode[]) => make('card', 'card', { name, text: name, padding: 24, gap: 16, children });
  let cards: StudioNode[];
  if (choice.pattern === 'sections') {
    const groups = new Map<string, StudioNode[]>();
    for (const part of parts) { const key = groupOf(part); groups.set(key, [...(groups.get(key) ?? []), part]); }
    if (!groups.has('') && !parts.length) groups.set('', []);
    // The step's own fields come first, as the pattern says, even when Pega lists an embedded page's field before them
    // (live 2026-12-22, Motor Claim › Record Repair Estimate): then they need no heading repeating the step name.
    const ordered = [...groups].sort(([a], [b]) => Number(b === '') - Number(a === ''));
    cards = ordered.map(([key, members], index) => {
      const list = key.startsWith('list:') ? members[0] : undefined;
      const name = key === '' ? title : list ? (list.name.replace(/\s*\(\.[^)]*\)\s*$/, '') || humanize(key.slice(5))) : humanize(key.slice(5));
      // Pega titles the step form with the step's name (guidelines rule heading-repeats-step), so the first section
      // carries no heading of that name: the step's own fields first need none, an embedded page or list keeps its own.
      // A list section is Pega's own list, which draws its own title ("Documentation · 5 results", live M-16001): a
      // heading above it would say the same thing twice.
      const label = (index === 0 && key === '') || list ? [] : [heading(name)];
      return card(name, [...label, ...rows(members, members.length > 4 ? 2 : 1)]);
    });
  } else {
    const columns = choice.pattern === 'two-columns' ? 2 : 1;
    // One card under Pega's step title: no heading of its own (it would repeat the step name).
    cards = [card(title, rows(parts, columns))];
  }
  if (!parts.length) cards[0].children.push(make('text', 'text', { text: 'This step has no fields in its view.' }));
  const base = createDesign('blank');
  const design: Design = {
    ...base,
    name: `${title} (redesign)`,
    description: `Redesigned with ${choice.look.kit.name}, ${patternLabel(choice.pattern).toLowerCase()}.`,
    library: source.library,
    ...(source.custom ? { custom: structuredClone(source.custom) } : {}),
    usedFor: 'step',
    // A redesigned step screen: it goes to Pega only through Redesign case type's guarded run (src/redesign-guard.ts).
    origin: 'redesign',
    ...(source.sample ? { sample: true as const } : {}),
    // height 0: a column keeps a set height as its minimum (see designFromFields in src/flow.ts).
    root: { ...base.root, id: 'rd-root', kind: 'column', name: 'Page', padding: 24, gap: 16, height: 0, children: cards },
  };
  // A long screen: the sections after the first start closed, unless something in them must be filled in.
  return applyKit(closeLaterSections(design), choice.look.kit);
}

// ---- Overview ------------------------------------------------------------------------------------------------------

export interface CheckCounts { error: number; warning: number; info: number }
export interface ScreenEntry {
  stage: string; step: FlowStep;
  /** The recorded screen (the redesign's source) and the screen in use now (its redesign, else the recorded one). */
  sourceId: string; usedId: string;
  fields: number; checks: CheckCounts | null;
  /** Fields of the screen recorded from Pega's view (0: Pega's view for the step has none). */
  recordedFields: number;
  /** Why this step cannot be redesigned or set up (empty when it can). */
  problem: string;
}
/** Every step form of the flow with its field count and Checks of the screen in use. */
export function screenOverview(flow: CaseFlow, load: (id: string) => Design | null, check: (design: Design) => CheckCounts): ScreenEntry[] {
  return flowSteps(flow).filter(({ step }) => STEP_FORM_KINDS.has(step.kind)).map(({ stage, step }) => {
    const source = step.designId ? load(step.designId) : null;
    const usedId = flow.screens !== 'recorded' && step.redesignId && load(step.redesignId) ? step.redesignId : step.designId;
    const used = usedId === step.designId ? source : load(usedId);
    const problem = !source ? 'Not recorded yet: record it with Record from Pega first.'
      : !step.viewId ? 'Pega’s view for this step is not known: record the step again.'
      : '';
    return {
      stage: stage.name, step, sourceId: step.designId, usedId: used ? usedId : '',
      fields: used ? flatten(used.root).filter(node => !!partProperty(node)).length : 0,
      recordedFields: source ? flatten(source.root).filter(node => !!partProperty(node)).length : 0,
      checks: used ? check(used) : null, problem,
    };
  });
}

// ---- Publish + Set up plan -----------------------------------------------------------------------------------------

/** Template settings for a redesigned step: the flow's own name for the step (src/flow.ts stepTemplateOptions, the
 *  same key Publish to Pega uses), with Pega's own fields in the regions (Set up places them) and the chosen look. */
export function redesignTemplateOptions(flow: CaseFlow, step: FlowStep, inPega: 'theme' | 'design'): TemplateOptions {
  const options = stepTemplateOptions(flow, step);
  return { ...options, name: releasedName(options.name, step.templateRelease ?? 1), mode: 'pega', look: inPega };
}

/** The Checks options a redesigned screen is counted with (Redesign case type's overview and publish), as the redesign
 *  publishes it: Pega's fields, and the chosen look. "Keep the kit's own colours" is checked against Pega's light and
 *  dark mode (rule pega-dark-mode); the publish corrects unreadable colours (studio-export exportFormTemplate), so only
 *  colours kept on purpose count (lookAdjusted). */
export const redesignChecksOptions = (inPega: 'theme' | 'design') => ({ usedFor: 'step' as const, atPublish: true, fieldsMode: 'pega' as const, look: inPega, lookAdjusted: inPega === 'design' });

/** A template's name for a release: release 1 keeps the name, later ones end in V<n> (Pega names stay at most 60 long). */
export function releasedName(name: string, release: number): string {
  if (release <= 1) return name;
  const suffix = `V${release}`;
  return `${name.slice(0, 60 - suffix.length)}${suffix}`;
}

/**
 * Pega's loader puts the application rule's update time in a component's address and lets browsers keep it for 7 days
 * (checked live 2026-12-03 and 2026-12-08 on 26.1.1: a portal kept drawing the earlier build after a republish, so the
 * new regions stayed empty). So a template that is already in Pega is published under the next free release instead,
 * a new address every portal loads at once. `exists` asks Pega (read only); 'unknown' counts as taken, so the studio
 * never publishes over a component it could not check. Returns the release to use, or null when none of `tries` is free.
 */
export async function freshRelease(name: string, current: number, keyOf: (name: string) => string, exists: (key: string) => Promise<'yes' | 'no' | 'unknown'>, tries = 20): Promise<{ release: number; replaces: string | null } | null> {
  const now = await exists(keyOf(releasedName(name, current)));
  if (now === 'no') return { release: current, replaces: null };
  for (let release = current + 1; release <= current + tries; release++) {
    if (await exists(keyOf(releasedName(name, release))) === 'no') return { release, replaces: keyOf(releasedName(name, current)) };
  }
  return null;
}

export interface ScreenPlan {
  stepId: string; title: string; designId: string;
  componentKey: string; viewName: string; flowActionName: string;
  /** Template regions Pega's fields go into, with the property each one shows. */
  fields: { label: string; property: string }[];
  /** Parts with a shown / required / read-only rule (they become Pega conditions on the fields). */
  rules: string[];
  /** Why this screen holds the run (empty = ready). */
  blockers: string[];
}
/** The redesigned steps this browser published with the design they use now, under their current release (the case
 *  type workspace's Publish status; publish records are per browser, so nothing here claims what Pega holds). */
export function publishedRedesigns<R extends { designId: string; at?: number }>(flow: CaseFlow, records: Record<string, R>, changedAt: (designId: string) => number = () => 0, inPega: 'theme' | 'design' = 'theme'): R[] {
  if (flow.screens === 'recorded') return [];
  return flowSteps(flow).flatMap(({ step }) => {
    if (!step.redesignId) return [];
    const record = records[templateKey(redesignTemplateOptions(flow, step, inPega))];
    // A screen changed after its publish counts as not published (review fb890da 8).
    return record && record.designId === step.redesignId && (record.at ?? 0) >= changedAt(step.redesignId) ? [record] : [];
  });
}

/** The look in Pega chosen for a case type's redesign (Redesign → Same look for all screens), as the run uses it. */
export const REDESIGN_CHOICE_KEY = (flowId: string) => `constellation-studio.redesign.${flowId}`;
export function storedInPega(flowId: string): 'theme' | 'design' {
  try { return (JSON.parse(globalThis.localStorage?.getItem(REDESIGN_CHOICE_KEY(flowId)) ?? '{}') as { inPega?: string }).inPega === 'design' ? 'design' : 'theme'; } catch { return 'theme'; }
}
/** One line per screen: what the run will publish and where Set up places it. */
export function batchPlan(flow: CaseFlow, entries: readonly ScreenEntry[], load: (id: string) => Design | null, inPega: 'theme' | 'design'): ScreenPlan[] {
  return entries.map(entry => {
    const design = entry.usedId ? load(entry.usedId) : null;
    const options = redesignTemplateOptions(flow, entry.step, inPega);
    const blockers = [
      ...(flow.sample ? ['The sample case type is not in Pega.'] : []),
      ...(entry.problem ? [entry.problem] : []),
      ...(!flow.caseTypeID ? ['The flow has no Pega case type.'] : []),
      ...(design && entry.usedId === entry.sourceId ? ['Not redesigned yet: this would publish the screen as recorded.'] : []),
      ...(entry.checks?.error ? [`${entry.checks.error} Checks error${entry.checks.error === 1 ? '' : 's'}: open the screen to fix ${entry.checks.error === 1 ? 'it' : 'them'}.`] : []),
    ];
    return {
      stepId: entry.step.id, title: `${entry.stage} › ${entry.step.name}`, designId: entry.usedId,
      componentKey: templateKey(options), viewName: entry.step.viewId, flowActionName: entry.step.actionId || entry.step.viewId,
      fields: design ? templateRegions(design).filter(region => partProperty({ kind: region.kind, property: region.property, name: region.label })).map(region => ({ label: region.label.replace(/\s*\(\.[^)]*\)\s*$/, ''), property: partProperty({ kind: region.kind, property: region.property, name: region.label }) })) : [],
      rules: design ? flatten(design.root).filter(node => node.rules && Object.values(node.rules).some(Boolean)).map(node => node.text || node.name) : [],
      blockers,
    };
  });
}

// ---- Running a batch -------------------------------------------------------------------------------------------------

export interface BatchOutcome<T, R> { done: { item: T; result: R }[]; failed?: { item: T; message: string; result?: R }; notTried: T[] }
/**
 * Runs one screen after another and stops at the first failure: a thrown error, or a result `failureOf` names. What was
 * done, what failed and what was not tried are all returned, so the report never hides a partial run.
 */
export async function runBatch<T, R>(items: readonly T[], runOne: (item: T) => Promise<R>, failureOf: (result: R) => string = () => ''): Promise<BatchOutcome<T, R>> {
  const done: { item: T; result: R }[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    let result: R;
    try { result = await runOne(item); }
    catch (error) { return { done, failed: { item, message: error instanceof Error ? error.message : String(error) }, notTried: items.slice(index + 1) }; }
    const failure = failureOf(result);
    if (failure) return { done, failed: { item, message: failure, result }, notTried: items.slice(index + 1) };
    done.push({ item, result });
  }
  return { done, notTried: [] };
}

// ---- Structure check after Set up -----------------------------------------------------------------------------------

export interface ExpectedField { property: string; label: string; required: boolean; helper: string; kind: string; /** The kind of value the part holds ('' = not compared). */ family?: ValueFamily }
/** The fields a screen should show in Pega, in order: every part bound to a property (lists by their region). */
export function expectedFieldsOf(design: Design): ExpectedField[] {
  const seen = new Set<string>();
  return flatten(design.root).flatMap(node => {
    const property = partProperty(node);
    if (!property || seen.has(property) || node.id === design.root.id) return [];
    seen.add(property);
    const label = node.kind === 'region' ? node.name.replace(/\s*\(\.[^)]*\)\s*$/, '') : node.text || node.name;
    return [{ property, label: label.trim(), required: node.required === true, helper: node.helper?.trim() ?? '', kind: node.kind, family: designFamily(node) }];
  });
}

export interface StructureDifference { kind: 'missing' | 'extra' | 'type' | 'order' | 'required' | 'label' | 'helper' | 'template'; property?: string; text: string }
const same = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
/**
 * What Pega serves for a view (its fields read the same way Record from Pega reads them, src/pega.ts parseFields)
 * against the redesigned screen: missing and extra fields, a property whose type no longer fits the part, order (only when another template lays the view out), required marks, labels, helper text, and the view's
 * template. Empty = the structure matches.
 */
export function compareStructure(expected: readonly ExpectedField[], served: readonly PegaField[], template?: { expected: string; served: string }): StructureDifference[] {
  const out: StructureDifference[] = [];
  const norm = (property: string) => property.replace(/^\./, '');
  const servedBy = new Map(served.map(field => [norm(field.property), field]));
  const expectedBy = new Set(expected.map(field => field.property));
  if (template && template.served !== template.expected) out.push({ kind: 'template', text: template.served ? `The view uses ${template.served}, not ${template.expected}.` : `Pega did not say which template the view uses (expected ${template.expected}).` });
  for (const field of expected) {
    const shown = servedBy.get(field.property);
    if (!shown) { out.push({ kind: 'missing', property: field.property, text: `${field.label} (.${field.property}) is not on the screen Pega serves.` }); continue; }
    const pega = pegaFamily(shown.type);
    if (!familiesFit(field.family ?? '', pega)) out.push({ kind: 'type', property: field.property, text: `${field.label} holds ${familyWords[field.family!]} in the design, but .${field.property} is ${familyWords[pega]} in Pega (${shown.type}). Record the step again to take the change.` });
    if (!!shown.required !== field.required) out.push({ kind: 'required', property: field.property, text: `${field.label} is ${field.required ? 'required in the design but not in Pega' : 'required in Pega but not in the design'}.` });
    if (field.label && shown.label && !same(field.label, shown.label)) out.push({ kind: 'label', property: field.property, text: `${field.label}: Pega shows the label “${shown.label}”.` });
    if (field.helper && !same(field.helper, shown.helper ?? '')) out.push({ kind: 'helper', property: field.property, text: shown.helper ? `${field.label}: Pega shows the helper text “${shown.helper}”.` : `${field.label}: Pega shows no plain helper text (it may come from a localised value).` });
  }
  const extra = served.filter(field => !expectedBy.has(norm(field.property)));
  const pageOf = (field: PegaField) => norm(field.property).split('.').slice(0, -1).join('.');
  const counts = new Map<string, number>();
  for (const field of extra) counts.set(pageOf(field), (counts.get(pageOf(field)) ?? 0) + 1);
  const said = new Set<string>();
  for (const field of extra) {
    // An embedded view Pega draws whole (Driver details, 20 fields) is one difference, not twenty.
    const page = pageOf(field), many = page ? counts.get(page)! : 0;
    if (many > 3) { if (!said.has(page)) out.push({ kind: 'extra', property: page, text: `Pega also shows ${many} fields of .${page}, which the design does not have (often an embedded view left in "Additional fields").` }); said.add(page); }
    else out.push({ kind: 'extra', property: norm(field.property), text: `Pega also shows ${field.label} (.${norm(field.property)}), which the design does not have (often left in "Additional fields").` });
  }
  const order = expected.map(field => field.property).filter(property => servedBy.has(property));
  const servedOrder = served.map(field => norm(field.property)).filter(property => expectedBy.has(property));
  // With the published template the screen's order is the template's: Pega's answer lists the fields the template draws
  // (view settings) before those in its regions, whatever the screen shows (Report Motor Incident, live 2026-12-29).
  const placedByTemplate = !!template?.expected && template.served === template.expected;
  if (!placedByTemplate && order.join('|') !== servedOrder.join('|')) {
    const at = order.findIndex((property, index) => servedOrder[index] !== property);
    out.push({ kind: 'order', property: order[at], text: `The order differs from field ${at + 1}: the design has ${order.slice(at, at + 3).map(property => `.${property}`).join(', ')}, Pega shows ${servedOrder.slice(at, at + 3).map(property => `.${property}`).join(', ')}.` });
  }
  return out;
}

/** Whether the person unticked this screen's planned view change in the review: the run then leaves the whole screen
 *  out, its component included. A view that needs no change is not left out (its component still publishes). */
export const leftOut = (screen: { steps: readonly { status: string; area?: string }[]; ticked: { has(area: 'view'): boolean } } | undefined): boolean =>
  !!screen && !screen.ticked.has('view') && screen.steps.some(entry => entry.status === 'planned' && entry.area === 'view');
