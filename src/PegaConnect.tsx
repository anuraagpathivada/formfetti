import { listConnections, projectKey, rememberConnection } from './projects';
import type { SavedConnection } from './projects';
import { PROJECTS_CHANGED } from './projects-events';
import { shownServer } from './presentation.ts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Loader2, PlugZap, Send, ShieldCheck, Wand2 } from 'lucide-react';
import { Fold } from './Fold';
import { HelpTip } from './HelpTip';
import { myPegaServer, registerPegaServer } from './cloud';
import { HOSTED } from './HostedGate';
import { NO_CREATE_VIEW, PegaClient, appAliasProblem, defaultPegaConfig, fieldsToCard, isNotFound, isPegaVersion, lineOfPatch, patchOf, pegaPatches, pegaVersions, runnerOrigin, toContent } from './pega';
import type { CaseType, PegaConfig } from './pega';
import type { StudioNode } from './studio';
import { detectPatch, detected, detectedFor, detectedNote, rememberDetected, unverifiedVersionNote } from './pega-detect';
import { catalogServer, getCatalog, loadCatalog, setCatalog, subscribeCatalog } from './pega-catalog';
/** Values hidden on screen in presentation mode (server address and OAuth client IDs). */
const PRIVATE_KEYS = new Set(['server', 'clientId', 'sdkClientId', 'appPath']);

// Non-secret settings persist in this browser; secrets and tokens live only in memory.
const STORAGE = 'constellation-studio.pega';
export function loadConfig(): PegaConfig {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE) ?? '{}');
    const config = { ...defaultPegaConfig(), ...stored };
    if (!isPegaVersion(config.pegaVersion)) config.pegaVersion = '25.1';
    return { ...config, clientSecret: stored.rememberSecret ? stored.clientSecret ?? '' : sessionSecret, password: '', accessToken: '' };
  }
  catch { return defaultPegaConfig(); }
}
// Client secret is kept in memory for this tab, and only written to localStorage if the user opts in. Passwords and tokens are never stored.
let sessionSecret = '';
function save(config: PegaConfig) {
  const { clientSecret, password: _p, accessToken: _t, ...safe } = config;
  sessionSecret = clientSecret;
  localStorage.setItem(STORAGE, JSON.stringify(config.rememberSecret ? { ...safe, clientSecret } : safe));
}
let session: { client: PegaClient; caseTypes: CaseType[]; caseType: string } | null = null;
/** The signed-in DX client for this tab, if any. */
export const pegaSession = () => session?.client ?? null;
/** The live project (src/projects.ts) and its case types, while signed in. */
export const liveProject = () => session ? { key: projectKey(loadConfig()), caseTypes: session.caseTypes } : null;
/** Makes a saved connection the one the Connect dialog opens with (sign-in still needed; one is live at a time). */
export function loadSavedConnection(entry: SavedConnection) {
  session = null;
  save({ ...defaultPegaConfig(), ...entry.config, clientSecret: entry.config.clientSecret || '', password: '', accessToken: '' });
}

/** "https://host" of a server URL as the hosted studio registers it, or null while it is not a valid https address. */
function serverOrigin(url: string) {
  try { const parsed = new URL(url.trim()); return parsed.protocol === 'https:' && parsed.hostname.includes('.') ? `https://${parsed.hostname.toLowerCase()}` : null; } catch { return null; }
}

export function PegaConnect({ values, onInsert, onRun, close }: { values: Record<string, unknown>; onRun: () => void; onInsert: (card: StudioNode, caseTypeId: string) => void; close: () => void }) {
  const [config, setConfig] = useState(loadConfig);
  const [caseTypes, setCaseTypes] = useState<CaseType[]>(session?.caseTypes ?? []);
  const [caseType, setCaseType] = useState(session?.caseType ?? '');
  const [busy, setBusy] = useState('');
  // Once connected, Server and Sign in fold into one status line until the person wants to change them.
  const [editing, setEditing] = useState(() => !session?.caseTypes.length);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(session ? { text: 'Connected to Pega.' } : null);
  // Hosted studio: the Pega server this account may reach through the studio's proxy (one per person).
  const [allowed, setAllowed] = useState<string | null | undefined>(undefined);
  // Connect stays in view while the window scrolls, so its answer is brought into view too.
  const messageBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message?.error) messageBox.current?.scrollIntoView({ block: 'nearest' }); }, [message]);
  useEffect(() => { if (HOSTED) myPegaServer().then(setAllowed, () => setAllowed(null)); }, []);
  const [found, setFound] = useState(() => detectedFor(loadConfig().server));
  useEffect(() => setFound(detectedFor(config.server)), [config.server]);
  const set = (patch: Partial<PegaConfig>) => setConfig(current => { const next = { ...current, ...patch }; save(next); return next; });
  // What Connect needs for the chosen way to sign in: marked with a star, and Connect waits for it.
  // A client without a secret can sign in with a password (src/pega.ts authenticate), so the secret is not needed there.
  const needed: readonly (readonly [keyof PegaConfig, string])[] = [['server', 'Pega server URL'], ...(config.grant === 'token' ? [['accessToken', 'Access token']] as const : config.grant === 'password' ? [['clientId', 'Client ID'], ['username', 'Operator ID'], ['password', 'Password']] as const : [['clientId', 'Client ID'], ['clientSecret', 'Client secret']] as const)];
  const missing = needed.filter(([key]) => !String(config[key] ?? '').trim()).map(([, label]) => label);
  const field = (key: keyof PegaConfig, label: string, type = 'text', placeholder = '') => <label className={`field-label${needed.some(([name]) => name === key) ? ' needed' : ''}`}><span>{label}</span>
    <input type={type} required={needed.some(([name]) => name === key)} value={config[key] as string} placeholder={placeholder} autoComplete={type === 'password' ? 'new-password' : 'off'} spellCheck={false} data-private={PRIVATE_KEYS.has(key as string) || undefined} onChange={event => set({ [key]: event.target.value })} /></label>;

  async function run(label: string, task: () => Promise<string>) {
    setBusy(label); setMessage(null);
    try { setMessage({ text: await task() }); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : String(error), error: true }); }
    finally { setBusy(''); }
  }
  const connect = () => run('connect', async () => {
    let allowedNote = '';
    if (HOSTED) {
      // The hosted proxy forwards only to the server registered for this account: register this one first.
      const result = await registerPegaServer(config.server);
      setAllowed(result.origin);
      allowedNote = result.replaced ? `${result.origin} is now your Pega server (it replaced ${result.replaced}). ` : '';
      if (!config.useProxy) config.useProxy = true;
    }
    const aliasProblem = appAliasProblem(config.appAlias);
    if (aliasProblem) throw new Error(aliasProblem);
    save(config);
    const client = new PegaClient(config, undefined, loadConfig);
    await client.authenticate();
    setConfig(current => ({ ...current, password: '', accessToken: '' }));
    // DX calls go to the alias's application (src/pega.ts apiUrl): a wrong alias shows up here first.
    const list = await client.listCaseTypes().catch((error: unknown) => { throw config.appAlias.trim() && isNotFound(error) ? new Error(`Pega found no application at the alias "${config.appAlias.trim()}". Check Application alias: it is the part after /prweb/app/ in the application's URL.`) : error; });
    session = { client, caseTypes: list, caseType: list[0]?.id ?? '' };
    // Projects home: this application on this server is a project; its connection is saved for next time.
    rememberConnection(config); window.dispatchEvent(new Event(PROJECTS_CHANGED));
    setCaseTypes(list); setCaseType(session.caseType);
    // Property and data page suggestions for the editor (read-only calls, in the background).
    loadCatalog(client, list, catalogServer(config)).then(setCatalog).catch(() => undefined);
    // Which exact patch Pega reports (read-only); preselects it, the person can still change it.
    let versionNote = '';
    const reported = await detectPatch(client).catch(() => null);
    if (reported) {
      const found = detected(reported, 'connect');
      rememberDetected(config.server, found);
      setFound(found);
      if (found.line && found.patch !== patchOf(config)) { set({ pegaVersion: found.line, pegaPatch: found.patch }); versionNote = ` Pega reports Infinity ${found.patch}: selected.`; }
      else if (!found.line) versionNote = ` ${detectedNote(found, patchOf(config))}`;
    }
    setEditing(false);
    // Review A3: a 25.x server gets the plain note that 25.1 was never run live.
    const unverified = unverifiedVersionNote(reported ? detected(reported, 'connect').line ?? config.pegaVersion : config.pegaVersion);
    return `${allowedNote}Connected.${versionNote} ${list.length} case type${list.length === 1 ? '' : 's'} available. Loading property and data page suggestions…${unverified ? ` ${unverified}` : ''}`;
  });
  const generate = () => run('generate', async () => {
    const type = caseTypes.find(item => item.id === caseType)!;
    const fields = await session!.client.caseTypeFields(type.id).catch((error: unknown) => { throw isNotFound(error) ? new Error(NO_CREATE_VIEW) : error; });
    if (!fields.length) throw new Error('No fields found in the create view of this case type.');
    onInsert(fieldsToCard(type, fields), type.id);
    return `Added ${fields.length} fields bound to ${type.name}.`;
  });
  const submit = () => run('submit', async () => {
    const result = await session!.client.createCase(caseType, toContent(values));
    return `Case ${result.id || 'created'}${result.status ? ` · ${result.status}` : ''}${result.assignment ? ` · next assignment ${result.assignment}` : ''}`;
  });
  const connected = !!session && caseTypes.length > 0;
  const [saved] = useState(listConnections);
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalog);
  const suggestions = catalog.server === catalogServer(config) && catalog.loadedAt
    ? `Suggestions from this server: ${catalog.properties.filter(item => !item.system).length} properties (plus ${catalog.properties.filter(item => item.system).length} Pega ones) and ${catalog.dataPages.length} data pages, read ${new Date(catalog.loadedAt).toLocaleString()}. Reconnect to refresh.`
    : '';

  return <div className="pega-connect">
    {connected && !editing && <section className="pega-group pega-connected" aria-label="Connection">
      <div className="pega-connected-line"><CheckCircle2 size={16} aria-hidden="true" />
        <span>Connected to <code>{shownServer(serverOrigin(config.server) ?? config.server)}</code> · Infinity {patchOf(config)} · {caseTypes.length} case type{caseTypes.length === 1 ? '' : 's'}</span>
        <button type="button" className="link-button" onClick={() => setEditing(true)}>Change</button></div>
    {connected && <div className="pega-actions">
      <label className="field-label">Case type<select value={caseType} onChange={event => { setCaseType(event.target.value); session!.caseType = event.target.value; set({ caseType: event.target.value }); }}>{caseTypes.map(item => <option key={item.id} value={item.id}>{item.name} ({item.id})</option>)}</select></label>
      <div className="field-row">
        <button className="button secondary" title="Makes a new design from the case type's fields. Changes nothing in Pega." disabled={!!busy} onClick={generate}>{busy === 'generate' ? <Loader2 size={15} className="spin" /> : <Wand2 size={15} />}Generate form from case type</button>
        <button className="button secondary" title="Creates a real case in Pega with the values typed in the preview" disabled={!!busy} onClick={submit}>{busy === 'submit' ? <Loader2 size={15} className="spin" /> : <Send size={15} />}Create case with preview values</button>
      </div>
      <p className="field-help">{Object.keys(values).length ? `Creates the case with ${Object.keys(values).length} value${Object.keys(values).length === 1 ? '' : 's'} from Preview: ${Object.keys(values).slice(0, 6).join(', ')}${Object.keys(values).length > 6 ? '…' : ''}.` : 'No values yet: fill in fields in Preview first, or create the case empty.'}</p>
    </div>}
    </section>}
    {(editing || !connected) && <>
    {saved.length > 0 && <section className="pega-group saved-connections" aria-label="Saved connections">
      <label className="field-label">Saved connections<select value={projectKey(config)} onChange={event => { const entry = saved.find(item => item.key === event.target.value); if (entry) { loadSavedConnection(entry); setCaseTypes([]); setEditing(true); setMessage({ text: `${entry.name} on ${shownServer(entry.host)} loaded: sign in to make it the live connection (one is live at a time).` }); setConfig(loadConfig()); } }}>
        {!saved.some(item => item.key === projectKey(config)) && <option value={projectKey(config)}>{config.server ? 'This connection (not saved yet)' : 'New connection'}</option>}
        {saved.map(item => <option key={item.key} value={item.key}>{item.name} · {shownServer(item.host)}</option>)}</select></label>
      <p className="field-help">One per Pega application per server. Saved when you connect; passwords and tokens are never saved.</p>
    </section>}
    <section className="pega-group"><div className="pega-group-head"><h3>Server</h3></div>
    <div className="field-row">{field('server', 'Pega server URL', 'url', 'https://pega.example.com')}{field('appAlias', 'Application alias', 'text', 'e.g. claims')}</div>
    <p className="field-help">The alias is the part after /prweb/app/. Empty = your operator's own application.</p>
    <label className="field-label">Pega Infinity version<select value={patchOf(config)} onChange={event => { const line = lineOfPatch(event.target.value); if (line) set({ pegaVersion: line, pegaPatch: event.target.value }); }}>
      {pegaVersions.map(line => <optgroup key={line} label={`Infinity ${line}${HOSTED ? '' : line === '26.1' ? ' (runner on localhost:3503)' : ' (runner on localhost:3502)'}`}>
        {pegaPatches[line].map(patch => <option key={patch} value={patch}>Infinity {patch}</option>)}
      </optgroup>)}
    </select></label>
    {found && <p className={`field-help pega-detected${found.patch === patchOf(config) ? ' ok' : ''}`} role="status">{detectedNote(found, patchOf(config))}
      {found.line && found.patch !== patchOf(config) && <> <button type="button" className="link-button" onClick={() => set({ pegaVersion: found.line!, pegaPatch: found.patch })}>Use Infinity {found.patch}</button></>}</p>}
    <p className="field-help">Infinity 25.1 or newer. Connect selects the exact version when Pega reports it.<HelpTip id="pega-version" label="Which version do I have?" width={340} height={220}>24.x and older are not supported yet. If Pega does not report its version, pick it yourself: in Pega, your profile menu → About Pega, or ask your administrator. Published components are built with the Cosmos Pega ships in that version; Run in Pega and the Constellation preview use the React SDK of its release line. Designing and the DX API work the same for all.</HelpTip></p>
    {HOSTED && <p className="field-help pega-hosted-state"><ShieldCheck size={13} aria-hidden="true" /> {allowed === undefined ? 'Checking your allowed server…' : allowed ? <>Allowed for your account: <code>{shownServer(allowed)}</code>.{allowed !== serverOrigin(config.server) && ' Connecting replaces it with the address above.'}</> : 'Connecting allows this server for your account only.'}
      <HelpTip id="pega-hosted" label="What does this mean?" width={320} height={200}>The online studio reaches Pega through its own server, which forwards only to the one Pega server registered for your account. Nobody else can use it. If you do not use the studio for 30 days, your sign-in and this server are removed; sign in and connect again to add it back.</HelpTip></p>}
    </section>
    <section className="pega-group"><div className="pega-group-head"><h3>Sign in</h3><HelpTip id="pega-saved" label="What is saved?" width={300} height={160}>Server settings save in this browser. The client secret stays filled in until you close this tab, or on this device if you turn on Remember. Passwords and tokens are never saved.</HelpTip></div>
    <div className="segmented-control" role="group" aria-label="How to sign in">{([['password', 'Password', 'OAuth 2.0 password grant: for development'], ['client_credentials', 'Client credentials', 'OAuth 2.0 client credentials: no operator password'], ['token', 'Access token', 'Paste a token you already have']] as const).map(([grant, label, about]) =>
      <button key={grant} type="button" className={config.grant === grant ? 'active' : ''} aria-pressed={config.grant === grant} title={about} onClick={() => set({ grant })}>{label}</button>)}</div>
    {config.grant === 'token' ? field('accessToken', 'Access token', 'password') : <>
      <div className="field-row">{field('clientId', 'Client ID')}{field('clientSecret', 'Client secret', 'password')}</div>
      {config.grant === 'password' && <div className="field-row">{field('username', 'Operator ID')}{field('password', 'Password', 'password')}</div>}
      <label className="option-toggle"><span>Remember client secret on this device<small>Stored unencrypted in this browser. Leave off on shared machines.</small></span><input type="checkbox" role="switch" checked={!!config.rememberSecret} onChange={event => set({ rememberSecret: event.target.checked })} /></label>
    </>}
    </section>
    <Fold className="connect-more" summary="More options">
    {field('appPath', 'Application path', 'text', '/prweb')}
    {!HOSTED && <label className="check-label"><input type="checkbox" checked={config.useProxy} onChange={event => set({ useProxy: event.target.checked })} /> Route DX API calls through the studio (avoids CORS)</label>}
    </Fold>
    </>}
    <Fold className="connect-more" openWhen={connected && !editing && !config.sdkClientId.trim()} summary={`Run in Pega · ${config.sdkClientId.trim() ? 'set up' : 'not set up'}`}>
    <div className="field-row">{field('sdkClientId', 'SDK client ID (auth code + PKCE)')}{field('caseType', 'Case type to run', 'text', 'ORG-App-Work-CaseType')}</div>
    <p className="field-help">In Pega, register a public OAuth 2.0 client with redirect <code>{runnerOrigin(config.pegaVersion)}/studio</code>. No CORS setting is needed.</p>
    <button type="button" className="button secondary" title="Opens the runner in a new tab, where this design works on a real Pega case" disabled={!config.server.trim() || !config.sdkClientId.trim()} onClick={onRun}>Open runner with this design</button>
    </Fold>
    {message && (message.error || editing || !connected) && <div ref={messageBox} className={`deployment-disclaimer ${message.error ? 'pega-error' : ''}`} role={message.error ? 'alert' : 'status'}>{!message.error && <CheckCircle2 size={14} />} {message.text}</div>}
    {suggestions && <p className="field-help">{suggestions}</p>}
    <div className="modal-footer"><span className="field-help">{connected && !editing ? '' : '* needed to connect'}</span>
      {connected && !editing ? <button className="button primary" onClick={close}>Done</button> : <>
        <button className="button secondary" onClick={connected ? () => setEditing(false) : close}>Cancel</button>
        <button className="button primary" title={missing.length ? `Still needed: ${missing.join(', ')}` : "Signs in and reads the application's case types. Changes nothing in Pega."} disabled={!!busy || !!missing.length} onClick={connect}>{busy === 'connect' ? <Loader2 size={15} className="spin" /> : <PlugZap size={15} />}Connect</button></>}
    </div>
  </div>;
}
