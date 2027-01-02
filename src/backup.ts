// Studio backups (client side): snapshots of the studio's browser storage (designs, versions, flows, settings) sent to
// the dev server's /backup endpoint (src/backup-server.ts), which keeps them as files in .studio-backups/. Secrets are
// never included: the Pega client secret is stripped and passwords/tokens are never stored in the first place.
const PREFIX = 'constellation-studio.';
const PEGA_KEY = 'constellation-studio.pega';
const HEADERS = { 'Content-Type': 'application/json', 'x-studio-backup': '1' };

export interface BackupInfo { file: string; at: string; bytes: number; designs: number }

/** The storage entries a backup holds (no client secret). */
export function snapshotEntries(storage: Pick<Storage, 'length' | 'key' | 'getItem'> = localStorage): Record<string, string> {
  const entries: Record<string, string> = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(PREFIX)) continue;
    let value = storage.getItem(key) ?? '';
    if (key === PEGA_KEY) { try { const { clientSecret: _secret, password: _password, accessToken: _token, ...safe } = JSON.parse(value); value = JSON.stringify(safe); } catch { continue; } }
    entries[key] = value;
  }
  return entries;
}
export const designCount = (entries: Record<string, string>) => Object.keys(entries).filter(key => key.startsWith(`${PREFIX}design.`) && key !== `${PREFIX}design.v1`).length;

/** Something a person made: a design, a case type, or a component of their own. An empty studio is not worth a backup. */
export const hasWork = (entries: Record<string, string>) => designCount(entries) > 0 || WORK_KEYS.some(key => {
  try { const value: unknown = JSON.parse(entries[`${PREFIX}${key}`] ?? '[]'); return Array.isArray(value) && value.length > 0; } catch { return true; }
});
const WORK_KEYS = ['flows.v1', 'library.v1', 'components.v1'];

let lastSent = '';
/** Sends a snapshot when anything changed since the last one. Returns the file name, or '' when nothing was sent. */
export async function backupNow(force = false): Promise<string> {
  const entries = snapshotEntries();
  if (!hasWork(entries)) return ''; // never overwrite good backups with an empty studio
  const fingerprint = JSON.stringify(entries);
  if (!force && fingerprint === lastSent) return '';
  const response = await fetch('/backup', { method: 'POST', headers: HEADERS, body: JSON.stringify({ version: 1, at: new Date().toISOString(), entries }) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `Backup failed (${response.status}).`);
  lastSent = fingerprint;
  return (await response.json()).file as string;
}
export async function listBackups(): Promise<BackupInfo[]> {
  const response = await fetch('/backup', { headers: HEADERS });
  if (!response.ok) return [];
  const list = await response.json();
  return Array.isArray(list) ? list : [];
}
/** Writes a backup's entries back into browser storage (existing keys are replaced; a client secret kept in this browser stays). */
export async function restoreBackup(file: string, storage: Pick<Storage, 'setItem' | 'getItem'> = localStorage): Promise<number> {
  const response = await fetch(`/backup/${encodeURIComponent(file)}`, { headers: HEADERS });
  if (!response.ok) throw new Error(`Could not read ${file}.`);
  const data = await response.json();
  const entries = data?.entries && typeof data.entries === 'object' ? data.entries as Record<string, unknown> : {};
  let count = 0;
  for (const [key, value] of Object.entries(entries)) {
    if (!key.startsWith(PREFIX) || typeof value !== 'string') continue;
    // A team space's copy is the space's to keep: restoring it here could drop a case type or a redesign mark there on
    // the next sync (review afe8fbf). Device work only.
    if (key.startsWith('constellation-studio.space.')) continue;
    if (key === PEGA_KEY) {
      try { const secret = JSON.parse(storage.getItem(PEGA_KEY) ?? '{}').clientSecret; storage.setItem(key, JSON.stringify({ ...JSON.parse(value), ...(secret ? { clientSecret: secret } : {}) })); count++; } catch { /* skip */ }
      continue;
    }
    // A redesign mark on this device's copy of a design stays (an older backup never lets a redesign out of the guard).
    if (key.startsWith('constellation-studio.design.')) {
      try {
        const here = JSON.parse(storage.getItem(key) ?? '{}') as { origin?: unknown; sample?: unknown };
        const kept = here.origin;
        const restored = JSON.parse(value) as Record<string, unknown>;
        const sample = here.sample === true && restored.sample !== true;
        if (sample) restored.sample = true;
        if ((kept === 'redesign' || kept === 'ai-layout') && restored.origin !== 'redesign' && restored.origin !== 'ai-layout') { storage.setItem(key, JSON.stringify({ ...restored, origin: kept })); count++; continue; }
        if (sample) { storage.setItem(key, JSON.stringify(restored)); count++; continue; }
      } catch { /* not JSON: restored as it is */ }
    }
    // Holds on a case type stay too: what this device held, or linked, is added to the restored case type.
    if (key === 'constellation-studio.flows.v1') {
      try {
        const before = JSON.parse(storage.getItem(key) ?? '[]') as { id?: string; heldRedesigns?: string[]; stages?: { steps?: { redesignId?: string; versions?: string[] }[] }[] }[];
        const restored = JSON.parse(value) as typeof before;
        if (Array.isArray(before) && Array.isArray(restored)) {
          const held = (flow: (typeof before)[number]) => [...(flow.heldRedesigns ?? []), ...(flow.stages ?? []).flatMap(stage => (stage.steps ?? []).flatMap(step => [step.redesignId ?? '', ...(step.versions ?? [])]))].filter(Boolean);
          const merged = restored.map(flow => { const prev = before.find(item => item.id === flow.id); if (!prev) return flow; const now = new Set(held({ ...flow, heldRedesigns: [] })); const extra = held(prev).filter(id => !now.has(id)); return extra.length ? { ...flow, heldRedesigns: [...new Set([...(flow.heldRedesigns ?? []), ...extra])] } : flow; });
          storage.setItem(key, JSON.stringify(merged)); count++; continue;
        }
      } catch { /* not JSON: restored as it is */ }
    }
    storage.setItem(key, value);
    count++;
  }
  return count;
}
