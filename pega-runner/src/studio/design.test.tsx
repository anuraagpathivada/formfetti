import { getDesign, getTemplate, pullLatestDesign } from './design';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

const root: PreviewNode = {
  id: 'r', kind: 'column', name: 'column', text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, children: []
};
const preview = (name: string): PreviewPayload => ({
  type: 'studio-preview', version: 1, name, dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#c2410c' }, themeCss: '', css: '', root
});
const send = (data: unknown, origin = 'http://127.0.0.1:5173') => window.dispatchEvent(new MessageEvent('message', { data, origin }));
const design = { type: 'studio-design', name: 'Open design', library: 'pega', caseType: '', colors: {}, radius: 6, dark: false, fields: [], css: '.studio{}' };

test('published templates from Run in Pega are kept by component key with the studio CSS', () => {
  send({ ...design, templates: { Studio_Forms_Capture: preview('Capture'), 'bad name': preview('x'), Studio_Forms_Broken: { type: 'nope' } } });
  expect(getTemplate('Studio_Forms_Capture')).toMatchObject({ name: 'Capture', css: '.studio{}' });
  expect(getTemplate('Studio_Forms_Broken')).toBeNull();
  expect(getTemplate('bad name')).toBeNull();
  expect(getTemplate('constructor')).toBeNull();
  expect((getDesign() as { templates?: unknown }).templates).toBeUndefined(); // not duplicated in the session copy
  expect(JSON.parse(localStorage.getItem('constellation-studio.templates') ?? '{}').templates).toHaveProperty('Studio_Forms_Capture');
  // A later run adds to them; other origins are ignored.
  send({ ...design, templates: { Studio_Forms_Review: preview('Review') } });
  send({ ...design, templates: { Studio_Forms_Evil: preview('Evil') } }, 'https://example.com');
  expect(getTemplate('Studio_Forms_Capture')).not.toBeNull();
  expect(getTemplate('Studio_Forms_Review')).toMatchObject({ name: 'Review' });
  expect(getTemplate('Studio_Forms_Evil')).toBeNull();
});

test('the design style is applied to the runner page; unsafe CSS is refused', () => {
  send({ ...design, styleCss: '.sr { background: linear-gradient(135deg, #f97316, #db2777); }' });
  expect(document.getElementById('studio-style')?.textContent).toContain('linear-gradient');
  send({ ...design, styleCss: '@import "https://evil.example/x.css";' });
  expect(document.getElementById('studio-style')?.textContent).toContain('linear-gradient'); // rejected message: previous style stays
  send({ ...design, styleCss: 'body { background: url(https://evil.example/x.png) }' });
  expect(document.getElementById('studio-style')?.textContent).not.toContain('evil');
});

test('a runner tab the studio cannot reach still loads the latest Run in Pega design from the studio server', async () => {
  const at = Date.now() + 60000;
  const reply = (status: number, body?: unknown) => Promise.resolve({ status, json: () => Promise.resolve(body) } as Response);
  const calls: string[] = [];
  const fetcher = ((url: string) => { calls.push(url); return reply(200, { at, payload: { ...design, name: 'Pulled design' } }); }) as unknown as typeof fetch;
  expect(await pullLatestDesign(fetcher)).toBe(true);
  expect(getDesign()).toMatchObject({ name: 'Pulled design' });
  expect(calls[0]).toBe('http://127.0.0.1:5173/runner-payload');
  // The same design is not applied twice; nothing handed over yet, or an invalid design, changes nothing.
  expect(await pullLatestDesign(fetcher)).toBe(false);
  expect(await pullLatestDesign((() => reply(204)) as unknown as typeof fetch)).toBe(false);
  expect(await pullLatestDesign((() => reply(200, { at: at + 1, payload: { type: 'nope' } })) as unknown as typeof fetch)).toBe(false);
  expect(getDesign()).toMatchObject({ name: 'Pulled design' });
  // The studio on its other address is tried when the first does not answer.
  const second = ((url: string) => url.startsWith('http://127.0.0.1') ? Promise.reject(new Error('down')) : reply(200, { at: at + 2, payload: { ...design, name: 'From localhost' } })) as unknown as typeof fetch;
  expect(await pullLatestDesign(second)).toBe(true);
  expect(getDesign()).toMatchObject({ name: 'From localhost' });
});
