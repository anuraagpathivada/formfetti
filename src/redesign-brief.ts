// Redesign a whole case type with the person's own AI tool (Claude Code, Copilot, Cursor…), no API key in the studio.
// The studio writes a BRIEF (every step form's parts: labels, property names, marks; never a case value), the tool writes
// a PLAN beside it (which parts go in which section, in which order), the connection (server/own-tool.ts) tells it what to fix, and
// the studio shows before and after. The plan is the section plan of src/redesign-moves.ts: the tool cannot add, drop,
// rename or rebind a field, and the studio checks every screen again against its recording before it builds anything.
// Pure module (the studio, the connection and the tests share it). redesigns/guide.md is the tool's guide.
import { FIELDS_PER_SECTION_ADVICE, UNSAFE_TEXT, cleanLabel, movesPayload, sectionNameProblem } from './redesign-moves.ts';
import type { PayloadPart, SectionPlan } from './redesign-moves.ts';
import { fullWidth, partProperty, screenPartsOf } from './case-redesign.ts';
import { alwaysHolds } from './guidelines.ts';
import { ruleProperties } from './rules.ts';
import type { FieldRules } from './rules.ts';
import { hashText } from './shared-text.ts';
import type { Design } from './studio.ts';

export const BRIEF_FORMAT = 'formfetti-redesign-brief-1';
export const WHY_MAX = 300;

export interface BriefPart extends PayloadPart { /** Shown, not typed. */ readOnly?: true; /** Takes a whole row, also in a section of two columns. */ wide?: true; /** Properties this part's own rules look at: it belongs near them. */ dependsOn?: string[] }
export interface BriefScreen { id: string; /** Only in a brief of a whole application. */ caseType?: string; stage: string; step: string; kind: string; parts: BriefPart[] }
export interface Brief { format: typeof BRIEF_FORMAT; /** Copied into the plan: a plan for an older brief is refused. */ stamp: string; caseType: string; kits: { id: string; name: string; about: string }[]; screens: BriefScreen[] }
export interface BriefSource { stepId: string; /** A whole application: which case type it belongs to. */ caseType?: string; stage: string; step: string; kind: string; design: Design }

const slug = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-$/, '');
const plainPath = (path: string) => /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(path);

/** The properties a part's rules read, its own left out, as plain paths. */
const readsOf = (rules: FieldRules | undefined, own: string) => [...new Set(ruleProperties(rules).map(path => path.replace(/^\./, '')))].filter(path => plainPath(path) && path !== own).sort();

/** The brief of a case type, and which step each of its screens is. Screens that cannot be laid out are not passed in
 *  (screenProblems); the caller says why. */
export function buildBrief(caseType: string, sources: readonly BriefSource[], kits: Brief['kits']): { brief: Brief; steps: Map<string, string> } {
  const steps = new Map<string, string>();
  const screens = sources.map(({ stepId, caseType: owner, stage, step, kind, design }, index): BriefScreen => {
    const base = [owner && slug(owner), slug(step)].filter(Boolean).join('-') || `screen-${index + 1}`;
    let id = base;
    for (let count = 2; steps.has(id); count++) id = `${base}-${count}`;
    steps.set(id, stepId);
    const nodes = screenPartsOf(design).parts;
    const parts = movesPayload(design).parts.map((part, at): BriefPart => {
      const wide = fullWidth(nodes[at]) ? { wide: true as const } : {};
      // Only a part that shows its property in the brief says more about itself (movesPayload's own rule).
      if (!part.property) return { ...part, ...wide };
      const dependsOn = readsOf(nodes[at].rules, partProperty(nodes[at]));
      return { ...part, ...wide, ...(alwaysHolds(nodes[at].rules?.readOnly) ? { readOnly: true as const } : {}), ...(dependsOn.length ? { dependsOn } : {}) };
    });
    return { id, ...(owner ? { caseType: cleanLabel(owner) } : {}), stage: cleanLabel(stage), step: cleanLabel(step), kind, parts };
  });
  return { brief: { format: BRIEF_FORMAT, stamp: stampOf(screens), caseType: cleanLabel(caseType), kits: kits.map(kit => ({ id: kit.id, name: cleanLabel(kit.name), about: cleanLabel(kit.about) })), screens }, steps };
}
/** Changes when a screen, a part or their order changes; not when a kit does. */
export const stampOf = (screens: readonly BriefScreen[]) => hashText(JSON.stringify(screens));

export interface ScreenPlan { id: string; sections: SectionPlan['sections']; why: string }
export interface PlanReading { /** What must change before the studio takes the plan. */ fix: string[]; /** Worth a look. */ note: string[]; kit: string; about: string; /** The screens that fit, in the brief's part numbers. */ screens: ScreenPlan[] }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const extra = (value: Record<string, unknown>, known: readonly string[], where: string) => Object.keys(value).filter(key => !known.includes(key)).map(key => `${where} has "${key.slice(0, 40)}", which the format does not know. Use only ${known.map(item => `"${item}"`).join(', ')}.`);
/** Free text of the tool, as the studio may show it. */
const said = (value: unknown) => typeof value === 'string' ? [...value.replace(/\s+/g, ' ').replace(new RegExp(UNSAFE_TEXT.source, 'gu'), '').trim()].slice(0, WHY_MAX).join('') : '';
const nameOf = (part: BriefPart) => part.label ? `${part.id} "${part.label}"` : `${part.id} (${part.kind})`;

/** One screen's sections against its parts: every part exactly once, lists alone, no mixed groups, 1 or 2 columns. */
function sectionsOf(screen: BriefScreen, value: unknown, where: string): { fix: string[]; note: string[]; sections: SectionPlan['sections'] } {
  const fix: string[] = [], note: string[] = [], sections: SectionPlan['sections'] = [];
  if (!Array.isArray(value) || !value.length) return { fix: [`${where}: "sections" must be a list with at least one section.`], note, sections };
  const parts = new Map(screen.parts.map(part => [part.id, part])), placed = new Map<string, number>();
  value.forEach((raw: unknown, index) => {
    const at = `${where}, section ${index + 1}`;
    if (!isObject(raw)) { fix.push(`${at} must be an object with "parts" and "columns".`); return; }
    fix.push(...extra(raw, ['name', 'columns', 'parts'], at));
    if (raw.columns !== 1 && raw.columns !== 2) fix.push(`${at}: "columns" must be 1 or 2.`);
    if (raw.name !== undefined) { const problem = typeof raw.name === 'string' ? sectionNameProblem(raw.name) : 'is not a text'; if (problem) fix.push(`${at}: the name ${problem}.`); }
    if (!Array.isArray(raw.parts) || !raw.parts.length) { fix.push(`${at}: "parts" must list at least one part id, such as "p1".`); return; }
    const own: BriefPart[] = [];
    for (const id of raw.parts as unknown[]) {
      const part = typeof id === 'string' ? parts.get(id) : undefined;
      if (!part) { fix.push(`${at}: there is no part ${JSON.stringify(id)?.slice(0, 40)} on this screen.`); continue; }
      placed.set(part.id, (placed.get(part.id) ?? 0) + 1);
      own.push(part);
    }
    if (own.length > 1 && own.some(part => part.kind === 'region')) fix.push(`${at}: a list (kind "region") must have a section of its own.`);
    else if (new Set(own.map(part => part.group)).size > 1) fix.push(`${at} mixes parts of different groups (${[...new Set(own.map(part => part.group))].join(', ')}). Give each group its own sections.`);
    if (own.length >= FIELDS_PER_SECTION_ADVICE) note.push(`${at} has ${own.length} parts. Pega advises fewer than ${FIELDS_PER_SECTION_ADVICE} fields per form: split it if the fields are about different things.`);
    const halves = raw.columns === 2 ? own.reduce<{ run: number; alone: BriefPart[] }>((sum, part, place) => part.wide ? { ...sum, run: 0 } : { run: sum.run + 1, alone: (sum.run + 1) % 2 && (place === own.length - 1 || own[place + 1].wide) ? [...sum.alone, part] : sum.alone }, { run: 0, alone: [] }).alone : [];
    if (halves.length) note.push(`${at}: ${halves.map(nameOf).join(', ')} stands alone in a row of two, so half the row is empty. Pair it with another short field, or use one column.`);
    sections.push({ partIds: own.map(part => part.id), columns: raw.columns === 2 ? 2 : 1, ...(typeof raw.name === 'string' ? { name: raw.name.trim() } : {}) });
  });
  for (const [id, count] of placed) if (count > 1) fix.push(`${where}: ${nameOf(parts.get(id)!)} is placed ${count} times. Place it once.`);
  const missing = screen.parts.filter(part => !placed.has(part.id));
  if (missing.length) fix.push(`${where}: not placed yet: ${missing.map(nameOf).join(', ')}. Every part must be in a section.`);
  // A field that shows only after another one is answered should follow it.
  const order = sections.flatMap(section => section.partIds), whereIs = new Map(screen.parts.filter(part => part.property).map(part => [part.property!, order.indexOf(part.id)]));
  for (const part of screen.parts) for (const other of part.dependsOn ?? []) if ((whereIs.get(other) ?? -1) > order.indexOf(part.id)) note.push(`${where}: ${nameOf(part)} depends on ${other}, which comes after it. Put it after the field it depends on.`);
  return { fix, note, sections };
}

/** The tool's plan against the brief. Everything wrong is said at once, in words the tool can act on. */
export function readPlan(brief: Brief, value: unknown): PlanReading {
  const reading: PlanReading = { fix: [], note: [], kit: '', about: '', screens: [] };
  const { fix, note } = reading;
  if (!isObject(value)) { fix.push('plan.json must be one object: { "stamp": …, "screens": [ … ] }.'); return reading; }
  fix.push(...extra(value, ['stamp', 'about', 'kit', 'screens'], 'plan.json'));
  if (value.stamp !== brief.stamp) fix.push(`"stamp" must be "${brief.stamp}", copied from brief.json.${value.stamp ? ' This plan was written for another version of the brief: read brief.json again, because part numbers may have changed.' : ''}`);
  if (value.kit !== undefined) { if (brief.kits.some(kit => kit.id === value.kit)) reading.kit = value.kit as string; else fix.push(`"kit" must be the id of a kit in brief.json: ${brief.kits.map(kit => kit.id).join(', ')}. Leave it out to keep the person's choice.`); }
  for (const key of ['about'] as const) if (value[key] !== undefined && typeof value[key] !== 'string') fix.push(`"${key}" must be a text.`);
  reading.about = said(value.about);
  if (!Array.isArray(value.screens)) { fix.push('"screens" must be a list with one entry per screen.'); return reading; }
  if (!value.screens.length) fix.push('"screens" is empty. Lay out at least one screen, or tell the person that every screen can stay as it is.');
  const byId = new Map(brief.screens.map(screen => [screen.id, screen])), seen = new Set<string>();
  value.screens.forEach((raw: unknown, index) => {
    const at = `Screen ${index + 1}`;
    if (!isObject(raw)) { fix.push(`${at} must be an object with "id" and "sections".`); return; }
    const screen = typeof raw.id === 'string' ? byId.get(raw.id) : undefined;
    if (!screen) { fix.push(`${at}: "id" must be the id of a screen in brief.json: ${brief.screens.map(item => item.id).join(', ')}.`); return; }
    const where = `Screen "${screen.id}"`;
    if (seen.has(screen.id)) { fix.push(`${where} is in the plan twice.`); return; }
    seen.add(screen.id);
    const unknown = extra(raw, ['id', 'why', 'sections'], where);
    if (raw.why !== undefined && typeof raw.why !== 'string') unknown.push(`${where}: "why" must be a text.`);
    const checked = sectionsOf(screen, raw.sections, where);
    fix.push(...unknown, ...checked.fix);
    note.push(...checked.note);
    if (typeof raw.why === 'string' && raw.why.trim().length > WHY_MAX) note.push(`${where}: "why" is longer than ${WHY_MAX} characters; the studio shows the start.`);
    if (!checked.fix.length && !unknown.length) reading.screens.push({ id: screen.id, sections: checked.sections, why: said(raw.why) });
  });
  const left = brief.screens.filter(screen => !seen.has(screen.id));
  if (left.length) note.push(`Not in the plan, so unchanged: ${left.map(screen => screen.id).join(', ')}.`);
  if (value.stamp !== brief.stamp) reading.screens = [];
  return reading;
}

/** A drawing in text, so a tool that cannot open the studio sees what it made. */
export function drawPlan(screen: BriefScreen, sections: SectionPlan['sections'], width = 76): string[] {
  const parts = new Map(screen.parts.map(part => [part.id, part]));
  const fit = (text: string, size: number) => { const all = [...text]; return all.length > size ? `${all.slice(0, size - 1).join('')}…` : text + ' '.repeat(size - all.length); };
  const cell = (part: BriefPart) => `[${part.label ?? part.kind}${part.required ? ' *' : ''}${part.readOnly ? ' (read-only)' : ''}${part.kind === 'region' ? ' (list)' : ''}]`;
  const lines = [[screen.caseType, screen.stage, screen.step].filter(Boolean).join(' › ')];
  for (const section of sections) {
    lines.push(`┌${'─'.repeat(width - 2)}┐`);
    if (section.name) lines.push(`│ ${fit(section.name, width - 4)} │`);
    let row: BriefPart[] = [];
    const flush = () => { if (row.length) { const size = section.columns === 2 ? Math.floor((width - 5) / 2) : width - 4; lines.push(`│ ${fit(row.map(part => fit(cell(part), size)).join(' '), width - 4)} │`); } row = []; };
    for (const id of section.partIds) {
      const part = parts.get(id)!;
      if (section.columns === 2 && !part.wide) { row.push(part); if (row.length === 2) flush(); } else { flush(); lines.push(`│ ${fit(cell(part), width - 4)} │`); }
    }
    flush();
    lines.push(`└${'─'.repeat(width - 2)}┘`);
  }
  return lines;
}

/** brief.json as the check reads it: '' when it is one this studio wrote. */
export function briefProblem(value: unknown): string {
  if (!isObject(value) || value.format !== BRIEF_FORMAT) return 'brief.json was not written by this version of the studio. In the studio, click Share the brief again.';
  const brief = value as unknown as Brief;
  if (!Array.isArray(brief.screens) || !Array.isArray(brief.kits) || brief.stamp !== stampOf(brief.screens)) return 'brief.json was changed by hand. In the studio, click Share the brief again.';
  return '';
}
