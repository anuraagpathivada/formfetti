/**
 * Design audit: opens the studio's places in Chrome and lists text sizes, weights, spacing and corners that are not in
 * the design standard. Run: npm run audit:design (--list for every finding, --part 1/2 to share the work, --url for a
 * studio that is already running, --shots <folder> for a picture of each place, --dark for the dark theme,
 * --only <words> for the places with these words in their name).
 * The canvas and everything a design draws is left out.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { NEW_PLACES, type Place } from './studio-places.ts';

const arg = (name: string) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : '';
const [part, parts] = (arg('--part') || '1/1').split('/').map(Number);
if (!(parts >= 1 && part >= 1 && part <= parts)) { console.error('--part needs n/m, for example 1/2'); process.exit(2); }
const LIST = process.argv.includes('--list'), shots = arg('--shots'), theme = process.argv.includes('--dark') ? 'dark' : 'light';
if (shots) mkdirSync(shots, { recursive: true });
let server: { listen(): Promise<unknown>; close(): Promise<void>; resolvedUrls: { local: string[] } | null } | null = null;
if (!arg('--url')) { server = await (await import('vite')).createServer({ server: { port: 5197, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen(); }
const url = arg('--url') || server?.resolvedUrls?.local[0] || '';
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

/** Runs in the page: what is off the standard, with one example per kind. */
function measure() {
  const SIZES = [12, 13, 15, 20, 24], WEIGHTS = [400, 500, 600], CORNERS = [0, 2, 4, 6, 8, 12];
  const off = new Map<string, { count: number; example: string }>();
  let texts = 0, spaces = 0;
  const note = (what: string, item: Element) => {
    const known = off.get(what); if (known) { known.count += 1; return; }
    off.set(what, { count: 1, example: `${item.tagName.toLowerCase()}.${String(item.getAttribute('class') ?? '').trim().split(/\s+/).slice(0, 3).join('.')} in ${item.parentElement?.getAttribute('class')?.split(' ')[0] ?? ''}` });
  };
  for (const item of document.querySelectorAll<HTMLElement>('.studio *')) {
    // Pictures of a design or a look (thumbnails, samples) follow the design, not the studio.
    if (item.closest('.canvas-stage, svg, .sr-only, [data-design-sample], .shell-frame, .template-thumbnail, .section-thumb, .theme-sample, .type-ramp, .font-sample, .contrast-sample')) continue;
    const box = item.getBoundingClientRect(), style = getComputedStyle(item);
    if (box.width < 2 || box.height < 2 || style.visibility === 'hidden') continue;
    if ([...item.childNodes].some(child => child.nodeType === 3 && child.textContent!.trim())) {
      texts += 1;
      const size = parseFloat(style.fontSize), line = parseFloat(style.lineHeight);
      if (!SIZES.includes(size)) note(`text ${size}px`, item);
      if (!WEIGHTS.includes(Number(style.fontWeight))) note(`weight ${style.fontWeight}`, item);
      if (Number.isFinite(line) && line % 4 && box.height > line * 1.5) note(`line ${line}px`, item);
    }
    for (const side of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const) {
      const value = Math.abs(parseFloat(style[side])); if (!value) continue;
      spaces += 1;
      const auto = side.startsWith('margin') && value > 64;
      const inside = side === 'paddingTop' || side === 'paddingBottom';
      if (!auto && value % 4 && value > 2 && !(inside && value === 6)) note(`${side.startsWith('margin') ? 'margin' : side.endsWith('Gap') ? 'gap' : 'padding'} ${value}px`, item);
    }
    const corner = parseFloat(style.borderTopLeftRadius);
    if (corner && !style.borderTopLeftRadius.includes('%') && corner < Math.min(box.width, box.height) / 2 && !CORNERS.includes(corner)) note(`corner ${corner}px`, item);
  }
  return { texts, spaces, off: [...off].map(([what, value]) => ({ what, ...value })).sort((a, b) => b.count - a.count) };
}

let problems = 0, texts = 0, spaces = 0;
const totals = new Map<string, number>();
async function visit([name, , open]: Place) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(value => { try { localStorage.setItem('constellation-studio.editor-layout', 'new'); localStorage.setItem('constellation-studio.chrome', value); } catch { /* storage blocked */ } }, theme);
  const page: Page = await context.newPage(); page.setDefaultTimeout(8000);
  try {
    await page.goto(url); await page.waitForSelector('.canvas-sheet', { state: 'attached' });
    const home = page.locator('.projects-home, .my-work');
    if (await home.count()) { await page.keyboard.press('Escape'); await home.first().waitFor({ state: 'detached' }); }
    await open(page); await page.waitForTimeout(500);
    if (shots) await page.screenshot({ path: `${shots}/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png` });
    const result = await page.evaluate(measure);
    texts += result.texts; spaces += result.spaces;
    const count = result.off.reduce((sum, item) => sum + item.count, 0); problems += count;
    for (const item of result.off) totals.set(item.what, (totals.get(item.what) ?? 0) + item.count);
    console.log(`${count ? '✗' : '✓'} ${name}${count ? ` (${count} off)` : ''}`);
    for (const item of LIST ? result.off : result.off.slice(0, 4)) console.log(`    ${item.what} ×${item.count}: ${item.example}`);
  } catch (error) { problems += 1; console.log(`✗ ${name}: could not be opened (${(error instanceof Error ? error.message : String(error)).split('\n')[0]})`); }
  await context.close();
}
const queue = NEW_PLACES.filter(([name]) => name.includes(arg('--only'))).filter((_, index) => index % parts === part - 1), places = queue.length;
await Promise.all(Array.from({ length: 4 }, async () => { for (let next = queue.shift(); next; next = queue.shift()) await visit(next); }));
await Promise.race([Promise.allSettled([browser.close(), server?.close()]), new Promise(resolve => setTimeout(resolve, 5000))]);
if (totals.size) console.log(`\nIn all places: ${[...totals].sort((a, b) => b[1] - a[1]).map(([what, count]) => `${what} ×${count}`).join(', ')}`);
console.log(`${problems ? 'Design audit FAILED' : 'Design audit passed'}: ${problems} off the standard; ${texts} texts and ${spaces} spaces in ${places} places.`);
process.exit(problems ? 1 : 0);
