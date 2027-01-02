// Serves a built app with the security headers of the hosting files and opens it in a browser: what is blocked, and what
// fails on opening. Used by verify:react.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { SECURITY_HEADERS } from '../src/hosting-export.ts';
import { chromium } from 'playwright-core';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.json': 'application/json' };

export async function headerProblems(dist: string): Promise<string[]> {
  const server = createServer((request, response) => {
    const file = join(dist, normalize(new URL(request.url ?? '/', 'http://x').pathname));
    const found = existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html');
    response.writeHead(200, { ...Object.fromEntries(SECURITY_HEADERS), 'Content-Type': TYPES[extname(found)] ?? 'application/octet-stream' }).end(readFileSync(found));
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const browser = process.env.CHROME_PATH ? await chromium.launch({ executablePath: process.env.CHROME_PATH })
    : await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  const problems = new Set<string>();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', (error: Error) => problems.add(`Error: ${error.message.slice(0, 300)}`));
    await page.exposeFunction('reportBlocked', (text: string) => { problems.add(text); });
    await page.addInitScript(() => addEventListener('securitypolicyviolation', event => { (globalThis as any).reportBlocked(`${event.effectiveDirective} blocked ${event.blockedURI} ${event.sample}`); }));
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0, undefined, { timeout: 15_000 });
    // Through the whole page, so that parts which start when seen do start.
    for (let y = 0, height = await page.evaluate(() => document.documentElement.scrollHeight); y < height; y += Math.max(900, height / 40)) { await page.evaluate((top: number) => scrollTo(0, top), y); await page.waitForTimeout(60); }
    await page.waitForTimeout(1000);
  } finally { await browser.close(); server.close(); }
  return [...problems];
}
