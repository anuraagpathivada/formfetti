// The online studio's setup helper (server/setup-helper.ts), shared by Set up in Pega, Explain the Pega application and
// the AI's grounding: finds the helper on this computer and pairs with the one-time code it shows.
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { HELPER_FILE, helperHello, helperStatus, pairHelper } from './setup-helper-client';

export type HelperState = 'checking' | 'absent' | 'unpaired' | 'locked' | 'paired';

/** Where the helper stands (online only; `enabled` false = the local studio, which needs no helper). */
export function useSetupHelper(enabled: boolean) {
  const [helper, setHelper] = useState<HelperState>(enabled ? 'checking' : 'paired');
  const [java, setJava] = useState<number | null>(null);
  const findHelper = async () => {
    setHelper('checking');
    const hello = await helperHello();
    if (!hello) return setHelper('absent');
    const status = await helperStatus();
    if (status) { setJava(status.java); return setHelper('paired'); }
    setHelper(hello.pairing ? 'unpaired' : 'locked');
  };
  useEffect(() => { if (enabled) void findHelper(); }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { helper, java, setJava, findHelper };
}

/** The steps to start and pair the helper, for every state but 'paired'. */
export function HelperPairing({ helper, findHelper }: { helper: HelperState; findHelper: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [pairError, setPairError] = useState('');
  async function pairNow() {
    setPairError('');
    try { await pairHelper(code); setCode(''); await findHelper(); } catch (failure) { setPairError(failure instanceof Error ? failure.message : String(failure)); }
  }
  return <>
    {helper === 'checking' && <p className="field-help"><Loader2 size={13} className="spin" /> Looking for the setup helper on this computer…</p>}
    {helper === 'absent' && <ol className="field-help setup-helper-steps">
      <li><a href={HELPER_FILE} download="setup-helper.mjs">Download setup-helper.mjs</a>. It needs Node 22 or newer (nodejs.org); it fetches Pega's tool, and Java if this computer has none, by itself the first time.</li>
      <li>Open Terminal (Mac) or PowerShell (Windows) in the folder you downloaded it to, run <code>node setup-helper.mjs</code> and keep the window open. Start it with <code>PEGA_AUTHORING_CLIENT_ID</code> set to the client ID of your Pega's OAuth client for the authoring tool (see Pega-side setup).</li>
      <li>If your browser asks whether this site may reach apps on this device, allow it. Then <button className="link-button" onClick={() => void findHelper()}>check again</button>.</li>
    </ol>}
    {helper === 'locked' && <p className="field-help">The helper stopped pairing (already paired with another tab, or too many wrong codes). Restart it (Ctrl+C, then <code>node setup-helper.mjs</code>) and <button className="link-button" onClick={() => void findHelper()}>check again</button>.</p>}
    {helper === 'unpaired' && <div className="field-row">
      <label className="field-label">Pairing code shown by the helper<input value={code} placeholder="ABCD-EFGH" autoComplete="off" onChange={event => setCode(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && code.trim()) void pairNow(); }} /></label>
      <div className="field-label"><span>&nbsp;</span><button className="button secondary" disabled={!code.trim()} onClick={() => void pairNow()}>Pair</button></div>
    </div>}
    {pairError && <p className="field-help" role="alert" style={{ color: 'var(--destructive)' }}>{pairError}</p>}
  </>;
}
