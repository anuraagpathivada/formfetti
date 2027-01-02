// The local studio's activity log endpoint (POST /activity-log; vite.config.ts): the studio page sends its activity
// entries (src/activity-ship.ts) and the server writes them to rolling files in logs/activity (and to stdout or a
// collector when STUDIO_ACTIVITY_* asks for it: server/activity-sink.ts). The same server runs in the Docker image, so a
// self-hosted studio streams the same way. Only the studio page on this computer may send (like backups).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { hostname, userInfo } from 'node:os';
import { deliver, readBatch, readJson, sinkSettings } from '../server/activity-sink.ts';
import { STUDIO_HOSTS } from './ai-server.ts';

export const ACTIVITY_HEADER = 'x-studio-activity';

/** Same-origin requests from the studio page on this computer, with the studio's header. */
export function activityTrusted(req: Pick<IncomingMessage, 'headers' | 'method'>, hosts: readonly string[] = STUDIO_HOSTS): boolean {
  const host = String(req.headers.host ?? '');
  if (!hosts.includes(host)) return false;
  const origin = req.headers.origin;
  if (origin === undefined || !hosts.some(allowed => origin === `http://${allowed}`)) return false;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return false;
  return req.headers[ACTIVITY_HEADER] === '1';
}

const actorOf = () => { try { return `local:${userInfo().username}`; } catch { return 'local'; } };

export function activityMiddleware(defaultDir: string, env: Record<string, string | undefined> = process.env) {
  const settings = sinkSettings(env, { dir: defaultDir });
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') return send(405, { error: 'POST only' });
    if (!activityTrusted(req)) return send(403, { error: 'Only the studio page sends its activity.' });
    try {
      const records = readBatch(await readJson(req), { actor: actorOf(), instance: env.STUDIO_INSTANCE || hostname(), version: env.STUDIO_VERSION });
      await deliver(records, settings);
      return send(200, { stored: records.length });
    } catch (error) { return send(400, { error: (error as Error).message }); }
  };
}
