import { datePattern, formatDate, formatDateTime, pegaLocale } from './date-locale';

test("the locale is the operator's Pega locale (PCore.getEnvironmentInfo().getLocale()), else the browser's", () => {
  expect(pegaLocale({ getEnvironmentInfo: () => ({ getLocale: () => 'en_US' }) })).toBe('en-US');
  expect(pegaLocale({ getEnvironmentInfo: () => ({ getLocale: () => 'de_DE' }) })).toBe('de-DE');
  expect(pegaLocale({ getEnvironmentInfo: () => ({ getLocale: () => undefined }) })).toBe(Intl.DateTimeFormat().resolvedOptions().locale);
  expect(pegaLocale({ getEnvironmentInfo: () => ({ getLocale: () => 'not a locale!' }) })).toBe(Intl.DateTimeFormat().resolvedOptions().locale);
  expect(pegaLocale(undefined)).toBe(Intl.DateTimeFormat().resolvedOptions().locale);
});

test('order and separator follow the locale', () => {
  expect(datePattern('en-US')).toEqual({ order: ['month', 'day', 'year'], separator: '/' });
  expect(datePattern('en-US')).toBe(datePattern('en-US')); // cached
  expect(datePattern('en-GB').order).toEqual(['day', 'month', 'year']);
  expect(datePattern('de-DE')).toEqual({ order: ['day', 'month', 'year'], separator: '.' });
  expect(datePattern('ja-JP').order).toEqual(['year', 'month', 'day']);
});

test('a stored date and date-time show in the locale', () => {
  expect(formatDate('2026-11-23', 'en-US')).toBe('11/23/2026');
  expect(formatDate('2026-11-23', 'en-GB')).toBe('23/11/2026');
  expect(formatDate('', 'en-US')).toBe('');
  expect(formatDate('garbage', 'en-US')).toBe('');
  expect(formatDateTime('2026-11-23T14:30', 'en-US')).toBe('11/23/2026 14:30');
  expect(formatDateTime('2026-11-23T14:30', 'en-GB')).toBe('23/11/2026 14:30');
  expect(formatDateTime('', 'en-US')).toBe('');
});
