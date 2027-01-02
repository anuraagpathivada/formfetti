// ⌘K "Explain the Pega application": what the connected application holds, before you redesign it (src/pega-overview.ts).
// Local studio: Pega's authoring tool runs in the dev server; online: in the setup helper on this computer, as Set up does.
import { useState } from 'react';
import { ChevronDown, Copy, Loader2, ScanSearch } from 'lucide-react';
import { HOSTED } from './HostedGate';
import { HelperPairing, useSetupHelper } from './HelperPairing';
import { loadConfig } from './PegaConnect';
import { MODERNIZATION_ASSISTANT, describeApplication, explainApplication, explainCaseType } from './pega-overview';
import type { AppSummary } from './pega-overview';
import { localAuthoring } from './pega-setup';
import type { AuthoringCall } from './pega-setup';
import { helperAuthoring, waitForSignIn } from './setup-helper-client';

export function PegaOverview({ notify }: { notify: (text: string, error?: boolean) => void }) {
  const [app, setApp] = useState<AppSummary | null>(null);
  const [busy, setBusy] = useState(false);
  // The case type being read in depth (its className), one at a time.
  const [reading, setReading] = useState('');
  const [error, setError] = useState('');
  const [signIn, setSignIn] = useState('');
  const pega = loadConfig();
  const { helper, findHelper } = useSetupHelper(HOSTED);
  const problem = !pega.server ? 'Connect to Pega first.' : pega.pegaVersion !== '26.1' ? 'Needs Pega Infinity 26.1 or newer (Pega’s authoring tool).' : '';
  const tool = (): AuthoringCall => HOSTED ? helperAuthoring(pega.server, pega.appAlias) : localAuthoring(pega.server, pega.appAlias);
  if (HOSTED && helper !== 'paired') return <div className="pega-connect pega-overview">
    <p className="field-help">Reading the application is done by Pega's own Infinity Authoring tool, signed in as you. It runs on your computer, so the online studio uses a small helper there (the same one Set up in Pega uses).</p>
    <HelperPairing helper={helper} findHelper={findHelper} />
  </div>;
  async function run() {
    setBusy(true); setError(''); setApp(null);
    try {
      const call = tool();
      if (HOSTED && !await waitForSignIn(call, setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Sign in, then read the application again.');
      setApp(await explainApplication(call));
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  async function open(className: string) {
    setReading(className); setError('');
    try {
      const detail = await explainCaseType(tool(), className);
      setApp(current => current && { ...current, caseTypes: current.caseTypes.map(item => item.className === className ? { ...item, detail } : item) });
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setReading(''); }
  }
  async function copy() {
    if (!app) return;
    try { await navigator.clipboard.writeText(describeApplication(app).join('\n')); notify('Overview copied.'); } catch { notify('Copying is blocked here; select the text instead.', true); }
  }
  return <div className="pega-connect pega-overview">
    <p className="field-help">Reads the application you are connected to (nothing is changed){HOSTED ? ', through the setup helper' : ''}: its description and case types, as Pega's own explain skill does. Open a case type to read its step views (and whether they already use a studio form), flows, fields and data pages.</p>
    {problem && <p className="field-help" role="alert">{problem}</p>}
    <div className="modal-footer">
      {app && <button className="button secondary" onClick={() => void copy()}><Copy size={15} />Copy as text</button>}
      <button className="button primary" disabled={busy || !!reading || !!problem} onClick={() => void run()}>{busy ? <Loader2 size={15} className="spin" /> : <ScanSearch size={15} />}{app ? 'Read again' : 'Read the application'}</button>
    </div>
    {busy && <p className="field-help" role="status">Starting Pega’s authoring tool…</p>}
    {signIn && <p className="field-help" role="status">Pega's authoring tool needs you to sign in once per helper session. <a className="button secondary small" href={signIn} target="_blank" rel="noopener noreferrer">Sign in to Pega</a> With single sign-on it goes straight through; reading continues by itself.</p>}
    {error && <p className="field-help" role="alert" style={{ color: 'var(--destructive)' }}>{error}</p>}
    {app && <div className="overview-body">
      <h3>{app.label} <small>{app.version}</small></h3>
      {app.description && <p>{app.description}</p>}
      {(app.builtOn.length > 0 || app.candidates.dataObjects !== undefined || app.candidates.personas !== undefined) && <p className="field-help">{[app.builtOn.length ? `Built on ${app.builtOn.join(', ')}` : '', app.candidates.dataObjects !== undefined ? `${app.candidates.dataObjects} data objects` : '', app.candidates.personas !== undefined ? `${app.candidates.personas} personas` : ''].filter(Boolean).join(' · ')}</p>}
      {app.problems.map(text => <p key={text} className="field-help" role="alert">{text}</p>)}
      {app.caseTypes.map(item => <section key={item.className} className="pega-group">
        <div className="pega-group-head"><h3>{item.label}</h3><span className="mono">{item.className}{item.prefix ? ` · ${item.prefix}` : ''}{item.canCreate === false ? ' · not started directly' : ''}</span></div>
        {!item.detail && <button className="button ghost small" disabled={!!reading || busy} onClick={() => void open(item.className)}>{reading === item.className ? <Loader2 size={14} className="spin" /> : <ChevronDown size={14} />}Read its step views, flows, fields and data pages</button>}
        {item.detail && <>
          <p className="field-help">{item.detail.flows} flows · {item.detail.fields} fields · {item.detail.dataPages} data pages · {item.detail.views.filter(view => view.studio).length} of {item.detail.views.length} step views use a studio form</p>
          {item.detail.views.length > 0 && <table className="overview-views"><thead><tr><th scope="col">Step view</th><th scope="col">Template</th></tr></thead><tbody>
            {item.detail.views.map(view => <tr key={view.name}><td>{view.label} <small className="mono">{view.name}</small></td><td className={view.studio ? 'studio-form' : ''}>{view.studio ? `Studio form ${view.template}` : view.template || 'Pega default'}</td></tr>)}
          </tbody></table>}
          {item.detail.readiness && <div className="overview-readiness">
            <p className="field-help"><strong>Constellation readiness</strong> (properties of this case type): {item.detail.readiness.length ? `${item.detail.readiness.length} to look at.` : 'nothing found: no Page Group, Value List, Value Group or Percentage property of its own.'} For sections, flow actions and activities use Pega's <a href={MODERNIZATION_ASSISTANT} target="_blank" rel="noreferrer">Constellation Modernization Assistant</a>.</p>
            {item.detail.readiness.length > 0 && <ul>{item.detail.readiness.map(note => <li key={note.property}><span className="mono">.{note.property}</span> ({note.mode}): {note.note} <a href={note.source} target="_blank" rel="noreferrer">Pega's docs</a></li>)}</ul>}
          </div>}
          {item.detail.problems.map(text => <p key={text} className="field-help" role="alert">{text}</p>)}
        </>}
      </section>)}
    </div>}
  </div>;
}
