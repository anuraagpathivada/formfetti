// AI assist dialog: describe a screen or attach a screenshot / exported Figma frame, and Claude designs it.
// Settings tab: the Anthropic API key is sent once to the local dev server, which stores it in the OS secret store
// (macOS Keychain, Windows DPAPI) and never returns it; this page only ever sees "sk-ant-…abcd".
import { answerFits, holdAnswer } from './editor-layout.ts';
import { findKit, kitPrompt } from './design-kits';
import { aiKeyHeaders, forgetAiKeys, keepAiKey } from './ai-key-browser';
import { HOSTED } from './HostedGate';
import { currentSession } from './cloud';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent } from 'react';
import { CheckCircle2, FileText, ImagePlus, KeyRound, Loader2, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { AI_CURRENT_MAX, AI_EFFORTS, AI_IMAGE_MAX, AI_IMAGE_TYPES, AI_MODELS, AI_PROMPT_MAX, buildDesign, designNodes, designOutline, isAiEffort, isAiModel } from './ai-design';
import type { AiEffort, AiImage, AiModel, AiResult } from './ai-design';
import type { Design } from './studio';
import { groundingFor, startGrounding } from './ai-grounding-client';
import { groundingNote, proposedProperties, unknownDataPages, unknownSourceFields } from './ai-grounding';
import { flatten } from './studio';
import { tracked } from './activity-log';
import { getCatalog } from './pega-catalog';
import { writeStoredJson } from './storage';
import { OwnToolChange } from './OwnToolChange';
import type { ReactNode } from 'react';

const SETTINGS_KEY = 'constellation-studio.ai';
interface Settings { model: AiModel; effort: AiEffort }
function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return { model: isAiModel(raw.model) ? raw.model : 'claude-opus-5-5', effort: isAiEffort(raw.effort) ? raw.effort : 'medium' };
  } catch { return { model: 'claude-opus-5-5', effort: 'medium' }; }
}
interface Status { configured: boolean; source: string; hint: string; location: string; backend: string; storeError?: string }

const aiOutcome = (result: unknown) => { const data = result as { model?: string; usage?: { input?: number; output?: number } } | null; return { detail: data?.usage ? `${data.model ?? 'model'}: ${(data.usage.input ?? 0).toLocaleString()} in / ${(data.usage.output ?? 0).toLocaleString()} out tokens` : undefined }; };
async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Status checks are not logged (they run on every open); every other AI request is (src/activity-log.ts).
  return path === '/status' ? callRaw<T>(path, init) : tracked('ai', `AI ${path.replace(/^\//, '')}`, () => callRaw<T>(path, init), aiOutcome);
}
async function callRaw<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    // Online, the AI function checks the studio sign-in and uses the key this browser sends along (src/ai-key-browser.ts).
    const session = HOSTED ? currentSession()?.access_token : undefined;
    response = await fetch(`/ai${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'x-studio-ai': '1', ...(session ? { 'x-studio-session': session, ...aiKeyHeaders(currentSession()?.user.id) } : {}), ...init.headers } });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new Error(HOSTED ? 'The studio server could not be reached. Check your connection and try again.' : 'The studio server is not reachable. Is npm start running?');
  }
  const body = await response.json().catch(error => { if ((error as Error).name === 'AbortError') throw error; return {}; });
  if (response.status === 504 && !body.error) throw new Error('Generating took longer than the online studio allows (5 minutes). Choose a lower quality level or a faster model, or ask for a smaller screen.');
  if (response.status === 413 && !body.error) throw new Error('The request is too large. Use a smaller image.');
  if (!response.ok) throw new Error(body.error || `AI request failed (${response.status}).`);
  return body as T;
}

/** Reads an image file; large images are scaled down (longest side 2000 px, JPEG) to stay under the 5 MB API limit. */
async function readImage(file: File): Promise<AiImage & { name: string; url: string }> {
  if (!(AI_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error('Attach a PNG, JPEG, WebP or GIF image.');
  if (file.size > 30 * 1024 * 1024) throw new Error('That image is too large. Use one under 30 MB.');
  const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read the image.')); reader.readAsDataURL(blob); });
  let url = await dataUrl(file);
  let mediaType = file.type as AiImage['mediaType'];
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Could not read the image.'); });
  // Large files or very large frames (the API rejects sides over 8000 px and scales big images down anyway).
  if (file.size > AI_IMAGE_MAX * 0.7 || Math.max(bitmap.width, bitmap.height) > 2000) {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff'; // JPEG has no transparency: keep transparent areas white, not black
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    url = canvas.toDataURL('image/jpeg', 0.88);
    mediaType = 'image/jpeg';
  }
  const data = url.slice(url.indexOf(',') + 1);
  if (data.length * 0.75 > AI_IMAGE_MAX) throw new Error('That image is still over 5 MB after scaling. Crop it and try again.');
  // The online studio's server accepts requests up to 4.5 MB (base64 included): keep the image well under that.
  if (HOSTED && data.length > 3_800_000) throw new Error('That image is too large for the online studio. Crop it or use a smaller screenshot.');
  return { mediaType, data, name: file.name || 'Pasted image', url };
}

export function AiAssist({ design, designId, room, targetName, onCreate, onInsert, onReplace, onOwnTool, draw, startTab = 'generate', visit = 0, away = false }: {
  design: Design;
  designId: string;
  /** What the open design still has room for at the insert target (studio limits: 500 components, 12 levels). */
  room: { nodes: number; depth: number };
  targetName: string;
  /** Return false when the result could not be applied; the dialog then stays open and keeps the result. */
  onCreate: (result: AiResult) => boolean;
  onInsert: (result: AiResult) => boolean;
  /** 'edit': replaces the open design with the changed one (one undo step). */
  onReplace: (result: AiResult) => boolean;
  /** A change the person's own tool made in the file (src/OwnToolChange.tsx). */
  onOwnTool: (design: Design) => boolean;
  draw: (design: Design, id: string) => ReactNode;
  startTab?: 'generate' | 'settings';
  /** Goes up each time the person asks for the assistant: it then shows `startTab` and keeps the prompt. */
  visit?: number;
  /** A window, Preview or the case type page covers the canvas: an answer waits for the person. */
  away?: boolean;
}) {
  const [tab, setTab] = useState<'generate' | 'own' | 'settings'>(startTab);
  const tabs = HOSTED ? ['generate', 'settings'] as const : ['generate', 'own', 'settings'] as const;
  useEffect(() => { if (visit > 1) setTab(startTab); }, [visit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState('');
  const [settings, setSettings] = useState(loadSettings);
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'new' | 'add' | 'edit'>('new');
  // The open design in the answer format, for 'edit' (only when it fits the request limit).
  const current = useMemo(() => designNodes(design), [design]);
  const canEdit = design.root.children.length > 0 && current.length <= AI_CURRENT_MAX;
  const [image, setImage] = useState<(AiImage & { name: string; url: string }) | null>(null);
  const [busy, setBusy] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState<{ text: string; error?: boolean; details?: string[] } | null>(null);
  const [apiKey, setApiKey] = useState('');
  /** A generated section that could not be inserted, so it can still be opened as a new design. */
  const [unplaced, setUnplaced] = useState<{ result: AiResult; mode: 'new' | 'add' | 'edit'; from: { id: string; design: Design } } | null>(null);
  const canAdd = room.nodes > 0 && room.depth > 0;
  const abort = useRef<AbortController | null>(null);
  // Beside the canvas the person can go on editing while the AI works: the answer goes to the design as it is then.
  const latest = useRef({ design, designId, room, away, onCreate, onInsert, onReplace });
  latest.current = { design, designId, room, away, onCreate, onInsert, onReplace };
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = () => call<Status>('/status').then(value => { setStatus(value); setStatusError(''); if (!value.configured) setTab('settings'); }).catch(error => setStatusError(error.message));
  useEffect(() => { refresh(); return () => abort.current?.abort(); }, []);
  // Pega's skills and the connected application's names (src/ai-grounding.ts), read while the person types.
  const [grounding, setGrounding] = useState('');
  useEffect(() => { let live = true; void startGrounding('design').then(result => { if (live) setGrounding(groundingNote(result)); }); return () => { live = false; }; }, []);
  useEffect(() => { writeStoredJson(SETTINGS_KEY, settings); }, [settings]);
  useEffect(() => {
    if (busy !== 'generate') return undefined;
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  async function attach(file: File | undefined | null) {
    if (!file) return;
    try { setImage(await readImage(file)); setMessage(null); }
    catch (error) { setMessage({ text: (error as Error).message, error: true }); }
  }
  const onPaste = (event: ClipboardEvent) => {
    const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
    if (file) { event.preventDefault(); attach(file); }
  };
  const onDrop = (event: DragEvent) => { event.preventDefault(); attach(event.dataTransfer.files[0]); };

  async function generate() {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy('generate'); setMessage(null); setUnplaced(null);
    try {
      const add = mode === 'add';
      // A screen on a design kit: its principles go with the request so the change follows them.
      const kitRules = mode !== 'new' && design.kit ? kitPrompt(findKit(design.kit.id) ?? { name: design.kit.name, principles: [] }) : '';
      const pega = await groundingFor('design');
      setGrounding(pega.note);
      const body = { prompt: kitRules ? `${prompt}\n\n${kitRules}`.slice(0, AI_PROMPT_MAX) : prompt, image: image ? { mediaType: image.mediaType, data: image.data } : null, mode, model: settings.model, effort: settings.effort, outline: add ? designOutline(design) : '', budget: add ? room.nodes : undefined, current: mode === 'edit' ? current : undefined, grounding: pega.text || undefined };
      const answer = await call<{ output: unknown; model: string; usage: { input: number; output: number } }>('/generate', { method: 'POST', body: JSON.stringify(body), signal: controller.signal });
      const now = latest.current;
      const result = buildDesign(answer.output, mode, add ? { nodes: now.room.nodes, depth: now.room.depth } : mode === 'edit' ? { base: design } : {});
      const from = { id: designId, design };
      const hold = holdAnswer(mode, from, { id: now.designId, design: now.design, away: now.away });
      if (hold) {
        setUnplaced({ result, mode, from });
        setMessage({ text: hold, details: result.warnings });
        return;
      }
      if (!(add ? now.onInsert(result) : mode === 'edit' ? now.onReplace(result) : now.onCreate(result))) {
        setUnplaced({ result, mode: 'new', from });
        setMessage({ text: 'The result could not be added here (see the message at the bottom of the studio). You can still open it as a new design.', error: true, details: result.warnings });
        return;
      }
      // The AI only proposes names: properties the connected application does not have are listed for the person to check.
      const proposed = proposedProperties(result.design, getCatalog());
      const strangers = unknownDataPages(result.design, getCatalog());
      const bound = flatten(result.design.root).filter(node => node.source?.dataPage || node.record?.dataPage).length;
      const dataNotes = [...(bound ? [`${bound} part${bound > 1 ? 's' : ''} read${bound > 1 ? '' : 's'} a Pega data page (Data section, or the layout's Record source): sample rows show while designing, Pega's rows in Run in Pega and the published template.`] : []), ...(strangers.length ? [`Data pages not in your Pega application: ${strangers.join(', ')}. Pick one that exists before publishing.`] : []), ...(unknownSourceFields(result.design, getCatalog()).length ? [`Fields the data page does not have (they would show empty): ${unknownSourceFields(result.design, getCatalog()).slice(0, 8).join(', ')}. Check the Data section.`] : [])];
      const proposals = proposed.length ? [`New property names proposed (not in your Pega application yet; check each binding before Set up, which lists missing ones for a developer): ${proposed.slice(0, 12).join(', ')}${proposed.length > 12 ? ', …' : ''}.`] : [];
      const checks = result.pega.errors || result.pega.warnings
        ? `Pega checks: ${result.pega.fixed ? `${result.pega.fixed} fixed automatically; ` : ''}${[result.pega.errors && `${result.pega.errors} error${result.pega.errors > 1 ? 's' : ''}`, result.pega.warnings && `${result.pega.warnings} warning${result.pega.warnings > 1 ? 's' : ''}`].filter(Boolean).join(' and ')} left, see Pega checks.`
        : `Passes the Pega checks${result.pega.fixed ? ` (${result.pega.fixed} fixed automatically)` : ''}.`;
      setMessage({ text: `${mode === 'add' ? 'Added' : mode === 'edit' ? 'Changed the design:' : 'Created'} ${result.count} components with ${AI_MODELS.find(model => model.id === answer.model)?.label ?? answer.model} (${answer.usage.input.toLocaleString()} in / ${answer.usage.output.toLocaleString()} out tokens). ${checks} ${pega.note}`, details: [...dataNotes, ...proposals, ...result.warnings] });
    } catch (error) {
      if ((error as Error).name === 'AbortError') setMessage({ text: 'Stopped.' });
      else setMessage({ text: (error as Error).message, error: true });
    } finally {
      if (abort.current === controller) abort.current = null;
      setBusy('');
    }
  }

  async function saveKey() {
    setBusy('key'); setMessage(null);
    try {
      const result = await call<{ verified: boolean; hint: string; location: string }>('/key', { method: 'POST', body: JSON.stringify({ apiKey: apiKey.trim() }) });
      const user = HOSTED ? currentSession()?.user.id : undefined;
      if (user) keepAiKey(user, apiKey.trim());
      setApiKey('');
      await refresh();
      setMessage({ text: result.verified ? `Key ${result.hint} verified with Anthropic and saved in ${result.location}.` : `Saved ${result.hint} in ${result.location}, but Anthropic could not verify it right now (network or service problem). It will be checked on first use.` });
    } catch (error) { setMessage({ text: (error as Error).message, error: true }); }
    finally { setBusy(''); }
  }
  async function removeKey() {
    setBusy('remove'); setMessage(null);
    try { if (HOSTED) forgetAiKeys(); else await call('/key', { method: 'DELETE' }); await refresh(); setMessage({ text: 'The stored key was removed.' }); }
    catch (error) { setMessage({ text: (error as Error).message, error: true }); }
    finally { setBusy(''); }
  }

  const configured = !!status?.configured;
  return <div className="ai-assist" onPaste={tab === 'generate' ? onPaste : undefined}>
    <div className="segmented-control ai-tabs" role="tablist" aria-label="AI assist" onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = tabs[(tabs.indexOf(tab as 'generate') + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setTab(next); document.getElementById(`ai-tab-${next}`)?.focus(); } }}>
      <button role="tab" id="ai-tab-generate" aria-controls="ai-panel" tabIndex={tab === 'generate' ? 0 : -1} aria-selected={tab === 'generate'} className={tab === 'generate' ? 'active' : ''} onClick={() => setTab('generate')}><Sparkles size={15} />Generate</button>
      {!HOSTED && <button role="tab" id="ai-tab-own" aria-controls="ai-panel" tabIndex={tab === 'own' ? 0 : -1} aria-selected={tab === 'own'} className={tab === 'own' ? 'active' : ''} onClick={() => setTab('own')}><FileText size={15} />Your tool</button>}
      <button role="tab" id="ai-tab-settings" aria-controls="ai-panel" tabIndex={tab === 'settings' ? 0 : -1} aria-selected={tab === 'settings'} className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><KeyRound size={15} />AI settings</button>
    </div>
    {statusError && tab !== 'own' && <div className="deployment-disclaimer pega-error" role="alert">AI settings could not be loaded: {statusError}</div>}
    {status?.storeError && <div className="deployment-disclaimer pega-error" role="alert">The saved key could not be read: {status.storeError}</div>}

    <div className="ai-panel" role="tabpanel" id="ai-panel" aria-labelledby={`ai-tab-${tab}`}>
    {tab === 'generate' && <>
      {!configured && status && <div className="deployment-disclaimer pega-error" role="alert">Add your Anthropic API key in <button className="link-button" onClick={() => setTab('settings')}>AI settings</button> first.</div>}
      <label className="field-label">{mode === 'edit' ? 'Describe the change' : 'Describe the screen'}
        <textarea rows={5} maxLength={AI_PROMPT_MAX} value={prompt} placeholder={mode === 'edit' ? 'e.g. Put the form fields in two columns, add a KPI strip under the header and switch to a dark theme.' : 'e.g. A claims intake form for home insurance: incident details, photos upload, contact preferences and a declaration.'} onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && configured && !busy) generate(); }} />
      </label>
      <div className={`ai-drop ${image ? 'has-image' : ''}`} onDragOver={event => event.preventDefault()} onDrop={onDrop}>
        {image ? <>
          <img src={image.url} alt="Attached screenshot" />
          <span><b>{image.name}</b><small>Claude recreates this screen with studio components.</small></span>
          <button className="icon-button" aria-label="Remove image" title="Remove image" onClick={() => setImage(null)}><X size={15} /></button>
        </> : <button className="ai-drop-button" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={18} /><span><b>Add a screenshot or Figma frame</b><small>Drop, paste ({navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+'}V) or choose a PNG/JPEG. In Figma: select the frame → Export → PNG.</small></span>
        </button>}
        <input ref={fileInput} type="file" accept={AI_IMAGE_TYPES.join(',')} hidden onChange={event => { attach(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      <div className="field-row">
        <label className="field-label">Result<select value={mode} onChange={event => setMode(event.target.value as 'new' | 'add' | 'edit')}>
          <option value="new">Create a new design</option>
          <option value="add" disabled={!canAdd}>Add a section to “{targetName}”</option>
          <option value="edit" disabled={!canEdit}>Change this design (“{design.name}”)</option>
        </select></label>
        <label className="field-label">Model<select value={settings.model} onChange={event => setSettings(current => ({ ...current, model: event.target.value as AiModel }))}>
          {AI_MODELS.map(model => <option key={model.id} value={model.id}>{model.label} · {model.note}</option>)}
        </select></label>
      </div>
      <div className="modal-footer ai-footer">
        <span>{busy === 'generate' ? `Designing… ${elapsed}s (usually 20–90 s)` : `${(['Your prompt', image && 'the image', mode === 'add' && 'an outline of this design'].filter(Boolean) as string[]).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${image || mode === 'add' ? 'are' : 'is'} sent to Anthropic ${HOSTED ? 'through the studio\'s server, with your key' : 'from this computer'}. Undo works as usual.${grounding ? ` ${grounding}${/^Grounded|names/.test(grounding) ? ' These go with the request too.' : ''}` : ''}`}</span>
        {busy === 'generate'
          ? <button className="button secondary" onClick={() => abort.current?.abort()}>Stop</button>
          : <button className="button primary" disabled={!configured || !!busy || (!prompt.trim() && !image)} onClick={generate}><Sparkles size={15} />Generate</button>}
      </div>
    </>}

    {tab === 'own' && <OwnToolChange design={design} designId={designId} draw={draw} onUse={onOwnTool} />}

    {tab === 'settings' && <>
      <section className="pega-group"><div className="pega-group-head"><h3>Anthropic API key</h3><span>{HOSTED ? 'Kept in this browser only' : 'Kept by the studio server, never in the browser'}</span></div>
        {status && <div className={`ai-key-status ${configured ? 'ok' : ''}`}>
          {configured ? <ShieldCheck size={18} /> : <KeyRound size={18} />}
          <span>{configured ? <><b>{status.hint}</b> in {status.location}</> : <>No key yet. It will be stored in {status.location}.</>}</span>
          {configured && status.source !== 'env' && <button className="button ghost small" disabled={!!busy} onClick={removeKey}>{busy === 'remove' ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}Remove</button>}
        </div>}
        <div className="field-row ai-key-row">
          <label className="field-label">{configured ? 'Replace key' : 'API key'}<input type="password" value={apiKey} placeholder="sk-ant-…" autoComplete="new-password" spellCheck={false} onChange={event => setApiKey(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && apiKey.trim()) saveKey(); }} /></label>
          <button className="button primary" disabled={!apiKey.trim() || !!busy} onClick={saveKey}>{busy === 'key' ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}Verify &amp; save</button>
        </div>
        {HOSTED ? <p className="field-help">Create a key at console.anthropic.com → API keys. The key is checked with Anthropic, then kept in this browser, unencrypted, and never saved in the studio's database. Each AI request sends it through the studio's server to Anthropic. Signing out removes it: do that on a shared computer. Usage is billed to the key's Anthropic account.</p>
        : <p className="field-help">Create a key at console.anthropic.com → API keys. The key is checked with Anthropic, then saved {status?.backend === 'keychain' ? 'in your macOS Keychain' : status?.backend === 'dpapi' ? 'encrypted with Windows DPAPI for your Windows account' : 'in a file only your user can read'}. It is not saved in this browser, the design, exports or git. Alternative: set <code>ANTHROPIC_API_KEY</code> in <code>.env.local</code> and restart.</p>}
      </section>
      <section className="pega-group"><div className="pega-group-head"><h3>Generation</h3><span>Saved in this browser</span></div>
        <div className="field-row">
          <label className="field-label">Model<select value={settings.model} onChange={event => setSettings(current => ({ ...current, model: event.target.value as AiModel }))}>
            {AI_MODELS.map(model => <option key={model.id} value={model.id}>{model.label} · {model.note}</option>)}
          </select></label>
          <label className="field-label">Quality<select value={settings.effort} onChange={event => setSettings(current => ({ ...current, effort: event.target.value as AiEffort }))}>
            {AI_EFFORTS.map(effort => <option key={effort.id} value={effort.id}>{effort.label}</option>)}
          </select></label>
        </div>
        <p className="field-help">Higher quality thinks longer and costs more. Usage is billed to the API key's Anthropic account.</p>
      </section>
    </>}
    </div>

    {message && <div className={`deployment-disclaimer ${message.error ? 'pega-error' : ''}`} role={message.error ? 'alert' : 'status'}>
      {!message.error && <CheckCircle2 size={14} />} {message.text}
      {unplaced && <span className="ai-answer">
        {unplaced.mode !== 'new' && answerFits(unplaced.mode, unplaced.from, { id: designId, design }) && <button className="button secondary small" onClick={() => { if (unplaced.mode === 'add' ? onInsert(unplaced.result) : onReplace(unplaced.result)) { setUnplaced(null); setMessage(null); } }}>{unplaced.mode === 'add' ? 'Add it here' : 'Use it here'}</button>}
        <button className="button secondary small" onClick={() => { if (onCreate(unplaced.result)) { setUnplaced(null); setMessage(null); } }}>Open as a new design</button>
      </span>}
      {!!message.details?.length && <details className="ai-warnings"><summary>{message.details.length} adjustment{message.details.length > 1 ? 's' : ''}</summary><ul>{message.details.map(item => <li key={item}>{item}</li>)}</ul></details>}
    </div>}
  </div>;
}
