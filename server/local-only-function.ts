// Hosted studio: endpoints that only exist on the local studio (npm start) answer with a clear message instead of
// a 404: AI assist (the API key stays in your OS keychain), Publish to Pega (bundles with the DX Component Builder
// on your machine), backups (the hosted studio saves to your space) and the Run in Pega hand-over (local runner).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { withRequestLog } from './log.ts';

function handler(req: IncomingMessage, res: ServerResponse) {
  const path = new URL(req.url ?? '/', 'http://local').searchParams.get('__path') ?? '';
  const what = path.startsWith('ai') ? 'AI assist' : path.startsWith('publish-template') ? 'Publish to Pega' : path.startsWith('backup') ? 'Backups' : 'Run in Pega';
  res.statusCode = 501;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const message = `${what} runs in the local studio (npm start on your machine). The hosted studio keeps your work in your space instead.`;
  res.end(JSON.stringify({ error: message, errorDetails: [{ localizedValue: message }] }));
}

export default withRequestLog('local-only', handler);
