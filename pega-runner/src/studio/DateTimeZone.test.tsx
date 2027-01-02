import { localDateTime, pegaDateTime, pegaTimeZone } from './ConstellationPreview';

// Pega's own DateTime field reads a typed date-time in the Pega profile's time zone and sends ISO UTC (SDK
// field/DateTime/DateTime.js). Live on 26.1 (probe 6, 2026-11-27): profile America/New_York, browser Europe/London.
test('a typed date-time is read in the Pega profile time zone and sent as ISO UTC (not in the browser zone)', () => {
  expect(pegaDateTime('datetime', '2026-11-27T09:30', 'America/New_York')).toBe('2026-11-27T14:30:00.000Z'); // EST, UTC-5
  expect(pegaDateTime('datetime', '2026-07-01T09:30', 'America/New_York')).toBe('2026-07-01T13:30:00.000Z'); // EDT, UTC-4
  expect(pegaDateTime('datetime', '2026-11-27T09:30', 'Europe/London')).toBe('2026-11-27T09:30:00.000Z');
  expect(pegaDateTime('time', '09:30', 'America/New_York')).toBe('09:30:00');
  expect(pegaDateTime('datetime', '', 'America/New_York')).toBe('');
  expect(pegaDateTime('datetime', '27/11/2026', 'America/New_York')).toBe('');
});

test('a stored Pega date-time is shown in the Pega profile time zone, both formats', () => {
  expect(localDateTime('2026-11-27T14:30:00.000Z', 'America/New_York')).toBe('2026-11-27T09:30');
  expect(localDateTime('20261127T143000.000 GMT', 'America/New_York')).toBe('2026-11-27T09:30');
  expect(localDateTime('', 'America/New_York')).toBe('');
});

test('the zone comes from Pega (profile first, then the zone in use), the browser only outside Pega', () => {
  expect(pegaTimeZone({ getEnvironmentInfo: () => ({ getTimeZone: () => 'America/New_York' }) })).toBe('America/New_York');
  expect(pegaTimeZone({ getEnvironmentInfo: () => ({ getTimeZone: () => undefined }), getLocaleUtils: () => ({ getTimeZoneInUse: () => 'Asia/Kolkata' }) })).toBe('Asia/Kolkata');
  expect(pegaTimeZone(undefined)).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});
