// Projects home (UX round 2026-12-05, mockup 07): one project per Pega application per server — two apps on one
// instance are two projects, the same app on dev and test is two projects. Each project remembers its own connection;
// several connections are saved, one is live at a time. Designs carry a project tag; untagged ones are "My designs".
// Pure helpers over localStorage, tested in projects.test.ts. Never stores passwords, tokens or (unless the person
// chose "remember") client secrets: the same rule as the live connection (src/PegaConnect.tsx).
import type { PegaConfig } from './pega.ts';
import type { DesignMeta } from './store.ts';

export const CONNECTIONS_KEY = 'constellation-studio.connections';
export const DESIGN_PROJECTS_KEY = 'constellation-studio.design-projects';
export const MY_DESIGNS = 'mine';

export interface SavedConnection {
  /** The project key: server origin + application alias. */
  key: string;
  name: string;
  host: string;
  savedAt: number;
  config: Omit<PegaConfig, 'password' | 'accessToken'>;
}
export interface Project { key: string; name: string; host: string; connection: SavedConnection | null; designs: DesignMeta[] }

const read = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };

function originOf(server: string) {
  try { const url = new URL(server.trim()); return `${url.protocol}//${url.host.toLowerCase()}`; } catch { return server.trim().toLowerCase().replace(/\/+$/, ''); }
}
/** "https://host|alias": a project is one application on one server. Empty when no server is set. */
export function projectKey(config: Pick<PegaConfig, 'server' | 'appAlias'>): string {
  const origin = originOf(config.server ?? '');
  return origin ? `${origin}|${(config.appAlias ?? '').trim().toLowerCase()}` : '';
}
export function projectName(config: Pick<PegaConfig, 'server' | 'appAlias'>): string {
  const alias = (config.appAlias ?? '').trim();
  return alias ? alias.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()) : hostOf(config.server);
}
const hostOf = (server: string) => { try { return new URL(server).host; } catch { return server; } };

export function listConnections(): SavedConnection[] {
  const list = read<SavedConnection[]>(CONNECTIONS_KEY, []);
  return Array.isArray(list) ? list.filter(entry => entry && typeof entry.key === 'string' && entry.config).sort((a, b) => b.savedAt - a.savedAt) : [];
}
/** Saves (or refreshes) the connection of a project after a successful Connect. Returns its key ('' when no server). */
export function rememberConnection(config: PegaConfig, now = Date.now()): string {
  const key = projectKey(config);
  if (!key) return '';
  const { password: _password, accessToken: _token, clientSecret, ...safe } = config;
  const entry: SavedConnection = { key, name: projectName(config), host: hostOf(config.server), savedAt: now, config: { ...safe, clientSecret: config.rememberSecret ? clientSecret : '' } };
  try { localStorage.setItem(CONNECTIONS_KEY, JSON.stringify([entry, ...listConnections().filter(item => item.key !== key)])); } catch { /* storage full */ }
  return key;
}
export function forgetConnection(key: string) {
  try { localStorage.setItem(CONNECTIONS_KEY, JSON.stringify(listConnections().filter(item => item.key !== key))); } catch { /* storage full */ }
}

export function designProjects(): Record<string, string> {
  const map = read<Record<string, string>>(DESIGN_PROJECTS_KEY, {});
  return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
}
/** Puts a design in a project, or back in My designs (key '' or MY_DESIGNS). */
export function moveDesign(designId: string, key: string) {
  const map = { ...designProjects() };
  if (!key || key === MY_DESIGNS) delete map[designId]; else map[designId] = key;
  try { localStorage.setItem(DESIGN_PROJECTS_KEY, JSON.stringify(map)); } catch { /* storage full */ }
}

/** Projects for the home: every saved connection (even with no designs yet), every project a design is tagged with,
 *  then My designs last. Designs newest first inside each. */
export function groupProjects(designs: DesignMeta[], tags: Record<string, string>, connections: SavedConnection[]): Project[] {
  const byKey = new Map<string, Project>();
  for (const connection of connections) byKey.set(connection.key, { key: connection.key, name: connection.name, host: connection.host, connection, designs: [] });
  const mine: Project = { key: MY_DESIGNS, name: 'My designs', host: '', connection: null, designs: [] };
  for (const design of [...designs].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const key = tags[design.id];
    if (!key) { mine.designs.push(design); continue; }
    if (!byKey.has(key)) { const [origin, alias] = key.split('|'); byKey.set(key, { key, name: projectName({ server: origin, appAlias: alias }), host: hostOf(origin), connection: null, designs: [] }); }
    byKey.get(key)!.designs.push(design);
  }
  const projects = [...byKey.values()].sort((a, b) => (b.designs[0]?.updatedAt ?? b.connection?.savedAt ?? 0) - (a.designs[0]?.updatedAt ?? a.connection?.savedAt ?? 0));
  return [...projects, mine];
}
