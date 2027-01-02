// Rules that depend on other fields: show a component only when a condition holds, make a field required or
// read-only when a condition holds, and check what is typed (number range, length, pattern). Conditions name Pega
// properties ("Decision is Rejected"), like Pega's own visibility/required/read-only conditions, and this one evaluator
// runs on the canvas Preview, the Constellation preview, Run in Pega, published FORM templates and the exported apps.
// The same rule does NOT do the same everywhere in these cases (review A1; Checks "rule-targets", designing.md "Where the
// same rule differs"): a When rule only where Pega sent its result; with "Pega fields", required/read-only/checks only
// once Set up writes them into Pega's view, and Pega's field does not re-check its condition while typing; a condition
// on a property no field fills never changes in Preview and the exported apps.
//
// This file has no imports and no studio types: exporters embed it as a string (src/runtime/studio-rules-source.ts)
// and scripts/sync-runtime.mjs copies it to the runner, so every target evaluates rules with this one implementation.

export const RULE_OPS = ['is', 'isNot', 'empty', 'filled', 'gt', 'lt', 'gte', 'lte', 'contains', 'checked', 'unchecked'] as const;
export type RuleOp = typeof RULE_OPS[number];
export interface RuleClause { property: string; op: RuleOp; value?: string }
/** A group of clauses with its own All/Any, inside a condition: (A or B) and C. One level deep, like Pega's condition builder. */
export interface RuleGroup { match: 'all' | 'any'; when: RuleClause[] }
export type RuleItem = RuleClause | RuleGroup;
export interface RuleCondition { match: 'all' | 'any'; when: RuleItem[] }
export const isGroup = (item: RuleItem): item is RuleGroup => Array.isArray((item as RuleGroup).when);
/** Every clause of a condition, groups included. */
export const conditionClauses = (condition: RuleCondition | undefined): RuleClause[] => (condition?.when ?? []).flatMap(item => isGroup(item) ? item.when : [item]);
export interface FieldCheck { min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string; message?: string }
export interface FieldRules {
  /** Show the component only while this holds (any component, also containers). */
  visible?: RuleCondition;
  /** Fields: required while this holds (on top of the field's own Required). */
  required?: RuleCondition;
  /** Fields: read-only while this holds. */
  readOnly?: RuleCondition;
  /** Fields: checks on the value. */
  check?: FieldCheck;
  /** Fields: warn only (Pega '25+ "Show field input warning"): `warnMessage` shows under the field while this holds;
   *  it never blocks Submit (live 26.1.1, 2026-12-07: Approve went through with Pega's warning showing). */
  warn?: RuleCondition;
  /** The warning's text (Pega's "Warning message"). */
  warnMessage?: string;
  /** Pega's own conditions: a When rule ("@W Name", chosen in the Rules editor or read from a Pega view) or a condition
   *  the studio cannot show as rules (functions, NOT_CONTAINS, STARTS_WITH, "!"…, read from a Pega view and kept exactly
   *  as written). Pega evaluates them. A When rule takes the place of the studio's own condition for its aspect; its
   *  result is used where Pega sent it (ruleState's `when`: the step's summary_of_when_conditions__, live 26.1);
   *  otherwise, and in the studio's previews, it is not applied (shown, editable, not required). */
  pega?: Partial<Record<'visible' | 'required' | 'readOnly' | 'warn', string>>;
}
/** The When rule a raw Pega condition names ("@W IsAdvanced" → "IsAdvanced"), else ''. */
export const whenRuleName = (written: string | undefined): string => /^@W\s+([A-Za-z_][\w-]*)\s*$/.exec(written ?? '')?.[1] ?? '';
/** A When rule's result as Pega sent it with the step (true / false), or undefined when Pega did not send it: then the
 *  condition is not applied here (Pega's client answers false for a When rule it has no result for, which would wrongly
 *  hide a field — so only sent results count). */
export type WhenResult = (name: string) => boolean | undefined;
export interface RuleState { visible: boolean; required: boolean; readOnly: boolean }

export const RULE_OP_LABELS: Record<RuleOp, string> = {
  is: 'is', isNot: 'is not', empty: 'is empty', filled: 'is filled in', gt: 'is more than', lt: 'is less than', gte: 'is at least', lte: 'is at most', contains: 'contains', checked: 'is checked', unchecked: 'is not checked',
};
/** Operators that compare with a value. */
export const opNeedsValue = (op: RuleOp) => op === 'is' || op === 'isNot' || op === 'gt' || op === 'lt' || op === 'gte' || op === 'lte' || op === 'contains';

const PROPERTY = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,3}$/;
const MAX_CLAUSES = 8;
/** Each run of control characters becomes one space (a loop: Pega's publish lint refuses control characters in a regex). */
function withoutControls(value: string): string {
  let out = '';
  let inRun = false;
  for (const char of value) {
    const code = char.charCodeAt(0);
    const control = code < 32 || code === 127;
    if (!control) out += char;
    else if (!inRun) out += ' ';
    inRun = control;
  }
  return out;
}
const text = (value: unknown, max: number) => (typeof value === 'string' ? withoutControls(value).slice(0, max) : '');
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** A property name as written in the studio: ".Decision" or "Decision" → "Decision". */
export const ruleProperty = (value: string) => value.trim().replace(/^\./, '');

/** True when a pattern is a usable regular expression (no flags, at most 200 characters). */
export function validPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 200) return false;
  try { new RegExp(pattern); return true; } catch { return false; }
}

function parseClause(item: unknown): RuleClause[] {
  if (!item || typeof item !== 'object') return [];
  const clause = item as Record<string, unknown>;
  const property = ruleProperty(text(clause.property, 120));
  const op = (RULE_OPS as readonly string[]).includes(clause.op as string) ? clause.op as RuleOp : undefined;
  // An empty property is a clause still being written in the inspector: kept, and ignored when evaluating.
  if ((property && !PROPERTY.test(property)) || !op) return [];
  return [{ property, op, ...(opNeedsValue(op) ? { value: text(clause.value, 200) } : {}) }];
}

function parseCondition(value: unknown): RuleCondition | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const when = (Array.isArray(raw.when) ? raw.when : []).slice(0, MAX_CLAUSES).flatMap((item: unknown): RuleItem[] => {
    if (item && typeof item === 'object' && Array.isArray((item as { when?: unknown }).when)) {
      const group = item as { match?: unknown; when: unknown[] };
      const clauses = group.when.slice(0, MAX_CLAUSES).flatMap(parseClause);
      return clauses.length ? [{ match: group.match === 'any' ? 'any' : 'all', when: clauses }] : [];
    }
    return parseClause(item);
  });
  return when.length ? { match: raw.match === 'any' ? 'any' : 'all', when } : undefined;
}

/** Valid rules from anything (stored designs, AI output, imports); undefined when nothing is set. */
export function parseRules(value: unknown): FieldRules | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const rules: FieldRules = {};
  for (const key of ['visible', 'required', 'readOnly', 'warn'] as const) { const condition = parseCondition(raw[key]); if (condition) rules[key] = condition; }
  const warnMessage = text(raw.warnMessage, 200).trim();
  if (warnMessage) rules.warnMessage = warnMessage;
  if (raw.check && typeof raw.check === 'object') {
    const source = raw.check as Record<string, unknown>;
    const check: FieldCheck = {};
    for (const key of ['min', 'max'] as const) { const limit = number(source[key]); if (limit !== undefined) check[key] = limit; }
    for (const key of ['minLength', 'maxLength'] as const) { const length = number(source[key]); if (length !== undefined && Number.isInteger(length) && length >= 0 && length <= 100000) check[key] = length; }
    const pattern = text(source.pattern, 200);
    if (pattern && validPattern(pattern)) check.pattern = pattern;
    const message = text(source.message, 200).trim();
    if (message) check.message = message;
    if (Object.keys(check).length) rules.check = check;
  }
  if (raw.pega && typeof raw.pega === 'object') {
    const source = raw.pega as Record<string, unknown>;
    const pega: NonNullable<FieldRules['pega']> = {};
    for (const key of ['visible', 'required', 'readOnly', 'warn'] as const) { const written = text(source[key], 1000).trim(); if (/^@[EW]\s/.test(written)) pega[key] = written; }
    if (Object.keys(pega).length) rules.pega = pega;
  }
  return Object.keys(rules).length ? rules : undefined;
}

const isEmpty = (value: unknown) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
function asText(value: unknown): string {
  if (isEmpty(value)) return '';
  return Array.isArray(value) ? value.map(String).join(', ') : String(value);
}
// Exact, like Pega's own == (strict, case-sensitive): the same condition must mean the same on Pega's own fields.
const same = (a: unknown, b: string) => asText(a) === b;
// Numbers in Pega's stored format only (what the DX API sends and Pega's Decimal/Integer fields hold: digits, an
// optional sign, a dot for decimals). Grouping or a decimal comma is not guessed: "1,5" means 1.5 in one locale and
// 15 in another, so a value like that is not a number here (comparisons with it do not hold; a range check reports it).
const PEGA_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const asNumber = (value: unknown) => { if (typeof value === 'number') return Number.isFinite(value) ? value : undefined; const written = String(value ?? '').trim(); return PEGA_NUMBER.test(written) ? Number(written) : undefined; };
const truthy = (value: unknown) => value === true || value === 'true' || value === 1 || value === '1';

/** Does one clause hold for the values (read by property name)? */
export function clauseHolds(clause: RuleClause, get: (property: string) => unknown): boolean {
  if (!clause.property) return true;
  const value = get(clause.property);
  const target = clause.value ?? '';
  switch (clause.op) {
    case 'is': return Array.isArray(value) ? value.some(item => same(item, target)) : same(value, target);
    case 'isNot': return Array.isArray(value) ? !value.some(item => same(item, target)) : !same(value, target);
    case 'empty': return isEmpty(value);
    case 'filled': return !isEmpty(value);
    case 'checked': return truthy(value);
    case 'unchecked': return !truthy(value);
    case 'contains': return asText(value).includes(target); // case-sensitive, like Pega's CONTAINS
    case 'gt': case 'lt': case 'gte': case 'lte': {
      const compare = (left: number | string, right: number | string) => {
        if (clause.op === 'gt') return left > right;
        if (clause.op === 'lt') return left < right;
        if (clause.op === 'gte') return left >= right;
        return left <= right;
      };
      const a = asNumber(value), b = asNumber(target);
      if (a !== undefined && b !== undefined) return compare(a, b);
      // Dates (ISO) compare as text.
      const left = asText(value), right = target.trim();
      return !!left && !!right && /^\d{4}-\d{2}-\d{2}/.test(left) && /^\d{4}-\d{2}-\d{2}/.test(right) && compare(left, right);
    }
  }
}

/** Clauses still being written (no property) are ignored; a group or condition with nothing left holds. */
const active = (when: RuleItem[]) => when.filter(item => isGroup(item) ? item.when.some(clause => clause.property) : !!item.property);
function itemHolds(item: RuleItem, get: (property: string) => unknown): boolean {
  if (!isGroup(item)) return clauseHolds(item, get);
  const clauses = item.when.filter(clause => clause.property);
  if (!clauses.length) return true;
  return item.match === 'any' ? clauses.some(clause => clauseHolds(clause, get)) : clauses.every(clause => clauseHolds(clause, get));
}

export function conditionHolds(condition: RuleCondition | undefined, get: (property: string) => unknown): boolean {
  const items = condition ? active(condition.when) : [];
  if (!condition || !items.length) return true;
  return condition.match === 'any' ? items.some(item => itemHolds(item, get)) : items.every(item => itemHolds(item, get));
}

/** What a component's rules say right now. Without a condition: visible, the field's own Required, editable. */
export function ruleState(rules: FieldRules | undefined, required: boolean, get: (property: string) => unknown, when?: WhenResult): RuleState {
  // A When rule takes the place of the studio's own condition for that aspect (Pega's field holds one condition each,
  // and Set up writes the When rule there): its result is used where Pega sent it, else the aspect is not applied.
  const named = (key: 'visible' | 'required' | 'readOnly') => whenRuleName(rules?.pega?.[key]);
  const pegaWhen = (key: 'visible' | 'required' | 'readOnly'): boolean | undefined => (named(key) && when ? when(named(key)) : undefined);
  const own = (key: 'visible' | 'required' | 'readOnly', fallback: boolean): boolean => {
    if (named(key)) return pegaWhen(key) ?? fallback;
    const condition = rules?.[key];
    return condition ? conditionHolds(condition, get) : fallback;
  };
  return { visible: own('visible', true), required: required || own('required', false), readOnly: own('readOnly', false) };
}
const keepWords: Translate = words => words;
/** The warning a field shows now ('' for none): its "warn when" holds (a When rule only where Pega sent its result, as
 *  ruleState) and it has a message. Callers show it only while the field is shown and editable (Pega shows its own
 *  field's warning only when not read-only: React SDK 26.1 field components). It is never a problem: Submit goes on. */
export function fieldWarning(rules: FieldRules | undefined, get: (property: string) => unknown, when?: WhenResult, translate: Translate = keepWords): string {
  const message = rules?.warnMessage?.trim() ?? '';
  if (!message) return '';
  const named = whenRuleName(rules?.pega?.warn);
  if (named) return when?.(named) === true ? translate(message) : '';
  // A condition still being written (no property yet) never shows the warning (unlike "shown when", which then holds).
  const condition = rules?.warn;
  if (!condition || !active(condition.when).length) return '';
  return conditionHolds(condition, get) ? translate(message) : '';
}
/** Pega's When rule results sent with a step (DX: uiResources.context_data.caseInfo.content.summary_of_when_conditions__;
 *  the client store keeps the same object under data[context].context_data), as a WhenResult. */
export function sentWhens(summary: unknown): WhenResult {
  const results = summary && typeof summary === 'object' ? summary as Record<string, unknown> : {};
  return name => Object.prototype.hasOwnProperty.call(results, name) ? results[name] === true || results[name] === 'true' : undefined;
}

/** Turns a message into the user's language: a published template passes Pega's localization (getLocalizedText);
 * everywhere else the English text is kept. */
export type Translate = (words: string) => string;
/** Fills {1}, {2}… after translating (1-based, like the tokens of Pega's LocalizationService). */
const fillTokens = (words: string, args: Array<string | number>) => words.replace(/\{(\d+)\}/g, (token: string, position: string) => {
  const arg = args[Number(position) - 1];
  return arg === undefined ? token : String(arg);
});

/** The problem with a value ('' when it is fine). Empty values only fail when required. Messages go through
 * `translate` (Pega's localization in a published template); the words are the same English ones without it. */
export function valueProblem(value: unknown, check: FieldCheck | undefined, required: boolean, label: string, translate: Translate = keepWords): string {
  const say = (words: string, ...args: Array<string | number>) => fillTokens(translate(words), args);
  const name = label.trim() || translate('This field');
  if (isEmpty(value) || value === false && required) return required ? say('{1} is required.', name) : '';
  if (!check) return '';
  const fail = (words: string, ...args: Array<string | number>) => (check.message ? translate(check.message) : say(words, ...args));
  const textValue = asText(value);
  if (check.min !== undefined || check.max !== undefined) {
    const n = asNumber(value);
    if (n === undefined) return fail('{1} must be a number.', name);
    if (check.min !== undefined && n < check.min) return fail('{1} must be at least {2}.', name, check.min);
    if (check.max !== undefined && n > check.max) return fail('{1} must be at most {2}.', name, check.max);
  }
  if (check.minLength !== undefined && textValue.length < check.minLength) return fail('{1} needs at least {2} characters.', name, check.minLength);
  if (check.maxLength !== undefined && textValue.length > check.maxLength) return fail('{1} can have at most {2} characters.', name, check.maxLength);
  if (check.pattern && validPattern(check.pattern) && !new RegExp(`^(?:${check.pattern})$`).test(textValue)) return fail('{1} is not in the expected format.', name);
  return '';
}

/** Problems of every visible field: { property: message }. Fields are { property, label, required, rules }. */
export function formProblems(fields: { property: string; label: string; required: boolean; rules?: FieldRules; visible?: boolean }[], get: (property: string) => unknown, when?: WhenResult): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const field of fields) {
    if (field.visible === false) continue;
    const state = ruleState(field.rules, field.required, get, when);
    if (!state.visible || state.readOnly) continue;
    const problem = valueProblem(get(field.property), field.rules?.check, state.required, field.label);
    if (problem) problems[field.property] = problem;
  }
  return problems;
}

/** "Decision is Rejected and Amount is more than 1000"; groups in brackets: "(A or B) and C". */
export function describeCondition(condition: RuleCondition | undefined): string {
  if (!condition) return '';
  const one = (clause: RuleClause) => `${clause.property} ${RULE_OP_LABELS[clause.op]}${opNeedsValue(clause.op) ? ` ${clause.value ?? ''}` : ''}`;
  const items = active(condition.when);
  return items.map(item => {
    if (!isGroup(item)) return one(item);
    const clauses = item.when.filter(clause => clause.property);
    const joined = clauses.map(one).join(item.match === 'any' ? ' or ' : ' and ');
    return clauses.length > 1 && items.length > 1 ? `(${joined})` : joined;
  }).join(condition.match === 'any' ? ' or ' : ' and ');
}

/** Every property the rules read (to check they exist on the screen or in the case). */
export const ruleProperties = (rules: FieldRules | undefined) => [...new Set((['visible', 'required', 'readOnly', 'warn'] as const).flatMap(key => conditionClauses(rules?.[key]).map(clause => clause.property).filter(Boolean)))];

// ---- Pega expressions -----------------------------------------------------------------------------------------
// Pega view metadata writes conditions as "@E .Decision == 'Rejected' && .Amount > 1000" (when rules as "@W Name",
// which only Pega can evaluate). Simple comparisons joined by one kind of && / || become studio conditions.
const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export function toPegaExpression(condition: RuleCondition): string {
  const one = (clause: RuleClause) => {
    const property = `.${clause.property}`, value = clause.value ?? '';
    const literal = /^-?\d+(\.\d+)?$/.test(value.trim()) ? value.trim() : quote(value);
    switch (clause.op) {
      // A number may be held as a number (saved) or as text (being typed; empty is ''): both forms, as Pega's == is
      // strict (live probe 2026-11-27, RC-12018; Pega's Integer field holds the typed text).
      case 'is': return literal === value.trim() && /^-?\d/.test(literal) ? `(${property} == ${literal} || ${property} == ${quote(literal)})` : `${property} == ${literal}`;
      case 'isNot': return literal === value.trim() && /^-?\d/.test(literal) ? `(${property} != ${literal} && ${property} != ${quote(literal)})` : `${property} != ${literal}`;
      case 'empty': return `${property} == ''`;
      case 'filled': return `${property} != ''`;
      case 'gt': return `${property} > ${literal}`;
      case 'lt': return `${property} < ${literal}`;
      case 'gte': return `${property} >= ${literal}`;
      case 'lte': return `${property} <= ${literal}`;
      // Pega's @E grammar has CONTAINS as an operator (no function calls): an expression it cannot parse counts as TRUE.
      case 'contains': return `${property} CONTAINS ${quote(value)}`;
      case 'checked': return `${property} == true`;
      case 'unchecked': return `${property} != true`;
    }
  };
  const items = active(condition.when);
  return `@E ${items.map(item => {
    if (!isGroup(item)) return one(item);
    const clauses = item.when.filter(clause => clause.property);
    const joined = clauses.map(one).join(item.match === 'any' ? ' || ' : ' && ');
    return clauses.length > 1 && items.length > 1 ? `(${joined})` : joined;
  }).join(condition.match === 'any' ? ' || ' : ' && ')}`;
}

/** Splits at an operator outside brackets and quotes; undefined when brackets or quotes do not close. */
function splitTop(body: string, operator: '&&' | '||'): string[] | undefined {
  const parts: string[] = [];
  let depth = 0, open: string | null = null, start = 0;
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (open) { if (char === '\\') i += 1; else if (char === open) open = null; continue; }
    if (char === '"' || char === "'") open = char;
    else if (char === '(') depth += 1;
    else if (char === ')') { depth -= 1; if (depth < 0) return undefined; }
    else if (depth === 0 && body.startsWith(operator, i)) { parts.push(body.slice(start, i).trim()); start = i + 2; i += 1; }
  }
  if (depth !== 0 || open) return undefined;
  parts.push(body.slice(start).trim());
  return parts;
}
/** Removes one pair of brackets around the whole text. */
function unwrap(part: string): string {
  if (!part.startsWith('(') || !part.endsWith(')')) return part;
  const inner = part.slice(1, -1);
  return splitTop(inner, '&&') ? inner.trim() : part;
}
const COMPARISONS: Record<string, RuleOp> = { '==': 'is', '!=': 'isNot', '>': 'gt', '<': 'lt', '>=': 'gte', '<=': 'lte', CONTAINS: 'contains' };
/** One comparison of a Pega expression (".Amount > 1000", ".Decision == 'Rejected'", ".Agreed == true"). */
function pegaClause(part: string): RuleClause | undefined {
  const match = /^\.([A-Za-z_][A-Za-z0-9_.]*)\s*(==|!=|>=|<=|>|<|\bCONTAINS\b)\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|(-?\d+(?:\.\d+)?)|(true|false))$/.exec(part);
  if (!match) return undefined;
  const [, property, operator, single, double, num, bool] = match;
  const value = (single ?? double)?.replace(/\\(.)/g, '$1') ?? num ?? bool ?? '';
  const equality = operator === '==' || operator === '!=';
  if (bool) {
    if (!equality) return undefined;
    return { property, op: (bool === 'true') === (operator === '==') ? 'checked' : 'unchecked' };
  }
  if (value === '' && equality) return { property, op: operator === '==' ? 'empty' : 'filled' };
  return { property, op: COMPARISONS[operator], value };
}
/** One part of the top level: a comparison, or a bracket joined with the other operator (a group). */
function pegaItem(raw: string, match: 'all' | 'any'): RuleItem | undefined {
  const part = unwrap(raw);
  const inner = splitTop(part, match === 'any' ? '&&' : '||');
  if (!inner) return undefined;
  if (inner.length === 1) return pegaClause(part);
  if ((splitTop(part, match === 'any' ? '||' : '&&') ?? []).length > 1) return undefined;
  const clauses = inner.map(item => pegaClause(unwrap(item)));
  if (clauses.some(item => !item) || clauses.length > MAX_CLAUSES) return undefined;
  return { match: match === 'any' ? 'all' : 'any', when: clauses as RuleClause[] };
}

/** " AND " / " OR " (any case Pega accepts: AND, and, OR, or) outside quotes as && / ||; '' when quotes do not close. */
function wordsToSymbols(body: string): string {
  let out = '', open: string | null = null;
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (open) { out += char; if (char === '\\') { out += body[i + 1] ?? ''; i += 1; } else if (char === open) open = null; continue; }
    if (char === '"' || char === "'") { open = char; out += char; continue; }
    const word = /^\s(AND|and|OR|or)\s/.exec(body.slice(i));
    if (word) { out += word[1].toLowerCase() === 'and' ? ' && ' : ' || '; i += word[0].length - 1; continue; }
    out += char;
  }
  return open ? '' : out;
}
/** A studio condition from a Pega expression, or undefined when Pega must decide (when rules, functions, mixed && / ||). */
export function fromPegaExpression(expression: unknown): RuleCondition | undefined {
  if (typeof expression !== 'string') return undefined;
  let body = expression.trim().replace(/^@E\s+/, '');
  if (!body || body.startsWith('@') || body.length > 1000) return undefined;
  // Pega's grammar also joins with the words AND / and / OR / or (constellation-core operator table): read as && / ||.
  body = wordsToSymbols(body);
  if (!body) return undefined;
  // One level of brackets: "(A || B) && C". The top level joins with one operator, each bracket with the other.
  const top = unwrap(body);
  const ors = splitTop(top, '||'), ands = splitTop(top, '&&');
  if (!ors || !ands) return undefined;
  if (ors.length > 1 && ands.length > 1) return undefined;
  const match: 'all' | 'any' = ors.length > 1 ? 'any' : 'all';
  const parts = match === 'any' ? ors : ands;
  const when: RuleItem[] = [];
  for (const raw of parts) {
    const item = pegaItem(raw, match);
    if (!item) return undefined;
    when.push(item);
  }
  // The two forms of one number comparison ("(.P == 4 || .P == '4')") are one clause again.
  const sameItem = (a: RuleItem, b: RuleItem) => JSON.stringify(a) === JSON.stringify(b);
  const folded = when.map(item => isGroup(item) && item.when.length === 2 && sameItem(item.when[0], item.when[1]) ? item.when[0] : item);
  const single = folded.length === 2 && sameItem(folded[0], folded[1]) ? [folded[0]] : folded;
  return single.length && single.length <= MAX_CLAUSES ? { match: single.length === 1 ? 'all' : match, when: single } : undefined;
}

/** Does a clause read the signed-in person (OperatorID.…, the exported app's D_OperatorID page)? */
export const readsOperator = (clause: RuleClause) => /^OperatorID\./.test(clause.property);
const OPERATOR_ASPECTS = ['visible', 'required', 'readOnly', 'warn'] as const;
/** Does a condition read the signed-in person anywhere (a clause or a group's clause)? */
const conditionReadsOperator = (condition: RuleCondition | undefined) =>
  !!condition?.when?.some(item => isGroup(item) ? item.when.some(readsOperator) : readsOperator(item));
/** Does any rule in a part tree read the signed-in person? */
export function readsOperatorIn(node: { rules?: FieldRules; children?: unknown[] }): boolean {
  return OPERATOR_ASPECTS.some(key => conditionReadsOperator(node.rules?.[key]))
    || ((node.children ?? []) as { rules?: FieldRules; children?: unknown[] }[]).some(readsOperatorIn);
}
/** The rules as Pega gets them (published template, Run in Pega, Set up): a condition that reads the signed-in person
 *  is left out WHOLE, never partly (Pega's step data has no OperatorID page; "manager AND open" cut down to "open" would
 *  mean something else). The part then behaves in Pega as if it had no such rule: shown, not required, not locked.
 *  Check operator-rule-app-only says so; Pega's own way is a When rule. */
export function pegaRulesOf(rules: FieldRules | undefined): FieldRules | undefined {
  if (!rules || !OPERATOR_ASPECTS.some(key => conditionReadsOperator(rules[key]))) return rules;
  const out: FieldRules = { ...rules };
  for (const key of OPERATOR_ASPECTS) if (conditionReadsOperator(out[key])) delete out[key];
  return Object.keys(out).length ? out : undefined;
}
