// App preview of an App shell on the canvas. The shell's
// Work area shows one page of the exported app at a time with sample data: Home (My work), My cases, an open case
// (the Case cockpit the exported app ships, CaseCockpit.tsx, or your case page design) and each page your menu opens.
// The look switch lays one of the six looks (src/shells.ts) over the canvas's colours. Nothing here reads Pega.
import type { ReactNode } from 'react';
import CaseCockpit from './CaseCockpit';
import { sampleCase, when } from './CockpitSetup';
import { COCKPIT_CSS } from './cockpit';
import { cockpitChosen, createFlow } from './flow';
import type { CaseFlow } from './flow';
import { parseMenuItems } from './menu-items';
import { availableKits } from './design-kits';
import { hueChoiceOf, huePreviewCss } from './hue-palette';
import type { HueChoice } from './hue-palette';
import { SHELLS, lookVariables } from './shells';
import { themeCss } from './themes';
import type { ShellLook } from './shells';
import type { Design, StudioNode } from './studio';

/** What the Work area shows: the design ('' = the area as designed), or a page of the app. */
export type AppPage = '' | 'work' | 'cases' | 'queues' | 'case' | `page:${string}`;

export interface PreviewPages {
  /** Pages the menu opens, by design id, with the menu's label. */
  menuPages: { id: string; label: string }[];
}

/** The menu's page items, in menu order (App navigation's Menu items). */
export function menuPagesOf(nav: StudioNode | undefined): PreviewPages['menuPages'] {
  if (!nav) return [];
  const pages = parseMenuItems(String(nav.detail ?? '')).filter(item => /^page:/i.test(item.target)).map(item => ({ id: item.target.slice(5).trim(), label: item.label || 'Page' }));
  // One entry per page, even when two menu items open the same one.
  return pages.filter((entry, index) => pages.findIndex(other => other.id === entry.id) === index);
}

/** The menu target a click on the canvas's App navigation names (its data-studio-nav), as a preview page. */
export function pageForTarget(target: string): AppPage | null {
  if (target === 'work' || target === 'cases' || target === 'queues') return target;
  if (target.startsWith('page:')) return target as AppPage;
  return null;
}

/** The sample case's name: the case type the menu's first New item starts ("New Motor Claim" → Motor Claim). */
export function sampleCaseName(nav: StudioNode | undefined, fallback: string): string {
  const create = parseMenuItems(String(nav?.detail ?? '')).find(item => item.target.startsWith('create'));
  const name = create?.label.replace(/^new\s+/i, '').trim();
  return name && name.toLowerCase() !== 'case' ? name : fallback;
}

/** A look in the preview: one of the six, or "kit:<id>" for one of your kits. */
export type PreviewLook = ShellLook | '' | `kit:${string}` | `hue:${number}:${'calm' | 'vivid'}`;
/** The One colour look as a preview value. */
export const huePreviewLook = (choice: HueChoice): PreviewLook => `hue:${choice.hue}:${choice.mood}`;
const hueOfLook = (look: string) => { const [, hue, mood] = look.split(':'); return hueChoiceOf({ hue: Number(hue), mood }); };

/** The --sc- variables of a look, scoped to the canvas sheet; '' for the design's own colours. */
export function lookCss(look: PreviewLook): string {
  if (!look || look === 'classic') return '';
  if (look.startsWith('hue:')) { const choice = hueOfLook(look); return choice ? huePreviewCss(choice, false) : ''; }
  if (look.startsWith('kit:')) {
    const kit = availableKits().find(item => item.kit.id === look.slice(4))?.kit;
    return kit ? themeCss(kit.theme, '.canvas-sheet.sc-scope.app-look', '--sc-') : '';
  }
  return `.canvas-sheet.sc-scope.app-look { ${lookVariables(look as ShellLook, '--sc-')} }`;
}

/** Whether a preview look is dark (Dusk, or a kit on a dark theme). */
export function previewLookDark(look: PreviewLook, darkThemes: ReadonlySet<string>): boolean {
  if (look === 'dusk') return true;
  if (!look.startsWith('kit:')) return false;
  const kit = availableKits().find(item => item.kit.id === look.slice(4))?.kit;
  return !!kit && darkThemes.has(kit.theme.theme);
}

const SAMPLE_CASES = [
  ['C-1004', 'Open', 'Review', 'Today, 09:12'],
  ['C-1003', 'Pending-Customer', 'Information', 'Yesterday, 16:40'],
  ['C-1002', 'Open', 'Assessment', 'Mon, 11:05'],
  ['C-1001', 'Resolved-Completed', 'Resolution', 'Fri, 14:22'],
] as const;

function SampleCases({ name }: { name: string }) {
  return <section className="app-preview-page" aria-label="My cases (sample)">
    <h2>My cases</h2>
    <p className="app-preview-note">Sample rows: the exported app lists the cases Pega returns for the case type.</p>
    <table className="app-preview-table">
      <thead><tr><th>Case</th><th>Status</th><th>Stage</th><th>Updated</th></tr></thead>
      <tbody>{SAMPLE_CASES.map(([id, status, stage, updated]) => <tr key={id}><td><b>{name}</b> {id}</td><td><span className="app-preview-status">{status}</span></td><td>{stage}</td><td>{updated}</td></tr>)}</tbody>
    </table>
  </section>;
}

/** The Work area's content for one page. draw renders another design's root on the canvas (ghost: no selection). */
export function AppPreviewPage({ page, flow, shellName, homeDesign, caseDesign, pageDesign, inPane, draw: drawDesign }: {
  page: Exclude<AppPage, ''>; flow?: CaseFlow; shellName: string;
  homeDesign?: Design; caseDesign?: Design; pageDesign?: Design;
  /** The shell's right pane shows these beside the case, so the cockpit leaves its own cards out (as the app does). */
  inPane?: { attachments: boolean; pulse: boolean };
  draw: (design: Design) => ReactNode;
}) {
  // Your own components (design.custom) draw in the exported app; the preview says so instead of drawing them wrong.
  const draw = (shown: Design) => <>{Object.keys(shown.custom ?? {}).length > 0 && <p className="app-preview-note">This page has your own components: the exported app draws them; the preview shows their place.</p>}{drawDesign(shown)}</>;
  const homeRoot = homeDesign, caseRoot = caseDesign, pageRoot = pageDesign;
  const sample = flow ?? { ...createFlow(shellName.replace(/\s*[–-]\s*App shell$/i, '') || 'Case'), casePage: { layout: 'cockpit' as const } };
  if (page === 'work') return homeRoot ? <div className="app-preview-page">{draw(homeRoot)}</div> : <section className="app-preview-page" aria-label="My work (sample)">
    <h2>My work</h2>
    <p className="app-preview-note">Ready-made Home: the tasks Pega has for the person who signed in.</p>
    <table className="app-preview-table">
      <thead><tr><th>Task</th><th>Case</th><th>Urgency</th><th>Due</th></tr></thead>
      <tbody>{[['Review details', 'C-1004', 40, 'Today'], ['Approve payment', 'C-1002', 20, 'Tomorrow'], ['Add documents', 'C-1003', 10, 'Fri']].map(([task, id, urgency, due]) => <tr key={String(id)}><td><b>{task}</b></td><td>{sample.name} {id}</td><td>{urgency}</td><td>{due}</td></tr>)}</tbody>
    </table>
  </section>;
  if (page === 'cases') return <SampleCases name={sample.name} />;
  if (page === 'queues') return <section className="app-preview-page" aria-label="Work queues (sample)">
    <h2>Work queues</h2>
    <p className="app-preview-note">Ready-made page: the work waiting in the work queues of the person who signed in (Pega's D_WorkBasket), with Get next work.</p>
    <table className="app-preview-table">
      <thead><tr><th>Case</th><th>Task</th><th>Queue</th><th>Urgency</th></tr></thead>
      <tbody>{[['C-1007', 'Review claim', 'Claims team', 30], ['C-1008', 'Check documents', 'Back office', 10]].map(([id, task, queue, urgency]) => <tr key={String(id)}><td>{id}</td><td><b>{task}</b></td><td>{queue}</td><td>{urgency}</td></tr>)}</tbody>
    </table>
  </section>;
  if (page === 'case') {
    if (caseRoot) return <div className="app-preview-page">{draw(caseRoot)}</div>;
    if (!cockpitChosen(sample)) return <section className="app-preview-page"><h2>{sample.name} C-1001</h2><p className="app-preview-note">Simple lists: stages, tasks, history and Pulse, one under the other.</p></section>;
    return <div className="app-preview-page app-preview-cockpit"><style>{COCKPIT_CSS}</style>
      <CaseCockpit {...sampleCase(sample)} settings={sample.casePage ?? {}} when={when} onOpen={() => undefined} onPost={async () => undefined} onUpload={async () => undefined} inPane={inPane} />
    </div>;
  }
  return pageRoot ? <div className="app-preview-page">{draw(pageRoot)}</div> : <p className="app-preview-note" role="status">This page is not in this browser. Pick another item in the menu.</p>;
}

/** The preview's controls, shown on the canvas toolbar while an App shell is open. */
export function AppPreviewBar({ page, setPage, look, setLook, menuPages, ownLook, hue }: {
  page: AppPage; setPage: (page: AppPage) => void; look: PreviewLook; setLook: (look: PreviewLook) => void;
  menuPages: PreviewPages['menuPages']; ownLook: string; hue?: HueChoice;
}) {
  const kits = availableKits().filter(item => !item.kit.builtIn);
  return <span className="app-preview-bar" role="group" aria-label="App preview">
    <label><span className="app-preview-label">Show</span><select aria-label="Show in the work area" value={page} onChange={event => setPage(event.target.value as AppPage)}>
      <option value="">The design</option>
      <option value="work">Home (My work)</option>
      <option value="cases">My cases</option>
      <option value="queues">Work queues</option>
      <option value="case">An open case</option>
      {menuPages.map(entry => <option key={entry.id} value={`page:${entry.id}`}>{entry.label}</option>)}
    </select></label>
    <label><span className="app-preview-label">Look</span><select aria-label="Look over the app" value={look} onChange={event => setLook(event.target.value as PreviewLook)}>
      <option value="">{ownLook}</option>
      {SHELLS.filter(shell => shell.id !== 'classic').map(shell => <option key={shell.id} value={shell.id}>{shell.name}</option>)}
      {hue && <option value={huePreviewLook(hue)}>One colour</option>}
      {kits.length > 0 && <optgroup label="Your kits">{kits.map(({ kit }) => <option key={kit.id} value={`kit:${kit.id}`}>{kit.name}</option>)}</optgroup>}
    </select></label>
  </span>;
}
