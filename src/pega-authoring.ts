// Changes the studio writes into a Pega application through Pega's Infinity Authoring tools (Pega Infinity 26.1+,
// github.com/pegasystems/infinity-ai-plugins): every write goes into a branch the user names, never the base rulesets,
// and Pega's own branch review and merge decide what reaches the application.
//
// Pure builders (tested in pega-authoring.test.ts):
//  - validateRule: a Pega validate rule (Rule-Obj-Validate) with the design's field checks, so Pega itself refuses bad
//    values on the server, also when data arrives another way than the published form;
//  - templateViewUpdate: an assignment view switched to a published studio FORM template, with the template's settings
//    as App Studio would write them when you pick it (view config, JSON config, dependencies, property index);
//  - viewConditionUpdate: a view's own fields given the design's shown/required/read-only rules as Pega conditions.
// The tool calls themselves go through the studio server (server/authoring-server.ts).
import { decodeToon, withoutStamps } from './toon.ts';
import type { ToonObject } from './toon.ts';
import { conditionClauses, isGroup, readsOperator, toPegaExpression, whenRuleName } from './rules.ts';
import type { FieldCheck, FieldRules, RuleClause, RuleCondition, RuleItem } from './rules.ts';
import { DEFAULT_TEXT, fieldKinds, flatten, lines, pegaGroupHeading, propertyName, slotNameOf } from './studio.ts';
import { choiceParts } from './rich.ts';
import { choiceSourceOf } from './widgets.ts';
import { screensOf } from './form-sections.ts';
import { dateTypeOf, inputTypeOf } from './field-types.ts';
import { flatSettings, propertyPath } from './pega-fields.ts';
import type { Design, StudioNode } from './studio.ts';
import { branchOfRuleSet } from './authoring-rules.ts';
import { valuesOf } from './custom-components.ts';
import { BINDING } from './pega-components.ts';
import type { PegaPropertyType } from './custom-components.ts';

export { branchProblem } from './authoring-rules.ts';

/** A Pega rule name from free text: letters and digits, starting with a letter, at most 64 characters. */
export function ruleName(text: string, fallback = 'StudioRule'): string {
  const name = text.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '');
  return (name || fallback).slice(0, 64);
}

/** A condition as a bare Pega expression (toPegaExpression writes it with the @E prefix views use). */
const bare = (condition: RuleCondition) => toPegaExpression(condition).replace(/^@E\s+/, '');
/** A condition as a server-side Pega expression (validate and when rules): double-quoted strings, Pega's String library. */
export const serverExpression = (condition: RuleCondition) => bare(condition)
  .replace(/'((?:[^'\\]|\\.)*)'/g, (_all, body: string) => quoted(body.replace(/\\(.)/g, '$1')))
  // Views use Pega's CONTAINS operator; the server's rule expressions use the String library.
  .replace(/(\.[A-Za-z_][\w.]*) CONTAINS ("(?:[^"\\]|\\.)*")/g, '@(Pega-RULES:String).contains($1, $2)');
const quoted = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** One check of one field, as a Pega expression that is TRUE when the value is wrong, and the message Pega shows. */
export interface FieldValidation { property: string; label: string; expression: string; message: string }

/** The Pega validations for one field: required (always or when), then range, length and pattern. */
export function fieldValidations(property: string, label: string, options: { required?: boolean; requiredWhen?: RuleCondition; check?: FieldCheck; number?: boolean }): FieldValidation[] {
  const p = `.${property}`, name = label.trim() || property;
  const empty = `${p} == ""`, filled = `${p} != ""`;
  const out: FieldValidation[] = [];
  if (options.required) out.push({ property, label: name, expression: empty, message: `${name} is required.` });
  else if (conditionClauses(options.requiredWhen).some(clause => clause.property)) out.push({ property, label: name, expression: `(${serverExpression(options.requiredWhen!)}) && ${empty}`, message: `${name} is required.` });
  const check = options.check;
  if (!check) return out;
  const say = (fallback: string) => check.message?.trim() || fallback;
  if (check.min !== undefined || check.max !== undefined) {
    const parts = [check.min !== undefined && `${p} < ${check.min}`, check.max !== undefined && `${p} > ${check.max}`].filter(Boolean).join(' || ');
    const range = check.min !== undefined && check.max !== undefined ? `between ${check.min} and ${check.max}` : check.min !== undefined ? `at least ${check.min}` : `at most ${check.max}`;
    out.push({ property, label: name, expression: `${filled} && (${parts})`, message: say(`${name} must be ${range}.`) });
  }
  if (check.minLength !== undefined || check.maxLength !== undefined) {
    const length = `@(Pega-RULES:String).length(${p})`;
    const parts = [check.minLength !== undefined && `${length} < ${check.minLength}`, check.maxLength !== undefined && `${length} > ${check.maxLength}`].filter(Boolean).join(' || ');
    out.push({ property, label: name, expression: `${filled} && (${parts})`, message: say(`${name} has the wrong length.`) });
  }
  if (check.pattern) out.push({ property, label: name, expression: `${filled} && !@(Pega-RulesEngine:String).pxContainsViaRegex(${p}, ${quoted(`^(?:${check.pattern})$`)}, true)`, message: say(`${name} is not in the expected format.`) });
  return out;
}

/** Lists (a page list of references): a "== \"\"" check is not valid on them, so the server rule leaves them out. */
const LIST_FIELD_KINDS = new Set(['multiselect', 'checkboxgroup']);
/** Every field of a design with something Pega can check on the server. Each check applies only while the field is
 *  shown (its own "shown when" and its layouts', withLayoutVisibility) and not read-only by a rule: a hidden or locked
 *  field must never block Submit with "X is required." (the user cannot fill it). */
export function designValidations(design: Design, skip: ReadonlySet<string> = new Set()): FieldValidation[] {
  const out: FieldValidation[] = [];
  for (const node of flatten(design.root)) {
    if (skip.has(node.id)) continue;
    if (!fieldKinds.has(node.kind) || node.kind === 'checkbox' || node.kind === 'switch' || LIST_FIELD_KINDS.has(node.kind)) continue;
    const property = propertyName(node);
    if (!property || !(node.required || node.rules?.required || node.rules?.check)) continue;
    // Hidden or read-only by a When rule: only Pega knows when, and a server expression cannot ask it. Pega's own field
    // enforces Required where it is shown and editable; the server rule leaves the field out (else a hidden field could
    // block Submit).
    if (whenFor(node, 'visible') || whenFor(node, 'readOnly') || layoutsAbove(design.root, node.id).some(layout => whenFor(layout, 'visible'))) continue;
    // Each "shown when" on the way down (the layouts', then the field's own) as its own guard: a free-form server
    // expression has no one-level limit, so none is lost (withLayoutVisibility may have to drop one for Pega's builder).
    const shownWhen = [...layoutsAbove(design.root, node.id).map(layout => layout.rules?.visible), node.rules?.visible]
      .filter((condition): condition is RuleCondition => !!condition && conditionClauses(condition).some(clause => clause.property));
    const guards = [
      ...shownWhen.map(condition => `(${serverExpression(condition)})`),
      ...(conditionClauses(node.rules?.readOnly).some(clause => clause.property) ? [`!(${serverExpression(node.rules!.readOnly!)})`] : []),
    ];
    // A "required when" with a When rule: Pega's rule decides (its field enforces it); the condition the design keeps next
    // to it is only what Set up builds a new When rule from, so the server rule does not check it a second time.
    const requiredWhen = whenFor(node, 'required') ? undefined : node.rules?.required;
    const checks = fieldValidations(property, node.text || node.name, { required: node.required, requiredWhen, check: node.rules?.check, number: node.kind === 'slider' || node.kind === 'rating' });
    // A range bound to two properties (its "Upper value property"): the upper end is required and checked like the lower
    // one, and the lower value may not exceed it (the template field's own check, pega-fields.ts rangeProblem).
    // Read as publishing reads it (pega-fields.ts propertyPath), so the rule checks the property the field is bound to.
    const upper = node.kind === 'range' && typeof node.options?.upperProperty === 'string' ? propertyPath(node.options.upperProperty, '') : '';
    if (upper && upper !== property) {
      const name = (node.text || node.name).trim() || property;
      checks.push(...fieldValidations(upper, `${name} (upper value)`, { required: node.required, requiredWhen, check: node.rules?.check }));
      checks.push({ property: upper, label: `${name} (upper value)`, expression: `.${property} != "" && .${upper} != "" && .${property} > .${upper}`, message: `${name}: the lower value must not exceed the upper value.` });
    }
    out.push(...checks.map(check => guards.length ? { ...check, expression: `${guards.join(' && ')} && (${check.expression})` } : check));
  }
  return out;
}

/** An embedded "expression evaluates to true" condition (Pega's 1FreeFormExpressionBoolean function alias).
 *  pyConditionValue1 is the rendered pySignature ("{expression}" → the expression), as
 *  rules-rule-obj-validate/examples/pyValidWhen/embed-whencondition-clause.md and SKILL.md step 3 ("Pre-render
 *  pyConditionValue1 … by substituting the values into the pySignature") describe, and what Pega 26.1.1 keeps: the
 *  "false" of examples/pyValidationValues/property-validations-with-conditions.md read back as the expression (live
 *  2026-12-11). */
function expressionCondition(expression: string, baseClass: 'Rule-Obj-Validate' | 'Rule-Obj-When') {
  return {
    pyConditionLabel: 'A', pyConditionFieldName: 'true', pyConditionOperation: '=', pyConditionValue1: expression,
    pyConditionValue1Purpose: '1FreeFormExpressionBoolean', pyConditionValue1String: `${expression} `, pyConditionValue1StringLabel: '[expression evaluates to true]',
    pyCallParams: { expression },
    pyFunctionData: {
      pyBaseClass: baseClass, pyCity: '1FreeFormExpressionBoolean', pyClassName: '@baseclass', pyEcho: '[expression evaluates to true]', pyLabel: '[expression evaluates to true]',
      pyName: '1FreeFormExpressionBoolean', pyReturnType: 'boolean', pyRuleSet: 'Pega-RULES', pySignature: '{expression}', pyUsage: 'java',
      pyParameters: [{ pyParametersParamDesc: 'expression evaluates to true', pyParametersParamIntelliValidateAs: 'Primary.pyExpressionBuilder', pyParametersParamName: 'expression', pyParametersParamType: 'HTMLProperty', pyParametersParamValue: expression }],
      pyUIParameters: [{ pyNodeCaption: '1', pyParametersParamDesc: 'expression evaluates to true', pyParametersParamIntelliValidateAs: 'Primary.pyExpressionBuilder', pyParametersParamName: 'expression', pyParametersParamType: 'HTMLProperty', pyReference: '1' }],
    },
  };
}

/** Content for create-rule (Rule-Obj-Validate, Pega's declarative "ACTIVITY" form): one row per check. */
/** The studio's record of what it wrote into its validate rule, kept in the rule's description: the row count and the
 *  properties ("Studio rows: 2 (.A, .B)"). Set up reads it back to tell its own rows from a developer's. */
export const studioRowsNote = (validations: FieldValidation[]) => `Studio rows: ${validations.length} (${validations.map(item => `.${item.property}`).join(', ')})`;
export function validateRule(options: { className: string; name: string; label: string; description: string; validations: FieldValidation[] }) {
  return {
    pyActivityName: options.name, pyLabel: options.label.slice(0, 64), pyClassName: options.className, pyActivityType: 'ACTIVITY', pyDescription: `${options.description} ${studioRowsNote(options.validations)}`.slice(0, 500),
    pyValidationValues: [{
      pxListSubscript: '1', pyLabel: 'Default Validation', pyColumnExpanded: true,
      // No pxListSubscript on a row: Pega numbers the rows itself (the example's row subscript read back missing on
      // 26.1.1, live 2026-12-11; the group's own "1" was kept).
      pyValidations: options.validations.map(item => ({
        pyPropertyName: `.${item.property}`, pyPropertyMode: 'String', pyValidationType: 'ValidateProperty',
        pyRequired: 'false', pyContinue: 'true', pyConditions: 'true', pyMessageValue: quoted(item.message),
        pyValidWhen: { pyCondition: [expressionCondition(item.expression, 'Rule-Obj-Validate')] },
      })),
    }],
  };
}

/** The parts of a Rule-UI-View the studio changes; JSON fields arrive (and are sent) as strings, as Pega stores them. */
export interface PegaView {
  pxViewMetadata: string; pyJsonConfig?: string; pxContextMetadata?: string; pxDependencies?: string; pyTemplateName?: string;
  /** Names of the regions in the view's content list (pyContent), in order, and the view's class (pyClassName). */
  contentRegions?: string[]; className?: string;
  /** Per content region, the property each entry binds (parseRuleText). */
  contentFields?: string[][];
}
interface ViewNode { type: string; name?: string; config?: Record<string, unknown>; children?: ViewNode[] }
interface TemplateProperty { name: string; format?: string; defaultValue?: unknown }
const parse = <T>(text: string | undefined, fallback: T): T => { try { return text ? JSON.parse(text) as T : fallback; } catch { return fallback; } };
/** Settings App Studio keeps on the view, not in the template's JSON config. */
// `instructions`: the step's own instructions or banner ("@PARAGRAPH Name"); dropping it lost a banner on a template update.
const VIEW_KEYS = new Set(['template', 'ruleClass', 'localeReference', 'NumCols', 'instructions']);

/**
 * Switches a view to a published studio FORM template, as App Studio does when you pick it: the template's settings at
 * their defaults (values the view already has for the same settings are kept), one region per content picker (existing
 * region content is kept by name; the view's fields stay in "Fields"), the template in the dependencies and its bound
 * properties in the property index. `config` is the template's config.json.
 *
 * Pega draws a view from its content list (pyContent), so every region is also an entry there. The update patches that
 * list by position (send it with listUpdateMode "patch"): regions the view already has in the same place stay as they
 * are ({}), new ones are added. A view whose regions sit in another order cannot be patched safely: `problem` says so,
 * and the template is then picked in App Studio instead.
 */
export function templateViewUpdate(view: PegaView, config: { componentKey: string; properties: TemplateProperty[] }, prefill: Record<string, ViewFieldEntry> = {}, options: { resetSettings?: boolean } = {}) {
  const meta = parse<ViewNode>(view.pxViewMetadata, { type: 'View', children: [] });
  const old = meta.config ?? {};
  // Settings may sit in App Studio groups (one per field): open them up.
  config = { ...config, properties: flatSettings(config.properties) };
  const settings: Record<string, unknown> = {};
  // The view's current values win (App Studio may have changed them), unless the settings are reset to the design.
  const reset: string[] = [];
  const keptBindings: string[] = [];
  for (const property of config.properties) {
    if (property.format === 'CONTENTPICKER' || property.defaultValue === undefined) continue;
    // A property binding follows the design (D11, seen live 2026-12-09: the chilli was re-bound to .HeatLevel, the view
    // kept "@P .SpiceLevel" and Pega saved the old property). Kept quietly, a stale binding writes to the wrong property.
    const keep = property.name in old && !options.resetSettings;
    settings[property.name] = keep ? old[property.name] : property.defaultValue;
    const differs = property.name in old && JSON.stringify(old[property.name]) !== JSON.stringify(property.defaultValue);
    if (options.resetSettings && differs) reset.push(`${property.name}: ${JSON.stringify(old[property.name])} → ${JSON.stringify(property.defaultValue)}`);
    // A kept binding that differs from the design is named, never silent: the published component then reads and writes
    // the view's property, not the design's (an App Studio re-bind, or a design change that needs "Reset").
    else if (keep && differs && property.format === BINDING) keptBindings.push(`${property.name}: the view keeps ${JSON.stringify(old[property.name])}, the design binds ${JSON.stringify(property.defaultValue)}`);
  }
  const regionsBefore = new Map((meta.children ?? []).filter(child => child.type === 'Region').map(child => [child.name ?? '', child]));
  // A region of a template with Pega fields gets its field placed (copied from Pega's own entry for that property) when
  // it is new or still empty. Empty ones exist when the view used the same template before in another mode (its regions
  // keep their names): seen live on 26.1, 2026-11-18, where only new regions were filled and nothing was placed.
  const fill = (name: string) => Boolean(prefill[name]) && !(regionsBefore.get(name)?.children?.length);
  const placed = config.properties.filter(property => property.format === 'CONTENTPICKER' && fill(property.name)).map(property => property.name);
  const regions = config.properties.filter(property => property.format === 'CONTENTPICKER').map(property => {
    const before = regionsBefore.get(property.name);
    if (!fill(property.name)) return before ?? { type: 'Region', name: property.name, children: [] };
    return { ...(before ?? {}), type: 'Region', name: property.name, children: [prefill[property.name].meta] };
  });
  const viewConfig: Record<string, unknown> = { ...Object.fromEntries(Object.entries(old).filter(([key]) => VIEW_KEYS.has(key))), template: config.componentKey, ...settings };
  const nextMeta: ViewNode = { ...meta, config: viewConfig, children: regions };
  const bound = [
    ...Object.values(settings).filter((value): value is string => typeof value === 'string' && /^@P \.[A-Za-z]/.test(value)).map(value => value.slice(3)),
    ...placed.flatMap(name => propertiesIn(prefill[name].meta)),
  ];
  const context = parse<Record<string, unknown>>(view.pxContextMetadata, {});
  const properties = [...new Set([...(Array.isArray(context.$properties) ? context.$properties as string[] : []), ...bound])];
  const dependencies = parse<{ components?: string[] }>(view.pxDependencies, {});
  const components = [...new Set([...(dependencies.components ?? []).filter(name => name !== old.template), 'Region', config.componentKey])];
  const current = view.contentRegions ?? ['Fields'];
  // The content list must match the metadata's regions, or a positional patch would land on the wrong entries.
  const metaRegions = (meta.children ?? []).filter(child => child.type === 'Region').length;
  // Metadata that does not parse to a View must never be rewritten from scratch (all its fields would be lost).
  const metaBroken = !view.pxViewMetadata || meta.type !== 'View';
  const unreadable = metaBroken || (view.contentRegions !== undefined && view.contentRegions.length > 0 && view.contentRegions.length !== metaRegions) || (view.contentRegions !== undefined && view.contentRegions.length === 0 && metaRegions > 0);
  const wanted = regions.map(region => region.name ?? '');
  const prefix = current.every((name, index) => wanted[index] === name);
  const pyContent = wanted.map((name, index) => index < current.length ? (placed.includes(name) ? { pyContent: [prefill[name].content] } : {}) : { pxObjClass: 'Pega-UI-Content-Region', pyComponentName: 'Region', pyDisplayLabel: 'Region', pyName: name, ...(view.className ? { pyPromptClass: view.className } : {}), pyContent: prefill[name] ? [prefill[name].content] : [] });
  return {
    problem: metaBroken ? 'Could not read the view\'s metadata (pxViewMetadata), so nothing was changed. Pick the template in App Studio instead.'
      : unreadable ? `Could not read the view's content list as Pega stores it (${view.contentRegions!.length} region${view.contentRegions!.length === 1 ? '' : 's'} read, ${metaRegions} in its metadata), so nothing was changed. Pick the template in App Studio instead.`
      : prefix ? '' : `The view's regions (${current.join(', ')}) are not the first regions of the template; pick the template in App Studio instead.`,
    /** Regions that got their field in this update. */
    placed,
    /** Settings put back to the design's value (resetSettings), "name: old → new". */
    reset,
    /** Property bindings the view keeps although the design binds another property (named in Set up's preview). */
    keptBindings,
    pyContent,
    pxViewMetadata: JSON.stringify(nextMeta),
    pyJsonConfig: JSON.stringify(settings),
    pyTemplateName: config.componentKey,
    pxContextMetadata: JSON.stringify({ ...context, $properties: properties }),
    pxDependencies: JSON.stringify({ ...dependencies, components }),
  };
}

/**
 * Is `before` an earlier (or later) release of the Field component `next` that the template `templateKey` brings?
 * Studio_Forms_ClaimV3 brings Studio_Fields_ClaimV3Rating: Studio_Fields_ClaimRating and …ClaimV2Rating are its other
 * releases. The whole name must match, never only its start: Studio_Fields_ClaimReviewRating is another design's part.
 */
export function samePart(before: string, next: string, templateKey: string): boolean {
  const [organization, , name = ''] = templateKey.split('_');
  const prefix = `${organization}_Fields_`, base = name.replace(/V\d+$/, '');
  if (!base || !next.startsWith(prefix + name) || !before.startsWith(prefix + base)) return false;
  const suffix = next.slice((prefix + name).length);
  return !!suffix && /^(?:V\d+)?$/.test(before.slice((prefix + base).length, -suffix.length)) && before.endsWith(suffix) && before.length >= (prefix + base + suffix).length;
}

/**
 * A republish gives the design's own Field components (Display as: rating, slider…) a new name with the template's.
 * Regions that already hold their field are left as they are, so those fields kept showing the EARLIER release (live
 * 2026-12-29: a fixed slider was published and the step went on showing the old one). Here such a field gets the new
 * release's component and nothing else: only a component of this same design (another Display as was somebody's choice
 * in App Studio and stays), and only where Pega's own content list (`stored`, decoded from the rule) holds the same
 * field with the same component at the same place. `left` names the ones to change by hand.
 */
export function renewCompanions(update: { pxViewMetadata: string; pyContent: unknown[] }, stored: unknown, prefill: Record<string, ViewFieldEntry>, templateKey: string): { pxViewMetadata: string; pyContent: unknown[]; renewed: string[]; left: string[] } {
  const own = `${templateKey.split('_')[0]}_Fields_`, renewed: string[] = [], left: string[] = [];
  const meta = parse<ViewNode>(update.pxViewMetadata, { type: '' });
  const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  const propertyOf = (node: ViewNode) => typeof node.config?.value === 'string' && node.config.value.startsWith('@P .') ? node.config.value.slice(4) : '';
  const patches = (meta.children ?? []).map((region, index) => {
    const wanted = new Map<string, string>();
    const collect = (node: ViewNode) => { if (propertyOf(node)) wanted.set(propertyOf(node), node.type); (node.children ?? []).forEach(collect); };
    if (region.type === 'Region' && prefill[region.name ?? '']) collect(prefill[region.name ?? ''].meta);
    if (!wanted.size) return {};
    // The same walk through the metadata and Pega's content list; null = nothing changed below.
    const walk = (node: ViewNode, held: unknown): Record<string, unknown> | null => {
      const inside = isRecord(held) && Array.isArray(held.pyContent) ? held.pyContent as unknown[] : [];
      const matches = inside.length === (node.children ?? []).length;
      let touched = false;
      const pyContent = (node.children ?? []).map((child, at) => {
        const property = propertyOf(child), next = wanted.get(property);
        const entry = matches ? inside[at] : undefined;
        if (property && next?.startsWith(own) && next !== child.type && child.type.startsWith(own)) {
          const same = isRecord(entry) && entry.pyComponentName === child.type && String(entry.pyValue ?? '').replace(/^(?:@P )?\./, '') === property;
          if (!same || !samePart(child.type, next, templateKey)) { left.push(`.${property} (${child.type})`); return {}; }
          child.type = next; touched = true; renewed.push(property);
          return { pyComponentName: next };
        }
        const below = child.type === 'Group' ? walk(child, entry) : null;
        if (below) touched = true;
        return below ?? {};
      });
      return touched ? { pyContent } : null;
    };
    return walk(region, Array.isArray(stored) ? stored[index] : undefined) ?? {};
  });
  if (!renewed.length) return { ...update, renewed, left };
  return { pxViewMetadata: JSON.stringify(meta), pyContent: mergeContentPatches(update.pyContent, patches), renewed, left };
}

/** T0-11 legacy: before a card's default text stopped being its Pega group heading, Set up wrote the default text as
 *  the heading of a group for a card whose text was still that default. The old heading still names that group. */
const legacyGroupHeading = (layout: StudioNode) => (layout.kind === 'card' && (layout.text ?? '').trim() === DEFAULT_TEXT ? DEFAULT_TEXT : '');
const groupHeadingMatches = (heading: string, layout: StudioNode) => heading === pegaGroupHeading(layout) || (!!legacyGroupHeading(layout) && heading === legacyGroupHeading(layout));

/** Does a view use this template now? */
export const viewUsesTemplate = (view: PegaView, componentKey: string) => parse<ViewNode>(view.pxViewMetadata, { type: 'View' }).config?.template === componentKey;

/**
 * The design's shown/required/read-only rules on the view's OWN fields (fields Pega draws, matched by property), as
 * Pega's `@E` conditions in their config. Fields the view does not have are listed in `missing`.
 */
export function viewConditionUpdate(view: PegaView, design: Design, placedNow: ReadonlySet<string> = new Set()): { update: { pxViewMetadata: string; pyContent?: unknown[] } | null; applied: string[]; missing: string[]; stale: string[]; kept: string[]; changed: string[]; noEntry: string[]; groups: string[] } {
  const meta = parse<ViewNode>(view.pxViewMetadata, { type: 'View', children: [] });
  const wanted = new Map<string, StudioNode>();
  // Each field with its layouts' "shown when" added (withLayoutVisibility): Pega's field hides with its card.
  for (const field of flatten(design.root)) {
    if (!fieldKinds.has(field.kind)) continue;
    const node = { ...field, rules: withLayoutVisibility(design.root, field.id) };
    if (node.rules && (node.rules.visible || node.rules.required || node.rules.readOnly || whenFor(node, 'visible') || whenFor(node, 'required') || whenFor(node, 'readOnly') || fieldWarningShape(node))) wanted.set(propertyName(node), node);
  }
  const applied: string[] = [];
  // Fields of the design that have no condition in the design but one in Pega (visibility / required / read-only as
  // an expression or a When rule): listed, never removed — the studio cannot tell its own from a developer's.
  const designed = new Set(flatten(design.root).filter(field => fieldKinds.has(field.kind)).map(field => propertyName(field)));
  // Pega's own conditions the design keeps as written (read from this view): not stale, left exactly as they are.
  const keptInDesign = new Map(flatten(design.root).filter(field => fieldKinds.has(field.kind) && field.rules?.pega).map(field => [propertyName(field), field.rules!.pega!]));
  const ownKey = { visibility: 'visible', required: 'required', readOnly: 'readOnly' } as const;
  const isKept = (property: string, key: 'visibility' | 'required' | 'readOnly', before: unknown) => keptInDesign.get(property)?.[ownKey[key]] === before;
  const stale: string[] = [];
  // A When rule (@W) Pega's field has is kept, reported, unless the design names the same one; the studio writes @E
  // expressions and the When rules a design chose (only over an @E or nothing). A different @E is replaced, reported.
  const kept: string[] = [];
  const keptKeys = new Map<string, Set<string>>();
  // Pega draws a field from its content-list entry: a condition only takes effect when the entry is patched too. A field
  // whose entry was not found is left unchanged (metadata alone would be ignored) and reported.
  const inContent = new Set((view.contentFields ?? []).flat().filter(Boolean));
  const noEntry: string[] = [];
  const changed: string[] = [];
  // Pega's data reference fields (ObjectReference) sit in the content list under their page or list property
  // (".RecipeCollection", ".RecipePhotos"), while the design binds a single one's key (".RecipeCollection.pyGUID", its
  // value) and a list by the list itself (pagelistValue). Their Required and conditions are the same config keys as any
  // field's (probe 2, live 26.1: config.required / config.visibility on the ObjectReference).
  const contentKeyOf = new Map<string, string>();
  // Fields whose only conditions are When rules already as Pega has them: in the view, nothing to write.
  const unchanged = new Set<string>();
  // A Pega Group placed earlier for a layout (its region is the layout's Slot): its own "shown when" lives in a nested
  // content entry the studio does not patch (shape not checked live), so a difference is reported (audit B3).
  const layoutBySlot = new Map(flatten(design.root).filter(node => node.options?.pegaGroup === true).map(node => [slotNameOf(node.id), node]));
  const groups: string[] = [];
  // Fields whose warning (Pega '25+ field warning) the design no longer has: taken off in the config and the entry.
  const warningsOff = new Set<string>();
  let regionName = '';
  // The same condition written either way (quotes, spaces, "true" as text) is not a difference.
  const sameCondition = (a: unknown, b: unknown) => String(a ?? true).replace(/["']/g, "'").replace(/\s+/g, '') === String(b ?? true).replace(/["']/g, "'").replace(/\s+/g, '');
  const walk = (item: ViewNode): ViewNode => {
    const outer = regionName;
    if (item.type === 'Region' && typeof (item as { name?: unknown }).name === 'string') regionName = (item as { name: string }).name;
    const layout = item.type === 'Group' ? layoutBySlot.get(regionName) : undefined;
    // Only the group the studio placed for this layout (its heading), not one a developer added in that region.
    if (layout && groupHeadingMatches(String(item.config?.heading ?? '').replace(/^@L\s*/, ''), layout)) {
      const visible = withLayoutVisibility(design.root, layout.id)?.visible;
      const want = visible && conditionClauses(visible).some(clause => clause.property) ? `@E ${bare(visible)}` : true;
      const has = item.config?.visibility ?? true;
      if (!sameCondition(has, want)) groups.push(`${pegaGroupHeading(layout)} (Pega has ${has === true || has === 'true' ? 'always shown' : String(has)}, the design ${want === true ? 'always shown' : want})`);
    }
    const done = walkRest(item);
    regionName = outer;
    return done;
  };
  const walkRest = (item: ViewNode): ViewNode => {
    const value = typeof item.config?.value === 'string' ? item.config.value as string : '';
    const own = (key: string) => { const text = item.config?.[key]; return typeof text === 'string' && /^@P \.[A-Za-z_][\w.]*$/.test(text.trim()) ? text.trim().slice(4) : ''; };
    const reference = item.type === 'ObjectReference';
    const property = reference ? (value.startsWith('@P .') ? value.slice(4) : own('pagelistValue')) : value.startsWith('@P .') ? value.slice(4) : '';
    const contentKey = reference ? own('pagelistValue') || own('contextPage') || property.split('.').slice(0, -1).join('.') || property : property;
    if (property) contentKeyOf.set(contentKey, property);
    const node = property ? wanted.get(property) : undefined;
    if (property && !node && designed.has(property)) {
      const conditional = (['visibility', 'required', 'readOnly'] as const).filter(key => typeof item.config?.[key] === 'string' && /^@[EW]\s/.test(item.config[key] as string) && !isKept(property, key, item.config[key]));
      if (conditional.length) stale.push(`${property} (${conditional.map(key => `${key}: ${item.config![key]}`).join('; ')})`);
    }
    let config = item.config;
    // A warning the design no longer has (its "warn when" was removed): taken off (user, item 5: remove it again).
    const warningGone = !!property && designed.has(property) && !(node && fieldWarningShape(node)) && hasWarning(item.config) && !placedNow.has(property) && (!view.contentFields || inContent.has(contentKey));
    if (warningGone) {
      // As App Studio unticks it (live read-back 26.1.1, 2026-12-08): showFieldMessage false, messageConfig kept.
      config = { ...item.config, showFieldMessage: false };
      warningsOff.add(property);
      changed.push(`${property} warning: ${String((item.config?.messageConfig as { content?: unknown } | undefined)?.content ?? '').replace(/^@L\s*/, '') || 'on'} → removed`);
    }
    // Placed in this same run: its conditions went in with its new entry (withFieldRules).
    if (property && placedNow.has(property)) { /* already set */ }
    else if (node?.rules && view.contentFields && !inContent.has(contentKey)) noEntry.push(property);
    else if (node?.rules) {
      config = { ...config };
      // The warning (warn only, Pega '25+): written as Pega keeps it, or taken off above when the design has none.
      const warning = fieldWarningShape(node);
      if (warning) {
        const before = item.config?.messageConfig as { content?: unknown; visibility?: unknown } | undefined;
        if (hasWarning(item.config) && JSON.stringify(before ?? null) !== JSON.stringify(warning.messageConfig)) changed.push(`${property} warning: ${String(before?.visibility ?? '')} ${String(before?.content ?? '')} → ${warning.messageConfig.visibility} ${warning.messageConfig.content}`.replace(/\s+/g, ' '));
        config.showFieldMessage = true;
        config.messageConfig = warning.messageConfig;
      }
      const set = (key: 'visibility' | 'required' | 'readOnly', condition: RuleCondition | undefined) => {
        // A When rule the design chose: written as Pega keeps it ("@W Name"), replacing an expression (reported). A
        // different When rule Pega's field already has is a developer's choice: kept, reported, never overwritten.
        const when = whenFor(node, ownKey[key]);
        if (when) {
          const before = item.config?.[key];
          const next = `@W ${when}`;
          if (typeof before === 'string' && /^@W\s/.test(before) && before !== next) { kept.push(`${property} ${key}: ${before} (the design has ${next}; change it in App Studio)`); keptKeys.set(property, new Set([...(keptKeys.get(property) ?? []), key])); return; }
          if (typeof before === 'string' && /^@E\s/.test(before) && before !== next) changed.push(`${property} ${key}: ${before} → ${next}`);
          config![key] = next;
          return;
        }
        if (!condition) {
          // The design has no condition for this key now, but Pega's field has one: listed, never removed.
          const before = item.config?.[key];
          if (typeof before === 'string' && /^@[EW]\s/.test(before) && !isKept(property, key, before)) stale.push(`${property} (${key}: ${before})`);
          return;
        }
        const before = item.config?.[key];
        const next = `@E ${bare(condition)}`;
        if (typeof before === 'string' && /^@W\s/.test(before)) { kept.push(`${property} ${key}: ${before}`); keptKeys.set(property, new Set([...(keptKeys.get(property) ?? []), key])); return; }
        if (typeof before === 'string' && /^@E\s/.test(before) && before !== next) changed.push(`${property} ${key}: ${before} → ${next}`);
        config![key] = next;
      };
      set('visibility', node.rules.visible);
      set('required', node.rules.required);
      set('readOnly', node.rules.readOnly);
      // Only When rules, all already as Pega has them: nothing to write (a developer's or Pega's own, kept as is).
      const studioConditions = node.rules.visible || node.rules.required || node.rules.readOnly || warningsOff.has(property);
      const sameAsPega = (['visibility', 'required', 'readOnly'] as const).every(key => config![key] === item.config?.[key])
        && JSON.stringify(config!.messageConfig ?? null) === JSON.stringify(item.config?.messageConfig ?? null) && (config!.showFieldMessage ?? null) === (item.config?.showFieldMessage ?? null);
      if (!studioConditions && sameAsPega) { config = item.config; unchanged.add(property); }
      else applied.push(property);
    }
    else if (warningGone) applied.push(property);
    return { ...item, ...(config ? { config } : {}), ...(item.children ? { children: item.children.map(walk) } : {}) };
  };
  const next = walk(meta);
  const missing = [...wanted.keys()].filter(property => !applied.includes(property) && !noEntry.includes(property) && !placedNow.has(property) && !unchanged.has(property));
  // Pega draws fields from the content list: an inline condition also needs the field's option set to "expression"
  // there (pyVisibilityOption etc.), or Pega ignores it (checked live on 26.1). Patched by position, {} = unchanged.
  let pyContent: unknown[] | undefined;
  if (applied.length && view.contentFields?.length) {
    const regions = view.contentFields.map(entries => {
      let touched = false;
      const patch = entries.map(entry => {
        const property = contentKeyOf.get(entry) ?? entry;
        const node = property ? wanted.get(property) : undefined;
        if (property && warningsOff.has(property) && applied.includes(property) && !node?.rules) { touched = true; return { ...WARNING_OFF }; }
        if (!node?.rules || !applied.includes(property)) return {};
        touched = true;
        // The option and the expression text (Pega rebuilds the field from this entry on save).
        const { pyRequiredOption: _option, pyRequiredValue: _value, ...rest } = contentConditions(node);
        const out: Record<string, string> = { ...rest, ...(whenFor(node, 'required') ? { pyRequiredOption: 'when', pyRequiredValue: whenFor(node, 'required') } : node.rules.required ? { pyRequiredOption: 'expression', pyRequiredValue: bare(node.rules.required) } : {}) };
        // Keys whose When rule was kept stay as Pega has them in the content list too.
        const keep = keptKeys.get(property) ?? new Set<string>();
        if (keep.has('visibility')) { delete out.pyVisibilityOption; delete out.pyVisibility; }
        if (keep.has('required')) { delete out.pyRequiredOption; delete out.pyRequiredValue; }
        if (keep.has('readOnly')) { delete out.pyReadOnlyOption; delete out.pyReadOnly; }
        if (warningsOff.has(property)) Object.assign(out, WARNING_OFF);
        return out;
      });
      return touched ? { pyContent: patch } : {};
    });
    if (regions.some(region => Object.keys(region).length)) pyContent = regions;
  }
  return { update: applied.length ? { pxViewMetadata: JSON.stringify(next), ...(pyContent ? { pyContent } : {}) } : null, applied, missing, stale, kept, changed, noEntry, groups };
}

// ── Reading the tool's answers (Pega's compact "TOON" text: `key: value` lines, lists as a header + CSV rows) ──

/** One CSV row of a TOON table (double quotes group, "" escapes). */
export function csvRow(line: string): string[] {
  const out: string[] = [];
  let cell = '', quotedCell = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quotedCell) {
      if (char === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quotedCell = false;
      else cell += char;
    } else if (char === '"') quotedCell = true;
    else if (char === ',') { out.push(cell); cell = ''; }
    else cell += char;
  }
  out.push(cell);
  return out;
}

export interface RuleRow { label: string; ruleName: string; className: string; ruleType: string; ruleSet: string; insKey: string }
/** The rows of a list-rules answer. */
export function parseRuleRows(text: string): RuleRow[] {
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^results\[\d+\]\{(.*)\}:$/.test(line));
  if (start < 0) return [];
  const columns = /^results\[\d+\]\{(.*)\}:$/.exec(lines[start])![1].split(',');
  const rows: RuleRow[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ') || line.startsWith('   ')) break;
    const cells = csvRow(line.slice(2));
    const get = (name: string) => cells[columns.indexOf(name)] ?? '';
    rows.push({ label: get('label'), ruleName: get('ruleName'), className: get('className'), ruleType: get('ruleType'), ruleSet: get('ruleSet'), insKey: get('insKey') });
  }
  return rows;
}

/** The top-level fields of a get-rule answer (JSON-encoded strings decoded) and the names of its content regions. */
export function parseRuleText(text: string): { fields: Record<string, string>; contentRegions: string[]; contentFields: string[][] } {
  const fields: Record<string, string> = {};
  const contentRegions: string[] = [];
  /** Per region, the property of each entry in its content list ('' when it binds none), in order. */
  const contentFields: string[][] = [];
  let inContent = false;
  // The tool writes a list either as dash entries or, when its items are flat, as a table: "pyContent[2]{a,pyName}:"
  // followed by CSV rows. Both are read (audit A6).
  let tableColumns: string[] | null = null;
  let fieldTable: string[] | null = null;
  for (const line of text.split('\n')) {
    const top = /^([A-Za-z][A-Za-z0-9]*)(\[\d+\])?(\{[^}]*\})?:\s?(.*)$/.exec(line);
    if (top) {
      inContent = top[1] === 'pyContent';
      tableColumns = inContent && top[3] ? top[3].slice(1, -1).split(',') : null;
      const value = top[4];
      if (!top[2] && value) { try { fields[top[1]] = value.startsWith('"') ? JSON.parse(value) : value; } catch { fields[top[1]] = value; } }
      continue;
    }
    if (!inContent) continue;
    if (tableColumns) {
      if (/^ {2}\S/.test(line) && !/^ {2}- /.test(line)) {
        const cells = csvRow(line.slice(2));
        contentRegions.push((cells[tableColumns.indexOf('pyName')] ?? '').trim());
        contentFields.push([]);
      }
      continue;
    }
    if (/^ {2}- /.test(line)) { contentFields.push([]); fieldTable = null; }
    const region = /^ {2}- pyName: (.+)$/.exec(line) ?? /^ {4}pyName: (.+)$/.exec(line);
    if (region) contentRegions.push(region[1].trim());
    // A region's field entries as a table ("    pyContent[2]{pyFieldReference,...}:" then rows).
    const nested = /^ {4}pyContent\[\d+\]\{([^}]*)\}:/.exec(line);
    if (nested) { fieldTable = nested[1].split(','); continue; }
    if (fieldTable && /^ {6}\S/.test(line) && !/^ {6}- /.test(line)) {
      const cells = csvRow(line.slice(6));
      const at = Math.max(fieldTable.indexOf('pyFieldReference'), fieldTable.indexOf('pyTargetProperty'));
      contentFields.at(-1)?.push(at < 0 ? '' : (cells[at] ?? '').trim().replace(/^\./, ''));
      continue;
    }
    if (/^ {4}\S/.test(line)) fieldTable = null;
    const first = /^ {6}- (?:pyFieldReference|pyTargetProperty): (.+)$/.exec(line);
    if (first) { contentFields.at(-1)?.push(first[1].trim().replace(/^\./, '')); continue; }
    if (/^ {6}- /.test(line)) contentFields.at(-1)?.push('');
    const reference = /^ {8}(?:pyFieldReference|pyTargetProperty): (.+)$/.exec(line);
    const entries = contentFields.at(-1);
    if (reference && entries?.length && !entries[entries.length - 1]) entries[entries.length - 1] = reference[1].trim().replace(/^\./, '');
  }
  return { fields, contentRegions, contentFields };
}

/** A field as Pega stores it in a view: its node in pxViewMetadata and its entry in the content list (pyContent). */
export interface ViewFieldEntry { meta: ViewNode; content: Record<string, string> }

/**
 * A field of an embedded page (".CookingDetails.CookingTime") placed in a case view, built from the page class's own
 * entry for that field. Shape copied from App Studio (live on 26.1, 2026-11-18, Add → Cooking details → Fields):
 * metadata value/label carry the full path; in the content list pyFieldReference keeps the short name, pyPromptClass
 * is the page's class and pyLabel/pyValue/pyValueWithoutAnnotation carry the full path.
 */
/** The pages a view shows as Pega's embedded forms (a reference with context ".IncidentDetails"), anywhere in the view:
 *  their fields are that form's, drawn by it, not fields of the view (lower case). */
export function embeddedFormPages(metadata: string): Set<string> {
  const out = new Set<string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const item = node as { type?: unknown; config?: Record<string, unknown>; children?: unknown };
    const context = typeof item.config?.context === 'string' ? item.config.context.replace(/^@P /, '') : '';
    if (item.type === 'reference' && /^\.[A-Za-z_][\w.]*$/.test(context)) out.add(context.slice(1).toLowerCase());
    walk(item.children);
  };
  try { walk(JSON.parse(metadata || '{}')); } catch { /* not a view: none */ }
  return out;
}
/** The embedded form ("Page") a field ".Page.Leaf" belongs to in a view, '' when the view does not show its page as a form. */
export function formPageOf(property: string, forms: Set<string>): string {
  const bare = property.replace(/^\./, '');
  const dot = bare.lastIndexOf('.');
  return dot > 0 && forms.has(bare.slice(0, dot).toLowerCase()) ? bare.slice(0, dot) : '';
}

export function embeddedFieldEntry(entry: ViewFieldEntry, page: string, pageClass: string): ViewFieldEntry {
  const leaf = entry.content.pyFieldReference.replace(/^\./, '');
  const path = `.${page}.${leaf}`;
  const own = new RegExp(`(^|[\\s"'(])\\.${leaf}(?![\\w.])`, 'g');
  const rewrite = (text: string) => text.replace(own, `$1${path}`);
  const config = Object.fromEntries(Object.entries(entry.meta.config ?? {}).map(([key, value]) => [key, typeof value === 'string' ? rewrite(value) : value]));
  const content = Object.fromEntries(Object.entries(entry.content).map(([key, value]) => [key, key === 'pyFieldReference' ? leaf : typeof value === 'string' ? rewrite(value) : value]));
  return { meta: { ...entry.meta, config }, content: { ...content, pyPromptClass: pageClass, pyValue: path, pyValueWithoutAnnotation: path } };
}
/** The simple fields of a view (text, number, date, dropdown, checkbox…), by property, exactly as Pega generated them:
 * used to place the same field in a template's region (Set up in Pega copies them from the case type's Edit view, so
 * the shapes are Pega's own, never hand-written). Data references (single and list) are included, keyed by their page or
 * list property; embedded data and entries with nested lists are left out. */
/** A view's pxViewMetadata, parsed ({ type: 'View' } when it is missing or unreadable). */
export const parseViewMeta = (text: string | undefined): ViewNode => parse<ViewNode>(text, { type: 'View', children: [] });

/** The top-level property one of Pega's own fields in a view binds ('' for anything else: regions, views, groups). */
export function fieldPropertyOf(node: { type: string; config?: Record<string, unknown>; children?: unknown[] }): string {
  const config = (node.config ?? {}) as Record<string, unknown>;
  const value = config.value;
  if (node.type !== 'Region' && node.type !== 'reference' && !node.children?.length && typeof value === 'string' && /^@P \.[A-Za-z_][\w]*$/.test(value)) return value.slice(4);
  // Pega's User reference binds "@USER .Prop" and its Location "@P .Prop.pyAddress" (coordinates .Prop.pyLatLon):
  // both written by App Studio live on 26.1.1, 2026-11-30 (ApproveRecipe). Keyed by the property, as pyFieldReference is.
  if (node.type === 'UserReference' && typeof value === 'string' && /^@USER \.[A-Za-z_][\w]*$/.test(value)) return value.slice(7);
  if (node.type === 'Location' && typeof value === 'string' && /^@P \.[A-Za-z_][\w]*\.pyAddress$/.test(value)) return value.slice(4, -'.pyAddress'.length);
  // Data references (live on 26.1, Recipe Capture's Edit view): a single one binds @P .Page.pyGUID with
  // contextPage "@P .Page"; a list one (multi-select) binds pagelistValue "@P .List". Keyed by that page or list.
  if (node.type === 'ObjectReference') {
    const page = typeof config.contextPage === 'string' ? config.contextPage : typeof config.pagelistValue === 'string' ? config.pagelistValue : '';
    if (/^@P \.[A-Za-z_][\w]*$/.test(page)) return page.slice(4);
  }
  return '';
}

/**
 * After a template with Pega fields is placed: a field the view already had stays in the template's "Fields" region
 * ("Additional fields (existing view content)") while Set up places Pega's field for the same property in the design's
 * region, so the step shows it twice (seen live on 26.1.1, 2026-11-30, RC-18001). This removes those earlier copies. The
 * "Fields" region's content list is rebuilt whole from the view's own entries (sent with "pyContent.pyContent" replace),
 * so it is done only when every field left there can be rebuilt (flat entries); otherwise `problem` says why and nothing
 * is changed. Null when there is nothing to remove.
 */
export function duplicateFieldsUpdate(viewText: string): { update: { pxViewMetadata: string; pyContent: Record<string, unknown>[] } | null; removed: string[]; problem: string } {
  const { fields, contentRegions } = parseRuleText(viewText);
  const meta = parse<ViewNode>(fields.pxViewMetadata, { type: 'View', children: [] });
  const regions = (meta.children ?? []).filter(child => child.type === 'Region');
  const index = regions.findIndex(region => region.name === 'Fields');
  if (index < 0 || regions.length < 2) return { update: null, removed: [], problem: '' };
  const elsewhere = new Set<string>();
  const collect = (node: ViewNode) => { const property = fieldPropertyOf(node); if (property) elsewhere.add(property); for (const child of node.children ?? []) collect(child); };
  regions.forEach((region, at) => { if (at !== index) collect(region); });
  const fieldsRegion = regions[index];
  const children = fieldsRegion.children ?? [];
  const removed = children.map(fieldPropertyOf).filter(property => property && elsewhere.has(property));
  if (!removed.length) return { update: null, removed: [], problem: '' };
  const problem = (why: string) => ({ update: null, removed, problem: `${removed.map(property => `.${property}`).join(', ')} also stay${removed.length === 1 ? 's' : ''} in "Additional fields" (${why}): remove ${removed.length === 1 ? 'it' : 'them'} there in App Studio` });
  if (contentRegions.join('|') !== regions.map(region => region.name ?? '').join('|')) return problem("the view's content list does not match its regions");
  const kept = children.filter(child => !removed.includes(fieldPropertyOf(child)));
  // The region's own content list, every entry read whole (embedded forms, tables, Currency pages included): the
  // removed fields leave it, everything else goes back exactly as Pega keeps it, in its order.
  const list = viewContentLists(viewText)[index] ?? [];
  if (list.length !== children.length) return problem("the view's content list does not match its fields");
  const reference = (item: Record<string, unknown>) => String(item.pyFieldReference ?? '').replace(/^\./, '');
  const content = list.filter(item => !removed.includes(reference(item)));
  if (content.length !== kept.length) return problem('another field there cannot be copied back as Pega keeps it');
  const nextMeta: ViewNode = { ...meta, children: (meta.children ?? []).map(child => child === fieldsRegion ? { ...child, children: kept } : child) };
  return {
    update: { pxViewMetadata: JSON.stringify(nextMeta), pyContent: regions.map((_, at) => at === index ? { pyContent: content } : {}) },
    removed,
    problem: '',
  };
}

/** Set on an entry read without its Table columns (viewFieldEntries); asListDisplay removes it. Never sent to Pega. */
export const COLUMNS_DROPPED = '__studioColumnsDropped';
export function viewFieldEntries(text: string): Map<string, ViewFieldEntry> {
  const { fields } = parseRuleText(text);
  const meta = parse<ViewNode>(fields.pxViewMetadata, { type: 'View', children: [] });
  const metaByProperty = new Map<string, ViewNode>();
  const walk = (node: ViewNode) => {
    const property = fieldPropertyOf(node);
    if (property) metaByProperty.set(property, node);
    for (const child of node.children ?? []) walk(child);
  };
  walk(meta);
  // Every entry of the view's content lists, read whole (nested pages and tables included: a Currency field's
  // pyNumberDisplay, a Table's pyColumns), without Pega's stamps, so it goes back exactly as Pega keeps it.
  const content = new Map<string, Record<string, string>>();
  const collect = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.pyFieldReference === 'string' && typeof entry.pyComponentName === 'string' && entry.pyFieldReference && entry.pyComponentName) {
        const key = entry.pyFieldReference.replace(/^\./, '');
        if (!content.has(key)) content.set(key, withoutStamps(entry as ToonObject) as unknown as Record<string, string>);
      }
      collect(entry.pyContent);
    }
  };
  collect(decodeToon(text).pyContent);
  const out = new Map<string, ViewFieldEntry>();
  for (const [property, node] of metaByProperty) { const entry = content.get(property); if (entry) out.set(property, { meta: node, content: entry }); }
  return out;
}

/** Each region's content list of a view, every entry read whole and without Pega's stamps, in the view's order. */
export function viewContentLists(text: string): Record<string, unknown>[][] {
  const regions = decodeToon(text).pyContent;
  if (!Array.isArray(regions)) return [];
  return regions.map(region => {
    const list = region && typeof region === 'object' && !Array.isArray(region) ? (region as ToonObject).pyContent : [];
    return Array.isArray(list) ? list.filter(item => item && typeof item === 'object' && !Array.isArray(item)).map(item => withoutStamps(item) as unknown as Record<string, unknown>) : [];
  });
}

/** A field's conditions as Pega keeps them in the view's content list (pyContent), which Pega rebuilds the field from on
 * save: the option says "expression" and the expression text sits beside it (checked on 26.1, 2026-11-18: App Studio's
 * condition builder stored pyVisibilityOption: expression + pyVisibility: .DifficultyLevel == 'Advanced'; without the
 * text Pega saved an empty "@E"). Required keeps its text in pyRequiredValue, read-only in pyReadOnly (the class
 * Pega-UI-Content-Field has pyReadOnly, no pyReadOnlyValue: with pyReadOnlyValue Pega saved readOnly "@E " — probe 3,
 * live 26.1 2026-11-27 on ApproveRecipe; pyReadOnly kept the text and the field turned read-only at run time). */
/** The When rule a field uses for one aspect (chosen in the Rules editor or read from Pega), '' for none. Pega holds one
 *  condition per aspect: a When rule there takes the place of the studio's own condition in Pega. */
export const whenFor = (node: StudioNode, key: 'visible' | 'required' | 'readOnly' | 'warn') => whenRuleName(node.rules?.pega?.[key]);

/**
 * A field's "warn when" as Pega '25+ keeps a field warning (App Studio: Show field input warning; live probe 26.1.1,
 * 2026-12-07, ApproveRecipe, read back with get-rule): in the view metadata
 * `showFieldMessage: true` + `messageConfig { content: "@L <text>", visibility: "@E <expression>" | "@W <When rule>" }`,
 * and in the field's content-list entry pyShowFieldInputWarning "true", pyFieldWarningMessage <text>,
 * pyFieldWarningMessageOption "text", pyFieldWarningMessageCondition <bare expression | When rule name>,
 * pyFieldWarningMessageConditionOption "expression" | "when" (Pega adds the $whens entry itself). It never blocks
 * Submit. null when the field has no warning to write (no message, or no condition).
 */
export function fieldWarningShape(node: StudioNode): { messageConfig: { content: string; visibility: string }; content: Record<string, string> } | null {
  const rules = node.rules;
  const message = rules?.warnMessage?.trim() ?? '';
  if (!message) return null;
  const when = whenFor(node, 'warn');
  // Pega's own expression the studio cannot show as rules (read from a view), kept exactly as written.
  const raw = typeof rules?.pega?.warn === 'string' && /^@E\s/.test(rules.pega.warn) ? rules.pega.warn.replace(/^@E\s+/, '').trim() : '';
  const expression = when ? '' : rules?.warn && conditionClauses(rules.warn).some(clause => clause.property) ? bare(rules.warn) : raw;
  if (!when && !expression) return null;
  return {
    messageConfig: { content: `@L ${message}`, visibility: when ? `@W ${when}` : `@E ${expression}` },
    content: { pyShowFieldInputWarning: 'true', pyFieldWarningMessage: message, pyFieldWarningMessageOption: 'text', pyFieldWarningMessageCondition: when || expression, pyFieldWarningMessageConditionOption: when ? 'when' : 'expression' },
  };
}
/** A warning taken off a field again (the design's rule was removed), as App Studio does it when "Show field input
 *  warning" is unticked (live read-back 26.1.1, 2026-12-08, ApproveRecipe Validation notes): the config gets
 *  `showFieldMessage: false` and keeps its messageConfig; the content entry gets pyShowFieldInputWarning "false" (App
 *  Studio also rebuilt pyFieldWarningMessage / Condition with their "@L " / "@W " annotations, dropped the two *Option
 *  keys and kept the $whens entry; the studio only sends the switch, the rest stays as Pega has it). */
export const WARNING_OFF: Record<string, string> = { pyShowFieldInputWarning: 'false' };
/** Pega's field shows a warning: only `showFieldMessage` true counts. A messageConfig kept beside `showFieldMessage:
 *  false` (App Studio's unticked state, live 2026-12-08) is no warning. */
const hasWarning = (config: Record<string, unknown> | undefined) => !!config && (config.showFieldMessage === true || config.showFieldMessage === 'true');
export function contentConditions(node: StudioNode): Record<string, string> {
  const rules = node.rules;
  // A When rule: option "when" and the rule's name as the text (Pega's own values: Pega-UI-Content.pyVisibilityOption,
  // Pega-UI-Content-Field.pyRequiredOption / pyReadOnlyOption prompt lists; saved and rebuilt by Pega as "@W Name" with
  // its $whens entry, live 26.1.1).
  const visibleWhen = whenFor(node, 'visible'), requiredWhen = whenFor(node, 'required'), readOnlyWhen = whenFor(node, 'readOnly');
  return {
    ...(visibleWhen ? { pyVisibilityOption: 'when', pyVisibility: visibleWhen } : rules?.visible ? { pyVisibilityOption: 'expression', pyVisibility: bare(rules.visible) } : {}),
    ...(requiredWhen ? { pyRequiredOption: 'when', pyRequiredValue: requiredWhen } : rules?.required ? { pyRequiredOption: 'expression', pyRequiredValue: bare(rules.required) } : node.required ? { pyRequiredOption: 'always', pyRequiredValue: 'true' } : {}),
    ...(readOnlyWhen ? { pyReadOnlyOption: 'when', pyReadOnly: readOnlyWhen } : rules?.readOnly ? { pyReadOnlyOption: 'expression', pyReadOnly: bare(rules.readOnly) } : {}),
    ...(fieldWarningShape(node)?.content ?? {}),
  };
}

/**
 * A list Data Reference (ObjectReference, mode multi) shown as the design's list kind: multi-select → Combobox, checkbox
 * group → CheckboxGroup (the value App Studio writes for Display as "Checkbox group": read back live on 26.1.1,
 * 2026-11-30, ApproveRecipe, `componentType: "CheckboxGroup"` and `pyReferenceComponentType: CheckboxGroup`). The Edit
 * view's entry may be a Table; its columns are a Table's only (Pega's CheckboxGroup entry has none), so they go.
 * Anything else is returned unchanged.
 */
export function asListDisplay(entry: ViewFieldEntry, kind: string, labelProperty = ''): ViewFieldEntry {
  const type = kind === 'checkboxgroup' ? 'CheckboxGroup' : kind === 'multiselect' ? 'Combobox' : '';
  if (!type || entry.meta.type !== 'ObjectReference' || entry.meta.config?.mode !== 'multi') return entry;
  // The design's label property as Pega's display field, relative to the record (".CuisineType", as App Studio writes it).
  const label = labelProperty.trim().replace(/^\./, '');
  const shown = /^[A-Za-z_][\w]{0,120}$/.test(label) ? `.${label}` : '';
  if (entry.meta.config?.componentType === type && (!shown || entry.meta.config?.displayField === shown)) return entry;
  const { columns: _columns, ...config } = entry.meta.config ?? {};
  const { pyColumns: _pyColumns, [COLUMNS_DROPPED]: _dropped, ...content } = entry.content as Record<string, unknown>;
  return {
    meta: { ...entry.meta, config: { ...config, componentType: type, ...(shown ? { displayField: shown } : {}) } },
    content: { ...content, pyReferenceComponentType: type, ...(shown ? { pyDisplayField: shown } : {}) } as Record<string, string>,
  };
}

/** A placed field with the design's rules as Pega's own conditions (what the gear's Required / Disabled / Visibility
 * would hold): "shown when", "required when" and "read-only when" become @E expressions with their content-list option
 * set to "expression"; a plain Required tick becomes "always". Value checks stay in the validate rule. */
export function withFieldRules(entry: ViewFieldEntry, node: StudioNode): ViewFieldEntry {
  const rules = node.rules;
  const config: Record<string, unknown> = { ...(entry.meta.config ?? {}) };
  const content: Record<string, string> = { ...entry.content };
  Object.assign(content, contentConditions(node));
  if (whenFor(node, 'visible')) config.visibility = `@W ${whenFor(node, 'visible')}`;
  else if (rules?.visible) config.visibility = `@E ${bare(rules.visible)}`;
  if (whenFor(node, 'required')) config.required = `@W ${whenFor(node, 'required')}`;
  else if (rules?.required) config.required = `@E ${bare(rules.required)}`;
  else if (node.required) config.required = true;
  if (whenFor(node, 'readOnly')) config.readOnly = `@W ${whenFor(node, 'readOnly')}`;
  else if (rules?.readOnly) config.readOnly = `@E ${bare(rules.readOnly)}`;
  const warning = fieldWarningShape(node);
  if (warning) { config.showFieldMessage = true; config.messageConfig = warning.messageConfig; }
  // Helper text is not sent: Pega rebuilds a view's metadata from its content list on save, and Pega's view guide names
  // no content-list key for it, so a metadata-only helperText would be dropped and fail the read-back (review
  // 2026-12-11). Set up's notes point to App Studio for it instead (helperTextNote).
  return { meta: { ...entry.meta, config }, content };
}

/** Regions of a template published with Pega fields, by name → the property its label names ("Servings (.Servings)"). */
export function pegaFieldRegions(properties: TemplateProperty[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const property of flatSettings(properties) as (TemplateProperty & { label?: string; addTypeList?: string[] })[]) {
    if (property.format !== 'CONTENTPICKER') continue;
    // Pega fields regions (Fields only) and the regions of Pega's own controls (data references, multi-select, rich text,
    // user reference, location), all labelled "<label> (.Property)". A single data reference binds .Page.pyGUID: its
    // field in Pega's views is the page itself (.RecipeCollection).
    const name = /\(\.([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)\)$/.exec(property.label ?? '')?.[1];
    const fieldsOnly = property.addTypeList?.length === 1 && property.addTypeList[0] === 'Fields';
    if (name && (fieldsOnly || !property.addTypeList?.length)) out.set(property.name, name.replace(/\.pyGUID$/, ''));
  }
  return out;
}

export { branchOfRuleSet };

// ── Item 5: properties the design binds that Pega does not have yet ──

/** Names Pega resolves against inherited properties case-insensitively; creating them collides (Pega's guide). */
const RESERVED = new Set(['message', 'name', 'status', 'type', 'label', 'description', 'key', 'value', 'id']);

/** A Rule-Obj-Property create payload for a studio field (text has a length: 256 for one line, 0 = unlimited for
 * multi-line, so Pega's entry code is complete, e.g. sTN0; checked live on 26.1), or null when the field kind has no simple Pega property. */
export function propertyContent(node: StudioNode, className: string): Record<string, unknown> | null {
  const property = propertyName(node);
  if (!property || property.includes('.') || /^p[xyz]/i.test(property) || RESERVED.has(property.toLowerCase())) return null;
  const base = { pyPropertyName: property, pyLabel: (node.text || node.name || property).trim().slice(0, 64), pyClassName: className, pyPropertyMode: 'String', pyDescription: 'Created by Formfetti for a designed field.' };
  // Each prompt-list entry needs both a display label and a stored value in Pega's property schema
  // (.studio-authoring/tool/pega-tool-0.2.2/skills/26-1/skills/rules-rule-obj-property/schema/rule-obj-property.json:82;
  // SKILL.md:114-115), so an empty label or value is skipped. A repeated stored value is skipped by the studio's own rule
  // (mirrors fixedChoices in src/pega-fields.ts:230-238 and the Checks rule choice-option-values): the first choice wins.
  // A choice field sourced from a data page takes its choices from that data page (as guidelines.ts sourcedChoices), so
  // its leftover detail lines must not become a prompt list: it gets the plain Text shape of a choice kind without choices.
  const sourced = choiceSourceOf(node) !== undefined; // same predicate as guidelines.ts and choiceSourceNote
  const seenChoices = new Set<string>();
  const choices = (node.kind === 'select' || node.kind === 'radio' || node.kind === 'togglegroup') && !sourced
    ? lines(node.detail).slice(0, 100).map(choiceParts).filter(choice => {
      if (!choice.label || !choice.value || seenChoices.has(choice.value)) return false;
      seenChoices.add(choice.value);
      return true;
    })
    : [];
  switch (node.kind) {
    case 'input': {
      const type = inputTypeOf(node);
      // pxNumber: Pega's decimal input control (library-rule-html-property: "Decimal | pxNumber | Decimal number input").
      if (type === 'number') return { ...base, pyStringType: 'Decimal', pyStreamName: 'pxNumber' };
      if (type === 'currency') return { ...base, pyStringType: 'Decimal', pyStreamName: 'pxCurrency' };
      if (type === 'percentage') return { ...base, pyStringType: 'Decimal', pyStreamName: 'pxPercentage' };
      if (type === 'email') return { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxEmail', pyEditValidate: 'ValidEmailAddress' };
      if (type === 'phone') return { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxPhone', pyEditValidate: 'ValidPhoneNumber' };
      if (type === 'url') return { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxURL', pyEditValidate: 'pxIsValidURL' };
      return { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxTextInput' };
    }
    case 'textarea': return { ...base, pyStringType: 'Text', pyMaxLength: '0', pyStreamName: 'pxTextArea' };
    case 'richtext': return { ...base, pyStringType: 'Text', pyMaxLength: '0', pyStreamName: 'pxRichTextEditor' };
    case 'date': return { ...base, pyStringType: { date: 'Date', datetime: 'DateTime', time: 'TimeOfDay' }[dateTypeOf(node)], pyStreamName: 'pxDateTime' };
    case 'checkbox': case 'switch': return { ...base, pyStringType: 'TrueFalse', pyStreamName: 'pxCheckBox' };
    case 'slider': case 'rating': return { ...base, pyStringType: 'Integer' };
    case 'select': case 'radio': case 'togglegroup':
      return choices.length
        ? { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxDropdown', pyTableOption: 'PromptList', pyPromptTableList: choices.map(({ label, value }) => ({ pyLocalizedValue: label, pyStandardValue: value })) }
        : { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxTextInput' };
    default: return null;
  }
}

/**
 * The top-level example of Pega's property skill (26.1, rules-rule-obj-property/examples) a propertyContent payload is
 * built from: "Read a top-level example… Treat the selected example as a rigid template" (methodology-rule-authoring
 * SKILL.md:97-109). Named in the Set up preview and compared by `npm run check:pega-skills`.
 */
export function propertyExampleOf(content: Record<string, unknown>): string {
  const type = String(content.pyStringType ?? ''), stream = String(content.pyStreamName ?? '');
  const example = stream === 'pxDropdown' ? 'dropdown-promptlist'
    : stream === 'pxTextArea' ? 'text-textarea' : stream === 'pxRichTextEditor' ? 'paragraph-rich-text'
    : stream === 'pxEmail' ? 'email' : stream === 'pxPhone' ? 'phone' : stream === 'pxURL' ? 'url'
    : stream === 'pxCurrency' || (type === 'Decimal' && stream === 'pxNumber') ? 'currency' : stream === 'pxPercentage' ? 'percentage'
    : type === 'Integer' ? 'integer' : type === 'Date' ? 'date-only' : type === 'DateTime' ? 'date-time' : type === 'TimeOfDay' ? 'time-only'
    : 'stub';
  return `rules-rule-obj-property/examples/${example}`;
}

/** The design's fields that could become new properties, one per property name (first field wins). */
export function designProperties(design: Design, className: string): { nodeId: string; property: string; label: string; content: Record<string, unknown> }[] {
  const seen = new Set<string>();
  const out: { nodeId: string; property: string; label: string; content: Record<string, unknown> }[] = [];
  const add = (nodeId: string, content: Record<string, unknown> | null) => {
    if (!content) return;
    const property = content.pyPropertyName as string;
    if (seen.has(property.toLowerCase())) return;
    seen.add(property.toLowerCase());
    out.push({ nodeId, property, label: content.pyLabel as string, content });
  };
  for (const node of flatten(design.root)) {
    if (fieldKinds.has(node.kind)) add(node.id, propertyContent(node, className));
    // Your own components: each bound Pega property setting with a stated Pega type (D4, seen live 2026-12-08: a
    // chilli bound to .SpiceLevel was missed and Set up said "Every field is in Pega").
    for (const bound of ownComponentProperties(design, node)) if (bound.pegaType) add(node.id, ownPropertyContent(bound.property, bound.label, bound.pegaType, className));
  }
  return out;
}

/** The Pega properties a placed component of your own is bound to (its property settings), with their stated type. */
export function ownComponentProperties(design: Pick<Design, 'custom'>, node: StudioNode): { property: string; label: string; pegaType?: PegaPropertyType; component: string }[] {
  if (node.kind !== 'custom' || !node.custom) return [];
  const pkg = design.custom?.[node.custom.id];
  if (!pkg) return [];
  const values = valuesOf(pkg, node.custom.values);
  return pkg.settings.filter(setting => setting.type === 'property' && String(values[setting.key] ?? '').trim())
    .map(setting => ({ property: String(values[setting.key]).replace(/^\./, ''), label: setting.label.replace(/\s*\([^)]*\)\s*$/, '') || setting.key, pegaType: setting.pegaType, component: pkg.name }));
}

/** A property of your own component, in the same shapes the studio's own fields use (see propertyContent). */
export function ownPropertyContent(property: string, label: string, pegaType: PegaPropertyType, className: string): Record<string, unknown> | null {
  if (!property || property.includes('.') || /^p[xyz]/i.test(property) || RESERVED.has(property.toLowerCase())) return null;
  const base = { pyPropertyName: property, pyLabel: label.trim().slice(0, 64) || property, pyClassName: className, pyPropertyMode: 'String', pyDescription: 'Created by Formfetti for your own component.' };
  switch (pegaType) {
    case 'Integer': return { ...base, pyStringType: 'Integer' };
    case 'Decimal': return { ...base, pyStringType: 'Decimal', pyStreamName: 'pxNumber' };
    case 'TrueFalse': return { ...base, pyStringType: 'TrueFalse', pyStreamName: 'pxCheckBox' };
    case 'Date': return { ...base, pyStringType: 'Date', pyStreamName: 'pxDateTime' };
    default: return { ...base, pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxTextInput' };
  }
}

/** Is a property's class (from search's insName "CLASS!NAME") the case type's class or one it inherits from? */
export function inHierarchy(propertyClass: string, className: string): boolean {
  const owner = propertyClass.toUpperCase(), target = className.toUpperCase();
  if (owner === target || owner === '@BASECLASS' || owner === 'WORK-') return true;
  return owner.endsWith('-') ? target.startsWith(owner) : target.startsWith(`${owner}-`);
}

/** Rows of any TOON results table (search, list-rules), keyed by column. */
export function parseResults(text: string): Record<string, string>[] {
  const lines_ = text.split('\n');
  const start = lines_.findIndex(line => /^results\[\d+\]\{(.*)\}:$/.test(line));
  if (start < 0) return [];
  const columns = /^results\[\d+\]\{(.*)\}:$/.exec(lines_[start])![1].split(',');
  const rows: Record<string, string>[] = [];
  for (const line of lines_.slice(start + 1)) {
    if (!line.startsWith('  ') || line.startsWith('   ')) break;
    const cells = csvRow(line.slice(2));
    rows.push(Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? ''])));
  }
  return rows;
}

// ── Item 7: data pages the design binds that Pega does not have yet ──

/** A list data page the studio can create: a report definition on the case type with the mapped columns, and a list
 * data page that reads it. Bindings with parameters, embedded/other-class columns or built-in data pages are left out. */
export interface DataPagePlan { dataPage: string; report: string; label: string; columns: { property: string; label: string }[]; usedBy: string[]; skipped?: string }

const STANDARD_PAGES = /^D_(px|py|pz)/i;
const sentence = (property: string) => property.replace(/^p[xyz](?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());

/** One plan per data page name the design binds (first binding decides; others add their columns). */
export function designDataPages(design: Design): DataPagePlan[] {
  const plans = new Map<string, DataPagePlan>();
  for (const node of flatten(design.root)) {
    const source = node.source;
    if (!source?.dataPage) continue;
    const name = source.dataPage.trim();
    const key = name.toLowerCase();
    const plan = plans.get(key) ?? { dataPage: name, report: '', label: '', columns: [], usedBy: [] };
    plans.set(key, plan);
    plan.usedBy.push(node.text || node.name);
    if (plan.skipped) continue;
    if (!/^D_[A-Za-z][A-Za-z0-9_]{1,60}$/.test(name)) { plan.skipped = 'not a data page name Pega accepts (D_ followed by letters and digits)'; continue; }
    if (STANDARD_PAGES.test(name)) { plan.skipped = 'a Pega built-in data page'; continue; }
    let parameters: Record<string, unknown> = {};
    try { parameters = JSON.parse(source.parameters || '{}'); } catch { /* checked elsewhere */ }
    if (Object.keys(parameters).length) { plan.skipped = 'it takes parameters; create it in Pega with its filters'; continue; }
    const fields = source.fields.map(field => field.trim().replace(/^\./, '')).filter(Boolean);
    if (fields.some(field => field.includes('.'))) { plan.skipped = 'its columns read embedded pages; create it in Pega'; continue; }
    plan.report = ruleName(name.replace(/^D_/, '').replace(/List$/i, '') + 'Report');
    plan.label = sentence(name.replace(/^D_/, '').replace(/_/g, ' ')).trim();
    for (const [index, field] of fields.entries()) if (!plan.columns.some(column => column.property.toLowerCase() === field.toLowerCase())) plan.columns.push({ property: field, label: source.labels[index]?.trim() || sentence(field) });
  }
  // Every case list keeps its key columns so rows can be opened. The pzInsKey column carries Pega's own label: Pega
  // replaced the label sent for it ("Key") with "Instance Handle Key" in both column lists (read back live on 26.1.1,
  // 2026-12-11), so the studio sends what Pega keeps.
  for (const plan of plans.values()) if (!plan.skipped) {
    for (const [property, label] of [['pyID', 'Case ID'], ['pzInsKey', PEGA_KEY_LABEL]] as const) if (!plan.columns.some(column => column.property.toLowerCase() === property.toLowerCase())) plan.columns.push({ property, label });
  }
  return [...plans.values()];
}

/** The label Pega keeps on a report definition's .pzInsKey column, whatever label was sent for it (live 26.1.1, 2026-12-11). */
export const PEGA_KEY_LABEL = 'Instance Handle Key';

/**
 * Report definition (Rule-Obj-Report-Definition) listing the case type's cases with the plan's columns, built from
 * rules-rule-obj-report-definition/examples/stub with what Pega 26.1.1 keeps on save (read back live 2026-12-11,
 * 2026-12-11): with no filter rows Pega drops pyFilterLogic from both layers (the stub and SKILL.md:60,138
 * send "F1"; it was "missing" on read-back), so none is sent; pyMaxRecords is not sent (the stub's "" came back as Pega's
 * default "500"; paging is on, and with paging Pega ignores pyMaxRecords: SKILL.md:58,145).
 */
export function reportDefinitionContent(plan: DataPagePlan, className: string) {
  const fields = plan.columns.map(column => ({ pyFieldName: `.${column.property}`, pyFieldLabel: column.label }));
  const paging = { pyPagingEnabled: 'true', pyPageSize: '50', pyPageMode: 'Numeric', pyReturnTotalResultCount: 'true' };
  return {
    pyStreamName: plan.report, pyLabel: plan.label || plan.report, pyReportTitle: plan.label || plan.report, pyDescription: `Rows for ${plan.dataPage}, created by Formfetti.`, pyClassName: className,
    pyUI: {
      pzIsSummary: 'false', pyReportContentPageName: 'pyReportContentPage', pyReportingDbDropdown: 'Standard', pyUseAlternateDb: 'false', pyIgnoreSkinPDFExport: 'true',
      pyChart: { pyEnableChart: 'false', pyGraphType: 'Column' },
      pyBody: { pyHeaderDisplay: 'Default', pyReportRank: { pyRankType: '', pyRankUIField: {} }, pyUIFields: fields, pyUIFilters: { pyFilter: [] } },
      pyUserInteractions: { pyDesignModeActualResults: 'true', pyPagingParams: paging },
    },
    pyContent: {
      pxIsSummary: 'false', pyClassName: className, pyContentPageName: 'pyReportContentPage', pyReportContentPageName: 'pyReportContentPage', pyQueryTimeoutValue: '30', pyIsOrdered: 'true',
      pyFields: { pyListFields: fields }, pyFilters: { pyFilter: [] }, pyReportRank: { pyRankType: '', pyRankField: {} },
      pyPagesAndClasses: [{ pyPagesAndClassesClass: className }], pyPaging: paging,
      pySource: { pyUseAlternateDB: 'false', pyForceUseStandardDB: 'true', pyReportDBType: 'Standard' },
    },
  };
}

/** List data page (Rule-Declare-Pages) sourced from the report definition, queryable ("Allow querying",
 *  pyIsQueryable "true") so Pega filters, sorts and pages it on the server: tables with filters, Pega's promoted filters
 *  and Insights need that (Constellation 101 t/11942, t/12223). Shape as Pega's own case type list page
 *  D_RecipeCaptureList holds it (26.1.1, read 2026-12-05: report-definition source and pyIsQueryable "true"); a page
 *  made without it read back isQueryable false (qa/matrix.md). */
export function dataPageContent(plan: DataPagePlan, className: string) {
  return {
    pyPageName: plan.dataPage, pyLabel: plan.label || plan.dataPage, pyClassName: className, pyStructure: 'list', pyPageType: 'normal', pyScope: 'thread', pyIsQueryable: 'true', pyParameters: [],
    pyDataSourceList: [{ pyDeclarePagesDataSource: 'ReportDefinition', pySourceWhen: 'Always', pyClassName: className, pyStructure: 'list', pyLoadReportDefinition: plan.report, pyReportDefinitionClass: className, pyPassCurrentParamPageForActivity: 'true' }],
  };
}

// ── Item 8: PegaUnit tests for what the studio creates ──

/** A PegaUnit test (Rule-Test-Unit-Case) that runs a list data page and expects rows. */
export function dataPageTest(plan: DataPagePlan, className: string) {
  return {
    pyClassName: className, pyPurpose: `TC_${plan.dataPage}_ReturnsRows`.slice(0, 64), pyLabel: `${plan.dataPage} returns rows`,
    pyDescription: `Created by Formfetti: runs ${plan.dataPage} and expects at least one row (used by ${plan.usedBy.join(', ')}).`,
    pyAddedClassName: 'Code-Pega-List', pyCleanUpTestData: 'true',
    pyRuleUnderTest: { pyDetails: { pyIsSinglePageImplementation: 'true', pyRuleUnderTestInsName: plan.dataPage.toUpperCase(), pyRuleUnderTestName: plan.dataPage, pyRuleUnderTestObjClass: className, pyRuleUnderTestType: 'Rule-Declare-Pages' } },
    pyExpectedResults: [{ pyAssertionType: 'ResultCount', pyCardApplyToClass: 'Code-Pega-List', pyComparator: 'Is Greater Than', pyExpectedValue: '0', pyFilterClass: className, pyListContext: '.pxResults', pyPropertyApplyToClass: className, pyStepPageClass: 'Code-Pega-List' }],
  };
}

// ---- Layout visibility passed down -----------------------------------------------------------------------------
const activeItems = (when: RuleItem[]) => when.filter(item => isGroup(item) ? item.when.some(clause => clause.property) : !!item.property);
/** Minimal tree shape (a studio node) for finding a component's layouts. */
interface RuleNode { id: string; rules?: FieldRules; children: RuleNode[] }

/** "Shown when" conditions joined with AND, as one condition (one level of groups, like Pega's condition builder):
 *  an All condition adds its items, an Any condition becomes a group. undefined when one cannot be expressed that way
 *  (an Any condition that already has groups) or there is nothing to join. */
export function allOf(conditions: (RuleCondition | undefined)[]): RuleCondition | undefined {
  const parts = conditions.filter((condition): condition is RuleCondition => !!condition && activeItems(condition.when).length > 0);
  if (parts.length === 0) return undefined;
  if (parts.length === 1) return parts[0];
  const when: RuleItem[] = [];
  for (const part of parts) {
    const items = activeItems(part.when);
    if (part.match === 'all' || items.length === 1) { when.push(...items); continue; }
    if (items.some(isGroup)) return undefined;
    when.push({ match: 'any', when: items as RuleClause[] });
  }
  return { match: 'all', when };
}

/** A component's rules with the "shown when" of every layout around it added (AND): a field inside a card that shows
 *  only for Advanced is itself shown only for Advanced. Pega's own field placed in a region knows only its own
 *  conditions, so Set up gives it the combined one. Unchanged when no layout around it has a condition; the field's own
 *  condition alone when they cannot be combined (see allOf). */
export function withLayoutVisibility<T extends RuleNode>(root: T, id: string): FieldRules | undefined {
  const path: RuleNode[] = [];
  const find = (node: RuleNode): boolean => {
    if (node.id === id) { path.push(node); return true; }
    if (node.children.some(find)) { path.push(node); return true; }
    return false;
  };
  if (!find(root)) return undefined;
  const [self, ...layouts] = path; // self first, then its layouts up to the page
  const inherited = layouts.map(layout => layout.rules?.visible).filter(Boolean);
  // A layout shown by a When rule: Pega's field inside gets that When rule (Pega sends a When rule's result only when a
  // field of the view uses it, and a field's visibility is one condition: either a When rule or an expression). Only
  // when the field has no visibility of its own and no layout above has a studio condition; otherwise the field keeps
  // its own and the layout's When rule is not carried (Checks: when-rule-unsent).
  const layoutWhen = layouts.map(layout => whenRuleName(layout.rules?.pega?.visible)).find(Boolean);
  if (layoutWhen && !inherited.length && !self.rules?.visible && !self.rules?.pega?.visible) return { ...(self.rules ?? {}), pega: { ...(self.rules?.pega ?? {}), visible: `@W ${layoutWhen}` } };
  if (!inherited.length) return self.rules;
  const visible = allOf([...inherited.reverse(), self.rules?.visible]) ?? self.rules?.visible;
  return { ...(self.rules ?? {}), ...(visible ? { visible } : {}) };
}

/** The properties ("@P .X") of a placed field, or of every field inside a placed group. */
function propertiesIn(node: ViewNode): string[] {
  const value = typeof node.config?.value === 'string' ? node.config.value as string : '';
  return [...(value.startsWith('@P .') ? [value.slice(3)] : []), ...(node.children ?? []).flatMap(propertiesIn)];
}

/** Regions of a template whose label says "(Pega group)", by the design layout they stand for (its Slot name). */
export function pegaGroupRegions(properties: TemplateProperty[], design: Design): Map<string, StudioNode> {
  const bySlot = new Map(flatten(design.root).map(node => [slotNameOf(node.id), node]));
  const out = new Map<string, StudioNode>();
  for (const property of flatSettings(properties) as (TemplateProperty & { label?: string })[]) {
    if (property.format !== 'CONTENTPICKER' || !/\(Pega group\)$/.test(property.label ?? '')) continue;
    const layout = bySlot.get(property.name);
    if (layout) out.set(property.name, layout);
  }
  return out;
}

/**
 * Pega's own Group container for a layout (shape of App Studio's "Create Field Group" on 26.1: pxViewMetadata type
 * "Group" + a Pega-UI-Content-Group entry in the region's content list), holding Pega's fields. Its visibility is the
 * layout's "shown when" as an @E expression (option "expression" in the content list, like a field's), else always.
 */
export function groupEntry(layout: StudioNode, members: ViewFieldEntry[], className: string, visible?: RuleCondition): ViewFieldEntry {
  const heading = pegaGroupHeading(layout);
  const collapsible = layout.options?.pegaGroupCollapsible === true;
  const expression = visible ? bare(visible) : '';
  const meta: ViewNode = {
    type: 'Group',
    config: { heading: `@L ${heading}`, showHeading: true, collapsible, instructions: 'none', visibility: expression ? `@E ${expression}` : true },
    children: members.map(member => member.meta),
  };
  const content = {
    pxObjClass: 'Pega-UI-Content-Group', pyComponentName: 'Group', pyLabel: heading, pyHeadingOption: 'text', pyShowHeading: true,
    pyCollapsible: collapsible, pyExpanded: true, pyInstructionsOption: 'none', pyInstructions: 'none',
    ...(expression ? { pyVisibilityOption: 'expression', pyVisibility: expression } : { pyVisibilityOption: 'always' }),
    ...(className ? { pyPromptClass: className } : {}),
    pyContent: members.map(member => member.content),
  };
  return { meta, content: content as unknown as Record<string, string> };
}

/** Why a field's layouts' "shown when" cannot be passed to Pega's field ('' when it can, or there is none): an Any
 *  condition that already has groups cannot be one more group (Pega's builder is one level deep). */
export function layoutVisibilityProblem<T extends { id: string; rules?: FieldRules; children: T[] }>(root: T, id: string): string {
  const path: T[] = [];
  const find = (node: T): boolean => { if (node.id === id) { path.push(node); return true; } if (node.children.some(find)) { path.push(node); return true; } return false; };
  if (!find(root)) return '';
  const [self, ...layouts] = path;
  const inherited = layouts.map(layout => layout.rules?.visible).filter((condition): condition is RuleCondition => !!condition && conditionClauses(condition).some(clause => clause.property));
  if (!inherited.length) return '';
  return allOf([...inherited, self.rules?.visible]) ? '' : 'its layout\'s "shown when" cannot be combined with its own (an Any condition with groups): Pega gets only the field\'s own condition';
}

/** The layouts around a node, outermost first (the node itself and the page root not included). */
/** Fields the exported app may hide or lock by the signed-in person (their own or a layout's "Visible when", or their
 *  "Read-only when", reads OperatorID). Pega gets those designs without such conditions, so its server check must leave
 *  these fields out: a person who cannot see or change one would be refused at Submit ("X is required."). */
export function operatorGatedFields(design: Design): Set<string> {
  const reads = (condition: RuleCondition | undefined) => conditionClauses(condition).some(readsOperator);
  const out = new Set<string>();
  for (const node of flatten(design.root)) {
    if (!fieldKinds.has(node.kind)) continue;
    if (reads(node.rules?.visible) || reads(node.rules?.readOnly) || layoutsAbove(design.root, node.id).some(layout => reads(layout.rules?.visible) || reads(layout.rules?.readOnly))) out.add(node.id);
  }
  return out;
}

export function layoutsAbove<T extends { id: string; children: T[] }>(root: T, id: string): T[] {
  const path: T[] = [];
  const find = (node: T): boolean => { if (node.id === id) return true; if (node.children.some(find)) { path.push(node); return true; } return false; };
  if (!find(root)) return [];
  return path.reverse().filter(node => node.id !== root.id);
}

/** The properties ("X", no dot) of placed fields, also inside a placed group. */
export const placedProperties = (entries: ViewFieldEntry[]): Set<string> => new Set(entries.flatMap(entry => propertiesIn(entry.meta)).map(path => path.replace(/^\./, '')));

// ── Properties the design only reads (rules, {.Property} text, data page parameters): hidden fields (audit P12) ──

/** Every property a view already holds as a value ("@P .X" anywhere in its metadata: fields, template settings, data
 *  references) or lists in its property index ($properties), without the dot. Conditions ("@E …") do not count:
 *  Pega leaves a property that only a condition reads out of the step's data (probe 7, live 26.1 2026-11-27). */
export function viewPropertySet(pxViewMetadata: string, pxContextMetadata?: string): Set<string> {
  const out = new Set<string>();
  const scan = (value: unknown) => {
    if (typeof value === 'string') { const match = /^@P \.([A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/.exec(value.trim()); if (match) out.add(match[1]); }
    else if (Array.isArray(value)) value.forEach(scan);
    else if (value && typeof value === 'object') Object.values(value).forEach(scan);
  };
  scan(parse<ViewNode>(pxViewMetadata, { type: 'View' }));
  const index = parse<Record<string, unknown>>(pxContextMetadata, {}).$properties;
  if (Array.isArray(index)) for (const item of index) if (typeof item === 'string' && item.trim()) out.add(item.trim().replace(/^\./, ''));
  return out;
}

/**
 * A hidden field for a property: exactly the shape probe 7 saved on 26.1 (ApproveRecipe, 2026-11-27, RC-13011): with it
 * the step's data contains the property and a Submit with its value is accepted. A nested property (".Page.Leaf") follows
 * App Studio's embedded field (embeddedFieldEntry): pyFieldReference is the leaf, pyPromptClass the page's class, the
 * label and values carry the full path. `promptClass`: the case class, or the innermost page's class.
 */
export function hiddenFieldEntry(property: string, promptClass: string): ViewFieldEntry {
  const path = `.${property}`;
  return {
    meta: { type: 'TextInput', config: { label: `@FL ${path}`, labelOption: 'default', value: `@P ${path}`, visibility: false } },
    content: {
      pxObjClass: 'Pega-UI-Content-Field-Text', pyComponentName: 'TextInput', pyDisplayLabel: 'Text (single line)',
      pyFieldReference: property.split('.').pop()!, pyLabel: path, pyLabelOption: 'field', pyPromptClass: promptClass,
      pyValue: path, pyValueWithoutAnnotation: path, pyVisibilityOption: 'never', pyVisibility: 'false',
    },
  };
}

/**
 * One of Pega's own fields for a property no view has yet, built from the property rule's type, exactly as Pega's
 * authoring guide shapes it: rules-rule-ui-view/references/field-type-selection (property type → component) and the
 * matching rules-rule-ui-view/examples/pxViewMetadata/<type> and examples/pyContent/<type> entries (read 2026-12-20
 * through get-skill). Only types whose guide row needs no extra pxContextMetadata wiring are built; for the others
 * (a list of choices, phone, currency, pages, lists, users, attachments) `reason` says why, and the developer adds the
 * field in App Studio. A nested property (".Page.Leaf", `promptClass` the page's class) follows App Studio's embedded
 * field (embeddedFieldEntry): pyFieldReference is the leaf, the label and values carry the full path.
 */
export function propertyFieldEntry(property: string, promptClass: string, rule: Record<string, string | undefined>): { entry?: ViewFieldEntry; reason?: string } {
  const leafName = property.split('.').pop() ?? '';
  // Pega's own properties (px/py/pz) are never placed as an editable field from their definition.
  if (/^p[xyz]/.test(leafName)) return { reason: "Pega's own property: place it in App Studio if the step should show it" };
  // Fail closed: only a rule whose type was actually read (a short or changed answer from the tool builds nothing).
  const mode = rule.pyPropertyMode;
  if (!mode) return { reason: 'could not read its property type from Pega' };
  if (mode !== 'String') return { reason: `a ${mode === 'PageList' ? 'list of records' : mode === 'Page' ? 'page' : mode}: Pega's field for it needs its own view` };
  // A text property needs its control (text, paragraph, rich text, email… share pyStringType Text); a number, date or
  // true/false property may have none (the studio's own property writer leaves it out for Integer: StudioQARating on
  // 26.1.1, read 2026-12-21).
  if (!rule.pyStringType || (rule.pyStringType === 'Text' && rule.pyStreamName === undefined)) return { reason: 'could not read its property type from Pega' };
  if (rule.pyTableOption && rule.pyTableOption !== 'None' && rule.pyTableOption !== '""') return { reason: "a list of choices: Pega's dropdown needs its choices wired in the view" };
  const stream = rule.pyStreamName ?? '';
  const type = rule.pyStringType;
  if (stream === 'pxPhone') return { reason: "a phone number: Pega's Phone field needs its calling codes wired in the view" };
  if (stream === 'pxCurrency') return { reason: "a currency: Pega's Currency field needs its currency code in the view" };
  if (stream === 'pxDropdown' || stream === 'pxRadioButtons' || stream === 'pxAutoComplete') return { reason: "a list of choices: Pega's dropdown needs its choices wired in the view" };
  // field-type-selection: Text (Single/Paragraph/Rich/Email/URL), True/False, Date, Date Time, Decimal, Integer.
  const shapes: Record<string, [component: string, objClass: string]> = {
    TextInput: ['TextInput', 'Pega-UI-Content-Field-Text'],
    TextArea: ['TextArea', 'Pega-UI-Content-Field-Text-Paragraph'],
    RichText: ['RichText', 'Pega-UI-Content-Field-Text-Paragraph'],
    Email: ['Email', 'Pega-UI-Content-Field-Text-Email'],
    URL: ['URL', 'Pega-UI-Content-Field-Text-URL'],
    Date: ['Date', 'Pega-UI-Content-Field-Date'],
    DateTime: ['DateTime', 'Pega-UI-Content-Field-Date-Time'],
    Decimal: ['Decimal', 'Pega-UI-Content-Field-Decimal'],
    Integer: ['Integer', 'Pega-UI-Content-Field-Integer'],
  };
  const kind = type === 'Text'
    ? ({ pxTextArea: 'TextArea', pxRichTextEditor: 'RichText', pxEmail: 'Email', pxURL: 'URL' } as Record<string, string>)[stream] ?? (stream === '' || stream === 'pxTextInput' ? 'TextInput' : '')
    // Each type only with the controls seen on its properties (Motor Claims and the studio's own property writer):
    // any other control (a slider, a percentage, a dropdown on a number) is left for App Studio.
    : type === 'TrueFalse' && ['', 'pxCheckbox', 'pxCheckBox'].includes(stream) ? 'Checkbox'
    : (type === 'Date' || type === 'DateTime') && ['', 'pxDateTime', 'pxDate'].includes(stream) ? type
    : type === 'Integer' && ['', 'pxInteger', 'pxNumber'].includes(stream) ? 'Integer'
    : type === 'Decimal' && ['', 'pxNumber'].includes(stream) ? 'Decimal'
    : '';
  if (!kind) return { reason: `type ${type}${stream ? ` shown as ${stream}` : ''}: not one Pega's guide builds without extra wiring` };
  const path = `.${property}`;
  const leaf = property.split('.').pop()!;
  // As Pega saves its own (26.1.2, the Motor Claim pyEdit views, read 2027-01-01): class Field-Boolean. Built on
  // Field-Text, Pega rebuilt pxViewMetadata without the caption (live 26.1.1, 2026-12-21).
  if (kind === 'Checkbox') {
    return { entry: {
      meta: { type: 'Checkbox', config: { caption: `@FL ${path}`, captionOption: 'default', falseLabel: '@L No', hideLabel: true, labelOption: 'default', trueLabel: '@L Yes', value: `@P ${path}` } },
      content: { pxObjClass: 'Pega-UI-Content-Field-Boolean', pyCaptionOption: 'field', pyCaptionText: path, pyComponentName: 'Checkbox', pyDisplayLabel: 'Boolean', pyFalseLabel: 'No', pyFieldReference: leaf, pyHideLabel: 'true', pyLabelOption: 'field', pyPromptClass: promptClass, pyTrueLabel: 'Yes', pyValue: path, pyValueWithoutAnnotation: path },
    } };
  }
  const [component, objClass] = shapes[kind];
  const email = kind === 'Email';
  return { entry: {
    meta: { type: component, config: { value: `@P ${path}`, label: `@FL ${path}`, labelOption: 'default', ...(email ? { messageConfig: { content: '@L ' } } : {}) } },
    content: { pxObjClass: objClass, pyComponentName: component, pyFieldReference: leaf, pyLabel: path, pyLabelOption: 'field', pyPromptClass: promptClass, pyValue: path, pyValueWithoutAnnotation: path, ...(email ? { pyFieldWarningMessage: '@L' } : {}) },
  } };
}

/** Two content-list patches by position merged into one (listUpdateMode "patch", {} = unchanged): a region's own
 *  content list is merged entry by entry too, so a condition patch and appended fields in one region both go in. */
export function mergeContentPatches(base: unknown[] | undefined, extra: unknown[]): unknown[] {
  // At every depth: a field inside a Group sits one list deeper than the region's own fields.
  const one = (a: Record<string, unknown> = {}, b: Record<string, unknown> = {}): Record<string, unknown> => {
    const out: Record<string, unknown> = { ...a, ...b };
    if (Array.isArray(a.pyContent) && Array.isArray(b.pyContent)) {
      const left = a.pyContent as Record<string, unknown>[], right = b.pyContent as Record<string, unknown>[];
      out.pyContent = Array.from({ length: Math.max(left.length, right.length) }, (_, index) => one(left[index], right[index]));
    }
    return out;
  };
  const list = base ?? [];
  return Array.from({ length: Math.max(list.length, extra.length) }, (_, index) => one(list[index] as Record<string, unknown> | undefined, extra[index] as Record<string, unknown> | undefined));
}

/**
 * Appends hidden fields to the view's "Fields" region (the template's "Additional fields", Default form's fields): a node
 * at the end of the region in pxViewMetadata and an entry at the end of its content list, like caseUtilitiesUpdate.
 * `pending`: the content-list patch this run already sends (a region the template adds in this run gets its fields there).
 * Nothing is written when the region is missing or its metadata and content list are out of step (`problem`).
 */
export function hiddenFieldsUpdate(view: PegaView, fields: { property: string; promptClass: string }[], pending?: unknown[]): { update: { pxViewMetadata: string; pyContent: unknown[] } | null; problem: string } {
  const none = (problem: string) => ({ update: null, problem });
  if (!fields.length) return none('');
  const meta = parse<ViewNode>(view.pxViewMetadata, { type: '' });
  if (meta.type !== 'View') return none('the view\'s metadata could not be read');
  const regions = (meta.children ?? []).filter(child => child.type === 'Region');
  const index = regions.findIndex(region => region.name === 'Fields');
  if (index < 0) return none('the view has no Fields region');
  const target = regions[index];
  const children = target.children ?? [];
  const current = view.contentRegions ?? [];
  const added = (pending?.[index] as { pyName?: string } | undefined)?.pyName === 'Fields';
  if (index >= current.length && !added) return none('the view\'s content list has no Fields region');
  if (index < current.length && current[index] !== 'Fields') return none('the view\'s content list holds its regions in another order');
  const count = index < current.length ? view.contentFields?.[index]?.length ?? -1 : 0;
  if (count !== children.length) return none(`its Fields region lists ${children.length} field${children.length === 1 ? '' : 's'} in its metadata and ${count < 0 ? 'an unreadable number' : count} in its content list`);
  const entries = fields.map(field => hiddenFieldEntry(field.property, field.promptClass));
  target.children = [...children, ...entries.map(entry => entry.meta)];
  const patch = Array.from({ length: index + 1 }, (_, at) => at === index ? { pyContent: [...Array.from({ length: children.length }, () => ({})), ...entries.map(entry => entry.content)] } : {});
  return { update: { pxViewMetadata: JSON.stringify(meta), pyContent: mergeContentPatches(pending, patch) }, problem: '' };
}

// ── '26.1 Properties to submit (Additional Submit Fields) ──

/** A property path a declaration data transform may name: dotted, a page list only at index 1 (Pega: "to declare a
 *  field inside a page list, always reference index 1"). */
export const SUBMIT_FIELD_PATH = /^\.[A-Za-z][\w]{0,63}(?:\(1\))?(?:\.[A-Za-z][\w]{0,63}(?:\(1\))?)*$/;

/**
 * The declaration data transform behind a flow action's "Properties to submit (Data Transform)"
 * (`pyAdditionalSubmitFieldsDataTransform`, Pega's flowaction skill; Pega '26.1): one SET step per property, the
 * property as target and "" as source, nothing else (Constellation 101, "Additional Submit Fields", Pega staff). Shape
 * from Pega's rules-rule-obj-model stub and SET step examples.
 */
export function submitFieldsTransform(options: { className: string; name: string; label: string; properties: string[] }) {
  return {
    pyModelName: options.name, pyLabel: options.label.slice(0, 64), pyClassName: options.className,
    pyProperties: options.properties.map(property => ({ pyActionName: 'SET', pyPropertiesName: property.startsWith('.') ? property : `.${property}`, pyPropertiesValue: '""' })),
  };
}

/** A data page name an announcement can carry (Pega's data page naming: D_ and letters, digits, underscores). */
export const DATA_PAGE_NAME = /^D_[A-Za-z]\w{0,63}$/;

/**
 * The activity behind Set up's "Announce list changes" (Product extension 2): one step per data page calling Pega's own
 * @baseclass.pxC11NPublishDatapageUpdate (Pega-UIEngine 08-25-01, read with get-rule 2026-12-07), which publishes the
 * messaging service's DATAPAGE_UPDATED with criteria { datapage } to Constellation clients. Set as a flow action's
 * post-processing (pyLocalActionActivity) it tells every open screen listening for those data pages (our data parts,
 * record layouts; Pega's own lists) to read them again after the step is submitted. Shape = the activity proven live
 * 2026-12-07 night, 6 (StudioQAPublishWorklist: the portal received DATAPAGE_UPDATED from another session in ~4 s).
 */
export function announceActivity(options: { className: string; name: string; label: string; dataPages: string[] }) {
  return {
    pxObjClass: 'Rule-Obj-Activity', pyActivityName: options.name, pyLabel: options.label.slice(0, 64), pyClassName: options.className, pyActivityType: 'ACTIVITY',
    pySteps: options.dataPages.map(page => ({
      pyStepsActivityName: 'Call pxC11NPublishDatapageUpdate', pyStepsDescription: `Tell open screens that ${page} changed`, pyStepsObjectName: '', pyPassCurrentParameterPage: 'false',
      pyStepsCallParams: { datapageName: page, parameters: '', skipConstellationAppCheck: 'false' },
    })),
  };
}

/** The data pages an activity announces, as get-rule prints it: the datapageName of its pxC11NPublishDatapageUpdate
 *  steps (Pega stores the value as a quoted literal, "\"D_pyMyWorkList\""). */
export function announcedPagesOf(ruleText: string): string[] {
  if (!/pxC11NPublishDatapageUpdate/.test(ruleText)) return [];
  return [...new Set([...ruleText.matchAll(/^\s*datapageName: .*?(D_[A-Za-z]\w*)/gm)].map(match => match[1]))];
}

/** The SET targets of a data transform as get-rule prints it (each step's pyActionName before its pyPropertiesName). */
export function setTargetsOf(ruleText: string): string[] {
  const found: string[] = [];
  let action = '';
  for (const line of ruleText.split('\n')) {
    const step = /^\s*-?\s*pyActionName: (\w+)/.exec(line);
    if (step) { action = step[1]; continue; }
    const target = /^\s*-?\s*pyPropertiesName: (\.[\w.()]+)\s*$/.exec(line);
    if (target && action === 'SET') { found.push(target[1]); action = ''; }
  }
  return [...new Set(found)];
}

// ── Pega's way of checking a write (methodology-rule-authoring SKILL.md:66,112,173; the write tools' descriptions) ──

/** The rule name list-rules reports for a created rule, by rule type: its identity field in the create payload (read
 *  live on 26.1.1: a test's ruleName is its pyPurpose, TC_D_StudioProbeRecipesList_ReturnsRows). */
export function ruleIdentity(ruleType: string, content: Record<string, unknown>): string {
  const field = ({ 'Rule-Obj-Property': 'pyPropertyName', 'Rule-Obj-Validate': 'pyActivityName', 'Rule-Obj-Report-Definition': 'pyStreamName', 'Rule-Declare-Pages': 'pyPageName', 'Rule-Obj-When': 'pyBlockName', 'Rule-Test-Unit-Case': 'pyPurpose', 'Rule-Obj-Model': 'pyModelName', 'Rule-UI-View': 'pyRuleName', 'Rule-Obj-FlowAction': 'pyActionName', 'Rule-Obj-Activity': 'pyActivityName' } as Record<string, string>)[ruleType];
  return field ? String(content[field] ?? '') : '';
}

/**
 * The entries of a list in the tool's TOON text ("key[N]:" with dash entries or "key[N]{a,b}:" with CSV rows), each as
 * one line "a: x; b: y". A plain "key: value" gives that value. [] when the key is missing, empty or "[0]".
 */
export function toonEntries(text: string, key: string): string[] {
  const lines = text.split('\n');
  const out: string[] = [];
  const head = new RegExp(`^(\\s*)${key}(?:\\[(\\d+)\\])?(?:\\{([^}]*)\\})?:\\s*(.*)$`);
  for (let index = 0; index < lines.length; index++) {
    const match = head.exec(lines[index]);
    if (!match) continue;
    const indent = match[1].length;
    const inline = match[4].trim();
    if (match[2] === undefined) {
      if (inline && inline !== '""' && inline !== '[]') { let value = inline; try { if (value.startsWith('"')) value = JSON.parse(value) as string; } catch { /* raw */ } out.push(value); }
      continue;
    }
    if (match[2] === '0') continue;
    const columns = match[3]?.split(',');
    let entry: string[] | null = null;
    for (const line of lines.slice(index + 1)) {
      if (!line.trim()) continue;
      if (line.length - line.trimStart().length <= indent) break;
      const body = line.trim();
      if (columns) { const cells = csvRow(body); out.push(columns.map((column, at) => `${column}: ${cells[at] ?? ''}`).join('; ')); continue; }
      if (body.startsWith('- ')) { if (entry) out.push(entry.join('; ')); entry = [body.slice(2)]; }
      else (entry ??= []).push(body);
    }
    if (entry) out.push(entry.join('; '));
  }
  return [...new Set(out.filter(Boolean))];
}

/** Every warning a create-rule / update-rule answer carries: "Explicitly report every returned warning and
 *  validationWarnings entry to the user, even when the rule was created successfully" (both tools' descriptions). */
export const writeWarnings = (text: string): string[] => [...new Set([...toonEntries(text, 'warnings'), ...toonEntries(text, 'validationWarnings')])];

/** Pega's rule review (D_pxRuleReview with ruleInsKey): `pxWarningsToDisplay` and `pyRuleReviewGuidelines`, both to be
 *  presented (methodology-rule-review SKILL.md steps 5-7; $SK/AGENTS.md:13). Live on 26.1.1: "pxWarningsToDisplay[0]:". */
export function reviewFindings(text: string): { warnings: string[]; guidelines: string } {
  return { warnings: toonEntries(text, 'pxWarningsToDisplay').map(readableFinding), guidelines: toonEntries(text, 'pyRuleReviewGuidelines').join(' ') };
}

/** One of Pega's rule-review warnings ("pxWarningSeverity: 2; pxWarningMessage: \X\: Custom components may introduce
 *  <b>risks</b>…; pxWarningName: Custom component warning; …", seen live on 26.1.1 2026-11-30) as one plain line:
 *  "Custom component warning (X): Custom components may introduce risks …". Anything else is kept as it is. */
export function readableFinding(entry: string): string {
  if (!/\bpxWarningName:/.test(entry)) return entry;
  const field = (name: string) => new RegExp(`(?:^|; )${name}: (.*?)(?=; p[xyz][A-Za-z]+:|$)`).exec(entry)?.[1]?.trim() ?? '';
  const name = field('pxWarningName') || 'Warning';
  let message = field('pxWarningMessage').replace(/<[^>]+>/g, '');
  // Pega puts the rule it is about first, between backslashes ("\\Studio_Fields_X\\: …").
  const about = /^\\?([^\\:]+)\\?:\s*/.exec(message);
  if (about) message = message.slice(about[0].length);
  message = message.trim().replace(/[.\s]+$/, '');
  return `${name}${about ? ` (${about[1].trim()})` : ''}${message ? `: ${message}` : ''}`;
}

/**
 * Where `read` matches `sent` except for leading/trailing spaces of some texts: the paths of those texts; [] when anything
 * else differs (a missing key, a shorter list, inner spacing, a changed value) or nothing differs.
 */
function endsOnly(read: unknown, sent: unknown, path: string): string[] {
  const out: string[] = [];
  const walk = (got: unknown, want: unknown, at: string): boolean => {
    if (typeof want === 'string') {
      if (typeof got !== 'string') return false;
      if (got === want) return true;
      // Only plain spaces at the ends, and never a text that was only spaces (review).
      if (!want.trim() || got.replace(/^ +| +$/g, '') !== want.replace(/^ +| +$/g, '')) return false;
      out.push(`${at} "${want}" read "${got}"`);
      return true;
    }
    if (want === null || typeof want !== 'object') return got === want;
    if (Array.isArray(want)) return Array.isArray(got) && got.length >= want.length && want.every((item, index) => walk(got[index], item, `${at}[${index}]`));
    if (!got || typeof got !== 'object' || Array.isArray(got)) return false;
    return Object.entries(want).every(([k, v]) => Object.prototype.hasOwnProperty.call(got, k) && walk((got as Record<string, unknown>)[k], v, `${at}.${k}`));
  };
  return walk(read, sent, path) ? out : [];
}

/** Is `sent` contained in `read` (objects: every sent key, recursively; lists: position by position, {} = any; scalars as text)? */
export function contains(read: unknown, sent: unknown): boolean {
  if (sent === null || typeof sent !== 'object') return String(read ?? '') === String(sent ?? '');
  if (Array.isArray(sent)) return Array.isArray(read) && sent.every((item, index) => contains(read[index], item));
  if (!read || typeof read !== 'object' || Array.isArray(read)) return !Object.keys(sent).length;
  return Object.entries(sent).every(([key, value]) => contains((read as Record<string, unknown>)[key], value));
}

/**
 * Where a read JSON value equals the sent one only as text: `true` vs `"true"`, `5` vs `"5"`, or a sent `""` read as
 * missing. Owner's call 2026-12-21 (b08-known-issues "Read-back comparison"): shown as a formatting note, not hidden and
 * not a stop. Evidence: 22 live snapshots of get-rule on 26.1.1 hold 944 JSON booleans and
 * 56 numbers inside view configs and no "true"/"false" text, so Pega keeps JSON value types and a difference is rare.
 */
function typeOnly(read: unknown, sent: unknown, path: string): string[] {
  if (sent === null || typeof sent !== 'object') {
    if (read === sent) return [];
    if (read === undefined && sent === '') return [`${path} sent "" read missing`];
    return String(read ?? '') === String(sent ?? '') ? [`${path} sent ${JSON.stringify(sent)} read ${JSON.stringify(read)}`] : [];
  }
  if (Array.isArray(sent)) return Array.isArray(read) ? sent.flatMap((item, index) => typeOnly(read[index], item, `${path}[${index}]`)) : [];
  if (!read || typeof read !== 'object' || Array.isArray(read)) return [];
  return Object.entries(sent).flatMap(([key, value]) => typeOnly((read as Record<string, unknown>)[key], value, `${path}.${key}`));
}

/**
 * Top-level values Pega works out itself when it saves a view, so they are sent but never compared as sent (readBack
 * lists them in `computed`). Evidence, live on 26.1.1: after
 * Set up placed Pega's own fields (reference, rich text) or added a hidden field, get-rule(detail="full") showed
 * pxContextMetadata and pxDependencies rebuilt by Pega (ObjectReference / RichText added), so a read-back "is not as
 * sent" was a false alarm that stopped Set up. Only these two: no other top-level value has been seen recomputed.
 */
export const PEGA_COMPUTED: ReadonlySet<string> = new Set(['pxContextMetadata', 'pxDependencies']);

/**
 * What a get-rule(detail="full") read-back shows differently from what was sent ("Verify each write with
 * get-rule(detail="full")", methodology-rule-authoring SKILL.md:66,112,173). Compared: the TOP-LEVEL values only — every
 * top-level text value sent (JSON text, as Pega keeps view metadata, compared as JSON: everything sent must be there) and
 * the rule's ruleset in the branch. Lists and nested pages (pyContent, pyCondition…) are not compared: the tool prints
 * them in another form, so the studio and its texts claim "top-level values read back as sent", never more.
 * A difference only in letter case, spacing or number form ("256" / "256.0") is not proven to be a change: Pega's
 * authoring docs do not say which values are case-insensitive, so it is not normalised away either, but reported apart
 * (`formatting`: shown as a warning, never a failure that stops the run). Everything else is a `problem`.
 */
export function readBack(sent: Record<string, unknown>, ruleText: string, branch: string): { problems: string[]; formatting: string[]; computed: string[] } {
  const { fields } = parseRuleText(ruleText);
  const problems: string[] = [];
  const formatting: string[] = [];
  const computed: string[] = [];
  const loose = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
  const sameNumber = (a: string, b: string) => /^-?\d+(\.\d+)?$/.test(a.trim()) && /^-?\d+(\.\d+)?$/.test(b.trim()) && Number(a) === Number(b);
  for (const [key, value] of Object.entries(sent)) {
    if (value === null || value === undefined || typeof value === 'object') continue;
    if (PEGA_COMPUTED.has(key)) { computed.push(key); continue; }
    const text = String(value);
    const read = fields[key];
    // A text that only looks like JSON ("[Draft] Recipe") is compared as text below (review).
    let wanted: unknown;
    let isJson = false;
    if (/^[[{]/.test(text.trim())) { try { wanted = JSON.parse(text); isJson = true; } catch { isJson = false; } }
    if (isJson) {
      let got: unknown;
      try { got = JSON.parse(read ?? ''); } catch { got = undefined; }
      if (contains(got, wanted)) {
        const types = typeOnly(got, wanted, key);
        if (types.length) formatting.push(`${key} (only value types differ: ${types.slice(0, 5).join(', ')}${types.length > 5 ? `, and ${types.length - 5} more` : ''})`);
      } else {
        // Only leading/trailing spaces of a text differ (Pega saved Email's messageConfig "@L " as "@L", live
        // 2026-12-21): a formatting note naming the value. Strict otherwise (review): every sent key must be in
        // the read value, no sent list item is missing, inner spacing and line breaks must match.
        const ends = endsOnly(got, wanted, key);
        if (ends.length) formatting.push(`${key} (only leading or trailing spaces differ: ${ends.join(', ')})`);
        else problems.push(`${key} is not as sent`);
      }
      continue;
    }
    if (read === undefined && text === '') continue;
    if ((read ?? '').trim() === text.trim()) continue;
    const what = `${key} reads ${read === undefined ? 'nothing' : JSON.stringify(read)}, sent ${JSON.stringify(text)}`;
    if (read !== undefined && (loose(read) === loose(text) || sameNumber(read, text))) formatting.push(`${what} (only case, spacing or number form differ)`);
    else problems.push(what);
  }
  const ruleSet = fields.pyRuleSet ?? '';
  if (branch && branchOfRuleSet(ruleSet).toLowerCase() !== branch.toLowerCase()) problems.push(`it is in ruleset ${ruleSet || '(none read)'}, not in branch ${branch}`);
  return { problems, formatting, computed };
}
/** The read-back differences that count as real (readBack's problems). */
export const readBackProblems = (sent: Record<string, unknown>, ruleText: string, branch: string): string[] => readBack(sent, ruleText, branch).problems;

// ── When rules a design defines (plan E1.7) ──

/**
 * A When rule (Rule-Obj-When) holding one design condition, built from Pega's top-level example
 * rules-rule-obj-when/examples/stub (rigid template: same names and nesting, values changed) with the condition as its
 * 1FreeFormExpressionBoolean expression (the stub's own alias; library-function-builder/examples/1-free-form-expression-boolean).
 * Per the skill: pyFunctionData.pyClassName = the rule's class, pyUIParameters' value "", the HtmlPropPage sibling for a
 * filled HTMLProperty value, and each condition entry with pxObjClass "Embed-WhenConditions".
 * pyConditionFieldName is "true", as in every When rule Pega itself stores (e.g. PegaBlueprint-Data pzIsCandidateModerized,
 * read 2026-12-05): Pega evaluates "<field name> <operation> <value1>", so the skill's "primary property" there made the rule
 * compare the property with the expression's result and always answer false (seen live 2026-12-05: StudioQAIsAdvanced
 * false on a case with DifficultyLevel "Advanced"). The property goes to Pega's change tracking (pyWhenChange) by itself.
 */
export function whenRuleContent(options: { className: string; name: string; label: string; condition: RuleCondition }) {
  const expression = serverExpression(options.condition);
  const parameter = { pyParametersParamName: 'expression', pyParametersParamType: 'HTMLProperty', pyParametersParamDesc: 'expression evaluates to true', pyParametersParamDropdownValues: 'Property', pyParametersParamIntelliValidateAs: 'Primary.pyExpressionBuilder' };
  return {
    pyClassName: options.className, pyBlockName: options.name, pyLabel: options.label.slice(0, 64), pyRuleAvailable: 'Yes', pyLogic: 'A',
    pyCondition: [{
      pxObjClass: 'Embed-WhenConditions',
      pyConditionLabel: 'A', pyConditionFieldName: 'true', pyConditionOperation: '=', pyConditionValue1: expression,
      pyConditionValue1Purpose: '1FreeFormExpressionBoolean', pyConditionValue1String: `${expression} `, pyConditionValue1StringLabel: '[expression evaluates to true]',
      pyCallParams: { expression },
      pyFunctionData: {
        pyName: '1FreeFormExpressionBoolean', pyCity: '1FreeFormExpressionBoolean', pyBaseClass: 'Rule-Obj-When', pyClassName: options.className, pySmartPromptClass: 'pyClassName',
        pySignature: '{expression}', pyEcho: '[expression evaluates to true]', pyLabel: '[expression evaluates to true]', pyReturnType: 'boolean', pyRuleSet: 'Pega-RULES', pyUsage: 'java',
        pyParameters: [{ ...parameter, pyParametersParamValue: expression, pxPages: { HtmlPropPage: { pxSubscript: 'HtmlPropPage', pyExpressionBuilder: expression } } }],
        pyUIParameters: [{ pyNodeCaption: '1', ...parameter, pyParametersParamValue: '', pyReference: '1' }],
      },
    }],
  };
}

/** The one clause a When rule test can be written for without guessing values: a single "is" on a text property. */
export const testableClause = (condition: RuleCondition): RuleClause | null => {
  const clauses = conditionClauses(condition).filter(clause => clause.property);
  return clauses.length === 1 && condition.when.length === 1 && clauses[0].op === 'is' && (clauses[0].value ?? '') !== '' ? clauses[0] : null;
};

/** One row of a When rule test: the input value per property and the result the rule must give. */
export interface WhenTestRow { inputs: [property: string, value: string][]; result: 'true' | 'false' }
/** The most clauses a When rule test is written for (one row per clause plus one). */
const MAX_TEST_CLAUSES = 6;
/**
 * The rows of a When rule test, from the design's condition, without guessing values: only "is" / "is not" with a value
 * on distinct properties, no groups. A value other than the design's is the design's with "Not " in front, as the
 * single-clause test always did. "All": every clause met gives true; each clause missed on its own gives false. "Any":
 * each clause met on its own gives true; none met gives false. So every clause is exercised both ways. null: the
 * condition has another operator, a group, an empty value, a property twice, or too many clauses (no test written).
 * Several inputs in one row follow Pega's decision-table-test example (the same Decision assertion; rules-rule-test-unit-case
 * "Multi-row Decision assertions": each row repeats the input/result set, the result row keeps the label "Result").
 */
export function whenTestRows(condition: RuleCondition | undefined): WhenTestRow[] | null {
  if (!condition || condition.when.some(isGroup)) return null;
  const clauses = condition.when as RuleClause[];
  if (!clauses.length || clauses.length > MAX_TEST_CLAUSES) return null;
  if (clauses.some(clause => !clause.property || (clause.op !== 'is' && clause.op !== 'isNot') || (clause.value ?? '') === '')) return null;
  const properties = clauses.map(clause => `.${clause.property.replace(/^\./, '')}`);
  if (new Set(properties.map(item => item.toLowerCase())).size !== properties.length) return null;
  const met = (clause: RuleClause) => clause.op === 'is' ? clause.value! : `Not ${clause.value}`;
  const missed = (clause: RuleClause) => clause.op === 'is' ? `Not ${clause.value}` : clause.value!;
  const row = (meet: (index: number) => boolean, result: 'true' | 'false'): WhenTestRow => ({ inputs: clauses.map((clause, index) => [properties[index], meet(index) ? met(clause) : missed(clause)]), result });
  if (condition.match === 'any' && clauses.length > 1) return [...clauses.map((_, only) => row(index => index === only, 'true')), row(() => false, 'false')];
  return [row(() => true, 'true'), ...clauses.map((_, only) => row(index => index !== only, 'false'))];
}

/**
 * A PegaUnit test for a When rule, from Pega's top-level example rules-rule-test-unit-case/examples/when-rule-test
 * (Decision assertion, pyAllowMultipleInputCombinations, input rows and a "Result" row; values bare strings, text mode).
 * The rows come from the design's condition (whenTestRows); one clause gives the example's two rows: the design's value
 * gives true, another value gives false. pyClassName and the rule under test's class are the When rule's own class.
 */
export function whenRuleTest(options: { className: string; name: string; clause?: RuleClause; condition?: RuleCondition }) {
  const rows = whenTestRows(options.condition ?? (options.clause ? { match: 'all', when: [options.clause] } : undefined)) ?? [];
  const properties = [...new Set(rows.flatMap(item => item.inputs.map(([property]) => property)))];
  const cell = (property: string, value: string, type: 'input' | 'result') => ({ pyDisplayLabel: property, pyExpectedValue: value, pyPropertyAbsolutePath: property, pyPropertyMode: 'text', pyPropertyName: property, pyPropertyType: type });
  return {
    pyClassName: options.className, pyPurpose: `TC_${options.name}`.slice(0, 64), pyLabel: `Test ${options.name} When rule`.slice(0, 64), pyDescription: `Created by Formfetti: runs ${options.name} and checks its result for ${properties.join(', ')}.`.slice(0, 500), pyCleanUpTestData: 'true',
    pyRuleUnderTest: { pyDetails: { pyRuleUnderTestInsName: `${options.className.toUpperCase()}!${options.name.toUpperCase()}`, pyRuleUnderTestName: options.name, pyRuleUnderTestObjClass: options.className, pyRuleUnderTestType: 'Rule-Obj-When' } },
    pyExpectedResults: [{ pyAssertionType: 'Decision', pyAllowMultipleInputCombinations: 'true', pyPropertyType: 'Decision Result', pyExpectedResults: rows.map(item => ({ pyPageName: 'rowLevelPage', pyExpectedResults: [
      ...item.inputs.map(([property, value]) => cell(property, value, 'input')),
      cell('Result', item.result, 'result'),
    ] })) }],
  };
}

// ── Your own component as a Field on Pega's own view (Display as, 2026-12-09) ──

/** Pega's content class per property type (rules-rule-ui-view field-type-selection and its pyContent examples). */
const FIELD_CONTENT_CLASS: Record<PegaPropertyType, { pxObjClass: string; label: string }> = {
  Text: { pxObjClass: 'Pega-UI-Content-Field-Text', label: 'Text (single line)' },
  Integer: { pxObjClass: 'Pega-UI-Content-Field-Integer', label: 'Integer' },
  Decimal: { pxObjClass: 'Pega-UI-Content-Field-Decimal', label: 'Decimal' },
  TrueFalse: { pxObjClass: 'Pega-UI-Content-Field-Boolean', label: 'Boolean' },
  Date: { pxObjClass: 'Pega-UI-Content-Field-Date', label: 'Date' },
};

/**
 * Shows a case property with a published Field component in one of Pega's own views, the way App Studio's
 * "Display as" does: a field already on the view for that property keeps its place and settings and only changes its
 * component (pxViewMetadata type + pyContent pyComponentName); otherwise the field is added at the end of the view's
 * Fields region, with all three surfaces in one update as Pega's view-update workflow asks (pyContent, pxViewMetadata,
 * pxContextMetadata $properties/$fields; append/text-field example). Only fields directly in a region are matched; a
 * field drawn by an embedded view (pyPrimaryFields of a page) is not this view's to change.
 */
export function fieldDisplayUpdate(view: PegaView, options: { property: string; componentKey: string; pegaType: PegaPropertyType; promptClass: string }):
  { update: { pxViewMetadata: string; pyContent: unknown[]; pxContextMetadata?: string } | null; action: 'replaced' | 'added' | 'unchanged' | ''; problem: string } {
  const none = (problem: string) => ({ update: null, action: '' as const, problem });
  const property = options.property.replace(/^\./, '');
  if (!/^[A-Za-z][\w]*$/.test(property)) return none(`.${property} is not a property of the case itself (a page's field is set in that page's view)`);
  const meta = parse<ViewNode>(view.pxViewMetadata, { type: '' });
  if (meta.type !== 'View') return none('the view\'s metadata could not be read');
  const regions = (meta.children ?? []).filter(child => child.type === 'Region');
  if (regions.length !== (meta.children ?? []).length) return none('the view holds something other than regions at its top level');
  const current = view.contentRegions ?? [];
  if (regions.some((region, index) => current[index] !== region.name)) return none('the view\'s content list holds its regions in another order than its metadata');
  for (const [index, region] of regions.entries()) {
    const children = region.children ?? [];
    if ((view.contentFields?.[index]?.length ?? -1) !== children.length) return none(`its region ${region.name ?? index + 1} lists ${children.length} entries in its metadata and another number in its content list`);
  }
  const value = `@P .${property}`;
  for (const [index, region] of regions.entries()) {
    const at = (region.children ?? []).findIndex(child => child.config?.value === value);
    if (at < 0) continue;
    const child = region.children![at];
    if (child.type === options.componentKey) return { update: null, action: 'unchanged', problem: '' };
    child.type = options.componentKey;
    const patch = Array.from({ length: index + 1 }, (_, r) => r === index ? { pyContent: Array.from({ length: at + 1 }, (_, i) => i === at ? { pyComponentName: options.componentKey } : {}) } : {});
    return { update: { pxViewMetadata: JSON.stringify(meta), pyContent: patch }, action: 'replaced', problem: '' };
  }
  const index = regions.findIndex(region => region.name === 'Fields');
  if (index < 0) return none('the view has no Fields region to add the field to');
  const target = regions[index];
  const count = (target.children ?? []).length;
  const shape = FIELD_CONTENT_CLASS[options.pegaType];
  target.children = [...(target.children ?? []), { type: options.componentKey, config: { label: `@FL .${property}`, labelOption: 'default', value } }];
  const content = { pxObjClass: shape.pxObjClass, pyComponentName: options.componentKey, pyDisplayLabel: shape.label, pyFieldReference: property, pyLabel: `.${property}`, pyLabelOption: 'field', pyPromptClass: options.promptClass, pyValue: `.${property}`, pyValueWithoutAnnotation: `.${property}` };
  const patch = Array.from({ length: index + 1 }, (_, r) => r === index ? { pyContent: [...Array.from({ length: count }, () => ({})), content] } : {});
  const context = parse<Record<string, unknown>>(view.pxContextMetadata, {});
  const properties = Array.isArray(context.$properties) ? context.$properties as string[] : [];
  const fields = Array.isArray(context.$fields) ? context.$fields as { name?: string }[] : [];
  const contextUpdate = properties.includes(`.${property}`) && fields.some(field => field.name === `.${property}`) ? undefined
    : JSON.stringify({ ...context, $properties: [...new Set([...properties, `.${property}`])], $fields: fields.some(field => field.name === `.${property}`) ? fields : [...fields, { name: `.${property}` }] });
  return { update: { pxViewMetadata: JSON.stringify(meta), pyContent: patch, ...(contextUpdate ? { pxContextMetadata: contextUpdate } : {}) }, action: 'added', problem: '' };
}

// ── Sections: the design's Pega groups around the step's own fields (src/form-sections.ts "Group into sections") ──

/** The property (top level, no dot) a top-level item of a view's Fields region stands for: a field's property, an
 *  embedded form's page (context ".IncidentDetails"), a data reference's page or list (".Documentation"); '' for
 *  anything else (a group, a plain view reference). */
export function regionItemProperty(node: ViewNode): string {
  const config = (node.config ?? {}) as Record<string, unknown>;
  if (node.type === 'reference' && typeof config.context === 'string') return config.context.replace(/^\./, '').split('.')[0];
  if (typeof config.pagelistValue === 'string' && config.pagelistValue.startsWith('@P .')) return config.pagelistValue.slice(4).split('.')[0];
  if (node.type === 'Group' || node.type === 'reference') return '';
  const value = typeof config.value === 'string' ? config.value : '';
  return value.startsWith('@P .') ? value.slice(4).split('.')[0] : '';
}

/**
 * Pega's own view with the design's sections as Pega's Groups: every top-level item of the view's "Fields" region whose
 * property (or embedded page) belongs to one of the design's Pega groups moves into that group, in Pega's order; the
 * group takes the place of its first item. An embedded form inside a group hides its own heading (the group's heading
 * names it). Shape proven live on 26.1.1, 2026-12-11 (a Group around the
 * embedded Incident details form, Report Motor Incident). The region's content list is rebuilt whole from the view's own
 * entries (sent with listUpdateMode replace), so it is done only when the view's metadata and content list agree;
 * otherwise `problem` says why and nothing changes. Null update when no section matches anything in the view.
 */
export function sectionGroupsUpdate(viewText: string, design: Design, className: string): { update: { pxViewMetadata: string; pyContent: Record<string, unknown>[]; pxDependencies?: string } | null; grouped: string[]; problem: string } {
  const sections = flatten(design.root).filter(node => node.options?.pegaGroup === true && node.id !== design.root.id);
  if (!sections.length) return { update: null, grouped: [], problem: '' };
  const owner = new Map<string, StudioNode>();
  for (const section of sections) {
    for (const member of flatten(section)) {
      const property = propertyName(member).replace(/^\./, '').split('.')[0];
      if (member !== section && property && !owner.has(property)) owner.set(property, section);
    }
  }
  const { fields, contentRegions } = parseRuleText(viewText);
  const meta = parse<ViewNode>(fields.pxViewMetadata, { type: 'View', children: [] });
  const regions = (meta.children ?? []).filter(child => child.type === 'Region');
  const index = regions.findIndex(region => region.name === 'Fields');
  if (index < 0) return { update: null, grouped: [], problem: 'the view has no "Fields" region (not one of Pega\'s form templates)' };
  if (contentRegions.join('|') !== regions.map(region => region.name ?? '').join('|')) return { update: null, grouped: [], problem: "the view's content list does not match its regions" };
  const placedChildren = regions[index].children ?? [];
  const placedList = viewContentLists(viewText)[index] ?? [];
  if (placedList.length !== placedChildren.length) return { update: null, grouped: [], problem: "the view's content list does not match its fields" };
  // A group named like one of the design's sections (placed by an earlier run) is taken apart first, so a second run
  // regroups instead of nesting; its embedded forms get their own heading back until they are regrouped. Any other
  // group (someone's own in App Studio) stays exactly as it is, with what it holds.
  const headingMatches = (heading: string) => sections.some(section => groupHeadingMatches(heading, section));
  const children: ViewNode[] = [];
  const list: Record<string, unknown>[] = [];
  placedChildren.forEach((child, at) => {
    const heading = String(child.config?.heading ?? '').replace(/^@L\s*/, '');
    const inner = placedList[at].pyContent;
    if (child.type !== 'Group' || !headingMatches(heading) || !Array.isArray(inner) || inner.length !== (child.children ?? []).length) { children.push(child); list.push(placedList[at]); return; }
    (child.children ?? []).forEach((item, position) => {
      const entry = inner[position] as Record<string, unknown>;
      const inherited = Array.isArray(item.config?.inheritedProps) ? item.config!.inheritedProps as { prop: string; value: unknown }[] : null;
      children.push(item.type === 'reference' && inherited ? { ...item, config: { ...item.config, inheritedProps: inherited.map(prop => prop.prop === 'showLabel' ? { ...prop, value: true } : prop) } } : item);
      list.push(item.type === 'reference' && 'pyShowHeading' in entry ? { ...entry, pyShowHeading: 'true' } : entry);
    });
  });
  const nextMeta: ViewNode[] = [];
  const nextContent: Record<string, unknown>[] = [];
  const placed = new Map<StudioNode, { meta: ViewNode; content: Record<string, unknown> }>();
  const grouped: string[] = [];
  children.forEach((child, at) => {
    const section = owner.get(regionItemProperty(child));
    let itemMeta = child;
    let itemContent = list[at];
    if (!section) { nextMeta.push(itemMeta); nextContent.push(itemContent); return; }
    if (child.type === 'reference' && child.config?.context) {
      const inherited = Array.isArray(child.config.inheritedProps) ? child.config.inheritedProps as { prop: string; value: unknown }[] : [];
      itemMeta = { ...child, config: { ...child.config, inheritedProps: inherited.map(prop => prop.prop === 'showLabel' ? { ...prop, value: false } : prop) } };
      itemContent = { ...itemContent, pyShowHeading: 'false' };
    }
    let group = placed.get(section);
    if (!group) {
      const entry = groupEntry(section, [], className);
      // Pega rebuilds a Group's metadata without "type" on save (read back live, 26.1.1, 2026-12-11): sent the same way.
      const { type: _type, ...groupConfig } = (entry.meta.config ?? {}) as Record<string, unknown>;
      group = { meta: { ...entry.meta, config: groupConfig, children: [] }, content: { ...(entry.content as unknown as Record<string, unknown>), pyContent: [] } };
      placed.set(section, group);
      nextMeta.push(group.meta);
      nextContent.push(group.content);
      grouped.push(pegaGroupHeading(section));
    }
    group.meta.children!.push(itemMeta);
    (group.content.pyContent as Record<string, unknown>[]).push(itemContent);
  });
  if (!grouped.length) return { update: null, grouped: [], problem: '' };
  const updated: ViewNode = { ...meta, children: (meta.children ?? []).map(child => child === regions[index] ? { ...child, children: nextMeta } : child) };
  const deps = parse<{ components?: string[] }>(fields.pxDependencies, {});
  const components = Array.isArray(deps.components) ? deps.components : [];
  const regionContent = decodeToon(viewText).pyContent as ToonObject[] | undefined;
  return {
    update: {
      pxViewMetadata: JSON.stringify(updated),
      pyContent: regions.map((_, at) => {
        const region = withoutStamps((regionContent?.[at] ?? {}) as ToonObject) as unknown as Record<string, unknown>;
        return at === index ? { ...region, pyContent: nextContent } : region;
      }),
      ...(components.length && !components.includes('Group') ? { pxDependencies: JSON.stringify({ ...deps, components: [...components, 'Group'] }) } : {}),
    },
    grouped,
    problem: '',
  };
}

// ── Screens: Pega's multi-step form (form-sections.ts "Split into steps") ──

/** A screen of the step after the first: its rule name (also its flow action's), title and Pega Groups. */
export interface ScreenPlan { name: string; title: string; meta: ViewNode[]; content: Record<string, unknown>[]; views: Record<string, unknown>[] }

/** A rule name from a title ("Driver and vehicle" → "DriverAndVehicle"). */
export const screenRuleName = (title: string) => {
  // A Pega rule name: starts with a letter, at most 64 characters (review 2026-12-11).
  const name = title.replace(/[^A-Za-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '');
  return (name || 'MoreDetails').slice(0, 64);
};

/**
 * The step's view (already holding the design's sections as Pega Groups, sectionGroupsUpdate) split into Pega's
 * multi-step form: each screen after the first gets the Groups of its sections, and the first view keeps the rest. Only a
 * Group holding Pega's embedded forms moves (their field wiring lives in the embedded page's own view); a section with
 * other content stays on the first screen and is listed in `kept`. Shapes as written and read back live on 26.1.1,
 * 2026-12-11 (Report Motor Incident + DriverAndVehicle).
 */
export function screenSplitPlan(viewText: string, design: Design, className = ''): { screens: ScreenPlan[]; first: { pxViewMetadata: string; pyContent: Record<string, unknown>[]; pxContextMetadata: string } | null; kept: string[]; problem: string } {
  const titles = screensOf(design);
  if (titles.length < 2) return { screens: [], first: null, kept: [], problem: '' };
  const { fields, contentRegions } = parseRuleText(viewText);
  let meta = parse<ViewNode>(fields.pxViewMetadata, { type: 'View', children: [] });
  const context = parse<Record<string, unknown>>(fields.pxContextMetadata, {});
  let regionContent = (decodeToon(viewText).pyContent as ToonObject[] | undefined)?.map(region => withoutStamps(region) as unknown as Record<string, unknown>);
  // The view as it will be once the sections are Pega groups (a preview writes nothing, so the groups may not be there
  // yet): sectionGroupsUpdate's own result, when it has one.
  const grouped = className ? sectionGroupsUpdate(viewText, design, className).update : null;
  if (grouped) { meta = parse<ViewNode>(grouped.pxViewMetadata, meta); regionContent = grouped.pyContent; }
  const regions = (meta.children ?? []).filter(child => child.type === 'Region');
  const index = regions.findIndex(region => region.name === 'Fields');
  if (index < 0) return { screens: [], first: null, kept: [], problem: 'the view has no "Fields" region' };
  if (contentRegions.join('|') !== regions.map(region => region.name ?? '').join('|')) return { screens: [], first: null, kept: [], problem: "the view's content list does not match its regions" };
  const children = regions[index].children ?? [];
  const list = ((regionContent?.[index]?.pyContent ?? []) as Record<string, unknown>[]);
  if (list.length !== children.length) return { screens: [], first: null, kept: [], problem: "the view's content list does not match its fields" };
  const heading = (node: ViewNode) => String(node.config?.heading ?? '').replace(/^@L\s*/, '');
  const movable = (node: ViewNode) => node.type === 'Group' && (node.children ?? []).length > 0 && (node.children ?? []).every(child => child.type === 'reference' && typeof child.config?.context === 'string');
  const allViews = Array.isArray(context.$views) ? context.$views as Record<string, unknown>[] : [];
  const screens: ScreenPlan[] = [];
  const kept: string[] = [];
  const moved = new Set<number>();
  titles.slice(1).forEach(screen => {
    const matches = (value: string) => screen.sections.some(section => groupHeadingMatches(value, section));
    const plan: ScreenPlan = { name: screenRuleName(screen.title), title: screen.title, meta: [], content: [], views: [] };
    children.forEach((child, at) => {
      if (moved.has(at) || child.type !== 'Group' || !matches(heading(child))) return;
      if (!movable(child)) { kept.push(heading(child)); return; }
      moved.add(at);
      plan.meta.push(child);
      plan.content.push(list[at]);
      const contexts = new Set((child.children ?? []).map(item => String(item.config?.context)));
      plan.views.push(...allViews.filter(view => contexts.has(String(view.context))));
    });
    if (plan.meta.length) screens.push(plan);
  });
  if (!screens.length) return { screens: [], first: null, kept, problem: kept.length ? '' : "none of the screens' sections is a Pega group on this view yet (run the sections first)" };
  const movedContexts = new Set(screens.flatMap(screen => screen.views.map(view => String(view.context))));
  const firstMeta: ViewNode = { ...meta, children: (meta.children ?? []).map(child => child === regions[index] ? { ...child, children: children.filter((_, at) => !moved.has(at)) } : child) };
  return {
    screens,
    kept,
    problem: '',
    first: {
      pxViewMetadata: JSON.stringify(firstMeta),
      pxContextMetadata: JSON.stringify({ ...context, $views: allViews.filter(view => !movedContexts.has(String(view.context))) }),
      pyContent: regions.map((_, at) => {
        const region = regionContent?.[at] ?? {};
        return at === index ? { ...region, pyContent: list.filter((_, position) => !moved.has(position)) } : region;
      }),
    },
  };
}

/** A screen's own view (Pega's Default form, two columns, its Groups). Shape as Pega keeps it (read back live on 26.1.1,
 *  2026-12-11, view Driver): Pega rebuilds the root config from the content, keeping NumCols only with pyColumnCount and
 *  dropping localeReference, so neither is sent differently from what it stores. */
export function screenViewContent(screen: ScreenPlan, className: string): Record<string, unknown> {
  return {
    pxObjClass: 'Rule-UI-View', pyRuleName: screen.name, pyLabel: screen.title, pyClassName: className, pyTemplateName: 'DefaultForm', pyColumnCount: '2',
    pyContent: [{ pxObjClass: 'Pega-UI-Content-Region', pyName: 'Fields', pyPromptClass: className, pyComponentName: 'Region', pyDisplayLabel: 'Region', pyContent: screen.content }],
    pxViewMetadata: JSON.stringify({ children: [{ children: screen.meta, name: 'Fields', type: 'Region' }], config: { NumCols: '2', ruleClass: className, template: 'DefaultForm' }, name: screen.name, type: 'View' }),
    pxContextMetadata: JSON.stringify({ $properties: [], $views: screen.views, $associated: [], $insights: [], $genAICoaches: [], $AIAgents: [], $attachments: [], $widgets: [], $addresses: [], $users: [], $classesmetadata: [], $pagelists: [], $whens: [], $paragraphs: [] }),
    pxDependencies: JSON.stringify({ components: ['Group', 'Region', 'DefaultForm'] }),
  };
}

/** A screen's flow action (Pega's connector-action shape for a Constellation step; rules-rule-obj-flowaction). */
export function screenFlowActionContent(screen: ScreenPlan, className: string): Record<string, unknown> {
  return {
    pxObjClass: 'Rule-Obj-FlowAction', pyActionName: screen.name, pyLabel: screen.title, pyClassName: className, pyUsedAs: 'LOCALANDCONNECTOR',
    pyViewReference: screen.name, pySectionReference: '', pyOldStreamType: 'Rule-HTML-Section', pyAutoHTML: 'true', pyIsUsingDesignTemplate: 'true',
    pyAllowRuntimeEdit: 'true', pyAuditActivity: 'Audit', pyClientValidation: 'true', pyNextAssignment: 'true', pyConfirmHarness: 'Confirm',
    pyconfirmchoice: 'ShowHarness', pyContainerType: 'NOHEADER',
  };
}

/**
 * The screen flow with the new screens after the step's own screen: the step's screen-flow assignment (the one that
 * runs `action`) is followed by one screen-flow assignment per screen, then by what followed the step before. Only a
 * ScreenFlow (`pyCategory` ScreenFlow) is changed: in a standard flow each assignment would be a step of its own, not a
 * screen of one form. Screens already in the flow are not added twice.
 */
export function screenFlowUpdate(flowText: string, action: string, screens: Pick<ScreenPlan, 'name' | 'title'>[], workType: string): { updates: Record<string, unknown> | null; added: string[]; problem: string } {
  const flow = decodeToon(flowText) as Record<string, unknown>;
  if (!/^ScreenFlow/.test(String(flow.pyCategory ?? ''))) return { updates: null, added: [], problem: `${String(flow.pyRuleName ?? 'the flow')} is not a screen flow, so its steps are separate assignments, not screens of one form: make the step a multi-step form in App Studio first` };
  const model = (flow.pyModelProcess ?? {}) as Record<string, unknown>;
  const shapes = (model.pyShapes ?? {}) as Record<string, Record<string, unknown>>;
  const connectors = (model.pyConnectors ?? {}) as Record<string, Record<string, unknown>>;
  const isScreen = (shape: Record<string, unknown>) => shape.pxObjClass === 'Data-MO-Activity-Assignment-WorkAction';
  const step = Object.values(shapes).find(shape => isScreen(shape) && shape.pyFlowAction === action);
  if (!step) return { updates: null, added: [], problem: `no screen of ${String(flow.pyRuleName ?? 'the flow')} runs ${action}` };
  const present = new Set(Object.values(shapes).filter(isScreen).map(shape => String(shape.pyFlowAction)));
  const todo = screens.filter(screen => !present.has(screen.name));
  if (!todo.length) return { updates: null, added: [], problem: '' };
  if (todo.length !== screens.length) return { updates: null, added: [], problem: `the flow already has some of these screens (${screens.filter(screen => present.has(screen.name)).map(screen => screen.name).join(', ')}): change the rest in App Studio` };
  const out = Object.values(connectors).find(connector => connector.pyFrom === step.pyMOId && connector.pyExpression === action);
  if (!out) return { updates: null, added: [], problem: `the step's screen has no connector for ${action}` };
  const next = (prefix: string, existing: string[]) => { let n = Math.max(0, ...existing.map(id => Number(id.slice(prefix.length)) || 0)); return () => `${prefix}${++n}`; };
  const shapeId = next('AssignmentSF', Object.keys(shapes).filter(id => id.startsWith('AssignmentSF')));
  const connectorId = next('Transition', Object.keys(connectors).filter(id => id.startsWith('Transition')));
  const newShapes: Record<string, unknown> = {};
  const newConnectors: Record<string, unknown> = {};
  const target = String(out.pyTo);
  let previous = String(out.pyMOId);
  const y = Number(step.pyCoordY) || 0;
  const added: string[] = [];
  todo.forEach((screen, at) => {
    const id = shapeId();
    newShapes[id] = {
      pxObjClass: 'Data-MO-Activity-Assignment-WorkAction', pxSubscript: id, pyActivityTypeSelector: '', pyAuditNote: '', pyAutomationAppliesTo: '', pyBaseClass: String(step.pyBaseClass ?? ''),
      pyCategory: 'ScreenFlow', pyContainerRef: '', pyCoordX: String(step.pyCoordX ?? '0'), pyCoordY: String(y + 1.5 * (at + 1)), pyDisableLinkWhen: '', pyDisplayLink: 'true', pyDisplayRouteTo: 'USER',
      pyFAProcessOnJump: 'false', pyFlowAction: screen.name, pyFromMODefName: 'AssignmentSF', pyHarnessPurpose: '', pyHeight: '', pyImplementation: 'WorkList', pyLane: '', pyMOId: id, pyMOName: screen.title,
      pyShapeDisplayName: '', pySLA: '', pySLAType: 'Never', pyUseCaseApplication: '', pyUseCaseName: '', pyUseCaseWorkType: workType, pyViewPolicy: 'USE_CASE_POLICY', pyWidth: '',
      pyCallParams: { ConfirmationNote: 'pyStepRoutedConfirmation', DoNotPerform: '', HarnessPurpose: 'PerformScreenFlow', Instructions: '', StatusAssign: '', StatusWork: '', ViewPolicy: 'USE_CASE_POLICY' },
      pyContextRefs: [], pyLocalActionsPL: [{ pxObjClass: 'Embed-Pega-AssignAction', pyActionName: '' }], pyModifierRefs: {},
      pyNotifyProp: { pxObjClass: 'Data-MO-Activity-Notify', pyImplementation: '', pyCallParams: {} },
      pyRouterProp: { pxObjClass: 'Data-MO-Activity-Router', pyImplementation: '', pyIsCustomRouter: 'false', pyCallParams: {}, pySkills: [{ pxObjClass: 'Embed-Rule-Obj-Flow-RoutingSkills', pySkillLevel: '1', pySkillName: '', pySkillRequired: 'true' }] },
      pySkipAssignmentParams: [], pyTicketShapes: [],
    };
    // The connector into this screen: the step's own (re-pointed) for the first, a new one from the screen before.
    if (at === 0) newConnectors[previous] = { pyTo: id };
    else newConnectors[previous] = { ...(newConnectors[previous] as Record<string, unknown>), pyTo: id };
    const transition = connectorId();
    newConnectors[transition] = {
      pxObjClass: 'Data-MO-Connector-Transition', pxSubscript: transition, pyAuditNote: '', pyConditionType: 'Action', pyConnectorType: 'Transition', pyContainerRef: '', pyCoordX: '', pyCoordY: '',
      pyDisableLinkWhen: '', pyDisplayLink: 'false', pyExpression: screen.name, pyFAProcessOnJump: 'false', pyFrom: id, pyFromClass: 'Data-MO-Activity-Assignment-WorkAction', pyFromMODefName: 'Transition',
      pyHeight: '', pyLane: '', pyLikelihood: '100', pyMOId: transition, pyMOName: '[Flow Action]', pyShapeDisplayName: '', pyTo: target, pyUseCaseApplication: '', pyUseCaseName: '', pyUseCaseWorkType: '', pyWidth: '',
      pyModifierRefs: {}, pyPropertyAssigns: [{ pxObjClass: 'Embed-ModelParams', pyPropertiesName: '', pyPropertiesValue: '' }],
      pySourceConstraintPoint: { pxObjClass: 'Embed-MO-Coordinates', pyPointX: '1.0', pyPointY: '0.5' },
    };
    previous = transition;
    added.push(screen.name);
  });
  return { updates: { pyModelProcess: { pyShapes: newShapes, pyConnectors: newConnectors } }, added, problem: '' };
}

/** The design's helper texts on fields Set up places as Pega's own: set in App Studio (field → Helper text), as Set up
 *  cannot write them the way Pega keeps them (withFieldRules). '' when there are none. */
export function helperTextNote(design: Design, placed: ReadonlySet<string>): string {
  const items = flatten(design.root).filter(node => node.helper?.trim() && placed.has(propertyName(node).replace(/^\./, '')));
  return items.length ? `helper text to add in App Studio (field → Helper text): ${items.map(node => `.${propertyName(node)} "${node.helper!.trim().slice(0, 60)}"`).join('; ')}` : '';
}
