import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditFindings, severityOf } from './a11y.ts';

test('axe violations become one finding per rule and component, worst first, in plain words', () => {
  const findings = auditFindings({ violations: [
    { id: 'heading-order', impact: 'moderate', help: 'Heading levels should only increase by one.', description: 'Ensure the order of headings is semantically correct.', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/heading-order', tags: ['best-practice'], nodes: [{ failureSummary: 'Fix any of the following:\n  Heading order invalid' }] },
    { id: 'color-contrast', impact: 'serious', help: 'Elements must meet minimum color contrast ratio thresholds', description: 'Ensure the contrast between foreground and background colors meets WCAG 2 AA.', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/color-contrast', tags: ['wcag2aa'], nodes: [
      { failureSummary: 'Fix any of the following:\n  Element has insufficient color contrast of 3.1', html: '<p>a</p>' },
      { failureSummary: 'Fix any of the following:\n  Element has insufficient color contrast of 3.1', html: '<p>b</p>' },
      { failureSummary: 'x', html: '<p>c</p>' },
    ] },
  ] }, 'canvas', node => node.html === '<p>c</p>' ? 'node-2' : node.html ? 'node-1' : '');
  assert.equal(findings.length, 3);
  assert.equal(findings[0].rule, 'color-contrast');
  assert.equal(findings[0].count, 2);
  assert.equal(findings[0].nodeId, 'node-1');
  assert.match(findings[0].message, /insufficient color contrast of 3\.1/);
  assert.doesNotMatch(findings[0].message, /Fix any of/);
  assert.match(findings[0].fix, /4\.5:1/);
  assert.equal(findings[2].nodeId, '');
  assert.equal(findings[2].id, 'canvas:heading-order:page');
  assert.equal(severityOf('serious'), 'error');
  assert.equal(severityOf('minor'), 'warning');
});

test('unknown rules in Pega’s components say where to fix them', () => {
  const [finding] = auditFindings({ violations: [{ id: 'some-new-rule', impact: 'critical', help: 'x', description: 'y', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/x', tags: [], nodes: [{}] }] }, 'constellation', () => 'n');
  assert.match(finding.fix, /Pega’s Cosmos component/);
});

test('the runner audits with the same mapping (npm run sync:runtime)', () => {
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/a11y.ts', import.meta.url), 'utf8'), readFileSync(new URL('./a11y.ts', import.meta.url), 'utf8'));
});

test('best-practice rules run by name next to the WCAG tags, each one live in axe and with its own fix (community research R5)', async () => {
  const { AXE_OPTIONS, AXE_BEST_PRACTICE_RULES } = await import('./a11y.ts');
  const axe = (await import('axe-core')).default;
  const rules = axe.getRules();
  for (const id of AXE_BEST_PRACTICE_RULES) {
    const rule = rules.find(item => item.ruleId === id);
    assert.ok(rule, `${id} is an axe rule`);
    assert.ok(!rule.tags.includes('deprecated'), `${id} is not deprecated`);
    assert.ok(rule.tags.includes('best-practice'), `${id} is a best practice (a tag run would skip it)`);
    assert.deepEqual(AXE_OPTIONS.rules[id], { enabled: true });
    const [finding] = auditFindings({ violations: [{ id, impact: 'moderate', help: 'h', description: 'd', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/x', tags: [], nodes: [{}] }] }, 'canvas', () => 'n');
    assert.doesNotMatch(finding.fix, /See the rule’s explanation/, `${id} has its own fix text`);
  }
  // Page-level rules stay off: a part or a step inside Pega's portal is not a page.
  for (const id of ['region', 'page-has-heading-one']) assert.equal(AXE_OPTIONS.rules[id as never], undefined);
});

test('Run in Pega findings without a fix of their own name where they are, without blaming one side (review 181b1ae 5)', () => {
  const result = { violations: [{ id: 'some-new-rule', impact: 'minor', help: 'Thing', description: 'Desc', helpUrl: 'h', nodes: [{ target: ['a'], failureSummary: '' }, { target: ['b'], failureSummary: '' }] }] };
  const [inside, outside] = auditFindings(result as never, 'runner', node => (node as { target?: string[] }).target?.[0] === 'a' ? 'n1' : '');
  assert.match(inside.fix, /^In or inside a part of the design: fix the part, or, for a Pega field placed in one of its regions/);
  assert.match(outside.fix, /^Outside the design’s parts, in what Pega draws around the step/);
  assert.doesNotMatch(outside.fix, /Cosmos/);
  assert.match(auditFindings(result as never, 'constellation', () => '')[0].fix, /Cosmos component/);
});
