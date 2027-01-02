// Pictures of a screen file, so an AI tool can look at what it made (server/own-tool.ts, picture). Taken from
// the studio's own canvas in Chrome, so they show what the person will see. Uses the running studio, or starts one for the
// moment. The browser is a fresh one: nobody's designs are read or changed, and nothing outside this computer is asked.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SERVED, servedFiles } from '../src/dev-files.ts';
import type { Design } from '../src/studio.ts';

const RUNNING = 'http://127.0.0.1:5173/';
const WINDOW = { width: 1720, height: 1000 };
/** What the studio's page loads. Nothing else is asked, whatever a design holds: not the studio's own endpoints, not the internet. */
const PAGE = [/^\/(?:$|@vite\/|@react-refresh$|@id\/|@fs\/.*\/node_modules\/)/, ...SERVED.map(name => new RegExp(`^/${name.replaceAll('.', '\\.')}(?:/|$)`))];
async function studio(): Promise<{ url: string; close: () => Promise<void> }> {
  const page = await fetch(RUNNING, { signal: AbortSignal.timeout(3000) }).then(answer => answer.text()).catch(() => '');
  if (page.includes('Formfetti') && page.includes('/src/main')) return { url: RUNNING, close: async () => {} };
  // Only the page, without the studio's endpoints (publishing, Pega, keys): vite.config.ts is not read.
  const [{ default: react }, { default: tailwindcss }] = await Promise.all([import('@vitejs/plugin-react'), import('@tailwindcss/vite')]);
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ root, configFile: false, envFile: false, cacheDir: 'node_modules/.vite-picture', logLevel: 'silent', define: { __STUDIO_VERSION__: '"picture"' }, plugins: [react(), tailwindcss()], server: { host: '127.0.0.1', port: 5190, hmr: false, watch: null, cors: false, fs: { allow: servedFiles(root) } } });
  await server.listen();
  return { url: server.resolvedUrls!.local[0], close: () => server.close() };
}

async function withPage<T>(work: (page: Page, url: string) => Promise<T>): Promise<T> {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
    .catch(() => { throw new Error('The pictures need Google Chrome. Install it, or set CHROME_PATH to another Chromium browser.'); });
  let stop = async () => {};
  try {
    const { url, close } = await studio();
    stop = close;
    const context = await browser.newContext({ viewport: WINDOW, colorScheme: 'light' });
    await context.route('**/*', route => { const asked = new URL(route.request().url()); return route.request().method() === 'GET' && asked.origin === new URL(url).origin && PAGE.some(part => part.test(asked.pathname)) ? route.continue() : route.abort(); });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    return await work(page, url);
  } finally { await browser.close(); await stop(); }
}

async function shoot(page: Page, url: string, design: Design, device: 'desktop' | 'mobile', most?: number): Promise<Buffer> {
  await page.setViewportSize(WINDOW);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ raw, name, device }) => {
    localStorage.clear();
    localStorage.setItem('constellation-studio.design.picture', raw);
    localStorage.setItem('constellation-studio.designs.v1', JSON.stringify([{ id: 'picture', name, updatedAt: Date.now(), components: 1 }]));
    localStorage.setItem('constellation-studio.current', 'picture');
    localStorage.setItem('constellation-studio.view.picture', JSON.stringify({ device, zoom: 100, v: 2 }));
    localStorage.setItem('constellation-studio.preview-engine', 'studio');
    sessionStorage.setItem('constellation-studio.home-shown', '1');
  }, { raw: JSON.stringify(design), name: design.name, device });
  await page.reload();
  await page.locator(`[data-node-id="${design.root.children[0].id}"]`).first().waitFor();
  await page.addStyleTag({ content: '.toast { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }' });
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  const sheet = page.locator('.canvas-sheet').first();
  await sheet.waitFor();
  await page.evaluate(() => document.fonts.ready);
  // As tall as the screen, so nothing is cut off.
  const height = await sheet.evaluate(element => element.scrollHeight);
  await page.setViewportSize({ width: WINDOW.width, height: Math.min(8000, Math.max(1000, height + 400)) });
  await page.waitForTimeout(300);
  const box = most ? await sheet.boundingBox() : null;
  return most && box && box.height > most ? page.screenshot({ clip: { ...box, height: most } }) : sheet.screenshot();
}

/** One picture for the MCP server, in memory: nothing is written. A very long screen is cut at the bottom. */
export const PICTURE_TALLEST = 4000;
export const drawScreen = (design: Design, width: 'phone' | 'desktop') => withPage((page, url) => shoot(page, url, design, width === 'phone' ? 'mobile' : 'desktop', PICTURE_TALLEST));

/** Writes <file>.png (a computer's width) and <file>-phone.png for each design. */
export async function drawScreens(screens: { design: Design; file: string }[]): Promise<string[]> {
  const made: string[] = [];
  await withPage(async (page, url) => {
    for (const { design, file } of screens) for (const [device, suffix] of [['desktop', ''], ['mobile', '-phone']] as const) {
      writeFileSync(`${file}${suffix}.png`, await shoot(page, url, design, device));
      made.push(`${file}${suffix}.png`);
    }
  });
  return made;
}
