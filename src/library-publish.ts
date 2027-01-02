// Library mode (Pega's default and preferred way since DXCB 25.1.10, Pega's docs
// "Library mode" and "Publishing library mode Constellation DX components"): components are published into one versioned
// library per Organization_Library name instead of one rule each. Pega's facts this module follows:
// - a library version holds ALL its components and a republish replaces the whole version, so every publish sends every
//   component the library already holds (this browser's record of its members, rebuilt from their saved designs);
// - one library version per ruleset version; never a branch ruleset;
// - a library overrides standalone components of the same name and blocks standalone publishes with its prefix in that
//   ruleset, so the studio refuses a library name it has published standalone components under.
// Pure apart from the localStorage record; the studio's Publish sheet (src/PublishTemplate.tsx) uses it.
import { SAMPLE_BLOCK } from './redesign-guard.ts';
import { exportFormTemplate, parseDesign, templateKey } from './studio.ts';
import type { Design, TemplateOptions } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportBoundComponents } from './pega-components.ts';
import type { PublishComponent } from './pega-components.ts';
import { displayAsComponents } from './publish-display-as.ts';
import { withStandardFiles } from './pega-dx.ts';
import { withLocalizations } from './pega-localizations.ts';
import { libraryGuardProblem, pegaLibraryLabel } from './library-guard.ts';
import type { PegaLibrary } from './library-guard.ts';
import { listedRulesStrict } from './pega-registration.ts';
import { isStepRedesign } from './flow.ts';
import type { AuthoringCall } from './pega-setup.ts';
import type { PublishRecord } from './publish-kinds.ts';

export const LIBRARY_STORAGE = 'constellation-studio.libraries.v1';
export const DEFAULT_LIBRARY_VERSION = '1.0.0';

/** The components one form publish sends: the components its fields need, Pega fields' Display-as Fields, the form. */
export function formRunComponents(design: Design, colors: Record<string, string>, options: TemplateOptions, key: string): PublishComponent[] {
  return [
    ...(options.mode === 'snapshot' ? [] : exportBoundComponents(design, colors, options)),
    ...(options.mode === 'pega' ? displayAsComponents(design, colors, key, options.label, options.look) : []),
    { componentKey: key, files: exportFormTemplate(design, colors, options) },
  ].map(withStandardFiles);
}

/** The library a component goes into: the first two parts of its key (Organization_Library). */
export const libraryOf = (componentKey: string) => componentKey.split('_').slice(0, 2).join('_');

/** One design published into a library: what rebuilds its components. */
export interface LibraryMember { designId: string; designName: string; key: string; options: TemplateOptions }
/** A library in one ruleset version on one server, as this browser published it. */
export interface LibraryRecord { server: string; ruleset: string; rulesetVersion: string; libraryName: string; version: string; members: Record<string, LibraryMember>; at: number }

export const libraryId = (server: string, ruleset: string, rulesetVersion: string, libraryName: string) =>
  [server.trim().replace(/\/+$/, '').toLowerCase(), ruleset.trim().toLowerCase(), rulesetVersion.trim(), libraryName.trim().toLowerCase()].join('|');

export function libraryRecords(storage: Pick<Storage, 'getItem'> = localStorage): Record<string, LibraryRecord> {
  try {
    const value = JSON.parse(storage.getItem(LIBRARY_STORAGE) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

export function saveLibraryRecord(record: LibraryRecord, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const all = libraryRecords(storage);
  all[libraryId(record.server, record.ruleset, record.rulesetVersion, record.libraryName)] = record;
  storage.setItem(LIBRARY_STORAGE, JSON.stringify(all));
}

export type { PegaLibrary } from './library-guard.ts';

/** One library to publish: its name and every component it will hold after this publish. */
export interface LibraryPlan { libraryName: string; version: string; components: PublishComponent[]; members: Record<string, LibraryMember> }

/**
 * The libraries a form publish goes into, with every component each will hold: this design's components grouped by
 * Organization_Library, plus the components of the other designs this browser already published into the same library
 * (rebuilt from their saved designs with the options they were published with). `problems` explains what stops it:
 * a member whose design is gone or no longer builds the same key, two designs giving one key, a name used by
 * standalone components. Nothing is sent when there is a problem.
 */
export function planLibraries(input: {
  server: string; ruleset: string; rulesetVersion: string; version?: string;
  designId: string; designName: string; options: TemplateOptions; key: string; components: PublishComponent[];
  records?: Record<string, LibraryRecord>;
  standaloneKeys?: readonly string[];
  loadDesign: (id: string) => Design;
  /** What Pega holds now (required for a real publish: a version is replaced whole, so nothing Pega lists may go missing). */
  inPega?: readonly PegaLibrary[];
}): { plans: LibraryPlan[]; problems: string[] } {
  const records = input.records ?? {};
  const problems: string[] = [];
  const groups = new Map<string, PublishComponent[]>();
  for (const component of input.components) {
    const name = libraryOf(component.componentKey);
    groups.set(name, [...(groups.get(name) ?? []), component]);
  }
  const standalone = new Set((input.standaloneKeys ?? []).map(libraryOf).map(name => name.toLowerCase()));
  const plans: LibraryPlan[] = [];
  for (const [libraryName, own] of groups) {
    if (standalone.has(libraryName.toLowerCase())) {
      problems.push(`${libraryName} already has standalone components from this studio: a library of that name would take their place in Pega. Use another Organisation or Library name (step 2).`);
      continue;
    }
    const record = records[libraryId(input.server, input.ruleset, input.rulesetVersion, libraryName)];
    if (record && record.libraryName !== libraryName) {
      problems.push(`This studio published the library as ${record.libraryName}; ${libraryName} differs only in capitals. Use ${record.libraryName.split('_').join(' and ')} as Organisation and Library (step 2).`);
      continue;
    }
    const here = (input.inPega ?? []).filter(library => library.ruleset.toLowerCase() === input.ruleset.toLowerCase() && library.rulesetVersion === input.rulesetVersion && pegaLibraryLabel(library)?.name.toLowerCase() === libraryName.toLowerCase());
    const pegaVersion = here.length === 1 ? pegaLibraryLabel(here[0])!.version : '';
    const version = input.version || pegaVersion || record?.version || DEFAULT_LIBRARY_VERSION;
    // This browser published the library, but Pega does not list it: the list is not the whole picture (another
    // application's list, paging, a filter): refuse rather than replace what may be there.
    if (record && Object.keys(record.members).length && !here.length) {
      problems.push(`This studio published ${libraryName} to ${input.ruleset}:${input.rulesetVersion}, but Pega's library list does not show it, so the studio cannot see what a publish would replace. Check the library in Infinity Studio (Records → User Interface → Component Library) and that this sign-in is for the application holding ${input.ruleset}.`);
      continue;
    }
    const members: Record<string, LibraryMember> = {};
    const components = [...own];
    const keys = new Map(own.map(component => [component.componentKey, input.designName]));
    for (const member of Object.values(record?.members ?? {})) {
      if (member.designId === input.designId) continue;
      let design: Design;
      try { design = input.loadDesign(member.designId); }
      catch {
        problems.push(`${libraryName} also holds "${member.designName}" (${member.key}), but that design is no longer on this device. Publishing would remove it from the library in Pega. Restore the design first.`);
        continue;
      }
      // A member that is now a redesigned step screen (the AI's or the rule layout's) is never rebuilt into a library: it
      // goes to Pega only through Redesign case type's guarded run (the redesign plan 3a rule 2), and Pega
      // replaces the whole library version, so the publish stops here.
      if (design.sample) { problems.push(`${libraryName} also holds "${member.designName}" (${member.key}). ${SAMPLE_BLOCK}`); continue; }
      if (design.origin || isStepRedesign(member.designId)) {
        problems.push(`${libraryName} also holds "${member.designName}" (${member.key}), which is now ${design.origin === 'ai-layout' ? 'laid out by the AI' : 'a redesigned step screen'}: such screens go into Pega only through Redesign case type, never in a library. Remove it from the library first.`);
        continue;
      }
      if (templateKey(member.options) !== member.key) {
        problems.push(`"${member.designName}" was published as ${member.key}, which its saved options no longer give. Publish that design again first.`);
        continue;
      }
      const colors = resolveTheme(design.theme);
      const rebuilt = formRunComponents(design, colors, member.options, member.key).filter(component => libraryOf(component.componentKey) === libraryName);
      for (const component of rebuilt) {
        const other = keys.get(component.componentKey);
        if (other) problems.push(`${component.componentKey} comes from both "${other}" and "${member.designName}". Rename one of them.`);
        keys.set(component.componentKey, member.designName);
      }
      components.push(...rebuilt);
      members[member.designId] = member;
    }
    members[input.designId] = { designId: input.designId, designName: input.designName, key: input.key, options: input.options };
    // Pega replaces the whole version: every component Pega lists in it must be in this publish, or it would be deleted
    // (a renamed or re-released design, a design published from another browser or tool, a field the design lost).
    const guard = libraryGuardProblem(input.inPega ?? [], { libraryName, version, ruleset: input.ruleset, rulesetVersion: input.rulesetVersion, keys: components.map(component => component.componentKey) });
    if (guard) {
      problems.push(`${guard} Nothing was sent. Publish from the design that made a listed component on this device, keep the earlier name, or use another library name.`);
      continue;
    }
    plans.push({ libraryName, version, components: components.map(component => ({ ...component, files: withLocalizations(component.files) })), members });
  }
  return { plans, problems };
}

/** Loads a saved design for planLibraries (the studio's store). */
export const designLoader = (load: (id: string) => unknown) => (id: string): Design => parseDesign(load(id));

/** Why a library version cannot be used: Pega's versions are major.minor.patch. */
export function libraryVersionProblem(version: string): string {
  return /^\d+\.\d+\.\d+$/.test(version.trim()) ? '' : 'Enter the library version as major.minor.patch, e.g. 1.0.0.';
}

/** The steps Pega's docs give after a library publish ("Adding library mode Constellation DX components to an application"). */
/** Which application Pega's library list (and so the studio's checks before this publish) covered: the sign-in's
 *  default application (the access token's app_name; DXCB 26.1.12 list-pub reads the same), not always the app the studio
 *  is connected to (live 2026-12-21: Motor Claims listed while connected to DIY Recipe Tracker). */
export const libraryListNote = (application: string) =>
  `Pega's library list checked before this publish is for the application ${application} (the application your Pega sign-in's token names). If you build another application, check its Component Library in Infinity Studio as well.`;

export const LIBRARY_NEXT_STEPS = 'In Infinity Studio, open App → Records → User Interface → Component Library, open the library, tick each component on its Components tab and save; then refresh the browser. Pega clears these ticks every time the library version is published again (seen on 26.1.1), so tick them again after each publish and save the application rule so portals load the new build.';

/** After a library publish, the members rebuilt from their saved designs that already carry this library's mark get it
 *  refreshed (version, fresh build stamp and saved version). Unmarked or differently marked records are left alone. */
export function rebuiltMemberRecords(plans: readonly LibraryPlan[], records: Record<string, PublishRecord>, publishedKey: string): Array<[string, Omit<PublishRecord, 'at'>]> {
  const out: Array<[string, Omit<PublishRecord, 'at'>]> = [];
  for (const plan of plans) for (const member of Object.values(plan.members)) {
    const earlier = records[member.key];
    // Only refresh a mark this library already gave the record: never turn a standalone record (or one marked for another
    // library, e.g. the shared Fields library of a Pega-fields design) into this library's.
    if (member.key === publishedKey || !earlier || earlier.library?.name !== plan.libraryName || libraryOf(member.key) !== plan.libraryName) continue;
    const { at: _at, build: _build, savedVersionId: _saved, legacy: _legacy, tested: _tested, ...rest } = earlier; // the test was of the earlier build
    out.push([member.key, { ...rest, library: { name: plan.libraryName, version: plan.version } }]);
  }
  return out;
}

/**
 * Standalone components Pega already holds under a library's name, whichever browser published them (the records check
 * in planLibraries knows only this browser). Pega's authoring tool lists Rule-UI-Component rules by name (live 2026-12-21
 * on 26.1.1: the name matches case-insensitively from the start, e.g. "Formfetti_Forms_" listed both library members with
 * ruleset FormFetti 01-01-01); a library member is listed there too, so a component counts as standalone when no library
 * in Pega's list holds it (a member of a library Pega lists for another application counts as standalone: the check stops
 * rather than guesses). Returns a problem, a note when the tool cannot be asked, or neither.
 */
export async function pegaStandaloneCheck(call: AuthoringCall, libraryName: string, inPega: readonly PegaLibrary[], application = ''): Promise<{ problem?: string; note?: string }> {
  let text: string;
  try { text = await call('list-rules', { ruleType: 'Rule-UI-Component', ruleName: `${libraryName}_`, ownership: 'all' }); }
  catch (error) { return { note: `Pega's authoring tool could not be asked whether ${libraryName} already has standalone components in Pega (${error instanceof Error ? error.message : String(error)}); only this browser's publishes were checked.` }; }
  const outcome = /^outcome:\s*(\w+)/m.exec(text)?.[1];
  // list-rules answers for the application the tool is opened for (appliedScope "application: active"), which may not see
  // standalone components of other applications that use the same ruleset: said in the result (not proven either way).
  const scope = { note: `Pega's authoring tool found no standalone components named ${libraryName}_… in the application it checked (${application || 'the connected application'}); components of other applications are not covered.` };
  if (outcome === 'EMPTY') return scope;
  if (outcome !== 'SUCCESS') return { problem: `Pega's authoring tool answered ${outcome ?? 'something unexpected'} when asked for components named ${libraryName}_…: the studio cannot tell whether a library of that name would replace standalone components. Nothing was sent.` };
  // Fails closed on any answer it cannot fully read (review 2026-12-21): the whole list on one page (a readable
  // "hasMore: false", as list-rules answered live), and the rows read = results[N] = returnedCount.
  const unreadable = `Pega's authoring tool answered in a form the studio cannot fully read when asked for components named ${libraryName}_…, so it cannot tell whether a library of that name would replace standalone components. Nothing was sent.`;
  // Top-level lines only (column 0), as the live answer prints them; nested blocks never count (review round 2).
  if (/^hasMore:\s*true/m.test(text)) return { problem: `Pega holds more components named ${libraryName}_… than one answer lists: check them in Pega before publishing a library of that name. Nothing was sent.` };
  if (!/^hasMore:\s*false\s*$/m.test(text)) return { problem: unreadable };
  const rows = listedRulesStrict(text);
  const returned = /^returnedCount:\s*(\d+)\s*$/m.exec(text)?.[1];
  const total = /^totalResultCount:\s*(\d+)\s*$/m.exec(text)?.[1];
  if (!rows || !rows.length || String(rows.length) !== returned || (total !== undefined && total !== returned)
    || rows.some(row => !row.ruleName || row.ruleType !== 'Rule-UI-Component')) return { problem: unreadable };
  const prefix = `${libraryName}_`.toLowerCase();
  const members = new Set(inPega.flatMap(library => library.components).map(key => key.toLowerCase()));
  const standalone = rows.filter(row => row.ruleName.toLowerCase().startsWith(prefix) && !members.has(row.ruleName.toLowerCase()));
  if (!standalone.length) return scope;
  const named = standalone.slice(0, 5).map(row => `${row.ruleName} (${row.ruleSet} ${row.ruleSetVersion})`).join(', ');
  return { problem: `${libraryName} already has standalone components in Pega: ${named}${standalone.length > 5 ? ` and ${standalone.length - 5} more` : ''}. A library of that name would take their place. Use another Organisation or Library name (step 2), or, if a library publish of yours stopped half way, check Component Library in Infinity Studio first. Nothing was sent.` };
}
