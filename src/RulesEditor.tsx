// Inspector → Behaviour → Rules: show a component only when other fields say so, make a field required or read-only
// when a condition holds, and check what is typed. Conditions name Pega properties (src/rules.ts).
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { SectionHead } from './SectionHead';
import { HelpTip } from './HelpTip';
import { RULE_OPS, RULE_OP_LABELS, conditionClauses, describeCondition, isGroup, opNeedsValue, parseRules, pegaRulesOf, toPegaExpression, validPattern, whenRuleName } from './rules';
import type { FieldCheck, FieldRules, RuleClause, RuleCondition, RuleItem, RuleOp } from './rules';

/** A field on the screen a rule can read. */
export interface RuleField { property: string; label: string; options: string[]; kind: string }

const WHY_TWO = ' Condition: you build it here from the step\'s fields (for example Difficulty is Advanced); the previews follow it. When rule: one that already exists in your Pega app; Pega decides, so only Pega, Run in Pega and the exported app follow it.';
const KINDS = [['visible', 'Shown when', 'Hidden until it holds; a hidden field is not checked.' + WHY_TWO], ['required', 'Required when', 'Required only while it holds (on top of “Required field”).' + WHY_TWO], ['readOnly', 'Read-only when', 'Shown, but cannot be changed while it holds.' + WHY_TWO]] as const;
/** Warn only (item 5): a message under the field while the condition holds; Submit goes on (Pega '25+ field warning). */
const WARN: readonly ['warn', string, string] = ['warn', 'Warn when', 'Shows the message under the field while it holds. Warn only: Submit still goes through (Required and Check the value block it). Pega \u201925 and newer.' + WHY_TWO];
const booleanKinds = new Set(['checkbox', 'switch']);

/** One "property · operator · value" row. */
function ClauseRow({ clause, fields, onChange, onRemove }: { clause: RuleClause; fields: RuleField[]; onChange: (patch: Partial<RuleClause>) => void; onRemove: () => void }) {
  const field = fields.find(item => item.property === clause.property);
  const ops = (field && booleanKinds.has(field.kind) ? ['checked', 'unchecked'] : RULE_OPS.filter(op => op !== 'checked' && op !== 'unchecked')) as RuleOp[];
  return <div className="rule-clause">
    <input list="rule-properties pega-properties" spellCheck={false} aria-label="Property" placeholder="Property" value={clause.property} onChange={event => {
      const property = event.target.value.trim().replace(/^\./, '');
      const next = fields.find(item => item.property === property);
      onChange({ property, ...(next && booleanKinds.has(next.kind) && !['checked', 'unchecked'].includes(clause.op) ? { op: 'checked', value: undefined } : {}) });
    }} />
    <select aria-label="Condition" value={ops.includes(clause.op) ? clause.op : ops[0]} onChange={event => { const op = event.target.value as RuleOp; onChange({ op, value: opNeedsValue(op) ? clause.value ?? '' : undefined }); }}>
      {ops.map(op => <option key={op} value={op}>{RULE_OP_LABELS[op]}</option>)}
    </select>
    {opNeedsValue(clause.op) && (field?.options.length && (clause.op === 'is' || clause.op === 'isNot')
      ? <select aria-label="Value" value={clause.value ?? ''} onChange={event => onChange({ value: event.target.value })}><option value="">Choose…</option>{field.options.map(option => <option key={option}>{option}</option>)}</select>
      : <input aria-label="Value" placeholder="Value" value={clause.value ?? ''} maxLength={200} onChange={event => onChange({ value: event.target.value })} />)}
    <button className="icon-button" aria-label="Remove this condition" onClick={onRemove}><Trash2 size={13} /></button>
  </div>;
}

function MatchSwitch({ match, onChange, label }: { match: 'all' | 'any'; onChange: (match: 'all' | 'any') => void; label: string }) {
  return <div className="segmented-control rule-match" role="radiogroup" aria-label={label}>
    {(['all', 'any'] as const).map(value => <button key={value} role="radio" aria-checked={match === value} className={match === value ? 'active' : ''} onClick={() => onChange(value)}>{value === 'all' ? 'All of these' : 'Any of these'}</button>)}
  </div>;
}

const EMPTY_CLAUSE: RuleClause = { property: '', op: 'is', value: '' };

/** A condition: clauses and groups joined by All/Any; a group is its own All/Any box, e.g. (A or B) and C. */
function ConditionEditor({ condition, fields, onChange, label }: { condition: RuleCondition; fields: RuleField[]; onChange: (next: RuleCondition | undefined) => void; label: string }) {
  const setItem = (index: number, item: RuleItem | undefined) => {
    const when = item === undefined ? condition.when.filter((_, at) => at !== index) : condition.when.map((current, at) => at === index ? item : current);
    onChange(when.length ? { ...condition, when } : undefined);
  };
  const filled = conditionClauses(condition).every(clause => clause.property);
  return <div className="rule-condition" role="group" aria-label={label}>
    {condition.when.length > 1 && <MatchSwitch match={condition.match} label="Match" onChange={match => onChange({ ...condition, match })} />}
    {condition.when.map((item, index) => isGroup(item)
      ? <div key={index} className="rule-group" role="group" aria-label={`Group ${index + 1}`}>
          <div className="rule-group-head"><span>Group: {item.match === 'all' ? 'all of' : 'any of'}</span><button className="icon-button" aria-label="Remove this group" onClick={() => setItem(index, undefined)}><Trash2 size={13} /></button></div>
          {item.when.length > 1 && <MatchSwitch match={item.match} label="Match in this group" onChange={match => setItem(index, { ...item, match })} />}
          {item.when.map((clause, at) => <ClauseRow key={at} clause={clause} fields={fields}
            onChange={patch => setItem(index, { ...item, when: item.when.map((current, position) => position === at ? { ...current, ...patch } : current) })}
            onRemove={() => { const when = item.when.filter((_, position) => position !== at); setItem(index, when.length ? { ...item, when } : undefined); }} />)}
          {item.when.length < 8 && <button className="button ghost small" onClick={() => setItem(index, { ...item, when: [...item.when, { ...EMPTY_CLAUSE }] })}><Plus size={13} />Condition in this group</button>}
        </div>
      : <ClauseRow key={index} clause={item} fields={fields} onChange={patch => setItem(index, { ...item, ...patch })} onRemove={() => setItem(index, undefined)} />)}
    {condition.when.length < 8 && <div className="rule-add">
      <button className="button ghost small" onClick={() => onChange({ ...condition, when: [...condition.when, { ...EMPTY_CLAUSE }] })}><Plus size={13} />Another condition</button>
      <button className="button ghost small" title="A group has its own All/Any, for example (Region is North or Region is South) and Amount is more than 1000" onClick={() => onChange({ ...condition, when: [...condition.when, { match: condition.match === 'all' ? 'any' : 'all', when: [{ ...EMPTY_CLAUSE }, { ...EMPTY_CLAUSE }] }] })}><Plus size={13} />A group (A or B)</button>
    </div>}
    {filled && (pegaRulesOf({ visible: condition }) ? <code className="rule-expression" title="The same condition as Pega writes it">{toPegaExpression(condition)}</code>
      : <p className="field-help">On the signed-in person: the exported app follows it; Pega gets the part without it.</p>)}
  </div>;
}

function CheckEditor({ check, numeric, onChange }: { check: FieldCheck; numeric: boolean; onChange: (next: FieldCheck) => void }) {
  const num = (key: keyof FieldCheck, raw: string) => { const next = { ...check }; if (raw.trim() === '' || !Number.isFinite(Number(raw))) delete next[key]; else (next as Record<string, unknown>)[key] = Number(raw); onChange(next); };
  return <div className="rule-checks">
    {numeric
      ? <div className="field-row"><label className="field-label">Lowest<input type="number" value={check.min ?? ''} onChange={event => num('min', event.target.value)} /></label><label className="field-label">Highest<input type="number" value={check.max ?? ''} onChange={event => num('max', event.target.value)} /></label></div>
      : <div className="field-row"><label className="field-label">Fewest characters<input type="number" min={0} value={check.minLength ?? ''} onChange={event => num('minLength', event.target.value)} /></label><label className="field-label">Most characters<input type="number" min={0} value={check.maxLength ?? ''} onChange={event => num('maxLength', event.target.value)} /></label></div>}
    {!numeric && <label className="field-label">Pattern<input spellCheck={false} className="mono" value={check.pattern ?? ''} maxLength={200} placeholder={'e.g. [A-Z]{2}-\\d{4}'} onChange={event => { const next: FieldCheck = { ...check, pattern: event.target.value }; if (!next.pattern) delete next.pattern; onChange(next); }} />
      {check.pattern && !validPattern(check.pattern) && <small className="field-help rule-error" role="status">Not a valid pattern: it is ignored until fixed.</small>}</label>}
    <label className="field-label">Message<input value={check.message ?? ''} maxLength={200} placeholder="Shown when the value does not fit" onChange={event => { const next: FieldCheck = { ...check, message: event.target.value }; if (!next.message) delete next.message; onChange(next); }} /></label>
  </div>;
}

/** A When rule of the app chosen by name: Pega applies it (Set up writes it onto Pega's own field), and the runner, the
 *  published template and exported apps use the result Pega sends with the step. */
function WhenRuleInput({ title, name, onChange }: { title: string; name: string; onChange: (next: string) => void }) {
  return <div className="rule-when">
    <input list="pega-when-rules" spellCheck={false} aria-label={`${title}: When rule name`} placeholder="When rule name, e.g. IsAdvanced" value={name} maxLength={64}
      onChange={event => onChange(event.target.value.replace(/[^A-Za-z0-9_-]/g, '').replace(/^[^A-Za-z_]+/, ''))} />
  </div>;
}

/** What the exported app knows about the signed-in person (D_OperatorID, read as Pega's "OperatorID" page). */
export const OPERATOR_PROPERTIES = [
  { property: 'OperatorID.pyAccessGroup', label: 'Signed-in person: access group (exported app only)' },
  { property: 'OperatorID.pyAccessGroupsAdditional', label: 'Signed-in person: any of their access groups (exported app only)' },
  { property: 'OperatorID.pyUserIdentifier', label: 'Signed-in person: operator ID (exported app only)' },
  { property: 'OperatorID.pyWorkGroup', label: 'Signed-in person: work group (exported app only)' },
];
export function RulesEditor({ value, field, numeric, fields, whenRules = [], onChange }: { value: FieldRules | undefined; field: boolean; numeric: boolean; fields: RuleField[]; whenRules?: string[]; onChange: (next: FieldRules | undefined) => void }) {
  const rules: FieldRules = value ?? {};
  // Keep half-typed clauses while editing; parseRules (in parseDesign) drops what is incomplete when the design is saved.
  const set = (patch: Partial<FieldRules>) => { const next: FieldRules = { ...rules, ...patch }; for (const key of Object.keys(next) as (keyof FieldRules)[]) if (next[key] === undefined) delete next[key]; onChange(Object.keys(next).length ? next : undefined); };
  const first = fields[0];
  const fresh = (): RuleCondition => ({ match: 'all', when: [{ property: first?.property ?? '', op: first && booleanKinds.has(first.kind) ? 'checked' : 'is', ...(first && booleanKinds.has(first.kind) ? {} : { value: first?.options[0] ?? '' }) }] });
  const kinds = KINDS.filter(([key]) => field || key === 'visible');
  const summary = parseRules(rules);
  // Aspects whose When rule name is being chosen: shown before a name is typed (an empty "@W " is not kept in the design).
  const [choosing, setChoosing] = useState<string[]>([]);
  return <section className="property-section rules-editor"><SectionHead>Conditions<span className="section-tag">{summary || rules.pega ? 'On' : 'Off'}</span><HelpTip id="rules" label="Where rules work">Rules work in Preview, the Constellation preview, Run in Pega, published Pega forms and the exported apps. For Pega’s own views, set the same condition in App Studio (shown as Pega writes it).</HelpTip></SectionHead>
    <datalist id="rule-properties">{fields.map(item => <option key={item.property} value={item.property}>{item.label}</option>)}
      {/* The signed-in person (exported app only): show a part or a page to one access group, e.g. a dashboard for managers. */}
      {OPERATOR_PROPERTIES.map(item => <option key={item.property} value={item.property}>{item.label}</option>)}</datalist>
    <datalist id="pega-when-rules">{whenRules.map(name => <option key={name} value={name} />)}</datalist>
    {kinds.map(([key, title, help]) => aspect(key, title, help))}
    {field && <div className="rule-block">
      <div className="rule-head"><label className="check-label"><input type="checkbox" checked={!!rules.check || choosing.includes('check')} onChange={event => { setChoosing(keys => event.target.checked ? [...keys, 'check'] : keys.filter(item => item !== 'check')); if (!event.target.checked) set({ check: undefined }); }} />Check the value</label><HelpTip id="rule-check" label="About value checks">{numeric ? 'Lowest and highest number.' : 'Length and a pattern (regular expression).'}</HelpTip></div>
      {/* An empty check is not kept in the design (parseDesign drops it on every edit): shown while it is being set up. */}
      {(rules.check || choosing.includes('check')) && <CheckEditor check={rules.check ?? {}} numeric={numeric} onChange={check => set({ check })} />}
    </div>}
    {field && aspect(...WARN)}
  </section>;
  function aspect(key: 'visible' | 'required' | 'readOnly' | 'warn', title: string, help: string) {
      const condition = rules[key];
      const own = rules.pega?.[key];
      const withoutPega = () => { const pega = { ...(rules.pega ?? {}) }; delete pega[key]; return Object.keys(pega).length ? pega : undefined; };
      const named = whenRuleName(own);
      const stopChoosing = () => setChoosing(keys => keys.filter(item => item !== key));
      // Pega's own condition the studio cannot show (function…): kept as Pega wrote it, changed in App Studio.
      if (own && !named && !condition) return <div key={key} className="rule-block">
        <div className="rule-head"><span className="check-label">{title}</span><HelpTip id={`own-${key}`} label="Pega's own condition">Pega's own condition, kept as Pega wrote it. Only Pega applies it; the studio's previews do not. Change it in App Studio.</HelpTip></div>
        <code className="field-help">{own}</code>
        <small className="field-help"><button type="button" className="link-button" onClick={() => set({ pega: withoutPega(), [key]: fresh() })}>Replace it with a condition built here</button></small>
      </div>;
      // One switch per rule: off, a condition built here from the step's fields, or a When rule that exists in Pega.
      // When rule while a name is set or being chosen (the built condition is kept until a name is typed, so going back
      // to Condition restores it); after an undo the data decides, as typing a name ends "choosing".
      const mode: 'off' | 'condition' | 'when' = named || choosing.includes(key) ? 'when' : condition ? 'condition' : 'off';
      const choose = (next: typeof mode) => {
        if (next === mode) return;
        if (next === 'when') { setChoosing(keys => [...keys, key]); return; }
        stopChoosing();
        set({ pega: withoutPega(), [key]: next === 'condition' ? condition ?? fresh() : undefined, ...(key === 'warn' && next === 'off' ? { warnMessage: undefined } : {}) });
      };
      return <div key={key} className="rule-block">
        <div className="rule-head"><span className="check-label">{title}</span>{key === 'warn' && <span className="section-tag">Pega ’25+</span>}<HelpTip id={`rule-${key}`} label={`About ${title}`}>{help}</HelpTip></div>
        <div className="segmented-control rule-mode" role="radiogroup" aria-label={title}>
          {([['off', 'Off'], ['condition', 'Condition'], ['when', 'When rule']] as const).map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={mode === value} className={mode === value ? 'active' : ''} onClick={() => choose(value)}>{label}</button>)}
        </div>
        {mode === 'condition' && condition && <ConditionEditor label={title} condition={condition} fields={fields} onChange={next => set({ [key]: next })} />}
        {mode === 'condition' && condition && summary?.[key] && <small className="field-help">{title} {describeCondition(summary[key])}.</small>}
        {mode === 'when' && <>
          <WhenRuleInput title={title} name={named} onChange={next => { const pega = { ...(rules.pega ?? {}) }; if (next) pega[key] = `@W ${next}`; else delete pega[key]; if (next) stopChoosing(); else setChoosing(keys => keys.includes(key) ? keys : [...keys, key]); set({ pega: Object.keys(pega).length ? pega : undefined }); }} />
          <small className="field-help">A When rule from your Pega app; Pega decides.{field ? '' : ' A field on this step needs the same rule.'}</small>
          {/* A new When rule: the condition kept next to the name is what Set up creates it from, in your
              branch and only when ticked; the studio's previews still follow Pega's result for the name (rules.ts ruleState). */}
          {key === 'readOnly'
            ? <small className="field-help">Set up never creates a read-only When rule (Pega: never disable a field through a When rule): use one your app already has.</small>
            : condition
              ? <>
                  <ConditionEditor label={`${title}: condition to create it from`} condition={condition} fields={fields} onChange={next => set({ [key]: next })} />
                  <small className="field-help">If {named || 'this When rule'} is not in your Pega app yet, Set up in Pega offers to create it from this condition in your branch (you tick it first). <button type="button" className="link-button" onClick={() => set({ [key]: undefined })}>Remove the condition</button></small>
                </>
              : <small className="field-help">New in your app? <button type="button" className="link-button" onClick={() => set({ [key]: fresh() })}>Add the condition to create it from</button></small>}
        </>}
        {key === 'warn' && mode !== 'off' && <label className="field-label">Message<input value={rules.warnMessage ?? ''} maxLength={200} placeholder="Shown under the field, e.g. Check this amount" onChange={event => set({ warnMessage: event.target.value || undefined })} />
          {!rules.warnMessage?.trim() && <small className="field-help rule-error" role="status">Add a message: without one nothing shows.</small>}</label>}
      </div>;
  }
}
