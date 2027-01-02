// "Push to a theme rule": replace the Theme Json of an EXISTING Pega theme rule (Rule-UI-Theme) with the design's Pega
// theme, through Pega's rule service over the DX API (data_views/D_pxRuleService to read, data/D_pxRuleService to save:
// the same service Pega's own authoring tools use; checked on 26.1 for views). Pega's authoring tool cannot do this: its
// get-rule returns only a theme rule's ruleset and availability (26.1, 2026-11-22).
// Rules the studio keeps to:
// - never creates a theme rule, a ruleset or a branch (user's rule): the person names an existing theme rule;
// - never touches Pega's own themes (Aries, Bootes, …), which live in Pega's rulesets (Pega-*, Theme-*). Not pyIsOTBTheme:
//   a copy made with Save as keeps that flag "true" (Studio Recipe Organization in CustomConstellation, 26.1, 2026-11-22);
// - only a rule in an unlocked ruleset the application owns can be saved; Pega refuses the rest and the studio says why;
// - follows Pega's branch logic: when branch development is on for the connecting operator, the theme is saved into that
//   branch (`<ruleset>_Branch_<branch>`) and reaches the ruleset when the branch is merged. Pega
//   creates a missing branch ruleset on the first save (happened on 26.1, 2026-11-22: CustomConstellation_Branch_BP-1),
//   so the studio saves into a branch only when that branch ruleset already exists. The preference is read first
//   (D_pxSessionDetails → pxRecordManagementPreferences, read only); when it cannot be read, nothing is saved;
// - skipping the branch is the person's explicit choice, not recommended: branch development is switched off for the
//   save (D_pxSetBranchDevelopmentPreferences), checked off before saving, and switched back on right after;
// - the previous Theme Json is kept, so the person can put it back with one click.
import type { DxRequest } from './pega-setup';

/** A theme rule as Pega's rule service returns it (only the fields the studio reads; the rest is sent back unchanged). */
export interface ThemeRule {
  key: string;
  name: string;
  label: string;
  ruleSet: string;
  version: string;
  /** The theme's overrides JSON (Theme Json in Pega), as text. */
  definition: string;
  pegaOwned: boolean;
  raw: Record<string, unknown>;
}

const THEME_PREFIX = 'RULE-UI-THEME ';
/** Pega's own themes: never replaced. */
const PEGA_RULESETS = /^(Pega|Theme-)/i;

/** Theme rule keys among search results ("RULE-UI-THEME <NAME> #<date>"). */
export const themeKeysOf = (keys: string[]) => keys.filter(key => key.toUpperCase().startsWith(THEME_PREFIX));

/** The theme rule's name from its key. */
export const themeNameOf = (key: string) => key.slice(THEME_PREFIX.length).split(' #')[0];

const text = (value: unknown) => typeof value === 'string' ? value : '';

/** Reads Pega's rule-service answer for a theme rule. Throws when it is not one. */
export function parseThemeRule(key: string, data: unknown): ThemeRule {
  const wrapped = (data ?? {}) as { pyResponseData?: unknown; data?: { pyResponseData?: unknown } };
  const payload = wrapped.pyResponseData ?? wrapped.data?.pyResponseData;
  let raw: Record<string, unknown>;
  try { raw = typeof payload === 'string' ? JSON.parse(payload) : (payload as Record<string, unknown>); } catch { throw new Error('Pega answered with something that is not a rule.'); }
  if (!raw || typeof raw !== 'object' || text(raw.pxObjClass) !== 'Rule-UI-Theme') throw new Error(`${themeNameOf(key)} is not a theme rule.`);
  const ruleSet = text(raw.pyRuleSet);
  return {
    key,
    name: text(raw.pyRuleName) || themeNameOf(key),
    label: text(raw.pyLabel) || text(raw.pyRuleName) || themeNameOf(key),
    ruleSet,
    version: text(raw.pyRuleSetVersion),
    definition: text(raw.pyDefinition),
    pegaOwned: !ruleSet || PEGA_RULESETS.test(ruleSet),
    raw,
  };
}

/** Why this rule must not be replaced, or ''. */
export function pushProblem(rule: ThemeRule): string {
  if (rule.pegaOwned) return `${rule.label} is one of Pega's own themes (${rule.ruleSet}). Save it as a copy in your application's ruleset first (⋮ → Save as in Pega), then push to the copy.`;
  return '';
}

/** Short words for a theme JSON: its main colour and font, or that it is empty or not JSON. */
export function themeSummary(definition: string): string {
  if (!definition.trim()) return 'empty';
  try {
    const theme = JSON.parse(definition) as { base?: { palette?: Record<string, unknown>; 'font-family'?: unknown } };
    const parts = [text(theme.base?.palette?.['brand-primary']), text(theme.base?.['font-family']).split(',')[0].replace(/['"]/g, '')].filter(Boolean);
    return parts.length ? parts.join(', ') : 'no colour or font set';
  } catch { return 'not valid JSON'; }
}

/** The rule-service body that saves `definition` as the rule's Theme Json (everything else unchanged). */
export function themeSaveBody(rule: ThemeRule, definition: string, note: string, branch = ''): string {
  const schema: Record<string, unknown> = { ...rule.raw, pyDefinition: definition };
  // Pega fills these itself on save (same as the view saves Pega's own tool makes).
  for (const name of Object.keys(schema)) if (/^px(Update|Commit|Save|InstanceLock)/.test(name)) delete schema[name];
  return JSON.stringify({ data: { pyRuleInsKey: rule.key, pyRuleSchema: JSON.stringify(schema), pyActionMetadata: JSON.stringify({ changeDescription: note.slice(0, 200), ...(branch ? { pyBranchID: branch } : {}) }) } });
}

const parameters = (key: string) => encodeURIComponent(JSON.stringify({ pyRuleInsKey: key }));
const problemOf = (data: unknown) => {
  const details = ((data ?? {}) as { errorDetails?: { localizedValue?: string; message?: string }[]; localizedValue?: string }).errorDetails ?? [];
  return details.map(item => item.localizedValue || item.message).filter(Boolean).join('; ');
};

/** Theme rules whose name contains `name` (Pega's rule search, the person's own sign-in). */
export async function findThemeRules(dx: DxRequest, name: string): Promise<string[]> {
  return (await searchThemeRules(dx, name)).keys;
}

/** The search's page size: a full page may have left rules out. */
const SEARCH_PAGE = 200;
async function searchThemeRules(dx: DxRequest, name: string): Promise<{ keys: string[]; full: boolean }> {
  const response = await dx('data_views/D_pxAIAssistantRuleSearch', { method: 'POST', body: JSON.stringify({ dataViewParameters: { searchText: name.trim(), targetSource: 'Rules', matchType: 'contains', pageSize: String(SEARCH_PAGE) } }) });
  if (response.status !== 200) throw new Error(`Pega's rule search answered ${response.status}${problemOf(response.data) ? `: ${problemOf(response.data)}` : ''}.`);
  const rows = ((response.data ?? {}) as { data?: { pzInsKey?: string }[] }).data ?? [];
  return { keys: themeKeysOf(rows.map(row => row.pzInsKey ?? '')), full: rows.length >= SEARCH_PAGE };
}

export async function readThemeRule(dx: DxRequest, key: string): Promise<ThemeRule> {
  const response = await dx(`data_views/D_pxRuleService?dataViewParameters=${parameters(key)}`);
  if (response.status !== 200) throw new Error(`Pega did not return ${themeNameOf(key)} (${response.status}${problemOf(response.data) ? `: ${problemOf(response.data)}` : ''}).`);
  return parseThemeRule(key, response.data);
}

/** The connecting operator's branch development preference (D_pxSessionDetails, read only). */
export async function branchPreference(dx: DxRequest): Promise<{ on: boolean; branch: string }> {
  const response = await dx('data_views/D_pxSessionDetails');
  if (response.status !== 200) throw new Error(`Could not read your branch settings in Pega (${response.status}), so nothing was saved.`);
  const data = (response.data ?? {}) as { pxRecordManagementPreferences?: { pyBranchDevToggle?: unknown; pyBranch?: unknown }; data?: { pxRecordManagementPreferences?: { pyBranchDevToggle?: unknown; pyBranch?: unknown } } };
  const preferences = data.pxRecordManagementPreferences ?? data.data?.pxRecordManagementPreferences;
  if (!preferences) throw new Error('Pega did not say whether branch development is on for your operator, so nothing was saved.');
  return { on: preferences.pyBranchDevToggle === true || preferences.pyBranchDevToggle === 'true', branch: text(preferences.pyBranch) };
}

/** The branch a ruleset belongs to ("CustomConstellation_Branch_BP-1" → "BP-1"), or ''. */
export const branchOf = (ruleSet: string) => /_Branch_(.+)$/.exec(ruleSet)?.[1] ?? '';

/** Where a push lands. */
export interface PushTarget {
  /** 'ruleset': straight into the rule's ruleset (no branch work); 'branch': into the operator's branch, merged later;
   * 'bypass': straight into the ruleset although branch development is on (the person chose to skip the branch). */
  mode: 'ruleset' | 'branch' | 'bypass';
  ruleSet: string;
  branch: string;
}

/** Where the theme would be saved for this operator setting, or why it cannot be (pure). */
export function pushTarget(rule: ThemeRule, preference: { on: boolean; branch: string }, bypass = false): PushTarget | { problem: string } {
  const own = branchOf(rule.ruleSet);
  if (own) {
    // The person picked a branch copy: it can only be saved in its own branch.
    if (preference.on && preference.branch && preference.branch.toLowerCase() !== own.toLowerCase()) return { problem: `${rule.label} here is the copy in branch ${own}, but the operator the studio connects with works in branch ${preference.branch}. Pick the copy in ${preference.branch}, or the one in the base ruleset.` };
    if (!preference.on) return { problem: `${rule.label} here is the copy in branch ${own}, and branch development is off for the operator the studio connects with. Pega saves branch rules only in their branch: switch branch development on for ${own}, or pick the theme rule in the base ruleset.` };
    return { mode: 'branch', ruleSet: rule.ruleSet, branch: own };
  }
  if (!preference.on) return { mode: 'ruleset', ruleSet: rule.ruleSet, branch: '' };
  if (!preference.branch) return { problem: 'Branch development is on for the operator the studio connects with, but Pega did not say which branch, so nothing was saved.' };
  if (bypass) return { mode: 'bypass', ruleSet: rule.ruleSet, branch: preference.branch };
  return { mode: 'branch', ruleSet: `${rule.ruleSet}_Branch_${preference.branch}`, branch: preference.branch };
}

/** Plain words for where the push lands. */
export function targetText(rule: ThemeRule, target: PushTarget): string {
  if (target.mode === 'ruleset') return `Saves into ${rule.ruleSet} ${rule.version}.`;
  if (target.mode === 'bypass') return `Saves straight into ${rule.ruleSet} ${rule.version}, skipping branch ${target.branch}. Branch development is switched off for the save and back on right after.`;
  return `Saves into branch ${target.branch} (${target.ruleSet}). Merge the branch in Pega to put it into ${branchOf(rule.ruleSet) ? 'the base ruleset' : rule.ruleSet}.`;
}

/** Does a version of this ruleset exist (Pega's rule search)? */
async function ruleSetExists(dx: DxRequest, name: string): Promise<boolean> {
  const response = await dx('data_views/D_pxAIAssistantRuleSearch', { method: 'POST', body: JSON.stringify({ dataViewParameters: { searchText: name, targetSource: 'Rules', matchType: 'contains', pageSize: '200' } }) });
  if (response.status !== 200) throw new Error(`Could not confirm that ruleset ${name} exists (${response.status}${problemOf(response.data) ? `: ${problemOf(response.data)}` : ''}), so nothing was saved.`);
  const rows = ((response.data ?? {}) as { data?: { pzInsKey?: string }[] }).data ?? [];
  return rows.some(row => (row.pzInsKey ?? '').toUpperCase().startsWith(`RULE-RULESET-VERSION ${name.toUpperCase()} `));
}

/** Where the push would land for the connecting operator, checked against Pega (the branch ruleset must exist). */
export async function planPush(dx: DxRequest, rule: ThemeRule, bypass = false): Promise<PushTarget> {
  const problem = pushProblem(rule);
  if (problem) throw new Error(problem);
  const target = pushTarget(rule, await branchPreference(dx), bypass);
  if ('problem' in target) throw new Error(target.problem);
  if (target.mode === 'branch' && !branchOf(rule.ruleSet) && !await ruleSetExists(dx, target.ruleSet)) {
    throw new Error(`Branch ${target.branch} has no ${target.ruleSet} ruleset yet, and Pega would create it on the first save. The studio never creates rulesets: add ${rule.ruleSet} to branch ${target.branch} in Pega first (Dev Studio → the branch → Add ruleset), then push again.`);
  }
  // A save from the base rule into a branch where the theme already has a copy would replace that copy unread (someone's
  // branch work): the copy has to be picked, read and compared first (review).
  // Ruleset names compared without case (the branch name comes from the operator's preference text; review).
  if (target.ruleSet.toUpperCase() !== rule.ruleSet.toUpperCase()) {
    const found = await searchThemeRules(dx, rule.name);
    if (found.full) throw new Error(`Pega's rule search found too many rules named like ${rule.name} to be sure the branch has no copy of it, so nothing was saved. Use a more distinctive theme name, or push from the branch copy.`);
    const names = new Set([rule.name.toUpperCase(), themeNameOf(rule.key).toUpperCase()]);
    const others = found.keys.filter(key => key !== rule.key && names.has(themeNameOf(key).toUpperCase()));
    for (const key of others) {
      if ((await readThemeRule(dx, key)).ruleSet.toUpperCase() === target.ruleSet.toUpperCase()) throw new Error(`${rule.label} already has a copy in ${target.ruleSet} (branch ${target.branch}). Pick that copy in the list so the studio reads it before saving; nothing was saved.`);
    }
  }
  return target;
}

const setBranchDevelopment = (dx: DxRequest, on: boolean, branch: string) =>
  dx(`data_views/D_pxSetBranchDevelopmentPreferences?dataViewParameters=${encodeURIComponent(JSON.stringify(on ? { BranchDevelopment: 'true', Branch: branch } : { BranchDevelopment: 'false' }))}`);

const putRule = async (dx: DxRequest, rule: ThemeRule, definition: string, note: string, branch: string) => {
  const response = await dx(`data/D_pxRuleService?dataViewParameters=${parameters(rule.key)}`, { method: 'PUT', body: themeSaveBody(rule, definition, note, branch) });
  if (response.status < 200 || response.status >= 300) {
    const said = problemOf(response.data);
    throw new Error(`Pega did not save ${rule.label} (${response.status})${said ? `: ${said}` : ''}. The rule's ruleset (${rule.ruleSet} ${rule.version}) must be unlocked and your operator allowed to change rules.`);
  }
};

/** Saves `definition` into the rule where `planPush` says. Resolves with where it went; throws with Pega's words when
 * it refuses. `bypass` (not recommended) saves into the ruleset itself although branch development is on. */
export async function saveThemeRule(dx: DxRequest, rule: ThemeRule, definition: string, note: string, bypass = false, onlyInto = '', shown?: PushTarget): Promise<PushTarget> {
  const target = await planPush(dx, rule, bypass);
  // The save goes where the person was shown, or nowhere (branch development switched since; review).
  const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
  if (shown && !(shown.mode === target.mode && same(shown.ruleSet, target.ruleSet) && same(shown.branch, target.branch))) throw new Error(`Pega would now save this into ${target.ruleSet}${target.mode === 'branch' ? ` (branch ${target.branch})` : ''}, not ${shown.ruleSet} as shown, so nothing was saved. Find the rule again to see where it would go.`);
  // A put back goes only into the ruleset the rule was pushed to and read from, never into a branch copy it never read.
  if (onlyInto && target.ruleSet !== onlyInto) throw new Error(`Pega would save this into ${target.ruleSet}, not ${onlyInto} where the push went, so nothing was saved. Put the earlier theme back in Pega.`);
  if (target.mode !== 'bypass') { await putRule(dx, rule, definition, note, target.mode === 'branch' ? target.branch : ''); return target; }
  const off = await setBranchDevelopment(dx, false, '');
  let saved: unknown = null;
  try {
    if (off.status !== 200 || (await branchPreference(dx)).on) throw new Error(`Pega did not switch branch development off for the save, so nothing was saved (it would have gone into branch ${target.branch}).`);
    await putRule(dx, rule, definition, note, '');
    saved = target;
  } finally {
    const back = await setBranchDevelopment(dx, true, target.branch).catch(() => ({ status: 0, data: null }));
    const restored = back.status === 200 && await branchPreference(dx).then(preference => preference.on && preference.branch === target.branch).catch(() => false);
    if (!restored) {
      const what = saved ? `Saved into ${rule.ruleSet}, but` : 'And';
      // eslint-disable-next-line no-unsafe-finally -- the operator must hear that branch development stayed off, even after a save error
      throw new Error(`${what} Pega did not switch branch development back on (branch ${target.branch}) for the operator the studio connects with. Switch it back on in Pega (Dev Studio → your profile → Branch development preferences).`);
    }
  }
  return target;
}

/** What the studio keeps after a push so "Put back the earlier one" survives a re-select or a reload: the Pega server,
 * the ruleset the rule was read from and saved into, the Theme Json pushed and the one it replaced. */
export interface EarlierTheme { server: string; ruleSet: string; key: string; pushed: string; earlier: string }

/** Where the earlier Theme Json of a theme rule is kept: per Pega server, ruleset and rule name (a reload finds the rule
 * again by name). The record names its server and ruleset too; earlierThemeFor checks both. */
export const earlierThemeKey = (server: string, rule: Pick<ThemeRule, 'name' | 'ruleSet'>) => `constellation-studio.pega-theme-earlier.${server.trim().toLowerCase()}|${rule.ruleSet}|${rule.name.toUpperCase()}`;

/** The earlier Theme Json to offer for this rule, or null. Offered only on the same server, for the rule in the same
 * ruleset, while it still holds exactly what the studio pushed: when someone changed it in Pega since, putting the
 * earlier one back would undo their change too (and the click re-reads the rule before it saves, LookPanel). */
export function earlierThemeFor(stored: unknown, server: string, rule: Pick<ThemeRule, 'definition' | 'ruleSet' | 'key'>): string | null {
  if (!stored || typeof stored !== 'object') return null;
  const record = stored as Partial<EarlierTheme>;
  if (typeof record.pushed !== 'string' || typeof record.earlier !== 'string' || typeof record.server !== 'string' || typeof record.ruleSet !== 'string' || typeof record.key !== 'string') return null;
  // The very rule pushed (its key names the ruleset version's instance), not a later copy holding the same theme.
  if (record.server.trim().toLowerCase() !== server.trim().toLowerCase() || record.ruleSet !== rule.ruleSet || record.key !== rule.key) return null;
  return rule.definition.trim() === record.pushed.trim() ? record.earlier : null;
}

/** Refuses a save when the rule in Pega no longer holds what the studio read (someone changed it since). */
export function changedSince(read: Pick<ThemeRule, 'definition'>, now: Pick<ThemeRule, 'definition'>): string {
  return read.definition.trim() === now.definition.trim() ? '' : 'The theme rule was changed in Pega since the studio read it, so nothing was saved. Find it again to see its Theme Json now.';
}
