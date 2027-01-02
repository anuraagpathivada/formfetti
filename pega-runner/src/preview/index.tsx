// Entry for http://localhost:3502/preview.html: the studio's Preview mode loads this page in an iframe and sends
// the design by postMessage; it renders with Pega's Constellation (Cosmos React) components.
// Separate from the React SDK app (no PCore, no sign-in): it only needs React 18 + @pega/cosmos-react-core.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ConstellationPreview, { validPreview } from '../studio/ConstellationPreview';
import type { PreviewPayload } from '../studio/ConstellationPreview';

import { STUDIO_ORIGINS } from '../studio/origins';
import { EVIDENCE_STATES, drawnNodes, framedParts, snapshot } from '../studio/evidence-page';
import type { EvidenceState } from '../studio/evidence-page';
import { AUDIT_STILL_CSS, AXE_EXCLUDE, AXE_OPTIONS, auditFindings } from '../studio/a11y';

/** axe-core over the drawn design (loaded only when the studio asks). */
async function audit() {
  const axe = (await import('axe-core')).default;
  const root = document.getElementById('preview');
  if (!root) return [];
  const still = Object.assign(document.createElement('style'), { textContent: AUDIT_STILL_CSS });
  document.head.append(still);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const result = await axe.run({ include: [root], exclude: AXE_EXCLUDE.map(selector => [selector]) } as never, { ...AXE_OPTIONS, elementRef: true } as never);
  still.remove();
  return auditFindings(result as never, 'constellation', node => node.element?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? '');
}

const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms); });
/** Test evidence: what this state drew, a still copy of it and the audit's findings. */
async function evidence() {
  await Promise.race([document.fonts?.ready, wait(3000)]);
  const root = document.getElementById('preview')!;
  // A slow first draw: wait for the parts, then until no more arrive.
  for (let last = -1, tries = 0; tries < 20; tries++) { await wait(250); const now = root.querySelectorAll('[data-node-id]').length; if (now && now === last) break; last = now; }
  const nodes = drawnNodes(root);
  return { nodes, framed: framedParts(root), picture: snapshot(root), findings: await audit() };
}

const allowed = STUDIO_ORIGINS;
const embedded = window.parent !== window;
let studioOrigin = '';
/** A design is drawn (the audit waits for it). */
let drawn = false;
const toStudio = (message: object) => { if (studioOrigin) window.parent.postMessage(message, studioOrigin); };

function PreviewApp() {
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [error, setError] = useState('');
  /** Test evidence asks for one state at a time; '' = the normal preview. */
  const [state, setState] = useState<EvidenceState | ''>('');
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!allowed.includes(event.origin) || event.source !== window.parent) return;
      // Accessibility audit of what Cosmos draws (studio Checks → Run accessibility audit): axe-core, findings mapped
      // to studio components by data-node-id. Only the numbers and words of the findings go back.
      if (event.data?.type === 'studio-audit' && typeof event.data.id === 'string' && event.data.id.length <= 64) {
        const origin = event.origin, id = event.data.id;
        if (!drawn) { window.parent.postMessage({ type: 'studio-audit-result', id, error: 'not-ready' }, origin); return; }
        void audit().then(findings => window.parent.postMessage({ type: 'studio-audit-result', id, findings }, origin),
          (reason: unknown) => window.parent.postMessage({ type: 'studio-audit-result', id, error: reason instanceof Error ? reason.message : String(reason) }, origin));
        return;
      }
      if (!validPreview(event.data)) { if (event.data?.type === 'studio-preview') setError('The studio sent a design this preview cannot read. Reload the studio and the runner.'); return; }
      studioOrigin = event.origin;
      setError('');
      setPayload(event.data);
      drawn = true;
      const asked = (event.data as { evidence?: { id?: unknown; state?: EvidenceState } }).evidence;
      if (!asked || typeof asked.id !== 'string' || asked.id.length > 64 || !asked.state || !EVIDENCE_STATES.includes(asked.state)) { setState(''); return; }
      setState(asked.state);
      const { origin } = event;
      const answer = (result: object) => window.parent.postMessage({ type: 'studio-evidence-result', id: asked.id, ...result }, origin);
      void evidence().then(answer, (reason: unknown) => answer({ error: reason instanceof Error ? reason.message : String(reason) }));
    };
    window.addEventListener('message', onMessage);
    if (embedded) allowed.forEach(origin => window.parent.postMessage({ type: 'studio-preview-ready' }, origin));
    return () => window.removeEventListener('message', onMessage);
  }, []);
  // Report the content height so the studio can size the frame (the artboard grows with the design).
  useEffect(() => {
    let last = 0;
    const report = () => {
      // The content height (not the document's), so the frame also shrinks when components are removed.
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (height !== last) { last = height; toStudio({ type: 'studio-preview-size', height }); }
    };
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    report();
    return () => observer.disconnect();
  }, [payload]);
  if (error) return <p style={{ font: '14px system-ui', padding: 16 }}>{error}</p>;
  if (!payload) return <p style={{ font: '14px system-ui', padding: 16, color: '#555' }}>{embedded ? 'Waiting for the design from Formfetti…' : 'Open Preview → Constellation in Formfetti (http://127.0.0.1:5173) to see a design here.'}</p>;
  return <ConstellationPreview key={state} payload={payload} {...(state ? { notes: false, readOnly: state === 'readonly', attempted: state === 'errors' } : {})} onValue={(property, value) => toStudio({ type: 'studio-preview-value', property, value })} />;
}

const element = document.getElementById('preview');
if (element) createRoot(element).render(<PreviewApp />);
