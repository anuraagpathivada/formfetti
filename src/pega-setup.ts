// "Set up in Pega": after publishing a form, the studio can also make the Pega changes a developer would otherwise make
// by hand in App Studio, through Pega's Infinity Authoring tool (src/authoring-server.ts), always in a branch:
//  1. use the published form on the step's view (the view's template and settings, as App Studio writes them);
//  2. the design's shown/required/read-only rules as Pega conditions on the view's own fields;
//  2b. properties the design only reads (rules, {.Property} text, data page parameters) as hidden fields in the view,
//     so they are in the step's data (audit P12, probe 7);
//  0. the properties the design binds that Pega does not have yet (created on the case type, in the named branch);
//  3. a validate rule with the design's field checks, attached to the step's flow action, so Pega's server refuses bad
//     values however they arrive.
// Optional (off by default): Pega's auto-save on the case type, Pega's own widgets in the case page's Utilities, and
// existing Insights suggested for the design's charts and KPIs (read only; the studio never creates Insights).
// Every change goes into the branch the person names: a rule that lives in the base ruleset or another branch (App
// Studio's own, e.g. BP-1) is copied there by Pega's update-rule (P-6). The person's branch preference is restored after.
import { branchOfRuleSet, embeddedFormPages, formPageOf, propertyFieldEntry, fieldDisplayUpdate, csvRow, dataPageTest, designDataPages, designProperties, ownComponentProperties, designValidations, operatorGatedFields, inHierarchy, parseResults, parseRuleRows, parseRuleText, readBack, reviewFindings, ruleName, writeWarnings, propertyExampleOf, ruleIdentity, reportDefinitionContent, dataPageContent, whenRuleContent, whenRuleTest, whenTestRows, mergeContentPatches, renewCompanions, templateViewUpdate, validateRule, viewConditionUpdate, pegaFieldRegions, viewFieldEntries, withFieldRules, asListDisplay, COLUMNS_DROPPED, duplicateFieldsUpdate, fieldPropertyOf, parseViewMeta, withLayoutVisibility, layoutVisibilityProblem, placedProperties, embeddedFieldEntry, groupEntry, pegaGroupRegions, viewPropertySet, hiddenFieldsUpdate, helperTextNote, sectionGroupsUpdate, screenSplitPlan, screenViewContent, screenFlowActionContent, screenFlowUpdate, submitFieldsTransform, setTargetsOf, SUBMIT_FIELD_PATH, announceActivity, announcedPagesOf, DATA_PAGE_NAME } from './pega-authoring.ts';
import type { DataPagePlan, RuleRow, ViewFieldEntry, WhenTestRow } from './pega-authoring.ts';
import { checkRegistration, propertyNames, publishedProperties } from './pega-registration.ts';
import { authoringBody, rememberApplication } from './authoring-app.ts';
import type { RuleCondition } from './rules.ts';
import { hidesTyping } from './field-types.ts';
import { templateDraws } from './pega-requirements.ts';
import { displayAsFieldKinds, displayAsFieldNodes, displayAsPrint, pegaFieldKinds } from './pega-fields.ts';
import { displayAsKey } from './pega-dx.ts';
import { checkDesign } from './guidelines.ts';
import { fieldKinds, flatten, isContainer, isPegaEditableTable, isPegaFieldGroup, isPegaMap, propertyName } from './studio.ts';
import { choiceSourceOf, pegaControlKinds } from './widgets.ts';
import { opensInOf, slotNameOf } from './studio.ts';
import { PEGA_BULK_WAY, parameterReferences } from './data-source.ts';
import { logActivity, tracked } from './activity-log.ts';
import { placeholdersIn } from './pega-catalog.ts';
import { casePlaceholders, isRecordLayout, recordScopes } from './record-source.ts';
import { designFormRefreshes, refreshSettingsOf, refreshSettingsUpdate } from './behaviour.ts';
import { conditionClauses, pegaRulesOf, readsOperatorIn, whenRuleName } from './rules.ts';
import { baseOfRuleSet, branchesOf, otherBranchProblem, toonField } from './authoring-rules.ts';
import type { Design, StudioNode } from './studio.ts';
import { decodeToon } from './toon.ts';
import { designFamily, familiesFit, familyWords, pegaFamily } from './value-type.ts';
import { guardHold, guardedCall, updateProblem } from './redesign-guard.ts';
import { isStepRedesign } from './flow.ts';
import type { GuardRun, GuardStore } from './redesign-guard.ts';

/** Calls one of Pega's authoring tools; resolves with its text, rejects with Pega's message. */
export type AuthoringCall = (name: string, args: Record<string, unknown>) => Promise<string>;

/** What an authoring call is about, for the activity log: the rule key, or its type and name, or the query. */
export function authoringSubject(args: Record<string, unknown>): string {
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const key = text(args.key) || text(args.ruleKey) || text(args.pzInsKey);
  if (key) return key.replace(/\s+#\S+.*$/, '');
  return [text(args.ruleType) || text(args.type), text(args.name) || text(args.ruleName) || text(args.query) || text(args.skillName) || text(args.dataPage)].filter(Boolean).join(' ');
}
/** The activity-log status of one authoring answer, from what the tools return in structure, never from words in the
 *  text (review A10): a write is a warning when Pega listed `warnings` / `validationWarnings` (the same entries
 *  checkedWrite reports); a PegaUnit run when a test failed or its counts cannot be read (pegaUnitSummary). A refused
 *  call rejects and is logged as an error by `tracked`. Reads are only a problem when they fail. The write's final
 *  outcome (read back, rule review) is logged by checkedWrite from checkOutcome. */
export function authoringLogStatus(name: string, text: string): 'ok' | 'warning' {
  if (/^(create-rule|update-rule|copy-rule)$/.test(name)) return writeWarnings(text).length ? 'warning' : 'ok';
  if (name === 'run-pegaunits') { const { failed } = pegaUnitSummary(text); return Number.isFinite(failed) && failed === 0 ? 'ok' : 'warning'; }
  return 'ok';
}
/** An AuthoringCall that also writes each call and Pega's answer to the activity log (src/activity-log.ts). */
/** Pega's authoring tool answers a call made before its OAuth sign-in finished with a status block that carries the
 *  sign-in link (live 26.1.1, 2026-12-23: "status: auth-pending … authorize-url: https://…"). Never data. */
export function authoringSignInPending(text: string): boolean {
  return /^status:\s*auth-(pending|required)\b/m.test(text) || /^reason:\s*(authentication-pending|callback-timeout)\b/m.test(text);
}
export const SIGN_IN_PENDING = 'Pega’s authoring tool is waiting for you to sign in to Pega. Finish the sign-in in the tab it opened, then try again.';

export function loggedAuthoring(raw: AuthoringCall): AuthoringCall {
  // A sign-in that has not finished is an error in plain words: its text (with the sign-in link and the server) never
  // reaches a run's lines, a preview or the activity log.
  const call: AuthoringCall = async (name, args) => {
    const text = await raw(name, args);
    if (authoringSignInPending(text)) throw new Error(SIGN_IN_PENDING);
    return text;
  };
  return (name, args) => {
    const subject = authoringSubject(args);
    // Writes and runs show Pega's answer; a read shows only its size (its answer is rule content).
    const acts = /^(create-rule|update-rule|copy-rule|perform-action|run-pegaunits|run-data-page|trigger-optional-process|create-case)$/.test(name);
    return tracked('setup', `${name}${subject ? ` ${subject}` : ''}`, () => call(name, args), text => ({
      status: authoringLogStatus(name, text),
      detail: acts ? text.slice(0, 1500) : `${text.length.toLocaleString()} characters back`,
    }));
  };
}

export interface SetupOptions {
  /** Set by setupInPega itself: fields the exported app hides or locks by the signed-in person (operatorGatedFields). */
  operatorGated?: ReadonlySet<string>;
  design: Design;
  /** The case type class, e.g. MyOrg-App-Work-Claim. */
  className: string;
  /** The step's view (rule name), e.g. UploadRecipePhotos. */
  viewName: string;
  /** The step's flow action; defaults to the view name (Pega names them alike). */
  flowActionName?: string;
  /** The design opens in a modal (Design.opensIn): flowActionName is a case-wide action of the case type (e.g.
   *  pyUpdateCaseDetails, Edit details), not a step. Set up checks it is one, and a view it cannot find is left for a
   *  developer (todo) instead of stopping the run. Set up never creates flow actions. */
  caseAction?: boolean;
  /** Branch for new rules. */
  branch: string;
  /** Use the published template on the view: its key and config.json. */
  template?: { componentKey: string; properties: { name: string; format?: string; defaultValue?: unknown }[]; /** Where it was published: another copy Pega would use instead is refused. */ ruleset?: string; rulesetVersion?: string; /** Settings of the Field components published beside it (Display as), by node id. */ beside?: Record<string, unknown> };
  conditions: boolean;
  /** Republish: the template's settings (labels, Required, choices…) back to the design's values instead of keeping the
   *  view's current ones (which App Studio may have changed). Off by default. */
  resetSettings?: boolean;
  validation: boolean;
  /** Check that the design's properties exist in Pega. Missing ones go on the developer checklist: the studio never
   * creates properties (product direction, 2026-11-23). */
  properties?: boolean;
  /** Check that the list data pages the design binds exist. Missing ones go on the developer checklist: the studio never
   * creates data pages or report definitions. */
  dataPages?: boolean;
  /** Add a PegaUnit test per bound data page that exists (it must return rows) and run the branch's tests. Pega keeps
   * tests in the application's test ruleset, so this needs its name (an application without one gets no tests). */
  tests?: boolean;
  /** Pega's own step banner (Infinity 26.1): the name of a Dynamic Text rule that the step's view shows as its
   * instructions. Pega's authoring tool cannot create Dynamic Text rules, so the developer creates it (the checklist says
   * how) and Set up points the view at it. Empty: only the checklist. */
  banner?: string;
  testRuleSet?: string;
  /** Turn on Pega's form auto-save for the whole case type (pyEnableFormAutoSave on its pyDefault case type rule, 26.1). */
  autoSave?: boolean;
  /** Add the design's attachments / related cases as Pega's own widgets in the case page's Utilities (pyDetails and
   * pyUtilities, as App Studio writes them); other case widgets go on the checklist. */
  caseWidgets?: boolean;
  /** '26.1: declare the values form refresh sets in properties the view does not show as editable, so the step submits
   * them (a declaration data transform on the flow action's "Properties to submit"). */
  submitFields?: boolean;
  /** The design's sections ("Make it a Pega group" layouts, e.g. from the check's "Group into sections") as Pega's own
   *  Groups around the step's own fields, on Pega's own form (only without a template: a template places its own). */
  sections?: boolean;
  /** The design's screens ("Starts a new screen" sections, e.g. from the check's "Split into steps") as Pega's multi-step
   *  form: a view and flow action per screen after the first, added to the step's screen flow after the step. */
  screens?: boolean;
  /** "Announce list changes" (Product extension 2): after the step is submitted, the app tells open screens that these
   *  data pages changed (Pega's pxC11NPublishDatapageUpdate in a post-processing activity the studio creates), so lists
   *  in other people's screens read them again. Empty or missing = off. */
  announce?: string[];
  /** Behaviour switch "When this field changes, refresh the form": add the design's form refreshes (field -> existing data
   *  transform) to the step's flow action (pxFARefreshSettingsOfView; src/behaviour.ts). */
  formRefresh?: boolean;
  /** Suggest the case type's existing Insights for the design's charts and KPIs (read only). */
  insights?: boolean;
  /** Preview: read Pega and report what would change ("planned"), writing nothing. */
  dryRun?: boolean;
  /** Applying after a preview: the areas the person ticked. New rules (properties, report definitions, data pages, When
   *  rules) are created only when ticked here; without a preview they are listed, never created (plan E1). */
  only?: ReadonlySet<string>;
  /** The ticked changes in words: recorded as the branch's task list before the first write (D_pxUpdateBranchContext). */
  tasks?: string[];
  /** A redesigned screen (Design.origin) goes to Pega only inside a guarded Redesign run (src/redesign-guard.ts):
   *  'preview' reads only; a run snapshots its views first and every call goes through its allowlist. */
  guard?: 'preview' | { run: GuardRun; store: GuardStore };
  /** The design's id: a design some flow step uses as its redesign is guarded even without its origin mark (rule 1). */
  designId?: string;
}
/** Reads only: a guarded design's preview (any write refused before it reaches Pega). */
const READ_ONLY = new Set(['get-application', 'get-rule', 'list-rules', 'search', 'get-skill']);
const readOnly = (call: AuthoringCall): AuthoringCall => (name, args) => {
  if (READ_ONLY.has(name) || (name === 'run-data-page' && ['D_pxBranchContext', 'D_pxRuleReview'].includes(String(args.dataPage)))) return call(name, args);
  return Promise.reject(new Error(`Refused in a redesign preview: ${name}${name === 'run-data-page' ? ` ${String(args.dataPage)}` : ''}.`));
};
/** done/skipped/failed: what happened; planned: what a preview would change; todo: for a developer (checklist).
 * area: which tick in the preview applies it. */
export interface SetupStep { label: string; status: 'done' | 'skipped' | 'failed' | 'planned' | 'todo'; detail: string; area?: SetupArea;
  /** Planned changes this one needs first (property-first: unticking a property unticks what needs it). */
  needs?: string[] }
/** The tick a planned change belongs to: the step's view, server checks, tests, case page, or one new rule. */
export type SetupArea = 'view' | 'sections' | 'screens' | 'validation' | 'tests' | 'casepage' | 'submitfields' | 'formrefresh' | 'announce' | `property:${string}` | `report:${string}` | `datapage:${string}` | `when:${string}` | `test:${string}`;
/** Areas of new rules (created only when ticked in a preview). */
export const NEW_RULE_AREA = /^(property|report|datapage|when|test):/;

/** What a developer creates in Pega by hand (the studio never creates properties, data pages or report definitions). */
export function developerChecklist(className: string, properties: { property: string; label: string; content: Record<string, unknown> }[], dataPages: DataPagePlan[]): string {
  const lines: string[] = [];
  if (properties.length) {
    lines.push(`Fields to add to ${className} (App Studio → Data model → Add field):`);
    for (const item of properties) {
      const content = item.content as { pyStringType?: string; pyStreamName?: string; pyPromptTableList?: { pyStandardValue: string }[] };
      const type = content.pyPromptTableList?.length ? `Picklist (${content.pyPromptTableList.map(choice => choice.pyStandardValue).join(', ')})` : content.pyStreamName === 'pxTextArea' ? 'Paragraph' : content.pyStringType === 'TrueFalse' ? 'Boolean' : content.pyStringType ?? 'Text';
      lines.push(`- ${item.label} (.${item.property}): ${type}`);
    }
  }
  if (dataPages.length) {
    if (lines.length) lines.push('');
    lines.push('Data pages to add (Dev Studio → Data model → list data page with a report definition source):');
    for (const plan of dataPages) lines.push(`- ${plan.dataPage}: list of ${className}${plan.columns.length ? `, columns ${plan.columns.map((column: { property: string }) => column.property).join(', ')}` : ''}${plan.usedBy.length ? ` (used by ${plan.usedBy.join(', ')})` : ''}`);
  }
  return lines.join('\n');
}

/**
 * Fields whose design has More information (ⓘ) text. Pega keeps that text on the property ("Additional info", a
 * Dynamic Text rule; Data Model → field → Advanced), not in the view, so Pega's own fields show it only once it is set
 * there; the authoring tool cannot create Dynamic Text. Read-only views show it only when the When rule
 * pyEnableAdditionalInfoIconForDetailsView is true (off by default; Pega's feature map, live 26.1.1). Constellation
 * 101 t/14197 (Pega staff). A checklist for the developer, never a change in Pega.
 */
export function additionalInfoChecklist(design: Design, className: string): string {
  const found: string[] = [];
  const walk = (node: StudioNode) => {
    if (fieldKinds.has(node.kind) && node.property && node.info?.trim()) found.push(`.${propertyName(node)}: "${node.info.trim().slice(0, 80)}"`);
    for (const child of node.children) walk(child);
  };
  walk(design.root);
  if (!found.length) return '';
  const type = className.split('-').pop();
  return [`More information (ⓘ) text in the design: ${found.join('; ')}.`,
    `Pega shows it from the property: App Studio → Case types → ${type} → Data model → the field → Advanced → Additional info → pick or create a Dynamic Text rule with that text → Save.`,
    'To show it in read-only views too, specialize the When rule pyEnableAdditionalInfoIconForDetailsView in your application to return true (off by default).'].join('\n');
}

/**
 * Fields that can be hidden or read-only when the person submits (a visibility or read-only condition, or inside a
 * part that can be hidden). Before Infinity '26 Pega does not submit their values, so a value set earlier or by the
 * design is not saved by that step; '26 adds "Properties to submit" on the flow action (forums.pega.com, "Preserving
 * read-only, hidden and background values", 2026). A note for the developer, never a change in Pega.
 */
export function unsubmittedFieldsNote(design: Design): string {
  const found: string[] = [];
  const walk = (node: StudioNode, hiddenAbove: boolean) => {
    const hides = hiddenAbove || !!node.rules?.visible?.when.length;
    if (fieldKinds.has(node.kind) && node.property && (hides || !!node.rules?.readOnly?.when.length)) found.push(`.${propertyName(node)}`);
    for (const child of node.children) walk(child, hides);
  };
  walk(design.root, false);
  if (!found.length) return '';
  // '26.1 "Properties to submit (Data Transform)" (Constellation 101 t/14306, Pega staff): only for values that form
  // refresh or pyRefreshData sets in a property the view does not show or shows read-only; a declaration data transform
  // (one Set step per property, empty source, no logic); never a property the form shows as editable (it is submitted
  // already, and declaring it too conflicts) — so a field that is read-only only sometimes is not one to declare.
  return `${found.join(', ')} can be hidden or read-only when the step is submitted. Pega submits only what the form shows as editable, so a value set in a hidden or read-only field is not saved by that step (before Infinity '26: set it in the flow action's post-processing, a data transform). On '26.1, when form refresh (or pyRefreshData) sets such a value: Flow action → Layout → Form refresh conditions → "Properties to submit (Data Transform)" → a data transform with one Set step per property, the property as Target and "" as Source, nothing else (a field inside a page list: index 1). Do not declare a field the form shows as editable, including one that is read-only only sometimes.`;
}

/**
 * Properties the design reads without having a field for them: in a "shown when" / "required when" / "read-only when",
 * in `{.Property}` text, or as a data page parameter ("@P .X"). Pega leaves a property out of the step's data unless the
 * view has a field for it (probe 7, live 26.1 2026-11-27), so these read as empty in Pega; Set up adds them to the view
 * as hidden fields (user decision 1, 2026-11-27). Each with the reasons, in plain words. The design's own fields are left
 * out (the template or Pega draws them; a missing one is reported where it is placed).
 */
/** The case's own facts every runtime reads from the case info, never from the view (StudioData CASE_INFO_FIELDS). */
const CASE_INFO_NAMES = new Set(['pzInsKey', 'pyID', 'pyStatusWork', 'pyLabel', 'pxObjClass', 'pxUrgencyWork', 'pxCreateDateTime', 'pxUpdateDateTime']);
export function designReadProperties(design: Design): { property: string; reasons: string[] }[] {
  const nodes = flatten(design.root);
  const own = new Set(nodes.filter(node => fieldKinds.has(node.kind) || pegaControlKinds.has(node.kind)).map(node => propertyName(node).toLowerCase()).filter(Boolean));
  const out = new Map<string, { property: string; reasons: string[] }>();
  const add = (raw: string, reason: string) => {
    const property = raw.trim().replace(/^\./, '');
    if (!/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(property) || own.has(property.toLowerCase())) return;
    const entry = out.get(property.toLowerCase()) ?? { property, reasons: [] };
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
    out.set(property.toLowerCase(), entry);
  };
  const KEYS = { visible: 'shown when', required: 'required when', readOnly: 'read-only when', warn: 'warn when' } as const;
  // Inside a record layout "{.X}" reads the record, not the case (src/record-source.ts): only "{@P .X}" is the case's;
  // "@R .X" parameters read the record too (parameterReferences reads "@P" only).
  const scoped = recordScopes(design.root);
  for (const node of nodes) {
    const name = (node.text || node.name || node.kind).replace(/\{\.[^}]*\}/g, '').trim().slice(0, 40) || node.kind;
    for (const key of Object.keys(KEYS) as (keyof typeof KEYS)[]) for (const clause of conditionClauses(node.rules?.[key])) if (clause.property) add(clause.property, `read by "${KEYS[key]}" on ${name}`);
    const text = `${node.text ?? ''}\n${node.detail ?? ''}`;
    for (const path of [...(scoped.has(node.id) ? [] : placeholdersIn(text)), ...casePlaceholders(text)]) add(path, `in the text of ${name}`);
    if (node.source?.dataPage) for (const path of parameterReferences(node.source.parameters)) add(path, `a parameter of ${node.source.dataPage} on ${name}`);
    if (isRecordLayout(node) && node.record?.dataPage) for (const path of parameterReferences(node.record.parameters)) add(path, `a parameter of ${node.record.dataPage} on ${name}`);
    const choices = node.options?.dataPageParameters;
    const choicePage = typeof node.options?.dataPageName === 'string' ? node.options.dataPageName.trim() : '';
    if (choicePage && typeof choices === 'string') for (const path of parameterReferences(choices)) add(path, `a parameter of ${choicePage} on ${name}`);
  }
  return [...out.values()];
}

/**
 * Choice fields whose choices come from a data page (Options → Choices from a data page). Drawn by the template, they
 * load it themselves; Pega's own dropdown or radio buttons (Publishing mode "Pega fields") take their choices from the
 * property instead, which the studio never changes. A checklist line, never a change in Pega.
 */
export function choiceSourceNote(design: Design): string {
  const found = flatten(design.root).flatMap(node => { const source = choiceSourceOf(node); return source ? [{ node, source }] : []; });
  if (!found.length) return '';
  return [
    'Choices from a data page:',
    ...found.map(({ node, source }) => `- ${node.text || node.name} (.${propertyName(node)}): ${source.dataPage}, value ${source.keyProperty}, label ${source.labelProperty}.`),
    'Drawn by the template (Publishing mode "Fields drawn by the template", or a toggle group): nothing to do, the field loads the data page. As Pega\'s own field (mode "Pega fields"): Pega takes the choices from the property, so in App Studio open Data model → the field → Edit, set the picklist source to the data page above with the same value and label fields, and save.',
  ].join('\n');
}

/**
 * Field group lists bound to a page list: Pega's own field group in the region the template leaves for it. Pega shows a
 * page list as a field group through a list view of its own (a SimpleTable view with multiRecordDisplayAs "fieldGroup",
 * referenced from the step's view: Pega's view skill, field-group-table-view and embedded-data-pagelist-field). App
 * Studio creates that view when the list is added; Set up creates no views (it only changes existing rules), so the
 * developer adds it. A checklist, never a change in Pega.
 */
export function fieldGroupChecklist(design: Design, viewName: string): string {
  const groups = flatten(design.root).filter(isPegaFieldGroup);
  if (!groups.length) return '';
  return [
    `Pega's own repeating view (a page list shown as a stacked group of fields per record; Pega's docs "Configuring embedded data fields" list Table, Repeating View and Read-only field), in the step ${viewName}:`,
    ...groups.map((node, index) => `${index + 1}. App Studio → the step → Configure User Action → region "${node.text || node.name} (.${node.property})" → Add → Fields → ${node.property} (the page list) → its gear → Display as: Repeating view (Record label source: a property that names each record, e.g. its title) → pick the fields each group shows → Submit → Save.`),
    'Pega then shows the list there instead of the design (the template draws the design until the region has content). The page list must exist on the case type (the studio does not create properties).',
  ].join('\n');
}

/**
 * Tables bound to a page list of the case: Pega's own editable table in the region the template leaves for it (App
 * Studio 26.1: the page list added to the region, then its name opens Mode Editable / Display as Table — the defaults,
 * seen live 2026-11-26; Pega then sends the added, changed and removed rows
 * as page instructions on Submit). Like field groups, App Studio creates the list's view; a checklist, never a change.
 */
export function editableTableChecklist(design: Design, viewName: string): string {
  const tables = flatten(design.root).filter(isPegaEditableTable);
  if (!tables.length) return '';
  return [
    `Pega's own editable table (a page list people add rows to, change and remove), in the step ${viewName}:`,
    ...tables.map((node, index) => `${index + 1}. App Studio → the step → Configure User Action → region "${node.text || node.name} (.${node.property})" → Add → Fields → ${node.property} (the page list) → Add → click its name (not the gear) → Mode: Editable, Display as: Table (the defaults), Add/edit records in: Modal or Table rows → Columns: pick the row fields → Submit → Save.`),
    'Pega then shows the list there instead of the design (the template draws the design until the region has content). The page list must exist on the case type, with the properties of its rows.',
  ].join('\n');
}

/**
 * Data tables with row selection or a bulk action: Pega's own bulk actions come first (an optional action with bulk
 * processing on a list view; not a view setting, so Set up cannot configure it). The studio's own bulk action stays the
 * custom option. A checklist, never a change in Pega.
 */
export function bulkActionChecklist(design: Design): string {
  const tables = flatten(design.root).filter(node => node.kind === 'datatable' && node.source?.dataPage && (node.source.bulk || node.source.select || node.options.selectable === true));
  if (!tables.length) return '';
  return [
    `Tables with selected rows: ${tables.map(node => `${node.text || node.name} (${node.source!.dataPage}${node.source!.bulk ? `; studio bulk action: ${node.source!.bulk.kind === 'stage' ? `move to stage ${node.source!.bulk.id}` : `case action ${node.source!.bulk.id}`}, custom` : ''})`).join(', ')}.`,
    PEGA_BULK_WAY,
    'When Pega\'s way fits, remove the bulk action from the table in the studio and republish (fewer custom parts). Keep the studio\'s when people must act on cases in different stages, or need the per-case result list.',
  ].join('\n');
}

/** The record layouts of a design (src/record-source.ts) with a data page: what Set up checks in Pega. */
export function designRecordPages(design: Design): { node: StudioNode; dataPage: string; mode: 'single' | 'repeat'; parameters: string[] }[] {
  return flatten(design.root).filter(node => isRecordLayout(node) && !!node.record?.dataPage).map(node => {
    let parameters: string[] = [];
    try { parameters = Object.keys(JSON.parse(node.record!.parameters || '{}')); } catch { parameters = []; }
    return { node, dataPage: node.record!.dataPage, mode: node.record!.mode, parameters };
  });
}
/**
 * A record data page as Set up found it (get-rule of its Rule-Declare-Pages): its structure ("page" or "list") and
 * declared parameter names, from Pega's authoring skill rules-rule-declare-pages (pyStructure; pyParameters entries
 * pyParametersParamName). What does not fit the layout, in plain words ('' when it fits or nothing was read).
 */
export function recordPageProblem(plan: { dataPage: string; mode: 'single' | 'repeat'; parameters: string[] }, ruleText: string, structure: string): string {
  const problems: string[] = [];
  const shape = structure.trim().toLowerCase();
  if (shape === 'page' && plan.mode === 'repeat') problems.push(`${plan.dataPage} is a page data page, but the layout repeats per row (a list data page)`);
  if (shape === 'list' && plan.mode === 'single') problems.push(`${plan.dataPage} is a list data page, but the layout shows one record (a page data page, e.g. looked up by its key)`);
  const declared = [...ruleText.matchAll(/pyParametersParamName:\s*"?([A-Za-z_]\w*)/g)].map(match => match[1]);
  const unknown = plan.parameters.filter(name => declared.length && !declared.some(own => own.toLowerCase() === name.toLowerCase()));
  if (unknown.length) problems.push(`it takes ${declared.join(', ')}, not ${unknown.join(', ')}`);
  return problems.join('; ');
}
/**
 * Record layouts: Pega has no layout sourced by a data page, so the template draws them (custom). Pega's own way, per
 * layout, for the developer (Set up creates no properties or views): one record = a Page
 * property referring to the data page with its fields placed read-only; one per row = the rows copied into a case
 * PageList shown as a field group or table; a list per record = a property on the data class and a tab on its pyDetails.
 */
export function recordChecklist(design: Design): string {
  const plans = designRecordPages(design);
  if (!plans.length) return '';
  const scoped = recordScopes(design.root);
  const lines = plans.map(({ node, dataPage, mode, parameters }) => {
    const nested = flatten(node).filter(child => child.id !== node.id && child.source?.dataPage && scoped.get(child.id)?.id === node.id).map(child => child.source!.dataPage);
    const own = mode === 'single'
      ? `- ${node.name}: a Page property referring to ${dataPage}${parameters.length ? ` (parameters ${parameters.join(', ')} mapped to case properties)` : ''}, its fields placed read-only in the view (the property refers to the data page: Pega's "refer to a data page" property, retrieval automatic).`
      : `- ${node.name}: copy the rows of ${dataPage} into a case list (a PageList property sourced by the data page) and show it as a field group or table in the view.`;
    return nested.length ? `${own}\n  Lists per record (${[...new Set(nested)].join(', ')}): a property on the data class and a tab on its own page (pyDetails).` : own;
  });
  return ["Record layouts are drawn by the template (custom): Pega has no layout sourced by a data page. Pega's own way, if you prefer it:", ...lines].join('\n');
}

/** Auto-save is a case type setting, which Pega's authoring tool cannot change (Rule-Obj-CaseType is not in its supported
 *  rule types, $SK/AGENTS.md:167-209): a line for the developer. `read`: whether the case type rule could be read. */
export function autoSaveChecklist(className: string, read: boolean): string {
  return `Pega's form auto-save is ${read ? 'off' : 'not confirmed as on'} for ${className.split('-').pop()}. Pega's authoring tool cannot change case types, so turn it on yourself if you want it: App Studio → Case types → ${className.split('-').pop()} → Settings → General → "Autosave assignment forms" (Constellation, Pega 26.1), then Save in your branch. It applies to every step of every form of this case type, not only this design; Pega saves the form only on steps whose assignment offers a save action. Pega saves a few seconds after the last change (5 s: .pyAutoSaveDurationInMS in Pega's data transform pyC11nFeatureMap; a copy in your ruleset changes it, and must then be checked at each Pega update). The studio's drawn fields take part like Pega's own: they raise Pega's field change, which starts the timer.`;
}

/** Pega's banner types (Dynamic Text "Message type", 26.1). */
export type BannerType = 'Caution' | 'Information' | 'Good';
/** The design's step message for Pega's banner: its first Alert (title, text and the banner type its tone suggests). */
export function designBanner(design: Design): { title: string; text: string; type: BannerType } | null {
  const alert = flatten(design.root).find(item => item.kind === 'alert');
  if (!alert) return null;
  const type: BannerType = alert.tone === 'red' || alert.tone === 'amber' ? 'Caution' : alert.tone === 'green' ? 'Good' : 'Information';
  return { title: alert.text.trim(), text: alert.detail.trim(), type };
}

/**
 * The view changes that show a Dynamic Text rule as the step's instructions, as App Studio writes them for "Override
 * case step instructions" → "Source from Library" (read back live on 26.1.1, 2026-11-26): pyInstructions* on the rule,
 * `instructions: "@PARAGRAPH Name"` in its metadata and the rule under $paragraphs in its context.
 */
export function bannerViewUpdate(view: { pxViewMetadata: string; pxContextMetadata?: string }, ruleName: string): Record<string, string> {
  const parse = (text: string | undefined) => { try { return JSON.parse(text ?? '') as Record<string, unknown>; } catch { return {}; } };
  const meta = parse(view.pxViewMetadata) as { config?: Record<string, unknown> };
  const context = parse(view.pxContextMetadata) as { $paragraphs?: { name: string }[] };
  const paragraphs = (context.$paragraphs ?? []).filter(entry => entry.name !== ruleName);
  return {
    pyInstructions: ruleName, pyInstructionsOption: 'overridden', pyInstructionsType: 'paragraph',
    pxViewMetadata: JSON.stringify({ ...meta, config: { ...(meta.config ?? {}), instructions: `@PARAGRAPH ${ruleName}` } }),
    pxContextMetadata: JSON.stringify({ ...context, $paragraphs: [...paragraphs, { name: ruleName }] }),
  };
}

/** What the developer does by hand for the banner (Pega's authoring tool cannot create or change Dynamic Text rules). */
export interface BannerState { ruleName?: string; exists?: boolean; linked?: boolean; isBanner?: boolean; messageType?: string }
export function bannerChecklist(banner: { title: string; text: string; type: BannerType }, viewName: string, state: BannerState = {}): string {
  const name = state.ruleName || `${viewName}Banner`;
  const words = [banner.title, banner.text].filter(Boolean).join(': ');
  const lines: string[] = [];
  if (!state.linked) lines.push(state.exists
    ? `1. ${name} exists: Set up in Pega with this option points the step at it (or in App Studio: Instructions "Override case step instructions" → "Source from Library" → ${name}).`
    : `1. App Studio → the step → Configure User Action → Instructions: "Override case step instructions" → Instruction text: "Source from Library" → Create new: name ${name}, text "${words}". Submit, Save.`);
  if (!state.isBanner) lines.push(`${lines.length + 1}. Open ${name} (search for it) → Check out → tick "Display as message banner" → Message type: ${banner.type} → Save → Check in.`);
  if (!lines.length) {
    const type = state.messageType || banner.type;
    return `The step shows ${name} as Pega's ${type} banner.${type !== banner.type ? ` The design's Alert suggests ${banner.type}: change it on ${name} if you want that.` : ''}`;
  }
  return `Pega's own banner for the step (Infinity 26.1), instead of the template drawing the Alert:\n${lines.join('\n')}\nThen remove the Alert from the design and republish, so the message is not shown twice. On 25.1 keep the Alert.\nThe banner can let people dismiss it: right for guidance, wrong for a compliance notice. For a message that depends on the case (for example a validation result), a decisioning Dynamic Text can show a different message and banner type per result.`;
}

// ── Pega's own widgets on the case page (Work Portal = "Power User Portal" channel) ──
// Read live on 26.1.1 (2026-11-26, DIYRecipe): App Studio keeps them in two views of the case class, pyDetails (template
// CaseView, region "Utilities") and pyUtilities (template OneColumnPage, region "A"), each in pxViewMetadata (JSON) and
// in the content list pyContent. A view without its own pyContent (pyDisplayMode clone) is never written.

/** One of Pega's case-page utilities (Attachments and Related cases as App Studio adds them, read live 2026-11-26). */
export interface CaseWidget { type: string; label: string; icon?: string; config?: Record<string, unknown> }
/** Studio parts that are Pega's own utilities. The studio has no followers part (the case summary's Follow button is
 * not one); Pega's Followers widget is { type: 'Followers', label: 'Followers', icon: 'user-star' }.
 * Case hierarchy (not on mobile, Pega's "Widgets in Constellation"): its type, label
 * and icon were read live from Pega's own Constellation portal bundle 26.1.1 (2026-12-21): the Utilities widget icon map
 * has CaseHierarchy: "folder-nested", its label key widget_case_hierarchy reads "Case hierarchy", and the component
 * registered as "CaseHierarchy" takes only the case ID (it loads Pega's data page D_pxGetCaseHierarchy itself). How App
 * Studio stores it was read back live on 26.1.1 (2026-12-21, DIYRecipe Recipe Capture pyDetails in BP-1, App Studio →
 * UX → Full Page View → Utilities → Add → Case hierarchy → Save, then removed again): one node
 * { type: "CaseHierarchy", config: { heading: "Case hierarchy", iconName: "folder-nested", showSearch: "auto",
 * showStatus: true } } at the end of the Utilities region and "CaseHierarchy" added to pxDependencies' components;
 * nothing else changed. Set up writes exactly that config there (no "@L" label, unlike Attachments). A view with a content
 * list (pyUtilities) gets { label: "@L Case hierarchy", iconName } instead: Pega rebuilds that view's metadata from its
 * content list on save, and that is what it rebuilt when Set up wrote the entry live (2026-12-21). Proven live the same
 * day: Set up's own write drawn in the Work Portal (RC-34005: Case hierarchy (1), RC-34005 Resolved-Rejected). */
export const caseUtilityOf: Readonly<Record<string, CaseWidget>> = {
  attachments: { type: 'FileUtility', label: 'Attachments', icon: 'paper-clip' },
  relatedcases: { type: 'RelatedCases', label: 'Related cases' },
  casehierarchy: { type: 'CaseHierarchy', label: 'Case hierarchy', icon: 'folder-nested', config: { heading: 'Case hierarchy', iconName: 'folder-nested', showSearch: 'auto', showStatus: true } },
};
/** Case widgets that are not utilities: what the developer does by hand (Set up never writes case page tabs). */
const caseWidgetSteps: Readonly<Record<string, string>> = {
  pulse: "Pulse: Pega shows it on the case page itself (its Pulse tab, pyCasePulseOnly): case type → UX → Full Page View → Tabs. Set up does not write tabs.",
  stakeholders: 'Stakeholders: Pega keeps them as the case type\'s participants (case type → Settings → Participants); the case page shows them where your Full Page View places them.',
  timeline: "Timeline: if it shows the case's history, Pega's own History is on the case page (Full Page View → Tabs → History).",
};

/** The design's parts that are Pega's own case widgets: utilities Set up can add, and the rest as checklist lines. */
export function designCaseWidgets(design: Design): { widgets: CaseWidget[]; others: string[] } {
  const kinds = new Set(flatten(design.root).map(item => item.kind as string));
  const widgets = Object.entries(caseUtilityOf).filter(([kind]) => kinds.has(kind)).map(([, widget]) => widget);
  const others = Object.entries(caseWidgetSteps).filter(([kind]) => kinds.has(kind)).map(([, line]) => line);
  return { widgets, others };
}

/** The top-level entries of a get-rule answer's pyContent (null when the rule has none): each entry's pyName and how
 * many entries its own pyContent holds. Reads both of the tool's list forms (`- key: value` items and tables). */
export function contentListOf(text: string): { name: string; count: number }[] | null {
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^pyContent\[\d+\]/.test(line));
  if (start < 0) return null;
  const table = /^pyContent\[\d+\]\{([^}]*)\}:/.exec(lines[start]);
  const entries: { name: string; count: number }[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    if (table) {
      if (line.startsWith('   ')) break;
      const cells = csvRow(line.slice(2));
      entries.push({ name: cells[table[1].split(',').indexOf('pyName')] ?? '', count: 0 });
      continue;
    }
    const item = /^ {2}- (?:pyName: (.*))?/.exec(line);
    if (item) { entries.push({ name: (item[1] ?? '').trim(), count: 0 }); continue; }
    const entry = entries.at(-1);
    if (!entry) continue;
    const name = /^ {4}pyName: (.+)$/.exec(line);
    if (name) entry.name = name[1].trim();
    const nested = /^ {4}pyContent\[(\d+)\]/.exec(line);
    if (nested) entry.count = Number(nested[1]);
  }
  return entries.map(entry => ({ ...entry, name: entry.name.replace(/^"|"$/g, '') }));
}

/** A case type's case-wide actions (Case Designer: "Case wide actions"): its rule's pyCaseWideLocalActions list, each
 *  entry's flow action (pyActionName) and label (pyActionLabel). Reads both of the tool's list forms (`- key: value`
 *  items and tables). The field names are those a live get-rule of a case type rule answered on 26.1.1 (reported
 *  2026-12-07, not yet re-read by this code: the live test of "Find case actions" confirms them); no Pega document
 *  describes them. Unknown shapes give an empty list, and Set up then says it could not find the action. */
export function caseWideActionsOf(text: string): { name: string; label: string }[] {
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^pyCaseWideLocalActions\[\d+\]/.test(line));
  if (start < 0) return [];
  const table = /^pyCaseWideLocalActions\[\d+\]\{([^}]*)\}:/.exec(lines[start]);
  const columns = table ? table[1].split(',') : [];
  const unquote = (value: string) => { const trimmed = value.trim(); try { return trimmed.startsWith('"') ? String(JSON.parse(trimmed)) : trimmed; } catch { return trimmed; } };
  const entries: { name: string; label: string }[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    if (table) {
      if (line.startsWith('   ')) break;
      const cells = csvRow(line.slice(2));
      entries.push({ name: unquote(cells[columns.indexOf('pyActionName')] ?? ''), label: unquote(cells[columns.indexOf('pyActionLabel')] ?? '') });
      continue;
    }
    const item = /^ {2}- (?:(\w+): (.*))?$/.exec(line);
    if (item) { entries.push({ name: '', label: '' }); }
    const field = item ? (item[1] ? [item[1], item[2]] : null) : (/^ {4}(\w+): (.*)$/.exec(line)?.slice(1, 3) ?? null);
    const entry = entries.at(-1);
    if (!entry || !field) continue;
    if (field[0] === 'pyActionName') entry.name = unquote(field[1]);
    if (field[0] === 'pyActionLabel') entry.label = unquote(field[1]);
  }
  const seen = new Set<string>();
  return entries.filter(entry => entry.name && !seen.has(entry.name.toLowerCase()) && seen.add(entry.name.toLowerCase())).map(entry => ({ name: entry.name, label: entry.label || entry.name }));
}

/** The case-wide actions of a case type, read from its own case type rule (pyDefault, the rule the auto-save check
 *  reads too). Read only: get-rule never writes. Empty when the class has no case type rule of its own. */
export async function caseWideActions(call: AuthoringCall, className: string): Promise<{ name: string; label: string }[]> {
  const row = await findRule(call, 'Rule-Obj-CaseType', className, 'pyDefault');
  return row ? caseWideActionsOf(await call('get-rule', { key: row.insKey, detail: 'full' })) : [];
}

/** Where a design opens decides what Set up places it on: a step's view, or the view of a case-wide action. */
export function setupTargetOf(design: Design, choices: { viewName: string; flowActionName: string }): { kind: 'step' | 'caseAction'; viewName: string; flowActionName?: string; problem: string } {
  const view = choices.viewName.trim();
  const action = choices.flowActionName.trim();
  if (opensInOf(design) === 'modal') {
    const viewName = view || action;
    return { kind: 'caseAction', viewName, flowActionName: action || undefined,
      problem: !/^[A-Za-z]\w*$/.test(action) ? 'Enter the case action, for example pyUpdateCaseDetails (Edit details).' : !/^[A-Za-z]\w*$/.test(viewName) ? 'Enter the case action’s view.' : '' };
  }
  return { kind: 'step', viewName: view, flowActionName: action || undefined, problem: !/^[A-Za-z]\w*$/.test(view) ? 'Enter the step’s view, for example UploadRecipePhotos.' : '' };
}

/** Case action (Design.opensIn 'modal'): the flow action must be one of the case type's case-wide actions. Read only. */
async function checkCaseAction(run: SetupRun): Promise<void> {
  const { call, options, report } = run;
  if (!options.caseAction || !options.flowActionName) return;
  const label = `Case action ${options.flowActionName}`;
  try {
    const actions = await caseWideActions(call, options.className);
    const found = actions.find(action => action.name.toLowerCase() === options.flowActionName!.toLowerCase());
    if (found) report({ label, status: 'skipped', detail: `${found.label} is a case-wide action of ${options.className}; Pega opens it in a modal. The template goes on its view ${options.viewName}.` });
    else report({ label, status: 'todo', detail: `${options.flowActionName} is not among the case-wide actions of ${options.className}${actions.length ? ` (${actions.map(action => `${action.label} = ${action.name}`).join(', ')})` : ''}. The studio does not create flow actions: pick one of these, or add the action to the case type's case-wide actions in App Studio and run Set up again.` });
  } catch (error) {
    report({ label, status: 'todo', detail: `Could not read the case-wide actions of ${options.className}: ${error instanceof Error ? error.message : String(error)}. Check in App Studio that ${options.flowActionName} is one of them.` });
  }
}

interface MetaNode { type?: string; name?: string; config?: Record<string, unknown>; children?: MetaNode[] }
/**
 * Adds Pega's utilities to a case view's region (pyDetails: "Utilities", pyUtilities: "A") as App Studio writes them:
 * a node in the region in pxViewMetadata, an entry at the end of the region's content list, the widget types in the
 * dependencies. Only missing widgets are added; existing ones keep their place. The content list is patched by position
 * (send with listUpdateMode "patch": {} = unchanged), so nothing is written when the two lists are out of step.
 * pxContextMetadata goes along unchanged (Pega's skill: the three surfaces are written together).
 */
export function caseUtilitiesUpdate(view: { pxViewMetadata: string; pxContextMetadata?: string; pxDependencies?: string; content: { name: string; count: number }[] | null; className: string }, widgets: CaseWidget[], region = 'Utilities'): { update: Record<string, unknown> | null; added: string[]; present: string[]; reason: string } {
  const none = (reason: string, present: string[] = []) => ({ update: null, added: [], present, reason });
  let meta: MetaNode;
  try { meta = JSON.parse(view.pxViewMetadata) as MetaNode; } catch { return none('its metadata could not be read'); }
  const find = (node: MetaNode): MetaNode | undefined => node.type === 'Region' && node.name === region ? node : (node.children ?? []).map(find).find(Boolean);
  const target = find(meta);
  // A Constellation case page (pyDetails, pyDisplayMode clone) keeps only its metadata, no content list: Pega draws the
  // page from pxViewMetadata (seen live on 26.1.1, 2026-12-05: the case page served exactly the edited Utilities), so
  // the metadata alone is written. A view with a content list (pyUtilities) gets both, kept in step.
  const index = view.content ? view.content.findIndex(entry => entry.name === region) : -1;
  if (!target || (view.content && index < 0)) return none(`it has no region ${region}`);
  const children = target.children ?? [];
  if (view.content && children.length !== view.content[index].count) return none(`its region ${region} lists ${children.length} widget${children.length === 1 ? '' : 's'} in its metadata and ${view.content[index].count} in its content list`);
  const has = new Set(children.map(child => (child.type ?? '').toLowerCase()));
  const present = widgets.filter(widget => has.has(widget.type.toLowerCase())).map(widget => widget.label);
  const missing = widgets.filter(widget => !has.has(widget.type.toLowerCase()));
  if (!missing.length) return { update: null, added: [], present, reason: '' };
  target.children = [...children, ...missing.map(widget => ({ type: widget.type, config: widget.config && !view.content ? { ...widget.config } : { label: `@L ${widget.label}`, ...(widget.icon ? { iconName: widget.icon } : {}) } }))];
  const entries = missing.map(widget => ({ pxObjClass: 'Pega-UI-Content-Widget', pyComponentName: widget.type, pyDisplayLabel: widget.type, pyLabel: widget.label, ...(widget.icon ? { pxIcon: widget.icon } : {}), pyPromptClass: view.className }));
  const pyContent = view.content ? view.content.slice(0, index + 1).map((_, at) => at === index ? { pyContent: [...Array.from({ length: children.length }, () => ({})), ...entries] } : {}) : null;
  let dependencies: { components?: string[] } = {};
  try { dependencies = JSON.parse(view.pxDependencies || '{}') as typeof dependencies; } catch { /* rebuilt below */ }
  const components = [...new Set([...(dependencies.components ?? []), ...missing.map(widget => widget.type)])];
  return {
    update: { pxViewMetadata: JSON.stringify(meta), ...(pyContent ? { pyContent } : {}), pxDependencies: JSON.stringify({ ...dependencies, components }), ...(view.pxContextMetadata ? { pxContextMetadata: view.pxContextMetadata } : {}) },
    added: missing.map(widget => widget.label), present, reason: '',
  };
}

/** App Studio's own steps for the case page's utilities. */
export const caseUtilitiesSteps = (className: string, widgets: CaseWidget[]) =>
  `App Studio → Case types → ${className.split('-').pop()} → UX → Full Page View → Channel "Power User Portal" → Utilities → Add → ${widgets.map(widget => widget.label).join(', ')} → Save.`;

// ── Existing Insights for the design's charts and KPIs (read only: the studio never creates Insights) ──

/** Why a redesign cannot be set up because of fields inside Pega's embedded forms that use a setting only the published
 *  form can draw ("Hide what is typed", voice input, scan): Pega draws an embedded form whole. '' when there is none. */
export function embeddedDrawn(design: Design, forms: Set<string>): string {
  const fields = flatten(design.root).filter(node => pegaFieldKinds.has(node.kind) && templateDraws(node) && !!formPageOf(propertyName(node), forms));
  if (!fields.length) return '';
  const names = fields.map(node => `“${node.text || node.name}”`).join(', '), one = fields.length === 1;
  return `${names} ${one ? 'is' : 'are'} inside a form Pega draws itself, so ${fields.every(hidesTyping) ? '“Hide what is typed”' : 'the option set on ' + (one ? 'it' : 'them')} cannot work there. Turn it off under Options, then preview again.`;
}

/** The design's charts and KPI cards, with the title Insights are matched on. */
export function designInsightParts(design: Design): { kind: string; title: string }[] {
  return flatten(design.root).filter(item => item.kind === 'chart' || item.kind === 'stat')
    .map(item => ({ kind: item.kind, title: (item.kind === 'stat' ? item.detail || item.text : item.text || item.detail).trim() }));
}

const STOP = new Set(['the', 'and', 'for', 'per', 'with', 'from', 'into', 'by', 'of', 'all', 'analysis', 'distribution', 'score']);
const words = (text: string) => new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2 && !STOP.has(word)).map(word => word.length > 3 ? word.replace(/(ies)$/, 'y').replace(/s$/, '') : word));
/** The Insight whose label shares the most words with the title (null when none shares any). */
export function matchInsight(title: string, insights: { label: string }[]): { label: string; shared: string[] } | null {
  const wanted = words(title);
  let best: { label: string; shared: string[] } | null = null;
  for (const insight of insights) {
    const shared = [...words(insight.label)].filter(word => wanted.has(word));
    if (shared.length && (!best || shared.length > best.shared.length)) best = { label: insight.label, shared };
  }
  return best;
}

/** What the developer does in App Studio: per chart/KPI the closest existing Insight, or how to create one. */
export function insightChecklist(className: string, parts: { kind: string; title: string }[], insights: { label: string }[], ownClass: boolean): string {
  const lines: string[] = [insights.length
    ? `Insights in Pega${ownClass ? ` for ${className}` : ' (none for this case type, so all of the application\'s)'}: ${insights.map(item => item.label).join(', ')}.`
    : 'Pega has no Insights in this application yet.'];
  for (const part of parts) {
    const name = `${part.kind === 'stat' ? 'KPI' : 'Chart'} "${part.title || 'untitled'}"`;
    const match = matchInsight(part.title, insights);
    lines.push(match
      ? `- ${name}: closest Insight "${match.label}" (shared words: ${match.shared.join(', ')}). Place it: App Studio → Pages → a landing page → Add → Insights → "${match.label}" → Save.`
      : `- ${name}: no Insight fits. Create one: App Studio → Explore Data → ${className.split('-').pop()} → pick the columns, group and chart → Save as Insight; then place it on a landing page (Add → Insights).`);
  }
  lines.push("Pega shows Insights on landing pages. The studio never creates Insights; once Pega's Insight replaces a part, you can remove that part from the design.");
  // Constellation 101 t/12223 (Pega staff): an Insight on a data page that does not allow querying shows "This data
  // source supports a limited set of features"; to show the signed-in user's own rows, filter on the landing page.
  lines.push('An Insight needs a data source Pega can query ("Allow querying" on its data page); otherwise Pega offers only a limited set of features. To show only the signed-in user\'s rows, add a filter to the Insight on the landing page rather than a data page parameter.');
  return lines.join('\n');
}

const runDataPage = (call: AuthoringCall, dataPage: string, payload: Record<string, string>) => call('run-data-page', { dataPage, dataPageType: 'page', payload: JSON.stringify(payload) });

/** Passed and failed counts from run-pegaunits (its summary block: `passed: 2`, `failed: 0`); NaN when missing. */
export function pegaUnitSummary(text: string): { passed: number; failed: number } {
  const count = (name: string) => Number(new RegExp(`^\\s*${name}: (\\d+)\\s*$`, 'm').exec(text)?.[1] ?? NaN);
  return { passed: count('passed'), failed: count('failed') };
}

/** Branch preference and branches in the application, from get-application. */
/** Puts the person's branch preference back as it was (a guarded redesign run's put-back, also after a crash): only
 *  when it differs now. */
export async function putBackBranchPreference(call: AuthoringCall, before: { on: boolean; branch: string }): Promise<boolean> {
  const now = preferenceOf(await call('get-application', {}));
  if (now.on === before.on && (!before.on || now.branch.toLowerCase() === before.branch.toLowerCase())) return false;
  await runDataPage(call, 'D_pxSetBranchDevelopmentPreferences', before.on ? { BranchDevelopment: 'true', Branch: before.branch } : { BranchDevelopment: 'false' });
  return true;
}
export function preferenceOf(appText: string): { on: boolean; branch: string; branches: string[] } {
  const on = /pyBranchDevToggle: true/.test(appText);
  const branch = /pyBranch: ([^\s"]+)/.exec(appText)?.[1] ?? '';
  return { on, branch, branches: branchesOf(appText) };
}

/** Does this ruleset already have a version in Pega? (search over Rule-RuleSet-Version; rows read "Name 01-01-01"). */
export async function rulesetExists(call: AuthoringCall, name: string): Promise<boolean> {
  const rows = parseResults(await call('search', { searchText: name, ruleType: 'Rule-RuleSet-Version', pageSize: '50' }));
  return rows.some(row => (row.item ?? '').toLowerCase().startsWith(`${name.toLowerCase()} `));
}

/** Does this exact ruleset version exist (e.g. CustomConstellation 01-01-01)? */
export async function rulesetVersionExists(call: AuthoringCall, name: string, version: string): Promise<boolean> {
  const rows = parseResults(await call('search', { searchText: name, ruleType: 'Rule-RuleSet-Version', pageSize: '50' }));
  return rows.some(row => (row.item ?? '').trim().toLowerCase() === `${name} ${version}`.toLowerCase());
}

/** A DX API v2 request with the person's own Pega sign-in (PegaClient.requestRaw). */
export type DxRequest = (path: string, init?: { method?: string; body?: string }) => Promise<{ status: number; data: unknown }>;

/** Rule keys Pega's rule search (D_pxAIAssistantRuleSearch, the data view Pega's authoring tool searches with) finds. */
export async function searchRuleKeys(dx: DxRequest, text: string): Promise<{ status: number; keys: string[]; problem: string }> {
  const response = await dx('data_views/D_pxAIAssistantRuleSearch', { method: 'POST', body: JSON.stringify({ dataViewParameters: { searchText: text, targetSource: 'Rules', matchType: 'contains', pageSize: '200' } }) });
  const data = (response.data ?? {}) as { data?: { pzInsKey?: string }[]; errorDetails?: { localizedValue?: string }[] };
  return { status: response.status, keys: (data.data ?? []).map(row => row.pzInsKey ?? ''), problem: (data.errorDetails ?? []).map(item => item.localizedValue).filter(Boolean).join('; ') };
}

/**
 * Publish only into a ruleset version that already exists (user's rule, 2026-11-18: the studio never creates rulesets;
 * Pega's docs do not say whether publishing to a missing version creates it). '' = confirmed, else why not.
 * Checked through Pega's rule search with the person's own sign-in, so it works online and locally alike
 * (verified on 26.1: `RULE-RULESET-VERSION CUSTOMCONSTELLATION 01-01-01`).
 */
export async function publishTargetProblem(dx: DxRequest, name: string, version: string): Promise<string> {
  const what = `${name} ${version}`;
  try {
    const found = await searchRuleKeys(dx, name);
    if (found.status !== 200) return `Could not confirm that ruleset ${what} exists, so nothing was published (Pega answered ${found.status}${found.problem ? `: ${found.problem}` : ''}). The operator you connect with needs to be allowed to search rules.`;
    return found.keys.some(key => key.toUpperCase() === `RULE-RULESET-VERSION ${name} ${version}`.toUpperCase()) ? ''
      : `Ruleset ${what} does not exist in Pega. The studio never creates rulesets: pick a ruleset version your application already has.`;
  } catch (error) {
    return `Could not confirm that ruleset ${what} exists, so nothing was published: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** The application's own ruleset (get-application's `RuleSet:` line). */
export const appRuleSetOf = (appText: string) => /^RuleSet: (\S+)/m.exec(appText)?.[1] ?? '';

/**
 * A property as Pega's view skill checks it: `list-rules(ruleType="Rule-Obj-Property", className, ruleName)`; "If the
 * result set is empty the property does not exist" (property-first-view-authoring.md:47-55). An empty answer for the
 * case class is then diagnosed for an inherited property (":66-69": wrong class, inherited property) with the same
 * exact name through the application stack, kept only for a class the case type inherits from.
 */
export async function propertyRow(call: AuthoringCall, className: string, name: string): Promise<RuleRow | undefined> {
  const exact = (rows: RuleRow[]) => rows.filter(row => row.ruleName.toLowerCase() === name.toLowerCase());
  const own = exact(parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Property', className, ruleName: name, pageSize: 100 })));
  if (own.length) return own.find(row => /_Branch_/i.test(row.ruleSet)) ?? own[0];
  const inherited = exact(parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Property', ruleName: name, ownership: 'stack', pageSize: 100 })))
    .filter(row => row.className && inHierarchy(row.className, className));
  // The closest class first (the longest class name in the case type's line).
  return inherited.sort((a, b) => b.className.length - a.className.length)[0];
}

/** A data page by its exact name through the application stack (list-rules with ruleName, not a text search whose
 *  first rows may miss it); a data page may come from a built-on application. */
export async function dataPageRow(call: AuthoringCall, name: string): Promise<RuleRow | undefined> {
  return parseRuleRows(await call('list-rules', { ruleType: 'Rule-Declare-Pages', ruleName: name, ownership: 'stack', pageSize: 100 })).find(row => row.ruleName.toLowerCase() === name.toLowerCase());
}

/** A property payload's type in words ("Text", "Picklist (Low, High)", "Paragraph"…). */
export function propertyKindOf(content: Record<string, unknown>): string {
  const item = content as { pyStringType?: string; pyStreamName?: string; pyPromptTableList?: { pyStandardValue: string }[] };
  return item.pyPromptTableList?.length ? `Picklist (${item.pyPromptTableList.map(choice => choice.pyStandardValue).join(', ')})` : item.pyStreamName === 'pxTextArea' ? 'Paragraph' : item.pyStreamName === 'pxRichTextEditor' ? 'Rich text' : item.pyStringType === 'TrueFalse' ? 'Boolean' : item.pyStringType ?? 'Text';
}

/** The When rules a design names ("@W Name" on a part's shown / required / read-only), once each, with the design's own
 *  condition for that aspect when it has one (what a new When rule is built from) and the part that uses it. */
export function designWhenRules(design: Design): { name: string; key: 'visible' | 'required' | 'readOnly' | 'warn'; condition?: import('./rules.ts').RuleCondition; node: string }[] {
  const out = new Map<string, { name: string; key: 'visible' | 'required' | 'readOnly' | 'warn'; condition?: import('./rules.ts').RuleCondition; node: string }>();
  for (const node of flatten(design.root)) for (const key of ['visible', 'required', 'readOnly', 'warn'] as const) {
    const name = whenRuleName(node.rules?.pega?.[key]);
    if (!name) continue;
    const condition = conditionClauses(node.rules?.[key]).some(clause => clause.property) ? node.rules![key] : undefined;
    const entry = out.get(name.toLowerCase());
    if (!entry) out.set(name.toLowerCase(), { name, key, condition, node: `${(node.text || node.name || node.kind).replace(/\{\.[^}]*\}/g, '').trim().slice(0, 40)}${node.property ? ` (.${propertyName(node)})` : ''}` });
    else if (!entry.condition && condition) entry.condition = condition;
  }
  return [...out.values()];
}

/** A When rule by its exact name on the case class, else through the stack on a class the case type inherits from. */
export async function whenRuleRow(call: AuthoringCall, className: string, name: string): Promise<RuleRow | undefined> {
  const exact = (rows: RuleRow[]) => rows.filter(row => row.ruleName.toLowerCase() === name.toLowerCase());
  const own = exact(parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-When', className, ruleName: name, pageSize: 100 })));
  if (own.length) return own[0];
  return exact(parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-When', ruleName: name, ownership: 'stack', pageSize: 100 }))).find(row => row.className && inHierarchy(row.className, className));
}

/** One write Pega accepted during a Set up run: a new rule (its type, class and name) or a change to an existing one
 *  (its key, without the time stamp). */
export interface RunWrite { kind: 'created' | 'changed'; rule: string }
export function runWrite(tool: 'create-rule' | 'update-rule', args: Record<string, unknown>): RunWrite {
  if (tool === 'update-rule') return { kind: 'changed', rule: authoringSubject(args) || 'a rule (its key was not given)' };
  let content: Record<string, unknown> = {};
  try { const parsed: unknown = JSON.parse(String(args.content ?? '{}')); if (parsed && typeof parsed === 'object') content = parsed as Record<string, unknown>; } catch { content = {}; }
  const ruleType = String(args.ruleType ?? '');
  return { kind: 'created', rule: [ruleType, String(content.pyClassName ?? ''), ruleIdentity(ruleType, content)].filter(Boolean).join(' ') || 'a new rule' };
}
/** Review A5: Pega's authoring tool cannot delete rules (changed ones can be put back: src/setup-undo.ts). When a run stops part-way, this lists
 *  what it created and changed in the branch and how to take it out again in Pega, by hand. */
export function cleanupChecklist(writes: RunWrite[], branch: string, why: string): string {
  const list = (kind: RunWrite['kind']) => [...new Set(writes.filter(write => write.kind === kind).map(write => write.rule))];
  const created = list('created'), changed = list('changed');
  return [
    `Set up stopped part-way (${why.replace(/\s+/g, ' ').trim().slice(0, 300)}), and the changes it already made stay in branch ${branch}. Put back returns the changed rules to how they were; Pega's authoring tool cannot delete rules, so created ones are removed by hand.`,
    created.length ? `Created in this run:\n${created.map(rule => `- ${rule}`).join('\n')}` : '',
    changed.length ? `Changed in this run:\n${changed.map(rule => `- ${rule}`).join('\n')}` : '',
    'To finish or clean up:',
    '1. Fix what stopped it, then preview Set up again: the preview reads Pega again and lists only what is still missing.',
    `2. Or, to take the changes out: open branch ${branch} in Dev Studio (App Studio → Branches → ${branch} → its rules).${created.length ? ' Delete each rule created in this run (open it → Delete).' : ''}${changed.length ? ' For each changed rule, delete its copy in this branch when this run made it (the rule it was copied from applies again), else restore its earlier version from the rule\'s history.' : ''}`,
    '3. Nothing is in your application until the branch is merged: check the branch before merging it.',
  ].filter(Boolean).join('\n');
}

/** What Pega said about one write and how it reads back afterwards. */
export interface WriteCheck { key: string; problems: string[]; warnings: string[]; review: string[]; /** The read-back text (get-rule full). */ text: string;
  /** Top-level values that read back differing only in case, spacing or number form: a warning, not proven a change. */
  formatting?: string[];
  /** Sent values Pega recomputes on save (PEGA_COMPUTED), not compared: named in the note so "as sent" is not over-claimed. */
  computed?: string[] }

/**
 * One rule write, Pega's way: the write (create-rule / update-rule), every warning it returned (the tools' descriptions:
 * "Explicitly report every returned warning and validationWarnings entry"), the rule found again by `list-rules`
 * (methodology-rule-authoring SKILL.md:161: "obtain the pzInsKey via list-rules"; an update into a branch makes the
 * branch copy, so the key is looked up again), read back with `get-rule(detail="full")` and compared with what was sent
 * (SKILL.md:66,112,173), then Pega's rule review `D_pxRuleReview` (read only; findings shown, nothing changed: $SK/AGENTS.md:13).
 */
export async function checkedWrite(call: AuthoringCall, tool: 'create-rule' | 'update-rule', args: Record<string, unknown>, target: { ruleType: string; className: string; name: string; sent: Record<string, unknown>; branch: string; key?: string }): Promise<WriteCheck> {
  const warnings = writeWarnings(await call(tool, args));
  const rows = parseRuleRows(await call('list-rules', { ruleType: target.ruleType, className: target.className, ruleName: target.name, pageSize: 100 }))
    .filter(row => row.ruleName.toLowerCase() === target.name.toLowerCase());
  const key = (rows.find(row => branchOfRuleSet(row.ruleSet).toLowerCase() === target.branch.toLowerCase()) ?? rows[0])?.insKey || target.key || '';
  if (!key) return loggedCheck(tool, target.name, { key: '', problems: [`${target.name} was not found again with list-rules after the write, so it could not be read back`], warnings, review: [], text: '' });
  const text = await call('get-rule', { key, detail: 'full' });
  const { problems, formatting, computed } = readBack(target.sent, text, target.branch);
  let review: string[] = [];
  try {
    const found = reviewFindings(await call('run-data-page', { dataPage: 'D_pxRuleReview', dataPageType: 'page', payload: JSON.stringify({ ruleInsKey: key }) }));
    review = [...found.warnings, ...(found.guidelines ? [`guidelines: ${found.guidelines}`] : [])];
  } catch (error) { review = [`${REVIEW_NOT_RUN} (${error instanceof Error ? error.message : String(error)})`]; }
  return loggedCheck(tool, target.name, { key, problems, warnings, review, text, ...(formatting.length ? { formatting } : {}), ...(computed.length ? { computed } : {}) });
}
/** The write's outcome in the activity log, from the same check the Set up row shows (review A10). */
function loggedCheck(tool: string, name: string, check: WriteCheck): WriteCheck {
  const outcome = checkOutcome(check);
  logActivity({ area: 'setup', status: outcome.status === 'failed' ? 'error' : outcome.status === 'done' ? 'ok' : 'warning', title: `checked ${tool} ${(check.key && authoringSubject({ key: check.key })) || name}`, detail: outcome.note });
  return check;
}

/** The start of the review entry when D_pxRuleReview itself failed (the write was then not reviewed at all). */
export const REVIEW_NOT_RUN = "Pega's rule review could not run";

/** A write's check as a step status and plain words: a top-level read-back difference fails the row; a write warning
 *  (the tool's warnings / validationWarnings), a review that could not run or a difference only in case, spacing or
 *  number form flags it ("todo"). Pega's rule-review notes alone (D_pxRuleReview, e.g. "Pega Unit Warning: You should
 *  create a test case…", "Not optimized for reporting…") keep the write "done": the rule was written and reads back as
 *  sent; the notes are still shown, every one (Pega's tools: report every warning). Seen live 2026-12-11
 * : such notes on a correct report definition, data page and When rule had turned the rows
 *  "todo". Only the top-level values are compared (readBack), and the words say so. */
export function checkOutcome(check: WriteCheck): { status: SetupStep['status']; note: string } {
  const formatting = check.formatting ?? [];
  const note = [
    check.problems.length ? `Top-level values read back differently: ${check.problems.join('; ')}.` : 'Top-level values read back as sent.',
    check.computed?.length ? `Not compared (Pega recomputes ${check.computed.length === 1 ? 'it' : 'them'} on save): ${check.computed.join(', ')}.` : '',
    formatting.length ? `Read back with a different form only (not proven to be a change; check it in Pega): ${formatting.join('; ')}.` : '',
    check.warnings.length ? `Pega's warnings: ${check.warnings.join('; ')}.` : '',
    check.review.length ? `Pega's rule review: ${check.review.join('; ')}.` : '',
  ].filter(Boolean).join(' ');
  const reviewNotRun = check.review.some(entry => entry.startsWith(REVIEW_NOT_RUN));
  return { status: check.problems.length ? 'failed' : check.warnings.length || reviewNotRun || formatting.length ? 'todo' : 'done', note };
}

async function findRule(call: AuthoringCall, ruleType: string, className: string, name: string, branch = '') {
  const rows = parseRuleRows(await call('list-rules', { ruleType, className, ruleName: name, pageSize: 100 }));
  // Only the case class's own rule: an inherited one (a parent or framework class) would change every case type that
  // inherits it. Several versions: the chosen branch's copy first (Set up writes there, so after its first change the
  // rule can be in base, another branch and the chosen one at once: P-6, review 2026-12-12), then another branch's,
  // then the base rule.
  const own = rows.filter(row => row.ruleName.toLowerCase() === name.toLowerCase() && row.className.toLowerCase() === className.toLowerCase());
  return (branch ? own.find(row => branchOfRuleSet(row.ruleSet).toLowerCase() === branch.toLowerCase()) : undefined)
    ?? own.find(row => /_Branch_/i.test(row.ruleSet)) ?? own[0];
}

/** One Set up run: what every step reads (the person's choices, the tool, the closures that write Pega's way) and the
 *  state the steps share. setupInPega builds it; each step below takes it. */
interface SetupRun {
  /** The authoring tool as given; call counts the writes. */
  tool: AuthoringCall;
  call: AuthoringCall;
  options: SetupOptions;
  steps: SetupStep[];
  report: (step: SetupStep) => void;
  dry: boolean;
  /** An apply with something ticked: the only kind of run that writes. */
  writes: boolean;
  appRuleSet: string;
  testsAllowed: boolean;
  branchFor: (ruleSet: string) => Promise<string>;
  useBranch: (branch: string) => Promise<void>;
  created: string[];
  stopNote: () => string;
  ticked: (area: string) => boolean;
  untickedNote: (what: string) => string;
  guideProblem: (examples: string[]) => Promise<string>;
  createRule: (ruleType: string, ruleSet: string, content: Record<string, unknown>, label: string, description: string) => Promise<{ outcome: ReturnType<typeof checkOutcome>; check: WriteCheck }>;
  testRule: (content: Record<string, unknown>, label: string, description: string) => Promise<{ failed: boolean; note: string }>;
  /** Properties planned (preview) or created (apply) in this run: what views, checks, reports and When rules need first. */
  propertyAreas: Set<string>;
  /** What a preview would create each property with, so it can say whether Pega's field for it can be built after. */
  planned: Map<string, Record<string, unknown>>;
  /** When rules of the design that were already in Pega at the start of the run (their tests: setupRuleTests). */
  existingWhens: { name: string; condition?: RuleCondition; node: string; row: RuleRow }[];
  /** Fields and data pages left for a developer (the checklist at the end). */
  missingProperties: ReturnType<typeof designProperties>;
  missingPages: DataPagePlan[];
  /** Why the later writes stop (a failed change), or ''. */
  stopped: string;
  /** Writes so far (create-rule and update-rule calls). */
  readonly wrote: number;
  /** The branch's task list as read at the start (undefined: not read), and whether the studio's plan was appended to it. */
  startTasks: string | undefined;
  planAdded: boolean;
  /** The view shows the step banner's Dynamic Text rule (now or after this run's write). */
  bannerLinked: boolean;
}

/** The design as Pega gets it: every part's conditions on the signed-in person (OperatorID.…) left out. */
export function withoutOperatorRules(design: Design): Design {
  const strip = (node: StudioNode): StudioNode => {
    const { rules: _rules, children, ...rest } = node;
    const rules = pegaRulesOf(node.rules);
    return { ...rest, ...(rules ? { rules } : {}), ...(children ? { children: children.map(strip) } : {}) } as StudioNode;
  };
  // Untouched when nothing reads the signed-in person: the same design object goes on.
  if (!readsOperatorIn(design.root)) return design;
  return { ...design, root: strip(design.root) };
}

/** Stops Set up unless Pega says the application can use the component, and that it is the copy that was published. */
async function requireTemplate(call: AuthoringCall, componentKey: string, published: { ruleset?: string; rulesetVersion?: string; properties?: unknown } = {}): Promise<void> {
  const { state, ruleSet, ruleSetVersion, copies = [], reason } = await checkRegistration(call, componentKey);
  if (state === 'visible') {
    const other = (a: string | undefined, b: string | undefined) => !!a && !!b && a.toLowerCase() !== b.toLowerCase();
    // Several versions in one ruleset: Pega uses the newest. The same name in two rulesets: not certain.
    if (new Set(copies.map(copy => copy.ruleSet.toLowerCase())).size > 1) throw new Error(`This application can see ${componentKey} in more than one ruleset (${[...new Set(copies.map(copy => copy.ruleSet))].join(', ')}), so it is not certain which one the view would use. Publish under a new name. Nothing was written.`);
    if (other(ruleSet, published.ruleset) || other(ruleSetVersion, published.rulesetVersion)) throw new Error(`This application uses ${componentKey} from ${ruleSet} ${ruleSetVersion ?? ''}, not the one you published to ${published.ruleset} ${published.rulesetVersion ?? ''}. Publish under a new name. Nothing was written.`);
    // The same name, published over by someone else: its settings and regions are not this design's.
    const held = published.properties && copies[0]?.insKey ? await publishedProperties(call, copies[0].insKey) : null;
    if (held && held.join('|') !== propertyNames(published.properties).join('|')) throw new Error(`${componentKey} in Pega has other settings or regions than this design: it was published again from another design or browser. Publish under a new name. Nothing was written.`);
    return;
  }
  throw new Error(state === 'missing' ? `${componentKey} is not in this Pega. Publish it first, then preview again. Nothing was written.`
    : state === 'not-in-stack' ? `${componentKey} is in Pega, but this application cannot use it: ruleset ${ruleSet ?? ''} is not in its ruleset stack. Add the ruleset to the application, then preview again. Nothing was written.`
      : `Pega could not say whether it has ${componentKey}, so nothing was written. Try again. ${reason ?? ''}`.trim());
}

export async function setupInPega(tool: AuthoringCall, options: SetupOptions, progress: (steps: SetupStep[]) => void = () => {}): Promise<SetupStep[]> {
  // Conditions on the signed-in person (OperatorID.…) are the exported app's (it reads D_OperatorID): Pega's step data has
  // no such page, so Set up never writes them into Pega (no validation, visibility or When rule from them). Check
  // operator-rule-app-only says so in the studio.
  // Fields the exported app hides or locks by person stay out of the server check (worked out before the strip).
  options = { ...options, operatorGated: operatorGatedFields(options.design), design: withoutOperatorRules(options.design) };
  // A redesigned screen reaches Pega only through a guarded Redesign run (the redesign plan 3a): refused before
  // the first call from any other entry point. In the run, only the view is set up: template placement and the view's
  // own fields (rule 3); every other change is off, and a run that ticked one is refused before anything is written.
  if (options.design.sample) throw new Error(guardHold(options.design));
  const linked = !!options.designId && isStepRedesign(options.designId);
  if ((options.design.origin || linked) && !options.guard) throw new Error(guardHold(options.design, linked));
  if (options.guard) {
    if (options.guard === 'preview' ? !options.dryRun : options.dryRun) throw new Error('A redesign preview reads only, and a redesign run writes only through its guard.');
    const other = [...(options.only ?? [])].filter(area => area !== 'view');
    if (other.length) throw new Error(`A redesign run changes only the step's view; ${other.join(', ')} ${other.length === 1 ? 'is' : 'are'} not allowed in it. Nothing was written.`);
    tool = options.guard === 'preview' ? readOnly(tool) : guardedCall(tool, options.guard.run, options.guard.store);
    // conditions: false: the view keeps its fields' own conditions (rule 3); a redesign does not write new ones.
    options = { ...options, tasks: undefined, conditions: false, validation: false, resetSettings: false, banner: '', tests: false, dataPages: false, autoSave: false, caseWidgets: false, submitFields: false, sections: false, screens: false, announce: [], formRefresh: false, insights: false };
  }
  let wrote = 0;
  // Every write Pega accepted in this run, for the clean-up list when the run stops part-way (review A5: no undo).
  const accepted: RunWrite[] = [];
  const call: AuthoringCall = async (name, args) => {
    if (name === 'create-rule' || name === 'update-rule') wrote++;
    const answer = await tool(name, args);
    if (name === 'create-rule' || name === 'update-rule') accepted.push(runWrite(name, args));
    return answer;
  };
  const steps: SetupStep[] = [];
  const report = (step: SetupStep) => { steps.push(step); progress([...steps]); };
  const app = await call('get-application', {});
  // A view must never point at a template Pega does not hold or this application cannot use ("Component Not Found"):
  // asked here, of the server and application this run writes to, in the preview and again right before the writes.
  // A redesign's preview runs before its publish, so there the component is not in Pega yet; its apply asks.
  if (options.template && options.guard !== 'preview' && (options.dryRun === true || options.only?.has('view'))) {
    const { componentKey, properties, ruleset, rulesetVersion, beside } = options.template;
    await requireTemplate(call, componentKey, { ruleset, rulesetVersion, properties });
    // The Field components its fields are shown with (Display as) go into the view too.
    if (placeableFieldRegions(properties, options.design).size || pegaGroupRegions(properties, options.design).size) {
      const companions = new Map<string, string>(), settings = new Map<string, unknown>();
      for (const node of displayAsFieldNodes(options.design)) {
        const key = displayAsKey(componentKey, node), form = displayAsPrint(node);
        if ((companions.get(key) ?? form) !== form) throw new Error(`Two fields are both called “${node.text || node.name}”, so they would share one component (${key}). Rename one and publish again. Nothing was written.`);
        companions.set(key, form); settings.set(key, beside?.[node.id]);
      }
      for (const key of companions.keys()) await requireTemplate(call, key, { ruleset, rulesetVersion, properties: settings.get(key) });
    }
  }
  const before = preferenceOf(app);
  const known = new Set(before.branches);
  let current = before.on ? before.branch : '';
  // The studio never creates branches or rulesets (user's rule, 2026-11-18): new rules go into a branch the
  // application already has, and nothing is written when the named branch is not there.
  if (!known.has(options.branch)) throw new Error(known.size
    ? `Branch ${options.branch} is not in the application. Use one it already has: ${[...known].join(', ')}. The studio does not create branches or rulesets.`
    : 'The application has no development branch. Create one in Pega (App Studio → Branches) and enter its name; the studio does not create branches or rulesets.');
  // Saving into a branch writes to "<ruleset>_Branch_<branch>"; Pega creates that ruleset on the first save when it is
  // missing (seen live: a test saved in StudioAuthoring created DIYRecipeTests_Branch_StudioAuthoring). So every target
  // ruleset must already exist, or nothing is written.
  const dry = options.dryRun === true;
  // Nothing is written without a preview: an apply writes only the areas ticked in it (options.only), for every write
  // area (the view, server checks, tests, case page and each new rule). No preview or nothing ticked: no write at all.
  const writes = !dry && (options.only?.size ?? 0) > 0;
  const appRuleSet = appRuleSetOf(app);
  if (writes) {
    if (!appRuleSet) throw new Error('Could not read the application’s ruleset from Pega, so nothing was changed.');
    const target = `${appRuleSet}_Branch_${options.branch}`;
    if (!await rulesetExists(call, target)) throw new Error(`Branch ${options.branch} has no ruleset ${target} yet, and Pega would create it on the first save. The studio does not create rulesets: use a branch that already holds rules, or add one rule to it in Pega first.`);
  }
  const testTarget = options.tests && options.testRuleSet ? `${options.testRuleSet}_Branch_${options.branch}` : '';
  const testsAllowed = !!testTarget && await rulesetExists(call, testTarget);
  if (testTarget && !testsAllowed) report({ label: 'PegaUnit tests', status: 'skipped', detail: `Not added: the test would go into ${testTarget}, which does not exist, and Pega would create it. The studio does not create rulesets.` });
  // The branch a rule is saved in: always the chosen one. Pega's update-rule copies a rule
  // from its base ruleset into the branch it is given ("If the rule is not already in the selected branch, continue with
  // update-rule using the selected branchID; the update call handles the branch copy behavior internally", Pega's
  // methodology-rule-authoring skill, update workflow step 2); the original stays as it is. A rule in ANOTHER branch is
  // refused by Pega ("Branch ruleset not candidate", live 2026-12-12), so Set up stops before writing (otherBranchProblem).
  // Only when "<its base ruleset>_Branch_<branch>" exists — Pega would create it otherwise (audit A2). The app's own
  // ruleset was checked above.
  const branchFor = async (ruleSet: string): Promise<string> => {
    const base = baseOfRuleSet(ruleSet);
    if (!base) throw new Error('Pega did not say which ruleset the rule is in, so it was not changed (it could create a ruleset). Make this change in App Studio.');
    const elsewhere = otherBranchProblem(ruleSet, options.branch);
    if (elsewhere) throw new Error(elsewhere);
    if (base.toLowerCase() === appRuleSet.toLowerCase()) return options.branch;
    const target = `${base}_Branch_${options.branch}`;
    if (await rulesetExists(call, target)) return options.branch;
    throw new Error(`The rule is in ruleset ${base}, and branch ${options.branch} has no ${target}; Pega would create it on save. The studio does not create rulesets: add ${base} to the branch in Pega first, or make this change in App Studio.`);
  };
  const useBranch = async (branch: string) => {
    if (dry) return;
    if (current !== branch) { await runDataPage(call, 'D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: branch }); current = branch; }
  };
  // Rules Set up creates (plan area E): only what a preview listed and the person ticked (options.only), one change at a
  // time, each checked, its test run before the next change; a failure stops the later writes (E1.10).
  let stopped = '';
  let failure = '';
  const created: string[] = [];
  const stopNote = () => `Not run: an earlier change did not pass (${stopped}). Pega's method: one change, then its tests, then the next (methodology-rule-authoring SKILL.md:186-197).`;
  const ticked = (area: string) => !dry && !!options.only?.has(area);
  /** Why an apply leaves an area alone: not ticked in the preview, or no preview at all. */
  const untickedNote = (what: string) => options.only ? `Not ticked in the preview, so ${what} was not changed.` : `Not changed: preview the changes and tick ${what} to apply it.`;
  // Pega's guides, read at run time through the tool (get-skill): the rule type's skill must still list the top-level
  // example the studio's payload is built from (plan E1.0, D4; the payloads themselves are code, checked offline by
  // npm run check:pega-skills). "Before creating or updating rules, load methodology-rule-authoring" ($SK/AGENTS.md:9).
  const guides = new Map<string, Promise<string>>();
  const guideText = (skill: string) => {
    if (!guides.has(skill)) guides.set(skill, call('get-skill', { name: skill }).catch(error => `!${error instanceof Error ? error.message : String(error)}`));
    return guides.get(skill)!;
  };
  const guideProblem = async (examples: string[]): Promise<string> => {
    const method = await guideText('methodology-rule-authoring');
    if (method.startsWith('!')) return `Pega's authoring guide (methodology-rule-authoring) could not be read (${method.slice(1)})`;
    for (const example of examples) {
      const skill = example.split('/')[0];
      const text = await guideText(skill);
      if (text.startsWith('!')) return `Pega's guide ${skill} could not be read (${text.slice(1)})`;
      // Pega's index tables can drop an example the tool still serves (seen 2026-12-09: rules-rule-obj-property's table
      // no longer lists examples/integer, get-skill still returns it). Gone means: not listed AND not served.
      if (!text.includes(example)) {
        const own = await guideText(example);
        if (own.startsWith('!') || !own.trim() || /skill '.*' not found/i.test(own)) return `Pega's guide ${skill} no longer lists ${example}, the example this change is built from, and Pega's tool does not serve it either`;
      }
    }
    return '';
  };
  /** run-pegaunits right after a test is added ("Run tests immediately", SKILL.md:186-197). */
  const runTests = async (): Promise<{ failed: boolean; note: string }> => {
    const result = await call('run-pegaunits', { branchID: options.branch });
    const { passed, failed } = pegaUnitSummary(result);
    // A result without readable counts is a failure, never a pass: Pega's method needs the tests to pass before the next
    // change (SKILL.md:186-197), and an unreadable answer does not show that.
    if (!Number.isFinite(passed) || !Number.isFinite(failed)) return { failed: true, note: `Ran the branch's tests, but their result could not be read (${result.split('\n').slice(0, 3).join(' ').slice(0, 200) || 'no answer'}), so they count as failed.` };
    return { failed: failed > 0, note: `Ran the branch's tests: ${passed} passed, ${failed} failed.` };
  };
  /** One new rule, Pega's way (checkedWrite); a failed check stops the later changes. */
  const createRule = async (ruleType: string, ruleSet: string, content: Record<string, unknown>, label: string, description: string) => {
    // Every new rule goes on the case type class the person named, nowhere else.
    if (String(content.pyClassName ?? '') !== options.className) throw new Error(`${label} would be created on ${String(content.pyClassName ?? 'no class')}, not on ${options.className}, so it was not written.`);
    await useBranch(options.branch);
    const check = await checkedWrite(call, 'create-rule', { ruleType, branchID: options.branch, ruleSet, changeDescription: description.slice(0, 200), content: JSON.stringify(content) },
      { ruleType, className: options.className, name: ruleIdentity(ruleType, content), sent: content, branch: options.branch });
    if (check.key) created.push(check.key);
    const outcome = checkOutcome(check);
    if (outcome.status === 'failed' && !stopped) stopped = `${label}: ${check.problems.join('; ')}`;
    return { outcome, check };
  };
  /** A test for a rule just created, then the branch's tests at once; a failing test stops the later changes. */
  const testRule = async (content: Record<string, unknown>, label: string, description: string): Promise<{ failed: boolean; note: string }> => {
    const { outcome } = await createRule('Rule-Test-Unit-Case', options.testRuleSet!, content, label, description);
    if (outcome.status === 'failed') return { failed: true, note: `Its test was not added as sent. ${outcome.note}` };
    const result = await runTests();
    if (result.failed && !stopped) stopped = `${label}: ${result.note}`;
    return { failed: result.failed, note: `Added its test (${options.testRuleSet}). ${outcome.note} ${result.note}` };
  };
  // Properties planned (preview) or created (apply) in this run: what views, checks, reports and When rules need first.
  const propertyAreas = new Set<string>();
  const run: SetupRun = {
    tool, call, options, steps, report, dry, writes, appRuleSet, testsAllowed, branchFor, useBranch, created, stopNote, ticked, untickedNote,
    guideProblem, createRule, testRule, propertyAreas, planned: new Map(), existingWhens: [], missingProperties: [], missingPages: [],
    get stopped() { return stopped; },
    set stopped(value: string) { stopped = value; },
    get wrote() { return wrote; },
    startTasks: undefined, planAdded: false, bannerLinked: false,
  };
  try {
    await readBranchContext(run);
    await setupProperties(run);
    await setupDataPages(run);
    await setupWhenRules(run);
    await checkRecordPages(run);
    await checkCaseAction(run);
    await setupView(run);
    await setupSections(run);
    await setupScreens(run);
    await setupValidation(run);
    await setupFormRefresh(run);
    await setupSubmitFields(run);
    await setupAnnounce(run);
    await checkAutoSave(run);
    await setupCaseWidgets(run);
    await setupRuleTests(run);
    await reportChecklists(run);
    // A guarded redesign run writes no branch notes (plan 3a rule 9 is deferred; the guard refuses the update).
    if (!options.guard) await recordOutcome(run);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    // Leave the person's branch preference as it was.
    const restore = before.on ? before.branch : '';
    if (current !== restore) {
      try { await runDataPage(call, 'D_pxSetBranchDevelopmentPreferences', before.on ? { BranchDevelopment: 'true', Branch: before.branch } : { BranchDevelopment: 'false' }); }
      catch { report({ label: 'Branch preference', status: 'failed', detail: 'Could not restore your branch preference; check it with the branch icon in App Studio.' }); }
    }
    // A run that stopped part-way (a change that did not pass, an error, a lost connection) leaves what it already wrote:
    // name it, with the clean-up steps (review A5). Also reported when the run throws, before the error reaches the dialog.
    if ((stopped || failure) && accepted.length) report({ label: 'Created in this run', status: 'todo', detail: cleanupChecklist(accepted, options.branch, stopped || failure) });
  }
  return steps;
}

/** The branch's context at the start, and the ticked plan added to its task list (methodology-rule-authoring SKILL.md:16-21). */
/** Pega's own words, not the HTTP wrapper around them (a 500 with a JSON body repeated per screen read as a failure). */
export function pegaSaid(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return /\\?"message\\?"\s*:\s*\\?"([^"\\]+)/.exec(text)?.[1] ?? text.replace(/^\d{3}[^:]*:\s*/, '').slice(0, 200);
}

async function readBranchContext(run: SetupRun): Promise<void> {
  const { call, options, report, writes } = run;
  // The branch's durable context, before planning: "At the start of the session, call D_pxBranchContext"
  // (methodology-rule-authoring SKILL.md:16-18). Shown only when it holds open tasks or notes from earlier sessions.
  try {
    const context = await call('run-data-page', { dataPage: 'D_pxBranchContext', dataPageType: 'page', payload: JSON.stringify({ branchID: options.branch }) });
    const tasks = (toonField(context, 'pyTaskList') ?? '').trim(), notes = (toonField(context, 'pyNotesAboutIntendedFutureWork') ?? '').trim();
    // An answer without pyTaskList is not read as an empty list (the end would otherwise clear others' tasks).
    run.startTasks = toonField(context, 'pyTaskList') === undefined ? undefined : tasks;
    if (tasks || notes) report({ label: 'Branch context', status: 'todo', detail: [`Left in branch ${options.branch} by earlier sessions (Pega's or the studio's):`, tasks ? `Open tasks:\n${tasks}` : '', notes ? `Notes for later:\n${notes}` : ''].filter(Boolean).join('\n') });
  } catch (error) {
    const said = pegaSaid(error);
    report({ label: 'Branch notes', status: 'skipped', detail: `Notes left in branch ${options.branch} by earlier sessions could not be read (Pega: “${said}”). Nothing else changes.` });
  }
  // The plan, recorded once the person has ticked it (SKILL.md:19-21): the ticked changes added to the branch's task
  // list (append: other sessions' tasks stay). Only when the list was read, so the end can put it back as it was.
  if (writes && options.tasks?.length) {
    if (run.startTasks === undefined) report({ label: 'Branch context', status: 'skipped', detail: `The plan was not added to branch ${options.branch}'s task list: its current list could not be read, and the studio never overwrites tasks it has not read. The changes still run.` });
    else {
      try { await call('run-data-page', { dataPage: 'D_pxUpdateBranchContext', dataPageType: 'page', payload: JSON.stringify({ branchID: options.branch, taskListOperation: 'append', taskListContent: `Formfetti Set up (${options.viewName}):\n${options.tasks.map(task => `- ${task}`).join('\n')}`.slice(0, 4000) }) }); run.planAdded = true; }
      catch (error) { report({ label: 'Branch context', status: 'skipped', detail: `The plan was not stored in branch ${options.branch} (Pega: “${pegaSaid(error)}”); the changes still run.` }); }
    }
  }
}

/** Step 0: the design's properties that Pega does not have yet. */
async function setupProperties(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, stopNote, ticked, guideProblem, createRule, propertyAreas, missingProperties } = run;
  // 0: the design's properties, Pega's property-first order (property-first-view-authoring.md:40-58): looked up with
  // list-rules; each missing one is a change of its own in the preview, created on its own, re-verified, before views.
  if (options.properties) {
    try {
      // Parts the design's Checks refuse (choice-option-values: an option with an empty label or value (Pega's property
      // schema requires both: .studio-authoring/tool/pega-tool-0.2.2/skills/26-1/skills/rules-rule-obj-property/schema/rule-obj-property.json:82;
      // SKILL.md:114-115), or a repeated value (the studio's own rule, mirroring fixedChoices in src/pega-fields.ts:230-238)):
      // creating the field anyway would silently make it a text property. Keyed by property name so the first node of a
      // shared property cannot hide a problem reported on another node.
      const nodes = flatten(options.design.root);
      const choiceProperties = new Set(nodes.filter(node => node.kind === 'select' || node.kind === 'radio' || node.kind === 'togglegroup').map(node => propertyName(node).toLowerCase()));
      const optionProblems = new Map<string, string>();
      let checksFailed: string | undefined;
      try {
        for (const issue of checkDesign(options.design)) {
          if (issue.rule !== 'choice-option-values' || issue.severity !== 'error') continue;
          const node = nodes.find(item => item.id === issue.nodeId);
          const key = node ? propertyName(node).toLowerCase() : issue.nodeId;
          optionProblems.set(key, [optionProblems.get(key), issue.message].filter(Boolean).join(' '));
        }
      } catch (error) {
        checksFailed = error instanceof Error ? error.message : String(error);
      }
      const existing: string[] = [];
      const absent: ReturnType<typeof designProperties> = [];
      const retyped: string[] = [];
      for (const item of designProperties(options.design, options.className)) {
        const row = await propertyRow(call, options.className, item.property);
        if (!row) { absent.push(item); continue; }
        existing.push(item.property);
        // In Pega, but does it still hold what the design's field sends? (A property's type may change after a recording.)
        const node = nodes.find(entry => entry.id === item.nodeId);
        const mine = node && fieldKinds.has(node.kind) ? designFamily(node) : '';
        if (!mine) continue;
        try {
          const { fields } = parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' }));
          const theirs = pegaFamily(fields.pyPropertyMode && fields.pyPropertyMode !== 'String' ? fields.pyPropertyMode : fields.pyStringType);
          if (!familiesFit(mine, theirs)) retyped.push(`.${item.property} is ${familyWords[theirs]} in Pega, but the design's field holds ${familyWords[mine]}`);
        } catch { /* its type cannot be read: only that the property exists is known */ }
      }
      // A component of your own bound to a property without a stated Pega type: never silently "in Pega" (D4).
      const untyped: string[] = [];
      for (const node of flatten(options.design.root)) {
        for (const bound of ownComponentProperties(options.design, node)) {
          if (bound.pegaType || bound.property.includes('.') || untyped.some(line => line.startsWith(`${bound.property} `))) continue;
          if (await propertyRow(call, options.className, bound.property)) existing.push(bound.property);
          else untyped.push(`${bound.property} (used by your component ${bound.component}): choose its Pega type in the component's settings (Add → Yours → Edit → Settings), then Set up can create it`);
        }
      }
      if (retyped.length) report({ label: 'Field types', status: 'todo', detail: `${retyped.join('; ')}. Pega would refuse or change what people enter: record the step again and take the change, or change the part.` });
      if (untyped.length) report({ label: 'Fields of your own components', status: 'todo', detail: `Not in Pega yet: ${untyped.join('; ')}.` });
      if (checksFailed !== undefined) report({ label: 'Fields', status: 'todo', detail: `Checks could not run (${checksFailed}); choice fields are not created until they do.` });
      else report({ label: 'Fields', status: absent.length ? 'todo' : 'skipped', detail: [absent.length ? `Not in Pega yet: ${absent.map(item => item.property).join(', ')}. If one was renamed or deleted in Pega, do not create it: record the step again.` : 'Every field is in Pega.', existing.length ? `In Pega: ${existing.join(', ')}.` : ''].filter(Boolean).join(' ') });
      for (const item of absent) {
        const area = `property:${item.property}` as SetupArea;
        const label = `Field .${item.property}`;
        const optionProblem = optionProblems.get(item.property.toLowerCase());
        // Not created while the Checks error stands, and not listed for a developer as plain text either: fix the
        // options first, then run Set up again.
        if (optionProblem) { report({ label, status: 'todo', detail: `Fix the options first: ${optionProblem}` }); continue; }
        // If the Checks themselves could not run, a choice field might silently become plain text: leave it out and
        // create only the other fields.
        if (checksFailed !== undefined && choiceProperties.has(item.property.toLowerCase())) { report({ label, status: 'todo', detail: `Not created: Checks could not run (${checksFailed}); choice fields are not created until they do.` }); continue; }
        const example = propertyExampleOf(item.content);
        const where = `${options.className} (ruleset ${appRuleSet}, branch ${options.branch})`;
        const kind = propertyKindOf(item.content);
        try {
          // Pega's own time-only example sends pyStringType "TimeOfDay", which its schema does not allow
          // (npm run check:pega-skills): Pega's skills disagree, so the studio does not write that shape.
          if (example.endsWith('/time-only')) { missingProperties.push(item); report({ label, status: 'todo', detail: `Not created: Pega's time-only example and its schema disagree on the type (TimeOfDay), so add this field in App Studio (developer checklist).` }); continue; }
          if (!dry && !ticked(area)) { missingProperties.push(item); report({ label, status: 'todo', detail: options.only ? 'Not ticked, so not created (developer checklist).' : 'Not created: preview the changes and tick it to create it (developer checklist).' }); continue; }
          if (run.stopped) { missingProperties.push(item); report({ label, status: 'skipped', detail: stopNote() }); continue; }
          const guide = await guideProblem([example]);
          if (guide) { missingProperties.push(item); report({ label, status: 'todo', detail: `Not created: ${guide}. Add it in App Studio (developer checklist).` }); continue; }
          if (dry) { propertyAreas.add(area); run.planned.set(item.property, item.content); report({ label, status: 'planned', area, detail: `Would create the property ${item.property} (${kind}) on ${where}. Pega's guide: ${example}.` }); continue; }
          const { outcome, check } = await createRule('Rule-Obj-Property', appRuleSet, item.content, label, `Formfetti: field .${item.property} (${kind})`);
          // Re-verify with list-rules (property-first-view-authoring.md:78-79) and the entry code Pega's property guide
          // names for text (sTN256 / sTN0: "If pzEntryCode … shows sTN (no number), pyMaxLength was missing").
          const problems: string[] = [];
          if (outcome.status !== 'failed') {
            if (!await propertyRow(call, options.className, item.property)) problems.push('list-rules does not find it after the write');
            const max = item.content.pyMaxLength;
            const code = parseRuleText(check.text).fields.pzEntryCode ?? '';
            // Pega's guide names sTN<length> for plain text only. A dropdown with a prompt list (pyTableOption PromptList) is
            // stored as stN<length>: seen live on 26.1.1, 2026-12-11 (StudioQAMode, branch QA-PILOT); the guide has no code for it.
            const expected = item.content.pyTableOption === 'PromptList' ? `stN${max}` : `sTN${max}`;
            if (item.content.pyStringType === 'Text' && max !== undefined && code !== expected) problems.push(`its entry code reads ${code || 'nothing'}, ${item.content.pyTableOption === 'PromptList' ? 'Pega stores a prompt-list dropdown as' : "Pega's guide expects"} ${expected}`);
            if (problems.length && !run.stopped) run.stopped = `${label}: ${problems.join('; ')}`;
          }
          if (outcome.status === 'failed' || problems.length) missingProperties.push(item); else propertyAreas.add(area);
          report({ label, status: problems.length ? 'failed' : outcome.status, area, detail: `Created on ${where}, ${check.key || 'key not read'}. ${problems.length ? `Check failed: ${problems.join('; ')}. ` : ''}${outcome.note}` });
        } catch (error) {
          missingProperties.push(item);
          if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
          report({ label, status: 'failed', area, detail: error instanceof Error ? error.message : String(error) });
        }
      }
    } catch (error) { report({ label: 'Fields', status: 'failed', detail: error instanceof Error ? error.message : String(error) }); }
  }
}

/** Step 0b: the list data pages the design binds (report definition, data page, test). */
async function setupDataPages(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, testsAllowed, stopNote, ticked, untickedNote, guideProblem, createRule, testRule, propertyAreas, missingPages } = run;
  // 0b: the list data pages the design binds (Pega's order: report definition, then the data page that reads it, then
  // its test; rules-rule-declare-pages SKILL.md, rules-rule-obj-report-definition/examples/stub). Existing ones get a
  // PegaUnit test that they return rows.
  if (options.dataPages) {
    for (const plan of designDataPages(options.design)) {
      const label = `Data page ${plan.dataPage}`;
      try {
        if (!await dataPageRow(call, plan.dataPage)) {
          if (plan.skipped) { missingPages.push(plan); report({ label, status: 'todo', detail: `Not in Pega yet, and not created: ${plan.skipped} (developer checklist).` }); continue; }
          // Its columns: in Pega, or created in this run (then the report and data page need them first).
          const needs: string[] = [];
          const absent: string[] = [];
          for (const column of plan.columns.map(item => item.property).filter(property => !/^(pyID|pzInsKey)$/.test(property))) {
            if (propertyAreas.has(`property:${column}`)) needs.push(`property:${column}`);
            else if (!await propertyRow(call, options.className, column)) absent.push(column);
          }
          const reportArea = `report:${plan.report}` as SetupArea, pageArea = `datapage:${plan.dataPage}` as SetupArea;
          const reportLabel = `Report definition ${plan.report}`;
          if (absent.length) { missingPages.push(plan); report({ label, status: 'todo', detail: `Not in Pega yet, and not created: its columns ${absent.map(item => `.${item}`).join(', ')} are not in Pega (developer checklist).` }); continue; }
          if (parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Report-Definition', className: options.className, ruleName: plan.report, pageSize: 100 })).some(row => row.ruleName.toLowerCase() === plan.report.toLowerCase())) {
            missingPages.push(plan); report({ label, status: 'todo', detail: `Not in Pega yet, and not created: a report definition named ${plan.report} already exists on ${options.className}; the studio never replaces it. Create the data page on it in Dev Studio (developer checklist).` }); continue;
          }
          if (!dry && (!ticked(reportArea) || !ticked(pageArea))) { missingPages.push(plan); report({ label, status: 'todo', detail: options.only ? 'Not ticked, so not created (developer checklist).' : 'Not in Pega yet: preview the changes and tick it to create it (developer checklist).' }); continue; }
          if (run.stopped) { missingPages.push(plan); report({ label, status: 'skipped', detail: stopNote() }); continue; }
          const reportExample = 'rules-rule-obj-report-definition/examples/stub';
          const pageExamples = ['rules-rule-declare-pages/examples/stub', 'rules-rule-declare-pages/examples/pyDataSourceList/report-definition'];
          const testExample = 'rules-rule-test-unit-case/examples/data-page-list-test';
          const guide = await guideProblem([reportExample, ...pageExamples, ...(testsAllowed ? [testExample] : [])]);
          if (guide) { missingPages.push(plan); report({ label, status: 'todo', detail: `Not created: ${guide} (developer checklist).` }); continue; }
          const where = `${options.className} (ruleset ${appRuleSet}, branch ${options.branch})`;
          const columns = plan.columns.map(column => column.property).join(', ');
          if (dry) {
            report({ label: reportLabel, status: 'planned', area: reportArea, needs, detail: `Would create the report definition ${plan.report} listing ${options.className} with ${columns} on ${where}, for ${plan.dataPage}. Pega's guide: ${reportExample}.` });
            report({ label, status: 'planned', area: pageArea, needs: [reportArea, ...needs], detail: `Would create the list data page ${plan.dataPage} read from ${plan.report} on ${where}${testsAllowed ? `, then a test that it returns rows (${options.testRuleSet}) and run the branch's tests before the next change` : ''}. Pega's guide: ${pageExamples.join(' + ')}${testsAllowed ? `, ${testExample}` : ''}.` });
            continue;
          }
          const reportRule = await createRule('Rule-Obj-Report-Definition', appRuleSet, reportDefinitionContent(plan, options.className), reportLabel, `Formfetti: report ${plan.report} for ${plan.dataPage}`);
          report({ label: reportLabel, status: reportRule.outcome.status, area: reportArea, detail: `Created on ${where}, ${reportRule.check.key || 'key not read'}. ${reportRule.outcome.note}` });
          if (run.stopped) { missingPages.push(plan); report({ label, status: 'skipped', detail: stopNote() }); continue; }
          const pageRule = await createRule('Rule-Declare-Pages', appRuleSet, dataPageContent(plan, options.className), label, `Formfetti: list data page ${plan.dataPage}`);
          if (pageRule.outcome.status === 'failed') { missingPages.push(plan); report({ label, status: 'failed', area: pageArea, detail: pageRule.outcome.note }); continue; }
          const tested = testsAllowed ? await testRule(dataPageTest(plan, options.className), label, `Formfetti: test that ${plan.dataPage} returns rows`) : null;
          report({ label, status: tested?.failed ? 'failed' : pageRule.outcome.status, area: pageArea, detail: `Created on ${where}, ${pageRule.check.key || 'key not read'}. ${pageRule.outcome.note}${tested ? ` ${tested.note}` : ''}` });
          continue;
        }
        if (!testsAllowed) { report({ label, status: 'skipped', detail: 'In Pega.' }); continue; }
        // No test for a page the plan leaves alone (Pega's own D_py…, parameterised, another class: its rows are not this
        // case type's), and none twice: a test already there is kept (review 2026-12-11; setupRuleTests does the same).
        if (plan.skipped) { report({ label, status: 'skipped', detail: `In Pega. No test added: ${plan.skipped}.` }); continue; }
        const purpose = `TC_${plan.dataPage}_ReturnsRows`.slice(0, 64);
        const already = parseRuleRows(await call('list-rules', { ruleType: 'Rule-Test-Unit-Case', className: options.className, ruleName: purpose, pageSize: 100 })).some(entry => entry.ruleName.toLowerCase() === purpose.toLowerCase());
        if (already) { report({ label, status: 'skipped', detail: `In Pega; its test ${purpose} is already there.` }); continue; }
        if (dry) { report({ label: `PegaUnit test for ${plan.dataPage}`, status: 'planned', area: 'tests', detail: `Would add a test that ${plan.dataPage} returns rows, in ${options.testRuleSet} (branch ${options.branch}), and run the branch's tests right after.` }); continue; }
        if (!ticked('tests')) { report({ label, status: 'skipped', detail: `In Pega. ${untickedNote('its test')}` }); continue; }
        if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); continue; }
        const tested = await testRule(dataPageTest(plan, options.className), label, `Formfetti: test that ${plan.dataPage} returns rows`);
        report({ label, status: tested.failed ? 'failed' : 'done', area: 'tests', detail: `In Pega; added a test that it returns rows (${options.testRuleSet}, branch ${options.branch}). ${tested.note}` });
      } catch (error) {
        if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
        report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
      }
    }
  }
}

/** Step 0c: When rules the design names that Pega does not have yet. */
async function setupWhenRules(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, testsAllowed, stopNote, ticked, guideProblem, createRule, testRule, propertyAreas } = run;
  // 0c: When rules the design names (Pega's own conditions: "@W Name" on a field) that Pega does not have yet. One is
  // created only from the condition the design also holds for that aspect, as a 1FreeFormExpressionBoolean When rule
  // (rules-rule-obj-when/examples/stub); never for read-only ("never disable a field through a When rule",
  // the studio's product rule). Without a condition: a checklist line (the studio does not guess logic).
  if (options.conditions) {
    for (const { name, key, condition, node } of designWhenRules(options.design)) {
      const label = `When rule ${name}`;
      const area = `when:${name}` as SetupArea;
      try {
        const existing = await whenRuleRow(call, options.className, name);
        if (existing) { run.existingWhens.push({ name, condition, node, row: existing }); continue; }
        if (key === 'readOnly') { report({ label, status: 'todo', detail: `Not in Pega yet and not created: ${node} becomes read-only through it, and Pega's guidance is never to disable a field through a When rule. Use a condition instead, or create it in App Studio.` }); continue; }
        if (!condition) { report({ label, status: 'todo', detail: `Not in Pega yet: ${node} uses it, but the design has no condition to build it from. Create it in App Studio (When rules), then run Set up again.` }); continue; }
        // Every property its condition reads must be in Pega (or created earlier in this run): a When rule on a missing
        // property saves but never works. A nested one (".Page.Field") is not looked up here: left to App Studio.
        const unread: string[] = [];
        for (const property of [...new Set(conditionClauses(condition).map(clause => clause.property.replace(/^\./, '')).filter(Boolean))]) {
          if (propertyAreas.has(`property:${property}`)) continue;
          if (property.includes('.') || !await propertyRow(call, options.className, property)) unread.push(`.${property}`);
        }
        if (unread.length) { report({ label, status: 'todo', detail: `Not created: its condition reads ${unread.join(', ')}, which ${unread.length === 1 ? 'is' : 'are'} not in Pega${unread.some(item => item.slice(1).includes('.')) ? ' as a field of the case type' : ''}. Add ${unread.length === 1 ? 'it' : 'them'} first (Fields, or App Studio), then run Set up again.` }); continue; }
        if (!dry && !ticked(area)) { report({ label, status: 'todo', detail: options.only ? 'Not ticked, so not created; create it in App Studio.' : 'Not in Pega yet: preview the changes and tick it to create it.' }); continue; }
        if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); continue; }
        const content = whenRuleContent({ className: options.className, name, label: name.replace(/([a-z0-9])([A-Z])/g, '$1 $2'), condition });
        const expression = content.pyCondition[0].pyConditionValue1;
        const needs = conditionClauses(condition).map(clause => `property:${clause.property.replace(/^\./, '')}`).filter(item => propertyAreas.has(item));
        // A test when the condition's values can be written without guessing ("is" / "is not" on text properties,
        // whenTestRows): each clause exercised both ways (when-rule-test; several inputs: decision-table-test).
        const rows = whenTestRows(condition);
        const testable = !!rows && testsAllowed && !(await textPropertiesProblem(call, options.className, rows));
        const examples = ['rules-rule-obj-when/examples/stub', ...(testable ? whenTestExamples(rows!) : [])];
        const guide = await guideProblem(examples);
        if (guide) { report({ label, status: 'todo', detail: `Not created: ${guide}. Create it in App Studio.` }); continue; }
        const where = `${options.className} (ruleset ${appRuleSet}, branch ${options.branch})`;
        if (dry) { report({ label, status: 'planned', area, needs, detail: `Would create the When rule ${name} (${expression}) on ${where}, used by ${node}${testable ? `, then a test of its result (${options.testRuleSet}) and run the branch's tests` : ''}. Pega's guide: ${examples.join(', ')}.` }); continue; }
        const rule = await createRule('Rule-Obj-When', appRuleSet, content, label, `Formfetti: When rule ${name}`);
        if (rule.outcome.status === 'failed') { report({ label, status: 'failed', area, detail: rule.outcome.note }); continue; }
        const tested = testable ? await testRule(whenRuleTest({ className: options.className, name, condition }), label, `Formfetti: test When rule ${name}`) : null;
        report({ label, status: tested?.failed ? 'failed' : rule.outcome.status, area, detail: `Created on ${where} (${expression}), ${rule.check.key || 'key not read'}. ${rule.outcome.note}${tested ? ` ${tested.note}` : rows ? '' : ` ${NO_WHEN_TEST}`}` });
      } catch (error) {
        if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
        report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
      }
    }
  }
}

/** Why a When rule has no test: the studio writes one only where the test's values follow from the condition. */
export const NO_WHEN_TEST = 'No test: the studio writes When rule tests only for conditions made of "is" / "is not" on text fields (no groups), where the values to try follow from the condition.';

/** Pega's examples a When rule test is built from: when-rule-test, plus decision-table-test for several inputs per row. */
export const whenTestExamples = (rows: WhenTestRow[]): string[] => ['rules-rule-test-unit-case/examples/when-rule-test', ...(rows[0]?.inputs.length > 1 ? ['rules-rule-test-unit-case/examples/decision-table-test'] : [])];

/** '' when every input of the test is a text property of the class in Pega (Decision rows are text mode, so only text
 *  values are written; rules-rule-test-unit-case "Decision assertion pyPropertyMode values are narrow"), else why not. */
async function textPropertiesProblem(call: AuthoringCall, className: string, rows: WhenTestRow[]): Promise<string> {
  const other: string[] = [];
  for (const property of [...new Set(rows.flatMap(row => row.inputs.map(([name]) => name.replace(/^\./, ''))))]) {
    const row = property.includes('.') ? undefined : await propertyRow(call, className, property);
    const type = row ? parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' })).fields.pyStringType : undefined;
    if (type !== 'Text') other.push(`.${property}${row ? ` (${type || 'type not read'})` : ' (not a field of the case type in Pega)'}`);
  }
  return other.length ? `the test would set ${other.join(', ')}, and the studio writes test values only for text fields` : '';
}

/** Record layouts' data pages: checked, never created. */
async function checkRecordPages(run: SetupRun): Promise<void> {
  const { call, options, report } = run;
  // Record layouts' data pages: exist, page or list as the layout needs, the parameters it passes (checked, never created).
  if (options.dataPages) {
    for (const plan of designRecordPages(options.design)) {
      const label = `Record data page ${plan.dataPage}`;
      try {
        // The exact rule lookup (list-rules with ruleName, as Pega's property-first-view-authoring.md prescribes), not a
        // text search whose first 50 rows may miss it; the application stack, as a data page may come from a built-on app.
        const row = parseRuleRows(await call('list-rules', { ruleType: 'Rule-Declare-Pages', ruleName: plan.dataPage, ownership: 'stack', pageSize: 100 })).find(entry => entry.ruleName.toLowerCase() === plan.dataPage.toLowerCase());
        if (!row) { report({ label, status: 'todo', detail: `Not in Pega yet (used by ${plan.node.name}). The studio does not create data pages: create a ${plan.mode === 'single' ? 'page' : 'list'} data page with ${plan.parameters.length ? `the parameters ${plan.parameters.join(', ')}` : 'no parameters'}.` }); continue; }
        let problem = '';
        if (row.insKey) {
          const text = await call('get-rule', { key: row.insKey, detail: 'full' });
          problem = recordPageProblem(plan, text, parseRuleText(text).fields.pyStructure ?? '');
        }
        report({ label, status: problem ? 'todo' : 'skipped', detail: problem ? `In Pega, but ${problem}. Change the layout (Data section → Record source) or the data page.` : `In Pega (used by ${plan.node.name}).` });
      } catch (error) { report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) }); }
    }
  }
  if ((options.dataPages || options.conditions) && options.tests && !options.testRuleSet) report({ label: 'PegaUnit tests', status: 'skipped', detail: 'Pega keeps tests in the application’s test ruleset. Make one in Dev Studio (application rule → Application rulesets → add a last row and create it → on the ruleset’s Category tab tick “Use this ruleset to store test cases”), then enter its name here. The studio never creates rulesets.' });
}

/** Steps 1 and 2: the view (template, field conditions, hidden fields, step banner). */
async function setupView(run: SetupRun): Promise<void> {
  const { call, options, report, dry, branchFor, useBranch, stopNote, ticked, untickedNote, propertyAreas } = run;
  // 1 + 2: the view.
  if (run.stopped && (options.template || options.conditions || options.banner)) report({ label: `View ${options.viewName}`, status: 'skipped', detail: stopNote() });
  else if (!dry && !ticked('view') && (options.template || options.conditions || options.banner)) report({ label: `View ${options.viewName}`, status: 'skipped', detail: untickedNote('the view') });
  else if (options.template || options.conditions || options.banner) {
    try {
      const row = await findRule(call, 'Rule-UI-View', options.className, options.viewName, options.branch);
      // A case action whose view is not where Set up looks (another name, or inherited from a parent class): left for a
      // developer, as the studio never creates flow actions or guesses which view one uses.
      if (!row && options.caseAction) { report({ label: `View ${options.viewName}`, status: 'todo', detail: `No view named ${options.viewName} in ${options.className} itself. Open the flow action ${options.flowActionName || options.viewName} in Pega, note the view it shows, enter that view in Set up and run it again (a view inherited from another class is not changed: save a copy into ${options.className} first).` }); return; }
      if (!row) throw new Error(`No view named ${options.viewName} in ${options.className}.`);
      const viewText = await call('get-rule', { key: row.insKey, detail: 'full' });
      const { fields, contentRegions, contentFields } = parseRuleText(viewText);
      const view = { pxViewMetadata: fields.pxViewMetadata ?? '', pyJsonConfig: fields.pyJsonConfig, pxContextMetadata: fields.pxContextMetadata, pxDependencies: fields.pxDependencies, contentRegions, contentFields, className: options.className };
      let updates: Record<string, unknown> = {};
      const notes: string[] = [];
      // Fields of an embedded page, at any depth (".CookingDetails.CookingTime", ".A.B.C"): each page's class is read
      // from its property rule, level by level, and the field is copied from the innermost class's own Edit view with
      // the full path, the way App Studio adds them (Add → <page> → Fields).
      const classes = new Map<string, Promise<string>>([['', Promise.resolve(options.className)]]);
      const classOf = (path: string): Promise<string> => {
        if (!classes.has(path)) classes.set(path, (async () => {
          const dot = path.lastIndexOf('.');
          const parent = await classOf(dot < 0 ? '' : path.slice(0, dot));
          if (!parent) return '';
          const prop = await findRule(call, 'Rule-Obj-Property', parent, path.slice(dot + 1), options.branch);
          if (!prop) return '';
          const { fields } = parseRuleText(await call('get-rule', { key: prop.insKey, detail: 'full' }));
          // Only a single embedded page has one value per field; a list (PageList, e.g. .Recipe on Recipe Capture)
          // needs a table or repeating view, so its fields are left for App Studio.
          return fields.pyPropertyMode && fields.pyPropertyMode !== 'Page' ? '' : fields.pyPageClass ?? '';
        })());
        return classes.get(path)!;
      };
      // Properties placed as Pega's fields in this run (their conditions went in with their new entries).
      let placedNow = new Set<string>();
      if (options.template) {
        // A template with Pega fields: place each field in its region, copied from the case type's Edit view
        // (Pega's own entry for that property), so App Studio shows it as a field row with its gear.
        // Only regions of fields (and Pega's own controls, a property-bound map): a bound display (metric, progress…)
        // also has a "(.Property)" region, but the template draws the display, never that region, so a field placed
        // there would be invisible and hidden from the view's other fields too (audit P11).
        const wanted = placeableFieldRegions(options.template.properties, options.design);
        // Regions of layouts published as one Pega group ("<heading> (Pega group)"), by the layout they stand for.
        const groupRegions = pegaGroupRegions(options.template.properties, options.design);
        const prefill: Record<string, ViewFieldEntry> = {};
        const notFound: string[] = [];
        // Fields this same run creates first: a preview cannot find them yet, the run then places them (live 2026-12-29).
        const afterCreate: string[] = [];
        // The view's pages shown as Pega's own embedded form (read for a guarded redesign only).
        const forms = options.guard ? embeddedFormPages(view.pxViewMetadata) : new Set<string>();
        // A field the published form would draw itself cannot sit in such a form: Pega draws that one whole (live 2027-01-01).
        const refused = embeddedDrawn(options.design, forms);
        if (refused) throw new Error(refused);
        const fromDefinition: string[] = [];
        const idLabels: string[] = [];
        if (wanted.size || groupRegions.size) {
          const edit = await findRule(call, 'Rule-UI-View', options.className, 'pyEdit', options.branch);
          // Pega's own field for each property from the case type's Edit view; one the Edit view lacks is taken from
          // this step's view when Pega's field is already there (App Studio put it there: same shape, same class).
          const entries = viewFieldEntries(viewText);
          for (const [property, entry] of edit ? viewFieldEntries(await call('get-rule', { key: edit.insKey, detail: 'full' })) : []) {
            // The Edit view's entry wins, unless it was read without its Table columns and the step's own is whole.
            // A guarded redesign keeps the step's own field (its own conditions, plan 3a rule 3).
            if (options.guard && entries.has(property)) continue;
            if (!(entry.content[COLUMNS_DROPPED] && entries.has(property) && !entries.get(property)!.content[COLUMNS_DROPPED])) entries.set(property, entry);
          }
          const pages = new Map<string, Promise<Map<string, ViewFieldEntry>>>();
          const pageEntries = (page: string) => {
            if (!pages.has(page)) pages.set(page, (async () => {
              const pageClass = await classOf(page);
              const pageEdit = pageClass ? await findRule(call, 'Rule-UI-View', pageClass, 'pyEdit', options.branch) : undefined;
              const own = pageEdit ? viewFieldEntries(await call('get-rule', { key: pageEdit.insKey, detail: 'full' })) : new Map<string, ViewFieldEntry>();
              return new Map([...own].map(([leaf, entry]) => [`${page}.${leaf}`, embeddedFieldEntry(entry, page, pageClass)]));
            })());
            return pages.get(page)!;
          };
          // A property on no view: read its rule (in the case class, or the page's class for ".Page.Leaf").
          const definitionEntry = async (property: string): Promise<{ entry?: ViewFieldEntry; reason?: string }> => {
            const dot = property.lastIndexOf('.');
            const owner = dot < 0 ? options.className : await classOf(property.slice(0, dot));
            if (!owner) return { reason: 'its page is a list or is not in Pega' };
            const row = await propertyRow(call, owner, property.slice(dot + 1));
            if (!row) return { reason: 'not in Pega' };
            return propertyFieldEntry(property, owner, parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' })).fields);
          };
          // One of Pega's own fields for a property, set up like the design's field (settings, conditions, Display as).
          const fieldEntry = async (property: string): Promise<ViewFieldEntry | undefined> => {
            const dot = property.lastIndexOf('.');
            let entry = dot < 0 ? entries.get(property) : (await pageEntries(property.slice(0, dot))).get(property);
            if (!entry) {
              // No view has Pega's field for it yet: built from the property's own definition (its type), the way
              // Pega's authoring guide shapes each field type (propertyFieldEntry).
              const built = await definitionEntry(property);
              if (!built.entry && dry && propertyAreas.has(`property:${property}`)) {
                // The run's own check on the rule it will have written (live 2027-01-01: the preview promised a true/false field).
                const content = run.planned.get(property);
                const after = content ? propertyFieldEntry(property, options.className, { pyPropertyMode: 'String', ...Object.fromEntries(Object.entries(content).filter(([, value]) => typeof value === 'string')) as Record<string, string> }) : {};
                if (after.reason) notFound.push(`${property} (${after.reason})`); else afterCreate.push(property);
                return undefined;
              }
              if (!built.entry) { notFound.push(built.reason ? `${property} (${built.reason})` : property); return undefined; }
              entry = built.entry;
              fromDefinition.push(property);
            }
            // A field Pega has no control for: shown with the Field component the publish added (Display as).
            const node = displayAsFieldNodes(options.design).find(item => propertyName(item) === property);
            const key = node ? displayAsKey(options.template!.componentKey, node) : '';
            const shown = key ? { meta: { ...entry.meta, type: key }, content: { ...entry.content, pyComponentName: key } } : entry;
            // With "rules as Pega conditions" ticked, the design's rules go onto Pega's own field (its gear conditions).
            const designed = flatten(options.design.root).find(item => (pegaFieldKinds.has(item.kind) || displayAsFieldKinds.has(item.kind)) && propertyName(item) === property);
            // A rich-text design shows Pega's field as its rich text editor (Display as), not the Edit view's text area
            // (seen live on 26.1.1: pyDescription arrived as a plain TextArea).
            // Rich text is one of Pega's own controls (not in pegaFieldKinds): look it up by its property.
            const rich = flatten(options.design.root).some(item => item.kind === 'richtext' && propertyName(item) === property);
            // Pega's guide keeps RichText in the paragraph class (rules-rule-ui-view/examples/pyContent/richtext).
            let drawn = rich && shown.meta.type !== 'RichText' ? { meta: { ...shown.meta, type: 'RichText' }, content: { ...shown.content, pyComponentName: 'RichText', pxObjClass: 'Pega-UI-Content-Field-Text-Paragraph' } } : shown;
            // A multi-select or checkbox group design shows Pega's list Data Reference that way (the Edit view's may be a Table).
            const list = flatten(options.design.root).find(item => (item.kind === 'multiselect' || item.kind === 'checkboxgroup') && propertyName(item) === property);
            if (list) {
              drawn = asListDisplay(drawn, list.kind, String(list.options?.labelProperty ?? ''));
              // A Table's display field is often the record key (Recipe Capture's RecipePhotos: .RecipePhotos.pyGUID):
              // as a combobox or checkbox group each choice then shows its GUID (seen live on 26.1.1, 2026-11-30).
              const shownField = String(drawn.meta.config?.displayField ?? '');
              if (/(^|\.)pyGUID$/.test(shownField)) idLabels.push(property);
            }
            // Still a Table read without its columns: the studio cannot copy those, so the developer places it.
            if (drawn.content[COLUMNS_DROPPED]) { notFound.push(`${property} (shown as a table in Pega's views: add it in App Studio)`); return undefined; }
            // A map bound to this property shows Pega's Location field read-only (its map), not as an input.
            if (flatten(options.design.root).some(item => item.kind === 'map' && propertyName(item) === property)) {
              // Only Pega's Location field draws a map; anything else is left for the developer (checklist).
              if (drawn.meta.type !== 'Location') { notFound.push(`${property} (Pega's field for it is ${drawn.meta.type}, not a Location field: choose a Location property for the map)`); return undefined; }
              drawn = { meta: { ...drawn.meta, config: { ...(drawn.meta.config ?? {}), readOnly: true } }, content: { ...drawn.content, pyReadOnlyOption: 'always', pyReadOnly: 'true' } };
            }
            // Its settings (required, helper text) always; its conditions only with "rules as Pega conditions" ticked.
            // A layout's "shown when" goes onto the fields inside it too (Pega knows only the field's own conditions).
            const effective = designed ? { ...designed, rules: withLayoutVisibility(options.design.root, designed.id) } : undefined;
            // A guarded redesign moves the field as it is: no settings or conditions from the design (plan 3a rule 3).
            if (options.guard) return drawn;
            return effective ? withFieldRules(drawn, options.conditions ? effective : { ...effective, rules: undefined }) : drawn;
          };
          // A guarded redesign moves only the view's own fields: a field of a page the view shows as Pega's embedded
          // form stays in that form, which the template draws whole in the page's first region (studio-export
          // fieldsToMove). Placing it as a field of its own would add it to the view (plan 3a rule 3).
          const inForm = new Map<string, string[]>();
          const keptInForm = (property: string) => {
            const page = formPageOf(property, forms);
            if (page) inForm.set(page, [...(inForm.get(page) ?? []), property]);
            return !!page;
          };
          for (const [region, property] of wanted) {
            if (keptInForm(property)) continue;
            const entry = await fieldEntry(property);
            if (entry) prefill[region] = entry;
          }
          // A layout as Pega's own Group: its heading, collapsible, its "shown when" (with its layouts') as the group's
          // visibility (only with "Add field conditions"), and Pega's fields inside with their own conditions.
          for (const [region, layout] of groupRegions) {
            const members: ViewFieldEntry[] = [];
            for (const member of flatten(layout).filter(item => item.id !== layout.id && !isContainer(item))) {
              if (keptInForm(propertyName(member))) continue;
              const entry = await fieldEntry(propertyName(member));
              if (entry) members.push(entry);
            }
            if (members.length) prefill[region] = groupEntry(layout, members, options.className, options.conditions ? withLayoutVisibility(options.design.root, layout.id)?.visible : undefined);
          }
          if (inForm.size) notes.push(`kept in Pega's embedded form${inForm.size === 1 ? '' : 's'} ${[...inForm.keys()].map(page => `.${page}`).join(', ')} (drawn whole where the design puts ${inForm.size === 1 ? 'its' : 'their'} first field): ${[...inForm.values()].flat().map(property => `.${property}`).join(', ')}`);
        }
        const { problem, placed, reset, keptBindings, ...change } = templateViewUpdate(view, options.template, prefill, { resetSettings: options.resetSettings === true });
        placedNow = placedProperties(placed.map(name => prefill[name]));
        const helperNote = helperTextNote(options.design, placedNow);
        if (helperNote) notes.push(helperNote);
        if (problem) throw new Error(problem);
        const { renewed, left, ...withRenewed } = renewCompanions({ pxViewMetadata: change.pxViewMetadata, pyContent: change.pyContent }, decodeToon(viewText).pyContent, prefill, options.template.componentKey);
        Object.assign(change, withRenewed);
        updates = change; notes.push(`uses ${options.template.componentKey}`);
        if (renewed.length) notes.push(`${renewed.map(property => `.${property}`).join(', ')} now shown with this release's own part`);
        if (left.length) notes.push(`NOTE, left as they are, shown with another part than this release's: ${left.join(', ')}. To change one: App Studio, the field's gear, Display as`);
        if (reset.length) notes.push(`settings reset to the design (${reset.length}): ${reset.slice(0, 12).join('; ')}${reset.length > 12 ? '…' : ''}`);
        if (keptBindings.length) notes.push(`NOTE, property bindings kept from the view (${keptBindings.length}): ${keptBindings.join('; ')}. Tick "Reset the template's settings to the design" to use the design's`);
        if (placed.length) notes.push(`placed ${placed.length} field${placed.length === 1 ? '' : 's'} in their regions`);
        // Preview: which of the view's own fields would then show twice (removed after the write, see below).
        const before = parseViewMeta(view.pxViewMetadata);
        const earlier = (before.children ?? []).filter(child => child.type === 'Region' && child.name === 'Fields').flatMap(region => (region.children ?? []).map(fieldPropertyOf)).filter(property => property && placed.some(name => fieldPropertyOf(prefill[name].meta) === property));
        if (earlier.length && dry) notes.push(`then removes the earlier copies of ${earlier.map(property => `.${property}`).join(', ')} from "Additional fields"`);
        const kept = Object.keys(prefill).length - placed.length;
        if (kept && renewed.length) notes.push('the fields already in place keep their place and settings');
        else if (kept) notes.push(`${kept} region${kept === 1 ? ' already had its field' : 's already had their fields'}, left as they were`);
        if (fromDefinition.length) notes.push(`Pega's field built from the property's own type (no view had it yet): ${fromDefinition.map(property => `.${property}`).join(', ')}`);
        if (afterCreate.length) notes.push(`then places the new field${afterCreate.length === 1 ? '' : 's'} ${afterCreate.map(property => `.${property}`).join(', ')}, once created`);
        if (notFound.length) notes.push(`not in a view to copy from and not built from its type, add in App Studio: ${notFound.join(', ')}`);
        if (idLabels.length) notes.push(`${idLabels.map(property => `.${property}`).join(', ')} show${idLabels.length === 1 ? 's' : ''} each record's key as its label: set the part's Label property in the studio (or a readable "Display field" in the field's gear in App Studio)`);
      }
      if (!options.conditions) {
        // Only fields that Set up places as Pega's own fields: the template applies the rules of the ones it draws.
        const placedAsPega = new Set(options.template ? placeableFieldRegions(options.template.properties, options.design).values() : []);
        const exposed = flatten(options.design.root).filter(node => fieldKinds.has(node.kind) && placedAsPega.has(propertyName(node)) && node.required && withLayoutVisibility(options.design.root, node.id)?.visible);
        if (exposed.length) notes.push(`"Add field conditions" is off: ${exposed.map(node => `.${propertyName(node)}`).join(', ')} ${exposed.length > 1 ? 'are' : 'is'} required but Pega's field does not get the "shown when" it has in the design, so Pega shows it (and asks for it) even when the design hides it`);
      }
      if (options.conditions) {
        const { update, applied, missing, stale, kept, changed, noEntry, groups } = viewConditionUpdate({ ...view, pxViewMetadata: (updates.pxViewMetadata as string | undefined) ?? view.pxViewMetadata }, options.design, placedNow);
        if (update) {
          updates.pxViewMetadata = update.pxViewMetadata;
          // Merge the content-list options into the template's region patch (same positions; {} = unchanged).
          if (update.pyContent) {
            const base = (updates.pyContent as Record<string, unknown>[] | undefined) ?? [];
            updates.pyContent = mergeContentPatches(base, update.pyContent);
          }
          notes.push(`conditions on ${[...new Set(applied)].join(', ')}`);
        }
        if (missing.length) notes.push(`not in the view: ${missing.join(', ')} (the form applies their rules itself)`);
        const uncombined = flatten(options.design.root).filter(node => fieldKinds.has(node.kind) && layoutVisibilityProblem(options.design.root, node.id));
        if (uncombined.length) notes.push(`${uncombined.map(node => `.${propertyName(node)}`).join(', ')}: ${layoutVisibilityProblem(options.design.root, uncombined[0].id)}; simplify the layout's condition or set it on the field`);
        if (noEntry.length) notes.push(`not changed, their entry in the view's content list was not found (Pega would ignore the condition): ${noEntry.join(', ')} — set them with the field's gear in App Studio`);
        if (groups.length) notes.push(`field group${groups.length > 1 ? 's' : ''} placed earlier, "shown when" not changed: ${groups.join('; ')} — change it with the group's gear in App Studio`);
        if (kept.length) notes.push(`kept, a When rule set in Pega (the studio never replaces those): ${kept.join('; ')}`);
        if (changed.length) notes.push(`replaced (old → new): ${changed.join('; ')}`);
        if (stale.length) notes.push(`left as they are, check in App Studio (the design has no such condition now; remove it there if the studio set it): ${stale.join(', ')}`);
      }
      if (options.template || options.conditions) {
        // Properties the design only reads (rules, {.Property} text, data page parameters) and the view has no field for:
        // added as hidden fields, so they are in the step's data (probe 7: without one Pega leaves the property out;
        // with one the data has it and Submit accepts it). Only properties Pega has (a field bound to a missing
        // property makes Pega refuse the whole Submit, audit P4); a nested one only under single embedded pages.
        const inView = viewPropertySet((updates.pxViewMetadata as string | undefined) ?? view.pxViewMetadata, (updates.pxContextMetadata as string | undefined) ?? view.pxContextMetadata);
        const lowerInView = new Set([...inView].map(item => item.toLowerCase()));
        const reads = designReadProperties(options.design).filter(item => !lowerInView.has(item.property.toLowerCase()));
        const hidden: { property: string; promptClass: string; reasons: string[] }[] = [];
        const notAdded: string[] = [];
        for (const item of reads) {
          // The case's own facts (pzInsKey, pyID, pyStatusWork…) come from the case info in every runtime
          // (StudioData CASE_INFO_FIELDS, the exported app's stepContext): no field needed.
          if (CASE_INFO_NAMES.has(item.property)) continue;
          try {
            const dot = item.property.lastIndexOf('.');
            const owner = dot < 0 ? options.className : await classOf(item.property.slice(0, dot));
            if (!owner) { notAdded.push(`.${item.property} (its page is a list or is not in Pega)`); continue; }
            const leaf = item.property.slice(dot + 1);
            const row = await propertyRow(call, owner, leaf);
            if (!row) { notAdded.push(`.${item.property} (not in Pega)`); continue; }
            // Only a text value: the shape probe 7 proved (a hidden TextInput on a Text property; live 26.1). A list or
            // page cannot sit in a text field (probe 5E: Pega refuses text against a page), and other types are unchecked.
            const { fields } = parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' }));
            if (fields.pyPropertyMode === 'String' && (fields.pyStringType ?? 'Text') === 'Text') hidden.push({ ...item, promptClass: owner });
            else notAdded.push(`.${item.property} (type ${fields.pyStringType || fields.pyPropertyMode || 'unknown'}: only text properties are added as hidden fields; add it to the view in App Studio)`);
          } catch (error) { notAdded.push(`.${item.property} (could not be checked: ${error instanceof Error ? error.message : String(error)})`); }
        }
        if (hidden.length) {
          const { update, problem } = hiddenFieldsUpdate({ ...view, pxViewMetadata: (updates.pxViewMetadata as string | undefined) ?? view.pxViewMetadata }, hidden, updates.pyContent as unknown[] | undefined);
          if (update) {
            Object.assign(updates, update);
            notes.push(`adds hidden field${hidden.length === 1 ? '' : 's'} so the step's data has ${hidden.length === 1 ? 'it' : 'them'} (Pega leaves a property without a field out): ${hidden.map(item => `.${item.property} (${item.reasons.join('; ')})`).join(', ')}`);
          } else notes.push(`not added as hidden fields, ${problem}: ${hidden.map(item => `.${item.property}`).join(', ')} — the design reads ${hidden.length === 1 ? 'it' : 'them'}, so add ${hidden.length === 1 ? 'it' : 'them'} to the view in App Studio (field → Visibility: Never)`);
        }
        if (notAdded.length) notes.push(`read by the design but not added as hidden fields: ${notAdded.join(', ')}; in Pega ${notAdded.length === 1 ? 'it reads' : 'they read'} as empty`);
      }
      if (options.banner) {
        // Pega's own step banner: only pointing the view at an existing Dynamic Text rule (the tool cannot create one).
        const found = parseResults(await call('search', { searchText: options.banner, ruleType: 'Rule-UI-Paragraph', pageSize: '20' }))
          .find(entry => (entry.item ?? '').toLowerCase() === options.banner!.toLowerCase() && inHierarchy((entry.insName ?? '').split('!')[0], options.className));
        if (!found) notes.push(`no Dynamic Text rule named ${options.banner} for this case type yet: create it first (see the checklist), then run Set up again`);
        else if (fields.pyInstructions === options.banner && fields.pyInstructionsOption === 'overridden') { notes.push(`already shows ${options.banner} as its instructions`); run.bannerLinked = true; }
        else {
          Object.assign(updates, bannerViewUpdate({ pxViewMetadata: (updates.pxViewMetadata as string | undefined) ?? view.pxViewMetadata, pxContextMetadata: (updates.pxContextMetadata as string | undefined) ?? view.pxContextMetadata }, options.banner));
          notes.push(`shows ${options.banner} as the step's instructions`);
        }
      }
      if (!Object.keys(updates).length) report({ label: `View ${row.ruleName}`, status: 'skipped', detail: notes.join('; ') || 'Nothing to change.' });
      else if (dry) {
        // A guarded redesign's preview runs the guard's own check on this update, so preview and apply agree (review r3 3).
        const refused = options.guard ? updateProblem(updates, decodeToon(viewText) as Record<string, unknown>) : '';
        if (refused) report({ label: `View ${row.ruleName}`, status: 'failed', detail: `Would not change in a redesign run: ${refused}.` });
        // The same branch check as the apply (read-only), so a refusal shows in the preview.
        else try { report({ label: `View ${row.ruleName}`, status: 'planned', area: 'view', needs: [...propertyAreas], detail: `Would change: ${notes.join('; ')} (branch ${await branchFor(row.ruleSet)}).` }); }
        catch (error) { report({ label: `View ${row.ruleName}`, status: 'failed', detail: `Would not change: ${error instanceof Error ? error.message : String(error)}` }); }
      }
      else {
        const branch = await branchFor(row.ruleSet);
        await useBranch(branch);
        const check = await checkedWrite(call, 'update-rule', { key: row.insKey, branchID: branch, changeDescription: `Formfetti: ${notes[0] ?? 'view update'}`.slice(0, 200), listUpdateMode: 'patch', updates: JSON.stringify(updates) },
          { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: updates, branch, key: row.insKey });
        if (options.banner && updates.pyInstructions === options.banner) run.bannerLinked = true;
        const outcome = checkOutcome(check);
        // A view that did not save as sent stops what comes after (server checks, flow action, case page).
        if (outcome.status === 'failed' && !run.stopped) run.stopped = `View ${row.ruleName}: ${check.problems.join('; ')}`;
        // Fields the view already had stay in the template's "Additional fields" next to the copies just placed in the
        // design's regions: a second write, read from Pega again, removes the earlier copies (duplicateFieldsUpdate).
        if (options.template && outcome.status !== 'failed') {
          // The key the write landed on (an update of a base view makes the branch copy under a new key; review
          // 2026-12-11): reading the base view would find no duplicates and leave them.
          const viewKey = check.key || row.insKey;
          const dup = duplicateFieldsUpdate(await call('get-rule', { key: viewKey, detail: 'full' }));
          if (dup.update) {
            const second = await checkedWrite(call, 'update-rule', { key: viewKey, branchID: branch, changeDescription: 'Formfetti: earlier copies of placed fields removed from Additional fields', listUpdateMode: 'patch', listUpdateModeOverrides: JSON.stringify({ 'pyContent.pyContent': 'replace' }), updates: JSON.stringify(dup.update) },
              { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: dup.update, branch, key: viewKey });
            const list = dup.removed.map(property => `.${property}`).join(', ');
            notes.push(checkOutcome(second).status === 'failed' ? `could not remove the earlier copies of ${list} from "Additional fields" (${second.problems.join('; ')}): remove them there in App Studio` : `removed the earlier copies of ${list} from "Additional fields"`);
          } else if (dup.problem) notes.push(dup.problem);
        }
        report({ label: `View ${row.ruleName}`, status: outcome.status, area: 'view', detail: `${notes.join('; ')} (branch ${branch}). ${outcome.note}` });
      }
    } catch (error) {
      if (!dry && !run.stopped) run.stopped = `View ${options.viewName}: ${error instanceof Error ? error.message : String(error)}`;
      report({ label: `View ${options.viewName}`, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
    }
  }
}

/** Step 3: server-side checks (the studio's validate rule on the step's flow action). */
async function setupValidation(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, branchFor, useBranch, stopNote, ticked, untickedNote, propertyAreas } = run;
  // 3: server-side checks.
  if (run.stopped && options.validation) report({ label: 'Validate rule', status: 'skipped', detail: stopNote() });
  else if (!dry && !ticked('validation') && options.validation) report({ label: 'Validate rule', status: 'skipped', detail: untickedNote('the server checks') });
  else if (options.validation) {
    try {
      const validations = designValidations(options.design, options.operatorGated);
      const actionName = options.flowActionName || options.viewName;
      const studioName = ruleName(`StudioChecks ${options.viewName}`);
      // The flow action's own validate rule now (Pega allows one; others are chained from it via pyAddValidates,
      // authoring skill rules-rule-obj-validate). Set up never replaces a rule it did not create.
      const flowAction = await findRule(call, 'Rule-Obj-FlowAction', options.className, actionName, options.branch);
      // Unreadable: treated as possibly someone else's (never attached blindly).
      let unread = '';
      let attached = '';
      if (flowAction) {
        try { attached = String(parseRuleText(await call('get-rule', { key: flowAction.insKey, detail: 'full' })).fields.pyValidateActivity ?? '').trim(); }
        catch (error) { unread = error instanceof Error ? error.message : String(error); }
      }
      const someoneElses = attached && attached !== studioName ? attached : '';
      // The studio's own rule, read before it is replaced or detached: a developer may have chained rules to it
      // (pyAddValidates) or added rows for other properties, since it holds the flow action's one slot (audit A4).
      const studioRow = await findRule(call, 'Rule-Obj-Validate', options.className, studioName, options.branch);
      let additions = '';
      if (studioRow) {
        try { additions = developerAdditions(await call('get-rule', { key: studioRow.insKey, detail: 'full' })); }
        catch (error) { additions = `content that could not be read (${error instanceof Error ? error.message : String(error)})`; }
      }
      if (!validations.length) {
        if (attached === studioName && flowAction && additions) report({ label: `Flow action ${flowAction.ruleName}`, status: 'todo', area: 'validation', detail: `Still validates with ${studioName}: the design has no checks left, but the rule has ${additions}, so it stays attached. Remove it in Dev Studio when those are not needed.` });
        else if (attached === studioName && flowAction) {
          // The design has no checks any more: the studio's rule is detached, so its old checks stop applying.
          if (dry) report({ label: `Flow action ${flowAction.ruleName}`, status: 'planned', area: 'validation', detail: `Would stop validating with ${studioName}: the design has no required fields or value checks any more.` });
          else {
            const branch = await branchFor(flowAction.ruleSet);
            await useBranch(branch);
            const check = await checkedWrite(call, 'update-rule', { key: flowAction.insKey, branchID: branch, changeDescription: `Formfetti: ${studioName} detached (no checks left)`, updates: JSON.stringify({ pyValidateActivity: '' }) },
              { ruleType: 'Rule-Obj-FlowAction', className: options.className, name: flowAction.ruleName, sent: { pyValidateActivity: '' }, branch, key: flowAction.insKey });
            const outcome = checkOutcome(check);
            if (outcome.status === 'failed' && !run.stopped) run.stopped = `Flow action ${flowAction.ruleName}: ${check.problems.join('; ')}`;
            report({ label: `Flow action ${flowAction.ruleName}`, status: outcome.status, area: 'validation', detail: `No longer validates with ${studioName} (the design has no checks left; the rule stays in branch ${branch}, unused). ${outcome.note}` });
          }
        } else report({ label: 'Validate rule', status: 'skipped', detail: 'The design has no required fields or value checks.' });
      } else {
        const name = ruleName(`StudioChecks ${options.viewName}`);
        const content = validateRule({ className: options.className, name, label: `Studio checks: ${options.viewName}`, description: `Checks designed in Formfetti (${options.design.name}).`, validations });
        await useBranch(options.branch);
        const existing = await findRule(call, 'Rule-Obj-Validate', options.className, name, options.branch);
        const chainSteps = (own: string) => `Flow action ${actionName} already validates with ${own} (not created by the studio): it is left as it is. To run the studio's checks too, open ${own} in Dev Studio → its validation column → "Call additional validate rules" (pyAddValidates) → add ${name} → Save in your branch.`;
        if (existing && additions) {
          report({ label: `Validate rule ${name}`, status: 'todo', area: 'validation', detail: `Not replaced: it has ${additions}, which the studio did not write. Replacing it would drop them for the design's ${validations.length} check${validations.length === 1 ? '' : 's'}; update it in Dev Studio, or remove them and run Set up again.` });
        } else if (dry) {
          const action = flowAction;
          report({ label: `Validate rule ${name}`, status: 'planned', area: 'validation', needs: [...propertyAreas], detail: `Would ${existing ? 'update' : 'create'} it with ${validations.length} check${validations.length === 1 ? '' : 's'} (${[...new Set(validations.map(item => item.label))].join(', ')}) and ${!action ? `attach it by hand: no flow action named ${actionName}` : someoneElses ? `not attach it: ${chainSteps(someoneElses)}` : unread ? `not attach it: the flow action's current validate rule could not be read (${unread})` : await branchFor(action.ruleSet).then(() => `validate flow action ${action.ruleName} with it`, error => `not attach it: ${error instanceof Error ? error.message : String(error)}`)} (branch ${options.branch}).` });
        } else {
        let check: WriteCheck;
        let savedIn = options.branch;
        if (existing) {
          const { pyActivityName: _n, pyClassName: _c, pyActivityType: _t, ...updates } = content;
          // Saved in the chosen branch (copied there by Pega when it lives elsewhere), the preference set alike (writes need both).
          const existingBranch = await branchFor(existing.ruleSet);
          await useBranch(existingBranch);
          savedIn = existingBranch;
          check = await checkedWrite(call, 'update-rule', { key: existing.insKey, branchID: existingBranch, changeDescription: 'Formfetti: field checks updated', listUpdateMode: 'replace', updates: JSON.stringify(updates) },
            { ruleType: 'Rule-Obj-Validate', className: options.className, name, sent: updates, branch: existingBranch, key: existing.insKey });
        } else {
          check = await checkedWrite(call, 'create-rule', { ruleType: 'Rule-Obj-Validate', branchID: options.branch, ruleSet: appRuleSet, changeDescription: 'Formfetti: field checks', content: JSON.stringify(content) },
            { ruleType: 'Rule-Obj-Validate', className: options.className, name, sent: content, branch: options.branch });
          // The hand-over lists every rule the run created, whichever step made it (F3).
          if (check.key) run.created.push(check.key);
        }
        const outcome = checkOutcome(check);
        if (outcome.status === 'failed' && !run.stopped) run.stopped = `Validate rule ${name}: ${check.problems.join('; ')}`;
        report({ label: `Validate rule ${name}`, status: outcome.status, area: 'validation', detail: `${validations.length} check${validations.length === 1 ? '' : 's'}: ${[...new Set(validations.map(item => item.label))].join(', ')} (branch ${savedIn}). ${outcome.note}` });
        const action = flowAction;
        if (run.stopped) report({ label: `Flow action ${action?.ruleName ?? actionName}`, status: 'skipped', detail: `${name} was not attached. ${stopNote()}` });
        else if (!action) report({ label: `Flow action ${actionName}`, status: 'failed', detail: `No flow action named ${actionName}; attach ${name} under Validation on the step's flow action.` });
        else if (someoneElses) report({ label: `Flow action ${action.ruleName}`, status: 'todo', area: 'validation', detail: chainSteps(someoneElses) });
        else if (unread) report({ label: `Flow action ${action.ruleName}`, status: 'failed', detail: `Could not read its current validate rule (${unread}), so ${name} was not attached (it might replace yours). Check Validation on the flow action and attach it there, or run Set up again.` });
        else {
          // Its own step: a failure here is reported under the flow action, the validate rule above stays done.
          try {
            const branch = await branchFor(action.ruleSet);
            await useBranch(branch);
            const attach = await checkedWrite(call, 'update-rule', { key: action.insKey, branchID: branch, changeDescription: `Formfetti: validate with ${name}`, updates: JSON.stringify({ pyValidateActivity: name }) },
              { ruleType: 'Rule-Obj-FlowAction', className: options.className, name: action.ruleName, sent: { pyValidateActivity: name }, branch, key: action.insKey });
            const attached = checkOutcome(attach);
            if (attached.status === 'failed' && !run.stopped) run.stopped = `Flow action ${action.ruleName}: ${attach.problems.join('; ')}`;
            report({ label: `Flow action ${action.ruleName}`, status: attached.status, area: 'validation', detail: `Validates with ${name} (branch ${branch}). ${attached.note}` });
          } catch (error) {
            if (!run.stopped) run.stopped = `Flow action ${action.ruleName}: ${error instanceof Error ? error.message : String(error)}`;
            report({ label: `Flow action ${action.ruleName}`, status: 'failed', detail: `${name} was saved but not attached: ${error instanceof Error ? error.message : String(error)}` });
          }
        }
        }
      }
    } catch (error) {
      if (!dry && !run.stopped) run.stopped = `Validate rule: ${error instanceof Error ? error.message : String(error)}`;
      report({ label: 'Validate rule', status: 'failed', detail: error instanceof Error ? error.message : String(error) });
    }
  }
}

/** Step 4: Pega's auto-save for the case type (read only). */
async function checkAutoSave(run: SetupRun): Promise<void> {
  const { call, options, report } = run;
  // 4: Pega's auto-save for the whole case type (26.1): read only. The case type rule (Rule-Obj-CaseType) is not in the
  // rule types Pega's authoring tool supports ("Any rule type not listed here cannot be authored or modified",
  // $SK/AGENTS.md:167-209), so Set up only reports whether pyEnableFormAutoSave is on and leaves the change to App Studio
  //.
  if (options.autoSave) {
    const label = 'Auto-save';
    try {
      const note = 'Pega saves the form only on steps whose assignment offers a save action.';
      const row = await findRule(call, 'Rule-Obj-CaseType', options.className, 'pyDefault', options.branch);
      const { fields } = row ? parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' })) : { fields: {} as Record<string, string> };
      if (fields.pyEnableFormAutoSave === 'true') report({ label, status: 'skipped', detail: `Already on for ${options.className}. ${note}` });
      else report({ label, status: 'todo', detail: autoSaveChecklist(options.className, !!row) });
    } catch (error) { report({ label, status: 'todo', detail: `${autoSaveChecklist(options.className, false)} (Could not read the case type: ${error instanceof Error ? error.message : String(error)}.)` }); }
  }
}

/** Step 5: Pega's own widgets in the case page's Utilities. */
/** Properties a view shows as editable fields: Pega's own fields (a value "@P .X" not read-only) and the template's
 *  drawn fields (a "<prefix>Value" setting "@P .X" whose "<prefix>ReadOnly" is not true). */
export function editableInView(viewMetadata: string): Set<string> {
  const editable = new Set<string>();
  let meta: unknown;
  try { meta = JSON.parse(viewMetadata); } catch { return editable; }
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const item = node as { config?: Record<string, unknown>; children?: unknown[] };
    const config = item.config ?? {};
    if (typeof config.value === 'string' && config.value.startsWith('@P .') && config.readOnly !== true && config.displayMode !== 'DISPLAY_ONLY') editable.add(config.value.slice(3));
    for (const [key, value] of Object.entries(config)) {
      if (key.endsWith('Value') && key !== 'value' && typeof value === 'string' && value.startsWith('@P .') && config[`${key.slice(0, -5)}ReadOnly`] !== true) editable.add(value.slice(3));
    }
    (item.children ?? []).forEach(walk);
  };
  walk(meta);
  return editable;
}


/**
 * One PegaUnit test per rule of the screen (backlog "Product extensions" 4): the When rules the design names that were
 * already in Pega (new ones get theirs as they are created, setupWhenRules), each tested against the design's own
 * condition, the same way and from the same guide (rules-rule-test-unit-case/examples/when-rule-test, Decision assertion).
 * A test that fails says the rule does not answer as the design expects. Each is a change of its own in the preview
 * (area test:<name>), written only when ticked, into the test ruleset the person names, then the branch's tests run.
 * The validate rule gets no PegaUnit test: Pega's test guide has no rule-under-test block for Rule-Obj-Validate.
 */
async function setupRuleTests(run: SetupRun): Promise<void> {
  const { call, options, report, dry, testsAllowed, stopNote, ticked, guideProblem, testRule } = run;
  if (!options.conditions || !options.tests || !options.testRuleSet) return;
  for (const { name, condition, node, row } of run.existingWhens) {
    const label = `Test for When rule ${name}`;
    const area = `test:${name}` as SetupArea;
    try {
      if (!testsAllowed) continue; // the "PegaUnit tests" row already says why (the test ruleset's branch ruleset is missing)
      // The test is written on the case type class; a When rule of a parent class is left alone (Pega's example tests a
      // rule of the test's own class).
      if (row.className && row.className.toLowerCase() !== options.className.toLowerCase()) { report({ label, status: 'todo', detail: `Not added: ${name} is a rule of ${row.className}, not of ${options.className}, so the studio does not write its test. Test it with Pega's own test tools.` }); continue; }
      const purpose = `TC_${name}`.slice(0, 64);
      const tests = parseRuleRows(await call('list-rules', { ruleType: 'Rule-Test-Unit-Case', className: options.className, ruleName: purpose, pageSize: 100 })).filter(entry => entry.ruleName.toLowerCase() === purpose.toLowerCase());
      if (tests.length) { report({ label, status: 'skipped', detail: `${name} already has a test (${purpose}); the studio never replaces it.` }); continue; }
      if (!condition) { report({ label, status: 'todo', detail: `Not added: ${node} uses ${name}, but the design has no condition saying what the rule should answer. Give the part that condition too, or test the rule in Pega.` }); continue; }
      const rows = whenTestRows(condition);
      if (!rows) { report({ label, status: 'todo', detail: `Not added. ${NO_WHEN_TEST}` }); continue; }
      const types = await textPropertiesProblem(call, options.className, rows);
      if (types) { report({ label, status: 'todo', detail: `Not added: ${types}.` }); continue; }
      const examples = whenTestExamples(rows);
      const guide = await guideProblem(examples);
      if (guide) { report({ label, status: 'todo', detail: `Not added: ${guide}.` }); continue; }
      const cases = rows.map(item => `${item.inputs.map(([property, value]) => `${property} "${value}"`).join(', ')} → ${item.result}`).join('; ');
      if (dry) { report({ label, status: 'planned', area, detail: `Would add the PegaUnit test ${purpose} in ${options.testRuleSet} (branch ${options.branch}). It runs the existing When rule ${name} (used by ${node}) and expects: ${cases}. Then the branch's tests run. Pega's guide: ${examples.join(', ')}.` }); continue; }
      if (!ticked(area)) { report({ label, status: 'skipped', detail: run.untickedNote('this test') }); continue; }
      if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); continue; }
      const tested = await testRule(whenRuleTest({ className: options.className, name, condition }), label, `Formfetti: test When rule ${name}`);
      report({ label, status: tested.failed ? 'failed' : 'done', area, detail: `${tested.note}${tested.failed ? ` If this test is the one failing, ${name} does not answer as the design's condition expects (${cases}): check the rule or the design.` : ''}` });
    } catch (error) {
      if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
      report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
    }
  }
  // The server checks (validate rule): no documented PegaUnit shape, so a checklist line instead of a guess.
  if (options.validation && designValidations(options.design, options.operatorGated).length) report({ label: 'Test for the server checks', status: 'todo', detail: 'No PegaUnit test is added for the validate rule: Pega\'s test guide (rules-rule-test-unit-case) has no rule-under-test block for validate rules (Rule-Obj-Validate). Check it with a Pega application test, or submit the step with a wrong value and see Pega refuse it.' });
}
/** The data transforms a flow action's form refresh runs (pxFARefreshSettingsOfView[].pyDataTransform). */
export function refreshTransformsOf(ruleText: string): string[] {
  const start = ruleText.search(/^pxFARefreshSettingsOfView\[/m);
  if (start < 0) return [];
  const block = ruleText.slice(start).split(/\n(?=\S)/)[0];
  return [...new Set([...block.matchAll(/pyDataTransform: ([A-Za-z]\w*)/g)].map(match => match[1]))];
}

/**
 * Behaviour switch "When this field changes, refresh the form" (Product extension 2): each field's data transform
 * becomes a form refresh condition of the step's flow action, Pega's way (authoring skill
 * rules-rule-obj-flowaction/references/constellation-assignment-preview: pxFARefreshSettingsOfView, "On field value
 * change (while user is on form)"). The data transform must exist already (Set up does not write data transforms for
 * this); entries the studio did not make are never dropped or changed (src/behaviour.ts refreshSettingsUpdate).
 */
async function setupFormRefresh(run: SetupRun): Promise<void> {
  const { call, options, report, dry, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  if (!options.formRefresh) return;
  const wanted = designFormRefreshes(options.design);
  if (!wanted.length) return;
  const label = 'Form refresh when a field changes';
  if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); return; }
  try {
    const actionName = options.flowActionName || options.viewName;
    const action = await findRule(call, 'Rule-Obj-FlowAction', options.className, actionName, options.branch);
    if (!action) { report({ label, status: 'todo', detail: `No flow action named ${actionName} on ${options.className}, so the form refresh was not added. The studio never creates flow actions.` }); return; }
    // Each data transform must exist where the case type finds it (its own class or a class it inherits from).
    const missing: string[] = [];
    for (const name of [...new Set(wanted.map(item => item.transform))]) {
      const rows = parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Model', ruleName: name, ownership: 'stack', pageSize: 100 }))
        .filter(row => row.ruleName.toLowerCase() === name.toLowerCase() && row.className && inHierarchy(row.className, options.className));
      if (!rows.length) missing.push(name);
    }
    const without = wanted.filter(item => missing.includes(item.transform));
    if (missing.length) report({ label: `${label}: data transform not found`, status: 'todo', detail: `Pega has no data transform ${missing.join(', ')} on ${options.className} or a class it inherits from, so ${without.map(item => `${item.label} (.${item.property})`).join(', ')} ${without.length === 1 ? 'gets' : 'get'} no form refresh. Create the data transform in Pega first (Dev Studio: Create, Data Model, Data Transform), or correct the name in the field's Behaviour.` });
    const usable = wanted.filter(item => !missing.includes(item.transform));
    if (!usable.length) return;
    const actionText = await call('get-rule', { key: action.insKey, detail: 'full' });
    const { entries, readable } = refreshSettingsOf(actionText);
    if (!readable) { report({ label, status: 'todo', detail: `Could not read ${action.ruleName}'s form refresh conditions as a list, so nothing was added (the studio never writes over entries it cannot read). Add them in App Studio: ${action.ruleName}, Form refresh conditions: ${usable.map(item => `.${item.property} runs ${item.transform}`).join(', ')}.` }); return; }
    const plan = refreshSettingsUpdate(entries, usable);
    for (const { wanted: item, current } of plan.conflicts) report({ label: `${label}: .${item.property}`, status: 'todo', detail: `${action.ruleName} already refreshes the form with ${current} when .${item.property} changes (not changed by the studio). To run ${item.transform} instead, change it in App Studio: ${action.ruleName}, Form refresh conditions.` });
    if (!plan.update) { if (plan.present.length) report({ label, status: 'skipped', detail: `${action.ruleName} already refreshes the form for ${plan.present.map(item => `.${item.property} (${item.transform})`).join(', ')}.` }); return; }
    const what = plan.added.map(item => `.${item.property} runs ${item.transform}`).join(', ');
    const kept = entries.length ? ` Its ${entries.length} existing condition${entries.length === 1 ? '' : 's'} stay as they are.` : '';
    if (dry) { report({ label, status: 'planned', area: 'formrefresh', detail: `Would add form refresh conditions to ${action.ruleName}: when the field changes, ${what} while the form is open.${kept} Branch ${options.branch}.` }); return; }
    if (!ticked('formrefresh')) { report({ label, status: 'skipped', detail: untickedNote('the form refresh') }); return; }
    const branch = await branchFor(action.ruleSet);
    await useBranch(branch);
    // update-rule's positional patch: existing entries are sent as {} (kept as they are), the new ones go at the end.
    const check = await checkedWrite(call, 'update-rule', { key: action.insKey, branchID: branch, changeDescription: `Formfetti: form refresh ${what}`.slice(0, 200), listUpdateMode: 'patch', updates: JSON.stringify(plan.update) },
      { ruleType: 'Rule-Obj-FlowAction', className: options.className, name: action.ruleName, sent: {}, branch, key: action.insKey });
    // readBack compares top-level values only: the list is checked here, entry by entry, from the same read-back.
    const after = refreshSettingsOf(check.text);
    const lost = entries.filter(entry => !after.entries.some(item => sameRefresh(item, entry)));
    const absent = plan.added.filter(item => !after.entries.some(entry => sameRefresh(entry, { property: `.${item.property}`, transform: item.transform })));
    const problems = [...check.problems, ...(absent.length ? [`not read back: ${absent.map(item => `.${item.property} runs ${item.transform}`).join(', ')}`] : []), ...(lost.length ? [`existing conditions no longer read back: ${lost.map(item => `${item.property} runs ${item.transform}`).join(', ')}`] : [])];
    const outcome = checkOutcome({ ...check, problems });
    if (outcome.status === 'failed') { run.stopped = `Flow action ${action.ruleName}: ${problems.join('; ')}`; report({ label, status: 'failed', detail: outcome.note }); return; }
    report({ label, status: outcome.status, area: 'formrefresh', detail: `${action.ruleName} now refreshes the form: when the field changes, ${what} (branch ${branch}). ${outcome.note}` });
  } catch (error) {
    if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
    report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
  }
}
const sameRefresh = (a: { property: string; transform: string }, b: { property: string; transform: string }) =>
  a.property.replace(/^\./, '').toLowerCase() === b.property.replace(/^\./, '').toLowerCase() && a.transform.toLowerCase() === b.transform.toLowerCase();

/** The design's sections as Pega's own Groups on the step's own form (form-sections.ts; sectionGroupsUpdate). A write of its
 *  own after the view's other changes, read from Pega again, as the region's content list is rebuilt whole. */
async function setupSections(run: SetupRun): Promise<void> {
  const { call, options, report, dry, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  if (!options.sections || options.template) return;
  const label = 'Sections as Pega groups';
  if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); return; }
  try {
    const row = await findRule(call, 'Rule-UI-View', options.className, options.viewName, options.branch);
    if (!row) { report({ label, status: 'todo', detail: `No view named ${options.viewName} in ${options.className} itself.` }); return; }
    const { update, grouped, problem } = sectionGroupsUpdate(await call('get-rule', { key: row.insKey, detail: 'full' }), options.design, options.className);
    if (problem) { report({ label, status: 'todo', area: 'sections', detail: `Not grouped: ${problem}.` }); return; }
    if (!update) { report({ label, status: 'skipped', detail: 'None of the design\'s sections holds a field of this view.' }); return; }
    const what = `${grouped.length} collapsible group${grouped.length === 1 ? '' : 's'} (${grouped.join(', ')}) around the view's own fields, in Pega's order`;
    if (dry) { report({ label, status: 'planned', area: 'sections', detail: `Would put ${what} on ${row.ruleName} (branch ${await branchFor(row.ruleSet)}).` }); return; }
    if (!ticked('sections')) { report({ label, status: 'skipped', detail: untickedNote('the sections') }); return; }
    const branch = await branchFor(row.ruleSet);
    await useBranch(branch);
    const check = await checkedWrite(call, 'update-rule', { key: row.insKey, branchID: branch, changeDescription: `Formfetti: sections as Pega groups (${grouped.join(', ')})`.slice(0, 200), listUpdateMode: 'replace', updates: JSON.stringify(update) },
      { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: update, branch, key: row.insKey });
    const outcome = checkOutcome(check);
    if (outcome.status === 'failed' && !run.stopped) run.stopped = `${label}: ${check.problems.join('; ')}`;
    report({ label, status: outcome.status, area: 'sections', detail: `${row.ruleName} now shows ${what} (branch ${branch}). ${outcome.note}` });
  } catch (error) {
    if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
    report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
  }
}

/** The design's screens as Pega's multi-step form (form-sections.ts splitIntoScreens; screenSplitPlan). Runs after the
 *  sections (it moves their Groups): creates each screen's view and flow action, adds the screens to the step's screen
 *  flow after the step, then takes the moved Groups off the step's view. Proven live 2026-12-11 (DriverAndVehicle). */
async function setupScreens(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  if (!options.screens || options.template) return;
  const label = "Screens (Pega's multi-step form)";
  if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); return; }
  try {
    const actionName = options.flowActionName || options.viewName;
    const row = await findRule(call, 'Rule-UI-View', options.className, options.viewName, options.branch);
    if (!row) { report({ label, status: 'todo', detail: `No view named ${options.viewName} in ${options.className} itself.` }); return; }
    const { screens, first, kept, problem } = screenSplitPlan(await call('get-rule', { key: row.insKey, detail: 'full' }), options.design, options.className);
    const keptNote = kept.length ? ` Stays on the first screen (a section that is not one of Pega's embedded forms): ${kept.join(', ')}.` : '';
    if (problem) { report({ label, status: 'todo', area: 'screens', detail: `Not split: ${problem}.${keptNote}` }); return; }
    if (!screens.length || !first) { report({ label, status: 'skipped', detail: `No screen to add.${keptNote}` }); return; }
    // The step's screen flow: the flow of the case type that runs the step's flow action on a screen.
    const flows = parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Flow', className: options.className, pageSize: 100 }));
    let flowRow: (typeof flows)[number] | undefined;
    let flowText = '';
    for (const candidate of flows) {
      const text = await call('get-rule', { key: candidate.insKey, detail: 'full' });
      if (new RegExp(`pyFlowAction: ${actionName}\\b`).test(text)) { flowRow = candidate; flowText = text; break; }
    }
    if (!flowRow) { report({ label, status: 'todo', area: 'screens', detail: `No flow of ${options.className} runs ${actionName}: add the screens in App Studio (Case Designer → the step → Multi-step form).` }); return; }
    const workType = options.className.split('-').pop() ?? '';
    const flow = screenFlowUpdate(flowText, actionName, screens, workType);
    if (flow.problem) { report({ label, status: 'todo', area: 'screens', detail: `Not split: ${flow.problem}.` }); return; }
    const what = screens.map(screen => `"${screen.title}" (${screen.name}: ${screen.meta.map(node => String(node.config?.heading ?? '').replace(/^@L\s*/, '')).join(', ')})`).join('; ');
    if (dry) { report({ label, status: 'planned', area: 'screens', detail: `Would add ${screens.length} screen${screens.length === 1 ? '' : 's'} after ${actionName} in ${flowRow.ruleName}: ${what}. Each gets its own view and flow action; ${options.viewName} keeps the rest (branch ${options.branch}).${keptNote}` }); return; }
    if (!ticked('screens')) { report({ label, status: 'skipped', detail: untickedNote('the screens') }); return; }
    await useBranch(options.branch);
    const done: string[] = [];
    // Every write's check: the row is "done" only when each one is (a warning or review finding on a new screen's view
    // or flow action leaves it for a developer, as on the other steps).
    const checks: ReturnType<typeof checkOutcome>[] = [];
    for (const screen of screens) {
      for (const [ruleType, content] of [['Rule-UI-View', screenViewContent(screen, options.className)], ['Rule-Obj-FlowAction', screenFlowActionContent(screen, options.className)]] as const) {
        const existing = await findRule(call, ruleType, options.className, screen.name, options.branch);
        if (existing) {
          // Only the screen's own view counts as "already there": a view of that name holding other content is someone
          // else's, and the flow must not be routed to it (review 2026-12-11).
          if (ruleType === 'Rule-UI-View') {
            const text = await call('get-rule', { key: existing.insKey, detail: 'full' });
            const headings = screen.meta.map(node => String(node.config?.heading ?? ''));
            if (!headings.every(heading => text.includes(heading.replace(/"/g, '\\"')) || text.includes(heading))) {
              report({ label, status: 'todo', area: 'screens', detail: `A view named ${screen.name} already exists in ${options.className} with other content, so the screen "${screen.title}" was not added. Rename that view or the section, then run Set up again.` });
              return;
            }
          }
          done.push(`${screen.name} (${ruleType === 'Rule-UI-View' ? 'view' : 'flow action'} already there)`);
          continue;
        }
        const created = await checkedWrite(call, 'create-rule', { ruleType, branchID: options.branch, ruleSet: appRuleSet, changeDescription: `Formfetti: screen ${screen.title} of ${options.viewName}`.slice(0, 200), content: JSON.stringify(content) },
          { ruleType, className: options.className, name: screen.name, sent: content, branch: options.branch });
        if (created.key) run.created.push(created.key);
        const outcome = checkOutcome(created);
        if (outcome.status === 'failed') { run.stopped = `${label}: ${created.problems.join('; ')}`; report({ label, status: 'failed', detail: `${ruleType} ${screen.name}: ${created.problems.join('; ')}` }); return; }
        if (outcome.status === 'todo') checks.push({ ...outcome, note: `${ruleType} ${screen.name}: ${outcome.note}` });
      }
    }
    if (flow.updates) {
      const branch = await branchFor(flowRow.ruleSet);
      await useBranch(branch);
      const wrote = await checkedWrite(call, 'update-rule', { key: flowRow.insKey, branchID: branch, changeDescription: `Formfetti: ${screens.length} screen(s) after ${actionName}`.slice(0, 200), updates: JSON.stringify(flow.updates) },
        { ruleType: 'Rule-Obj-Flow', className: options.className, name: flowRow.ruleName, sent: flow.updates, branch, key: flowRow.insKey });
      const outcome = checkOutcome(wrote);
      if (outcome.status === 'failed') { run.stopped = `${label}: ${wrote.problems.join('; ')}`; report({ label, status: 'failed', detail: `Flow ${flowRow.ruleName}: ${wrote.problems.join('; ')}` }); return; }
      if (outcome.status === 'todo') checks.push({ ...outcome, note: `Flow ${flowRow.ruleName}: ${outcome.note}` });
    }
    const viewBranch = await branchFor(row.ruleSet);
    await useBranch(viewBranch);
    const trimmed = await checkedWrite(call, 'update-rule', { key: row.insKey, branchID: viewBranch, changeDescription: `Formfetti: sections moved to the step's other screens`, listUpdateMode: 'replace', updates: JSON.stringify(first) },
      { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: first, branch: viewBranch, key: row.insKey });
    const outcome = checkOutcome(trimmed);
    if (outcome.status === 'failed' && !run.stopped) run.stopped = `${label}: ${trimmed.problems.join('; ')}`;
    const status = outcome.status === 'failed' ? 'failed' : outcome.status === 'todo' || checks.length ? 'todo' : outcome.status;
    report({ label, status, area: 'screens', detail: `${actionName} now has ${screens.length + 1} screens in ${flowRow.ruleName}: ${what}.${done.length ? ` Already there: ${done.join(', ')}.` : ''}${keptNote} ${outcome.note}${checks.length ? ` ${checks.map(check => check.note).join(' ')}` : ''}` });
  } catch (error) {
    if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
    report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
  }
}

async function setupSubmitFields(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  // '26.1 Additional Submit Fields (Constellation 101, Pega staff; Pega's flowaction skill names the field): values that
  // form refresh sets in properties the view does not show as editable are submitted only when a declaration data
  // transform lists them. Never an editable field (it is submitted already); never someone else's transform replaced.
  if (!options.submitFields) return;
  const label = 'Values set by form refresh';
  if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); return; }
  try {
    const actionName = options.flowActionName || options.viewName;
    const action = await findRule(call, 'Rule-Obj-FlowAction', options.className, actionName, options.branch);
    if (!action) { report({ label, status: 'todo', detail: `No flow action named ${actionName}.` }); return; }
    const actionText = await call('get-rule', { key: action.insKey, detail: 'full' });
    const fields = parseRuleText(actionText).fields;
    if (!('pyAdditionalSubmitFieldsDataTransform' in fields)) { report({ label, status: 'skipped', detail: `${action.ruleName} has no "Properties to submit" setting (Pega '26.1 and later).` }); return; }
    const transforms = refreshTransformsOf(actionText);
    if (!transforms.length) { report({ label, status: 'skipped', detail: `${action.ruleName} has no form refresh conditions, so nothing is set by refresh.` }); return; }
    const targets: string[] = [];
    for (const transform of transforms) {
      // Where the case type finds it: its own class or one it inherits from, as the form refresh step looks it up
      // (review 2026-12-11: an inherited refresh transform was reported as unreadable).
      const row = (await findRule(call, 'Rule-Obj-Model', options.className, transform, options.branch))
        ?? parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Model', ruleName: transform, ownership: 'stack', pageSize: 100 }))
          .find(item => item.ruleName.toLowerCase() === transform.toLowerCase() && item.className && inHierarchy(item.className, options.className));
      if (!row) { report({ label, status: 'todo', detail: `Could not read the refresh data transform ${transform}; declare its values by hand if the step needs them.` }); return; }
      targets.push(...setTargetsOf(await call('get-rule', { key: row.insKey, detail: 'full' })));
    }
    const view = await findRule(call, 'Rule-UI-View', options.className, options.viewName, options.branch);
    const editable = view ? editableInView(parseRuleText(await call('get-rule', { key: view.insKey, detail: 'full' })).fields.pxViewMetadata ?? '') : new Set<string>();
    const declare = [...new Set(targets)].filter(property => !editable.has(property.replace(/\(1\)/g, '')) && SUBMIT_FIELD_PATH.test(property));
    if (!declare.length) { report({ label, status: 'skipped', detail: `Form refresh (${transforms.join(', ')}) sets only fields the step shows as editable: they are submitted already.` }); return; }
    const name = ruleName(`StudioSubmitFields ${actionName}`);
    const current = String(fields.pyAdditionalSubmitFieldsDataTransform ?? '').trim();
    if (current && current !== name) { report({ label, status: 'todo', area: 'submitfields', detail: `${action.ruleName} already submits through ${current} (not created by the studio). Add ${declare.join(', ')} to it: one Set step each, the property as Target and "" as Source.` }); return; }
    const what = `${declare.join(', ')} (set by ${transforms.join(', ')}, not editable in ${options.viewName})`;
    if (dry) { report({ label, status: 'planned', area: 'submitfields', detail: `Would create the data transform ${name} declaring ${what}, and set it as ${action.ruleName}'s "Properties to submit" (branch ${options.branch}).` }); return; }
    if (!ticked('submitfields')) { report({ label, status: 'skipped', detail: untickedNote('the submitted values') }); return; }
    const existing = await findRule(call, 'Rule-Obj-Model', options.className, name, options.branch);
    // Each write's check (warnings, rule review, values read back only in another form) and where it was saved: the row
    // is "done" only when every write is (F2), and names the branches the rules really are in.
    const outcomes: ReturnType<typeof checkOutcome>[] = [];
    let transformBranch = existing ? branchOfRuleSet(existing.ruleSet) || options.branch : options.branch;
    let actionBranch = branchOfRuleSet(action.ruleSet) || '';
    if (existing) {
      const declared = setTargetsOf(await call('get-rule', { key: existing.insKey, detail: 'full' }));
      const missing = declare.filter(property => !declared.includes(property));
      if (missing.length) { report({ label, status: 'todo', area: 'submitfields', detail: `${name} exists without ${missing.join(', ')}: add a Set step each (Target the property, Source "").` }); return; }
    } else {
      const content = submitFieldsTransform({ className: options.className, name, label: `Studio: submit ${actionName}`, properties: declare });
      await useBranch(options.branch);
      const created = await checkedWrite(call, 'create-rule', { ruleType: 'Rule-Obj-Model', branchID: options.branch, ruleSet: appRuleSet, changeDescription: `Formfetti: values set by form refresh on ${actionName}`, content: JSON.stringify(content) },
        { ruleType: 'Rule-Obj-Model', className: options.className, name, sent: content, branch: options.branch });
      if (created.key) run.created.push(created.key);
      const outcome = checkOutcome(created);
      if (outcome.status === 'failed') { run.stopped = `Data transform ${name}: ${created.problems.join('; ')}`; report({ label, status: 'failed', detail: `${name}: ${created.problems.join('; ')}` }); return; }
      outcomes.push(outcome);
      transformBranch = options.branch;
    }
    if (current !== name) {
      const branch = await branchFor(action.ruleSet);
      await useBranch(branch);
      const attach = await checkedWrite(call, 'update-rule', { key: action.insKey, branchID: branch, changeDescription: `Formfetti: submit values set by form refresh (${name})`, updates: JSON.stringify({ pyAdditionalSubmitFieldsDataTransform: name }) },
        { ruleType: 'Rule-Obj-FlowAction', className: options.className, name: action.ruleName, sent: { pyAdditionalSubmitFieldsDataTransform: name }, branch, key: action.insKey });
      const outcome = checkOutcome(attach);
      if (outcome.status === 'failed') { run.stopped = `Flow action ${action.ruleName}: ${attach.problems.join('; ')}`; report({ label, status: 'failed', detail: attach.problems.join('; ') }); return; }
      outcomes.push(outcome);
      actionBranch = branch;
    }
    const status = outcomes.some(outcome => outcome.status === 'todo') ? 'todo' : 'done';
    const where = actionBranch && actionBranch !== transformBranch ? `${name} in branch ${transformBranch}, ${action.ruleName} in branch ${actionBranch}` : `branch ${transformBranch}`;
    report({ label, status, area: 'submitfields', detail: `${action.ruleName} now submits ${what} through ${name} (${where}).${outcomes.length ? ` ${outcomes.map(outcome => outcome.note).join(' ')}` : ''}` });
  } catch (error) {
    if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
    report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * "Announce list changes" (Product extension 2): a post-processing activity on the step's flow action that calls Pega's
 * own pxC11NPublishDatapageUpdate for each data page, so screens open elsewhere read those lists again after a submit
 * (Pega pushes DATAPAGE_UPDATED only when the app announces it: live probes 2026-12-07 night, 3 and 6). One activity
 * per flow action, made by the studio; a flow action that already runs another post-processing activity is never
 * changed (the checklist says what to add to it). Pega flags every activity with a maintainability guardrail warning
 * ("Activity use"); the preview says so.
 */
async function setupAnnounce(run: SetupRun): Promise<void> {
  const { call, options, report, dry, appRuleSet, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  const pages = [...new Set((options.announce ?? []).map(page => page.trim()).filter(Boolean))];
  if (!pages.length) return;
  const label = 'Announce list changes';
  if (run.stopped) { report({ label, status: 'skipped', detail: stopNote() }); return; }
  const wrong = pages.filter(page => !DATA_PAGE_NAME.test(page));
  if (wrong.length) { report({ label, status: 'todo', detail: `Not a data page name: ${wrong.join(', ')} (Pega's data pages start with D_). Nothing was announced.` }); return; }
  try {
    const actionName = options.flowActionName || options.viewName;
    const action = await findRule(call, 'Rule-Obj-FlowAction', options.className, actionName, options.branch);
    if (!action) { report({ label, status: 'todo', detail: `No flow action named ${actionName} on ${options.className}, so nothing announces the lists. The studio never creates flow actions.` }); return; }
    const fields = parseRuleText(await call('get-rule', { key: action.insKey, detail: 'full' })).fields;
    const name = ruleName(`StudioAnnounce ${actionName}`);
    const current = String(fields.pyLocalActionActivity ?? '').trim();
    const list = pages.join(', ');
    if (current && current !== name) { report({ label, status: 'todo', area: 'announce', detail: `${action.ruleName} already runs ${current} after the step is submitted (not made by the studio, so not changed). Add one step per list to it: Call pxC11NPublishDatapageUpdate with datapageName ${list}.` }); return; }
    const existing = await findRule(call, 'Rule-Obj-Activity', options.className, name, options.branch);
    const announced = existing ? announcedPagesOf(await call('get-rule', { key: existing.insKey, detail: 'full' })) : [];
    const missing = pages.filter(page => !announced.includes(page));
    if (existing && missing.length) { report({ label, status: 'todo', area: 'announce', detail: `${name} exists and announces ${announced.join(', ') || 'nothing'}; add a step for ${missing.join(', ')} (Call pxC11NPublishDatapageUpdate, datapageName the list).` }); return; }
    if (existing && current === name) { report({ label, status: 'skipped', detail: `${action.ruleName} already announces ${list} after a submit (${name}).` }); return; }
    if (dry) { report({ label, status: 'planned', area: 'announce', detail: `Would create the activity ${name} (Pega's pxC11NPublishDatapageUpdate for ${list}) and run it after ${action.ruleName} is submitted (post-processing), so lists of ${list} in screens open elsewhere read again (branch ${options.branch}). Pega marks every activity with a maintainability guardrail warning ("Activity use").` }); return; }
    if (!ticked('announce')) { report({ label, status: 'skipped', detail: untickedNote('the list announcement') }); return; }
    if (!existing) {
      const content = announceActivity({ className: options.className, name, label: `Studio: announce ${list}`, dataPages: pages });
      await useBranch(options.branch);
      // Pega stores the data page as a quoted literal: the steps are checked below (announcedPagesOf), not by readBack.
      const created = await checkedWrite(call, 'create-rule', { ruleType: 'Rule-Obj-Activity', branchID: options.branch, ruleSet: appRuleSet, changeDescription: `Formfetti: announce ${list} after ${actionName}`.slice(0, 200), content: JSON.stringify(content) },
        { ruleType: 'Rule-Obj-Activity', className: options.className, name, sent: { pyLabel: content.pyLabel }, branch: options.branch });
      if (created.key) run.created.push(created.key);
      const lost = pages.filter(page => !announcedPagesOf(created.text).includes(page));
      const problems = [...created.problems, ...(lost.length ? [`steps not read back for ${lost.join(', ')}`] : [])];
      const outcome = checkOutcome({ ...created, problems });
      if (outcome.status === 'failed') { run.stopped = `Activity ${name}: ${problems.join('; ')}`; report({ label, status: 'failed', detail: `${name}: ${problems.join('; ')}` }); return; }
    }
    const branch = await branchFor(action.ruleSet);
    await useBranch(branch);
    const attach = await checkedWrite(call, 'update-rule', { key: action.insKey, branchID: branch, changeDescription: `Formfetti: announce ${list} after the step (${name})`.slice(0, 200), updates: JSON.stringify({ pyLocalActionActivity: name }) },
      { ruleType: 'Rule-Obj-FlowAction', className: options.className, name: action.ruleName, sent: { pyLocalActionActivity: name }, branch, key: action.insKey });
    const outcome = checkOutcome(attach);
    if (outcome.status === 'failed') { run.stopped = `Flow action ${action.ruleName}: ${attach.problems.join('; ')}`; report({ label, status: 'failed', detail: attach.problems.join('; ') }); return; }
    report({ label, status: outcome.status, area: 'announce', detail: `${action.ruleName} now announces ${list} after it is submitted (${name}, branch ${branch}). ${outcome.note}` });
  } catch (error) {
    if (!dry && !run.stopped) run.stopped = `${label}: ${error instanceof Error ? error.message : String(error)}`;
    report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) });
  }
}

async function setupCaseWidgets(run: SetupRun): Promise<void> {
  const { call, options, report, dry, branchFor, useBranch, stopNote, ticked, untickedNote } = run;
  // 5: Pega's own widgets in the case page's Utilities: both views App Studio writes, or neither.
  if (options.caseWidgets) {
    const { widgets: wanted, others } = designCaseWidgets(options.design);
    if (run.stopped && wanted.length) report({ label: 'Case page widgets', status: 'skipped', detail: stopNote() });
    else if (!dry && !ticked('casepage') && wanted.length) report({ label: 'Case page widgets', status: 'skipped', detail: untickedNote('the case page') });
    const widgets = run.stopped || (!dry && !ticked('casepage')) ? [] : wanted;
    const label = 'Case page widgets';
    if (widgets.length) {
      try {
        const plans: { row: NonNullable<Awaited<ReturnType<typeof findRule>>>; result: ReturnType<typeof caseUtilitiesUpdate> }[] = [];
        const problems: string[] = [];
        for (const [viewName, region] of [['pyDetails', 'Utilities'], ['pyUtilities', 'A']] as const) {
          const row = await findRule(call, 'Rule-UI-View', options.className, viewName, options.branch);
          if (!row || row.className.toLowerCase() !== options.className.toLowerCase()) { problems.push(`${options.className} has no ${viewName} view of its own`); continue; }
          const text = await call('get-rule', { key: row.insKey, detail: 'full' });
          const { fields } = parseRuleText(text);
          const result = caseUtilitiesUpdate({ pxViewMetadata: fields.pxViewMetadata ?? '', pxContextMetadata: fields.pxContextMetadata, pxDependencies: fields.pxDependencies, content: contentListOf(text), className: options.className }, widgets, region);
          if (result.reason) problems.push(`${viewName}: ${result.reason}`);
          else plans.push({ row, result });
        }
        const added = [...new Set(plans.flatMap(plan => plan.result.added))];
        // Pega's "Widgets in Constellation": Case hierarchy is not shown on mobile.
        const mobileNote = added.includes(caseUtilityOf.casehierarchy.label) ? ' Pega does not show Case hierarchy on mobile.' : '';
        if (problems.length) report({ label, status: 'todo', detail: `Not written: ${problems.join('; ')}. Add them by hand: ${caseUtilitiesSteps(options.className, widgets)}` });
        else if (!added.length) report({ label, status: 'skipped', detail: `The case page already has ${widgets.map(widget => widget.label).join(', ')}.` });
        else if (dry) {
          const previewBranches: string[] = [];
          for (const plan of plans) previewBranches.push(await branchFor(plan.row.ruleSet));
          report({ label, status: 'planned', area: 'casepage', detail: `Would add Pega's ${added.join(', ')} to the case page's Utilities (pyDetails and pyUtilities, branch ${[...new Set(previewBranches)].join(', ')}).${mobileNote}` });
        }
        else {
          const branches: string[] = [];
          const checks: ReturnType<typeof checkOutcome>[] = [];
          // Every branch resolved before the first write: both views or neither (branchFor may refuse one).
          const targets = new Map<string, string>();
          for (const { row, result } of plans) if (result.update) targets.set(row.insKey, await branchFor(row.ruleSet));
          for (const { row, result } of plans) {
            if (!result.update) continue;
            const branch = targets.get(row.insKey)!;
            await useBranch(branch);
            const check = await checkedWrite(call, 'update-rule', { key: row.insKey, branchID: branch, changeDescription: `Formfetti: case page widgets ${result.added.join(', ')}`.slice(0, 200), listUpdateMode: 'patch', updates: JSON.stringify(result.update) },
              { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: result.update, branch, key: row.insKey });
            checks.push(checkOutcome(check));
            branches.push(`${row.ruleName} in ${branch}`);
          }
          const worst = checks.some(item => item.status === 'failed') ? 'failed' : checks.some(item => item.status === 'todo') ? 'todo' : 'done';
          report({ label, status: worst, area: 'casepage', detail: `Added Pega's ${added.join(', ')} to the case page's Utilities (${branches.join(', ')}). Existing widgets kept as they were.${mobileNote} ${checks.map(item => item.note).join(' ')}` });
        }
      } catch (error) { report({ label, status: 'failed', detail: error instanceof Error ? error.message : String(error) }); }
    }
    if (others.length) report({ label: 'Other case widgets', status: 'todo', detail: `Pega's own case page has these; Set up does not write them:\n${others.map(line => `- ${line}`).join('\n')}` });
  }
}

/** Step 6 and the hand-over: Insights, the developer checklists and the rules created. */
async function reportChecklists(run: SetupRun): Promise<void> {
  const { call, options, report, created, missingProperties, missingPages } = run;
  // 6: existing Insights for the design's charts and KPIs: read only.
  const insightParts = options.insights ? designInsightParts(options.design) : [];
  if (insightParts.length) {
    try {
      const own = parseRuleRows(await call('list-rules', { ruleType: 'Rule-UI-Insight', className: options.className, pageSize: 100 }));
      const insights = own.length ? own : parseRuleRows(await call('list-rules', { ruleType: 'Rule-UI-Insight', pageSize: 100 }));
      report({ label: 'Insights', status: 'todo', detail: insightChecklist(options.className, insightParts, insights.filter(row => row.label), own.length > 0) });
    } catch (error) { report({ label: 'Insights', status: 'failed', detail: error instanceof Error ? error.message : String(error) }); }
  }
  if (missingProperties.length || missingPages.length) report({ label: 'Developer checklist', status: 'todo', detail: developerChecklist(options.className, missingProperties, missingPages) });
  const banner = designBanner(options.design);
  if (banner) {
    // Whether the rule is a banner already (pyIsBanner): read, never changed (the tool cannot write Dynamic Text rules).
    let state: BannerState = { ruleName: options.banner };
    if (options.banner) {
      try {
        const rows = parseResults(await call('search', { searchText: options.banner, ruleType: 'Rule-UI-Paragraph', pageSize: '20' })).filter(entry => (entry.item ?? '').toLowerCase() === options.banner!.toLowerCase() && entry.insKey);
        if (rows.length) {
          // A search hit may be a withdrawn or outdated version; with more than one, Pega's tool resolves the effective
          // one (get-rule-resolve-handle, its description: "Use this when search returns a withdrawn or outdated version").
          const text = rows.length > 1 ? await call('get-rule-resolve-handle', { pzInsKey: rows[0].insKey, detail: 'full' }) : await call('get-rule', { key: rows[0].insKey, detail: 'full' });
          const { fields } = parseRuleText(text);
          state = { ...state, exists: true, linked: run.bannerLinked, isBanner: fields.pyIsBanner === 'true', messageType: fields.pyMessageType || (fields.pyIsBanner === 'true' ? 'Information' : undefined) };
        }
      } catch { /* the checklist then lists every step */ }
    }
    report({ label: 'Step banner', status: state.linked && state.isBanner ? 'done' : 'todo', detail: bannerChecklist(banner, options.viewName, state) });
  }
  const unsubmitted = unsubmittedFieldsNote(options.design);
  if (unsubmitted) report({ label: 'Hidden or read-only values', status: 'todo', detail: unsubmitted });
  const info = additionalInfoChecklist(options.design, options.className);
  if (info) report({ label: 'More information (ⓘ)', status: 'todo', detail: info });
  const choices = choiceSourceNote(options.design);
  if (choices) report({ label: 'Choices from a data page', status: 'todo', detail: choices });
  const fieldGroups = fieldGroupChecklist(options.design, options.viewName);
  if (fieldGroups) report({ label: 'Field groups', status: 'todo', detail: fieldGroups });
  const editable = editableTableChecklist(options.design, options.viewName);
  if (editable) report({ label: 'Editable tables', status: 'todo', detail: editable });
  const bulk = bulkActionChecklist(options.design);
  if (bulk) report({ label: 'Bulk actions', status: 'todo', detail: bulk });
  const recordLayouts = recordChecklist(options.design);
  if (recordLayouts) report({ label: 'Record layouts', status: 'todo', detail: recordLayouts });
  // Hand-over: every rule created, by key (property-first-view-authoring.md AC4); review and merge stay with Pega's
  // branch management (methodology-rule-authoring SKILL.md:67-68).
  if (created.length) report({ label: 'Created in Pega', status: 'done', detail: `${created.length} new rule${created.length === 1 ? '' : 's'} in branch ${options.branch}:\n${created.map(key => `- ${key}`).join('\n')}\nReview and merge the branch with Pega's branch tools (App Studio → Branches).` });
}

/** The run's outcome recorded on the branch (SKILL.md:22-40). */
async function recordOutcome(run: SetupRun): Promise<void> {
  const { tool, options, steps, report, dry } = run;
  // Completion or a stop, recorded on the branch (SKILL.md:22-40): a milestone with what was checked, the task list
  // cleared (future notes kept); on a stop, the remaining tasks and the reason as a note for the next session.
  if (!dry && (run.wrote || run.planAdded)) {
    const remaining = (options.tasks ?? []).filter(task => !steps.some(step => step.label === task && (step.status === 'done' || step.status === 'todo')));
    const summary = `Formfetti Set up (${options.viewName}, ${new Date().toISOString().slice(0, 10)}): ${run.wrote} write${run.wrote === 1 ? '' : 's'}, top-level values of each read back with get-rule and reviewed with D_pxRuleReview; ${steps.filter(step => step.status === 'failed').length} failed, ${steps.filter(step => step.status === 'todo').length} left for a developer.`;
    // The task list goes back to the one read at the start (other sessions' tasks kept, the studio's plan taken off),
    // plus, on a stop, the studio's tasks still open. Never cut: a list too long to put back whole is left as it is.
    const taskList = run.planAdded ? [run.startTasks ?? '', ...(run.stopped ? remaining.map(task => `- ${task}`) : [])].filter(Boolean).join('\n') : null;
    const tooLong = taskList !== null && taskList.length > 4000;
    const tasks = taskList === null || tooLong ? {} : taskList ? { taskListOperation: 'replace', taskListContent: taskList } : { taskListOperation: 'clear' };
    if (tooLong) report({ label: 'Branch context', status: 'todo', detail: `Branch ${options.branch}'s task list is too long to put back as it was, so the studio's plan ("Formfetti Set up (${options.viewName})") is still on it: remove those lines in Pega's branch context.` });
    const update = run.stopped
      ? { branchID: options.branch, ...tasks, futureNotesOperation: 'append', futureNotesContent: `Formfetti Set up stopped: ${run.stopped}. Fix it, then run Set up again.`.slice(0, 4000) }
      : { branchID: options.branch, completedSummaryOperation: 'append', completedSummaryContent: summary.slice(0, 4000), ...tasks };
    try { await tool('run-data-page', { dataPage: 'D_pxUpdateBranchContext', dataPageType: 'page', payload: JSON.stringify(update) }); }
    catch (error) { report({ label: 'Branch context', status: 'skipped', detail: `The summary was not stored in branch ${options.branch} (Pega: “${pegaSaid(error)}”).` }); }
  }
}

/** Everything a Set up preview was made from (the dialog's fields and ticks, the design, the published template): a
 *  preview counts only while this is unchanged. */
/**
 * The Set up ticks after a change, with their sub-options following their parent: "With PegaUnit tests" sits under
 * "Data pages Pega does not have yet", so unticking that parent unticks it too (a live
 * finding: it stayed ticked). It stays offered while "Add field conditions" is on
 * (tests for new When rules), to be ticked again by choice.
 */
export function setupChoicesAfter<T extends { dataPages: boolean; tests: boolean }>(current: T, patch: Partial<T>): T {
  const next = { ...current, ...patch };
  if (patch.dataPages === false && current.dataPages && !('tests' in patch)) next.tests = false;
  return next;
}

export function setupFingerprint(choices: Record<string, unknown>, design: Design, componentKey: string, config: string, connection = ''): string {
  return JSON.stringify([choices, design, componentKey, config, connection]);
}

/** May the dialog apply? Only after a preview made from exactly the current fields and design, with at least one of
 *  its planned changes ticked. Without a preview nothing is ever written (setupInPega writes ticked areas only). */
export function canApply(preview: { key: string; steps: SetupStep[]; ticked: ReadonlySet<string> } | null, currentKey: string): boolean {
  if (!preview || preview.key !== currentKey) return false;
  const planned = new Set(preview.steps.filter(step => step.status === 'planned' && step.area).map(step => step.area!));
  return [...preview.ticked].some(area => planned.has(area as SetupArea));
}

/** The studio's local server as an AuthoringCall (local studio only). `application`: the connection's application
 *  alias; every call then runs in that application (the server switches Pega's tool to it and proves it first). */
export function localAuthoring(server: string, application = ''): AuthoringCall {
  return loggedAuthoring(async (name, args) => {
    const response = await fetch('/pega-authoring/call', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-studio-authoring': '1' }, body: authoringBody(server, name, args, application) });
    const body = await response.json().catch(() => ({})) as { text?: string; error?: string | boolean };
    rememberApplication(body);
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : `Pega’s authoring tool answered ${response.status}.`);
    if (body.error && authoringSignInPending(body.text ?? '')) throw new Error(SIGN_IN_PENDING);
    if (body.error) throw new Error((body.text ?? '').replace(/^Error[^:]*:\s*/i, '').slice(0, 600) || 'Pega refused the change.');
    return body.text ?? '';
  });
}

export async function authoringStatus(): Promise<{ java: number; root: string } | null> {
  try {
    const response = await fetch('/pega-authoring/status', { headers: { 'x-studio-authoring': '1' } });
    return response.ok ? await response.json() as { java: number; root: string } : null;
  } catch { return null; }
}

/** Regions Set up may fill with one of Pega's fields (pegaFieldRegions), without those of bound displays (metric,
 *  progress…): they carry a "(.Property)" label too, but the template draws the display and never that region, so a
 *  field there would be invisible and also hidden from the view's other fields (audit P11). */
export function placeableFieldRegions(properties: Parameters<typeof pegaFieldRegions>[0], design: Design): Map<string, string> {
  const byRegion = new Map(flatten(design.root).map(node => [slotNameOf(node.id), node]));
  return new Map([...pegaFieldRegions(properties)].filter(([region]) => {
    const node = byRegion.get(region);
    return !!node && (fieldKinds.has(node.kind) || pegaControlKinds.has(node.kind) || isPegaMap(node));
  }));
}

/** What a developer added to the studio's validate rule (from its get-rule text): chained validate rules, rows for
 *  properties the studio did not write, or a row count different from what the studio wrote — compared with the
 *  studio's own record in the rule's description (studioRowsNote), not with the current design, so removing a check
 *  from the design never looks like someone else's row. Rows are read in both of the tool's list forms. '' when the
 *  rule holds exactly what the studio wrote. A rule without the record (written before it existed): '' only when it
 *  has no chained rules (its rows are taken as the studio's own, as before). */
export function developerAdditions(ruleText: string): string {
  const chained = [...ruleText.matchAll(/pyAddValidates\[(\d+)\]/g)].reduce((most, match) => Math.max(most, Number(match[1])), 0);
  const unquote = (value: string) => value.trim().replace(/^"(.*)"$/, '$1').replace(/^\./, '');
  // Dash form: "pyPropertyName: .X" lines; table form: "pyValidations[N]{...,pyPropertyName,...}:" then N CSV rows.
  const rows: string[] = [...ruleText.matchAll(/pyPropertyName:\s*(\S+)/g)].map(match => unquote(match[1]));
  const lines = ruleText.split('\n');
  lines.forEach((line, index) => {
    const table = /^(\s*)pyValidations\[(\d+)\]\{([^}]*)\}:/.exec(line);
    if (!table) return;
    const column = table[3].split(',').indexOf('pyPropertyName');
    if (column < 0) return;
    for (const row of lines.slice(index + 1, index + 1 + Number(table[2]))) rows.push(unquote(csvRow(row.trim())[column] ?? ''));
  });
  const record = /Studio rows: (\d+) \(([^)]*)\)/.exec(ruleText);
  const written = new Set((record?.[2] ?? '').split(',').map(item => unquote(item).toLowerCase()).filter(Boolean));
  const foreign = record ? [...new Set(rows.filter(property => !written.has(property.toLowerCase())))] : [];
  const countDiffers = record ? rows.length !== Number(record[1]) && !foreign.length : false;
  return [
    chained ? `${chained} chained validate rule${chained === 1 ? '' : 's'}` : '',
    foreign.length ? `rows for ${foreign.map(property => `.${property}`).join(', ')}` : '',
    countDiffers ? `${rows.length} rows where the studio wrote ${record![1]}` : '',
  ].filter(Boolean).join(' and ');
}

/**
 * Shows a case property with your own component's published Field in one of Pega's own step views (Display as), in the
 * branch the person picks; Pega keeps drawing the rest of the form. `apply` false = preview only (reads, writes nothing).
 * The write goes the way Set up's are (F4): only into a branch the application has and a branch
 * ruleset that already exists (Pega would create one otherwise), with the branch preference set to it and put back after,
 * through checkedWrite (Pega's warnings, the rule found again by list-rules — an update of a base view makes the branch
 * copy under a new key —, read back and compared, Pega's rule review). The read-back must show the component on the
 * property's field. status: done, todo (written, but Pega warned or the read-back differs only in form) or failed.
 */
export async function placeFieldInPega(call: AuthoringCall, options: { className: string; viewName: string; property: string; componentKey: string; pegaType: import('./custom-components.ts').PegaPropertyType; branch: string; apply: boolean; /** Where the Field was published. */ publishedTo?: { ruleset?: string; rulesetVersion?: string }; /** Test scripts only: they place made-up component names. */ allowMissing?: boolean }):
  Promise<{ ok: boolean; text: string; status?: SetupStep['status'] }> {
  const property = options.property.replace(/^\./, '');
  const row = await findRule(call, 'Rule-UI-View', options.className, options.viewName, options.branch);
  if (!row) return { ok: false, text: `No view named ${options.viewName} in ${options.className} itself (the studio never edits an inherited view).` };
  if (options.apply && !options.branch.trim()) return { ok: false, text: 'Pick the branch the change goes into (the studio never creates branches).' };
  if (!options.allowMissing) try { await requireTemplate(call, options.componentKey, options.publishedTo); } catch (error) { return { ok: false, text: (error as Error).message }; }
  const prop = await findRule(call, 'Rule-Obj-Property', options.className, property, options.branch);
  const inherited = prop ? undefined : (parseRuleRows(await call('list-rules', { ruleType: 'Rule-Obj-Property', ruleName: property, pageSize: 50 })).find(item => item.ruleName.toLowerCase() === property.toLowerCase() && inHierarchy(item.className, options.className)));
  if (!prop && !inherited) return { ok: false, text: `.${property} is not a property of ${options.className} yet. Create it first (Set up does, for your own components' properties with a Pega type).` };
  const { fields, contentRegions, contentFields } = parseRuleText(await call('get-rule', { key: row.insKey, detail: 'full' }));
  const view = { pxViewMetadata: fields.pxViewMetadata ?? '', pxContextMetadata: fields.pxContextMetadata, contentRegions, contentFields, className: options.className };
  const template = fields.pyTemplateName ?? '';
  const plan = fieldDisplayUpdate(view, { property, componentKey: options.componentKey, pegaType: options.pegaType, promptClass: options.className });
  if (plan.problem) return { ok: false, text: `Not changed: ${plan.problem}.` };
  const where = `${options.viewName} (${template || 'its template'})`;
  if (plan.action === 'unchanged') return { ok: true, text: `.${property} on ${where} already shows ${options.componentKey}. Nothing to change.` };
  const what = plan.action === 'replaced' ? `Would show the .${property} field already on ${where} with ${options.componentKey} (its place and settings stay).` : `Would add .${property} at the end of the Fields region of ${where}, shown with ${options.componentKey}.`;
  const templateNote = /^[A-Za-z]+_[A-Za-z]+_[A-Za-z]+$/.test(template) ? ` The view uses the studio template ${template}: the field shows where that template draws its Fields region.` : '';
  if (!options.apply) return { ok: true, status: 'planned', text: `${what}${templateNote}` };
  const failed = (text: string) => ({ ok: false, status: 'failed' as const, text });
  const update = plan.update;
  if (!update) return failed('The studio found nothing to write for this field (no change planned), so nothing was changed.');
  const chosen = options.branch.trim();
  const app = await call('get-application', {});
  const before = preferenceOf(app);
  // The studio never creates branches or rulesets (as Set up): the branch must be the application's, and the view is
  // saved in the chosen one (Pega copies it there, pilot P-6) only when "<its base ruleset>_Branch_<branch>" exists.
  if (!before.branches.includes(chosen)) return failed(before.branches.length
    ? `Branch ${chosen} is not in the application. Use one it already has: ${before.branches.join(', ')}. The studio does not create branches or rulesets.`
    : 'The application has no development branch. Create one in Pega (App Studio → Branches) and name it here; the studio does not create branches or rulesets.');
  const own = branchOfRuleSet(row.ruleSet);
  const base = baseOfRuleSet(row.ruleSet);
  if (!base) return failed('Pega did not say which ruleset the view is in, so it was not changed (Pega could create a ruleset). Make this change in App Studio.');
  const otherBranch = otherBranchProblem(row.ruleSet, chosen, 'The view');
  if (otherBranch) return failed(otherBranch);
  if (!await rulesetExists(call, `${base}_Branch_${chosen}`)) return failed(`The view is in ruleset ${row.ruleSet.trim()}, and branch ${chosen} has no ${base}_Branch_${chosen}; Pega would create it on save. The studio does not create rulesets: add ${base} to the branch in Pega first, or make this change in App Studio.`);
  // Always the chosen branch (pilot P-6): Pega's update-rule copies a view from its base ruleset into it; the original stays.
  const branch = chosen;
  const elsewhere = !own ? ` Pega saved this change as a copy of the view in branch ${chosen}; the view in ${row.ruleSet.trim()} is unchanged until the branch is merged.` : '';
  let current = before.on ? before.branch : '';
  const write = async (): Promise<{ ok: boolean; text: string; status: SetupStep['status'] }> => {
    if (current !== branch) { await runDataPage(call, 'D_pxSetBranchDevelopmentPreferences', { BranchDevelopment: 'true', Branch: branch }); current = branch; }
    const check = await checkedWrite(call, 'update-rule', { key: row.insKey, branchID: branch, changeDescription: `Show .${property} with ${options.componentKey} (Display as)`.slice(0, 200), updates: JSON.stringify(plan.update) },
      { ruleType: 'Rule-UI-View', className: options.className, name: row.ruleName, sent: update, branch, key: row.insKey });
    const outcome = checkOutcome(check);
    const after = parseRuleText(check.text).fields.pxViewMetadata ?? '';
    const shown = after.includes(`"type":"${options.componentKey}"`) && after.includes(`@P .${property}`);
    if (outcome.status === 'failed') return failed(`Pega accepted the change, but the view does not read back as sent (branch ${branch}). ${outcome.note} Check ${options.viewName} in App Studio.`);
    if (!shown) return failed(`Pega accepted the change, but reading the view back (branch ${branch}) does not show ${options.componentKey} on .${property}. Check ${options.viewName} in App Studio. ${outcome.note}`);
    const done = `${what.replace(/^Would show/, 'Shows').replace(/^Would add/, 'Added')} Read back from Pega in branch ${branch}.${elsewhere} ${outcome.note}`;
    return outcome.status === 'todo'
      ? { ok: true, status: 'todo', text: `${done} Check the notes above in ${options.viewName} (App Studio) before merging the branch.` }
      : { ok: true, status: 'done', text: done };
  };
  let result: { ok: boolean; text: string; status: SetupStep['status'] } | undefined;
  try { result = await write(); }
  finally {
    // Leave the person's branch preference as it was (also when the write threw).
    const restore = before.on ? before.branch : '';
    if (current !== restore) {
      try { await runDataPage(call, 'D_pxSetBranchDevelopmentPreferences', before.on ? { BranchDevelopment: 'true', Branch: before.branch } : { BranchDevelopment: 'false' }); }
      catch { if (result) result = { ...result, status: result.status === 'failed' ? 'failed' : 'todo', text: `${result.text} Could not restore your branch preference; check it with the branch icon in App Studio.` }; }
    }
  }
  return result;
}
