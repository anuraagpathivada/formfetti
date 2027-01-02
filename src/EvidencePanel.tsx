// "Test this screen": the design drawn with Pega's components filled in, empty, read-only and with errors, each judged
// (src/evidence.ts). In Checks and on step 1 of the Publish sheet; the result is kept with the release.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Download, FlaskConical, Loader2, TriangleAlert } from 'lucide-react';
import { EVIDENCE_STATES, PICTURE_PAD, evidencePrint, evidenceProblems, evidenceReport, pictureDocument } from './evidence';
import type { Evidence, EvidencePicture, EvidenceState } from './evidence';
import { keepLatest, latestEvidence, subscribeEvidence } from './evidence-store';
import { runEvidence } from './evidence-run';
import { previewOrigin } from './constellation-preview';
import { loadConfig } from './PegaConnect';
import { HOSTED } from './HostedGate';
import { NEEDS_PEGA, needsPega } from './pega-parts';
import type { Design } from './studio';

export function downloadEvidence(evidence: Evidence) {
  const url = URL.createObjectURL(new Blob([evidenceReport(evidence)], { type: 'text/html' }));
  Object.assign(document.createElement('a'), { href: url, download: `${evidence.designName.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'screen'}-test-evidence.html` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One drawn state, scaled to the space there is. It runs nothing: sandboxed, no scripts. */
function Picture({ picture, label }: { picture: EvidencePicture; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const width = picture.width + 2 * PICTURE_PAD, height = picture.height + 2 * PICTURE_PAD;
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    if (!box.current) return undefined;
    const fit = () => { if (box.current) setScale(Math.min(1, box.current.clientWidth / width)); };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [width]);
  const page = useMemo(() => pictureDocument(picture), [picture]);
  return <div className="evidence-picture" ref={box} tabIndex={0} role="group" aria-label={`Picture: ${label}`}><div style={{ height: height * scale }}>
    <iframe sandbox="" inert tabIndex={-1} title={label} srcDoc={page} style={{ width, height, transform: `scale(${scale})` }} />
  </div></div>;
}

export function EvidencePanel({ design, designId, colors, dark }: { design: Design; designId: string; colors: Record<string, string>; dark: boolean }) {
  const evidence = useSyncExternalStore(subscribeEvidence, () => latestEvidence(designId));
  const [running, setRunning] = useState('');
  const [error, setError] = useState('');
  const [shown, setShown] = useState<EvidenceState>('filled');
  const stop = useRef<AbortController | null>(null);
  const print = useMemo(() => evidencePrint(design), [design]);
  useEffect(() => { stop.current?.abort(); setError(''); return () => stop.current?.abort(); }, [designId]);

  async function run() {
    if (needsPega(HOSTED)) { setError(NEEDS_PEGA); return; }
    const control = new AbortController();
    stop.current = control;
    setError(''); setRunning('Starting');
    const pega = loadConfig().pegaVersion ?? '25.1';
    try {
      const result = await runEvidence(design, colors, dark, previewOrigin(pega), pega, setRunning, control.signal);
      if (control.signal.aborted) return;
      keepLatest(designId, result);
      setShown(result.states.find(state => state.problems.length)?.state ?? 'filled');
    } catch (failure) {
      if (!control.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure));
    } finally { if (stop.current === control) setRunning(''); }
  }

  const stale = !!evidence && evidence.print !== print;
  const problems = evidence ? evidenceProblems(evidence) : 0;
  const pega = [...new Set(evidence?.states.flatMap(state => state.pega) ?? [])];
  const result = evidence?.states.find(state => state.state === shown);
  return <section className="evidence" aria-label="Test this screen">
    <div className="audit-head">
      <span><b>Test this screen</b><small role="status">{running ? `Drawing: ${running}` : !evidence ? 'Filled in, empty, read-only and with errors' : stale ? 'Changed since the last test' : `${problems ? `${problems} to look at` : 'All checks passed'} · ${new Date(evidence.at).toLocaleTimeString()}`}</small></span>
      {evidence && !running && <button type="button" className="button ghost small" title="Save the four pictures and every result as one file" onClick={() => downloadEvidence(evidence)}><Download size={13} />Report</button>}
      <button type="button" className="button secondary small" disabled={!!running} title="Draws this screen with Pega's components in four states and checks each one. Nothing is sent to Pega." onClick={() => void run()}>{running ? <Loader2 size={13} className="spin" /> : <FlaskConical size={13} />}{evidence ? 'Test again' : 'Test'}</button>
    </div>
    {error && <p className="field-help publish-block" role="alert">{error}</p>}
    {evidence && result && <>
      <div className="segmented-control" role="group" aria-label="State shown">{EVIDENCE_STATES.map(({ id, label }) => {
        const count = evidence.states.find(state => state.state === id)?.problems.length ?? 0;
        return <button type="button" key={id} className={shown === id ? 'active' : ''} aria-pressed={shown === id} title={count ? `${count} to look at` : 'All checks passed'} onClick={() => setShown(id)}>{label}{count ? ` · ${count}` : ''}</button>;
      })}</div>
      {result.problems.length
        ? <ul className="evidence-list">{result.problems.map(line => <li key={line}><TriangleAlert size={13} aria-hidden="true" />{line}</li>)}</ul>
        : <p className="field-help"><CheckCircle2 size={13} aria-hidden="true" /> {result.checked ? `${EVIDENCE_STATES.find(state => state.id === shown)!.checks} (${result.checked} checked).` : 'No field to check here.'}</p>}
      <Picture picture={result.picture} label={EVIDENCE_STATES.find(state => state.id === shown)!.label} />
      {evidence.untested.length > 0 && <details className="pt-details"><summary>{`Not tested · ${evidence.untested.length}`}</summary><ul className="evidence-list">{evidence.untested.map(line => <li key={line}>{line}</li>)}</ul></details>}
      {pega.length > 0 && <details className="pt-details"><summary>{`In Pega’s own components · ${pega.length}`}</summary><ul className="evidence-list">{pega.map(line => <li key={line}>{line}</li>)}</ul></details>}
    </>}
  </section>;
}
