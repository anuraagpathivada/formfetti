// The page an online runner shows until the visitor has a pass (scripts/build-runner-hosted.mjs, docs/hosting.md). Pega's
// components are licensed for use with Pega software only, so none of the runner's own files are served without one. This
// page holds no Pega code: it asks the studio for a runner ticket (which the database gives only to a signed-in person with
// a registered Pega server), trades it for the pass at /runner-session, and loads the page again.
declare const __STUDIO_ORIGIN__: string;
const TICKET = /^[0-9a-f]{64}$/;
const embedded = window.parent !== window;
type Given = { ticket?: string; root?: string; error?: string };

/** The ticket from the studio window that shows (preview) or opened (Run in Pega) this page: only from the studio's origin. */
function fromStudio(target: Window, ask: string, answer: string, waitMs: number): Promise<Given> {
  return new Promise(resolve => {
    const done = (value: Given) => { removeEventListener('message', listen); clearInterval(asking); clearTimeout(timer); resolve(value); };
    const listen = (event: MessageEvent) => {
      if (event.origin !== __STUDIO_ORIGIN__ || event.source !== target || event.data?.type !== answer) return;
      if (typeof event.data.error === 'string') done({ error: event.data.error.slice(0, 300) });
      else if (TICKET.test(event.data.ticket)) done({ ticket: event.data.ticket, root: typeof event.data.root === 'string' ? event.data.root : undefined });
    };
    const request = () => { try { target.postMessage({ type: ask }, __STUDIO_ORIGIN__); } catch { /* closed */ } };
    addEventListener('message', listen);
    const asking = setInterval(request, 700);
    const timer = setTimeout(() => done({}), waitMs);
    request();
  });
}

const session = (given: Given) => fetch('/runner-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ files: true, ticket: given.ticket, root: given.root }) });

async function open(): Promise<string> {
  let given: Given;
  if (embedded) given = await fromStudio(window.parent, 'studio-preview-locked', 'studio-preview-ticket', 10_000);
  else {
    // A ticket kept from earlier (its cookie goes along by itself) is enough after a new version of the runner.
    if ((await session({})).ok) return finish();
    // In the address for a window opened to record a case. The page itself reads it again, and asks the person first.
    const hash = /(?:^#|&)ticket=([0-9a-f]{64})(?:&|$)/.exec(location.hash)?.[1];
    given = window.opener ? await fromStudio(window.opener as Window, 'studio-runner-ticket-request', 'studio-runner-ticket', hash ? 3000 : 12_000) : {};
    if (!given.ticket && hash) given = { ticket: hash };
  }
  if (given.error) return given.error;
  if (!given.ticket) return 'Open this from Formfetti: connect to your Pega server there, then press Run in Pega.';
  const answer = await session(given);
  if (!answer.ok) return String((await answer.json().catch(() => null))?.error_description ?? 'The runner could not be opened. Try again.');
  return finish();
}

/** Loads the real page, but only once the pass works: a browser that refuses the cookie would come back here for ever. */
async function finish(): Promise<string> {
  const ready = await fetch('/files-ready.txt', { cache: 'no-store', credentials: 'same-origin' }).then(async answer => answer.ok && (await answer.text()).trim() === 'ready', () => false);
  if (!ready) return "Your browser does not let this page keep its pass. Allow cookies for it, or use the studio's own preview.";
  location.reload();
  return '';
}

void open().catch(() => 'The runner did not answer. Check your connection, then try again.').then(message => {
  if (!message) return;
  document.getElementById('message')!.textContent = message;
  if (embedded) window.parent.postMessage({ type: 'studio-preview-refused', message }, __STUDIO_ORIGIN__);
});
