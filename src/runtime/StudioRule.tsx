// Formfetti rules runtime for published Pega templates, part 3 of 3: a view template's field joins Pega's
// form (its Submit runs the studio's checks; failed checks go to Pega's message manager), and a conversation's
// questions read their rules and checks. Source of truth: src/runtime/StudioRule.tsx (see StudioRuleDisplay.tsx).
import { useEffect } from 'react';
import { ruleState, valueProblem } from '../rules.ts';
import type { FieldRules, RuleState } from '../rules.ts';
import { pegaLocks, pegaWhens } from './StudioRuleDisplay.tsx';
import type { GetPConnect } from './StudioRuleDisplay.tsx';
import { useRuleField } from './StudioRuleField.tsx';
import type { RuleFieldForm, StudioRuleProps } from './StudioRuleField.tsx';

/** A conversation question's rules as they hold now, read from the case (as StudioRule reads them for a field). */
export function studioChatRule(getPConnect: GetPConnect, rules: FieldRules | undefined, required: boolean, property = ''): RuleState {
  const pConnect = getPConnect() as any;
  const now = ruleState(rules, required, (path: string) => { try { return pConnect.getValue(`.${path}`); } catch { return undefined; } }, pegaWhens(pConnect));
  return property && pegaLocks(pConnect, property) ? { ...now, readOnly: true } : now;
}
/** A conversation question's value check (length, pattern, range…): the same check a field runs (rules.ts). */
export function studioChatCheck(rules: FieldRules | undefined, value: unknown, label: string, translate: (words: string) => string): string {
  return valueProblem(value, rules?.check, false, label, translate);
}

let studioChecks = 0;
/** Puts a template field into Pega's context tree with its own validator, so Pega's Submit (isFormValid) runs the studio's
 * checks: the same way Pega registers its own fields (25.1 and 26.1). A field Pega already has (the same property drawn by
 * Pega in a region) is left to Pega. Returns the clean-up. Older Pega without these APIs: checks only show. */
function studioSubmitCheck(pConnect: any, property: string, label: string, problem: () => string): (() => void) | undefined {
  const PCore = (window as any).PCore;
  const tree = PCore?.getContextTreeManager?.();
  const forms = PCore?.getFormUtils?.();
  if (!tree?.addFieldNode || !tree.removeFieldNode || !forms?.setCustomValidator) return undefined;
  try {
    const context = pConnect.getContextName();
    const page = pConnect.getPageReference();
    const field = `.${property}`;
    if (!context || tree.isFieldExists?.(context, page + field)) return undefined;
    studioChecks += 1;
    const type = `studiocheck${studioChecks}${property.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    forms.setCustomValidator(type, () => problem() || null);
    tree.addFieldNode(context, page, 'StudioChecks', field, pConnect.getValue(field) ?? '', { context, pageReference: page, propertyName: field, label, value: `@P ${field}`, componentName: type });
    return () => {
      try { forms.setCustomValidator(type, () => null); tree.removeFieldNode(context, page, 'StudioChecks', field); } catch { /* the form is gone */ }
    };
  } catch { return undefined; }
}

/** Pega's Submit runs a validator for every field in its context tree (PCore.getFormUtils().isFormValid), and fields
 * drawn by a template are not in it, so the field is added there with a validator of its own (studioSubmitCheck):
 * Submit then waits for the studio's checks too. A failed check also goes to Pega's message manager. */
const useStudioForm: RuleFieldForm = ({ pConnect, property, locked, label, problem, latest, setAttempted }) => {
  // Pega submits every node of its context tree that is not read-only, with the store's value: a masked field must not be
  // in it, or the mask replaces the real value (seen live on 26.1.2).
  useEffect(() => property && !locked ? studioSubmitCheck(pConnect, property, label ?? property, () => { const found = latest.current(); if (found) setAttempted(true); return found; }) : undefined, [property, locked]);
  useEffect(() => {
    const manager = (window as any).PCore?.getMessageManager?.();
    if (!property || !manager) return undefined;
    const target = { property: `.${property}`, pageReference: pConnect.getPageReference(), context: pConnect.getContextName() };
    try { manager.clearMessages({ type: 'error', ...target }); if (problem) manager.addMessages({ messages: [{ type: 'error', message: problem }], ...target }); } catch { /* older Pega: shown below only */ }
    return () => { try { manager.clearMessages({ type: 'error', ...target }); } catch { /* gone */ } };
  }, [problem, property]);
};

/** Draws a component of a view template as its rules say now; Pega's Submit waits for its checks. */
export function StudioRule(props: StudioRuleProps) {
  return useRuleField(props, useStudioForm);
}
