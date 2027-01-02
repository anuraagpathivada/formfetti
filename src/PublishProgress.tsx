// Progress while components are published to Pega (Publish to Pega, Case flows → Publish all screens, DX export).
// Each component is one request: the publisher bundles it with Pega's component builder and uploads it to Pega. What is
// known for certain is which component is on its way and when each one is done; inside one request the bar follows how
// long publishes took in this browser before (median of the last ones per Pega version), says it is an estimate, and
// slows down instead of pretending once a publish takes longer than usual. The animation (blocks assemble into a package
// that travels to Pega) is decoration: it is hidden from screen readers and still for people who ask for reduced motion.
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { publishPhase, publishSteps, recordPublishMs, typicalPublishMs } from './publish-timing';
import type { PublishStep } from './publish-timing';
import { unverifiedVersionNote } from './pega-detect';
export { publishPhase, typicalPublishMs } from './publish-timing';

/** The state a publishing dialog keeps: which component, when it started, and the ones done. */
export interface PublishRun { total: number; index: number; key: string; begunAt: number; startedAt: number; typicalMs: number; done: string[]; finished?: 'ok' | 'failed'; /** The Pega release line published to (25.1, 26.1). */ version?: string }

/** Runs `publish` for each component in order and keeps a PublishRun up to date; remembers how long each took. */
export function usePublishRun(version: string) {
  const [run, setRun] = useState<PublishRun | null>(null);
  /** `span` makes one panel cover several calls (Also publish as…): components already published by earlier calls and
   * the total across all of them, so the panel counts "3 of 3" instead of starting again at 1 of 1. */
  async function start<T extends { componentKey: string }>(components: T[], publish: (component: T) => Promise<unknown>, span?: { before: string[]; total: number }): Promise<string[]> {
    const typicalMs = typicalPublishMs(version);
    const before = span?.before ?? [];
    const total = Math.max(span?.total ?? 0, before.length + components.length);
    const done: string[] = [];
    const begunAt = Date.now();
    setRun({ total, index: before.length, key: components[0]?.componentKey ?? '', begunAt, startedAt: begunAt, typicalMs, done: [...before], version });
    try {
      for (const [index, component] of components.entries()) {
        const startedAt = Date.now();
        setRun({ total, index: before.length + index, key: component.componentKey, begunAt, startedAt, typicalMs: index ? typicalPublishMs(version) : typicalMs, done: [...before, ...done], version });
        await publish(component);
        recordPublishMs(version, Date.now() - startedAt);
        done.push(component.componentKey);
      }
      const last = before.length + done.length >= total;
      setRun(current => current && { ...current, index: before.length + done.length, done: [...before, ...done], ...(last ? { finished: 'ok' as const } : {}) });
      return done;
    } catch (error) {
      setRun(current => current && { ...current, done: [...before, ...done], finished: 'failed' });
      throw Object.assign(error instanceof Error ? error : new Error(String(error)), { published: done });
    }
  }
  return { run, start, clear: () => setRun(null) };
}

const seconds = (ms: number) => ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;

/** The progress panel: animation, overall bar, current step, time so far and an honest estimate of what is left. */
export function PublishProgress({ run }: { run: PublishRun }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.finished) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [run.finished]);
  const elapsed = Math.max(0, now - run.startedAt);
  const phase = run.finished ? { step: 'confirm' as PublishStep, fraction: 1, late: false } : publishPhase(elapsed, run.typicalMs);
  const overall = run.finished === 'ok' ? 1 : (run.index + (run.finished ? 0 : phase.fraction)) / Math.max(run.total, 1);
  const percent = Math.round(overall * 100);
  const left = Math.max(0, run.typicalMs - elapsed) + (run.total - run.index - 1) * run.typicalMs;
  const stepIndex = publishSteps.findIndex(([id]) => id === phase.step);
  const state = run.finished === 'ok' ? 'done' : run.finished === 'failed' ? 'failed' : phase.step;
  const status = run.finished === 'ok' ? `Published ${run.total} component${run.total === 1 ? '' : 's'}`
    : run.finished === 'failed' ? `Stopped at ${run.key}`
    : `${publishSteps[stepIndex][1]}…`;
  return <div className={`publish-progress state-${state}`}>
    <svg className="publish-art" viewBox="0 0 120 48" aria-hidden="true">
      <path className="publish-trail" d="M40 30 H92" />
      <g className="publish-blocks">
        <rect className="block block-1" x="8" y="12" width="14" height="6" rx="1.5" />
        <rect className="block block-2" x="8" y="21" width="20" height="6" rx="1.5" />
        <rect className="block block-3" x="8" y="30" width="10" height="6" rx="1.5" />
      </g>
      <g className="publish-package"><rect x="28" y="22" width="16" height="16" rx="3" /><path d="M28 28 H44 M36 22 V28" /></g>
      <g className="publish-pega"><circle cx="104" cy="30" r="12" /><text x="104" y="34.5" textAnchor="middle">P</text></g>
      <g className="publish-check"><circle cx="104" cy="30" r="12" /><path d="M98 30.5 l4 4 l8 -9" /></g>
    </svg>
    <div className="publish-body">
      <div className="publish-head" role="status" aria-live="polite"><b>{status}</b><span className="mono">{percent}%</span></div>
      <div className="publish-bar" role="progressbar" aria-label="Publishing to Pega" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%, ${status}`}>
        <span style={{ transform: `scaleX(${overall})` }} />
      </div>
      <div className="publish-meta">
        <span>{run.total > 1 ? `Component ${Math.min(run.index + 1, run.total)} of ${run.total} · ` : ''}<code>{run.key}</code></span>
        {!run.finished && <span className="mono">{seconds(now - run.begunAt)}{phase.late ? ' · taking longer than usual' : left > 1500 ? ` · about ${seconds(left)} left (estimate)` : ''}</span>}
      </div>
      <ol className="publish-steps">{publishSteps.map(([id, , short], index) => {
        const done = run.finished === 'ok' || index < stepIndex;
        const current = !run.finished && index === stepIndex;
        return <li key={id} className={done ? 'done' : current ? 'current' : ''} aria-current={current ? 'step' : undefined}>{done ? <Check size={11} aria-hidden="true" /> : <i aria-hidden="true" />}{short}</li>;
      })}</ol>
      {run.total > 1 && run.done.length > 0 && !run.finished && <p className="publish-done">Done: {run.done.join(', ')}</p>}
      {run.finished === 'ok' && unverifiedVersionNote(run.version) && <p className="publish-done" role="note">{unverifiedVersionNote(run.version)}</p>}
    </div>
  </div>;
}
