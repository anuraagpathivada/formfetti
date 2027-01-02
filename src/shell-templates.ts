// App shells: the exported app's frame, laid out like Pega's Work Portal. A shell is an ordinary
// design (so it is saved, versioned and shared in a team space like any design) whose root holds four named areas:
//   Menu       the App navigation part: My work, My cases and New <case type> come attached; you add more items,
//              each opening a page in the work area (a page you designed, for example a report from a data page);
//   Header     over every page: case search (a case ID opens that case in the work area) and anything else you add;
//   Work area  where the exported app draws My work, the case lists, a case, its steps and the pages menu items open
//              (nothing is designed here: the frame only marks the place);
//   Right pane beside an open case and its steps, like Pega's Utilities: case widgets that read that case
//              (attachments, Pulse, the case's own Pega properties).
// The canvas draws these areas as the frame (App.tsx, .shell-frame); the exported app reads the same areas
// (flow-export.ts: Header → top bar, Right pane → rail, the Menu's App navigation → the menu). Pega's own portal keeps
// its own frame: a shell is never published into Pega (component-library.ts SHELL_BLOCK).
import { createNode, flatten } from './studio.ts';
import type { Design, Kind, StudioNode } from './studio.ts';

export type ShellArea = 'menu' | 'header' | 'work' | 'right';
/** The area a direct child of a shell frame stands for, by its name (older shells: "Top bar", "Right rail"). */
export function shellAreaOf(name: string): ShellArea | '' {
  const text = name.trim().toLowerCase();
  if (text === 'menu') return 'menu';
  if (text === 'header' || text === 'top bar') return 'header';
  if (text === 'work area') return 'work';
  if (text === 'right pane' || text === 'right rail') return 'right';
  return '';
}

/** A container laid out as a shell frame: it has a Menu area holding the App navigation part. */
export function isShellFrame(node: StudioNode): boolean {
  // The menu column holding the App navigation, or the Work area region: a frame whose menu was renamed or moved
  // keeps its Header and Right pane.
  return node.kind === 'column' && node.children.some(child => (shellAreaOf(child.name) === 'menu' && flatten(child).some(item => item.kind === 'appnav')) || (shellAreaOf(child.name) === 'work' && child.kind === 'region'));
}
/** The frame's layout for the canvas: side or top menu, with or without a right pane. */
export function shellFrameLayout(node: StudioNode): { side: boolean; right: boolean } {
  const nav = flatten(node).find(item => item.kind === 'appnav');
  return { side: nav?.options?.layout !== 'top', right: node.children.some(child => shellAreaOf(child.name) === 'right') };
}

/** The height an App shell is drawn at on the canvas, in design pixels: the canvas's visible height at this zoom, so the
 *  frame is one screen and never grows with its content. Never shorter than a small laptop's usable page. */
export function shellScreenHeight(visible: number, zoom: number): number {
  return Math.max(480, Math.floor(visible * 100 / zoom));
}

export interface ShellCaseType { name: string; id: string }
export interface ShellTemplate {
  id: string;
  title: string;
  detail: string;
  build: (appName: string, caseTypes?: readonly ShellCaseType[]) => StudioNode;
}

type Props = Partial<Omit<StudioNode, 'id' | 'kind' | 'children'>>;
const node = (kind: Kind, props: Props = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });

/** The Work Portal's own menu items, attached to every new shell: My work, My cases and one New item per case type
 *  (the case types Connect read; without them, the case type the exported app is made for). */
// Every case type of the connected app gets a New item, as Pega's portal offers them all: the exported app creates
// the case through DX and draws a type without designed screens with its fallback form (portal-export.ts).
export function defaultMenuItems(caseTypes: readonly ShellCaseType[] = []): string {
  const create = caseTypes.length ? caseTypes.map(type => `New ${type.name} | create:${type.id}`) : ['New case | create'];
  return ['My work | work', 'My cases | cases', ...create].join('\n');
}

const menu = (appName: string, layout: 'side' | 'top', caseTypes: readonly ShellCaseType[]) =>
  node('column', { name: 'Menu', gap: 0, padding: 0 }, [
    node('appnav', { text: appName, detail: defaultMenuItems(caseTypes), value: 1, options: { ...createNode('appnav').options, layout, look: 'panel', icons: true, signout: true } }),
  ]);
const header = () => node('column', { name: 'Header', gap: 8, padding: 12 }, [
  node('search', { text: 'Search cases', detail: 'Case ID' }),
]);
const workArea = () => node('region', { name: 'Work area', detail: 'My work, the case lists, an open case and its steps, and the pages your menu items open appear here in the exported app.' });
// The case summary's facts (Stage, Created, Created by, Updated) come from Pega's case info for the open case
// (runtime/StudioCase.tsx casesummary), so they need no property of a particular case type.
const rightPane = () => node('column', { name: 'Right pane', gap: 16, padding: 12 }, [
  node('casesummary', { text: 'Claim | C-1001 | Open | 20', detail: 'Stage | Review\nCreated | Today\nCreated by | Sam Lee\nUpdated | Today' }),
  node('attachments', { text: 'Attachments', detail: 'Notes.pdf | 120 KB | Sam Lee\nPhoto.jpg | 1.4 MB | Priya Shah' }),
  node('pulse', { text: 'Pulse', detail: 'Sam Lee | Please check the photos. | 2 h ago' }),
]);
const frame = (parts: StudioNode[]) => node('column', { name: 'App shell', gap: 0, padding: 0 }, parts);

export const shellTemplates: ShellTemplate[] = [
  {
    id: 'portal', title: 'Work Portal', detail: 'Menu on the left, search in the header, case widgets beside an open case',
    build: (name, caseTypes = []) => frame([menu(name, 'side', caseTypes), header(), workArea(), rightPane()]),
  },
  {
    id: 'portal-plain', title: 'Work Portal, no right pane', detail: 'Menu on the left and search in the header; cases use the full width',
    build: (name, caseTypes = []) => frame([menu(name, 'side', caseTypes), header(), workArea()]),
  },
  {
    id: 'top', title: 'Top menu', detail: 'Menu across the top, search below it, case widgets beside an open case',
    build: (name, caseTypes = []) => frame([menu(name, 'top', caseTypes), header(), workArea(), rightPane()]),
  },
];

/** A design is a shell when it holds an App navigation part (the same rule as App pages → App shell). */
/** A design that is an App shell: it has an App navigation and is not set to be a step form, widget or field (an
 *  older step form with a menu part on it is not offered as the app's frame). */
export const isShellDesign = (design: Pick<Design, 'root'> & { usedFor?: Design['usedFor'] }) => (!design.usedFor || design.usedFor === 'page') && flatten(design.root).some(item => item.kind === 'appnav');

/** Case types from the Pega catalogue (Connect): each property names the case types it was read on, in step. */
export function catalogCaseTypes(properties: readonly { caseTypes?: readonly string[]; caseTypeIds?: readonly string[] }[]): ShellCaseType[] {
  const found = new Map<string, ShellCaseType>();
  for (const item of properties) {
    const names = item.caseTypes ?? [];
    const ids = item.caseTypeIds ?? [];
    if (names.length !== ids.length) continue;
    ids.forEach((id, index) => { if (id && names[index] && !found.has(id.toLowerCase())) found.set(id.toLowerCase(), { name: names[index], id }); });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
