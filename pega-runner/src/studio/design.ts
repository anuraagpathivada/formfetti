import { createContext } from 'react';
import { HOSTED_RUNNER, STUDIO_ORIGINS } from './origins';
import { safeFontHref, validPreview } from './ConstellationPreview';
import type { PreviewPayload } from './ConstellationPreview';
import { validReact } from './SandboxComponent';
// Receives the design from Formfetti (window.postMessage) and decides,
// per Pega property, whether a field renders with Pega's own SDK component or shadcn.
/** Mirrors the studio's libraries (src/libraries.ts). Pega and Material UI render with Pega's own (MUI-based) SDK components. */
export const libraries = ['shadcn', 'pega', 'mui', 'antd', 'fluent', 'mantine', 'carbon', 'bootstrap'] as const;
export type Library = typeof libraries[number];
export interface StudioField {
  property: string;
  library: '' | Library;
  variant: string;
  color: string;
  background: string;
  borderColor: string;
  detail: string;
}
export interface StudioPayload {
  type: 'studio-design';
  name: string;
  library: Library;
  caseType: string;
  colors: Record<string, string>;
  radius: number;
  dark: boolean;
  fields: StudioField[];
  /** Studio CSS and theme for static component snapshots (may be empty). */
  css?: string;
  theme?: string;
  /** Non-field components shown beside the case: data (live via a data page, or sample rows) or a static snapshot. */
  components?: StudioComponent[];
  /** The whole design for views that use a template published from the studio (rendered by StudioTemplate). */
  preview?: unknown;
  /** Design style CSS for the runner page (scoped to .sr). */
  styleCss?: string;
  /** Google Fonts stylesheet for the design's web fonts. */
  fontHref?: string;
  /** The design's body font stack for the library fields (--sc-font). */
  fontFamily?: string;
  /** Designs published as FORM templates, by component key (<Org>_<Library>_<Name>). */
  templates?: Record<string, unknown>;
}
export interface StudioComponent {
  id: string;
  kind: string;
  title: string;
  data?: { spec: import('./StudioData').DataSpec; dataPage: string; parameters: string; sample: unknown[] };
  html?: string;
  /** Your React component (studio src/custom-components.ts runnerReact), run in the studio's sandbox frame. */
  react?: import('./SandboxComponent').ReactSpec;
}

const KEY = 'constellation-studio.run';
const TEMPLATES_KEY = 'constellation-studio.templates';

/** Component keys the studio publishes: <Organisation>_<Library>_<Name> (letters and digits). */
export const isStudioTemplateName = (name: unknown): name is string =>
  typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(name);

// Published template designs are kept per browser (localStorage), so cases opened later, or other steps of a case flow,
// still draw their screen. The studio CSS for their component snapshots is kept once beside them.
interface TemplateStore { css: string; templates: Record<string, PreviewPayload> }
let stored: TemplateStore = { css: '', templates: {} };
try {
  const raw = JSON.parse(localStorage.getItem(TEMPLATES_KEY) ?? 'null');
  if (raw && typeof raw.css === 'string' && raw.templates && typeof raw.templates === 'object') {
    stored = { css: raw.css, templates: Object.fromEntries(Object.entries(raw.templates).filter(([name, value]) => isStudioTemplateName(name) && validPreview(value))) as Record<string, PreviewPayload> };
  }
} catch { /* unreadable storage: start empty */ }

/** The studio design published under this component key, with the studio CSS, if the studio has sent it. */
export function getTemplate(name: string): PreviewPayload | null {
  const template = Object.prototype.hasOwnProperty.call(stored.templates, name) ? stored.templates[name] : null;
  return template ? { ...template, css: template.css || stored.css } : null;
}

function storeTemplates(templates: unknown, css: string | undefined) {
  if (!templates || typeof templates !== 'object' || Array.isArray(templates)) return;
  const valid = Object.entries(templates).filter(([name, value]) => isStudioTemplateName(name) && validPreview(value)) as [string, PreviewPayload][];
  if (!valid.length) return;
  stored = { css: css || stored.css, templates: { ...stored.templates, ...Object.fromEntries(valid) } };
  try { localStorage.setItem(TEMPLATES_KEY, JSON.stringify(stored)); } catch { /* storage full: kept in memory for this tab */ }
}
let current: StudioPayload | null = null;
const listeners = new Set<() => void>();

try { current = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { current = null; }

export function getDesign() { return current; }
/** True below a form or template the run design already draws. A Pega form nested in it (an embedded view such as
 *  "Incident details" on Motor Claims' ReportMotorIncident) then keeps Pega's own form: the design is the step's, and
 *  drawing it again inside the nested view repeated its heading and record layout (live 2026-12-22, M-15003/M-15005).
 *  The Work Portal draws the template on the configured view only. */
export const DesignDrawn = createContext(false);
export function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

function valid(data: any): data is StudioPayload {
  return data && data.type === 'studio-design' && libraries.includes(data.library) && Array.isArray(data.fields) && typeof data.colors === 'object'
    && (data.components === undefined || (Array.isArray(data.components) && data.components.every((item: any) => item && typeof item.id === 'string' && (item.data === undefined || (item.data.spec && typeof item.data.dataPage === 'string')) && (item.html === undefined || typeof item.html === 'string') && (item.react === undefined || validReact(item.react)))))
    && (data.css === undefined || typeof data.css === 'string')
    && (data.styleCss === undefined || (typeof data.styleCss === 'string' && data.styleCss.length < 40000 && !/<\/style|@import|url\(/i.test(data.styleCss)))
    && (data.fontHref === undefined || data.fontHref === '' || safeFontHref(data.fontHref));
}

const allowed = STUDIO_ORIGINS;
/** Applies a design from the studio (a message or the studio server); false when it is not a valid design. */
function apply(data: unknown): boolean {
  if (!valid(data)) return false;
  // An invalid preview is dropped (the rest of the design still applies); StudioTemplate validates it again before use.
  storeTemplates(data.templates, data.css);
  current = { ...(validPreview(data.preview) ? data : { ...data, preview: undefined }), templates: undefined };
  try { sessionStorage.setItem(KEY, JSON.stringify(current)); } catch { /* very large designs: keep in memory only */ }
  applyTheme(current);
  listeners.forEach(listener => listener());
  return true;
}
window.addEventListener('message', event => {
  if (!allowed.includes(event.origin)) return;
  if (apply(event.data)) lastPulled = Math.max(lastPulled, Date.now());
});

// Run in Pega also leaves the design on the studio dev server (/runner-payload), so a runner tab the studio cannot
// reach by window name (opened by hand, reloaded, a second window) still gets the latest design: on load, and when the
// tab comes back into view. Only a newer design than the one shown is applied.
const PULLED = 'constellation-studio.runner-pulled';
let lastPulled = Number(sessionStorage.getItem(PULLED) ?? 0) || 0;
let pulling = false;
export async function pullLatestDesign(fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  if (pulling) return false;
  pulling = true;
  try {
    // Online, the runner's own server reads the design from the studio's database with the runner ticket (cookie).
    for (const origin of HOSTED_RUNNER ? [window.location.origin] : allowed) {
      try {
        const response = await fetcher(`${origin}/runner-payload`, { credentials: HOSTED_RUNNER ? 'same-origin' : 'omit', cache: 'no-store' });
        if (response.status !== 200) { if (response.status === 204) return false; continue; }
        const { at, payload } = await response.json();
        if (typeof at !== 'number' || at <= lastPulled) return false;
        if (!apply(payload)) return false;
        lastPulled = at;
        try { sessionStorage.setItem(PULLED, String(at)); } catch { /* storage full */ }
        return true;
      } catch { /* studio not on this address */ }
    }
    return false;
  } finally { pulling = false; }
}
void pullLatestDesign();
window.addEventListener('focus', () => { void pullLatestDesign(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void pullLatestDesign(); });
if (window.opener) for (const origin of allowed) { try { window.opener.postMessage({ type: 'studio-runner-ready' }, origin); } catch { /* opener gone */ } }
if (current) applyTheme(current);

/** Exposes the studio theme as --sc-* CSS variables for the shadcn-style fields. */
function applyTheme(design: StudioPayload) {
  const root = document.documentElement;
  Object.entries(design.colors).forEach(([token, value]) => {
    if (/^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(`--sc-${token}`, value);
  });
  root.style.setProperty('--sc-radius', `${design.radius / 16}rem`);
  // Only a plain font list (names, quotes, commas, hyphens) reaches the page's CSS.
  if (typeof design.fontFamily === 'string' && /^[\w\s"',.-]{1,200}$/.test(design.fontFamily)) root.style.setProperty('--sc-font', design.fontFamily);
  else root.style.removeProperty('--sc-font');
  // Design style (motion, surfaces, gradients…) for the page around Pega's views.
  let style = document.getElementById('studio-style') as HTMLStyleElement | null;
  if (!style) { style = document.createElement('style'); style.id = 'studio-style'; document.head.appendChild(style); }
  style.textContent = design.styleCss ?? '';
  // Web fonts of the design style.
  let font = document.getElementById('studio-font') as HTMLLinkElement | null;
  if (design.fontHref && safeFontHref(design.fontHref)) {
    if (!font) { font = document.createElement('link'); font.id = 'studio-font'; font.rel = 'stylesheet'; document.head.appendChild(font); }
    if (font.href !== design.fontHref) font.href = design.fontHref;
  } else font?.remove();
}

const normalise = (property: string) => property.replace(/^\./, '');
export function fieldFor(propName: string | undefined): StudioField | undefined {
  if (!current || !propName) return undefined;
  const target = normalise(propName);
  return current.fields.find(field => normalise(field.property) === target);
}
/** The library a field renders with; 'mui' maps to 'pega' because the React SDK components are Material UI. */
export function libraryFor(propName: string | undefined): Library {
  const field = fieldFor(propName);
  const library = field?.library || current?.library || 'pega';
  return library === 'mui' ? 'pega' : library;
}
