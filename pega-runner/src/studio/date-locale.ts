// Dates shown in the signed-in operator's Pega locale (as Pega's own Date / DateTime fields do), not the browser's.
// A native <input type="date"> always follows the browser, so the runner's studio-styled date fields keep it for editing
// and show the date in Pega's locale beside it (helper text, and in read-only views). What is written to Pega does not
// change: YYYY-MM-DD for a date and the local "YYYY-MM-DDTHH:mm" the date-time helpers already take.

/** The operator's Pega locale as a BCP 47 tag ("en_US" -> "en-US"). PCore.getEnvironmentInfo().getLocale() is
 *  documented in @pega/pcore-pconnect-typedefs (environment-info/index.d.ts) and is what the SDK's own date helpers
 *  read (helpers/formatters/common.js getLocale: the operator's locale, else the browser's). */
export function pegaLocale(pcore: any = (globalThis as any).PCore): string {
  let tag = '';
  try { tag = String(pcore?.getEnvironmentInfo?.()?.getLocale?.() ?? ''); } catch { /* not in Pega */ }
  tag = tag.replace(/_/g, '-').trim();
  try { if (tag) return Intl.getCanonicalLocales(tag)[0]; } catch { /* not a valid tag: use the browser's */ }
  return Intl.DateTimeFormat().resolvedOptions().locale;
}

type Part = 'day' | 'month' | 'year';
const patterns = new Map<string, { order: Part[]; separator: string }>();
/** The order and separator of a locale's numeric date (en-US: month, day, year with "/"). Cached per locale. */
export function datePattern(locale: string): { order: Part[]; separator: string } {
  const cached = patterns.get(locale);
  if (cached) return cached;
  const parts = new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).formatToParts(Date.UTC(2031, 10, 23));
  const order = parts.filter(part => part.type === 'day' || part.type === 'month' || part.type === 'year').map(part => part.type as Part);
  const pattern = { order, separator: parts.find(part => part.type === 'literal')?.value.trim() || '/' };
  patterns.set(locale, pattern);
  return pattern;
}

/** "2026-11-23" -> "11/23/2026" (en-US); anything that is not a complete ISO date -> "". */
export function formatDate(iso: unknown, locale: string = pegaLocale()): string {
  const match = typeof iso === 'string' ? /^(\d{4})-(\d\d)-(\d\d)/.exec(iso) : null;
  if (!match) return '';
  const { order, separator } = datePattern(locale);
  const values: Record<Part, string> = { year: match[1], month: match[2], day: match[3] };
  return order.map(part => values[part]).join(separator);
}

/** "2026-11-23T14:30" -> "11/23/2026 14:30" (24-hour clock, as the stored value). */
export function formatDateTime(local: unknown, locale: string = pegaLocale()): string {
  const match = typeof local === 'string' ? /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/.exec(local) : null;
  return match ? `${formatDate(match[1], locale)} ${match[2]}` : '';
}
