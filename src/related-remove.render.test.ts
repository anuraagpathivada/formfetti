// The exported app's Related cases part (runtime/StudioCase.tsx RelatedLive) in jsdom: removing a relation asks first and
// can be switched off (forum t/14513: Pega's own widget removes at once and has no setting for it).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
after(() => {
  for (const handle of (process as any)._getActiveHandles() as any[]) {
    if (handle?.constructor?.name === 'MessagePort') { try { handle.close(); } catch { /* closed */ } }
  }
});

async function mount(options: Record<string, unknown>, unrelate: (key: string) => Promise<void>, part: { kind: string; live?: Record<string, unknown> } = { kind: 'relatedcases' }) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost:5174/' });
  const w = dom.window;
  for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    try { Object.defineProperty(globalThis, key, { value: w[key] ?? (key === 'requestAnimationFrame' ? (cb: () => void) => setTimeout(cb, 0) : key === 'cancelAnimationFrame' ? clearTimeout : undefined), configurable: true, writable: true }); } catch { /* defined */ }
  }
  Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const esbuild = require('esbuild');
  const built = await esbuild.build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import { act, createElement } from 'react'; import { CaseWidget } from './src/runtime/StudioCase'; export { createRoot, act, createElement, CaseWidget };`, resolveDir: root, loader: 'tsx', sourcefile: 'entry.tsx' },
    bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', nodePaths: [path.join(root, 'node_modules')],
    plugins: [{ name: 'beside', setup(build: any) { build.onResolve({ filter: /^\.\/(rich|studio)$/ }, (args: { path: string }) => ({ path: path.join(root, 'src', args.path.slice(2) + '.ts') })); } }],
  });
  esbuild.stop();
  const module = { exports: {} as any };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(module, module.exports, require);
  const B = module.exports;
  const live = { info: { ID: 'ORG-WORK M-1' }, related: [{ key: 'ORG-WORK M-2', id: 'M-2', name: 'Other claim' }], unrelate, ...part.live };
  const node = { id: 'r', kind: part.kind, name: 'Related', text: 'Related', detail: '', options, children: [] };
  const app = B.createRoot(w.document.getElementById('root'));
  await B.act(async () => { app.render(B.createElement(B.CaseWidget, { node, live, children: null })); });
  const click = async (element: any) => { await B.act(async () => { element.click(); }); };
  return { w, click, unmount: () => B.act(async () => { app.unmount(); }) };
}

test('removing a relation asks first; Keep leaves it, Remove removes it', async () => {
  const removed: string[] = [];
  const { w, click, unmount } = await mount({}, async key => { removed.push(key); });
  const ask = w.document.querySelector('button[aria-label="Remove the relation to M-2"]');
  assert.ok(ask, 'a remove button');
  await click(ask);
  assert.deepEqual(removed, [], 'nothing removed by the first click');
  const buttons = () => [...w.document.querySelectorAll('button')] as any[];
  assert.ok(w.document.querySelector('[role="group"]')?.textContent.includes('Remove the relation?'));
  await click(buttons().find(button => button.textContent === 'Keep'));
  assert.deepEqual(removed, []);
  assert.ok(w.document.querySelector('button[aria-label="Remove the relation to M-2"]'), 'asked again after Keep');
  await click(w.document.querySelector('button[aria-label="Remove the relation to M-2"]'));
  await click(buttons().find(button => button.textContent === 'Remove'));
  assert.deepEqual(removed, ['ORG-WORK M-2']);
  await unmount();
});

test('"Remove a relation" off: no remove button', async () => {
  const { w, unmount } = await mount({ remove: false }, async () => undefined);
  assert.equal(w.document.querySelector('button[aria-label="Remove the relation to M-2"]'), null);
  assert.ok(w.document.body.textContent.includes('Other claim'), 'the relation is still listed');
  await unmount();
});

test('Escape in the question keeps the relation; focus goes back to its ×', async () => {
  const removed: string[] = [];
  const { w, click, unmount } = await mount({}, async key => { removed.push(key); });
  await click(w.document.querySelector('button[aria-label="Remove the relation to M-2"]'));
  const group = w.document.querySelector('[role="group"]');
  const { act } = require('react');
  await act(async () => { group.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.deepEqual(removed, []);
  assert.equal(w.document.activeElement?.getAttribute('aria-label'), 'Remove the relation to M-2');
  await unmount();
});

test('files of the case: a file opened again is read again and never starts with its old address; PDFs and pictures get their own type (review 2027-01-01)', async () => {
  const made: string[] = [], gone: string[] = [], real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let release = () => {}, hold = false;
  URL.createObjectURL = (blob => { made.push((blob as Blob).type); return `blob:test/${made.length}`; }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = url => { gone.push(url); };
  try {
    const file = async (item: { ID: string }) => { if (item.ID === '3') throw new Error('The file could not be read (HTTP 404).'); if (hold) await new Promise<void>(done => { release = done; }); return new Blob(['<script>1</script>']); };
    const attachments = [{ ID: '1', type: 'File', name: 'Estimate', fileName: 'estimate.pdf' }, { ID: '2', type: 'File', name: 'Car', fileName: 'car.jpg' }, { ID: '3', type: 'File', name: 'Gone', fileName: 'gone.png' }, { ID: '4', type: 'File', name: 'Page', fileName: 'page.html' }];
    const { w, click, unmount } = await mount({ from: 'attachments', files: 'pictures and PDFs', opens: 'in the page' }, async () => undefined, { kind: 'lightbox', live: { attachments, file, download: async () => undefined } });
    const named = (name: string) => [...w.document.querySelectorAll('button')].find((button: any) => button.textContent === name);
    assert.equal(named('Page'), undefined, 'only pictures and PDFs are listed');
    assert.equal(w.document.querySelector('iframe')?.getAttribute('src'), 'blob:test/1');
    await click(named('Car'));
    assert.equal(w.document.querySelector('img')?.getAttribute('src'), 'blob:test/2');
    assert.deepEqual(made, ['application/pdf', 'image/jpeg'], 'the type comes from the name, so a page named .pdf never runs');
    hold = true;
    await click(named('Estimate'));
    assert.equal(w.document.querySelector('iframe'), null, 'nothing shows before the file is read again');
    hold = false;
    await click(named('Car')); release();
    assert.deepEqual(gone.slice(0, 2), ['blob:test/1', 'blob:test/2']);
    await click(named('Gone'));
    assert.match(w.document.querySelector('[role="alert"]')?.textContent ?? '', /could not be read/);
    await unmount();
    assert.equal(gone.length, made.length, 'every address is given back');
  } finally { URL.createObjectURL = real.create; URL.revokeObjectURL = real.revoke; }
});
