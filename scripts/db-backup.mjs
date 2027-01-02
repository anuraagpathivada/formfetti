// Backups of the online studio's database you hold yourself, and a restore drill.
//   npm run backup:db                  dump the live database (roles, schema, data) into .db-backups/<time>/ (0600,
//                                      git-ignored; keeps the newest 14). Read-only on the live project.
//   npm run backup:db -- restore-test  load the newest backup into the local Supabase stack (npx supabase start; it
//                                      wipes the LOCAL database only), sign-in accounts included, and compare every table's contents with the live project.
// Uses the Supabase CLI login on this machine. Backups hold people's accounts and designs: keep them on this machine.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const ROOT = '.db-backups';
const KEEP = 14;
const TABLES = ['auth.users', 'auth.identities', 'public.profiles', 'public.teams', 'public.team_members', 'public.items', 'public.item_versions', 'public.component_approvals', 'public.feedback', 'public.prototypes', 'public.audit_events', 'public.studio_limits', 'public.terms_acceptances'];
const cli = (args, options = {}) => execFileSync('npx', ['supabase', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...options });

/** Per table: how many rows, and a fingerprint of what they say (never the contents themselves). */
function counts(remote) {
  const sql = `select ${TABLES.map(table => `(select count(*) || ' ' || md5(coalesce(string_agg(md5(t::text), '' order by md5(t::text)), '')) from ${table} t) as "${table}"`).join(', ')}`;
  const out = cli(['db', 'query', ...(remote ? ['--remote', '--read-only'] : []), '--output-format', 'json', sql]);
  const parsed = JSON.parse(out.slice(out.search(/[[{]/)));
  return (Array.isArray(parsed) ? parsed : parsed.rows ?? parsed.result ?? parsed.data ?? [])[0] ?? {};
}

function backup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(ROOT, stamp);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(ROOT, 0o700);
  // data.sql: everything, Supabase's own auth and storage tables too (what the drill restores); data-public.sql: the
  // studio's own tables only, for a Supabase version whose auth tables no longer match.
  for (const [file, extra] of [['roles.sql', ['--role-only']], ['schema.sql', []], ['data.sql', ['--data-only', '--use-copy']], ['data-public.sql', ['--data-only', '--use-copy', '-s', 'public']]]) {
    cli(['db', 'dump', '--remote', ...extra, '-f', path.join(dir, file)]);
    chmodSync(path.join(dir, file), 0o600);
    console.log(`✓ ${path.join(dir, file)}`);
  }
  const old = readdirSync(ROOT).filter(name => /^\d{4}-/.test(name)).sort().reverse().slice(KEEP);
  for (const name of old) rmSync(path.join(ROOT, name), { recursive: true, force: true });
  console.log(`Backup done (${old.length ? `removed ${old.length} older` : `${Math.min(KEEP, readdirSync(ROOT).length)} kept`}).`);
}

/** Loads a data dump (Supabase's sign-in tables included) into an empty studio database: `url` must have the studio's
 *  migrations. Rows the migrations made themselves (the limits) give way to the backup's. All or nothing. */
export function load(url, file) {
  // Tables without rows are left out: Supabase does not let anyone write to some of its own, not even nothing.
  const text = readFileSync(file, 'utf8').replace(/^COPY [^\n]* FROM stdin;\n\\\.\n/gm, '');
  const tables = [...new Set([...text.matchAll(/^COPY ("[a-z_]+"\."[a-z_0-9]+") /gm)].map(match => match[1]))];
  // Replica mode: triggers and foreign keys do not run while loading (the rows were valid when they were dumped).
  const run = spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-c', 'set session_replication_role = replica',
    '-c', tables.filter(table => table.startsWith('"public".')).map(table => `delete from ${table};`).join(' '), '-f', '-', url], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return tables;
}

function restoreTest() {
  const latest = existsSync(ROOT) ? readdirSync(ROOT).filter(name => /^\d{4}-/.test(name)).sort().pop() : undefined;
  if (!latest) { console.error('No backup yet: run npm run backup:db first.'); process.exit(1); }
  const dir = path.join(ROOT, latest);
  const status = JSON.parse(cli(['status', '-o', 'json']).replace(/^[^{]*/, ''));
  const url = status.DB_URL;
  if (!url || !/^postgresql:\/\/[^@]+@(127\.0\.0\.1|localhost):/.test(url)) { console.error('Start the local stack first (npx supabase start): the drill only ever writes to a local database.'); process.exit(1); }
  console.log(`Restoring ${dir} into the local stack…`);
  // The local stack's schema comes from the same migrations; reset it empty, then load everything, people included.
  cli(['db', 'reset', '--local', '--no-seed'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try { load(url, path.join(dir, 'data.sql')); } catch (error) { console.error(`Restore failed: ${error.message}`); process.exit(1); }
  const live = counts(true), restored = counts(false);
  let same = true;
  for (const table of Object.keys(live)) {
    const ok = live[table] === restored[table];
    same &&= ok;
    const [rows, hash] = live[table].split(' '), [there, hashThere] = restored[table].split(' ');
    console.log(`${ok ? '✓' : '✗'} ${table.padEnd(28)} live ${rows.padStart(5)}  restored ${there.padStart(5)}  ${hash === hashThere ? 'same contents' : 'contents differ'}`);
  }
  console.log(same ? 'Restore drill passed: every table holds exactly the same.' : 'Restore drill: differences (changes since the backup are expected).');
  console.log('The local database now holds real people\'s data. Empty it when you are done: npx supabase db reset --local --no-seed');
}

if (process.argv[1]?.endsWith('db-backup.mjs')) { if (process.argv.includes('restore-test')) restoreTest(); else backup(); }
