// Runs one React component (your own component's TSX) for the studio, isolated: this page is framed with
// sandbox="allow-scripts" (an opaque origin, so no access to the studio's storage, sign-in or Pega session) and its
// own security policy forbids any network connection. It compiles the code with sucrase, renders it with the props the
// studio sends, and reports back whether it rendered (and its height). Nothing else is ever sent out.
import * as React from 'react';
import * as Styled from 'styled-components';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { transform } from 'sucrase';

interface Run { type: 'studio-component'; id: string; code: string; settings: Record<string, unknown>; theme: Record<string, string>; value?: unknown; values?: Record<string, unknown>; readOnly?: boolean; stateKey?: string }
let root: Root | null = null;
// Runs only with an opaque origin (the page's own policy sandboxes it). Anything else means it was opened in a way that
// would give component code the studio's origin: refuse.
const isolated = window.origin === 'null';
const reply = (message: Record<string, unknown>) => window.parent.postMessage(message, '*');

class Boundary extends React.Component<{ id: string; children?: React.ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: unknown) { return { error: error instanceof Error ? error.message : String(error) }; }
  componentDidCatch(error: unknown) { reply({ type: 'studio-component-ready', id: this.props.id, ok: false, error: error instanceof Error ? error.message : String(error) }); }
  render() { return this.state.error ? React.createElement('p', { style: { color: 'var(--studio-destructive)', font: '13px system-ui', margin: 0 } }, `The component failed: ${this.state.error}`) : this.props.children; }
}

const compiled = new Map<string, React.ComponentType<Record<string, unknown>>>();
function compile(code: string): React.ComponentType<Record<string, unknown>> {
  const js = transform(code, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'classic', production: true }).code;
  const module: { exports: Record<string, unknown> } = { exports: {} };
  const require = (name: string) => {
    if (name === 'react') return React;
    // Styling without inline styles (Pega's component rules): Pega's builder bundles styled-components too.
    if (name === 'styled-components') return { ...Styled, __esModule: true };
    if (name === './studio-component') return {};
    throw new Error(`Only react and styled-components can be imported (found ${name}).`);
  };
  new Function('module', 'exports', 'require', 'React', js)(module, module.exports, require, React);
  const Component = module.exports.default as React.ComponentType<Record<string, unknown>> | undefined;
  if (typeof Component !== 'function') throw new Error('The code has no default component (export default function Component(props)).');
  return Component;
}
window.addEventListener('message', event => {
  if (!isolated || event.source !== window.parent) return;
  const data = event.data as Run;
  if (!data || data.type !== 'studio-component' || typeof data.code !== 'string' || data.code.length > 60_000) return;
  try {
    for (const [token, value] of Object.entries(data.theme ?? {})) if (/^#[0-9a-f]{6}$/i.test(value)) document.documentElement.style.setProperty(`--studio-${token}`, value);
    // Compiled once per code: a new value must update the component, not replace it (a recompile gives React a new
    // component type, which remounts it and drops keyboard focus: after a click, End no longer reached the slider).
    const Component = compiled.get(data.code) ?? compile(data.code);
    compiled.clear(); compiled.set(data.code, Component);
    root ??= createRoot(document.getElementById('root')!);
    root.render(React.createElement(Boundary, { id: data.id, key: `${data.id}${data.code.length}:${String(data.stateKey ?? '').slice(0, 20)}` },
      React.createElement(Component, { settings: data.settings ?? {}, theme: data.theme ?? {}, value: data.value, values: data.values ?? {}, set: data.readOnly ? undefined : (value: unknown) => reply({ type: 'studio-component-set', id: data.id, value: typeof value === 'object' ? JSON.stringify(value) : value }) })));
    requestAnimationFrame(() => requestAnimationFrame(() => reply({ type: 'studio-component-ready', id: data.id, ok: true, height: Math.ceil(document.documentElement.scrollHeight) })));
  } catch (error) {
    reply({ type: 'studio-component-ready', id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});
new ResizeObserver(() => reply({ type: 'studio-component-size', height: Math.ceil(document.documentElement.scrollHeight) })).observe(document.body);
reply({ type: 'studio-component-hello' });
