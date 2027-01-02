// Two drills on the LOCAL Supabase stack (never the live project), with made-up people:
//   1. Isolation: Ann fills every table a person can fill; a stranger then reads every table and calls every function
//      with Ann's ids. Nothing of Ann's may come back, and nothing of hers may change.
//   2. Erasure: Ann asks to be deleted (Disable my account, then erase_account). The whole database, Supabase's own
//      tables included, is then searched for her id, address, name and private texts.
// Usage: npx supabase start, then: node scripts/drill-accounts.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/^[^{]*/, ''));
const local = /^(http|postgresql):\/\/([^@/]*@)?(127\.0\.0\.1|localhost):/;
if (!local.test(status.API_URL) || !local.test(status.DB_URL)) throw new Error('Local stack only.');
const sql = text => execFileSync('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', status.DB_URL, '-c', text], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const anonKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(status.API_URL, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const terms = /LEGAL_VERSION = '([^']+)'/.exec(readFileSync('src/cloud.ts', 'utf8'))[1];
const run = Date.now().toString(36);
let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '✓' : '✗'} ${what}${detail ? ` — ${detail}` : ''}`); if (!ok) failures++; };
const must = (answer, what) => { if (answer.error) throw new Error(`${what}: ${answer.error.message}`); return answer.data; };

async function person(name) {
  const email = `zq${run}${name}@example.com`, password = `pw-${run}-${name}-Aa1!`;
  must(await admin.from('signup_allowed').upsert({ email, note: 'drill' }), 'allow');
  const user = must(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { terms_version: terms, full_name: `Zq${run}${name} Fullname` } }), 'create').user;
  const client = createClient(status.API_URL, anonKey, { auth: { persistSession: false } });
  must(await client.auth.signInWithPassword({ email, password }), 'sign in');
  must(await client.rpc('accept_terms', { version: terms }), 'terms');
  const space = sql(`select id from public.teams where personal and created_by = '${user.id}'`);
  return { name, email, password, id: user.id, client, space };
}
const [ann, bob, eve] = [await person('ann'), await person('bob'), await person('eve')];
const secret = `private-${run}`, shared = `shared-${run}`;

// Ann fills everything.
must(await ann.client.from('profiles').update({ display_name: `Zq${run}ann Display` }).eq('id', ann.id), 'name');
const item = async (who, team, kind, name, text) => must(await who.client.from('items').insert({ team_id: team, kind, name, data: { text } }).select('id, revision').single(), `item ${kind}`);
const design = await item(ann, ann.space, 'design', `Design ${secret}`, secret);
const component = await item(ann, ann.space, 'library', `Component ${secret}`, secret);
const binned = await item(ann, ann.space, 'design', `Binned ${secret}`, secret);
const version = must(await ann.client.rpc('name_version', { item: design.id, label: `Version ${secret}` }), 'version');
must(await ann.client.rpc('trash_item', { item: binned.id }), 'trash');
const team = must(await ann.client.rpc('create_team', { team_name: `Team ${shared}` }), 'team');
const code = must(await ann.client.rpc('invite_member', { team, invitee_email: bob.email, invitee_role: 'developer' }), 'invite');
const invite = sql(`select id from public.team_invites where email = '${bob.email}'`);
must(await bob.client.rpc('accept_invite', { invite, code }), 'accept');
must(await ann.client.rpc('invite_member', { team, invitee_email: `zq${run}waiting@example.com`, invitee_role: 'viewer' }), 'invite 2');
const teamDesign = await item(ann, team, 'design', `Team design ${shared}`, shared);
must(await ann.client.rpc('name_version', { item: teamDesign.id, label: `Team version ${shared}` }), 'team version');
// Bob's own team invites Ann: her address then stands in somebody else's space.
const bobTeam = must(await bob.client.rpc('create_team', { team_name: `Bob ${run}` }), 'bob team');
must(await bob.client.rpc('invite_member', { team: bobTeam, invitee_email: ann.email, invitee_role: 'viewer' }), 'bob invites ann');
const approved = await ann.client.rpc('approve_component', { item: component.id, expected_revision: component.revision, note: `Note ${secret}` });
must(approved, 'approval');
const feedback = await ann.client.from('feedback').insert({ kind: 'bug', title: `Report ${secret}`, body: `Body ${secret}`, context: { browser: 'drill' } });
must(feedback, 'report');
must(await ann.client.rpc('register_pega_server', { url: `https://ann-${run}.example.org` }), 'pega');
must(await ann.client.rpc('put_runner_payload', { payload: { text: secret } }), 'payload');
const ticket = must(await ann.client.rpc('issue_runner_ticket'), 'ticket');
const prototype = must(await ann.client.rpc('share_prototype', { name: `Prototype ${secret}`, data: { version: 1, name: secret, screens: [{ id: 's', title: secret, stage: 'Intake', html: `<p>${secret}</p>` }] } }), 'prototype')[0] ?? {};
if (prototype.token) await bob.client.rpc('add_prototype_comment', { token: prototype.token, screen: 's', author: 'Bob', body: `Comment ${secret}` });
must(await ann.client.rpc('report_client_error', { message: `Error ${secret}`, place: 'drill' }), 'error');
must(await ann.client.rpc('take_rate_limit', { bucket: 'drill', max_hits: 9, window_seconds: 60 }), 'rate');

const tables = sql(`select c.relname from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r','v','m') order by 1`).split('\n');
const traces = [ann.id, ann.email, `zq${run}ann`, secret, `ann-${run}.example.org`];
const holding = (list, where = 'public') => list.filter(table => Number(sql(`select count(*) from ${where}."${table}" t where ${traces.map(trace => `t::text ilike '%${trace}%'`).join(' or ')}`)));
const filled = holding(tables);
console.log(`Ann's traces stand in ${filled.length} of ${tables.length} tables: ${filled.join(', ')}`);

// 1. Isolation.
const leaks = value => { const text = JSON.stringify(value ?? null).toLowerCase(); return [...traces, team, design.id, shared].filter(trace => text.includes(String(trace).toLowerCase())); };
const fingerprint = () => sql(filled.map(table => `select '${table}', md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from public."${table}" t where ${[...traces, shared].map(trace => `t::text ilike '%${trace}%'`).join(' or ')}`).join(' union all ').concat(' order by 1'));
const before = fingerprint();
const out = createClient(status.API_URL, anonKey, { auth: { persistSession: false } });
const args = [];
const functions = sql(`select p.proname || '|' || coalesce(array_to_string(p.proargnames[1:p.pronargs], ','), '') || '|' || coalesce((select string_agg(format_type(x.type, null), ',' order by x.ordinality) from unnest(p.proargtypes) with ordinality x(type, ordinality)), '') from pg_proc p where pronamespace = 'public'::regnamespace and prokind = 'f' and prorettype <> 'trigger'::regtype order by 1`).split('\n').map(line => line.split('|'));
for (const [who, client] of [['a stranger with an account', eve.client], ['a visitor without one', out]]) {
  const found = [], accepted = [];
  for (const table of tables) {
    const answer = await client.from(table).select('*').limit(1000);
    if (leaks(answer.data).length) found.push(`read ${table}`);
    for (const [column, value] of [['id', ann.id], ['user_id', ann.id], ['team_id', ann.space], ['team_id', team], ['created_by', ann.id], ['email', ann.email]]) {
      for (const [verb, call] of [['update', () => client.from(table).update({ [column]: eve.id }).eq(column, value).select()], ['delete', () => client.from(table).delete().eq(column, value).select()]]) {
        const tried = await call(); if (tried.data?.length) accepted.push(`${verb} ${table}.${column}`);
      }
    }
  }
  for (const [name, names, types] of functions) {
    if (['disable_my_account', 'create_team', 'issue_runner_ticket'].includes(name)) continue; // only ever about the caller
    const parameters = names ? names.split(',') : [], kinds = types ? types.split(',') : [];
    for (const target of [ann.space, team, design.id, teamDesign.id, version, prototype.id, invite, ann.id]) {
      const body = Object.fromEntries(parameters.map((parameter, at) => [parameter, kinds[at] === 'uuid' ? (/member|person|user/.test(parameter) ? ann.id : target)
        : kinds[at] === 'integer' ? 1 : kinds[at] === 'boolean' ? true : kinds[at] === 'jsonb' ? {} : /timestamp/.test(kinds[at] ?? '') ? new Date(Date.now() + 1e6).toISOString() : kinds[at] === 'team_role' ? 'owner' : /email|address/.test(parameter) ? ann.email : 'AAAA-BBBB-CCCC']));
      const answer = await client.rpc(name, body);
      args.push(name);
      if (!answer.error && leaks(answer.data).length) found.push(`call ${name}`);
      if (!kinds.includes('uuid')) break;
    }
  }
  check(!found.length, `${who} reads nothing of Ann's in ${tables.length} tables and ${functions.length} functions`, [...new Set(found)].join(', '));
  check(!accepted.length, `${who} changes or deletes none of Ann's rows directly`, [...new Set(accepted)].join(', '));
}
const after = fingerprint();
const changed = before.split('\n').filter((line, at) => line !== after.split('\n')[at]).map(line => line.split('|')[0]);
check(!changed.length, 'Ann\'s rows are exactly as before the attack', changed.join(', '));
check(!leaks((await bob.client.from('items').select('*')).data).some(trace => [secret].includes(trace)), 'her teammate sees the team\'s work, not her private work');

// 2. Erasure.
must(await ann.client.rpc('disable_my_account'), 'disable');
check(!!(await createClient(status.API_URL, anonKey, { auth: { persistSession: false } }).auth.signInWithPassword({ email: ann.email, password: ann.password })).error, 'after Disable my account she cannot sign in');
console.log(`  erase_account: ${sql(`select public.erase_account('${ann.email}', '${ann.email}')`)}`);
const all = sql(`select schemaname || '|' || tablename from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1`).split('\n').map(line => line.split('|'));
const left = [];
for (const [schema, table] of all) {
  for (const [what, trace] of [['her id', ann.id], ['her address', ann.email], ['her name', `zq${run}ann `], ['her private work', secret], ['her Pega server', `ann-${run}.example.org`]]) {
    const rows = Number(sql(`select count(*) from ${schema}."${table}" t where t::text ilike '%${trace}%'`));
    // The audit log keeps that something happened, with the account's random id (docs/privacy.md): nothing names her.
    if (rows && !(what === 'her id' && table === 'audit_events')) left.push(`${schema}.${table}: ${what} (${rows})`);
  }
}
check(!left.length, `nothing that names her or her private work is left in ${all.length} tables`, left.join('; '));
for (const line of left) { const [table] = line.split(':'); console.log(`  ${table}: ${sql(`select left(t::text, 260) from ${table.replace('.', '."')}" t where t::text ilike '%zq${run}ann%' or t::text ilike '%${ann.id}%' or t::text ilike '%${secret}%' limit 3`)}`); }
check((await bob.client.from('items').select('name').eq('id', teamDesign.id)).data?.length === 1, 'the teammate keeps the team and its design');
check((await runnerServer(ticket)) === null, 'her runner link is dead');
check(!prototype.token || !(await out.rpc('open_prototype', { token: prototype.token })).data, 'her shared prototype link is dead');
async function runnerServer(value) { return (await out.rpc('runner_ticket_server', { ticket: value })).data ?? null; }
console.log(failures ? `${failures} failed` : 'All drills passed');
process.exit(failures ? 1 : 0);
