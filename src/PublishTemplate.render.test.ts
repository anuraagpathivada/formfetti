// B08 round 6: mounts the real PublishTemplate sheet in jsdom with a fake Pega (authoring list-rules and
// /publish-template). The sheet imports .tsx modules, which node's type stripping cannot load directly, so the test
// bundles the sheet once with esbuild (already installed for Vite) and evaluates it against a fresh DOM per scenario.
// jsdom is the studio's pinned devDependency (20.0.3, matching pega-runner).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// React 19's act() creates MessageChannel ports for flushing that Node keeps open; close them once the tests finish so
// the test process exits (the app itself does not run under node:test).
after(() => {
  for (const handle of (process as any)._getActiveHandles() as any[]) {
    if (handle?.constructor?.name === 'MessagePort') { try { handle.close(); } catch { /* already closed */ } }
  }
});
const require = createRequire(import.meta.url);
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const KEY = 'Studio_Forms_CustomerOverview';
const OTHER = 'Studio_Forms_Other';

/** jsdom for the render test (studio devDependency, pinned to pega-runner's 20.0.3). */
function jsdomConstructor(): new (html: string, options?: Record<string, unknown>) => { window: any } {
  return require('jsdom').JSDOM;
}

interface FakeCall { at: string; url: string; tool?: string; rule?: string; own?: string }
interface FakeState { inPega: Set<string>; authoring: 'ok' | 'down' | '500'; gate: Promise<void> | null; label: string; published: string[] }
interface SheetBundle {
  PublishTemplate: (props: Record<string, unknown>) => unknown;
  act: (callback: () => Promise<void> | void) => Promise<void>;
  createRoot: (container: Element) => { render(element: unknown): void; unmount(): void };
  createElement: (type: unknown, props: Record<string, unknown>) => unknown;
  Connect: { __setSession(client: unknown): void };
  Store: { recordPublish(key: string, record: Record<string, unknown>): unknown; rememberPublishMode(designId: string, mode: string): void };
  PegaClient: new (config: Record<string, unknown>, fetcher: typeof fetch) => { connected: boolean; authenticate(): Promise<void> };
  defaultPegaConfig(): Record<string, unknown>;
  keepLatest(designId: string, evidence: Record<string, unknown>): void;
  evidencePrint(design: unknown): string;
  createDesign(template?: string): any;
  createNode(kind: string): any;
  resolveTheme(theme: unknown): Record<string, string>;
}

let bundleSource: string | null = null;
async function sheetSource(): Promise<string> {
  if (bundleSource) return bundleSource;
  const esbuild = require('esbuild') as { build(options: Record<string, unknown>): Promise<{ outputFiles?: { text: string }[] }>; stop(): void };
  const source = `
    import { createRoot } from 'react-dom/client';
    import { act, createElement } from 'react';
    import { PublishTemplate } from './src/PublishTemplate';
    import * as Connect from './src/PegaConnect';
    import { createDesign, createNode } from './src/studio-model';
    import { resolveTheme } from './src/themes';
    import * as Store from './src/store';
    import { keepLatest } from './src/evidence-store';
    import { evidencePrint } from './src/evidence';
    import { PegaClient, defaultPegaConfig } from './src/pega';
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    export { keepLatest, evidencePrint, Store, act, createRoot, createElement, PublishTemplate, Connect, createDesign, createNode, resolveTheme, PegaClient, defaultPegaConfig };
  `;
  const built = await esbuild.build({
    stdin: { contents: source, resolveDir: root, loader: 'tsx', sourcefile: 'render-entry.tsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent',
    nodePaths: [path.join(root, 'node_modules')],
    loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.woff2': 'dataurl' },
    // Each scenario evaluates the bundle with its own env (the hosted setup chooses VITE_HOSTED at module load).
    define: { 'import.meta.env': 'globalThis.__STUDIO_ENV__' },
    plugins: [{
      name: 'test-session',
      setup(build: any) {
        build.onLoad({ filter: /PegaConnect\.tsx$/ }, (args: { path: string }) => ({
          contents: `${readFileSync(args.path, 'utf8')}\nexport function __setSession(c: any){ session = { client: c, caseTypes: [], caseType: "" } as any; }\n`,
          loader: 'tsx',
        }));
      },
    }],
  });
  esbuild.stop();
  bundleSource = built.outputFiles?.[0]?.text ?? '';
  if (!bundleSource) throw new Error('esbuild produced no bundle for PublishTemplate.render.test.ts');
  return bundleSource;
}

const empty = 'outcome: EMPTY\ntool: list-rules\nreturnedCount: 0\nemptyReason: NO_VISIBLE_RULES\n[api: 1 ms]';
const found = (name: string) => `outcome: SUCCESS\ntool: list-rules\nreturnedCount: 1\nresults[1]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n  "x",${name},null,Rule-UI-Component,null,CustomConstellation,"01-01-01",RULE-UI-COMPONENT X\n[api: 1 ms]`;

interface RenderEnv {
  w: any; calls: FakeCall[]; state: FakeState; B: SheetBundle;
  save: (file: string, value: unknown) => void;
}

function applyGlobals(w: any) {
  for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'Node', 'Element', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'DOMParser', 'HTMLInputElement', 'HTMLSelectElement', 'location', 'history', 'Blob']) {
    try { Object.defineProperty(globalThis, key, { value: w[key], configurable: true, writable: true }); } catch { /* already defined */ }
  }
  Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
  w.matchMedia = (globalThis as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
}

function fakeResponse(status: number, body: unknown, ok = status >= 200 && status < 300) {
  const text = JSON.stringify(body ?? {});
  return {
    ok, status, headers: { forEach() {} },
    json: async () => body ?? {}, text: async () => text,
  } as unknown as Response;
}

async function setupEnv(options: { inPega?: string[]; authoring?: FakeState['authoring']; storage?: Record<string, unknown>; records?: [string, Record<string, unknown>][]; hosted?: boolean } = {}): Promise<RenderEnv> {
  const JSDOM = jsdomConstructor();
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://127.0.0.1:5173/' });
  const w = dom.window;
  applyGlobals(w);
  const calls: FakeCall[] = [];
  const state: FakeState = { inPega: new Set(options.inPega ?? []), authoring: options.authoring ?? 'ok', gate: null, label: '', published: [] };
  const fetchImpl = async (url: string | URL | Request, init: Record<string, any> = {}) => {
    const address = String(url);
    let body: any = {};
    try { body = JSON.parse(init.body || '{}'); } catch { /* not JSON */ }
    if (address.includes('/pega-authoring/call') || address.endsWith('/call')) {
      calls.push({
        at: state.label, url: address, tool: body.name, rule: body.arguments?.ruleName ?? body.args?.ruleName,
        own: body.arguments?.ownership ?? body.args?.ownership,
      });
      if (state.gate) await state.gate;
      if (state.authoring === 'down') throw new TypeError('Failed to fetch');
      if (state.authoring === '500') return fakeResponse(500, { error: 'no tool' });
      const name = body.arguments?.ruleName ?? body.args?.ruleName;
      return fakeResponse(200, { text: state.inPega.has(name) ? found(name) : empty });
    }
    if (address.includes('/publish-template')) {
      const componentKey = String(body.componentKey ?? '');
      state.published.push(componentKey);
      state.inPega.add(componentKey);
      return fakeResponse(201, { status: 201, response: 'Success', log: 'published' });
    }
    if (address.includes('/pega-authoring/status')) return fakeResponse(200, { java: 21, root: '' });
    // DX API calls (ruleset version search before a publish).
    return fakeResponse(200, { data: [{ pzInsKey: 'RULE-RULESET-VERSION CUSTOMCONSTELLATION 01-01-01' }] });
  };
  (globalThis as any).fetch = fetchImpl;
  w.fetch = fetchImpl;
  const source = await sheetSource();
  (globalThis as any).__STUDIO_ENV__ = options.hosted ? { VITE_HOSTED: '1' } : {};
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', '__filename', '__dirname', source)(require, module, module.exports, path.join(root, 'render-entry.cjs'), root);
  const B = module.exports as unknown as SheetBundle;
  const save = (file: string, value: unknown) => w.localStorage.setItem(`constellation-studio.${file}`, JSON.stringify(value));
  save('pega', { server: 'https://pega.example', appAlias: 'app', pegaVersion: '26.1' });
  save('publish', { rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01', devBuild: false });
  for (const [file, value] of Object.entries(options.storage ?? {})) save(file, value);
  const config = { ...B.defaultPegaConfig(), server: 'https://pega.example', appAlias: 'app', pegaVersion: '26.1', grant: 'token', accessToken: 'fake-token' };
  const client = new B.PegaClient(config, fetchImpl as unknown as typeof fetch);
  await client.authenticate();
  assert.equal(client.connected, true);
  B.Connect.__setSession(client);
  for (const [key, record] of options.records ?? []) B.Store.recordPublish(key, record);
  // recordPublish stamps Date.now(): two records written in different milliseconds open the sheet on the later one.
  // A record given an explicit `at` keeps it, so a test with several records opens on the one it names.
  const fixed = (options.records ?? []).filter(([, record]) => typeof record.at === 'number');
  if (fixed.length) {
    const stored = JSON.parse(w.localStorage.getItem('constellation-studio.published') ?? '{}');
    for (const [key, record] of fixed) if (stored[key]) stored[key].at = record.at;
    w.localStorage.setItem('constellation-studio.published', JSON.stringify(stored));
  }
  return { w, calls, state, B, save };
}

function record(designId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    designId, kind: 'form', designName: 'Customer overview', whole: true, selection: [], bindings: [],
    options: { organization: 'Studio', library: 'Forms', name: 'CustomerOverview', label: 'Customer overview' },
    fieldsMode: 'pega', look: 'theme', ...extra,
  };
}

function queries(env: RenderEnv) {
  const $ = (selector: string): any[] => [...env.w.document.querySelectorAll(selector)];
  const text = () => String(env.w.document.body.textContent ?? '');
  const button = (label: string) => $('button').find(el => String(el.textContent).trim().startsWith(label));
  const keyShown = () => $('.pt-name code')[0]?.textContent ?? '';
  const spinner = () => $('p[role=status]').some(el => /Checking which release/.test(String(el.textContent)));
  const tick = () => $('label.gate-override input')[0];
  const auth = () => env.calls.filter(call => call.url.includes('/pega-authoring/call') || call.url.endsWith('/call'));
  return { $, text, button, keyShown, spinner, tick, auth };
}

async function settle(env: RenderEnv, ms = 60) {
  await env.B.act(async () => { await sleep(ms); });
}

async function waitFor(env: RenderEnv, check: () => boolean, what: string, timeout = 2000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) return;
    await settle(env, 10);
  }
  throw new Error(`timed out waiting for ${what}. Page says: ${String(env.w.document.body.textContent ?? '').replace(/\s+/g, ' ').slice(0, 800)}`);
}

async function mount(env: RenderEnv, options: { designId?: string; props?: Record<string, unknown> } = {}) {
  const design = env.B.createDesign('customer');
  const root = env.B.createRoot(env.w.document.getElementById('root'));
  const props = {
    design, designId: options.designId ?? 'd1',
    usedFor: { usedFor: 'step', inferred: false, reason: '' },
    colors: env.B.resolveTheme(design.theme),
    openConnect() {}, issues: [], onReview() {}, onFixAll() {},
    ...options.props,
  };
  await env.B.act(async () => { root.render(env.B.createElement(env.B.PublishTemplate, props)); });
  return {
    root, props,
    unmount: async () => {
      await env.B.act(async () => { root.unmount(); });
      try { env.w.close(); } catch { /* already closed */ }
    },
  };
}

async function click(env: RenderEnv, label: string) {
  const { button } = queries(env);
  const el = button(label);
  assert.ok(el, `button "${label}" exists`);
  assert.equal(el.disabled, false, `button "${label}" is enabled (title: ${el.title})`);
  await env.B.act(async () => { el.click(); });
  await settle(env, 20);
}

async function setValue(env: RenderEnv, element: any, value: string) {
  const proto = element.tagName === 'SELECT' ? env.w.HTMLSelectElement.prototype : env.w.HTMLInputElement.prototype;
  await env.B.act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
    element.dispatchEvent(new env.w.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  await settle(env, 20);
}

function nameInput(env: RenderEnv): any {
  const { $ } = queries(env);
  const label = $('label.field-label').find(el => String(el.textContent).startsWith('Component name'));
  assert.ok(label, 'Component name input is open');
  return label.querySelector('input');
}

async function rename(env: RenderEnv, name: string) {
  const { $, button } = queries(env);
  if (!$('label.field-label').some(el => String(el.textContent).startsWith('Component name'))) {
    const change = button('Change');
    assert.ok(change, 'Change link exists');
    await env.B.act(async () => { change.click(); });
    await settle(env, 10);
  }
  await setValue(env, nameInput(env), name);
}

function currentStep(env: RenderEnv): string {
  return String(env.w.document.querySelector('ol.sheet-steps li[aria-current=step]')?.textContent ?? '');
}

/** Online: reaches step 3 without a paired helper, pairs it there, clicks Publish and holds the release check publish()
 *  starts at the gate. Asserts the sheet is locked on step 3 while the check runs. Resolves with a function that lets
 *  the check answer. */
async function gatePublishCheck(env: RenderEnv): Promise<() => void> {
  await click(env, 'Continue'); // step 2: online without a paired helper, no check runs
  await settle(env, 40);
  await click(env, 'Continue'); // step 3
  await settle(env, 60);
  assert.equal(queries(env).auth().length, 0, 'no authoring calls while the online helper is unpaired');
  // The helper is paired in the Set up panel (step 4); pairing does not re-render the sheet.
  env.w.localStorage.setItem('constellation-studio.setup-helper', JSON.stringify('helper-token'));
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  await click(env, 'Publish to Pega');
  await settle(env, 40);
  assert.equal(queries(env).spinner(), true, 'the publish-started release check is running (Checking…)');
  assert.match(currentStep(env), /Review and publish/, 'the sheet stays on step 3 while the check runs');
  assert.ok(queries(env).auth().length > 0, 'the publish-started check asked Pega');
  const back = queries(env).button('Back');
  assert.ok(back, 'Back is on step 3');
  assert.equal(back.disabled, true, 'Back is disabled while publish() runs its release check');
  assert.equal(env.state.published.length, 0, 'nothing is published while the check is in flight');
  return () => { release!(); env.state.gate = null; };
}

test('B08 r6 must-fix 1: a first publish does not re-trigger the release check (original key, Done enabled)', async () => {
  const env = await setupEnv({ inPega: [] });
  const { unmount } = await mount(env);
  try {
    await click(env, 'Continue');
    const { keyShown, button, text } = queries(env);
    assert.equal(keyShown(), KEY);
    await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1 && /Continue/.test(String(button('Continue')?.textContent)), 'the first publish');
    await settle(env, 250);
    assert.deepEqual(env.state.published, [KEY], 'the first publish writes the original key only');
    assert.equal(button('Continue').disabled, false, 'Continue is enabled after a first publish');
    assert.ok(!queries(env).$('p[role=status]').some(el => /is already in Pega, so this publishes as/.test(String(el.textContent))), 'no release bump after publishing');
    assert.ok(!text().includes(`${KEY}V2`), 'no V2 key appears after publishing');
    await click(env, 'Back');
    assert.equal(keyShown(), KEY, 'the key is still the original after publishing');
  } finally { await unmount(); }
});

test('B08 r6 must-fix 2: a rename on step 2 is checked before Publish and publishes as a new release', async () => {
  const OTH = 'Studio_Forms_Oth';
  const env = await setupEnv({
    inPega: [KEY, OTH, OTHER],
    records: [
      [KEY, record('d1')],
      [OTHER, record('d1')],
      [OTH, record('other-intermediate', { options: { organization: 'Studio', library: 'Forms', name: 'Oth', label: 'Oth' } })],
    ],
  });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, auth, $ } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the initial bump on step 2');
    const beforeTyping = auth().length;

    await rename(env, 'O');
    await rename(env, 'Ot');
    await rename(env, 'Oth');
    await settle(env, 80);
    assert.equal(nameInput(env).value, 'Oth', 'typing through an intermediate recorded name does not start a check or rename');
    assert.equal(auth().length, beforeTyping, 'no authoring calls while typing the name on step 2');
    await rename(env, 'Other');
    await settle(env, 120);
    assert.equal(nameInput(env).value, 'Other', 'the final name stays what the person typed');
    assert.equal(auth().length, beforeTyping, 'typing through intermediate names does not use up the check');

    await click(env, 'Continue');
    await waitFor(env, () => /publishes as Studio_Forms_OtherV2/.test(String(env.w.document.body.textContent ?? '')), 'the release check for the renamed key');
    assert.ok(auth().length > beforeTyping, 'leaving step 2 checks the final key with Pega');
    assert.ok(auth().some(call => call.rule === OTHER || call.rule === `${OTHER}V2`), 'the check asked about the renamed key');
    const publish = queries(env).button('Publish to Pega');
    await waitFor(env, () => publish && !publish.disabled, 'Publish enabled after the rename check');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, [`${OTHER}V2`], 'publishing over a recorded/in-Pega renamed key bumps it to V2');
    assert.equal($('.pt-name code').length, 0, 'step 3 has no stale name box');
  } finally { await unmount(); }
});

test('B08 r6 must-fix 3: after the bump the earlier release conflict asks for no tick and Publish is enabled', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('other-design')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, tick, button, $, text } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the bump on step 2');
    await settle(env, 80);
    assert.ok(!tick(), 'no bare confirm tick after the bump');
    assert.equal($('.publish-block[role=alert]').length, 0, 'no earlier-release conflict warning after the bump');
    assert.doesNotMatch(text(), /publishing replaces it in Pega/);
    await click(env, 'Continue');
    await settle(env, 80);
    assert.ok(!tick(), 'still no bare tick on step 3');
    const publish = button('Publish to Pega');
    assert.ok(publish, 'Publish exists on step 3');
    assert.equal(publish.disabled, false, `Publish is enabled after the bump (title: ${publish.title})`);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the new release publishes without a replace-anyway tick');
  } finally { await unmount(); }
});

test('B08 r6 must-fix 3 control: a same-key other-design conflict still warns and asks for its tick', async () => {
  const env = await setupEnv({ inPega: [], records: [[KEY, record('other-design')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, tick, $, text, auth } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && auth().length > 0, 'the step-2 check on a recorded key');
    assert.equal(keyShown(), KEY, 'the same key stays when Pega does not have it');
    await settle(env, 60);
    assert.match(text(), /publishing replaces it in Pega/, 'the same-key overwrite warning still shows');
    const box = tick();
    assert.ok(box, 'the same-key conflict asks for a tick');
    assert.match($('label.gate-override')[0].textContent, /Replace it anyway/);
    assert.equal(box.checked, false);
    await click(env, 'Continue');
    await settle(env, 60);
    const publish = queries(env).button('Publish to Pega');
    assert.equal(publish.disabled, true, 'Publish waits for the tick');
    assert.equal(publish.title, 'Read the warning above and tick to confirm');
  } finally { await unmount(); }
});

test('B08 r6 item 3: the same-key warning, tick and change list wait until the release check answers', async () => {
  const env = await setupEnv({ inPega: [], records: [[KEY, record('other-design')]] });
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  const { unmount } = await mount(env);
  try {
    const { spinner, tick, $, text, auth } = queries(env);
    await click(env, 'Continue');
    await settle(env, 30);
    assert.equal(spinner(), true, 'the check is running');
    assert.ok(auth().length > 0, 'the check started');
    assert.ok(!tick(), 'no tick while checking');
    assert.doesNotMatch(text(), /publishing replaces it in Pega/, 'no same-key overwrite warning while checking');
    assert.equal($('.publish-changes').length, 0, 'no change list while checking');
    release!();
    env.state.gate = null;
    await waitFor(env, () => !spinner() && !!tick(), 'the check answer');
    await settle(env, 40);
    assert.match(text(), /publishing replaces it in Pega/, 'the same-key warning shows once Pega says the key is not there');
    assert.ok(tick(), 'the tick appears with the warning');
    assert.match(text(), /What will change in Pega/, 'the change list appears after the check');
  } finally { await unmount(); }
});

test('B08 r6 should-fix 4: pending comes from the in-flight check (snapshot to editable starts it, spinner only while running)', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]], storage: {} });
  env.B.Store.rememberPublishMode('d1', 'snapshot');
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, auth, $ } = queries(env);
    await click(env, 'Continue');
    await settle(env, 120);
    assert.equal(keyShown(), KEY);
    assert.equal(spinner(), false, 'no spinner in snapshot mode with no check running');
    assert.equal(auth().length, 0, 'snapshot mode never runs the release check');

    let release: (() => void) | null = null;
    env.state.gate = new Promise<void>(resolve => { release = resolve; });
    await setValue(env, $('select')[0], 'editable');
    await settle(env, 40);
    assert.equal(spinner(), true, 'switching to editable starts the check and shows the pending state');
    assert.ok(auth().length > 0, 'the check actually started (authoring calls made)');
    assert.equal($('.publish-changes').length, 0, 'the change list waits for the check answer');
    assert.ok(!$('.publish-block[role=alert]').some(el => /publishing replaces it in Pega/.test(String(el.textContent))), 'no same-key overwrite warning while checking');
    release!();
    env.state.gate = null;
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the check to settle after switching to editable');
    assert.ok($('p[role=status]').some(el => /is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV2/.test(String(el.textContent))),
      'the release note explains the bump on step 2');
  } finally { await unmount(); }
});

test('B08 r6 should-fix 5: the release check has a time limit; after a timeout the same-key publish needs Publish anyway', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  env.state.gate = new Promise<void>(() => { /* never answers */ });
  const { unmount } = await mount(env, { props: { releaseCheckTimeoutMs: 1500 } });
  try {
    const { spinner, auth, text, button } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the hanging check is pending');
    assert.ok(auth().length > 0, 'the check started');
    await click(env, 'Continue');
    await settle(env, 30);
    const publish = button('Publish to Pega');
    assert.ok(publish, 'Publish is on step 3');
    assert.equal(publish.disabled, true, 'Publish waits while the check is still running');
    await waitFor(env, () => !spinner(), 'the check to time out', 4000);
    await settle(env, 40);
    assert.match(text(), /could not finish/i, 'the sheet says plainly that the check could not finish');
    assert.match(text(), /same name/i, 'and says publishing uses the same name');
    assert.match(text(), /overwritten/i, 'and says what happens if the name already exists');
    // Leftover fixed 2026-12-21: the person checks again or ticks Publish anyway; nothing goes out unasked.
    assert.equal(button('Publish to Pega').disabled, true, 'Publish waits for Check again or Publish anyway after the timeout');
    await env.B.act(async () => { queries(env).tick().click(); });
    await settle(env, 20);
    assert.equal(button('Publish to Pega').disabled, false, `Publish is offered after ticking Publish anyway (title: ${button('Publish to Pega').title})`);
    env.state.gate = null; // Pega's authoring tool answers again for the publish itself
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the same-key publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, [KEY], 'the timed-out check publishes under the same key, not a new release');
  } finally { await unmount(); }
});

test('B08 r6 should-fix 6 and item 7: after the bump, step 2 shows the reason and the change list/last published against the earlier release', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, text, $ } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the bump on step 2');
    await settle(env, 60);
    assert.ok($('p[role=status]').some(el => /is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV2/.test(String(el.textContent))),
      'step 2 shows the release note for the renamed key');
    assert.match(text(), new RegExp(`Changes since ${KEY}`), 'the change list is compared with the earlier release');
    assert.match(text(), new RegExp(`${KEY} was last published`), 'the last published line is shown against the earlier release');
  } finally { await unmount(); }
});

test('B08 r6 earlier: a Used-for confirm tick survives the release bump while leaving step 2', async () => {
  const env = await setupEnv({ inPega: [OTHER], records: [[KEY, record('d1')], [OTHER, record('d1')]] });
  const { unmount } = await mount(env, { props: { usedFor: { usedFor: 'field', inferred: false, reason: '' } } });
  try {
    const { keyShown, spinner, tick, button, text } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && queries(env).auth().length > 0, 'the initial check');
    await settle(env, 80);
    await rename(env, 'Other');
    await settle(env, 80);
    assert.equal(keyShown(), OTHER);
    const box = tick();
    assert.ok(box, 'the Used-for mismatch asks for its tick on step 2');
    assert.match(text(), /Publish anyway/);
    await env.B.act(async () => { box.click(); });
    await settle(env, 20);
    assert.equal(box.checked, true);
    await click(env, 'Continue');
    await waitFor(env, () => /publishes as Studio_Forms_OtherV2/.test(text()) && !queries(env).spinner(), 'the bump after leaving step 2');
    await settle(env, 60);
    const publish = button('Publish to Pega');
    assert.ok(publish);
    assert.equal(publish.disabled, false, `the tick given before the bump still counts after it (title: ${publish.title})`);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, [`${OTHER}V2`]);
  } finally { await unmount(); }
});

test('B08 r6 earlier: a manual rename after the bump ignores the earlier release', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, text, auth, button } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the bump');
    await settle(env, 60);
    await rename(env, 'AnotherName');
    await settle(env, 80);
    assert.equal(keyShown(), 'Studio_Forms_AnotherName');
    assert.doesNotMatch(text(), /already in Pega|Changes since Studio_Forms_CustomerOverview|was last published/, 'a manual rename shows no earlier-release note');
    const calls = auth().length;
    await click(env, 'Continue');
    await settle(env, 120);
    assert.equal(auth().length, calls, 'a new unrecorded name asks Pega nothing');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, ['Studio_Forms_AnotherName'], 'the manual name publishes as typed, with no V2');
    assert.equal(button('Continue').disabled, false);
  } finally { await unmount(); }
});

test('B08 r6 earlier: IPV4 and IPV6 are separate component keys on the sheet', async () => {
  const IPV4 = 'Studio_Forms_IPV4';
  const IPV6 = 'Studio_Forms_IPV6';
  const env = await setupEnv({
    records: [
      [IPV4, record('design-c', { options: { organization: 'Studio', library: 'Forms', name: 'IPV4', label: 'IPV4' } })],
      [IPV6, record('design-d', { options: { organization: 'Studio', library: 'Forms', name: 'IPV6', label: 'IPV6' } })],
    ],
  });
  const { unmount } = await mount(env);
  try {
    const { keyShown, tick, text } = queries(env);
    await click(env, 'Continue');
    await rename(env, 'IPV4');
    await settle(env, 60);
    assert.equal(keyShown(), IPV4);
    assert.match(text(), /checked with Pega when you continue/i, 'the typed recorded name is checked when they continue');
    assert.doesNotMatch(text(), /publishing replaces it in Pega/, 'no same-key conflict wording while the name is edited');
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner() && !!tick(), 'the step-3 check and conflict tick for IPV4');
    await settle(env, 40);
    assert.match(text(), /Studio_Forms_IPV4 was last published .*from a design that no longer exists/);
    assert.match(text(), /publishing replaces it in Pega/);
    const box = tick();
    assert.ok(box, 'IPV4 conflict asks for a tick');
    await env.B.act(async () => { box.click(); });
    await settle(env, 20);
    assert.equal(tick().checked, true);
    await click(env, 'Back');
    await rename(env, 'IPV6');
    await settle(env, 60);
    assert.equal(keyShown(), IPV6);
    assert.ok(!tick(), 'renaming to IPV6 while editing shows no tick for IPV4');
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner() && !!tick(), 'the step-3 check and conflict tick for IPV6');
    await settle(env, 40);
    assert.equal(tick().checked, false, 'renaming to IPV6 uses its own token and asks again');
    assert.match(text(), /Studio_Forms_IPV6/, 'the warning names IPV6');
    assert.match(text(), /publishing replaces it in Pega/);
  } finally { await unmount(); }
});

test('B08 r7 item 1: a conflict tick and a Used-for mismatch survive a rename and release bump (no disabled Publish with nothing to tick on step 3)', async () => {
  const OTH = 'Studio_Forms_Other';
  const env = await setupEnv({
    inPega: [OTH],
    records: [
      [KEY, record('d1')],
      [OTH, record('other-design', { options: { organization: 'Studio', library: 'Forms', name: 'Other', label: 'Other' } })],
    ],
  });
  const { unmount } = await mount(env, { props: { usedFor: { usedFor: 'field', inferred: false, reason: '' } } });
  try {
    const { keyShown, spinner, tick, button, text } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && queries(env).auth().length > 0 && keyShown() === KEY, 'the step-2 check on the original key');
    await settle(env, 60);
    assert.equal(keyShown(), KEY, 'the original key stays (it is not in Pega)');
    await rename(env, 'Other');
    await settle(env, 80);
    assert.equal(keyShown(), OTH);
    const box = tick();
    assert.ok(box, 'the Used-for mismatch asks for a tick on step 2');
    assert.match(text(), /set to be used as Single field/, 'the mismatch reason is shown');
    await env.B.act(async () => { box.click(); });
    await settle(env, 20);
    assert.equal(box.checked, true);
    await click(env, 'Continue');
    await waitFor(env, () => /publishes as Studio_Forms_OtherV2/.test(text()) && !queries(env).spinner(), 'the bump after leaving step 2');
    await settle(env, 60);
    const publish = button('Publish to Pega');
    assert.ok(publish, 'Publish is on step 3');
    assert.match(text(), /set to be used as Single field/, 'step 3 shows the Used-for warning (PublishNotes is on step 3)');
    assert.ok(tick(), 'step 3 shows the confirm tick (PublishNotes is on step 3)');
    if (publish.disabled) {
      assert.match(text(), /set to be used as Single field/, 'a disabled Publish on step 3 still shows its warning there');
      const again = tick();
      assert.ok(again, 'and step 3 shows the tick to confirm (not only behind Back)');
      await env.B.act(async () => { again.click(); });
      await settle(env, 20);
      assert.equal(tick().checked, true);
    }
    assert.equal(button('Publish to Pega').disabled, false, `Publish is usable on step 3 (title: ${button('Publish to Pega').title})`);
    assert.doesNotMatch(text(), /What will change in Pega/, 'no change list compared with another design\'s record');
    assert.doesNotMatch(text(), /Changes since Studio_Forms_Other/, 'no "changes since" compared with another design\'s record');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 100);
    assert.deepEqual(env.state.published, [`${OTH}V2`], 'the publish uses the bumped release name');
  } finally { await unmount(); }
});

test('B08 r7 item 2: pairing the online helper on step 3 without a re-render still runs the release check before Publish', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, auth, button, text } = queries(env);
    await click(env, 'Continue'); // step 2: online without a paired helper, no check runs
    await settle(env, 40);
    assert.equal(keyShown(), KEY);
    await click(env, 'Continue'); // step 3
    await settle(env, 60);
    assert.equal(auth().length, 0, 'no authoring calls while the online helper is unpaired');
    // The helper is paired in the Set up panel (step 4); pairing does not re-render the sheet.
    env.w.localStorage.setItem('constellation-studio.setup-helper', JSON.stringify('helper-token'));
    const publish = button('Publish to Pega');
    assert.ok(publish, 'Publish is on step 3');
    assert.equal(publish.disabled, false, 'Publish is offered before the pairing was noticed');
    await env.B.act(async () => { publish.click(); });
    await waitFor(env, () => env.state.published.length === 1, 'the publish after pairing the helper', 3000);
    await settle(env, 120);
    assert.ok(auth().length > 0, 'Publish asked Pega afresh before sending');
    assert.ok(auth().some(call => call.rule === KEY), 'the fresh check asked about the recorded key');
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the publish uses the new release name, not the unchecked key');
    assert.match(text(), /Studio_Forms_CustomerOverviewV2 \(Form template\)/, 'the result names the new release');
  } finally { await unmount(); }
});

test('B08 r7 item 3: while the name is edited, step 2 hides same-key wording and says it is checked when they continue', async () => {
  const OTH = 'Studio_Forms_Other';
  const env = await setupEnv({
    inPega: [],
    records: [
      [KEY, record('d1')],
      [OTH, record('other-design', { options: { organization: 'Studio', library: 'Forms', name: 'Other', label: 'Other' } })],
    ],
  });
  const { unmount } = await mount(env);
  try {
    const { keyShown, tick, text, $ } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner() && queries(env).auth().length > 0, 'the initial check');
    await settle(env, 60);
    await rename(env, 'Other');
    await settle(env, 80);
    assert.equal(keyShown(), OTH);
    assert.match(text(), /checked with Pega when you continue/i, 'says plainly it is checked when they continue');
    assert.doesNotMatch(text(), /publishing replaces it in Pega/, 'no same-key overwrite warning while the name is edited');
    assert.doesNotMatch(text(), /What will change in Pega/, 'no change list for the name being edited');
    assert.doesNotMatch(text(), /was last published/, 'no last-published line for the name being edited');
    assert.ok(!tick(), 'no replace tick while the name is edited');
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner() && !!tick(), 'the check of the typed key after Continue');
    await settle(env, 40);
    assert.match(text(), /publishing replaces it in Pega/, 'once checked, the same-key warning shows');
    assert.match($('label.gate-override')[0].textContent, /Replace it anyway/);
    assert.equal(tick().checked, false);
    await env.B.act(async () => { tick().click(); });
    await settle(env, 20);
    assert.equal(tick().checked, true);
    assert.equal(queries(env).button('Publish to Pega').disabled, false, 'Publish is usable once the tick is given');
  } finally { await unmount(); }
});

test('B08 r7 item 4: authoring tool down settles the key, stops asking and leaves Publish usable after Publish anyway', async () => {
  const env = await setupEnv({ inPega: [], authoring: 'down', records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { spinner, auth, button, text } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && /Could not check which release of Studio_Forms_CustomerOverview/.test(text()), 'the failed release check', 3000);
    await settle(env, 80);
    const calls = auth().length;
    assert.ok(calls > 0 && calls <= 21, `the failed check stopped after ${calls} tries (at most 21)`);
    assert.match(text(), /same name/i, 'says publishing uses the same name');
    assert.match(text(), /overwritten/i, 'and what happens if that name already exists');
    await settle(env, 150);
    assert.equal(auth().length, calls, 'the failed check does not keep asking Pega');
    assert.equal(spinner(), false, 'no spinner after the failure');
    await click(env, 'Continue');
    await settle(env, 60);
    const publish = button('Publish to Pega');
    assert.ok(publish, 'Publish is on step 3');
    assert.equal(publish.disabled, true, 'Publish waits for Check again or Publish anyway after the failed check');
    await env.B.act(async () => { queries(env).tick().click(); });
    await settle(env, 20);
    assert.equal(button('Publish to Pega').disabled, false, `Publish is usable after Publish anyway (title: ${button('Publish to Pega').title})`);
    env.state.authoring = 'ok'; // Pega's authoring tool answers again for the publish itself
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the same-key publish after the failure');
    await settle(env, 80);
    assert.deepEqual(env.state.published, [KEY], 'the failed check publishes under the same key');
  } finally { await unmount(); }
});

test('B08 r7 item 4: renaming during an in-flight release check keeps the typed name and checks it after Continue', async () => {
  const OTH = 'Studio_Forms_Other';
  const env = await setupEnv({
    inPega: [KEY, OTH],
    records: [
      // The sheet opens on the newest record for the design: KEY (fixed times, not two Date.now() stamps).
      [KEY, record('d1', { at: 2_000_000 })],
      [OTH, record('d1', { at: 1_000_000, options: { organization: 'Studio', library: 'Forms', name: 'Other', label: 'Other' } })],
    ],
  });
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, text, button } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the check of the original key is in flight');
    await rename(env, 'Other');
    await settle(env, 40);
    assert.equal(keyShown(), OTH, 'the typed name is kept while the check runs');
    release!();
    env.state.gate = null;
    await waitFor(env, () => !queries(env).spinner(), 'the old check to finish without renaming');
    await settle(env, 50);
    assert.equal(keyShown(), OTH, 'the in-flight check does not rename the typed name');
    assert.doesNotMatch(text(), /is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV2/, 'no bump for the abandoned name');
    const calls = queries(env).auth().length;
    await click(env, 'Continue');
    await waitFor(env, () => /publishes as Studio_Forms_OtherV2/.test(text()) && !queries(env).spinner(), 'the check of the typed name');
    assert.ok(queries(env).auth().length > calls, 'leaving step 2 checks the typed name with Pega');
    await settle(env, 50);
    const publish = button('Publish to Pega');
    assert.equal(publish.disabled, false, `Publish is enabled for the typed name's release (title: ${publish.title})`);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 80);
    assert.deepEqual(env.state.published, [`${OTH}V2`], 'the typed name is checked and publishes as its own new release');
  } finally { await unmount(); }
});

test('B08 r7 item 5: a timeout for a key the person has left does not settle it; typing it back checks it again', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  env.state.gate = new Promise<void>(() => { /* never answers: the first check times out */ });
  const { unmount } = await mount(env, { props: { releaseCheckTimeoutMs: 400 } });
  try {
    const { keyShown, spinner, auth, text, button } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the check of the original key is in flight');
    await rename(env, 'Other');
    await settle(env, 40);
    assert.equal(keyShown(), 'Studio_Forms_Other');
    await waitFor(env, () => !queries(env).spinner(), 'the check of the left key to time out', 3000);
    await settle(env, 40);
    assert.doesNotMatch(text(), /could not finish/i, 'no timeout message for the name they left');
    const calls = auth().length;
    env.state.gate = null;
    await rename(env, 'CustomerOverview');
    await settle(env, 40);
    assert.equal(keyShown(), KEY, 'the original name is typed back');
    await click(env, 'Continue');
    await settle(env, 150);
    assert.ok(auth().length > calls, 'typing the key back asks Pega again (the timeout did not settle it)');
    await waitFor(env, () => /publishes as Studio_Forms_CustomerOverviewV2/.test(text()) && !queries(env).spinner(), 'the check of the typed-back key', 1500);
    assert.equal(button('Publish to Pega').disabled, false, 'Publish is enabled for the checked release');
  } finally { await unmount(); }
});

test('B08 r7 item 5: a failed check for a key the person has left does not settle it; typing it back checks it again', async () => {
  const env = await setupEnv({ inPega: [KEY], authoring: 'down', records: [[KEY, record('d1')]] });
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, auth, text } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the check of the original key is in flight');
    await rename(env, 'Other');
    await settle(env, 40);
    assert.equal(keyShown(), 'Studio_Forms_Other');
    release!();
    env.state.gate = null;
    await waitFor(env, () => !queries(env).spinner(), 'the failed check of the left key to finish', 3000);
    await settle(env, 100);
    assert.doesNotMatch(text(), /could not check/i, 'no failure message for the name they left');
    assert.doesNotMatch(text(), /publishing uses the same name/i);
    const calls = auth().length;
    env.state.authoring = 'ok';
    await rename(env, 'CustomerOverview');
    await settle(env, 40);
    await click(env, 'Continue');
    await settle(env, 150);
    assert.ok(auth().length > calls, 'typing the key back asks Pega again (the failure did not settle it)');
    await waitFor(env, () => /publishes as Studio_Forms_CustomerOverviewV2/.test(text()) && !queries(env).spinner(), 'the check of the typed-back key', 1500);
  } finally { await unmount(); }
});

test('B08 r7 nit: snapshot after a bump drops the Set up wording; after publishing it, an editable publish of that name is release-checked again', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, $, text, button } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the bump on step 2');
    await settle(env, 60);
    assert.match(text(), /is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV2/);
    assert.match(text(), /Set up in Pega then switches the step to it/, 'the editable-mode note mentions Set up');
    await setValue(env, $('select')[0], 'snapshot');
    await settle(env, 60);
    assert.match(text(), /is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV2/, 'snapshot keeps the bumped name note');
    assert.doesNotMatch(text(), /Set up in Pega/, 'a snapshot has no Set up: the note must not mention it');
    await click(env, 'Continue');
    await settle(env, 60);
    assert.equal(button('Publish to Pega').disabled, false, 'the snapshot publish is enabled');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the snapshot publish');
    await settle(env, 80);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the snapshot publishes under the bumped name');
    await click(env, 'Back');
    await settle(env, 40);
    // Leftover fixed 2026-12-21: the snapshot is recorded under …V2 and settles nothing, so the editable publish of
    // that name asks Pega again and goes out as the next release (the snapshot's address stays cached for 7 days).
    await setValue(env, $('select')[0], 'pega');
    await waitFor(env, () => keyShown() === `${KEY}V3` && !spinner(), 'the release check of the snapshot name', 3000);
    assert.match(text(), /Studio_Forms_CustomerOverviewV2 is already in Pega, so this publishes as Studio_Forms_CustomerOverviewV3/, 'the note names the snapshot release and the new one');
  } finally { await unmount(); }
});

test('B08 r7 nit: a timed-out release check makes no further authoring calls after the deadline', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  const { unmount } = await mount(env, { props: { releaseCheckTimeoutMs: 400 } });
  try {
    const { spinner, auth, text } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the check is in flight');
    await waitFor(env, () => !spinner(), 'the check to time out', 3000);
    await settle(env, 40);
    const calls = auth().length;
    assert.ok(calls >= 1, 'the check started with Pega');
    assert.match(text(), /could not finish/i);
    release!();
    env.state.gate = null;
    await settle(env, 120);
    assert.equal(auth().length, calls, 'the timed-out check makes no more authoring calls after the deadline');
  } finally { await unmount(); }
});

test('B08 r8 item 1a: Back only — the sheet stays on step 3 while publish() checks, then publishes the bumped release from step 3', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const answer = await gatePublishCheck(env);
    assert.equal(env.state.published.length, 0, 'nothing publishes from step 2');
    answer();
    await waitFor(env, () => env.state.published.length === 1, 'the bumped publish from step 3');
    await settle(env, 120);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the checked key publishes as its new release');
    assert.match(currentStep(env), /Review and publish/, 'the publish ran and finished on step 3');
    assert.equal(queries(env).button('Continue').disabled, false, 'Continue is enabled after the publish');
  } finally { await unmount(); }
});

test('B08 r8 follow-up: the ruleset, its version and the development build tick are locked while publish() checks', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const answer = await gatePublishCheck(env);
    const inputs = queries(env).$('label.field-label').filter(el => /^Ruleset/.test(String(el.textContent)))
      .map(el => el.querySelector('input'));
    assert.equal(inputs.length, 2, 'Ruleset and Ruleset version boxes are on step 3');
    for (const input of inputs) assert.equal(input.disabled, true, 'a ruleset box is locked during the check (review r8 should-fix 1)');
    const dev = queries(env).$('label.check-label').find(el => /Development build/.test(String(el.textContent)))?.querySelector('input');
    assert.equal(dev?.disabled, true, 'the development build tick is locked during the check');
    answer();
    await waitFor(env, () => env.state.published.length === 1, 'the publish');
    await settle(env, 120);
    for (const input of inputs) assert.equal(input.disabled, false, 'the ruleset boxes unlock after the publish');
  } finally { await unmount(); }
});

test('B08 r8 item 1b: Back + rename to a recorded in-Pega name is blocked while the check runs; the checked release publishes from step 3', async () => {
  const OTH = 'Studio_Forms_Other';
  const env = await setupEnv({
    hosted: true,
    inPega: [KEY, OTH],
    records: [
      [KEY, record('d1', { at: 2_000_000 })],
      [OTH, record('other-design', { at: 1_000_000, options: { organization: 'Studio', library: 'Forms', name: 'Other', label: 'Other' } })],
    ],
  });
  const { unmount } = await mount(env);
  try {
    const { $, button } = queries(env);
    const answer = await gatePublishCheck(env);
    const back = button('Back');
    await env.B.act(async () => { back.click(); });
    await settle(env, 20);
    assert.match(currentStep(env), /Review and publish/, 'a disabled Back does not leave step 3');
    assert.equal($('label.field-label').some(el => String(el.textContent).startsWith('Publishing mode')), false, 'no mode picker while the check runs');
    assert.equal($('label.field-label').some(el => String(el.textContent).startsWith('Component name')), false, 'no name box while the check runs');
    assert.equal(env.state.published.length, 0, 'nothing was published');
    answer();
    await waitFor(env, () => env.state.published.length === 1, 'the bumped publish from step 3');
    await settle(env, 120);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the checked key publishes as its new release, never the unchecked renamed name');
    await click(env, 'Back');
    assert.equal(queries(env).keyShown(), `${KEY}V2`, 'the sheet still shows the checked release name');
  } finally { await unmount(); }
});

test('B08 r8 item 1c: Back + rename when the old key is not in Pega is blocked while the check runs; the old checked key publishes from step 3', async () => {
  const env = await setupEnv({ hosted: true, inPega: [], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { $, button } = queries(env);
    const answer = await gatePublishCheck(env);
    const back = button('Back');
    await env.B.act(async () => { back.click(); });
    await settle(env, 20);
    assert.match(currentStep(env), /Review and publish/, 'a disabled Back does not leave step 3');
    assert.equal($('label.field-label').some(el => String(el.textContent).startsWith('Component name')), false, 'no name box while the check runs');
    answer();
    await waitFor(env, () => env.state.published.length === 1, 'the same-key publish from step 3');
    await settle(env, 120);
    assert.deepEqual(env.state.published, [KEY], 'the checked old key publishes, never an unchecked rename');
    await click(env, 'Back');
    assert.equal(queries(env).keyShown(), KEY, 'the sheet still shows the checked key');
  } finally { await unmount(); }
});

test('B08 r8 item 1d: Back + mode switch is blocked while the check runs; the clicked mode publishes from step 3', async () => {
  const env = await setupEnv({ hosted: true, inPega: [], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { $, button } = queries(env);
    const answer = await gatePublishCheck(env);
    const back = button('Back');
    await env.B.act(async () => { back.click(); });
    await settle(env, 20);
    assert.match(currentStep(env), /Review and publish/, 'a disabled Back does not leave step 3');
    assert.equal($('select').some(el => [...el.options].some((option: any) => option.value === 'snapshot')), false, 'no mode picker while the check runs');
    answer();
    await waitFor(env, () => env.state.published.length === 1, 'the publish from step 3');
    await settle(env, 120);
    assert.deepEqual(env.state.published, [KEY], 'the checked key publishes');
    const stored = JSON.parse(env.w.localStorage.getItem('constellation-studio.published') ?? '{}');
    assert.equal(stored[KEY]?.fieldsMode, 'pega', 'the mode clicked on step 3 (Pega fields) is the one published');
    assert.equal(stored[KEY]?.look, 'theme', 'the look on step 3 is the one published');
    await click(env, 'Back');
    assert.equal($('select')[0].value, 'pega', 'the sheet still shows the mode that was published');
  } finally { await unmount(); }
});

test('B08 r8 M12: mode and look switch notes are hidden while the name is edited and return after Continue', async () => {
  const OTH = 'Studio_Forms_Other';
  const env = await setupEnv({
    inPega: [],
    records: [
      [KEY, record('d1', { at: 2_000_000, look: 'design', keepOwnColours: true })],
      [OTH, record('other-design', { at: 1_000_000, look: 'design', keepOwnColours: true, options: { organization: 'Studio', library: 'Forms', name: 'Other', label: 'Other' } })],
    ],
  });
  const { unmount } = await mount(env);
  try {
    const { $, text, spinner } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && queries(env).auth().length > 0, 'the initial check');
    await settle(env, 60);
    await setValue(env, $('select')[0], 'editable');
    await setValue(env, $('select')[1], 'theme');
    await settle(env, 60);
    assert.match(text(), /Switching to fields drawn by the template/, 'the mode switch note shows before the name is edited');
    assert.match(text(), /will now take its colours, radius and font from the app's Pega theme/, 'the look switch note shows before the name is edited');
    await rename(env, 'Other');
    await settle(env, 80);
    assert.equal(queries(env).keyShown(), OTH);
    assert.match(text(), /checked with Pega when you continue/i, 'the sheet says the typed name is checked on Continue');
    assert.doesNotMatch(text(), /Switching to fields drawn by the template/, 'the mode switch note is hidden while the name is edited');
    assert.doesNotMatch(text(), /will now take its colours, radius and font from the app's Pega theme/, 'the look switch note is hidden while the name is edited');
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner() && /Switching to fields drawn by the template/.test(text()), 'the notes after the check on Continue');
    await settle(env, 40);
    assert.match(text(), /Switching to fields drawn by the template/, 'the mode switch note returns once the name is checked');
    assert.match(text(), /will now take its colours, radius and font from the app's Pega theme/, 'the look switch note returns once the name is checked');
  } finally { await unmount(); }
});

test('B08 r8 M17: a same-release answer for a key the person has left does not settle it; typing it back checks again', async () => {
  const env = await setupEnv({ inPega: [], records: [[KEY, record('d1')]] });
  let release: (() => void) | null = null;
  env.state.gate = new Promise<void>(resolve => { release = resolve; });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner, auth, text, button } = queries(env);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(spinner(), true, 'the check of the original key is in flight');
    await rename(env, 'Other');
    await settle(env, 40);
    assert.equal(keyShown(), 'Studio_Forms_Other');
    release!();
    env.state.gate = null;
    await waitFor(env, () => !queries(env).spinner(), 'the same-release answer for the left key');
    await settle(env, 60);
    const calls = auth().length;
    env.state.inPega.add(KEY); // KEY is in Pega now: a fresh check bumps it to V2
    await rename(env, 'CustomerOverview');
    await settle(env, 40);
    assert.equal(keyShown(), KEY, 'the original name is typed back');
    await click(env, 'Continue');
    await waitFor(env, () => /publishes as Studio_Forms_CustomerOverviewV2/.test(text()), 'the fresh check of the typed-back key');
    assert.ok(auth().length > calls, 'typing the key back asks Pega again (the same-release answer for the left key did not settle it)');
    await settle(env, 40);
    assert.equal(button('Publish to Pega').disabled, false, 'Publish is enabled for the checked release');
  } finally { await unmount(); }
});

test('B08 r8 M18: renaming clears the old Could not check line', async () => {
  const env = await setupEnv({ inPega: [], authoring: 'down', records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { text, spinner } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && /Could not check which release of Studio_Forms_CustomerOverview/.test(text()), 'the failed release check', 3000);
    await settle(env, 60);
    await rename(env, 'Other');
    await settle(env, 60);
    assert.equal(queries(env).keyShown(), 'Studio_Forms_Other');
    assert.doesNotMatch(text(), /Could not check/, 'a rename clears the old Could not check line');
    assert.doesNotMatch(text(), /publishing uses the same name/i, 'a rename clears the old overwrite wording');
  } finally { await unmount(); }
});

test('B08 h4 finding 1: in Pega fields mode a slider with a property plans its Display-as Field once, with no Range companion', async () => {
  const env = await setupEnv({ inPega: [] });
  const design = env.B.createDesign('customer');
  design.root.children = [{ ...env.B.createNode('slider'), id: 'heat', name: 'Heat level', text: 'Heat level', property: 'HeatLevel' }];
  const { unmount } = await mount(env, { props: { design } });
  try {
    await click(env, 'Continue');
    await settle(env, 40);
    const { $ } = queries(env);
    const details = $('.pt-details')[0];
    assert.ok(details, 'the What gets published details exist');
    const planned = String(details.textContent ?? '');
    assert.match(planned, /What gets published: 1 field, 2 components/, 'one Field companion and the form template');
    assert.ok(planned.includes('Companion components: Studio_Fields_CustomerOverviewHeatLevel'), 'the Display-as Field is the one companion');
    assert.doesNotMatch(planned, /Range[0-9a-f]{16}/, 'no Range companion for the slider');
  } finally { await unmount(); }
});

/** The packaging radios on step 3 (library mode is offered: local studio, 26.1). */
async function choosePackaging(env: RenderEnv, which: 'standalone' | 'library') {
  const radios = queries(env).$('input[name=publish-packaging]');
  assert.equal(radios.length, 2, 'both packaging choices are offered');
  await env.B.act(async () => { radios[which === 'standalone' ? 0 : 1].click(); });
  await settle(env, 40);
}

test('library 2026-12-21 (live): choosing library packaging undoes the release rename; the member keeps its name', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { keyShown, spinner } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !spinner(), 'the standalone bump on step 2');
    await click(env, 'Continue');
    await choosePackaging(env, 'library');
    await waitFor(env, () => /Goes into Studio_Forms\./.test(queries(env).text()), 'the library note');
    await click(env, 'Back');
    await waitFor(env, () => keyShown() === KEY, 'the name is back to the library member');
    assert.ok(!queries(env).text().includes(`${KEY}V2`), 'no V2 name left on the sheet');
  } finally { await unmount(); }
});

test('library review 2026-12-21: a library attempt does not settle the standalone release check', async () => {
  const env = await setupEnv({
    inPega: [KEY], records: [[KEY, record('d1')]],
    storage: { publish: { rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01', devBuild: false, packaging: 'library' } },
  });
  const { unmount } = await mount(env);
  try {
    const { keyShown } = queries(env);
    await click(env, 'Continue');
    await settle(env, 120);
    assert.equal(keyShown(), KEY, 'library packaging: no release rename');
    await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await settle(env, 300);
    assert.deepEqual(env.state.published, [], 'the library attempt sent no standalone component');
    await choosePackaging(env, 'standalone');
    await waitFor(env, () => { const b = queries(env).button('Publish to Pega'); return !!b && !b.disabled; }, 'Publish ready for standalone');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the standalone publish', 4000);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'standalone still gets the release check after a library attempt');
  } finally { await unmount(); }
});

test('review 2026-12-21: a snapshot publish does not settle the release check for a later editable publish', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]], storage: { publish: { rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01', devBuild: false, packaging: 'library' } } });
  const { unmount } = await mount(env);
  try {
    const { keyShown } = queries(env);
    await click(env, 'Continue');
    await settle(env, 120);
    assert.equal(keyShown(), KEY, 'library packaging: no rename');
    const mode = queries(env).$('select')[0];
    await setValue(env, mode, 'snapshot');
    await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the snapshot publish', 4000);
    assert.deepEqual(env.state.published, [KEY], 'the snapshot goes out under its name (never released)');
    await click(env, 'Back');
    await setValue(env, queries(env).$('select')[0], 'editable');
    await click(env, 'Continue');
    await choosePackaging(env, 'standalone');
    await waitFor(env, () => { const b = queries(env).button('Publish to Pega'); return !!b && !b.disabled; }, 'Publish ready for standalone', 4000);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 2, 'the editable publish', 4000);
    assert.equal(env.state.published[1], `${KEY}V2`, 'the editable publish still gets the release check after a snapshot');
  } finally { await unmount(); }
});

test('leftover 2026-12-21: a first-ever snapshot publish is recorded, so a later editable publish of that name is release-checked', async () => {
  // No record and nothing in Pega: the snapshot is this name's first publish.
  const env = await setupEnv({ inPega: [] });
  env.B.Store.rememberPublishMode('d1', 'snapshot');
  const { unmount } = await mount(env);
  try {
    const { keyShown, auth } = queries(env);
    await click(env, 'Continue');
    await settle(env, 60);
    assert.equal(keyShown(), KEY);
    assert.equal(auth().length, 0, 'no record and snapshot mode: no release check');
    await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the snapshot publish', 4000);
    assert.deepEqual(env.state.published, [KEY], 'the snapshot goes out under its name');
    const stored = JSON.parse(env.w.localStorage.getItem('constellation-studio.published') ?? '{}');
    assert.ok(stored[KEY], 'the snapshot publish wrote a record');
    assert.equal(stored[KEY].fieldsMode, 'snapshot', 'the record says it was a snapshot');
    assert.equal(stored[KEY].ruleset, 'CustomConstellation');
    assert.equal(stored[KEY].rulesetVersion, '01-01-01');
    assert.equal(stored[KEY].kind, 'form');
    assert.equal(stored[KEY].options?.name, 'CustomerOverview');
    await settle(env, 100);
    await click(env, 'Back');
    await setValue(env, queries(env).$('select')[0], 'editable');
    await waitFor(env, () => keyShown() === `${KEY}V2` && !queries(env).spinner(), 'the release check after switching to editable', 4000);
    await click(env, 'Continue');
    await waitFor(env, () => { const b = queries(env).button('Publish to Pega'); return !!b && !b.disabled; }, 'Publish ready', 4000);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 2, 'the editable publish', 4000);
    assert.equal(env.state.published[1], `${KEY}V2`, 'the editable publish after a first-ever snapshot gets a new release');
  } finally { await unmount(); }
});

test('leftover 2026-12-21: a publish-started release check that times out stops the publish and asks (Check again or Publish anyway)', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env, { props: { releaseCheckTimeoutMs: 400 } });
  try {
    await gatePublishCheck(env); // the check publish() started never answers: it times out
    await waitFor(env, () => !queries(env).spinner(), 'the publish-started check to time out', 3000);
    await settle(env, 300);
    const { text, button, tick } = queries(env);
    assert.match(text(), /could not finish/i, 'the sheet says the check could not finish');
    assert.deepEqual(env.state.published, [], 'nothing was published in the click whose check timed out');
    assert.equal(button('Publish to Pega').disabled, true, 'Publish waits for Check again or Publish anyway');
    assert.ok(tick(), 'a Publish anyway tick is offered');
    assert.ok(button('Check again'), 'a Check again button is offered');
    // Check again: Pega answers now, so the name gets its new release.
    env.state.gate = null;
    await click(env, 'Check again');
    await waitFor(env, () => queries(env).keyShown() === `${KEY}V2` || /publishes as Studio_Forms_CustomerOverviewV2/.test(queries(env).text()), 'the retried check', 3000);
    await waitFor(env, () => { const b = queries(env).button('Publish to Pega'); return !!b && !b.disabled; }, 'Publish ready after the retry', 3000);
    assert.doesNotMatch(queries(env).text(), /could not finish/i, 'the could-not-check line is gone after a good answer');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the checked publish', 4000);
    assert.deepEqual(env.state.published, [`${KEY}V2`], 'the retried check gave the new release');
  } finally { await unmount(); }
});

test('leftover 2026-12-21: after a publish-started check times out, ticking Publish anyway publishes under the same name', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env, { props: { releaseCheckTimeoutMs: 400 } });
  try {
    await gatePublishCheck(env);
    await waitFor(env, () => !queries(env).spinner(), 'the publish-started check to time out', 3000);
    await settle(env, 300);
    assert.deepEqual(env.state.published, [], 'nothing was published in the timed-out click');
    env.state.gate = null;
    await env.B.act(async () => { queries(env).tick().click(); });
    await settle(env, 20);
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1, 'the explicit same-name publish', 4000);
    assert.deepEqual(env.state.published, [KEY], 'Publish anyway publishes under the same name');
  } finally { await unmount(); }
});

/** The release-check tick (Publish under this name without the check), not the sheet's other confirm ticks. */
function releaseTick(env: RenderEnv): any {
  return queries(env).$('label.gate-override').find(el => /without the check/.test(String(el.textContent)))?.querySelector('input');
}

test('review 2026-12-21: a publish-started check with the authoring tool down (no clear answer) stops the publish and asks', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const answer = await gatePublishCheck(env);
    env.state.authoring = 'down';
    answer(); // every authoring call now fails: freshRelease ends with no answer
    await waitFor(env, () => !queries(env).spinner() && /Could not check which release/.test(queries(env).text()), 'the failed publish-started check', 3000);
    await settle(env, 200);
    assert.deepEqual(env.state.published, [], 'nothing was published in the click whose check failed');
    assert.equal(queries(env).button('Publish to Pega').disabled, true, 'Publish waits for Check again or the tick');
    assert.ok(releaseTick(env), 'the release tick is offered');
    assert.equal(releaseTick(env).checked, false);
  } finally { await unmount(); }
});

test('review 2026-12-21: a publish-started check whose authoring call fails (HTTP 500) stops the publish and asks', async () => {
  const env = await setupEnv({ hosted: true, inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const answer = await gatePublishCheck(env);
    // The authoring call fails with HTTP 500 (the call rejects; checkRegistration reads it as no answer).
    env.state.authoring = '500';
    answer();
    await waitFor(env, () => !queries(env).spinner() && /Could not (finish )?check(ing)? which release/.test(queries(env).text()), 'the failed publish-started check', 3000);
    await settle(env, 200);
    assert.deepEqual(env.state.published, [], 'nothing was published in the click whose check threw');
    assert.equal(queries(env).button('Publish to Pega').disabled, true, 'Publish waits for Check again or the tick');
  } finally { await unmount(); }
});

test('review 2026-12-21: Check again resets the tick, so a second failure asks again', async () => {
  const env = await setupEnv({ inPega: [KEY], authoring: 'down', records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { text, spinner } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && /Could not check which release/.test(text()), 'the failed check', 3000);
    await click(env, 'Continue');
    await env.B.act(async () => { releaseTick(env).click(); });
    await settle(env, 20);
    assert.equal(queries(env).button('Publish to Pega').disabled, false, 'ticked: Publish is offered');
    const calls = queries(env).auth().length;
    await click(env, 'Check again');
    await waitFor(env, () => queries(env).auth().length > calls && !queries(env).spinner() && /Could not check which release/.test(queries(env).text()), 'the second failed check', 3000);
    await settle(env, 60);
    assert.equal(releaseTick(env).checked, false, 'the tick is cleared by Check again');
    assert.equal(queries(env).button('Publish to Pega').disabled, true, 'the second failure asks again');
    assert.deepEqual(env.state.published, []);
  } finally { await unmount(); }
});

test('review 2026-12-21: the could-not-check gate applies only to an editable standalone publish (not snapshot, not library)', async () => {
  const env = await setupEnv({ inPega: [KEY], authoring: 'down', records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    const { text, spinner } = queries(env);
    await click(env, 'Continue');
    await waitFor(env, () => !spinner() && /Could not check which release/.test(text()), 'the failed check', 3000);
    await click(env, 'Continue');
    assert.equal(queries(env).button('Publish to Pega').disabled, true, 'standalone editable: gated');
    await choosePackaging(env, 'library');
    assert.equal(!!releaseTick(env), false, 'library packaging: no release tick');
    assert.doesNotMatch(queries(env).text(), /Could not check which release/, 'library packaging: no could-not-check line');
    assert.doesNotMatch(queries(env).button('Publish to Pega').title ?? '', /could not be asked/, 'library packaging: Publish is not held by the release check');
    await choosePackaging(env, 'standalone');
    assert.ok(releaseTick(env), 'back to standalone: the gate returns');
    await click(env, 'Back');
    await setValue(env, queries(env).$('select')[0], 'snapshot');
    await click(env, 'Continue');
    assert.equal(!!releaseTick(env), false, 'snapshot: no release tick');
    assert.equal(queries(env).button('Publish to Pega').disabled, false, `snapshot: Publish is offered (title: ${queries(env).button('Publish to Pega').title})`);
  } finally { await unmount(); }
});

/** The sample design with a Pega section, which offers Set up straight from step 1. */
function withPegaSection(env: RenderEnv) {
  const design = env.B.createDesign('customer');
  const target = design.root.children.find((child: any) => child.children?.length);
  assert.ok(target, 'the sample has a section');
  target.options = { ...target.options, pegaGroup: true };
  return { design, colors: env.B.resolveTheme(design.theme) };
}
const templateTick = (env: RenderEnv) => queries(env).$('label.check-label').find(el => /Use the template/.test(el.textContent));

test('review 2026-12-29: Go to Set up from step 1 asks Pega about the release; a changed design must be published first', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1', { settings: 'older-settings' })]] });
  const { unmount } = await mount(env, { props: withPegaSection(env) });
  try {
    await click(env, 'Go to Set up in Pega');
    await waitFor(env, () => queries(env).auth().length > 0 && !queries(env).spinner(), 'the release check on step 4', 4000);
    await settle(env, 60);
    assert.match(currentStep(env), /Set up/);
    assert.doesNotMatch(queries(env).text(), /already in Pega\. Changed something/, 'the older release is not offered');
    assert.match(templateTick(env).textContent, /publish it first/);
  } finally { await unmount(); }
});

test('review 2026-12-29: a display-only snapshot has no way to an empty Set up step', async () => {
  const env = await setupEnv();
  env.B.Store.rememberPublishMode('d1', 'snapshot');
  const { unmount } = await mount(env, { props: withPegaSection(env) });
  try { assert.equal(!!queries(env).button('Go to Set up in Pega'), false); } finally { await unmount(); }
});

test('review 2026-12-29: Skip to Set up waits for the release check', async () => {
  const env = await setupEnv({ inPega: [KEY], records: [[KEY, record('d1')]] });
  const { unmount } = await mount(env);
  try {
    let release = () => {};
    env.state.gate = new Promise<void>(resolve => { release = resolve; });
    await click(env, 'Continue');
    await settle(env, 40);
    await click(env, 'Continue');
    await settle(env, 40);
    assert.equal(queries(env).spinner(), true, 'the check is running');
    assert.equal(queries(env).button('Skip to Set up').disabled, true);
    release(); env.state.gate = null;
    await waitFor(env, () => !queries(env).spinner() && !queries(env).button('Skip to Set up').disabled, 'Skip after the check', 4000);
  } finally { await unmount(); }
});

test('review 2026-12-29: More options stays open when its last option is unticked', async () => {
  const env = await setupEnv();
  const { unmount } = await mount(env);
  try {
    await click(env, 'Continue'); await click(env, 'Continue');
    const fold = () => queries(env).$('details.publish-more')[0];
    const dev = () => queries(env).$('label.check-label').find(el => /Development build/.test(el.textContent)).querySelector('input');
    assert.equal(fold().open, false);
    await env.B.act(async () => { dev().click(); }); await settle(env, 30);
    assert.equal(fold().open, true);
    await env.B.act(async () => { dev().click(); }); await settle(env, 30);
    assert.equal(fold().open, true, 'only the person closes it');
  } finally { await unmount(); }
});

test('review 2026-12-29: after publishing, Set up can be left without setting anything up; hidden needs are shown', async () => {
  const env = await setupEnv();
  let closed = 0;
  const { unmount } = await mount(env, { props: { onClose() { closed++; } } });
  try {
    await click(env, 'Continue'); await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
    await click(env, 'Continue');
    await settle(env, 60);
    assert.ok(queries(env).button('Apply ticked changes'), 'Apply stays on the page, so focus has somewhere to be');
    assert.equal(queries(env).button('Apply ticked changes').disabled, true);
    await click(env, 'Close');
    assert.equal(closed, 1);
  } finally { await unmount(); }
});

test('test evidence 2026-12-29: a release carries the test of exactly this design, never an older one', async () => {
  for (const same of [true, false]) {
    const env = await setupEnv();
    const { unmount, props } = await mount(env);
    try {
      const picture = { html: '', css: '', width: 1, height: 1 };
      env.B.keepLatest('d1', { designName: 'x', print: same ? env.B.evidencePrint(props.design) : 'older', at: 1000, pega: '26.1', width: 1, untested: [], states: [{ state: 'filled', checked: 1, problems: ['one'], pega: [], picture }] });
      await click(env, 'Continue'); await click(env, 'Continue');
      await click(env, 'Publish to Pega');
      await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
      const stored = JSON.parse(env.w.localStorage.getItem('constellation-studio.published'))[KEY];
      assert.deepEqual(stored.tested, same ? { at: 1000, problems: 1 } : undefined);
    } finally { await unmount(); }
  }
});

test('review 2026-12-29: Set up never takes a release Pega says it does not have', async () => {
  const env = await setupEnv();
  const first = await mount(env);
  await click(env, 'Continue'); await click(env, 'Continue');
  await click(env, 'Publish to Pega');
  await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
  await env.B.act(async () => { first.root.unmount(); });
  for (const there of [true, false]) {
    if (!there) env.state.inPega.clear(); // deleted in Pega since
    env.w.document.getElementById('root').replaceWith(Object.assign(env.w.document.createElement('div'), { id: 'root' }));
    const { root } = await mount(env, { props: { design: first.props.design } });
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).spinner(), 'the release check', 4000);
    await click(env, 'Continue');
    await waitFor(env, () => !queries(env).button('Skip to Set up').disabled, 'Skip', 4000);
    await click(env, 'Skip to Set up');
    assert.equal(/Set up uses/.test(queries(env).text()), there);
    assert.equal(/publish it first/.test(templateTick(env).textContent), !there);
    await env.B.act(async () => { root.unmount(); });
  }
  env.w.close();
});

test('review 2026-12-29: another publishing mode chosen after the publish must be published before Set up', async () => {
  const env = await setupEnv();
  const { unmount } = await mount(env);
  try {
    await click(env, 'Continue'); await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
    await click(env, 'Continue');
    assert.doesNotMatch(templateTick(env).textContent, /publish it first/, 'just published: Set up may use it');
    await click(env, 'Back'); await click(env, 'Back');
    await setValue(env, queries(env).$('select')[0], 'editable');
    await click(env, 'Continue'); await click(env, 'Continue');
    assert.match(queries(env).text(), /changed after this publish/);
    assert.match(templateTick(env).textContent, /publish it first/);
  } finally { await unmount(); }
});

test('review 2026-12-29 round 2: a publish is noted for the server it went to; another server typed since is not offered to Set up', async () => {
  const env = await setupEnv();
  const { unmount } = await mount(env);
  try {
    env.save('pega', { server: 'https://other.example', appAlias: 'app', pegaVersion: '26.1' });
    await click(env, 'Continue'); await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
    assert.deepEqual(Object.keys(JSON.parse(env.w.localStorage.getItem('constellation-studio.published'))[KEY].servers), ['https://pega.example']);
    await click(env, 'Continue');
    assert.match(templateTick(env).textContent, /publish it first/);
    assert.match(queries(env).text(), /Pega connection changed after this publish/);
  } finally { await unmount(); }
});

test('review 2026-12-29 round 2: another tab that publishes the same name another way takes it from Set up', async () => {
  const env = await setupEnv();
  const { unmount } = await mount(env);
  try {
    await click(env, 'Continue'); await click(env, 'Continue');
    await click(env, 'Publish to Pega');
    await waitFor(env, () => env.state.published.length === 1 && !!queries(env).button('Continue') && !queries(env).button('Continue').disabled, 'the publish', 4000);
    await click(env, 'Continue');
    assert.doesNotMatch(templateTick(env).textContent, /publish it first/);
    const all = JSON.parse(env.w.localStorage.getItem('constellation-studio.published'));
    for (const record of [all[KEY], ...Object.values(all[KEY].servers) as any[]]) record.fieldsMode = 'snapshot';
    env.w.localStorage.setItem('constellation-studio.published', JSON.stringify(all));
    await env.B.act(async () => { env.w.dispatchEvent(new env.w.Event('storage')); });
    assert.match(templateTick(env).textContent, /publish it first/);
  } finally { await unmount(); }
});

test('"Use Pega\'s own fields" chooses Pega fields for this window only: opening it remembers nothing', async () => {
  for (const [props, expected] of [[{}, 'editable'], [{ startWith: 'pega' }, 'pega']] as const) {
    // No fieldsMode on the record: the form was published drawing its fields itself.
    const env = await setupEnv({ inPega: [], records: [[KEY, record('d1', { fieldsMode: undefined })]], storage: {} });
    const { unmount } = await mount(env, { props });
    try {
      await click(env, 'Continue'); await settle(env, 60);
      assert.equal((queries(env).$('select')[0] as unknown as { value: string }).value, expected);
      assert.equal(env.w.localStorage.getItem('constellation-studio.publish-mode'), null, 'nothing is remembered until the person goes on');
    } finally { await unmount(); }
  }
});
