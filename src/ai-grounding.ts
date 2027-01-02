// The studio's AI grounded in Pega's own authoring skills: when Pega's Infinity
// Authoring tool runs (the local studio's dev server, or the setup helper online), named skill excerpts are read through
// `get-skill` and, with the connected application's real property and data page names and its Pega version, sent with
// the AI request as a second, size-capped system block. Skills are read at run time, never copied into the repo; when the
// tool is not there the AI works as before and the studio says it is not grounded. The AI only proposes names: the person
// confirms every binding, and Set up never creates a property on its own.
// Pure (no DOM, no network): shared by the browser, the AI server (size check) and tests.
import type { AuthoringCall } from './pega-setup.ts';
import type { PegaCatalog } from './pega-catalog.ts';
import { flatten } from './studio.ts';
import type { Design } from './studio.ts';

/** Pega's skills the plan names (canonical names from the skills manifest, 26.1 pack). */
export const SKILLS = {
  layouts: 'rules-rule-ui-view/references/view-template-patterns',
  fieldTypes: 'rules-rule-ui-view/references/field-type-selection',
  antiPatterns: 'rules-rule-ui-view/references/view-anti-patterns',
  dataFields: 'rules-rule-ui-view/references/data-field-decision-tree',
} as const;
export type GroundingUse = 'design' | 'plan';
/** D1: the design AI gets the view layout patterns, field type selection and view anti-patterns; D2: the component plan
 *  gets field type selection and the data field decision tree. */
export const GROUNDING_SKILLS: Record<GroundingUse, readonly string[]> = {
  design: [SKILLS.layouts, SKILLS.fieldTypes, SKILLS.antiPatterns],
  plan: [SKILLS.fieldTypes, SKILLS.dataFields],
};
/** Sections worth sending from the longer skills (by heading); the rest of those files is payload JSON for authoring. */
const SECTIONS: Record<string, readonly string[]> = {
  [SKILLS.layouts]: ['View Template Patterns', 'View Type Comparison', 'Step Form', 'Edit Action', 'Details View', 'Landing Page', 'ListView'],
  [SKILLS.dataFields]: ['Data Field Decision Tree', 'Decision Tree'],
};

export const SKILL_EXCERPT_MAX = 6000;
export const NAMES_MAX = 6000;
/** Largest grounding block the AI server accepts (three excerpts, the names and the framing text). */
export const GROUNDING_MAX = 3 * SKILL_EXCERPT_MAX + NAMES_MAX + 3000;

export interface SkillExcerpt { name: string; text: string }

/** One skill, ready for a prompt: front matter dropped, JSON and code examples left out (plain text trees kept), the named sections only (when the skill
 *  has them), cut at a line end under `max` with a note naming the skill. */
export function skillExcerpt(name: string, raw: string, max = SKILL_EXCERPT_MAX): SkillExcerpt {
  let text = raw.replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, '').replace(/```(\w*)\n([\s\S]*?)```/g, (block, language: string, body: string) => language || /^\s*[[{]/.test(body) ? '[example omitted]' : block).replace(/\r/g, '');
  const wanted = SECTIONS[name];
  if (wanted) {
    const parts = text.split(/\n(?=#{1,3} )/);
    const kept = parts.filter(part => wanted.some(heading => new RegExp(`^#{1,3} ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(part.trimStart())));
    if (kept.length) text = kept.join('\n');
  }
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > max) {
    const note = `\n[… cut for length; the full text is Pega's skill ${name}]`;
    const cut = text.slice(0, max - note.length);
    text = `${cut.slice(0, Math.max(cut.lastIndexOf('\n'), 0)).trimEnd()}${note}`;
  }
  return { name, text };
}

/** The connected application's own names, for the prompt: its properties (not Pega's px/py/pz) and data pages. */
const isSystemName = (name: string) => /^p[xyz][A-Z]/.test(name.split('.').pop() ?? name);

export function appNames(catalog: Pick<PegaCatalog, 'properties' | 'dataPages'>, max = NAMES_MAX): string {
  const properties = catalog.properties.filter(item => !item.system).map(item => {
    const facts = [item.type, item.options.length ? `choices ${item.options.slice(0, 8).join(' / ')}` : '', item.caseTypes.join(', ')].filter(Boolean);
    return `- ${item.id}${facts.length ? ` (${facts.join('; ')})` : ''}`;
  });
  // Each data page with its structure (List / Page), parameters and fields (the row's or the record's properties), so a
  // design can bind a table or a record layout to it (src/ai-design.ts source / record).
  // The application's own fields first, then the keys (pyGUID, pyID, pyLabel); other system fields (px/py/pz) are left
  // out: listed first, they hid the fields a design needs (seen live 2026-12-03: D_RecipeList's RecipeName was not shown,
  // so the AI picked a case list that listed its fields).
  const KEYS = ['pyGUID', 'pyID', 'pyLabel'];
  const pageFields = (fields: string[]) => [...fields.filter(field => !isSystemName(field)), ...KEYS.filter(key => fields.includes(key))];
  const pages = catalog.dataPages.map(page => { const fields = pageFields(page.fields); return `- ${page.id} (${[page.structure, page.parameters.length ? `parameters ${page.parameters.join(', ')}` : '', fields.length ? `fields ${fields.slice(0, 25).join(', ')}${fields.length > 25 ? ', …' : ''}` : ''].filter(Boolean).join('; ')})`; });
  if (!properties.length && !pages.length) return '';
  const lines: string[] = [];
  let size = 0;
  const add = (line: string) => { if (size + line.length + 1 > max) return false; lines.push(line); size += line.length + 1; return true; };
  // Room is kept for the data pages and a "more" line, so a long property list never hides every data page.
  const list = (title: string, items: string[], room: number) => {
    const before = size;
    add(title);
    let shown = 0;
    for (const line of items) { if (size - before + line.length + 1 > room || !add(line)) break; shown += 1; }
    if (shown < items.length) add(`- … ${items.length - shown} more not listed`);
  };
  if (properties.length) list('Properties (path, then Pega type, choices and case types):', properties, pages.length ? Math.floor(max * 0.7) : max - 40);
  if (pages.length) list('Data pages:', pages, max - size - 40);
  return lines.join('\n');
}

export interface Grounding {
  /** The Pega version of the connection, e.g. "26.1.1" ('' when not connected). */
  version: string;
  skills: SkillExcerpt[];
  /** appNames of the connected application ('' when its names were not read). */
  names: string;
  /** Why the AI is not grounded in Pega's skills ('' when it is). */
  reason: string;
}

/** The grounding block for the system prompt; '' when there is nothing to add. */
export function groundingText(grounding: Grounding, use: GroundingUse): string {
  const parts: string[] = [];
  if (grounding.version) parts.push(`The connected Pega application runs Pega Infinity ${grounding.version}.`);
  if (grounding.names) parts.push(use === 'design'
    ? `The connected application's own names follow. When a form field or a bound display matches one, set "property" to that exact path. When none fits, propose a new PascalCase name: it is only a proposal; the person checks every binding in the studio before anything is set up in Pega, and the studio never creates a property by itself.\n${grounding.names}`
    : `The connected application's own names follow. In "data" and in property settings' defaults, use an existing path when one fits and say which; otherwise propose one and say it is new (the person confirms it).\n${grounding.names}`);
  if (grounding.skills.length) parts.push(`Pega's own authoring skills (excerpts read from Pega's Infinity Authoring tool). Follow them where they apply ${use === 'design' ? 'to the screen: which Pega field type fits each property, Pega\'s view layouts, and the mistakes Pega lists' : 'in "reuse", "data" and the settings: which Pega field type or data reference already covers the need'}. They describe Pega's rules; the answer format above stays the same.\n\n${grounding.skills.map(skill => `### ${skill.name}\n${skill.text}`).join('\n\n')}`);
  return parts.join('\n\n').slice(0, GROUNDING_MAX);
}

/** One line for the person: what the AI got from Pega, or why it is not grounded. */
export function groundingNote(grounding: Grounding): string {
  if (!grounding.skills.length) return `Not grounded in Pega's skills: ${grounding.reason || 'they could not be read'}. The AI uses the studio's built-in Pega rules${grounding.names ? ' and your application’s names' : ''}.`;
  return `Grounded in ${grounding.skills.length} of Pega's skills${grounding.names ? ' and your application’s property and data page names' : ''}${grounding.version ? ` (Pega Infinity ${grounding.version})` : ''}.`;
}

/** Server side: the grounding text a request carries, or '' (anything else, or too long, is refused by the caller). */
export function requestGrounding(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > GROUNDING_MAX) return null;
  return value;
}

/** Reads the named skills through Pega's tool; a skill read once is kept in `cache` (the skills are a pinned pack). */
export async function loadSkills(call: AuthoringCall, names: readonly string[], cache: Map<string, SkillExcerpt>): Promise<{ skills: SkillExcerpt[]; problem: string }> {
  let problem = '';
  const skills = await Promise.all(names.map(async name => {
    const cached = cache.get(name);
    if (cached) return cached;
    try {
      const text = await call('get-skill', { name });
      if (!text.trim() || /^(error|skill not found)/i.test(text.trim())) throw new Error(`Pega's tool has no skill ${name}.`);
      const excerpt = skillExcerpt(name, text);
      cache.set(name, excerpt);
      return excerpt;
    } catch (error) { problem ||= error instanceof Error ? error.message.slice(0, 300) : String(error); return null; }
  }));
  return { skills: skills.filter((skill): skill is SkillExcerpt => !!skill), problem };
}

/** Properties the AI bound that the connected application does not have: proposals for the person to check. */
export function proposedProperties(design: Design, catalog: Pick<PegaCatalog, 'properties'>): string[] {
  if (!catalog.properties.length) return [];
  const known = new Set(catalog.properties.map(item => item.id.toLowerCase()));
  return [...new Set(flatten(design.root).map(node => node.property?.trim().replace(/^\./, '') ?? '').filter(property => property && !known.has(property.toLowerCase())))];
}

/** Data pages the AI named (a table's data source, a layout's record source) that the connected application does not
 *  have: the design keeps them, the person checks each before publishing. */
export function unknownDataPages(design: Design, catalog: Pick<PegaCatalog, 'dataPages'>): string[] {
  if (!catalog.dataPages.length) return [];
  const known = new Set(catalog.dataPages.map(page => page.id.toLowerCase()));
  return [...new Set(flatten(design.root).flatMap(node => [node.source?.dataPage ?? '', node.record?.dataPage ?? '']).filter(page => page && !known.has(page.toLowerCase())))];
}

/** Row fields a data part reads that its data page does not list ("D_RecipeList .Rating"): they would show empty. */
export function unknownSourceFields(design: Design, catalog: Pick<PegaCatalog, 'dataPages'>): string[] {
  const pages = new Map(catalog.dataPages.map(page => [page.id.toLowerCase(), new Set(page.fields.map(field => field.toLowerCase()))]));
  return [...new Set(flatten(design.root).flatMap(node => {
    const fields = node.source?.dataPage ? pages.get(node.source.dataPage.toLowerCase()) : undefined;
    if (!fields?.size) return [];
    return node.source!.fields.filter(field => field && !fields.has(field.replace(/^\./, '').toLowerCase())).map(field => `${node.source!.dataPage} .${field.replace(/^\./, '')}`);
  }))];
}
