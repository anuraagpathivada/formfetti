/**
 * Which exact Infinity patch a Pega server runs, as Pega itself reports it.
 *
 * Connect to Pega asks, read-only:
 * - the bootstrap configuration (`D_pxBootstrapConfig`): its static content address names the Constellation build the
 *   server's own portals load, e.g. https://release.constellation.pega.com/26.1.1-105720/react/prod/ (live 26.1.1,
 *   2026-11-21: the only place that server reports its patch to an API sign-in);
 * - then the session details (`D_pxSessionDetails`): the first version-like value under a version or release key.
 * Not the runner: PCore.getPCoreVersion() there is the React SDK's bundled Constellation (26.1.0 against a 26.1.1
 * server, seen live), not the server's.
 * The result preselects the version in Connect to Pega; the person can still change it.
 */
import { lineOfPatch } from './pega.ts';
import type { PegaVersion } from './pega.ts';
import { writeStoredJson } from './storage.ts';

export type DetectedPatch = {
  /** "26.1.1" */
  patch: string;
  /** The release line when the studio supports this patch, else null (older, or a patch newer than the studio knows). */
  line: PegaVersion | null;
  source: 'connect' | 'runner';
  at: number;
};

const VERSION = /\b(\d{2})\.(\d{1,2})\.(\d{1,3})\b/;

/** "Pega Infinity 26.1.1 (build …)" → "26.1.1"; null for anything that is not an Infinity version (23.1 or newer). */
export function patchFromText(text: unknown): string | null {
  if (typeof text !== 'string' && typeof text !== 'number') return null;
  const match = VERSION.exec(String(text));
  if (!match) return null;
  const major = Number(match[1]);
  return major >= 23 && major <= 40 ? `${major}.${Number(match[2])}.${Number(match[3])}` : null;
}

/** The first Infinity version under a key naming a version or release, searched breadth-first (at most 4 levels). */
export function versionIn(data: unknown): string | null {
  let level: unknown[] = [data];
  for (let depth = 0; depth < 4 && level.length; depth++) {
    const next: unknown[] = [];
    for (const value of level) {
      if (!value || typeof value !== 'object') continue;
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
        if (/version|release/i.test(key) && !/sdk|api|schema|cosmos|java|browser|jdbc|database|db/i.test(key)) {
          const patch = patchFromText(item);
          if (patch) return patch;
        }
        if (item && typeof item === 'object') next.push(item);
      }
    }
    level = next.slice(0, 200);
  }
  return null;
}

/** The Pega Infinity patch the studio was tested on live (README, docs/terms.md). Others were checked offline only. */
export const LIVE_TESTED_PATCH = '26.1.1';
/** Review A3: a plain note when the connected server is on a release line never run live (25.1): built and linted with
 *  Pega's own 25.1 tools, but nothing it does in Pega was seen working there. '' for 26.1. */
export function unverifiedVersionNote(line: string | undefined): string {
  return /^25\./.test(line ?? '') ? `Unverified on Infinity 25.1: the studio was tested live on Infinity ${LIVE_TESTED_PATCH} only (25.1 builds and lint run offline with Pega's 25.1 tools). Check the result in Pega, and report what you find.` : '';
}
export const detected = (patch: string, source: DetectedPatch['source'], at = Date.now()): DetectedPatch =>
  ({ patch, line: lineOfPatch(patch), source, at });

/** One line for Connect to Pega about a detected patch and the chosen one. */
export function detectedNote(found: DetectedPatch | null, chosen: string): string {
  if (!found) return '';
  const from = found.source === 'runner' ? 'the runner' : 'Connect';
  if (found.patch === chosen) return `Pega reports Infinity ${found.patch} (read by ${from}).`;
  if (found.line) return `Pega reports Infinity ${found.patch} (read by ${from}), but Infinity ${chosen} is selected.`;
  const major = Number(found.patch.split('.')[0]);
  return major < 25
    ? `Pega reports Infinity ${found.patch}. The studio is built for Infinity 25.1 and newer; older versions are not supported yet.`
    : `Pega reports Infinity ${found.patch}, which this studio does not list yet. Pick the closest version below it.`;
}

// ---- Remembered per server, in this browser ----
const KEY = 'constellation-studio.pega-detected';
const serverKey = (server: string) => { try { return new URL(server.trim()).origin.toLowerCase(); } catch { return ''; } };

function readAll(): Record<string, DetectedPatch> {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

export function rememberDetected(server: string, found: DetectedPatch) {
  const key = serverKey(server);
  if (!key) return;
  writeStoredJson(KEY, { ...readAll(), [key]: found });
}

export function detectedFor(server: string): DetectedPatch | null {
  const found = readAll()[serverKey(server)];
  // Older studios also stored the runner's report, which is the React SDK's own Constellation, not the server's: ignored.
  const patch = found?.source === 'runner' ? null : patchFromText(found?.patch);
  return patch ? detected(patch, 'connect', Number(found.at) || 0) : null;
}

/** The version the server itself reported at Connect, for text that says "your Pega": undefined when it never did, or when
 *  someone chose another version by hand since (then nothing is claimed about the server). */
export function reportedPatch(server: string, chosen: string): string | undefined {
  const found = server.trim() ? detectedFor(server)?.patch : undefined;
  return found && found === chosen ? found : undefined;
}

/** The patch in a Constellation static content address ("…/26.1.1-105720/react/prod/") anywhere in the bootstrap data. */
export function bootstrapPatch(data: unknown): string | null {
  let text = '';
  try { text = typeof data === 'string' ? data : JSON.stringify(data ?? ''); } catch { return null; }
  const match = /\/(\d{2}\.\d{1,2}\.\d{1,3})-\d+\/react\//.exec(text.replace(/\\/g, ''));
  return match ? patchFromText(match[1]) : null;
}

/** Ask Pega (read-only) which version it runs; null when it does not say. A refused or failing call is skipped. */
export async function detectPatch(client: { requestRaw: (path: string) => Promise<{ ok: boolean; data: unknown }> }): Promise<string | null> {
  const ask = async (path: string, read: (data: unknown) => string | null) => {
    try { const response = await client.requestRaw(path); return response.ok ? read(response.data) : null; } catch { return null; }
  };
  return await ask('data_views/D_pxBootstrapConfig', bootstrapPatch) ?? await ask('data_views/D_pxSessionDetails', versionIn);
}

