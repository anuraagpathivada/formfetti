// The administrator's view of browser errors in the online studio (supabase/migrations/20261121110000_client_errors.sql),
// through the Supabase CLI login on this machine, read-only.
//   npm run errors            the last 7 days, grouped by message, most frequent first
//   npm run errors -- 30      the last 30 days
// Add --local for the local stack. Messages are cleaned before they are stored (no addresses, tokens or keys).
import { execFileSync } from 'node:child_process';

const remote = !process.argv.includes('--local');
const days = Math.min(90, Math.max(1, Number(process.argv.slice(2).find(arg => /^\d+$/.test(arg)) ?? 7)));
const sql = `select message, sum(count)::int as times, count(distinct user_id)::int as people, max(last_at) as last_seen,
  string_agg(distinct version, ', ') as versions, string_agg(distinct place, ', ') as places
  from public.client_errors where last_at > now() - interval '${days} days' group by message order by times desc limit 100`;
const out = execFileSync('npx', ['supabase', 'db', 'query', ...(remote ? ['--remote'] : []), '--read-only', '--output-format', 'json', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 });
const parsed = JSON.parse(out.slice(out.search(/[[{]/)));
const rows = Array.isArray(parsed) ? parsed : parsed.rows ?? parsed.result ?? parsed.data ?? [];
for (const row of rows) console.log(JSON.stringify(row));
console.error(`${rows.length} distinct error(s) in the last ${days} day(s).`);
