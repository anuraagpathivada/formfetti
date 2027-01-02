import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import type { Issue } from './guidelines.ts';
import { MAX_CHECK_LINES, plainChecks, plainCondition, storyMarkdown, storyModel, storyText } from './story.ts';

const field = (kind: StudioNode['kind'], text: string, property: string, extra: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), text, property, ...extra });
function screen(children: StudioNode[], extra: Partial<Design> = {}): Design {
  const design = createDesign('blank');
  return { ...design, name: 'Approve recipe', description: 'A reviewer approves or rejects a recipe.', ...extra, root: { ...design.root, children } };
}
const decision = field('select', 'Decision', 'Decision', { detail: 'Approved\nRejected' });
const reason = field('textarea', 'Reason', 'RejectReason', { rules: { required: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] }, visible: { match: 'all', when: [{ property: '.Decision', op: 'is', value: 'Rejected' }] } } });
const amount = field('input', 'Amount', 'Amount', { required: true, rules: { check: { min: 1, max: 1000, message: 'Between 1 and 1000.' }, readOnly: { match: 'any', when: [{ property: 'Decision', op: 'filled' }] } } });
const reviewer = field('userref', 'Reviewer', 'Reviewer', { options: { ...createNode('userref').options, dataPage: 'D_Operators' }, rules: { pega: { visible: '@W IsAdvanced' } } });

test('fields carry label, property and their rules in plain words', () => {
  const story = storyModel(screen([decision, reason, amount, reviewer]));
  assert.equal(story.title, 'Build the "Approve recipe" screen in Pega');
  assert.deepEqual(story.fields.map(item => item.property), ['.Decision', '.RejectReason', '.Amount', '.Reviewer']);
  const [d, r, a, u] = story.fields;
  assert.equal(d.required, 'No');
  assert.equal(d.shown, 'Always');
  assert.equal(r.required, 'When "Decision" is Rejected');
  assert.equal(r.shown, 'When "Decision" is Rejected');
  assert.equal(a.required, 'Always');
  assert.equal(a.readOnly, 'When "Decision" is filled in');
  assert.equal(a.checks, 'between 1 and 1000');
  assert.equal(u.shown, 'When the When rule IsAdvanced is true');
  assert.equal(u.dataPage, 'D_Operators');
});

test('acceptance criteria come from the rules', () => {
  const { criteria } = storyModel(screen([decision, reason, amount, reviewer]));
  assert.ok(criteria.includes('Given "Decision" is Rejected, then "Reason" is required; otherwise it is optional.'));
  assert.ok(criteria.includes('Given "Decision" is Rejected, then "Reason" is shown; otherwise it is hidden and its value is not submitted.'));
  assert.ok(criteria.some(line => line.startsWith('Given the screen is open, when "Amount" is left empty')));
  assert.ok(criteria.includes('Given "Decision" is filled in, then "Amount" is read-only.'));
  assert.ok(criteria.includes('Given "Amount" is filled in and not between 1 and 1000, then the form is not submitted and "Amount" shows "Between 1 and 1000.".'));
  assert.ok(criteria.includes('Given the When rule IsAdvanced is true, then "Reviewer" is shown; otherwise it is hidden and its value is not submitted.'));
  assert.ok(criteria.includes('Given D_Operators returns records, then "Reviewer" offers them as its choices.'));
});

test('a section hidden by a rule shows in its fields and in the criteria; data parts list their data page', () => {
  const inner = field('input', 'Notes', 'Notes');
  const section = { ...createNode('card'), name: 'Rejection', rules: { visible: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }] } }, children: [inner] };
  const table = { ...createNode('datatable'), name: 'Recent recipes', source: { dataPage: 'D_RecipeList', parameters: '{}', fields: [], labels: [], limit: 10, aggregate: 'count' } } as unknown as StudioNode;
  const story = storyModel(screen([decision, section, table]));
  assert.equal(story.fields.find(item => item.label === 'Notes')?.shown, 'When "Decision" is Rejected (section "Rejection")');
  assert.ok(story.criteria.includes('Given "Decision" is Rejected, then card "Rejection" is shown; otherwise it is hidden.'));
  assert.deepEqual(story.dataPages, [{ name: 'D_RecipeList', usedBy: ['Table "Recent recipes" (rows)'] }]);
});

test('conditions name a property the screen does not fill with its dot, and groups keep brackets', () => {
  const labels = new Map([['Decision', 'Decision']]);
  assert.equal(plainCondition({ match: 'all', when: [{ match: 'any', when: [{ property: 'Decision', op: 'is', value: 'A' }, { property: 'Region', op: 'empty' }] }, { property: 'Total', op: 'gt', value: '5' }] }, labels), '("Decision" is A or .Region is empty) and .Total is more than 5');
  assert.equal(plainCondition(undefined, labels), '');
  assert.equal(plainChecks({ minLength: 2, maxLength: 40, pattern: '^[A-Z]' }), '2 to 40 characters; matches the pattern ^[A-Z]');
  assert.equal(plainChecks({ max: 9 }), 'at most 9');
});

test('the Checks summary counts every finding and lists errors first, capped', () => {
  const issue = (severity: Issue['severity'], index: number): Issue => ({ id: `x${index}`, rule: 'r', severity, nodeId: decision.id, title: `Problem ${index}`, message: '', fix: '' });
  const issues = [issue('info', 0), issue('warning', 1), issue('error', 2), ...Array.from({ length: MAX_CHECK_LINES + 2 }, (_, index) => issue('warning', index + 3))];
  const { checks } = storyModel(screen([decision]), issues);
  assert.deepEqual([checks.error, checks.warning, checks.info], [1, MAX_CHECK_LINES + 3, 1]);
  assert.equal(checks.lines[0], 'Error: Problem 2 (Dropdown)');
  assert.equal(checks.lines.length, MAX_CHECK_LINES + 1);
  assert.match(checks.lines.at(-1)!, /^… and 4 more/);
});

test('Markdown and plain text hold the same story; Markdown tables survive a pipe in a label', () => {
  const piped = field('input', 'Yes | No', 'YesNo');
  const design = screen([decision, reason, piped], { usedFor: 'step' });
  const md = storyMarkdown(design, []);
  assert.match(md, /^# Build the "Approve recipe" step form in Pega\n/);
  assert.match(md, /\*\*User story:\*\* As a \[role\], I want/);
  assert.match(md, /\| Yes \\\| No \| `\.YesNo` \|/);
  assert.match(md, /## Acceptance criteria\n\n- \[ \] Given "Decision" is Rejected/);
  assert.match(md, /## Checks\n\nAll checks pass\./);
  const text = storyText(design, []);
  assert.doesNotMatch(text.replace('Yes | No', ''), /[#|*`]/);
  assert.match(text, /- Reason \(\.RejectReason\): Text area; required: When "Decision" is Rejected; shown: When "Decision" is Rejected; read-only: No/);
  assert.match(text, /Acceptance criteria:\n1\. Given/);
});

test('a screen without fields still gives a usable story', () => {
  const md = storyMarkdown(screen([]));
  assert.match(md, /This screen has no form fields\./);
  assert.match(md, /- \[ \] The screen looks as designed/);
  assert.doesNotMatch(md, /## Data pages/);
});
