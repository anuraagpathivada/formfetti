// The guardrail report (community research R1, forum t/13677): every custom component rule this browser published,
// grouped by case type, with what in it is custom and Pega's own way to do that part. From Infinity '26 Pega raises a
// guardrail warning wherever a custom DX component is used (GUARDRAIL_NOTE); this report lists what the studio itself
// knows about (its publish records, the designs, the case types and, when read, Pega's usage map). It reads only: it
// never asks Pega for its guardrail score (no documented API for it was found) and never changes anything.
import { caseTypeOfDesign } from './flow.ts';
import { mdText, SHARE_NOTE } from './shared-text.ts';
import type { CaseFlow } from './flow.ts';
import { levelSummary, versionText } from './pega-support.ts';
import { compareVersions, templateDraws } from './pega-requirements.ts';
import { pegaFieldKinds } from './pega-fields.ts';
import { isFlowRecord } from './publish-kinds.ts';
import type { LevelContext } from './pega-support.ts';
import type { PublishKind, PublishRecord } from './publish-kinds.ts';
import { recordsByServer, serverOrigin } from './publish-servers.ts';
import { catalogue, flatten } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import type { ViewUse } from './component-health.ts';

export const KIND_LABEL: Record<PublishKind, string> = { form: 'Form template', field: 'Field', widget: 'Widget', details: 'Read-only display' };

/** `since`: the first Infinity patch with Pega's way ('' = every supported version); `way`: that way without the version. */
export interface ReportPart { name: string; kind: string; pegaWay: string; since?: string; way?: string }
export interface ReportRow {
  key: string;
  kind: string;
  design: string;
  /** The case type the design belongs to ('' = none in this browser). */
  caseType: string;
  how: string;
  ruleset: string;
  /** Parts drawn by the component itself (custom), with Pega's own way where the studio knows one. */
  custom: ReportPart[];
  /** How many of those Pega can draw with its own fields after a publish with Pega fields. */
  swap: number;
  /** Parts that stay Pega's own configuration inside the component (Pega fields placed in its regions). */
  pega: number;
  /** Views that use it (undefined = usage not read). */
  views?: string[];
  /** The design is no longer in this browser: its parts cannot be listed. */
  designMissing: boolean;
  /** The design was saved after this publish: the parts listed are today's, Pega may still have the older ones. */
  changedSince: boolean;
}
export interface GuardrailReport {
  rows: ReportRow[]; caseTypes: string[]; usageRead: boolean; usedComponents: number; uses: number;
  /** The report is for one Pega server (the one under Connect to Pega); false = every publish of this browser. */
  forServer: boolean;
  /** Components left out: published to other servers only. */
  elsewhere: number;
  /** Listed, but published before the studio noted the server, and no view here was seen using them. */
  unplaced: string[];
  /** The application "no view" is about. */
  usageIn: string;
}

/** How the component was published, in the publish dialogs' words. */
export function howPublished(record: PublishRecord): string {
  const where = record.library ? `in the component library ${record.library.name} ${record.library.version}` : 'standalone';
  const fields = record.kind !== 'form' ? '' : record.fieldsMode === 'pega' ? ", Pega's fields in its regions" : record.fieldsMode === 'snapshot' ? ', a picture (display only)' : ', fields drawn by the template';
  return `${KIND_LABEL[record.kind] ?? record.kind}${fields}, ${where}`;
}

/** The parts a record published: the whole design, or the nodes of a DX export selection. */
function publishedDesign(design: Design, record: PublishRecord): Design {
  if (record.whole || !record.selection.length) return design;
  const wanted = new Set(record.selection);
  const nodes = flatten(design.root).filter(node => wanted.has(node.id));
  // A selected node inside another selected node is counted once (with its parent).
  const inside = new Set(nodes.flatMap(node => flatten(node).slice(1).map(child => child.id)));
  return { ...design, root: { ...design.root, children: nodes.filter(node => !inside.has(node.id)) as StudioNode[] } };
}

/** The fields of a published form that Pega would draw after a publish with Pega fields: drawn by the template today, bound
 *  to a property (Set up cannot place a field without one) and nothing Pega's own field lacks. The layout stays one custom
 *  component either way. Empty for a case type's step (published from the case type) and for a release that is not the
 *  design's newest form: the publish window opens on that one. */
export function pegaFieldSwap(design: Design, key: string, records: Record<string, PublishRecord>): string[] {
  const record = records[key];
  if (!record || record.kind !== 'form' || !record.whole || record.variant || isFlowRecord(key, record) || (record.fieldsMode ?? 'editable') !== 'editable') return [];
  if (Object.entries(records).some(([other, item]) => other !== key && item.designId === record.designId && item.kind === 'form' && item.whole && !item.variant && !isFlowRecord(other, item) && item.at > record.at)) return [];
  const nodes = new Map(flatten(design.root).map(node => [node.id, node]));
  return levelSummary(design, { fieldsMode: 'pega' }).pega.filter(part => {
    const node = nodes.get(part.id)!;
    return pegaFieldKinds.has(node.kind) && !!node.property && !templateDraws(node);
  }).map(part => part.name);
}
/** What the change means in Pega, for the panel and the report (the publish window says which case applies). */
export const SWAP_AFTER = 'Afterwards run Set up in Pega on each view that uses the form: it places the fields and their rules. A new release is not used until then; under the same name, the views miss those fields until then.';

export function guardrailReport(input: {
  records: Record<string, PublishRecord>;
  /** The design for an id, or null when it is not in this browser. */
  design: (id: string) => Design | null;
  /** When the design was last saved (ms), to say a report lists today's parts after a later change. */
  savedAt?: (id: string) => number | undefined;
  flows: readonly CaseFlow[];
  usage?: Record<string, ViewUse[]>;
  /** The application that was read: "no view" is said of it only. */
  usageIn?: string;
  /** The server under Connect to Pega: only what was published there is listed (missing = every publish). */
  server?: string;
}): GuardrailReport {
  const split = recordsByServer(input.records, input.server ?? '');
  const records = { ...split.unknown, ...split.here };
  const keys = Object.keys(records).sort((a, b) => a.localeCompare(b));
  const rows: ReportRow[] = keys.map(key => {
    const record = records[key];
    const design = input.design(record.designId);
    const context: LevelContext = { fieldsMode: record.kind === 'form' ? record.fieldsMode ?? 'editable' : 'editable' };
    const summary = design ? levelSummary(publishedDesign(design, record), context) : null;
    const uses = input.usage?.[key];
    return {
      key,
      kind: KIND_LABEL[record.kind] ?? record.kind,
      design: record.designName,
      caseType: caseTypeOfDesign(input.flows, record.designId),
      how: howPublished(record),
      ruleset: record.ruleset ? `${record.ruleset} ${record.rulesetVersion ?? ''}`.trim() : '',
      custom: summary ? summary.custom.map(part => ({ name: part.name, kind: part.kind, pegaWay: part.info.pegaWay, since: part.info.pegaWaySince, way: part.info.pegaWayText })) : [],
      swap: design ? pegaFieldSwap(design, key, input.records).length : 0,
      pega: summary ? summary.pega.length : 0,
      ...(uses ? { views: uses.map(use => `${use.view} · ${use.className}`) } : {}),
      designMissing: !design,
      changedSince: !!design && (input.savedAt?.(record.designId) ?? 0) > record.at,
    };
  });
  const usageRead = !!input.usage && keys.every(key => key in input.usage!);
  const used = rows.filter(row => row.views?.length);
  // A view that shows two components is one view (review d5fc6b7: counted twice before).
  const views = new Set(used.flatMap(row => row.views!));
  return {
    rows,
    caseTypes: [...new Set(rows.map(row => row.caseType))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b)),
    usageRead,
    usageIn: input.usageIn ?? '',
    usedComponents: used.length,
    uses: views.size,
    forServer: !!serverOrigin(input.server),
    elsewhere: Object.keys(split.other).length,
    unplaced: keys.filter(key => key in split.unknown && !input.usage?.[key]?.length),
  };
}

/** One line for the panel: how many rules, and where they are used when that was read. */
export function reportSummary(report: GuardrailReport): string {
  const count = report.rows.length;
  const rules = `${count} custom component rule${count === 1 ? '' : 's'}`;
  const from = report.forServer ? 'published from this browser to this Pega server' : 'published from this browser';
  const left = report.elsewhere ? ` ${report.elsewhere} more went to other servers and ${report.elsewhere === 1 ? 'is' : 'are'} not counted.` : '';
  const old = report.unplaced.length ? ` ${report.unplaced.length} of them ${report.unplaced.length === 1 ? 'was' : 'were'} published before the studio noted the server and may be on another one.` : '';
  if (!report.usageRead) return `${rules} ${from}.${old}${left} Check usage in Pega to see how many views use them.`;
  return `${rules} ${from}; ${report.usedComponents} used in ${report.uses} view${report.uses === 1 ? '' : 's'}. Pega raises a guardrail warning wherever one is used (Infinity '26).${old}${left}`;
}

/** The custom parts as kinds with counts, in the palette's words ("Heading (2), Signature"): a layout's rows and cards
 *  are part of the one component, so naming each would bury the parts that matter. */
export function partKinds(parts: readonly ReportPart[]): string {
  const counts = new Map<string, number>();
  for (const part of parts) counts.set(part.kind, (counts.get(part.kind) ?? 0) + 1);
  return [...counts].map(([kind, count]) => `${catalogue.find(item => item.kind === kind)?.label ?? kind}${count > 1 ? ` (${count})` : ''}`).join(', ');
}

/** The custom parts whose Pega way came with a newer Infinity, split by the version in use: built in now, or after an
 *  upgrade. Without a version, `now` is empty and `later` names the version each one needs. */
export function swapsByVersion(report: GuardrailReport, patch?: string): { now: Swap[]; later: Swap[] } {
  const swaps = new Map<string, Swap>();
  for (const row of report.rows) for (const part of row.custom) {
    if (!part.since || !part.way) continue;
    const swap = swaps.get(part.kind) ?? { kind: part.kind, since: part.since, way: part.way, components: [] };
    if (!swap.components.includes(row.key)) swap.components.push(row.key);
    swaps.set(part.kind, swap);
  }
  const all = [...swaps.values()].sort((a, b) => compareVersions(a.since, b.since) || a.kind.localeCompare(b.kind));
  const has = (swap: Swap) => !!patch && compareVersions(patch, swap.since) >= 0;
  return { now: all.filter(has), later: all.filter(swap => !has(swap)) };
}
export interface Swap { kind: string; since: string; way: string; components: string[] }

/** The report as Markdown, to download and share with the team that owns the application. `known`: exact values to hide wherever they appear (the connected Pega server's host). */
export function reportMarkdown(report: GuardrailReport, at: Date = new Date(), known: readonly string[] = [], patch?: string): string {
  const cell = (text: string) => mdText(text, known);
  const plain = cell;
  const lines = [
    '# Custom components: guardrail report',
    '',
    `Made by Formfetti on ${at.toISOString().slice(0, 10)} from this browser's publish records. ${reportSummary(report)} ${SHARE_NOTE}`,
    '',
    "From Infinity '26, Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security), and your team maintains each one through every Pega upgrade. For each custom part, \"Pega's way\" names Pega's own configuration that may do the same job: worth a look first; keep the part when you need what it adds.",
    '',
    'Pega\'s own guardrail score and compliance report stay in Pega (Dev Studio and App Studio); this report does not read them.',
  ];
  if (report.unplaced.length) lines.push('', `Not certain to be on this server (published before the studio noted the server, and not seen in a view here): ${report.unplaced.map(cell).join(', ')}. Publishing one again notes its server.`);
  const { now, later } = swapsByVersion(report, patch);
  if (now.length || later.length) {
    const line = (swap: Swap, from: boolean) => `- **${partKinds([{ name: '', kind: swap.kind, pegaWay: '' }])}**${from ? `, from Infinity ${versionText(swap.since)}` : ''}: ${swap.way}. In ${swap.components.map(cell).join(', ')}.`;
    lines.push('', "## Parts newer Pega versions have built in", '', patch
      ? `Compared with the version the connected Pega reports, Infinity ${cell(patch)}. An application on another version differs. A form template stays a custom component when one part in it is swapped.`
      : 'The version of your Pega is not known (connect to it first), so each line names the version it needs.');
    if (now.length) lines.push('', `### Built in on Infinity ${cell(patch!)}: worth a look`, '', ...now.map(swap => line(swap, false)));
    if (later.length) lines.push('', patch ? '### After an upgrade: keep the custom part until then' : '### By version', '', ...later.map(swap => line(swap, true)));
  }
  const swappable = report.rows.filter(row => row.swap);
  if (swappable.length) lines.push('', "## Fields Pega can draw itself", '',
    `These forms draw their fields themselves. Published again with Pega fields, Pega draws them and only the layout stays custom (the form is still one custom component). ${SWAP_AFTER} In Formfetti: Published to Pega → the component → Use Pega's own fields.`, '',
    ...swappable.map(row => `- **${cell(row.key)}**: ${row.swap} field${row.swap === 1 ? '' : 's'}${row.changedSince ? ' (as the design is today)' : ''}.`));
  for (const caseType of report.caseTypes) {
    lines.push('', `## ${caseType ? plain(caseType) : 'Not part of a case type in this browser'}`, '');
    lines.push('| Component | What | Published as | Ruleset | Used in | Custom parts (kind) | Pega\'s own parts |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const row of report.rows.filter(entry => entry.caseType === caseType)) {
      const used = row.views ? (row.views.length ? row.views.join('; ') : `No view${report.usageIn ? ` in ${report.usageIn}` : ''}`) : 'Not checked';
      const custom = `${row.designMissing ? 'Design not in this browser' : row.custom.length ? partKinds(row.custom) : 'None'}${row.changedSince ? ' (design changed since this publish: today\'s parts)' : ''}`;
      lines.push(`| ${cell(row.key)} | ${cell(row.design)} | ${cell(row.how)} | ${cell(row.ruleset || '—')} | ${cell(used)} | ${cell(custom)} | ${row.pega} |`);
    }
    const ways = report.rows.filter(entry => entry.caseType === caseType).flatMap(row => row.custom.filter(part => part.pegaWay).map(part => ({ row, part })));
    if (ways.length) {
      lines.push('', "### Pega's way for the custom parts", '');
      const seen = new Set<string>();
      for (const { row, part } of ways) {
        const id = `${part.kind}|${part.pegaWay}`;
        if (seen.has(id)) continue;
        seen.add(id);
        lines.push(`- **${partKinds([part]).replace(/ \(\d+\)$/, '')}** (for example ${plain(part.name)} in ${plain(row.key)}): ${part.pegaWay}.`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
