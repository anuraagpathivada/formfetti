// The studio's places the audits open: a name, the part to measure, and how to get there.
import { figmaScreen } from '../src/figma-screen.ts';
import { LIBRARY } from './figma-sample.ts';
import { changeFile, designStamp } from '../src/screen-change.ts';
import type { Design } from '../src/studio.ts';
import { buildSample } from '../src/sample-case.ts';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';

const command = (text: string) => async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.locator('.palette input').fill(text);
  await page.locator('.palette-results button, .palette-results [role=option]').filter({ hasText: text }).first().click();
};
const top = (text: string) => (page: Page) => page.locator('header.topbar button').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) }).first().click();
const rail = (label: string) => (page: Page) => page.locator(`.nav-rail button[aria-label="${label}"]`).click();
const DIALOG = '[role=dialog]';
export type Place = [string, string, (page: Page) => Promise<unknown>];
export const CLASSIC_PLACES: Place[] = [
  ['Top bar', 'header.topbar', async () => {}],
  ['Canvas toolbar', '.canvas-toolbar', async () => {}],
  ['Settings pane', '.inspector-panel', async () => {}],
  ['Insert', '.library-panel', async () => {}],
  ['Designs', '.library-panel', rail('My designs')],
  ['Look', '.library-panel', rail('Look')],
  ['Case type', '.case-workspace', rail('Case type')],
  ['Publish', DIALOG, top('Publish')],
  ['Export', DIALOG, top('Export')],
  ['Share', DIALOG, top('Share')],
  ['AI', DIALOG, top('AI')],
  ['Connect to Pega', DIALOG, page => page.locator('.nav-rail button[aria-label^="Connect to Pega"]').click()],
  ...['Version history', 'Explain the Pega application', 'Studio guide', 'Pega DX API workbench', 'Report a problem', 'Projects home', 'Rename'].map((text): [string, string, (page: Page) => Promise<unknown>] => [text, DIALOG, command(text)]),
];
// The new layout (src/layout-new.css): the same scale, in its own tabs, menu and dock.
const tab = (side: string, text: string) => (page: Page) => page.locator(`${side} .side-tabs [role=tab]`).filter({ hasText: text }).click();
const dock = (id: string) => (page: Page) => page.locator(`#dock-tab-${id}`).click();
const publish = (text: string) => async (page: Page) => { await page.locator('[data-menu-button=publish]').click(); await page.locator('.publish-menu button').filter({ hasText: text }).click(); };
/** What the own tool sees, answered here: two shared copies and one component. */
const ownTool = (page: Page) => page.route(target => target.pathname === '/own-tool', route => route.fulfill({ json: { script: '/Users/you/formfetti/scripts/mcp.mjs',
  shared: [{ kind: 'design', id: 'report-a-leak-00000000', name: 'Report a leak', at: Date.now() }, { kind: 'brief', id: 'motor-claim-00000000', name: 'Motor claim', at: Date.now() }], components: [{ id: 'severity-scale', at: Date.now(), file: 'severity-scale.formfetti.json', text: '{}' }] } }));
export const NEW_PLACES: Place[] = [
  ['Top bar', 'header.topbar', async () => {}],
  ['Canvas toolbar', '.canvas-toolbar', async () => {}],
  ...['Layers', 'Add', 'Look', 'Designs'].map((text): Place => [text, '.library-panel', tab('.library-panel', text)]),
  ...['Settings', 'History', 'AI'].map((text): Place => [text, '.inspector-panel', tab('.inspector-panel', text)]),
  ['AI settings', '.inspector-panel', command('AI settings')],
  // A change of the open design made in its file, answered here from what the studio sends.
  ['AI Your tool', '.inspector-panel', async page => {
    let answer: object = { folder: '' };
    await page.route(target => target.pathname === '/screen-folder/change', async route => {
      if (route.request().method() === 'POST') {
        const { design } = route.request().postDataJSON() as { design: Design }, value = changeFile(design) as { parts: Record<string, unknown>[] };
        value.parts.push({ kind: 'heading', variant: 'section', text: 'What happens next' });
        answer = { folder: 'screens/mine/changes/design-00000000', stamp: designStamp(design), value };
      }
      await route.fulfill({ json: answer });
    });
    await ownTool(page);
    await command('AI settings')(page); await page.locator('#ai-tab-own').click();
    await page.getByRole('button', { name: 'Share this design' }).click(); await page.getByText('Connect your tool, once').click(); await page.getByRole('button', { name: 'Use this change' }).waitFor();
  }],
  ...['checks', 'activity', 'api'].map((id): Place => [`Dock ${id}`, '.dock-panel', dock(id)]),
  ['Publish to Pega', DIALOG, publish('To Pega')], ['Publish as code', DIALOG, publish('As an app or code')], ['Publish as a link', DIALOG, publish('As a link')],
  ['Case type', '.case-workspace', page => page.locator('.top-places button').first().click()],
  // Two recorded case types, one of them redesigned, so every part of the page shows.
  ['All case types together', '.case-workspace', async page => {
    const store: Record<string, string> = {};
    const flows = ['Claim', 'Complaint'].map((name, at) => { const flow = buildSample(name, design => { const id = `place-${Object.keys(store).length}`; store[`constellation-studio.design.${id}`] = JSON.stringify(design); return id; }); delete flow.sample; const step = flow.stages[0].steps[0]; if (!at) step.redesignId = flow.stages[1].steps[0].designId; return flow; });
    await page.evaluate(items => { for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value); }, { ...store, 'constellation-studio.flows.v1': JSON.stringify(flows) });
    await command('Redesign all case types together')(page); await page.getByText('Or lay out every case type').click();
  }],
  ...['Designs', 'Case types', 'App shells', 'Components', 'Published'].map((text): Place => [`My work ${text}`, '.my-work', async page => { await page.locator('.topbar .brand-mark').click(); await page.locator('.work-bar [role=tab]').filter({ hasText: text }).click(); }]),
  ['My work New', '.my-work', async page => { await page.locator('.topbar .brand-mark').click(); await page.locator('.work-title .primary').click(); }],
  // One screen that is ready and one with something to fix, answered here: the places never depend on what is in screens/mine.
  ['My work New From your AI tool', '.my-work', async page => {
    const ready = JSON.parse(readFileSync(new URL('../screens/examples/report-a-leak.json', import.meta.url), 'utf8')) as object;
    await page.route(target => target.pathname === '/screen-folder', route => route.fulfill({ json: { more: 0, files: [{ file: 'report-a-leak.json', at: Date.now(), value: ready }, { file: 'broken.json', at: Date.now(), value: { name: 'Broken', parts: [{ kind: 'combo' }] } }] } }));
    await ownTool(page);
    await page.locator('.topbar .brand-mark').click(); await page.locator('.work-title .primary').click();
    await page.getByRole('button', { name: 'From your AI tool' }).click(); await page.locator('.own-screen').nth(1).waitFor(); await page.getByText('Connect your tool, once').click();
  }],
  ['New component From your AI tool', DIALOG, async page => {
    await ownTool(page);
    await page.locator('.topbar .brand-mark').click(); await page.locator('.work-bar [role=tab]').filter({ hasText: 'Components' }).click();
    await page.getByRole('button', { name: 'New component' }).first().click(); await page.locator(DIALOG).getByRole('button', { name: 'From your AI tool' }).click(); await page.getByText('Connect your tool, once').click();
  }],
  // A frame that was read, answered here: no token and no request to Figma.
  ['My work New From Figma', '.my-work', async page => {
    await page.route(target => target.pathname === '/figma', route => route.fulfill({ json: figmaScreen(LIBRARY) }));
    await page.locator('.topbar .brand-mark').click(); await page.locator('.work-title .primary').click();
    await page.getByRole('button', { name: 'From Figma' }).click();
    await page.getByLabel('Link to the frame').fill('https://www.figma.com/design/AbCdEf123456/Leaks?node-id=1-2'); await page.getByLabel('Figma access token').fill('figd_made_up_for_this_check');
    await page.getByRole('button', { name: 'Read the frame' }).click(); await page.getByRole('button', { name: 'Open as new design' }).waitFor();
  }],
  ['Connect to Pega', DIALOG, page => page.locator('.top-connect').click()],
  ...[2, 3, 4].map((step): Place => [`Publish step ${step}`, DIALOG, async page => {
    await publish('To Pega')(page);
    for (let at = 1; at < Math.min(step, 3); at += 1) { await page.locator('.sheet-nav .button.primary').click(); await page.waitForTimeout(150); }
    if (step === 4) await page.locator('.sheet-nav button').filter({ hasText: 'Skip to Set up' }).click();
  }]),
  ['Design settings', DIALOG, page => page.locator('.top-name').click()],
  ...['Studio guide', 'Report a problem', 'Explain the Pega application'].map((text): Place => [text, DIALOG, command(text)]),
  ...['publish', 'display', 'help'].map((id): Place => [`Menu ${id}`, '[role=menu]', page => page.locator(`[data-menu-button=${id}]`).click()]),
  ['Search', '.palette', page => page.keyboard.press('ControlOrMeta+k')],
];
