// Runs the Supabase migrations and their isolation tests on a throwaway Postgres database (no Docker, no Supabase
// project): supabase/tests/stub-auth.sql stands in for Supabase's auth schema and API roles.
// Needs psql and a Postgres server: TEST_DATABASE_URL (default postgresql://localhost/postgres; CI uses a service).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const admin = process.env.TEST_DATABASE_URL || 'postgresql://localhost/postgres';
const name = `studio_test_${process.pid}`;
const url = new URL(admin);
url.pathname = `/${name}`;
const psql = (target, args) => spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', target, ...args], { encoding: 'utf8' });

const created = psql(admin, ['-c', `create database ${name}`]);
if (created.error || created.status !== 0) {
  console.error(created.error?.code === 'ENOENT' ? 'psql not found: install PostgreSQL client tools.' : created.stderr);
  process.exit(1);
}
let failed = false;
try {
  const migrations = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort().map((f) => join('supabase/migrations', f));
  const tests = readdirSync('supabase/tests').filter((f) => f.endsWith('.test.sql')).sort().map((f) => join('supabase/tests', f));
  for (const file of ['supabase/tests/stub-auth.sql', ...migrations, 'supabase/tests/helpers.sql', ...tests]) {
    const run = psql(url.href, ['-f', file]);
    if (run.status !== 0) { console.error(`✗ ${file}\n${run.stderr}`); failed = true; break; }
    console.log(`✓ ${file}${run.stdout.trim() ? `  ${run.stdout.trim().split('\n').at(-1).trim()}` : ''}`);
  }
} finally {
  psql(admin, ['-c', `drop database if exists ${name} with (force)`]);
}
process.exit(failed ? 1 : 0);
