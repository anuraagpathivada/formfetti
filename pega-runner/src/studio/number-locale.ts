// Typed numbers in the signed-in person's own way of writing: 1.234,50 in Germany, 1,234.50 in the US, 1 234,50 in France.
// Pega takes digits with a point as decimal mark, so "12,50" must become 12.50 and never 1250. What cannot be read for
// certain ("1.234,56,7", "(5)", "1e5") is never turned into another number: it goes to Pega as typed, and Pega says so.
import { pegaLocale } from './date-locale';

const marks = new Map<string, { group: string; decimal: string }>();
function marksOf(locale: string): { group: string; decimal: string } {
  const known = marks.get(locale);
  if (known) return known;
  const parts = new Intl.NumberFormat(locale, { numberingSystem: 'latn', useGrouping: true }).formatToParts(1234567.5);
  const found = { group: parts.find(part => part.type === 'group')?.value ?? '', decimal: parts.find(part => part.type === 'decimal')?.value ?? '.' };
  marks.set(locale, found);
  return found;
}

/** Zero in Arabic, Persian, Devanagari and full-width digits. */
const ZEROS = [0x660, 0x6f0, 0x966, 0xff10];
/** The same number with plain digits, marks and minus; spaces and apostrophes that group become one space. */
const plain = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\uff10-\uff19]/g, digit => String(digit.charCodeAt(0) - ZEROS.filter(zero => zero <= digit.charCodeAt(0)).at(-1)!))
  .replace(/\u066c/g, ' ').replace(/[\u2212\u2010-\u2013]/g, '-').replace(/[\u200e\u200f\u061c]/g, '').replace(/[\s'’]+/g, ' ').trim();

/** What stands in the field while someone types: a wrong key does nothing; pasted text stays whole, so nothing in it is lost unseen. */
export const typingNumber = (text: string, before = '') => (text.length - before.length === 1 && /[^\p{Nd}.,٫٬'’\s\-−]/u.test(text) && !/[^\p{Nd}.,٫٬'’\s\-−]/u.test(before) ? before : text);

/** Groups have three digits; India also writes groups of two before the last one. */
const WHOLE = /^(\d*|\d{1,3}([., ])(?:\d{2,3}\2)*\d{3})$/;

/** The typed text as Pega stores it ("1.234,50" -> "1234.50"); '' when there is no digit. The same mark twice, or one
 *  followed by exactly three digits where the person's language groups with it, groups; any other mark is the decimal mark. */
export function storedNumber(typed: string, locale: string = pegaLocale()): string {
  const text = plain(typed).replace(/^(-?) ?\p{Sc} ?|(?: ?\p{Sc})$/gu, '$1');
  if (!/\d/.test(text)) return /\p{L}/u.test(text) ? typed.trim() : '';
  const body = text.replace(/^- ?/, '');
  // The Arabic decimal mark is never anything else: it does not go through the guesses below.
  const [before, after, more] = body.split('\u066b');
  if (after !== undefined) return more === undefined && WHOLE.test(before) && /^\d*$/.test(after) ? `${text.startsWith('-') ? '-' : ''}${before.replace(/\D/g, '') || '0'}${after ? `.${after}` : ''}` : typed.trim();
  if (!/^[\d., ]+$/.test(body)) return typed.trim();
  const last = Math.max(body.lastIndexOf('.'), body.lastIndexOf(',')), mark = last < 0 ? '' : body[last], many = !!mark && body.split(mark).length > 2;
  const groups = many || (!!mark && mark === marksOf(locale).group && /^[1-9]\d{0,2}[.,]\d{3}$/.test(body));
  // The person's own grouping mark with one or two digits after it is a decimal mark out of habit (12.5); with more, nobody can tell.
  if (!groups && mark && mark === marksOf(locale).group && !body.slice(0, last).match(/[., ]/) && body.length - last > 3 && !/^0?[.,]/.test(body)) return typed.trim();
  const whole = !mark || groups ? body : body.slice(0, last), rest = !mark || groups ? '' : body.slice(last + 1);
  if (!WHOLE.test(whole) || !/^\d*$/.test(rest)) return typed.trim();
  return `${text.startsWith('-') ? '-' : ''}${whole.replace(/\D/g, '') || '0'}${rest ? `.${rest}` : ''}`;
}

/** A stored number in the field, with the person's decimal mark and no grouping. Anything else as it is. */
export function typedNumber(stored: unknown, locale: string = pegaLocale()): string {
  const text = stored === undefined || stored === null ? '' : String(stored);
  return /^-?\d+\.\d+$/.test(text) ? text.replace('.', marksOf(locale).decimal) : text;
}
