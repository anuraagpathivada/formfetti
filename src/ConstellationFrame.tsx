// Preview → Constellation: shows the design rendered by the runner's Cosmos React page (React 18) in an iframe.
// The studio itself is React 19, which Cosmos does not support, so the components live on http://localhost:3502.
import { HOSTED } from './HostedGate';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { PREVIEW_ORIGIN, previewPayload, studioCss } from './constellation-preview';
import { NEEDS_PEGA, needsPega } from './pega-parts';
import type { Design, StudioNode } from './studio';

const READY_TIMEOUT = 15000;

interface Props {
  design: Design;
  colors: Record<string, string>;
  dark: boolean;
  width: number;
  zoom: number;
  live: (item: StudioNode) => StudioNode;
  /** Preview values already entered, so a reloaded runner page starts with them. */
  values: Record<string, unknown>;
  onValue: (property: string, value: unknown) => void;
  useStudio: () => void;
  /** Runner origin for the connected Pega version (default 25.1 on :3502). */
  origin?: string;
  /** Fit artboard: the sheet is at least as tall as the canvas (design pixels). */
  minHeight?: number;
}

export default function ConstellationFrame(props: Props) {
  if (needsPega(HOSTED)) return <div className="canvas-sheet constellation-sheet" style={{ width: props.width, zoom: props.zoom === 100 ? undefined : props.zoom / 100 }}>
    <div className="constellation-note" role="status"><strong>Connect to Pega first</strong><p>{NEEDS_PEGA}</p>
      <div className="constellation-note-actions"><button className="button secondary small" onClick={props.useStudio}>Use studio preview</button></div></div>
  </div>;
  return <PegaFrame {...props} />;
}

function PegaFrame({ design, colors, dark, width, zoom, live, values, onValue, useStudio, origin = PREVIEW_ORIGIN, minHeight }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  // Counts ready messages: the runner page can reload (dev-server live reload, refresh) inside the same iframe.
  const [ready, setReady] = useState(0);
  const [failed, setFailed] = useState(false);
  /** Why the online runner did not open (no Pega server, no answer from it). */
  const [refused, setRefused] = useState('');
  const [height, setHeight] = useState(600);
  const css = useMemo(studioCss, []);
  const { payload, error } = useMemo(() => {
    try { return { payload: previewPayload(design, colors, { dark, css, live }), error: '' }; }
    catch (problem) { return { payload: null, error: problem instanceof Error ? problem.message : 'This design cannot be previewed.' }; }
  }, [design, colors, dark, css, live]);
  const valueRef = useRef(onValue);
  valueRef.current = onValue;
  const valuesRef = useRef(values);
  valuesRef.current = values;

  useEffect(() => {
    setReady(0);
    setFailed(false);
    setRefused('');
    const timer = window.setTimeout(() => setFailed(true), READY_TIMEOUT);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (data?.type === 'studio-preview-ready') { window.clearTimeout(timer); setFailed(false); setReady(count => count + 1); }
      else if (data?.type === 'studio-preview-refused' && typeof data.message === 'string') { window.clearTimeout(timer); setRefused(data.message.slice(0, 300)); setFailed(true); }
      else if (data?.type === 'studio-preview-size' && Number.isFinite(data.height)) setHeight(Math.max(200, Math.min(40000, Math.ceil(data.height))));
      else if (data?.type === 'studio-preview-value' && typeof data.property === 'string' && /^[\w.]{1,200}$/.test(data.property)) valueRef.current(data.property, data.value);
    };
    window.addEventListener('message', onMessage);
    return () => { window.clearTimeout(timer); window.removeEventListener('message', onMessage); };
  }, [attempt, origin]);

  // Send the design once the page is ready and after every edit (debounced while typing).
  useEffect(() => {
    if (!ready || !payload) return undefined;
    const timer = window.setTimeout(() => frame.current?.contentWindow?.postMessage({ ...payload, values: valuesRef.current }, origin), 80);
    return () => window.clearTimeout(timer);
  }, [ready, payload]);

  return <div className="canvas-sheet constellation-sheet" style={{ width, minHeight, zoom: zoom === 100 ? undefined : zoom / 100 }}>
    <iframe key={`${origin}-${attempt}`} ref={frame} src={`${origin}/preview.html`} title={`${design.name} (Constellation preview)`} style={{ height }} className={ready && !failed ? '' : 'is-waiting'} />
    {error && <div className="constellation-note" role="alert"><strong>Cannot preview this design</strong><p>{error}</p></div>}
    {!error && failed && <div className="constellation-note" role="alert">
      <strong>The Constellation preview is not running</strong>
      {refused ? <p>{refused}</p> : HOSTED
        ? <p>It renders with Pega's Cosmos components from {new URL(origin).host}, which did not answer. Check your connection, then retry.</p>
        : <p>It renders with Pega's Cosmos components in the runner on {origin}. Start both apps with <code>npm start</code> (or <code>npm run runner</code>), then retry.</p>}
      <div className="constellation-note-actions">
        <button className="button primary small" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={14} />Retry</button>
        <button className="button secondary small" onClick={useStudio}>Use studio preview</button>
      </div>
    </div>}
    {!error && !failed && !ready && <div className="constellation-note subtle" aria-live="polite"><p>Loading Constellation components from the runner…</p></div>}
  </div>;
}
