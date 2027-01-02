// "Explain fields" in Run in Pega: for one field of the step, in plain words, whether it is shown, required and
// read-only, and why. Pure: the caller hands over what the runner already holds (the field's view metadata config from
// the documented getRawMetadata(), Pega's own resolved answer from isVisible() / getConfigProps(), the design's rules and
// the When rule results Pega sent with the step). Nothing is written anywhere.
//
// The combination follows the runner's drawing (ConstellationPreview NodeView): hidden if either Pega's view or the
// design hides it, required if either requires it, read-only if either makes it so. A When rule counts only where Pega
// sent its result (rules.ts sentWhens / ruleState), exactly as the runner applies it.
import { conditionHolds, describeCondition, fromPegaExpression, whenRuleName } from './rules';
import type { FieldRules, WhenResult } from './rules';

export type Aspect = 'visible' | 'required' | 'readOnly';
/** One fact: its value now (undefined: the runner cannot tell) and the reasons, one plain sentence each. */
export interface Fact { value: boolean | undefined; why: string[] }
export interface FieldExplanation { label: string; property: string; control: string; value: string; visible: Fact; required: Fact; readOnly: Fact }

export interface ExplainInput {
  label: string;
  /** The property, with or without the leading dot. */
  property: string;
  /** Pega's control for it (the view metadata's type: TextInput, Integer, Date…) or the design's field kind. */
  control?: string;
  value: unknown;
  /** The field's config in Pega's view metadata as written (visibility / required / readOnly / disabled: true, false,
   *  "@E <expression>" or "@W <When rule>"). */
  config?: Record<string, unknown>;
  /** Pega's own resolved answer for its field (isVisible(), the resolved required / readOnly / disabled props). Where
   *  read-only and disabled come as one answer (the design's PegaFieldState), give `readOnlyOrDisabled` instead: then
   *  neither condition's result is asserted. */
  pega?: Partial<Record<Aspect | 'disabled' | 'readOnlyOrDisabled', boolean>>;
  /** The design's rules for the field it draws (FieldRules) and the design field's own Required tick. */
  rules?: FieldRules;
  designRequired?: boolean;
  /** Shown for review only (display mode): never editable. */
  displayOnly?: boolean;
  /** Case values by property name, for conditions the runner evaluates itself. */
  get?: (property: string) => unknown;
  /** When rule results Pega sent with the step. */
  when?: WhenResult;
}

/** The studio's field kinds (src/studio.ts fieldKinds): the design parts that take a value from the step. */
export const DESIGN_FIELD_KINDS: ReadonlySet<string> = new Set(['input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'date', 'range', 'rating', 'fileupload', 'tags', 'togglegroup', 'multiselect', 'checkboxgroup', 'richtext', 'userref', 'location', 'reference']);

type Part = { value: boolean | undefined; why: string };
const CONFIG_KEY: Record<Aspect, string> = { visible: 'visibility', required: 'required', readOnly: 'readOnly' };
const VERB: Record<Aspect, [string, string]> = {
  visible: ['shows it', 'hides it'],
  required: ['makes it required', 'leaves it optional'],
  readOnly: ['makes it read-only', 'leaves it editable'],
};
const yes = (written: unknown) => written === true || written === 'true';
const no = (written: unknown) => written === false || written === 'false';
const now = (value: boolean) => (value ? 'true' : 'false');

/** What Pega's view says about one aspect, from the written setting and Pega's resolved answer. Pega's resolved answer
 *  always wins; `evaluate` false: the runner does not work out an expression itself (its answer could be wrong). */
function pegaPart(aspect: Aspect, written: unknown, resolved: boolean | undefined, get?: (property: string) => unknown, when?: WhenResult, by = "Pega's view", evaluate = true): Part | undefined {
  const [on, off] = VERB[aspect];
  const usual = aspect === 'visible';
  // Pega's field answers differently from what the view says: say so, without inventing a cause.
  const elsewhere = (value: boolean): Part => ({ value, why: `Pega ${value ? on : off}, but not through a setting on this step's view (look at the field in App Studio).` });
  if (written === undefined || written === null || written === '') return resolved === undefined || resolved === usual ? undefined : elsewhere(resolved);
  if (yes(written) || no(written)) {
    const literal = yes(written);
    if (resolved !== undefined && resolved !== literal) return elsewhere(resolved);
    if (literal === usual) return undefined; // the default: nothing to say
    return { value: literal, why: aspect === 'visible' ? `${by} always hides it.` : `${by} always ${on}.` };
  }
  if (typeof written !== 'string') return undefined;
  const named = whenRuleName(written);
  if (named) {
    const sent = when?.(named);
    const rule = `${by} uses the When rule ${named}.`;
    if (sent !== undefined && resolved !== undefined && sent !== resolved) {
      return { value: resolved, why: `${rule} Pega sent its result for this case as ${now(sent)}, yet Pega's field ${resolved ? on : off}; the field follows Pega's field.` };
    }
    if (sent !== undefined) return { value: sent, why: `${rule} Pega sent its result for this case: ${now(sent)}, so it ${sent ? on : off}.` };
    const answer = resolved === undefined ? 'the runner cannot tell its result here.' : `Pega's field ${resolved ? on : off}.`;
    return { value: resolved, why: `${rule} Pega did not send its result with this step; ${answer}` };
  }
  if (!/^@E\s/.test(written)) {
    // Not an expression or a When rule (e.g. a property reference): Pega resolves it.
    const answer = resolved === undefined ? 'The runner cannot tell its result here.' : `Pega's field ${resolved ? on : off}.`;
    return { value: resolved, why: `${by} decides it with a setting Pega resolves (${written}). ${answer}` };
  }
  const condition = fromPegaExpression(written);
  const shown = condition ? describeCondition(condition) : written.replace(/^@E\s+/, '').trim();
  const value = resolved ?? (evaluate && condition && get ? conditionHolds(condition, get) : undefined);
  const result = value === undefined ? 'The runner cannot tell whether it holds now.' : `That is ${now(value)} now, so it ${value ? on : off}.`;
  return { value, why: `${by} ${on} when: ${shown}. ${result}` };
}

/** What the design says about one aspect (its own condition, or a When rule it names). */
function designPart(aspect: Aspect, rules: FieldRules | undefined, get: (property: string) => unknown, when?: WhenResult): Part | undefined {
  const [on, off] = VERB[aspect];
  const named = whenRuleName(rules?.pega?.[aspect]);
  if (named) {
    const sent = when?.(named);
    // Not sent: not known here. The runner then draws the field as if there were no rule; Pega may decide otherwise.
    if (sent === undefined) return { value: undefined, why: `The design uses the When rule ${named}. Pega did not send its result with this step, so it is not known here; this runner ${aspect === 'visible' ? on : off} meanwhile (Pega may decide differently).` };
    return { value: sent, why: `The design uses the When rule ${named}. Pega sent its result for this case: ${now(sent)}, so it ${sent ? on : off}.` };
  }
  const condition = rules?.[aspect];
  const text = describeCondition(condition);
  if (!condition || !text) return undefined;
  const holds = conditionHolds(condition, get);
  return { value: holds, why: `The design ${on} when: ${text}. That is ${now(holds)} now, so it ${holds ? on : off}.` };
}

/** Hidden if any part hides; unknown if a part is unknown and none hides (and the other way round for "any"). */
function combine(parts: Part[], all: boolean, fallback: boolean): boolean | undefined {
  if (!parts.length) return fallback;
  if (parts.some(part => part.value === !all)) return !all;
  return parts.some(part => part.value === undefined) ? undefined : all;
}

const DEFAULT_WHY: Record<Aspect, string> = {
  visible: 'Always shown: neither Pega\'s view nor the design has a condition for it.',
  required: 'Optional: neither Pega\'s view nor the design makes it required.',
  readOnly: 'Editable: neither Pega\'s view nor the design makes it read-only.',
};

/** A value in a few words: "(empty)", "Yes"/"No", a list joined, at most 120 characters. */
export function valueText(value: unknown): string {
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return '(empty)';
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  let written: string;
  if (Array.isArray(value)) written = value.map(item => (item && typeof item === 'object' ? JSON.stringify(item) : String(item))).join(', ');
  else if (typeof value === 'object') { try { written = JSON.stringify(value); } catch { written = String(value); } }
  else written = String(value);
  return written.length > 120 ? `${written.slice(0, 119)}…` : written;
}

export function explainField(input: ExplainInput): FieldExplanation {
  const config = input.config ?? {};
  const get = input.get ?? (() => undefined);
  const facts = {} as Record<Aspect, Fact>;
  for (const aspect of ['visible', 'required', 'readOnly'] as const) {
    const parts: Part[] = [];
    // Read-only and Disabled told apart by Pega: each its own answer. Given as one answer (readOnlyOrDisabled): false
    // settles both; true says the field is locked without saying which setting did it, so no expression is asserted.
    const joint = aspect === 'readOnly' && input.pega?.readOnly === undefined && input.pega?.disabled === undefined ? input.pega?.readOnlyOrDisabled : undefined;
    const resolvedOf = (own: boolean | undefined) => (joint === false ? false : own);
    const evaluate = joint !== true;
    const pega = pegaPart(aspect, config[CONFIG_KEY[aspect]], resolvedOf(input.pega?.[aspect]), input.get, input.when, "Pega's view", evaluate);
    if (pega) parts.push(pega);
    if (aspect === 'readOnly') {
      // Pega's "Disabled" setting: drawn read-only too (pegaStates counts disabled as read-only).
      const disabled = pegaPart('readOnly', config.disabled, resolvedOf(input.pega?.disabled), input.get, input.when, "Pega's view (Disabled)", evaluate);
      if (disabled) parts.push(disabled);
      if (joint === true && !parts.some(part => part.value === true)) parts.push({ value: true, why: "Pega's field is read-only (its Read-only or Disabled setting; the runner cannot tell which)." });
      if (input.displayOnly) parts.push({ value: true, why: 'This step shows it for review only (display mode), so it cannot be changed here.' });
    }
    if (aspect === 'required' && input.designRequired) parts.push({ value: true, why: 'The design marks it required.' });
    const design = designPart(aspect, input.rules, get, input.when);
    if (design) parts.push(design);
    const all = aspect === 'visible';
    const fallback = aspect === 'visible';
    facts[aspect] = { value: combine(parts, all, fallback), why: parts.length ? parts.map(part => part.why) : [DEFAULT_WHY[aspect]] };
  }
  const property = input.property.trim().replace(/^\./, '');
  return { label: input.label.trim() || property || 'This field', property, control: input.control ?? '', value: valueText(input.value), ...facts };
}

/** The headline of a fact: "Shown" / "Hidden" / "Shown or hidden: not known here", and so on. */
export function factWord(aspect: Aspect, value: boolean | undefined): string {
  const words: Record<Aspect, [string, string, string]> = {
    visible: ['Shown', 'Hidden', 'Shown or hidden: not known here'],
    required: ['Required', 'Optional', 'Required or not: not known here'],
    readOnly: ['Read-only', 'Editable', 'Read-only or not: not known here'],
  };
  return value === undefined ? words[aspect][2] : value ? words[aspect][0] : words[aspect][1];
}
