// End-to-end check of the online runner with the online studio, against a LOCAL Supabase stack (never the live project):
// the Constellation preview inside the studio, and Run in Pega handing the design to the runner with a runner ticket.
// Needs the local stack and both local copies (see scripts/build-hosted.mjs and scripts/build-runner-hosted.mjs):
//   studio  http://127.0.0.1:5176  built with RUNNER_25_ORIGIN=http://localhost:5177
//   runner  http://localhost:5177  built with STUDIO_ORIGIN=http://127.0.0.1:5176 (served with OUTPUT=.vercel-runner-25/…)
// Usage: node scripts/e2e-runner.mjs [studio] [runner]
// Pega itself is not contacted: the runner's sign-in redirect to the test server (example.com) is stopped.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';

const studio = process.argv[2] ?? 'http://127.0.0.1:5176';
const runner = process.argv[3] ?? 'http://localhost:5177';
const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }).replace(/^[^{]*/, ''));
const api = status.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) throw new Error(`Refusing to run against ${api}: local stack only.`);
const admin = createClient(api, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const run = Date.now().toString(36);
let failures = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? '✓' : '✗'} ${what}${detail ? ` — ${detail}` : ''}`); if (!ok) failures++; };

const LEGAL_VERSION = /LEGAL_VERSION = '([^']+)'/.exec(readFileSync('src/cloud.ts', 'utf8'))[1];
// Accepted the current terms at sign-up (as the sign-up form records them), unless terms is false.
async function person(name, terms = true) {
  const email = `${name}.${run}@example.com`, password = `pw-${run}-${name}-Aa1!`;
  await admin.from('signup_allowed').upsert({ email, note: 'test person' });
  await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: terms ? { terms_version: LEGAL_VERSION } : {} });
  const client = createClient(api, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  if (terms) await client.rpc('accept_terms', { version: LEGAL_VERSION });
  return { name, email, client, session: signed.data.session };
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const ana = await person('ana');
  await ana.client.rpc('register_pega_server', { url: 'https://example.com' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // The runner asks before it signs in to a new Pega server (config-override.ts applyConfigLink): accept, and note it.
  const prompts = [];
  context.on('page', opened => opened.on('dialog', dialog => { prompts.push(dialog.message()); dialog.accept().catch(() => undefined); }));
  const storageKey = `sb-${new URL(api).hostname.split('.')[0]}-auth-token`;
  const pega = { pegaVersion: '25.1', server: 'https://example.com', appPath: '/prweb', useProxy: true, grant: 'client_credentials', clientId: 'studio', clientSecret: '', username: '', password: '', accessToken: '', appAlias: 'recipes', sdkClientId: 'public-test-client', caseType: 'Org-App-Work-Recipe' };
  await context.addInitScript(([key, value, settings]) => {
    if (location.port !== '5176' || sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem(key, value);
    localStorage.setItem('constellation-studio.pega', settings);
    // Connected once before: the preview with Pega's components asks for that (src/pega-parts.ts).
    localStorage.setItem('constellation-studio.connections', JSON.stringify([{ key: 'https://example.com|recipes', name: 'recipes', savedAt: 1, config: JSON.parse(settings) }]));
  }, [storageKey, JSON.stringify(ana.session), JSON.stringify(pega)]);
  // The runner would leave for Pega's sign-in: stop it there (Pega is not part of this test) and note what it asked.
  const pegaRequests = [];
  await context.route('https://example.com/**', route => { pegaRequests.push(route.request().url()); return route.abort(); });
  const csp = [];
  context.on('console', message => { if (/Content Security Policy|Refused to/i.test(message.text())) csp.push(message.text().slice(0, 160)); });

  const page = await context.newPage();
  await page.goto(studio, { waitUntil: 'load' });
  await page.waitForFunction(() => !!localStorage.getItem('constellation-studio.active-space'), null, { timeout: 15000 });
  await page.waitForLoadState('load');
  await page.waitForSelector('button.avatar', { timeout: 15000 });

  // The default layout keeps Run in Pega in the Publish menu.
  const runInPega = async () => { await page.click('button.top-publish'); await page.getByRole('menuitem', { name: /^Run in Pega/ }).click(); };

  // 1. Constellation preview from the online runner.
  await page.evaluate(() => localStorage.setItem('constellation-studio.preview-engine', 'constellation'));
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P');
  const frameElement = await page.waitForSelector(`iframe[src="${runner}/preview.html"]`, { timeout: 45000 }).catch(() => null);
  check(!!frameElement, "the online studio loads the Constellation preview from the online runner", frameElement ? "" : `frames: ${(await page.evaluate(() => [...document.querySelectorAll("iframe")].map(f => f.src).join(", ") + " | preview=" + !!document.querySelector(".preview-engine") + " | " + (document.querySelector(".notice, [role=status]")?.textContent ?? "")))}`);
  if (frameElement) {
    const frame = await frameElement.contentFrame();
    const drawn = await frame.waitForFunction(() => document.body.innerText.trim().length > 20, null, { timeout: 30000 }).then(() => true).catch(() => false);
    check(drawn, 'the preview draws the design with Cosmos components', drawn ? (await frame.evaluate(() => document.body.innerText.trim().slice(0, 60).replace(/\s+/g, ' '))) : '');
  }
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P');

  // 2. Run in Pega: a runner window with a ticket; the design comes through the database.
  const designName = (await page.locator('.design-name, .topbar input').first().inputValue().catch(() => '')) || '';
  const [popup] = await Promise.all([context.waitForEvent('page', { timeout: 15000 }), runInPega()]);
  await popup.waitForURL(url => url.href.startsWith(`${runner}/studio`), { timeout: 20000 });
  check(!popup.url().includes('ticket='), 'the ticket is not left in the runner address', popup.url().replace(/cfg=[^&#]+/, 'cfg=…'));
  let cookie;
  for (let tries = 0; tries < 40 && !cookie; tries++) {
    cookie = (await context.cookies(runner)).find(item => item.name === '__Host-runner-ticket');
    if (!cookie) await new Promise(resolve => setTimeout(resolve, 250));
  }
  check(!!cookie && cookie.httpOnly && cookie.secure && cookie.sameSite === 'Strict', 'the runner keeps its ticket in an HttpOnly, Secure, SameSite=Strict cookie');
  for (let tries = 0; tries < 60 && !pegaRequests.length; tries++) await new Promise(resolve => setTimeout(resolve, 250));
  check(prompts.some(text => /wants this runner to sign in to/.test(text)), 'the runner asks before signing in to a new Pega server', prompts[0]?.split('\n')[0]);
  check(pegaRequests.some(url => /\/oauth2\/v1\/authorize/.test(url)), 'the runner signs in on Pega itself (stopped here)', pegaRequests[0]?.split('?')[0]);
  const files = (await context.cookies(runner)).filter(item => item.name === '__Host-runner-files');
  check(files.length > 0 && files.every(item => item.httpOnly && item.secure), 'the runner opened with a pass for its files', `${files.length} (one per site that shows it)`);
  // The runner window has left for the (stopped) Pega sign-in by now: ask from another runner page in this browser.
  const probe = await context.newPage();
  await probe.goto(`${runner}/preview.html`, { waitUntil: 'load' });
  const visible = await probe.evaluate(() => document.cookie).catch(() => '');
  check(!/runner-ticket/.test(visible), 'scripts in the runner cannot read the ticket');
  const picked = await probe.evaluate(async () => { const response = await fetch('/runner-payload', { cache: 'no-store' }); return response.status === 200 ? response.json() : { status: response.status }; }).catch(error => ({ error: String(error) }));
  check(picked?.payload?.type === 'studio-design' && Array.isArray(picked.payload.fields), 'the runner picks up the design from Run in Pega', `${picked?.payload?.fields?.length ?? 0} fields${designName ? ` of ${designName}` : ''}`);
  const relay = await probe.evaluate(async () => (await fetch('/pega/prweb/api/application/v2/casetypes', { headers: { 'x-pega-server': 'https://example.com/prweb' } })).status).catch(() => 0);
  check(relay > 0 && ![400, 401, 403].includes(relay), 'the runner relay accepts the ticket for the registered server', String(relay));
  const stranger = await probe.evaluate(async () => (await fetch('/pega/prweb/api/application/v2/casetypes', { headers: { 'x-pega-server': 'https://someone-else.example.net/prweb' } })).status).catch(() => 0);
  check(stranger === 403, 'and refuses any other server', String(stranger));
  check(pegaRequests.every(url => !/[0-9a-f]{64}/.test(url)), 'nothing sent to Pega carries the ticket', `${pegaRequests.length} Pega request(s), stopped`);
  // A second Run in Pega reuses the runner window (it went to Pega's sign-in in between): it must get a new ticket.
  await probe.close();
  const ticketsBefore = (await admin.from('runner_tickets').select('hash', { count: 'exact', head: true })).count ?? 0;
  await context.clearCookies();
  await page.bringToFront();
  await runInPega();
  let renewed = null;
  for (let tries = 0; tries < 60 && !renewed; tries++) {
    renewed = (await context.cookies(runner)).find(item => item.name === '__Host-runner-ticket');
    if (!renewed) await new Promise(resolve => setTimeout(resolve, 250));
  }
  const ticketsAfter = (await admin.from('runner_tickets').select('hash', { count: 'exact', head: true })).count ?? 0;
  check(!!renewed && ticketsAfter > ticketsBefore, 'a second Run in Pega reuses the runner window and hands it a new ticket', `${ticketsBefore} → ${ticketsAfter} tickets`);
  check(csp.length === 0, 'no Content Security Policy violations', csp.join(' | '));
  await context.close();
  // 3. Someone whose registered address is no Pega server: the preview says so and gets nothing of the runner.
  const ben = await person('ben');
  await ben.client.rpc('register_pega_server', { url: 'https://example.org' });
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await other.addInitScript(([key, value, settings]) => {
    if (location.port !== '5176') return;
    localStorage.setItem(key, value);
    localStorage.setItem('constellation-studio.pega', settings);
    localStorage.setItem('constellation-studio.preview-engine', 'constellation');
    localStorage.setItem('constellation-studio.connections', JSON.stringify([{ key: 'https://example.org|recipes', name: 'recipes', savedAt: 1, config: JSON.parse(settings) }]));
    sessionStorage.setItem('constellation-studio.home-shown', '1');
  }, [storageKey, JSON.stringify(ben.session), JSON.stringify({ ...pega, server: 'https://example.org' })]);
  const b = await other.newPage();
  const got = [];
  b.on('response', response => { if (response.url().startsWith(runner)) got.push(`${new URL(response.url()).pathname} ${response.status()}`); });
  await b.goto(studio, { waitUntil: 'load' });
  await b.waitForFunction(() => !!localStorage.getItem('constellation-studio.active-space'), null, { timeout: 15000 });
  await b.waitForLoadState('load');
  await b.waitForSelector('button.avatar', { timeout: 15000 });
  await b.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P');
  const told = await b.waitForSelector('.constellation-note:has-text("does not answer like a Pega server")', { timeout: 30000 }).then(() => true).catch(() => false);
  check(told, 'a server that is not Pega: the preview says why it does not open');
  check(got.length > 0 && got.every(line => /^\/(preview\.html 200|gate\.js 200|runner-session 403)$/.test(line)), 'and nothing of the runner was loaded', [...new Set(got)].join(', '));
  await other.close();
} finally {
  await closeBrowser(browser);
}
console.log(failures ? `${failures} runner check(s) failed` : 'All online runner checks passed');
process.exit(failures ? 1 : 0);
