// Dev-server /team-folder: designs, case types and components as files in a folder of the team's own Git repository
// (STUDIO_TEAM_FOLDER in .env.local). The studio reads and writes that folder only when asked and never runs Git: pulling,
// committing and pushing stay with the person. The page cannot name the folder, a file or a path: it sends items, and
// this file decides where they go.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trustedPage } from './backup-server.ts';

export const TEAM_HEADER = 'x-studio-team-folder';
/** One subfolder per kind, named as the studio names them. */
export const TEAM_FOLDERS = { design: 'designs', flow: 'case-types', component: 'components', library: 'library', kit: 'kits' } as const;
export type TeamKind = keyof typeof TEAM_FOLDERS;
export interface TeamFile { file: string; id: string; kind: TeamKind; name: string; data: unknown; sha: string }
export interface TeamProblem { file: string; reason: string; /** The item in a file that is there but cannot be used: nothing is saved beside it. */ blocks?: string }
export interface TeamItem { id: string; kind: TeamKind; name: string; data: unknown; /** The file's sha when the page last read it; '' = there was none. */ was: string }

/** A design's ID becomes part of a storage name in the browser; the others can be any short text (an imported kit). */
const validId = (kind: TeamKind, id: unknown): id is string => typeof id === 'string' && !(id in {}) && (kind === 'design' ? /^[A-Za-z0-9_-]{1,100}$/.test(id) && id !== 'v1' : /^[^\u0000-\u001f]{1,100}$/.test(id));
/** The ID in a file that cannot be read as a whole: the studio writes it near the top. */
const idIn = (text: string) => { const id = /"id":\s*"([^"\\\n]{1,100})"/.exec(text.slice(0, 4000))?.[1]; return id ? { blocks: id } : {}; };
const startOf = (file: string) => { const handle = openSync(file, 'r'), start = Buffer.alloc(4000); try { return start.toString('utf8', 0, readSync(handle, start)); } finally { closeSync(handle); } };
const MAX_FILE = 10 * 1024 * 1024, MAX_FILES = 3000, MAX_BODY = 60 * 1024 * 1024;
const isKind = (value: unknown): value is TeamKind => typeof value === 'string' && Object.hasOwn(TEAM_FOLDERS, value);
// Git on Windows may change line endings: that is not a change to the item.
const shaOf = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
const slug = (name: string) => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-$/, '') || 'item';
/** A link could lead out of the folder: only real files and real folders count. */
const real = (file: string, kind: 'file' | 'folder') => { try { const stats = lstatSync(file); return kind === 'file' ? stats.isFile() : stats.isDirectory(); } catch { return false; } };
const there = (file: string) => { try { lstatSync(file); return true; } catch { return false; } };

/** The folder as it can be used, or why not. */
export function teamFolder(setting: string | undefined): { path: string } | { problem: string } | null {
  const value = setting?.trim();
  if (!value) return null;
  if (!path.isAbsolute(value)) return { problem: 'STUDIO_TEAM_FOLDER must be a full path, for example /Users/you/projects/claims/formfetti.' };
  try { if (statSync(value).isDirectory()) return { path: realpathSync(value) }; } catch { /* said below */ }
  return { problem: `The team folder does not exist: ${value}. Create it in your Git repository, or correct STUDIO_TEAM_FOLDER in .env.local.` };
}

/** Half-written files of a studio that stopped while saving (older than a minute, so never one being written now). */
function clearDrafts(folder: string) {
  for (const name of readdirSync(folder)) {
    const file = path.join(folder, name);
    if (/^\.[0-9a-f-]{36}\.tmp$/.test(name) && real(file, 'file') && Date.now() - statSync(file).mtimeMs > 60_000) rmSync(file, { force: true });
  }
}

/** Everything readable in the folder, and what could not be read and why. */
export function readTeamFolder(root: string): { items: TeamFile[]; problems: TeamProblem[]; /** More files than are read: an item that seems new may be in one of them. */ partial?: true } {
  const items: TeamFile[] = [], problems: TeamProblem[] = [];
  let count = 0;
  for (const kind of Object.keys(TEAM_FOLDERS) as TeamKind[]) {
    const folder = path.join(root, TEAM_FOLDERS[kind]);
    if (!there(folder)) continue;
    if (!real(folder, 'folder')) { problems.push({ file: TEAM_FOLDERS[kind], reason: 'This is a link or a file, not a folder.' }); continue; }
    for (const name of readdirSync(folder).filter(entry => entry.endsWith('.json') && !entry.startsWith('.')).sort()) {
      const file = `${TEAM_FOLDERS[kind]}/${name}`, full = path.join(folder, name);
      if (++count > MAX_FILES) { problems.push({ file, reason: `Only the first ${MAX_FILES} files are read.` }); return { items, problems, partial: true }; }
      if (!real(full, 'file')) { problems.push({ file, reason: 'This is a link or a folder, not a file.' }); continue; }
      if (statSync(full).size > MAX_FILE) { problems.push({ file, reason: 'This file is larger than 10 MB.', ...idIn(startOf(full)) }); continue; }
      const text = readFileSync(full, 'utf8');
      if (/^<{7} |^>{7} /m.test(text)) { problems.push({ file, reason: 'Git left a merge conflict in this file. Settle it in Git first: keep one side.', ...idIn(text) }); continue; }
      let value: { formfetti?: unknown; kind?: unknown; id?: unknown; name?: unknown; data?: unknown } | null;
      try { value = JSON.parse(text) as typeof value; } catch { problems.push({ file, reason: 'This file is not valid JSON.', ...idIn(text) }); continue; }
      if (!value || typeof value !== 'object' || value.formfetti !== 1 || !validId(kind, value.id) || typeof value.name !== 'string' || !value.data || typeof value.data !== 'object') { problems.push({ file, reason: 'This file was not written by the studio, or by a newer one.', ...idIn(text) }); continue; }
      if (value.kind !== kind) { problems.push({ file, reason: `This file belongs in another folder (${String(value.kind).slice(0, 20)}).` }); continue; }
      const twin = items.find(item => item.id === value.id);
      if (twin) { problems.push({ file, reason: `This is the same item as ${twin.file}. Delete one of the two files.` }); continue; }
      items.push({ file, id: value.id, kind, name: value.name.slice(0, 200), data: value.data, sha: shaOf(text) });
    }
  }
  return { items, problems };
}

/** Writes the items. One whose file changed since the page read it is refused, so a teammate's work is never written over unseen. */
export function writeTeamFolder(root: string, wanted: readonly TeamItem[]): { saved: string[]; refused: { id: string; name: string; reason: string }[] } {
  const now = readTeamFolder(root);
  const saved: string[] = [], refused: { id: string; name: string; reason: string }[] = [];
  for (const item of wanted) {
    const no = (reason: string) => { refused.push({ id: item.id, name: item.name, reason }); };
    if (!validId(item.kind, item.id)) { no('Its ID has characters the studio does not use. Duplicate it and share the copy.'); continue; }
    const stuck = now.problems.find(problem => problem.blocks === item.id);
    const current = now.items.find(entry => entry.id === item.id);
    if (!current && stuck) { no(`It is in ${stuck.file}, which cannot be used: ${stuck.reason}`); continue; }
    if (!current && now.partial) { no(`The folder has more than ${MAX_FILES} files: the studio cannot tell whether this one is there.`); continue; }
    if (current && current.kind !== item.kind) { no(`${current.file} already uses this item's ID.`); continue; }
    if ((current?.sha ?? '') !== item.was) { no('The file changed while this window was open. Look again, then decide.'); continue; }
    const folder = path.join(root, TEAM_FOLDERS[item.kind]);
    if (there(folder) && !real(folder, 'folder')) { no(`${TEAM_FOLDERS[item.kind]} is a link or a file, not a folder.`); continue; }
    // A renamed item keeps its file, so Git shows a change instead of a deletion and a new file.
    let file = current ? path.basename(current.file) : `${slug(item.name)}-${slug(item.id).slice(0, 8)}.json`;
    // Another item's file, or one that could not be read: never written over.
    if (!current && there(path.join(folder, file))) file = `${slug(item.name)}-${slug(item.id)}.json`;
    if (!current && there(path.join(folder, file))) { no(`${TEAM_FOLDERS[item.kind]}/${file} is already there and cannot be read.`); continue; }
    const text = `${JSON.stringify({ formfetti: 1, kind: item.kind, id: item.id, name: item.name, data: item.data }, null, 2)}\n`;
    if (Buffer.byteLength(text) > MAX_FILE) { no('This item is larger than 10 MB.'); continue; }
    const draft = path.join(folder, `.${randomUUID()}.tmp`);
    try {
      mkdirSync(folder, { recursive: true });
      clearDrafts(folder);
      // Whole or not at all: a full disk never leaves half a file.
      writeFileSync(draft, text, { flag: 'wx' });
      renameSync(draft, path.join(folder, file));
      saved.push(item.id);
    } catch (error) { rmSync(draft, { force: true }); no(error instanceof Error ? error.message : 'The file could not be written.'); }
  }
  return { saved, refused };
}

/** The items in a request, or null when it is not one this page sends. */
function itemsOf(body: unknown): TeamItem[] | null {
  const list = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(list) || list.length > MAX_FILES) return null;
  const ids = new Set<string>();
  for (const item of list as Partial<TeamItem>[]) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || !isKind(item.kind) || typeof item.name !== 'string' || item.name.length > 200 || !item.data || typeof item.data !== 'object' || typeof item.was !== 'string') return null;
    ids.add(item.id);
  }
  return list as TeamItem[];
}

export function teamFolderMiddleware(setting: () => string | undefined) {
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (!trustedPage(req, TEAM_HEADER)) return send(res, 403, { error: 'The team folder is only available to the studio page.' });
    try {
      const folder = teamFolder(setting());
      if (req.method === 'GET') {
        if (!folder) return send(res, 200, { state: 'off' });
        if ('problem' in folder) return send(res, 200, { state: 'problem', problem: folder.problem });
        return send(res, 200, { state: 'on', folder: folder.path, ...readTeamFolder(folder.path) });
      }
      if (req.method === 'POST') {
        if (!folder || 'problem' in folder) return send(res, 409, { error: folder ? folder.problem : 'No team folder is set.' });
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) { size += (chunk as Buffer).length; if (size > MAX_BODY) return send(res, 413, { error: 'Too much to save at once. Tick fewer items.' }); chunks.push(chunk as Buffer); }
        let body: unknown = null;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* refused below */ }
        const items = itemsOf(body);
        if (!items) return send(res, 400, { error: 'The studio could not read this request.' });
        return send(res, 200, writeTeamFolder(folder.path, items));
      }
      return send(res, 405, { error: 'Unknown team folder request.' });
    } catch (error) { return send(res, 500, { error: error instanceof Error ? error.message : 'The team folder could not be read.' }); }
  };
}
