// Studio accounts on Supabase: email + password (open sign-up, confirmed by emailed link; forgotten passwords reset by emailed link), personal space, teams with roles (owner / developer / viewer).
// The publishable key is public by design; every rule (who sees which team, who may invite or change roles) is
// enforced by the database (supabase/migrations), so this file only calls it. Pega secrets never come here.
// Without VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY the studio runs exactly as before (local mode).
import { forgetAiKeys } from './ai-key-browser.ts';
import { createClient } from '@supabase/supabase-js';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { removeStored, writeStored } from './storage.ts';

export type TeamRole = 'owner' | 'developer' | 'viewer';
export const TEAM_ROLES: { id: TeamRole; label: string; detail: string }[] = [
  { id: 'owner', label: 'Owner', detail: 'Builds, invites people, changes roles, deletes the team' },
  { id: 'developer', label: 'Developer', detail: 'Builds and changes the team’s designs, flows and components' },
  { id: 'viewer', label: 'Viewer', detail: 'Opens and previews, cannot change anything' },
];
export type Space = { id: string; name: string; personal: boolean; role: TeamRole; publisher?: boolean };
export type Member = { userId: string; email: string; name: string; role: TeamRole; publisher?: boolean };
export type Invite = { id: string; teamId: string; teamName?: string; email: string; role: TeamRole; expiresAt: string };

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
let client: SupabaseClient | null | undefined;
// A sign-in link arrives as ?code=… (or with an error from Supabase). supabase-js finishes it and cleans the address,
// so what the address held is noted first: a link that does not end in a session can then say why.
let arrivedWithLink: { code: boolean; error: string } | null = null;
/** What a magic-link address carries: a code to finish, or Supabase's error description. */
export function linkInAddress(search: string, hash: string) {
  const query = new URLSearchParams(search), fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const error = query.get('error_description') ?? fragment.get('error_description') ?? query.get('error') ?? fragment.get('error') ?? '';
  const code = query.has('code');
  return code || error ? { code, error: error.replace(/\+/g, ' ') } : null;
}
/** What went wrong at GitHub (or another provider), in plain words; null when the message is about something else. */
export function providerProblem(message: string): string | null {
  if (/unverified email|not verified your email/i.test(message)) return 'GitHub has not verified your email address yet. Verify it in GitHub (Settings, Emails), then try again.';
  if (/access_denied|denied your application|denied access/i.test(message)) return 'The sign-in was stopped before it finished, so nothing was created. Try again.';
  if (/not taking new accounts/i.test(message)) return message;
  if (/new accounts are created with github|sign-up list/i.test(message)) return 'New accounts are created with GitHub: press Continue with GitHub.';
  if (/external provider|external code|oauth/i.test(message)) return 'The sign-in did not finish. Try again in a minute.';
  return null;
}
/** Why the sign-in link this page was opened with did not sign anyone in (null when there was none or it worked). */
export function signInLinkProblem(): string | null {
  if (confirmFailed && !session) return confirmFailed;
  if (!arrivedWithLink || session) return null;
  if (/banned/i.test(arrivedWithLink.error)) return DISABLED_MESSAGE;
  const provider = providerProblem(arrivedWithLink.error);
  if (provider) return provider;
  if (/expired|invalid/i.test(arrivedWithLink.error)) return 'That link has expired or was already used. Sign in, or use "Forgot password?" to get a new one.';
  if (arrivedWithLink.error) return `That link did not work: ${arrivedWithLink.error}. Sign in, or use "Forgot password?" to get a new one.`;
  return 'That link could not be used in this browser. Open it in the same browser (and the same profile, not a private window) where you asked for it, or ask for a new one.';
}
/** The Supabase client, or null in local mode. Created once (it finishes a magic-link sign-in found in the URL). */
export function cloud(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (typeof window !== 'undefined' && window.location) {
    arrivedWithLink = linkInAddress(window.location.search, window.location.hash);
    confirmToken = confirmTokenIn(window.location.search);
    if (confirmToken) { const url = new URL(window.location.href); url.searchParams.delete('confirm'); window.history.replaceState(null, '', url); }
  }
  client = url && key && isSupabaseUrl(url) ? createClient(url, key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
  return client;
}
export const cloudEnabled = () => cloud() !== null;
/** REST address and publishable key, for the few calls made without supabase-js (keepalive fetch on page close). */
export const restConfig = () => cloud() ? { url: `${env.VITE_SUPABASE_URL!.replace(/\/$/, '')}/rest/v1`, key: env.VITE_SUPABASE_PUBLISHABLE_KEY! } : null;

export function isSupabaseUrl(url: string) {
  // https only, except a local Supabase stack (npx supabase start) on this machine.
  try { const parsed = new URL(url); return (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname))) && !parsed.username && !parsed.password; }
  catch { return false; }
}

// Session as an external store for React (useSyncExternalStore).
let session: Session | null = null;
let ready = false;
let known = false;
/** True once Supabase has said whether someone is signed in (before that, "no session" means "not known yet"). */
export const sessionKnown = () => known || !cloud();
const listeners = new Set<() => void>();
function emit() { listeners.forEach(listener => listener()); }
export function subscribeSession(listener: () => void) {
  const supabase = cloud();
  if (supabase && !ready) {
    ready = true;
    supabase.auth.getSession().then(async ({ data }) => { session = data.session; await confirmFromLink(supabase); known = true; noteActivity(); emit(); }).catch(() => { known = true; emit(); });
    supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && arrivedWithLink?.code && resetRequested())) { recovering = true; stepKind = 'reset'; }
      // Arriving from the email confirmation of a password sign-up: the password is chosen again here and other
      // sessions are signed out, so a password someone else set when signing up with this address first stops working.
      else if (event === 'SIGNED_IN' && arrivedWithLink?.code && justConfirmed(next)) { recovering = true; stepKind = 'confirm'; }
      if (event === 'SIGNED_OUT') recovering = false;
      // However a session ends (another tab, expired, account disabled), the AI key goes with it.
      if (!next) try { forgetAiKeys(); } catch { /* storage blocked: nothing kept */ }
      session = next; known = true; noteActivity(); emit();
    });
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const currentSession = () => session;

// Password reset: the emailed link signs the person in (Supabase "recovery"); until they pick a new password the studio
// asks for one instead of opening. PKCE links only work in the browser that asked, so that browser also notes the request.
let recovering = false;
// A sign-up confirmation link (?confirm=<token hash>, supabase/templates/confirmation.html): verified once, then the
// person chooses the password (works in any browser, unlike a PKCE link).
let confirmToken: string | null = null;
let confirmFailed = '';
/** The token hash of a sign-up confirmation link in the address, or null. */
export function confirmTokenIn(search: string) {
  const token = new URLSearchParams(search).get('confirm');
  return token && /^[0-9a-zA-Z_-]{20,200}$/.test(token) ? token : null;
}
async function confirmFromLink(supabase: SupabaseClient) {
  const token = confirmToken;
  if (!token) return;
  confirmToken = null;
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: token, type: 'email' });
  if (error || !data.session) { confirmFailed = /expired|invalid/i.test(error?.message ?? '') ? 'That confirmation link has expired or was already used. Sign in, or create the account again to get a new one.' : `That confirmation link did not work${error ? `: ${error.message}` : ''}.`; emit(); return; }
  recovering = true; stepKind = 'confirm';
  session = data.session; known = true; emit();
}
/** Why a confirmation link did not sign anyone in ('' when there was none or it worked). */
export const confirmLinkProblem = () => confirmFailed;
let stepKind: 'reset' | 'confirm' | 'temporary' = 'reset';
/** The owner set a temporary password for this account (npm run set-password): it must be replaced before the studio
 * opens. Kept in the account's user metadata and cleared when the person saves their own password. */
export const mustChangePassword = (next: Session | null) => next?.user?.user_metadata?.must_change_password === true;
/** A password account whose email address was confirmed in the last 30 minutes (the confirmation link just used). */
export function justConfirmed(next: Session | null, now = Date.now()) {
  const user = next?.user;
  if (!user || user.app_metadata?.provider !== 'email' || !user.email_confirmed_at) return false;
  return now - Date.parse(user.email_confirmed_at) < 30 * 60 * 1000;
}
/** Why the password step shows: a reset link ('reset'), a just-confirmed new account ('confirm') or a temporary password
 * the owner set ('temporary'). */
export const passwordStepKind = () => mustChangePassword(session) && !recovering ? 'temporary' : stepKind;
const RESET_KEY = 'constellation-studio.reset-requested';
function resetRequested() {
  try { const at = Number(localStorage.getItem(RESET_KEY)); return at > 0 && Date.now() - at < 60 * 60 * 1000; } catch { return false; }
}
/** True while someone arrived from a password-reset link and has not set a new password yet. */
export const passwordRecovery = () => (recovering && !!session) || mustChangePassword(session);
export function endRecovery() {
  recovering = false;
  removeStored(RESET_KEY);
  emit();
}

/** The address a magic link returns to: this page without any query or hash. */
export function returnAddress(location: Pick<Location, 'origin' | 'pathname'>) { return location.origin + location.pathname; }

export function validEmail(email: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()); }

export function initials(nameOrEmail: string) {
  const base = nameOrEmail.trim().split('@')[0] ?? '';
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : base.slice(0, 2);
  return letters.toUpperCase() || 'YOU';
}

/** The database's messages are written for people; Supabase/PostgREST ones are mapped to plain language. */
export function friendlyError(error: unknown): string {
  const raw = error && typeof error === 'object' ? error as { message?: string; code?: string; status?: number } : { message: String(error) };
  const message = raw.message ?? 'Something went wrong.';
  if (raw.code === '42501' && /permission denied/i.test(message)) return 'You do not have permission to do that.';
  if (raw.code === '23505' && /items_unique_name/.test(message)) return 'That name is already used in this space. Pick another name.';
  if (raw.status === 429 || /rate limit|too many/i.test(message)) return 'Too many sign-in emails were requested. Wait a minute and try again.';
  if (/invalid login credentials/i.test(message)) return 'Wrong email or password. Forgot it, or never had one (you used emailed sign-in links before)? Ask the studio\'s owner to set a temporary password for you.';
  if (/user already registered|already been registered/i.test(message)) return 'This email address already has an account: sign in instead. No password yet? Ask the studio\'s owner to set a temporary one.';
  if (/new accounts are created with github/i.test(message)) return 'New accounts are created with GitHub: go back and press Continue with GitHub.';
  if (/invite-only|not on the (studio's )?sign-up list/i.test(message)) return 'This studio is invite-only and this email address is not on its sign-up list. Ask the studio\'s owner to add it, then create the account again.';
  if (/unverified email with|has not verified your email/i.test(message)) return 'GitHub has not verified your email address yet. Verify it in GitHub (Settings, Emails), then try again.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email address first: open the link we sent when you created the account (or create the account again to get a new one).';
  if (/same.*password|different from the old/i.test(message)) return 'Pick a password you have not used for this account before.';
  if (/failed to fetch|network/i.test(message)) return 'Supabase could not be reached. Check your connection.';
  return message;
}

function need() {
  const supabase = cloud();
  if (!supabase) throw new Error('Accounts are not set up for this studio (local mode).');
  return supabase;
}
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await need().rpc(name, args);
  if (error) throw new Error(friendlyError(error));
  return data as T;
}

export const MIN_PASSWORD = 8;
/** Why a new password cannot be used (null when it can). Supabase checks again on its side. */
export function passwordProblem(password: string, repeat?: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 72) return 'Use at most 72 characters.';
  if (!/[a-z]/i.test(password) || !/[^a-z]/i.test(password)) return 'Mix letters with numbers or symbols.';
  if (repeat !== undefined && repeat !== password) return 'The two passwords do not match.';
  return null;
}
export async function signInWithPassword(email: string, password: string) {
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  if (!password) throw new Error('Enter your password.');
  const { error } = await need().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw new Error(friendlyError(error));
}
/** Version of the terms of use and privacy notice (docs/terms.md, docs/privacy-notice.md) shown at sign-up. */
/** The terms and privacy notice version people accept (docs/terms.md, docs/privacy-notice.md). A new version makes every
 *  account accept again on its next visit; each acceptance is kept (terms_acceptance_history). */
export const LEGAL_VERSION = '2026-12-30';
/** Creates an account for an address on the studio's sign-up list. Supabase's email
 *  confirmation is on (config.toml): 'confirm' = they open the emailed link first. 'signed-in' only where a project does
 *  not confirm (a self-hosted studio without GitHub).
 *  The accepted terms version and time are kept on the account (user metadata). */
export async function signUpWithPassword(email: string, password: string, name: string, agreed: boolean): Promise<'confirm' | 'signed-in'> {
  if (!agreed) throw new Error('Accept the terms of use and the privacy notice to create an account.');
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const { data, error } = await need().auth.signUp({
    email: email.trim().toLowerCase(), password,
    options: { emailRedirectTo: returnAddress(window.location), data: { ...(name.trim() ? { name: name.trim().slice(0, 80) } : {}), terms_version: LEGAL_VERSION, terms_accepted_at: new Date().toISOString() } },
  });
  if (error) throw new Error(friendlyError(error));
  return data.session ? 'signed-in' : 'confirm';
}
/** Emails a link that signs the person in and then asks for a new password. */
export async function sendPasswordReset(email: string) {
  if (!validEmail(email)) throw new Error('Enter a valid email address.');
  writeStored(RESET_KEY, String(Date.now()));
  const { error } = await need().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: returnAddress(window.location) });
  if (error) throw new Error(friendlyError(error));
}
export async function setNewPassword(password: string, repeat: string) {
  const problem = passwordProblem(password, repeat);
  if (problem) throw new Error(problem);
  const { error } = await need().auth.updateUser({ password, ...(mustChangePassword(session) ? { data: { must_change_password: null } } : {}) });
  // After a confirmation link, typing the password the account already has is fine: it proves this person set it.
  const same = !!error && /same.*password|different from the old/i.test(error.message);
  if (error && !(same && recovering && stepKind === 'confirm')) throw new Error(friendlyError(error));
  // Any other session for this account (for example one started with an earlier password) ends now.
  await need().auth.signOut({ scope: 'others' }).catch(() => undefined);
  endRecovery();
}
// Enterprise sign-in: Microsoft (Entra ID) and Google through Supabase's OAuth providers, and SAML single sign-on per
// company (Supabase SSO, found by the email domain). Supabase says which are switched on (GET /auth/v1/settings), so the
// sign-in page only offers what works on this project.
export type OAuthProvider = 'github' | 'azure' | 'google';
export const OAUTH_PROVIDERS: { id: OAuthProvider; label: string }[] = [{ id: 'github', label: 'GitHub' }, { id: 'azure', label: 'Microsoft' }, { id: 'google', label: 'Google' }];
export type SignInOptions = { providers: OAuthProvider[]; sso: boolean };
/** Which sign-in methods the project has switched on (read from Supabase's public settings; none when unreachable). */
export async function signInOptions(): Promise<SignInOptions> {
  const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!cloud() || !url || !key) return { providers: [], sso: false };
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: key } });
    return response.ok ? parseSignInOptions(await response.json()) : { providers: [], sso: false };
  } catch { return { providers: [], sso: false }; }
}
export function parseSignInOptions(settings: unknown): SignInOptions {
  const value = settings && typeof settings === 'object' ? settings as { external?: Record<string, unknown>; saml_enabled?: unknown } : {};
  const external = value.external && typeof value.external === 'object' ? value.external : {};
  return { providers: OAUTH_PROVIDERS.map(item => item.id).filter(id => external[id] === true), sso: value.saml_enabled === true };
}
/** Leaves for the provider's sign-in page; Supabase brings the person back here signed in. */
export async function signInWithProvider(provider: OAuthProvider) {
  const { data, error } = await need().auth.signInWithOAuth({
    provider, options: { redirectTo: returnAddress(window.location), skipBrowserRedirect: true, ...(provider === 'azure' ? { scopes: 'email openid profile' } : {}) },
  });
  if (error || !data.url) throw new Error(friendlyError(error ?? new Error('That sign-in method is not available.')));
  window.location.assign(data.url);
}
/** The part of an email address after @, lower case ('' when there is none). */
export function emailDomain(email: string) { const at = email.trim().toLowerCase().lastIndexOf('@'); return at > 0 ? email.trim().toLowerCase().slice(at + 1) : ''; }
/** SAML single sign-on: finds the company's identity provider by the email domain and leaves for it. */
export async function signInWithSso(email: string) {
  if (!validEmail(email)) throw new Error('Enter your work email address.');
  const domain = emailDomain(email);
  const { data, error } = await need().auth.signInWithSSO({ domain, options: { redirectTo: returnAddress(window.location) } });
  if (error || !data?.url) {
    if (!error || /no sso provider|not found|sso_provider_not_found|saml.*disabled/i.test(error.message)) throw new Error(`Single sign-on is not set up for ${domain}. Sign in another way, or ask the studio's administrator to connect your company.`);
    throw new Error(friendlyError(error));
  }
  window.location.assign(data.url);
}

/** Whether this account has accepted the current terms (people from Microsoft, Google or SSO accept on first visit). */
export async function termsAccepted(): Promise<boolean> {
  const user = session?.user;
  if (!user) return false;
  const { data, error } = await need().from('terms_acceptances').select('version').eq('user_id', user.id).maybeSingle();
  if (error) throw new Error(friendlyError(error));
  if ((data as { version?: string } | null)?.version === LEGAL_VERSION) return true;
  // Ticked at sign-up (password accounts): record it in the database once.
  if (user.user_metadata?.terms_version === LEGAL_VERSION) { await acceptTerms(); return true; }
  return false;
}
export async function acceptTerms() { await rpc('accept_terms', { version: LEGAL_VERSION }); }

/** A name given when the account was created goes to the profile on the first sign-in (if it has none yet). */
async function applySignupName(userId: string, name: unknown) {
  if (typeof name !== 'string' || !name.trim()) return;
  try { if (!await myDisplayName(userId)) await setDisplayName(userId, name.slice(0, 80)); } catch { /* try again next time */ }
}
export async function signOut() { try { forgetAiKeys(); } catch { /* storage blocked: nothing kept */ } await need().auth.signOut(); }

export async function listSpaces(userId: string): Promise<Space[]> {
  const { data, error } = await need().from('team_members').select('role, publisher, teams(id, name, personal)').eq('user_id', userId);
  if (error) throw new Error(friendlyError(error));
  return (data as unknown as { role: TeamRole; publisher?: boolean; teams: { id: string; name: string; personal: boolean } }[])
    .map(row => ({ id: row.teams.id, name: row.teams.personal ? 'Personal space' : row.teams.name, personal: row.teams.personal, role: row.role, publisher: row.publisher === true }))
    .sort((a, b) => Number(b.personal) - Number(a.personal) || a.name.localeCompare(b.name));
}
export async function listMembers(teamId: string): Promise<Member[]> {
  const { data, error } = await need().from('team_members').select('user_id, role, publisher, profiles(email, display_name)').eq('team_id', teamId);
  if (error) throw new Error(friendlyError(error));
  return (data as unknown as { user_id: string; role: TeamRole; publisher?: boolean; profiles: { email: string; display_name: string | null } | null }[])
    .map(row => ({ userId: row.user_id, role: row.role, publisher: row.publisher === true, email: row.profiles?.email ?? '', name: row.profiles?.display_name ?? '' }))
    .sort((a, b) => a.email.localeCompare(b.email));
}
/** Invites the signed-in person can see: theirs, plus the pending ones of teams they own. */
export async function listInvites(): Promise<Invite[]> {
  const { data, error } = await need().from('team_invites').select('id, team_id, email, role, expires_at, teams(name)').order('created_at');
  if (error) throw new Error(friendlyError(error));
  return (data as unknown as { id: string; team_id: string; email: string; role: TeamRole; expires_at: string; teams: { name: string } | null }[])
    .map(row => ({ id: row.id, teamId: row.team_id, teamName: row.teams?.name, email: row.email, role: row.role, expiresAt: row.expires_at }));
}
export async function myDisplayName(userId: string) {
  const { data, error } = await need().from('profiles').select('display_name').eq('id', userId).maybeSingle();
  if (error) throw new Error(friendlyError(error));
  return (data as { display_name: string | null } | null)?.display_name ?? '';
}
export async function setDisplayName(userId: string, name: string) {
  const { error } = await need().from('profiles').update({ display_name: name.trim() || null }).eq('id', userId);
  if (error) throw new Error(friendlyError(error));
}

// Activity: an account nobody uses for 30 days is signed out everywhere and loses its Pega server (see the
// pega_servers migration). Opening the studio counts as use; the database writes it at most once an hour.
let notedFor: string | null = null;
function noteActivity() {
  const user = session?.user.id;
  if (!user || notedFor === user) return;
  notedFor = user;
  const meta = session?.user.user_metadata;
  void applySignupName(user, meta?.name ?? meta?.full_name);
  cloud()?.rpc('note_activity').then(() => undefined, () => { notedFor = null; });
}

/** The Pega server the hosted proxy may reach for this account (one per person), or null. */
export async function myPegaServer(): Promise<string | null> {
  const user = session?.user.id;
  if (!user) return null;
  const { data, error } = await need().from('pega_servers').select('origin').eq('user_id', user).maybeSingle();
  if (error) throw new Error(friendlyError(error));
  return (data as { origin: string } | null)?.origin ?? null;
}
/** Allows `url` as this account's Pega server for the hosted proxy (replacing the previous one). */
export const registerPegaServer = (url: string) => rpc<{ origin: string; replaced: string | null }>('register_pega_server', { url });
export const forgetPegaServer = () => rpc<void>('forget_pega_server', {});

export const createTeam = (name: string) => rpc<string>('create_team', { team_name: name });
export const renameTeam = (team: string, name: string) => rpc<void>('rename_team', { team, team_name: name });
export const deleteTeam = (team: string) => rpc<void>('delete_team', { team });
/** Invites an address and returns its one-time code (XXXX-XXXX-XXXX): the owner passes it on with the invitation; joining
 *  needs the invited address and the code (sign-up sends no email, so the address alone proves nothing). Inviting the
 *  same address again makes a new code. */
export const inviteMember = (team: string, email: string, role: TeamRole) => rpc<string>('invite_member', { team, invitee_email: email, invitee_role: role });
export const INVITE_CODE = /^[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}$/i;
/** The code as the database expects it (upper case, with dashes), from what the person typed or pasted. */
export const inviteCode = (typed: string) => { const hex = typed.replace(/[^0-9a-f]/gi, '').toUpperCase(); return hex.length === 12 ? `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8)}` : typed.trim(); };
export const acceptInvite = (invite: string, code: string) => rpc<string>('accept_invite', { invite, code: inviteCode(code) });
export const declineInvite = (invite: string) => rpc<void>('decline_invite', { invite });
export const setMemberRole = (team: string, member: string, role: TeamRole) => rpc<void>('set_member_role', { team, member, new_role: role });
export const removeMember = (team: string, member: string) => rpc<void>('remove_member', { team, member });

// Online runner (Run in Pega, recording as the signed-in user): the runner lives on its own address without a studio
// session. A runner ticket (12 hours) lets its relay reach the Pega server registered for this account, and lets it
// read the design handed over here. See supabase/migrations/20261114180000_runner_tickets.sql.
export async function issueRunnerTicket(): Promise<string> {
  const ticket = await rpc<string>('issue_runner_ticket', {});
  if (typeof ticket !== 'string' || !/^[0-9a-f]{64}$/.test(ticket)) throw new Error('The runner could not be prepared. Try again.');
  return ticket;
}
export async function putRunnerPayload(payload: object): Promise<void> { await rpc('put_runner_payload', { payload }); }
/** The runner address with its ticket in the fragment (never sent to a server; the runner removes it at once). */

// Soft account deletion (supabase/migrations/20261114200000_disable_account.sql): nothing is deleted; the account is
// marked disabled, its sign-in is banned and it is signed out everywhere. An administrator can enable it again.
export async function myAccount(): Promise<{ disabled: boolean }> {
  const data = await rpc<{ disabled?: boolean } | null>('my_account', {});
  return { disabled: !!data?.disabled };
}
export async function disableMyAccount(): Promise<void> {
  await rpc('disable_my_account', {});
  await need().auth.signOut({ scope: 'local' }).catch(() => undefined);
}
export const DISABLED_MESSAGE = 'This account is disabled. Nothing was deleted: ask the studio\'s administrator to enable it again.';
