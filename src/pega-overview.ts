// "Explain the Pega application" (item 9, plan C5): a plain overview of the connected Pega application before you
// redesign it, read through Pega's Infinity Authoring tool (read-only calls), the way Pega's skill
// methodology-explain-application says: one `get-application` is "the single primary source" (with `list-casetypes` in
// parallel, AGENTS.md), and "never fetch flows/rules 'just in case'". A case type's step views, flows, fields and data
// pages are read only when the person opens that case type (`explainCaseType`).
import { parseResults, parseRuleRows, parseRuleText } from './pega-authoring.ts';
import type { AuthoringCall } from './pega-setup.ts';

export interface ViewSummary { name: string; label: string; template: string; studio: boolean }
/** What `explainCaseType` reads for one case type, on request. */
/** A property Constellation handles differently from traditional UI (backlog item 11): what Pega's docs say and do. */
export interface ReadinessNote { property: string; mode: string; note: string; source: string }
export interface CaseTypeDetail { views: ViewSummary[]; flows: number; fields: number; dataPages: number; problems: string[]; readiness?: ReadinessNote[] }

// Constellation readiness of a case type's own properties (backlog item 11, 2026-12-04). Only what Pega's documentation
// states; for sections, flow actions, activities and data transforms Pega has its own analyser (Constellation
// Modernization Assistant, about 60 findings), which the studio points to instead of copying.
const DATA_MODEL_FAQ = 'https://docs.pega.com/bundle/platform/page/platform/user-experience/data-model-c11n-faq.html';
export const MODERNIZATION_ASSISTANT = 'https://docs.pega.com/bundle/platform/page/platform/user-experience/application-modernization-assistant-component.html';
export function readinessOf(property: string, fields: Record<string, string>): ReadinessNote | undefined {
  const mode = fields.pyPropertyMode ?? '';
  if (mode === 'PageGroup') return { property, mode: 'Page Group', source: DATA_MODEL_FAQ,
    note: "Pega: page groups are not fully supported in Constellation; keep them for storage on the back end, and show the data in views as a Page List (field group or table)." };
  if (mode === 'StringList' || mode === 'StringGroup') return { property, mode: mode === 'StringList' ? 'Value List' : 'Value Group', source: DATA_MODEL_FAQ,
    note: 'Pega: string arrays are not yet supported in embedded fields in Constellation, and field-level auditing does not cover them; for anything a view shows, use a Page List of pages with a text property.' };
  if (mode === 'String' && fields.pyStreamName === 'pxPercentage') return { property, mode: 'Percentage', source: 'https://docs.pega.com/bundle/platform/page/platform/user-experience/configuring-percentage-fields-tsk.html',
    note: 'Pega: Constellation stores 25 for 25 % (traditional UI stored 0.25). Data saved by a traditional screen reads 100 times too small unless the application rule\'s "Save constellation percentage fields as decimal" is on.' };
  return undefined;
}
export interface CaseTypeSummary { name: string; label: string; className: string; prefix: string; canCreate: boolean | null; detail?: CaseTypeDetail }
export interface AppSummary {
  name: string; label: string; description: string; version: string;
  /** Applications it is built on (DependsOn), e.g. "Constellation 01.01". */
  builtOn: string[];
  /** Counts of the skill's pyCandidateCaseTypes / pyCandidateDataObjects / pyCandidatePersonas, when Pega's answer has
   *  them (the 0.2.2 tool's get-application did not on 26.1.1, 2026-11-28). */
  candidates: { caseTypes?: number; dataObjects?: number; personas?: number };
  caseTypes: CaseTypeSummary[];
  /** list-casetypes failed: the overview still shows get-application's case types. */
  problems: string[];
}

/** Top-level `Key: value` of get-application. */
const field = (text: string, key: string) => (new RegExp(`^${key}: (.*)$`, 'm').exec(text)?.[1] ?? '').replace(/^"(.*)"$/, '$1');
/** The rows of a TOON table with a given name (`CaseTypes[4]{...}:`). */
function table(text: string, name: string): Record<string, string>[] {
  const renamed = text.replace(new RegExp(`^${name}\\[`, 'm'), 'results[');
  return parseResults(renamed);
}
/** The length of a TOON list anywhere in the answer (`  pyCandidatePersonas[3]…`), or undefined. */
const countOf = (text: string, name: string) => { const match = new RegExp(`^\\s*${name}\\[(\\d+)\\]`, 'm').exec(text); return match ? Number(match[1]) : undefined; };
/** totalResultCount of a list-rules answer (falls back to the rows shown). Pega's total is only right when the page
 * is large enough (pageSize 1 reported 10 for 26 properties on 26.1), so callers ask for 100 rows. */
export const totalOf = (text: string) => Number(/^totalResultCount: (\d+)/m.exec(text)?.[1] ?? parseRuleRows(text).length);
/** Studio-published templates are named Organisation_Library_Name (src/studio.ts templateKey). */
export const isStudioTemplate = (template: string) => /^[A-Z][A-Za-z0-9]*_[A-Z][A-Za-z0-9]*_[A-Z][A-Za-z0-9]*$/.test(template);
/** Views that are Pega's own page shells and summaries, not step forms. */
const SHELL_VIEWS = /^(py|pz|px)/;

/** list-casetypes' answer ("- Recipe Capture (id=MyOrg-…-RecipeCapture, canCreate=yes)", seen on 26.1.1). */
export function parseCaseTypeList(text: string): { label: string; id: string; canCreate: boolean }[] {
  return [...text.matchAll(/^- (.+?) \(id=([^,)\s]+), canCreate=(yes|no)\)\s*$/gm)].map(match => ({ label: match[1].trim(), id: match[2], canCreate: match[3] === 'yes' }));
}

export async function explainApplication(call: AuthoringCall): Promise<AppSummary> {
  const [app, list] = await Promise.all([call('get-application', {}), call('list-casetypes', {}).then(text => ({ text, error: '' }), (error: unknown) => ({ text: '', error: error instanceof Error ? error.message.slice(0, 300) : String(error) }))]);
  const name = field(app, 'AppName');
  const listed = parseCaseTypeList(list.text);
  const byId = new Map(listed.map(item => [item.id, item]));
  const caseTypes: CaseTypeSummary[] = table(app, 'CaseTypes').map(row => ({ name: row.name, label: byId.get(row.implementationClass)?.label ?? row.name, className: row.implementationClass, prefix: row.prefix, canCreate: byId.get(row.implementationClass)?.canCreate ?? null }));
  // Case types the person can start that the application rule does not list itself (built-on applications).
  for (const item of listed) if (!caseTypes.some(known => known.className === item.id)) caseTypes.push({ name: item.id.split('-').pop() ?? item.id, label: item.label, className: item.id, prefix: '', canCreate: item.canCreate });
  return {
    name, version: field(app, 'AppVersion'), label: field(app, 'Label') || name, description: field(app, 'Description'),
    builtOn: table(app, 'DependsOn').map(row => `${row.name} ${row.version}`.trim()),
    candidates: { caseTypes: countOf(app, 'pyCandidateCaseTypes'), dataObjects: countOf(app, 'pyCandidateDataObjects'), personas: countOf(app, 'pyCandidatePersonas') },
    caseTypes, problems: list.error ? [`Could not list the case types you can start: ${list.error}`] : [],
  };
}

/** One case type in depth, when the person asks for it: step views (and which use a studio form), flows, fields, data pages. */
export async function explainCaseType(call: AuthoringCall, className: string): Promise<CaseTypeDetail> {
  const detail: CaseTypeDetail = { views: [], flows: 0, fields: 0, dataPages: 0, problems: [] };
  try {
    const views = parseRuleRows(await call('list-rules', { ruleType: 'Rule-UI-View', className, pageSize: 100 })).filter(view => !SHELL_VIEWS.test(view.ruleName));
    for (const view of views.slice(0, 40)) {
      const { fields } = parseRuleText(await call('get-rule', { key: view.insKey, detail: 'full' }));
      const template = fields.pyTemplateName ?? '';
      detail.views.push({ name: view.ruleName, label: view.label, template, studio: isStudioTemplate(template) });
    }
    const [flows, fields, dataPages] = await Promise.all(['Rule-Obj-Flow', 'Rule-Obj-Property', 'Rule-Declare-Pages'].map(ruleType => call('list-rules', { ruleType, className, pageSize: 100 })));
    detail.flows = totalOf(flows); detail.fields = totalOf(fields); detail.dataPages = totalOf(dataPages);
    // Readiness: each of the case type's own properties, read once (at most 100, Pega's page size).
    const readiness: ReadinessNote[] = [];
    for (const row of parseRuleRows(fields).slice(0, 100)) {
      try {
        const note = readinessOf(row.ruleName, parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' })).fields);
        if (note) readiness.push(note);
      } catch (error) { detail.problems.push(`Could not read ${row.ruleName}: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`); }
    }
    detail.readiness = readiness;
  } catch (error) { detail.problems.push(error instanceof Error ? error.message.slice(0, 300) : String(error)); }
  return detail;
}

/** The overview as short sentences (also for copying into a ticket or chat). */
export function describeApplication(app: AppSummary): string[] {
  const counts = [['case types', app.candidates.caseTypes], ['data objects', app.candidates.dataObjects], ['personas', app.candidates.personas]].filter(([, count]) => count !== undefined).map(([label, count]) => `${count} ${label}`);
  const lines = [
    `${app.label}${app.version ? ` ${app.version}` : ''}: ${app.description || 'no description'}${app.builtOn.length ? ` Built on ${app.builtOn.join(', ')}.` : ''}${counts.length ? ` Candidates: ${counts.join(', ')}.` : ''}`,
    `${app.caseTypes.length} case type${app.caseTypes.length === 1 ? '' : 's'}: ${app.caseTypes.map(item => item.label).join(', ')}.`,
  ];
  for (const item of app.caseTypes) {
    const head = `${item.label} (${[item.className, item.prefix].filter(Boolean).join(', ')}${item.canCreate === false ? ', not started directly' : ''})`;
    const detail = item.detail;
    if (!detail) { lines.push(`${head}.`); continue; }
    const studio = detail.views.filter(view => view.studio);
    lines.push(`${head}: ${detail.views.length} step view${detail.views.length === 1 ? '' : 's'}, ${studio.length ? `${studio.length} using studio forms (${studio.map(view => `${view.label} → ${view.template}`).join(', ')})` : 'none using studio forms yet'}; ${detail.flows} flows, ${detail.fields} fields, ${detail.dataPages} data pages.${detail.problems.length ? ` Could not read everything: ${detail.problems[0]}` : ''}`);
    if (detail.readiness) lines.push(detail.readiness.length ? `Constellation readiness: ${detail.readiness.map(item => `.${item.property} (${item.mode}): ${item.note}`).join(' ')}` : 'Constellation readiness: no Page Group, Value List, Value Group or Percentage properties of its own.');
  }
  return [...lines, ...app.problems];
}
