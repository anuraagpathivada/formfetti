// Which Pega server a component was published to. A person can work with several servers from one browser, and the
// publish records are kept per component name, so each record notes every server it went to (guardrail report per
// server, 2026-12-28). Records written before that carry no server and read as 'unknown'.
import type { PublishRecord } from './publish-kinds.ts';

/** What one server got: the latest publish of the component there, whole (its build, kind and fields can differ from a
 *  later publish to another server). Only the binding list is left out: it is kept for the latest publish. */
export type ServerPublish = Omit<PublishRecord, 'servers' | 'earlier' | 'bindings'>;

const MAX_SERVERS = 30;
/** The address a server is kept under ('' when it is not a web address). */
export function serverOrigin(server: string | undefined): string {
  try { const url = new URL((server ?? '').trim()); return /^https?:$/.test(url.protocol) ? url.origin.toLowerCase() : ''; } catch { return ''; }
}
/** The server under Connect to Pega ('' when none). */
export function currentServer(read: (key: string) => string | null = key => localStorage.getItem(key)): string {
  try { return serverOrigin((JSON.parse(read('constellation-studio.pega') ?? '{}') as { server?: string } | null)?.server); } catch { return ''; }
}

/** One stored publish without its server notes, read by the record parser the caller gives (src/publish-kinds.ts). */
export function parseServerPublish(value: unknown, parse: (value: unknown) => PublishRecord | null): ServerPublish | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = parse({ ...value, bindings: [], servers: undefined, earlier: undefined });
  if (!record || !record.at) return undefined;
  const { bindings: _bindings, servers: _servers, earlier: _earlier, ...kept } = record;
  return kept;
}
/** Stored server notes, or undefined when there is none that can be used. */
export function parseServers(value: unknown, parse: (value: unknown) => PublishRecord | null): Record<string, ServerPublish> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, ServerPublish> = {};
  for (const [key, raw] of Object.entries(value)) {
    const origin = serverOrigin(key), kept = origin ? parseServerPublish(raw, parse) : undefined;
    if (kept) out[origin] = kept;
  }
  // The newest are kept when there are too many.
  const newest = Object.entries(out).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SERVERS);
  return newest.length ? Object.fromEntries(newest) : undefined;
}

const withoutNotes = ({ servers: _servers, earlier: _earlier, bindings: _bindings, ...kept }: PublishRecord): ServerPublish => kept;
/** The server notes of a record after a publish to `server`: the servers it went to before and this one now. A record
 *  that had no server keeps that publish as `earlier`: it may be on any server, and must not vanish from its own. */
export function serverNotes(before: PublishRecord | undefined, server: string, record: PublishRecord): Pick<PublishRecord, 'servers' | 'earlier'> {
  const earlier = before ? before.earlier ?? (before.servers ? undefined : withoutNotes(before)) : undefined;
  const servers = server ? { ...before?.servers, [server]: withoutNotes(record) } : before?.servers;
  // Without a server this publish is the one that cannot be placed.
  return { ...(servers ? { servers, ...(earlier ? { earlier } : {}) } : {}) };
}

export interface RecordsByServer {
  /** Published to this server, with the ruleset, library and time of the publish there. */
  here: Record<string, PublishRecord>;
  /** Published before the studio noted the server (and not seen going to this one since). */
  unknown: Record<string, PublishRecord>;
  /** Published to other servers only. */
  other: Record<string, PublishRecord>;
}
/** The records split by the server under Connect to Pega. Without a server nothing can be told apart: all are 'here'. */
export function recordsByServer(records: Record<string, PublishRecord>, server: string): RecordsByServer {
  const origin = serverOrigin(server);
  const split: RecordsByServer = { here: {}, unknown: {}, other: {} };
  for (const [key, record] of Object.entries(records)) {
    const there = record.servers?.[origin];
    if (!origin) split.here[key] = record;
    else if (there) split.here[key] = { ...there, bindings: record.bindings };
    else if (!record.servers) split.unknown[key] = record;
    else if (record.earlier) split.unknown[key] = { ...record.earlier, bindings: record.bindings };
    else split.other[key] = record;
  }
  return split;
}
