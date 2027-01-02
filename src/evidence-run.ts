// Runs the test evidence: a hidden copy of the runner's preview page draws the design in each state and reports back.
import { previewPayload, studioCss } from './constellation-preview';
import { EVIDENCE_STATES, evidencePlan, evidencePrint, framedLines, judge, stateValues } from './evidence';
import type { Evidence, EvidenceState, StateAnswer } from './evidence';
import { validFinding } from './a11y-run';
import { HOSTED } from './HostedGate';
import type { Design } from './studio';

const WIDTH = 880;
const MAX_PICTURE = 12_000_000;

/** Only a well-formed answer is used (the page is another origin). */
function validAnswer(data: Record<string, unknown>): StateAnswer | null {
  const { nodes, framed, picture, findings } = data as { nodes?: unknown; framed?: unknown; picture?: Record<string, unknown>; findings?: unknown };
  if (!Array.isArray(nodes) || !Array.isArray(framed) || !framed.every(id => typeof id === 'string') || !Array.isArray(findings) || !picture) return null;
  if (typeof picture.html !== 'string' || typeof picture.css !== 'string' || picture.html.length + picture.css.length > MAX_PICTURE || !Number.isFinite(picture.width) || !Number.isFinite(picture.height)) return null;
  if (!nodes.every(node => node && typeof node.id === 'string' && typeof node.text === 'string' && typeof node.editable === 'boolean' && Array.isArray(node.values) && node.values.every((value: unknown) => typeof value === 'string'))) return null;
  if (!findings.every(validFinding)) return null;
  return { nodes, framed, findings, picture: picture as unknown as StateAnswer['picture'] };
}

export async function runEvidence(design: Design, colors: Record<string, string>, dark: boolean, origin: string, pega: string, onState: (label: string) => void, signal: AbortSignal): Promise<Evidence> {
  const plan = evidencePlan(design);
  const payload = previewPayload(design, colors, { dark, css: studioCss() });
  const frame = document.createElement('iframe');
  frame.title = 'Test of this screen';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.inert = true;
  frame.dataset.evidence = '';
  // On screen but not visible: a browser pauses pages that are out of sight.
  frame.style.cssText = `position:fixed;left:0;top:0;width:${WIDTH}px;height:700px;border:0;opacity:0;pointer-events:none;z-index:-1`;
  const next = <T>(what: string, ms: number, pick: (data: Record<string, unknown>) => T | undefined, start: () => void) => new Promise<T>((resolve, reject) => {
    const done = () => { clearTimeout(timer); window.removeEventListener('message', listen); signal.removeEventListener('abort', stop); };
    const stop = () => { done(); reject(new DOMException('Stopped', 'AbortError')); };
    const timer = setTimeout(() => { done(); reject(new Error(document.hidden ? 'The test stopped because this tab was in the background. Keep it in front, then try again.' : what)); }, ms);
    function listen(event: MessageEvent) {
      if (event.origin !== origin || event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;
      try { const found = pick(event.data); if (found !== undefined) { done(); resolve(found); } } catch (error) { done(); reject(error as Error); }
    }
    window.addEventListener('message', listen);
    signal.addEventListener('abort', stop);
    if (signal.aborted) stop(); else start();
  });
  try {
    await next(`Pega’s components did not load from ${new URL(origin).host}. ${HOSTED ? 'Check your connection' : 'Start the runner (npm start)'}, then try again.`, 15000, data => { if (data.type === 'studio-preview-refused') throw new Error(String(data.message).slice(0, 300)); return data.type === 'studio-preview-ready' || undefined; }, () => { frame.src = `${origin}/preview.html`; document.body.append(frame); });
    const states: Evidence['states'] = [], framed = new Set<string>();
    for (const { id: state, label } of EVIDENCE_STATES) {
      onState(label);
      const id = crypto.randomUUID();
      const answer = await next(`“${label}” gave no answer. The runner may be an older version: restart it, then try again.`, 20000, data => {
        if (data.type !== 'studio-evidence-result' || data.id !== id) return undefined;
        if (typeof data.error === 'string') throw new Error(`“${label}” could not be drawn: ${data.error.slice(0, 300)}`);
        const valid = validAnswer(data);
        if (!valid) throw new Error(`“${label}” came back in a form the studio cannot read.`);
        return valid;
      }, () => frame.contentWindow?.postMessage({ ...payload, values: stateValues(state as EvidenceState, plan.values), evidence: { id, state } }, origin));
      states.push(judge(state, plan, answer));
      answer.framed.forEach(id => framed.add(id));
    }
    return { designName: design.name, print: evidencePrint(design), at: Date.now(), pega, width: WIDTH, states, untested: [...plan.untested, ...framedLines(plan.design, framed)] };
  } finally { frame.remove(); }
}
