// Screenshots of the studio itself for the docs (docs/designing.md, docs/tutorial.md): the tutorial's "Capture a new
// recipe" screen in a fresh headless Chrome profile against the local dev studio, light mode, 1440 × 900.
// Shots that need a live Pega server (recording, data views, Live data, property suggestions) are not taken here; more
// scenes without Pega are in scripts/docs-studio-more.ts, the shared sample designs in scripts/docs-studio-kit.ts.
// Usage: start the studio (`npm run dev`), then `node --experimental-strip-types scripts/docs-studio.ts [http://127.0.0.1:5173]`.
import { chromium } from 'playwright-core';
import { openStudio, out, publish, recipeDesign, right, section, side, snap } from './docs-studio-kit.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';

// Named versions for Version history (newest first), as Commit version stores them.
const design = recipeDesign();
const versions = [['Time and servings card', 2], ['Cosmos kit applied', 26], ['First draft from the recorded screen', 50]] as const;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await openStudio(browser, studio, {
  designs: [{ id: 'docs-recipe', design, components: 19 }],
  storage: {
    // A saved connection so the Projects home shows a project (sample values; nothing is sent).
    'constellation-studio.connections': JSON.stringify([{ key: 'https://pega.example.com|recipe-app', name: 'Recipe App', host: 'pega.example.com', savedAt: Date.now() - 36e5, config: { server: 'https://pega.example.com', appAlias: 'recipe-app', pegaVersion: '26.1', appPath: '/prweb' } }]),
    'constellation-studio.design-projects': JSON.stringify({ 'docs-recipe': 'https://pega.example.com|recipe-app', 'docs-2': 'https://pega.example.com|recipe-app' }),
    'constellation-studio.versions.docs-recipe': JSON.stringify(versions.map(([message, hours], index) => ({ id: `docs-version-${index}`, message, at: Date.now() - hours * 36e5, design }))) },
  listed: [
    { id: 'docs-2', name: 'Upload recipe photos', updatedAt: Date.now() - 36e5, components: 6 },
    { id: 'docs-3', name: 'Get approval', updatedAt: Date.now() - 864e5, components: 9 },
  ],
  ready: 'recipe-title',
});
const settle = (ms = 400) => page.waitForTimeout(ms);
const shot = (name: string) => snap(page, out(name));
const tab = (list: string, name: string) => page.getByRole('tablist', { name: list }).getByRole('tab', { name, exact: true }).click();
async function select(id: string) { await page.locator(`[data-node-id="${id}"]`).click({ position: { x: 8, y: 6 } }); }

// 01: the studio with the recipe title selected (name, size, .Property, its check row, Pega data).
await select('recipe-title');
await shot('01-studio');
// f16: the field's Data section (Pega property and Pega's own options), then back to Basics.
await section(page, 'Data');
await snap(page, out('f16-pega-property'), page.locator('.inspector-panel'), 86);
await section(page, 'Basics');

// projects-home and f01: My work (the logo), then New with the templates.
await page.locator('button.brand-mark').click();
await settle(600);
await page.mouse.move(720, 880);
await shot('projects-home');
await page.locator('.work-head').getByRole('button', { name: 'New', exact: true }).click();
await settle();
await shot('f01-designs');
await page.keyboard.press('Escape');
if (await page.locator('.my-work').count()) await page.keyboard.press('Escape');
await page.waitForSelector('.my-work', { state: 'detached' });
await settle();

// f03: Themes → Kit with the screen's kit open in the list; f05: Themes → Style with groups open.
await side(page, 'Look');
await tab('Look', 'Kit');
await page.getByRole('button', { name: /Pega Cosmos/ }).click();
await shot('f03-themes');
await tab('Look', 'Style');
for (const name of [/^Shape/, /^Surfaces/]) { const head = page.getByRole('button', { name }); if (await head.getAttribute('aria-expanded') !== 'true') await head.click(); }
await shot('f05-style-gradient');
await tab('Look', 'Kit');

// f11: version history; f12: AI assist; f13: Export (React SDK).
await side(page, 'Add');
const dialog = async (open: () => Promise<unknown>, name: string) => { await open(); await settle(600); await shot(name); await page.keyboard.press('Escape'); await settle(); };
await right(page, 'History');
await shot('f11-history');
await right(page, 'AI');
await shot('f12-ai');
await right(page, 'Settings');
await dialog(() => publish(page, 'As an app or code'), 'f13-export-sdk');

// f17: DX component export of the selected card.
await select('basics');
await page.locator('.inspector-panel button.inspector-export').click();
await settle(600);
await shot('f17-dx-component');
await page.keyboard.press('Escape');

// 02: Connect to Pega (example values, nothing is sent).
await page.getByRole('button', { name: /Connect to Pega/ }).click();
await settle(600);
await page.getByLabel('Pega server URL', { exact: true }).fill('https://pega.example.com');
await page.getByText(/^More options/).last().click();
await page.getByLabel('Application path', { exact: true }).fill('/prweb');
await page.locator('label.field-label', { hasText: 'Pega Infinity version' }).locator('select').selectOption('26.1.1');
await page.getByRole('button', { name: 'Client credentials', exact: true }).click();
await page.locator('.modal').evaluate(modal => modal.scrollTo(0, 0));
await page.mouse.move(720, 880);
await shot('02-connect');

await browser.close();
