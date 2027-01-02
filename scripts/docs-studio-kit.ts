// Shared by the docs screenshot scripts (scripts/docs-studio.ts, scripts/docs-studio-more.ts): the sample designs they
// show and a fresh studio page (headless Chrome, light mode, 1440 × 900, local mode, not connected to Pega) loaded with
// them. Sample content only: no real names, servers or client IDs.
import { writeFileSync } from 'node:fs';
import type { Browser, Locator, Page } from 'playwright-core';
import { createDesign, createNode } from '../src/studio.ts';
import type { Design, StudioNode } from '../src/studio.ts';
import { applyKit, builtInKits } from '../src/design-kits.ts';
import { appPageStarter } from '../src/sections.ts';

export const node = (kind: StudioNode['kind'], props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children } as StudioNode);

/** The tutorial's screen: Priya's "Capture a new recipe" (docs/tutorial.md), on the Pega Cosmos kit, with one finding
 * on purpose (the title's placeholder repeats its label) so the inspector and the Checks panel show a check row. */
export function recipeDesign(): Design {
  let design = createDesign('blank');
  design.name = 'Capture a new recipe';
  design.root = node('column', { name: 'Page', padding: 40, gap: 24 }, [
    node('heading', { id: 'title', text: 'Capture a new recipe' }),
    node('text', { text: 'Record the dish, how long it takes and who it serves. You can add photos in the next step.' }),
    node('alert', { tone: 'neutral', text: 'Reviewed before it is added', detail: 'Recipes are reviewed by an author before they are added to the collection.' }),
    node('card', { id: 'basics', name: 'The basics', gap: 20 }, [
      node('heading', { text: 'The basics' }),
      node('row', { columns: 2, gap: 24 }, [
        node('input', { id: 'recipe-title', name: 'Recipe title', text: 'Recipe title', property: 'RecipeTitle', required: true, helper: 'As it should appear in the collection' }),
        node('select', { name: 'Cuisine', text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai\nIndian\nMexican' }),
      ]),
      node('textarea', { name: 'Summary', text: 'Summary', property: 'Summary', detail: '' }),
      node('row', { columns: 2, gap: 24 }, [
        node('select', { name: 'Dietary category', text: 'Dietary category', property: 'DietaryCategory', detail: 'Vegetarian\nVegan\nGluten free\nNone' }),
        node('date', { name: 'Captured on', text: 'Captured on', property: 'CapturedOn' }),
      ]),
      node('togglegroup', { id: 'difficulty', name: 'Difficulty', text: 'Difficulty', property: 'Difficulty', detail: 'Easy\nMedium\nHard' }),
    ]),
    node('card', { id: 'times', name: 'Time and servings', gap: 20 }, [
      node('heading', { text: 'Time and servings' }),
      node('row', { columns: 3, gap: 24 }, [
        node('input', { name: 'Preparation time', text: 'Preparation time (min)', property: 'PreparationTime', options: { type: 'number' } }),
        node('input', { name: 'Cooking time', text: 'Cooking time (min)', property: 'EstimatedCookingTime', options: { type: 'number' } }),
        node('input', { name: 'Servings', text: 'Servings', property: 'Servings', options: { type: 'number' } }),
      ]),
    ]),
  ]) as never;
  design = applyKit(design, builtInKits.find(kit => kit.id === 'kit-pega-cosmos')!);
  const title = design.root.children.find(item => item.id === 'basics')!.children[1].children[0];
  title.detail = 'Recipe title';
  return design;
}

/** A screen as Case flows → Record from Pega saves it: Pega's step title, one field per property, two columns. */
export function recordedDesign(): Design {
  const design = createDesign('blank');
  design.name = 'Enter Recipe Details';
  const field = (kind: StudioNode['kind'], text: string, property: string, extra: Partial<StudioNode> = {}) => node(kind, { name: text, text, property, detail: '', ...extra });
  const pairs: StudioNode[][] = [
    [field('input', 'Recipe title', 'RecipeTitle', { required: true }), field('input', 'Cuisine', 'CuisineType')],
    [field('input', 'Summary', 'RecipeSummary'), field('select', 'Dietary category', 'DietaryCategory', { detail: 'Vegetarian\nVegan\nGluten free\nNone' })],
    [field('date', 'Captured on', 'RecipeCaptureDate'), field('select', 'Difficulty', 'DifficultyLevel', { detail: 'Easy\nMedium\nHard' })],
    [field('input', 'Preparation (minutes)', 'EstimatedPreparationTime', { options: { type: 'number' } }), field('input', 'Cooking (minutes)', 'EstimatedCookingTime', { options: { type: 'number' } })],
    [field('input', 'Servings', 'Servings', { options: { type: 'number' } }), field('input', 'Method name', 'CookingDetails.CookingDetailName')],
    [field('select', 'Cooking method', 'CookingDetails.CookingMethod', { detail: 'Bake\nBoil\nFry\nGrill' }), field('input', 'Preparation time (min)', 'CookingDetails.PreparationTime', { options: { type: 'number' } })],
    [field('input', 'Cooking time (min)', 'CookingDetails.CookingTime', { options: { type: 'number' } }), field('input', 'Resting time (min)', 'CookingDetails.RestingTime', { options: { type: 'number' } })],
    [field('input', 'Temperature', 'CookingDetails.CookingTemperature', { options: { type: 'number' } }), field('select', 'Unit', 'CookingDetails.TemperatureUnit', { detail: 'Celsius\nFahrenheit' })],
  ];
  design.root = node('column', { name: 'Page', padding: 32, gap: 20 }, [
    node('heading', { text: 'Enter Recipe Details' }),
    node('text', { text: 'Recipe Capture (recording) · Enter Recipe Details', tone: 'neutral' }),
    ...pairs.map(pair => node('row', { columns: 2, gap: 24 }, pair)),
  ]) as never;
  return design;
}

/** What AI assist built for "a review screen with approve and reject buttons": the decision and its facts, pointing to
 * Pega's own Approve and Reject assignment actions instead of buttons of its own (docs/designing.md, AI assist). */
export function reviewDesign(): Design {
  const design = createDesign('blank');
  design.name = 'Recipe review';
  design.root = node('column', { name: 'Page', padding: 32, gap: 24 }, [
    node('heading', { text: 'Review the recipe' }),
    node('text', { text: 'Check what the author sent, then record your decision.', tone: 'neutral' }),
    node('card', { id: 'decision', name: 'Review decision', gap: 16 }, [
      node('heading', { text: 'Review decision' }),
      node('alert', { tone: 'amber', text: 'Decision needed', detail: 'Check the review facts below, then use Approve or Reject in the assignment actions.' }),
      node('details', { text: 'Review checks', detail: 'Ingredients list | Complete\nMethod steps | 8 steps, clear\nAllergens declared | Dairy, nuts\nPhoto quality | Pending\nDuplicate check | No match found\nNutrition info | Provided' }),
      node('textarea', { name: 'Reviewer comments', text: 'Reviewer comments', property: 'ReviewerComments', detail: '', helper: 'Explain your decision or the changes needed' }),
    ]),
    node('row', { columns: 2, gap: 24 }, [
      node('card', { name: 'Case history', gap: 12 }, [node('heading', { text: 'Case history' }), node('timeline', { detail: 'Recipe submitted | Sam Lee | 14 May\nAutomatic duplicate check passed | System | 14 May\nAssigned for review | System | 15 May' })]),
      node('card', { name: 'Conversation', gap: 12 }, [node('heading', { text: 'Conversation' }), node('pulse', { detail: 'Sam Lee | The photo is coming tomorrow. | 2h ago' })]),
    ]),
  ]) as never;
  return design;
}

export const FLOW_NAME = 'Recipe Capture';
const CASE_FIELDS = [
  { label: 'Recipe title', property: 'RecipeTitle' }, { label: 'Cuisine type', property: 'CuisineType' },
  { label: 'Dietary category', property: 'DietaryCategory' }, { label: 'Difficulty level', property: 'DifficultyLevel' },
  { label: 'Estimated cooking time', property: 'EstimatedCookingTime' }, { label: 'Servings', property: 'Servings' },
];
const STAGES = ['Create', 'Recipe Preparation', 'Review', 'Publication'];
const STEPS = ['Enter Recipe Details', 'Upload Recipe Photos', 'Get Approval'];
/** The app pages a case flow's exported app starts with (Case flows → App pages → Design), on the Teal theme the
 * tutorial uses (docs/tutorial-app.md); the App shell also carries the app's style. */
export function appPage(page: 'home' | 'casePage' | 'shell'): Design {
  const design = createDesign('blank');
  design.name = `${FLOW_NAME} – ${page === 'home' ? 'Home' : page === 'shell' ? 'App shell' : 'Case page'}`;
  design.root = { ...appPageStarter(page, FLOW_NAME, page === 'casePage' ? CASE_FIELDS : [], { stages: STAGES, steps: STEPS }), padding: 32 };
  design.theme = { ...design.theme, theme: 'teal', ...(page === 'shell' ? { style: { ...design.theme.style!, motion: 'expressive', backdrop: 'gradient', gradientButtons: true } } : {}) };
  return design;
}
/** A case flow whose App pages are the three designs above (stored as constellation-studio.flows.v1). */
export function appFlow(ids: { home: string; casePage: string; shell: string }) {
  return [{
    id: 'docs-flow', name: FLOW_NAME, caseTypeID: 'ORG-Recipes-Work-RecipeCapture', updatedAt: Date.now(), pages: ids,
    stages: STAGES.map((name, index) => ({ id: `stage-${index}`, name, steps: index === 0 ? STEPS.map((step, at) => ({ id: `step-${at}`, name: step, kind: at === 2 ? 'approval' : at ? 'assignment' : 'create', designId: '', actionId: '', viewId: '' })) : [] })),
  }];
}

export interface StudioDesign { id: string; design: Design; components?: number; updatedAt?: number }
export interface OpenOptions {
  designs: StudioDesign[];
  /** Extra rows in My designs (names only; never opened). */
  listed?: { id: string; name: string; components: number; updatedAt: number }[];
  storage?: Record<string, string>;
  /** What GET /backup lists (Designs → Backups); nothing is ever written to the real .studio-backups/. */
  backups?: { file: string; at: string; bytes: number; designs: number }[];
  /** What GET /team-folder answers (sharing.md); none = no team folder is set. */
  teamFolder?: unknown;
  viewport?: { width: number; height: number };
  /** The node that must be on the canvas before the page counts as loaded. */
  ready: string;
}

/** A fresh page on the local studio with these designs (the first one open), light mode, studio preview engine. */
export async function openStudio(browser: Browser, studio: string, options: OpenOptions): Promise<Page> {
  const page = await browser.newPage({ viewport: options.viewport ?? { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  // The studio backs up browser storage to the dev server (.studio-backups/) and offers a restore when a profile looks
  // empty: sample designs must never land in the real backups, and the offer would cover the shot.
  await page.route(url => url.pathname === '/backup' || url.pathname.startsWith('/backup/'), route => route.request().method() === 'GET'
    ? route.fulfill({ json: route.request().url().endsWith('/backup') ? options.backups ?? [] : {} })
    : route.fulfill({ json: { file: '' } }));
  // No team folder in the pictures: its path names this computer.
  await page.route(url => url.pathname === '/team-folder', route => route.fulfill({ json: options.teamFolder ?? { state: 'off' } }));
  page.setDefaultTimeout(10_000);
  // The AI tab as it looks once a key is saved (a made-up hint; no key and no call to Anthropic here).
  await page.route(url => url.pathname === '/ai/status', route => route.fulfill({ json: { configured: true, source: 'file', hint: 'sk-ant-…docs', location: 'your computer' } }));
  await page.goto(studio);
  const first = options.designs[0];
  await page.evaluate(({ designs, listed, storage, current }) => {
    localStorage.clear();
    for (const item of designs) localStorage.setItem('constellation-studio.design.' + item.id, item.raw);
    localStorage.setItem('constellation-studio.designs.v1', JSON.stringify([...designs.map(item => ({ id: item.id, name: item.name, updatedAt: item.updatedAt, components: item.components })), ...listed]));
    localStorage.setItem('constellation-studio.current', current);
    sessionStorage.setItem('constellation-studio.home-shown', '1'); // My work opens by itself once per tab: these pictures start on the canvas
    for (const item of designs) localStorage.setItem('constellation-studio.view.' + item.id, JSON.stringify({ device: 'desktop', zoom: 'fit' }));
    localStorage.setItem('constellation-studio.preview-engine', 'studio');
    localStorage.setItem('constellation-studio.chrome', 'light');
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
  }, {
    designs: options.designs.map((item, index) => ({ id: item.id, name: item.design.name, raw: JSON.stringify(item.design), updatedAt: item.updatedAt ?? Date.now() - index * 60_000, components: item.components ?? 12 })),
    listed: options.listed ?? [], storage: options.storage ?? {}, current: first.id,
  });
  await page.reload();
  await page.waitForSelector(`[data-node-id="${options.ready}"]`, { timeout: 30000 });
  // The studio settles after its first paint (fonts, lazy panels, stored view): clicks before that can be lost.
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: '.toast { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
  await page.keyboard.press('Escape');
  await page.mouse.move(720, 880);
  return page;
}

/** A JPEG of the page (or one element); taken again when it comes out blank (a fresh headless Chrome sometimes paints
 * nothing on its first frame), and refused when it stays blank. */
export async function snap(page: Page, path: string, target?: Locator, quality = 84) {
  // The pointer rests on the empty middle of the status bar: over the canvas it would show the spacing handles (P, G).
  const size = page.viewportSize();
  if (size) await page.mouse.move(size.width / 2, size.height - 3);
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForTimeout(attempt ? 1000 : 400);
    const image = target ? await target.screenshot({ type: 'jpeg', quality }) : await page.screenshot({ type: 'jpeg', quality });
    const blank = await page.evaluate(() => !document.querySelector('#root')?.childElementCount);
    if (image.length > (target ? 4000 : 15_000) && !blank) { writeFileSync(path, image); console.log('✓', path); return; }
  }
  throw new Error(`${path}: the screenshot stayed blank`);
}

// ---- The studio's layout (the default since 2026-12-29): tabs left and right, a dock below, one Publish menu. ----
/** Where the pictures go: docs/tutorial, or the folder in DOCS_OUT to look at them first. */
export const out = (name: string) => `${process.env.DOCS_OUT ?? 'docs/tutorial'}/${name}.jpg`;
const away = async (page: Page) => { const size = page.viewportSize(); if (size) await page.mouse.move(size.width / 2, size.height - 3); await page.waitForTimeout(250); };
/** Shows one of the left side's tabs. */
export async function side(page: Page, name: 'Layers' | 'Add' | 'Look' | 'Designs') {
  await page.locator('.side-tabs').getByRole('tab', { name, exact: true }).click();
  await away(page);
}
/** Shows one of the right side's tabs. */
export async function right(page: Page, name: 'Settings' | 'History' | 'AI') {
  await page.getByRole('tab', { name, exact: true }).first().click();
  await away(page);
}
/** Opens Checks, Activity or API above the bar at the bottom. */
export async function dock(page: Page, name: 'Checks' | 'Activity' | 'API') {
  await page.locator(`button[aria-label^="${name}"]`).last().click();
  await away(page);
}
/** Publish → one of its four choices. */
export async function publish(page: Page, choice: 'To Pega' | 'As an app or code' | 'As a link' | 'Run in Pega') {
  await page.locator('[data-menu-button="publish"]').click();
  await page.locator('.publish-menu [role=menuitem]', { hasText: choice }).click();
  await page.waitForTimeout(500);
}
/** Display → Parts and settings → Everything (all parts and settings). */
export async function everything(page: Page) {
  await page.locator('[data-menu-button="display"]').click();
  await page.locator('.ui-size-menu [role=menuitemradio]', { hasText: 'Everything' }).click();
  await away(page);
}
/** Opens one of the settings' sections (Basics · Data · Rules · Look) unless it is open already. */
export async function section(page: Page, name: 'Basics' | 'Data' | 'Rules' | 'Look') {
  const head = page.locator('.pane-section-head', { hasText: new RegExp(`^${name}`) }).first();
  if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
  await page.waitForTimeout(250);
}
