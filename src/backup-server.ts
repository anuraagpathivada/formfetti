// Dev-server /backup endpoints: the studio keeps designs, flows and settings in browser storage, which is lost when
// site data is cleared. The studio posts a snapshot here regularly; snapshots are files in <project>/.studio-backups
// (git-ignored, owner-only). Only the studio page itself may call these (host, origin and a custom header checked).
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { STUDIO_HOSTS } from './ai-server.ts';

export const BACKUP_HEADER = 'x-studio-backup';
export const MAX_BACKUPS = 40;
const MAX_BYTES = 25 * 1024 * 1024;
const FILE = /^backup-\d{8}T\d{6}Z(?:-\d+)?\.json$/;

/** A request from the studio's own page on this computer, and not from another site or another program's page. */
export function trustedPage(req: Pick<IncomingMessage, 'headers' | 'method'>, header: string): boolean {
  const host = String(req.headers.host ?? '');
  if (!STUDIO_HOSTS.includes(host)) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && !STUDIO_HOSTS.some(allowed => origin === `http://${allowed}`)) return false;
  if (req.method !== 'GET' && origin === undefined) return false;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return false;
  return req.headers[header] === '1';
}
export const backupTrusted = (req: Pick<IncomingMessage, 'headers' | 'method'>) => trustedPage(req, BACKUP_HEADER);

/** A backup is the studio's browser storage: { version: 1, at, entries: { key: value } } with constellation-studio.* keys only. */
export function validBackup(value: unknown): value is { version: 1; at: string; entries: Record<string, string> } {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  return data.version === 1 && typeof data.at === 'string' && !!data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries)
    && Object.entries(data.entries as Record<string, unknown>).every(([key, entry]) => key.startsWith('constellation-studio.') && typeof entry === 'string');
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

export function backupMiddleware(directory: string) {
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  const files = () => { try { return readdirSync(directory).filter(name => FILE.test(name)).sort().reverse(); } catch { return []; } };
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (!backupTrusted(req)) return send(res, 403, { error: 'Backups are only available to the studio page.' });
    const name = (req.url ?? '/').replace(/^\/+|\?.*$/g, '');
    try {
      if (req.method === 'GET' && !name) {
        return send(res, 200, files().map(file => {
          const stats = statSync(path.join(directory, file));
          let designs = 0;
          try { designs = Object.keys(JSON.parse(readFileSync(path.join(directory, file), 'utf8')).entries).filter(key => key.startsWith('constellation-studio.design.') && key !== 'constellation-studio.design.v1').length; } catch { /* unreadable */ }
          return { file, at: stats.mtime.toISOString(), bytes: stats.size, designs };
        }));
      }
      if (req.method === 'GET' && FILE.test(name)) return send(res, 200, JSON.parse(readFileSync(path.join(directory, name), 'utf8')));
      if (req.method === 'POST' && !name) {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) { size += (chunk as Buffer).length; if (size > MAX_BYTES) return send(res, 413, { error: 'Backup too large.' }); chunks.push(chunk as Buffer); }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!validBackup(body)) return send(res, 400, { error: 'Not a studio backup.' });
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        let file = `backup-${stamp(new Date())}.json`;
        for (let index = 1; files().includes(file); index++) file = `backup-${stamp(new Date())}-${index}.json`;
        writeFileSync(path.join(directory, file), JSON.stringify(body), { mode: 0o600 });
        for (const old of files().slice(MAX_BACKUPS)) unlinkSync(path.join(directory, old));
        return send(res, 201, { file });
      }
      return send(res, 404, { error: 'Unknown backup request.' });
    } catch (error) {
      return send(res, 500, { error: error instanceof Error ? error.message : 'Backup failed.' });
    }
  };
}
