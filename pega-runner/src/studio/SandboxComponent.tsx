// Your own React component in the runner. The runner's page holds a Pega session, so the component's code never runs
// here: it runs in the studio's sandbox page (component-sandbox.html), framed with sandbox="allow-scripts" (an opaque
// origin: no access to this page, its storage or its Pega session) whose own policy forbids any network connection.
// The runner sends the code, settings, theme and the case's values of the component's Pega property settings, and the
// frame answers with its height. With onSet (a step the runner can write, D9 2026-12-09) the component may also set its
// first Pega property: the frame only asks ("studio-component-set"); the runner checks the message and writes the value
// through Pega's documented updateFieldValue, as the published template does. The frame never touches Pega.
import { useEffect, useMemo, useRef, useState } from 'react';
import { STUDIO_ORIGINS } from './origins';

export interface ReactSpec { name: string; code: string; settings: Record<string, string | number | boolean>; properties: Record<string, string>; sample: Record<string, string | number | boolean>; theme: Record<string, string> }

const scalar = (value: unknown) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;
const PATH = /^[A-Za-z_][\w.]{0,200}$/;
/** Only what the studio sends (src/constellation-preview.ts PreviewReact). */
export function validReact(value: unknown): value is ReactSpec {
  const spec = value as ReactSpec | null;
  if (!spec || typeof spec !== 'object' || typeof spec.name !== 'string' || spec.name.length > 120 || typeof spec.code !== 'string' || spec.code.length > 60_000) return false;
  const record = (item: unknown, check: (key: string, entry: unknown) => boolean) => !!item && typeof item === 'object' && !Array.isArray(item) && Object.entries(item).length <= 40 && Object.entries(item).every(([key, entry]) => check(key, entry));
  return record(spec.settings, (key, entry) => KEY.test(key) && scalar(entry) && String(entry).length <= 2000)
    && record(spec.properties, (key, entry) => KEY.test(key) && typeof entry === 'string' && PATH.test(entry))
    && record(spec.sample, (key, entry) => KEY.test(key) && scalar(entry))
    && record(spec.theme, (key, entry) => /^[a-z-]{1,40}$/.test(key) && typeof entry === 'string' && /^#[0-9a-f]{6}$/i.test(entry));
}

/** The values the component gets: each Pega property setting's case (or record) value, else its sample. */
export function sandboxValues(spec: ReactSpec, read: (property: string) => unknown, live = false): Record<string, unknown> {
  return Object.fromEntries(Object.entries(spec.properties).map(([key, property]) => {
    const value = read(property);
    // In a case step the component shows the case's own value, empty included: a sample there would show a level the
    // case does not have (live 2026-12-09: a new case's empty spice level drew as the sample's "3 of 5").
    if (live) return [key, value ?? ''];
    return [key, value === undefined || value === null || value === '' ? spec.sample[key] ?? '' : value];
  }));
}

/** A value a component may set: text (at most 2000 characters), a finite number or yes/no; anything else is refused. */
export function settableValue(value: unknown): value is string | number | boolean {
  return (typeof value === 'string' && value.length <= 2000) || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';
}

export function SandboxComponent({ spec, read, onSet, origin = STUDIO_ORIGINS[0] }: { spec: ReactSpec; read: (property: string) => unknown; onSet?: (value: string | number | boolean) => void; origin?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const id = useRef(`runner-${Math.random().toString(36).slice(2)}`);
  const [ready, setReady] = useState(false);
  // The sandbox page says hello when it starts listening: the component is (re)sent then too. Inside Pega's form the
  // iframe's load event can pass unseen (live 2026-12-09: the chilli Field's frame stayed empty), and a reloaded frame
  // needs it again.
  const [hello, setHello] = useState(0);
  const [height, setHeight] = useState(48);
  const [problem, setProblem] = useState('');
  const onSetRef = useRef(onSet);
  onSetRef.current = onSet;
  const values = sandboxValues(spec, read, !!onSet);
  const first = Object.keys(spec.properties)[0];
  const payload = useMemo(() => JSON.stringify({ code: spec.code, settings: { ...spec.settings, ...values }, theme: spec.theme, value: first ? values[first] : undefined, values, readOnly: !onSet }), [spec, JSON.stringify(values), !onSet]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      // Messages from the frame only (its origin is "null": the frame itself is the check).
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { id?: string; type?: string; height?: unknown; ok?: unknown; error?: unknown };
      if (data?.type === 'studio-component-hello') { setReady(true); setHello(count => count + 1); return; }
      // The page's own size reports (a ResizeObserver, no id): the ready reply waits for animation frames, which Chrome
      // pauses in a window that is not in front, so the frame kept its first 48px (live 2026-12-09).
      if (data?.type === 'studio-component-size') { if (typeof data.height === 'number') setHeight(Math.min(2000, Math.max(24, data.height))); return; }
      if (data?.id !== id.current) return;
      if (data.type === 'studio-component-set') {
        const value = (data as { value?: unknown }).value;
        if (onSetRef.current && first && settableValue(value)) onSetRef.current(value);
        return;
      }
      if (data.type === 'studio-component-ready') {
        if (typeof data.height === 'number') setHeight(Math.min(2000, Math.max(24, data.height)));
        setProblem(data.ok === false ? String(data.error ?? 'The component failed.').slice(0, 300) : '');
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  useEffect(() => {
    if (!ready) return;
    frame.current?.contentWindow?.postMessage({ type: 'studio-component', id: id.current, ...JSON.parse(payload) }, '*');
  }, [ready, payload, hello]);
  return (
    <div className='cp-react' data-react-component={spec.name}>
      <iframe ref={frame} title={spec.name} src={`${origin}/component-sandbox.html`} sandbox='allow-scripts' referrerPolicy='no-referrer' onLoad={() => setReady(true)} style={{ width: 'calc(100% + 8px)', height, margin: -4, border: 0, display: 'block', background: 'transparent' }} />
      {problem && <p className='cp-react-problem' role='status'>{spec.name}: {problem}</p>}
    </div>
  );
}
