import { render } from '@testing-library/react';
import ConstellationPreview from './ConstellationPreview';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';
import { drawnNodes, snapshot } from './evidence-page';

(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
const n = (id: string, kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const payload = (values: Record<string, unknown> = {}): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Claim', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#7c5cc4' },
  themeCss: '', css: '', values, root: n('root', 'column', {}, [
    n('policy', 'input', { text: 'Policy', property: 'Policy', required: true }),
    n('agree', 'switch', { text: 'Agree', property: 'Agree', required: true })
  ])
});
const drawn = (container: Element, id: string) => drawnNodes(container).find(node => node.id === id)!;

test('each evidence state is what the preview really draws', () => {
  const filled = render(<ConstellationPreview payload={payload({ Policy: 'AB1', Agree: true })} notes={false} />);
  expect(drawn(filled.container, 'policy')).toMatchObject({ values: ['AB1'], editable: true });
  expect(drawn(filled.container, 'agree').values).toHaveLength(1);
  filled.unmount();
  const empty = render(<ConstellationPreview payload={payload()} notes={false} />);
  expect(drawn(empty.container, 'policy').values).toEqual([]);
  expect(drawn(empty.container, 'agree').values).toEqual([]);
  empty.unmount();
  const readOnly = render(<ConstellationPreview payload={payload({ Policy: 'AB1' })} notes={false} readOnly />);
  expect(drawn(readOnly.container, 'policy').editable).toBe(false);
  expect(drawn(readOnly.container, 'policy').text).toContain('AB1');
  readOnly.unmount();
  const errors = render(<ConstellationPreview payload={payload()} notes={false} attempted />);
  expect(drawn(errors.container, 'policy').text).toContain('Policy is required.');
  expect(drawn(errors.container, 'agree').text).toContain('Agree is required.');
});

test('a picture keeps typed values and cannot run anything', () => {
  const root = document.createElement('div');
  root.innerHTML = '<input id="a"><input id="b" type="checkbox"><textarea></textarea><select><option>x</option><option>y</option></select><a href="javascript:alert(1)" onclick="alert(1)">go</a><iframe title="Chat" src="https://example.com"></iframe><script>alert(1)</script>';
  root.querySelector<HTMLInputElement>('#a')!.value = 'typed';
  root.querySelector<HTMLInputElement>('#b')!.checked = true;
  root.querySelector('textarea')!.value = 'long';
  root.querySelector('select')!.selectedIndex = 1;
  const { html } = snapshot(root);
  const copy = document.createElement('div');
  copy.innerHTML = html;
  expect(copy.querySelector('#a')).toHaveAttribute('value', 'typed');
  expect(copy.querySelector('#b')).toHaveAttribute('checked');
  expect(copy.querySelector('textarea')).toHaveTextContent('long');
  expect(copy.querySelectorAll('option')[1]).toHaveAttribute('selected');
  expect(html).not.toMatch(/javascript:|onclick|<script|<iframe/);
  expect(copy).toHaveTextContent('Chat: not in this picture');
});
