import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionHolds, describeCondition, formProblems, fromPegaExpression, parseRules, ruleProperties, ruleState, toPegaExpression, valueProblem } from './rules.ts';
import type { RuleClause, RuleCondition } from './rules.ts';

const values = (map: Record<string, unknown>) => (property: string) => map[property];

test('parseRules keeps valid conditions and checks, drops the rest', () => {
  assert.equal(parseRules(null), undefined);
  assert.equal(parseRules({ visible: { when: [] } }), undefined);
  const rules = parseRules({
    visible: { match: 'any', when: [{ property: '.Decision', op: 'is', value: 'Rejected' }, { property: 'bad name!', op: 'is' }, { property: 'X', op: 'nope' }] },
    required: { when: [{ property: 'Amount', op: 'filled', value: 'ignored' }] },
    check: { min: 1, max: 'x', minLength: -1, pattern: '([', message: '  Too small  ' },
  });
  assert.deepEqual(rules, {
    visible: { match: 'any', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] },
    required: { match: 'all', when: [{ property: 'Amount', op: 'filled' }] },
    check: { min: 1, message: 'Too small' },
  });
});

test('conditions: all / any, comparisons, lists, dates, checkboxes', () => {
  const get = values({ Decision: 'Rejected', Amount: '1500', Tags: ['a', 'b'], Due: '2026-12-01', Agree: true, Empty: '' });
  const holds = (condition: RuleCondition) => conditionHolds(condition, get);
  assert.ok(holds({ match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }, { property: 'Amount', op: 'gt', value: '1000' }] }));
  assert.ok(!holds({ match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }, { property: 'Amount', op: 'lt', value: '1000' }] }));
  assert.ok(holds({ match: 'any', when: [{ property: 'Decision', op: 'is', value: 'Approved' }, { property: 'Tags', op: 'is', value: 'b' }] }));
  assert.ok(holds({ match: 'all', when: [{ property: 'Due', op: 'gt', value: '2026-11-17' }, { property: 'Agree', op: 'checked' }, { property: 'Empty', op: 'empty' }, { property: 'Missing', op: 'empty' }] }));
  assert.ok(holds({ match: 'all', when: [{ property: 'Decision', op: 'contains', value: 'ject' }] }));
  // Exact and case-sensitive, like Pega's own == and CONTAINS (the same rule on Pega's fields must agree).
  assert.ok(!holds({ match: 'all', when: [{ property: 'Decision', op: 'is', value: 'rejected' }] }));
  assert.ok(!holds({ match: 'all', when: [{ property: 'Decision', op: 'is', value: ' Rejected ' }] }));
  assert.ok(!holds({ match: 'all', when: [{ property: 'Decision', op: 'contains', value: 'JECT' }] }));
  assert.ok(!holds({ match: 'all', when: [{ property: 'Amount', op: 'gt', value: 'abc' }] }));
});

test('numbers: only Pega\'s stored format counts (review A8: "1,5" is not 15)', () => {
  const holds = (amount: unknown, op: RuleClause['op'], value: string) => conditionHolds({ match: 'all', when: [{ property: 'Amount', op, value }] }, values({ Amount: amount }));
  assert.ok(holds('1500', 'gt', '1000'));
  assert.ok(holds(' 1500.25 ', 'gt', '1500'));
  assert.ok(holds(1500, 'gte', '1500'));
  assert.ok(holds('-2', 'lt', '0'));
  assert.ok(holds('.5', 'lt', '1'));
  assert.ok(!holds('1,5', 'gt', '10'), 'a decimal comma is not read as 15');
  assert.ok(!holds('1,5', 'lt', '10'), 'nor as 1.5: not a number in Pega\'s format');
  assert.ok(!holds('1,500', 'gt', '1000'), 'grouping is not guessed either');
  assert.ok(!holds('', 'lt', '1'));
  assert.equal(valueProblem('1,5', { min: 1 }, false, 'Amount'), 'Amount must be a number.');
  assert.equal(valueProblem('1.5', { min: 1, max: 2 }, false, 'Amount'), '');
});

test('ruleState combines the field’s own Required with the rule', () => {
  const rules = parseRules({ visible: { when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] }, required: { when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] }, readOnly: { when: [{ property: 'Locked', op: 'checked' }] } });
  assert.deepEqual(ruleState(rules, false, values({ Decision: 'Approved' })), { visible: false, required: false, readOnly: false });
  assert.deepEqual(ruleState(rules, false, values({ Decision: 'Rejected', Locked: 'true' })), { visible: true, required: true, readOnly: true });
  assert.deepEqual(ruleState(undefined, true, values({})), { visible: true, required: true, readOnly: false });
});

test('value checks and form problems skip hidden and read-only fields', () => {
  assert.equal(valueProblem('', undefined, true, 'Reason'), 'Reason is required.');
  // A published template passes Pega's localization: the words are translated, then {1}, {2}… filled (P17).
  const german: Record<string, string> = { '{1} is required.': '{1} ist erforderlich.', '{1} must be at least {2}.': '{1} muss mindestens {2} sein.', 'This field': 'Dieses Feld', 'Use digits': 'Nur Ziffern' };
  const translate = (words: string) => german[words] ?? words;
  assert.equal(valueProblem('', undefined, true, 'Grund', translate), 'Grund ist erforderlich.');
  assert.equal(valueProblem('', undefined, true, ' ', translate), 'Dieses Feld ist erforderlich.');
  assert.equal(valueProblem('0', { min: 1 }, false, 'Betrag', translate), 'Betrag muss mindestens 1 sein.');
  assert.equal(valueProblem('x', { pattern: '\\d+', message: 'Use digits' }, false, 'Code', translate), 'Nur Ziffern');
  assert.equal(valueProblem('x', { maxLength: 0 }, false, 'Code', translate), 'Code can have at most 0 characters.');
  assert.equal(valueProblem('', { min: 1 }, false, 'Amount'), '');
  assert.equal(valueProblem('0', { min: 1 }, false, 'Amount'), 'Amount must be at least 1.');
  assert.equal(valueProblem('abc', { max: 9 }, false, 'Amount'), 'Amount must be a number.');
  assert.equal(valueProblem('ab', { minLength: 3, message: 'Say more.' }, false, 'Notes'), 'Say more.');
  assert.equal(valueProblem('AB-12', { pattern: '[A-Z]{2}-\\d+' }, false, 'Code'), '');
  assert.equal(valueProblem('AB-12x', { pattern: '[A-Z]{2}-\\d+' }, false, 'Code'), 'Code is not in the expected format.');
  const reason = { property: 'Reason', label: 'Reason', required: false, rules: parseRules({ visible: { when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] }, required: { when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } }) };
  assert.deepEqual(formProblems([reason], values({ Decision: 'Approved' })), {});
  assert.deepEqual(formProblems([reason], values({ Decision: 'Rejected' })), { Reason: 'Reason is required.' });
});

test('Pega expressions round-trip for simple conditions', () => {
  const condition: RuleCondition = { match: 'all', when: [{ property: 'Decision', op: 'is', value: "Rejected's" }, { property: 'Amount', op: 'gt', value: '1000' }, { property: 'Notes', op: 'filled' }, { property: 'Agree', op: 'checked' }] };
  const expression = toPegaExpression(condition);
  assert.equal(expression, "@E .Decision == 'Rejected\\'s' && .Amount > 1000 && .Notes != '' && .Agree == true");
  assert.deepEqual(fromPegaExpression(expression), condition);
  assert.deepEqual(fromPegaExpression("@E .A == 'x' || .B != \"y\""), { match: 'any', when: [{ property: 'A', op: 'is', value: 'x' }, { property: 'B', op: 'isNot', value: 'y' }] });
  assert.equal(fromPegaExpression('@W IsManager'), undefined);
  assert.equal(fromPegaExpression("@E .A == 'x' && .B == 'y' || .C == 'z'"), undefined);
  assert.equal(fromPegaExpression('@E @isEmpty(.A)'), undefined);
});

test('descriptions and the properties rules read', () => {
  const rules = parseRules({ visible: { match: 'any', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }, { property: 'Amount', op: 'gt', value: '10' }] }, readOnly: { when: [{ property: 'Locked', op: 'checked' }] } });
  assert.equal(describeCondition(rules?.visible), 'Decision is Rejected or Amount is more than 10');
  assert.deepEqual(ruleProperties(rules), ['Decision', 'Amount', 'Locked']);
});

test('the runner and the exporters ship the same rules evaluator (npm run sync:runtime)', async () => {
  const { readFileSync } = await import('node:fs');
  const { STUDIO_RULES_TS } = await import('./runtime/studio-rules-source.ts');
  const source = readFileSync(new URL('./rules.ts', import.meta.url), 'utf8');
  assert.equal(STUDIO_RULES_TS, source);
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/rules.ts', import.meta.url), 'utf8'), source);
});

test('published templates ship the current rules runtime, importing the shipped files (npm run sync:runtime)', async () => {
  const { readFileSync } = await import('node:fs');
  const shipped = await import('./runtime/studio-rule-source.ts');
  const read = (name: string) => readFileSync(new URL(`./runtime/${name}.tsx`, import.meta.url), 'utf8')
    .replaceAll("from '../rules.ts';", "from './rules';").replaceAll("from './StudioRuleDisplay.tsx';", "from './StudioRuleDisplay';").replaceAll("from './StudioRuleField.tsx';", "from './StudioRuleField';");
  assert.equal(shipped.STUDIO_RULE_DISPLAY_TSX, read('StudioRuleDisplay'));
  assert.equal(shipped.STUDIO_RULE_FIELD_TSX, read('StudioRuleField'));
  assert.equal(shipped.STUDIO_RULE_TSX, read('StudioRule'));
  for (const source of [shipped.STUDIO_RULE_DISPLAY_TSX, shipped.STUDIO_RULE_FIELD_TSX, shipped.STUDIO_RULE_TSX]) assert.doesNotMatch(source, /from '[^']*\.tsx?';/);
});

test('Pega view conditions become rules when recording; checks flag rules that cannot work', async () => {
  const { conditionsOf } = await import('./pega.ts');
  assert.deepEqual(conditionsOf({ visibility: "@E .Decision == 'Rejected'", required: true, readOnly: '@W IsLocked' }, 'Review.'), { visible: { match: 'all', when: [{ property: 'Review.Decision', op: 'is', value: 'Rejected' }] }, pega: { readOnly: '@W IsLocked' } });
  assert.equal(conditionsOf({ required: true }), undefined);
  const { checkDesign } = await import('./guidelines.ts');
  const { createNode, parseDesign } = await import('./studio.ts');
  const decision = { ...createNode('select'), text: 'Decision', property: 'Decision', detail: 'Approved\nRejected' };
  const reason = { ...createNode('textarea'), text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }, { property: 'Missing', op: 'filled' }] } } };
  const own = { ...createNode('input'), text: 'Code', property: 'Code', rules: { readOnly: { match: 'all', when: [{ property: 'Code', op: 'filled' }] } } };
  const design = parseDesign({ schemaVersion: 1, name: 'Rules', description: '', theme: { theme: 'cosmos', radius: 8, primary: '' }, library: 'shadcn', root: { ...createNode('column'), children: [decision, reason, own] } });
  const issues = checkDesign(design).filter(issue => issue.rule === 'field-rules');
  assert.equal(issues.length, 2);
  assert.match(issues.find(issue => issue.nodeId === reason.id)!.message, /\.Missing/);
  assert.match(issues.find(issue => issue.nodeId === own.id)!.message, /own value/);
});

// ── Condition groups: (A or B) and C ──
import { conditionClauses as clausesOf, isGroup as groupCheck } from './rules.ts';
import { serverExpression } from './pega-authoring.ts';

const grouped = {
  match: 'all' as const,
  when: [
    { match: 'any' as const, when: [{ property: 'Region', op: 'is' as const, value: 'North' }, { property: 'Region', op: 'is' as const, value: 'South' }] },
    { property: 'Amount', op: 'gt' as const, value: '1000' },
  ],
};

test('groups: (A or B) and C evaluates like Pega', () => {
  const values = (region: string, amount: number) => (property: string) => ({ Region: region, Amount: amount } as Record<string, unknown>)[property];
  assert.equal(conditionHolds(grouped, values('North', 2000)), true);
  assert.equal(conditionHolds(grouped, values('South', 2000)), true);
  assert.equal(conditionHolds(grouped, values('East', 2000)), false, 'neither A nor B');
  assert.equal(conditionHolds(grouped, values('North', 500)), false, 'C fails');
  // The other way round: (A and B) or C.
  const flipped = { match: 'any' as const, when: [{ match: 'all' as const, when: [{ property: 'Region', op: 'is' as const, value: 'North' }, { property: 'Amount', op: 'gt' as const, value: '1000' }] }, { property: 'Vip', op: 'checked' as const }] };
  assert.equal(conditionHolds(flipped, (p: string) => ({ Region: 'North', Amount: 10, Vip: true } as Record<string, unknown>)[p]), true);
  assert.equal(conditionHolds(flipped, (p: string) => ({ Region: 'North', Amount: 10, Vip: false } as Record<string, unknown>)[p]), false);
  assert.equal(conditionHolds(flipped, (p: string) => ({ Region: 'North', Amount: 2000, Vip: false } as Record<string, unknown>)[p]), true);
  // Half-written clauses (no property) are ignored, inside groups too; an empty group holds.
  const half = { match: 'all' as const, when: [{ match: 'any' as const, when: [{ property: '', op: 'is' as const, value: '' }] }, { property: 'Amount', op: 'gt' as const, value: '1000' }] };
  assert.equal(conditionHolds(half, () => 2000), true);
});

test('groups: parsed, described, listed and written as Pega expressions with brackets', () => {
  const parsed = parseRules({ visible: grouped })!;
  assert.deepEqual(parsed.visible, grouped);
  assert.ok(groupCheck(parsed.visible!.when[0]));
  assert.equal(describeCondition(grouped), '(Region is North or Region is South) and Amount is more than 1000');
  assert.deepEqual(clausesOf(grouped).map(clause => clause.property), ['Region', 'Region', 'Amount']);
  assert.deepEqual(ruleProperties({ visible: grouped }), ['Region', 'Amount']);
  assert.equal(toPegaExpression(grouped), "@E (.Region == 'North' || .Region == 'South') && .Amount > 1000");
  assert.equal(serverExpression(grouped), '(.Region == "North" || .Region == "South") && .Amount > 1000');
  // A group of one needs no brackets; nested groups deeper than one level and junk are dropped.
  assert.equal(toPegaExpression({ match: 'all', when: [{ match: 'any', when: [{ property: 'A', op: 'filled' }] }, { property: 'B', op: 'checked' }] }), "@E .A != '' && .B == true");
  const junk = parseRules({ visible: { match: 'all', when: [{ match: 'any', when: [{ match: 'all', when: [] }, 'x'] }, { property: 'Ok', op: 'filled' }] } })!;
  assert.deepEqual(junk.visible, { match: 'all', when: [{ property: 'Ok', op: 'filled' }] });
  // Flat conditions stay exactly as before.
  assert.equal(toPegaExpression({ match: 'any', when: [{ property: 'A', op: 'is', value: 'x' }, { property: 'B', op: 'is', value: 'y' }] }), "@E .A == 'x' || .B == 'y'");
});

test('groups: read back from Pega, round trip, and expressions the studio cannot show stay Pega’s', () => {
  assert.deepEqual(fromPegaExpression(toPegaExpression(grouped)), grouped);
  assert.deepEqual(fromPegaExpression("@E .A == 'x' || (.B == 'y' && .C > 3)"), { match: 'any', when: [{ property: 'A', op: 'is', value: 'x' }, { match: 'all', when: [{ property: 'B', op: 'is', value: 'y' }, { property: 'C', op: 'gt', value: '3' }] }] });
  assert.deepEqual(fromPegaExpression('@E (.A == "x" && .B == true)'), { match: 'all', when: [{ property: 'A', op: 'is', value: 'x' }, { property: 'B', op: 'checked' }] });
  assert.deepEqual(fromPegaExpression("@E .Note == 'a && b'"), { match: 'all', when: [{ property: 'Note', op: 'is', value: 'a && b' }] }, 'operators inside quotes are text');
  assert.equal(fromPegaExpression('@E .A == 1 && .B == 2 || .C == 3'), undefined, 'mixed without brackets: Pega decides');
  assert.equal(fromPegaExpression('@E ((.A == 1 || .B == 2) && .C == 3) || .D == 4'), undefined, 'two levels deep');
  assert.equal(fromPegaExpression('@E (.A == 1 || .B == 2'), undefined, 'unbalanced');
  assert.equal(fromPegaExpression('@W IsManager'), undefined);
});

test('a layout\'s "shown when" is passed down to the fields inside it (AND), for Pega\'s own fields', async () => {
  const { withLayoutVisibility, allOf } = await import('./pega-authoring.ts');
  const { toPegaExpression } = await import('./rules.ts');
  const advanced = { match: 'all' as const, when: [{ property: 'DifficultyLevel', op: 'is' as const, value: 'Advanced' }] };
  const oven = { match: 'any' as const, when: [{ property: 'CookingDetails.OvenRequired', op: 'checked' as const }, { property: 'Servings', op: 'gt' as const, value: '4' }] };
  const field = { id: 'f', rules: { visible: oven, required: advanced }, children: [] };
  const plain = { id: 'p', children: [] };
  const root = { id: 'root', children: [{ id: 'card', rules: { visible: advanced }, children: [{ id: 'row', children: [field, plain] }] }] };
  const combined = withLayoutVisibility(root, 'f')!;
  assert.equal(toPegaExpression(combined.visible!), "@E .DifficultyLevel == 'Advanced' && (.CookingDetails.OvenRequired == true || .Servings > 4)");
  assert.deepEqual(combined.required, advanced); // other rules stay the field's own
  assert.equal(toPegaExpression(withLayoutVisibility(root, 'p')!.visible!), "@E .DifficultyLevel == 'Advanced'");
  assert.equal(withLayoutVisibility({ id: 'r', children: [plain] }, 'p'), undefined); // no layout condition: unchanged
  // An Any condition that already has groups cannot be one more group: the field keeps its own condition.
  const grouped = { match: 'any' as const, when: [{ match: 'all' as const, when: [{ property: 'A', op: 'filled' as const }, { property: 'B', op: 'filled' as const }] }, { property: 'C', op: 'filled' as const }] };
  assert.equal(allOf([advanced, grouped]), undefined);
  assert.deepEqual(withLayoutVisibility({ id: 'r', children: [{ id: 'c', rules: { visible: grouped }, children: [field] }] }, 'f')!.visible, oven);
});

test('contains is written with Pega\'s CONTAINS operator (an @E Pega cannot parse counts as TRUE) and read back', async () => {
  const contains = { match: 'all' as const, when: [{ property: 'Notes', op: 'contains' as const, value: "it's urgent" }] };
  assert.equal(toPegaExpression(contains), "@E .Notes CONTAINS 'it\\'s urgent'");
  assert.deepEqual(fromPegaExpression(toPegaExpression(contains)), contains);
  const { serverExpression } = await import('./pega-authoring.ts');
  assert.equal(serverExpression(contains), '@(Pega-RULES:String).contains(.Notes, "it\'s urgent")');
});

test('a number comparison accepts both forms Pega holds (number when saved, text while typed) and reads back as one clause', async () => {
  const is4 = { match: 'all' as const, when: [{ property: 'Servings', op: 'is' as const, value: '4' }] };
  const not4 = { match: 'all' as const, when: [{ property: 'Servings', op: 'isNot' as const, value: '4' }] };
  assert.equal(toPegaExpression(is4), "@E (.Servings == 4 || .Servings == '4')");
  assert.equal(toPegaExpression(not4), "@E (.Servings != 4 && .Servings != '4')");
  assert.deepEqual(fromPegaExpression(toPegaExpression(is4)), is4);
  assert.deepEqual(fromPegaExpression(toPegaExpression(not4)), not4);
  // Text stays one comparison; Pega's plain form still reads.
  assert.equal(toPegaExpression({ match: 'all', when: [{ property: 'Level', op: 'is', value: 'Advanced' }] }), "@E .Level == 'Advanced'");
  assert.deepEqual(fromPegaExpression('@E .Servings == 4'), is4);
  const { serverExpression } = await import('./pega-authoring.ts');
  assert.equal(serverExpression(is4), '(.Servings == 4 || .Servings == "4")');
});

test("Pega's conditions read back: >= / <=, the words AND / OR; anything else kept as Pega wrote it, never dropped", async () => {
  // constellation-core's operator table has >=, <=, AND/and, OR/or (Pega's own @E grammar).
  assert.deepEqual(fromPegaExpression('@E .Servings >= 2 AND .Servings <= 8'), { match: 'all', when: [{ property: 'Servings', op: 'gte', value: '2' }, { property: 'Servings', op: 'lte', value: '8' }] });
  assert.deepEqual(fromPegaExpression("@E .Level == 'A' or .Level == 'B'"), { match: 'any', when: [{ property: 'Level', op: 'is', value: 'A' }, { property: 'Level', op: 'is', value: 'B' }] });
  // A word inside quotes is a value, not an operator.
  assert.deepEqual(fromPegaExpression("@E .Note == 'salt AND pepper'"), { match: 'all', when: [{ property: 'Note', op: 'is', value: 'salt AND pepper' }] });
  assert.equal(toPegaExpression({ match: 'all', when: [{ property: 'Servings', op: 'gte', value: '2' }] }), '@E .Servings >= 2');
  assert.equal(conditionHolds({ match: 'all', when: [{ property: 'Servings', op: 'gte', value: '2' }] }, () => 2), true);
  assert.equal(conditionHolds({ match: 'all', when: [{ property: 'Servings', op: 'lte', value: '2' }] }, () => 3), false);
  // Imported from a Pega view: unreadable conditions are kept raw (read-only in the inspector).
  const { conditionsOf } = await import('./pega.ts');
  assert.deepEqual(conditionsOf({ visibility: '@W IsVegan', required: "@E .Title STARTS_WITH 'A'", readOnly: '@E .Locked == true' }), {
    readOnly: { match: 'all', when: [{ property: 'Locked', op: 'checked' }] },
    pega: { visible: '@W IsVegan', required: "@E .Title STARTS_WITH 'A'" },
  });
  // Stored designs keep them; anything not a Pega condition is not kept.
  assert.deepEqual(parseRules({ pega: { visible: '@W IsVegan', required: 'drop table', readOnly: 3 } }), { pega: { visible: '@W IsVegan' } });
});

test('When rules: applied where Pega sent their result (summary_of_when_conditions__, live 26.1), never decided here', async () => {
  const { ruleState, sentWhens, whenRuleName, formProblems, parseRules } = await import('./rules.ts');
  assert.equal(whenRuleName('@W IsAdvanced'), 'IsAdvanced');
  assert.equal(whenRuleName("@E .A == 'B'"), '');
  const rules = parseRules({ pega: { visible: '@W IsAdvanced', required: '@W NeedsNotes', readOnly: '@W Locked' } })!;
  const get = () => undefined;
  // Sent by Pega: applied (hidden, required, read-only as Pega says).
  const sent = sentWhens({ IsAdvanced: false, NeedsNotes: true, Locked: 'true' });
  assert.deepEqual(ruleState(rules, false, get, sent), { visible: false, required: true, readOnly: true });
  // Not sent (no field of the view uses the When rule) or no results at all: not applied — shown, editable, not required.
  assert.deepEqual(ruleState(rules, false, get, sentWhens({})), { visible: true, required: false, readOnly: false });
  assert.deepEqual(ruleState(rules, false, get), { visible: true, required: false, readOnly: false });
  // The When rule takes the place of the studio's own condition for its aspect (as in Pega, where Set up writes only it).
  const both = parseRules({ visible: { match: 'all', when: [{ property: 'A', op: 'is', value: 'x' }] }, pega: { visible: '@W IsAdvanced' } })!;
  assert.equal(ruleState(both, false, () => 'other', sentWhens({ IsAdvanced: true })).visible, true);
  assert.equal(ruleState(both, false, p => (p === 'A' ? 'x' : undefined), sentWhens({ IsAdvanced: false })).visible, false);
  // Submit check: a field Pega's When rule requires is required.
  assert.deepEqual(formProblems([{ property: 'Notes', label: 'Notes', required: false, rules: parseRules({ pega: { required: '@W NeedsNotes' } }) }], () => '', sentWhens({ NeedsNotes: true })), { Notes: 'Notes is required.' });
});

test('warn only (item 5): "warn when" + message parse, show while the condition holds, never become a problem', async () => {
  const { fieldWarning } = await import('./rules.ts');
  const rules = parseRules({ warn: { match: 'all', when: [{ property: '.ValidationNotes', op: 'is', value: 'warn' }] }, warnMessage: '  QA warning: check these notes  ', pega: { warn: '@W StudioQAIsAdvanced', other: '@W X' } });
  assert.deepEqual(rules, { warn: { match: 'all', when: [{ property: 'ValidationNotes', op: 'is', value: 'warn' }] }, warnMessage: 'QA warning: check these notes', pega: { warn: '@W StudioQAIsAdvanced' } });
  // Old designs load unchanged (no warn keys appear).
  assert.equal(parseRules({ visible: { when: [{ property: 'A', op: 'filled' }] } })?.warn, undefined);
  const own = { warn: rules!.warn, warnMessage: rules!.warnMessage };
  assert.equal(fieldWarning(own, values({ ValidationNotes: 'warn' })), 'QA warning: check these notes');
  assert.equal(fieldWarning(own, values({ ValidationNotes: 'fine' })), '');
  assert.equal(fieldWarning({ ...own, warnMessage: '' }, values({ ValidationNotes: 'warn' })), '');
  // A condition still being written never shows it.
  assert.equal(fieldWarning({ warn: { match: 'all', when: [{ property: '', op: 'is', value: '' }] }, warnMessage: 'X' }, values({})), '');
  // A When rule: only where Pega sent its result.
  const named = { warnMessage: 'W', pega: { warn: '@W StudioQAIsAdvanced' } };
  assert.equal(fieldWarning(named, values({})), '');
  assert.equal(fieldWarning(named, values({}), name => (name === 'StudioQAIsAdvanced' ? true : undefined)), 'W');
  assert.equal(fieldWarning(named, values({}), () => false), '');
  // Translated like the other messages.
  assert.equal(fieldWarning(own, values({ ValidationNotes: 'warn' }), undefined, words => `fr:${words}`), 'fr:QA warning: check these notes');
  // Never a problem: Submit is not stopped.
  assert.deepEqual(formProblems([{ property: 'ValidationNotes', label: 'Validation notes', required: false, rules: own }], values({ ValidationNotes: 'warn' })), {});
  // Its properties count as read by the rules (hidden fields, redraws).
  assert.deepEqual(ruleProperties(own), ['ValidationNotes']);
});

test('a Pega field warning read from a view (live 26.1.1 shape) becomes "warn when"', async () => {
  const { conditionsOf } = await import('./pega.ts');
  assert.deepEqual(conditionsOf({ showFieldMessage: true, messageConfig: { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" } }), { warn: { match: 'all', when: [{ property: 'ValidationNotes', op: 'is', value: 'warn' }] }, warnMessage: 'QA warning: check these notes' });
  assert.deepEqual(conditionsOf({ showFieldMessage: true, messageConfig: { content: '@L QA warning: check these notes', visibility: '@W StudioQAIsAdvanced' } }), { warnMessage: 'QA warning: check these notes', pega: { warn: '@W StudioQAIsAdvanced' } });
  // Without showFieldMessage Pega shows nothing: not read.
  assert.equal(conditionsOf({ messageConfig: { content: '@L X', visibility: '@E .A == 1' } }), undefined);
  // App Studio unticked (live read-back 26.1.1, 2026-12-08): messageConfig kept, showFieldMessage false = no warning.
  assert.equal(conditionsOf({ value: '@P .ValidationNotes', showFieldMessage: false, messageConfig: { content: '@L QA warning: check these notes', visibility: '@W StudioQAIsAdvanced' } }), undefined);
  assert.equal(conditionsOf({ showFieldMessage: 'false', messageConfig: { content: '@L QA warning: check these notes', visibility: "@E .ValidationNotes == 'warn'" } }), undefined);
});
