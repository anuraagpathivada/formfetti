// Saved components: a component (or group) a person saves from a design or uploads as a file, kept in the open
// space. On this device only it stays in this browser; in a personal space only its owner sees it; in a team the
// team's members see it (the database enforces that, see supabase/migrations). Synced like designs (src/sync.ts).
import { cloneNode, createNode, defaultTheme, parseDesign } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { localChanged, scopedKey, uniqueName } from './scope.ts';

export interface SavedComponent { id: string; name: string; node: StudioNode; updatedAt: number }
export const COMPONENT_FORMAT = 'constellation-studio/component@1';
const key = () => scopedKey('components.v1');

/** Validates a component with the same rules as a design file; returns the node (throws with a readable message). */
export function validComponentNode(value: unknown): StudioNode {
  const node = value as StudioNode;
  if (!node || typeof node !== 'object' || typeof (node as { kind?: unknown }).kind !== 'string') throw new Error('This is not a Studio component.');
  const holder = { ...createNode('column'), id: '__component__', children: [node] };
  const design = parseDesign({ schemaVersion: 1, name: 'Component', description: '', theme: defaultTheme(), library: 'shadcn', root: holder });
  return design.root.children[0];
}
export function parseSaved(value: unknown): SavedComponent {
  const item = value as SavedComponent;
  if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || !item.name.trim()) throw new Error('Invalid saved component.');
  return { id: item.id, name: item.name.trim().slice(0, 120), node: validComponentNode(item.node), updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now() };
}

export function listComponents(): SavedComponent[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key()) ?? '[]');
    return Array.isArray(value) ? value.flatMap(item => { try { return [parseSaved(item)]; } catch { return []; } }) : [];
  } catch { return []; }
}
function write(items: SavedComponent[], quiet = false) {
  try { localStorage.setItem(key(), JSON.stringify(items)); }
  catch (error) { throw new Error('Browser storage is full: the component could not be saved.', { cause: error }); }
  if (!quiet) localChanged();
}
/** Writes components that came from the space (sync) without marking them as local edits. */
export const writeSyncedComponents = (items: SavedComponent[]) => write(items, true);

/** Saves nodes as one component (several nodes are grouped in a column). Names are unique in the space. */
export function saveComponent(name: string, nodes: readonly StudioNode[]): SavedComponent {
  if (!nodes.length) throw new Error('Select what to save first.');
  const node = nodes.length === 1 ? structuredClone(nodes[0]) : { ...createNode('column'), name: name.trim() || 'Group', children: structuredClone([...nodes]) };
  const items = listComponents();
  const saved: SavedComponent = { id: crypto.randomUUID(), name: uniqueName(name || node.name || 'Component', items.map(item => item.name)), node: validComponentNode(node), updatedAt: Date.now() };
  write([saved, ...items]);
  return saved;
}
export function renameComponent(id: string, name: string) {
  const items = listComponents();
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new Error('Enter a name.');
  if (items.some(item => item.id !== id && item.name.toLowerCase() === clean.toLowerCase())) throw new Error(`A component called "${clean}" already exists here.`);
  write(items.map(item => item.id === id ? { ...item, name: clean, updatedAt: Date.now() } : item));
}
export function deleteComponent(id: string) { write(listComponents().filter(item => item.id !== id)); }

/** A fresh copy (new ids) to insert into a design. */
export const instantiate = (saved: SavedComponent): StudioNode => cloneNode(saved.node);

export const componentFile = (saved: SavedComponent) => JSON.stringify({ format: COMPONENT_FORMAT, name: saved.name, node: saved.node }, null, 2);
/** Reads an uploaded component file (or a Studio clipboard / single-node JSON). */
export function importComponentFile(text: string, fallbackName: string): SavedComponent {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('The file is not JSON.'); }
  const data = value as { format?: unknown; name?: unknown; node?: unknown; nodes?: unknown };
  const nodes = data?.format === COMPONENT_FORMAT ? [data.node] : Array.isArray(data?.nodes) ? data.nodes as unknown[] : [value];
  const valid = nodes.map(validComponentNode);
  return saveComponent(typeof data?.name === 'string' ? data.name : fallbackName, valid);
}
