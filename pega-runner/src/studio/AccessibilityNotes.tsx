import { useId, useState } from 'react';
import { AUDIT_STILL_CSS, AXE_EXCLUDE, AXE_OPTIONS, IMPACT_LABELS, auditFindings } from './a11y';
import type { AuditFinding } from './a11y';

/** axe-core (WCAG 2.0–2.2 A and AA plus the best practices in a11y.ts) over the step Pega draws in the runner, Pega's own
 *  fields and the studio's template alike (axe reads open shadow roots). A finding inside the template names the design's
 *  part (data-node-id); one outside it is Pega's own markup. Run when asked: axe is large and takes a moment. */
export async function auditStep(root: Element): Promise<AuditFinding[]> {
  const axe = (await import('axe-core')).default;
  const still = Object.assign(document.createElement('style'), { textContent: AUDIT_STILL_CSS });
  document.head.append(still);
  // Two frames for the paused animations to settle; a timer as well, as a tab in the background gets no frames.
  await new Promise(resolve => { requestAnimationFrame(() => requestAnimationFrame(resolve)); setTimeout(resolve, 200); });
  try {
    const result = await axe.run({ include: [root], exclude: AXE_EXCLUDE.map(selector => [selector]) } as never, { ...AXE_OPTIONS, elementRef: true } as never);
    return auditFindings(result as never, 'runner', node => node.element?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? '');
  } finally { still.remove(); }
}

/** One line per finding, for the list and the console. */
export function findingLine(finding: AuditFinding): string {
  const where = finding.nodeId ? 'in a part of the design' : "outside the design's parts";
  return `${IMPACT_LABELS[finding.impact]}: ${finding.title} (${where}${finding.count > 1 ? `, ${finding.count} places` : ''}). ${finding.fix}`;
}

/** "Check accessibility" next to "Check readability": a summary line and the findings in a collapsed region. */
export function AccessibilityNotes({ getRoot }: { getRoot: () => Element | null }) {
  const [findings, setFindings] = useState<AuditFinding[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const regionId = useId();
  async function check() {
    const root = getRoot();
    if (!root) return;
    setBusy(true); setError('');
    try { setFindings(await auditStep(root)); }
    catch (failure) { setFindings(null); setError(`The accessibility check could not run: ${failure instanceof Error ? failure.message : String(failure)}`); }
    finally { setBusy(false); }
  }
  const label = !findings ? '' : findings.length === 0 ? 'Accessibility: no problems found' : `Accessibility: ${findings.length} ${findings.length === 1 ? 'problem' : 'problems'}`;
  return (
    <div className='sr-readability'>
      <div className='sr-readability-bar'>
        <button type='button' onClick={() => void check()} disabled={busy}>{busy ? 'Checking…' : 'Check accessibility'}</button>
        {/* Always there, so screen readers announce the text when it arrives. */}
        <span className={findings?.length ? 'sr-readability-summary has-notes' : 'sr-readability-summary'} role='status' aria-live='polite'>{label}</span>
        {findings && findings.length > 0 && (
          <button type='button' className='sr-readability-toggle' aria-expanded={open} aria-controls={regionId} onClick={() => setOpen(value => !value)}>
            {open ? 'Hide details' : 'Show details'}
          </button>
        )}
      </div>
      {error && <p className='sr-error' role='alert'>{error}</p>}
      {findings && findings.length > 0 && open && (
        <div id={regionId} role='region' aria-label='Accessibility problems'>
          <ul>{findings.map(finding => <li key={finding.id} className='sr-warn'>{findingLine(finding)} <a href={finding.help} target='_blank' rel='noopener noreferrer' aria-label={`About the rule: ${finding.title}`}>Rule</a></li>)}</ul>
          <p className='sr-hint'>Checked with axe-core: WCAG 2.2 A and AA and the best practices a form can fail on. Automated checks find some problems, not all: try the step with the keyboard and a screen reader too.</p>
        </div>
      )}
    </div>
  );
}
