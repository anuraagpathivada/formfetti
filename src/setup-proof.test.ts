import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasProof, setupProof } from './setup-proof.ts';
import type { SetupStep } from './pega-setup.ts';
import type { Issue } from './guidelines.ts';

const issue = (severity: Issue['severity'], title: string): Issue => ({ id: title, rule: 'r', severity, nodeId: 'n', title, message: 'Why.', fix: `Fix ${title.toLowerCase()}.` });

test('Set up proof (community research R4): each change with its read-back, the checks, and what is left to check by hand', () => {
  const steps: SetupStep[] = [
    { label: 'Use Studio_Forms_Claim on ReportIncident', status: 'done', detail: 'Top-level values read back as sent.' },
    { label: 'Add server checks', status: 'failed', detail: "Pega refused the validate rule:\nline 2" },
    { label: 'Show the alert as a banner', status: 'skipped', detail: 'Not ticked.' },
    { label: 'Developer checklist', status: 'todo', detail: 'Fields to add:\n- Claim (.Claim): Text\n```' },
  ];
  assert.equal(hasProof(steps, false), true);
  assert.equal(hasProof(steps, true), false, 'a preview proves nothing');
  assert.equal(hasProof([{ label: 'x', status: 'planned', detail: '' }], false), false);
  const text = setupProof({ designName: 'Claim\nform', componentKey: 'Studio_Forms_Claim', appAlias: 'motor-claims', className: 'MyOrg-MotorClaims-Work-MotorClaim', viewName: 'ReportIncident', flowActionName: 'ReportIncident', branch: 'BP-2', steps, issues: [issue('warning', 'Low contrast'), issue('error', 'No property'), issue('info', 'Tip')], at: new Date('2026-12-27T21:05:00Z') });
  assert.match(text, /^# Set up in Pega: Claim form\n/);
  assert.match(text, /on 2026-12-27 21:05 UTC/);
  assert.match(text, /- View: ReportIncident\n/, 'the flow action is named only when it differs');
  assert.match(text, /- Branch for new rules: BP-2/);
  assert.match(text, /- Result: 1 done, 1 failed, 1 skipped, 1 for a developer\./);
  assert.match(text, /- \*\*Done: Use Studio_Forms_Claim on ReportIncident\.\*\* Top-level values read back as sent\./);
  assert.match(text, /- \*\*Failed: Add server checks\.\*\*\n\n```\nPega refused the validate rule:\nline 2\n```/);
  // A fence inside a detail cannot close the block early.
  assert.match(text, /- Claim \(\.Claim\): Text\n'''\n```/);
  // Must-fix first, then warnings, then notes.
  assert.match(text, /1 must-fix, 1 warning, 1 note on the design when Set up ran\.\n\n- Must fix: No property\. Fix no property\.\n- Warning: Low contrast\. Fix low contrast\.\n- Note: Tip\. Fix tip\./);
  assert.match(text, /Pega's own guardrail warnings and compliance score stay in Pega/);
  assert.doesNotMatch(text, /https?:/, 'no server address');
  const clean = setupProof({ designName: 'D', componentKey: 'K', appAlias: '', className: '', viewName: 'V', flowActionName: 'VAction', branch: '', steps: steps.slice(0, 1), issues: [] });
  assert.match(clean, /- Application: \(not named\)/);
  assert.match(clean, /- View: V \(flow action VAction\)/);
  assert.match(clean, /No problems found on the design when Set up ran\./);
  // Pega's own error text is cleaned before it reaches a shared file.
  const leaky = setupProof({ designName: 'D', componentKey: 'K', appAlias: 'a', className: 'C', viewName: 'V', flowActionName: 'V', branch: 'B', steps: [{ label: 'Add server checks', status: 'failed', detail: 'POST https://pega.example.com/prweb/api failed: access_token=abc123secret' }, { label: 'X', status: 'failed', detail: 'line\nBearer eyJabcdefghij.klmnopqrstu' }], issues: [] });
  assert.doesNotMatch(leaky, /example\.com|abc123secret|eyJabcdefghij/);
  // Emails, bare hosts and Markdown in names; long details are kept whole (round 2).
  const named = setupProof({ designName: '[pay](//evil.example/x) # h', componentKey: 'K<img>', appAlias: 'a]', className: 'C', viewName: 'V', flowActionName: 'V', branch: 'B', steps: [{ label: 'Lock', status: 'failed', detail: 'Locked by jane.doe@corp.example on lab1234.example.net:443' }, { label: 'Long', status: 'done', detail: ['Read back from lab1234.example.net', ...Array.from({ length: 700 }, (_, i) => `line ${i}`)].join('\n') }], issues: [{ severity: 'warning', title: '[t](//x.example)', fix: 'f', nodeId: 'n', rule: 'r' } as never], known: ['lab1234.example.net'] });
  assert.doesNotMatch(named, /jane\.doe|lab1234/);
  assert.match(named, /^# Set up in Pega: \\\[pay\\\]/m);
  assert.doesNotMatch(named, /(?<!\\)\[(pay|t)\]/);
  assert.match(named, /- Component: K\\<img\\>/);
  assert.match(named, /line 699\n```/, 'nothing cut from a long detail');
  assert.match(named, /read it before sharing it outside your team/);
  // Every field is escaped: application, class, view, flow action, branch, step label, issue fix (round 7).
  const every = setupProof({ designName: 'D', componentKey: 'K', appAlias: '[a]', className: '[c]', viewName: '[v]', flowActionName: '[f]', branch: '[b]', steps: [{ label: '[l]', status: 'done', detail: '[d]' }], issues: [{ severity: 'error', title: 't', fix: '[x]', nodeId: 'n', rule: 'r' } as never] });
  for (const field of ['a', 'c', 'v', 'f', 'b', 'l', 'd', 'x']) assert.ok(every.includes(`\\[${field}\\]`) && !every.includes(` [${field}]`), field);
  assert.match(leaky, /\\<address\\>/);
});
