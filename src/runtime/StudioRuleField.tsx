// Formfetti rules runtime for published Pega templates, part 2 of 3: draws a component as its rules say now
// (shown / required / read-only when, value checks; src/rules.ts). On its own (StudioRuleEdit) it is the layout of an
// Editable widget, whose Save runs the checks; StudioRule.tsx (part 3) adds the field to Pega's Submit in a view.
// Source of truth: src/runtime/StudioRuleField.tsx (see StudioRuleDisplay.tsx for how the three parts ship).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { fieldWarning, ruleProperties, ruleState, valueProblem } from '../rules.ts';
import type { FieldRules, RuleState } from '../rules.ts';
import { pegaLocks, pegaWhens, useWatched } from './StudioRuleDisplay.tsx';
import type { GetPConnect } from './StudioRuleDisplay.tsx';

export interface StudioRuleProps {
  getPConnect: GetPConnect;
  rules?: FieldRules;
  property?: string;
  setting?: string;
  contains?: Array<[string, string]>;
  label?: string;
  required?: boolean;
  quiet?: boolean;
  /** A drawn field shows the problem itself (its `problem` prop: marked invalid, described by it), so it is not
   *  printed again under it. */
  inline?: boolean;
  /** warning: the field's "warn when" message while it holds (Pega '25+ field warning; never blocks Submit), '' when
   *  hidden, read-only or not holding. A drawn field shows it itself (its `warning` prop). */
  children: (rule: RuleState & { problem: string; warning: string }) => ReactNode;
}

/** What a field hands to Pega's form (StudioRule.tsx): called as a hook, in the same place on every render. */
export type RuleFieldForm = (field: { pConnect: any; property: string | undefined; locked: boolean; label: string | undefined; problem: string; latest: { current: () => string }; setAttempted: (attempted: boolean) => void }) => void;

/** The property a setting is bound to in App Studio ("@P .Prop" → ".Prop"), else the fallback (the design's). */
function boundTo(pConnect: any, name: string | undefined, fallback: string | undefined): string | undefined {
  const reference = name ? pConnect.getStateProps?.()?.[name] : undefined;
  return typeof reference === 'string' && reference.startsWith('.') ? reference.slice(1) : fallback;
}
/** The studio's messages ("… is required.", value checks) in the user's language: Pega's localization for this view,
 * as the template's own text (getLocalizationService().getLocalizedText; English where Pega has no translation). */
function translator(pConnect: any): (words: string) => string {
  const service = (() => { try { return pConnect.getLocalizationService?.() as { getLocalizedText?: (input: string) => string } | undefined; } catch { return undefined; } })();
  return (words: string): string => (service?.getLocalizedText ? service.getLocalizedText(words) || words : words);
}

/** Empty, undefined and null are the same "nothing" (Pega's store gives undefined first, then ''). */
const plain = (value: unknown) => (value === undefined || value === null ? '' : value);
const lockedBy = (pConnect: any, property: string | undefined) => !!property && pegaLocks(pConnect, property);
const withLock = (rule: RuleState, locked: boolean): RuleState => (locked ? { ...rule, readOnly: true } : rule);
/** A hidden field goes back to the value it opened with, out of Pega's changed list; a masked value is never written. */
function putBack(pConnect: any, name: string, value: unknown, opened: unknown) {
  if (pegaLocks(pConnect, name)) return;
  const back = plain(value) === plain(opened) ? value : opened;
  try { pConnect.getActionsApi().updateFieldValue(`.${name}`, back ?? '', { removePropertyFromChangedList: true }); } catch { /* not editable here */ }
}

/** Draws a component as its rules say now. Values come from the case (re-read when Pega's store changes). A field's
 * failed check shows under it. useForm puts the field into Pega's form (a view's template) or does nothing (an
 * Editable widget); only useForm sets `attempted`, so without it "is required" waits for a change. */
export function useRuleField({ getPConnect, rules, property: designed, setting, contains, label, required = false, quiet = false, inline = false, children }: StudioRuleProps, useForm: RuleFieldForm) {
  const pConnect = getPConnect() as any;
  // The property the field's Value setting is bound to in App Studio, else the design's.
  const property = boundTo(pConnect, setting, designed);
  // Fields inside this component (when it has a "shown when"): hiding it drops what was typed in them (probe 8).
  const inside = (contains ?? []).map(([fallback, name]) => boundTo(pConnect, name, fallback)).filter((found): found is string => Boolean(found));
  // Redraws when its own value, a property its rules read, a field inside it or Pega's When results change (B13).
  useWatched(pConnect, [...(property ? [property] : []), ...ruleProperties(rules), ...inside]);
  const get = (path: string) => { try { return pConnect.getValue(`.${path}`); } catch { return undefined; } };
  const translate = translator(pConnect);
  // The design's rules, and Pega's own lock on the property (a masked value): never required, checked or warned then.
  const locked = lockedBy(pConnect, property);
  const stateNow = () => withLock(ruleState(rules, required, get, pegaWhens(pConnect)), lockedBy(pConnect, property));
  const problemNow = () => {
    const now = stateNow();
    return property && now.visible && !now.readOnly ? valueProblem(get(property), rules?.check, now.required, label ?? '', translate) : '';
  };
  const rule = stateNow();
  // Warn only: shown under an editable field while its condition holds; never part of the form's checks (Submit goes on).
  const warning = property && rule.visible && !rule.readOnly ? fieldWarning(rules, get, pegaWhens(pConnect), translate) : '';
  // Like Pega's fields: "is required" waits until the value changed or Submit ran (value checks show at once).
  const first = useRef(property ? get(property) : undefined);
  const [attempted, setAttempted] = useState(false);
  const touched = attempted || (property ? plain(get(property)) !== plain(first.current) : false);
  const raw = problemNow();
  // The "required" message alone (the value is empty), in whatever language it was translated to.
  const missing = property ? valueProblem(get(property), undefined, true, label ?? '', translate) : '';
  const problem = raw && (touched || raw !== missing) ? raw : '';
  const latest = useRef(problemNow);
  latest.current = problemNow;
  useForm({ pConnect, property, locked, label, problem, latest, setAttempted });
  // Like Pega's own fields (probe 8, live 26.1): a field its condition hides goes back to the value it opened with, so
  // a value typed before it was hidden is neither kept nor submitted (user decision, 2026-11-27). The change Pega
  // recorded for it is dropped too (removePropertyFromChangedList, pcore typedefs actions/api.d.ts updateFieldValue),
  // also when the value did not change: a pre-filled value the field registered when it was shown is then not
  // submitted either, as Pega leaves its own hidden fields out of the Submit.
  const openedInside = useRef(Object.fromEntries(inside.map(name => [name, get(name)])));
  useEffect(() => {
    if (rule.visible) return;
    const reset = [...(property ? [[property, first.current]] : []), ...inside.map(name => [name, openedInside.current[name]])] as Array<[string, unknown]>;
    for (const [name, opened] of reset) putBack(pConnect, name, get(name), opened);
  }, [rule.visible, property]);
  if (!rule.visible) return null;
  // quiet: a conversation's question, whose problem the conversation shows itself.
  const warned = quiet || problem ? '' : warning;
  return <>{children({ ...rule, problem: quiet ? '' : problem, warning: warned })}{problem && !quiet && !inline ? <p className='studio-rule-problem' role='alert'>{problem}</p> : null}{warned && !inline ? <p className='studio-rule-warning' role='status'><span aria-hidden='true'>⚠ </span>{warned}</p> : null}</>;
}

/** An Editable widget's layout adds nothing to Pega's form: the widget checks its fields on Save. */
const useNoForm: RuleFieldForm = () => undefined;

/** A component of an Editable widget's layout: its rules and checks shown; the widget's Save runs the checks. */
export function StudioRuleEdit(props: StudioRuleProps) {
  return useRuleField(props, useNoForm);
}
