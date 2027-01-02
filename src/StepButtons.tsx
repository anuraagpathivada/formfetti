// App pages → Step buttons: the exported app's own words on each step's Submit button, and whether "Back to the case"
// shows (community research R6; forum t/13426 and t/13840: Pega's own Go and Submit are "prescribed elements of the
// design system", so in Pega they stay as they are). Exported app only: nothing here reaches Pega.
import { MAX_SUBMIT_LABEL, flowSteps, withStepButtons } from './flow';
import type { CaseFlow } from './flow';

export default function StepButtons({ flow, commit }: { flow: CaseFlow; commit: (flow: CaseFlow) => void }) {
  const steps = flowSteps(flow);
  if (!steps.length) return null;
  return <div className="flow-page flow-page-v2 step-buttons">
    <div className="flow-page-head"><b>Step buttons</b><small>Exported app only. The words on each step's Submit button, and whether "Back to the case" shows. In Pega, the Work Portal keeps Pega's own buttons (Pega's forum answers call them prescribed elements of the design system, forum t/13426).</small></div>
    <table className="step-buttons-table">
      <thead><tr><th scope="col">Step</th><th scope="col">Submit button says</th><th scope="col">Back to the case</th></tr></thead>
      <tbody>
        {steps.map(({ stage, step }) => <tr key={step.id}>
          <th scope="row">{stage.name} › {step.name}</th>
          <td><input aria-label={`Submit button for ${step.name}`} maxLength={MAX_SUBMIT_LABEL} placeholder="Submit" value={step.submitLabel ?? ''}
            onChange={event => commit(withStepButtons(flow, step.id, { submitLabel: event.target.value }))} /></td>
          <td><label className="check-label"><input type="checkbox" aria-label={`Show Back to the case on ${step.name}`} checked={!step.hideBack} onChange={event => commit(withStepButtons(flow, step.id, { hideBack: !event.target.checked }))} />Shown</label></td>
        </tr>)}
      </tbody>
    </table>
    <p className="field-help">An approval step keeps the Approve and Reject words Pega sends. Keep the words short and say what happens: "Send claim", "Approve payout".</p>
  </div>;
}
