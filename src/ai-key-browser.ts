// The online studio keeps your Anthropic key in this browser only (owner, 2026-12-30): never in the studio's database, so a leak
// there cannot expose it. It goes along with each AI request to the studio's server (server/ai-function.ts), which passes it to
// Anthropic and forgets it. Kept per account; signing out removes it. The name does not start with "constellation-studio.",
// so backups and "Download my work" (which copy those entries) never hold it.
const PREFIX = 'formfetti.ai-key.';
export const AI_KEY_HEADER = 'x-studio-ai-key';
type Store = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export function aiKeyHeaders(user: string | undefined, storage: Store = localStorage): Record<string, string> {
  let key: string | null = null;
  try { key = user ? storage.getItem(PREFIX + user) : null; } catch { /* storage blocked: no key */ }
  return key ? { [AI_KEY_HEADER]: key } : {};
}
export function keepAiKey(user: string, key: string, storage: Store = localStorage) { storage.setItem(PREFIX + user, key); }
export function forgetAiKeys(storage: Store = localStorage) {
  const names = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((name): name is string => !!name?.startsWith(PREFIX));
  names.forEach(name => storage.removeItem(name));
}
