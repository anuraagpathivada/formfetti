/**
 * Control audit: opens the studio's windows and panels in Chrome and fails when a button, field or select is not on the
 * size scale, or when a window's main button is not at the bottom right. Run: npm run audit:controls
 * (add --list for every control found; --url http://127.0.0.1:5173/ to use a studio that is already running).
 * --part 1/2 checks every second place, so two runs can share the work; each place is printed as it finishes.
 * The canvas and everything a design draws is left out: those follow the design, not the studio.
 */
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { CLASSIC_PLACES as PLACES, NEW_PLACES, type Place } from './studio-places.ts';

/** Heights in px: small and normal controls. */
const SCALE = [28, 32];
const LIST = process.argv.includes('--list');
const [part, parts] = (process.argv.includes('--part') ? process.argv[process.argv.indexOf('--part') + 1] : '1/1').split('/').map(Number);
if (!(parts >= 1 && part >= 1 && part <= parts)) { console.error('--part needs n/m, for example 1/2'); process.exit(2); }
const given = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : '';
const server = given ? null : await createServer({ server: { port: 5198, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server?.listen();
const url = given || server?.resolvedUrls?.local[0] || 'http://127.0.0.1:5198/';
const browser = process.env.CHROME_PATH ? await chromium.launch({ executablePath: process.env.CHROME_PATH })
  : await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));

type Finding = { what: string; problem: string };
/** Runs in the page: every visible control inside `scope`, and what is wrong with it. */
function measure({ scope, scale }: { scope: string; scale: number[] }): { count: number; found: Finding[] } {
  const roots = [...document.querySelectorAll<HTMLElement>(scope)];
  const root = roots[roots.length - 1];
  if (!root) return { count: 0, found: [{ what: scope, problem: 'did not open' }] };
  const found: Finding[] = [];
  const shown = (item: Element) => item.getClientRects().length > 0 && !item.closest('.canvas-stage, [inert], .sr-only') && getComputedStyle(item).visibility !== 'hidden' && item.getBoundingClientRect().width > 2;
  const controls = [...root.querySelectorAll<HTMLElement>('button.button, .icon-button, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=hidden]), select')].filter(shown);
  for (const item of controls) {
    const zoom = Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1;
    // A search box or a labelled select is drawn by its frame: the frame's height is what people see.
    // Search's frame is the window's own header row (the design standard): there the box itself is measured.
    const bare = item.matches('input, select') && !item.closest('.palette-search') && getComputedStyle(item).borderTopWidth === '0px' && item.parentElement ? item.parentElement : item;
    const height = Math.round(bare.getBoundingClientRect().height / zoom * 10) / 10;
    if (!scale.some(size => Math.abs(size - height) <= 0.5)) {
      const label = (item.getAttribute('aria-label') || item.innerText || item.getAttribute('placeholder') || item.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 36);
      found.push({ what: `${item.tagName.toLowerCase()}.${item.className.toString().trim().replace(/\s+/g, '.').slice(0, 44)} "${label}"`, problem: `${height}px` });
    }
  }
  const footer = [...root.querySelectorAll<HTMLElement>('.modal-footer')].filter(shown).pop();
  if (footer) {
    const main = [...footer.querySelectorAll<HTMLElement>('button')].filter(shown);
    const last = main[main.length - 1]?.getBoundingClientRect();
    const box = footer.getBoundingClientRect();
    if (last && box.right - last.right > 28) found.push({ what: `footer "${main[main.length - 1].innerText.trim()}"`, problem: `${Math.round(box.right - last.right)}px from the right edge` });
    const primary = main.findIndex(item => item.classList.contains('primary'));
    if (primary >= 0 && primary !== main.length - 1) found.push({ what: `footer "${main[primary].innerText.trim()}"`, problem: 'the main button is not the last one' });
  }
  const primaries = [...root.querySelectorAll<HTMLElement>('button.button.primary')].filter(shown);
  if (root.matches('[role=dialog]') && primaries.length > 1) found.push({ what: primaries.map(item => item.innerText.trim()).join(' + '), problem: 'more than one main button' });
  return { count: controls.length, found };
}

let problems = 0, controls = 0, total = 0;
const lines = { push: (text: string) => console.log(text) };
async function visit([name, scope, open]: Place, layout: string) {
  const label = layout === 'new' ? `New layout · ${name}` : name;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(value => { try { localStorage.setItem('constellation-studio.editor-layout', value); } catch { /* storage blocked */ } }, layout);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(url);
    await page.waitForSelector('.canvas-sheet', { state: 'attached' });
    const home = page.locator('.projects-home, .my-work');
    if (await home.count()) { await page.keyboard.press('Escape'); await home.first().waitFor({ state: 'detached' }); }
    await open(page);
    await page.waitForTimeout(500);
    const result = await page.evaluate(measure, { scope, scale: SCALE });
    controls += result.count; problems += result.found.length;
    const groups = new Map<string, number>();
    for (const item of result.found) { const key = `${item.what}: ${item.problem}`; groups.set(key, (groups.get(key) ?? 0) + 1); }
    lines.push(`${result.found.length ? '✗' : '✓'} ${label} (${result.count} controls${result.found.length ? `, ${result.found.length} off` : ''})`);
    const shown = [...groups]; for (const [text, count] of LIST ? shown : shown.slice(0, 8)) lines.push(`    ${text}${count > 1 ? ` ×${count}` : ''}`);
    if (!LIST && shown.length > 8) lines.push(`    …${shown.length - 8} more (--list)`);
  } catch (error) {
    problems += 1; lines.push(`✗ ${label}: could not be opened (${(error instanceof Error ? error.message : String(error)).split('\n')[0]})`);
  }
  await context.close();
}
/** A page that stops answering (the studio's files changed while it loaded) fails its place instead of hanging the check. */
function limited(place: Place, layout: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>(resolve => { timer = setTimeout(() => { problems += 1; lines.push(`✗ ${place[0]} (${layout}): no answer in 45 s`); resolve(); }, 45_000); });
  return Promise.race([visit(place, layout), late]).finally(() => clearTimeout(timer));
}
try {
  const queue = [...PLACES.map(place => [place, 'classic'] as const), ...NEW_PLACES.map(place => [place, 'new'] as const)].filter((_, index) => index % parts === part - 1);
  total = queue.length;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let next = queue.shift(); next; next = queue.shift()) await limited(next[0], next[1]); }));
} finally {
  // Closing can wait for ever on a page that stopped answering: the result below is what matters.
  await Promise.race([Promise.allSettled([browser.close(), server?.close()]), new Promise(resolve => setTimeout(resolve, 5000))]);
}
console.log(problems ? `Control audit FAILED: ${problems} of ${controls} controls are off the scale (${SCALE.join(' or ')} px) or out of place.` : `Control audit passed: ${controls} controls in ${total} places${parts > 1 ? ` (part ${part} of ${parts})` : ''}.`);
process.exit(problems ? 1 : 0);
