// Browser check of the publish dialogs (Publish to Pega, Export as DX component) with "Also publish as…", against the
// local studio with every Pega call mocked: nothing leaves the machine and nothing is published. Screenshots at desktop
// and narrow width go to the folder given as the second argument; a mocked partial failure (the second component of a
// run fails) checks the result lines and that records exist only for the published keys.
// Usage: start the studio (`npm run dev`), then
//   node --experimental-strip-types scripts/check-publish-dialogs.ts [http://127.0.0.1:5173] [out-folder]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';
import type { Page, Route } from 'playwright-core';
import { createDesign, createNode } from '../src/studio.ts';
import type { Design, StudioNode } from '../src/studio.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';
const outDir = process.argv[3] ?? '.publish-dialogs';
mkdirSync(outDir, { recursive: true });
const studioHost = new URL(studio).host;
const node = (kind: StudioNode['kind'], props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children } as StudioNode);
const failures: string[] = [];
const expect = (ok: unknown, what: string) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) failures.push(what); };

function design(name: string, root: StudioNode, usedFor?: Design['usedFor']): Design {
  const made = createDesign('blank');
  return { ...made, name, root, ...(usedFor ? { usedFor } : {}) } as Design;
}
const withFields = design('Recipe details', node('column', { id: 'root-fields', name: 'Page', padding: 32, gap: 20 }, [
  node('heading', { text: 'Recipe details' }),
  node('card', { id: 'recipe-card', name: 'Recipe', gap: 16 }, [
    node('input', { id: 'f-title', name: 'Recipe title', text: 'Recipe title', property: 'RecipeTitle' }),
    node('input', { id: 'f-servings', name: 'Servings', text: 'Servings', property: 'Servings', options: { type: 'number' } }),
    node('select', { id: 'f-cuisine', name: 'Cuisine', text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai\nIndian' }),
  ]),
]));
const noFields = design('Recipe summary', node('column', { id: 'root-plain', name: 'Page', padding: 32, gap: 20 }, [
  node('card', { id: 'plain-card', name: 'Summary', gap: 12 }, [
    node('heading', { text: 'Recipe summary' }),
    node('text', { text: 'Reviewed by an author before it joins the collection.' }),
  ]),
]));
const appPage = design('My work home', node('column', { id: 'root-page', name: 'Page', padding: 32, gap: 20 }, [
  node('heading', { text: 'My work' }),
  node('text', { text: 'Your open recipes.' }),
]), 'page');
const designs = { fields: withFields, plain: noFields, page: appPage };

// Every Pega call is answered here: case types for Connect, the ruleset search, and the publisher (mocked).
const published: string[] = [];
let failKey = '';
async function mock(route: Route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.host !== studioHost) return route.abort();
  if (url.pathname.startsWith('/publish-template')) {
    const body = JSON.parse(request.postData() ?? '{}') as { componentKey: string };
    console.log(`  mocked publish of ${body.componentKey}${failKey && body.componentKey === failKey ? ' (fails)' : ''}`);
    if (failKey && body.componentKey === failKey) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Mocked failure: the publisher could not build this component.' }) });
    published.push(body.componentKey);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 200, response: '{"status":"success"}', log: 'mocked' }) });
  }
  // The Pega proxy (/pega/…), not the studio's own /pega-runner/… modules.
  if (url.pathname.startsWith('/pega/')) {
    if (url.pathname.includes('D_pxAIAssistantRuleSearch')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ pzInsKey: 'RULE-RULESET-VERSION CUSTOMCONSTELLATION 01-01-01' }] }) });
    if (url.pathname.endsWith('/casetypes')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ caseTypes: [{ ID: 'Demo-App-Work-Recipe', name: 'Recipe' }] }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  }
  if (url.pathname.startsWith('/backup') || url.pathname.startsWith('/ai/') || url.pathname.startsWith('/pega-authoring')) return route.fulfill({ status: 404, body: '' });
  return route.continue();
}

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
await context.route('**/*', mock);
const page = await context.newPage();
page.setDefaultTimeout(8000);
await page.goto(studio);
await page.evaluate(all => {
  localStorage.clear();
  const entries = Object.entries(all);
  for (const [id, raw] of entries) localStorage.setItem('constellation-studio.design.' + id, raw);
  localStorage.setItem('constellation-studio.designs.v1', JSON.stringify(entries.map(([id], index) => ({ id, name: JSON.parse(all[id]).name, updatedAt: Date.now() - index * 1000, components: 4 }))));
  localStorage.setItem('constellation-studio.current', 'fields');
  localStorage.setItem('constellation-studio.chrome', 'light');
  localStorage.setItem('constellation-studio.pega', JSON.stringify({ server: 'https://pega.example.com', appPath: '/prweb', useProxy: true, grant: 'token', pegaVersion: '26.1' }));
  localStorage.setItem('constellation-studio.publish', JSON.stringify({ rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01', devBuild: false }));
}, Object.fromEntries(Object.entries(designs).map(([id, made]) => [id, JSON.stringify(made)])));
await page.reload();
await toDesign();
await page.waitForSelector('[data-node-id="f-title"]', { timeout: 30000 });
await page.addStyleTag({ content: '.toast { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
const settle = (ms = 400) => page.waitForTimeout(ms);
/** The studio opens on My work: go to the design, as a person does. */
async function toDesign() {
  await page.locator('.top-places button', { hasText: 'Design' }).first().click({ timeout: 30000 });
}
const dialog = () => page.locator('[role="dialog"]').last();

// Connect with a pasted (fake) token: the case type list comes from the mock. The session lives in memory, so this
// runs again after every reload.
async function connect() {
  await page.locator('.topbar').getByRole('button', { name: /^Connect/ }).first().click();
  await settle();
  await page.getByRole('textbox', { name: 'Access token' }).fill('mocked-token');
  await page.getByRole('button', { name: 'Connect', exact: true }).last().click();
  await page.getByText(/Connected to .* 1 case type/).waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  await settle();
}

/** No element in the open dialog sticks out sideways, and the page itself does not scroll sideways. */
async function noOverflow(what: string) {
  const problems = await page.evaluate(() => {
    const box = document.querySelector('[role="dialog"]:last-of-type') ?? document.body;
    const edge = box.getBoundingClientRect();
    const out = [...box.querySelectorAll('label, input, select, p, li, code, legend, button, .tag')].filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && (rect.right > edge.right + 1 || rect.left < edge.left - 1);
    }).map(element => `${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 40)}"`);
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('page scrolls sideways');
    return out;
  });
  expect(!problems.length, `${what}: nothing overflows${problems.length ? ` (${problems.slice(0, 4).join('; ')})` : ''}`);
}
async function shoot(name: string) {
  await settle();
  for (const [width, height, suffix] of [[1440, 900, 'desktop'], [390, 844, 'narrow']] as const) {
    await page.setViewportSize({ width, height });
    await settle(300);
    await noOverflow(`${name} (${suffix})`);
    await page.screenshot({ path: `${outDir}/${name}-${suffix}.png`, fullPage: false });
    // The parts this check is about, scrolled into view: the tick boxes, the confirm list, the result and the buttons.
    for (const [part, selector] of [['also', '.also-publish'], ['confirm', '.run-confirm'], ['result', '.publish-result'], ['footer', '.modal-footer']] as const) {
      const element = dialog().locator(selector).last();
      if (!(await element.count())) continue;
      await element.scrollIntoViewIfNeeded();
      await settle(150);
      await page.screenshot({ path: `${outDir}/${name}-${suffix}-${part}.png` });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(300);
}
async function openDesign(id: keyof typeof designs) {
  await page.evaluate(id => localStorage.setItem('constellation-studio.current', id), id);
  await page.reload();
  await toDesign();
  await page.waitForSelector('.canvas-document', { timeout: 30000 });
  await page.addStyleTag({ content: '.toast { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }' });
  await settle(600);
  await connect();
}
// The sheet has four steps: 1 Checks, 2 What goes in, 3 Review and publish, 4 Set up. Opens it on step 2.
const next = async () => { await dialog().locator('.sheet-nav .button.primary').click(); await settle(200); };
const openPublish = async (blocked = false) => {
  await page.locator('.top-publish').first().click();
  const item = page.locator('.publish-menu [role=menuitem]').first();
  if (await item.isVisible().catch(() => false)) await item.click();
  await dialog().locator('.sheet-steps').waitFor();
  const override = dialog().locator('.gate-override input');
  if (await override.count() && !(await override.first().isChecked())) await override.first().check();
  if (blocked) return; // an App page stops on step 1
  await next();
  await dialog().getByText(/^Publishes as/).first().waitFor();
};
async function openDx(nodeId: string) {
  await page.locator(`[data-node-id="${nodeId}"]`).first().click({ position: { x: 6, y: 6 } });
  await page.locator('.inspector-export').first().click();
  await dialog().getByText('Publishes as:').first().waitFor();
}
const close = async () => { await page.keyboard.press('Escape'); await settle(); };
const tick = async (label: RegExp) => { const fold = dialog().locator('details:not([open]):has(.also-publish) > summary'); if (await fold.count()) await fold.click(); const box = dialog().locator('.also-publish-target').filter({ hasText: label }).locator('input[type=checkbox]').first(); if (!(await box.isChecked())) await box.check(); };
const offeredTargets = async () => (await dialog().locator('.also-publish-target > label').allTextContents()).map(text => text.trim());

// 1. Design with fields: Publish to Pega offers the editable widget (experimental) and the read-only display.
await openDesign('fields');
await openPublish();
let offered = await offeredTargets();
expect(offered.some(text => /Editable widget/.test(text)) && offered.some(text => /Read-only display/.test(text)), `fields → Publish to Pega offers ${offered.join(' | ')}`);
await tick(/Read-only display/);
await tick(/Editable widget/);
// The editable widget lost its experimental tag once it was checked live on 26.1 (2026-11-18).
expect(await dialog().locator('.tag.experimental').count() === 0, 'the editable widget is no longer tagged experimental');
const keys = await dialog().locator('.also-publish-body code').allTextContents();
console.log('  extra keys:', keys.join(', '));
await shoot('1-fields-publish');

// The confirm list: pretend the editable widget's key was published from another design, then reopen.
const widgetKey = keys.find(key => /^Studio_Widgets_/.test(key)) ?? keys[0];
await close();
await page.evaluate(key => {
  const records = JSON.parse(localStorage.getItem('constellation-studio.published') ?? '{}');
  records[key] = { designId: 'plain', kind: 'widget', designName: 'Recipe summary', whole: true, selection: [], options: { organization: 'Studio', library: 'Widgets', name: 'X', label: 'X' }, ruleset: 'CustomConstellation', rulesetVersion: '01-01-01', bindings: [], at: Date.now() - 86400000 };
  localStorage.setItem('constellation-studio.published', JSON.stringify(records));
}, widgetKey);
await openDesign('fields');
await openPublish();
expect(await dialog().locator('.also-publish-target input[type=checkbox]:checked').count() === 2, 'the ticked targets are remembered for this design');
const confirmText = await dialog().locator('.run-confirm').innerText().catch(() => '');
expect(/Before replacing/.test(confirmText) && confirmText.includes(widgetKey), 'the confirm list names the widget key published from another design');
await shoot('2-fields-confirm');

// Mocked partial failure: the second component of the run fails, the third is not tried.
await page.evaluate(key => {
  const records = JSON.parse(localStorage.getItem('constellation-studio.published') ?? '{}');
  delete records[key];
  localStorage.setItem('constellation-studio.published', JSON.stringify(records));
}, widgetKey);
await close();
await openDesign('fields');
await openPublish();
const runKeys = [(await dialog().locator('.pt-name code').first().textContent()) ?? '', ...await dialog().locator('.also-publish-body code').allTextContents()];
console.log('  run keys:', runKeys.join(', '));
// The run goes main form first, then the extras in the order the tick boxes show them: the first extra fails, so the
// second is not tried.
const [mainKey, failingKey, notTriedKey] = runKeys;
failKey = failingKey;
published.length = 0;
const confirmBox = dialog().locator('.run-confirm input[type=checkbox]');
if (await confirmBox.count()) await confirmBox.check();
await next();
await dialog().getByRole('button', { name: 'Publish to Pega', exact: true }).click();
await dialog().locator('.publish-result').first().waitFor({ timeout: 30000 });
await settle(800);
const okText = await dialog().locator('.publish-result[role="status"]').innerText().catch(() => '');
const failText = await dialog().locator('.publish-result[role="alert"]').innerText().catch(() => '');
console.log('  published (mock):', published.join(', '));
expect(published.length === 1 && published[0] === mainKey, 'only the first component reached the (mocked) publisher');
expect(okText.includes(mainKey), 'result: the main form is listed as published');
expect(failText.includes(`Failed ${failingKey}`) && /Mocked failure/.test(failText), 'result: the failing extra is named with the publisher message');
expect(failText.includes('Not tried:') && failText.includes(notTriedKey), 'result: the remaining extra is listed as not tried');
const recorded = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('constellation-studio.published') ?? '{}')));
expect(recorded.includes(mainKey) && !recorded.includes(failingKey) && !recorded.includes(notTriedKey), `records exist only for published keys (${recorded.join(', ')})`);
await shoot('3-fields-partial-failure');
// After a partial failure publishing again is the main action; Continue stays beside it.
expect(/Publish to Pega/.test(await dialog().locator('.sheet-nav .button.primary').innerText()), 'step 3 after a failure: publishing again is the main button');
await dialog().locator('.sheet-nav .button', { hasText: 'Continue' }).click(); await settle(200);
expect(/Only part of this was published/.test(await dialog().innerText()) && await dialog().locator('.pega-setup').count() === 1, 'step 4: says only part was published, then Set up');
expect(await dialog().locator('.sheet-nav .button.primary').count() === 1, 'step 4 has one main button');
await shoot('3-set-up');
failKey = '';
await close();

// 2. Export as DX component for one field: Field main, offers Form template + Read-only display.
await openDx('f-servings');
offered = await offeredTargets();
expect(offered.some(text => /Form template/.test(text)) && offered.some(text => /Read-only display/.test(text)), `single field → DX offers ${offered.join(' | ')}`);
await tick(/Form template/);
await tick(/Read-only display/);
await shoot('4-single-field-dx');
await close();

// 3. DX export of the card with fields (form main): editable widget + read-only display.
await openDx('recipe-card');
offered = await offeredTargets();
expect(offered.some(text => /Editable widget/.test(text)), `card with fields → DX offers ${offered.join(' | ')}`);
await close();

// 4. Design without fields: Publish to Pega offers Widget; DX export (widget) offers the static step screen.
await openDesign('plain');
await openPublish();
offered = await offeredTargets();
expect(offered.length === 1 && /Widget/.test(offered[0]), `no fields → Publish to Pega offers ${offered.join(' | ')}`);
await tick(/Widget/);
await shoot('5-no-fields-publish');
await close();
await openDx('plain-card');
offered = await offeredTargets();
expect(offered.some(text => /Static step screen/.test(text)), `no fields → DX offers ${offered.join(' | ')}`);
await tick(/Static step screen/);
await shoot('6-no-fields-dx');
await close();

// 5. App page: blocked, nothing to tick, no confirm token.
await openDesign('page');
await openPublish(true);
expect(await dialog().locator('.also-publish').count() === 0, 'App page: no Also publish as…');
expect(await dialog().getByText(/Replace this component anyway|Publish anyway/).count() === 0, 'App page: no confirm tick');
expect(await dialog().locator('.sheet-nav .button.primary').isDisabled(), 'App page: Continue is disabled');
expect(await dialog().getByText(/App pages are drawn by the exported app/).first().isVisible(), 'App page: says why');
await shoot('7-app-page-publish');
await close();

await closeBrowser(browser);
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll publish dialog checks passed');
process.exit(failures.length ? 1 : 0);
