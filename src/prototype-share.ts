// Private prototype links (online studio): share, list, revoke, read comments, as the signed-in author; and the
// anonymous side the viewer page (prototype.html) uses. Database: supabase/migrations/20261117300000_prototypes.sql.
// The token is only in the link's #fragment, so it never reaches a server log; the database keeps its SHA-256.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cloud, isSupabaseUrl } from './cloud';
import { parsePrototype } from './prototype-viewer';
import type { CommentApi, PrototypeComment, PrototypeData } from './prototype-viewer';

export interface SharedLink { id: string; name: string; created: string; expires: string; revoked: boolean; comments: boolean; views: number; screens: number; commentCount: number }
const TOKEN = /^[0-9a-f]{64}$/;

const fail = (error: { message?: string } | null) => { if (error) throw new Error(error.message || 'The studio’s database did not answer.'); };
const signedIn = () => { const client = cloud(); if (!client) throw new Error('Prototype links need the online studio (signed in). Download the prototype instead.'); return client; };

/** The link a viewer opens. */
export const prototypeLink = (token: string, origin = window.location.origin) => `${origin}/prototype.html#${token}`;

export async function sharePrototype(data: PrototypeData, days: number, comments: boolean): Promise<{ id: string; link: string }> {
  const { data: rows, error } = await signedIn().rpc('share_prototype', { name: data.name, data, days, comments });
  fail(error);
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row || !TOKEN.test(String(row.token))) throw new Error('The link was not created.');
  return { id: String(row.id), link: prototypeLink(String(row.token)) };
}

export async function myPrototypes(): Promise<SharedLink[]> {
  const { data, error } = await signedIn().rpc('my_prototypes');
  fail(error);
  return (Array.isArray(data) ? data : []).map((row: Record<string, unknown>) => ({
    id: String(row.id), name: String(row.name ?? ''), created: String(row.created_at), expires: String(row.expires_at), revoked: row.revoked === true,
    comments: row.allow_comments === true, views: Number(row.views) || 0, screens: Number(row.screens) || 0, commentCount: Number(row.comments) || 0,
  }));
}

export async function revokePrototype(id: string) { const { error } = await signedIn().rpc('revoke_prototype', { link: id }); fail(error); }

const toComment = (row: Record<string, unknown>): PrototypeComment => ({ id: String(row.id), screen: String(row.screen), author: String(row.author ?? ''), body: String(row.body ?? ''), created: String(row.created_at) });
export async function commentsFor(id: string): Promise<PrototypeComment[]> {
  const { data, error } = await signedIn().rpc('prototype_comments_for', { link: id });
  fail(error);
  return (Array.isArray(data) ? data : []).map(toComment);
}

// ---- The viewer (anyone with the link; no session, nothing stored) ----------------------------------------------
let anonymous: SupabaseClient | null | undefined;
function viewerClient(): SupabaseClient | null {
  if (anonymous !== undefined) return anonymous;
  const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
  const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  anonymous = url && key && isSupabaseUrl(url) ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null;
  return anonymous;
}

/** The token in the page address (#<token> or #<token>?screen=3), or ''. */
export const tokenIn = (hash: string) => { const token = hash.replace(/^#/, '').split('?')[0]; return TOKEN.test(token) ? token : ''; };

export async function openShared(token: string): Promise<{ data: PrototypeData; comments?: CommentApi }> {
  const client = viewerClient();
  if (!client) throw new Error('Prototype links work in the online studio only.');
  const { data, error } = await client.rpc('open_prototype', { token });
  fail(error);
  if (!data) throw new Error('This prototype link has expired or was revoked. Ask the person who shared it for a new one.');
  const prototype = parsePrototype((data as Record<string, unknown>).data);
  if ((data as Record<string, unknown>).comments !== true) return { data: prototype };
  return {
    data: prototype,
    comments: {
      list: async () => { const result = await client.rpc('prototype_comments', { token }); fail(result.error); return (Array.isArray(result.data) ? result.data : []).map(toComment); },
      add: async (screen, author, body) => { const result = await client.rpc('add_prototype_comment', { token, screen, author, body }); fail(result.error); },
    },
  };
}
