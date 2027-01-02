// Account dialog: sign in with a password, create an account, reset a password by emailed link, personal space and teams (create, invite, roles, remove, leave, delete).
// Every action is checked again by the database; buttons are only hidden for roles that could not use them.
import { setPublisher } from './library-cloud';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Building2, Check, Copy, Eye, EyeOff, KeyRound, Loader2, LogIn, LogOut, Mail, Plus, Trash2, UserPlus, UserX, Users, X } from 'lucide-react';
import {
  LEGAL_VERSION, MIN_PASSWORD, OAUTH_PROVIDERS, TEAM_ROLES, acceptTerms, passwordStepKind, signInOptions, signInWithProvider, signInWithSso, signOut, acceptInvite, endRecovery, passwordProblem, passwordRecovery, setNewPassword, signInWithPassword, signUpWithPassword, cloudEnabled, disableMyAccount, signInLinkProblem, createTeam, currentSession, declineInvite, deleteTeam, friendlyError, inviteMember,
  listInvites, listMembers, listSpaces, myDisplayName, removeMember, renameTeam, setDisplayName, setMemberRole,
  subscribeSession, validEmail, INVITE_CODE,
} from './cloud';
import type { Invite, Member, OAuthProvider, SignInOptions, Space, TeamRole } from './cloud';
import { signOutAndLeave } from './spaces';
import { AuditLog } from './AuditLog';

export function useAccount() {
  return useSyncExternalStore(subscribeSession, currentSession, () => null);
}

export function Account() {
  const session = useAccount();
  // Called before the local-mode return so the hooks run in the same order every time (subscribeSession does nothing
  // without a cloud client).
  const recovery = useSyncExternalStore(subscribeSession, passwordRecovery, () => false);
  if (!cloudEnabled()) return <div className="account">
    <p className="account-note">This studio runs in <b>local mode</b>: designs stay in this browser and there is no sign-in.
      To turn on accounts and teams, set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env.local</code> and restart the studio.</p>
  </div>;
  if (session && recovery) return <div className="account"><SetPassword recovery /></div>;
  return session ? <SignedIn userId={session.user.id} email={session.user.email ?? ''} /> : <SignIn />;
}

type AuthMode = 'signin' | 'signup' | 'sso';
type Sent = { kind: 'confirm' | 'reset'; email: string };
const SENT_TEXT: Record<Sent['kind'], { title: string; body: string }> = {
  confirm: { title: 'Confirm your email', body: 'We sent a confirmation link to {email}. Open it in this browser to finish creating your account. If the address already has an account, the email lets you sign in instead.' },
  reset: { title: 'Check your inbox', body: 'If {email} has an account, we sent it a link to reset the password. Open it in this browser: it signs you in and asks for a new password.' },
};

/** The public terms and privacy notice (docs site, built from docs/terms.md and docs/privacy-notice.md). */
/** The documentation site (scripts/build-docs.mjs): VITE_DOCS_URL at build time, else Formfetti's own. A self-hosted
 *  studio sets its own, so its users read (and accept) its operator's docs and terms, not Formfetti's. */
export const DOCS_URL = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DOCS_URL || 'https://formfetti-docs.vercel.app').replace(/\/+$/, '');
export const TERMS_URL = `${DOCS_URL}/terms.html`;
export const PRIVACY_URL = `${DOCS_URL}/privacy-notice.html`;
/** Where a visitor without an invite can go: the same studio on their own computer. */
const INSTALL_URL = `${DOCS_URL}/installing.html`;

/** Sign in with a password or create an account (no emails: a forgotten password is reset by the studio's owner). */
export function SignIn() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [options, setOptions] = useState<SignInOptions | null>(null);
  useEffect(() => { let live = true; signInOptions().then(found => { if (live) setOptions(found); }); return () => { live = false; }; }, []);
  const [state, setState] = useState<{ busy?: string; sent?: Sent; error?: string }>(() => ({ error: signInLinkProblem() ?? undefined }));
  const run = async (busy: string, task: () => Promise<Sent | void>) => {
    setState({ busy });
    try { const sent = await task(); setState(sent ? { sent } : {}); }
    catch (error) { setState({ error: friendlyError(error) }); }
  };
  const switchTo = (next: AuthMode) => { setMode(next); setState({}); setPassword(''); setRepeat(''); };
  const address = email.trim().toLowerCase();
  const newProblem = mode === 'signup' && password ? passwordProblem(password, repeat || undefined) : null;
  const canSubmit = !state.busy && validEmail(email) && (mode === 'sso' || (mode === 'signin' ? !!password : !passwordProblem(password, repeat) && agreed));
  const submit = () => {
    if (!canSubmit) return;
    if (mode === 'signin') run('password', () => signInWithPassword(email, password));
    else if (mode === 'signup') run('signup', async () => (await signUpWithPassword(email, password, name, agreed)) === 'confirm' ? { kind: 'confirm', email: address } : undefined);
    else run('sso', () => signInWithSso(email));
  };
  const leave = (provider: OAuthProvider) => run(provider, () => signInWithProvider(provider));
  // Asked first: without this the password form showed for a moment before the GitHub button.
  if (!options) return <p className="gate-wait" aria-busy="true"><Loader2 size={18} className="spin" /> Loading…</p>;
  const enterprise = options.providers.length > 0 || options.sso;
  // With GitHub on there is no password form: nobody can create such an account (owner, 2026-12-30). An older password
  // account opens through GitHub with the same verified address.
  const github = options.providers.includes('github');

  if (state.sent) {
    const text = SENT_TEXT[state.sent.kind];
    const [before, after] = text.body.split('{email}');
    return <div className="account"><div className="account-sent" role="status">
      <Mail size={28} />
      <h3>{text.title}</h3>
      <p>{before}<b>{state.sent.email}</b>{after}</p>
      <p className="account-fine">Nothing after a few minutes? Look in spam, then try again.</p>
      <button className="button ghost" onClick={() => { setState({}); setMode('signin'); }}>Back to sign in</button>
    </div></div>;
  }

  const passwordInput = (label: string, value: string, set: (value: string) => void, auto: string) =>
    <label className="field-label">{label}<span className="account-password">
      <input type={show ? 'text' : 'password'} value={value} autoComplete={auto} onChange={event => set(event.target.value)} required />
      <button type="button" className="account-show" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
    </span></label>;

  return <div className="account">
    {(mode === 'signin' || mode === 'signup') && enterprise && <div className="account-providers">
      {OAUTH_PROVIDERS.filter(item => options.providers.includes(item.id)).map(item =>
        <button key={item.id} type="button" className={`button ${item.id === 'github' ? 'primary' : 'ghost'} account-submit`} disabled={!!state.busy} onClick={() => leave(item.id)}>
          {state.busy === item.id ? <Loader2 size={16} className="spin" /> : <ProviderMark provider={item.id} />}Continue with {item.label}</button>)}
      {options.sso && <button type="button" className="button ghost account-submit" disabled={!!state.busy} onClick={() => switchTo('sso')}><Building2 size={16} />Sign in with SSO</button>}
      <p className="account-fine account-terms-line">{github && 'New here? This creates your account. '}By continuing, you agree to the <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Terms of use</a> and the <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy notice</a>.</p>
      {!github && <div className="account-or"><span>or with email</span></div>}
      {github && state.error && <p className="account-error" role="alert">{state.error}</p>}
    </div>}
    {!github && (mode === 'signin' || mode === 'signup') && <div className="account-tabs" role="tablist" aria-label="Account">
      <button role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'active' : ''} onClick={() => switchTo('signin')}>Sign in</button>
      <button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => switchTo('signup')}>Create account</button>
    </div>}
    {(!github || mode === 'sso') && <form className="account-signin" onSubmit={event => { event.preventDefault(); submit(); }}>
      {mode === 'sso' && <><h3>Sign in with SSO</h3><p className="account-note">Enter your work email address. We send you to your company's sign-in page (Okta, Microsoft Entra, Ping and others).</p></>}
      {mode === 'signup' && <p className="account-note">Only for email addresses the studio's owner has listed. Not listed? <a href={INSTALL_URL} target="_blank" rel="noopener noreferrer">Run Formfetti yourself</a>, free.</p>}
      {mode === 'signup' && <label className="field-label">Name<input value={name} maxLength={80} autoComplete="name" placeholder="Shown to your team" onChange={event => setName(event.target.value)} /></label>}
      <label className="field-label">Email<input type="email" value={email} autoComplete={mode === 'signup' ? 'email' : 'username'} spellCheck={false} placeholder="you@example.com" onChange={event => setEmail(event.target.value)} required /></label>
      {mode === 'signin' && <>
        {passwordInput('Password', password, setPassword, 'current-password')}
        <p className="account-hint">Forgot your password? Ask the studio's owner to set a temporary one.</p>
      </>}
      {mode === 'signup' && <>
        {passwordInput('Password', password, setPassword, 'new-password')}
        {passwordInput('Repeat password', repeat, setRepeat, 'new-password')}
        <p className={newProblem ? 'account-hint warn' : 'account-hint'}>{newProblem ?? `At least ${MIN_PASSWORD} characters, letters with numbers or symbols.`}</p>
        <label className="account-agree"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} required />
          <span>I agree to the <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Terms of use</a> and have read the <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy notice</a> (version {LEGAL_VERSION}), including that the studio is built largely with AI and is for development and test use only, never production data.</span></label>
      </>}
      {state.error && <p className="account-error" role="alert">{state.error}</p>}
      <button className="button primary account-submit" type="submit" disabled={!canSubmit}>
        {state.busy && !OAUTH_PROVIDERS.some(item => item.id === state.busy) ? <Loader2 size={16} className="spin" /> : mode === 'signup' ? <UserPlus size={16} /> : mode === 'sso' ? <Building2 size={16} /> : <LogIn size={16} />}
        {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Continue to my company\'s sign-in'}
      </button>
      {mode === 'sso' && <button type="button" className="account-link" onClick={() => switchTo('signin')}>Back to sign in</button>}
    </form>}
  </div>;
}

/** The providers' own marks (drawn inline, in their brand colours, as their sign-in guidelines ask). */
function ProviderMark({ provider }: { provider: OAuthProvider }) {
  if (provider === 'github') return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>;
  if (provider === 'azure') return <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022" /><rect x="11" y="1" width="9" height="9" fill="#7fba00" /><rect x="1" y="11" width="9" height="9" fill="#00a4ef" /><rect x="11" y="11" width="9" height="9" fill="#ffb900" /></svg>;
  return <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#ffc107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#ff3d00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4caf50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976d2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>;
}

/** First visit after Microsoft, Google or SSO sign-in (no sign-up form): accept the terms once. */
export function AcceptTerms({ onAccepted }: { onAccepted: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return <form className="account account-signin" onSubmit={async event => {
    event.preventDefault();
    if (!agreed || state.busy) return;
    setState({ busy: true });
    try { await acceptTerms(); onAccepted(); } catch (error) { setState({ error: friendlyError(error) }); }
  }}>
    <h3>One more step</h3>
    <p className="account-note">Before you continue, please read the terms of use and the privacy notice (updated {LEGAL_VERSION}). The studio is built largely with AI and is for development and test Pega servers only, never production data. If you do not trust software built this way, do not use it.</p>
    <label className="account-agree"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} required />
      <span>I agree to the <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Terms of use</a> and have read the <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy notice</a> (version {LEGAL_VERSION}), including that the studio is built largely with AI and is for development and test use only, never production data.</span></label>
    {state.error && <p className="account-error" role="alert">{state.error}</p>}
    <div className="account-actions">
      <button className="button primary" type="submit" disabled={!agreed || state.busy}>{state.busy ? <Loader2 size={16} className="spin" /> : <Check size={16} />}Continue</button>
      <button type="button" className="button ghost" onClick={() => { void signOut(); }}><LogOut size={16} />Sign out</button>
    </div>
  </form>;
}

/** After a password-reset link: choose the new password (also used to set or change one while signed in). */
export function SetPassword({ onDone, recovery }: { onDone?: () => void; recovery?: boolean }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  const problem = password ? passwordProblem(password, repeat || undefined) : null;
  const save = async () => {
    setState({ busy: true });
    try { await setNewPassword(password, repeat); setPassword(''); setRepeat(''); setState({ done: true }); onDone?.(); }
    catch (error) { setState({ error: friendlyError(error) }); }
  };
  return <form className="account-signin" onSubmit={event => { event.preventDefault(); if (!state.busy && !passwordProblem(password, repeat)) save(); }}>
    {recovery && (passwordStepKind() === 'temporary'
      ? <><h3>Choose your own password</h3><p className="account-note">You signed in with a temporary password from the studio's owner. Pick the password you will use from now on.</p></>
      : passwordStepKind() === 'confirm'
      ? <><h3>Choose your password</h3><p className="account-note">Your email address is confirmed. Enter the password you will use for this account. (If someone else started a sign-up with your address, their password stops working now.)</p></>
      : <><h3>Choose a new password</h3><p className="account-note">You are signed in from the reset link. Pick the password you will use from now on.</p></>)}
    <label className="field-label">New password<input type="password" value={password} autoComplete="new-password" onChange={event => setPassword(event.target.value)} required /></label>
    <label className="field-label">Repeat new password<input type="password" value={repeat} autoComplete="new-password" onChange={event => setRepeat(event.target.value)} required /></label>
    <p className={problem ? 'account-hint warn' : 'account-hint'}>{problem ?? `At least ${MIN_PASSWORD} characters, letters with numbers or symbols.`}</p>
    {state.error && <p className="account-error" role="alert">{state.error}</p>}
    {state.done && <p className="account-hint" role="status">Password saved.</p>}
    <div className="account-actions">
      <button className="button primary" type="submit" disabled={state.busy || !!passwordProblem(password, repeat)}>{state.busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />}Save password</button>
      {recovery && passwordStepKind() === 'reset' && <button type="button" className="button ghost" onClick={() => endRecovery()}>Not now</button>}
    </div>
  </form>;
}

function SignedIn({ userId, email }: { userId: string; email: string }) {
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [selected, setSelected] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [newTeam, setNewTeam] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [codes, setCodes] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const [nextSpaces, nextInvites] = await Promise.all([listSpaces(userId), listInvites()]);
    setSpaces(nextSpaces); setInvites(nextInvites);
    setSelected(current => nextSpaces.some(space => space.id === current) ? current : nextSpaces[0]?.id ?? '');
  }, [userId]);
  const [savedName, setSavedName] = useState('');
  useEffect(() => { refresh().catch(error => setMessage({ text: friendlyError(error), error: true })); }, [refresh]);
  useEffect(() => { myDisplayName(userId).then(value => { setName(value); setSavedName(value); }).catch(() => undefined); }, [userId]);
  const space = spaces.find(item => item.id === selected);
  useEffect(() => {
    if (!space || space.personal) { setMembers([]); return; }
    listMembers(space.id).then(setMembers)
      .catch(error => setMessage({ text: friendlyError(error), error: true }));
  }, [space, userId]);

  async function run(label: string, task: () => Promise<string | void>) {
    setBusy(label); setMessage(null);
    try { const text = await task(); await refresh(); if (text) setMessage({ text }); }
    catch (error) { setMessage({ text: friendlyError(error), error: true }); }
    finally { setBusy(''); }
  }
  // Someone who signs in with GitHub (or Microsoft, Google, SSO) has no password here to change.
  const hasPassword = ((currentSession()?.user.app_metadata?.providers as string[] | undefined) ?? ['email']).includes('email');
  const mine = invites.filter(invite => invite.email === email.toLowerCase());
  const pending = invites.filter(invite => invite.teamId === selected && invite.email !== email.toLowerCase());
  const owner = space?.role === 'owner';

  return <div className="account">
    <section className="account-me">
      <div><b>{email}</b><span>Signed in</span></div>
      <label className="field-label">Display name<input value={name} maxLength={80} placeholder="Shown to your team" onChange={event => setName(event.target.value)} onBlur={() => { if (name.trim() !== savedName) run('name', async () => { await setDisplayName(userId, name); setSavedName(name.trim()); return 'Display name saved.'; }); }} /></label>
      <button className="button ghost" disabled={busy === 'signout'} onClick={() => run('signout', async () => {
        const { unsaved } = await signOutAndLeave(confirmOut);
        if (unsaved) { setConfirmOut(true); return `${unsaved} change${unsaved === 1 ? ' has' : 's have'} not reached the space yet (offline?). Signing out removes ${unsaved === 1 ? 'it' : 'them'} from this browser. Press Sign out again to sign out anyway, or close this and try later.`; }
      })}><LogOut size={16} />{confirmOut ? 'Sign out anyway' : 'Sign out'}</button>
    </section>

    {hasPassword && <section className="account-password-section">
      <h3>Password</h3>
      {passwordOpen ? <SetPassword onDone={() => setPasswordOpen(false)} />
        : <><p className="account-note">You sign in with your email and password. Change it here. Forgot it? The studio's owner can set a temporary one.</p>
          <button className="button ghost" onClick={() => setPasswordOpen(true)}><KeyRound size={15} />Set or change password</button></>}
    </section>}

    {mine.length > 0 && <section className="account-invites" aria-label="Invitations for you">
      <h3>Invitations</h3>
      {mine.map(invite => <div key={invite.id} className="account-row">
        <span><b>{invite.teamName ?? 'A team'}</b> invited you as {roleLabel(invite.role)}</span>
        <input className="account-code" value={codes[invite.id] ?? ''} maxLength={20} placeholder="Invite code" aria-label={`Invite code for ${invite.teamName ?? 'the team'} (from the invitation the owner sent you)`} autoComplete="off" spellCheck={false}
          onChange={event => { const value = event.target.value; setCodes(current => ({ ...current, [invite.id]: value })); }} />
        <button className="button primary" disabled={!!busy || !INVITE_CODE.test((codes[invite.id] ?? '').trim())} title="Type the code from the invitation the team owner sent you" onClick={() => run('accept', async () => { await acceptInvite(invite.id, codes[invite.id] ?? ''); return `You joined ${invite.teamName ?? 'the team'}.`; })}><Check size={15} />Join</button>
        <button className="button ghost" disabled={!!busy} onClick={() => run('decline', () => declineInvite(invite.id))}>Decline</button>
      </div>)}
    </section>}

    <section className="account-spaces">
      <h3>Your spaces</h3>
      <div className="account-space-list" role="tablist" aria-label="Spaces">
        {spaces.map(item => <button key={item.id} role="tab" aria-selected={item.id === selected} className={`account-space ${item.id === selected ? 'active' : ''}`} onClick={() => setSelected(item.id)}>
          {item.personal ? <span className="account-dot" /> : <Users size={14} />}<span>{item.name}</span><small>{roleLabel(item.role)}</small>
        </button>)}
      </div>
      <form className="account-inline" onSubmit={event => { event.preventDefault(); run('team', async () => { const id = await createTeam(newTeam); setNewTeam(''); setSelected(id); return `Team "${newTeam.trim()}" created. You are its owner.`; }); }}>
        <input value={newTeam} maxLength={80} placeholder="New team name" aria-label="New team name" onChange={event => setNewTeam(event.target.value)} />
        <button className="button ghost" type="submit" disabled={!!busy || !newTeam.trim()}><Plus size={15} />Create team</button>
      </form>
    </section>

    {space && (space.personal
      ? <p className="account-note">Your personal space is private: only you can see what you build in it. Create a team to work with others.</p>
      : <TeamPanel key={space.id} space={space} members={members} pending={pending} me={userId} owner={owner} busy={busy} run={run} />)}

    <AuditLog space={space} />
    <section className="account-close">
      <h3>Delete account</h3>
      <p className="account-note">Your account is switched off and you are signed out everywhere. <b>Nothing is deleted</b>: your designs, versions, teams and settings stay, and teammates keep working with team designs. The studio's administrator can switch it on again.</p>
      {confirmDisable
        ? <div className="account-danger"><span>Disable your account now?</span>
            <button className="button danger" disabled={!!busy} onClick={() => run('disable', async () => { await disableMyAccount(); window.location.reload(); })}><UserX size={15} />Disable my account</button>
            <button className="button ghost" onClick={() => setConfirmDisable(false)}>Keep it</button></div>
        : <button className="button ghost" onClick={() => setConfirmDisable(true)}><UserX size={15} />Disable my account…</button>}
    </section>

    {message && <p className={message.error ? 'account-error' : 'account-ok'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
  </div>;
}

function TeamPanel({ space, members, pending, me, owner, busy, run }: {
  space: Space; members: Member[]; pending: Invite[]; me: string; owner: boolean; busy: string;
  run: (label: string, task: () => Promise<string | void>) => Promise<void>;
}) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamRole>('developer');
  const [lastInvite, setLastInvite] = useState<{ email: string; role: TeamRole; code: string; expiresAt: string } | null>(null);
  const [rename, setRename] = useState(space.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  return <section className="account-team">
    <h3>{space.name}</h3>
    {owner && <form className="account-inline" onSubmit={event => { event.preventDefault(); run('rename', async () => { await renameTeam(space.id, rename); return 'Team renamed.'; }); }}>
      <input value={rename} maxLength={80} aria-label="Team name" onChange={event => setRename(event.target.value)} />
      <button className="button ghost" type="submit" disabled={!!busy || !rename.trim() || rename.trim() === space.name}>Rename</button>
    </form>}
    <table className="account-members">
      <thead><tr><th>Person</th><th>Role</th><th title="May publish designs with your own components to Pega">Publisher</th><th /></tr></thead>
      <tbody>
        {members.map(member => <tr key={member.userId}>
          <td><b>{member.name || member.email}</b>{member.name && <small>{member.email}</small>}{member.userId === me && <small>You</small>}</td>
          <td>{owner ? <select value={member.role} aria-label={`Role of ${member.email}`} disabled={!!busy} onChange={event => run('role', () => setMemberRole(space.id, member.userId, event.target.value as TeamRole))}>
            {TEAM_ROLES.map(role => <option key={role.id} value={role.id}>{role.label}</option>)}
          </select> : roleLabel(member.role)}</td>
          {/* Publisher: may publish designs with your own components to Pega (owners always may; viewers never). */}
          <td>{member.role === 'owner' ? <small>Always</small> : member.role === 'viewer' ? <small>No</small> : owner
            ? <input type="checkbox" checked={member.publisher === true} disabled={!!busy} aria-label={`${member.email} may publish components to Pega`} onChange={event => run('publisher', async () => { await setPublisher(space.id, member.userId, event.target.checked); return event.target.checked ? `${member.email} can now publish designs with your own components to Pega.` : `${member.email} can no longer publish them.`; })} />
            : <small>{member.publisher ? 'Yes' : 'No'}</small>}</td>
          <td>{(owner || member.userId === me) && <button className="button ghost" disabled={!!busy} title={member.userId === me ? 'Leave this team' : 'Remove from the team'}
            onClick={() => run('remove', async () => { await removeMember(space.id, member.userId); return member.userId === me ? `You left ${space.name}.` : `${member.email} was removed.`; })}>
            {member.userId === me ? <LogOut size={15} /> : <X size={15} />}{member.userId === me ? 'Leave' : 'Remove'}</button>}</td>
        </tr>)}
      </tbody>
    </table>
    {owner && <>
      <form className="account-inline" onSubmit={event => { event.preventDefault(); run('invite', async () => { const sent = inviteEmail.trim().toLowerCase(); const code = await inviteMember(space.id, sent, inviteRole); setInviteEmail(''); setLastInvite({ email: sent, role: inviteRole, code, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }); return `${sent} is invited for 7 days with the code ${code}. Send them the invitation (Copy invitation below): they sign in with that email, type the code and press Join. The code is shown only now; "New code" makes another.`; }); }}>
        <input type="email" value={inviteEmail} placeholder="name@example.com" aria-label="Email to invite" onChange={event => setInviteEmail(event.target.value)} />
        <select value={inviteRole} aria-label="Role for the invitee" onChange={event => setInviteRole(event.target.value as TeamRole)}>
          {TEAM_ROLES.map(role => <option key={role.id} value={role.id}>{role.label}</option>)}
        </select>
        <button className="button primary" type="submit" disabled={!!busy || !validEmail(inviteEmail)}><UserPlus size={15} />Invite</button>
      </form>
      <ul className="account-roles">{TEAM_ROLES.map(role => <li key={role.id}><b>{role.label}</b> {role.detail}</li>)}</ul>
      {pending.length > 0 && <div className="account-pending">
        <h4>Waiting to join</h4>
        {pending.map(invite => <div key={invite.id} className="account-row"><span>{invite.email} · {roleLabel(invite.role)} · expires {new Date(invite.expiresAt).toLocaleDateString()}{lastInvite?.email === invite.email && <> · code <b className="account-code-made">{lastInvite.code}</b></>}</span>
          {lastInvite?.email === invite.email
            ? <button className="button ghost" disabled={!!busy} onClick={() => run('copy', async () => { await navigator.clipboard.writeText(invitationText(space.name, lastInvite)); return `Invitation for ${invite.email} copied (code ${lastInvite.code}). Paste it into an email or chat.`; })}><Copy size={15} />Copy invitation</button>
            : <button className="button ghost" disabled={!!busy} title="The code is shown only when it is made: this makes a new one (the old one stops working) and restarts the 7 days" onClick={() => run('code', async () => { const code = await inviteMember(space.id, invite.email, invite.role); setLastInvite({ email: invite.email, role: invite.role, code, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }); return `New code for ${invite.email}: ${code}. The old code no longer works. Copy invitation sends it.`; })}><KeyRound size={15} />New code</button>}
          <button className="button ghost" disabled={!!busy} onClick={() => run('cancel', () => declineInvite(invite.id))}>Cancel invite</button></div>)}
      </div>}
      <div className="account-danger">
        {confirmDelete
          ? <><span>Delete {space.name} for everyone in it?</span><button className="button danger" disabled={!!busy} onClick={() => run('delete', async () => { await deleteTeam(space.id); return `${space.name} was deleted.`; })}><Trash2 size={15} />Delete team</button><button className="button ghost" onClick={() => setConfirmDelete(false)}>Keep it</button></>
          : <button className="button ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={15} />Delete team…</button>}
      </div>
    </>}
  </section>;
}

/** A message the owner sends to the invited person (the studio itself sends no invitation email). */
export function invitationText(team: string, invite: Pick<Invite, 'email' | 'role' | 'expiresAt'> & { code: string }, origin = window.location.origin) {
  return `You are invited to the team "${team}" in Formfetti as ${roleLabel(invite.role)}.\n\n`
    + `1. Open ${origin}\n2. Continue with the GitHub account that uses ${invite.email} (or sign in, if you already have a password here).\n`
    + `3. In Account, type the invite code ${invite.code} next to the invitation and press Join.\n\n`
    + `The invitation expires on ${new Date(invite.expiresAt).toLocaleDateString()}.`;
}

const roleLabel = (role: TeamRole) => TEAM_ROLES.find(item => item.id === role)?.label ?? role;
