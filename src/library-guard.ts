// Library mode's guard against deleting components. Pega replaces a whole library version
// on publish, so before any library publish the studio reads Pega's own list (list_component_libraries, the call DXCB
// 26.1.12 list-pub makes) and refuses anything that would remove a component Pega lists. Everything unclear in Pega's
// answer counts as "cannot tell" and refuses: an unparseable list must never read as "no library there".
// Pure, no imports: used by the browser (src/library-publish.ts) and again by the dev server just before it posts
// (vite.config.ts /publish-library), and read back after.

/** A component library Pega lists: pyLabel, pyRuleSet, pyRuleSetVersion and the names in pxComponentDefinition.
 *  readable = false when the names could not be read with certainty. */
export interface PegaLibrary { label: string; ruleset: string; rulesetVersion: string; components: string[]; readable: boolean }

/** Pega's list answer, strictly: pxResults must be an array; each entry's pxComponentDefinition a JSON array of
 *  objects with a string name, at least one (a library holds at least one component); anything else is unreadable. */
export function parseLibraryList(data: unknown): { libraries: PegaLibrary[] } | { error: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Pega answered the library list with something other than a list object.' };
  // An exactly empty object is Pega's answer for "no libraries" (seen live on 26.1.1, 2026-12-21); DXCB 26.1.12 list-pub
  // reads a missing pxResults the same way ("No server component libraries exist in application"). Anything else must
  // carry pxResults.
  if (!Object.keys(data).length) return { libraries: [] };
  const results = (data as { pxResults?: unknown }).pxResults;
  if (!Array.isArray(results)) return { error: 'Pega answered the library list without pxResults.' };
  const libraries = results.map((entry): PegaLibrary => {
    const record = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {};
    let components: string[] = [];
    let readable = false;
    try {
      const parsed: unknown = typeof record.pxComponentDefinition === 'string' ? JSON.parse(record.pxComponentDefinition) : record.pxComponentDefinition;
      if (Array.isArray(parsed) && parsed.length && parsed.every(item => item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string' && (item as { name: string }).name)) {
        components = parsed.map(item => (item as { name: string }).name);
        readable = true;
      }
    } catch { readable = false; }
    return { label: String(record.pyLabel ?? ''), ruleset: String(record.pyRuleSet ?? ''), rulesetVersion: String(record.pyRuleSetVersion ?? ''), components, readable };
  });
  return { libraries };
}

/** Two lists (the application's, and the target ruleset version's) as one, without repeats. */
export function mergeLibraryLists(...lists: PegaLibrary[][]): PegaLibrary[] {
  const seen = new Map<string, PegaLibrary>();
  for (const library of lists.flat()) {
    const id = [library.label, library.ruleset.toLowerCase(), library.rulesetVersion, library.components.join(','), library.readable].join('|');
    if (!seen.has(id)) seen.set(id, library);
  }
  return [...seen.values()];
}

const LABEL = /^([A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*)\s+(\d+\.\d+\.\d+)$/;
/** The library name and version in Pega's label ("<Org_Lib> <major.minor.patch>"), or null when it has another shape. */
export function pegaLibraryLabel(library: PegaLibrary): { name: string; version: string } | null {
  const match = LABEL.exec(library.label.trim());
  return match ? { name: match[1], version: match[2] } : null;
}

/** Whether a name Pega lists is this component key (Pega's names are the full key, the config's name; a short name
 *  after the library prefix also counts, exact case). */
const sameComponent = (listed: string, key: string, libraryName: string) => listed === key || `${libraryName}_${listed}` === key;

/**
 * What stops publishing `keys` as `libraryName` `version` into `ruleset`:`rulesetVersion`, given Pega's list; '' when
 * nothing does. Label-independent where it matters: any listed component that belongs to this library (by name prefix)
 * or equals a key being sent must be in this publish and in this ruleset version.
 */
export function libraryGuardProblem(libraries: readonly PegaLibrary[], target: { libraryName: string; version: string; ruleset: string; rulesetVersion: string; keys: readonly string[] }): string {
  const { libraryName, version, ruleset, rulesetVersion, keys } = target;
  const inTarget = (library: PegaLibrary) => library.ruleset.toLowerCase() === ruleset.toLowerCase() && library.rulesetVersion === rulesetVersion;
  const where = (library: PegaLibrary) => `${library.ruleset}:${library.rulesetVersion}`;
  const problems: string[] = [];
  for (const library of libraries) {
    // Where a library sits must be readable, or it cannot be told apart from the target.
    if (!library.ruleset.trim() || !/^\d{2}-\d{2}-\d{2}$/.test(library.rulesetVersion)) {
      problems.push(`Pega lists ${library.label || 'a library'} without a readable ruleset and version, so the studio cannot tell whether a publish would replace it.`);
      continue;
    }
    const label = pegaLibraryLabel(library);
    const named = label?.name.toLowerCase() === libraryName.toLowerCase();
    if (inTarget(library) && !label) problems.push(`Pega lists a library labelled "${library.label}" in ${where(library)} whose name and version the studio cannot read.`);
    if ((named || inTarget(library)) && !library.readable) problems.push(`Pega lists ${library.label || 'a library'} in ${where(library)} without the components in it, so the studio cannot make sure a publish keeps them.`);
    if (named && !inTarget(library)) problems.push(`Pega already has a library ${label!.name} in ${where(library)}. Publish into that ruleset version, so one library is not split across rulesets.`);
    if (named && inTarget(library) && label!.version !== version) problems.push(`${where(library)} holds ${label!.name} ${label!.version}; Pega keeps one library version per ruleset version. Publish as ${label!.version}.`);
    for (const listed of library.components) {
      const ours = listed.toLowerCase().startsWith(`${libraryName.toLowerCase()}_`) || keys.some(key => key.toLowerCase() === listed.toLowerCase() || key.toLowerCase() === `${libraryName}_${listed}`.toLowerCase());
      if (!named && !ours) continue;
      if (!keys.some(key => sameComponent(listed, key, libraryName))) problems.push(`Pega's ${library.label || 'library'} in ${where(library)} holds ${listed}, which this publish would remove or duplicate (Pega replaces the whole library).`);
      else if (!named || !inTarget(library)) problems.push(`${listed} is already in ${library.label || 'another library'} in ${where(library)}.`);
    }
  }
  const matched = libraries.filter(library => inTarget(library) && pegaLibraryLabel(library)?.name.toLowerCase() === libraryName.toLowerCase());
  if (matched.length > 1) problems.push(`Pega lists ${libraryName} more than once in ${ruleset}:${rulesetVersion}; the studio cannot tell which one a publish replaces.`);
  return [...new Set(problems)].join(' ');
}
