// After a Field published from one of your own components: show a case property with it in one of Pega's own step
// views (Display as), so Pega keeps drawing the form and only that field is yours (2026-12-09). Preview first, then
// apply in a branch the person names; Pega's authoring tool does the writing (pega-setup.ts placeFieldInPega).
import { useState } from 'react';
import { Eye, Loader2, Wand2 } from 'lucide-react';
import { HOSTED } from './HostedGate';
import { HelperPairing, useSetupHelper } from './HelperPairing';
import { loadConfig } from './PegaConnect';
import { setupApplicationLine } from './authoring-app';
import type { PegaPropertyType } from './custom-components';

export function PlaceField({ componentKey, publishedTo, property, pegaType, notify }: { componentKey: string; publishedTo?: { ruleset?: string; rulesetVersion?: string }; property: string; pegaType: PegaPropertyType; notify: (text: string, error?: boolean) => void }) {
  const pega = loadConfig();
  const [className, setClassName] = useState(pega.caseType ?? '');
  const [viewName, setViewName] = useState('');
  const [prop, setProp] = useState(property.replace(/^\./, ''));
  const [branch, setBranch] = useState('');
  const [busy, setBusy] = useState<'' | 'preview' | 'apply'>('');
  const [result, setResult] = useState<{ ok: boolean; text: string; applied: boolean } | null>(null);
  const [signIn, setSignIn] = useState('');
  const { helper, findHelper } = useSetupHelper(HOSTED);
  const missing = !pega.server ? 'Connect to Pega first.' : pega.pegaVersion !== '26.1' ? 'Needs Pega Infinity 26.1 or newer (Pega’s authoring tool).' : !className.trim() || !viewName.trim() || !prop.trim() ? 'Name the case type, the step’s view and the property.' : '';
  async function run(apply: boolean) {
    setBusy(apply ? 'apply' : 'preview'); setSignIn('');
    try {
      const setup = await import('./pega-setup');
      const client = HOSTED ? await import('./setup-helper-client') : null;
      const call = client ? client.helperAuthoring(pega.server, pega.appAlias) : setup.localAuthoring(pega.server, pega.appAlias);
      if (client && !await client.waitForSignIn(call, setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Sign in, then try again.');
      const out = await setup.placeFieldInPega(call, { className: className.trim(), viewName: viewName.trim(), property: prop.trim(), componentKey, publishedTo, pegaType, branch, apply });
      setResult({ ...out, applied: apply && out.ok });
      if (apply && out.ok) notify(`${componentKey} now shows .${prop.trim()} on ${viewName.trim()}.`);
    } catch (failure) { setResult({ ok: false, text: failure instanceof Error ? failure.message : String(failure), applied: false }); }
    finally { setBusy(''); }
  }
  if (HOSTED && helper !== 'paired') return <section className="pega-group"><div className="pega-group-head"><h3>Show it on a step</h3></div><HelperPairing helper={helper} findHelper={findHelper} /></section>;
  return <section className="pega-group" aria-label="Show it on a step">
    <div className="pega-group-head"><h3>Show it on a step</h3><span>Pega keeps its own form</span></div>
    <p className="field-help">Puts the property on one of Pega’s own step views with this component (Display as). A field already there keeps its place and settings; otherwise it is added at the end of the view’s Fields region. Preview first; the change goes into a branch you name.</p>
    <p className="field-help setup-app" role="note">{setupApplicationLine(pega.appAlias ?? '')}</p>
    <div className="field-row">
      <label className="field-label">Case type class<input value={className} placeholder="MyOrg-App-Work-CaseType" onChange={event => setClassName(event.target.value)} /></label>
      <label className="field-label">Step view<input value={viewName} placeholder="e.g. UpdateCookingDetails" onChange={event => { setViewName(event.target.value); setResult(null); }} /></label>
    </div>
    <div className="field-row">
      <label className="field-label">Property<input value={prop} onChange={event => { setProp(event.target.value); setResult(null); }} /></label>
      <label className="field-label">Branch<input value={branch} placeholder="An existing branch" onChange={event => setBranch(event.target.value.trim())} /></label>
    </div>
    {missing && <p className="field-help">{missing}</p>}
    {signIn && <p className="field-help" role="status">Pega's authoring tool needs you to sign in once per helper session. <a className="button secondary small" href={signIn} target="_blank" rel="noopener noreferrer">Sign in to Pega</a></p>}
    {result && <p className="field-help" role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    <div className="modal-footer">
      <button className="button secondary" disabled={!!busy || !!missing} onClick={() => void run(false)}>{busy === 'preview' ? <Loader2 size={15} className="spin" /> : <Eye size={15} />}Preview</button>
      <button className="button primary" disabled={!!busy || !!missing || !branch || !result?.ok || result.applied || /Nothing to change/.test(result.text)} title={!result?.ok ? 'Preview first' : !branch ? 'Name the branch' : undefined} onClick={() => void run(true)}>{busy === 'apply' ? <Loader2 size={15} className="spin" /> : <Wand2 size={15} />}Show it on the step</button>
    </div>
  </section>;
}
