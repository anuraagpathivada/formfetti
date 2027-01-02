// The docs pictures of the ONLINE studio (accounts, teams, audit log, AI key, history, links, reports), made against a
// LOCAL Supabase stack with made-up people: never the hosted project. Needs what scripts/e2e-cloud.mjs needs:
//   npx supabase start, a hosted build against it (npm run build:hosted with its URL and publishable key), and
//   node scripts/serve-hosted.mjs. Then: node --experimental-strip-types scripts/docs-online.ts [studio url]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';
import { appFlow, appPage, out, publish, recipeDesign, right, snap } from './docs-studio-kit.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5176';
const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }).replace(/^[^{]*/, ''));
const api: string = status.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) throw new Error(`Refusing to run against ${api}: local stack only.`);
const admin = createClient(api, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const LEGAL_VERSION = /LEGAL_VERSION = '([^']+)'/.exec(readFileSync('src/cloud.ts', 'utf8'))![1];
const must = <T>(result: { data: T; error: { message: string } | null }): NonNullable<T> => { if (result.error) throw new Error(result.error.message); return result.data as NonNullable<T>; };

/** A made-up person; made again from nothing on each run, so the pictures always show the same address. */
async function person(name: string) {
  const email = `${name}@example.com`, password = `pw-${crypto.randomUUID()}-Aa1!`;
  const old = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find(user => user.email === email);
  if (old) await admin.auth.admin.deleteUser(old.id);
  await admin.from('signup_allowed').upsert({ email, note: 'docs pictures' });
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { terms_version: LEGAL_VERSION } });
  if (created.error) throw created.error;
  const client = createClient(api, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  await client.rpc('accept_terms', { version: LEGAL_VERSION });
  return { email, client, session: signed.data.session };
}

const priya = await person('priya'), sam = await person('sam');
const team = must(await priya.client.rpc('create_team', { team_name: 'Recipe team' })) as string;
const code = must(await priya.client.rpc('invite_member', { team, invitee_email: sam.email, invitee_role: 'developer' })) as string;
const invite = must(await sam.client.from('team_invites').select('id').eq('team_id', team).limit(1).single()) as { id: string };
must(await sam.client.rpc('accept_invite', { invite: invite.id, code }).then(result => ({ data: true, error: result.error })));
must(await priya.client.rpc('invite_member', { team, invitee_email: 'maya@example.com', invitee_role: 'viewer' }));
const add = async (kind: string, name: string, data: object) => (must(await priya.client.from('items').insert({ team_id: team, kind, name, data }).select('id').single()) as { id: string }).id;
const design = recipeDesign();
const designId = await add('design', design.name, design);
const pages = { home: await add('design', appPage('home').name, appPage('home')), casePage: await add('design', appPage('casePage').name, appPage('casePage')), shell: await add('design', appPage('shell').name, appPage('shell')) };
const flow = appFlow(pages)[0];
const flowId = await add('flow', flow.name, flow);
// Two people changed them: the history has more than one line.
must(await sam.client.from('items').update({ data: { ...design, name: design.name }, summary: { components: 19 } }).eq('id', designId).select('id'));
must(await sam.client.from('items').update({ data: { ...flow, updatedAt: flow.updatedAt + 1 } }).eq('id', flowId).select('id'));

const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await context.addInitScript(([key, value, space, current]) => {
    if (sessionStorage.getItem('docs-seeded')) return;
    sessionStorage.setItem('docs-seeded', '1'); sessionStorage.setItem('constellation-studio.home-shown', '1');
    localStorage.setItem(key, value); localStorage.setItem('constellation-studio.active-space', space);
    localStorage.setItem(`constellation-studio.space.${JSON.parse(space).space}.current`, current); localStorage.setItem('constellation-studio.chrome', 'light');
  }, [`sb-${new URL(api).hostname.split('.')[0]}-auth-token`, JSON.stringify(priya.session), JSON.stringify({ user: priya.session!.user.id, space: team, name: 'Recipe team', role: 'owner', personal: false }), designId]);
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  // A saved key as its owner sees it: a made-up hint; no key exists and nothing calls Anthropic.
  await page.route(url => url.pathname === '/ai/status', route => route.fulfill({ json: { configured: true, source: 'browser', hint: 'sk-ant-…docs', location: 'this browser' } }));
  await page.goto(studio);
  await page.waitForSelector('button.avatar');
  // The team's designs arrive with the first sync; then open the sample from My work.
  await page.locator('.brand-mark').click();
  await page.getByRole('button', { name: 'Capture a new recipe', exact: true }).first().click();
  await page.waitForSelector('[data-node-id="recipe-title"]');
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: '.toast { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }' });
  const scene = async (name: string, run: () => Promise<void>) => {
    try { await run(); } catch (error) {
      failed++; console.log(`✗ ${name}: ${String(error).split('\n')[0]}`);
      await page.screenshot({ path: out(`_failed-${name}`), type: 'jpeg', quality: 60 }).catch(() => {});
    }
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  };
  const dialog = page.locator('[role=dialog]').first();
  await scene('account', async () => {
    await page.locator('button.avatar').click(); await page.getByRole('menuitem', { name: 'Account and teams' }).click();
    const spaces = page.locator('.account-spaces').first();
    await spaces.getByText('Recipe team').first().click();
    await page.getByText('maya@example.com').first().waitFor();
    await page.setViewportSize({ width: 1440, height: 1400 }); await snap(page, out('account-teams'), dialog);
    await page.setViewportSize({ width: 1440, height: 900 });
    const audit = page.locator('.account-audit');
    await audit.getByRole('button', { name: 'Show the audit log' }).click();
    await audit.getByRole('radio').first().check();
    await audit.getByText('sam@example.com').first().waitFor();
    await audit.scrollIntoViewIfNeeded(); await snap(page, out('audit-log'), audit);
    const off = page.locator('section', { has: page.getByRole('button', { name: /Disable my account/ }) }).last();
    await off.scrollIntoViewIfNeeded(); await snap(page, out('account-disable'), off);
  });
  await scene('ai', async () => { await right(page, 'AI'); await page.getByRole('tab', { name: 'AI settings' }).or(page.getByRole('button', { name: 'AI settings' })).first().click(); await snap(page, out('ai-settings'), page.locator('.inspector-panel')); await right(page, 'Settings'); });
  await scene('report', async () => { await page.locator('[data-menu-button=help]').click(); await page.getByRole('menuitem', { name: /Report a problem/ }).click(); await dialog.locator('.link-button').click(); await snap(page, out('report-problem'), dialog); });
  await scene('share', async () => { await publish(page, 'As a link'); await dialog.getByRole('button', { name: 'Create link' }).click(); await dialog.locator('.share-made input').evaluate((input: HTMLInputElement) => { input.value = input.value.replace(location.origin, 'https://studio.example.com'); }); await snap(page, out('share-dialog'), dialog); });
  await scene('flow', async () => { await page.getByRole('button', { name: 'Case type', exact: true }).click(); await page.locator('.journey-history').click(); await page.locator('.versions li, .versions .version').first().waitFor(); await snap(page, out('case-flow-history')); });
} finally { await closeBrowser(browser); }
process.exitCode = failed ? 1 : 0;
