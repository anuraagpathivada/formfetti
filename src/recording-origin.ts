// Where a recorded screen came from, and whether it is still as recorded (the redesign plan §3 "Recorded
// baseline integrity" and the server/alias binding). A recording is the baseline the AI redesign and Set up compare
// against, so it must be the one recorded on THIS Pega server and application, unchanged since.
//
// Device-only: the binding names the Pega server, and flows and designs sync whole to the online studio (src/sync.ts
// localItems), so it is kept under its own device-level key that sync never reads, never inside the flow or the design.
// A recording made on another device, before this existed, or through the runner window (which does not say which
// server or application it is on) has no binding: it counts as "unbound" and is recorded again before it is used.
import { hashText } from './sync.ts';
import { scopedKey } from './scope.ts';
import { optionSchema } from './rich.ts';
import type { Design } from './studio.ts';

export interface RecordingOrigin { where: string; baseline: string; at: number }
export type RecordingStatus = 'ok' | 'unbound' | 'other-server' | 'changed';
/** The Pega instance and application a recording was made on: server origin, prweb path, application alias. */
export interface PegaWhere { server: string; appPath: string; appAlias: string }

const KEY = () => scopedKey('recording-origin.v1', null);

/**
 * The instance and application as one comparable string: the server's origin (http or https only: scheme, host, port,
 * lower case), the prweb path (two instances can share a host) and the application alias. '' when the server is not an
 * http(s) address or the alias is empty (an empty alias means "the operator's default application", which differs from
 * operator to operator): such a recording is never bound. The three parts are kept as JSON (no separator to forge).
 */
export function originOf(where: PegaWhere): string {
  let url: URL;
  try { url = new URL(where.server.trim()); } catch { return ''; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const alias = (where.appAlias ?? '').trim();
  if (!alias) return '';
  // The path keeps its case: context paths are case-sensitive, so /prweb and /PRWeb can be two instances.
  const path = `${url.pathname.replace(/\/+$/, '')}${(where.appPath ?? '').trim().replace(/\/+$/, '')}` || '/';
  return JSON.stringify([url.origin.toLowerCase(), path, alias]);
}

const DEFAULTS = new Map(Object.entries(optionSchema).map(([kind, list]) => [kind, new Map((list ?? []).map(option => [option.key, option.default as unknown]))]));
/** Every key of the screen in a stable order, without the options `skip` names. The design's own name and updatedAt are left
 *  out (renaming a recording is not a change to the screen). */
function fingerprint(design: Design, skip: (kind: string, key: string, value: unknown) => boolean): string {
  const { name: _name, ...rest } = design as Design & { updatedAt?: unknown };
  delete (rest as { updatedAt?: unknown }).updatedAt;
  const sorted = (value: unknown, kind = ''): unknown => {
    if (Array.isArray(value)) return value.map(item => sorted(item));
    if (!value || typeof value !== 'object') return value;
    const own = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(own).filter(key => !kind || !skip(kind, key, own[key])).sort()
      .map(key => [key, sorted(own[key], key === 'options' && typeof own.kind === 'string' ? own.kind : '')]));
  };
  return hashText(JSON.stringify(sorted(rest)));
}
const SETTLED = '2:';
/** A fingerprint of the recorded screen (a change anywhere changes it). An option at its default counts as not there: loading
 *  fills in the options a newer studio has, which is not a change to the screen. */
export const baselineOf = (design: Design): string => SETTLED + fingerprint(design, (kind, key, value) => DEFAULTS.get(kind)?.has(key) === true && DEFAULTS.get(kind)!.get(key) === value);

/** Fingerprints taken before 2027-01-03 hold every option there was on the day. What came after they began (2026-12-22),
 *  oldest first: [kind, option, default]. An option added from now on goes at the end too, for those older fingerprints. */
const ADDED_OPTIONS: [string, string, unknown][] = [
  ...['stat', 'list', 'stepper', 'breadcrumb', 'progressring', 'search'].map((kind): [string, string, unknown] => [kind, 'look', 'Classic']),
  ['button', 'hold', false],
  ...['badge', 'alert', 'avatar', 'timeline'].map((kind): [string, string, unknown] => [kind, 'look', 'Classic']),
  ['datatable', 'cellTones', ''], ['datatable', 'stickyHeader', false], ['relatedcases', 'remove', true],
  ['datatable', 'cellIcons', false], ['input', 'sensitive', false],
  ['lightbox', 'files', 'pictures'], ['lightbox', 'opens', 'in a window'], ['textarea', 'rewrite', false],
  ['card', 'startsClosed', false],
];
/** The fingerprint a studio took before the options from `from` on existed. */
export const olderBaselineOf = (design: Design, from: number): string =>
  fingerprint(design, (kind, key, value) => ADDED_OPTIONS.some(([of, option, usual], at) => at >= from && of === kind && option === key && usual === value));
/** Whether the design is the one the fingerprint was taken of, by this version of the studio or an older one. */
const isRecorded = (baseline: string, design: Design) => baseline.startsWith(SETTLED)
  ? baseline === baselineOf(design)
  : Array.from({ length: ADDED_OPTIONS.length + 1 }, (_, from) => from).some(from => baseline === olderBaselineOf(design, from));

type Store = Record<string, RecordingOrigin>;
function read(storage: Storage): Store {
  try {
    const value: unknown = JSON.parse(storage.getItem(KEY()) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Store : {};
  } catch { return {}; }
}

/** Records where a just-recorded screen came from (call it right after the design is saved, with the stored design).
 *  Re-recording a step binds its new design afresh. Nothing is bound for a server that is not an http(s) address. */
export function bindRecording(designId: string, design: Design, where: PegaWhere, storage: Storage = localStorage, now = Date.now()) {
  const origin = originOf(where);
  if (!designId || !origin) return;
  const store = read(storage);
  store[designId] = { where: origin, baseline: baselineOf(design), at: now };
  storage.setItem(KEY(), JSON.stringify(store));
}

/** Whether a recorded screen can be used as the baseline on this instance and application. */
export function recordingStatus(designId: string, design: Design, where: PegaWhere, storage: Storage = localStorage): RecordingStatus {
  const bound = read(storage)[designId];
  if (!bound || typeof bound.where !== 'string' || !bound.where || typeof bound.baseline !== 'string') return 'unbound';
  const current = originOf(where);
  if (!current || bound.where !== current) return 'other-server';
  return isRecorded(bound.baseline, design) ? 'ok' : 'changed';
}

/** Whether this device knows that a recording is exactly as it was made (false also when it cannot tell). */
export function recordingUntouched(designId: string, design: Design, storage: Storage = localStorage): boolean {
  const bound = read(storage)[designId];
  return !!bound && typeof bound.baseline === 'string' && isRecorded(bound.baseline, design);
}

/** What to tell the person, per status ('' when the recording can be used). */
export const recordingProblem = (status: RecordingStatus): string => ({
  ok: '',
  unbound: 'This screen has no record of where it was recorded (recorded on another device, in the runner window, without an application alias, or before this check existed): record it again on this server, with the application alias set in Connect to Pega.',
  'other-server': 'This screen was recorded on another Pega server or application: record it again on this one.',
  changed: 'This screen was changed after it was recorded: record it again so the redesign starts from what Pega has.',
})[status];

/** Whether recording a step that already has a screen should record it again: only when this connection can bind
 *  (http(s) server and an application alias) and the stored recording cannot be the baseline here. Otherwise every run
 *  would record again and leave the last recording behind. */
export const shouldRecordAgain = (status: RecordingStatus, where: PegaWhere | null): boolean =>
  !!where && !!originOf(where) && status !== 'ok';
