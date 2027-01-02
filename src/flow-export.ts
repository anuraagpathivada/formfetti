// App on a Pega backend for a case flow: one generated view per designed step (from exportReactApp) plus a portal
// (portal-export.ts: Pega sign-in, worklist, my cases, create, case page, assignments with the designed screens) that
// works through the DX API; without a Pega server a click-through prototype. Pure; tested in flow.test.ts and built by
// `npm run verify:react`.
import type { HeadingPlace } from './heading-level.ts';
import { cleanSubmitLabel, cockpitChosen, flowSteps, matchStep } from './flow.ts';
import type { CaseFlow } from './flow.ts';
import type { RuleCondition } from './rules.ts';
import { OWN_FONTS, STUDIO_NODE_TS, exportReactApp } from './react-export.ts';
import { CHART_TS, GAUGE_TS, RICH_TS, STUDIO_CASE_TSX } from './runtime/studio-case-source.ts';
import { STUDIO_EDIT_TS } from './runtime/studio-edit-source.ts';
import { STUDIO_ACTIVE_TSX } from './runtime/studio-active-source.ts';
import { fieldLine } from './rich.ts';
import { commentText, createNode, flatten } from './studio.ts';
import { listDataPageOf } from './pega-catalog.ts';
import { OLD_SHELL_AREAS, SHELL_AREAS } from './sections.ts';
import { hostingFiles } from './hosting-export.ts';
import { PEGA_CLIENT_TS, PORTAL_CSS, portalAppSource } from './portal-export.ts';
import { STUDIO_RULES_TS } from './runtime/studio-rules-source.ts';
import { STUDIO_DATES_TS } from './runtime/studio-dates-source.ts';
import { CASE_COCKPIT_TSX, COCKPIT_TS } from './runtime/studio-cockpit-source.ts';
import { APP_PREFS_TSX } from './runtime/app-prefs-source.ts';
import { APP_PREFS_CSS } from './app-prefs-css.ts';
import { COCKPIT_CSS } from './cockpit.ts';
import { SHELL_CSS, shellLookOf } from './shells.ts';
import { hueCss } from './hue-palette.ts';
import { isShellFrame } from './shell-templates.ts';
import { STUDIO_ROUTES_TS } from './runtime/studio-routes-source.ts';
import type { Design, StudioNode } from './studio.ts';
import { resolveTheme, themeCss, themes } from './themes.ts';
import { fontImports, fontPackage, fontStacks, normalizeStyle, reactHooks, styleCss, styleWebFonts } from './style.ts';

/** The generated app's Vite config: DX API and the OAuth token call go through the dev proxy (no CORS setup in Pega). */
const VITE_CONFIG = `import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

${OWN_FONTS}export default defineConfig(({ mode }) => {
  // .env.local is not in process.env inside this file, so load it explicitly.
  const server = loadEnv(mode, process.cwd(), '').VITE_PEGA_SERVER?.replace(/\\/+$/, '');
  const prweb = server?.split('/app/')[0];
  return {
    plugins: [ownFonts, react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    server: server ? {
      proxy: {
        '/pega-api': { target: server, changeOrigin: true, secure: true, rewrite: (url: string) => url.replace(/^\\/pega-api/, '/api/application/v2') },
        '/pega-oauth': { target: prweb, changeOrigin: true, secure: true, rewrite: (url: string) => url.replace(/^\\/pega-oauth/, '/PRRestService/oauth2/v1') },
      },
    } : undefined,
  };
});
`;

/** The App navigation part of a design (its menu), if it has one. */
const findNav = (node: StudioNode): StudioNode | undefined => node.kind === 'appnav' ? node : node.children.map(findNav).find(Boolean);

/** The designs a flow's app is made of: its step screens, its App pages and the pages its App shell's menu opens
 *  ("page:<id>" items). loadDesign reads a stored design (missing ones are skipped). */
export function flowDesignIds(flow: CaseFlow, loadDesign: (id: string) => Design | undefined): string[] {
  const ids = [...flowSteps(flow).map(({ step }) => step.designId), flow.pages?.home, flow.pages?.casePage, flow.pages?.shell].filter((id): id is string => !!id);
  const shell = flow.pages?.shell ? loadDesign(flow.pages.shell) : undefined;
  const nav = shell ? findNav(shell.root) : undefined;
  for (const line of String(nav?.detail ?? '').split('\n')) {
    const [label = '', ...rest] = line.split('|');
    const target = rest.join('|').trim() || label.trim();
    if (/^page:/i.test(target)) ids.push(target.slice(5).trim());
  }
  return [...new Set(ids)];
}

export function exportFlowApp(flow: CaseFlow, designs: Record<string, Design>): Record<string, string> {
  const steps = flowSteps(flow).filter(({ step }) => step.designId && designs[step.designId]);
  if (!steps.length) throw new Error('Link a design to at least one step of this flow first.');
  const unique = [...new Set(steps.map(({ step }) => step.designId))];
  const component = (designId: string) => `Screen${unique.indexOf(designId) + 1}`;
  // One app for the union of libraries/providers/packages used by every screen.
  // The app's own pages designed in the studio (Home = My work, Case page, the shell with the menu); missing ones use
  // the built-in pages.
  const pageOf = (key: 'home' | 'casePage' | 'shell') => { const id = flow.pages?.[key]; return id && designs[id] ? id : ''; };
  const pages = { home: pageOf('home'), casePage: pageOf('casePage'), shell: pageOf('shell') };
  const pageIds = [pages.home, pages.casePage, pages.shell].filter(Boolean);
  // The shell's menu (its first App navigation) and its theme and style (colours, font, page transitions) for the whole
  // app; without a shell the first screen's theme and the built-in menu.
  const shellNav = pages.shell ? findNav(designs[pages.shell].root) : undefined;
  // Menu items that open a page you designed ("page:<design id>", App navigation → Menu items): each such design becomes
  // a page of the app at /page/<name>, drawn in the work area. The shipped menu names the page by that address name,
  // never by the studio's design id; an item whose design is not here is left out of the menu.
  const menuPages: { slug: string; id: string; component: string; title: string; visible?: RuleCondition }[] = [];
  const nav = shellNav && { ...shellNav, detail: String(shellNav.detail).split('\n').flatMap(line => {
    const [label = '', ...rest] = line.split('|');
    // The target as the runtime reads it (rich.ts, StudioCase.tsx AppNav): the text after "|", else the label.
    const target = (rest.join('|').trim() || label.trim());
    // A line that names a page anywhere but as its target ("page:<id> | work", "X | work | page:<id>") is not shipped:
    // a studio design id never reaches the app.
    if (!/^page:/i.test(target)) return /page:/i.test(line) ? [] : [line];
    // A line with the target only ("page:<id>") has no label of its own: the page's name is shown instead.
    const own = rest.join('|').trim() ? label.trim() : '';
    const id = target.slice(5).trim();
    // A page item ships only rewritten to a known page's address: never a studio design id.
    if (!Object.hasOwn(designs, id) || !designs[id]?.root || findNav(designs[id].root)) return [];
    const known = menuPages.find(entry => entry.id === id);
    if (known) return [`${own || designs[id].name.replace(/[|\n]/g, ' ')} | page:${known.slug}`];
    const base = (own || designs[id].name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '') || 'page';
    let slug = base;
    for (let n = 2; menuPages.some(entry => entry.slug === slug); n++) slug = `${base}-${n}`;
    // The page's own "Visible when" (its top part): the menu leaves the item out for whoever it does not hold for, e.g. a
    // dashboard for one access group (OperatorID.pyAccessGroup).
    const visible = designs[id].root.rules?.visible;
    menuPages.push({ slug, id, component: `MenuPage${menuPages.length + 1}`, title: own || designs[id].name, ...(visible?.when?.length ? { visible } : {}) });
    return [`${own || designs[id].name.replace(/[|\n]/g, ' ')} | page:${slug}`];
  }).join('\n') };
  for (const entry of menuPages) if (!pageIds.includes(entry.id)) pageIds.push(entry.id);
  // The shell's areas (named containers): "Top bar" over every page, "Right rail" beside an open case (Pega's Utilities).
  // Older shells name their areas "Top bar" / "Right rail" anywhere in the tree; the Work Portal frame (shell-templates)
  // names them "Header" / "Right pane" as its direct children, and only there do those names count, so an older shell
  // with a container called "Header" does not gain a top bar.
  const areaOf = (name: RegExp) => {
    if (!pages.shell) return undefined;
    const root = designs[pages.shell].root;
    if (isShellFrame(root)) return root.children.find(child => name.test(child.name.trim()) && child.children.length);
    const old = name === SHELL_AREAS.top ? OLD_SHELL_AREAS.top : OLD_SHELL_AREAS.rail;
    const find = (node: StudioNode): StudioNode | undefined => old.test(node.name.trim()) && node.children.length ? node : node.children.map(find).find(Boolean);
    return find(root);
  };
  const topBar = areaOf(SHELL_AREAS.top);
  const rail = areaOf(SHELL_AREAS.rail);
  const first = pages.shell ? designs[pages.shell] : designs[unique[0]];
  // Properties the case page's case summary and details name ("Label | Sample | .Property"), read for the open case.
  const all = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(all)];
  const caseFields = pages.casePage ? [...new Set(all(designs[pages.casePage].root).filter(node => node.kind === 'casesummary' || node.kind === 'details')
    .flatMap(node => node.detail.split('\n').map(line => fieldLine(line).property.replace(/^\./, '')).filter(Boolean)))] : [];
  // Each design keeps its own default component library inside the combined one (its nodes would otherwise take the
  // shell's), so the app gets every library's packages and providers.
  // The combined design only gathers packages and providers, and it must pass parseDesign's "unique identifiers" check:
  // designs made by Redesign case type share container ids (rd-root, rd-row-1, …) and a duplicated design keeps its
  // source's ids (live 2026-12-20: two redesigned screens of one flow stopped Export app). An id already used by an
  // earlier design gets that design's number; other ids stay as they are, so CSS named after an id (free canvases) still
  // matches. Each screen's own component is written from its own design, ids unchanged.
  const usedIds = new Set<string>();
  const withLibrary = (node: StudioNode, library: Design['library'], index: number): StudioNode => {
    let id = node.id;
    if (usedIds.has(id)) { let n = 1; id = `${node.id}-d${index}`; while (usedIds.has(id)) id = `${node.id}-d${index}-${n++}`; }
    usedIds.add(id);
    return { ...node, id, library: node.library || library, children: node.children.map(child => withLibrary(child, library, index)) };
  };
  // Your own components of every screen and page (the app's custom-components.ts and src/custom/ are written from these).
  const custom = Object.assign({}, ...[...unique, ...pageIds].map(id => designs[id].custom ?? {})) as NonNullable<Design['custom']>;
  const combined: Design = { ...first, name: flow.name, ...(Object.keys(custom).length ? { custom } : {}), root: { ...createNode('column'), children: [...unique, ...pageIds].map((id, index) => withLibrary(designs[id].root, designs[id].library, index + 1)) } };
  const base = exportReactApp(combined);
  // The artboard's page height is a canvas setting: in the app a screen is as tall as its content, so actions stay close.
  // A design as a component of the app (a step screen or a page): same libraries and theme, the signed-in user's token
  // for bound data (read when the module loads, after sign-in), the shared runtimes one folder up.
  // A screen or page whose design has a look of its own (another kit: colours, font, style) keeps it inside its own
  // wrapper; the app around it takes the shell's (else the first screen's). Live 2026-12-11, Motor Claims: the
  // redesigned Record Repair Estimate (Fintech indigo, Inter) showed in the recorded first screen's purple and system font.
  // With an App shell, the Home and Case page take the shell's look: the studio draws them so and its Look panel sends
  // their look to the shell (appShellOf, LookPanel). Live 2026-12-20 (Harbourline Motor): the home page kept its own
  // untouched default theme in the app (purple #7c5cc4, system font) beside the shell's Fintech indigo.
  // The step screens too (known issue 2026-12-20): the canvas draws every screen of a flow with an App shell in the
  // shell's look (appShellOf), so the app does the same; a look of their own counts only without a shell.
  const looks = (pages.shell ? [] : [...unique, pages.home, pages.casePage]).filter(id => id && JSON.stringify(designs[id].theme) !== JSON.stringify(first.theme));
  const lookClass = (id: string) => looks.includes(id) ? `studio-look-${looks.indexOf(id) + 1}` : '';
  const lookCss = looks.map(id => {
    const theme = designs[id].theme, style = normalizeStyle(theme.style), scope = `.${lookClass(id)}`;
    const own = styleCss(theme.style, resolveTheme(theme), { ...reactHooks, scope, enter: '', screen: '' });
    return [themeCss(theme, scope), `${scope} { background: var(--background); color: var(--foreground); font-family: ${fontStacks[style.font] || 'system-ui, sans-serif'}; }`, own].filter(Boolean).join('\n');
  }).join('\n');
  const lookFonts = [...new Set(looks.flatMap(id => styleWebFonts(normalizeStyle(designs[id].theme.style))))].filter(id => !styleWebFonts(normalizeStyle(first.theme.style)).includes(id));
  const asComponent = (id: string, name: string) => {
    const source = asDesign({ ...designs[id], root: { ...designs[id].root, height: 0 } }, name, id === pages.home || menuPages.some(entry => entry.id === id) ? 'page' : 'step');
    // A dark screen in a light app takes shadcn's .dark class with its look (dark: variants follow the class).
    const darkLook = !!themes.find(theme => theme.id === designs[id].theme.theme)?.dark && !themes.find(theme => theme.id === first.theme.theme)?.dark;
    return lookClass(id) ? source.replace('<div className="studio-view">', `<div className="studio-view ${lookClass(id)}${darkLook ? ' dark' : ''}">`).replace(", look: '' };", `, look: '${lookClass(id)}${darkLook ? ' dark' : ''}' };`) : source;
  };
  function asDesign(design: Design, name: string, place: HeadingPlace = 'step') { return exportReactApp(design, place)['src/StudioView.tsx']
    .replace('export default function StudioView(', `export default function ${name}(`)
    // The screen sits one folder below the files it shares (the studio's runtimes, your own components).
    .replace(/^(import .*from ')\.\//gm, '$1../')
    .replace('const token = import.meta.env.DEV ? import.meta.env.VITE_PEGA_TOKEN as string | undefined : undefined;', "import { currentToken } from '../pega';\nconst token = currentToken() || undefined;"); }
  const screens: Record<string, string> = Object.fromEntries(unique.map(id => [`src/screens/${component(id)}.tsx`, asComponent(id, component(id))]));
  if (pages.home) screens['src/pages/Home.tsx'] = asComponent(pages.home, 'HomePage');
  if (pages.casePage) screens['src/pages/CaseView.tsx'] = asComponent(pages.casePage, 'CaseView');
  for (const entry of menuPages) screens[`src/pages/${entry.component}.tsx`] = asComponent(entry.id, entry.component);
  const area = (node: StudioNode, name: string) => asDesign({ ...designs[pages.shell], root: { ...node, height: 0 } }, name);
  if (topBar) screens['src/pages/TopBar.tsx'] = area(topBar, 'TopBar');
  if (rail) screens['src/pages/RightRail.tsx'] = area(rail, 'RightRail');
  const runtime = Object.values(screens).some(source => source.includes("'../StudioData'"));
  const designed = new Set(steps.map(({ step }) => step.id));
  const meta = flowSteps(flow).flatMap(({ stage, step }) => {
    // App pages → Step buttons: the step's own Submit words and whether "Back to the case" shows (exported app only).
    // A step without a design (screen '') is listed only for its buttons: the app draws Pega's fields on it.
    const submitLabel = cleanSubmitLabel(step.submitLabel);
    if (!designed.has(step.id) && !submitLabel && step.hideBack !== true) return [];
    return { id: step.id, name: step.name, kind: step.kind, stage: stage.name, actionId: step.actionId, viewId: step.viewId, screen: designed.has(step.id) ? component(step.designId) : '', ...(submitLabel ? { submitLabel } : {}), ...(step.hideBack === true ? { hideBack: true } : {}) };
  });
  // The built-in case page: the Case cockpit when the flow chose it (new flows do), else the classic page as before
  // (flows saved before the cockpit have no layout); a designed case page replaces both.
  const cockpit = !pages.casePage && cockpitChosen(flow) ? { ...(flow.casePage?.title?.trim() ? { title: flow.casePage.title.trim() } : {}), ...(flow.casePage?.fields?.trim() ? { fields: flow.casePage.fields } : {}) } : undefined;
  const caseList = flow.caseTypeID ? listDataPageOf({ id: flow.caseTypeID, name: flow.name }) : 'D_pyMyWorkList';
  // The look: the built-in shell's, or the one chosen over a designed App shell (Classic there = the design's own
  // colours). A designed shell keeps its own menu; the look sets the app's colours (src/shells.ts).
  const chosenLook = pages.shell ? flow.shellDesignLook : flow.shellLook;
  // A kit chosen as the look (flow.lookKit): its theme on :root[data-shell="kit"], like the six looks.
  const chosenKit = pages.shell ? flow.designLookKit : flow.lookKit;
  const kitLook = chosenLook === 'kit' && chosenKit ? chosenKit : undefined;
  // One colour (flow.shellHue): light and dark palettes made from the hue, on :root[data-shell="hue"].
  const hueLook = chosenLook === 'hue' && flow.shellHue ? flow.shellHue : undefined;
  const look = kitLook ? 'kit' : hueLook ? 'hue' : shellLookOf(chosenLook);
  // The kit's web font is installed like a screen look's (lookFonts), unless the app's own theme has it already.
  if (kitLook) for (const id of styleWebFonts(normalizeStyle(kitLook.theme.style))) if (!lookFonts.includes(id) && !styleWebFonts(normalizeStyle(first.theme.style)).includes(id)) lookFonts.push(id);
  // The kit's name stays out of the CSS (a name from a shared space could close a comment).
  const kitCss = kitLook ? `\n/* The app's look: one of your kits (App pages → App shell). */\n${themeCss(kitLook.theme, ':root[data-shell="kit"]')}\n:root[data-shell="kit"] body { background: var(--background); color: var(--foreground); font-family: ${fontStacks[normalizeStyle(kitLook.theme.style).font] || 'system-ui, sans-serif'}; }\n` : '';
  const app = portalAppSource({ name: flow.name, caseTypeID: flow.caseTypeID, stages: flow.stages.filter(stage => stage.steps.length).map(stage => stage.name) }, meta, unique.map(component), caseList, commentText(flow.name), { home: !!pages.home, casePage: !!pages.casePage, nav, caseFields, topBar: !!topBar, rail: !!rail, cockpit, ...(rail ? { inPane: { attachments: flatten(rail).some(node => node.kind === 'attachments'), pulse: flatten(rail).some(node => node.kind === 'pulse') } } : {}), look, ...(flow.brand && !pages.shell ? { brand: { ...(flow.brand.name ? { name: flow.brand.name } : {}), ...(flow.brand.logo ? { logo: flow.brand.logo } : {}) } } : {}), lookDark: kitLook ? !!themes.find(item => item.id === kitLook.theme.theme)?.dark : look === 'dusk', baseDark: !!themes.find(item => item.id === first.theme.theme)?.dark, menuPages: menuPages.map(({ slug, component, title, visible }) => ({ slug, component, title, ...(visible ? { visible } : {}) })) });
  const css = `
/* Case flow shell (prototype) */
.studio-flow { max-width: 1100px; margin: 0 auto; padding: 24px 16px 48px; display: grid; gap: 20px; }
.studio-flow-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; }
.studio-flow-head ol { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; flex: 1; }
.studio-flow-head li { padding: 4px 12px; border-radius: 999px; background: var(--muted); color: var(--muted-foreground); font-size: 13px; }
.studio-flow-head li.current { background: var(--primary); color: var(--primary-foreground); }
.studio-flow-head > span { font-size: 13px; color: var(--muted-foreground); }
.studio-flow-actions { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
.studio-flow-actions button { height: 38px; padding: 0 18px; border-radius: var(--radius); border: 1px solid var(--border); background: var(--primary); color: var(--primary-foreground); font: inherit; cursor: pointer; }
.studio-flow-actions button:disabled { opacity: .5; cursor: not-allowed; }
.studio-flow-error { margin: 0; padding: 10px 12px; border-radius: 8px; background: #fef2f2; color: #b91c1c; white-space: pre-wrap; }
.studio-flow-note { color: var(--muted-foreground); }
${PORTAL_CSS}${cockpit ? COCKPIT_CSS : ''}${look !== 'classic' ? SHELL_CSS : ''}${kitCss}${hueLook ? hueCss(hueLook) : ''}${lookCss ? `\n/* Screens with a look of their own (their design's kit). */\n${lookCss}\n` : ''}${APP_PREFS_CSS}`;
  const files: Record<string, string> = {
    ...base,
    ...screens,
    'src/FlowApp.tsx': app,
    'src/main.tsx': base['src/main.tsx'].replace("import StudioView from './StudioView';", ["import FlowApp from './FlowApp';", ...lookFonts.flatMap(id => fontImports(id).map(file => `import '${file}';`))].join('\n')).replace(/<StudioView[^/]*\/>/, '<FlowApp />'),
    'src/index.css': `${base['src/index.css']}${css}`,
    'src/pega.ts': PEGA_CLIENT_TS,
    // The portal checks a step's fields on Submit with the shared rules (also a step without a designed screen).
    'src/rules.ts': STUDIO_RULES_TS,
    // Date-times in the signed-in user's Pega time zone (FlowApp sets it from pega.ts pegaTimeZone).
    'src/dates.ts': STUDIO_DATES_TS,
    // The Case cockpit (the built-in case page, App pages → Case page).
    ...(cockpit ? { 'src/cockpit.ts': COCKPIT_TS, 'src/CaseCockpit.tsx': CASE_COCKPIT_TSX } : {}),
    'src/AppPrefs.tsx': APP_PREFS_TSX,
    // Addresses: /case/<ID or key> and /assignment/<key> open that page, also after signing in (FlowApp startPage).
    'src/routes.ts': STUDIO_ROUTES_TS,
    // The live-case runtime: FlowApp reads the open case for every design with Pega widgets (its LiveCase type too).
    'src/StudioCase.tsx': STUDIO_CASE_TSX, 'src/StudioActive.tsx': STUDIO_ACTIVE_TSX, 'src/rich.ts': RICH_TS, 'src/chart.ts': CHART_TS, 'src/gauge.ts': GAUGE_TS, 'src/edit-widget.ts': STUDIO_EDIT_TS, 'src/studio.ts': STUDIO_NODE_TS,
    'vite.config.ts': VITE_CONFIG,
    '.env.example': [
      '# Pega Infinity server including the application path, e.g. https://pega.example.com/prweb/app/myapp',
      'VITE_PEGA_SERVER=',
      '# Public OAuth 2.0 client (authorization code + PKCE) registered in Pega with redirect URI http://localhost:5174/ (the studio uses 5173)',
      'VITE_PEGA_CLIENT_ID=',
      '# Development only, instead of signing in: an OAuth access token. Never commit it.',
      'VITE_PEGA_TOKEN=',
      // One comment line: a case type ID from an imported flow must not be able to start a new line (a new variable).
      `# Case type to create (default from the studio flow: ${flow.caseTypeID.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim() || 'not set'})`,
      'VITE_PEGA_CASE_TYPE=',
      `# List data page for "My cases" (empty: the default list data view Pega names for the case type in GET data_objects, else ${caseList})`,
      'VITE_PEGA_CASE_LIST=',
      '',
    ].join('\n'),
    'FLOW.json': JSON.stringify({ name: flow.name, caseTypeID: flow.caseTypeID, steps: meta }, null, 2),
    'README.md': `${base['README.md']}
## ${flow.name}: an app on a Pega backend

Pega runs the cases (stages, routing, validation, automation); this app is the front end. It has a worklist (\`D_pyMyWorkList\`), **My cases** (\`${caseList}\`), **New ${flow.name}**, a case page (${cockpit ? 'the Case cockpit: title, status, stage track with dates, what is waiting and with whom, history by day, attachments and Pulse; set up in the studio under App pages → Case page' : 'stages, what is waiting and with whom, history, Pulse'}) and each assignment shown with the screen designed in the studio for its step (matched by flow action, then view, then step name — see \`FLOW.json\`). Assignments without a designed screen say so; finish them in Pega.${pages.home || pages.casePage || pages.shell ? `

A step's screen also reads the case's own values: what Pega returns for the case, which is the properties of the case type's Summary view (\`pyCaseSummary\`; seen on Infinity 26.1.1). To show another case property on a step that does not hold it, add it to the case summary in App Studio. These values are only read, never sent with the step.

Pages designed in the studio (Case type → App pages): ${[pages.shell ? 'the menu, theme and page transitions (App shell, \`src/FlowApp.tsx\` \`NAV\`)' : '', pages.home ? 'Home (\`src/pages/Home.tsx\`)' : '', pages.casePage ? 'the case page (\`src/pages/CaseView.tsx\`)' : ''].filter(Boolean).join(', ')}. Their Pega widgets show live data from Pega (\`src/StudioCase.tsx\`); change them in the studio and export again rather than editing them here.` : ''}

1. In Pega, register a **public** OAuth 2.0 client (authorization code + PKCE) with redirect URI \`http://localhost:5174/\` (the studio itself uses 5173).
2. \`cp .env.example .env.local\`, set \`VITE_PEGA_SERVER\` (with the application path) and \`VITE_PEGA_CLIENT_ID\`.
3. \`npm run dev -- --port 5174 --strictPort\` (the port of your redirect URI) and **Sign in with Pega**. The token stays in the browser tab; calls go through the Vite proxy (no CORS setup needed).

**Links to a case or a task.** The address bar follows the page you are on, so it can be shared: \`/case/RC-1\` opens that case's page (a case ID of this app's case type; a case of another work pool needs its full key, e.g. \`/case/MYORG-APP-WORK%20RC-1\`) and \`/assignment/<assignment key>\` opens that task's screen. Opened before signing in, the app signs you in and then opens it. \`npm run dev\` serves these addresses; a production server must answer them with \`index.html\` (see HOSTING.md).

Date-times (steps, the worklist, history and Pulse) are shown in the signed-in user's Pega time zone, read from Pega after sign-in; without an answer, in the browser's time zone.

Without a server the app is a click-through prototype of the ${steps.length} designed screens. To put the app online, follow [HOSTING.md](HOSTING.md): it has a Dockerfile, a web server configuration with security headers, and the rules for any other web server.
`,
    ...hostingFiles(flow.name, /"ui:add"/.test(base['package.json'])),
  };
  delete files['src/StudioView.tsx'];
  if (!runtime) delete files['src/StudioData.tsx'];
  // Web fonts only a screen with its own look uses (the base app installs the shell's).
  if (lookFonts.length) {
    const pkg = JSON.parse(files['package.json']);
    for (const id of lookFonts) pkg.dependencies[fontPackage(id)] = '^5.3.0';
    files['package.json'] = JSON.stringify(pkg, null, 2);
  }
  return files;
}

/** For tests and the export dialog: assignment → step matching shared with the studio. */
export { matchStep };
