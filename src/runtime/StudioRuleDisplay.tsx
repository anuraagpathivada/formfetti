// Formfetti rules runtime for published Pega templates, part 1 of 3: Pega's When rule results and the
// read-only display's "shown when" (a DETAILS template: nothing entered, so no checks and nothing added to Pega's
// form). Ships as StudioRuleDisplay.tsx next to rules.ts in every template with rules (studio.ts editableFormFiles).
// Part 2 (StudioRuleField.tsx) draws a field by its rules; part 3 (StudioRule.tsx) adds it to Pega's Submit.
// Source of truth: src/runtime/. `npm run sync:runtime` embeds the three for the exporters (studio-rule-source.ts),
// with the imports pointed at the shipped files ('./rules', './StudioRuleDisplay', './StudioRuleField').
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ruleProperties, ruleState, sentWhens } from '../rules.ts';
import type { FieldRules, RuleState } from '../rules.ts';

/** The template's getPConnect (Pega's typedefs type it; the rules read it through `any`, as before). */
export type GetPConnect = () => unknown;

/** Pega's When rule results for this step, as sent with it (the store's context_data summary_of_when_conditions__, live
 * 26.1.1). A When rule Pega did not send is not applied (rules.ts sentWhens). */
export function pegaWhens(pConnect: any) {
  try { return sentWhens((window as any).PCore?.getStore?.()?.getState?.()?.data?.[pConnect.getContextName?.() ?? '']?.context_data?.caseInfo?.content?.summary_of_when_conditions__); } catch { return sentWhens(undefined); }
}

/** Pega marks a property this person may only read (an access control policy that masks its value) in the step's field
 * metadata (live 26.1.2, 2026-12-30: fields.X.isReadOnly, value "*0871"). Pega's own fields turn read-only then; a
 * drawn field has to as well: Pega accepts the mask as a new value, so writing it back destroys the real one. */
export function pegaLocks(pConnect: any, property: string): boolean {
  try { return [pConnect.getFieldMetadata?.(property.replace(/^\./, ''))].flat().some((entry: any) => entry?.isReadOnly === true); } catch { return false; }
}

/** What a rule component reads, as one string: the watched properties' values and Pega's When results for this step. */
export function watchedSnapshot(pConnect: any, properties: string[]): string {
  const get = (path: string) => { try { return pConnect.getValue(`.${path}`); } catch { return undefined; } };
  let whens: unknown;
  try { whens = (window as any).PCore?.getStore?.()?.getState?.()?.data?.[pConnect.getContextName?.() ?? '']?.context_data?.caseInfo?.content?.summary_of_when_conditions__; } catch { whens = undefined; }
  try { return JSON.stringify([properties.map(get), whens ?? null]); } catch { return `${Date.now()}-${Math.random()}`; }
}

/** Re-renders when what the rules read changes, not on every change to Pega's store (review B13: a large form had every
 * rule component redraw per keystroke anywhere). Subscribes through the store as before; compares a snapshot. */
export function useWatched(pConnect: any, properties: string[]) {
  const [, tick] = useState(0);
  const latest = useRef({ pConnect, properties });
  latest.current = { pConnect, properties };
  const key = properties.join('|');
  useEffect(() => {
    const store = (window as any).PCore?.getStore?.();
    if (!store?.subscribe) return undefined;
    let last = watchedSnapshot(latest.current.pConnect, latest.current.properties);
    return store.subscribe(() => {
      const now = watchedSnapshot(latest.current.pConnect, latest.current.properties);
      if (now !== last) { last = now; tick(count => count + 1); }
    });
  }, [key]);
}

/** Read-only display: hides a component while its "shown when" rule is false; values come from the case (re-read when
 * Pega's store changes). Nothing is entered here, so there are no checks and nothing is added to Pega's form. */
export function StudioRuleDisplay({ getPConnect, rules, children }: { getPConnect: GetPConnect; rules: FieldRules; children: (rule: RuleState) => ReactNode }) {
  const pConnect = getPConnect() as any;
  useWatched(pConnect, ruleProperties(rules));
  const get = (path: string) => { try { return pConnect.getValue(`.${path}`); } catch { return undefined; } };
  const rule = ruleState(rules, false, get, pegaWhens(pConnect));
  return rule.visible ? <>{children(rule)}</> : null;
}
