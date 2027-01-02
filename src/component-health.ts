// Keeping shipped screens healthy: for every component the studio
// published into Pega, (1) which views use it (usage map) and (2) whether it was built with the packages the studio
// publishes with today (upgrade check). Reads only: the studio never changes or deletes a rule here.
//
// Usage map, read through Pega's authoring tool (the same channel as Set up: the local studio's authoring server, or the
// setup helper online), checked live on 26.1.1 on 2026-12-07:
//  - `search` with fullText 'true' and ruleType 'Rule-UI-View' finds the views whose body contains a text (the tool's
//    documented default match is substring, "contains"); that filter also returned landing pages
//    (Rule-UI-View-LandingPage), so case pages, step views and landing pages are all covered.
//  - `get-rule` with detail 'full' of each found view has `pxDependencies: {"components":[…]}`: Pega's own list of the
//    components the view renders, with its template (pyCaseSummary listed CaseSummary and the field
//    Studio_Fields_UpdatePreferencesRedesignedMealCategory; landing page RecipeOrganizationPage listed DefaultPage and
//    the widget Studio_Widgets_MyWorkWidget). A search hit counts as a use only when that list names the component, so
//    a view that merely mentions the name in a label is not counted. The same answer has pyRuleName, pyClassName,
//    pyRuleSet, pyRuleSetVersion and pyTemplateName (a template is the view's pyTemplateName, src/pega-authoring.ts).
//
// Upgrade check: scripts/publish-packages.mjs pins the packages every component is built with, per Infinity patch
// (Cosmos follows Pega's npm dist-tag for the patch, which Pega moves; the nightly job follows it). From 2026-12-07 a
// publish record (src/store.ts recordPublish) carries the packages of the patch it was built for (`build`), so a later
// move shows "Update needed". Records written before have no stamp: "Unknown — republish to record it".
// @ts-expect-error plain JavaScript module
import { patchPackages, pegaPatches as builtPatches, pegaTargets } from '../scripts/publish-packages.mjs';
import { branchOfRuleSet, resultColumn, toonField } from './authoring-rules.ts';

// ---- Build stamp and upgrade check -----------------------------------------------------------------------------

/** The packages a component was built with: the Infinity patch it was built for and every publish package's version. */
export interface BuildStamp { patch: string; packages: Record<string, string> }

const PATCHES = builtPatches as Record<string, Record<string, string>>;
const TARGETS = pegaTargets as Record<string, { infinity: string }>;
const lineOf = (patch: string) => Object.keys(PATCHES).find(line => Object.hasOwn(PATCHES[line], patch)) ?? null;

/** What the studio builds a component for this patch with today (null for a patch it does not offer). */
export function buildFor(patch: string): BuildStamp | null {
  const line = lineOf(patch);
  if (!line) return null;
  const packages: Record<string, string> = {};
  for (const spec of patchPackages(line, patch) as string[]) {
    const at = spec.lastIndexOf('@');
    if (at > 0) packages[spec.slice(0, at)] = spec.slice(at + 1);
  }
  return { patch, packages };
}

/** The patch a publish from this browser builds for: the Pega connection's own patch (scripts/publish-packages.mjs; the
 *  same rule as src/pega.ts patchOf: a patch of its release line, else the line's base install). */
export function patchOfConnection(config: { pegaVersion?: unknown; pegaPatch?: unknown }): string {
  const line = config.pegaVersion === '26.1' ? '26' : '25';
  return typeof config.pegaPatch === 'string' && lineOf(config.pegaPatch) === line ? config.pegaPatch : TARGETS[line].infinity;
}

/** The stamp for a publish made now, from the saved Pega connection (src/PegaConnect.tsx 'constellation-studio.pega'). */
export function currentBuild(read: (key: string) => string | null = key => localStorage.getItem(key)): BuildStamp | null {
  try {
    const stored = JSON.parse(read('constellation-studio.pega') ?? '{}') as { pegaVersion?: unknown; pegaPatch?: unknown };
    return buildFor(patchOfConnection(stored ?? {}));
  } catch { return null; }
}

const PACKAGE = /^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]{0,100}$/;
const VERSION = /^[0-9A-Za-z.+-]{1,60}$/;
/** A stored stamp, or undefined when it is missing or unusable (it then reads as "unknown"). */
export function parseBuild(value: unknown): BuildStamp | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as { patch?: unknown; packages?: unknown };
  if (typeof raw.patch !== 'string' || !/^\d+\.\d+\.\d+$/.test(raw.patch) || !raw.packages || typeof raw.packages !== 'object' || Array.isArray(raw.packages)) return undefined;
  const packages = Object.fromEntries(Object.entries(raw.packages as Record<string, unknown>).slice(0, 40)
    .filter((entry): entry is [string, string] => PACKAGE.test(entry[0]) && typeof entry[1] === 'string' && VERSION.test(entry[1])));
  return Object.keys(packages).length ? { patch: raw.patch, packages } : undefined;
}

export interface PackageMove { name: string; from: string; to: string }
export type UpdateCheck =
  | { state: 'current'; patch: string }
  | { state: 'update'; patch: string; moves: PackageMove[] }
  | { state: 'retired'; patch: string }
  | { state: 'unknown' };

/** Built with what the studio publishes with today for the same patch? Package by package. */
export function updateCheck(build: BuildStamp | undefined, today: (patch: string) => BuildStamp | null = buildFor): UpdateCheck {
  if (!build) return { state: 'unknown' };
  const now = today(build.patch);
  if (!now) return { state: 'retired', patch: build.patch };
  const names = [...new Set([...Object.keys(build.packages), ...Object.keys(now.packages)])].sort();
  const moves = names.filter(name => build.packages[name] !== now.packages[name]).map(name => ({ name, from: build.packages[name] ?? 'none', to: now.packages[name] ?? 'none' }));
  return moves.length ? { state: 'update', patch: build.patch, moves } : { state: 'current', patch: build.patch };
}

const FRIENDLY: Record<string, string> = {
  '@pega/cosmos-react-core': 'Cosmos', '@pega/dx-component-builder-sdk': 'Pega component builder', react: 'React', 'styled-components': 'styled-components',
};
/** One plain line per moved package; Pega's Cosmos packages move together, so they read as one "Cosmos" line. */
export function movesText(moves: readonly PackageMove[]): string[] {
  const shown = moves.filter(move => !/^@pega\/cosmos-react-(?!core$)/.test(move.name) || !moves.some(other => other.name === '@pega/cosmos-react-core'));
  return shown.map(move => `${FRIENDLY[move.name] ?? move.name} ${move.from} → ${move.to}`);
}

/** The badge text of an upgrade check. */
export function updateLabel(check: UpdateCheck): string {
  switch (check.state) {
    case 'current': return 'Up to date';
    case 'update': return 'Update needed';
    case 'retired': return 'Update needed';
    default: return 'Unknown — republish to record it';
  }
}
/** The longer explanation shown in the details. */
export function updateDetail(check: UpdateCheck): string {
  switch (check.state) {
    case 'current': return `Built with the packages the studio publishes with today for Infinity ${check.patch}.`;
    case 'update': return `Built for Infinity ${check.patch} with older packages than the studio publishes with today: ${movesText(check.moves).join('; ')}. Republish it to build it with today's packages.`;
    case 'retired': return `Built for Infinity ${check.patch}, which the studio no longer builds for. Pick your server's version under Connect to Pega and republish it.`;
    default: return 'Published before the studio recorded which packages it was built with. Republish it once to record them; from then on the studio tells you when it needs an update.';
  }
}

// ---- Usage map --------------------------------------------------------------------------------------------------

/** One view (step form, case page, landing page…) that uses a component. */
export interface ViewUse {
  view: string;
  className: string;
  /** 'Rule-UI-View', 'Rule-UI-View-LandingPage', … */
  ruleType: string;
  ruleSet: string;
  ruleSetVersion: string;
  /** The branch of a branch ruleset ("DIYRecipe_Branch_BP-1" → "BP-1"), '' for a base ruleset. */
  branch: string;
  /** How the view uses it: as its template, or as a part inside (a field's Display as, a widget). */
  as: 'template' | 'part';
  /** The applications it was read in (set by usageAcross). */
  apps?: string[];
}

/** The instance keys of the views a `search` answer lists (TOON table, column insKey). */
export function viewKeysOf(searchText: string): string[] {
  const keys = resultColumn(searchText, 'insKey');
  const types = resultColumn(searchText, 'categoryActionKeys');
  return [...new Set(keys.filter((key, index) => /^RULE-UI-VIEW/i.test(key) && (!types[index] || /^Rule-UI-View/.test(types[index]))))];
}
/** The component rules a `search` answer lists, in upper case as Pega's keys write them. */
export function componentKeysOf(searchText: string): string[] {
  return resultColumn(searchText, 'insKey').flatMap(key => /^RULE-UI-COMPONENT (\S+)/i.exec(key)?.[1].toUpperCase() ?? []);
}
/** Does the search answer say there are more pages? */
export const hasMorePages = (searchText: string) => /^hasMore: true$/m.test(searchText);

export interface ViewRule { view: string; className: string; ruleType: string; ruleSet: string; ruleSetVersion: string; template: string; components: string[]; /** Its list of components could not be read: it may use any of them. */ partial?: boolean }
/** A `get-rule` detail 'full' answer of a view, as far as the usage map needs it; null when it is not a view. */
export function viewRuleOf(text: string): ViewRule | null {
  const ruleType = toonField(text, 'pxObjClass') ?? '';
  const view = toonField(text, 'pyRuleName') ?? '';
  if (!/^Rule-UI-View/.test(ruleType) || !view) return null;
  let components: string[] | null = null;
  try {
    const parsed = JSON.parse(toonField(text, 'pxDependencies') ?? '{}') as { components?: unknown };
    if (Array.isArray(parsed.components)) components = parsed.components.filter((name): name is string => typeof name === 'string');
  } catch { /* no list: said as partial */ }
  return { view, className: toonField(text, 'pyClassName') ?? '', ruleType, ruleSet: toonField(text, 'pyRuleSet') ?? '', ruleSetVersion: toonField(text, 'pyRuleSetVersion') ?? '', template: toonField(text, 'pyTemplateName') ?? '', components: components ?? [], ...(components ? {} : { partial: true }) };
}

/** Component key → the views that use it (only the keys asked for; every key present, [] = used nowhere). */
export function usageOf(keys: readonly string[], views: readonly ViewRule[]): Record<string, ViewUse[]> {
  const out: Record<string, ViewUse[]> = Object.fromEntries(keys.map(key => [key, [] as ViewUse[]]));
  for (const rule of views) for (const key of keys) {
    if (!rule.components.includes(key) && rule.template !== key) continue;
    out[key].push({ view: rule.view, className: rule.className, ruleType: rule.ruleType, ruleSet: rule.ruleSet, ruleSetVersion: rule.ruleSetVersion, branch: branchOfRuleSet(rule.ruleSet), as: rule.template === key ? 'template' : 'part' });
  }
  for (const key of keys) out[key].sort((a, b) => a.className.localeCompare(b.className) || a.view.localeCompare(b.view) || a.ruleSet.localeCompare(b.ruleSet));
  return out;
}

/** What to search for: one search per name prefix ("Studio_Forms_X" → "Studio_"), so a hundred components cost a few
 *  searches instead of a hundred. */
export function searchTermsFor(keys: readonly string[]): string[] {
  return [...new Set(keys.map(key => { const at = key.indexOf('_'); return at > 0 ? key.slice(0, at + 1) : key; }))].sort();
}

type Call = (name: string, args: Record<string, unknown>) => Promise<string>;
export const MAX_VIEWS = 300;
const PAGE = 50, MAX_PAGES = 10;
export interface UsageResult { usage: Record<string, ViewUse[]>; views: number; truncated: boolean; at: number;
  /** Names Pega has no component rule for in this application (missing = could not be told). */
  absent?: string[] }

/** Reads where the components are used, through Pega's authoring tool (reads only). Throws when the tool fails. */
export async function readUsage(call: Call, keys: readonly string[], options: { now?: () => number; parallel?: number } = {}): Promise<UsageResult> {
  // Stamped at the start: a publish during the reading is newer than it.
  const at = (options.now ?? Date.now)();
  const found = new Set<string>();
  let truncated = false;
  for (const term of searchTermsFor(keys)) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const text = await call('search', { searchText: term, fullText: 'true', ruleType: 'Rule-UI-View', pageSize: String(PAGE), pageNumber: String(page) });
      viewKeysOf(text).forEach(key => found.add(key));
      if (!hasMorePages(text)) break;
      if (page === MAX_PAGES) truncated = true;
    }
  }
  const all = [...found];
  if (all.length > MAX_VIEWS) truncated = true;
  const wanted = all.slice(0, MAX_VIEWS);
  const views: ViewRule[] = [];
  const parallel = Math.max(1, options.parallel ?? 4);
  for (let start = 0; start < wanted.length; start += parallel) {
    const batch = await Promise.all(wanted.slice(start, start + parallel).map(key => call('get-rule', { key, detail: 'full' })));
    // A view that could not be read may use any of them: the counts are then only a lower bound.
    for (const text of batch) { const rule = viewRuleOf(text); if (rule) views.push(rule); if (!rule || rule.partial) truncated = true; }
  }
  // Which of them this application has at all: a browser keeps the records of every server it published to.
  const present = new Set<string>();
  let listed = true;
  for (const term of searchTermsFor(keys)) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const text = await call('search', { searchText: term, ruleType: 'Rule-UI-Component', pageSize: String(PAGE), pageNumber: String(page) });
      if (!/^results\[\d+\]/m.test(text)) listed = false;
      componentKeysOf(text).forEach(key => present.add(key));
      if (!hasMorePages(text)) break;
      if (page === MAX_PAGES) listed = false;
    }
  }
  const usage = usageOf(keys, views);
  return { usage, views: views.length, truncated, at, ...(listed ? { absent: keys.filter(key => !usage[key].length && !present.has(key.toUpperCase())) } : {}) };
}

/** One reading of one application's views. Pega's authoring tool answers for the application it is connected to. */
export interface AppUsage { app: string; result: UsageResult }
/** The readings of several applications on one server as one map. A component is listed as unused ([]) only when the
 *  application connected now was read completely and no reading has a view that uses it; otherwise it is left out
 *  (= not known), so "not used" is never said on another application's word or on a partial reading. */
export function usageAcross(readings: readonly AppUsage[], current: UsageResult | null): Record<string, ViewUse[]> {
  const out: Record<string, ViewUse[]> = {};
  for (const { app, result } of readings) for (const [key, uses] of Object.entries(result.usage)) for (const use of uses) {
    const list = out[key] ??= [];
    const same = list.find(item => item.className === use.className && item.view === use.view && item.ruleSet === use.ruleSet && item.ruleSetVersion === use.ruleSetVersion);
    if (!same) list.push({ ...use, apps: [app] });
    else if (!same.apps?.includes(app)) same.apps = [...(same.apps ?? []), app];
  }
  if (current && !current.truncated) for (const key of Object.keys(current.usage)) out[key] ??= [];
  return out;
}

/** "Used in 2 views" / "Not used in <app>" (null while it was not read). */
export function usageLabel(uses: readonly ViewUse[] | undefined, app = ''): string | null {
  if (!uses) return null;
  return uses.length ? `Used in ${uses.length} view${uses.length === 1 ? '' : 's'}` : `Not used in ${app || 'any view'}`;
}
/** How a view reads in the list: "UpdatePreferences · MyOrg-DIYRecipe-Work-RecipeOrganization". */
export function viewLine(use: ViewUse): string {
  const kind = use.ruleType === 'Rule-UI-View-LandingPage' ? 'landing page' : use.as === 'template' ? 'template of the view' : 'part of the view';
  return `${use.view} (${kind}) · ${use.className}`;
}
export function whereLine(use: ViewUse): string {
  return `${use.apps?.length ? `${use.apps.join(', ')}: ` : ''}${use.branch ? `branch ${use.branch}, ` : ''}ruleset ${use.ruleSet} ${use.ruleSetVersion}`.trim();
}

/** How to remove a component nobody uses: by hand in Dev Studio (the studio never deletes rules). Publishing created two
 *  rules for each component (seen live with the authoring tool's search: a Component rule and a Text File
 *  "webwb <key> js"). */
export function removalSteps(key: string, ruleset?: string, version?: string, app = ''): string[] {
  return [
    `First check every other application that uses ${ruleset ? `ruleset ${ruleset}` : 'its ruleset'}: connect to each one and check usage there. This list covers ${app || 'the connected application'} only.`,
    `In Dev Studio, search for ${key}. Publishing created two rules: the component (Component) and its file (Text File "webwb ${key} js")${ruleset ? `, in ${ruleset}${version ? ` ${version}` : ''}` : ''}.`,
    'Check again that no view uses it (this list reads views only; a developer may have used it somewhere else since).',
    'Delete both rules from their rule forms. The ruleset version must be unlocked; the studio never deletes rules.',
  ];
}

/** Where the usage map can be read: the local studio's authoring tool, or the setup helper online once paired. */
export function usageChannel(options: { hosted: boolean; helperPaired: boolean; server: string }): 'local' | 'helper' | null {
  if (!options.server.trim()) return null;
  if (!options.hosted) return 'local';
  return options.helperPaired ? 'helper' : null;
}
export const NO_CHANNEL_TEXT = "Connect Pega's authoring tool to see usage: connect to Pega first (online, also pair the setup helper under Set up in Pega).";
