// "Pega look": the case shown with Pega's own Constellation UI through Pega Web Embed (<pega-embed>), next to the
// SDK run ("Your design"). Attributes, methods and events as Pega documents them (src/studio/web-embed.ts has the
// links). The SDK is not started on this page: Pega's embed brings its own Constellation engine, and "Constellation
// applications support one web embed per page" (Creating web embed), so every new case reloads the page first.
import { useEffect, useRef, useState } from 'react';
import { AUTH_FAILURES, actionProblem, embedAttributes, webEmbedProblems } from '../../studio/web-embed';
import type { EmbedAction, WebEmbedConfig } from '../../studio/web-embed';
import type { RunnerConfig } from '../../studio/config-override';
import { HOSTED_RUNNER } from '../../studio/origins';

export type EmbedPhase = 'setup' | 'ready' | 'signin' | 'running' | 'done';

const PENDING_KEY = 'constellation-studio.embed-pending';
const SCRIPT_TIMEOUT_MS = 20000;

/** Loads pega-embed.js once (the snippet's <script src>; "The script tag must come before the <pega-embed> tag") and
 *  waits until the page knows the <pega-embed> element. */
let scriptLoad: Promise<void> | null = null;
export function loadEmbedScript(src: string, timeoutMs = SCRIPT_TIMEOUT_MS): Promise<void> {
  if (customElements.get('pega-embed')) return Promise.resolve();
  if (scriptLoad) return scriptLoad;
  scriptLoad = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`pega-embed.js did not define <pega-embed> within ${timeoutMs / 1000} s.`)), timeoutMs);
    const script = document.createElement('script');
    script.src = src;
    script.onerror = () => { window.clearTimeout(timer); reject(new Error(`pega-embed.js could not be loaded from ${src}.`)); };
    document.head.appendChild(script);
    customElements.whenDefined('pega-embed').then(() => { window.clearTimeout(timer); resolve(); });
  });
  scriptLoad.catch(() => { scriptLoad = null; });
  return scriptLoad;
}

function readPending(): EmbedAction | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null');
    sessionStorage.removeItem(PENDING_KEY);
    if (value?.action === 'createCase' && typeof value.caseTypeID === 'string') return { action: 'createCase', caseTypeID: value.caseTypeID };
    if (value?.action === 'openAssignment' && typeof value.assignmentID === 'string') return { action: 'openAssignment', assignmentID: value.assignmentID };
  } catch {
    /* no storage: the person clicks again */
  }
  return null;
}

interface Props {
  config: WebEmbedConfig;
  /** webEmbedConfig as written in sdk-config.json (to report values that were not accepted). */
  raw: any;
  runner: RunnerConfig;
  caseType: string;
  onPhase: (phase: EmbedPhase) => void;
}

export default function WebEmbedRun({ config, raw, runner, caseType: initialCaseType, onPhase }: Props) {
  const problems = webEmbedProblems(config, runner, raw, HOSTED_RUNNER);
  const host = useRef<HTMLDivElement>(null);
  const embed = useRef<HTMLElement | null>(null);
  const [kind, setKind] = useState<EmbedAction['action']>('createCase');
  const [caseType, setCaseType] = useState(initialCaseType);
  const [assignmentID, setAssignmentID] = useState('');
  const [phase, setPhase] = useState<EmbedPhase>(problems.length ? 'setup' : 'ready');
  const [error, setError] = useState('');
  const [reauth, setReauth] = useState(false);
  const [blocked, setBlocked] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => { if (initialCaseType) setCaseType(initialCaseType); }, [initialCaseType]);
  useEffect(() => onPhase(phase), [phase, onPhase]);

  // The page policy (runner-policy.cjs) is fixed when the page loads; say plainly what it stopped.
  useEffect(() => {
    const listen = (event: SecurityPolicyViolationEvent) => {
      if (event.disposition !== 'enforce') return;
      setBlocked(`The runner page did not allow ${event.blockedURI || 'a page'} (${event.effectiveDirective}). Reload the page: it takes the Pega server and webEmbedConfig into its policy when it loads. For an external identity provider, add the origin to webEmbedConfig.frameOrigins.`);
    };
    document.addEventListener('securitypolicyviolation', listen);
    return () => document.removeEventListener('securitypolicyviolation', listen);
  }, []);

  const start = async (action: EmbedAction) => {
    const problem = actionProblem(action);
    if (problem) { setError(problem); return; }
    // One web embed per page: a second case starts on a freshly loaded page.
    if (embed.current) {
      try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(action)); } catch { /* clicked again after the reload */ }
      window.location.reload();
      return;
    }
    setError('');
    setNote('');
    setPhase('signin');
    try {
      await loadEmbedScript(config.scriptUrl);
    } catch (reason: any) {
      setError(`${reason?.message ?? reason} Check webEmbedConfig.scriptUrl in pega-runner/sdk-config.json (the src of the snippet's <script> tag).`);
      setPhase('ready');
      return;
    }
    const element = document.createElement('pega-embed');
    for (const [name, value] of Object.entries(embedAttributes(config, runner, action, window.location.origin))) element.setAttribute(name, value);
    // Events in web embed (Pega's names).
    element.addEventListener('embedready', () => setPhase('running'));
    element.addEventListener('embedassignmentopened', () => setPhase('running'));
    element.addEventListener('embedprocessingend', () => setPhase('done'));
    element.addEventListener('embedcaseclosed', () => setPhase('done'));
    element.addEventListener('embedreauth', () => setReauth(true));
    element.addEventListener('embedauthfail', (event: Event) => {
      // Pega: "The details property of the event is a string describing the type of authentication failure."
      const reason = String((event as any).details ?? (event as CustomEvent).detail ?? '');
      setError(`Pega sign-in failed${reason ? ` (${reason})` : ''}. ${AUTH_FAILURES[reason] ?? 'Check the OAuth 2.0 client registration (client ID, redirect URI) and the authentication service.'}`);
      setPhase('ready');
    });
    embed.current = element;
    host.current?.appendChild(element);
    // deferLoad="true" + load(): Pega's documented way to set the attributes first, then load.
    (element as any).load?.();
  };

  // A case asked for before the reload is filled in, and waits for a click: Pega's sign-in window may open, and a
  // browser blocks a window opened without one (review 2026-12-21). The embed script is fetched when the page
  // opens, so the click goes straight to load() instead of waiting on the network first.
  useEffect(() => {
    if (problems.length) return;
    loadEmbedScript(config.scriptUrl).catch(() => { /* reported when the person clicks */ });
    const pending = readPending();
    if (pending) {
      if (pending.action === 'createCase') setCaseType(pending.caseTypeID); else { setKind('openAssignment'); setAssignmentID(pending.assignmentID); }
      setNote('Ready for the next case: click the button to start it.');
    }
  }, []);

  if (problems.length) {
    return (
      <div className='sr-empty sr-embed-setup'>
        <h1>Set up the Pega look</h1>
        <p>The Pega look shows the case with Pega's own Constellation UI through a Web Embed. These settings are missing (pega-runner/sdk-config.json → webEmbedConfig; steps in docs/web-embed-setup.md):</p>
        <ul className='sr-problems'>
          {problems.map(problem => <li key={problem.setting}><b>{problem.setting}</b>: {problem.fix}</li>)}
        </ul>
      </div>
    );
  }

  const action: EmbedAction = kind === 'createCase' ? { action: 'createCase', caseTypeID: caseType.trim() } : { action: 'openAssignment', assignmentID: assignmentID.trim() };
  const busy = phase === 'signin' || phase === 'running';
  return (
    <>
      <div className='sr-toolbar'>
        <label className='sr-toolbar-narrow'>
          Action
          <select value={kind} onChange={event => setKind(event.target.value as EmbedAction['action'])} disabled={busy}>
            <option value='createCase'>Create a case</option>
            <option value='openAssignment'>Open an assignment</option>
          </select>
        </label>
        {kind === 'createCase' ? (
          <label>
            Case type
            <input value={caseType} onChange={event => setCaseType(event.target.value)} placeholder='ORG-App-Work-CaseType' />
          </label>
        ) : (
          <label>
            Assignment ID
            <input value={assignmentID} onChange={event => setAssignmentID(event.target.value)} placeholder='ASSIGN-WORKLIST ORG-APP-WORK C-1!STEP' />
          </label>
        )}
        <button type='button' disabled={busy || !!actionProblem(action)} onClick={() => start(action)}>
          {phase === 'done' || embed.current ? (kind === 'createCase' ? 'Start another case' : 'Open another') : kind === 'createCase' ? 'Create case' : 'Open assignment'}
        </button>
      </div>
      {blocked && <p className='sr-warn' role='alert'>{blocked}</p>}
      {error && <p className='sr-error' role='alert'>{error}</p>}
      {note && !error && phase === 'ready' && <p className='sr-note' role='status'>{note}</p>}
      {reauth && (
        <p className='sr-warn' role='alert'>
          Pega asks to sign in again.{' '}
          <button type='button' className='sr-link' onClick={() => { setReauth(false); (embed.current as any)?.login?.(); }}>Sign in</button>
        </p>
      )}
      {phase === 'signin' && <p className='sr-hint'>Loading Pega's web embed and signing in (Pega may open its sign-in window)…</p>}
      {phase === 'done' && <p className='sr-success'>Assignment processing ended in Pega.</p>}
      {phase === 'ready' && !error && (
        <p className='sr-hint'>
          Pega's own Constellation UI, themed by {config.themeID ? <code>{config.themeID}</code> : <>Pega's default theme (no themeID set; Pega then uses <code>pzCosmosDefault</code>, not the application's theme)</>}. Your studio design is not applied in this look.
        </p>
      )}
      <div className='sr-pega sr-embed' ref={host} />
    </>
  );
}
