// Dev-server /screen-folder/change: puts the open design into screens/mine/changes/<name>-<id>/ for the person's own AI tool,
// and reads what the tool made of it. The page sends the design and its id; which files are written, and what is in them,
// is decided here. design.json is the tool's to change, before.json is the design as it was, for the connection to compare with.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trustedPage } from './backup-server.ts';
import { keyOf, kindOf, slug } from './redesign-folder-server.ts';
import { changeBase, changeFile, designStamp } from './screen-change.ts';
import { SCREEN_HEADER, readScreenFile } from './screen-folder-server.ts';
import { parseDesign } from './studio.ts';

const MAX_BODY = 8 * 1024 * 1024;
/** The files are written with line breaks and indents, so a design that fits comes back too. */
export const CHANGE_FILE_MAX = 16 * 1024 * 1024;
export interface ChangeAnswer { /** screens/mine/changes/…; '' = not written yet. */ folder: string; /** The design it was written from (designStamp). */ stamp?: string; value?: unknown; problem?: string }
const shown = (name: string) => `screens/mine/changes/${name}`;

/** The design's folder: kept when the design is renamed. */
function folderOf(root: string, id: string): string {
  if (kindOf(path.dirname(root)) !== 'folder' || kindOf(root) !== 'folder') return '';
  return readdirSync(root).filter(name => name.endsWith(`-${keyOf(id)}`) && kindOf(path.join(root, name)) === 'folder').sort()[0] ?? '';
}

export function writeChange(root: string, id: string, value: unknown): ChangeAnswer {
  const design = parseDesign(value), mine = path.dirname(root);
  for (const folder of [mine, root]) if (!['', 'folder'].includes(kindOf(folder))) throw new Error(`${folder === mine ? 'screens/mine' : 'screens/mine/changes'} is a link or a file, not a folder.`);
  const folder = folderOf(root, id) || `${slug(design.name, 'design')}-${keyOf(id)}`, full = path.join(root, folder), stamp = designStamp(design);
  const files = { 'before.json': { stamp, design: changeBase(design) }, 'design.json': changeFile(design) };
  if (!['', 'folder'].includes(kindOf(full)) || Object.keys(files).some(name => !['', 'file'].includes(kindOf(path.join(full, name))))) throw new Error(`${shown(folder)} holds a link or a folder where the design goes. Remove it first.`);
  mkdirSync(full, { recursive: true });
  // Pictures of the change before this one would be taken for this one.
  for (const name of ['design.png', 'design-phone.png']) if (kindOf(path.join(full, name)) === 'file') rmSync(path.join(full, name));
  for (const [name, content] of Object.entries(files)) {
    const draft = path.join(full, `.${randomUUID()}.tmp`);
    try { writeFileSync(draft, `${JSON.stringify(content, null, 2)}\n`, { flag: 'wx' }); renameSync(draft, path.join(full, name)); } catch (error) { rmSync(draft, { force: true }); throw error; }
  }
  return readChange(root, id);
}

export function readChange(root: string, id: string): ChangeAnswer {
  const name = folderOf(root, id);
  if (!name) return { folder: '' };
  const before = readScreenFile(path.join(root, name, 'before.json'), CHANGE_FILE_MAX).value as { stamp?: unknown; design?: { name?: unknown } } | null | undefined;
  const found = readScreenFile(path.join(root, name, 'design.json'), CHANGE_FILE_MAX), value = found.value as { name?: unknown } | null | undefined;
  // The name it was written with is not a change, also when the design got another one in the studio since.
  if (value && typeof value === 'object' && value.name === before?.design?.name) delete value.name;
  return { folder: shown(name), ...(typeof before?.stamp === 'string' ? { stamp: before.stamp } : {}), ...found };
}

export function screenChangeMiddleware(root: string) {
  const send = (res: ServerResponse, status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
  const idOk = (id: unknown): id is string => typeof id === 'string' && !!id && id.length <= 200;
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (!trustedPage(req, SCREEN_HEADER)) return send(res, 403, { error: 'The screens folder is only available to the studio page.' });
    try {
      if (req.method === 'GET') {
        const id = new URL(req.url ?? '/', 'http://studio').searchParams.get('id');
        return idOk(id) ? send(res, 200, readChange(root, id)) : send(res, 400, { error: 'Which design?' });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'Unknown request.' });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) { size += (chunk as Buffer).length; if (size > MAX_BODY) return send(res, 413, { error: 'This design is too large for a file. Use smaller pictures in it.' }); chunks.push(chunk as Buffer); }
      let body = null as { id?: unknown; design?: unknown } | null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: unknown }; } catch { /* refused below */ }
      if (!body || !idOk(body.id)) return send(res, 400, { error: 'The studio could not read this request.' });
      return send(res, 200, writeChange(root, body.id, body.design));
    } catch (error) { return send(res, 500, { error: error instanceof Error ? error.message : 'The screens folder could not be used.' }); }
  };
}
