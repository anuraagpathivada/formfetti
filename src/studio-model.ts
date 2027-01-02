// The studio's design model: component kinds, the catalogue, nodes and designs, tree edits and the design parser.
// Part of studio.ts (which re-exports it); generated code (blueprints, React, Pega templates) is in studio-export.ts.
import { checkSource } from './data-source.ts';
import { parseKitRef } from './design-kits.ts';
import type { DesignKitRef } from './design-kits.ts';
import { parseCustom, sanitizeMarkup } from './custom-components.ts';
import type { CustomPackage } from './custom-components.ts';
import type { DataSource } from './data-source.ts';
import { checkRecord } from './record-source.ts';
import type { RecordSource } from './record-source.ts';
import { HEX, themeIds, themeTokens } from './themes.ts';
import type { ThemeSettings, ThemeToken } from './themes.ts';
import { defaultStyle, normalizeStyle, parseGradient } from './style.ts';
import { normalizeInteraction } from './interaction.ts';
import { parseRules } from './rules.ts';
import { headingLevels } from './heading-level.ts';
import { MAX_IMAGE_DATA, checkOptions, defaultOptions, backgroundUrl, imageUrl, richKinds } from './rich.ts';
export { defaultOptions } from './rich.ts';
import type { OptionValue } from './rich.ts';
import { libraries, pegaKindList, supports } from './libraries.ts';
import type { Library } from './libraries.ts';
export { richKinds, optionSchema } from './rich.ts';
export const kinds = [
  'row', 'column', 'card', 'free', 'conversation', 'region', 'spacer', 'heading', 'text', 'metric', 'badge', 'button', 'divider',
  'input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'date',
  'tabs', 'accordion', 'table', 'avatar', 'timeline', 'alert', 'progress',
  ...richKinds,
] as const;
export type Kind = typeof kinds[number];
export const tones = ['neutral', 'purple', 'green', 'amber', 'red'] as const;
export type Tone = typeof tones[number];
export const fieldKinds: ReadonlySet<Kind> = new Set(['input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'date', 'range', 'rating', 'fileupload', 'tags', 'togglegroup', 'multiselect', 'checkboxgroup', 'richtext', 'userref', 'location', 'reference']);
export const isRich = (kind: Kind) => (richKinds as readonly string[]).includes(kind);
export const aligns = ['stretch', 'start', 'center', 'end'] as const;
export type Align = typeof aligns[number];
export interface StudioNode {
  id: string;
  kind: Kind;
  name: string;
  text: string;
  detail: string;
  tone: Tone;
  gap: number;
  padding: number;
  columns: number;
  /** Percentage of the available width; 0 means automatic. */
  width: number;
  /** Fixed height in px; 0 means automatic. */
  height: number;
  marginTop: number;
  marginBottom: number;
  /** Free canvas children only: position and width in px (w 0 = automatic). */
  x: number;
  y: number;
  w: number;
  align: Align;
  /** 0-100, used by progress and slider. */
  value: number;
  /** Form fields only: marks the field as required. */
  required: boolean;
  /** Button/badge style variant; '' derives it from the tone. */
  variant: string;
  /** Per-component colour overrides (hex, '' = theme default). */
  color: string;
  background: string;
  borderColor: string;
  /** Background gradient "from,to,angle" (src/style.ts parseGradient); '' or missing = none. Drawn over `background`. */
  gradient?: string;
  /** Hover effect, entrance, visibility per screen size, sticky, tooltip (src/interaction.ts). Missing = none. */
  interaction?: import('./interaction.ts').Interaction;
  /** Containers and cards: a background image (https or uploaded, see imageUrl) and how much to darken it (0–80 %). */
  backgroundImage?: string;
  backgroundShade?: number;
  /** Fields: helper text under the field (Pega's helper text) and more information behind an ⓘ (Pega's additional info). */
  helper?: string;
  info?: string;
  /** Form fields only, behaviour switch "When this field changes, refresh the form": the name of an existing data
   *  transform Pega runs when the field changes (Set up writes it into the flow action's form refresh; src/behaviour.ts).
   *  Missing = off. */
  refreshForm?: string;
  /** Rules that depend on other fields: shown when, required when, read-only when, value checks (src/rules.ts). */
  rules?: import('./rules.ts').FieldRules;
  /** Headings: Page title, Section or Subsection (src/heading-level.ts). Missing = made before levels, drawn as before. */
  level?: import('./heading-level.ts').HeadingLevel;
  /** Pega property reference without the dot (e.g. "FirstName"); '' derives one from the label. */
  property: string;
  /** Component library for this node; '' inherits the design default. */
  library: '' | Library;
  /** Component-specific options (table features, chart type, ...), validated against optionSchema. */
  options: Record<string, OptionValue>;
  /** Data components only: rows come from a Pega data page instead of the sample text (null = sample data). */
  source: DataSource | null;
  /** Rows, stacks and cards: show a record of a data page (single) or repeat per row of a list data page (repeat);
   *  "{.X}" in the text inside reads the record (src/record-source.ts). Missing = none. */
  record?: RecordSource;
  /** Your own component (kind "custom"): which package (in design.custom) and its setting values. */
  custom?: { id: string; values: Record<string, string | number | boolean> };
  children: StudioNode[];
}
export const buttonVariants = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;
export const badgeVariantList = ['default', 'secondary', 'success', 'warning', 'destructive', 'outline'] as const;
export const colorKeys = ['color', 'background', 'borderColor'] as const;
export type NodePatch = Partial<Omit<StudioNode, 'id' | 'kind' | 'children'>>;
export const limits = {
  gap: [0, 96], padding: [0, 96], columns: [1, 4], width: [0, 100],
  height: [0, 4000], marginTop: [0, 160], marginBottom: [0, 160], value: [0, 999],
  x: [0, 4000], y: [0, 20000], w: [0, 4000],
} as const;
export const MIN_WIDTH = 10;
export const MIN_HEIGHT = 16;
export interface Design {
  schemaVersion: 1;
  name: string;
  description: string;
  theme: ThemeSettings;
  /** The design kit this look comes from (src/design-kits.ts); theme holds the kit's values plus this screen's overrides. */
  kit?: DesignKitRef;
  /** Default component library: shadcn/ui or Pega's own (Cosmos via the React SDK). */
  library: Library;
  root: StudioNode;
  /** Copies of your own components used in this design (approved version at the time they were placed or updated). */
  custom?: Record<string, CustomPackage>;
  /** What the design is for in Pega (Step form, Page content widget, Single field, App page). Missing = inferred
   * (publish-kinds.ts usedForOf). Optional so older designs round-trip unchanged. */
  usedFor?: UsedFor;
  /** Where a step form opens in Pega: missing = 'page' (a step of the case, in the work area); 'modal' = a case-wide
   *  action (a flow action such as Edit details, pyUpdateCaseDetails) that Pega opens in its modal. Only 'modal' is stored,
   *  so designs saved before this setting (and designs set back to Page) round-trip unchanged. */
  opensIn?: OpensIn;
  /** App pages only: which page of the exported app this design is for, so App pages lists it only
   *  in that row. Missing = any page (Home or Case page). Only 'home' and 'casePage' are stored. */
  appPage?: AppPage;
  /** Design colours published as designed although they would not read in Pega's light or dark mode ("Use my colour
   *  anyway" in Look → Colours; readable-colours.ts). Only stored when not empty. */
  keepColours?: string[];
  /** "Make it readable for me" (2026-12-08: warn and ask to check Pega's light and dark mode rather than change the
   *  colours by itself): only when true does a publish with the design's own colours adjust failing colours
   *  (readable-colours.ts keptColoursOf). Missing = every colour is published as designed and Checks / the Publish
   *  sheet warn. Only `true` is stored. */
  readableColours?: true;
  /** 'ai-layout': the screen was laid out from an AI section plan (Redesign case type → Lay out with AI; src/redesign-moves.ts
   *  buildFromPlan). Copies and edits keep it. 'redesign': Redesign case type's rule layout. Such a design goes into
   *  Pega only through Redesign case type's guarded run (src/redesign-guard.ts, docs/ai-redesign-plan.md 3a). */
  origin?: 'ai-layout' | 'redesign';
  /** A screen of the made-up sample case type (src/sample-case.ts). Redesigns, copies and edits keep it, and it never goes
   *  into Pega by any route (guardHold, publishBlock, setupInPega). Only `true` is stored. */
  sample?: true;
}
export type AppPage = 'home' | 'casePage';
export const appPageValues: readonly AppPage[] = ['home', 'casePage'];
export type OpensIn = 'page' | 'modal';
export const opensInValues: readonly OpensIn[] = ['page', 'modal'];
/** Where the design opens in Pega (Design.opensIn; missing = a page). */
export const opensInOf = (design: Pick<Design, 'opensIn'>): OpensIn => design.opensIn === 'modal' ? 'modal' : 'page';
/** The design with Opens in set; Page removes the key (see Design.opensIn). */
export function withOpensIn<T extends Pick<Design, 'opensIn'>>(design: T, opensIn: OpensIn): T {
  if (opensIn === 'modal') return design.opensIn === 'modal' ? design : { ...design, opensIn };
  if (!('opensIn' in design)) return design;
  const { opensIn: _removed, ...rest } = design;
  return rest as T;
}
/**
 * Width of the content area of Pega's modal in the 26.1 React SDK runner, in px: Pega's ModalViewContainer draws an MUI
 * Dialog with maxWidth 'md' and fullWidth (pega-runner/sdk26/node_modules/@pega/react-sdk-components 26.1.10,
 * lib/components/infra/Containers/ModalViewContainer/ModalViewContainer.js:274), so the dialog is 900 px wide (MUI's md
 * breakpoint, @mui/system createBreakpoints.js:36; the runner's themes keep MUI's breakpoints) and its content sits inside
 * 16 px margins (ModalViewContainer.js:82-88, theme.spacing(2)) and MUI DialogContent's 24 px side padding
 * (@mui/material 6.5.0 DialogContent.js:39): 900 - 2 x 16 - 2 x 24 = 820.
 * Measured live 2026-12-07 (26.1.1, QA Modal 12-07 on Update Recipe Draft): the 26.1 runner's dialog is 900 px with
 * 24 px padding, so 820 px of content, as computed. The Work Portal's case-action modal follows the window instead
 * (1376 px wide in a 1440 px window, 1328 px of content), not Cosmos' 80ch default; the docs say to check wider. The 25.1 React SDK draws the dialog with maxWidth
 * false (its width follows the content; react-sdk-components 25.1.10 ModalViewContainer.js:258).
 */
export const PEGA_MODAL_WIDTH = 820;
export type UsedFor = 'step' | 'widget' | 'field' | 'page';
export const usedForValues: readonly UsedFor[] = ['step', 'widget', 'field', 'page'];
export { libraries, libraryInfo, librariesFor } from './libraries.ts';
export type { Library } from './libraries.ts';
/** Kinds Pega renders natively through the React SDK; others always use shadcn. */
export const pegaKinds: ReadonlySet<Kind> = new Set(pegaKindList);
/** The library a node renders with: its own choice, else the design default, else shadcn when that library has no equivalent. */
/** Narrowest a Columns row column may get before the row wraps onto more lines (canvas and every export). */
export const MIN_COLUMN = 240;
/** The one responsive rule for Columns rows: up to `columns` equal columns, never narrower than MIN_COLUMN, never wider than the row. */
/** Field kinds Pega's Default form always draws at the full form width. */
export const FULL_WIDTH_FIELDS: ReadonlySet<Kind> = new Set(['textarea', 'radio', 'checkbox', 'checkboxgroup', 'fileupload', 'richtext']);
/** Widest a field may get in a form of 1 / 2 / 3 columns, in characters (Pega's Default form: 80 / 60 / 40 ch). */
export const columnCap = (columns: number) => columns >= 3 ? 40 : columns === 2 ? 60 : 80;
/** A row or column left with nothing in it (its last part deleted) and nothing of its own to draw: no height, surface
 *  or border. Drawn, it would only add a gap between its neighbours (Record Repair Estimate, 2026-12-23). */
export const emptyLayout = (item: StudioNode) => (item.kind === 'row' || item.kind === 'column') && !item.children.length && !item.height && !item.background && !item.gradient && !item.borderColor && !item.color
  // A surface (glass, raised…) draws a visible box of its own; a hover or tooltip on nothing has nothing to show.
  && !item.interaction?.surface;
/** The empty layouts an export leaves out: an empty row or column holding nothing, except a column or row that is a
 *  cell of a row (it keeps its place there, as on the canvas and in Run in Pega). */
export function droppedLayouts(root: StudioNode): Set<string> {
  const dropped = new Set<string>();
  const walk = (node: StudioNode, parent?: StudioNode) => {
    if (emptyLayout(node) && parent?.kind !== 'row') dropped.add(node.id);
    node.children.forEach(child => walk(child, node));
  };
  walk(root);
  return dropped;
}
/** `gap` in px. Where the layout's own gap is written in rem, ask for rem here too: with a larger browser text size a px
 *  sum no longer adds up and the columns fall under each other (found on a shared prototype, 2026-12-30). */
export const columnTemplate = (columns: number, gap: number, unit: 'px' | 'rem' = 'px') => columns <= 1 ? 'minmax(0, 1fr)'
  : `repeat(auto-fill, minmax(min(100%, max(${MIN_COLUMN}px, calc((100% - ${unit === 'rem' ? (columns - 1) * gap / 16 : (columns - 1) * gap}${unit}) / ${columns} - 0.5px))), 1fr))`;
export const libraryOf = (design: Design, item: StudioNode): Library => {
  const chosen = item.library || design.library;
  return supports(chosen, item.kind) ? chosen : 'shadcn';
};
export const defaultTheme = (): ThemeSettings => ({ theme: 'constellation', radius: 10, primary: '' });
/** Theme for new designs: black buttons on white, gentle motion, soft surfaces. Designs
 *  saved before keep theirs; defaultTheme stays as it was, for designs that carry no theme of their own. */
const newTheme = (): ThemeSettings => ({ ...defaultTheme(), theme: 'neutral', style: defaultStyle() });
export interface CatalogueItem {
  kind: Kind;
  label: string;
  description: string;
  group: Group;
  /** Kept for designs that use it, not offered in the palette (the static table: Table covers typed rows too). */
  retired?: true;
}
export const groups = ['Layout', 'Content', 'Form', 'Data display', 'Charts & data', 'Pega widgets', 'Media', 'Navigation', 'Feedback'] as const;
export type Group = typeof groups[number];
export const catalogue: CatalogueItem[] = [
  { kind: 'row', label: 'Columns', description: 'Responsive, equal-width columns', group: 'Layout' },
  { kind: 'column', label: 'Stack', description: 'Arrange content vertically', group: 'Layout' },
  { kind: 'free', label: 'Free canvas', description: 'Place and size anything anywhere', group: 'Layout' },
  { kind: 'card', label: 'Card', description: 'A surface for related content', group: 'Layout' },
  { kind: 'conversation', label: 'Conversation', description: 'Ask the fields inside one at a time, as a chat', group: 'Layout' },
  { kind: 'region', label: 'Pega region', description: 'A slot for fields, views, and widgets', group: 'Layout' },
  { kind: 'spacer', label: 'Spacer', description: 'Empty space you can resize freely', group: 'Layout' },
  { kind: 'heading', label: 'Heading', description: 'Give your content a clear hierarchy', group: 'Content' },
  { kind: 'text', label: 'Text', description: 'Supporting copy and descriptions', group: 'Content' },
  { kind: 'metric', label: 'Metric', description: 'Highlight a value and its context', group: 'Content' },
  { kind: 'badge', label: 'Status badge', description: 'A concise, semantic status', group: 'Content' },
  { kind: 'button', label: 'Button', description: 'Visual action placeholder', group: 'Content' },
  { kind: 'divider', label: 'Divider', description: 'Separate groups of content', group: 'Content' },
  { kind: 'input', label: 'Text input', description: 'Single-line text field', group: 'Form' },
  { kind: 'textarea', label: 'Text area', description: 'Multi-line text field', group: 'Form' },
  { kind: 'select', label: 'Dropdown', description: 'Choose one option from a list', group: 'Form' },
  { kind: 'date', label: 'Date', description: 'Date picker field', group: 'Form' },
  { kind: 'checkbox', label: 'Checkbox', description: 'Confirm or opt in', group: 'Form' },
  { kind: 'switch', label: 'Switch', description: 'Toggle a setting on or off', group: 'Form' },
  { kind: 'radio', label: 'Radio group', description: 'Choose one of a few options', group: 'Form' },
  { kind: 'slider', label: 'Slider', description: 'Pick a value in a range', group: 'Form' },
  { kind: 'tabs', label: 'Tabs', description: 'Switch between related views', group: 'Data display' },
  { kind: 'accordion', label: 'Accordion', description: 'Expandable sections', group: 'Data display' },
  { kind: 'table', label: 'Static table', description: 'Rows you type only (older designs). Table does this and more', group: 'Data display', retired: true },
  { kind: 'avatar', label: 'Avatar', description: 'A person with initials and a role', group: 'Data display' },
  { kind: 'timeline', label: 'Timeline', description: 'Case history or steps', group: 'Data display' },
  { kind: 'alert', label: 'Alert', description: 'Important message or banner', group: 'Feedback' },
  { kind: 'progress', label: 'Progress', description: 'Show completion of a task', group: 'Feedback' },
  { kind: 'datatable', label: 'Table', description: 'Typed rows, rows from a Pega data page, or an editable page list of the case; search, sort, paging, selection', group: 'Data display' },
  { kind: 'chart', label: 'Chart', description: 'Bar, line, area, pie or donut chart', group: 'Charts & data' },
  { kind: 'gauge', label: 'Speedometer', description: 'Needle gauge with a numeric scale and coloured bands', group: 'Charts & data' },
  { kind: 'stat', label: 'KPI card', description: 'Value with trend and sparkline', group: 'Charts & data' },
  { kind: 'list', label: 'List', description: 'Items with avatars and sub-text', group: 'Charts & data' },
  { kind: 'kanban', label: 'Kanban', description: 'Work grouped into columns', group: 'Charts & data' },
  { kind: 'calendar', label: 'Calendar', description: 'Month view with events', group: 'Charts & data' },
  { kind: 'carousel', label: 'Carousel', description: 'Rotating slides or promotions', group: 'Media' },
  { kind: 'image', label: 'Image', description: 'Picture from an https address or an uploaded image', group: 'Media' },
  { kind: 'map', label: 'Map', description: 'Location pin (offline or OpenStreetMap)', group: 'Media' },
  { kind: 'video', label: 'Video', description: 'Video player or placeholder', group: 'Media' },
  { kind: 'breadcrumb', label: 'Breadcrumb', description: 'Where you are in the app', group: 'Navigation' },
  { kind: 'pagination', label: 'Pagination', description: 'Move between pages (older designs). Tables and lists page themselves: Data section → Rows per page', group: 'Navigation', retired: true },
  { kind: 'stepper', label: 'Stepper', description: 'Multi-step process indicator', group: 'Navigation' },
  { kind: 'search', label: 'Search bar', description: 'Global or list search', group: 'Navigation' },
  { kind: 'range', label: 'Range slider', description: 'Pick a minimum and maximum', group: 'Form' },
  { kind: 'rating', label: 'Rating', description: 'Star rating input', group: 'Form' },
  { kind: 'fileupload', label: 'File upload', description: 'Drag-and-drop attachments', group: 'Form' },
  { kind: 'tags', label: 'Tags input', description: 'Multiple values as chips', group: 'Form' },
  { kind: 'togglegroup', label: 'Toggle group', description: 'Segmented single choice', group: 'Form' },
  { kind: 'multiselect', label: 'Multi-select', description: 'Search and choose several (chips); a list Data Reference in Pega', group: 'Form' },
  { kind: 'reference', label: 'Reference', description: "Pick one record or case (drop-down, combobox or table); Pega's single Data reference", group: 'Form' },
  { kind: 'userref', label: 'User reference', description: "Pick a person (search box or drop-down); Pega's User reference", group: 'Form' },
  { kind: 'richtext', label: 'Rich text editor', description: "Formatted text: bold, italic, lists, links; Pega's Rich text editor", group: 'Form' },
  { kind: 'location', label: 'Location', description: "An address or place, with a map link and the current location; Pega's Location", group: 'Form' },
  { kind: 'checkboxgroup', label: 'Checkbox group', description: 'Tick several options; a list Data Reference in Pega', group: 'Form' },
  { kind: 'skeleton', label: 'Skeleton', description: 'Loading placeholder', group: 'Feedback' },
  { kind: 'empty', label: 'Empty state', description: 'Nothing here yet message', group: 'Feedback' },
  { kind: 'errorstate', label: 'Error state', description: 'Something went wrong, with a retry', group: 'Feedback' },
  { kind: 'confirmation', label: 'Confirmation', description: 'Success screen after the last step, with what happens next', group: 'Feedback' },
  { kind: 'link', label: 'Link', description: 'A text link to a page or document (https)', group: 'Content' },
  { kind: 'stakeholders', label: 'Stakeholders', description: 'People involved in the case and their roles', group: 'Pega widgets' },
  { kind: 'casehierarchy', label: 'Case hierarchy', description: 'Parent and child cases as a tree', group: 'Pega widgets' },
  { kind: 'articles', label: 'Knowledge articles', description: 'Help articles with search', group: 'Pega widgets' },
  { kind: 'guidance', label: 'Next best action', description: 'Suggested actions with confidence (Pega guidance)', group: 'Pega widgets' },
  { kind: 'timer', label: 'Timer', description: 'Handling timer: start, hold, stop; saves the seconds', group: 'Form' },
  { kind: 'countdown', label: 'SLA countdown', description: 'Time left to a goal or deadline, amber then red', group: 'Data display' },
  { kind: 'signature', label: 'Signature', description: 'Draw a signature; attached to the case', group: 'Form' },
  { kind: 'ranking', label: 'Ranking', description: 'Drag options into order; saves the order', group: 'Form' },
  { kind: 'custom', label: 'Your component', description: 'A component from your library', group: 'Content' },
  { kind: 'sentiment', label: 'Sentiment', description: 'Customer sentiment as a bar or a face', group: 'Data display' },
  { kind: 'icon', label: 'Icon', description: 'An icon from the studio set, sized and coloured from the theme', group: 'Content' },
  { kind: 'counter', label: 'Counter badge', description: 'A label with a count (unread, waiting items)', group: 'Data display' },
  { kind: 'menubutton', label: 'Menu button', description: 'A button that opens a menu of actions', group: 'Navigation' },
  { kind: 'dialog', label: 'Dialog', description: 'A modal or confirm dialog: title, message, actions', group: 'Feedback' },
  { kind: 'toast', label: 'Toast', description: 'A short notification with an optional Undo', group: 'Feedback' },
  { kind: 'popover', label: 'Popover', description: 'Information popover, glimpse (hover card) or form popover', group: 'Feedback' },
  { kind: 'lightbox', label: 'Lightbox', description: 'A large image with thumbnails to step through', group: 'Media' },
  { kind: 'fieldgroups', label: 'Field group list', description: 'Repeating groups of fields (items of a list)', group: 'Data display' },
  { kind: 'filters', label: 'Promoted filters', description: 'Filter chips above a table or list (older designs). Tables and lists filter themselves: Data section → Filter boxes', group: 'Charts & data', retired: true },
  { kind: 'interaction', label: 'Interaction summary', description: 'Customer service: what the interaction was about', group: 'Pega widgets' },
  { kind: 'callpop', label: 'Call pop', description: 'Customer service: an incoming call to accept', group: 'Pega widgets' },
  { kind: 'mailcompose', label: 'Compose email', description: 'Customer service: an email being written', group: 'Pega widgets' },
  { kind: 'aicoach', label: 'GenAI Coach', description: 'AI suggestions with a prompt box', group: 'Pega widgets' },
  { kind: 'casepreview', label: 'Case preview', description: 'A side panel previewing a case: title, status, key facts, Open and Assign', group: 'Pega widgets' },
  { kind: 'inlineedit', label: 'Inline edit', description: 'Values with a pencil that opens a small form to change them in place (Pega\'s InlineEdit, Infinity 26.1.0+)', group: 'Pega widgets' },
  { kind: 'classification', label: 'Classification marking', description: 'Marks content as Confidential, Secret… with bars above and below (Pega\'s ClassificationMarking, Infinity 26.1.0+)', group: 'Pega widgets' },
  { kind: 'relatedcontent', label: 'Related content', description: 'Main content with a collapsible side panel of related items (Pega\'s RelatedContentPanel, Infinity 26.1.2+)', group: 'Pega widgets' },
  { kind: 'selecteditems', label: 'Selected items', description: 'The items chosen in a list or table, with Clear all', group: 'Data display' },
  { kind: 'kbd', label: 'Keyboard shortcut', description: 'Keys of a shortcut and what it does', group: 'Content' },
  { kind: 'casesummary', label: 'Case summary', description: 'Case header: ID, status, urgency and key fields', group: 'Pega widgets' },
  { kind: 'stages', label: 'Case stages', description: 'Case life cycle stages (chevrons)', group: 'Pega widgets' },
  { kind: 'todo', label: 'To do', description: 'Assignments waiting for the user (worklist)', group: 'Pega widgets' },
  { kind: 'pulse', label: 'Pulse', description: 'Case conversation feed with @mentions', group: 'Pega widgets' },
  { kind: 'attachments', label: 'Attachments', description: 'Case files with add and download', group: 'Pega widgets' },
  { kind: 'relatedcases', label: 'Related cases', description: 'Cases linked to this one, each opening its case; relate another by ID', group: 'Pega widgets' },
  { kind: 'details', label: 'Details', description: 'Read-only label/value pairs (Details template)', group: 'Pega widgets' },
  { kind: 'hero', label: 'Hero banner', description: 'Headline, intro and call to action', group: 'Content' },
  { kind: 'tree', label: 'Tree view', description: 'Nested items and folders', group: 'Data display' },
  { kind: 'progressring', label: 'Progress ring', description: 'Circular completion indicator', group: 'Charts & data' },
  { kind: 'quicklinks', label: 'Quick links', description: 'Grid of shortcut tiles for portals', group: 'Navigation' },
  // Made only through Insert → App shells since 2026-12-22 (owner: the part duplicated the shells); older designs keep it.
  { kind: 'appnav', label: 'App navigation', description: 'The exported app\'s menu: start one in Add → App shells', group: 'Navigation', retired: true },
];
/** Default label (text) and options/detail per component. Multi-value details use one item per line. */
const defaults: Partial<Record<Kind, [string, string]>> = {
  conversation: ['Hi! A few quick questions, one at a time.', 'Assistant'],
  heading: ['Section heading', ''], button: ['View details', ''], badge: ['Active', ''], metric: ['1,240', 'Total value'],
  region: ['Add your supporting text here.', 'Fields, views, widgets & insights'],
  input: ['Full name', ''], textarea: ['Notes', ''],
  select: ['Account type', 'Current account\nSavings account\nMortgage'], date: ['Date of birth', ''],
  checkbox: ['I agree to the terms and conditions', ''], switch: ['Email notifications', ''],
  radio: ['Contact preference', 'Email\nPhone\nPost'], slider: ['Loan term', ''],
  tabs: ['Overview', 'Overview\nDocuments\nHistory'], accordion: ['Show the content of each section here.', 'Eligibility\nRequired documents\nNext steps'],
  table: ['Recent cases', 'Case, Status, Owner\nC-1024, Open, Alex Morgan\nC-1025, Resolved, Sam Lee\nC-1026, Pending, Priya Shah'],
  avatar: ['Alex Morgan', 'Relationship manager'],
  timeline: ['Case history', 'Case created | 2 days ago\nDocuments verified | Yesterday\nAwaiting approval | Today'],
  alert: ['Heads up!', 'Please review the information before you submit.'], progress: ['Application progress', ''],
  datatable: ['Open cases', 'Case ID, Customer, Status, Amount, Updated\nC-1024, Alex Morgan, Open, £1200, Today\nC-1025, Sam Lee, Resolved, £860, Yesterday\nC-1026, Priya Shah, Pending, £4300, 2 days ago\nC-1027, Jordan Blake, Rejected, £300, 3 days ago\nC-1028, Chen Wu, Open, £2150, 4 days ago\nC-1029, Maria Lopez, Pending, £740, 5 days ago'],
  chart: ['Cases per month', 'Jan, 42\nFeb, 58\nMar, 51\nApr, 74\nMay, 66\nJun, 89'],
  gauge: ['Risk score', 'points'],
  stat: ['£48,250', 'Monthly revenue'], list: ['Team members', 'Alex Morgan | Relationship manager\nSam Lee | Underwriter\nPriya Shah | Case worker'],
  kanban: ['Work board', 'To do: Verify identity, Request payslips\nIn progress: Credit check\nDone: Application received, Welcome call'],
  calendar: ['June 2026', '3 | Case review\n12 | Customer call\n24 | Payment due'],
  carousel: ['Featured offers', 'Switch and save | 5.1% fixed for 2 years\nCashback card | 1% back on everything\nTravel insurance | Cover from £19 a year'],
  image: ['Product image', ''], map: ['Branch location', '51.5072, -0.1276'], video: ['Product walkthrough', ''],
  breadcrumb: ['Breadcrumb', 'Home\nCustomers\nAlex Morgan'], pagination: ['Pagination', ''],
  stepper: ['Application steps', 'Details\nDocuments\nReview\nSubmit'], search: ['Search', 'Search cases, customers…'],
  range: ['Budget range (£k)', ''], rating: ['How was your experience?', ''], fileupload: ['Supporting documents', 'PDF, PNG or JPG up to 10 MB'],
  tags: ['Skills', 'Mortgages\nSavings\nInsurance'], togglegroup: ['View', 'Day\nWeek\nMonth'],
  multiselect: ['Paired recipes', 'Lemon drizzle cake\nThai green curry\nRustic sourdough\nGarden salad'],
  reference: ['Recipe collection', 'Weeknight dinners|COL-1|12 recipes\nBaking basics|COL-2|8 recipes\nSummer salads|COL-3|5 recipes'],
  userref: ['Reviewer', 'Priya Shah|priya.shah\nMarco Rossi|marco.rossi\nAiko Tanaka|aiko.tanaka'],
  richtext: ['Method', 'Whisk the eggs and sugar until pale.\n- Fold in the flour\n- Bake for 25 minutes'],
  location: ['Pickup location', '221B Baker Street, London'],
  checkboxgroup: ['Dietary needs', 'Vegetarian\nVegan\nGluten free\nNut free'],
  link: ['Read the recipe guidelines', 'https://design.pega.com/'],
  confirmation: ['Recipe submitted', 'Thanks! We have your recipe and will check it within one working day.\nA reviewer checks the ingredients and photos\nYou get an email when it is approved\nApproved recipes appear in the collection'],
  errorstate: ['We could not load your cases', 'Check your connection and try again. If it keeps happening, contact support.'],
  stakeholders: ['Stakeholders', 'Priya Shah | Case owner | priya@example.com\nSam Lee | Reviewer | sam@example.com\nAlex Morgan | Customer | alex@example.com'],
  casehierarchy: ['Case hierarchy', 'RC-12 | Recipe collection | Open\n  RC-13 | Lemon drizzle cake | Resolved\n  RC-14 | Thai green curry | In review\n    RC-15 | Photo check | Pending'],
  articles: ['Knowledge', 'Writing a great recipe | Clear steps, exact amounts and a photo of every stage | Updated 2 days ago\nAllergen labelling | Which allergens to declare and how | Updated last week\nPhoto guidelines | Light, framing and file sizes | Updated last month'],
  guidance: ['Next best action', 'Offer the recipe of the month | Customer cooked 3 Italian recipes this month | 92%\nSuggest a cooking class | Rated two recipes as hard | 71%'],
  sentiment: ['Customer sentiment', 'From the last 5 interactions'],
  icon: ['', ''],
  counter: ['Waiting for you', ''],
  menubutton: ['Actions', 'Edit details\nAdd a note\nAssign to me\nClose case'],
  dialog: ['Discard changes?', 'Your changes to this recipe are not saved yet.\nDiscard|Keep editing'],
  toast: ['Recipe saved', 'Lemon drizzle cake is in your collection'],
  popover: ['About estimated cost', 'Worked out from the ingredient prices this week.\nTaxes and delivery are not included.'],
  lightbox: ['Recipe photos', 'Finished dish\nIngredients\nPreparation step'],
  fieldgroups: ['Ingredients', 'Flour | Quantity: 250 g; Unit: grams; Optional: No\nLemon | Quantity: 2; Unit: pieces; Optional: No'],
  filters: ['Filter', 'Status: Open\nCuisine\nDifficulty\nCreated'],
  interaction: ['Interaction summary', 'Reason | Recipe will not save\nChannel | Chat\nSentiment | Neutral\nNext step | Follow-up email in 2 days'],
  callpop: ['Priya Shah', '+44 20 7946 0958\nAsking about a shared recipe\nVerified customer'],
  mailcompose: ['Your recipe is published', 'priya@example.com\nHi Priya,\nYour lemon drizzle cake is now in the collection. Thank you for sharing it.\nThe Recipe team'],
  aicoach: ['GenAI Coach', 'The recipe has no cooking time: ask for it before approving.\nTwo ingredients have no quantity.\nA similar recipe exists: RC-41 Lemon tart.'],
  casepreview: ['Lemon ricotta pasta|RC-4012|Pending review', 'Cuisine|Italian\nCooking time|25 minutes\nAuthor|Priya Shah\nUpdated|2 hours ago'],
  inlineedit: ['Cooking details', 'Cuisine | Italian | .CuisineType\nServings | 4 | .Servings\nCooking time | 25 minutes | .CookingTime'],
  classification: ['Confidential', 'Internal recipe costing: share only inside the kitchen team.\nSupplier prices change every quarter.'],
  relatedcontent: ['Lemon ricotta pasta|A bright weeknight pasta with lemon zest and ricotta.|Serves 4 · 25 minutes', 'Thai green curry|Same cuisine group\nRustic sourdough|Often served together\nRecipe costing sheet|Updated last week'],
  selecteditems: ['selected', 'Lemon ricotta pasta\nThai green curry\nRustic sourdough'],
  kbd: ['Ctrl + K', 'Search or run a command'],
  timer: ['Call handling time', ''],
  countdown: ['Time to resolve', '+2h'],
  signature: ['Customer signature', ''],
  ranking: ['Rank what matters most', 'Price\nTaste\nPreparation time\nHealthiness'],
  skeleton: ['Loading content', ''], empty: ['No cases yet', 'When cases are assigned to you, they will appear here.'],
  casesummary: ['Home loan application | L-20431 | Pending approval | 30', 'Customer | Alex Morgan\nLoan amount | £250,000\nTerm | 25 years\nCreated | 12 May 2026\nOwner | Sam Lee\nSLA | Due tomorrow'],
  stages: ['Case stages', 'Intake\nVerification\nUnderwriting\nApproval\nResolution'],
  todo: ['My work', 'Verify identity documents | L-20431 · Home loan | Today\nReview credit report | L-20419 · Home loan | Tomorrow\nApprove exception | C-1027 · Complaint | Overdue'],
  pulse: ['Pulse', 'Sam Lee | @Priya can you check the payslip dates? | 2h ago\nPriya Shah | Done — both payslips are within 3 months. | 1h ago'],
  attachments: ['Attachments', 'Passport.pdf | 1.2 MB | Alex Morgan\nPayslip-April.pdf | 340 KB | Alex Morgan\nValuation-report.docx | 2.4 MB | Sam Lee'],
  relatedcases: ['Related cases', 'RC-1042 | Lemon drizzle cake | Resolved-Completed\nRS-1007 | Share: Sunday roast | Pending-Review'],
  details: ['Customer details', 'Full name | Alex Morgan\nDate of birth | 14 Feb 1988\nEmail | alex.morgan@example.com\nPhone | 07700 900123\nAddress | 10 High Street, London\nCustomer since | 2019'],
  hero: ['Everything you need, in one place', 'Track your applications, upload documents and talk to us.\nStart an application\nTrack a request'],
  tree: ['Documents', 'Applications\n> Home loan L-20431\n>> Passport.pdf\n>> Payslip-April.pdf\n> Credit card C-1102\nPolicies\n> Lending policy 2026'],
  progressring: ['Profile complete', ''],
  quicklinks: ['Quick links', 'New application | Start a loan, card or account\nMy requests | Track everything in progress\nDocuments | Upload and view your files\nMessages | Talk to your advisor\nPayments | Make or schedule a payment\nHelp centre | Guides and FAQs'],
  appnav: ['My app', 'My work | work\nMy cases | cases\nNew case | create'],
};
/** Splits a multi-line detail into trimmed, non-empty items. */
export const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
export const containers: ReadonlySet<Kind> = new Set(['row', 'column', 'card', 'free', 'conversation']);
export const isContainer = (node: StudioNode) => containers.has(node.kind);
export const DEFAULT_TEXT = 'Add your supporting text here.';
export function createNode(kind: Kind): StudioNode {
  const label = catalogue.find(item => item.kind === kind)!.label;
  return {
    id: crypto.randomUUID(), kind, name: label,
    text: defaults[kind]?.[0] ?? DEFAULT_TEXT,
    detail: defaults[kind]?.[1] ?? '',
    tone: kind === 'badge' ? 'green' : kind === 'button' ? 'purple' : 'neutral',
    value: ({ counter: 12, sentiment: 72, progress: 60, slider: 40, stat: 12, range: 25, rating: 4, stepper: 2, stages: 2, appnav: 1, progressring: 72 } as Partial<Record<Kind, number>>)[kind] ?? 0, required: false,
    options: defaultOptions(kind), source: null,
    variant: '', color: '', background: '', borderColor: '', property: '', library: '',
    gap: 16, padding: kind === 'card' ? 24 : 0, columns: 2,
    width: 0, height: kind === 'spacer' ? 32 : kind === 'free' ? 640 : 0, x: 0, y: 0, w: 0, marginTop: 0, marginBottom: 0, align: 'stretch',
    ...(kind === 'heading' ? { level: 'section' as const } : {}),
    children: [],
  };
}
function node(kind: Kind, props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode {
  return { ...createNode(kind), ...props, children };
}
export const templateIds = ['customer', 'dashboard', 'application', 'case-review', 'wizard', 'portal', 'claims', 'worklist', 'analytics', 'profile', 'approval', 'blank'] as const;
export type TemplateId = typeof templateIds[number];
export interface TemplateInfo { id: TemplateId; title: string; detail: string; tag: string; category: 'Case' | 'Form' | 'Portal' | 'Dashboard' | 'Start'; thumb: 'columns' | 'dashboard' | 'form' | 'portal' | 'blank' }
export const templates: TemplateInfo[] = [
  { id: 'customer', title: 'Customer overview', detail: 'Details, account summary & activity', tag: '1 region', category: 'Case', thumb: 'columns' },
  { id: 'case-review', title: 'Case review', detail: 'Case summary, stages, details, Pulse & attachments', tag: 'Pega widgets', category: 'Case', thumb: 'columns' },
  { id: 'profile', title: 'Customer 360', detail: 'Profile header, details, tabs and history', tag: 'Read-only', category: 'Case', thumb: 'columns' },
  { id: 'approval', title: 'Approval step', detail: 'Review summary and record a decision', tag: '2 fields', category: 'Form', thumb: 'form' },
  { id: 'application', title: 'Loan application', detail: 'Form fields, choices and progress', tag: '1 region', category: 'Form', thumb: 'form' },
  { id: 'wizard', title: 'Intake wizard', detail: 'Multi-step form with a stepper', tag: '6 fields', category: 'Form', thumb: 'form' },
  { id: 'claims', title: 'Claims intake', detail: 'Incident details with document upload', tag: '7 fields', category: 'Form', thumb: 'form' },
  { id: 'portal', title: 'Self-service portal', detail: 'Hero, search, quick links and my work', tag: 'Portal', category: 'Portal', thumb: 'portal' },
  { id: 'dashboard', title: 'Operations dashboard', detail: 'Metrics and a focused work queue', tag: '1 region', category: 'Dashboard', thumb: 'dashboard' },
  { id: 'worklist', title: 'Work queue', detail: 'KPIs, a filterable case list and a board', tag: 'Data', category: 'Dashboard', thumb: 'dashboard' },
  { id: 'analytics', title: 'Insights', detail: 'KPIs, charts, gauge and a report table', tag: 'Charts', category: 'Dashboard', thumb: 'dashboard' },
  { id: 'blank', title: 'Blank canvas', detail: 'A clean slate for your next idea', tag: 'Empty', category: 'Start', thumb: 'blank' },
];
export function createDesign(template: TemplateId = 'customer'): Design {
  const region = (name: string, detail: string) => node('region', { name, detail });
  const page = (name: string, description: string, children: StudioNode[]): Design => ({
    schemaVersion: 1, name, description, theme: newTheme(), library: 'shadcn', root: node('column', { name: 'Page', padding: 32, gap: 24 }, children),
  });
  const card = (name: string, children: StudioNode[], props: Partial<StudioNode> = {}) => node('card', { name, ...props }, children);
  const row = (columns: number, children: StudioNode[], props: Partial<StudioNode> = {}) => node('row', { columns, gap: 20, ...props }, children);
  const col = (children: StudioNode[], props: Partial<StudioNode> = {}) => node('column', { gap: 20, ...props }, children);
  if (template === 'case-review') return page('Case review', 'Everything a case worker needs to review a case in one place.', [
    node('casesummary'), node('stages', { value: 3 }),
    row(3, [
      col([
        card('Details', [node('details')]),
        card('Related work', [node('tabs', { text: 'Open the related cases or documents.', detail: 'Related cases\nDocuments\nHistory' }), node('datatable', { text: 'Related cases', options: { ...defaultOptions('datatable'), pageSize: '5', exportCsv: false } })]),
      ], { name: 'Main', width: 0 }),
      col([card('Attachments', [node('attachments')]), card('Pulse', [node('pulse')])], { name: 'Utilities' }),
    ], { columns: 2 }),
  ]);
  if (template === 'wizard') return page('Intake wizard', 'A multi-step intake form; each step becomes a Pega assignment.', [
    node('heading', { level: 'page', text: 'Open a new account' }),
    node('stepper', { value: 1, detail: 'Your details\nAddress\nPreferences\nReview' }),
    card('Your details', [
      node('heading', { text: 'Your details' }),
      row(2, [node('input', { text: 'First name', detail: '', required: true }), node('input', { text: 'Last name', detail: '', required: true })]),
      row(2, [node('input', { text: 'Email address', detail: 'name@example.com', property: 'EmailAddress', required: true }), node('input', { text: 'Mobile number', detail: '07700 900000', property: 'MobileNumber' })]),
      node('date', { required: true }),
      node('select', { text: 'Account type', required: true }),
    ], { gap: 20 }),
    node('alert', { tone: 'neutral', text: 'Saved as you go', detail: 'Pega saves each step; Back, Next and Save for later appear automatically in the assignment.' }),
  ]);
  if (template === 'portal') return page('Self-service portal', 'A customer portal home page with shortcuts and work in progress.', [
    node('hero'),
    node('search', { detail: 'Search requests, documents and help…' }),
    node('quicklinks'),
    row(2, [card('My work', [node('todo', { text: 'Waiting for you' })]), card('Recent requests', [node('list', { text: 'Recent requests', detail: 'Home loan L-20431 | Pending approval\nAddress change C-1102 | Resolved\nCard replacement C-1099 | In progress' })])]),
  ]);
  if (template === 'claims') return page('Claims intake', 'First notice of loss: incident details, evidence and consent.', [
    node('heading', { level: 'page', text: 'Make a claim' }),
    node('text', { text: 'Tell us what happened. It takes about 5 minutes.' }),
    card('Incident', [
      node('heading', { text: 'About the incident' }),
      row(2, [node('select', { text: 'Claim type', detail: 'Motor\nHome\nTravel\nPet', property: 'ClaimType', required: true }), node('date', { text: 'Incident date', property: 'IncidentDate', required: true })]),
      node('input', { text: 'Incident location', detail: 'Town or postcode', property: 'IncidentLocation' }),
      node('textarea', { text: 'What happened?', detail: 'Describe the incident in your own words', property: 'IncidentDescription', required: true }),
      node('radio', { text: 'Was anyone injured?', detail: 'Yes\nNo\nNot sure', property: 'AnyoneInjured', required: true }),
      node('fileupload', { text: 'Photos and documents', property: 'Evidence' }),
      node('checkbox', { text: 'I confirm the information is true', property: 'Declaration', required: true }),
    ], { gap: 20 }),
  ]);
  if (template === 'worklist') return page('Work queue', 'A team work queue with KPIs, a case list and a board.', [
    node('heading', { level: 'page', text: 'Team work queue' }),
    row(2, [node('stat', { text: '128', detail: 'Open cases' }), node('stat', { text: '17', detail: 'Due today', value: 4, options: { ...defaultOptions('stat'), trend: 'down', sparkline: false } }), node('stat', { text: '94%', detail: 'Within SLA', value: 2, options: { ...defaultOptions('stat'), sparkline: false } }), node('stat', { text: '2.4d', detail: 'Avg. resolution', value: 0, options: { ...defaultOptions('stat'), trend: 'flat', sparkline: false } })], { gap: 16 }),
    card('Cases', [node('datatable', { options: { ...defaultOptions('datatable'), selectable: true, exportCsv: true } })]),
    card('Board', [node('kanban')]),
  ]);
  if (template === 'analytics') return page('Insights', 'Operational insights: volumes, performance and risk.', [
    node('heading', { level: 'page', text: 'Insights' }),
    row(3, [node('stat', { text: '1,284', detail: 'Cases this month' }), node('stat', { text: '£2.4m', detail: 'Value approved', value: 8, options: { ...defaultOptions('stat'), sparkline: false } }), node('stat', { text: '4.6', detail: 'Customer rating', value: 0, options: { ...defaultOptions('stat'), trend: 'flat', sparkline: false } })], { gap: 16 }),
    row(2, [card('Volume', [node('chart')]), card('By channel', [node('chart', { text: 'Cases by channel', detail: 'Web, 46\nMobile, 31\nBranch, 14\nPhone, 9', options: { ...defaultOptions('chart'), type: 'donut' } }), node('divider'), node('progress', { text: 'Cases resolved first time', value: 72 })])]),
    row(2, [card('Risk', [node('gauge')]), card('Speed', [node('chart', { text: 'Average days to resolve', detail: 'Jan, 9\nFeb, 8\nMar, 8\nApr, 6\nMay, 5\nJun, 4', options: { ...defaultOptions('chart'), type: 'line' } })])]),
  ]);
  if (template === 'profile') return page('Customer 360', 'A read-only customer profile with details, history and documents.', [
    row(2, [node('avatar', { text: 'Alex Morgan', detail: 'Premier customer since 2019' }), node('badge', { text: 'Verified', align: 'end' })], { name: 'Profile header' }),
    row(2, [card('Profile', [node('details', { options: { ...defaultOptions('details'), columns: '1' } })]), card('Products', [node('list', { text: 'Products', detail: 'Current account | £4,210.55\nSavings | £18,900.00\nMortgage | £212,400 remaining' })])]),
    card('Activity', [node('tabs', { text: 'Recent interactions with the customer.', detail: 'Timeline\nCases\nDocuments' }), node('timeline')]),
    card('Documents', [node('attachments', { options: { ...defaultOptions('attachments'), view: 'grid' } })]),
  ]);
  if (template === 'approval') return page('Approval step', 'An approver reviews the case and records a decision.', [
    node('casesummary'),
    card('Request', [node('details', { text: 'What is being requested' })]),
    node('alert', { tone: 'amber', text: 'Exceeds your usual limit', detail: 'This loan is above the automatic approval threshold.' }),
    card('Decision', [
      node('radio', { text: 'Decision', detail: 'Approve\nReject\nRequest more information', property: 'Decision', required: true }),
      node('textarea', { text: 'Comments', detail: 'Explain your decision', property: 'DecisionComments' }),
    ], { gap: 20 }),
  ]);
  if (template === 'blank') return {
    schemaVersion: 1, name: 'Untitled design', description: 'A new reusable Constellation layout.', theme: newTheme(), library: 'shadcn',
    root: node('free', { name: 'Page', padding: 0, height: 900 }),
  };
  if (template === 'dashboard') return {
    schemaVersion: 1, name: 'Operations dashboard', description: 'A clear overview of performance and activity.', theme: newTheme(), library: 'shadcn',
    root: node('column', { name: 'Page', padding: 32, gap: 24 }, [
      node('heading', { level: 'page', name: 'Page heading', text: 'Operations overview' }),
      node('text', { text: 'Everything you need to keep work moving.' }),
      node('row', { columns: 3 }, [
        node('card', {}, [node('metric', { text: '128', detail: 'Open cases' })]),
        node('card', {}, [node('metric', { text: '94%', detail: 'SLA compliance', tone: 'green' })]),
        node('card', {}, [node('metric', { text: '2.4 days', detail: 'Average resolution' })]),
      ]),
      node('card', { name: 'Work queue' }, [
        node('heading', { text: 'Your work queue' }),
        region('Work queue', 'Add a list view or insight in App Studio'),
      ]),
    ]),
  };
  if (template === 'application') return {
    schemaVersion: 1, name: 'Loan application', description: 'A guided form with fields, choices and progress.', theme: newTheme(), library: 'shadcn',
    root: node('column', { name: 'Page', padding: 32, gap: 24 }, [
      node('heading', { level: 'page', text: 'Apply for a personal loan' }),
      node('progress', { text: 'Step 2 of 3', value: 66 }),
      node('card', { name: 'Your details', gap: 20 }, [
        node('heading', { text: 'Your details' }),
        node('row', { columns: 2, gap: 20 }, [node('input', { required: true }), node('date')]),
        node('row', { columns: 2, gap: 20 }, [node('select', { required: true }), node('slider', { text: 'Loan term (years)', value: 30 })]),
        node('radio'), node('textarea'),
        region('Additional fields', 'Add fields from the case type'),
        node('switch'), node('checkbox', { required: true }),
        node('row', { columns: 2 }, [node('button', { text: 'Back', tone: 'neutral', align: 'start' }), node('button', { text: 'Continue', align: 'end' })]),
      ]),
      node('alert', { tone: 'amber', text: 'Before you continue', detail: 'Your details will be checked against our credit reference agency.' }),
    ]),
  };
  return {
    schemaVersion: 1, name: 'Customer overview', description: 'A reusable customer workspace with a summary and activity regions.', theme: newTheme(), library: 'shadcn',
    root: node('column', { name: 'Page', padding: 32, gap: 24 }, [
      node('row', { name: 'Page header', columns: 2 }, [
        node('column', { gap: 8 }, [
          node('heading', { level: 'page', name: 'Page heading', text: 'Customer overview' }),
          node('text', { text: 'Alex Morgan, customer since 2019' }),
        ]),
        node('badge', { name: 'Customer status', text: 'Active customer', align: 'end' }),
      ]),
      node('row', { name: 'Summary columns', columns: 2, gap: 24 }, [
        node('card', { name: 'Customer details' }, [
          node('details', { detail: 'Full name | Alex Morgan\nDate of birth | 14 Feb 1988\nEmail | alex@example.com\nPhone | 07700 900123\nAddress | 10 High Street, London\nPreferred contact | Email\nRelationship manager | Priya Shah\nNext review | 14 Mar 2027' }),
        ]),
        node('card', { name: 'Account summary' }, [
          node('metric', { text: '£24,850.00', detail: 'Total account balance' }),
          node('divider'),
          node('list', { text: 'Accounts', detail: 'Current account | £5,950.00\nSavings | £18,900.00' }),
        ]),
      ]),
      node('row', { name: 'Activity columns', columns: 2, gap: 24 }, [
        node('card', { name: 'Recent activity' }, [node('list', { text: 'Recent activity', detail: 'Address updated | Today\nStatement sent | Yesterday\nCard replaced | 12 May' })]),
        node('card', { name: 'Related work' }, [
          region('Related work', 'Add a list view or widget in App Studio'),
        ]),
      ]),
    ]),
  };
}
export function flatten(root: StudioNode): StudioNode[] {
  return [root, ...root.children.flatMap(flatten)];
}
export function findNode(root: StudioNode, id: string): StudioNode | undefined {
  return flatten(root).find(item => item.id === id);
}
export function updateNode(root: StudioNode, id: string, patch: NodePatch): StudioNode {
  return root.id === id ? { ...root, ...patch } : { ...root, children: root.children.map(child => updateNode(child, id, patch)) };
}
export function removeNode(root: StudioNode, id: string): StudioNode {
  return { ...root, children: root.children.filter(child => child.id !== id).map(child => removeNode(child, id)) };
}
/** Adds a child to a container: at the end, or right after the child `afterId` when it is one of the container's. */
export function insertNode(root: StudioNode, parentId: string, child: StudioNode, afterId?: string): StudioNode {
  if (root.id === parentId) {
    if (!isContainer(root)) throw new Error('Choose a stack, columns, card, or page to add content.');
    const at = afterId ? root.children.findIndex(item => item.id === afterId) : -1;
    return { ...root, children: at < 0 ? [...root.children, child] : [...root.children.slice(0, at + 1), child, ...root.children.slice(at + 1)] };
  }
  return { ...root, children: root.children.map(item => insertNode(item, parentId, child, afterId)) };
}
export function moveNode(root: StudioNode, id: string, parentId: string): StudioNode {
  if (id === root.id) throw new Error('The page cannot be moved.');
  const moving = findNode(root, id);
  const parent = findNode(root, parentId);
  if (!moving || !parent) throw new Error('The selected component no longer exists.');
  if (!isContainer(parent)) throw new Error('Drop into a layout or card.');
  if (findNode(moving, parentId)) throw new Error('A component cannot be moved inside itself.');
  return insertNode(removeNode(root, id), parentId, moving);
}
/** Places `child` to the left or right of `targetId`: joins the target's columns row, or wraps both in a new 2-column row. */
export function placeBeside(root: StudioNode, targetId: string, child: StudioNode, side: 'left' | 'right'): StudioNode {
  if (targetId === root.id) throw new Error('Drop beside a component, not the page.');
  if (child.id === targetId) return root;
  if (findNode(child, targetId)) throw new Error('A component cannot be moved inside itself.');
  const base = findNode(root, child.id) ? removeNode(root, child.id) : root;
  const parent = parentOf(base, targetId);
  if (!parent) throw new Error('The drop target no longer exists.');
  const visit = (node: StudioNode): StudioNode => {
    if (node.id !== parent.id) return { ...node, children: node.children.map(visit) };
    const index = node.children.findIndex(item => item.id === targetId);
    const at = side === 'left' ? index : index + 1;
    if (node.kind === 'row') {
      const children = [...node.children.slice(0, at), child, ...node.children.slice(at)];
      // T0-19: never past the model's columns limit (1-4): extra parts stay in the row and wrap onto new lines under it.
      return { ...node, columns: Math.min(Math.max(node.columns, children.length), limits.columns[1]), children };
    }
    const target = node.children[index];
    const row = { ...createNode('row'), name: 'Columns', columns: 2, gap: 16, children: side === 'left' ? [child, target] : [target, child] };
    return { ...node, children: node.children.map(item => item.id === targetId ? row : item) };
  };
  return visit(base);
}
/** Width a free-canvas item takes: its own `w`, else 320px (480px for layouts). */
export const freeWidth = (child: StudioNode) => child.w || (isContainer(child) ? 480 : 320);
/** Puts `child` (new or already in the design) on a free canvas at x/y px. */
export function placeFree(root: StudioNode, canvasId: string, child: StudioNode, x: number, y: number): StudioNode {
  const canvas = findNode(root, canvasId);
  if (!canvas || canvas.kind !== 'free') throw new Error('Drop onto a free canvas.');
  if (findNode(child, canvasId)) throw new Error('A component cannot be moved inside itself.');
  const placed = { ...child, x: Math.min(4000, Math.max(0, Math.round(x))), y: Math.min(20000, Math.max(0, Math.round(y))), w: freeWidth(child) };
  const base = findNode(root, child.id) ? removeNode(root, child.id) : root;
  return insertNode(base, canvasId, placed);
}
/** Height a free canvas needs so every child fits (children without a height count as 80px). */
export const freeHeight = (item: StudioNode) => Math.max(item.height, ...item.children.map(child => child.y + (child.height || 80) + 40));
/** Width a free canvas needs for its absolutely placed items; when its container is narrower, the items stack. */
/** Width of the desktop page the studio designs for (the Desktop artboard). */
export const DESIGN_WIDTH = 1024;
export const freeExtent = (item: StudioNode) => Math.max(0, ...item.children.map(child => child.x + freeWidth(child))) + item.padding * 2;
export const freeName = (item: StudioNode) => `studio-free-${item.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`;
/** Generic fit rule for free canvases: `outer` is the size container, `inner` holds the positioned items. */
export const freeStackCss = (item: StudioNode, outer: string, inner: string) =>
  `${outer}{container:${freeName(item)} / inline-size}@container ${freeName(item)} (max-width: ${freeExtent(item) - 1}px){${inner}{display:flex!important;flex-direction:column;gap:16px;min-height:0!important}${inner}>*,${inner}>[class*=fx-]:not([style])>*{position:static!important;width:auto!important;max-width:100%;height:auto!important}}`;
export const freeIds = (root: StudioNode) => new Set(flatten(root).filter(item => item.kind === 'free').flatMap(item => item.children.map(child => child.id)));
/** Pega form templates hold one to three columns. */
export const GRID_MAX_COLUMNS = 3;
/**
 * Turns a free canvas into a grid (Pega forms are 1–3 column grids): children whose vertical ranges overlap form one
 * row (ordered by y, items by x); a row of one item stays directly in the column, a row of several becomes Columns
 * (`row`, columns = items, at most 3; more wrap into further rows with the same column count). Node ids are kept,
 * x/y/w dropped. `sizes` are measured heights (design px); without them a child's height or 80px is used.
 */
export function freeToGrid(canvas: StudioNode, sizes: Record<string, { w: number; h: number }> = {}): StudioNode {
  if (canvas.kind !== 'free') return canvas;
  const height = (child: StudioNode) => sizes[child.id]?.h || child.height || 80;
  const sorted = [...canvas.children].sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: StudioNode[][] = [];
  let bottom = -Infinity;
  for (const child of sorted) {
    const end = child.y + height(child);
    if (groups.length && child.y < bottom) { groups[groups.length - 1].push(child); bottom = Math.max(bottom, end); }
    else { groups.push([child]); bottom = end; }
  }
  const unplace = (child: StudioNode): StudioNode => ({ ...child, x: 0, y: 0, w: 0 });
  const children = groups.flatMap(group => {
    const items = [...group].sort((a, b) => a.x - b.x || a.y - b.y).map(unplace);
    if (items.length === 1) return items;
    const columns = Math.min(items.length, GRID_MAX_COLUMNS);
    const rows: StudioNode[] = [];
    for (let start = 0; start < items.length; start += columns) {
      rows.push({ ...createNode('row'), name: 'Columns', columns, gap: canvas.gap || 16, children: items.slice(start, start + columns) });
    }
    return rows;
  });
  return { ...canvas, kind: 'column', height: 0, name: canvas.name === 'Free canvas' ? 'Column' : canvas.name, children };
}
/** The free canvas a form's content sits on: a free root, or a stack root whose only child is a free canvas; null otherwise. */
export function formCanvas(design: Design): StudioNode | null {
  const root = design.root;
  const canvas = root.kind === 'free' ? root : root.children.length === 1 && root.children[0].kind === 'free' ? root.children[0] : null;
  return canvas && canvas.children.length ? canvas : null;
}
/** The design with its form canvas (formCanvas) turned into a grid (freeToGrid); unchanged when there is none. */
export function convertFormToGrid(design: Design, sizes?: Record<string, { w: number; h: number }>): Design {
  const canvas = formCanvas(design);
  if (!canvas) return design;
  const grid = freeToGrid(canvas, sizes);
  return { ...design, root: canvas.id === design.root.id ? grid : { ...design.root, children: [grid] } };
}
export function reorderNode(root: StudioNode, id: string, direction: -1 | 1): StudioNode {
  const index = root.children.findIndex(child => child.id === id);
  if (index >= 0) {
    const target = index + direction;
    if (target < 0 || target >= root.children.length) return root;
    const children = [...root.children];
    [children[index], children[target]] = [children[target], children[index]];
    return { ...root, children };
  }
  return { ...root, children: root.children.map(child => reorderNode(child, id, direction)) };
}
export function cloneNode(source: StudioNode): StudioNode {
  return { ...source, id: crypto.randomUUID(), children: source.children.map(cloneNode) };
}
export function parentOf(root: StudioNode, id: string): StudioNode | undefined {
  return flatten(root).find(item => item.children.some(child => child.id === id));
}
/** The design schema this studio writes. Raise it only together with a migration in DESIGN_MIGRATIONS. */
export const DESIGN_SCHEMA_VERSION = 1;
/**
 * Upgrades for older saved designs: the entry at key N turns a version-N design (plain JSON, not yet checked) into a
 * version-N+1 one. parseDesign applies them in order before checking, so a saved or imported design from an older
 * studio keeps opening. Empty while every design is version 1.
 */
export const DESIGN_MIGRATIONS: Record<number, (design: Record<string, unknown>) => Record<string, unknown>> = {};
/** Brings a design up to DESIGN_SCHEMA_VERSION with DESIGN_MIGRATIONS; unknown or newer versions are left as they are. */
export function migrateDesign(design: Record<string, unknown>, migrations = DESIGN_MIGRATIONS, target = DESIGN_SCHEMA_VERSION): Record<string, unknown> {
  let current = design;
  while (typeof current.schemaVersion === 'number' && Number.isInteger(current.schemaVersion) && current.schemaVersion < target && migrations[current.schemaVersion]) {
    const from = current.schemaVersion;
    current = { ...migrations[from](current), schemaVersion: from + 1 };
  }
  return current;
}
export function parseDesign(value: unknown): Design {
  if (!value || typeof value !== 'object') throw new Error('This file is not a studio design.');
  const design = migrateDesign(value as Record<string, unknown>);
  if (design.schemaVersion !== DESIGN_SCHEMA_VERSION || typeof design.name !== 'string' || !design.name.trim() || design.name.length > 120 || typeof design.description !== 'string' || design.description.length > 2000) throw new Error('Invalid design name, description, or schema version.');
  // Line breaks and other control characters never belong in a design name (it is written into generated code).
  design.name = design.name.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim() || 'Untitled design';
  // Designs saved before theming support get the default theme.
  design.theme ??= defaultTheme();
  design.library ??= 'shadcn';
  if (!libraries.includes(design.library as Library)) throw new Error('Invalid component library.');
  const theme = design.theme as Record<string, unknown>;
  if (!theme || typeof theme !== 'object' || !themeIds.includes(String(theme.theme)) || typeof theme.radius !== 'number' || !Number.isInteger(theme.radius) || theme.radius < 0 || theme.radius > 24 || typeof theme.primary !== 'string' || (theme.primary && !HEX.test(theme.primary))) throw new Error('Invalid theme.');
  if (theme.style !== undefined) theme.style = normalizeStyle(theme.style);
  if (design.kit !== undefined) { const ref = parseKitRef(design.kit); if (ref) design.kit = ref; else delete design.kit; }
  // Optional: a valid value is kept, anything else (or an explicit undefined) removes the key, never writes undefined.
  if ('usedFor' in design && !usedForValues.includes(design.usedFor as UsedFor)) delete design.usedFor;
  // Opens in: only 'modal' is kept; 'page' (the default), anything unknown or an explicit undefined removes the key.
  if ('opensIn' in design && design.opensIn !== 'modal') delete design.opensIn;
  if ('appPage' in design && !appPageValues.includes(design.appPage as AppPage)) delete design.appPage;
  // Colours kept as designed: known tokens only, each once; an empty or invalid list removes the key.
  if ('keepColours' in design) {
    const kept = Array.isArray(design.keepColours) ? [...new Set((design.keepColours as unknown[]).filter((token): token is string => typeof token === 'string' && themeTokens.includes(token as ThemeToken)))] : [];
    if (kept.length) design.keepColours = kept; else delete design.keepColours;
  }
  if ('readableColours' in design && design.readableColours !== true) delete design.readableColours;
  if ('origin' in design && design.origin !== 'ai-layout' && design.origin !== 'redesign') delete design.origin;
  if ('sample' in design && design.sample !== true) delete design.sample;
  if (theme.overrides !== undefined && (typeof theme.overrides !== 'object' || theme.overrides === null || Object.entries(theme.overrides).some(([token, hex]) => !themeTokens.includes(token as ThemeToken) || typeof hex !== 'string' || !HEX.test(hex)))) throw new Error('Invalid theme colour override.');
  const ids = new Set<string>();
  let count = 0;
  function check(value: unknown, depth: number): void {
    if (++count > 500 || depth > 12) throw new Error('Designs support up to 500 components and 12 nested levels.');
    if (!value || typeof value !== 'object') throw new Error('Invalid component.');
    const item = value as Record<string, unknown>;
    if (typeof item.id !== 'string' || !item.id || ids.has(item.id)) throw new Error('Component identifiers must be unique.');
    ids.add(item.id);
    if (!kinds.includes(item.kind as Kind)) throw new Error('Unknown component type.');
    for (const key of ['name', 'text', 'detail']) {
      // Image details may hold uploaded pictures (data URLs, checked by imageUrl when drawn); a lightbox several.
      const limit = key === 'detail' && item.kind === 'image' ? MAX_IMAGE_DATA + 100 : key === 'detail' && item.kind === 'lightbox' ? 4 * MAX_IMAGE_DATA : 4000;
      if (typeof item[key] !== 'string' || (item[key] as string).length > limit) throw new Error(`Invalid component ${key}.`);
    }
    if (!tones.includes(item.tone as Tone)) throw new Error('Invalid component tone.');
    // Designs saved before sizing support are upgraded with automatic sizing.
    for (const key of ['width', 'height', 'marginTop', 'marginBottom', 'x', 'y', 'w'] as const) item[key] ??= 0;
    item.align ??= 'stretch';
    item.value ??= 0;
    item.required ??= false;
    if (typeof item.required !== 'boolean') throw new Error('Invalid required value.');
    item.variant ??= '';
    item.property ??= '';
    item.library ??= '';
    item.options = checkOptions(item.kind as string, item.options);
    item.source = checkSource(item.kind as string, item.source);
    // A level this studio does not know (a newer one wrote it) is left out: the design still opens.
    if (item.kind !== 'heading' || !(headingLevels as readonly unknown[]).includes(item.level)) delete item.level;
    if (item.record === undefined || item.record === null) delete item.record;
    else item.record = checkRecord(item.kind as string, item.record);
    if (item.library !== '' && !libraries.includes(item.library as Library)) throw new Error('Invalid component library.');
    if (typeof item.property !== 'string' || (item.property && !/^[A-Za-z_][\w.]{0,120}$/.test(item.property))) throw new Error('Invalid property reference.');
    if (item.variant !== '' && !(buttonVariants as readonly string[]).concat(badgeVariantList).includes(item.variant as string)) throw new Error('Invalid variant.');
    for (const key of colorKeys) {
      item[key] ??= '';
      if (typeof item[key] !== 'string' || (item[key] && !HEX.test(item[key] as string))) throw new Error(`Invalid ${key} colour.`);
    }
    if (item.interaction !== undefined) { const fx = normalizeInteraction(item.interaction); if (fx) item.interaction = fx; else delete item.interaction; }
    if (item.rules !== undefined) { const rules = parseRules(item.rules); if (rules) item.rules = rules; else delete item.rules; }
    if (item.backgroundImage !== undefined) {
      if (typeof item.backgroundImage !== 'string' || (item.backgroundImage && !imageUrl(item.backgroundImage))) throw new Error('Invalid background image (https or an uploaded png/jpeg/webp/gif).');
      if (!item.backgroundImage) delete item.backgroundImage; else item.backgroundImage = backgroundUrl(item.backgroundImage);
    }
    if (item.backgroundShade !== undefined) {
      if (typeof item.backgroundShade !== 'number' || !Number.isFinite(item.backgroundShade)) throw new Error('Invalid background shade.');
      item.backgroundShade = Math.max(0, Math.min(80, Math.round(item.backgroundShade)));
    }
    for (const key of ['helper', 'info'] as const) {
      if (item[key] === undefined) continue;
      if (typeof item[key] !== 'string') throw new Error(`Invalid ${key} text.`);
      const clean = (item[key] as string).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 400);
      if (clean) item[key] = clean; else delete item[key];
    }
    if (item.refreshForm !== undefined) {
      if (typeof item.refreshForm !== 'string') throw new Error('Invalid form refresh data transform.');
      const name = item.refreshForm.trim();
      if (name && !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name)) throw new Error('A data transform name uses letters, digits and _ and starts with a letter.');
      if (name && fieldKinds.has(item.kind as Kind)) item.refreshForm = name; else delete item.refreshForm;
    }
    if (item.custom !== undefined) {
      const custom = item.custom as Record<string, unknown>;
      if (item.kind !== 'custom' || !custom || typeof custom.id !== 'string' || !custom.values || typeof custom.values !== 'object') throw new Error('Invalid custom component.');
      item.custom = { id: custom.id, values: Object.fromEntries(Object.entries(custom.values as Record<string, unknown>).filter(([key, entry]) => /^[a-z][a-zA-Z0-9]{0,39}$/.test(key) && ['string', 'number', 'boolean'].includes(typeof entry)).map(([key, entry]) => [key, typeof entry === 'string' ? entry.slice(0, 2000) : entry as number | boolean])) };
    }
    if (item.gradient !== undefined && (typeof item.gradient !== 'string' || (item.gradient !== '' && !parseGradient(item.gradient)))) throw new Error('Invalid gradient.');
    if (!aligns.includes(item.align as Align)) throw new Error('Invalid alignment.');
    for (const [key, [min, max]] of Object.entries(limits)) {
      const number = item[key];
      if (typeof number !== 'number' || !Number.isInteger(number) || number < min || number > max) throw new Error(`Invalid ${key} value.`);
    }
    if ((item.width as number) > 0 && (item.width as number) < MIN_WIDTH) throw new Error('Invalid width value.');
    if ((item.height as number) > 0 && (item.height as number) < MIN_HEIGHT) throw new Error('Invalid height value.');
    if (!Array.isArray(item.children) || (!containers.has(item.kind as Kind) && item.children.length)) throw new Error('Only layout components can contain children.');
    item.children.forEach(child => check(child, depth + 1));
  }
  check(design.root, 0);
  if (!['column', 'free'].includes((design.root as StudioNode).kind)) throw new Error('The page root must be a stack or a free canvas.');
  // Copies of your own components: every one validated (and its markup made safe again) like an import.
  if (design.custom !== undefined) {
    if (!design.custom || typeof design.custom !== 'object' || Array.isArray(design.custom) || Object.keys(design.custom).length > 50) throw new Error('Invalid custom components.');
    design.custom = Object.fromEntries(Object.entries(design.custom as Record<string, unknown>).map(([id, pkg]) => { const parsed = parseCustom(pkg); return [id, { ...parsed, id, markup: sanitizeMarkup(parsed.markup) }]; }));
  }
  // The migrated design (the same object as `value` when no migration ran).
  return design as unknown as Design;
}
