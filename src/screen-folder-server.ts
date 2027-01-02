// Dev-server /screen-folder: the screens the person's own AI tool wrote in screens/mine/*.json (src/screen-file.ts). The
// studio only ever reads here, and the page names no file: it gets the list and looks at each screen itself.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trustedPage } from './backup-server.ts';

export const SCREEN_HEADER = 'x-studio-screens';
export const SCREEN_FILE_MAX = 1024 * 1024, SCREEN_FILES_MAX = 50;
export interface ScreenFile { file: string; /** When it was last written. */ at: number; value?: unknown; problem?: string }
export interface ScreenFiles { files: ScreenFile[]; /** Older files that are not listed. */ more: number }

/** A key written twice in one object: JSON keeps only the last one. */
function twice(json: string): string {
  const open: (Set<string> | null)[] = [];
  let last = '';
  for (const [token] of json.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:,]/g)) {
    if (token === '{') open.push(new Set()); else if (token === '[') open.push(null); else if (token === '}' || token === ']') open.pop();
    else if (token === ':') { const keys = open.at(-1), key = JSON.parse(last) as string; if (keys?.has(key)) return key; keys?.add(key); }
    else if (token !== ',') last = token;
  }
  return '';
}

/** One file, without following a link (it could lead out of the folder) and without quoting what it holds. */
export function readScreenFile(full: string, max = SCREEN_FILE_MAX): Omit<ScreenFile, 'file' | 'at'> {
  const stats = lstatSync(full, { throwIfNoEntry: false });
  if (!stats) return { problem: 'There is no such file.' };
  if (!stats.isFile()) return { problem: 'This is a link or a folder. Put the file itself here.' };
  if (stats.size > max) return { problem: `This file is larger than ${max / 1024 / 1024} MB.` };
  try {
    const json = readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
    let huge = false;
    const value = JSON.parse(json, (_, item: unknown) => { if (typeof item === 'number' && !Number.isFinite(item)) huge = true; return item; }) as unknown;
    // The studio's page would get nothing for such a number, and the check a wrong one.
    if (huge) return { problem: 'A number in this file is too large.' };
    const key = twice(json);
    return key ? { problem: `The key "${/^[\w-]{1,40}$/.test(key) ? key : '…'}" is written twice in the same object. Keep one.` } : { value };
  }
  catch (error) { const where = /position \d+|line \d+ column \d+/.exec((error as Error).message)?.[0]; return { problem: `This is not valid JSON (${where ?? 'check its start and end'}).` }; }
}

/** The newest screens first. */
export function listScreens(root: string): ScreenFiles {
  const folder = lstatSync(root, { throwIfNoEntry: false });
  if (!folder) return { files: [], more: 0 };
  if (!folder.isDirectory()) throw new Error('screens/mine is a link or a file, not a folder.');
  const found = readdirSync(root).filter(name => name.endsWith('.json') && !name.startsWith('.'))
    .flatMap(name => { const stats = lstatSync(path.join(root, name), { throwIfNoEntry: false }); return stats ? [{ file: name, at: stats.mtimeMs }] : []; })
    .sort((a, b) => b.at - a.at || a.file.localeCompare(b.file));
  return { files: found.slice(0, SCREEN_FILES_MAX).map(item => ({ ...item, ...readScreenFile(path.join(root, item.file)) })), more: Math.max(0, found.length - SCREEN_FILES_MAX) };
}

export function screenFolderMiddleware(root: string) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
    if (!trustedPage(req, SCREEN_HEADER)) return send(403, { error: 'The screens folder is only available to the studio page.' });
    if (req.method !== 'GET') return send(405, { error: 'Unknown request.' });
    try { send(200, listScreens(root)); } catch (error) { send(500, { error: error instanceof Error ? error.message : 'The screens folder could not be read.' }); }
  };
}
