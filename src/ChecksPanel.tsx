import { useState } from 'react';
import { UNSLOP_CREDIT } from './ai-look';
import { Accessibility, AlertOctagon, BellOff, Bell, CheckCircle2, ChevronDown, ChevronRight, Info, Loader2, ShieldCheck, TriangleAlert, Wand2 } from 'lucide-react';
import { IMPACT_LABELS, TARGET_LABELS, severityOf } from './a11y';
import type { AuditFinding, AuditTarget } from './a11y';
import { SectionHead } from './SectionHead';
import { rules, summarize } from './guidelines';
import type { Issue, Severity } from './guidelines';
import { writeStoredJson } from './storage';

const DISABLED_KEY = 'constellation-studio.checks.disabled';
export function loadDisabledRules(): string[] {
  try { const value = JSON.parse(localStorage.getItem(DISABLED_KEY) ?? '[]'); return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []; }
  catch { return []; }
}
export function saveDisabledRules(ids: string[]) { writeStoredJson(DISABLED_KEY, ids); }

export const severityIcon = { error: AlertOctagon, warning: TriangleAlert, info: Info } as const;
const severityLabel: Record<Severity, string> = { error: 'Errors', warning: 'Warnings', info: 'Tips' };
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function IssueCard({ issue, nodeName, onSelect, onFix, compact }: { issue: Issue; nodeName?: string; onSelect?: () => void; onFix: () => void; compact?: boolean }) {
  const Icon = severityIcon[issue.severity];
  return <div className={`issue-card issue-${issue.severity}`}>
    <button className="issue-head" onClick={onSelect} disabled={!onSelect} title={onSelect ? 'Select the component' : undefined}>
      <Icon size={15} /><span><b>{issue.title}</b>{nodeName && <small>{nodeName}</small>}</span>
    </button>
    {!compact && <p>{issue.message}</p>}
    <p className="issue-fix"><b>How to fix:</b> {issue.fix}</p>
    <div className="issue-actions">
      {issue.autofix && <button className="button secondary small" onClick={onFix}><Wand2 size={13} />{issue.autofix.label}</button>}
      {issue.docs && <a href={issue.docs} target="_blank" rel="noreferrer noopener" title={issue.docs.includes('heydamir/unslop') ? UNSLOP_CREDIT : undefined}>{issue.docs.includes('heydamir/unslop') ? 'From unslop' : 'Guideline'}</a>}
    </div>
  </div>;
}

/** Left-panel list of every guideline issue in the design. */
export function ChecksPanel({ issues, names, disabled, setDisabled, onSelect, onFix, onFixAll, docked = false }: {
  /** In the new layout's dock: nothing to fix is one line, without the filter and its zeros. */
  docked?: boolean;
  issues: Issue[]; names: Record<string, string>; disabled: string[]; setDisabled: (ids: string[]) => void;
  onSelect: (nodeId: string) => void; onFix: (issue: Issue) => void; onFixAll: () => void;
}) {
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const [showRules, setShowRules] = useState(false);
  const counts = summarize(issues);
  const fixable = issues.filter(issue => issue.autofix).length;
  const shown = issues.filter(issue => filter === 'all' || issue.severity === filter);
  return <div className="checks-panel">
    <div className={`checks-score ${counts.error ? 'has-errors' : counts.warning ? 'has-warnings' : 'clean'}`}>
      {counts.error ? <AlertOctagon size={20} /> : counts.warning ? <TriangleAlert size={20} /> : <ShieldCheck size={20} />}
      <div><b>{counts.error ? `${counts.error} error${counts.error > 1 ? 's' : ''} ${counts.error > 1 ? 'block' : 'blocks'} publishing` : counts.warning ? 'Ready to publish, with warnings' : 'Follows Pega guidelines'}</b>
        <small>Checked against Constellation, DX component and WCAG 2.1 AA guidance. Runs on every change.</small></div>
    </div>
    {(!docked || issues.length > 0) && <div className="segmented-control checks-filter" role="tablist">
      {(['all', 'error', 'warning', 'info'] as const).map(value => <button key={value} role="tab" aria-selected={filter === value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>
        {value === 'all' ? `All ${issues.length}` : `${severityLabel[value]} ${counts[value]}`}
      </button>)}
    </div>}
    {fixable > 0 && <button className="button primary checks-fixall" title="Fixes these in the design. Undo brings it back." onClick={onFixAll}><Wand2 size={15} />Apply {fixable} automatic fix{fixable > 1 ? 'es' : ''}</button>}
    {!shown.length && (!docked || issues.length > 0) && <p className="checks-empty"><CheckCircle2 size={18} />Nothing to show here.</p>}
    <div className="issue-list">{shown.map(issue => <IssueCard key={issue.id} issue={issue} nodeName={names[issue.nodeId]} onSelect={() => onSelect(issue.nodeId)} onFix={() => onFix(issue)} />)}</div>
    <button className="checks-rules-toggle" onClick={() => setShowRules(open => !open)}>{showRules ? <ChevronDown size={14} /> : <ChevronRight size={14} />}Rules ({rules.length - disabled.length} of {rules.length} on)</button>
    {showRules && <ul className="checks-rules">{rules.map(rule => {
      const off = disabled.includes(rule.id);
      const Icon = severityIcon[rule.severity];
      return <li key={rule.id} className={off ? 'rule-off' : ''}>
        <Icon size={13} className={`sev-${rule.severity}`} /><span><b>{rule.title}</b><small>{rule.category} · {rule.description}</small></span>
        <button title={off ? 'Turn this rule on' : 'Mute this rule'} aria-label={`${off ? 'Enable' : 'Mute'} ${rule.title}`} onClick={() => setDisabled(off ? disabled.filter(id => id !== rule.id) : [...disabled, rule.id])}>{off ? <BellOff size={14} /> : <Bell size={14} />}</button>
      </li>;
    })}</ul>}
  </div>;
}

/** Issues for one component, shown at the top of the inspector. */
export function NodeIssues({ issues, onFix, onOpen }: { issues: Issue[]; onFix: (issue: Issue) => void; onOpen: () => void }) {
  if (!issues.length) return null;
  return <section className="property-section node-issues"><SectionHead>Pega checks<button className="section-tag" onClick={onOpen}>All checks</button></SectionHead>
    {issues.map(issue => <IssueCard key={issue.id} issue={issue} compact onFix={() => onFix(issue)} />)}
  </section>;
}

/** Pre-publish gate: summarises issues; errors block publishing unless explicitly overridden. */
export function ChecksGate({ issues, override, setOverride, onReview, onFixAll, all = false }: { issues: Issue[]; override: boolean; setOverride: (value: boolean) => void; onReview: () => void; onFixAll: () => void; /** The publish sheet's step 1: every finding, tips too (UX round 2026-12-05). */ all?: boolean }) {
  const counts = summarize(issues);
  const fixable = issues.filter(issue => issue.autofix && issue.severity !== 'info').length;
  const top = all ? [...issues.filter(issue => issue.severity !== 'info'), ...issues.filter(issue => issue.severity === 'info')] : issues.filter(issue => issue.severity !== 'info').slice(0, 4);
  return <section className={`pega-group checks-gate ${counts.error ? 'gate-error' : counts.warning ? 'gate-warning' : 'gate-ok'}`}>
    <div className="pega-group-head"><b>{counts.error ? <AlertOctagon size={14} /> : counts.warning ? <TriangleAlert size={14} /> : <ShieldCheck size={14} />}</b><h3>Pega guideline checks</h3><span>{issues.length ? `${plural(counts.error, 'error')} · ${plural(counts.warning, 'warning')} · ${plural(counts.info, 'suggestion')}` : 'Nothing to fix'}</span></div>
    {counts.error + counts.warning === 0
      && !(all && counts.info) ? counts.info > 0 && <p className="field-help">{plural(counts.info, 'suggestion')} in the checks list.</p>
      : <ul className="gate-list">{top.map(issue => { const Icon = severityIcon[issue.severity]; return <li key={issue.id} data-rule={issue.rule} data-severity={issue.severity} className={`sev-${issue.severity}`}><Icon size={13} /><span><b>{issue.title}</b> {issue.message} {issue.fix}</span></li>; })}
        {!all && counts.error + counts.warning > top.length && <li className="gate-more">and {counts.error + counts.warning - top.length} more…</li>}</ul>}
    <div className="gate-actions">
      {fixable > 0 && <button className="button secondary small" onClick={onFixAll}><Wand2 size={13} />{all ? 'Fix them for me' : `Apply ${fixable} fix${fixable > 1 ? 'es' : ''}`}</button>}
      {counts.error + counts.warning > 0 && <button className="button secondary small" onClick={onReview}>Review the checks list</button>}
    </div>
    {counts.error > 0 && <label className="check-label gate-override"><input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} /> Publish anyway with {counts.error} error{counts.error > 1 ? 's' : ''} (not recommended; Pega may reject the component or users may be blocked)</label>}
  </section>;
}
export const gateBlocks = (issues: Issue[], override: boolean) => !override && issues.some(issue => issue.severity === 'error');

// ---- Accessibility audit (src/a11y.ts, src/a11y-run.ts) ------------------------------------------------------------
/** Guideline rules that fix what an axe rule finds on the same component. */
const FIXED_BY: Record<string, string[]> = { 'color-contrast': ['contrast', 'theme-contrast'], label: ['field-label'], 'select-name': ['field-label'], 'image-alt': ['image-alt'] };

export interface AuditState { running: boolean; at: number; findings: AuditFinding[]; notes: string[] }

/** The audit's findings per target, each with the component, what to do, and the studio's fix where it has one. */
export function AuditSection({ audit, run, issues, names, onSelect, onFix }: {
  audit: AuditState | null; run: () => void; issues: Issue[]; names: Record<string, string>; onSelect: (nodeId: string) => void; onFix: (issue: Issue) => void;
}) {
  const [target, setTarget] = useState<AuditTarget | 'all'>('all');
  const findings = audit?.findings ?? [];
  const targets = [...new Set(findings.map(item => item.target))];
  const shown = findings.filter(item => target === 'all' || item.target === target);
  const blocking = findings.filter(item => severityOf(item.impact) === 'error').length;
  return <section className="audit-section" aria-label="Accessibility audit">
    <div className="audit-head">
      <span><b>Accessibility audit</b><small>{audit?.at ? `${findings.length ? `${findings.length} finding${findings.length === 1 ? '' : 's'}${blocking ? `, ${blocking} serious` : ''}` : 'No WCAG problems found'} · ${new Date(audit.at).toLocaleTimeString()}` : 'WCAG 2.2 A and AA with axe-core, on what each target draws: the studio preview and Pega’s Constellation components.'}</small></span>
      <button className="button secondary small" disabled={audit?.running} onClick={run}>{audit?.running ? <Loader2 size={13} className="spin" /> : <Accessibility size={13} />}{audit?.at ? 'Run again' : 'Run audit'}</button>
    </div>
    {audit?.notes.map(note => <p key={note} className="field-help">{note}</p>)}
    {targets.length > 1 && <div className="segmented-control checks-filter" role="tablist">
      {(['all', ...targets] as const).map(value => <button key={value} role="tab" aria-selected={target === value} className={target === value ? 'active' : ''} onClick={() => setTarget(value)}>{value === 'all' ? `All ${findings.length}` : `${TARGET_LABELS[value]} ${findings.filter(item => item.target === value).length}`}</button>)}
    </div>}
    <div className="issue-list">{shown.map(item => {
      const fix = issues.find(issue => issue.nodeId === item.nodeId && issue.autofix && (FIXED_BY[item.rule] ?? []).includes(issue.rule));
      const Icon = severityIcon[severityOf(item.impact)];
      return <div key={item.id} className={`issue-card issue-${severityOf(item.impact)}`}>
        <button className="issue-head" onClick={item.nodeId ? () => onSelect(item.nodeId) : undefined} disabled={!item.nodeId} title={item.nodeId ? 'Select the component' : undefined}>
          <Icon size={15} /><span><b>{item.title}</b><small>{IMPACT_LABELS[item.impact]} · {TARGET_LABELS[item.target]}{item.nodeId ? ` · ${names[item.nodeId] ?? 'component'}` : ' · page'}{item.count > 1 ? ` · ${item.count} places` : ''}</small></span>
        </button>
        <p>{item.message}</p>
        <p className="issue-fix"><b>How to fix:</b> {item.fix}</p>
        <div className="issue-actions">
          {fix?.autofix && <button className="button secondary small" onClick={() => onFix(fix)}><Wand2 size={13} />{fix.autofix.label}</button>}
          <a href={item.help} target="_blank" rel="noreferrer noopener">Rule</a>
        </div>
      </div>;
    })}</div>
  </section>;
}
