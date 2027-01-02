// App pages → Case page, when no design is picked: the built-in case page of the exported app. The Case cockpit
// (default) or the classic page; the cockpit's title property and header fields; a preview with sample data drawn by
// the same component the exported app ships (CaseCockpit.tsx).
import { useState } from 'react';
import CaseCockpit from './CaseCockpit';
import { COCKPIT_CSS, MAX_FIELDS, parseFields, propertyName, settingsProblems } from './cockpit';
import { cockpitChosen } from './flow';
import type { CaseFlow } from './flow';

/** A made-up case of this flow for the preview: its own stage names, the set fields with sample text, open at the
 *  second stage, a short history in Pega's own sentences (as Pega 26.1.1 writes them). */
export function sampleCase(flow: CaseFlow) {
  const names = flow.stages.filter(stage => !stage.alternate).map(stage => stage.name).slice(0, 5);
  const stages = (names.length ? names : ['Submission', 'Review', 'Resolution']).map((name, index) => ({ ID: `PRIM${index}`, name, type: 'Primary' }));
  const hour = 3600_000;
  const start = Date.now() - 26 * hour;
  const at = (offset: number) => new Date(start + offset).toISOString();
  const current = Math.min(1, stages.length - 1);
  const fields = parseFields(flow.casePage?.fields);
  const title = propertyName(flow.casePage?.title ?? '');
  const content: Record<string, unknown> = { pyID: 'C-1001', ...(title ? { [title]: `Sample ${flow.name || 'case'}` } : {}) };
  for (const field of fields) content[field.property.split('.')[0]] = field.property.includes('.') ? { [field.property.split('.').slice(1).join('.')]: `Sample ${field.label.toLowerCase()}` } : `Sample ${field.label.toLowerCase()}`;
  if (!fields.length) Object.assign(content, { CustomerName: 'Alex Morgan', Amount: 1250, Priority: 'High' });
  const step = flow.stages.flatMap(stage => stage.steps)[0]?.name ?? 'Review details';
  return {
    info: {
      ID: 'ORG-APP-WORK C-1001', businessID: 'C-1001', caseTypeName: flow.name || 'Case', status: 'Open', stageID: stages[current].ID,
      createTime: at(0), createdBy: 'alex.morgan', lastUpdateTime: at(25 * hour),
      stages: stages.map((stage, index) => ({ ...stage, visited_status: index < current ? 'completed' : index === current ? 'active' : 'future', ...(index <= current ? { entryTime: at(index * 5 * hour) } : {}) })),
      assignments: [{ ID: 'ASSIGN-WORKLIST C-1001!FLOW', name: step, canPerform: true }],
      content,
    },
    history: [
      { pxTimeCreated: at(0), pyPerformer: 'Alex Morgan', pyMessageKey: 'Item created.' },
      { pxTimeCreated: at(1000), pyPerformer: 'Alex Morgan', pyMessageKey: 'Assigned to Alex Morgan to "complete task" ' },
      { pxTimeCreated: at(5 * hour - 2000), pyPerformer: 'Alex Morgan', pyMessageKey: `Assignment to "complete task" completed by performing a "${step}".` },
      ...(current > 0 ? [{ pxTimeCreated: at(5 * hour), pyPerformer: 'Alex Morgan', pyMessageKey: `Case moved from ${stages[0].name} to ${stages[current].name} via automatic stage transition.` }] : []),
      { pxTimeCreated: at(25 * hour), pyPerformer: 'Sam Lee', pyMessageKey: 'Assigned to Sam Lee to "complete task" ' },
    ],
    pulse: [{ ID: 'P1', message: 'Photos are attached. Please call me if anything is missing.', postedByUser: { name: 'Alex Morgan' }, postedTime: at(26 * hour - 600_000) }],
    attachments: [{ ID: 'A1', name: 'front-bumper.jpg', createdByName: 'Alex Morgan', createTime: at(26 * hour - 900_000) }],
  };
}

export const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function CockpitSetup({ flow, commit, makeEditable }: { flow: CaseFlow; commit: (flow: CaseFlow) => void; makeEditable?: () => void }) {
  const [preview, setPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const settings = flow.casePage ?? {};
  const layout = cockpitChosen(flow) ? 'cockpit' : 'classic';
  const set = (next: NonNullable<CaseFlow['casePage']>) => commit({ ...flow, casePage: { ...settings, ...next }, updatedAt: Date.now() });
  const problems = settingsProblems(settings);
  return <div className="cockpit-setup">
    <div className="flow-page-source" role="radiogroup" aria-label="Ready-made case page">
      {([['cockpit', 'Case cockpit', 'Title, status, the stage track, what is waiting, history by day, files and Pulse.'], ['classic', 'Simple lists', 'Lists of stages, tasks, history and Pulse, as exported apps had before.']] as const).map(([value, name, about]) =>
        <label key={value} className={layout === value ? 'on' : ''}><input type="radio" name={`cockpit-layout-${flow.id}`} checked={layout === value} onChange={() => set({ layout: value })} />
          <span><b>{name}</b><small>{about}</small></span></label>)}
    </div>
    {layout === 'cockpit' && <>
      <label className="field-label">Title property
        <input maxLength={200} value={settings.title ?? ''} placeholder=".ClaimTitle (empty: a summary property ending in Title, else the case ID)" onChange={event => set({ title: event.target.value })} />
      </label>
      <label className="field-label">Header fields (up to {MAX_FIELDS}, one per line)
        <textarea rows={4} maxLength={2000} value={settings.fields ?? ''} placeholder={'Policy | .PolicyNumber\n.IncidentDate\n(empty: the properties of the case type\'s Summary view)'} onChange={event => set({ fields: event.target.value })} />
      </label>
      <p className="field-help">Values come from what Pega returns for the case: the properties of the case type's Summary view (pyCaseSummary). A property the Summary view does not hold shows "—": add it to that view in App Studio.</p>
      {problems.map(problem => <p key={problem} className="account-error" role="alert">{problem}</p>)}
      <div className="cockpit-actions">
        <button className="button ghost small" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview with sample data'}</button>
        {makeEditable && !confirming && <button className="button ghost small" onClick={() => setConfirming(true)}>Make it editable…</button>}
      </div>
      {makeEditable && confirming && <div className="cockpit-confirm" role="group" aria-label="Make the case page editable">
        <p className="field-help">This starts a Case page design with the same kinds of parts as the cockpit (case header with its stages, what is waiting, history, Pulse and files) and the header fields above. It replaces the cockpit in this app; pick Ready-made again to go back.</p>
        <span className="cockpit-actions"><button className="button primary small" onClick={() => { setConfirming(false); makeEditable(); }}>Start the design</button><button className="button ghost small" onClick={() => setConfirming(false)}>Cancel</button></span>
      </div>}
      {preview && <div className="cockpit-preview">
        <style>{COCKPIT_CSS}</style>
        <p className="field-help">Sample data: a real case shows its own values, stages, history and files.</p>
        <CaseCockpit {...sampleCase(flow)} settings={settings} when={when} onOpen={() => undefined} onPost={async () => undefined} onUpload={async () => undefined} />
      </div>}
    </>}
  </div>;
}
