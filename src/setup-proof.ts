// The proof of a Set up run (community research R4): one Markdown file a developer can attach to a story or a review,
// stating what Set up changed in Pega, what Pega's authoring tool read back for each change, and what the studio's
// checks said about the design when it was published. Built from what the run already returned: nothing is read again
// and nothing in Pega changes. What it cannot prove (a screen working for a person) is said, with where to check it.
import type { SetupStep } from './pega-setup.ts';
import type { Issue } from './guidelines.ts';
import { mdCode, mdText, SHARE_NOTE } from './shared-text.ts';

export interface SetupProofInput {
  designName: string;
  componentKey: string;
  /** The application alias Set up worked in (never the server's address). */
  appAlias: string;
  className: string;
  viewName: string;
  flowActionName: string;
  branch: string;
  steps: readonly SetupStep[];
  issues: readonly Issue[];
  /** Exact values to hide wherever they appear: the connected Pega server's host. */
  known?: readonly string[];
  at?: Date;
}

const STATUS: Record<SetupStep['status'], string> = { done: 'Done', failed: 'Failed', skipped: 'Skipped', planned: 'Not applied', todo: 'For a developer' };


/** Whether a run has anything to prove: an Apply that changed or tried to change something (never a preview). */
export const hasProof = (steps: readonly SetupStep[], preview: boolean) => !preview && steps.some(step => step.status === 'done' || step.status === 'failed');

export function setupProof(input: SetupProofInput): string {
  // Pega's own messages and typed names: the server's host, addresses, emails and credentials hidden, Markdown escaped.
  const line = (text: string) => mdText(text, input.known);
  const at = input.at ?? new Date();
  const counts = (status: SetupStep['status']) => input.steps.filter(step => step.status === status).length;
  const errors = input.issues.filter(issue => issue.severity === 'error');
  const warnings = input.issues.filter(issue => issue.severity === 'warning');
  const lines = [
    `# Set up in Pega: ${line(input.designName) || 'design'}`,
    '',
    `Made by Formfetti on ${at.toISOString().replace('T', ' ').slice(0, 16)} UTC, from the run's own results (nothing was read again). ${SHARE_NOTE}`,
    '',
    `- Application: ${line(input.appAlias) || '(not named)'}`,
    `- Case type class: ${line(input.className) || '—'}`,
    `- View: ${line(input.viewName) || '—'}${input.flowActionName && input.flowActionName !== input.viewName ? ` (flow action ${line(input.flowActionName)})` : ''}`,
    `- Branch for new rules: ${line(input.branch) || '—'}`,
    `- Component: ${line(input.componentKey)}`,
    `- Result: ${counts('done')} done, ${counts('failed')} failed, ${counts('skipped')} skipped${counts('todo') ? `, ${counts('todo')} for a developer` : ''}${counts('planned') ? `, ${counts('planned')} not applied` : ''}.`,
    '',
    '## What changed, and what Pega read back',
    '',
    "Each change was made with Pega's own authoring tool, signed in as you. After each write the rule was read back and compared with what was sent; the note says what matched.",
    '',
  ];
  for (const step of input.steps) {
    const detail = step.detail.includes('\n') ? `\n\n\`\`\`\n${mdCode(step.detail, input.known)}\n\`\`\`` : ` ${line(step.detail)}`;
    lines.push(`- **${STATUS[step.status]}: ${line(step.label)}.**${detail}`);
  }
  lines.push('', "## The studio's checks on the design", '');
  if (!input.issues.length) lines.push('No problems found on the design when Set up ran.');
  else {
    lines.push(`${errors.length} must-fix, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}, ${input.issues.length - errors.length - warnings.length} note${input.issues.length - errors.length - warnings.length === 1 ? '' : 's'} on the design when Set up ran.`, '');
    for (const issue of [...errors, ...warnings, ...input.issues.filter(item => item.severity === 'info')]) lines.push(`- ${issue.severity === 'error' ? 'Must fix' : issue.severity === 'warning' ? 'Warning' : 'Note'}: ${line(issue.title)}. ${line(issue.fix)}`);
  }
  lines.push(
    '',
    '## Still to check by hand',
    '',
    "- Open a case in Pega's Work Portal and work the step: the values you enter should be saved on the case.",
    "- Run in Pega (the studio's runner) shows the step on Pega's React SDK; its accessibility check and readability notes test the step as drawn there.",
    "- Pega's own guardrail warnings and compliance score stay in Pega (App Studio and Dev Studio); this file does not read them.",
  );
  return `${lines.join('\n')}\n`;
}
