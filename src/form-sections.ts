// "Group into sections": the auto-fix for a long step. Pure module, tested in form-sections.test.ts.
//
// The groups come from the app's own data structure, never from the app's subject: fields of one embedded page
// (".IncidentDetails.IncidentDate") or one list belong together (case-redesign.ts groupOf), so it works the same for a
// motor claim, a recipe or a financial-crime case. Each group becomes a card set to "Make it a Pega group" and "Can be
// collapsed", which Set up in Pega writes as Pega's own Group (heading, collapsible) around Pega's own fields: proven
// live on 26.1.1, 2026-12-11 (Report Motor Incident, a Group around the embedded Incident details form and one around
// two plain fields; both drawn full width with their fields in the form's columns, and both fold closed).
//
// Spacing and alignment: inside a section the fields keep the form's columns, and a part that changes height or needs the
// width (text areas, choices shown as buttons, checkboxes, uploads, lists, own components) gets a row of its own, as
// Pega's Default form does (studio-model.ts FULL_WIDTH_FIELDS), so no row leaves a gap beside a short field.
import { createNode, fieldKinds, FULL_WIDTH_FIELDS, findNode, isContainer } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { groupOf } from './case-redesign.ts';
import { humanise } from './humanise.ts';

/** Fewer parts than this in a group: not worth a section of its own. */
const SECTION_MIN = 2;

/** A part that takes the section's full width: anything not a field, Pega's full-width fields, and own components. */
const fullWidth = (node: StudioNode) => !fieldKinds.has(node.kind) || FULL_WIDTH_FIELDS.has(node.kind);

/** The section name for a group key ("page:IncidentDetails" → "Incident details"). */
export function sectionName(key: string): string {
  const path = key.replace(/^(page|list):/, '');
  return humanise(path) || 'Details';
}

/** The groups of a container's direct parts, in the order they first appear ('' = the step's own fields). */
export function sectionGroups(container: StudioNode): { key: string; parts: StudioNode[] }[] {
  // A page's or list's parts are gathered into one group; the step's own fields stay in runs where they are.
  const out: { key: string; parts: StudioNode[] }[] = [];
  for (const part of container.children) {
    const key = isContainer(part) && !part.property ? '' : groupOf(part);
    const last = out[out.length - 1];
    const same = key ? out.find(group => group.key === key) : last && !last.key ? last : undefined;
    if (same) same.parts.push(part);
    else out.push({ key, parts: [part] });
  }
  return out;
}

/** The container a long step's fields sit in, when grouping it would make at least two sections; null otherwise. */
export function sectionTarget(design: Design): StudioNode | null {
  let best: StudioNode | null = null;
  let most = 0;
  const visit = (node: StudioNode) => {
    if (isContainer(node) && !node.options?.pegaGroup) {
      const direct = node.children.filter(child => fieldKinds.has(child.kind)).length;
      if (direct > most) { best = node; most = direct; }
    }
    node.children.forEach(visit);
  };
  visit(design.root);
  if (!best) return null;
  const sections = sectionGroups(best).filter(group => group.key && group.parts.length >= SECTION_MIN);
  return sections.length >= 2 ? best : null;
}

/**
 * The long step with its fields grouped: one collapsible Pega group per embedded page or list (named after it), the
 * step's own fields left where they are (in rows). Every part is kept, in Pega's order within its group; the sections
 * follow the order in which their first field appeared. Returns the design unchanged when there is nothing to group.
 */
export function groupIntoSections(design: Design, containerId?: string): Design {
  const container = containerId ? findNode(design.root, containerId) : sectionTarget(design);
  if (!container) return design;
  const columns = Math.max(1, Math.min(container.columns || 2, 3));
  const row = (children: StudioNode[], count: number, name: string): StudioNode => ({ ...createNode('row'), name, columns: count, gap: 16, children });
  /** Rows for a run of parts: side-by-side fields share a row; a full-width part gets a row of its own. */
  const rows = (parts: StudioNode[]): StudioNode[] => {
    const out: StudioNode[] = [];
    let run: StudioNode[] = [];
    const flush = () => { if (run.length) out.push(row(run, columns, 'Fields')); run = []; };
    for (const part of parts) {
      if (columns > 1 && fullWidth(part)) { flush(); out.push(row([part], 1, part.name || 'Field')); }
      else run.push(part);
    }
    flush();
    return out;
  };
  const groups = sectionGroups(container);
  if (groups.filter(group => group.key && group.parts.length >= SECTION_MIN).length < 2) return design;
  const replacement: StudioNode[] = [];
  for (const group of groups) {
    if (!group.key || group.parts.length < SECTION_MIN) { replacement.push(...rows(group.parts)); continue; }
    const name = sectionName(group.key);
    const card = createNode('card');
    replacement.push({
      ...card, name, text: name, padding: 20, gap: 16,
      options: { ...card.options, pegaGroup: true, pegaGroupCollapsible: true },
      children: rows(group.parts),
    });
  }
  const swap = (node: StudioNode): StudioNode => {
    const at = node.children.findIndex(child => child.id === container.id);
    const children = node.children.map(swap);
    if (at < 0) return { ...node, children };
    children.splice(at, 1, ...replacement);
    return { ...node, children };
  };
  // The container itself is the page (a recorded step whose fields sit straight on the root): its children change.
  if (container.id === design.root.id) return { ...design, root: { ...design.root, children: replacement } };
  return { ...design, root: swap(design.root) };
}

// ── Split into steps: Pega's multi-step form (a screen flow with one screen per assignment) ──
//
// Grouping does not shorten a step (Pega 26.1.1 opens every Group expanded: no collapse-on-load setting survives on
// the served view, probed live 2026-12-11). Pega's way for a long step is a multi-step form: the step's screen flow gets
// one more assignment per screen, each with its own flow action and view, and the create dialog shows a progress line
// with Next and Previous (proven live 2026-12-11: Report Motor Incident + "Driver and vehicle"). Here the step's sections
// are split over screens by size; a section card set to "Starts a new screen" opens the next screen.

/** About this many fields on one screen at most (Pega's guidance: short screens; the studio's long-form limit is 15). */
export const SCREEN_FIELDS = 24;

const fieldCount = (node: StudioNode) => flattenFields(node).length;
function flattenFields(node: StudioNode): StudioNode[] {
  return [node, ...node.children.flatMap(flattenFields)].filter(item => fieldKinds.has(item.kind));
}
const isSection = (node: StudioNode) => node.kind === 'card' && node.options?.pegaGroup === true;

/** The design's screens: the first holds everything before the first section that starts a new screen. */
export function screensOf(design: Design): { title: string; sections: StudioNode[] }[] {
  const sections: StudioNode[] = [];
  const visit = (node: StudioNode) => { if (isSection(node)) { sections.push(node); return; } node.children.forEach(visit); };
  visit(design.root);
  const screens: { title: string; sections: StudioNode[] }[] = [{ title: '', sections: [] }];
  for (const section of sections) {
    if (section.options?.pegaGroupNewScreen === true) screens.push({ title: '', sections: [] });
    screens[screens.length - 1].sections.push(section);
  }
  return screens.map((screen, at) => ({ ...screen, title: at === 0 ? '' : screenTitle(screen.sections) }));
}

/** A screen's title from its sections ("Driver details" + "Vehicle details" → "Driver and vehicle"). */
export function screenTitle(sections: Pick<StudioNode, 'text' | 'name'>[]): string {
  const names = sections.map(section => (section.text || section.name).trim()).filter(Boolean);
  const short = names.map(name => name.replace(/\s+details$/i, ''));
  const words = short.map((name, at) => at === 0 ? name : name.charAt(0).toLowerCase() + name.slice(1));
  const title = words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
  return title || 'More details';
}

/** True when the step is still long after grouping and no screen has been split off yet. */
export function needsScreens(design: Design): boolean {
  const sections = screensOf(design).flatMap(screen => screen.sections);
  if (sections.length < 3 || screensOf(design).length > 1) return false;
  return flattenFields(design.root).length > SCREEN_FIELDS;
}

/**
 * The step's sections spread over screens: the first screen keeps the step's own fields and its first section, and the
 * remaining sections fill screens of about SCREEN_FIELDS fields, in order (a section is never cut in two). Marks the
 * first section of each new screen with "Starts a new screen"; nothing moves on the canvas.
 */
export function splitIntoScreens(design: Design): Design {
  const sections = screensOf(design).flatMap(screen => screen.sections);
  if (sections.length < 2) return design;
  const starts = new Set<string>();
  let used = SCREEN_FIELDS; // the first screen is full once its first section is placed
  sections.forEach((section, at) => {
    if (at === 0) return;
    const size = fieldCount(section);
    if (used + size > SCREEN_FIELDS) { starts.add(section.id); used = size; }
    else used += size;
  });
  const mark = (node: StudioNode): StudioNode => {
    const children = node.children.map(mark);
    if (!isSection(node)) return { ...node, children };
    return { ...node, children, options: { ...node.options, pegaGroupNewScreen: starts.has(node.id) } };
  };
  return { ...design, root: mark(design.root) };
}
