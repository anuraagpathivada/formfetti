// The folders the person's own AI tool and the studio share: what the person shared (designs, briefs) and what the tool made
// (screens, components). Used by the MCP server (server/own-tool.ts) and by the studio's own page (src/own-tool-server.ts).
import { lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { kindOf } from './redesign-folder-server.ts';

export const KINDS = ['design', 'brief', 'screen', 'component'] as const;
export type Kind = typeof KINDS[number];
export const NAME = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
export interface Folders { screens: string; changes: string; redesigns: string; components: string }
export const foldersOf = (root: string): Folders => ({ screens: path.join(root, 'screens', 'mine'), changes: path.join(root, 'screens', 'mine', 'changes'), redesigns: path.join(root, 'redesigns', 'mine'), components: path.join(root, 'components', 'mine') });
export const folderOf = (folders: Folders, kind: Kind) => ({ design: folders.changes, brief: folders.redesigns, screen: folders.screens, component: folders.components })[kind];

/** One list per kind, newest first. Links and hidden names are left out. */
export function found(folders: Folders, kind: Kind): { id: string; at: number }[] {
  const folder = folderOf(folders, kind);
  if (kindOf(path.dirname(folder)) !== 'folder' || kindOf(folder) !== 'folder') return [];
  const main = { design: 'design.json', brief: 'brief.json', screen: '', component: 'component.json' }[kind];
  return readdirSync(folder).flatMap(name => {
    const id = kind === 'screen' ? name.replace(/\.json$/, '') : name;
    if (!NAME.test(id) || (kind === 'screen' ? kindOf(path.join(folder, name)) !== 'file' || !name.endsWith('.json') : kindOf(path.join(folder, name)) !== 'folder' || kindOf(path.join(folder, name, main)) !== 'file')) return [];
    return [{ id, at: lstatSync(path.join(folder, name, main)).mtimeMs }];
  }).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}
