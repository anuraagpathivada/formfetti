// Screenshots for docs/tutorial-conversation.md: a recipe intake conversation built in the real studio (local dev studio,
// fresh headless Chrome profile), on the canvas, in Preview step by step, and in the checks list.
// Usage: start the studio (`npm run dev`), then `node --experimental-strip-types scripts/docs-conversation.ts [http://127.0.0.1:5173]`.
import { chromium } from 'playwright-core';
import { createDesign, createNode } from '../src/studio.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';
const out = (name: string) => `${process.env.DOCS_OUT ?? 'docs/tutorial'}/conversation-${name}.jpg`;

const design = createDesign('blank');
design.name = 'Recipe intake conversation';
const chat = {
  ...createNode('conversation'), id: 'chat', text: "Hi! Let's add your recipe to the collection. It takes about a minute.", detail: 'Recipe assistant',
  children: [
    { ...createNode('input'), id: 'q-title', text: 'What is the recipe called?', detail: '', property: 'RecipeTitle', required: true, helper: 'As it should appear in the collection' },
    { ...createNode('select'), id: 'q-cuisine', text: 'Which cuisine is it?', detail: 'Italian\nThai\nIndian\nMexican', property: 'CuisineType', required: true },
    { ...createNode('input'), id: 'q-time', text: 'How many minutes does it take to cook?', detail: '', property: 'EstimatedCookingTime', options: { type: 'number' } },
    { ...createNode('fileupload'), id: 'q-photo', text: 'Do you have a photo of the dish?', detail: '' },
  ],
};
design.root = { ...createNode('column'), padding: 32, gap: 24, children: [{ ...createNode('heading'), text: 'Add a recipe' }, chat] } as never;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
// The studio backs up browser storage to the dev server (.studio-backups/) and offers a restore when a profile looks
// empty: neither may happen here (sample designs must not land in the real backups, and the offer would cover the shot).
await page.route(url => url.pathname === '/backup' || url.pathname.startsWith('/backup/'), route => route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.fulfill({ json: { file: '' } }));
page.setDefaultTimeout(8000);
await page.goto(studio);
await page.evaluate(raw => {
  localStorage.clear();
  const id = 'conversation-tutorial';
  localStorage.setItem('constellation-studio.design.' + id, raw);
  localStorage.setItem('constellation-studio.designs.v1', JSON.stringify([{ id, name: 'Recipe intake conversation', updatedAt: Date.now(), components: 1 }]));
  localStorage.setItem('constellation-studio.current', id);
  sessionStorage.setItem('constellation-studio.home-shown', '1'); // My work opens by itself once per tab: start on the canvas
  localStorage.setItem('constellation-studio.view.' + id, JSON.stringify({ device: 'desktop', zoom: 'fit' }));
  // The studio's own Preview (the Constellation preview needs the runner).
  localStorage.setItem('constellation-studio.preview-engine', 'studio');
}, JSON.stringify(design));
await page.reload();
await page.waitForSelector('[data-node-id="chat"]', { timeout: 30000 });
await page.addStyleTag({ content: '.toast:not(.canvas-node) { display: none !important; }' });
await page.keyboard.press('Escape');

// 1. Editing: the conversation selected, its fields inside the dashed frame, its settings on the right.
await page.locator('[data-node-id="chat"]').click({ position: { x: 12, y: 12 } });
await page.waitForTimeout(600);
await page.mouse.move(720, 897);
await page.waitForTimeout(300);
await page.screenshot({ path: out('1-editing'), type: 'jpeg', quality: 82 });

// 2. Preview: the opening message and the first question.
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
await page.locator('select').filter({ hasText: 'Fit' }).first().selectOption({ label: '100%' }).catch(() => {});
const chatBox = page.locator('.studio-chat').first();
await chatBox.waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
const shot = async (name: string) => { await chatBox.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); await chatBox.screenshot({ path: out(name), type: 'jpeg', quality: 82, animations: 'disabled' }); };
await shot('2-first-question');

// 3. A typed answer, then the picklist asked as buttons.
await chatBox.locator('.studio-chat-answer input').first().fill('Lemon ricotta pasta');
await chatBox.getByRole('button', { name: 'Next' }).click();
await page.waitForTimeout(600);
await shot('3-choices');

// 4. Choose, answer the number, skip the optional photo: the summary of every answer.
await chatBox.getByRole('button', { name: 'Italian' }).click();
await page.waitForTimeout(500);
await chatBox.locator('.studio-chat-answer input').first().fill('25');
await chatBox.getByRole('button', { name: 'Next' }).click();
await page.waitForTimeout(500);
await chatBox.getByRole('button', { name: 'Skip' }).click();
await page.waitForTimeout(800);
await shot('4-summary');

// 5. Changing an earlier answer.
await chatBox.getByRole('button', { name: /Change your answer to Which cuisine/ }).first().click();
await page.waitForTimeout(600);
await shot('5-change');

// 6. The checks list's note on the conversation.
await page.locator('.preview-button').click(); // Edit: back to the editor
await page.keyboard.press('Escape');
await page.locator('button[aria-label^="Checks"]').last().click(); // Checks, at the bottom
// The canvas back at Fit (Preview left it at 100%), the pointer away from the buttons so no tooltip shows.
await page.locator('select').filter({ hasText: '100%' }).first().selectOption({ index: 0 }).catch(() => {});
await page.mouse.move(720, 897);
await page.waitForTimeout(800);
await page.screenshot({ path: out('6-checks'), type: 'jpeg', quality: 82 });

await browser.close();
console.log('conversation tutorial screenshots written');
