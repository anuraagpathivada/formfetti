/**
 * Accessibility audit of every template on two targets, with axe-core (WCAG 2.2 A + AA, the rules in src/a11y.ts):
 *  - Studio preview: the studio's own drawing in Preview (shadcn/ui, the look of the React app export);
 *  - Static screens: the static pages of prototypes, blueprints and published snapshots (src/prototype.ts), with the
 *    studio's stylesheet like a shared prototype.
 * The Constellation preview (Pega's Cosmos components) is audited from the studio (Checks → Run audit), because it
 * needs the runner. Prints findings per template; with --strict, fails on critical or serious findings.
 * Run: npm run audit:a11y [-- --strict]. Set CHROME_PATH to use a specific Chrome/Chromium binary.
 */
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { closeBrowser } from './close-browser.mjs';
import { AUDIT_STILL_CSS, AXE_EXCLUDE, AXE_OPTIONS, auditFindings } from '../src/a11y.ts';
import type { AuditFinding, AuditTarget, AxeLike } from '../src/a11y.ts';
import { createDesign, templates } from '../src/studio.ts';
import { screenDocument } from '../src/prototype.ts';

const strict = process.argv.includes('--strict');
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const server = await createServer({ server: { port: 5198, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5198/';
async function launch() {
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH });
  try { return await chromium.launch({ channel: 'chrome' }); }
  catch { return chromium.launch({ channel: 'msedge' }); }
}
const browser = await launch().catch(async error => { await server.close(); throw error; });
const results: { template: string; target: AuditTarget; findings: AuditFinding[] }[] = [];
/** axe in the page; findings mapped to studio components in Node (same code as the studio). */
const runAxe = async (page: import('playwright-core').Page, selector: string, target: AuditTarget) => {
  if (!await page.evaluate('typeof window.axe === "object"')) await page.addScriptTag({ path: axePath });
  await page.addStyleTag({ content: AUDIT_STILL_CSS });
  await wait(100);
  const raw = await page.evaluate(`(async () => {
    const result = await axe.run({ include: [document.querySelector(${JSON.stringify(selector)})], exclude: ${JSON.stringify(AXE_EXCLUDE.map(item => [item]))} }, { ...${JSON.stringify(AXE_OPTIONS)}, elementRef: true });
    return { violations: result.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, description: v.description, helpUrl: v.helpUrl, tags: v.tags,
      nodes: v.nodes.map(n => ({ failureSummary: n.failureSummary, nodeId: n.element && n.element.closest('[data-node-id]') ? n.element.closest('[data-node-id]').getAttribute('data-node-id') : '' })) })) };
  })()`) as { violations: (AxeLike['violations'][number] & { nodes: { failureSummary?: string; nodeId: string }[] })[] };
  return auditFindings(raw as AxeLike, target, node => (node as { nodeId?: string }).nodeId ?? '');
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // The templates are reached through the classic layout's menus; the drawn screens are the same in both layouts.
  await page.addInitScript(`localStorage.setItem('constellation-studio.editor-layout', 'classic')`);
  await page.goto(url);
  await page.evaluate(`localStorage.setItem('constellation-studio.preview-engine', 'studio')`);
  await page.reload();
  await page.waitForSelector('.canvas-sheet');
  // The Projects home opens at start (UX round 2026-12-05): close it to reach the editor.
  if (await page.locator('.projects-home').count()) { await page.keyboard.press('Escape'); await page.waitForSelector('.projects-home', { state: 'detached' }); }
  // The studio's stylesheet, as a shared prototype carries it.
  const css = await page.evaluate(`[...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules].map(rule => rule.cssText); } catch { return []; } }).join('\\n')`) as string;

  // Studio preview: open each template like a person would, switch to Preview, audit the drawn screen.
  // Simple mode (default) keeps Designs out of the rail: switch to Everything first.
  await page.locator('.mode-switch [role=radio]', { hasText: 'Everything' }).click();
  // Templates sit under New design on the Projects home (brand mark).
  const showTemplates = async () => { await page.locator('button.brand-mark').click(); await wait(300); await page.locator('.home-project-head button', { hasText: 'New design' }).first().click(); await wait(200); };
  await showTemplates();
  const count = await page.locator('.home-template').count();
  for (let index = 0; index < count; index++) {
    if (!await page.locator('.home-template').count()) await showTemplates();
    const card = page.locator('.home-template').nth(index);
    const title = (await card.locator('strong').textContent()) ?? `Template ${index + 1}`;
    await card.click(); await wait(500);
    await page.getByRole('button', { name: 'Preview', exact: true }).click(); await wait(500);
    results.push({ template: title, target: 'canvas', findings: await runAxe(page, '.canvas-document', 'canvas') });
    await page.getByRole('button', { name: 'Back to editor' }).click(); await wait(200);
  }

  // Static screens: each template's static page with the studio stylesheet.
  const sheet = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  for (const template of templates) {
    const design = createDesign(template.id as never);
    await sheet.setContent(screenDocument(design).replace('</head>', `<style>${css.replace(/<\/?style/gi, '')}</style></head>`), { waitUntil: 'load' });
    results.push({ template: design.name, target: 'static', findings: await runAxe(sheet, 'body', 'static') });
  }
} finally {
  await closeBrowser(browser, server);
}

let serious = 0, total = 0;
const byRule = new Map<string, number>();
for (const { template, target, findings } of results) {
  total += findings.length;
  serious += findings.filter(item => item.impact === 'critical' || item.impact === 'serious').length;
  for (const item of findings) byRule.set(`${item.rule} (${item.impact})`, (byRule.get(`${item.rule} (${item.impact})`) ?? 0) + 1);
  if (findings.length) console.log(`${target === 'canvas' ? 'Studio preview' : 'Static screen '} · ${template}: ${findings.map(item => `${item.rule}${item.count > 1 ? ` ×${item.count}` : ''}`).join(', ')}`);
}
if (process.argv.includes("--details")) for (const { template, target, findings } of results) for (const item of findings) console.log(`  [${target}] ${template}: ${item.message.slice(0, 260)}`);
console.log(`\nBy rule: ${[...byRule.entries()].sort((a, b) => b[1] - a[1]).map(([rule, n]) => `${rule} ${n}`).join(' · ') || 'none'}`);
console.log(`Accessibility audit: ${results.length} screens, ${total} findings (${serious} critical or serious).`);
process.exit(strict && serious ? 1 : 0);
