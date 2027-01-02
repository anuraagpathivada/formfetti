/**
 * Layout audit: starts the studio, opens it in Chrome (installed Chrome via playwright-core, no download),
 * loads every template at the Desktop, Tablet and Mobile artboards and fails if anything escapes the artboard,
 * overlaps a sibling or spills out of its box. Run: npm run audit:layout (CI: .github/workflows/ci.yml).
 * Set CHROME_PATH to use a specific Chrome/Chromium binary.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';

const server = await createServer({ server: { port: 5199, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5199/';
// Google Chrome, else Microsoft Edge (often the only browser on managed Windows PCs), else CHROME_PATH.
async function launch() {
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH });
  try { return await chromium.launch({ channel: 'chrome' }); }
  catch (chromeError) {
    try { return await chromium.launch({ channel: 'msedge' }); }
    catch { throw new Error(`Neither Google Chrome nor Microsoft Edge was found. Install one, or set CHROME_PATH to a Chromium-based browser.\n${chromeError instanceof Error ? chromeError.message.split('\n')[0] : chromeError}`); }
  }
}
const browser = await launch().catch(async error => { await server.close(); throw error; });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // Reached through the classic layout's menus; the drawn screens are the same in both layouts.
  await page.addInitScript(`localStorage.setItem('constellation-studio.editor-layout', 'classic')`);
  await page.goto(url);
  await page.waitForSelector('.canvas-sheet');
  // The Projects home opens at start (UX round 2026-12-05): close it to reach the editor.
  if (await page.locator('.projects-home').count()) { await page.keyboard.press('Escape'); await page.waitForSelector('.projects-home', { state: 'detached' }); }
  const audit = readFileSync(new URL('./layout-audit.browser.js', import.meta.url), 'utf8');
  const result = await page.evaluate(`(${audit.replace(/^\/\/.*\n/gm, '')})()`) as { templates: number; report: Record<string, string[]> };
  const problems = Object.entries(result.report);
  for (const [where, issues] of problems) console.log(`✗ ${where}\n  ${issues.slice(0, 12).join('\n  ')}${issues.length > 12 ? `\n  …${issues.length - 12} more` : ''}`);
  if (errors.length) console.log(`Page errors:\n  ${errors.join('\n  ')}`);
  failed = problems.length > 0 || errors.length > 0;
  console.log(failed ? `Layout audit FAILED: ${problems.length} template/size combinations with problems.` : `Layout audit passed: ${result.templates} templates × 3 artboards, no overflow or overlap.`);
} finally {
  await closeBrowser(browser, server);
}
process.exit(failed ? 1 : 0);
