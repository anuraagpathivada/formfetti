// Docs pictures of the studio connected to Pega: recording a case type, its Redesign, App pages and Publish steps, and
// the API workbench. The Pega server is a sample answered inside the headless page (scripts/docs-sample-pega.ts): nothing
// is sent anywhere and no case is created. Pictures of Pega's own portal, the runner and exported apps are taken by hand.
// Usage: start the studio, then `node --experimental-strip-types scripts/docs-pega.ts [http://127.0.0.1:5173] [scene …]`.
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { dock, node, openStudio, out, recipeDesign, section, snap } from './docs-studio-kit.ts';
import { connectSample, samplePega } from './docs-sample-pega.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';
const only = new Set(process.argv.slice(3));
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).first();
const field = (page: Page, label: string) => page.locator('.flow-work label.field-label, .flow-work .field-label', { hasText: label }).locator('input, select, textarea').first();

async function connected(browser: Browser, design = recipeDesign(), ready = 'recipe-title', height = 900) {
  const page = await openStudio(browser, studio, { designs: [{ id: 'docs-recipe', design, components: 19 }], ready, viewport: { width: 1440, height } });
  await samplePega(page, { debug: !!process.env.DOCS_DEBUG });
  await connectSample(page);
  return page;
}
const step = (page: Page, name: string) => page.locator('.journey-step b', { hasText: name }).first().click();
const submit = async (page: Page) => { await page.locator('.flow-work .dx-actions .button.primary').click(); await page.waitForTimeout(900); };

const scenes: Record<string, (browser: Browser) => Promise<void>> = {
  // tutorial.md, case-flows.md, tutorial-app.md: record a case type, then its other steps.
  async record(browser) {
    const page = await connected(browser);
    await page.locator('.modal').first().waitFor();
    await snap(page, out('demo-connect-status'), page.locator('.modal').first());
    await page.keyboard.press('Escape');
    await page.locator('.top-places button').first().click();
    await button(page, 'Start').click();
    await button(page, 'Start recording').click();
    await page.locator('.flow-work').waitFor();
    await field(page, 'Recipe title').fill('Lemon ricotta pasta');
    await field(page, 'Cuisine').selectOption('Italian');
    await field(page, 'Summary').fill('A weeknight pasta with lemon, ricotta and basil');
    await snap(page, out('03-record'));
    await submit(page);
    await submit(page);
    await page.locator('.flow-work', { hasText: 'Get Approval' }).waitFor();
    await page.locator('.flow-work').scrollIntoViewIfNeeded();
    await field(page, 'Validation result').selectOption('Complete');
    await snap(page, out('04-record-approval'));
    await snap(page, out('s-parallel-steps'), page.locator('.flow-work').first());
    await submit(page);
    await submit(page);
    await page.locator('.flow-log').scrollIntoViewIfNeeded();
    await snap(page, out('05-record-log'));
    await step(page, 'Redesign');
    await page.locator('.flow-step, .fs-step, .stage-step, [class*="step-card"]').first().waitFor().catch(() => {});
    await button(page, /^Redesign$/).click();
    await page.waitForTimeout(800);
    await page.locator('.case-strip').waitFor().catch(() => {});
    await button(page, /Back to case type/).click();
    await step(page, 'Redesign');
    await snap(page, out('06-steps-redesign'));
    await step(page, 'App pages');
    await snap(page, out('app-01-app-pages'));
    await step(page, 'Publish to Pega');
    await snap(page, out('11-flow-publish'));
    await step(page, 'Export app');
    await snap(page, out('export-app-step'));
    await button(page, /Preview flow/).click();
    await page.waitForTimeout(1200);
    await snap(page, out('preview-flow'));
  },
  // dx-api.md, tutorial.md, tutorial-demo.md: the API workbench.
  async workbench(browser) {
    const page = await connected(browser, recipeDesign(), 'recipe-title', 1300);
    await page.keyboard.press('Escape');
    await dock(page, 'API');
    await button(page, 'List case types').click();
    await page.waitForTimeout(400);
    await button(page, 'Create case').click();
    await page.waitForTimeout(900);
    await snap(page, out('f18-workbench-cases'));
    await page.getByRole('tab', { name: 'Data views' }).click();
    await page.getByLabel(/^Data (page|view)/).first().fill('D_RecipeList');
    await button(page, 'Run query').click();
    await page.waitForTimeout(700);
    await snap(page, out('f19-data-views'));
    await snap(page, out('demo-data-views-insert'));
  },
  // tutorial.md: live rows on the canvas.
  async live(browser) {
    const design = recipeDesign();
    design.name = 'Recipe overview';
    design.root.children = [
      node('heading', { id: 'title', text: 'Recipe overview' }),
      node('datatable', { id: 'recipes', name: 'All recipes', text: 'All recipes', detail: 'Recipe, Cuisine, Meal, Rating\nSample recipe, Cuisine, Meal, 5', source: { dataPage: 'D_RecipeList', parameters: '', fields: ['RecipeName', 'CuisineType', 'MealType', 'RecipeRating'], labels: ['Recipe', 'Cuisine', 'Meal', 'Rating'], limit: 10, aggregate: 'count' } }),
    ];
    const page = await connected(browser, design, 'recipes');
    await page.keyboard.press('Escape');
    if (await page.locator('.live-toggle').getAttribute('aria-checked') !== 'true') await page.locator('.live-toggle').click();
    await page.waitForTimeout(1500);
    await page.locator('[data-node-id="recipes"]').click({ position: { x: 8, y: 6 } });
    await section(page, 'Data');
    await snap(page, out('f21-live-data'));
  },
};

const browser = await chromium.launch({ channel: 'chrome' });
let failed = '';
for (const [name, scene] of Object.entries(scenes)) {
  if (only.size && !only.has(name)) continue;
  try { await scene(browser); } catch (error) { failed = `${name}: ${String(error).slice(0, 500)}`; console.error('✗', failed); const page = browser.contexts().at(-1)?.pages()[0]; if (process.env.DOCS_DEBUG) await page?.screenshot({ path: out(`_failed-${name}`) }).catch(() => {}); }
  for (const context of browser.contexts()) await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
