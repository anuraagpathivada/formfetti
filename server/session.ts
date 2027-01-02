// Studio sessions for the online functions: the Supabase user behind a session token (checked with Supabase, cached
// for SESSION_CACHE_MS), and calls to the database as that user (row-level security and the functions' own checks apply).
/** How long a checked session is trusted without asking again: a sign-out or a disabled account takes effect within
 * this time (review F9: was 60 s). The Pega relay also asks the database (require_active) at every block of calls. */
export const SESSION_CACHE_MS = 15_000;
const verified = new Map<string, { user: string; until: number }>();

export async function sessionUser(token: string): Promise<string | null> {
  const cached = verified.get(token);
  if (cached && cached.until > Date.now()) return cached.user;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` } }).catch(() => null);
  if (!response?.ok) return null;
  const user = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof user?.id !== 'string') return null;
  if (verified.size > 5000) verified.clear();
  verified.set(token, { user: user.id, until: Date.now() + SESSION_CACHE_MS });
  return user.id;
}

/** Calls a database function as the signed-in person. Throws with the database's message when it refuses. */
export async function rpcAs<T>(token: string, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('The studio database is not configured.');
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error((() => { try { return JSON.parse(text).message; } catch { return ''; } })() || `The studio database refused (${response.status}).`);
  return (text ? JSON.parse(text) : null) as T;
}
