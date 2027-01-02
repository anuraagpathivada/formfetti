// Dev-server /redesign-folder: the studio writes brief.json for one case type into redesigns/mine/<name>-<id>/ and reads
// the plan.json the person's own AI tool wrote beside it (src/redesign-brief.ts). The page names no folder, file or path:
// it sends the case type's id, name and brief, and this file decides where they go. plan.json is only ever read.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trustedPage } from './backup-server.ts';
import { briefProblem } from './redesign-brief.ts';

export const REDESIGN_HEADER = 'x-studio-redesign';
const MAX_BODY = 5 * 1024 * 1024, MAX_PLAN = 1024 * 1024;
export const slug = (name: string, fallback = 'case-type') => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-$/, '') || fallback;
export const keyOf = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 8);
/** What is really there; a link is neither a file nor a folder here, because it could lead out. */
export const kindOf = (file: string): 'file' | 'folder' | 'other' | '' => { try { const stats = lstatSync(file); return stats.isFile() ? 'file' : stats.isDirectory() ? 'folder' : 'other'; } catch { return ''; } };

export interface PlanAnswer { /** redesigns/mine/…; '' = no brief yet. */ folder: string; brief?: unknown; plan?: unknown; problem?: string }

/** The case type's folder: kept when the case type is renamed. */
function folderOf(root: string, id: string): string {
  if (kindOf(root) !== 'folder') return '';
  const found = readdirSync(root).filter(name => name.endsWith(`-${keyOf(id)}`) && kindOf(path.join(root, name)) === 'folder').sort();
  return found[0] ?? '';
}
const shown = (name: string) => `redesigns/mine/${name}`;

export function writeBrief(root: string, id: string, name: string, brief: unknown): string {
  const problem = briefProblem(brief);
  if (problem) throw new Error('The studio could not read this brief.');
  if (kindOf(root) === 'other' || kindOf(root) === 'file') throw new Error('redesigns/mine is a link or a file, not a folder.');
  const folder = folderOf(root, id) || `${slug(name)}-${keyOf(id)}`, full = path.join(root, folder), target = path.join(full, 'brief.json');
  if (!['', 'folder'].includes(kindOf(full)) || !['', 'file'].includes(kindOf(target))) throw new Error(`${shown(folder)} holds a link where the brief goes. Remove it first.`);
  mkdirSync(full, { recursive: true });
  const draft = path.join(full, `.${randomUUID()}.tmp`);
  try { writeFileSync(draft, `${JSON.stringify(brief, null, 2)}\n`, { flag: 'wx' }); renameSync(draft, target); } catch (error) { rmSync(draft, { force: true }); throw error; }
  return shown(folder);
}

export function readPlanFile(root: string, id: string): PlanAnswer {
  const name = folderOf(root, id);
  if (!name) return { folder: '' };
  const folder = shown(name), answer: PlanAnswer = { folder };
  const read = (file: string): unknown => {
    const full = path.join(root, name, file), kind = kindOf(full);
    if (!kind) return undefined;
    if (kind !== 'file') throw new Error(`${file} is a link or a folder, not a file.`);
    if (lstatSync(full).size > MAX_PLAN * 5 || (file === 'plan.json' && lstatSync(full).size > MAX_PLAN)) throw new Error(`${file} is too large.`);
    try { return JSON.parse(readFileSync(full, 'utf8').replace(/^\uFEFF/, '')) as unknown; } catch { throw new Error(`${file} is not valid JSON.`); }
  };
  try { answer.brief = read('brief.json'); answer.plan = read('plan.json'); } catch (error) { answer.problem = (error as Error).message; }
  return answer;
}

export function redesignFolderMiddleware(root: string) {
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  const idOk = (id: unknown): id is string => typeof id === 'string' && !!id && id.length <= 200;
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (!trustedPage(req, REDESIGN_HEADER)) return send(res, 403, { error: 'The redesign folder is only available to the studio page.' });
    try {
      if (req.method === 'GET') {
        const id = new URL(req.url ?? '/', 'http://studio').searchParams.get('id');
        return idOk(id) ? send(res, 200, readPlanFile(root, id)) : send(res, 400, { error: 'Which case type?' });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'Unknown request.' });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) { size += (chunk as Buffer).length; if (size > MAX_BODY) return send(res, 413, { error: 'This case type is too large for one brief.' }); chunks.push(chunk as Buffer); }
      let body = null as { id?: unknown; name?: unknown; brief?: unknown } | null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: unknown }; } catch { /* refused below */ }
      if (!body || !idOk(body.id) || typeof body.name !== 'string' || body.name.length > 500) return send(res, 400, { error: 'The studio could not read this request.' });
      return send(res, 200, { folder: writeBrief(root, body.id, body.name, body.brief) });
    } catch (error) { return send(res, 500, { error: error instanceof Error ? error.message : 'The redesign folder could not be used.' }); }
  };
}
