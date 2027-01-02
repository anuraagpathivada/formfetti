// "Continue with GitHub" against the local Supabase, with a stand-in GitHub (supabase/auth lets the GitHub address be
// set, as for GitHub Enterprise). Proves who may get in, above all that an address GitHub has not verified never opens
// somebody else's account. Nothing here reaches the real GitHub or the live project.
//   npm run test:github      starts the local stack with a temporary config, runs, and puts the normal config back
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const PORT = 5199;
const supabase = (...args) => execFileSync('npx', ['supabase', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const people = new Map(); // code -> { id, login, emails }
const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
  const token = (req.headers.authorization ?? '').replace(/^(Bearer|token) /i, '');
  if (url.pathname === '/login/oauth/access_token') {
    let body = ''; req.on('data', part => { body += part; });
    req.on('end', () => json({ access_token: new URLSearchParams(body).get('code'), token_type: 'bearer', scope: 'user:email' }));
    return;
  }
  const who = people.get(token);
  if (!who) { res.statusCode = 401; return json({ message: 'Bad credentials' }); }
  if (url.pathname === '/api/v3/user') return json({ id: who.id, login: who.login, name: who.login, email: who.emails[0].email, avatar_url: '' });
  if (url.pathname === '/api/v3/user/emails') return json(who.emails);
  res.statusCode = 404; json({});
});

const work = mkdtempSync(path.join(tmpdir(), 'studio-github-'));
let failed = 0, passed = 0;
const check = (ok, what, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? '✓' : '✗'} ${what}${ok || !detail ? '' : ` (${detail})`}`); };
try {
  await new Promise(resolve => server.listen(PORT, '0.0.0.0', resolve));
  cpSync('supabase', path.join(work, 'supabase'), { recursive: true });
  const file = path.join(work, 'supabase', 'config.toml');
  const config = readFileSync(file, 'utf8');
  if (!/enable_confirmations = true/.test(config)) throw new Error('config.toml: enable_confirmations must be true while GitHub is on.');
  const projectId = /^project_id = "([^"]+)"/m.exec(config)[1];
  const start = config.indexOf('[auth.external.github]'), end = config.indexOf('\n\n', start);
  writeFileSync(file, `${config.slice(0, start)}[auth.external.github]\nenabled = true\nclient_id = "stand-in"\nsecret = "stand-in"\nredirect_uri = ""\nurl = "http://host.docker.internal:${PORT}"\nskip_nonce_check = false\nemail_optional = false${config.slice(end)}`);
  supabase('stop'); supabase('start', '--workdir', work); supabase('migration', 'up', '--local', '--workdir', work);
  const status = JSON.parse(supabase('status', '-o', 'json', '--workdir', work));
  const api = status.API_URL, key = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(api, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, options);
  const run = Date.now();
  let next = run % 1e9;
  /** Presses "Continue with GitHub" as this person: the user it signs in, or why not. */
  const github = async (login, ...emails) => {
    const code = `code-${login}-${++next}`;
    people.set(code, { id: people.get(login)?.id ?? next, login, emails: emails.map(([email, verified], at) => ({ email, verified, primary: at === 0 })) });
    if (!people.has(login)) people.set(login, people.get(code)); else people.get(code).id = people.get(login).id;
    const client = createClient(api, key, { auth: { ...options.auth, flowType: 'implicit' } });
    const { data } = await client.auth.signInWithOAuth({ provider: 'github', options: { skipBrowserRedirect: true, redirectTo: 'http://127.0.0.1:5173' } });
    const away = await fetch(data.url, { redirect: 'manual' });
    const state = new URL(away.headers.get('location')).searchParams.get('state');
    const back = await fetch(`${api}/auth/v1/callback?code=${code}&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    const landed = new URL(back.headers.get('location') ?? 'http://none/');
    const values = new URLSearchParams(landed.hash.slice(1) || landed.search);
    if (!values.get('access_token')) return { error: values.get('error_description') ?? `status ${back.status}` };
    const user = await client.auth.getUser(values.get('access_token'));
    return { user: user.data.user };
  };
  const at = name => `${name}.${run}@example.com`;

  const newcomer = await github('newcomer', [at('newcomer'), true]);
  check(newcomer.user?.email === at('newcomer'), 'a stranger with a verified GitHub address gets an account, without an invite', newcomer.error);
  const again = await github('newcomer', [at('newcomer'), true]);
  check(!!again.user && again.user.id === newcomer.user?.id, 'and the same account the next time', again.error);

  const unproven = await github('unproven', [at('unproven'), false]);
  check(!unproven.user, 'an address GitHub has not verified gets no account'); console.log(`    says: ${unproven.error}`);

  await admin.from('signup_allowed').upsert({ email: at('owner'), note: 'test person' });
  const made = await admin.auth.admin.createUser({ email: at('owner'), password: 'owner-pass-1', email_confirm: true });
  check(!made.error, 'a password account exists already', made.error?.message);
  const thief = await github('thief', [at('owner'), false]);
  check(!thief.user, 'TAKEOVER: someone who typed that address into GitHub without verifying it does not get in', thief.user?.id === made.data.user?.id ? 'signed in as the owner!' : thief.user?.id);
  const second = await github('sneaky', [at('sneaky'), true], [at('owner'), false]);
  check(second.user?.id !== made.data.user?.id, 'nor with the address as a second, unverified one');
  const owner = await github('owner', [at('owner'), true]);
  check(owner.user?.id === made.data.user?.id, 'the real owner of the address reaches the same account through GitHub', owner.error);
  const password = await createClient(api, key, options).auth.signInWithPassword({ email: at('owner'), password: 'owner-pass-1' });
  check(!password.error, 'and their password still works', password.error?.message);

  // The brake: with sign-ups closed nobody new gets in, people with an account still do.
  const sql = text => execFileSync('docker', ['exec', 'supabase_db_' + projectId, 'psql', '-U', 'postgres', '-qAt', '-c', text], { encoding: 'utf8' });
  sql('update public.studio_limits set sign_ups_open = false');
  try {
    const late = await github('late', [at('late'), true]);
    check(!late.user && /not taking new accounts/.test(late.error ?? ''), 'with sign-ups closed a new person is told so', late.error);
    const known = await github('newcomer', [at('newcomer'), true]);
    check(known.user?.id === newcomer.user?.id, 'and someone with an account still signs in', known.error);
  } finally { sql('update public.studio_limits set sign_ups_open = true'); }

  const mail = await fetch(`${status.MAILPIT_URL ?? status.INBUCKET_URL ?? 'http://127.0.0.1:54324'}/api/v1/search?query=${encodeURIComponent(`to:${at('newcomer')}`)}`).then(answer => answer.json()).catch(() => null);
  check(mail?.messages?.length === 0, 'no email was sent to the new person', mail ? `${mail.messages?.length} sent` : 'the mail catcher did not answer');
} catch (error) { failed++; console.error(String(error.stderr || error.stack || error).slice(0, 1200)); }
finally {
  server.close();
  try { supabase('stop', '--workdir', work); supabase('start'); } catch (error) { console.error('The local stack did not restart: run npx supabase start.', String(error.stderr ?? '').slice(-300)); }
  rmSync(work, { recursive: true, force: true });
}
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
