// A React component (your own component's code) drawn in the isolated sandbox page (component-sandbox.html): the frame
// has sandbox="allow-scripts" only, so the code runs in an opaque origin with no access to the studio's storage,
// sign-in or Pega session, and the page's own policy blocks any network connection.
import { useEffect, useRef, useState } from 'react';
import { sandboxValue } from './custom-components';

interface Props {
  code: string;
  settings: Record<string, unknown>;
  theme: Record<string, string>;
  value?: unknown;
  /** Every Pega property setting's value, by setting key (StudioComponentProps.values). */
  values?: Record<string, unknown>;
  /** Read-only: the component gets no set (as a read-only field in Pega). */
  readOnly?: boolean;
  /** Which preview state: a new one mounts the component afresh (no local draft carried over). */
  stateKey?: string;
  onSet?: (value: unknown) => void;
  /** Whether it rendered (and the error if not). */
  onResult?: (result: { ok: boolean; error?: string }) => void;
  title: string;
}

export function ReactSandbox({ code, settings, theme, value, values, readOnly, stateKey = '', onSet, onResult, title }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(80);
  const [ready, setReady] = useState(false);
  const id = useRef(crypto.randomUUID());
  const latest = useRef({ onSet, onResult });
  latest.current = { onSet, onResult };
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: string; id?: string; ok?: boolean; error?: string; height?: number; value?: unknown };
      if (data?.type === 'studio-component-hello') setReady(true);
      if (data?.type === 'studio-component-size' && typeof data.height === 'number') setHeight(Math.min(2000, Math.max(24, data.height)));
      if (data?.id !== id.current) return;
      if (data.type === 'studio-component-ready') { if (typeof data.height === 'number') setHeight(Math.min(2000, Math.max(24, data.height))); latest.current.onResult?.({ ok: !!data.ok, ...(data.error ? { error: String(data.error).slice(0, 300) } : {}) }); }
      // The code is untrusted: only a plain text (capped), finite number or yes/no reaches the form values.
      if (data.type === 'studio-component-set') { const next = sandboxValue(data.value); if (next !== undefined) latest.current.onSet?.(next); }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  const payload = JSON.stringify({ code, settings, theme, value, values: values ?? {}, readOnly: !!readOnly, stateKey });
  useEffect(() => {
    if (!ready) return;
    // The frame's origin is opaque ("null"), so the message cannot be addressed to an origin; it carries no secrets.
    frame.current?.contentWindow?.postMessage({ type: 'studio-component', id: id.current, ...JSON.parse(payload) }, '*');
  }, [ready, payload]);
  return <iframe ref={frame} title={title} src="/component-sandbox.html" sandbox="allow-scripts" referrerPolicy="no-referrer" className="react-sandbox" style={{ width: 'calc(100% + 8px)', height, margin: -4, border: 0, display: 'block', background: 'transparent' }} />;
}
