// Dev-server /pega-authoring/* endpoints (local studio only): runs Pega's Infinity Authoring MCP server
// (github.com/pegasystems/infinity-ai-plugins, release 0.2.2: its jar and skills checked against pinned SHA-256 values in
// server/pega-tool-runtime.ts; Java 17+) in the background and passes
// the studio's calls to it. Pega's tool signs in with the person's own Pega account in their browser (Pega's standard
// OAuth client for this tool) and keeps the token itself; the studio never sees it. Only an allow-list of tools and data
// pages can be called (reads, branch preference, create/update rule), never merges, deletes, new branches or rulesets;
// every write is checked against Pega first (writeGuard: existing unlocked branch, existing branch ruleset).
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { STUDIO_HOSTS } from './studio-hosts.ts';
import { appClassesOf, appNameOf, baseOfRuleSet, branchOfRuleSet, otherBranchProblem, branchProblem, branchesOf, resultColumn, toonField, underClasses } from './authoring-rules.ts';
import { decodeToon } from './toon.ts';
import type { ToonValue } from './toon.ts';

export const AUTHORING_HEADER = 'x-studio-authoring';
const CALL_TIMEOUT = 170_000;
const BODY_MAX = 4 * 1024 * 1024;

/** Tools the studio may call, and the data pages run-data-page may run (branch setup and branch details only). */
// list-casetypes: Explain the application; get-skill / search-skills / list-skills:
// Pega's own authoring skills, read from the tool's local copy, to ground the studio's AI (D1, D2); get-rule-resolve-handle:
// Set up reads the effective version of a search hit (C4); get-data-view-metadata / list-application-objects: Set up's
// data page checks and the data object a data page belongs to (C1, E1). All read-only.
// list-available-applications (read-only) and switch-application-context: Pega's tool works in the operator's default
// application until it is switched (get-application's description: "When appName and appVersion are omitted, this
// returns the default application from the current user's default access group"), so the server switches it to the
// application the studio is connected to before each call that names one (live bug 2026-12-11: Set up worked in Motor
// Claims while the studio was connected to DIY Recipe Tracker). The switch goes only to that alias (callProblem,
// applicationContext).
export const AUTHORING_TOOLS = ['get-application', 'list-casetypes', 'list-rules', 'get-rule', 'search', 'create-rule', 'update-rule', 'run-data-page', 'run-pegaunits', 'get-skill', 'search-skills', 'list-skills', 'get-rule-resolve-handle', 'get-data-view-metadata', 'list-application-objects', 'list-available-applications', 'switch-application-context'] as const;
/** A skill name as Pega's manifest writes it ("rules-rule-ui-view/references/field-type-selection"). */
export const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,80}(\/[a-zA-Z0-9][a-zA-Z0-9-]{0,80}){0,3}$/;
// Never D_pxCreateBranchAndAddToTopApplication or D_pxAddExistingBranchToTopApplication: the studio never creates or
// attaches branches or rulesets (user's rule, 2026-11-18; $SK/AGENTS.md:46-72). D_pxRuleReview: Pega's read-only rule
// review after each write (C4). D_pxBranchContext / D_pxUpdateBranchContext: the branch's durable plan and summary
// (methodology-rule-authoring SKILL.md:11-46; E1.1, E1.2, E1.11): the update writes text on the existing branch record only.
export const AUTHORING_DATA_PAGES = ['D_pxSetBranchDevelopmentPreferences', 'D_pxBranchForAI', 'D_pxRuleReview', 'D_pxBranchContext', 'D_pxUpdateBranchContext'] as const;

/** Rule types Set up creates (plan E3): properties, views, data pages, report definitions, When rules, validate rules and
 *  PegaUnit tests. Never rulesets, branches, classes, case types, activities or data transforms. */
// Flow actions (create) and flows (update): only for Pega's multi-step form, a screen per flow action added to a step's
// screen flow.
export const AUTHORING_CREATE_TYPES = ['Rule-Obj-Property', 'Rule-UI-View', 'Rule-Declare-Pages', 'Rule-Obj-Report-Definition', 'Rule-Obj-When', 'Rule-Obj-Validate', 'Rule-Test-Unit-Case', 'Rule-Obj-Model', 'Rule-Obj-Activity', 'Rule-Obj-FlowAction'] as const;
/** Rules it updates, by the start of their instance key. */
export const AUTHORING_UPDATE_KEYS = /^RULE-(UI-VIEW|OBJ-VALIDATE|OBJ-FLOWACTION|OBJ-FLOW|OBJ-PROPERTY|OBJ-WHEN|DECLARE-PAGES|OBJ-REPORT-DEFINITION) \S/;
/** The studio's announcement activities (Set up's "Announce list changes"; src/pega-setup.ts setupAnnounce). */
const ANNOUNCE_ACTIVITY = /^StudioAnnounce[A-Za-z0-9]{1,50}$/;
/** A ruleset or application name as the studio sends it: a base name (the branch is named by branchID). */
const RULESET = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const OPERATIONS = ['replace', 'append', 'clear'];
const CONTEXT_PARTS = [['taskListOperation', 'taskListContent'], ['futureNotesOperation', 'futureNotesContent'], ['completedSummaryOperation', 'completedSummaryContent']] as const;

/** A run-data-page payload as an object (null = not a JSON object). */
function payloadOf(values: Record<string, unknown>): Record<string, unknown> | null {
  if (values.payload === undefined) return {};
  if (typeof values.payload !== 'string') return null;
  try { const parsed = JSON.parse(values.payload) as unknown; return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null; } catch { return null; }
}
const onlyKeys = (payload: Record<string, unknown>, keys: readonly string[]) => Object.keys(payload).every(key => keys.includes(key));

/** The data pages' payloads, as Pega documents their parameters ($SK/AGENTS.md:40-96); '' or why not. */
function dataPageProblem(values: Record<string, unknown>): string {
  const page = values.dataPage as typeof AUTHORING_DATA_PAGES[number];
  if (values.dataPageType !== undefined && values.dataPageType !== 'page') return `${page} is a page data page.`;
  const payload = payloadOf(values);
  if (!payload) return 'The data page payload must be a JSON object.';
  const branchOk = (value: unknown) => typeof value === 'string' && !branchProblem(value);
  switch (page) {
    case 'D_pxSetBranchDevelopmentPreferences':
      // "BranchDevelopment: "true" or "false" string; Branch (string, required when BranchDevelopment is true, exact
      // match); Application (optional string)" ($SK/AGENTS.md:81-85).
      if (!onlyKeys(payload, ['BranchDevelopment', 'Branch', 'Application'])) return 'The branch preference takes BranchDevelopment, Branch and Application only.';
      if (payload.BranchDevelopment !== 'true' && payload.BranchDevelopment !== 'false') return 'BranchDevelopment must be "true" or "false".';
      if (payload.BranchDevelopment === 'true' && !branchOk(payload.Branch)) return 'Name a valid branch to prefer.';
      if (payload.BranchDevelopment === 'false' && payload.Branch !== undefined) return 'Clearing the branch preference names no branch.';
      if (payload.Application !== undefined && (typeof payload.Application !== 'string' || !RULESET.test(payload.Application))) return 'Application must be an application name.';
      return '';
    case 'D_pxBranchForAI': case 'D_pxBranchContext':
      return onlyKeys(payload, ['branchID']) && branchOk(payload.branchID) ? '' : 'Name one valid branch (branchID).';
    case 'D_pxRuleReview':
      return onlyKeys(payload, ['ruleInsKey']) && typeof payload.ruleInsKey === 'string' && /^RULE-\S+ \S/.test(payload.ruleInsKey) ? '' : 'Name one rule key (ruleInsKey).';
    case 'D_pxUpdateBranchContext': {
      // "Each operation is optional and must be replace, append, or clear… Content is required for replace and append, and
      // is not used for clear… At least one operation is required" ($SK/AGENTS.md:87-96).
      if (!onlyKeys(payload, ['branchID', ...CONTEXT_PARTS.flat()]) || !branchOk(payload.branchID)) return 'Name one valid branch (branchID) and the branch context operations only.';
      let used = 0;
      for (const [operation, content] of CONTEXT_PARTS) {
        if (payload[operation] === undefined) { if (payload[content] !== undefined) return `${content} needs ${operation}.`; continue; }
        if (!OPERATIONS.includes(String(payload[operation]))) return `${operation} must be replace, append or clear.`;
        used++;
        const text = payload[content];
        if (payload[operation] === 'clear') { if (text !== undefined) return `${operation} clear takes no content.`; continue; }
        if (typeof text !== 'string' || !text.trim() || text.length > 4000) return `${content} must be text (at most 4000 characters).`;
      }
      return used ? '' : 'Name at least one branch context operation.';
    }
  }
  return '';
}

/** Each tool's arguments, as its input schema in Pega's tool (@pega/infinity-authoring-plugin 0.2.2, tools/list) names
 *  them. Any other key is refused, so nothing the schema does not document reaches the tool. */
export const TOOL_ARGUMENTS: Readonly<Record<typeof AUTHORING_TOOLS[number], readonly string[]>> = {
  'get-application': ['appName', 'appVersion'],
  'list-casetypes': [],
  'list-rules': ['applicationNames', 'branchID', 'className', 'discovery', 'ownership', 'pageNumber', 'pageSize', 'ruleName', 'ruleType', 'visibility'],
  'get-rule': ['detail', 'key'],
  search: ['allApps', 'className', 'fullText', 'matchMode', 'pageNumber', 'pageSize', 'ruleType', 'searchText', 'targetSource'],
  'create-rule': ['branchID', 'changeDescription', 'content', 'ruleSet', 'ruleType'],
  'update-rule': ['branchID', 'changeDescription', 'key', 'listUpdateMode', 'listUpdateModeOverrides', 'updates'],
  'run-data-page': ['dataPage', 'dataPageType', 'payload'],
  'run-pegaunits': ['branchID'],
  'get-skill': ['name'],
  'search-skills': ['query'],
  'list-skills': ['childCategory', 'groupByParent', 'parent', 'verbose'],
  'get-rule-resolve-handle': ['detail', 'pzInsKey'],
  'get-data-view-metadata': ['dataPage'],
  'list-application-objects': ['type'],
  'list-available-applications': [],
  'switch-application-context': ['target'],
};

/** Top-level fields that say where a rule lives or which rule it is: never sent in an update (the key names the rule,
 *  the guard checks its ruleset), never in new content except pyClassName and the rule's own pxObjClass. */
export const IDENTITY_FIELDS = ['pyRuleSet', 'pyRuleSetVersion', 'pyRuleSetName', 'pyClassName', 'pxObjClass', 'pzInsKey', 'pxInsName'] as const;
/** A Pega class name as the builders send it ("MyOrg-DIYRecipe-Work-RecipeCapture"). */
const CLASS_NAME = /^[A-Za-z][A-Za-z0-9_]*(-[A-Za-z0-9_]+)+$/;
/** Setup and cleanup of a PegaUnit test run activities and pages before and after it (rules-rule-test-unit-case SKILL.md
 *  "Setup/cleanup activities (pySetup/pyCleanup) run before/after the test"; schema: pySetup, pySetupPages,
 *  pySetupParams, pySetupParameters, pySetupPageName, pyTypeOfSetupPageSelection, pyCleanup). The studio's tests have
 *  none, so a test carrying them is refused. pyCleanUpTestData (clean up the test's own data) is not one of them. */
const TEST_SETUP_KEY = /^py(Setup|Cleanup|TypeOfSetupPage)/;
function setupKeyIn(value: unknown): string {
  if (Array.isArray(value)) { for (const item of value) { const found = setupKeyIn(item); if (found) return found; } return ''; }
  if (!value || typeof value !== 'object') return '';
  for (const [key, item] of Object.entries(value)) {
    if (key !== 'pyCleanUpTestData' && TEST_SETUP_KEY.test(key)) return key;
    const found = setupKeyIn(item);
    if (found) return found;
  }
  return '';
}
/** A JSON object in a string argument, or null. */
function jsonObject(text: unknown): Record<string, unknown> | null {
  if (typeof text !== 'string') return null;
  try { const parsed = JSON.parse(text) as unknown; return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null; } catch { return null; }
}

/** An application alias as the studio's connection names it ("diy-recipe-tracker"): letters, digits and hyphens only. */
export const APP_ALIAS = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
/** '' or why `alias` is not an application alias the studio can send. */
export function aliasProblem(alias: unknown): string {
  return typeof alias === 'string' && APP_ALIAS.test(alias) ? '' : 'The application alias is letters, digits and hyphens only (Connect to Pega → Application alias).';
}

/** Is this call allowed? Returns '' or the reason it is not. Checks the call alone; writes are also checked against
 *  Pega before they run (writeGuard). `context.application` is the alias of the application the studio is connected
 *  to, sent beside the call (never taken from the tool's arguments): a switch goes to that application only. */
export function callProblem(name: unknown, args: unknown, context: { application?: unknown } = {}): string {
  if (!AUTHORING_TOOLS.includes(name as never)) return `The studio does not call ${String(name)}.`;
  if (args !== undefined && (typeof args !== 'object' || args === null || Array.isArray(args))) return 'Arguments must be an object.';
  const values = (args ?? {}) as Record<string, unknown>;
  const allowed = TOOL_ARGUMENTS[name as typeof AUTHORING_TOOLS[number]];
  const unknown = Object.keys(values).filter(key => !allowed.includes(key));
  if (unknown.length) return `${String(name)} takes ${allowed.length ? allowed.join(', ') : 'no arguments'} only, not ${unknown.join(', ')}.`;
  if (name === 'run-pegaunits' && (typeof values.branchID !== 'string' || branchProblem(values.branchID))) return 'Run the tests of one valid existing branch (branchID).';
  if (name === 'get-skill' && (typeof values.name !== 'string' || !SKILL_NAME.test(values.name))) return 'Name one of Pega’s skills.';
  if (name === 'get-rule-resolve-handle' && (typeof values.pzInsKey !== 'string' || !/^RULE-\S+ /.test(values.pzInsKey))) return 'Name the rule key a search returned.';
  if (name === 'search-skills' && (typeof values.query !== 'string' || !values.query.trim() || values.query.length > 300)) return 'Search Pega’s skills with a short question.';
  if (name === 'get-data-view-metadata' && (typeof values.dataPage !== 'string' || !/^D_[A-Za-z]\w{0,80}$/.test(values.dataPage))) return 'Name one data page.';
  if (name === 'list-application-objects' && values.type !== undefined && values.type !== 'case' && values.type !== 'data') return 'List case or data objects.';
  if (name === 'switch-application-context') {
    const application = context.application;
    if (application === undefined || application === '') return 'The studio switches Pega’s authoring tool only to the application it is connected to, and this call names none.';
    if (aliasProblem(application)) return aliasProblem(application);
    if (values.target !== application) return `The studio switches Pega’s authoring tool only to the application it is connected to (${String(application)}), not to ${typeof values.target === 'string' && values.target ? values.target : 'another one'}.`;
  }
  if (name === 'run-data-page') {
    if (!AUTHORING_DATA_PAGES.includes(values.dataPage as never)) return 'The studio only runs the branch data pages.';
    return dataPageProblem(values);
  }
  if (name === 'create-rule' && !AUTHORING_CREATE_TYPES.includes(values.ruleType as never)) return `The studio does not create ${String(values.ruleType)} rules.`;
  if (name === 'update-rule' && (typeof values.key !== 'string' || !AUTHORING_UPDATE_KEYS.test(values.key))) return 'The studio only updates views, properties, data pages, report definitions, When rules, field checks, flow actions and flows (multi-step form screens).';
  if (name === 'create-rule' || name === 'update-rule') {
    if (typeof values.branchID !== 'string' || branchProblem(values.branchID)) return 'Every write names a valid existing branch (branchID).';
    if (typeof values.changeDescription !== 'string' || !values.changeDescription.trim() || values.changeDescription.length > 200) return 'Every write has a short change description.';
  }
  if (name === 'create-rule') {
    // A blank ruleSet makes Pega's tool pick "the ruleset associated to the applies-to class" (create-rule description):
    // the studio names the base ruleset itself, so its branch ruleset can be checked before the write.
    if (typeof values.ruleSet !== 'string' || !RULESET.test(values.ruleSet) || /_Branch_/i.test(values.ruleSet)) return 'Name the base ruleset the new rule belongs to (ruleSet); the studio never lets Pega pick one.';
    let parsed: unknown;
    try { parsed = JSON.parse(String(values.content)); } catch { return 'The rule content must be JSON.'; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'The rule content must be a JSON object.';
    const content = parsed as Record<string, unknown>;
    if (content.pxObjClass !== undefined && content.pxObjClass !== values.ruleType) return 'The rule content is of another rule type.';
    const identity = IDENTITY_FIELDS.filter(key => key !== 'pyClassName' && key !== 'pxObjClass' && key in content);
    if (identity.length) return `New rule content never names ${identity.join(', ')}: the branch and ruleset come from the call, checked against Pega.`;
    // Every builder names the rule's class (pyClassName); the guard checks it is one of the application's classes.
    if (typeof content.pyClassName !== 'string' || !CLASS_NAME.test(content.pyClassName)) return 'The rule content names the class it is created on (pyClassName).';
    // Data transforms can set anything: the studio creates only the '26.1 declaration list behind "Properties to
    // submit" (one SET per property, "" as source, nothing else; src/pega-authoring.ts submitFieldsTransform).
    if (values.ruleType === 'Rule-Obj-Model') {
      const allowed = new Set(['pyModelName', 'pyLabel', 'pyClassName', 'pyProperties', 'pxObjClass']);
      const extra = Object.keys(content).filter(key => !allowed.has(key));
      if (extra.length) return `A studio data transform holds only its name, label, class and SET steps (not ${extra.join(', ')}).`;
      const steps = content.pyProperties;
      if (!Array.isArray(steps) || !steps.length || steps.length > 50) return 'A studio data transform declares 1 to 50 properties.';
      const bad = steps.find(step => !step || typeof step !== 'object' || Object.keys(step).sort().join() !== 'pyActionName,pyPropertiesName,pyPropertiesValue'
        || (step as Record<string, unknown>).pyActionName !== 'SET' || (step as Record<string, unknown>).pyPropertiesValue !== '""'
        || !/^\.[A-Za-z]\w{0,63}(?:\(1\))?(?:\.[A-Za-z]\w{0,63}(?:\(1\))?)*$/.test(String((step as Record<string, unknown>).pyPropertiesName)));
      if (bad) return 'A studio data transform only declares properties: SET .Property to "" and nothing else.';
    }
    // Activities can run anything: the studio creates only the announcement behind Set up's "Announce list changes" (each
    // step calls Pega's own pxC11NPublishDatapageUpdate for one data page, nothing else; src/pega-authoring.ts
    // announceActivity).
    if (values.ruleType === 'Rule-Obj-Activity') {
      const allowed = new Set(['pxObjClass', 'pyActivityName', 'pyLabel', 'pyClassName', 'pyActivityType', 'pySteps']);
      const extra = Object.keys(content).filter(key => !allowed.has(key));
      if (extra.length) return `A studio activity holds only its name, label, class, type and announcement steps (not ${extra.join(', ')}).`;
      if (typeof content.pyActivityName !== 'string' || !ANNOUNCE_ACTIVITY.test(content.pyActivityName) || content.pyActivityType !== 'ACTIVITY') return 'The studio only creates its list announcements (StudioAnnounce…, type ACTIVITY).';
      const steps = content.pySteps;
      if (!Array.isArray(steps) || !steps.length || steps.length > 20) return 'A studio announcement has 1 to 20 steps.';
      const bad = steps.find(step => {
        if (!step || typeof step !== 'object') return true;
        const item = step as Record<string, unknown>;
        const params = item.pyStepsCallParams as Record<string, unknown> | undefined;
        return Object.keys(item).sort().join() !== 'pyPassCurrentParameterPage,pyStepsActivityName,pyStepsCallParams,pyStepsDescription,pyStepsObjectName'
          || item.pyStepsActivityName !== 'Call pxC11NPublishDatapageUpdate' || item.pyStepsObjectName !== '' || item.pyPassCurrentParameterPage !== 'false'
          || typeof item.pyStepsDescription !== 'string' || item.pyStepsDescription.length > 200
          || !params || typeof params !== 'object' || Object.keys(params).sort().join() !== 'datapageName,parameters,skipConstellationAppCheck'
          || !/^D_[A-Za-z]\w{0,63}$/.test(String(params.datapageName)) || params.parameters !== '' || params.skipConstellationAppCheck !== 'false';
      });
      if (bad) return 'A studio announcement only calls pxC11NPublishDatapageUpdate with a data page name, and nothing else.';
    }
    if (values.ruleType === 'Rule-Test-Unit-Case') {
      const setup = setupKeyIn(content);
      if (setup) return `The studio's tests have no setup or cleanup (${setup}).`;
      const tested = ((content.pyRuleUnderTest as Record<string, unknown> | undefined)?.pyDetails as Record<string, unknown> | undefined)?.pyRuleUnderTestObjClass;
      if (typeof tested !== 'string' || tested.toLowerCase() !== content.pyClassName.toLowerCase()) return 'A test is created on the class of the rule it tests (pyRuleUnderTestObjClass = pyClassName).';
    }
  }
  if (name === 'update-rule') {
    const updates = jsonObject(values.updates);
    if (!updates) return 'The updates must be a JSON object.';
    const identity = IDENTITY_FIELDS.filter(key => key in updates);
    if (identity.length) return `An update never changes ${identity.join(', ')}: the rule key names the rule, and its ruleset is checked against Pega.`;
    // A flow action's post-processing runs an activity: only a studio announcement, or none.
    if ('pyLocalActionActivity' in updates && updates.pyLocalActionActivity !== '' && !ANNOUNCE_ACTIVITY.test(String(updates.pyLocalActionActivity))) return 'A flow action\'s post-processing is set only to a studio announcement (StudioAnnounce…) or cleared.';
    // The studio never sets an Input Format: Pega's create-rule refuses Rule-UI-Format (live 26.1.1, 2026-12-21), so it is
    // made and chosen in App Studio (the Checks note says how).
    if ('pyInputFormat' in updates) return 'The studio never sets a property\'s Input format: choose it in App Studio (Data model → the field → Input format).';
    if (values.listUpdateMode !== undefined && !['', 'patch', 'replace'].includes(String(values.listUpdateMode))) return 'listUpdateMode is patch or replace.';
    if (values.listUpdateModeOverrides !== undefined) {
      const overrides = jsonObject(values.listUpdateModeOverrides);
      if (!overrides || !Object.values(overrides).every(mode => mode === 'patch' || mode === 'replace')) return 'listUpdateModeOverrides maps list paths to patch or replace.';
    }
  }
  return '';
}

/** How many writes one server process accepts in 15 minutes (a budget against a runaway page). */
export const WRITE_BUDGET = 120;
const WRITE_WINDOW = 15 * 60_000;
/** How long a branch's check (in the application, not locked) is reused. */
const BRANCH_CHECK_MS = 60_000;

/** One tool call through the running tool (the guard's own reads). */
export type ToolCall = (name: string, args: Record<string, unknown>) => Promise<{ text: string; error: boolean }>;

/**
 * The server's own checks before a write reaches Pega (plan E3), whoever sends it (the local studio, or the online studio
 * through the setup helper, which mounts this middleware):
 *  - the branch is one of the application's (get-application: the studio never creates or attaches branches) and not
 *    locked (D_pxBranchForAI pyIsLocked, $SK/AGENTS.md:61-66): only an explicit top-level `pyIsLocked: false` passes
 *    (fails closed). Read live on 26.1.1 (2026-11-28): D_pxBranchForAI answers `pyIsLocked: false` for a branch that does
 *    not exist too, so existence comes from get-application;
 *  - create-rule: the content's pyClassName is one of the application's classes (get-application) or below one, and
 *    `<ruleSet>_Branch_<branchID>` already exists (search for Rule-RuleSet-Version), because Pega would create a missing
 *    branch ruleset on the first save;
 *  - run-pegaunits: the branch is one of the application's;
 *  - update-rule: the rule's own ruleset is read first (get-rule; "the update call handles the branch copy behavior
 *    internally", methodology-rule-authoring SKILL.md:164-166): a rule in a branch ruleset must be in this branch, a base
 *    rule needs `<its ruleset>_Branch_<branchID>`;
 *  - the branch preference (with a branch) and the branch context update name a checked branch; Application, when given,
 *    is the current application;
 *  - at most WRITE_BUDGET writes in 15 minutes (rule writes, branch preference and branch context updates; the slot is
 *    reserved before the checks run and given back on a refusal).
 * '' = allowed, else why not.
 */
export function writeGuard(options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  const branches = new Map<string, { at: number; missing: string; locked: string; app: string; classes: string[] }>();
  // Writes in the window, one slot per write; a slot is taken before the checks' awaits (so concurrent calls cannot all
  // pass the count) and given back when the write is refused.
  const writes: { at: number }[] = [];
  const read = async (call: ToolCall, name: string, args: Record<string, unknown>) => {
    const answer = await call(name, args);
    if (answer.error) throw new Error(answer.text.replace(/^Error[^:]*:\s*/i, '').slice(0, 300) || `${name} failed`);
    return answer.text;
  };
  const branchCheck = async (call: ToolCall, branchID: string, context: string) => {
    // Per application: the same branch name in another application is another branch.
    const key = `${context.toLowerCase()}|${branchID.toLowerCase()}`;
    const cached = branches.get(key);
    if (cached && now() - cached.at < BRANCH_CHECK_MS) return cached;
    const app = await read(call, 'get-application', {});
    let missing = '', locked = '';
    if (!branchesOf(app).some(id => id.toLowerCase() === branchID.toLowerCase())) missing = `Branch ${branchID} is not in the application. The studio never creates or adds branches: use one the application already has.`;
    else {
      // Only an explicit top-level `pyIsLocked: false` counts as unlocked (the answer's form, read live on 26.1.1:
      // "pyIsLocked: false" next to pxResults). Missing, malformed or anything else: refused (fails closed).
      const lock = /^pyIsLocked: ?(.*)$/m.exec(await read(call, 'run-data-page', { dataPage: 'D_pxBranchForAI', dataPageType: 'page', payload: JSON.stringify({ branchID }) }))?.[1].trim().replace(/^"(.*)"$/, '$1');
      if (lock === 'true') locked = `Branch ${branchID} is locked in Pega; nothing can be saved into it.`;
      else if (lock !== 'false') locked = `Pega did not say whether branch ${branchID} is locked (D_pxBranchForAI answered ${lock === undefined ? 'without pyIsLocked' : `pyIsLocked: ${lock.slice(0, 40)}`}), so nothing was written.`;
    }
    const result = { at: now(), missing, locked, app: appNameOf(app), classes: appClassesOf(app) };
    branches.set(key, result);
    return result;
  };
  const rulesetExists = async (call: ToolCall, name: string) => resultColumn(await read(call, 'search', { searchText: name, ruleType: 'Rule-RuleSet-Version', pageSize: '50' }), 'item')
    .some(item => item.toLowerCase().startsWith(`${name.toLowerCase()} `));
  // `context`: the alias the call was switched to (applicationContext), '' for the tool's default application.
  return async (call: ToolCall, name: string, values: Record<string, unknown>, context = ''): Promise<string> => {
    const isWrite = name === 'create-rule' || name === 'update-rule';
    const payload = name === 'run-data-page' ? payloadOf(values) ?? {} : {};
    // The branch preference and the branch context are writes too (they change records in Pega): budgeted like rules.
    const isContextWrite = name === 'run-data-page' && (values.dataPage === 'D_pxSetBranchDevelopmentPreferences' || values.dataPage === 'D_pxUpdateBranchContext');
    const branchID = isWrite || name === 'run-pegaunits' ? String(values.branchID)
      : name === 'run-data-page' && values.dataPage === 'D_pxSetBranchDevelopmentPreferences' && payload.BranchDevelopment === 'true' ? String(payload.Branch)
      : name === 'run-data-page' && values.dataPage === 'D_pxUpdateBranchContext' ? String(payload.branchID) : '';
    const application = name === 'run-data-page' && values.dataPage === 'D_pxSetBranchDevelopmentPreferences' ? payload.Application : undefined;
    if (!branchID && application === undefined && !isContextWrite) return '';
    let slot: { at: number } | null = null;
    const refuse = (reason: string) => { if (slot) { const at = writes.indexOf(slot); if (at >= 0) writes.splice(at, 1); slot = null; } return reason; };
    try {
      if (isWrite || isContextWrite) {
        const since = now() - WRITE_WINDOW;
        while (writes.length && writes[0].at < since) writes.shift();
        if (writes.length >= WRITE_BUDGET) return `The studio stopped after ${WRITE_BUDGET} writes in 15 minutes. Check what was written in Pega, then try again later.`;
        slot = { at: now() };
        writes.push(slot);
      }
      if (!branchID && application === undefined) return '';
      const branch = branchID ? await branchCheck(call, branchID, context) : { missing: '', locked: '', app: appNameOf(await read(call, 'get-application', {})), classes: [] };
      if (branch.missing) return refuse(branch.missing);
      // Running a branch's tests changes nothing: it only needs a branch of the application.
      if (name === 'run-pegaunits') return '';
      if (branch.locked) return refuse(branch.locked);
      if (application !== undefined && String(application).toLowerCase() !== branch.app.toLowerCase()) return refuse(`The branch preference is for the current application (${branch.app || 'unknown'}) only.`);
      if (name === 'create-rule') {
        const className = String(jsonObject(values.content)?.pyClassName ?? '');
        if (!underClasses(className, branch.classes)) return refuse(`${className || 'The rule'} is not one of the application's classes (${branch.classes.join(', ') || 'none read'}); the studio creates rules on the application's own classes only.`);
        const target = `${values.ruleSet}_Branch_${branchID}`;
        if (!await rulesetExists(call, target)) return refuse(`Branch ${branchID} has no ruleset ${target}, and Pega would create it on the first save. The studio never creates rulesets.`);
      }
      if (name === 'update-rule') {
        const ruleSet = toonField(await read(call, 'get-rule', { key: values.key, detail: 'full' }), 'pyRuleSet') ?? '';
        if (!ruleSet) return refuse('Pega did not say which ruleset the rule is in, so it was not changed.');
        // A rule in its base ruleset is copied into this branch by Pega's update-rule (Pega's methodology-rule-authoring
        // skill, update workflow step 2; pilot P-6, 2026-12-12): allowed only when the branch already has
        // "<base ruleset>_Branch_<branchID>" (Pega would create it otherwise). One in another branch Pega refuses.
        const otherBranch = otherBranchProblem(ruleSet, branchID);
        if (otherBranch) return refuse(otherBranch);
        const own = branchOfRuleSet(ruleSet);
        const base = baseOfRuleSet(ruleSet);
        if ((!own || own.toLowerCase() !== branchID.toLowerCase()) && !await rulesetExists(call, `${base}_Branch_${branchID}`)) return refuse(`The rule is in ruleset ${ruleSet}, and branch ${branchID} has no ${base}_Branch_${branchID}; Pega would create it on save. The studio never creates rulesets.`);
      }
      return '';
    } catch (error) {
      return refuse(`The studio could not check the branch in Pega, so nothing was written (${error instanceof Error ? error.message : String(error)}).`);
    }
  };
}

/** The application Pega's tool works in after a switch, as its switch answer names it. */
export interface AppIdentity { alias: string; label: string; name: string }

/** A switch the studio could not make or prove: nothing is called in a wrong application. */
export class ApplicationSwitchError extends Error {}
/** Pega's tool is not signed in yet: its whole answer (with the sign-in link) goes back to the studio, which shows the link
 *  or says to finish the sign-in. Cut into the switch's own message, the link did not work (live 26.1.2, 2026-12-29). */
export class SignInPendingError extends ApplicationSwitchError {
  answer: { text: string; error: boolean };
  constructor(answer: { text: string; error: boolean }) { super('Pega’s authoring tool is waiting for a sign-in.'); this.answer = { text: answer.text, error: true }; }
}
/** The tool's status block for a sign-in that has not finished (as pega-setup.ts authoringSignInPending, plus its link). */
const signInPending = (text: string) => /^\s*(?:Error[^:\n]*:\s*)?status:\s*auth-(?:pending|required)\b/m.test(text) && /^\s*authorize-url:\s*https:/m.test(text);

/** What to tell someone whose operator cannot open the studio's application in Pega's tool. */
export const appNotAvailable = (alias: string) => `Pega’s authoring tool cannot open ${alias} for your operator: add the application’s access group to your operator in Pega (or check Connect to Pega → Application alias). Nothing was read or written.`;

/** Every application alias in a list-available-applications answer: the values of its alias fields (pxApplicationAlias,
 *  applicationAlias, alias…) at any depth, TOON lists and tables alike. [] when the answer names none (its form unknown):
 *  the switch itself then decides, as Pega's tool validates the target against session-details. */
export function availableAliases(text: string): string[] {
  const found: string[] = [];
  const walk = (value: ToonValue) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (/alias$/i.test(key) && typeof item === 'string' && item.trim() && item !== 'null') found.push(item.trim());
      else walk(item);
    }
  };
  walk(decodeToon(text));
  return [...new Set(found)];
}

/** switch-application-context's answer (TOON: "status: switched", "applicationAlias: diy-recipe-tracker",
 *  "applicationLabel: DIY Recipe Tracker", "applicationName: DIYRecipe"). */
export function switchAnswer(text: string): { status: string } & AppIdentity {
  const field = (key: string) => toonField(text, key) ?? '';
  return { status: field('status'), alias: field('applicationAlias'), label: field('applicationLabel'), name: field('applicationName') };
}

/**
 * Switches Pega's tool to the studio's application and proves it (throws ApplicationSwitchError otherwise):
 *  1. list-available-applications: an alias the operator cannot open stops here, with what to do in Pega;
 *  2. switch-application-context with the alias as target (Pega's tool matches an alias exactly first); its answer must
 *     name that same alias (a label or name match of another application does not count);
 *  3. get-application must then answer that application (AppName = the switch's applicationName).
 */
export async function switchApplication(call: ToolCall, alias: string): Promise<AppIdentity> {
  if (aliasProblem(alias)) throw new ApplicationSwitchError(aliasProblem(alias));
  const read = async (name: string, args: Record<string, unknown>) => {
    const answer = await call(name, args);
    if (signInPending(answer.text)) throw new SignInPendingError(answer);
    if (answer.error) throw new ApplicationSwitchError(`${name === 'switch-application-context' ? appNotAvailable(alias) : `Pega’s authoring tool could not ${name === 'get-application' ? 'read the application' : 'list your applications'}, so nothing was read or written.`} (${answer.text.replace(/^Error[^:]*:\s*/i, '').slice(0, 300)})`);
    return answer.text;
  };
  const aliases = availableAliases(await read('list-available-applications', {}));
  if (aliases.length && !aliases.includes(alias)) throw new ApplicationSwitchError(appNotAvailable(alias));
  const switched = switchAnswer(await read('switch-application-context', { target: alias }));
  if (switched.alias !== alias || /error|fail|invalid|not/i.test(switched.status)) throw new ApplicationSwitchError(`${appNotAvailable(alias)} (Pega’s tool answered ${switched.status || 'no status'}${switched.alias ? ` for ${switched.alias}` : ''}.)`);
  const appName = appNameOf(await read('get-application', {}));
  if (!appName || (switched.name && appName.toLowerCase() !== switched.name.toLowerCase())) throw new ApplicationSwitchError(`Pega’s authoring tool switched to ${alias}, but get-application answers ${appName || 'no application'}${switched.name ? ` instead of ${switched.name}` : ''}, so nothing was read or written.`);
  return { alias, label: switched.label || switched.name || alias, name: switched.name || appName };
}

/**
 * Which application one running tool works in, and calls kept in it: `run(call, alias, work)` switches first when the
 * tool is elsewhere (switchApplication), and a switch waits until calls running in the other application are done, so
 * a call never runs in an application it did not name. alias '' = whatever application the tool is in (the
 * connection names no alias: the operator's default, as the DX API uses then). `reset()`: the tool restarted (a new
 * session starts in the default application).
 */
export function applicationContext() {
  let current = '';
  let identity: AppIdentity | null = null;
  let switching = false;
  let busy = 0;
  let waiters: (() => void)[] = [];
  const wake = () => { const ready = waiters; waiters = []; ready.forEach(resolve => resolve()); };
  return {
    get current() { return current; },
    get identity() { return identity; },
    reset() { current = ''; identity = null; },
    async run<T>(call: ToolCall, alias: string, work: () => Promise<T>): Promise<T> {
      for (;;) {
        if (!switching && (!alias || alias === current)) break;
        if (!switching && busy === 0) {
          switching = true;
          try { identity = await switchApplication(call, alias); current = alias; }
          catch (error) { current = ''; identity = null; throw error; }
          finally { switching = false; wake(); }
          continue;
        }
        await new Promise<void>(resolve => waiters.push(resolve));
      }
      busy++;
      try { return await work(); }
      finally { busy--; if (!busy) wake(); }
    },
  };
}

/** One line per write or refused write in `<folder>/audit.log` (JSON lines: time, tool, rule type or key, branch,
 *  ruleset, outcome; never the rule's content). */
export function auditLine(folder: string, entry: Record<string, unknown>) {
  try { mkdirSync(folder, { recursive: true }); appendFileSync(join(folder, 'audit.log'), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 }); } catch { /* a full disk does not stop the call */ }
}

/** The environment root Pega's tool wants: https only, no path (no /prweb). */
export function pegaRoot(server: unknown): string {
  try {
    const url = new URL(String(server));
    return url.protocol === 'https:' ? url.origin : '';
  } catch { return ''; }
}

/** Same rules as the studio's other local endpoints: the local studio page only, with the studio's header. */
export function trustedAuthoring(req: Pick<IncomingMessage, 'headers' | 'method'>): boolean {
  const host = String(req.headers.host ?? '');
  if (!STUDIO_HOSTS.includes(host)) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && !STUDIO_HOSTS.some(allowed => origin === `http://${allowed}`)) return false;
  if (req.method !== 'GET' && origin === undefined) return false;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return false;
  return req.headers[AUTHORING_HEADER] === '1';
}

/** Java 17 or newer on this computer? */
export function javaVersion(): number {
  const result = spawnSync('java', ['-version'], { encoding: 'utf8', timeout: 10_000 });
  const match = /version "(\d+)(?:\.(\d+))?/.exec(`${result.stderr ?? ''}${result.stdout ?? ''}`);
  if (!match) return 0;
  const major = Number(match[1]);
  return major === 1 ? Number(match[2] ?? 0) : major;
}

interface Pending { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }

/** How to start Pega's tool for one environment (command, arguments, environment). */
export type ToolLaunch = (root: string, configFile: string) => Promise<{ command: string; args: string[]; env: Record<string, string>; cwd?: string }>;

/** No launch given: the local studio passes server/pega-tool-runtime.ts pinnedLaunch (vite.config.ts), the setup helper
 * its helperLaunch. (Review Info, 2026-12-04: `npx -y @pega/infinity-authoring-plugin@0.2.2` was version-pinned but not
 * hash-pinned; both now start Pega's tool from files checked against pinned SHA-256 values.) */
const noLaunch: ToolLaunch = async () => { throw new Error('Pega’s authoring tool is not set up in this studio.'); };

/** One running Pega authoring server for one Pega environment, talking MCP over stdio. */
class AuthoringProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private next = 0;
  private pending = new Map<number, Pending>();
  private ready: Promise<void> | null = null;
  private configFile: string;
  private launch: ToolLaunch;
  readonly root: string;
  /** The application this tool session works in (a new session starts in the operator's default application). */
  readonly context = applicationContext();
  /** Counts the tool's restarts: a call switched before a restart is not sent into the new session. */
  generation = 0;
  constructor(configFile: string, root: string, launch: ToolLaunch = noLaunch) { this.configFile = configFile; this.root = root; this.launch = launch; }

  private async start(): Promise<void> {
    const how = await this.launch(this.root, this.configFile);
    const child = spawn(how.command, how.args, { env: { ...process.env, ...how.env }, stdio: ['pipe', 'pipe', 'pipe'], ...(how.cwd ? { cwd: how.cwd } : {}) });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let index: number;
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index); this.buffer = this.buffer.slice(index + 1);
        let message: { id?: number; result?: unknown; error?: { message?: string } };
        try { message = JSON.parse(line); } catch { continue; }
        const waiting = message.id !== undefined ? this.pending.get(message.id) : undefined;
        if (!waiting) continue;
        clearTimeout(waiting.timer); this.pending.delete(message.id!);
        if (message.error) waiting.reject(new Error(message.error.message ?? 'Pega’s authoring tool refused the call.')); else waiting.resolve(message.result);
      }
    });
    child.stderr.resume();
    child.on('exit', () => {
      this.child = null; this.ready = null; this.generation++; this.context.reset();
      for (const [, waiting] of this.pending) { clearTimeout(waiting.timer); waiting.reject(new Error('Pega’s authoring tool stopped. Try again.')); }
      this.pending.clear();
    });
    child.on('error', () => { /* reported through exit / the pending requests */ });
    await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'constellation-studio', version: '1' } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  }

  private request(method: string, params: unknown): Promise<unknown> {
    const child = this.child;
    if (!child) return Promise.reject(new Error('Pega’s authoring tool is not running.'));
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('Pega did not answer in time.')); }, CALL_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  /** Calls one tool; the result is Pega's text, and whether the tool reported an error. */
  async call(name: string, args: unknown): Promise<{ text: string; error: boolean }> {
    if (!this.ready) this.ready = this.start().catch(error => { this.ready = null; throw error; });
    await this.ready;
    const result = await this.request('tools/call', { name, arguments: args ?? {} }) as { isError?: boolean; content?: { type: string; text?: string }[] };
    return { text: (result.content ?? []).map(item => item.text ?? '').join('\n'), error: !!result.isError };
  }

  stop() { this.child?.kill(); }
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_MAX) throw new Error('Request too large.');
    chunks.push(chunk as Buffer);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as Record<string, unknown>;
}

/**
 * GET  /status          → { java, root }   (Java version found, environment the tool runs against)
 * POST /call {server, name, arguments, application?} → { text, error, application? }   (starts the tool for that
 *      environment on first use; with `application`, the alias the studio is connected to, the tool is switched to that
 *      application and proven there before the call: applicationContext / switchApplication; 409 when it cannot be)
 * `folder` holds the tool's config for the studio (git-ignored), so it never changes the person's own setup.
 * `trust` decides who may call: the local studio page by default; the setup helper (server/setup-helper.ts) passes its
 * own check (the online studio's address + a paired token).
 */
/** What to tell someone whose studio has no client ID for Pega's authoring tool (docs/pega-setup.md "Pega's authoring tool"). */
export const NO_AUTHORING_CLIENT = 'Pega’s authoring tool needs the client ID of an OAuth client in your Pega (authorization code with PKCE, redirect URI http://localhost:8888/callback). Put it in PEGA_AUTHORING_CLIENT_ID (.env.local for the local studio, or the setup helper’s environment) and restart. See Pega-side setup → Pega’s authoring tool.';
export function authoringMiddleware(folder: string, trust: (req: IncomingMessage) => boolean = trustedAuthoring, options: { launch?: ToolLaunch; java?: () => number; now?: () => number; audit?: (entry: Record<string, unknown>) => void; clientId?: string } = {}) {
  // The OAuth client the tool signs in with: registered in the person's own Pega, never one built into the studio.
  const clientId = (options.clientId ?? process.env.PEGA_AUTHORING_CLIENT_ID ?? '').trim();
  let process_: AuthoringProcess | null = null;
  const guard = writeGuard({ now: options.now });
  const audit = options.audit ?? ((entry: Record<string, unknown>) => auditLine(folder, entry));
  let java: number | null = null;
  // The first Pega environment used stays the only one for this process: a call naming another server is refused, so
  // a caller cannot point Pega's tool (and the person's Pega sign-in) at a different host. Restart to switch.
  let pinned = '';
  const configFor = (root: string) => {
    mkdirSync(folder, { recursive: true });
    const file = join(folder, 'config.json');
    writeFileSync(file, JSON.stringify({ pega_base_url: root, pega_oauth_client_id: clientId, pega_infinity_version: '26-1' }, null, 2));
    try { chmodSync(file, 0o600); } catch { /* Windows */ }
    return file;
  };
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== '/status' && path !== '/call') return next();
    if (!trust(req)) return json(res, 403, { error: 'Only the studio can use this.' });
    if (path === '/status') {
      java ??= (options.java ?? javaVersion)();
      return json(res, 200, { java, root: process_?.root ?? '' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' });
    try {
      const body = await readJson(req);
      const root = pegaRoot(body.server);
      if (!root) return json(res, 400, { error: 'Connect to a Pega server over https first.' });
      if (pinned && root !== pinned) return json(res, 409, { error: `Pega’s authoring tool is set up for ${pinned}. Restart the studio (or the setup helper) to use ${root}.` });
      // The application the studio is connected to (Connect to Pega → Application alias), sent beside the call; '' = none.
      const application = body.application === undefined || body.application === '' ? '' : body.application;
      if (application && aliasProblem(application)) return json(res, 400, { error: aliasProblem(application) });
      const problem = callProblem(body.name, body.arguments, { application });
      if (problem) return json(res, 400, { error: problem });
      java ??= (options.java ?? javaVersion)();
      if (java < 17) return json(res, 412, { error: 'Pega’s authoring tool needs Java 17 or newer on this computer.' });
      if (!/^[\w.-]{1,128}$/.test(clientId)) return json(res, 412, { error: NO_AUTHORING_CLIENT });
      pinned ||= root;
      if (!process_ || process_.root !== root) { process_?.stop(); process_ = new AuthoringProcess(configFor(root), root, options.launch); }
      const tool = process_;
      const name = String(body.name);
      const values = (body.arguments ?? {}) as Record<string, unknown>;
      const audited = name === 'create-rule' || name === 'update-rule' || (name === 'run-data-page' && ['D_pxSetBranchDevelopmentPreferences', 'D_pxUpdateBranchContext'].includes(String(values.dataPage)));
      const what = { tool: name, rule: name === 'create-rule' ? values.ruleType : name === 'update-rule' ? values.key : values.dataPage, branch: values.branchID, ruleSet: values.ruleSet, ...(application ? { application } : {}) };
      const toolCall: ToolCall = (tool_, args) => tool.call(tool_, args);
      let outcome: { refused: string } | { answer: { text: string; error: boolean } };
      try {
        // Switched to the studio's application first (and proven), then the guard and the call run in it.
        outcome = await tool.context.run(toolCall, String(application), async () => {
          const session = tool.generation;
          const refused = await guard(toolCall, name, values, String(application));
          if (refused) return { refused };
          // The tool restarted after the switch: its new session is in the default application again.
          if (application && tool.generation !== session) throw new Error('Pega’s authoring tool restarted. Try again.');
          return { answer: await tool.call(name, body.arguments) };
        });
      } catch (error) {
        if (!(error instanceof ApplicationSwitchError)) throw error;
        if (audited) audit({ ...what, outcome: 'refused', reason: error.message });
        if (error instanceof SignInPendingError) return json(res, 200, error.answer);
        return json(res, 409, { error: error.message });
      }
      if ('refused' in outcome) { if (audited) audit({ ...what, outcome: 'refused', reason: outcome.refused }); return json(res, 403, { error: outcome.refused }); }
      const answer = outcome.answer;
      if (audited) audit({ ...what, outcome: answer.error ? 'failed' : 'sent' });
      // The application the call ran in, as Pega's tool named it at the switch (the studio shows its label).
      return json(res, 200, application && tool.context.identity ? { ...answer, application: tool.context.identity } : answer);
    } catch (error) {
      return json(res, 502, { error: error instanceof Error ? error.message : 'Pega’s authoring tool failed.' });
    }
  };
  // stop(): ends Pega's tool (its Java process) for a caller that is done with it.
  return Object.assign(handler, { stop: () => { process_?.stop(); process_ = null; } });
}

/** The dev server restarts itself after a change to its own files, and sets the middleware up again: the tool of the time
 *  before is ended first, or each restart would leave another Java process behind. Kept on globalThis, because the
 *  restart loads this file anew. */
export function replaceAuthoring<T extends { stop: () => void }>(next: T): T {
  const kept = globalThis as { __formfettiAuthoring?: { stop: () => void } };
  kept.__formfettiAuthoring?.stop();
  kept.__formfettiAuthoring = next;
  return next;
}
