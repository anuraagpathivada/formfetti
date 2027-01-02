// What a publish does in Pega, shown in every publish dialog: the kind, warnings before replacing a component key,
// what changes for fields, and the one confirm tick. All decisions come from publishPlan (src/publish-kinds.ts).
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { FIRST_COMPARE_TEXT, bindingLabels, lastPublishedText, noRecordNote } from './publish-kinds';
import type { PublishPlan, PublishRecord } from './publish-kinds';
import { splitLintReport } from './pega';

/** Remembers which warnings were confirmed: a new key or new warnings ask again. ok = nothing to confirm or confirmed. */
export function useConfirm(token: string) {
  const [confirmed, setConfirmed] = useState('');
  return { token, checked: !!token && confirmed === token, ok: !token || confirmed === token, set: (on: boolean) => setConfirmed(on ? token : '') };
}
export type Confirm = ReturnType<typeof useConfirm>;

/** "Publishes as: Form template" with the reason. */
export function PublishesAs({ kind, reason }: { kind: string; reason: string }) {
  return <p className="field-help publishes-as">Publishes as: <b>{kind}</b> <span>— {reason}</span></p>;
}

/** The change list of one republish: field labels only (Pega's setting names stay in a tooltip). properties (node id →
 * Pega property) tells equal labels apart. `since` names the earlier release when this is a new …V2/…V3 release. */
export function ChangeList({ plan, properties, since }: { plan: PublishPlan; properties?: Record<string, string>; since?: string }) {
  const changes = plan.changes;
  if (!changes) return null;
  const heading = since ? `Changes since ${since}` : 'What will change in Pega';
  if (changes.firstCompare) return <p className="field-help"><b>{heading}:</b> {FIRST_COMPARE_TEXT}. This component was published before the studio kept a list of its fields.</p>;
  const { kept, added, removed } = changes;
  if (!kept.length && !added.length && !removed.length) return <p className="field-help"><b>{heading}:</b> nothing to compare: the component itself holds no field bindings (fields set with Pega's gear stay on the view).</p>;
  const all = [...kept, ...added, ...removed];
  const labels = bindingLabels(all, properties);
  const rows = all.map((binding, index) => ({ binding, label: labels[index], state: index < kept.length ? 'k' : index < kept.length + added.length ? 'a' : 'r' }));
  return <div className="field-help publish-changes"><b>{heading}</b>
    <ul>
      {rows.map(({ binding, label, state }) => <li key={`${state}${binding.setting}`} title={`Setting ${binding.setting}`}>{
        state === 'k' ? <>Keeps its binding: {label}</>
          : state === 'a' ? <>New: {label}. May need a Pega property: save the view once in App Studio, or use Set up in Pega (not yet verified on a live server).</>
          : <>Removed: {label}. Its old value stays in the view (App Studio keeps it when you pick the template), and Pega still reads that property for the step: a leftover list setting made the step fail to load (live 2026-11-28). Set up in Pega rewrites the view's settings without it.</>
      }</li>)}
    </ul>
  </div>;
}

/** Everything to know before replacing a component in Pega, plus the confirm tick when something needs one. Without
 * `confirm` (a run of several components) the warnings and the one tick are shown by RunConfirm instead. `checking`
 * hides the record-based parts (warnings, tick, change list, last published) while the release check is still asking
 * Pega which key will be published: they may change with its answer. */
export function PublishNotes({ componentKey, record, plan, designNames, mismatch, notes = [], confirm, disabled, edited, properties, since, checking, editing }: {
  componentKey: string; record?: PublishRecord; plan: PublishPlan; designNames: Record<string, string>;
  mismatch?: string | null; notes?: readonly string[]; confirm?: Confirm; disabled?: boolean;
  /** The name was typed by the person (not a suggestion): say when there is no record to compare with. */
  edited?: boolean; properties?: Record<string, string>;
  /** The earlier release key when the sheet has just bumped to a new release: words the change list and last
   * published line against that earlier record. */
  since?: string;
  /** The release check is running: no same-key warning, tick, change list or last published line yet. */
  checking?: boolean;
  /** The name is being edited on step 2: the typed key has not been checked yet, so its record-based warnings, change
   * list, last published line and replace tick wait until Continue (only a Used for mismatch tick shows). */
  editing?: boolean;
}) {
  const quiet = checking || editing;
  const warnings = confirm && !quiet ? plan.conflicts.map(conflict => conflict.message) : [];
  const noRecord = quiet ? null : noRecordNote(componentKey, record, { edited });
  return <div className="publish-notes">
    {mismatch && <p className="field-help publish-mismatch" role={confirm?.token && !checking ? 'alert' : undefined}>{mismatch}</p>}
    {warnings.length > 0 && <div className="field-help publish-block" role="alert">{warnings.map(text => <p key={text}>{text}.</p>)}</div>}
    {!quiet && record && !plan.conflicts.length && <p className="field-help">{lastPublishedText(since ?? componentKey, record, designNames)}</p>}
    {noRecord && <p className="field-help">{noRecord}</p>}
    {!quiet && <ChangeList plan={plan} properties={properties} since={since} />}
    {notes.map(text => <p key={text} className="field-help">{text}</p>)}
    {!checking && confirm?.token && <label className="check-label gate-override"><input type="checkbox" disabled={disabled} checked={confirm.checked} onChange={event => confirm.set(event.target.checked)} /> {warnings.length ? 'Replace it anyway' : 'Publish anyway'}</label>}
  </div>;
}

/** The one confirm tick of a run of several components: every warning listed by key, then 'Replace these N components
 * anyway' (N = components with a warning). With no warnings but a confirm token (a Used for mismatch): 'Publish anyway'. */
export function RunConfirm({ items, confirm, disabled }: { items: readonly { key: string; plan: PublishPlan }[]; confirm: Confirm; disabled?: boolean }) {
  if (!confirm.token) return null;
  const warned = items.filter(item => item.plan.conflicts.length);
  const count = warned.length;
  return <div className="publish-notes run-confirm">
    {count > 0 && <div className="field-help publish-block" role="alert">
      <p><b>Before replacing {count === 1 ? 'this component' : `these ${count} components`} in Pega:</b></p>
      <ul>{warned.flatMap(item => item.plan.conflicts.map(conflict => <li key={`${item.key}|${conflict.kind}`}><code>{item.key}</code>{
        // The messages start with the key: show it once, as code.
        conflict.message.startsWith(item.key) ? conflict.message.slice(item.key.length) : `: ${conflict.message}`}.</li>))}</ul>
    </div>}
    <label className="check-label gate-override"><input type="checkbox" disabled={disabled} checked={confirm.checked} onChange={event => confirm.set(event.target.checked)} /> {count === 0 ? 'Publish anyway' : count === 1 ? 'Replace this component anyway' : `Replace these ${count} components anyway`}</label>
  </div>;
}

/** What a run did: published lines (role status), failure lines (role alert) and the keys now in Pega. */
export interface RunOutcome { ok: string[]; failed: string[]; published: string[] }

/** The result of a run: what was published, then what failed with Pega's message and what was not tried. */
/** A failure, with Pega's lint report (when the publish lint stopped it) as a scrolling block of its own. */
function FailedLine({ line }: { line: string }) {
  const { text, report } = splitLintReport(line);
  if (!report) return <span style={{ whiteSpace: 'pre-wrap' }}>{text}</span>;
  return <>{text}<pre className="publish-lint" aria-label="Pega's lint report" tabIndex={0} style={{ margin: '6px 0 0', maxHeight: 240, overflow: 'auto', whiteSpace: 'pre', fontSize: 12, padding: 8, border: '1px solid var(--border)', borderRadius: 6, color: 'var(--foreground)', background: 'var(--muted)' }}>{report}</pre></>;
}

export function RunResultView({ result, busy }: { result: RunOutcome; busy: boolean }) {
  return <>
    {result.ok.length > 0 && <div className="field-help publish-result" role="status">{!busy && <CheckCircle2 size={15} />}<ul>{result.ok.map(line => <li key={line}>{line}</li>)}</ul></div>}
    {result.failed.length > 0 && <div className="field-help publish-result" role="alert" style={{ color: 'var(--destructive)' }}><ul>{result.failed.map(line => <li key={line}><FailedLine line={line} /></li>)}</ul></div>}
  </>;
}
