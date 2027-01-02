import { readFileSync, readdirSync } from 'node:fs';
// Account helpers (pure parts of src/cloud.ts); the access rules themselves are tested in supabase/tests (npm run test:db).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEAM_ROLES, cloud, friendlyError, initials, isSupabaseUrl, linkInAddress, returnAddress, validEmail, INVITE_CODE, inviteCode } from './cloud.ts';

test('local mode: no Supabase settings means no client and the studio works as before', () => {
  assert.equal(cloud(), null);
});

test('only https Supabase addresses without credentials are accepted', () => {
  assert.ok(isSupabaseUrl('https://abc.supabase.co'));
  assert.ok(!isSupabaseUrl('http://abc.supabase.co'));
  assert.ok(isSupabaseUrl('http://127.0.0.1:54321'), 'a local Supabase stack');
  assert.ok(!isSupabaseUrl('http://10.0.0.5:54321'));
  assert.ok(!isSupabaseUrl('https://user:pass@abc.supabase.co'));
  assert.ok(!isSupabaseUrl('not a url'));
});

test('the magic link returns to this page without query or hash', () => {
  assert.equal(returnAddress({ origin: 'http://127.0.0.1:5173', pathname: '/' }), 'http://127.0.0.1:5173/');
});

test('emails, initials and roles', () => {
  assert.ok(validEmail(' ana@example.com '));
  assert.ok(!validEmail('ana@'));
  assert.ok(!validEmail('ana example.com'));
  assert.equal(initials('ada.lovelace@example.com'), 'AL');
  assert.equal(initials('bob@example.com'), 'BO');
  assert.equal(initials('Priya Shah'), 'PS');
  assert.deepEqual(TEAM_ROLES.map(role => role.id), ['owner', 'developer', 'viewer']);
});

test('errors read as plain language', () => {
  assert.equal(friendlyError({ code: '42501', message: 'permission denied for function create_team' }), 'You do not have permission to do that.');
  assert.equal(friendlyError({ code: '23505', message: 'A team called "X" already exists. Pick another name.' }), 'A team called "X" already exists. Pick another name.');
  assert.match(friendlyError({ code: '23505', message: 'duplicate key value violates unique constraint "items_unique_name"' }), /already used in this space/);
  assert.match(friendlyError({ status: 429, message: 'email rate limit exceeded' }), /Wait a minute/);
  assert.match(friendlyError(new TypeError('Failed to fetch')), /could not be reached/);
  assert.match(friendlyError({ message: 'User already registered' }), /already has an account: sign in instead/);
  assert.match(friendlyError({ message: 'Invalid login credentials' }), /Ask the studio's owner to set a temporary password/);
  assert.match(friendlyError({ message: "This studio is invite-only and this email address is not on its sign-up list. Ask the studio's owner to add it, then create the account again." }), /not on its sign-up list/);
});

test('a sign-in link in the address: a code to finish, or the error Supabase sent back', () => {
  assert.deepEqual(linkInAddress('?code=abc', ''), { code: true, error: '' });
  assert.deepEqual(linkInAddress('', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'),
    { code: false, error: 'Email link is invalid or has expired' });
  assert.deepEqual(linkInAddress('?error=server_error&error_description=Database%20error', ''), { code: false, error: 'Database error' });
  assert.equal(linkInAddress('', ''), null);
  assert.equal(linkInAddress('?space=1', '#top'), null);
});

test('passwordProblem asks for 8+ characters mixing letters with numbers or symbols, and a matching repeat', async () => {
  const { passwordProblem } = await import('./cloud.ts');
  assert.match(passwordProblem('short1') ?? '', /at least 8/);
  assert.match(passwordProblem('onlyletters') ?? '', /Mix letters/);
  assert.match(passwordProblem('12345678') ?? '', /Mix letters/);
  assert.equal(passwordProblem('studio-2026'), null);
  assert.match(passwordProblem('studio-2026', 'studio-2025') ?? '', /do not match/);
  assert.equal(passwordProblem('studio-2026', 'studio-2026'), null);
  assert.match(passwordProblem('a1'.repeat(40)) ?? '', /at most 72/);
});

test('sign-in options: only providers Supabase reports as on; SAML only when enabled; anything odd means none', async () => {
  const { parseSignInOptions, emailDomain } = await import('./cloud.ts');
  assert.deepEqual(parseSignInOptions({ external: { azure: true, google: false, github: true, email: true }, saml_enabled: true }), { providers: ['github', 'azure'], sso: true });
  assert.deepEqual(parseSignInOptions({ external: { azure: 'yes', google: true } }), { providers: ['google'], sso: false });
  assert.deepEqual(parseSignInOptions(null), { providers: [], sso: false });
  assert.deepEqual(parseSignInOptions('x'), { providers: [], sso: false });
  assert.equal(emailDomain(' Ana@Corp.Example.COM '), 'corp.example.com');
  assert.equal(emailDomain('no-at-sign'), '');
});

test('justConfirmed: only a password account whose address was confirmed in the last 30 minutes', async () => {
  const { justConfirmed } = await import('./cloud.ts');
  const now = Date.parse('2026-11-20T12:00:00Z');
  const session = (provider: string, confirmed: string | null) => ({ user: { app_metadata: { provider }, email_confirmed_at: confirmed } }) as never;
  assert.equal(justConfirmed(session('email', '2026-11-20T11:50:00Z'), now), true);
  assert.equal(justConfirmed(session('email', '2026-11-20T10:00:00Z'), now), false);
  assert.equal(justConfirmed(session('azure', '2026-11-20T11:59:00Z'), now), false);
  assert.equal(justConfirmed(session('email', null), now), false);
  assert.equal(justConfirmed(null, now), false);
});

test('invite codes: typed or pasted in any form become the stored form; other text is refused', () => {
  assert.equal(inviteCode('ab12cd34ef56'), 'AB12-CD34-EF56');
  assert.equal(inviteCode(' ab12-cd34-ef56 '), 'AB12-CD34-EF56');
  assert.equal(inviteCode('AB12 CD34 EF56'), 'AB12-CD34-EF56');
  assert.ok(INVITE_CODE.test('ab12-cd34-ef56') && INVITE_CODE.test('AB12CD34EF56'));
  assert.ok(!INVITE_CODE.test('AB12-CD34-EF5') && !INVITE_CODE.test('ZZZZ-CD34-EF56') && !INVITE_CODE.test(''));
});

test('a sign-in that stops at GitHub says why in plain words', async () => {
  const { providerProblem } = await import('./cloud.ts');
  assert.match(providerProblem('The user has denied your application access.')!, /stopped before it finished/);
  assert.match(providerProblem('Unverified email with github. A confirmation email has been sent to your github email')!, /has not verified/);
  assert.match(providerProblem('Unable to exchange external code: abc')!, /did not finish/);
  assert.equal(providerProblem('Email link is invalid or has expired'), null);
});

test('a refused password sign-up points to GitHub', () => {
  assert.match(friendlyError({ message: "New accounts are created with GitHub. This email address is not on the studio's sign-up list (or its place on the list expired after 30 days)." }), /press Continue with GitHub/);
});

test('the database asks for the same terms version as the studio', async () => {
  const { LEGAL_VERSION } = await import('./cloud.ts');
  const folder = new URL('../supabase/migrations/', import.meta.url);
  const asked = readdirSync(folder).sort().flatMap(name => [...readFileSync(new URL(name, folder), 'utf8').matchAll(/studio_limits (?:\(terms_version\) values \(|set terms_version = )'([\d-]+)'/g)].map(match => match[1])).at(-1);
  assert.equal(asked, LEGAL_VERSION, 'a new LEGAL_VERSION needs a migration: update public.studio_limits set terms_version = \'…\'');
});
