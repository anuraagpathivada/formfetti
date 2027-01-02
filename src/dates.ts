// Dates in the exported apps, in Pega's own formats (live probe on 26.1, 2026-11-26):
// Date "YYYY-MM-DD", DateTime ISO-8601 UTC (the SDK's toISOString(), the typed value read in the user's Pega time
// zone: React SDK field/DateTime/DateTime.js), Time "HH:mm:ss" (field/Time/Time.js). The same conversion as the
// runner's (pega-runner/src/studio/ConstellationPreview.tsx localDateTime / pegaDateTime, tested in DateTimeZone.test).
//
// No imports: exporters ship this file as src/dates.ts (src/runtime/studio-dates-source.ts, scripts/sync-runtime.mjs).

let zone = '';
/** The zone date-times are read in. An exported app has no PCore: the app on a Pega backend sets the signed-in user's
 *  Pega profile zone from the DX API after sign-in (pega.ts pegaTimeZone: D_pxBootstrapConfig, the same answer
 *  PCore.getEnvironmentInfo().getTimeZone() gives); until then, and in an app without a Pega backend, the browser's. */
export function setTimeZone(value: string): void { zone = value.trim(); }
export function timeZone(): string { return zone || Intl.DateTimeFormat().resolvedOptions().timeZone; }

const pad = (number: number) => String(number).padStart(2, '0');

/** A Pega Date ("YYYY-MM-DD", also the date part of an ISO value) as a local Date at midnight; never new Date(text),
 *  which reads a bare date as UTC midnight and shows the day before in zones behind UTC. */
export function localDate(value: unknown): Date | undefined {
  const match = typeof value === 'string' ? /^(\d{4})-(\d\d)-(\d\d)/.exec(value) : null;
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? undefined : date;
}
/** A picked day as a Pega Date, from its local calendar day (toISOString() would shift it in zones ahead of UTC). */
export function dateText(date: Date | null | undefined): string {
  return date && !Number.isNaN(date.getTime()) ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : '';
}

/** How far a time zone's clock is ahead of UTC at an instant, in ms. */
function zoneOffset(instant: number, name: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - Math.floor(instant / 1000) * 1000;
}
/** A Pega DateTime (ISO UTC, or Pega's "20261119T093000.000 GMT") as the "YYYY-MM-DDTHH:mm" a datetime-local input
 *  shows, in the Pega time zone. */
export function localDateTime(stored: unknown, name: string = timeZone()): string {
  if (typeof stored !== 'string' || !stored) return '';
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(stored)) return stored;
  const date = new Date(/^\d{8}T\d{6}/.test(stored) ? stored.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(?:\.(\d+))?\s*(?:GMT|Z)?$/, '$1-$2-$3T$4:$5:$6Z') : stored);
  if (Number.isNaN(date.getTime())) return '';
  const shown = new Date(date.getTime() + zoneOffset(date.getTime(), name));
  return `${shown.getUTCFullYear()}-${pad(shown.getUTCMonth() + 1)}-${pad(shown.getUTCDate())}T${pad(shown.getUTCHours())}:${pad(shown.getUTCMinutes())}`;
}
/** What a date-time or time input writes, in Pega's format: ISO UTC (the wall-clock time read in the Pega time zone)
 *  or HH:mm:ss. */
export function pegaDateTime(type: 'datetime' | 'time', input: string, name: string = timeZone()): string {
  if (!input) return '';
  if (type === 'time') return /^\d\d:\d\d$/.test(input) ? `${input}:00` : input;
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(input);
  if (!match) return '';
  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0));
  let instant = wall - zoneOffset(wall, name);
  const second = zoneOffset(instant, name);
  if (second !== zoneOffset(wall, name)) instant = wall - second; // around a daylight-saving change
  return new Date(instant).toISOString();
}
