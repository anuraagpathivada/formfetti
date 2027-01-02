// Dev-server /figma: reads one frame from Figma for My work → New → From Figma (src/FromFigma.tsx) and answers with the
// screen it makes (src/figma-screen.ts). One request to Figma per import: a free seat has only a few a month. The token comes
// with the request, goes to api.figma.com and nowhere else, and is never stored or logged.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trustedPage } from './backup-server.ts';
import { figmaLink, figmaScreen, tooLarge } from './figma-screen.ts';
import type { FigmaNode, FigmaScreen } from './figma-screen.ts';

export const FIGMA_HEADER = 'x-studio-figma';
const ANSWER_MAX = 40 * 1024 * 1024, BODY_MAX = 4096, WAIT_MS = 60_000;
class Told extends Error { status: number; /** The field it is about. */ at?: 'link' | 'token'; constructor(status: number, message: string, at?: 'link' | 'token') { super(message); this.status = status; this.at = at; } }

async function upTo(stream: AsyncIterable<Uint8Array> | null, max: number, large: string): Promise<string> {
  const chunks: Uint8Array[] = []; let size = 0;
  for await (const chunk of stream ?? []) { size += chunk.length; if (size > max) throw new Told(413, large); chunks.push(chunk); }
  return Buffer.concat(chunks).toString('utf8');
}
/** "in 3 minutes", from Figma's Retry-After (seconds). */
export function waitWords(after: string | null): string {
  const seconds = Number(after);
  if (!after || !Number.isFinite(seconds) || seconds <= 0) return 'later';
  const [amount, unit] = seconds < 90 ? [Math.ceil(seconds), 'second'] : seconds < 5400 ? [Math.round(seconds / 60), 'minute'] : seconds < 129_600 ? [Math.round(seconds / 3600), 'hour'] : [Math.round(seconds / 86_400), 'day'];
  return `in ${amount} ${unit}${amount === 1 ? '' : 's'}`;
}

export async function readFigma(link: string, token: string, ask: typeof fetch = fetch): Promise<FigmaScreen> {
  let place: { key: string; node: string };
  try { place = figmaLink(link); } catch (error) { throw new Told(400, (error as Error).message, 'link'); }
  if (!/^[\w-]{20,300}$/.test(token)) throw new Told(400, 'This does not look like a Figma access token.', 'token');
  let response: Response;
  try {
    response = await ask(`https://api.figma.com/v1/files/${place.key}/nodes?ids=${encodeURIComponent(place.node)}`, { headers: { 'X-Figma-Token': token }, redirect: 'error', signal: AbortSignal.timeout(WAIT_MS) });
  } catch (error) { throw new Told(502, (error as Error).name === 'TimeoutError' ? 'Figma did not answer within a minute. Choose a smaller frame.' : 'The studio cannot reach api.figma.com from this computer. Check the network or its proxy.'); }
  if (response.status === 401 || response.status === 403) throw new Told(403, 'Figma refused. The token is wrong, has expired, may not read file content, or your account cannot open this file.');
  if (response.status === 404) throw new Told(404, 'Figma has no such file for this account. Check the link.', 'link');
  if (response.status === 429) throw new Told(429, `Figma allows no more reads for now. Try again ${waitWords(response.headers.get('retry-after'))}.${Number(response.headers.get('retry-after')) > 3600 ? ' View seats and files in a free plan have only a few reads a month.' : ''}`);
  if (response.status === 400) throw new Told(400, 'Figma cannot read this file. Check that the link opens a design file.');
  if (!response.ok) throw new Told(502, `Figma answered with an error (${response.status}). Try again later.`);
  let answer: { nodes?: Record<string, { document?: FigmaNode } | null> };
  try { answer = JSON.parse(await upTo(response.body as unknown as AsyncIterable<Uint8Array>, ANSWER_MAX, 'This frame is too large. Choose a smaller one.')) as typeof answer; }
  catch (error) { if (error instanceof Told) throw error; throw new Told(502, 'Figma answered with something the studio cannot read.'); }
  const node = answer.nodes?.[place.node]?.document;
  if (!node) throw new Told(404, 'The file has no such frame any more. Copy the link again.', 'link');
  if (node.type === 'CANVAS' || node.type === 'DOCUMENT') throw new Told(400, 'This link is for a whole page. Choose one frame in it and copy its link.', 'link');
  if (tooLarge(node)) throw new Told(413, 'This frame is too large. Choose a smaller one.');
  const screen = figmaScreen(node);
  if (!(screen.file.parts as unknown[]).length) throw new Told(422, 'The studio found no text or fields in this frame.');
  return screen;
}

export function figmaMiddleware(ask: typeof fetch = fetch) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
    if (!trustedPage(req, FIGMA_HEADER)) return send(403, { error: 'Figma import is only available to the studio page.' });
    if (req.method !== 'POST') return send(405, { error: 'Unknown request.' });
    try {
      let body: { link?: unknown; token?: unknown };
      try { body = JSON.parse(await upTo(req, BODY_MAX, 'The link is too long.')) as typeof body; } catch (error) { if (error instanceof Told) throw error; throw new Told(400, 'The request could not be read.'); }
      send(200, await readFigma(String(body?.link ?? ''), String(body?.token ?? '').trim(), ask));
    } catch (error) { send(error instanceof Told ? error.status : 500, { error: error instanceof Told ? error.message : 'The frame could not be turned into a screen. Please report this problem.', ...(error instanceof Told && error.at ? { at: error.at } : {}) }); }
  };
}
