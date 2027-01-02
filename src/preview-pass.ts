// Online studio only: the runner serves Pega's components only with a pass (server/runner-gate.ts). Its preview page asks the
// studio for a runner ticket, which the database gives only to a signed-in person with a registered Pega server.
import { friendlyError, issueRunnerTicket } from './cloud';
import { previewOrigin } from './constellation-preview';
import { loadConfig } from './PegaConnect';

/** The first part of the server's app path ("/prweb"): the runner asks the server there whether it is Pega. */
export const pegaRoot = (): string => /^\/[A-Za-z0-9_-]+/.exec(loadConfig().appPath ?? '')?.[0] ?? '/prweb';

let issued: { ticket: Promise<string>; until: number } | null = null;
export function answerPreviews(): () => void {
  const listen = (event: MessageEvent) => {
    if (event.data?.type !== 'studio-preview-locked' || ![previewOrigin('25.1'), previewOrigin('26.1')].includes(event.origin)) return;
    const source = event.source as Window | null;
    if (!source || ![...document.querySelectorAll('iframe')].some(frame => frame.contentWindow === source)) return;
    // The page asks again until it is answered: one ticket serves all of that.
    if (!issued || issued.until < Date.now()) issued = { ticket: issueRunnerTicket(), until: Date.now() + 60_000 };
    issued.ticket.then(ticket => source.postMessage({ type: 'studio-preview-ticket', ticket, root: pegaRoot() }, event.origin),
      error => { issued = null; source.postMessage({ type: 'studio-preview-ticket', error: friendlyError(error) }, event.origin); });
  };
  window.addEventListener('message', listen);
  return () => window.removeEventListener('message', listen);
}
