// Request budgets of the online functions that hold across warm instances: public.take_rate_limit(bucket, max_hits,
// window_seconds) in the studio database, called with the person's own session (keyed by auth.uid()). It answers false
// when the budget is used up and raises for a disabled account or a signed-out caller: both refuse the request. Only
// when the function is missing (not migrated yet: PostgREST PGRST202) or the database cannot be reached does the
// caller's in-memory budget decide instead (logged, without any token or person).
import { rateLimiter } from '../src/hosted-proxy.ts';

export type Budget = { ok: true } | { ok: false; status: 429 | 403; message: string };

/** One durable budget: `bucket` (e.g. "publish"), at most `max` calls per `windowSeconds` per person. */
export function durableBudget(bucket: string, max: number, windowSeconds: number, refusal: string, fetcher: typeof fetch = fetch) {
  const fallback = rateLimiter(max, windowSeconds * 1000);
  return async (user: string, token: string): Promise<Budget> => {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
    const memory = (): Budget => fallback(user) ? { ok: true } : { ok: false, status: 429, message: refusal };
    if (!url || !key) return memory();
    let response: Response;
    try {
      response = await fetcher(`${url.replace(/\/$/, '')}/rest/v1/rpc/take_rate_limit`, {
        method: 'POST', headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ bucket, max_hits: max, window_seconds: windowSeconds }), signal: AbortSignal.timeout(5_000),
      });
    } catch {
      console.warn(`rate limit ${bucket}: the studio database could not be reached; using this instance's budget`);
      return memory();
    }
    const text = await response.text().catch(() => '');
    if (response.ok) {
      let allowed: unknown = null;
      try { allowed = JSON.parse(text); } catch { /* unreadable: refuse below */ }
      return allowed === true ? { ok: true } : { ok: false, status: 429, message: refusal };
    }
    let body: { code?: unknown; message?: unknown } = {};
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (body.code === 'PGRST202' || /could not find the function/i.test(String(body.message ?? ''))) {
      console.warn(`rate limit ${bucket}: public.take_rate_limit is missing; using this instance's budget`);
      return memory();
    }
    if (response.status >= 500 && body.code === undefined) {
      console.warn(`rate limit ${bucket}: the studio database answered ${response.status}; using this instance's budget`);
      return memory();
    }
    // Raised by the function (disabled account, signed out, bad bucket) or refused by the database: no.
    return { ok: false, status: 403, message: 'Your studio account may not do this right now. Sign in again, or ask the studio owner.' };
  };
}

/**
 * A durable budget for busy routes (the Pega relay: hundreds of calls a minute) without a database call per request
 * (review F9). Each instance takes blocks of `block` calls from the database (one take_rate_limit hit per block, at most
 * max / block blocks per window per person), so across all instances a person gets at most `max` calls per window plus
 * what is left in each instance's current block. A block is used only in the window it was taken in. A disabled
 * account is refused at its next block (the database raises), not only when the session cache runs out.
 */
export function durableBlocks(bucket: string, max: number, windowSeconds: number, block: number, refusal: string, fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  const take = durableBudget(bucket, Math.max(1, Math.floor(max / block)), windowSeconds, refusal, fetcher);
  // Per person: calls left in this instance's block, or the refusal that stands for the rest of the window (so a
  // refused person does not cost a database call per request).
  const held = new Map<string, { left: number; window: number; refused?: Budget }>();
  return async (user: string, token: string): Promise<Budget> => {
    const window = Math.floor(now() / (windowSeconds * 1000));
    const mine = held.get(user);
    if (mine && mine.window === window) {
      if (mine.refused) return mine.refused;
      if (mine.left > 0) { mine.left--; return { ok: true }; }
    }
    const answer = await take(user, token);
    if (held.size > 5000) held.clear();
    held.set(user, answer.ok ? { left: block - 1, window } : { left: 0, window, refused: answer });
    return answer;
  };
}

/** At most `max` jobs of one person at the same time on this instance. Returns a release function, or null if full. */
export function perPersonSlots(max: number) {
  const running = new Map<string, number>();
  return (user: string): (() => void) | null => {
    const now = running.get(user) ?? 0;
    if (now >= max) return null;
    running.set(user, now + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (running.get(user) ?? 1) - 1;
      if (left > 0) running.set(user, left); else running.delete(user);
    };
  };
}
