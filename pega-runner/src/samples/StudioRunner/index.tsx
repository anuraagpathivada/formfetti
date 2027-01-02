import { createElement, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import createPConnectComponent from '@pega/react-sdk-components/lib/bridge/react_pconnect';
import StoreContext from '@pega/react-sdk-components/lib/bridge/Context/StoreContext';
import PegaAuthProvider, { usePegaAuth } from '../Embedded/context/PegaAuthProvider';
import { PegaReadyProvider, usePega } from '../Embedded/context/PegaReadyContext';
import { startDxBridge } from '../../studio/dx-bridge';
import { theme } from '../../theme';
import { getDesign, subscribe } from '../../studio/design';
import DesignComponents from '../../studio/DesignComponents';
import { studioTheme } from '../../studio/studio-theme';
import { runnerConfig, takeLastPegaError } from '../../studio/config-override';
import { auditPage, describe } from '../../studio/readability-audit';
import { AccessibilityNotes } from '../../studio/AccessibilityNotes';
import type { ReadabilityReport } from '../../studio/readability-audit';
import { ReadabilityNotes } from '../../studio/ReadabilityNotes';
import { ExplainToggle } from '../../studio/ExplainField';
import { useStepOpen } from '../../studio/StudioAssignment';
import { RUNNER_NOTE, RUNNER_NOTE_EMBED } from '../../studio/runner-note';
import { chooseLook, parseWebEmbedConfig, saveLook, savedLook } from '../../studio/web-embed';
import type { RunnerLook, WebEmbedConfig } from '../../studio/web-embed';
import WebEmbedRun from './WebEmbedRun';
import type { EmbedPhase } from './WebEmbedRun';
import { HOSTED_RUNNER } from '../../studio/origins';
import './styles.css';

// Pega sends OAuth failures back on the redirect URL (?error=...&error_description=...).
const authError = (() => {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('error');
  return code ? `${code}${params.get('error_description') ? `: ${params.get('error_description')}` : ''}` : '';
})();

type Phase = 'signin' | 'ready' | 'running' | 'done';

/** Pega's modal container ("app/modal"): case actions (Edit details, a designed button's action:<ID>, Pega's own Actions
 *  menu) open there. Pega's RootContainer draws it in a portal, but not in the embedded "noPortal" mode this runner
 *  uses, so the action loaded and nothing showed (live 26.1.1, RC-13020). Created exactly as RootContainer does. */
function PegaModals() {
  const pcore = (window as any).PCore;
  // Pega's components read the store through the SDK's StoreContext, as the runner's root view does (PegaReadyContext).
  const store = useMemo(() => ({ store: pcore.getStore(), displayOnlyFA: true }), [pcore]);
  const modals = useMemo(() => createElement(createPConnectComponent(), pcore.createPConnect({ meta: { type: 'ModalViewContainer', config: { name: 'modal' } }, options: { context: 'app' } })), [pcore]);
  return <StoreContext.Provider value={store}>{modals}</StoreContext.Provider>;
}

/** "Your design (SDK)" or "Pega look (Web Embed)". Each look starts its own Pega engine, so a switch reloads the page. */
function LookSwitch({ look }: { look: RunnerLook }) {
  const pick = (next: RunnerLook) => {
    if (next === look) return;
    saveLook(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('look');
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    window.location.replace(url.href);
  };
  return (
    <div className='sr-look' role='group' aria-label='Look'>
      <button type='button' aria-pressed={look === 'sdk'} onClick={() => pick('sdk')}>Your design (SDK)</button>
      <button type='button' aria-pressed={look === 'webEmbed'} onClick={() => pick('webEmbed')}>Pega look (Web Embed)</button>
    </div>
  );
}

function Shell({ children, aside, look, embedTheme }: { children: React.ReactNode; aside?: React.ReactNode; look?: RunnerLook; embedTheme?: string }) {
  const design = useSyncExternalStore(subscribe, getDesign);
  const config = runnerConfig();
  return (
    <div className='sr'>
      <header className='sr-top'>
        <div className='sr-brand'>
          <span className='sr-logo'>
            <svg aria-hidden='true' viewBox='0 0 32 32'>
              <rect width='32' height='32' rx='8' fill='#14152B'/>
              <path d='M21.5 9.2 12.4 8 7.8 16.6l5.4 7.2 8.6-1.4' fill='none' stroke='#fff' strokeOpacity='.55' strokeWidth='1.3' strokeLinecap='round' strokeLinejoin='round'/>
              <circle cx='21.5' cy='9.2' r='1.7' fill='#fff'/>
              <circle cx='12.4' cy='8' r='1.4' fill='#fff'/>
              <circle cx='7.8' cy='16.6' r='1.9' fill='#fff'/>
              <circle cx='13.2' cy='23.8' r='1.4' fill='#fff'/>
              <path d='M22.2 17.4Q22.2 22.4 27.2 22.4 22.2 22.4 22.2 27.4 22.2 22.4 17.2 22.4 22.2 22.4 22.2 17.4Z' fill='#F2B441'/>
            </svg>
          </span>
          <div>
            <strong>{design?.name ?? 'Formfetti'}</strong>
            <small className='sr-brand-note'>{look === 'webEmbed' ? RUNNER_NOTE_EMBED : RUNNER_NOTE}</small>
          </div>
        </div>
        {/* One quiet line: the design's library and where the case runs. "Waiting for design" is shown text: the live test
            harness reads it (scripts/h3/h3-walk.js). */}
        <p className='sr-meta'>
          {look !== 'webEmbed' && <span>{design ? libraryNames[design.library ?? 'pega'] ?? 'Pega SDK' : 'Waiting for design'}</span>}
          {look === 'webEmbed' && <span>Pega theme: {embedTheme || 'default'}</span>}
          {config.server && !config.presentation && <span>{new URL(config.server).host}</span>}
        </p>
        {look && !HOSTED_RUNNER && <LookSwitch look={look} />}
      </header>
      <main className='sr-main'>
        <section className='sr-card'>{children}</section>
        {aside && <aside className='sr-aside'>{aside}</aside>}
      </main>
    </div>
  );
}

function Steps({ phase, embed = false }: { phase: Phase; embed?: boolean }) {
  // The web embed signs in when it starts (after the case type is chosen); the SDK run signs in first.
  const order: Phase[] = embed ? ['ready', 'signin', 'running', 'done'] : ['signin', 'ready', 'running', 'done'];
  const labels = embed ? ['Choose case type', 'Sign in to Pega', 'Complete assignment', 'Done'] : ['Sign in to Pega', 'Choose case type', 'Complete assignment', 'Done'];
  const at = order.indexOf(phase);
  return (
    <ol className='sr-steps'>
      {labels.map((label, index) => (
        <li key={label} className={index < at ? 'is-done' : index === at ? 'is-current' : ''}>
          <span>{index < at ? '✓' : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Badge names for the studio's libraries; Material UI renders with the Pega SDK components, the others with styled controls. */
const libraryNames: Record<string, string> = { shadcn: 'shadcn/ui', pega: 'Pega SDK', mui: 'Material UI (Pega SDK)', antd: 'Ant Design style', fluent: 'Fluent style', mantine: 'Mantine style', carbon: 'Carbon style', bootstrap: 'Bootstrap style' };

function StudioRun() {
  const { isAuthenticated } = usePegaAuth();
  const { isPegaReady, PegaContainer, createCase } = usePega();
  const design = useSyncExternalStore(subscribe, getDesign);
  const [caseType, setCaseType] = useState(runnerConfig().caseType ?? '');
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const stepOpen = useStepOpen();
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  // The readability audit (studio/readability-audit.ts) on the step Pega draws, in the mode the page is in: by itself
  // (below, once the step settles) and from "Check readability"; also window.studioReadability() for the console.
  const [readability, setReadability] = useState<ReadabilityReport | null>(null);
  const [askedReadability, setAskedReadability] = useState(false);
  const checkReadability = () => { setAskedReadability(true); setReadability(auditPage(screenRef.current)); };
  useEffect(() => {
    (window as any).studioReadability = () => { const report = auditPage(screenRef.current); describe(report, 'runner').forEach(line => console.log(line)); return report; };
    return () => { delete (window as any).studioReadability; };
  }, []);

  useEffect(() => {
    if (design?.caseType) setCaseType(design.caseType);
  }, [design?.caseType]);
  useEffect(() => {
    if (isAuthenticated) return undefined;
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [isAuthenticated]);
  // Studio "Record from Pega" as the signed-in user: answer its DX requests once Pega is ready.
  useEffect(() => { if (isPegaReady) startDxBridge(); }, [isPegaReady]);
  useEffect(() => {
    if (!isPegaReady) return undefined;
    const end = PCore.getConstants().PUB_SUB_EVENTS.CASE_EVENTS.END_OF_ASSIGNMENT_PROCESSING;
    // The case is no longer running once Pega ends the assignment: "Start another case" becomes available.
    PCore.getPubSubUtils().subscribe(end, () => { setDone(true); setRunning(false); }, 'studioDone');
    return () => PCore.getPubSubUtils().unsubscribe(end, 'studioDone');
  }, [isPegaReady]);

  // Screen transitions: when Pega shows another assignment (its heading changes), replay the design's entrance motion.
  const screenRef = useRef<HTMLDivElement>(null);
  // Readable by default (point 5): the audit runs by itself once the step has settled (1.5 s after Pega last changed it)
  // and again after every change, so a problem shows without asking; nothing shows while everything reads.
  useEffect(() => {
    const element = screenRef.current;
    if (!element || !(running || done) || typeof MutationObserver === 'undefined') return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => setReadability(auditPage(screenRef.current)), 1500); };
    const observer = new MutationObserver(later);
    observer.observe(element, { childList: true, subtree: true });
    later();
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [running, done]);
  useEffect(() => {
    const element = screenRef.current;
    if (!element) return undefined;
    let last = '';
    let settled: ReturnType<typeof setTimeout> | undefined;
    const replay = () => {
      const heading = element.querySelector('h1, h2, h3, h4, h5, h6')?.textContent?.trim() ?? '';
      if (!heading || heading === last) return;
      last = heading;
      element.classList.remove('sr-screen');
      void element.offsetWidth; // restart the CSS animation
      element.classList.add('sr-screen');
      // Once the step has come in, a form refresh (Pega redraws the form) must not fade it in again (styles.css).
      element.classList.remove('sr-entered');
      clearTimeout(settled);
      settled = setTimeout(() => element.classList.add('sr-entered'), 1500);
    };
    const observer = new MutationObserver(replay);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => { clearTimeout(settled); observer.disconnect(); };
  }, [isAuthenticated, isPegaReady]);
  const phase: Phase = !isAuthenticated || !isPegaReady ? 'signin' : done && !stepOpen ? 'done' : running || stepOpen ? 'running' : 'ready';
  const start = () => {
    setError('');
    takeLastPegaError();
    setDone(false);
    setRunning(true);
    delete document.documentElement.dataset.studioTemplate; // set again if this case uses studio-published screens
    createCase(caseType, { pageName: 'pyEmbedAssignment', startingFields: {} } as any).catch(reason => {
      const detail = takeLastPegaError();
      const serialise = (value: any) => { try { return value instanceof Error ? `${value.name}: ${value.message}\n${value.stack}` : JSON.stringify(value); } catch { return String(value); } };
      fetch('/runner-log', { method: 'POST', body: `createCase(${caseType}) rejected: ${serialise(reason)}` }).catch(() => undefined);
      const text = reason?.message ?? (typeof reason === 'string' ? reason : '');
      setError(detail || text || 'Pega could not create the case. Check the case type class name and that your operator can create it.');
      setRunning(false);
    });
  };

  return (
    <Shell look='sdk' aside={<Steps phase={phase} />}>
      {phase === 'signin' ? (
        <div className='sr-empty'>
          <div className='sr-spinner' aria-hidden />
          <h1>Signing in to Pega…</h1>
          <p>You'll be redirected to your Pega login page and brought back here.</p>
          {authError && (
            <p className='sr-error' role='alert'>
              Pega rejected the sign-in: <b>{authError}</b>
            </p>
          )}
          {(slow || authError) && (
            <p className='sr-hint'>
              Using server <code>{runnerConfig().server}</code> and SDK client ID <code>{runnerConfig().clientId}</code>.
            </p>
          )}
          {slow && !authError && (
            <p className='sr-warn'>
              Taking a while. Check the server URL and SDK client ID in <b>Connect to Pega</b>, that the OAuth client's redirect URI includes{' '}
              <code>{`${window.location.origin}/studio`}</code>, spelled exactly like this.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* While a case runs there is nothing to choose: the form starts at the top. */}
          {!running && (
            <div className='sr-toolbar'>
              <label>
                Case type
                <input value={caseType} onChange={event => setCaseType(event.target.value)} placeholder='ORG-App-Work-CaseType' />
              </label>
              <button type='button' disabled={!caseType} onClick={start}>
                {done ? 'Start another case' : 'Create case'}
              </button>
            </div>
          )}
          {(running || done) && (
            <>
              <div className='sr-checks'>
                <ReadabilityNotes report={readability} asked={askedReadability} onCheck={checkReadability} />
                <AccessibilityNotes getRoot={() => screenRef.current} />
                <ExplainToggle />
              </div>
            </>
          )}
          {error && <p className='sr-error' role='alert'>{error}</p>}
          {done && !stepOpen && <p className='sr-success'>Assignment completed in Pega.</p>}
          {!running && !done && !error && <p className='sr-hint'>Create a case to render its first assignment with your studio design.</p>}
          <div id='pega-part-of-page' className='sr-pega' ref={screenRef}>
            <PegaContainer />
            {isPegaReady && <PegaModals />}
          </div>
          {design?.components?.length ? <DesignComponents components={design.components} css={design.css ?? ''} theme={design.theme ?? ''} pegaReady={isPegaReady} /> : null}
        </>
      )}
    </Shell>
  );
}

/** pega-runner/sdk-config.json → webEmbedConfig (the Pega look's settings), read once when the page opens. */
function useWebEmbedSettings(): { config: WebEmbedConfig; raw: any; unread?: boolean } | null {
  const [settings, setSettings] = useState<{ config: WebEmbedConfig; raw: any; unread?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    // The online runner has no Pega look (webEmbedProblems: local runner only): no settings to read.
    if (HOSTED_RUNNER) {
      setSettings({ config: parseWebEmbedConfig({}), raw: {} });
      return;
    }
    // A stalled answer must not keep the page on a spinner: after 5 s the run goes on with your design (review 2026-12-21).
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 5000);
    window
      .fetch('sdk-config.json', { signal: abort.signal })
      .then(response => (response.ok ? response.json() : {}))
      .catch(() => ({ unread: true }))
      .then((data: any) => {
        if (live) setSettings({ config: parseWebEmbedConfig(data?.webEmbedConfig), raw: data?.webEmbedConfig ?? {}, unread: data?.unread === true });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, []);
  return settings;
}

function EmbedLook({ config, raw }: { config: WebEmbedConfig; raw: any }) {
  const design = useSyncExternalStore(subscribe, getDesign);
  const [phase, setPhase] = useState<EmbedPhase>('ready');
  const onPhase = useCallback((next: EmbedPhase) => setPhase(next), []);
  const runner = runnerConfig();
  return (
    <Shell look='webEmbed' embedTheme={config.themeID} aside={phase === 'setup' ? undefined : <Steps phase={phase} embed />}>
      <WebEmbedRun config={config} raw={raw} runner={runner} caseType={design?.caseType ?? runner.caseType ?? ''} onPhase={onPhase} />
    </Shell>
  );
}

export default function StudioRunner() {
  // Pega's SDK components follow the studio design's theme (colours, radius, light/dark), not the SDK sample theme.
  const design = useSyncExternalStore(subscribe, getDesign);
  const studio = useMemo(() => (design ? studioTheme(design) : theme), [design]);
  const settings = useWebEmbedSettings();
  const { server, clientId } = runnerConfig();
  // The look is decided before either engine starts: the SDK sign-in may leave the page for Pega's login at once.
  if (!settings) {
    return (
      <Shell>
        <div className='sr-empty'>
          <div className='sr-spinner' aria-hidden />
        </div>
      </Shell>
    );
  }
  // The online runner always runs your design: the Pega look is for the local runner only.
  // Settings not read (timeout, network): your design, as the comment above promises (review round 2).
  const look = HOSTED_RUNNER || settings.unread ? 'sdk' : chooseLook(window.location.search, savedLook(), settings.config);
  if (look === 'webEmbed') return <EmbedLook config={settings.config} raw={settings.raw} />;
  if (!server || !clientId) {
    return (
      <Shell look='sdk'>
        <div className='sr-empty'>
          <h1>{server ? 'Add the SDK client ID' : 'Connect to Pega first'}</h1>
          <p>
            In the studio, click <b>Connect</b>, enter the server URL and application alias and, under <b>Run in Pega</b>, the SDK client ID and case type. Then choose <b>Run in Pega</b>{' '}
            again.
          </p>
        </div>
      </Shell>
    );
  }
  return (
    <PegaAuthProvider mainRedirect>
      <PegaReadyProvider theme={studio}>
        <StudioRun />
      </PegaReadyProvider>
    </PegaAuthProvider>
  );
}
