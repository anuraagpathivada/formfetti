// Online studio: uncaught errors go to the database (supabase/migrations/20261121110000_client_errors.sql), cleaned
// (feedback.ts cleanError), at most 20 a page and never the same message twice a minute. Only when signed in; the
// local studio sends nothing.
import { cloud } from './cloud';
import { browserName } from './feedback';

/** A reporter that sends at most `max` errors and skips a message sent in the last minute. Exported for tests. */
export function errorReporter(send: (message: string) => void, max = 20, now: () => number = Date.now) {
  const sent = new Map<string, number>();
  let count = 0;
  return (message: string) => {
    if (!message || count >= max) return;
    const last = sent.get(message);
    if (last !== undefined && now() - last < 60_000) return;
    sent.set(message, now());
    count++;
    send(message);
  };
}

export function onlineErrorReporter(version: string, place: () => string): ((message: string) => void) | undefined {
  const supabase = cloud();
  if (!supabase) return undefined;
  return errorReporter(message => {
    supabase.rpc('report_client_error', { message, place: place().slice(0, 80), version: version.slice(0, 60), browser: browserName(navigator.userAgent).slice(0, 80) })
      .then(() => undefined, () => undefined);
  });
}
