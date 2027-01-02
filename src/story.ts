// "Copy as story": a Jira / Azure DevOps-ready user story for the screen being designed (backlog "Decisions
// 2026-12-07" item 8). Pure: reads the design and the Checks results, writes Markdown and plain text; nothing leaves
// the browser (the studio puts the text on the clipboard).
//
// What it holds: a title, an "As a … I want … so that …" line to fill in, the screen's fields (label, Pega property,
// required / shown / read-only in plain words, value checks, data pages), the data pages the screen reads, acceptance
// criteria written from the rules, and the Checks summary.
import { catalogue, fieldKinds, flatten, propertyName } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { RULE_OP_LABELS, isGroup, opNeedsValue, ruleProperty, whenRuleName } from './rules.ts';
import type { FieldCheck, RuleClause, RuleCondition } from './rules.ts';
import type { Issue } from './guidelines.ts';

type Aspect = 'visible' | 'required' | 'readOnly';

export interface StoryField {
  label: string;
  property: string;
  kind: string;
  required: string;
  shown: string;
  readOnly: string;
  checks: string;
  dataPage: string;
}
export interface StoryDataPage { name: string; usedBy: string[] }
export interface StoryModel {
  title: string;
  description: string;
  fields: StoryField[];
  dataPages: StoryDataPage[];
  criteria: string[];
  checks: { error: number; warning: number; info: number; lines: string[] };
}

/** At most this many Checks lines in the story (the rest are counted). */
export const MAX_CHECK_LINES = 15;
const USED_FOR: Record<string, string> = { step: 'step form', widget: 'page content widget', field: 'single field', page: 'app page' };
const kindLabel = (kind: string) => catalogue.find(item => item.kind === kind)?.label ?? kind;
const quoted = (text: string) => `"${text.replace(/\s+/g, ' ').trim()}"`;
/** One line, no Markdown table breakers. */
const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();

/** A condition in plain words, naming fields by their label where the screen has one: "Decision" is Rejected. */
export function plainCondition(condition: RuleCondition | undefined, labels: ReadonlyMap<string, string>): string {
  if (!condition) return '';
  const name = (property: string) => { const clean = ruleProperty(property); return labels.has(clean) ? quoted(labels.get(clean)!) : `.${clean}`; };
  const one = (clause: RuleClause) => `${name(clause.property)} ${RULE_OP_LABELS[clause.op]}${opNeedsValue(clause.op) ? ` ${clause.value ?? ''}`.trimEnd() : ''}`;
  const items = condition.when.filter(item => isGroup(item) ? item.when.some(clause => clause.property) : !!item.property);
  return items.map(item => {
    if (!isGroup(item)) return one(item);
    const clauses = item.when.filter(clause => clause.property);
    const joined = clauses.map(one).join(item.match === 'any' ? ' or ' : ' and ');
    return clauses.length > 1 && items.length > 1 ? `(${joined})` : joined;
  }).join(condition.match === 'any' ? ' or ' : ' and ');
}

/** Pega's own condition in words: a When rule by name, anything else as Pega wrote it. */
const pegaCondition = (written: string) => whenRuleName(written) ? `the When rule ${whenRuleName(written)} is true` : `Pega's condition ${written.trim()} holds`;

/** The condition of one aspect in words ('' = none). A Pega condition takes the place of the studio's own (src/rules.ts). */
function aspectCondition(node: StudioNode, aspect: Aspect, labels: ReadonlyMap<string, string>): string {
  const pega = node.rules?.pega?.[aspect];
  if (pega?.trim()) return pegaCondition(pega);
  return plainCondition(node.rules?.[aspect], labels);
}

/** A field's value checks in words. */
export function plainChecks(check: FieldCheck | undefined): string {
  if (!check) return '';
  const parts: string[] = [];
  if (check.min !== undefined && check.max !== undefined) parts.push(`between ${check.min} and ${check.max}`);
  else if (check.min !== undefined) parts.push(`at least ${check.min}`);
  else if (check.max !== undefined) parts.push(`at most ${check.max}`);
  if (check.minLength !== undefined && check.maxLength !== undefined) parts.push(`${check.minLength} to ${check.maxLength} characters`);
  else if (check.minLength !== undefined) parts.push(`at least ${check.minLength} characters`);
  else if (check.maxLength !== undefined) parts.push(`at most ${check.maxLength} characters`);
  if (check.pattern) parts.push(`matches the pattern ${check.pattern}`);
  return parts.join('; ');
}

/** The data pages a part reads, with what it reads them for. */
function partDataPages(node: StudioNode): { name: string; use: string }[] {
  const label = node.text?.trim() || node.name || kindLabel(node.kind);
  const found: { name: string; use: string }[] = [];
  if (node.source?.dataPage) found.push({ name: node.source.dataPage, use: `${kindLabel(node.kind)} ${quoted(node.name || label)} (rows)` });
  if (node.record?.dataPage) found.push({ name: node.record.dataPage, use: `${kindLabel(node.kind)} ${quoted(node.name || label)} (${node.record.mode === 'repeat' ? 'one layout per row' : 'one record'})` });
  for (const key of ['dataPage', 'dataPageName']) {
    const value = node.options?.[key];
    if (typeof value === 'string' && value.trim()) found.push({ name: value.trim(), use: fieldKinds.has(node.kind) ? `${quoted(label)} (choices)` : `${kindLabel(node.kind)} ${quoted(node.name || label)}` });
  }
  return found;
}

/** The parts of the screen that a visibility rule hides, with the condition (containers included). */
function shownWhen(node: StudioNode, labels: ReadonlyMap<string, string>, ancestors: StudioNode[]): string {
  const own = aspectCondition(node, 'visible', labels);
  const inherited = ancestors.map(parent => ({ parent, words: aspectCondition(parent, 'visible', labels) })).filter(item => item.words);
  return [own, ...inherited.map(item => `${item.words} (section ${quoted(item.parent.name)})`)].filter(Boolean).join(' and ');
}

/** The story's content, before it is written as Markdown or plain text. */
export function storyModel(design: Design, issues: readonly Issue[] = []): StoryModel {
  const nodes = flatten(design.root);
  const fieldNodes = nodes.filter(node => fieldKinds.has(node.kind));
  const labels = new Map(fieldNodes.map(node => [propertyName(node), node.text.trim() || node.name]));
  const ancestorsOf = new Map<string, StudioNode[]>();
  const walk = (node: StudioNode, path: StudioNode[]) => { ancestorsOf.set(node.id, path); node.children.forEach(child => walk(child, [...path, node])); };
  walk(design.root, []);

  const fields: StoryField[] = fieldNodes.map(node => {
    const requiredWhen = aspectCondition(node, 'required', labels);
    const shown = shownWhen(node, labels, ancestorsOf.get(node.id) ?? []);
    const readOnly = aspectCondition(node, 'readOnly', labels);
    const pages = partDataPages(node).map(page => page.name);
    return {
      label: node.text.trim() || node.name,
      property: `.${propertyName(node)}`,
      kind: kindLabel(node.kind),
      required: node.required ? 'Always' : requiredWhen ? `When ${requiredWhen}` : 'No',
      shown: shown ? `When ${shown}` : 'Always',
      readOnly: readOnly ? `When ${readOnly}` : 'No',
      checks: plainChecks(node.rules?.check),
      dataPage: [...new Set(pages)].join(', '),
    };
  });

  const pageUses = new Map<string, string[]>();
  for (const node of nodes) for (const page of partDataPages(node)) pageUses.set(page.name, [...(pageUses.get(page.name) ?? []), page.use]);
  const dataPages = [...pageUses].map(([name, usedBy]) => ({ name, usedBy: [...new Set(usedBy)] }));

  const criteria: string[] = [];
  for (const node of fieldNodes) {
    const label = quoted(node.text.trim() || node.name);
    const requiredWhen = aspectCondition(node, 'required', labels);
    if (node.required) criteria.push(`Given the screen is open, when ${label} is left empty and the form is submitted, then the form is not submitted and ${label} says it is required.`);
    else if (requiredWhen) criteria.push(`Given ${requiredWhen}, then ${label} is required; otherwise it is optional.`);
    const visible = aspectCondition(node, 'visible', labels);
    if (visible) criteria.push(`Given ${visible}, then ${label} is shown; otherwise it is hidden and its value is not submitted.`);
    const readOnly = aspectCondition(node, 'readOnly', labels);
    if (readOnly) criteria.push(`Given ${readOnly}, then ${label} is read-only.`);
    const checks = plainChecks(node.rules?.check);
    if (checks) criteria.push(`Given ${label} is filled in and not ${checks}, then the form is not submitted and ${label} shows ${node.rules?.check?.message?.trim() ? quoted(node.rules.check.message) : 'a message saying what is expected'}.`);
    for (const page of partDataPages(node)) criteria.push(`Given ${page.name} returns records, then ${label} offers them as its choices.`);
  }
  for (const node of nodes) {
    if (fieldKinds.has(node.kind) || node.id === design.root.id) continue;
    const visible = aspectCondition(node, 'visible', labels);
    if (visible) criteria.push(`Given ${visible}, then ${kindLabel(node.kind).toLowerCase()} ${quoted(node.name)} is shown; otherwise it is hidden.`);
    for (const page of partDataPages(node)) criteria.push(`Given ${page.name} returns records, then ${page.use} shows them.`);
  }

  const counts = { error: 0, warning: 0, info: 0 };
  for (const issue of issues) counts[issue.severity]++;
  const partName = (id: string) => nodes.find(node => node.id === id)?.name ?? '';
  const ranked = [...issues].sort((a, b) => ['error', 'warning', 'info'].indexOf(a.severity) - ['error', 'warning', 'info'].indexOf(b.severity));
  const lines = ranked.filter(issue => issue.severity !== 'info').slice(0, MAX_CHECK_LINES)
    .map(issue => `${issue.severity === 'error' ? 'Error' : 'Warning'}: ${issue.title}${issue.nodeId !== design.root.id && partName(issue.nodeId) ? ` (${partName(issue.nodeId)})` : ''}`);
  const shownCount = counts.error + counts.warning;
  if (shownCount > lines.length) lines.push(`… and ${shownCount - lines.length} more in the studio's Checks.`);

  const kind = design.usedFor ? USED_FOR[design.usedFor] : '';
  return {
    title: `Build the ${quoted(design.name.trim() || 'Untitled')} ${kind || 'screen'} in Pega`,
    description: design.description.trim(),
    fields, dataPages, criteria, checks: { ...counts, lines },
  };
}

const STORY_LINE = 'As a [role], I want [what this screen lets me do], so that [why it matters].';
const checksSentence = (checks: StoryModel['checks']) => checks.error + checks.warning + checks.info === 0
  ? 'All checks pass.'
  : `${checks.error} ${checks.error === 1 ? 'error' : 'errors'}, ${checks.warning} ${checks.warning === 1 ? 'warning' : 'warnings'}, ${checks.info} ${checks.info === 1 ? 'note' : 'notes'}.`;

/** The story as Markdown (Jira and Azure DevOps both take Markdown in the description, with tables). */
export function storyMarkdown(design: Design, issues: readonly Issue[] = []): string {
  const story = storyModel(design, issues);
  const out = [`# ${story.title}`, '', `**User story:** ${STORY_LINE}`];
  if (story.description) out.push('', story.description);
  out.push('', '## Fields');
  if (story.fields.length) {
    out.push('', '| Field | Pega property | Type | Required | Shown | Read-only | Checks | Data page |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const field of story.fields) out.push(`| ${[field.label, `\`${field.property}\``, field.kind, field.required, field.shown, field.readOnly, field.checks || '—', field.dataPage || '—'].map(cell).join(' | ')} |`);
  } else out.push('', 'This screen has no form fields.');
  if (story.dataPages.length) {
    out.push('', '## Data pages');
    for (const page of story.dataPages) out.push(`- \`${page.name}\`: ${page.usedBy.join('; ')}`);
  }
  out.push('', '## Acceptance criteria', '');
  if (story.criteria.length) story.criteria.forEach(line => out.push(`- [ ] ${line}`));
  else out.push('- [ ] The screen looks as designed in Formfetti.');
  out.push('', '## Checks', '', checksSentence(story.checks));
  if (story.checks.lines.length) { out.push(''); story.checks.lines.forEach(line => out.push(`- ${line}`)); }
  out.push('', '_Written by Formfetti from the design. Fill in the user story line before you file it._');
  return out.join('\n') + '\n';
}

/** The story as plain text (trackers or emails that do not render Markdown). */
export function storyText(design: Design, issues: readonly Issue[] = []): string {
  const story = storyModel(design, issues);
  const out = [story.title, '', `User story: ${STORY_LINE}`];
  if (story.description) out.push('', story.description);
  out.push('', 'Fields:');
  if (story.fields.length) for (const field of story.fields) {
    const parts = [`${field.kind}`, `required: ${field.required}`, `shown: ${field.shown}`, `read-only: ${field.readOnly}`];
    if (field.checks) parts.push(`checks: ${field.checks}`);
    if (field.dataPage) parts.push(`data page: ${field.dataPage}`);
    out.push(`- ${field.label} (${field.property}): ${parts.join('; ')}`);
  } else out.push('- This screen has no form fields.');
  if (story.dataPages.length) { out.push('', 'Data pages:'); story.dataPages.forEach(page => out.push(`- ${page.name}: ${page.usedBy.join('; ')}`)); }
  out.push('', 'Acceptance criteria:');
  if (story.criteria.length) story.criteria.forEach((line, index) => out.push(`${index + 1}. ${line}`));
  else out.push('1. The screen looks as designed in Formfetti.');
  out.push('', `Checks: ${checksSentence(story.checks)}`);
  story.checks.lines.forEach(line => out.push(`- ${line}`));
  out.push('', 'Written by Formfetti from the design. Fill in the user story line before you file it.');
  return out.join('\n') + '\n';
}
