// Opens one React component the way Pega does (React 18, styled-components 5) in a page without a browser (jsdom), once per
// state, and says what went wrong. Started by scripts/component-check.ts as its own process, with the work on stdin as
// { code, modules, root, states: [{ name, settings, value, values, readOnly }], theme } and the answer as the last line.
//
// Node's --permission lets this process read the installed packages only: no other files, no writes, no other programs. From
// Node 25 on it also closes the network; on a Mac the system does (component-check.ts, mountCommand). Elsewhere with an older
// Node only lockDown stands in the way: before the component's code runs, the ways Node opens a connection or asks for an
// address are replaced by errors, and loading modules and `process` are taken away. The component shares this script's world,
// so that stops code that tries, not code written to get around it. Its author can also lie about the result: the check helps
// people who write components, and reading the code stays the person's part.
import dgram from 'node:dgram';
import dns from 'node:dns';
import { writeSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const { code, modules, root, states, theme, saves, mark } = JSON.parse(input);
const node = globalThis.process, leave = node.exit.bind(node), write = JSON.stringify;
const own = createRequire(path.join(root, 'package.json'));
const pega = createRequire(path.join(modules, 'anything.js'));

const { JSDOM } = own('jsdom');
const dom = new JSDOM('<!doctype html><html lang="en"><head><title>Component</title></head><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const { window } = dom;
for (const name of ['window', 'document', 'navigator', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'Event', 'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'DOMRect']) {
  Object.defineProperty(globalThis, name, { value: name === 'window' ? window : typeof window[name] === 'function' && /^[a-z]/.test(name) ? window[name].bind(window) : window[name], configurable: true, writable: true });
}
// Real browsers have these; jsdom does not.
const quiet = class { observe() {} unobserve() {} disconnect() {} };
for (const target of [globalThis, window]) {
  target.ResizeObserver = quiet;
  target.IntersectionObserver = quiet;
  target.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) { try { delete target[name]; } catch { /* not there */ } }
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no canvas (axe measures text with one), and draws its animation frames with setInterval.
window.HTMLCanvasElement.prototype.getContext = () => null;
const { setTimeout: later, clearTimeout: forget } = globalThis;
for (const target of [globalThis, window]) {
  target.requestAnimationFrame = draw => later(() => draw(performance.now()), 16);
  target.cancelAnimationFrame = timer => forget(timer);
}

// Timers still running after the component is gone.
const running = new Set();
const { setInterval: start, clearInterval: stop } = globalThis;
globalThis.setInterval = (...args) => { const timer = start(...args); running.add(timer); return timer; };
globalThis.clearInterval = timer => { running.delete(timer); stop(timer); };
window.setInterval = globalThis.setInterval;
window.clearInterval = globalThis.clearInterval;

const React = pega('react');
const { createRoot } = pega('react-dom/client');
const { act } = pega('react-dom/test-utils');
const axe = own('axe-core');
const { transform } = own('sucrase');

const problems = [];
const saved = [];
const add = (state, kind, text) => { if (!problems.some(item => item.kind === kind && item.text === text)) problems.push({ state, kind, text }); };
const message = error => String(error?.message ?? error).split('\n')[0].replace(/\.+$/, '').slice(0, 300);

let current = 'Loading';
const report = (...args) => {
  // React formats its warnings as printf: fill the %s in, keep the first line.
  const [first, ...rest] = args;
  const text = typeof first === 'string' ? first.replace(/%s/g, () => String(rest.shift() ?? '')) : message(first);
  // Crashes are reported where they are caught; act() notices belong to this script.
  if (/^(Error: )?Not implemented:|The above error occurred|Error: Uncaught|Consider adding an error boundary|not wrapped in act|ReactDOMTestUtils\.act/.test(text)) return;
  add(current, 'react', message(text.replace(/^Warning: /, '')));
};
// A console of its own: Node's carries a stream, and with it a way to the network.
const silent = Object.fromEntries(['log', 'info', 'debug', 'trace', 'table', 'dir', 'group', 'groupCollapsed', 'groupEnd', 'time', 'timeEnd', 'timeLog', 'count', 'countReset', 'assert', 'clear'].map(name => [name, () => {}]));
for (const target of [globalThis, window]) Object.defineProperty(target, 'console', { value: { ...silent, error: report, warn: report }, configurable: true, writable: true });
// React hands an error in an event handler to the window; `caught` is the open state's own recorder.
let caughtNow = () => {};
window.addEventListener('error', event => { event.preventDefault(); caughtNow(event.error ?? event.message); });

// The mark says that the answer is this script's and not a line the component printed.
const answer = () => { writeSync(1, `\n${mark}${write({ problems, saved })}\n`); leave(0); };
// A late error in the component's own promise or timer must not hide the other results.
node.on('uncaughtException', error => add(current, 'crash', message(error)));
node.on('unhandledRejection', error => add(current, 'crash', message(error)));

/** After this nothing can be loaded, and `process` is only what packages ask it for. */
const lockDown = () => {
  // jsdom has a browser's network of its own (an iframe brings back what was deleted above), built on these.
  const refuse = () => { throw new Error('a component cannot use the network'); };
  const shut = (target, names) => { for (const name of names) if (name in target) Object.defineProperty(target, name, { value: refuse, writable: false, configurable: false }); };
  shut(net.Socket.prototype, ['connect']); shut(net.Server.prototype, ['listen']); shut(dgram.Socket.prototype, ['bind', 'connect', 'send']);
  shut(net, ['connect', 'createConnection', 'createServer', '_createServerHandle']); shut(tls, ['connect']); shut(dgram, ['createSocket']);
  for (const target of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) shut(target, ['lookup', 'lookupService', 'resolve', 'reverse', ...Object.getOwnPropertyNames(target).filter(name => /^resolve/.test(name))]);
  // Node hands the real `process` to its own listeners, where a component could pick it up.
  shut(node, ['kill', '_kill', 'getBuiltinModule', 'binding', '_linkedBinding', 'dlopen', 'execve', 'abort', 'report', 'stdout', 'stderr', 'stdin', 'openStdin', '_debugProcess', '_debugEnd', '_startProfilerIdleNotifier', '_getActiveHandles', '_getActiveRequests', 'getActiveResourcesInfo']);
  registerHooks({ resolve(name) { throw new Error(`"${name}" cannot be loaded`); } });
  Object.defineProperty(globalThis, 'process', { value: Object.freeze({ env: Object.freeze({ NODE_ENV: 'development' }), nextTick: queueMicrotask }), configurable: false, writable: false });
};

let Component;
try {
  const compiled = transform(code, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'automatic', production: true }).code;
  const allowed = { react: React, 'react/jsx-runtime': pega('react/jsx-runtime'), 'styled-components': pega('styled-components'), './studio-component': {} };
  const exported = {};
  lockDown();
  const load = name => { if (Object.hasOwn(allowed, name)) return allowed[name]; throw new Error(`"${name}" cannot be imported`); };
  new Function('exports', 'require', 'process', 'module', compiled)(exported, load, undefined, undefined);
  Component = exported.default;
  if (typeof Component !== 'function' && typeof Component !== 'object') throw new Error('there is no default export');
} catch (error) { add('Loading', 'crash', message(error)); answer(); }

class Boundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { this.props.caught(error); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Does this fit the Pega type of the property it is saved to? (Empty clears any property.) */
const fits = value => {
  const text = String(value).trim();
  if (!text) return true;
  switch (saves?.type) {
    case 'Integer': return typeof value !== 'boolean' && /^-?\d+$/.test(text);
    case 'Decimal': return typeof value !== 'boolean' && /^-?\d+(\.\d+)?$/.test(text);
    case 'TrueFalse': return text === 'true' || text === 'false';
    case 'Date': return /^\d{4}-\d{2}-\d{2}$/.test(text) || /^\d{8}$/.test(text);
    default: return true;
  }
};
const plain = value => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
// What a person would call the control: its label first (React's generated names and ids say nothing).
const nameOf = element => {
  const words = [element.getAttribute('aria-label'), element.matches('select') ? '' : element.textContent, element.closest('label')?.textContent, element.labels?.[0]?.textContent, element.getAttribute('placeholder'), element.type === 'radio' ? element.value : ''];
  return (words.find(word => word?.trim()) ?? element.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 40);
};
const CONTROLS = 'button, input, select, textarea, [role="button"], [role="radio"]:not(input), [role="checkbox"]:not(input), [role="switch"]:not(input)';
const slow = /setTimeout|requestAnimationFrame|debounce/i.test(code);
// The controls that saved something: read-only, each of them must be switched off.
const savers = new Set();

async function open(state) {
  current = state.name;
  const box = window.document.createElement('main');
  for (const [name, colour] of Object.entries(theme)) box.style.setProperty(`--studio-${name}`, colour);
  window.document.body.append(box);
  const page = createRoot(box);
  let crashed = false;
  let doing = '';
  const writes = [];
  // Code with a timer may save a moment later (a debounce): wait for it after opening and after the first few controls.
  const settle = long => safely(() => new Promise(done => { later(done, slow && long ? 700 : 20); }));
  const caught = error => { crashed = true; add(state.name, 'crash', `${doing ? `${doing}: ` : ''}${message(error)}`); };
  caughtNow = caught;
  const set = next => { writes.push(next); };
  const props = { settings: state.settings, value: state.value, values: state.values, theme, ...(state.readOnly ? {} : { set }) };
  const safely = async action => { try { await act(async () => { await action(); }); } catch (error) { caught(error); } };
  await safely(() => page.render(React.createElement(Boundary, { caught }, React.createElement(Component, props))));
  await settle(true);
  if (writes.length) add(state.name, 'opening', `it saved ${JSON.stringify(writes[0]) ?? 'undefined'} on opening, before anybody did anything`);
  if (!crashed) {
    const result = await axe.run(box, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], rules: { 'color-contrast': { enabled: false } } });
    for (const violation of result.violations) if (!problems.some(item => item.kind === 'access' && item.text.startsWith(violation.help))) add(state.name, 'access', `${violation.help} (${violation.nodes[0].html.slice(0, 120)})`);
  }
  // A value that is not there, turned into text by mistake.
  const shown = /\b(undefined|NaN|\[object Object\])/.exec(box.textContent ?? '');
  if (shown && !crashed) add(state.name, 'text', `it shows the word "${shown[1]}"`);
  // Use it: press every button and choice, type in every box. Nothing may crash, and what it saves must fit a property.
  const controls = crashed ? 0 : box.querySelectorAll(CONTROLS).length;
  for (let at = 0; at < Math.min(controls, 40) && !crashed; at += 1) {
    const element = box.querySelectorAll(CONTROLS)[at];
    if (!element || element.matches(':disabled, [aria-disabled="true"]')) continue;
    const typed = element.matches('textarea, input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=submit])');
    if (typed && element.readOnly) continue;
    if (state.readOnly && savers.has(nameOf(element))) { add(state.name, 'locked', `"${nameOf(element)}" can still be used. Disable it (in a drawing: aria-disabled="true") when there is no set`); continue; }
    writes.length = 0;
    const name = nameOf(element);
    doing = `${typed ? 'typing in' : element.matches('select') ? 'choosing in' : 'pressing'} "${name}"`;
    await safely(() => {
      if (!typed && !element.matches('select')) { if (element.click) element.click(); else element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); return; }
      const next = element.matches('select') ? element.options[element.options.length - 1]?.value ?? '' : ({ number: '4', range: element.max || '4', date: '2027-01-15', color: '#336699', time: '10:30' })[element.type] ?? 'Example';
      const proto = element.matches('select') ? window.HTMLSelectElement : element.matches('textarea') ? window.HTMLTextAreaElement : window.HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(element, next);
      element.dispatchEvent(new window.Event('input', { bubbles: true }));
      element.dispatchEvent(new window.Event('change', { bubbles: true }));
      element.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true }));
    });
    await settle(state === states[0] && at < 5);
    if (writes.length) savers.add(name);
    for (const value of writes) {
      if (!plain(value)) add(state.name, 'value', `${doing} saved ${value === undefined ? 'nothing (undefined)' : JSON.stringify(value)?.slice(0, 80)}`);
      else if (!saves) add(state.name, 'nowhere', `${doing} saved ${JSON.stringify(value)}`);
      else if (!fits(value)) add(state.name, 'type', `${doing} saved ${JSON.stringify(value)} to ${saves.property}, which is ${saves.type}${saves.type === 'Date' ? ' (save 2027-01-15)' : ''}`);
      else if (saved.length < 3 && !saved.some(item => item.value === value)) saved.push({ doing, value });
    }
  }
  doing = 'closing it';
  await safely(() => page.unmount());
  if (running.size) { add(state.name, 'timer', 'a timer keeps running after the component is closed'); for (const timer of running) stop(timer); running.clear(); }
  box.remove();
}

try { for (const state of states) await open(state); answer(); } catch (error) { writeSync(2, `${error?.stack ?? error}\n`); leave(3); }
