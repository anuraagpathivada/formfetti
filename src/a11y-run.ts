// Running the accessibility audit in the studio: axe-core on the canvas (loaded only when asked), and a request to the
// runner's Constellation preview frame, which audits Pega's Cosmos components itself (pega-runner/src/preview).
import { AUDIT_STILL_CSS, AXE_EXCLUDE, AXE_OPTIONS, auditFindings } from './a11y';
import type { AuditFinding, AuditTarget } from './a11y';

/** axe-core over a part of this page; findings belong to the nearest data-node-id. */
export async function auditElement(root: Element, target: AuditTarget): Promise<AuditFinding[]> {
  const axe = (await import('axe-core')).default;
  const still = Object.assign(document.createElement('style'), { textContent: AUDIT_STILL_CSS });
  document.head.append(still);
  await drawn();
  try { return await run(); } finally { still.remove(); }
  async function run() {
  const result = await axe.run({ include: [root], exclude: AXE_EXCLUDE.map(selector => [selector]) } as never, { ...AXE_OPTIONS, elementRef: true } as never);
  return auditFindings(result as never, target, node => node.element?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? '');
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Two animation frames: React has drawn what the last state change asked for. */
export const drawn = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** Asks the Constellation preview frame to audit itself; retries while it is still loading (up to `patience` ms). */
export async function auditConstellation(origin: string, patience = 15000): Promise<AuditFinding[]> {
  const until = Date.now() + patience;
  let last = 'The Constellation preview did not answer. Start the runner (npm start) and try again.';
  while (Date.now() < until) {
    const frame = document.querySelector<HTMLIFrameElement>(`iframe[src="${CSS.escape(origin)}/preview.html"], iframe[src^="${origin}/preview.html"]:not([data-evidence])`);
    if (frame?.contentWindow) {
      const id = crypto.randomUUID();
      const answer = await new Promise<{ findings?: AuditFinding[]; error?: string } | null>(resolve => {
        const timer = setTimeout(() => { window.removeEventListener('message', listen); resolve(null); }, 4000);
        function listen(event: MessageEvent) {
          if (event.origin !== origin || event.source !== frame!.contentWindow || event.data?.type !== 'studio-audit-result' || event.data.id !== id) return;
          clearTimeout(timer); window.removeEventListener('message', listen);
          resolve({ findings: Array.isArray(event.data.findings) ? event.data.findings.filter(validFinding) : undefined, error: typeof event.data.error === 'string' ? event.data.error : undefined });
        }
        window.addEventListener('message', listen);
        frame.contentWindow!.postMessage({ type: 'studio-audit', id }, origin);
      });
      if (answer?.findings) return answer.findings;
      if (answer?.error && answer.error !== 'not-ready') last = `The Constellation preview could not be audited: ${answer.error}`;
    }
    await wait(500);
  }
  throw new Error(last);
}

/** Only well-formed findings from the frame are shown (it is another origin). */
export function validFinding(item: unknown): item is AuditFinding {
  const value = item as Record<string, unknown>;
  return !!value && typeof value === 'object' && ['id', 'rule', 'impact', 'title', 'message', 'fix', 'nodeId', 'help'].every(key => typeof value[key] === 'string' && (value[key] as string).length <= 2000)
    && ['critical', 'serious', 'moderate', 'minor'].includes(value.impact as string) && value.target === 'constellation' && typeof value.count === 'number'
    && /^https:\/\/dequeuniversity\.com\//.test(value.help as string);
}
