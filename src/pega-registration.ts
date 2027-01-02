// After a publish: can the application see the component? The most reported Constellation publish problem is
// "Component Not Found": the component was published to a ruleset that is not in the application's ruleset stack
// (Infinity '25 enforces it) — forums.pega.com/t/…/12311 and …/12715.
// Pega's authoring tool answers it (list-rules, read-only, checked live 2026-12-03 on 26.1.1): a Rule-UI-Component
// listed with ownership "stack" is visible through the application's stack; one listed only with ownership "all"
// exists but the application cannot see it; neither: not there.
import type { AuthoringCall } from './pega-setup.ts';
import { decodeToon } from './toon.ts';

export type RegistrationState = 'visible' | 'not-in-stack' | 'missing' | 'unknown';
export interface Registration { state: RegistrationState; ruleSet?: string; ruleSetVersion?: string; reason?: string; /** Every copy the application sees (exact name), newest version first. */ copies?: { insKey: string; ruleSet: string; ruleSetVersion: string }[] }

/** Splits one TOON row (comma-separated, double-quoted values may hold commas). */
function cells(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted && char === '\\' && line[index + 1] === '"') { current += '"'; index += 1; }
    else if (char === '"') { if (quoted && line[index + 1] === '"') { current += '"'; index += 1; } else quoted = !quoted; }
    else if (char === ',' && !quoted) { out.push(current); current = ''; }
    else current += char;
  }
  out.push(current);
  return out.map(cell => cell.trim());
}

/** The rows of a list-rules answer as objects (header from "results[N]{a,b,…}:"); [] when EMPTY or unreadable. */
export function listedRules(text: string): Record<string, string>[] {
  if (!/^outcome:\s*SUCCESS/m.test(text)) return [];
  const lines = text.split('\n');
  const at = lines.findIndex(line => /^results\[\d+\]\{[^}]*\}:\s*$/.test(line.trim()));
  if (at < 0) return [];
  const header = /\{([^}]*)\}/.exec(lines[at])![1].split(',').map(name => name.trim());
  const rows: Record<string, string>[] = [];
  for (const line of lines.slice(at + 1)) {
    if (!/^\s{2,}\S/.test(line)) break;
    const values = cells(line.trim());
    rows.push(Object.fromEntries(header.map((name, index) => [name, values[index] ?? ''])));
  }
  return rows;
}

/**
 * The rows of a list-rules answer, or null when any part cannot be read for sure (library publish, review 2026-12-21):
 * exactly one top-level results block, every row with as many cells as the header and no open quote.
 */
export function listedRulesStrict(text: string): Record<string, string>[] | null {
  const lines = text.split('\n');
  const heads = lines.map((line, index) => ({ line, index })).filter(({ line }) => /^results\[/.test(line));
  if (heads.length !== 1) return null;
  const head = /^results\[(\d+)\]\{([^}]*)\}:\s*$/.exec(heads[0].line);
  if (!head) return null;
  const header = head[2].split(',').map(name => name.trim());
  const rows: Record<string, string>[] = [];
  for (const line of lines.slice(heads[0].index + 1)) {
    if (!/^ {2}\S/.test(line)) break; // rows are indented two spaces (live answers); anything else ends them
    if ((line.match(/"/g) ?? []).length % 2 && !/\\"/.test(line)) return null;
    const values = cells(line.trim());
    if (values.length !== header.length) return null;
    rows.push(Object.fromEntries(header.map((name, index) => [name, values[index]])));
  }
  return rows.length === Number(head[1]) ? rows : null;
}

const OUTCOME = /^outcome:\s*(\w+)/m;
/** Asks Pega's authoring tool whether the application can see a published component. Never throws. */
export async function checkRegistration(call: AuthoringCall, componentKey: string): Promise<Registration> {
  const list = (ownership: 'stack' | 'all') => call('list-rules', { ruleType: 'Rule-UI-Component', ruleName: componentKey, ownership, pageSize: 100 });
  // ruleName also lists longer names that start with it (live): a whole answer without the
  // exact name says the same as an empty one.
  const none = (text: string) => { const outcome = OUTCOME.exec(text)?.[1]; return outcome === 'EMPTY' || (outcome === 'SUCCESS' && /^hasMore:\s*false/m.test(text) && !!listedRulesStrict(text)); };
  try {
    const stack = await list('stack');
    const outcome = OUTCOME.exec(stack)?.[1];
    const seen = listedRules(stack).filter(row => row.ruleName === componentKey).sort((a, b) => a.ruleSetVersion < b.ruleSetVersion ? 1 : a.ruleSetVersion > b.ruleSetVersion ? -1 : 0);
    if (seen.length) return { state: 'visible', ruleSet: seen[0].ruleSet, ruleSetVersion: seen[0].ruleSetVersion, copies: seen.map(row => ({ insKey: row.insKey ?? '', ruleSet: row.ruleSet ?? '', ruleSetVersion: row.ruleSetVersion ?? '' })) };
    if (!none(stack)) return { state: 'unknown', reason: `Pega's authoring tool answered ${outcome ?? 'something unexpected'}.` };
    const all = await list('all');
    const hidden = listedRules(all).find(row => row.ruleName === componentKey);
    if (hidden) return { state: 'not-in-stack', ruleSet: hidden.ruleSet, ruleSetVersion: hidden.ruleSetVersion };
    return none(all) ? { state: 'missing' } : { state: 'unknown', reason: "Pega's authoring tool did not answer clearly." };
  } catch (error) {
    return { state: 'unknown', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** A component's settings and regions as "name:format:label" (groups flattened), sorted. A region's label names its field
 *  and property, so the same regions bound to something else count as different. */
export function propertyNames(properties: unknown): string[] {
  if (!Array.isArray(properties)) return [];
  return properties.flatMap(item => !item || typeof item !== 'object' ? [] : [
    ...(typeof (item as { name?: unknown }).name === 'string' ? [`${(item as { name: string }).name}:${String((item as { format?: unknown }).format ?? '')}:${String((item as { label?: unknown }).label ?? '')}`] : []),
    ...propertyNames((item as { properties?: unknown }).properties),
  ]).sort();
}
/** The settings and regions of the component Pega holds, from its rule (the text field with a JSON "properties" list);
 *  null when the rule does not say. */
export async function publishedProperties(call: AuthoringCall, insKey: string): Promise<string[] | null> {
  try {
    for (const value of Object.values(decodeToon(await call('get-rule', { key: insKey, detail: 'full' })))) {
      if (typeof value !== 'string' || !value.includes('"properties"')) continue;
      try { const parsed = JSON.parse(value) as { properties?: unknown }; if (Array.isArray(parsed.properties)) return propertyNames(parsed.properties); } catch { /* not JSON */ }
    }
  } catch { /* could not be read */ }
  return null;
}

/** What the publish result says about it: a line, and whether it is a problem. */
export function registrationMessage(componentKey: string, registration: Registration, published: { rulesetName: string; rulesetVersion: string }): { text: string; problem: boolean } | null {
  const where = `${registration.ruleSet ?? published.rulesetName} ${registration.ruleSetVersion ?? published.rulesetVersion}`;
  switch (registration.state) {
    case 'visible': return { text: `Checked in Pega: your application can use ${componentKey} (ruleset ${where} is in its stack).`, problem: false };
    case 'not-in-stack': return { text: `${componentKey} is in Pega, but your application cannot use it: ruleset ${where} is not in the application's ruleset stack, so Pega shows "Component Not Found". Add the ruleset to the application (Dev Studio: the application rule's rulesets), or publish to a ruleset that is in the stack.`, problem: true };
    case 'missing': return { text: `Pega accepted the publish, but its authoring tool does not list ${componentKey} yet. Wait a moment and check under App Studio → Library, or publish again.`, problem: true };
    default: return null;
  }
}

/** The "Component Not Found" check after any publish (Publish to Pega, Export as DX component, a flow's "Publish all
 *  screens"): each published component asked once, read only; lines Pega could not answer are left out (unknown). */
export async function registrationLines(call: AuthoringCall, componentKeys: string[], published: { rulesetName: string; rulesetVersion: string }): Promise<{ ok: string[]; problems: string[] }> {
  const lines = (await Promise.all([...new Set(componentKeys)].map(async key => registrationMessage(key, await checkRegistration(call, key), published)))).filter(line => line !== null);
  return { ok: lines.filter(line => !line.problem).map(line => line.text), problems: lines.filter(line => line.problem).map(line => line.text) };
}

/** Was the component in Pega before this publish? Asked before publishing, the same read-only way as the check above;
 *  when Pega cannot say, this browser's own publish record decides. */
export async function existedBefore(call: AuthoringCall | null, componentKey: string, publishedHere: boolean): Promise<boolean> {
  if (!call) return publishedHere;
  const registration = await checkRegistration(call, componentKey);
  return registration.state === 'unknown' ? publishedHere : registration.state !== 'missing';
}

/** The caching note, only for components that were already in Pega (a first publish has no old copy anywhere).
 *  Proven live 2026-12-03 (26.1.1): Pega's loader puts the application rule's update time in a component's address
 *  (…/api/application/v2/components/<key>.js?v=<time>) and lets browsers keep it 7 days; saving the application rule
 *  changes the address. */
export function republishNote(republished: string[]): string | null {
  if (!republished.length) return null;
  const names = republished.length === 1 ? republished[0] : `${republished.slice(0, -1).join(', ')} and ${republished.at(-1)}`;
  return `Republished ${names}: people who opened ${republished.length === 1 ? 'it' : 'them'} before may still see the old copy (Pega lets browsers keep a component for 7 days at the same address). To roll it out to everyone, save the application rule once (App Studio: Application menu → View Application Rule → Save, no changes needed); every portal opened afterwards loads the new version. Just your own browser: DevTools → Network → Disable cache, then reload.`;
}
