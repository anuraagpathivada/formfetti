// More screenshots of the studio for the docs (designing.md, tutorial.md, tutorial-app.md, publishing.md, exports.md,
// developing.md, tutorial-demo.md, your-components.md): every scene that needs no live Pega server and no AI key, each in
// a fresh headless Chrome page against the local dev studio (light mode, 1440 × 900, local mode, not connected), with
// sample content only (scripts/docs-studio-kit.ts). Scenes that need Pega (recording, live rows, Set up, the portal) or
// an AI key are not taken here.
// Usage: start the studio (`npm run dev`; `npm start` also starts the runners the Constellation preview needs), then
// `node --experimental-strip-types scripts/docs-studio-more.ts [http://127.0.0.1:5173] [scene …]`.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { appFlow, appPage, dock, everything, node, openStudio, out, publish, recipeDesign, recordedDesign, reviewDesign, section, side, snap } from './docs-studio-kit.ts';
import type { OpenOptions } from './docs-studio-kit.ts';

const studio = process.argv[2] ?? 'http://127.0.0.1:5173';
const only = new Set(process.argv.slice(3));
const DAY = 864e5;
// Other designs in My designs (names only).
const listed = [
  { id: 'docs-2', name: 'Upload recipe photos', updatedAt: Date.now() - 36e5, components: 6 },
  { id: 'docs-3', name: 'Get approval', updatedAt: Date.now() - DAY, components: 9 },
];

const tab = (page: Page, list: string, name: string) => page.getByRole('tablist', { name: list }).getByRole('tab', { name, exact: true }).click();
const select = (page: Page, id: string) => page.locator(`[data-node-id="${id}"]`).first().click({ position: { x: 8, y: 6 } });
const recipe = (extra: Partial<OpenOptions> = {}): OpenOptions => ({ designs: [{ id: 'docs-recipe', design: recipeDesign(), components: 19 }], listed, ready: 'recipe-title', ...extra });

/** /own-tool answered here: the path in the picture is nobody's. */
const ownTool = (page: import('playwright-core').Page) => page.route(url => url.pathname === '/own-tool', route => route.fulfill({ json: { script: '/Users/you/formfetti/scripts/mcp.mjs', shared: [], components: [] } }));
const scenes: Record<string, (browser: Browser) => Promise<void>> = {
  // designing.md: Layers next to the canvas.
  async 'f02-layers'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await select(page, 'recipe-title');
    await side(page, 'Layers');
    await snap(page, out('f02-layers'));
  },
  // designing.md: the command palette.
  async 'f08-command-palette'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await page.getByRole('button', { name: 'Search components and commands' }).click();
    await snap(page, out('f08-command-palette'));
  },
  // tutorial.md: Preview → Studio on the 390 artboard.
  async 'f10-preview-studio-engine'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
    await page.getByRole('group', { name: 'Preview renders with' }).getByRole('button', { name: 'Studio' }).click();
    await page.getByRole('button', { name: /^Mobile artboard/ }).click();
    await snap(page, out('f10-preview-studio-engine'));
  },
  // tutorial.md: Preview → Constellation (Cosmos drawn by the runner of the chosen Pega version).
  async 's-preview-recipe'(browser) {
    // Infinity 26.1: the Constellation preview then uses the 26.1 runner (npm run dev:runner26, or npm start).
    const page = await openStudio(browser, studio, recipe({ storage: { 'constellation-studio.pega': JSON.stringify({ server: 'https://pega.example.com', appPath: '/prweb', pegaVersion: '26.1', appAlias: 'recipe-app', useProxy: true, grant: 'client_credentials' }) } }));
    await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
    await page.getByRole('group', { name: 'Preview renders with' }).getByRole('button', { name: 'Constellation' }).click();
    await page.waitForTimeout(6000);
    await snap(page, out('s-preview-recipe'));
  },
  // developing.md: My work → Backups (a sample list; the real .studio-backups/ is never read or written).
  async 'f22-backups'(browser) {
    const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 36e5).toISOString();
    const backups = [0.1, 2, 4, 26, 50].map((hours, index) => ({ file: `backup-${index}.json`, at: at(hours), bytes: 180_000, designs: 3 - Math.min(index, 1) }));
    const page = await openStudio(browser, studio, recipe({ backups }));
    await page.locator('button.brand-mark').click();
    await page.waitForTimeout(500);
    await page.locator('.backup-panel').scrollIntoViewIfNeeded();
    await snap(page, out('f22-backups'));
  },
  // sharing.md: My work → Team folder with something to save, to get and to decide (a made-up folder; nothing is read or written).
  async 'team-folder'(browser) {
    const { contentHash, shared } = await import('../src/team-folder.ts');
    const named = (name: string, title = name) => { const design = recipeDesign(); design.name = name; design.root.children[0] = { ...design.root.children[0], text: title }; return design; };
    const file = (id: string, design: ReturnType<typeof named>) => ({ file: `designs/${design.name.toLowerCase().replaceAll(' ', '-')}.json`, id, kind: 'design', name: design.name, data: shared('design', design), sha: id });
    const hash = (design: ReturnType<typeof named>) => contentHash('design', shared('design', design));
    const folder = '/Users/you/projects/claims/formfetti';
    const mine = { capture: named('Recipe capture'), review: named('Recipe review', 'Review the recipe'), approval: named('Recipe approval', 'Approve this recipe') };
    const before = { review: named('Recipe review', 'Review'), approval: named('Recipe approval', 'Approval') };
    const page = await openStudio(browser, studio, {
      designs: [{ id: 'docs-capture', design: mine.capture }, { id: 'docs-review', design: mine.review }, { id: 'docs-approval', design: mine.approval }], ready: mine.capture.root.children[1].id,
      teamFolder: { state: 'on', folder, problems: [], items: [file('docs-review', before.review), file('docs-approval', named('Recipe approval', 'Ready to approve?')), file('docs-request', named('Recipe request')), file('docs-collection', named('Recipe collection'))] },
      storage: { 'constellation-studio.team-folder.v1': JSON.stringify({ folder, items: { 'docs-review': hash(before.review), 'docs-approval': hash(before.approval) } }) },
    });
    await page.locator('button.brand-mark').click();
    const panel = page.locator('.team-folder');
    await panel.getByText('To decide', { exact: false }).first().waitFor();
    await panel.evaluate(element => element.scrollIntoView({ block: 'end' }));
    await snap(page, out('team-folder'));
  },
  // designing-ai-and-sharing.md: My work → New → From your AI tool, with the example in screens/ (the folder is answered here).
  async 'own-ai-screen'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await ownTool(page);
    await page.route(url => url.pathname === '/screen-folder', route => route.fulfill({ json: { more: 0, files: [{ file: 'report-a-leak.json', at: Date.now(), value: JSON.parse(readFileSync('screens/examples/report-a-leak.json', 'utf8')) }] } }));
    await page.getByRole('button', { name: /My work/ }).first().click();
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByRole('button', { name: 'From your AI tool' }).click();
    await page.locator('.own-screen').waitFor(); await page.getByText('Connect your tool, once').click();
    await snap(page, out('own-ai-screen'));
  },
  // designing-ai-and-sharing.md: My work → New → From Figma with a made-up frame (the answer is given here: no token, no request).
  async 'from-figma'(browser) {
    const { figmaScreen } = await import('../src/figma-screen.ts'), { LIBRARY } = await import('./figma-sample.ts');
    const page = await openStudio(browser, studio, recipe({ viewport: { width: 1280, height: 900 } }));
    await page.route(url => url.pathname === '/figma', route => route.fulfill({ json: figmaScreen(LIBRARY) }));
    await page.getByRole('button', { name: /My work/ }).first().click();
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByRole('button', { name: 'From Figma' }).click();
    await page.getByLabel('Link to the frame').fill('https://www.figma.com/design/AbCdEf123456/Repairs?node-id=12-345');
    await page.getByLabel('Figma access token').fill('figd_made_up_for_this_picture');
    await page.getByRole('button', { name: 'Read the frame' }).click();
    await page.getByRole('button', { name: 'Open as new design' }).waitFor();
    await snap(page, out('from-figma'));
  },
  // designing-ai-and-sharing.md: AI → Your tool with a change to look at (the folder is answered here).
  async 'own-ai-change'(browser) {
    const { changeFile, designStamp } = await import('../src/screen-change.ts');
    const { readScreen } = await import('../src/screen-file.ts');
    const design = readScreen(JSON.parse(readFileSync('screens/examples/report-a-leak.json', 'utf8'))).design!;
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-leak', design, components: 12 }], listed, ready: design.root.children[0].id, viewport: { width: 1440, height: 1000 } });
    let answer: object = { folder: '' };
    await ownTool(page);
    await page.route(url => url.pathname === '/screen-folder/change', async route => {
      if (route.request().method() === 'POST') {
        const sent = route.request().postDataJSON().design, value = changeFile(sent) as { parts: Record<string, unknown>[] };
        value.parts.push({ kind: 'card', name: 'When we can come', children: [{ kind: 'heading', variant: 'section', text: 'When we can come' }, { kind: 'date', text: 'A day that suits you', detail: '', property: 'VisitDate', required: true }] });
        answer = { folder: 'screens/mine/changes/report-a-leak-1a2b3c4d', stamp: designStamp(sent), value };
      }
      await route.fulfill({ json: answer });
    });
    await page.keyboard.press('Meta+k'); await page.locator('.palette input').fill('AI settings');
    await page.locator('.palette-results button, .palette-results [role=option]').first().click(); await page.locator('#ai-tab-own').click();
    await page.getByRole('button', { name: 'Share this design' }).click();
    const use = page.getByRole('button', { name: 'Use this change' }); await use.waitFor(); await use.scrollIntoViewIfNeeded();
    await snap(page, out('own-ai-change'));
  },
  // case-flows.md: Redesign → Lay out every screen with your own AI tool, with a finished plan (the sample
  // claim and the example in redesigns/; the folder is answered in the page, nothing is written).
  async 'own-ai-tool'(browser) {
    const plan = JSON.parse(readFileSync('redesigns/examples/motor-claim/plan.json', 'utf8'));
    const page = await openStudio(browser, studio, recipe({ viewport: { width: 1440, height: 1000 } }));
    const folder = 'redesigns/mine/motor-claim-sample-1a2b3c4d';
    let brief: unknown;
    await ownTool(page);
    await page.route(url => url.pathname === '/redesign-folder', route => {
      if (route.request().method() === 'POST') { brief = route.request().postDataJSON().brief; return route.fulfill({ json: { folder } }); }
      return route.fulfill({ json: brief ? { folder, brief, plan } : { folder: '' } });
    });
    await page.keyboard.press('Meta+k');
    await page.waitForTimeout(400);
    await page.keyboard.type('sample claim');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    await page.locator('.journey-step', { hasText: 'Redesign' }).first().click();
    await page.getByText('Lay out every screen with your own AI tool').click();
    await page.getByRole('button', { name: /^Share the brief/ }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Look for the plan' }).click();
    await page.getByText('Use its section names').click();
    await page.locator('.own-tool').evaluate(element => element.scrollIntoView());
    await snap(page, out('own-ai-tool'));
  },
  // case-flows.md: All case types together, with three made-up case types (two as recorded, one redesigned).
  async 'all-case-types'(browser) {
    const { buildSample } = await import('../src/sample-case.ts');
    const storage: Record<string, string> = {};
    const flows = ['Motor claim', 'Complaint', 'Vehicle inspection'].map((name, at) => {
      const flow = buildSample(name, design => { const id = `docs-app-${Object.keys(storage).length}`; storage[`constellation-studio.design.${id}`] = JSON.stringify({ ...design, sample: undefined }); return id; });
      delete flow.sample;
      if (!at) for (const stage of flow.stages) for (const step of stage.steps) step.redesignId = step.designId;
      return { ...flow, caseTypeID: `MyOrg-Claims-Work-${name.replaceAll(' ', '')}` };
    });
    const page = await openStudio(browser, studio, recipe({ storage: { ...storage, 'constellation-studio.flows.v1': JSON.stringify(flows) } }));
    await page.keyboard.press('Meta+k');
    await page.locator('.palette input').fill('all case types together');
    await page.locator('.palette-results button, .palette-results [role=option]').first().click();
    await page.locator('.application-redesign').waitFor();
    await snap(page, out('all-case-types'));
  },
  // tutorial.md: a screen as recorded from Pega, open from My designs.
  async '07-recorded-screen'(browser) {
    const design = recordedDesign();
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-recorded', design, components: 19 }, { id: 'docs-recipe', design: recipeDesign(), components: 19 }], listed, ready: design.root.children[0].id });
    await side(page, 'Designs');
    await snap(page, out('07-recorded-screen'));
  },
  // tutorial.md, designing.md: the AI's review decision panel (Pega's own Approve / Reject actions), checked.
  async 'ai-pega-rules'(browser) {
    const design = reviewDesign();
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-review', design, components: 14 }], listed, ready: 'decision' });
    await select(page, 'decision');
    await snap(page, out('ai-pega-rules'));
  },

  // tutorial-app.md, tutorial.md: the App pages of a case flow (App shell, Home, Case page) on the canvas.
  async 'app-02-app-shell'(browser) {
    const page = await openApp(browser, 'shell');
    await select(page, 'docs-appnav');
    await snap(page, out('app-02-app-shell'));
  },
  async 'app-03-shell-style'(browser) {
    const page = await openApp(browser, 'shell');
    await side(page, 'Look');
    await tab(page, 'Look', 'Style');
    for (const name of [/^Background and gradient/, /^Motion/]) { const head = page.getByRole('button', { name }).first(); if (await head.getAttribute('aria-expanded') !== 'true') await head.click(); }
    await page.locator('.look-panel, .library-panel').getByRole('button', { name: /^Motion/ }).first().scrollIntoViewIfNeeded().catch(() => {});
    await snap(page, out('app-03-shell-style'));
  },
  async 'app-home-canvas'(browser) {
    const page = await openApp(browser, 'home');
    await snap(page, out('app-home-canvas'));
  },
  async 'app-04-case-page-fields'(browser) {
    const page = await openApp(browser, 'casePage');
    const details = page.locator('[data-node-id="docs-details"]');
    await details.scrollIntoViewIfNeeded();
    await details.click({ position: { x: 8, y: 6 } });
    await snap(page, out('app-04-case-page-fields'));
  },

  // designing.md: the level marks in the palette, the legend's ⓘ open.
  async 'part-levels-palette'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await everything(page);
    await tab(page, 'Insert', 'Parts');
    await page.getByRole('button', { name: 'What Pega, Custom, App only and Mockup mean' }).click();
    await snap(page, out('part-levels-palette'));
  },
  // designing.md, tutorial-demo.md: Themes → Kit → Use in Pega.
  async 'use-in-pega-panel'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await side(page, 'Look');
    await tab(page, 'Look', 'Kit');
    const panel = page.getByRole('region', { name: 'Use in Pega' });
    await panel.scrollIntoViewIfNeeded();
    await page.mouse.move(720, 880);
    await snap(page, out('use-in-pega-panel'));
    await snap(page, out('demo-use-in-pega'));
  },
  // designing.md: Behaviour → Rules with a condition of two lines in a group.
  async 'rules-editor'(browser) {
    const design = recipeDesign();
    const basics = design.root.children.find(item => item.id === 'basics')!;
    basics.children.push(node('textarea', {
      id: 'chef-notes', name: 'Chef notes', text: 'Chef notes', property: 'ChefNotes', detail: '', helper: 'Tips for a hard or long recipe',
      rules: { visible: { match: 'all', when: [{ match: 'any', when: [{ property: 'Difficulty', op: 'is', value: 'Hard' }, { property: 'EstimatedCookingTime', op: 'gt', value: '60' }] }] } },
    }));
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-recipe', design, components: 20 }], listed, ready: 'chef-notes' });
    await page.locator('[data-node-id="chef-notes"]').scrollIntoViewIfNeeded();
    await select(page, 'chef-notes');
    await section(page, 'Rules');
    await page.locator('.rule-sentences').scrollIntoViewIfNeeded();
    await snap(page, out('rules-editor'));
  },
  // designing.md: Data tab → Data source of a table (no Pega: the canvas keeps its sample rows until Live data).
  async 'data-source-panel'(browser) {
    const design = recipeDesign();
    design.name = 'Recipe collection';
    design.root.children = [
      node('heading', { id: 'title', text: 'Recipe collection' }),
      node('datatable', {
        id: 'recipes', name: 'Recipes', text: 'Recipes', detail: 'Recipe, Cuisine, Difficulty, Cooking time\nLemon ricotta pasta, Italian, Easy, 25\nGreen curry, Thai, Medium, 40\nDal tadka, Indian, Easy, 35\nMole poblano, Mexican, Hard, 180',
        source: { dataPage: 'D_RecipeList', parameters: '{"CuisineType":"@P .CuisineType"}', fields: ['RecipeTitle', 'CuisineType', 'DifficultyLevel', 'EstimatedCookingTime'], labels: ['Recipe', 'Cuisine', 'Difficulty', 'Cooking time'], limit: 10, aggregate: 'count' },
      }),
    ];
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-collection', design, components: 2 }], listed, ready: 'recipes' });
    await select(page, 'recipes');
    await section(page, 'Data');
    await snap(page, out('data-source-panel'));
  },
  // exports.md: the Export dialog's four choices and the React app's files.
  async 'export-dialog'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await publish(page, 'As an app or code');
    await page.getByText(/^Look at the files/).click();
    await snap(page, out('export-dialog'));
  },
  // your-components.md: My work → Components → New component (the empty dialog; building needs an AI key).
  async 'custom-component-dialog'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await page.locator('button.brand-mark').click();
    await page.getByRole('tab', { name: /^Components/ }).click();
    await page.getByRole('button', { name: 'New component' }).click();
    await snap(page, out('custom-component-dialog'));
  },
  // getting-started.md: Connect to Pega filled in with sample values (nothing is sent).
  async 'connect-dialog'(browser) {
    const page = await openStudio(browser, studio, recipe({ viewport: { width: 1440, height: 1200 } }));
    await page.getByRole('button', { name: /Connect to Pega/ }).first().click();
    const fill = async (label: string, value: string) => { await page.getByLabel(label, { exact: true }).first().fill(value); };
    const choose = (label: string, value: string) => page.locator('label.field-label', { hasText: label }).locator('select').first().selectOption(value);
    await fill('Pega server URL', 'https://pega.example.com');
    await page.getByText(/^More options/).last().click();
    await page.getByText(/^Run in Pega · /).click();
    await choose('Pega Infinity version', '26.1.1');
    await page.getByRole('button', { name: 'Client credentials', exact: true }).click();
    await fill('Application path', '/prweb');
    await fill('Client ID', 'SAMPLE-CLIENT-ID');
    await fill('Client secret', 'sample-secret');
    await fill('Application alias', 'recipe-app');
    await fill('SDK client ID (auth code + PKCE)', 'SAMPLE-SDK-CLIENT-ID');
    await page.mouse.move(720, 1180);
    await snap(page, out('connect-dialog'));
  },
  // publishing.md: Export as DX component (the "Publishes as" line, level counts, guardrail line).
  async 'publish-publishes-as'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await select(page, 'basics');
    await page.locator('.inspector-panel button.inspector-export').click();
    await snap(page, out('publish-publishes-as'), page.locator('.modal').first());
  },
  // publishing.md: the Publish dialog (Pega fields mode, what gets published, Also publish as…, Look in Pega).
  async 'pub-01-pega-fields-dialog'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await publish(page, 'To Pega');
    await snap(page, out('publish-sheet-checks'));
    await page.locator('.sheet-nav button', { hasText: 'Continue' }).click();
    await page.locator('summary', { hasText: 'What gets published' }).first().click();
    await snap(page, out('pub-01-pega-fields-dialog'));
    const also = page.locator('details').filter({ hasText: 'Also publish as…' }).first();
    if (!await also.evaluate(fold => (fold as HTMLDetailsElement).open)) await also.locator('summary').click();
    for (const box of await also.getByRole('checkbox').all()) await box.check();
    await also.scrollIntoViewIfNeeded();
    await snap(page, out('also-publish-as'), also);
    const look = page.locator('label.field-label', { hasText: 'Look in Pega' }).first();
    await look.scrollIntoViewIfNeeded();
    const top = (await page.locator('label.field-label', { hasText: 'Publishing mode' }).first().boundingBox())!;
    const note = (await page.getByText(/^Uses the application's colours, corners and font/).first().boundingBox())!;
    const modal = (await page.locator('.modal').first().boundingBox())!;
    await page.waitForTimeout(400);
    const image = await page.screenshot({ type: 'jpeg', quality: 86, clip: { x: modal.x + 16, y: top.y - 6, width: modal.width - 32, height: note.y + note.height - top.y + 14 } });
    (await import('node:fs')).writeFileSync(out('look-in-pega-select'), image);
    console.log('✓', out('look-in-pega-select'));
    await page.locator('.sheet-nav button', { hasText: 'Continue' }).click();
    await page.waitForTimeout(400);
    await page.mouse.move(720, 1180);
    await snap(page, out('publish-sheet-review'));
  },
  // tutorial-demo.md: the Checks panel with a finding and its Fix button.
  async 'demo-checks-panel'(browser) {
    const page = await openStudio(browser, studio, { ...recipe(), designs: [{ id: 'docs-recipe', design: withFindings(), components: 20 }] });
    await dock(page, 'Checks');
    await snap(page, out('demo-checks-panel'));
    await snap(page, out('f04-checks'));
  },
  // designing.md: the right-hand pane of a field: chips, its problems, then Basics · Data · Rules · Look.
  async 'pane-sections'(browser) {
    const page = await openStudio(browser, studio, { ...recipe(), designs: [{ id: 'docs-recipe', design: withFindings(), components: 20 }] });
    await select(page, 'servings-copy');
    await snap(page, out('pane-sections'), page.locator('.inspector-panel'), 86);
  },
  // designing.md: Simple (twenty parts as pictures) next to Everything (all parts, levels, Used lately).
  async 'simple-mode'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await tab(page, 'Insert', 'Parts');
    await snap(page, out('simple-mode'), page.locator('.library-panel'), 86);
  },
  // tutorial.md: DX workbench → API explorer (the catalogue; nothing is called).
  // designing.md: Share a clickable prototype.
  async 'share-dialog'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await publish(page, 'As a link');
    await snap(page, out('share-dialog'), page.locator('.modal').first());
  },
  // designing.md: a card reading one record of a data page (Data → Record source), with its sample record.
  async 'record-source-panel'(browser) {
    const design = recipeDesign();
    design.name = 'Recipe card';
    design.root.children = [
      node('heading', { id: 'title', text: 'Recipe of the week' }),
      node('card', { id: 'recipe-card', name: 'Selected recipe', record: { dataPage: 'D_Recipe', mode: 'single', parameters: '{"pyGUID": "@P .SelectedRecipe"}', limit: 10, sample: '{"RecipeName": "Rustic Tuscan bean soup", "CuisineType": "Italian", "RecipeRating": 5}' } as never }, [
        node('heading', { id: 'recipe-name', text: '{.RecipeName}' }),
        node('text', { id: 'recipe-line', text: 'Cuisine {.CuisineType} · rated {.RecipeRating} of 5' }),
      ]),
    ];
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-card', design, components: 4 }], listed, ready: 'recipe-card' });
    await select(page, 'recipe-card');
    await section(page, 'Data');
    await snap(page, out('record-source-panel'));
  },
  // your-components.md: Insert → Yours with a component approved and one waiting for approval.
  async 'library-approval'(browser) {
    const { CUSTOM_FORMAT, parseCustom } = await import('../src/custom-components.ts');
    const make = (name: string, label: string) => parseCustom({ format: CUSTOM_FORMAT, name, kind: 'react', settings: [{ key: 'label', label: 'Label', type: 'text', default: label }], code: "import * as React from 'react';\nimport type { StudioComponentProps } from './studio-component';\nexport default function Component({ settings }: StudioComponentProps) {\n  return <div className=\"score\">{String(settings.label ?? '')}</div>;\n}\n" });
    const meter = make('Difficulty meter', 'Difficulty'), tile = make('Score tile', 'Score');
    const library = [
      { id: meter.id, draft: meter, approved: meter, decision: { status: 'approved', revision: 1 }, updatedAt: Date.now() - DAY },
      { id: tile.id, draft: tile, updatedAt: Date.now() - 36e5 },
    ];
    const page = await openStudio(browser, studio, recipe({ storage: { 'constellation-studio.library.v1': JSON.stringify(library) } }));
    await tab(page, 'Insert', 'Yours');
    await page.waitForTimeout(400);
    await snap(page, out('library-approval'), page.locator('.library-panel'), 86);
  },
  // tutorial-demo.md: a toggle group named Dietary category matches Pega's .DietaryCategory from its label. The studio's
  // saved list of a server's properties (names only) is stored for a sample server; nothing is sent anywhere.
  async 'demo-property-match'(browser) {
    const design = recipeDesign();
    design.name = 'Dietary preferences';
    design.root.children = [node('heading', { id: 'title', text: 'Dietary preferences' }), node('togglegroup', { id: 'diet', name: 'Dietary category', text: 'Dietary category', property: 'DietaryCategory', detail: 'Vegetarian\nVegan\nGluten free\nDairy free\nNo specific category' })];
    const config = { server: 'https://pega.example.com', appPath: '/prweb', pegaVersion: '26.1', appAlias: 'recipe-app', useProxy: true, grant: 'client_credentials' };
    const catalog = { server: 'https://pega.example.com/prweb', loadedAt: Date.now() - 6e4, dataPages: [], properties: [
      { id: 'DietaryCategory', label: 'Dietary category', type: 'Text', caseTypes: ['Recipe Capture'], options: ['Vegetarian', 'Vegan', 'Gluten free', 'Dairy free', 'No specific category'] },
      { id: 'RecipeTitle', label: 'Recipe title', type: 'Text', caseTypes: ['Recipe Capture'] },
    ] };
    const page = await openStudio(browser, studio, { designs: [{ id: 'docs-diet', design, components: 2 }], listed, ready: 'diet', storage: { 'constellation-studio.pega': JSON.stringify(config), 'constellation-studio.catalog.https://pega.example.com/prweb': JSON.stringify(catalog) } });
    await select(page, 'diet');
    await section(page, 'Data');
    await snap(page, out('demo-property-match'));
  },
  async 'f20-api-explorer'(browser) {
    const page = await openStudio(browser, studio, recipe());
    await dock(page, 'API');
    await page.getByRole('button', { name: 'API explorer' }).or(page.getByRole('tab', { name: 'API explorer' })).first().click();
    await snap(page, out('f20-api-explorer'));
  },
};

/** The recipe screen with two findings to show checks: a second field on .Servings (should fix) and a field without a
 *  label (must fix). */
function withFindings() {
  const design = recipeDesign();
  const basics = design.root.children.find(item => item.id === 'basics')!;
  basics.children.push(node('input', { id: 'servings-copy', name: 'Servings', text: 'Servings', property: 'Servings', required: true }));
  basics.children.push(node('input', { id: 'no-label', name: 'Field', text: '', property: 'ChefNote' }));
  return design;
}

/** The studio with a case flow's three App pages stored, one of them open. */
async function openApp(browser: Browser, open: 'home' | 'casePage' | 'shell') {
  const shell = appPage('shell'), home = appPage('home'), casePage = appPage('casePage');
  shell.root.children[0].id = 'docs-appnav';
  const details = casePage.root.children.flatMap(child => child.kind === 'card' ? child.children : []).find(child => child.kind === 'details');
  if (details) details.id = 'docs-details';
  const designs = { shell: { id: 'docs-shell', design: shell }, home: { id: 'docs-home', design: home }, casePage: { id: 'docs-case', design: casePage } };
  const ordered = [designs[open], ...Object.values(designs).filter(item => item !== designs[open])];
  return openStudio(browser, studio, {
    designs: ordered.map(item => ({ ...item, components: 12 })), listed,
    storage: { 'constellation-studio.flows.v1': JSON.stringify(appFlow({ home: 'docs-home', casePage: 'docs-case', shell: 'docs-shell' })) },
    ready: designs[open].design.root.children[0].id,
  });
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [name, scene] of Object.entries(scenes)) {
    if (only.size && !only.has(name)) continue;
    await scene(browser);
    for (const context of browser.contexts()) await context.close();
  }
} finally { await browser.close(); }
