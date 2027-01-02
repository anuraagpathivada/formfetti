// The owner's account tools for the hosted studio (sign-up and sign-in send no emails since 2026-11-23), through the
// Supabase CLI login on this machine. Nothing here is reachable from the studio or its API.
//   npm run accounts                          who is on the sign-up list, and whether they made an account / signed in
//   npm run accounts -- allow <email> [--yes]  put an address on the sign-up list (it may then create an account)
//   npm run accounts -- password <email> [--yes]
//        sets a random temporary password for that account and prints it once, here; the person signs in with it and
//        must choose their own before the studio opens. Their other sessions end. Nobody else sees the password: it is
//        sent to the database in a private temporary file (not on the command line) and hashed there (bcrypt).
// Add --local to use the local stack (tests) instead of the live project. Writes to the live project need --yes (the
// CLI's own guard).
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const flags = new Set(process.argv.slice(2).filter(arg => arg.startsWith('--')));
const [command = 'list', email = ''] = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
const remote = !flags.has('--local');
const literal = text => `'${String(text).replace(/'/g, "''")}'`;
const address = email.trim().toLowerCase();

function query(sql, readOnly = true) {
  const folder = mkdtempSync(join(tmpdir(), 'studio-accounts-'));
  const file = join(folder, 'query.sql');
  try {
    writeFileSync(file, sql, { mode: 0o600 });
    const out = execFileSync('npx', ['supabase', 'db', 'query', ...(remote ? ['--remote'] : []), ...(readOnly ? ['--read-only'] : remote && flags.has('--yes') ? ['--yes'] : []), '--output-format', 'json', '--file', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 });
    const start = out.search(/[[{]/);
    if (start < 0) return [];
    const parsed = JSON.parse(out.slice(start));
    return Array.isArray(parsed) ? parsed : parsed.rows ?? parsed.result ?? parsed.data ?? [];
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

/** A temporary password: 16 characters from an alphabet without look-alikes, always with letters and digits. */
export function temporaryPassword(pick = randomInt) {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', digits = '23456789';
  const all = letters + digits;
  const chars = Array.from({ length: 14 }, () => all[pick(all.length)]);
  chars.splice(pick(15), 0, letters[pick(letters.length)]);
  chars.splice(pick(16), 0, digits[pick(digits.length)]);
  return chars.join('');
}

const needEmail = () => { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { console.error(`Usage: npm run accounts -- ${command} <email>`); process.exit(1); } };

try {
  if (command === 'list') {
    const rows = query(`select s.email, s.added_at::date as added, u.created_at is not null as has_account, u.last_sign_in_at as last_sign_in
      from public.signup_allowed s left join auth.users u on lower(u.email) = s.email order by s.added_at`);
    for (const row of rows) console.log(`${row.email}  added ${String(row.added).slice(0, 10)}  ${row.has_account ? `account${row.last_sign_in ? `, last sign-in ${row.last_sign_in}` : ', never signed in'}` : 'no account yet'}`);
    if (!rows.length) console.log('The sign-up list is empty.');
  } else if (command === 'allow') {
    needEmail();
    query(`insert into public.signup_allowed (email, note) values (${literal(address)}, 'npm run accounts') on conflict (email) do nothing`, false);
    console.log(`${address} is on the sign-up list: they can create an account (Create account, email + password).`);
  } else if (command === 'password') {
    needEmail();
    const password = temporaryPassword();
    const rows = query(`with target as (select id from auth.users where lower(email) = ${literal(address)} and coalesce(is_sso_user, false) = false),
      gone as (delete from auth.sessions where user_id in (select id from target))
      update auth.users set encrypted_password = extensions.crypt(${literal(password)}, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"must_change_password": true}'::jsonb,
        updated_at = now()
      where id in (select id from target) returning email`, false);
    if (!rows.length) { console.error(`No password account for ${address}. Put it on the sign-up list (npm run accounts -- allow ${address}) and let them create the account.`); process.exit(1); }
    console.log(`Temporary password for ${address} (shown once; give it to them privately):\n\n  ${password}\n\nThey sign in with it and must choose their own password before the studio opens. Their other sessions have ended.`);
  } else {
    console.error('Usage: npm run accounts [-- allow <email> | password <email>] [--local] [--yes]');
    process.exit(1);
  }
} catch (error) {
  const text = [error?.stdout, error?.stderr, error?.message].filter(Boolean).map(String).join('\n');
  console.error(/HostedMutationConsentRequired|Confirmation required/.test(text) ? 'This changes the live project: add --yes to confirm.' : text.split('\n').filter(line => !/new version of Supabase|We recommend/.test(line)).join('\n'));
  process.exit(1);
}
