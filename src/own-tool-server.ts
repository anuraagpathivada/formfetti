// Dev-server /own-tool: how to connect the person's own AI tool (scripts/mcp.mjs), what it can read right now, the components
// it made, and "Stop sharing". The page names a kind and an id, never a path.
import { readFileSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { trustedPage } from './backup-server.ts';
import { foldersOf, folderOf, found } from './own-tool-folders.ts';
import { kindOf } from './redesign-folder-server.ts';
import { CHANGE_FILE_MAX } from './screen-change-server.ts';
import { readScreenFile } from './screen-folder-server.ts';

export const OWN_TOOL_HEADER = 'x-studio-own-tool';
export interface SharedItem { kind: 'design' | 'brief'; id: string; name: string; at: number }
export interface MadeComponent { id: string; at: number; /** The import file the check wrote: its name and text. */ file: string; text: string }
export interface OwnToolState { /** What the tool starts. */ script: string; shared: SharedItem[]; components: MadeComponent[] }

export function ownToolState(root: string): OwnToolState {
  const folders = foldersOf(root);
  const nameIn = (file: string, key: string) => { const value = readScreenFile(file, CHANGE_FILE_MAX).value as Record<string, unknown> | null | undefined; return typeof value?.[key] === 'string' ? (value[key] as string).slice(0, 120) : ''; };
  const shared = (['design', 'brief'] as const).flatMap(kind => found(folders, kind).map(({ id, at }) => ({ kind, id, at, name: nameIn(path.join(folderOf(folders, kind), id, kind === 'design' ? 'design.json' : 'brief.json'), kind === 'design' ? 'name' : 'caseType') || id })));
  const components = found(folders, 'component').slice(0, 50).flatMap(({ id, at }) => {
    const folder = path.join(folders.components, id), file = readdirSync(folder).find(name => name.endsWith('.formfetti.json') && kindOf(path.join(folder, name)) === 'file');
    return file ? [{ id, at, file, text: readFileSync(path.join(folder, file), 'utf8') }] : [];
  });
  return { script: path.join(root, 'scripts', 'mcp.mjs'), shared, components };
}

/** The copy goes, with what the tool made of it. Only the files the studio and its tool write: anything else stays. */
export function stopSharing(root: string, kind: unknown, id: unknown): void {
  const folders = foldersOf(root);
  if ((kind !== 'design' && kind !== 'brief') || !found(folders, kind).some(item => item.id === id)) throw new Error('This is not shared any more.');
  const folder = path.join(folderOf(folders, kind), id as string);
  for (const name of kind === 'design' ? ['design.json', 'before.json', 'design.png', 'design-phone.png'] : ['brief.json', 'plan.json']) if (kindOf(path.join(folder, name)) === 'file') rmSync(path.join(folder, name));
  if (!readdirSync(folder).length) rmdirSync(folder);
}

export function ownToolMiddleware(root: string) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
    if (!trustedPage(req, OWN_TOOL_HEADER)) return send(403, { error: 'This is only available to the studio page.' });
    try {
      if (req.method === 'GET') return send(200, ownToolState(root));
      if (req.method !== 'POST') return send(405, { error: 'Unknown request.' });
      let text = '';
      for await (const chunk of req) { text += String(chunk); if (text.length > 2000) return send(413, { error: 'Unknown request.' }); }
      const body = JSON.parse(text) as { kind?: unknown; id?: unknown } | null;
      stopSharing(root, body?.kind, body?.id);
      return send(200, ownToolState(root));
    } catch (error) { return send(400, { error: error instanceof Error && !(error instanceof SyntaxError) ? error.message : 'Unknown request.' }); }
  };
}
