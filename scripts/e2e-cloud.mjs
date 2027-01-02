// End-to-end check of spaces, sync, roles and isolation against a LOCAL Supabase stack (never the hosted project).
// Needs: Docker, `npx supabase start`, and the studio started against it:
//   VITE_HOSTED=1 VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=<local publishable key> npx vite --host 127.0.0.1 --port 5175 --strictPort
// Then: node scripts/e2e-cloud.mjs [studio url]   (default http://127.0.0.1:5175)
// Test people are created with passwords on the local stack only; their sessions are put into the browser the same
// way supabase-js stores them, so no email is needed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';

const studio = process.argv[2] ?? 'http://127.0.0.1:5175';
const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }).replace(/^[^{]*/, ''));
const api = status.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) throw new Error(`Refusing to run against ${api}: local stack only.`);
const admin = createClient(api, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const run = Date.now().toString(36);
let failures = 0;
let cspViolations = 0;
// E2E_SHOTS=<folder> saves screenshots of the key screens for a visual check.
const shot = async (page, name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); };
const check = (ok, what, detail = '') => { console.log(`${ok ? '✓' : '✗'} ${what}${detail ? ` — ${detail}` : ''}`); if (!ok) failures++; };

const LEGAL_VERSION = /LEGAL_VERSION = '([^']+)'/.exec(readFileSync('src/cloud.ts', 'utf8'))[1];
// Accepted the current terms at sign-up (as the sign-up form records them), unless terms is false.
async function person(name, terms = true) {
  const email = `${name}.${run}@example.com`, password = `pw-${run}-${name}-Aa1!`;
  await admin.from('signup_allowed').upsert({ email, note: 'test person' });
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: terms ? { terms_version: LEGAL_VERSION } : {} });
  if (created.error) throw created.error;
  const client = createClient(api, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  if (terms) await client.rpc('accept_terms', { version: LEGAL_VERSION });
  return { name, email, id: created.data.user.id, client, session: signed.data.session };
}
const storageKey = `sb-${new URL(api).hostname.split('.')[0]}-auth-token`;
// The long run uses the classic layout's menus; section 8b walks the default (new) layout, with nothing stored.
async function open(browser, who, layout = 'classic') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Seed the session once per tab (a later sign-out must stay signed out after the reload).
  await context.addInitScript(([key, value]) => { if (!sessionStorage.getItem('e2e-seeded')) { sessionStorage.setItem('e2e-seeded', '1'); localStorage.setItem(key, value); } }, [storageKey, JSON.stringify(who.session)]);
  // The classic run starts in the editor: the Projects window that opens on a first visit counts as seen.
  if (layout === 'classic') await context.addInitScript(() => { localStorage.setItem('constellation-studio.editor-layout', 'classic'); sessionStorage.setItem('constellation-studio.home-shown', '1'); });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => console.log(`  [${who.name} page error] ${error.message}`));
  page.on('console', message => { if (/Content Security Policy|Refused to/i.test(message.text())) { console.log(`  [${who.name} CSP] ${message.text().slice(0, 200)}`); cspViolations++; } });
  await page.goto(studio, { waitUntil: 'load' });
  // First visit: the studio picks the personal space and reloads into it.
  await page.waitForFunction(() => !!localStorage.getItem('constellation-studio.active-space'), null, { timeout: 15000 }).catch(async error => {
    console.log(`  [${who.name}] no space chosen; the page shows: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`);
    throw error;
  });
  await page.waitForLoadState('load');
  await page.waitForSelector('button.avatar', { timeout: 15000 });
  return page;
}
// Insert panel tabs (Parts / Blocks / App shells / Yours): saved and library components are both under Yours.
const componentsTab = async page => { const tabs = page.locator('[role=tablist][aria-label="Insert"]'); if (!(await tabs.count())) await page.click('button[aria-label="Insert"]'); await tabs.getByRole('tab', { name: 'Yours' }).click(); };
const lookTab = async (page, tab) => { if (!(await page.locator('[role=tablist][aria-label="Look"]').count())) await page.click('.nav-rail button[data-rail-tip^="Look"]'); await page.locator('[role=tablist][aria-label="Look"]').getByRole('tab', { name: tab, exact: true }).click(); };
// Templates are in the Projects home (New design); the Designs panel lists the designs.
const fromTemplate = async (page, index) => {
  await designsPanel(page);
  await page.click('button.new-design');
  if (!(await page.locator('.home-template').count())) await page.locator('.home-project-head button[aria-expanded]').last().click();
  await page.click(`.home-template >> nth=${index}`);
};
const myDesigns = page => designsPanel(page);
const designsPanel = async page => { if (!(await page.locator('.space-bar').count())) await page.click('button[aria-label="My designs"]'); await page.waitForSelector('.space-bar', { timeout: 10000 }); };
const synced = page => page.waitForFunction(() => /(^|· )Saved to /.test(document.querySelector('.save-text')?.textContent ?? ''), null, { timeout: 20000 });
const itemsOf = async (who, team) => { const { data, error } = await who.client.from('items').select('id, name, kind, team_id, revision').eq('team_id', team).is('deleted_at', null); if (error) throw error; return data; };
/** Waits until `who` can read at least `count` items in `team` (the studio syncs 1.5 s after an edit). */
async function waitItems(who, team, count) {
  for (let tries = 0; tries < 40; tries++) { const items = await itemsOf(who, team); if (items.length >= count) return items; await new Promise(resolve => setTimeout(resolve, 500)); }
  return itemsOf(who, team);
}
const notices = async page => (await page.locator('.notice, [role=status]').allTextContents()).join(' | ');

const browser = await chromium.launch({ channel: 'chrome' });
try {
  // 0. A signed-out visitor: the hosted studio shows only sign-in (the studio code is not even loaded).
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const visitor = await context.newPage();
    await visitor.goto(studio, { waitUntil: 'load' });
    const hosted = await visitor.waitForSelector('.gate .account-signin, button.avatar', { timeout: 15000 }).then(element => element.evaluate(node => node.matches('.account-signin')));
    if (hosted) {
      await shot(visitor, 'signed-out');
      check(await visitor.locator('.canvas-stage, .topbar, button.avatar').count() === 0, 'hosted: a signed-out visitor sees only the sign-in page, no studio');
      check(!(await visitor.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('constellation-studio.')))), 'hosted: nothing of the studio is stored for a signed-out visitor');
    } else console.log('  (local studio: no sign-in gate, as designed)');
    await context.close();
  }
  const [alice, bob, viv, eve] = await Promise.all(['alice', 'bob', 'viv', 'eve'].map(name => person(name)));
  const spaceOf = async who => (await who.client.from('teams').select('id').eq('personal', true).eq('created_by', who.id).single()).data.id;

  // 0. Terms: an account without the current terms (Microsoft/Google/SSO sign-in) accepts them once before the studio.
  {
    const tia = await person('tia', false);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(([key, value]) => { if (!sessionStorage.getItem('e2e-seeded')) { sessionStorage.setItem('e2e-seeded', '1'); localStorage.setItem(key, value); } }, [storageKey, JSON.stringify(tia.session)]);
    const t = await context.newPage();
    await t.goto(studio, { waitUntil: 'load' });
    await t.getByRole('heading', { name: 'One more step' }).waitFor({ timeout: 15000 });
    check(!(await t.locator('button.avatar').count()), 'terms: an account without the current terms sees no studio before accepting');
    const go = t.getByRole('button', { name: 'Continue' });
    check(await go.isDisabled(), 'terms: Continue stays off until the box is ticked');
    await t.locator('.account-agree input[type=checkbox]').check();
    await go.click();
    await t.waitForSelector('button.avatar', { timeout: 15000 });
    check(true, 'terms: after accepting, the studio opens');
    const kept = await admin.from('terms_acceptance_history').select('version').eq('user_id', tia.id);
    check(kept.data?.length === 1 && kept.data[0].version === LEGAL_VERSION, 'terms: the acceptance is kept in the history', JSON.stringify(kept.data ?? kept.error));
    await t.reload({ waitUntil: 'load' });
    await t.waitForSelector('button.avatar', { timeout: 15000 });
    check(!(await t.getByRole('heading', { name: 'One more step' }).count()), 'terms: not asked again on the next visit');
    await context.close();
  }

  // 1. Alice works in her personal space: a template becomes a design and syncs.
  const a = await open(browser, alice);
  await designsPanel(a);
  check((await a.locator('.space-bar select').inputValue()) === await spaceOf(alice), 'alice opens in her personal space');
  await fromTemplate(a, 1);
  const aliceItems = await waitItems(alice, await spaceOf(alice), 1);
  if (!aliceItems.length) console.log('  notices:', await notices(a), '| status:', await a.locator('.save-text').textContent());
  check(aliceItems.some(item => item.kind === 'design'), `alice's new design reached her space (${aliceItems.map(item => item.name).join(', ')})`);
  check((await itemsOf(eve, await spaceOf(alice))).length === 0, 'eve cannot read alice\'s personal space');

  // 2. A team: alice owner, bob developer, viv viewer.
  const team = (await alice.client.rpc('create_team', { team_name: `E2E Team ${run}` })).data;
  for (const [who, role] of [[bob, 'developer'], [viv, 'viewer']]) {
    const invite = await alice.client.rpc('invite_member', { team, invitee_email: who.email, invitee_role: role });
    const id = (await admin.from('team_invites').select('id').eq('team_id', team).eq('email', who.email).single()).data?.id;
    check(!!(await who.client.rpc('accept_invite', { invite: id, code: 'AAAA-BBBB-CCCC' })).error, `${who.name} cannot join with a wrong code`);
    check(!!(await eve.client.rpc('accept_invite', { invite: id, code: invite.data })).error, `eve cannot use the invite of ${who.name}, even with its code`);
    const accepted = await who.client.rpc('accept_invite', { invite: id, code: invite.data });
    check(!accepted.error, `${who.name} joined as ${role} with the code`, accepted.error?.message);
  }
  await a.reload({ waitUntil: 'load' });
  await designsPanel(a);
  await Promise.all([a.waitForNavigation({ waitUntil: 'load' }), a.selectOption('.space-bar select', team)]);
  await designsPanel(a);
  check((await a.locator('.space-bar select').inputValue()) === team, 'alice switched to the team space');
  await fromTemplate(a, 2);
  const teamItems = await waitItems(alice, team, 1);
  check(teamItems.length === 1, `the team has alice's design (${teamItems.map(item => item.name)})`);
  const teamDesign = teamItems[0];

  // 3. Bob (developer) sees it in the team space; viv (viewer) sees it read-only; eve sees nothing.
  const b = await open(browser, bob);
  await designsPanel(b);
  await Promise.all([b.waitForNavigation({ waitUntil: 'load' }), b.selectOption('.space-bar select', team)]);
  await designsPanel(b);
  await myDesigns(b);
  await b.waitForFunction(name => [...document.querySelectorAll('.design-row strong')].some(node => node.textContent === name), teamDesign.name, { timeout: 20000 });
  check(true, 'bob sees alice\'s design in the team space');
  const v = await open(browser, viv);
  await designsPanel(v);
  await Promise.all([v.waitForNavigation({ waitUntil: 'load' }), v.selectOption('.space-bar select', team)]);
  await designsPanel(v);
  check(/(^|· )View only$/.test(await v.locator('.save-text').textContent()), 'viv sees "View only"');
  check((await itemsOf(eve, team)).length === 0, 'eve cannot read the team space');
  const vivWrite = await viv.client.from('items').update({ name: 'viewer edit' }).eq('id', teamDesign.id).select();
  check(!vivWrite.error && vivWrite.data.length === 0, 'viv cannot change the team design through the API');

  // 4. Edit locks: alice has the team design open, so bob sees who is editing it and cannot change it.
  await myDesigns(b);
  await b.click(`.design-row:has-text("${teamDesign.name}") .design-open`);
  await b.waitForSelector('.lock-banner', { timeout: 15000 });
  const banner = await b.locator('.lock-banner').textContent();
  await shot(b, 'lock-banner');
  check(banner.includes(alice.email) && banner.includes('is editing this design'), `bob is told alice is editing (${banner.slice(0, 80)}…)`);
  const renamed = `${teamDesign.name} by Bob`;
  const edit = await bob.client.from('items').select('data, revision').eq('id', teamDesign.id).single();
  const refused = await bob.client.from('items').update({ name: renamed, data: { ...edit.data.data, name: renamed } }).eq('id', teamDesign.id).select('revision');
  check(!!refused.error && /is editing/.test(refused.error.message), `the database refuses bob's change while alice edits (${refused.error?.message ?? 'accepted!'})`);
  // Bob's edits in the studio are refused too (undo is a change).
  await b.keyboard.press('Control+z').catch(() => undefined);

  // Alice moves on to another design: her lock on the team design is released; bob may edit.
  await fromTemplate(a, 3);
  await waitItems(alice, team, 2);
  await b.click('.lock-banner button');
  await b.waitForSelector('.lock-banner', { state: 'detached', timeout: 15000 });
  check(true, 'after alice moved on, bob can edit (banner gone after Try again)');
  const latest = await bob.client.from('items').select('data, revision').eq('id', teamDesign.id).single();
  const updated = await bob.client.from('items').update({ name: renamed, data: { ...latest.data.data, name: renamed } }).eq('id', teamDesign.id).eq('revision', latest.data.revision).select('revision');
  check(!updated.error && updated.data.length === 1, `bob saved a change to the team design ${updated.error?.message ?? ''}`);
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  await myDesigns(a);
  await a.waitForFunction(name => [...document.querySelectorAll('.design-row strong')].some(node => node.textContent === name), renamed, { timeout: 20000 });
  check(true, 'alice\'s studio shows bob\'s change');

  // 5. History: alice names a version of the design she has open, renames the design, and restores the version.
  const third = (await waitItems(alice, team, 2)).find(item => item.id !== teamDesign.id);
  await a.click('button[aria-label="Version history"]');
  await a.fill('input[aria-label="Version name"]', 'E2E checkpoint');
  await a.click('button:has-text("Save version")');
  await a.waitForSelector('.version-list li.named:has-text("E2E checkpoint")', { timeout: 15000 });
  check(true, 'alice saved a named version');
  await shot(a, 'history');
  await a.click('.modal-header button[aria-label="Close"], button[aria-label="Close dialog"], .dialog-close').catch(() => a.keyboard.press('Escape'));
  await a.keyboard.press('Escape').catch(() => undefined);
  const before = (await alice.client.from('items').select('revision').eq('id', third.id).single()).data.revision;
  await a.click(`button[aria-label="Rename ${third.name}"]`);
  await a.fill('.rename-body input', `${third.name} renamed`);
  await a.keyboard.press('Enter');
  for (let tries = 0; tries < 30; tries++) { const now = (await alice.client.from('items').select('revision, name').eq('id', third.id).single()).data; if (now.revision > before) break; await a.waitForTimeout(500); }
  const versions = (await alice.client.from('item_versions').select('id, named, revision').eq('item_id', third.id)).data;
  check(versions.length >= 2 && versions.some(version => version.named), `the history has the named and the automatic versions (${versions.length})`);
  await a.click('button[aria-label="Version history"]');
  await a.click('.version-list li.named:has-text("E2E checkpoint") button:has-text("Restore")');
  await a.waitForSelector('text=Restored "E2E checkpoint"', { timeout: 10000 });
  check(true, 'alice restored the named version (undoable edit)');
  await a.keyboard.press('Escape').catch(() => undefined);

  // 6. Trash: bob deletes alice's first team design (no one is editing it), it shows in the trash, and comes back.
  await designsPanel(b);
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await b.waitForSelector(`button[aria-label="Delete ${renamed}"]`, { state: 'attached', timeout: 20000 });
  await b.click(`button[aria-label="Delete ${renamed}"]`);
  await b.click('.design-confirm button.danger');
  let trashed = null;
  for (let tries = 0; tries < 30 && !trashed; tries++) { trashed = (await bob.client.from('items').select('deleted_at').eq('id', teamDesign.id).single()).data.deleted_at; if (!trashed) await b.waitForTimeout(500); }
  check(!!trashed, 'bob\'s delete moved the design to the team trash');
  await b.click('.trash-panel summary');
  await b.waitForSelector(`.trash-list li:has-text("${renamed}")`, { timeout: 15000 });
  await shot(b, 'trash');
  await b.click(`button[aria-label="Restore ${renamed}"]`);
  await myDesigns(b);
  await b.waitForFunction(name => [...document.querySelectorAll('.design-row strong')].some(node => node.textContent === name), renamed, { timeout: 20000 });
  check(!(await bob.client.from('items').select('deleted_at').eq('id', teamDesign.id).single()).data.deleted_at, 'restored from the trash and back in bob\'s list');
  check((await viv.client.rpc('restore_item', { item: teamDesign.id })).error !== null, 'viv (viewer) cannot restore from the trash');
  // Deleting a design someone else is editing is refused; it comes back in bob's list.
  const thirdName = `${third.name} renamed`;
  await b.click(`button[aria-label="Delete ${thirdName}"]`);
  await b.click('.design-confirm button.danger');
  await b.waitForSelector('text=It was not deleted and is back in your list', { timeout: 20000 });
  await myDesigns(b);
  await b.waitForFunction(name => [...document.querySelectorAll('.design-row strong')].some(node => node.textContent === name), thirdName, { timeout: 20000 });
  check(!(await bob.client.from('items').select('deleted_at').eq('id', third.id).single()).data.deleted_at, 'deleting a design alice is editing is refused and it comes back');

  // 7. Components: bob saves a component in the team; alice gets it in her Components panel; outsiders do not.
  await componentsTab(b);
  await b.click('.canvas-node >> nth=1');
  await b.fill('input[aria-label="Component name"]', 'Team header');
  await b.click('button[aria-label="Save selection as a component"]');
  let component = [];
  for (let tries = 0; tries < 30 && !component.length; tries++) { component = (await bob.client.from('items').select('id, name').eq('team_id', team).eq('kind', 'component')).data; if (!component.length) await b.waitForTimeout(500); }
  check(component.length === 1 && component[0].name === 'Team header', 'bob\'s saved component reached the team');
  await shot(b, 'components');
  await componentsTab(a);
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  await a.waitForSelector('.saved-list strong:has-text("Team header")', { timeout: 20000 });
  check(true, 'alice sees the team component in her Components panel');
  check((await eve.client.from('items').select('id').eq('kind', 'component')).data.length === 0, 'eve sees no components of others');
  const personalComponent = await alice.client.from('items').insert({ team_id: await spaceOf(alice), kind: 'component', name: 'Alice only', data: { id: 'x', name: 'Alice only', node: {}, updatedAt: 0 } }).select('id').single();
  check((await bob.client.from('items').select('id').eq('id', personalComponent.data.id)).data.length === 0, 'bob cannot see a component in alice\'s personal space');
  const countBefore = await a.locator('.saved-list li').count();
  await a.click('.saved-insert >> nth=0');
  await a.waitForSelector('text=Added "Team header"', { timeout: 10000 });
  check(countBefore === 1, 'alice inserted the team component into her design');

  // 7b. Your own components in a team (docs/your-components.md): bob (developer) imports a package and submits it;
  //     he and viv (viewer) cannot approve it; alice (owner) approves it in her studio; bob uses it but may not publish
  //     until alice makes him Publisher in the team's members.
  {
    const name = `Score tile ${run}`;
    const pkg = { format: 'constellation-studio/custom@1', name, description: 'E2E', kind: 'template', markup: '<div style="color: {{tone}}"><strong>{{score}}</strong> points</div>', settings: [{ key: 'score', label: 'Score', type: 'property', default: '42' }, { key: 'tone', label: 'Tone', type: 'colour', default: 'primary' }], sample: {}, version: 1, source: 'import', status: 'draft' };
    const libraryRows = async who => (await who.client.from('items').select('id, name, data, revision').eq('team_id', team).eq('kind', 'library').is('deleted_at', null)).data ?? [];
    const until = async (test, what) => { for (let tries = 0; tries < 40; tries++) { const value = await test(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 500)); } check(false, what); return null; };
    const componentsPanel = async page => { await componentsTab(page); await page.waitForSelector('.your-library', { timeout: 10000 }); };
    await componentsPanel(b);
    await b.click('.library-new');
    await b.setInputFiles('.custom-dialog input[type=file]', { name: 'score.component.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pkg)) });
    await b.waitForSelector('.custom-dialog textarea.custom-markup', { timeout: 10000 });
    await b.click('button:has-text("Save draft")');
    const draft = await until(async () => (await libraryRows(bob)).find(row => row.name === name), 'bob\'s draft reached the team');
    if (draft) check(true, `bob's draft reached the team library (status ${draft.data.status})`);
    await b.click(`.library-item:has-text("${name}") button:has-text("Submit")`);
    const submitted = await until(async () => (await libraryRows(bob)).find(row => row.name === name && row.data.status === 'submitted'), 'bob\'s submission reached the team');
    if (submitted) check(true, 'bob submitted it for approval');
    const item = submitted ?? draft;
    const bobApprove = await bob.client.rpc('approve_component', { item: item.id, expected_revision: item.revision, note: '' });
    check(!!bobApprove.error, `bob (developer) cannot approve (${bobApprove.error?.message ?? 'accepted!'})`);
    const vivApprove = await viv.client.rpc('approve_component', { item: item.id, expected_revision: item.revision, note: '' });
    check(!!vivApprove.error, `viv (viewer) cannot approve (${vivApprove.error?.message ?? 'accepted!'})`);
    // Alice approves in her studio.
    await componentsPanel(a);
    await a.evaluate(() => window.dispatchEvent(new Event('focus')));
    await a.waitForSelector(`.library-item:has-text("${name}") button:has-text("Approve")`, { timeout: 30000 });
    await shot(a, 'library-waiting');
    await a.click(`.library-item:has-text("${name}") button:has-text("Approve")`);
    const approved = await until(async () => (await admin.from('component_approvals').select('decision').eq('item_id', item.id)).data?.[0]?.decision === 'approved', 'alice\'s approval is recorded');
    if (approved) check(true, 'alice (owner) approved it; the database recorded the decision');
    check(((await bob.client.rpc('approved_markups', { team })).data ?? []).some(markup => markup.includes('{{score}}')), 'the approved markup is what the publisher accepts for the team');
    // Bob sees it approved, adds it, and is told he may not publish yet.
    await b.evaluate(() => window.dispatchEvent(new Event('focus')));
    await b.waitForSelector(`.library-item:has-text("${name}") :text("Approved")`, { timeout: 30000 });
    check(true, 'bob sees it as Approved');
    await b.click(`.library-item:has-text("${name}") button:has-text("Add")`);
    await b.waitForSelector('.canvas-node.kind-custom, .canvas-node:has(.custom-node), [data-kind="custom"]', { timeout: 10000 }).catch(() => undefined);
    check((await bob.client.rpc('can_publish', { team })).data === false, 'bob may not publish designs with your own components yet');
    await b.click('button.top-publish');
    const blocked = await b.waitForSelector('text=Only the team owner, or a member the owner made Publisher', { timeout: 10000 }).then(() => true).catch(() => false);
    await shot(b, 'publish-blocked');
    check(blocked, 'Publish to Pega tells bob that only the owner or a Publisher can publish');
    await b.keyboard.press('Escape').catch(() => undefined);
    // Alice makes bob Publisher in the team's members (Account).
    await a.click('button.avatar'); await a.getByRole('menuitem', { name: 'Account and teams' }).click();
    await a.click(`.account-space:has-text("E2E Team ${run}")`);
    const box = a.locator(`input[aria-label="${bob.email} may publish components to Pega"]`);
    await box.waitFor({ timeout: 15000 }).catch(async error => { await a.screenshot({ path: `${process.env.E2E_SHOTS ?? '.'}/account-debug.png` }); console.log('  account:', (await a.locator('.account').textContent().catch(() => '(none)'))?.slice(0, 400)); throw error; });
    await box.click();  // controlled by the saved members list: it ticks when the save comes back
    await a.waitForFunction(label => document.querySelector(`input[aria-label="${label}"]`)?.checked === true, `${bob.email} may publish components to Pega`, { timeout: 15000 }).then(() => check(true, 'the Publisher box shows the saved choice')).catch(() => check(false, 'the Publisher box shows the saved choice'));
    const publisher = await until(async () => (await bob.client.rpc('can_publish', { team })).data === true, 'bob became Publisher');
    if (publisher) check(true, 'alice made bob Publisher; the database lets him publish now');
    await a.keyboard.press('Escape').catch(() => undefined);
    await b.reload({ waitUntil: 'load' });
    await b.waitForSelector('button.top-publish', { timeout: 20000 });
    await b.click('button.top-publish');
    await b.waitForTimeout(1500);
    check(!(await b.locator('text=Only the team owner, or a member the owner made Publisher').count()), 'after reload, Publish to Pega no longer blocks bob');
    await b.keyboard.press('Escape').catch(() => undefined);
    check((await viv.client.rpc('can_publish', { team })).data === false, 'viv (viewer) still may not publish');
    // A developer cannot approve by editing the item's data: a new revision with "approved" in it records nothing, and
    // the frozen approved copy stays the one the publisher accepts.
    const second = (await libraryRows(bob)).find(row => row.id === item.id);
    const forgedMarkup = '<div><strong>{{score}}</strong> forged</div>';
    const forged = await bob.client.from('items').update({ data: { ...second.data, markup: forgedMarkup, status: 'approved' } }).eq('id', item.id).eq('revision', second.revision).select('revision');
    const decisions = (await admin.from('component_approvals').select('decision, approved_data').eq('item_id', item.id)).data ?? [];
    check(decisions.length === 1 && !JSON.stringify(decisions[0].approved_data).includes('forged'), `bob writing "approved" into a changed draft approves nothing (${forged.error ? 'refused' : 'saved as a draft only'})`);
    check(!((await bob.client.rpc('approved_markups', { team })).data ?? []).some(markup => markup.includes('forged')), 'the publisher still accepts only the approved markup, not the forged change');
  }

  // 7c. Design kits in a team (docs/designing.md): bob (developer) saves the look of his screen as a kit and submits
  //     it; he and viv (viewer) cannot approve it; alice (owner) approves it in her Themes panel; bob applies the
  //     approved kit; a draft written as "approved" approves nothing; kits never count as publisher markup.
  {
    const name = `Team look ${run}`;
    const kitRows = async who => (await who.client.from('items').select('id, name, data, revision').eq('team_id', team).eq('kind', 'kit').is('deleted_at', null)).data ?? [];
    const until = async (test, what) => { for (let tries = 0; tries < 40; tries++) { const value = await test(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 500)); } check(false, what); return null; };
    const openKit = async page => { const head = page.locator(`.kit-row:has-text("${name}") .kit-head`); await head.waitFor({ timeout: 30000 }); if (await head.getAttribute('aria-expanded') !== 'true') await head.click(); };
    await lookTab(b, 'Kit');
    await b.click('button:has-text("Save this look as a kit")');
    await b.fill('input[aria-label="Kit name"]', name);
    await b.click('.kit-name-form button[type=submit]');
    const draft = await until(async () => (await kitRows(bob)).find(row => row.name === name), 'bob\'s kit draft reached the team');
    if (draft) check(true, `bob's kit draft reached the team (status ${draft.data.status})`);
    check(await b.locator('.kit-current-card b').first().textContent() === name, 'bob\'s screen now follows his kit draft');
    await openKit(b);
    await b.click(`.kit-row:has-text("${name}") button:has-text("Submit")`);
    const submitted = await until(async () => (await kitRows(bob)).find(row => row.name === name && row.data.status === 'submitted'), 'bob\'s kit submission reached the team');
    if (submitted) check(true, 'bob submitted the kit for approval');
    const item = submitted ?? draft;
    const bobApprove = await bob.client.rpc('approve_component', { item: item.id, expected_revision: item.revision, note: '' });
    check(!!bobApprove.error, `bob (developer) cannot approve the kit (${bobApprove.error?.message ?? 'accepted!'})`);
    const vivApprove = await viv.client.rpc('approve_component', { item: item.id, expected_revision: item.revision, note: '' });
    check(!!vivApprove.error, `viv (viewer) cannot approve the kit (${vivApprove.error?.message ?? 'accepted!'})`);
    await lookTab(a, 'Kit');
    await a.evaluate(() => window.dispatchEvent(new Event('focus')));
    await openKit(a);
    await a.waitForSelector(`.kit-row:has-text("${name}") button:has-text("Approve")`, { timeout: 30000 });
    await shot(a, 'kit-waiting');
    await a.click(`.kit-row:has-text("${name}") button:has-text("Approve")`);
    const approved = await until(async () => (await admin.from('component_approvals').select('decision').eq('item_id', item.id)).data?.[0]?.decision === 'approved', 'alice\'s kit approval is recorded');
    if (approved) check(true, 'alice (owner) approved the kit; the database recorded the decision');
    check(!((await bob.client.rpc('approved_markups', { team })).data ?? []).some(markup => markup === null), 'an approved kit is never publisher markup');
    await b.evaluate(() => window.dispatchEvent(new Event('focus')));
    await openKit(b);
    await b.waitForSelector(`.kit-row:has-text("${name}") :text("Approved for the team")`, { timeout: 30000 });
    check(true, 'bob sees the kit as Approved for the team');
    await b.click(`.kit-row:has-text("${name}") button:has-text("Apply")`);
    check((await b.locator('.look-layers').textContent()).includes(name), 'bob applied the approved kit to his screen');
    await shot(b, 'kit-applied');
    // viv (viewer) sees the approved kit but cannot add kits of her own.
    await lookTab(v, 'Kit');
    await v.evaluate(() => window.dispatchEvent(new Event('focus')));
    const vivSees = await v.waitForSelector(`.kit-row:has-text("${name}")`, { timeout: 30000 }).then(() => true).catch(() => false);
    check(vivSees, 'viv (viewer) sees the approved team kit');
    check(!(await v.locator('button:has-text("Save this look as a kit")').count()), 'viv (viewer) cannot save kits');
    // A developer cannot approve by writing "approved" into a changed draft.
    const second = (await kitRows(bob)).find(row => row.id === item.id);
    await bob.client.from('items').update({ data: { ...second.data, description: 'forged', status: 'approved' } }).eq('id', item.id).eq('revision', second.revision);
    const decisions = (await admin.from('component_approvals').select('approved_data').eq('item_id', item.id)).data ?? [];
    check(decisions.length === 1 && !JSON.stringify(decisions[0].approved_data).includes('forged'), 'bob writing "approved" into a changed kit approves nothing; the frozen approved kit stays');
    check(!(await eve.client.from('items').select('id').eq('kind', 'kit')).data.length, 'eve (outsider) sees no team kits');
  }

  // 7d. Report a problem: alice sends a report from the studio; only she reads it; the administrator's inbox (CLI script)
  //     lists it and sets a status; alice sees the status in the dialog.
  {
    const title = `Publish stops at 92% ${run}`;
    await a.click('button[data-menu-button="help"]'); await a.click('text=Report a problem');
    await a.fill('.feedback input[maxlength="140"]', title);
    await a.fill('.feedback textarea', '1. Open Publish\n2. Click Publish to Pega\nIt stops; I expected a finished publish.');
    await a.click('.feedback button:has-text("Send report")');
    let row = null;
    for (let tries = 0; tries < 20 && !row; tries++) { row = (await admin.from('feedback').select('id, title, context, design, user_id').eq('title', title)).data?.[0] ?? null; if (!row) await a.waitForTimeout(500); }
    check(!!row && row.user_id === alice.id && !!row.context?.version && !row.design, `alice's report reached the database with its context (${row?.context?.browser ?? 'none'}), no design unless ticked`);
    check(!JSON.stringify(row?.context ?? {}).match(/https?:\/\//), 'the report carries no server addresses');
    check((await bob.client.from('feedback').select('id').eq('title', title)).data?.length === 0, 'bob cannot read alice\'s report');
    check(!!(await bob.client.rpc('feedback_inbox', { wanted: 'all' })).error, 'the inbox is not reachable through the API');
    const inbox = execFileSync('node', ['scripts/feedback-inbox.mjs', 'new', '--local'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    check(inbox.includes(title), 'the administrator\'s inbox (npm run feedback) lists it');
    execFileSync('node', ['scripts/feedback-inbox.mjs', 'set', row.id, 'fixed', 'Fixed in the next build.', '--local'], { stdio: 'ignore' });
    await a.click('button[data-menu-button="help"]'); await a.click('text=Report a problem');
    const seen = await a.waitForSelector(`.feedback-sent li:has-text("${title}") :text("Fixed")`, { timeout: 15000 }).then(() => true).catch(() => false);
    await shot(a, 'feedback');
    check(seen, 'alice sees her report as Fixed with the note');
    await a.keyboard.press('Escape');
  }

  // 8. Unique names: a second design with the same name in the space is refused by the database.
  const clash = await bob.client.from('items').insert({ team_id: team, kind: 'design', name: renamed.toUpperCase(), data: {} }).select();
  check(!!clash.error, `a duplicate name is refused (${clash.error?.message ?? 'accepted!'})`);

  // 8b. Download a design and import it again: it arrives as a NEW design in the space; the open one is untouched.
  {
    const openName = await a.evaluate(() => document.querySelector('.design-name, [aria-label="Rename design"]')?.textContent?.trim() ?? '');
    const spaceId = await a.evaluate(() => JSON.parse(localStorage.getItem('constellation-studio.active-space') ?? '{}').space);
    const before = (await itemsOf(alice, spaceId)).filter(item => item.kind === 'design');
    // The real download (Save editable design), then the real upload (Import design).
    if (!(await a.locator('button[aria-label="Save editable design"]').isVisible().catch(() => false))) await designsPanel(a);
    const [download] = await Promise.all([a.waitForEvent('download', { timeout: 10000 }), a.click('button[aria-label="Save editable design"]')]);
    const exported = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'));
    check(exported?.root?.children?.length > 0, `Save editable design downloads the open design (${download.suggestedFilename()}, "${exported?.name}")`);
    exported.name = `Imported ${run}`;
    await a.setInputFiles('input[aria-label^="Import design file"]', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
    const imported = await a.waitForSelector(`text=Imported "Imported ${run}" as a new design`, { timeout: 10000 }).then(() => true).catch(() => false);
    check(imported, 'Import design says it was imported as a new design', imported ? '' : await notices(a));
    let after = [];
    for (let tries = 0; tries < 40; tries++) { after = await itemsOf(alice, spaceId); if (after.some(item => item.name === `Imported ${run}`)) break; await new Promise(resolve => setTimeout(resolve, 500)); }
    const designs = after.filter(item => item.kind === 'design');
    check(designs.length === before.length + 1 && designs.some(item => item.name === `Imported ${run}`), `an imported design is added to the space as a new design (${before.length} → ${designs.length})`);
    check(before.every(item => designs.some(next => next.id === item.id && next.name === item.name)), `importing left the existing designs untouched${openName ? ` (incl. "${openName}")` : ''}`);
  }

  // 8b. The layout everyone gets first: the everyday online actions, for an owner and a viewer.
  {
    const n = await open(browser, alice, 'default');
    check(await n.evaluate(() => localStorage.getItem('constellation-studio.editor-layout')) === null && await n.locator('.side-tabs').count() > 0 && !(await n.locator('.nav-rail').count()), 'new layout: the default when nothing was chosen');
    const work = async page => { if (!(await page.locator('.my-work').count())) await page.click('button.brand-mark'); await page.waitForSelector('.my-work .space-bar'); };
    await work(n);
    if (await n.locator('.my-work .space-bar select').inputValue() !== team) await Promise.all([n.waitForNavigation({ waitUntil: 'load' }), n.selectOption('.my-work .space-bar select', team)]);
    await work(n);
    check(await n.locator('.my-work .space-bar select').inputValue() === team, 'new layout: My work switches to the team space');
    const had = (await itemsOf(alice, team)).map(item => item.id);
    await n.locator('.work-head').getByRole('button', { name: 'New', exact: true }).click(); await n.click('.work-new .home-template >> nth=2');
    await n.waitForSelector('.my-work', { state: 'detached' });
    const made = (await waitItems(alice, team, had.length + 1)).find(item => !had.includes(item.id)); await synced(n);
    check(!!made, `new layout: a design from a template reached the team (${made?.name})`);
    await n.getByRole('tab', { name: 'History', exact: true }).click(); await n.fill('#right-body-history input', 'New layout point'); await n.click('#right-body-history button:has-text("Save version")');
    check(await n.waitForSelector('#right-body-history .version-list li.named:has-text("New layout point")').then(() => true, () => false), 'new layout: History saves a version beside the canvas');
    await n.click('#right-body-history li.named:has-text("New layout point") button:has-text("Restore")');
    check(await n.waitForSelector('text=Restored "New layout point"').then(() => true, () => false), 'new layout: and restores it');
    await n.click('button.top-publish');
    check((await n.locator('.publish-menu [role=menuitem] b').allTextContents()).join() === 'To Pega,As an app or code,As a link,Run in Pega', 'new layout: Publish offers its four ways'); await n.keyboard.press('Escape');
    await synced(n); await work(n);
    await n.click(`.my-work button[aria-label="Delete ${made.name}"] >> nth=0`); await n.click('.my-work .work-actions button.danger');
    let gone = false; for (let tries = 0; tries < 40 && !gone; tries++) { gone = !(await itemsOf(alice, team)).some(item => item.id === made.id); if (!gone) await n.waitForTimeout(500); }
    check(gone, 'new layout: My work deletes a design for the team');
    await n.click('.my-work .trash-panel summary'); await n.click(`.my-work button[aria-label="Restore ${made.name}"] >> nth=0`);
    let back = false; for (let tries = 0; tries < 40 && !back; tries++) { back = (await itemsOf(alice, team)).some(item => item.id === made.id); if (!back) await n.waitForTimeout(500); }
    check(back, 'new layout: and brings it back from the bin');
    await n.context().close();
    const r = await open(browser, viv, 'default'); await work(r);
    if (await r.locator('.my-work .space-bar select').inputValue() !== team) { await Promise.all([r.waitForNavigation({ waitUntil: 'load' }), r.selectOption('.my-work .space-bar select', team)]); await work(r); }
    check(await r.locator('.my-work .work-open').count() > 0 && !(await r.locator('.my-work button[aria-label^="Delete "], .my-work button[aria-label^="Duplicate "]').count()), 'new layout: a viewer sees the designs without Delete or Duplicate');
    await r.context().close();
  }

  // 9. Sign-out forgets the space copies in this browser.
  await a.click('button.avatar');
  await a.getByRole('menuitem', { name: 'Sign out' }).click();
  let left = ['(not checked)'];
  for (let tries = 0; tries < 30; tries++) {
    await a.waitForTimeout(500);
    try { left = await a.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('constellation-studio.space.'))); if (!left.length) break; }
    catch { /* the page is reloading */ }
  }
  check(left.length === 0, `sign-out removed the space copies (${left.length ? left.join(', ') : 'none left'})`);

  // 9b. Without a Pega server nothing draws with Pega's components, and nothing is even asked of the runner's address.
  {
    const gil = await person('gil');
    const g = await open(browser, gil, 'new');
    const asked = [];
    g.on('request', request => { if (/^http:\/\/localhost:(5177|5178|3502|3503)\//.test(request.url())) asked.push(request.url()); });
    await g.evaluate(() => localStorage.setItem('constellation-studio.preview-engine', 'constellation'));
    await g.evaluate(() => sessionStorage.setItem('constellation-studio.home-shown', '1'));
    await g.reload({ waitUntil: 'load' });
    await g.waitForSelector('button.avatar');
    const preview = g.locator('.canvas-toolbar button', { hasText: 'Preview' });
    await g.keyboard.press('Escape');
    await preview.click();
    check(await g.waitForSelector('.constellation-note:has-text("Connect to Pega first")').then(() => true).catch(() => false), 'without a Pega server, the preview with Pega\'s components asks to connect first');
    await g.keyboard.press('ControlOrMeta+Shift+KeyP');
    await g.getByRole('button', { name: /^Checks/ }).first().click();
    await g.locator('.evidence button.secondary').first().click();
    check(await g.waitForSelector('.evidence [role=alert]:has-text("licensed for use with Pega software only")').then(() => true).catch(() => false), 'without a Pega server, Test this screen asks to connect first');
    check(asked.length === 0, 'nothing was loaded from the runner', asked.slice(0, 3).join(', '));
    const ticket = await gil.client.rpc('issue_runner_ticket');
    check(!!ticket.error, 'without a Pega server, Run in Pega is refused by the server', ticket.error?.message);
    await g.context().close();
  }

  // 10. Delete account = soft delete: eve disables her account in the studio; she is signed out, cannot sign in, and
  //     nothing of hers is deleted.
  {
    const e = await open(browser, eve);
    const evesBefore = (await admin.from('items').select('id').eq('created_by', eve.id)).data?.length ?? 0;
    await e.click('button.avatar'); await e.getByRole('menuitem', { name: 'Account and teams' }).click();
    await e.click('text=Disable my account…');
    await e.click('button:has-text("Disable my account")');
    const gate = await e.waitForSelector('.gate .account-signin', { timeout: 20000 }).then(() => true).catch(() => false);
    check(gate, 'after Disable my account the studio shows only sign-in');
    const profile = (await admin.from('profiles').select('disabled_at').eq('id', eve.id).single()).data;
    check(!!profile?.disabled_at, 'eve\'s account is flagged disabled');
    const again = await createClient(api, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false } }).auth.signInWithPassword({ email: eve.email, password: `pw-${run}-eve-Aa1!` });
    check(!!again.error, 'eve cannot sign in again', again.error?.message);
    const evesAfter = (await admin.from('items').select('id').eq('created_by', eve.id)).data?.length ?? 0;
    check(evesAfter === evesBefore, `nothing of eve's was deleted (${evesBefore} → ${evesAfter} items)`);
    await e.context().close();
  }
  if (left.length) console.log('  account dialog:', (await a.locator('.account').textContent().catch(() => '(closed)'))?.slice(0, 300));
  if (left.length) console.log('  account says:', await a.locator('.account').textContent().catch(() => '(closed)'));
} catch (error) {
  // Where it stopped: E2E_SHOTS also gets a picture of every open page.
  if (process.env.E2E_SHOTS) for (const [index, page] of browser.contexts().flatMap(context => context.pages()).entries()) await page.screenshot({ path: `${process.env.E2E_SHOTS}/stopped-${index}.png` }).catch(() => {});
  for (const page of browser.contexts().flatMap(context => context.pages())) console.log('  problems noted:', await page.evaluate(() => Object.keys(localStorage).filter(key => /activity/.test(key)).map(key => (localStorage.getItem(key) ?? '').match(/\{[^{}]*(?:problem|error|failed)[^{}]*\}/g)?.slice(-3).join(' ') ?? '').join(' ').slice(0, 500)).catch(() => ''));
  for (const page of browser.contexts().flatMap(context => context.pages()).slice(-3)) console.log('  page:', (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
  console.log(`✗ stopped: ${String(error.message).split('\n')[0]} ${/e2e-cloud\.mjs:\d+/g[Symbol.match](error.stack ?? '')?.join(' < ') ?? ''}`);
  failures++;
} finally {
  await closeBrowser(browser);
}
check(cspViolations === 0, `no Content Security Policy violations (${cspViolations})`);
console.log(failures ? `${failures} check(s) failed` : 'All cloud checks passed');
process.exit(failures ? 1 : 0);
