// Moving published components to another Pega environment (community research R3; forum t/13891, t/13690). Only steps
// with a source: Pega Support's answer on forum t/8287 (publishing changes the current environment only; move the
// Rule-UI-Component rules in a RAP; one App Static Service for every environment; check PCore API changes before an
// upgrade) and what the studio proved live (the application rule's save time is in a component's address, 2026-12-03;
// Pega clears a library's ticks on every republish, 2026-12-21). Pega's documentation names no component-specific steps
// for product rules or Deployment Manager, so none are invented here.
import type { PublishRecord } from './publish-kinds.ts';

export const SUPPORT_ANSWER = 'https://forums.pega.com/t/8287';
export const PCORE_CHANGES = 'https://docs.pega.com/bundle/pcore-pconnect/page/pcore-pconnect-public-apis/api/whats-new-pcore-pconnect-apis-infinity-24-1.html';

/** The standalone components to move, by ruleset version: each is one Rule-UI-Component instance (components in a
 *  library are moved with their library: librariesOf). */
export function rulesToMove(records: Record<string, PublishRecord>): { ruleset: string; keys: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const key of Object.keys(records).sort((a, b) => a.localeCompare(b))) {
    const record = records[key];
    if (record.library) continue;
    const ruleset = record.ruleset ? `${record.ruleset} ${record.rulesetVersion ?? ''}`.trim() : 'Ruleset not recorded';
    groups.set(ruleset, [...(groups.get(ruleset) ?? []), key]);
  }
  return [...groups].map(([ruleset, keys]) => ({ ruleset, keys })).sort((a, b) => (a.ruleset === 'Ruleset not recorded' ? 1 : 0) - (b.ruleset === 'Ruleset not recorded' ? 1 : 0) || a.ruleset.localeCompare(b.ruleset));
}

/** The libraries among the records (library mode), with the ruleset that holds them: their components need the
 *  Component Library rule's ticks, and the library moves whole. */
export function librariesOf(records: Record<string, PublishRecord>): string[] {
  // One entry per library, with every ruleset its components were published to (one library listed once).
  const found = new Map<string, Set<string>>();
  for (const record of Object.values(records)) {
    if (!record.library) continue;
    const name = `${record.library.name} ${record.library.version}`;
    const rulesets = found.get(name) ?? new Set<string>();
    if (record.ruleset) rulesets.add(`${record.ruleset} ${record.rulesetVersion ?? ''}`.trim());
    found.set(name, rulesets);
  }
  return [...found].map(([name, rulesets]) => `${name} (${rulesets.size ? `ruleset ${[...rulesets].sort().join(', ')}` : 'ruleset not recorded'})`).sort();
}

export interface PromotionStep { text: string; source: string }

export function promotionSteps(records: Record<string, PublishRecord>): PromotionStep[] {
  const libraries = librariesOf(records);
  const standalone = rulesToMove(records).length > 0;
  if (!standalone && !libraries.length) return [];
  return [
    { text: 'Use one App Static Service for every environment. Pega Support: two different App Static Services stop components from deploying.', source: `Pega Support on ${SUPPORT_ANSWER}` },
    { text: `Publishing changes this environment only. Export the ${standalone && libraries.length ? 'rules listed below (standalone components and libraries)' : standalone ? 'Rule-UI-Component rules listed below' : 'libraries listed below'} in a RAP from this environment and import it in the next one; publishing again does not reach it.`, source: `Pega Support on ${SUPPORT_ANSWER}` },
    { text: "In the next environment, the ruleset version that holds them must be in the application's ruleset stack, as here; otherwise Pega shows 'Component Not Found'.", source: "The studio's Component Not Found check after publish" },
    ...(libraries.length ? [{ text: `A component library is more than its components: move the Rule-UI-ComponentLibrary rule${libraries.length === 1 ? '' : 's'} (${libraries.join(', ')}), ${libraries.length === 1 ? 'its' : 'their'} Rule-UI-Component rules and the Rule-File-Text rules holding ${libraries.length === 1 ? 'its' : 'their'} files, from the ruleset named beside each library.`, source: "The studio's library publish (what it creates, proven live 2026-12-21)" }] : []),
    ...(libraries.length ? [{ text: `Open the Component Library rule${libraries.length === 1 ? '' : 's'} (${libraries.join(', ')}) there and check that the components are ticked: Pega clears the ticks whenever a library is republished.`, source: 'Proven live in this studio, 2026-12-21 (library mode)' }] : []),
    { text: 'Save the application rule once after the import (App Studio: Application menu → View Application Rule → Save). Browsers may keep a component for 7 days at the same address, and saving changes the address.', source: 'Proven live in this studio, 2026-12-03' },
    { text: "Before an upgrade, check Pega's PCore and PConnect API changes for the new version (the page Pega Support pointed to is the Infinity 24.1 one; each version has its own): components that use a changed API need an update (the studio's update check names the ones built with old packages).", source: `Pega Support on ${SUPPORT_ANSWER}; ${PCORE_CHANGES}` },
  ];
}

/** The checklist as text, for the clipboard or a file: steps, their sources, then the rules to move. */
export function promotionText(records: Record<string, PublishRecord>): string {
  const lines = ['Moving custom components to another Pega environment', ''];
  promotionSteps(records).forEach((step, index) => lines.push(`${index + 1}. ${step.text}`, `   Source: ${step.source}`));
  const groups = rulesToMove(records);
  if (groups.length) lines.push('', 'Standalone components to move (Rule-UI-Component):', ...groups.map(group => `- ${group.ruleset}: ${group.keys.join(', ')}`));
  const libraries = librariesOf(records);
  if (libraries.length) lines.push('', 'Component libraries to move (Rule-UI-ComponentLibrary, with their components and files):', ...libraries.map(library => `- ${library}`));
  lines.push('', "Not covered: Pega's documentation names no steps for components in product rules or Deployment Manager pipelines beyond moving the rules, so follow your team's usual release process for them.");
  return `${lines.join('\n')}\n`;
}
