// Where the studio's activity log goes beyond the browser (src/activity-log.ts, docs/designing.md "Activity log").
// The studio page sends its entries in small batches; this module checks them, adds who and where on the server side,
// and writes them to the sinks configured on the server:
//   file    rolling JSON-lines files (one entry per line), a new file per day or per N hours and when a file reaches its
//           size cap, files older than the retention removed. Any log shipper can tail them (Splunk Universal
//           Forwarder, Fluent Bit, Vector, Filebeat…).
//   stdout  one JSON line per entry (server/log.ts format), for containers and hosting log drains.
//   http    POST to a collector: Splunk HTTP Event Collector, or any HTTPS endpoint taking a JSON array.
// Settings come from the server's environment only (never the browser), so a collector's token stays on the server.
// The entries were already cleaned in the browser; they are cleaned again here (cleanActivity), and nothing but the fields
// below is kept.
import { appendFileSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { logEvent } from './log.ts';
import { cleanActivity } from '../src/activity-log.ts';

export const AREAS = ['pega', 'setup', 'publish', 'ai', 'studio'] as const;
export const STATUSES = ['ok', 'warning', 'error', 'info'] as const;
export const BATCH_MAX = 200;
export const BODY_MAX = 512_000;

/** One entry as stored and streamed. */
export interface ActivityRecord {
  ts: string;
  source: 'constellation-studio';
  kind: 'activity';
  area: typeof AREAS[number];
  status: typeof STATUSES[number];
  title: string;
  detail?: string;
  ms?: number;
  /** The browser tab the entry came from (random per tab), so one person's tabs and visits can be told apart. */
  tab: string;
  /** Who: the studio account's ID online; the operating-system user on a studio run on your own computer. */
  actor: string;
  /** Which studio: the server's STUDIO_INSTANCE (default: its host name). */
  instance: string;
  version?: string;
}

const text = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';

/** The records of a posted batch; throws with a readable message for anything else. */
export function readBatch(body: unknown, who: { actor: string; instance: string; version?: string }): ActivityRecord[] {
  const batch = body as { tab?: unknown; entries?: unknown } | null;
  const tab = text(batch?.tab, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(tab)) throw new Error('A batch needs the tab ID.');
  if (!Array.isArray(batch?.entries) || batch!.entries.length > BATCH_MAX) throw new Error(`A batch holds 1 to ${BATCH_MAX} entries.`);
  return (batch!.entries as unknown[]).flatMap(raw => {
    const entry = raw as Record<string, unknown> | null;
    if (!entry || typeof entry !== 'object') return [];
    const area = AREAS.find(item => item === entry.area);
    const status = STATUSES.find(item => item === entry.status);
    const at = typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : NaN;
    const title = text(entry.title, 300);
    if (!area || !status || !title || Number.isNaN(at)) return [];
    const record: ActivityRecord = { ts: new Date(at).toISOString(), source: 'constellation-studio', kind: 'activity', area, status, title: cleanActivity(title, 300), tab, actor: who.actor, instance: who.instance };
    const detail = cleanActivity(text(entry.detail, 4000));
    if (detail) record.detail = detail;
    if (typeof entry.ms === 'number' && Number.isFinite(entry.ms) && entry.ms >= 0) record.ms = Math.round(entry.ms);
    if (who.version) record.version = who.version;
    return [record];
  });
}

/** The server's activity settings (environment). */
export interface SinkSettings {
  /** Folder for the rolling files; '' = no files. */
  dir: string;
  /** A new file every `rotateHours` hours (24 = one per day). */
  rotateHours: number;
  /** A file is closed at this size and the next one opened (bytes). */
  maxBytes: number;
  /** Files older than this are removed (days). */
  keepDays: number;
  stdout: boolean;
  httpUrl: string;
  httpToken: string;
  httpFormat: 'splunk-hec' | 'json';
}
const number = (value: string | undefined, fallback: number, min: number, max: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};
/** Reads STUDIO_ACTIVITY_*. */
export function sinkSettings(env: Record<string, string | undefined>, defaults: Partial<SinkSettings> = {}): SinkSettings {
  const url = (env.STUDIO_ACTIVITY_HTTP_URL ?? '').trim();
  return {
    dir: env.STUDIO_ACTIVITY_DIR ?? defaults.dir ?? '',
    rotateHours: number(env.STUDIO_ACTIVITY_ROTATE_HOURS, 24, 1, 24 * 7),
    maxBytes: number(env.STUDIO_ACTIVITY_MAX_MB, 10, 1, 1024) * 1024 * 1024,
    keepDays: number(env.STUDIO_ACTIVITY_KEEP_DAYS, 14, 1, 3650),
    stdout: env.STUDIO_ACTIVITY_STDOUT !== undefined ? env.STUDIO_ACTIVITY_STDOUT === '1' : defaults.stdout ?? false,
    // A collector is reached over https only (a local http collector on this computer is allowed for testing).
    httpUrl: /^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url) ? url : '',
    httpToken: (env.STUDIO_ACTIVITY_HTTP_TOKEN ?? '').trim(),
    httpFormat: env.STUDIO_ACTIVITY_HTTP_FORMAT === 'json' ? 'json' : 'splunk-hec',
  };
}

const FILE = /^activity-(\d{4}-\d{2}-\d{2})(?:T(\d{2}))?(?:\.(\d+))?\.jsonl$/;
/** The file name for an instant: per day (activity-2026-12-03.jsonl) or per N hours (activity-2026-12-03T15.jsonl). */
export function fileNameFor(at: Date, rotateHours: number, part = 0): string {
  const day = at.toISOString().slice(0, 10);
  const bucket = rotateHours >= 24 ? '' : `T${String(Math.floor(at.getUTCHours() / rotateHours) * rotateHours).padStart(2, '0')}`;
  return `activity-${day}${bucket}${part ? `.${part}` : ''}.jsonl`;
}

/** Appends records to the rolling files: the period's file, or its next part once the size cap is reached. */
export function writeFiles(records: readonly ActivityRecord[], settings: Pick<SinkSettings, 'dir' | 'rotateHours' | 'maxBytes' | 'keepDays'>, now = new Date()): string[] {
  if (!settings.dir || !records.length) return [];
  mkdirSync(settings.dir, { recursive: true, mode: 0o700 });
  const written = new Set<string>();
  for (const record of records) {
    const line = `${JSON.stringify(record)}\n`;
    let part = 0;
    let name = fileNameFor(now, settings.rotateHours, part);
    for (;;) {
      let size = 0;
      try { size = statSync(path.join(settings.dir, name)).size; } catch { /* a new file */ }
      if (size + Buffer.byteLength(line) <= settings.maxBytes || size === 0) break;
      part += 1;
      name = fileNameFor(now, settings.rotateHours, part);
    }
    appendFileSync(path.join(settings.dir, name), line, { mode: 0o600 });
    written.add(name);
  }
  // Retention: files whose period started more than keepDays ago.
  const cutoff = now.getTime() - settings.keepDays * 86_400_000;
  for (const file of readdirSync(settings.dir)) {
    const match = FILE.exec(file);
    if (match && Date.parse(`${match[1]}T${match[2] ?? '00'}:00:00Z`) < cutoff) { try { unlinkSync(path.join(settings.dir, file)); } catch { /* gone */ } }
  }
  return [...written];
}

/** The body for a collector: Splunk HEC (one JSON event per line) or a plain JSON array. */
export function collectorBody(records: readonly ActivityRecord[], format: SinkSettings['httpFormat']): string {
  if (format === 'json') return JSON.stringify(records);
  return records.map(record => JSON.stringify({ time: Date.parse(record.ts) / 1000, host: record.instance, source: record.source, sourcetype: 'constellation-studio:activity', event: record })).join('\n');
}

/** Writes a batch to every configured sink. A failing collector is reported on stderr and never fails the batch. */
export async function deliver(records: readonly ActivityRecord[], settings: SinkSettings, fetcher: typeof fetch = fetch): Promise<void> {
  if (!records.length) return;
  writeFiles(records, settings);
  // stdout: the records are clean already; written whole (server/log.ts would cut details at 500 characters).
  if (settings.stdout) for (const record of records) (record.status === 'error' || record.status === 'warning' ? process.stderr : process.stdout).write(`${JSON.stringify({ level: record.status === 'error' ? 'error' : record.status === 'warning' ? 'warn' : 'info', service: process.env.STUDIO_SERVICE || 'studio', event: 'studio_activity', ...record })}\n`);
  if (settings.httpUrl) {
    const authorization = settings.httpToken ? (settings.httpFormat === 'splunk-hec' ? `Splunk ${settings.httpToken}` : `Bearer ${settings.httpToken}`) : undefined;
    const answer = await fetcher(settings.httpUrl, { method: 'POST', headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) }, body: collectorBody(records, settings.httpFormat), signal: AbortSignal.timeout(10_000) }).catch((error: Error) => error);
    if (answer instanceof Error || !answer.ok) logEvent('warn', 'activity_collector_failed', { status: answer instanceof Error ? 0 : answer.status, reason: answer instanceof Error ? answer.message : '' });
  }
}

/** Reads a request body as JSON, refusing more than BODY_MAX bytes. */
export async function readJson(req: AsyncIterable<unknown>): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_MAX) throw new Error('The batch is too large.');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}
