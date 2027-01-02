// Rich library components: option schemas and static markup shared by the canvas and every exporter.
import type { StudioNode } from './studio.ts';
import { gaugeMarkup } from './gauge.ts';
import { chart, onSurface } from './chart.ts';
import { fieldLine } from './edit-widget.ts';

export const richKinds = [
  'datatable', 'chart', 'gauge', 'stat', 'list', 'kanban', 'calendar',
  'carousel', 'image', 'map', 'video',
  'breadcrumb', 'pagination', 'stepper',
  'range', 'rating', 'fileupload', 'tags', 'search', 'togglegroup',
  // Several choices (a list Data Reference in Pega): a searchable combobox with chips, or a checkbox group.
  'multiselect', 'checkboxgroup',
  'skeleton', 'empty',
  'casesummary', 'stages', 'todo', 'pulse', 'attachments', 'details', 'relatedcases',
  'hero', 'tree', 'progressring', 'quicklinks', 'appnav',
  // Pega Cosmos components (design.pega.com) added 2026-11-16.
  'link', 'confirmation', 'errorstate', 'stakeholders', 'casehierarchy', 'articles', 'guidance', 'sentiment',
  // An icon from the studio's set (iconNames), sized and coloured from the theme.
  'icon',
  // From Pega's Constellation UX kit '24.2 (Figma): overlays, lists, customer service and GenAI pieces.
  'counter', 'menubutton', 'dialog', 'toast', 'popover', 'lightbox', 'fieldgroups', 'filters', 'interaction', 'callpop', 'mailcompose', 'aicoach',
  // The kit's smaller pieces: keyboard shortcut, case preview panel, selected items.
  'kbd', 'casepreview', 'selecteditems',
  // Pega pieces added to Cosmos in Infinity 26.1 (src/pega-requirements.ts): Pega's own component in the Constellation
  // preview and in published templates (src/pega-cosmos.ts), drawn as designed everywhere else.
  'inlineedit', 'classification', 'relatedcontent',
  // Pega field types drawn by Pega's own control in published templates: rich text, user reference, location, and a
  // single case or data reference (dropdown, combobox or table). Live in Preview, the runner preview and exported apps.
  'richtext', 'userref', 'location', 'reference',
  // Dynamic components (runtime/StudioWidgets.tsx): static picture here, live in Preview and every target.
  'timer', 'countdown', 'signature', 'ranking',
  // Your own components (src/custom-components.ts): drawn from the design's copy of their package.
  'custom',
] as const;
export type RichKind = typeof richKinds[number];

export type OptionValue = string | number | boolean;
export type OptionDef =
  | { key: string; label: string; type: 'boolean'; default: boolean; help?: string }
  /** shown: a display name for a stored choice (the stored value never changes, so no saved design does). */
  | { key: string; label: string; type: 'select'; default: string; choices: readonly string[]; shown?: Readonly<Record<string, string>>; help?: string }
  | { key: string; label: string; type: 'number'; default: number; min: number; max: number; help?: string }
  /** Free text checked against a pattern (data page and property names); '' is always allowed. */
  | { key: string; label: string; type: 'text'; default: string; maxLength: number; pattern: string; placeholder?: string; list?: 'pega-data-pages' | 'pega-properties'; help?: string };

/** Options shown in the inspector's Data section: Pega's own group, Pega-only behaviour, and data page / property names. */
export const isPegaOption = (def: OptionDef) => def.key.startsWith('pegaGroup') || def.key === 'panel' || def.key === 'dataPageParameters' || (def.type === 'text' && !!def.list);

/** The Icon component's choices (the names of the icon set below) and theme tones. */
export const ICON_NAMES = ['star', 'heart', 'check', 'sparkle', 'home', 'users', 'mail', 'phone', 'chat', 'calendar', 'clock', 'bell', 'info', 'alert', 'shield', 'lock', 'settings', 'search', 'file', 'folder', 'book', 'bookmark', 'image', 'camera', 'pin', 'globe', 'link', 'tag', 'gift', 'trophy', 'thumbsup', 'cart', 'card', 'truck', 'utensils', 'upload', 'download', 'arrow', 'plus', 'external', 'inbox', 'play'] as const;
const ICON_TONES = ['primary', 'foreground', 'muted', 'success', 'warning', 'destructive'] as const;
const bool = (key: string, label: string, value: boolean, help?: string): OptionDef => ({ key, label, type: 'boolean', default: value, help });
const choice = (key: string, label: string, choices: readonly string[], value = choices[0], help?: string): OptionDef => ({ key, label, type: 'select', default: value, choices, help });
const num = (key: string, label: string, value: number, min: number, max: number, help?: string): OptionDef => ({ key, label, type: 'number', default: value, min, max, help });
const DATA_PAGE = '^D_[A-Za-z0-9_]{1,80}$';
const PROPERTY = '^[A-Za-z_][A-Za-z0-9_.]{0,120}$';
const PROPERTIES = '^[A-Za-z_][A-Za-z0-9_.]{0,80}(\\s*,\\s*[A-Za-z_][A-Za-z0-9_.]{0,80}){0,7}$';
const dataPage = (label: string, help: string): OptionDef => ({ key: 'dataPage', label, type: 'text', default: '', maxLength: 82, pattern: DATA_PAGE, placeholder: 'D_…', list: 'pega-data-pages', help });
const prop = (key: string, label: string, value: string, help?: string): OptionDef => ({ key, label, type: 'text', default: value, maxLength: 121, pattern: PROPERTY, list: 'pega-properties', help });
/** A JSON object of fixed parameter values (text, numbers or null; at most 10), the shape the published template's field
 *  hands to PCore.getDataPageUtils().getDataAsync (pega-fields.ts parameters). No "@P": the template sends text as typed. */
const PARAMETER_ENTRY = '"[A-Za-z_][A-Za-z0-9_]{0,60}"\\s*:\\s*("[^"<>\\\\@]{0,200}"|-?\\d{1,15}(\\.\\d{1,6})?|null)';
export const DATA_PAGE_PARAMETERS_PATTERN = `^\\{\\s*(${PARAMETER_ENTRY}\\s*(,\\s*${PARAMETER_ENTRY}\\s*){0,9})?\\}$`;
const DATA_PAGE_PARAMETERS: OptionDef = { key: 'dataPageParameters', label: 'Data page parameters', type: 'text', default: '', maxLength: 600, pattern: DATA_PAGE_PARAMETERS_PATTERN, placeholder: '{"Category": "Dessert"}',
  help: 'Optional: the data page\'s parameters as a JSON object of fixed values (text, numbers or null), e.g. {"Category": "Dessert"}. Empty = none.' };
/** Choices from a list data page (key/label) for a dropdown, radio buttons or a toggle group: the published template's
 *  own settings read these keys as their defaults (pega-fields.ts), the runner and the exported app on a Pega backend
 *  load the records; without a data page the fixed choices in Supporting text apply. */
const choiceSource = (): OptionDef[] => [
  { key: 'dataPageName', label: 'Choices from a data page', type: 'text', default: '', maxLength: 82, pattern: DATA_PAGE, placeholder: 'D_…', list: 'pega-data-pages', help: 'Optional: a list data page whose records are the choices (Pega, Run in Pega and the exported app on a Pega backend). Empty = the fixed choices in Supporting text.' },
  DATA_PAGE_PARAMETERS,
  prop('keyProperty', 'Choice value property', 'pyID', 'Saved under the field\'s property, e.g. pyID'),
  prop('labelProperty', 'Choice label property', 'pyLabel', 'Shown for each choice, e.g. pyLabel'),
];
/** A slider's or range's scale: Pega's template settings Minimum, Maximum and Step (pega-fields.ts fieldDefinitions). */
const scaleOptions = (): OptionDef[] => [
  num('min', 'Minimum', 0, -1000, 1000, 'The lowest value people can choose.'),
  num('max', 'Maximum', 100, 1, 10000, 'The highest value people can choose (at least the minimum).'),
  num('step', 'Step', 1, 1, 1000, 'How far one move goes, e.g. 5 = 0, 5, 10…'),
];
/** A slider's or range's scale from its options (default 0–100, step 1; a rating's stars run 1 to its maximum): the
 *  numbers the published template, the runner, the canvas and every export draw. */
export function scaleOf(node: Pick<StudioNode, 'kind' | 'options'>): { min: number; max: number; step: number } {
  const read = (key: string, fallback: number) => { const value = node.options?.[key]; return typeof value === 'number' && Number.isFinite(value) ? value : fallback; };
  const min = read('min', node.kind === 'rating' ? 1 : 0);
  return { min, max: Math.max(min, read('max', node.kind === 'rating' ? 5 : 100)), step: Math.max(Number.EPSILON, read('step', 1)) };
}
/** A number kept inside a scale: a design's sample outside a narrower scale shows at its nearest end. */
export const withinScale = (value: number, scale: { min: number; max: number }) => Math.min(scale.max, Math.max(scale.min, Number.isFinite(value) ? value : scale.min));

/** What clicking a whole part does (metric, card, hero): the targets buttons use, "{.Property}" allowed. */
export const CLICK_TARGET = '^(https://[^\\s"<>]{1,190}|(action|case):\\s*[A-Za-z0-9_.{} -]{1,120}|record:)$';
const clickTarget = (what: string, note = ''): OptionDef => ({ key: 'target', label: 'When clicked', type: 'text', default: '', maxLength: 200, pattern: CLICK_TARGET, placeholder: 'case:{.RelatedCaseID}',
  help: `Optional: makes ${what} clickable. Type one of: a web address (https://…) to open a page · action:ActionID to open one of the case's actions · case:CaseID or case:{.Property} to open a case.${note} Works in Pega and Run in Pega; the exported app on a Pega backend opens pages, cases and case actions (an action's form as a page of the app).` });

/** Per-component options shown in the Properties panel and validated on import. */
/** Published with "Pega fields": the layout becomes Pega's own Group (studio.ts pegaGroupsOf); configured per layout. */
const pegaGroupOptions: OptionDef[] = [
  bool('pegaGroup', 'Make it a Pega group', false, 'Published with "Pega fields": Pega draws this box with its own fields, so it can be changed in App Studio. Needs only fields inside.'),
  bool('pegaGroupCollapsible', 'Can be collapsed', false, 'People can fold the group closed in Pega.'),
  bool('pegaGroupNewScreen', 'Starts a new screen', false, "Pega's multi-step form: this group and the ones after it (until the next one that starts a screen) go on a screen of their own, with Next and Previous. Set up in Pega adds the screen to the step's screen flow."),
];
/** Tones by value for a badge or alert bound to a case property. */
const TONES_OPTION: OptionDef = { key: 'tones', label: 'Tones by value', type: 'text', default: '', maxLength: 400, pattern: '^[^<>"]*$', placeholder: 'Approved=success, Rejected=urgent', help: 'For a badge or alert bound to a case property: value=tone pairs, comma separated. Tones: success, urgent, warn, pending, info. Other values use Pega\'s usual status words (an alert: else its designed tone).' };
/** A progress bar or ring showing how far the open case is through its stages (src/pega-bound-display.ts isStageProgress). */
const stageProgress = bool('stageProgress', 'Stage progress of the case', false, 'Shows how far the open case is through its stages (completed stages of all; a resolved case is 100%) instead of a property, in Pega, Run in Pega and the exported app on a Pega backend. The canvas keeps the sample value.');
export const optionSchema: Partial<Record<string, OptionDef[]>> = {
  // A badge showing a case property: its tone per value (src/pega-bound-display.ts).
  badge: [TONES_OPTION],
  // Exported app only: an approval or other weighty button runs only after a one-second press.
  button: [bool('hold', 'Hold to confirm', false, 'Exported app only: people press and hold the button (or hold Enter or Space) for one second before it runs, so an approval is not clicked by mistake. Needs a case or case action in What it opens (a link opens at once: browsers block a tab opened a second later). Pega draws its own buttons.')],
  // An alert bound to a case property: its tone per value, like the badge's (src/pega-bound-display.ts).
  alert: [TONES_OPTION],
  datatable: [
    bool('search', 'Search box', true), bool('sortable', 'Sortable columns', true), choice('pageSize', 'Rows per page', ['5', '10', '25', 'all']),
    choice('density', 'Row density', ['normal', 'compact', 'comfortable']), bool('striped', 'Striped rows', true), bool('bordered', 'Cell borders', false),
    bool('selectable', 'Row selection', false), bool('actions', 'Row actions menu', true), bool('exportCsv', 'Export button', false),
    bool('statusBadges', 'Status column as badges', true, 'Columns named Status render as coloured badges.'),
    { key: 'cellTones', label: 'Cell colours', type: 'text', default: '', maxLength: 600, pattern: '^[^"`\\\\{}]*$', placeholder: 'Status: Approved=success, Rejected=urgent; Amount: >1000=warn', help: 'Per column: the column header, a colon, then value=tone pairs; a semicolon starts the next column (tones: success, warn, urgent, pending, info). A value matches the cell text exactly (any case); >, <, >= and <= compare plain numbers (1,500 counts as 1500). Matching cells show as coloured badges.' },
    bool('cellIcons', 'Icons with the colours', false, 'A small icon in each cell coloured by Cell colours (success ✓, warn !, pending a clock, urgent ×, info i), so the colour is not the only sign (WCAG 1.4.1). In the studio, Pega, Run in Pega and the exported app.'),
    bool('stickyHeader', 'Keep headers in view', false, 'The table scrolls inside its own box (about ten rows high) and the column headers stay at the top while people scroll. In the studio, Pega, Run in Pega and the exported app.'),
    { key: 'groupBy', label: 'Group rows by column', type: 'text', default: '', maxLength: 60, pattern: '^[^<>"]{1,60}$', placeholder: 'e.g. Status', help: 'A column header; rows are grouped under its values, as in a grouped table in Pega.' },
  ],
  chart: [choice('type', 'Chart type', ['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'pareto', 'bubble'], 'bar', 'bar = columns; horizontal = bars across; pareto = largest first with the cumulative share; bubble = size follows the value'), bool('legend', 'Legend', true), bool('grid', 'Grid lines', true), bool('values', 'Value labels', false)],
  gauge: [
    num('reading', 'Sample reading', 65, 0, 1000), num('max', 'Scale maximum', 100, 1, 1000),
    bool('reverse', 'Higher is better', false, 'Reverses the red/amber/green bands.'),
    bool('ticks', 'Show scale ticks', true), bool('showValue', 'Show numeric reading', true),
  ],
  stat: [choice('trend', 'Trend direction', ['up', 'down', 'flat']), bool('sparkline', 'Sparkline', true)],
  list: [bool('dividers', 'Dividers', true), bool('avatars', 'Leading avatars', true), bool('chevrons', 'Navigation chevrons', true)],
  carousel: [bool('arrows', 'Arrows', true), bool('dots', 'Dots', true), bool('autoplay', 'Autoplay (canvas preview)', false)],
  image: [choice('aspect', 'Aspect ratio', ['16/9', '4/3', '1/1', '21/9']), choice('fit', 'Fit', ['cover', 'contain']), bool('rounded', 'Rounded corners', true)],
  map: [num('zoom', 'Zoom', 13, 3, 18), bool('live', 'Live OpenStreetMap', false, 'Off by default. When on, the coordinates are sent to openstreetmap.org to load tiles.')],
  video: [bool('controls', 'Player controls', true)],
  pagination: [num('pages', 'Total pages', 10, 1, 99)],
  stepper: [choice('orientation', 'Orientation', ['horizontal', 'vertical']),
    choice('from', 'Steps and position', ['fixed', 'stages', 'property'], 'fixed', 'fixed = the steps in Supporting text and the position above; stages = the open case\'s stages, the current one marked (Pega, Run in Pega, the exported app on a Pega backend); property = the steps in Supporting text, the position (1 = first) read from the number property below'),
    prop('positionProperty', 'Position property', '', 'With "property": a number property of the case holding the current step (1 = first), e.g. CurrentStep')],
  lightbox: [choice('from', 'Files from', ['design', 'attachments'], 'design', 'design = the lines in Supporting text ("Caption | https address"); attachments = the files attached to the open case. For pictures from a data page, use Data source.'),
    choice('files', 'Show', ['pictures', 'pictures and PDFs'], 'pictures', 'Which of the case\'s attachments to show. PDFs open in the browser\'s own viewer.'),
    choice('opens', 'Opens', ['in a window', 'in the page'], 'in a window', 'In the page: the file stays beside or below the form while people fill it in. For the case\'s attachments.')],
  breadcrumb: [choice('from', 'Items', ['fixed', 'hierarchy'], 'fixed', 'fixed = the lines in Supporting text, each "Label | target" (https://…, case:<ID>, action:<ID>; the last is where you are); hierarchy = the open case\'s parent cases, each opening its case, then the case itself (Pega, Run in Pega, the exported app on a Pega backend)')],
  slider: scaleOptions(),
  range: [num('high', 'Upper value', 75, -1000, 10000), ...scaleOptions(), prop('upperProperty', 'Upper value property', '', 'A second number property for the upper end (the lower end uses the Pega property above). Without one the upper end saves nothing.')],
  // Stars run 1 to the number of stars in whole steps (the template's Minimum 1, Maximum = stars, Step 1).
  rating: [num('max', 'Number of stars', 5, 3, 10)],
  // Tags: the choices are suggestions; with a data page its records are (the published template's field loads them).
  tags: [bool('removable', 'Removable chips', true), ...choiceSource()],
  select: choiceSource(), radio: choiceSource(), togglegroup: choiceSource(),
  relatedcases: [bool('add', 'Relate a case box', true), bool('status', 'Status badges', true), bool('remove', 'Remove a relation', true, 'Exported app only: people can remove a relation (the case itself stays); it asks before removing. Off: no remove button.')],
  skeleton: [num('lines', 'Text lines', 3, 1, 8), bool('avatar', 'Avatar placeholder', true)],
  empty: [bool('action', 'Call-to-action button', true), { key: 'emptyWhen', label: 'Shown when this list is empty', type: 'text', default: '', maxLength: 122, pattern: '^(\\.?[A-Za-z_][\\w.]{0,120}|D_[A-Za-z0-9_]{1,100})?$', placeholder: '.Orders or D_OrderList', list: 'pega-properties',
    help: 'Optional: a page list property of the case (.Orders), or the data page of a list or table in this design (D_…). Then the empty state shows only while that list has no rows, in Pega, Run in Pega and the exported app; the canvas always shows it.' }],
  casesummary: [bool('status', 'Status badge', true), bool('priority', 'Urgency', true), choice('columns', 'Field columns', ['2', '3', '4'], '3')],
  stages: [bool('labels', 'Stage numbers', true)],
  todo: [bool('due', 'Due dates', true), bool('go', 'Go buttons', true)],
  pulse: [bool('composer', 'Message composer', true), bool('likes', 'Like & reply actions', true)],
  attachments: [bool('add', 'Add button', true), choice('view', 'Layout', ['list', 'grid'])],
  input: [choice('type', 'Type', ['text', 'number', 'currency', 'percentage', 'email', 'phone', 'url', 'scan'], 'text', 'scan = barcode / QR scan with the camera (Pega\'s Scanner, Infinity 26.1.1 and newer).'),
    bool('sensitive', 'Hide what is typed', false, 'Dots on the screen, with a Show button, for text, email and phone. It does not protect the value: in Pega, an access control policy decides who may see it. The published form draws this field itself, because Pega\'s own text field has no such setting.')],
  textarea: [bool('voice', 'Voice input', false, 'A microphone button turns speech into text (Pega\'s SpeechToTextButton, Infinity 25.1.2 and newer; browsers with speech recognition, such as Chrome and Edge).'),
    bool('rewrite', 'Rewrite with AI', false, 'In Pega and the runner: a button under the field asks your own Pega\'s AI for a better wording, and the person decides. It shows only where Pega\'s GenAI is switched on (Infinity 26.1 and newer). The exported app has no such button.')],
  date: [choice('type', 'Type', ['date', 'datetime', 'time'], 'date')],
  conversation: [bool('summary', 'Summary of answers at the end', true), bool('avatar', 'Assistant avatar', true)],
  link: [bool('external', 'Opens in a new tab', true)],
  confirmation: [bool('next', 'What happens next', true)],
  errorstate: [bool('retry', 'Try again button', true)],
  stakeholders: [bool('contact', 'Contact details', true), bool('add', 'Add stakeholder button', true)],
  casehierarchy: [bool('status', 'Status badges', true)],
  articles: [bool('search', 'Search box', true), bool('summary', 'Summaries', true)],
  guidance: [bool('confidence', 'Confidence', true), bool('actions', 'Accept and dismiss', true)],
  sentiment: [choice('look', 'Look', ['bar', 'face'], 'bar')],
  counter: [choice('tone', 'Colour', ['primary', 'destructive', 'muted'], 'destructive')],
  menubutton: [bool('open', 'Show the menu open', true), choice('variant', 'Button', ['secondary', 'primary', 'ghost'], 'secondary')],
  dialog: [choice('variant', 'Kind', ['modal', 'confirm'], 'modal'), bool('danger', 'Destructive action', false)],
  toast: [choice('tone', 'Tone', ['success', 'info', 'warning', 'error'], 'success'), bool('action', 'Undo action', true),
    choice('show', 'Shown', ['always', 'action', 'failure'], 'always', 'always = from the start; action = after a button, link, menu item or "When clicked" on this page runs (its reason in the error tone when it could not); failure = only when one could not run. Pega, Run in Pega and the exported app; the canvas always shows it.')],
  popover: [choice('variant', 'Kind', ['information', 'glimpse', 'form'], 'information')],
  fieldgroups: [num('columns', 'Columns', 2, 1, 4)],
  aicoach: [bool('prompt', 'Prompt box', true)],
  kbd: [],
  casepreview: [bool('actions', 'Actions', true), bool('panel', 'Opens in Pega\'s preview panel', false, 'Published to Pega: a "Preview" link opens the facts in Pega\'s own preview panel at the side (Infinity 26.1.0 and newer). In the studio the panel shows open.')],
  inlineedit: [bool('editing', 'Show the edit form', false, 'Shows the form that opens when someone presses the pencil (the studio only).')],
  classification: [choice('tone', 'Colour', ['red', 'amber', 'green', 'blue', 'grey'], 'red', 'The colour of the marking bars, as your organisation\'s classification scheme says.')],
  relatedcontent: [bool('collapsed', 'Related items collapsed', false), { key: 'related', label: 'Related heading', type: 'text', default: 'Related', maxLength: 40, pattern: '^[^<>"]{1,40}$', placeholder: 'Related', help: 'The heading of the side panel.' }],
  selecteditems: [bool('clear', 'Clear all', true), prop('keyProperty', 'Record key property', 'pyGUID', "With a Pega property (a list of references): the key each record has in the list and in the data page's rows, e.g. pyGUID — the same as Pega's list field's selection key")],
  richtext: [choice('toolbar', 'Toolbar', ['basic', 'full'], 'basic', 'basic = bold, italic, lists; full adds underline, headings and links'), num('rows', 'Height (lines)', 6, 3, 20)],
  userref: [choice('display', 'Display as', ['search', 'dropdown'], 'search', "Pega's User reference: a search box or a drop-down list"),
    dataPage('Operators data page', 'Optional: a data page listing operators; exported apps on a Pega backend load it live. Empty = the people in Supporting text.'),
    prop('labelProperty', 'Name property', 'pyUserName'), prop('keyProperty', 'Operator ID property', 'pyUserIdentifier')],
  location: [bool('map', 'Show on map link', true), bool('current', 'Use my location button', true)],
  // A list of references: the key each chosen record is saved under. Pega's own list field keeps it as its
  // selectionKey (live 2026-11-27: .pyGUID on Recipe photos); set it to what that field uses.
  // Label property: Pega's displayField for the list field (App Studio wrote displayField ".CuisineType" for a checkbox
  // group, live 26.1.1 2026-11-30). Empty = keep the one Pega's field already has.
  multiselect: [prop('keyProperty', 'Record key property', 'pyGUID', "Each chosen record is saved under this property in the list, e.g. .PairedRecipes(1).pyGUID — the same as Pega's list field's selection key"),
    prop('labelProperty', 'Label property', '', "Optional: the record field each choice shows in Pega (its Display field), e.g. RecipeName. Empty = what Pega's field already shows")],
  checkboxgroup: [prop('keyProperty', 'Record key property', 'pyGUID', "Each chosen record is saved under this property in the list, e.g. .PairedRecipes(1).pyGUID — the same as Pega's list field's selection key"),
    prop('labelProperty', 'Label property', '', "Optional: the record field each choice shows in Pega (its Display field), e.g. RecipeName. Empty = what Pega's field already shows")],
  reference: [choice('display', 'Display as', ['dropdown', 'combobox', 'table'], 'combobox', "Pega's Data reference: drop-down, combobox (search) or table"),
    dataPage('Data page', 'The list data page Pega uses for this reference (its referenceList), e.g. D_RecipeCollectionList. Exported apps on a Pega backend load it live. Empty = the records in Supporting text.'),
    prop('labelProperty', 'Label property', 'pyLabel', 'Shown for each record (Pega: displayField)'), prop('keyProperty', 'Key property', 'pyGUID', 'Saved under the Pega property, e.g. .RecipeCollection.pyGUID'),
    { key: 'columns', label: 'Table columns', type: 'text', default: '', maxLength: 400, pattern: PROPERTIES, placeholder: 'e.g. Cuisine, Servings', list: 'pega-properties', help: 'Display as table: up to 8 properties shown as columns' }],
  icon: [choice('name', 'Icon', ICON_NAMES, 'star'), num('size', 'Size (px)', 32, 12, 96), choice('tone', 'Colour', ICON_TONES, 'primary', 'A theme colour, so the icon follows light and dark themes')],
  timer: [num('warnAt', 'Amber after (minutes)', 5, 0, 600, '0 = off'), num('alertAt', 'Red after (minutes)', 10, 0, 600, '0 = off')],
  countdown: [num('warnHours', 'Due soon within (hours)', 4, 0, 720)],
  signature: [],
  // Items from a list data page: each record's label is one item; the order of labels is saved (widgets.ts rankSourceOf).
  ranking: [
    { key: 'dataPageName', label: 'Items from a data page', type: 'text', default: '', maxLength: 82, pattern: DATA_PAGE, placeholder: 'D_…', list: 'pega-data-pages', help: 'Optional: a list data page whose records are the items to rank (Pega, Run in Pega and the exported app on a Pega backend); the order of their labels is saved. Empty = the items in Supporting text.' },
    prop('labelProperty', 'Item label property', 'pyLabel', 'Shown for each record and saved in the order, e.g. pyLabel'),
  ],
  custom: [],
  details: [choice('columns', 'Columns', ['1', '2', '3'], '2'), bool('dividers', 'Row dividers', false), bool('edit', 'Edit button', true)],
  hero: [bool('cta', 'Call-to-action buttons', true), choice('align', 'Alignment', ['left', 'center']), bool('gradient', 'Gradient background', true), clickTarget('the banner (its call to action)')],
  metric: [clickTarget('the metric')],
  avatar: [clickTarget('the person', ' For example case:{.CustomerCaseID}.'), prop('photoProperty', 'Photo property', '', 'Optional: a property holding the person\'s photo as an https address; Pega and the exported app show it (else the initials). The canvas keeps the initials.')],
  card: [clickTarget('the whole card', ' Only for a card with no fields or buttons inside.'),
    bool('startsClosed', 'Starts closed', false, 'People see the heading and open the section when they need it. Closed, it says how many required fields are still empty, and it opens by itself when a field inside needs correcting. Needs a heading as its first part. A Pega group always starts open.'),
    ...pegaGroupOptions],
  column: [...pegaGroupOptions],
  row: [...pegaGroupOptions],
  tree: [bool('icons', 'Folder icons', true), bool('expanded', 'Expanded', true)],
  progress: [stageProgress],
  progressring: [num('size', 'Size (px)', 120, 64, 240), bool('label', 'Show percentage', true), stageProgress],
  quicklinks: [choice('columns', 'Columns', ['2', '3', '4'], '3'), bool('icons', 'Icons', true)],
  appnav: [choice('layout', 'Layout', ['side', 'top'], 'side'), choice('look', 'Look', ['panel', 'card'], 'panel'), bool('icons', 'Icons', true), bool('signout', 'Sign out', true)],
};

/** Styles a part can take (the inspector's "Style"; 2026-12-22): Classic is the part as it always was, the others
 *  redraw it in the studio, its previews and the exported app. Display parts only, drawn by this file everywhere: a part
 *  that is a field (rating, tags, toggle group) or that the export draws with a library's live component (progress) is
 *  not here, as a style there would show a picture instead of a working control. Pega draws Classic (studio-export strips the style), so a
 *  published template does not change, and Checks says so (guidelines part-style-app-only). */
export const PART_LOOKS: Partial<Record<string, readonly string[]>> = {
  stepper: ['Classic', 'Dots', 'Progress bar'],
  stat: ['Classic', 'Accent bar', 'Big number'],
  breadcrumb: ['Classic', 'Pills', 'Slashes'],
  list: ['Classic', 'Cards', 'Compact'],
  search: ['Classic', 'Pill', 'Underline'],
  progressring: ['Classic', 'Thick', 'Half'],
  // 2026-12-23: display parts drawn by each library in the export; a style draws them with this file's markup instead.
  // Not button, tabs, toast or card: there a style would be a picture of the control (no click, no tab switch).
  alert: ['Classic', 'Soft', 'Side bar'],
  badge: ['Classic', 'Dot', 'Outline'],
  avatar: ['Classic', 'Square', 'Ring'],
  timeline: ['Classic', 'Cards', 'Compact'],
};
// 2026-12-22: the default style is shown as "Pega's look" (stored as Classic, so saved designs keep it).
for (const [kind, looks] of Object.entries(PART_LOOKS)) optionSchema[kind] = [...(optionSchema[kind] ?? []), { ...choice('look', 'Style', looks!, 'Classic', 'How this part looks. Pega\'s look is what Pega draws; the others show in the studio and the exported app only (Pega keeps its own look).'), shown: { Classic: 'Pega\'s look' } } as OptionDef];
/** A part's style other than Classic ('' for Classic or a part without styles). */
export const lookOf = (item: Pick<StudioNode, 'kind' | 'options'>): string => { const look = item.options?.look; return typeof look === 'string' && look !== 'Classic' && (PART_LOOKS[item.kind] ?? []).includes(look) ? look : ''; };
/** The part as Pega gets it: Classic style. */
export const withoutLook = <T extends Pick<StudioNode, 'kind' | 'options'>>(item: T): T => lookOf(item) ? { ...item, options: { ...item.options, look: 'Classic' } } : item;

export function defaultOptions(kind: string): Record<string, OptionValue> {
  return Object.fromEntries((optionSchema[kind] ?? []).map(def => [def.key, def.default]));
}

/** Validates options for a kind and fills in defaults for missing keys. Throws on invalid input. */
export function checkOptions(kind: string, value: unknown): Record<string, OptionValue> {
  const schema = optionSchema[kind] ?? [];
  const source = value ?? {};
  if (typeof source !== 'object' || Array.isArray(source)) throw new Error('Invalid component options.');
  const result = defaultOptions(kind);
  for (const [key, option] of Object.entries(source as Record<string, unknown>)) {
    const def = schema.find(entry => entry.key === key);
    if (!def) throw new Error(`Unknown option "${key}".`);
    const valid = def.type === 'boolean' ? typeof option === 'boolean'
      : def.type === 'select' ? typeof option === 'string' && def.choices.includes(option)
      : def.type === 'text' ? typeof option === 'string' && option.length <= def.maxLength && (option === '' || new RegExp(def.pattern).test(option))
      : typeof option === 'number' && Number.isInteger(option) && option >= def.min && option <= def.max;
    if (!valid) throw new Error(`Invalid value for option "${def.label}".`);
    result[key] = option as OptionValue;
  }
  return result;
}

const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
/** A line's parts before and after its first separator (the rest stays together); both trimmed. */
export const pair = (entry: string, separator = '|'): [string, string] => { const [a = '', ...rest] = entry.split(separator); return [a.trim(), rest.join(separator).trim()]; };
/** The "|" parts of a line (tabs, menu items, quick links, fields), each trimmed. */
export const pipeParts = (entry: string) => entry.split('|').map(part => part.trim());
/** One fixed choice line: "label" or "label|value" — the label is shown, the value is stored (Pega's options format,
 *  src/pega-fields.ts fixedChoices). */
export function choiceParts(entry: string): { label: string; value: string } {
  const at = entry.indexOf('|');
  if (at < 0) { const label = entry.trim(); return { label, value: label }; }
  return { label: entry.slice(0, at).trim(), value: entry.slice(at + 1).trim() };
}
/** The labels of a fixed-choice list ("label" or "label|value" per line). */
export const choiceLabels = (detail: string) => lines(detail).map(entry => choiceParts(entry).label);
/** A "Label | Value" line of an interaction summary or a call pop: its label and value (a line without "|" is all label). */
export const summaryRow = (entry: string): [string, string] => { const [label = '', value = ''] = entry.split('|').map(part => part.trim()); return [label, value]; };
// Field lines and Pega's Edit details helpers live in edit-widget.ts (shared with the Editable widget); re-exported here.
export { editFieldFor, fieldLine, fromInput, toInput } from './edit-widget.ts';
export type { EditField } from './edit-widget.ts';

// Charts (also shipped on their own into published templates: src/chart.ts).
export { chartData } from './chart.ts';
export const tableData = (detail: string) => { const [head = [], ...rows] = lines(detail).map(row => row.split(',').map(cell => cell.trim())); return { head, rows }; };
export const safeUrl = (url: string) => /^https:\/\/[^\s"'<>]+$/i.test(url.trim()) ? url.trim() : '';
/** Image sources: https, or an uploaded image embedded in the design (png/jpeg/webp/gif, at most ~370 KB, so a design
 * with a few pictures still syncs online: 2 MB per design). */
export const MAX_IMAGE_DATA = 500_000;
/** Largest design (JSON) that syncs online (items.data, 2 MB); uploads keep a margin below it. */
export const MAX_DESIGN_JSON = 1_900_000;
/** A background picture's address: as imageUrl, with the characters CSS's url() trips over written the way the web does. */
export const backgroundUrl = (url: string) => imageUrl(url).replace(/[()\\]/g, char => ({ '(': '%28', ')': '%29', '\\': '%5C' })[char]!);
export const imageUrl = (url: string) => { const value = url.trim(); return value.length <= MAX_IMAGE_DATA && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(value) ? value : safeUrl(value); };
export function coordinates(detail: string) {
  const [lat, lon] = detail.split(',').map(part => Number(part.trim()));
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
export function osmEmbed(detail: string, zoom: number) {
  const point = coordinates(detail);
  if (!point) return '';
  const span = 360 / 2 ** zoom;
  const bbox = [point.lon - span, point.lat - span / 2, point.lon + span, point.lat + span / 2].map(value => value.toFixed(5)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${point.lat},${point.lon}`;
}
export const statusTone = (value: string) => /^(active|approved|resolved|complete|completed|done|paid|open)$/i.test(value) ? 'bg-success/15 text-success'
  : /^(pending|review|in review|waiting|on hold|draft)$/i.test(value) ? 'bg-warning/15 text-warning'
  : /^(closed|rejected|failed|overdue|cancelled|blocked)$/i.test(value) ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground';
/** A table's cell colours (options.cellTones): one line per column, "Header: value=tone, >100=urgent". Values match
 *  case-insensitively; a number comparison (>, <, >=, <=) matches cells that read as numbers. Unknown tones and
 *  malformed lines are skipped. Shared by the canvas (dataTable), the live table (data-source.ts dataSpec) and the
 *  Constellation preview (constellation-preview.ts). */
export type CellTone = 'success' | 'warn' | 'urgent' | 'pending' | 'info';
export interface CellToneRule { column: string; op: '=' | '>' | '<' | '>=' | '<='; value: string; tone: CellTone }
const CELL_TONES: readonly string[] = ['success', 'warn', 'urgent', 'pending', 'info'];
export function cellToneRules(text: unknown): CellToneRule[] {
  if (typeof text !== 'string') return [];
  return text.split(/[\n;]/).flatMap(line => {
    const colon = line.indexOf(':');
    const column = colon > 0 ? line.slice(0, colon).trim() : '';
    if (!column) return [];
    return line.slice(colon + 1).split(',').flatMap((pair): CellToneRule[] => {
      const at = pair.lastIndexOf('=');
      const tone = at > 0 ? pair.slice(at + 1).trim().toLowerCase() : '';
      let left = at > 0 ? pair.slice(0, at).trim() : '';
      if (!left || !CELL_TONES.includes(tone)) return [];
      // The tone follows the last "=", so ">=1000=urgent" leaves ">=1000" here.
      const compare = /^(>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/.exec(left);
      if (/^[<>]/.test(left) && !compare) return [];
      if (compare) return [{ column, op: compare[1] as CellToneRule['op'], value: compare[2], tone: tone as CellTone }];
      if (/[<>]/.test(left)) return [];
      left = left.replace(/^=/, '').trim();
      return left ? [{ column, op: '=', value: left, tone: tone as CellTone }] : [];
    });
  });
}
/** A number in a row's text. Pega sends 1206.5; a page that formats its values may send "1,206.50" or "1.206,50". NaN when it is not one. */
export function rowNumber(text: string): number {
  const body = text.replace(/[\s'\u2019]/g, '').replace(/\u2212/g, '-');
  if (/^[+-]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(body)) return Number(body);
  if (!/^-?[\d.,]*\d[.,]?$/.test(body)) return Number.NaN;
  const last = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
  if (last < 0) return Number(body);
  const mark = body[last], both = body.includes('.') && body.includes(',');
  // The same mark twice, or one comma before exactly three digits, groups; a single point is Pega's own decimal mark.
  const groups = body.split(mark).length > 2 || (!both && mark === ',' && /^-?[1-9]\d{0,2},\d{3}$/.test(body));
  // A date (12.05.2026) or an address is no number: its groups do not have three digits.
  if (!/^-?(\d*|\d{1,3}([.,])(?:\d{2,3}\2)*\d{3})$/.test(groups ? body : body.slice(0, last))) return Number.NaN;
  return Number(groups ? body.replace(/[.,]/g, '') : `${body.slice(0, last).replace(/[.,]/g, '')}.${body.slice(last + 1)}`);
}
/** The tone of one cell: the first rule of its column that matches, else none. */
export function cellToneOf(rules: readonly CellToneRule[], column: string, value: string): CellTone | undefined {
  const text = value.trim();
  const number = rowNumber(text);
  for (const rule of rules) {
    if (rule.column.toLowerCase() !== column.trim().toLowerCase()) continue;
    if (rule.op === '=') { if (rule.value.toLowerCase() === text.toLowerCase()) return rule.tone; continue; }
    if (!text || Number.isNaN(number)) continue;
    const limit = Number(rule.value);
    if (rule.op === '>' ? number > limit : rule.op === '<' ? number < limit : rule.op === '>=' ? number >= limit : number <= limit) return rule.tone;
  }
  return undefined;
}
/** The icon beside a coloured cell ("Icons with the colours"): the same shapes in every renderer (StudioData's
 *  TONE_ICON, the runner's ConstellationRich), so the colour is never the only sign. */
export const cellToneIcon: Record<CellTone, 'check' | 'alert' | 'clock' | 'x' | 'info'> = { success: 'check', warn: 'alert', pending: 'clock', urgent: 'x', info: 'info' };
const cellToneClass: Record<CellTone, string> = { success: 'bg-success/15 text-success', warn: 'bg-warning/15 text-warning', pending: 'bg-warning/15 text-warning', urgent: 'bg-destructive/15 text-destructive', info: 'bg-muted text-muted-foreground' };
export const densityClass: Record<string, string> = { compact: 'px-3 py-1.5', normal: 'px-3 py-2.5', comfortable: 'px-4 py-4' };

const icon = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  upload: '<path d="M12 15V3m0 0L7 8m5-5 5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  dots: '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
  sort: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  download: '<path d="M12 3v12m0 0-5-5m5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  reply: '<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  sparkle: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  thumbsup: '<path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0z"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1" fill="currentColor"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
};
/** Icons designers can pick for the Icon component (Properties → Options); a test keeps ICON_NAMES in step with it. */
export const iconNames = Object.keys(icon) as readonly string[];
/** A required field's mark: the star for the eye only (aria-hidden), and "(required)" for screen readers in Tailwind's
 *  sr-only class. Published static parts get that class's CSS like every other utility their markup uses (the bundler
 *  compiles the classes in static-markup.json, pega-runner/scripts/bundle-template.mjs), so no inline style is needed. */
export const REQUIRED_STAR = '<span aria-hidden="true" class="text-destructive"> *</span>';
export const REQUIRED_MARK = `${REQUIRED_STAR}<span class="sr-only"> (required)</span>`;
const svg = (name: keyof typeof icon, size = 16, extra = '') => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${icon[name]}</svg>`;
const STAR = 'M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01z';

function dataTable(item: StudioNode, e: (text: string) => string): string {
  const { head, rows } = tableData(item.detail);
  const o = item.options;
  const size = o.pageSize === 'all' ? rows.length : Number(o.pageSize);
  const visible = rows.slice(0, size);
  const cell = `${densityClass[String(o.density)]}${o.bordered ? ' border' : ''}`;
  const statusIndex = o.statusBadges ? head.findIndex(name => /status/i.test(name)) : -1;
  const tones = cellToneRules(o.cellTones);
  const badge = (text: string, tone: string, mark = '') => `<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tone}">${mark}${e(text)}</span>`;
  const cellOf = (row: string[], index: number) => {
    const text = row[index] ?? '';
    const ruled = text ? cellToneOf(tones, head[index] ?? '', text) : undefined;
    if (ruled) return badge(text, cellToneClass[ruled], o.cellIcons === true ? svg(cellToneIcon[ruled], 12) : '');
    return index === statusIndex ? badge(text, statusTone(text)) : e(text);
  };
  const sticky = o.stickyHeader === true;
  const toolbar = o.search || o.exportCsv ? `<div class="flex items-center justify-between gap-3">${o.search ? `<label class="flex h-9 w-full max-w-xs items-center gap-2 rounded-md border px-3 text-sm text-muted-foreground">${svg('search', 15)}<input class="border-0 w-full bg-transparent outline-none" placeholder="Search" aria-label="${item.text.trim() ? `Search ${e(item.text.trim().toLowerCase())}` : 'Search table'}" /></label>` : '<span></span>'}${o.exportCsv ? `<button type="button" class="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium">${svg('download', 15)}Export</button>` : ''}</div>` : '';
  const header = `<tr class="border-b bg-muted/40">${o.selectable ? `<th class="w-10 ${cell}"><span class="block size-4 rounded border"></span><span class="sr-only">Select</span></th>` : ''}${head.map(name => `<th class="${cell} text-left font-medium text-muted-foreground">${o.sortable ? `<span class="inline-flex items-center gap-1">${e(name)}${svg('sort', 13, ' class="opacity-50"')}</span>` : e(name)}</th>`).join('')}${o.actions ? `<th class="w-10 ${cell}"><span class="sr-only">Actions</span></th>` : ''}</tr>`;
  // Grouped like a Pega table grouped by a column: a header row per value (with its count), rows below it.
  const groupIndex = typeof o.groupBy === 'string' && o.groupBy.trim() ? head.findIndex(name => name.toLowerCase() === String(o.groupBy).trim().toLowerCase()) : -1;
  if (groupIndex >= 0) visible.sort((a, b) => String(a[groupIndex] ?? '').localeCompare(String(b[groupIndex] ?? '')));
  const span = head.length + (o.selectable ? 1 : 0);
  const groupRow = (row: string[], rowIndex: number) => groupIndex >= 0 && (rowIndex === 0 || visible[rowIndex - 1][groupIndex] !== row[groupIndex])
    ? `<tr class="border-b bg-muted"><td colspan="${span}" class="${cell} font-semibold">${e(row[groupIndex] || '—')} <span class="font-normal text-muted-foreground">(${visible.filter(other => other[groupIndex] === row[groupIndex]).length})</span></td></tr>` : '';
  const body = visible.map((row, rowIndex) => `${groupRow(row, rowIndex)}<tr class="border-b last:border-0${o.striped && rowIndex % 2 ? ' bg-muted/40' : ''}">${o.selectable ? `<td class="${cell}"><span class="block size-4 rounded border"></span></td>` : ''}${head.map((_, index) => `<td class="${cell}">${cellOf(row, index)}</td>`).join('')}${o.actions ? `<td class="${cell} text-muted-foreground">${svg('dots', 16)}</td>` : ''}</tr>`).join('');
  const pages = Math.max(1, Math.ceil(rows.length / Math.max(1, size)));
  const footer = `<div class="flex items-center justify-between text-sm text-muted-foreground"><span>Showing ${visible.length ? 1 : 0}–${visible.length} of ${rows.length}</span>${pages > 1 ? `<span class="flex items-center gap-1"><span class="inline-flex size-8 items-center justify-center rounded-md border opacity-50">${svg('left', 14)}</span><span class="inline-flex size-8 items-center justify-center rounded-md border bg-primary text-primary-foreground">1</span><span class="inline-flex size-8 items-center justify-center rounded-md border">2</span><span class="inline-flex size-8 items-center justify-center rounded-md border">${svg('chevron', 14)}</span></span>` : ''}</div>`;
  return `<div class="grid grid-cols-1 gap-3"><p class="text-sm font-medium">${e(item.text)}</p>${toolbar}<div class="overflow-x-auto rounded-md border${sticky ? ' max-h-[28rem] overflow-y-auto' : ''}" tabindex="0" role="region" aria-label="${e(item.text || 'Table')}"><table class="w-full whitespace-nowrap text-sm" aria-label="${e(item.text)}"><thead${sticky ? ' class="sticky top-0 z-10 bg-muted"' : ''}>${header}</thead><tbody>${body}</tbody></table></div>${footer}</div>`;
}

function sparkline(seed: number, down: boolean) {
  const values = Array.from({ length: 12 }, (_, index) => 10 + ((index * 37 + seed * 13) % 17) + (down ? -index : index) * 1.4);
  const min = Math.min(...values), max = Math.max(...values) || 1;
  const points = values.map((value, index) => `${(index * 100 / 11).toFixed(1)},${(28 - (value - min) / (max - min || 1) * 24).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 100 30" class="h-8 w-24" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" class="${down ? 'stroke-destructive' : 'stroke-success'}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}

function calendar(item: StudioNode, e: (text: string) => string): string {
  const parsed = new Date(`1 ${item.text}`);
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = base.getFullYear(), month = base.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const events = new Map(lines(item.detail).map(entry => { const [day, title] = pair(entry); return [Number(day), title] as const; }).filter(([day]) => day >= 1 && day <= days));
  const cells = [...Array.from({ length: offset }, () => '<span></span>'), ...Array.from({ length: days }, (_, index) => {
    const day = index + 1;
    const event = events.get(day);
    return `<span class="flex h-8 items-center justify-center rounded-md text-sm${event ? ' bg-primary text-primary-foreground font-medium' : ''}"${event ? ` title="${e(event)}"` : ''}>${day}</span>`;
  })].join('');
  const list = events.size ? `<ul class="m-0 list-none p-0 grid gap-1 border-t pt-3 text-sm">${[...events].sort(([a], [b]) => a - b).map(([day, title]) => `<li class="flex gap-3"><span class="w-6 font-medium text-primary">${day}</span><span>${e(title)}</span></li>`).join('')}</ul>` : '';
  const title = base.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return `<div class="grid gap-3 rounded-lg border p-4"><div class="flex items-center justify-between"><p class="font-medium">${e(title)}</p><span class="flex gap-1 text-muted-foreground">${svg('left', 16)}${svg('chevron', 16)}</span></div><div class="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day => `<span>${day}</span>`).join('')}</div><div class="grid grid-cols-7 gap-1">${cells}</div>${list}</div>`;
}

/**
 * Static, theme-aware markup (Tailwind + shadcn tokens) for rich components.
 * Used by the HTML blueprint, the React SDK export (jsx=true) and the canvas for non-interactive kinds.
 */
/**
 * Generic fit rule for every rich component (canvas and all exports): nothing inside may be wider than the
 * component. Flex/grid children may shrink (min-width 0, except icons and deliberate shrink-0 items) and long
 * words break instead of overflowing. Tailwind classes, so it travels with the generated markup.
 */
export const FIT_CLASSES = 'min-w-0 max-w-full wrap-break-word [&_:not(svg,svg_*,button,.shrink-0)]:min-w-0 [&_:is(img,video,iframe,canvas)]:max-w-full';
/** Grid columns inside a component: up to `columns` equal columns, each at least `min` px, never wider than the component. */
export const fitColumns = (columns: number, min: number, gapRem: number) => columns <= 1 ? 'minmax(0,1fr)'
  : `repeat(auto-fill,minmax(min(100%,max(${min}px,calc((100% - ${(columns - 1) * gapRem}rem) / ${columns} - 0.5px))),1fr))`;
/**
 * A component with its own background or gradient draws it on its box: the rich content's own card surface becomes
 * transparent so it shows. A custom text colour reaches the secondary text too (as 80% opacity) instead of the theme greys.
 */
export function richMarkup(item: StudioNode, jsx = false): string {
  const e = (text: string) => {
    const html = text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
    return jsx ? html.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;') : html;
  };
  const html = `<div class="${FIT_CLASSES}">${onSurface({ background: item.background, gradient: item.gradient, color: item.color }, richHtml(item, e))}</div>`;
  if (!jsx) return html;
  return html
    .replace(/ class="/g, ' className="').replace(/ tabindex="(-?\d+)"/g, ' tabIndex={$1}')
    .replace(/ (stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|dominant-baseline|text-anchor|font-size|font-weight)="/g, (_, name: string) => ` ${name.replace(/-(\w)/g, (__, char: string) => char.toUpperCase())}="`)
    .replace(/ style="([^"]*)"/g, (_, css: string) => ` style={${JSON.stringify(Object.fromEntries(css.split(';').filter(Boolean).map(rule => { const [key, ...value] = rule.split(':'); return [key.trim().replace(/-(\w)/g, (__, char: string) => char.toUpperCase()), value.join(':').trim()]; })))}}`)
    .replace(/ (aria-value(?:min|max|now))="(-?[\d.]+)"/g, ' $1={$2}')
    .replace(/ allowfullscreen/g, ' allowFullScreen')
    .replace(/<input([^>]*?)\s*\/?>/g, '<input$1 />')
    .replace(/<img([^>]*?)\s*\/?>/g, '<img$1 />');
}

/** A part in a style other than Classic ('' = draw Classic). Same data, same accessible names as Classic. */
function lookHtml(item: StudioNode, look: string, e: (text: string) => string): string {
  const o = item.options;
  const label = `<p class="text-sm font-medium">${e(item.text)}</p>`;
  const percent = (value: unknown) => Math.min(100, Math.max(0, Number(value) || 0));
  switch (`${item.kind}:${look}`) {
    case 'stepper:Dots': case 'stepper:Progress bar': {
      const steps = lines(item.detail);
      const current = Math.min(Math.max(item.value, 1), steps.length || 1);
      const name = steps[current - 1] ?? '';
      if (look === 'Dots') return `<div class="grid gap-2"><ol class="m-0 list-none p-0 flex items-center gap-2" aria-label="${e(item.text)}">${steps.map((step, index) => { const done = index + 1 < current, active = index + 1 === current; return `<li class="flex items-center"${active ? ' aria-current="step"' : ''}><span class="block rounded-full ${active ? 'h-2.5 w-8 bg-primary' : done ? 'size-2.5 bg-primary/60' : 'size-2.5 bg-border'}" title="${e(step)}"></span><span class="sr-only">${e(step)}${done ? ' (done)' : ''}</span></li>`; }).join('')}</ol><p class="text-sm"><span class="font-medium">${e(name)}</span><span class="text-muted-foreground"> · Step ${current} of ${steps.length}</span></p></div>`;
      const filled = steps.length ? Math.round((current - 1) / Math.max(1, steps.length - 1) * 100) : 0;
      return `<div class="grid gap-2"><div class="flex items-baseline justify-between gap-3 text-sm"><span class="font-medium">${e(name)}</span><span class="text-muted-foreground">Step ${current} of ${steps.length}</span></div><div class="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="${e(item.text)}" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="${current}" aria-valuetext="Step ${current} of ${steps.length}: ${e(name)}"><div class="h-full rounded-full bg-gradient-to-r from-primary/70 to-primary" style="width:${Math.max(6, filled)}%"></div></div><ol class="m-0 list-none p-0 flex justify-between gap-2 text-xs text-muted-foreground">${steps.map((step, index) => `<li class="${index + 1 === current ? 'font-medium text-foreground' : ''}"${index + 1 === current ? ' aria-current="step"' : ''}>${e(step)}</li>`).join('')}</ol></div>`;
    }
    case 'stat:Accent bar': case 'stat:Big number': {
      const trend = String(o.trend);
      const tone = trend === 'up' ? 'text-success' : trend === 'down' ? 'text-destructive' : 'text-muted-foreground';
      const arrow = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '■';
      const sample = !item.source;
      const change = sample ? `<span class="text-xs font-medium ${tone}">${arrow} ${percent(item.value)}%</span>` : '';
      if (look === 'Accent bar') return `<div class="grid gap-1 rounded-lg border border-l-4 border-l-primary bg-primary/5 p-4"><p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">${e(item.detail)}</p><div class="flex items-baseline gap-3"><p class="min-w-0 truncate text-2xl font-semibold tracking-tight" title="${e(item.text)}">${e(item.text)}</p>${change}</div></div>`;
      return `<div class="grid justify-items-center gap-1 rounded-lg bg-card p-5 text-center shadow-sm ring-1 ring-border"><p class="min-w-0 max-w-full truncate text-4xl font-semibold tracking-tight text-primary" title="${e(item.text)}">${e(item.text)}</p><p class="text-sm text-muted-foreground">${e(item.detail)}</p>${change}</div>`;
    }
    case 'breadcrumb:Pills': case 'breadcrumb:Slashes': {
      const crumbs = lines(item.detail).map(crumb => crumb.split('|')[0].trim());
      if (look === 'Pills') return `<nav data-style="pills" aria-label="${e(item.text || 'Breadcrumb')}"><ol class="m-0 list-none p-0 flex flex-wrap items-center gap-1.5 text-sm">${crumbs.map((crumb, index) => index === crumbs.length - 1 ? `<li class="rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground" aria-current="page">${e(crumb)}</li>` : `<li class="rounded-full bg-muted px-3 py-1 text-muted-foreground">${e(crumb)}</li>`).join('')}</ol></nav>`;
      return `<nav data-style="slashes" aria-label="${e(item.text || 'Breadcrumb')}"><ol class="m-0 list-none p-0 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">${crumbs.map((crumb, index) => index === crumbs.length - 1 ? `<li class="font-semibold text-foreground" aria-current="page">${e(crumb)}</li>` : `<li>${e(crumb)}</li><li aria-hidden="true" class="text-border">/</li>`).join('')}</ol></nav>`;
    }
    case 'list:Cards': case 'list:Compact': {
      const rows = lines(item.detail).map(entry => pair(entry));
      if (look === 'Cards') return `<div class="grid gap-2">${label}<ul class="m-0 list-none p-0 grid gap-2">${rows.map(([title, sub]) => `<li class="flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-sm ring-1 ring-border">${o.avatars ? `<span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">${e(title.split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase())}</span>` : ''}<span class="grid flex-1 gap-0.5"><span class="text-sm font-medium">${e(title)}</span>${sub ? `<span class="text-xs text-muted-foreground">${e(sub)}</span>` : ''}</span>${o.chevrons ? `<span class="text-muted-foreground">${svg('chevron', 16)}</span>` : ''}</li>`).join('')}</ul></div>`;
      return `<div class="grid gap-1">${label}<ul class="m-0 list-none p-0">${rows.map(([title, sub]) => `<li class="flex items-baseline justify-between gap-3 border-b border-dashed py-1.5 text-sm last:border-0"><span>${e(title)}</span>${sub ? `<span class="text-xs text-muted-foreground">${e(sub)}</span>` : ''}</li>`).join('')}</ul></div>`;
    }
    case 'search:Pill': case 'search:Underline':
      return look === 'Pill'
        ? `<label class="flex h-10 w-full items-center gap-2 rounded-full bg-muted px-4 text-sm text-muted-foreground">${svg('search', 16)}<input class="border-0 w-full bg-transparent text-foreground outline-none" placeholder="${e(item.detail)}" aria-label="${e(item.text)}" /></label>`
        : `<label class="flex h-10 w-full items-center gap-2 border-b-2 border-border px-1 text-sm text-muted-foreground focus-within:border-primary">${svg('search', 16)}<input class="border-0 w-full bg-transparent text-foreground outline-none" placeholder="${e(item.detail)}" aria-label="${e(item.text)}" /></label>`;
    case 'progressring:Thick': case 'progressring:Half': {
      const value = percent(item.value);
      const size = Math.min(240, Math.max(64, Number(o.size) || 120));
      const text = o.label === false ? '' : `${value}%`;
      if (look === 'Thick') { const r = 40, c = 2 * Math.PI * r; return `<div class="grid justify-items-center gap-2"><svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${e(item.text)}: ${value}%"><circle cx="50" cy="50" r="${r}" fill="none" class="stroke-muted" stroke-width="16"/><circle cx="50" cy="50" r="${r}" fill="none" class="stroke-primary" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(c * value / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/>${text ? `<text x="50" y="55" text-anchor="middle" class="fill-foreground" font-size="18" font-weight="700">${text}</text>` : ''}</svg>${item.text ? `<p class="text-sm text-muted-foreground">${e(item.text)}</p>` : ''}</div>`; }
      const r = 40, half = Math.PI * r;
      return `<div class="grid justify-items-center gap-1"><svg width="${size}" height="${Math.round(size * 0.6)}" viewBox="0 0 100 60" role="img" aria-label="${e(item.text)}: ${value}%"><path d="M10 50 A40 40 0 0 1 90 50" fill="none" class="stroke-muted" stroke-width="10" stroke-linecap="round"/><path d="M10 50 A40 40 0 0 1 90 50" fill="none" class="stroke-primary" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(half * value / 100).toFixed(2)} ${half.toFixed(2)}"/>${text ? `<text x="50" y="48" text-anchor="middle" class="fill-foreground" font-size="16" font-weight="700">${text}</text>` : ''}</svg>${item.text ? `<p class="text-sm text-muted-foreground">${e(item.text)}</p>` : ''}</div>`;
    }
    case 'alert:Soft': case 'alert:Side bar': {
      // Same role and words as Classic; the tone picks one of four full class sets (Tailwind reads them as written).
      // Soft: both lines in the page's text colour (muted text on the 10% tint fell under 4.5:1, review 2026-12-23).
      const tone = TONE_LOOK[item.tone] ?? TONE_LOOK.neutral;
      const mark = item.tone === 'neutral' || item.tone === 'purple' ? svg('info', 18) : svg('alert', 18);
      return look === 'Soft'
        ? `<div role="alert" class="flex items-start gap-3 rounded-xl px-4 py-3 text-foreground ${tone.soft}"><span class="mt-0.5 shrink-0 ${tone.icon}" aria-hidden="true">${mark}</span><div class="grid gap-0.5"><p class="text-sm font-semibold">${e(item.text)}</p>${item.detail ? `<p class="text-sm">${e(item.detail)}</p>` : ''}</div></div>`
        : `<div role="alert" class="grid gap-0.5 rounded-md border border-l-4 bg-card px-4 py-3 ${tone.bar}"><p class="text-sm font-semibold text-foreground">${e(item.text)}</p>${item.detail ? `<p class="text-sm text-muted-foreground">${e(item.detail)}</p>` : ''}</div>`;
    }
    case 'badge:Dot': case 'badge:Outline': {
      const tone = TONE_LOOK[item.tone] ?? TONE_LOOK.neutral;
      return look === 'Dot'
        ? `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground"><span class="size-2 rounded-full ${tone.dot}" aria-hidden="true"></span>${e(item.text)}</span>`
        : `<span class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium text-foreground ${tone.outline}">${e(item.text)}</span>`;
    }
    case 'avatar:Square': case 'avatar:Ring': {
      const letters = item.text.split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2).toUpperCase();
      const face = look === 'Square'
        ? `<span class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground" aria-hidden="true">${e(letters)}</span>`
        : `<span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground ring-2 ring-primary ring-offset-2 ring-offset-background" aria-hidden="true">${e(letters)}</span>`;
      return `<div class="flex items-center gap-3">${face}<div><p class="text-sm font-medium">${e(item.text)}</p>${item.detail ? `<p class="text-sm text-muted-foreground">${e(item.detail)}</p>` : ''}</div></div>`;
    }
    case 'timeline:Cards': case 'timeline:Compact': {
      const entries = lines(item.detail).map(entry => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return { title, time }; });
      return look === 'Cards'
        ? `<ol class="m-0 grid list-none gap-2 p-0" aria-label="${e(item.text)}">${entries.map(entry => `<li class="flex items-start justify-between gap-3 rounded-lg bg-card px-4 py-3 shadow-sm ring-1 ring-border"><p class="m-0 text-sm font-medium">${e(entry.title)}</p>${entry.time ? `<p class="m-0 shrink-0 text-xs text-muted-foreground">${e(entry.time)}</p>` : ''}</li>`).join('')}</ol>`
        : `<ol class="m-0 list-none p-0" aria-label="${e(item.text)}">${entries.map(entry => `<li class="flex items-baseline gap-3 border-b border-dashed py-1.5 text-sm last:border-0">${entry.time ? `<span class="w-24 shrink-0 text-xs text-muted-foreground">${e(entry.time)}</span>` : ''}<span>${e(entry.title)}</span></li>`).join('')}</ol>`;
    }
    default: return '';
  }
}
/** A tone's classes for the styled alert and badge, written out whole so Tailwind generates them. The words are always
 *  the theme's text colours (a tone's own colour on its 10% tint measured under 4.5:1, review 2026-12-23); the
 *  tone shows in the icon, tint, bar, dot and border. */
const TONE_LOOK: Record<string, { soft: string; icon: string; bar: string; dot: string; outline: string }> = {
  red: { soft: 'bg-destructive/10', icon: 'text-destructive', bar: 'border-l-destructive', dot: 'bg-destructive', outline: 'border-destructive' },
  green: { soft: 'bg-success/10', icon: 'text-success', bar: 'border-l-success', dot: 'bg-success', outline: 'border-success' },
  amber: { soft: 'bg-warning/10', icon: 'text-warning', bar: 'border-l-warning', dot: 'bg-warning', outline: 'border-warning' },
  purple: { soft: 'bg-primary/10', icon: 'text-primary', bar: 'border-l-primary', dot: 'bg-primary', outline: 'border-primary' },
  neutral: { soft: 'bg-muted', icon: 'text-muted-foreground', bar: 'border-l-border', dot: 'bg-muted-foreground', outline: 'border-border' },
};

function richHtml(item: StudioNode, e: (text: string) => string): string {
  const o = item.options;
  const label = `<p class="text-sm font-medium">${e(item.text)}</p>`;
  const styled = lookOf(item) ? lookHtml(item, lookOf(item), e) : '';
  if (styled) return styled;
  switch (item.kind) {
    case 'datatable': return dataTable(item, e);
    case 'chart': return chart(item, e);
    case 'gauge': return gaugeMarkup({
      label: item.text, unit: item.detail, value: o.reading ?? 65, max: Number(o.max ?? 100),
      reverse: o.reverse === true, ticks: o.ticks !== false, showValue: o.showValue !== false,
    });
    case 'stat': {
      const trend = String(o.trend);
      const tone = trend === 'up' ? 'text-success bg-success/10' : trend === 'down' ? 'text-destructive bg-destructive/10' : 'text-muted-foreground bg-muted';
      const arrow = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '■';
      const change = Math.min(100, Math.max(0, item.value));
      // A bound KPI shows the real number only: the sample trend and sparkline would be made-up data next to it.
      const sample = !item.source;
      // T0-6: a value that does not fit is cut with "…" on one line (truncate, also for a long token
      // with no spaces) and the full value is on hover.
      return `<div class="grid gap-2 rounded-lg border bg-card p-4"><p class="text-sm text-muted-foreground">${e(item.detail)}</p><div class="flex items-end justify-between gap-3"><p class="min-w-0 truncate text-3xl font-semibold tracking-tight" title="${e(item.text)}">${e(item.text)}</p>${sample && o.sparkline ? sparkline(item.value, trend === 'down') : ''}</div>${sample ? `<p class="flex items-center gap-2 text-xs"><span class="rounded-full px-2 py-0.5 font-medium ${tone}">${arrow} ${change}%</span><span class="text-muted-foreground">vs last period</span></p>` : ''}</div>`;
    }
    case 'list': return `<div class="grid gap-2">${label}<ul class="m-0 list-none p-0 rounded-lg border">${lines(item.detail).map(entry => { const [title, sub] = pair(entry); return `<li class="flex items-center gap-3 px-4 py-3${o.dividers ? ' border-b last:border-0' : ''}">${o.avatars ? `<span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">${e(title.split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase())}</span>` : ''}<span class="grid flex-1 gap-0.5"><span class="text-sm font-medium">${e(title)}</span>${sub ? `<span class="text-xs text-muted-foreground">${e(sub)}</span>` : ''}</span>${o.chevrons ? `<span class="text-muted-foreground">${svg('chevron', 16)}</span>` : ''}</li>`; }).join('')}</ul></div>`;
    case 'kanban': return `<div class="grid gap-2">${label}<div class="grid gap-3 overflow-x-auto" style="grid-template-columns:repeat(${Math.max(1, lines(item.detail).length)},minmax(160px,1fr))">${lines(item.detail).map(entry => { const [title, cards] = pair(entry, ':'); const list = cards.split(',').map(card => card.trim()).filter(Boolean); return `<section class="grid content-start gap-2 rounded-lg bg-muted/60 p-2"><p class="flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">${e(title)}<span class="rounded-full bg-background px-1.5">${list.length}</span></p>${list.map(card => `<div class="rounded-md border bg-card p-3 text-sm shadow-sm">${e(card)}</div>`).join('')}</section>`; }).join('')}</div></div>`;
    case 'calendar': return calendar(item, e);
    case 'carousel': {
      const slides = lines(item.detail).map(entry => pair(entry));
      const [title, sub] = slides[0] ?? ['Add slides', 'One slide per line: Title | Caption'];
      return `<div class="grid gap-2">${label}<div class="relative overflow-hidden rounded-xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent"><div class="flex min-h-40 flex-col items-center justify-center gap-1 px-14 py-10 text-center"><p class="text-xl font-semibold">${e(title)}</p><p class="text-sm text-muted-foreground">${e(sub)}</p></div>${o.arrows ? `<span class="absolute left-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border bg-background shadow-sm">${svg('left', 16)}</span><span class="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border bg-background shadow-sm">${svg('chevron', 16)}</span>` : ''}${o.dots ? `<div class="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">${slides.map((_, index) => `<span class="h-1.5 rounded-full ${index ? 'w-1.5 bg-foreground/25' : 'w-4 bg-primary'}"></span>`).join('')}</div>` : ''}</div></div>`;
    }
    case 'image': {
      const url = imageUrl(item.detail);
      const shape = `${o.rounded ? 'rounded-lg ' : ''}w-full border bg-muted`;
      const aspect = { '16/9': 'aspect-video', '4/3': 'aspect-[4/3]', '1/1': 'aspect-square', '21/9': 'aspect-[21/9]' }[String(o.aspect)] ?? 'aspect-video';
      return url ? `<img src="${e(url)}" alt="${e(item.text)}" class="${shape} ${aspect} ${o.fit === 'contain' ? 'object-contain' : 'object-cover'}" loading="lazy" />`
        : `<div class="${shape} ${aspect} flex flex-col items-center justify-center gap-2 text-muted-foreground" role="img" aria-label="${e(item.text)}">${svg('image', 28)}<span class="text-xs">${e(item.text)}</span></div>`;
    }
    case 'map': {
      const point = coordinates(item.detail);
      const src = o.live ? osmEmbed(item.detail, Number(o.zoom)) : '';
      const caption = `<p class="flex items-center justify-between text-xs text-muted-foreground"><span>${e(item.text)}</span><span>${point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : 'Set "lat, lon"'}</span></p>`;
      if (src) return `<div class="grid gap-2"><iframe title="${e(item.text)}" src="${e(src)}" class="aspect-video w-full rounded-lg border" loading="lazy"></iframe>${caption}</div>`;
      return `<div class="grid gap-2"><div class="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted/50" role="img" aria-label="${e(item.text)}"><svg viewBox="0 0 400 225" class="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M0 150 C80 120 140 190 220 150 S340 90 400 120" fill="none" class="stroke-primary/20" stroke-width="14"/><path d="M60 0 L120 225 M0 60 L400 40 M260 0 L300 225 M0 190 L400 170" fill="none" class="stroke-background" stroke-width="8"/><rect x="140" y="70" width="70" height="45" rx="4" class="fill-muted-foreground/10"/><rect x="310" y="60" width="60" height="70" rx="4" class="fill-muted-foreground/10"/></svg><span class="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-full flex-col items-center text-primary"><svg viewBox="0 0 24 24" width="32" height="32" class="fill-primary stroke-background" stroke-width="1.5" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5" class="fill-background"/></svg></span></div>${caption}</div>`;
    }
    case 'video': {
      const url = safeUrl(item.detail);
      if (url && /\.(mp4|webm|ogg)(\?|$)/i.test(url)) return `<video src="${e(url)}" ${o.controls ? 'controls ' : ''}class="aspect-video w-full rounded-lg border bg-black" aria-label="${e(item.text)}"></video>`;
      return `<div class="relative flex aspect-video w-full items-center justify-center rounded-lg border bg-gradient-to-br from-foreground/80 to-foreground/60" role="img" aria-label="${e(item.text)}"><span class="flex size-14 items-center justify-center rounded-full bg-background/90 text-foreground shadow">${svg('play', 22)}</span><span class="absolute bottom-3 left-4 text-sm font-medium text-background">${e(item.text)}</span></div>`;
    }
    case 'breadcrumb': { const crumbs = lines(item.detail).map(crumb => crumb.split('|')[0].trim()); return `<nav aria-label="${e(item.text || 'Breadcrumb')}"><ol class="m-0 list-none p-0 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">${crumbs.map((crumb, index) => index === crumbs.length - 1 ? `<li class="font-medium text-foreground" aria-current="page">${e(crumb)}</li>` : `<li class="hover:text-foreground">${e(crumb)}</li><li aria-hidden="true">${svg('chevron', 14)}</li>`).join('')}</ol></nav>`; }
    case 'pagination': {
      const pages = Number(o.pages);
      const shown = pages <= 5 ? Array.from({ length: pages }, (_, index) => String(index + 1)) : ['1', '2', '3', '…', String(pages)];
      const box = 'inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm';
      return `<nav aria-label="${e(item.text)}" class="flex items-center gap-1"><span class="${box} gap-1 text-muted-foreground">${svg('left', 15)}Previous</span>${shown.map((page, index) => `<span class="${box}${index === 0 ? ' border bg-background font-medium shadow-sm' : ''}"${index === 0 ? ' aria-current="page"' : ''}>${page}</span>`).join('')}<span class="${box} gap-1">Next${svg('chevron', 15)}</span></nav>`;
    }
    case 'stepper': {
      const steps = lines(item.detail);
      const vertical = o.orientation === 'vertical';
      const current = Math.min(Math.max(item.value, 1), steps.length || 1);
      return `<ol class="m-0 list-none p-0 flex ${vertical ? 'flex-col gap-4' : 'items-center gap-2'}" aria-label="${e(item.text)}">${steps.map((step, index) => { const done = index + 1 < current, active = index + 1 === current; return `<li class="flex items-center gap-2 ${vertical ? '' : 'flex-1'}"${active ? ' aria-current="step"' : ''}><span class="flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold ${done ? 'border-primary bg-primary text-primary-foreground' : active ? 'border-primary text-primary' : 'text-muted-foreground'}">${done ? svg('check', 15) : index + 1}</span><span class="text-sm ${active ? 'font-medium' : 'text-muted-foreground'}">${e(step)}</span>${!vertical && index < steps.length - 1 ? `<span class="h-0.5 flex-1 rounded ${done ? 'bg-primary' : 'bg-border'}"></span>` : ''}</li>`; }).join('')}</ol>`;
    }
    case 'range': {
      // The sample on the part's scale (Minimum to Maximum): the thumbs sit where those values are on the track.
      const scale = scaleOf(item);
      const a = withinScale(item.value, scale), b = withinScale(Number(o.high), scale);
      const low = Math.min(a, b), high = Math.max(a, b);
      const at = (value: number) => Math.round((value - scale.min) / ((scale.max - scale.min) || 1) * 10000) / 100;
      return `<div class="grid gap-3"><div class="flex justify-between text-sm"><span class="font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</span><span class="text-muted-foreground">${low} – ${high}</span></div><div class="relative h-5"><span class="absolute top-2 h-1.5 w-full rounded-full bg-primary/20"></span><svg viewBox="0 0 100 20" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true"><rect x="${at(low)}" y="8" width="${at(high) - at(low)}" height="4" class="fill-primary"/></svg><span class="absolute top-0 size-5 -translate-x-1/2 rounded-full border-2 border-primary bg-background shadow" style="left:${at(low)}%"></span><span class="absolute top-0 size-5 -translate-x-1/2 rounded-full border-2 border-primary bg-background shadow" style="left:${at(high)}%"></span></div></div>`;
    }
    case 'rating': {
      const max = Number(o.max);
      const value = Math.min(max, Math.max(0, item.value));
      return `<div class="grid gap-2"><p class="text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="flex gap-1" role="img" aria-label="${value} of ${max} stars">${Array.from({ length: max }, (_, index) => `<svg viewBox="0 0 24 24" width="24" height="24" class="${index < value ? 'fill-warning stroke-warning' : 'fill-none stroke-muted-foreground/40'}" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="${STAR}"/></svg>`).join('')}</div></div>`;
    }
    case 'fileupload': return `<div class="grid gap-2"><p class="text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-muted/30 px-4 py-8 text-center"><span class="flex size-10 items-center justify-center rounded-full bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]">${svg('upload', 20)}</span><p class="text-sm"><span class="font-medium text-primary">Click to upload</span> or drag and drop</p><p class="text-xs text-muted-foreground">${e(item.detail)}</p></div></div>`;
    case 'tags': return `<div class="grid gap-2"><p class="text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">${choiceLabels(item.detail).map(tag => `<span class="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">${e(tag)}${o.removable ? svg('x', 12, ' class="opacity-60"') : ''}</span>`).join('')}<input class="border-0 min-w-20 flex-1 bg-transparent text-sm outline-none" placeholder="Add…" aria-label="Add ${e(item.text)}" /></div></div>`;
    case 'search': return `<label class="flex h-9 w-full items-center gap-2 rounded-md border bg-background px-3 text-sm text-muted-foreground shadow-sm">${svg('search', 16)}<input class="border-0 w-full bg-transparent text-foreground outline-none" placeholder="${e(item.detail)}" aria-label="${e(item.text)}" /><kbd class="rounded border bg-muted px-1.5 text-[10px] font-medium">/</kbd></label>`;
    case 'multiselect': {
      const choices = choiceLabels(item.detail);
      return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border bg-background px-2 py-1">${choices.slice(0, 2).map(choice => `<span class="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1.5 text-sm">${e(choice)}${svg('x', 12, ' class="text-muted-foreground"')}</span>`).join('')}<span class="text-sm text-muted-foreground">Search and choose</span></div></div>`;
    }
    case 'checkboxgroup': {
      const choices = choiceLabels(item.detail);
      return `<fieldset class="m-0 grid gap-2 border-0 p-0"><legend class="mb-1 text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</legend>${choices.map((choice, index) => `<label class="flex items-center gap-2 text-sm"><span class="flex size-4 items-center justify-center rounded border ${index === 0 ? 'border-primary bg-primary text-primary-foreground' : ''}">${index === 0 ? svg('check', 12) : ''}</span>${e(choice)}</label>`).join('')}</fieldset>`;
    }
    case 'richtext': {
      const full = o.toolbar === 'full';
      const tools = [['B', 'Bold', 'font-bold'], ['I', 'Italic', 'italic'], ...(full ? [['U', 'Underline', 'underline'], ['H', 'Heading', 'font-semibold']] : []), ['•', 'Bulleted list', ''], ['1.', 'Numbered list', ''], ...(full ? [['🔗', 'Link', '']] : [])];
      const paragraphs = lines(item.detail);
      return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="overflow-hidden rounded-md border bg-background"><div class="flex flex-wrap gap-0.5 border-b bg-muted/40 p-1" role="toolbar" aria-label="Formatting">${tools.map(([mark, label, cls]) => `<span class="inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-sm text-muted-foreground ${cls}" title="${label}">${mark}</span>`).join('')}</div><div class="grid gap-2 p-3 text-sm" style="min-height:${Number(o.rows ?? 6) * 1.5}rem">${paragraphs.length ? paragraphs.map(line => line.startsWith('- ') ? `<p class="m-0">• ${e(line.slice(2))}</p>` : `<p class="m-0">${e(line)}</p>`).join('') : '<p class="m-0 text-muted-foreground"> </p>'}</div></div></div>`;
    }
    case 'userref': {
      const people = lines(item.detail).map(line => { const [name, id] = line.split('|').map(part => part.trim()); return { name, id: id || name }; });
      const initials = (name: string) => name.split(/\s+/).map(part => part[0] ?? '').join('').slice(0, 2).toUpperCase();
      const field = o.display === 'dropdown'
        ? `<div class="flex h-10 items-center justify-between rounded-md border bg-background px-3 text-sm"><span class="text-muted-foreground">Select a person</span>${svg('chevron', 15)}</div>`
        : `<div class="flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm text-muted-foreground">${svg('search', 15)}<span>Search people</span></div>`;
      return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p>${field}<ul class="m-0 grid list-none gap-0.5 rounded-md border bg-card p-1 shadow-sm">${people.slice(0, 4).map(person => `<li class="flex items-center gap-2 rounded px-2 py-1.5 text-sm"><span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">${e(initials(person.name))}</span><span class="grid min-w-0"><span class="truncate">${e(person.name)}</span><span class="truncate text-xs text-muted-foreground">${e(person.id)}</span></span></li>`).join('')}</ul></div>`;
    }
    case 'location': {
      const address = item.detail.trim();
      return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_MARK : ''}</p><div class="flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm">${svg('pin', 15, ' class="text-muted-foreground"')}<span class="${address ? '' : 'text-muted-foreground'} truncate">${e(address || 'Address or place')}</span></div>${o.map !== false || o.current !== false ? `<div class="flex flex-wrap gap-3 text-sm">${o.current !== false ? `<span class="inline-flex items-center gap-1 text-primary">${svg('globe', 14)}Use my location</span>` : ''}${o.map !== false ? `<span class="inline-flex items-center gap-1 text-primary">${svg('external', 14)}Show on map</span>` : ''}</div>` : ''}</div>`;
    }
    case 'reference': {
      const records = lines(item.detail).map(line => line.split('|').map(part => part.trim()));
      const label = (row: string[]) => row[0] ?? '';
      const required = item.required ? REQUIRED_MARK : '';
      if (o.display === 'table') {
        const extra = String(o.columns ?? '').split(',').map(part => part.trim()).filter(Boolean);
        const headers = ['Name', ...(extra.length ? extra : records.some(row => row.length > 2) ? ['Detail'] : [])];
        return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${required}</p><div class="overflow-x-auto rounded-md border"><table class="w-full text-sm" aria-label="${e(item.text)}"><thead><tr class="border-b bg-muted/40"><th class="w-10 px-3 py-2"></th>${headers.map(name => `<th class="px-3 py-2 text-left font-medium text-muted-foreground">${e(name.replace(/^.*\./, ''))}</th>`).join('')}</tr></thead><tbody>${records.slice(0, 6).map((row, index) => `<tr class="border-b last:border-0"><td class="px-3 py-2"><span class="block size-4 rounded-full border ${index === 0 ? 'border-[5px] border-primary' : ''}"></span></td><td class="px-3 py-2">${e(label(row))}</td>${headers.slice(1).map((_, column) => `<td class="px-3 py-2 text-muted-foreground">${e(row[column + 2] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
      }
      const box = o.display === 'dropdown'
        ? `<div class="flex h-10 items-center justify-between rounded-md border bg-background px-3 text-sm"><span>${e(label(records[0] ?? []) || 'Select…')}</span>${svg('chevron', 15)}</div>`
        : `<div class="flex h-10 items-center justify-between gap-2 rounded-md border bg-background px-3 text-sm"><span class="flex items-center gap-2">${svg('search', 15, ' class="text-muted-foreground"')}${e(label(records[0] ?? []) || 'Search')}</span>${svg('chevron', 15)}</div>`;
      return `<div class="grid gap-2"><p class="m-0 text-sm font-medium">${e(item.text)}${required}</p>${box}</div>`;
    }
    case 'kbd': {
      const keys = item.text.split('+').map(part => part.trim()).filter(Boolean);
      return `<div class="flex flex-wrap items-center gap-2 text-sm"><span class="inline-flex items-center gap-1">${keys.map(key => `<kbd class="inline-flex h-6 min-w-6 items-center justify-center rounded border border-b-2 bg-muted px-1.5 font-mono text-xs">${e(key)}</kbd>`).join('<span class="text-muted-foreground">+</span>')}</span>${item.detail.trim() ? `<span class="text-muted-foreground">${e(item.detail.trim())}</span>` : ''}</div>`;
    }
    case 'casepreview': {
      const [title = 'Case', id = '', status = ''] = item.text.split('|').map(part => part.trim());
      const facts = lines(item.detail).map(line => line.split('|').map(part => part.trim()));
      return `<aside class="grid gap-3 rounded-lg border bg-card p-4 shadow-sm" aria-label="Preview of ${e(title)}"><div class="flex items-start justify-between gap-3"><div class="grid gap-0.5"><strong class="text-base">${e(title)}</strong><span class="text-xs text-muted-foreground">${e(id)}</span></div>${status ? `<span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">${e(status)}</span>` : ''}</div><dl class="m-0 grid gap-2">${facts.map(([label, value]) => `<div class="flex justify-between gap-4 text-sm"><dt class="text-muted-foreground">${e(label ?? '')}</dt><dd class="m-0 text-right font-medium">${e(value ?? '')}</dd></div>`).join('')}</dl>${o.actions !== false ? '<div class="flex gap-2"><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Open</span><span class="inline-flex h-8 items-center rounded-md border px-3 text-sm">Assign</span></div>' : ''}</aside>`;
    }
    case 'inlineedit': {
      // Pega's InlineEdit: read-only values with a pencil; the pencil opens a small form for the same fields.
      const fields = lines(item.detail).map(fieldLine);
      const pencil = `<span class="inline-flex size-8 items-center justify-center rounded-md border text-muted-foreground" aria-hidden="true">${svg('pencil', 14)}</span>`;
      const view = `<dl class="m-0 grid gap-2">${fields.map(field => `<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 text-sm"><dt class="text-muted-foreground">${e(field.label)}</dt><dd class="m-0 font-medium wrap-anywhere">${e(field.value || '—')}</dd></div>`).join('')}</dl>`;
      const form = `<div class="grid gap-3">${fields.map(field => `<label class="grid gap-1 text-sm"><span class="font-medium">${e(field.label)}</span><span class="flex h-9 items-center rounded-md border bg-background px-3">${e(field.value)}</span></label>`).join('')}<div class="flex justify-end gap-2"><span class="inline-flex h-8 items-center rounded-md border px-3 text-sm">Cancel</span><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Submit</span></div></div>`;
      return `<section class="grid gap-3 rounded-lg border bg-card p-4" aria-label="${e(item.text)}"><div class="flex items-center justify-between gap-3"><strong class="text-sm font-semibold">${e(item.text)}</strong>${o.editing ? '' : pencil}</div>${o.editing ? form : view}</section>`;
    }
    case 'classification': {
      // Pega's ClassificationMarking: a coloured bar with the marking above and below the content it marks.
      const tone = ({ red: ['#b42318', '#ffffff'], amber: ['#f5a623', '#171717'], green: ['#1a7f37', '#ffffff'], blue: ['#0761d1', '#ffffff'], grey: ['#52525b', '#ffffff'] } as Record<string, string[]>)[String(o.tone)] ?? ['#b42318', '#ffffff'];
      const bar = `<div class="px-3 py-0.5 text-center text-xs font-semibold uppercase tracking-wider" style="background:${tone[0]};color:${tone[1]}">${e(item.text)}</div>`;
      return `<section class="grid overflow-hidden rounded-md border" aria-label="Marked ${e(item.text)}">${bar}<div class="grid gap-2 p-4 text-sm">${lines(item.detail).map(line => `<p class="m-0">${e(line)}</p>`).join('')}</div>${bar}</section>`;
    }
    case 'relatedcontent': {
      // Pega's RelatedContentPanel: the main content with a collapsible side panel of related items.
      const related = lines(item.detail).map(line => line.split('|').map(part => part.trim()));
      const [title = '', ...body] = item.text.split('|').map(part => part.trim());
      const side = o.collapsed
        ? `<aside class="flex w-10 shrink-0 flex-col items-center gap-2 border-l bg-muted/40 py-3 text-muted-foreground" aria-label="${e(String(o.related || 'Related'))} (collapsed)">${svg('chevron', 14, ' class="rotate-90"')}</aside>`
        : `<aside class="grid w-[min(40%,16rem)] shrink-0 content-start gap-3 border-l bg-muted/40 p-4" aria-label="${e(String(o.related || 'Related'))}"><div class="flex items-center justify-between"><strong class="text-sm">${e(String(o.related || 'Related'))}</strong>${svg('chevron', 14, ' class="-rotate-90 text-muted-foreground"')}</div><ul class="m-0 grid list-none gap-2 p-0">${related.map(([name = '', note = '']) => `<li class="grid gap-0.5 rounded-md border bg-background px-3 py-2 text-sm"><span class="font-medium">${e(name)}</span>${note ? `<span class="text-xs text-muted-foreground">${e(note)}</span>` : ''}</li>`).join('')}</ul></aside>`;
      return `<section class="flex min-h-40 overflow-hidden rounded-lg border bg-card"><div class="grid min-w-0 flex-1 content-start gap-2 p-4"><strong class="text-base">${e(title)}</strong>${body.map(line => `<p class="m-0 text-sm text-muted-foreground">${e(line)}</p>`).join('')}</div>${side}</section>`;
    }
    case 'selecteditems': {
      const items = lines(item.detail);
      return `<div class="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm"><strong class="font-semibold">${items.length} ${e(item.text || 'selected')}</strong>${items.map(entry => `<span class="inline-flex items-center gap-1 rounded-full border bg-background py-0.5 pl-2.5 pr-1.5">${e(entry)}<span class="text-muted-foreground" aria-hidden="true">×</span></span>`).join('')}${o.clear !== false && items.length ? '<span class="ml-auto text-primary">Clear all</span>' : ''}</div>`;
    }
    // The group is named by aria-label (a static part keeps no id to point at), so "(required)" is in that name once
    // and the visible label carries only the aria-hidden star.
    case 'togglegroup': return `<div class="grid gap-2"><p class="text-sm font-medium">${e(item.text)}${item.required ? REQUIRED_STAR : ''}</p><div class="inline-flex w-fit rounded-md border p-0.5" role="group" aria-label="${e(item.text)}${item.required ? ' (required)' : ''}">${choiceLabels(item.detail).map((option, index) => `<span class="rounded px-3 py-1.5 text-sm ${index === 0 ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground'}"${index === 0 ? ' aria-pressed="true"' : ''}>${e(option)}</span>`).join('')}</div></div>`;
    case 'skeleton': return `<div class="flex animate-pulse gap-4" aria-label="${e(item.text)}" role="status">${o.avatar ? '<span class="size-12 shrink-0 rounded-full bg-muted"></span>' : ''}<div class="grid flex-1 gap-2.5 pt-1">${Array.from({ length: Number(o.lines) }, (_, index) => `<span class="h-3.5 rounded bg-muted ${['w-3/4', 'w-full', 'w-5/6', 'w-2/3'][index % 4]}"></span>`).join('')}</div></div>`;
    case 'empty': return `<div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center"><span class="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">${svg('inbox', 22)}</span><p class="font-medium">${e(item.text)}</p><p class="max-w-sm text-sm text-muted-foreground">${e(item.detail)}</p>${o.action ? '<span class="mt-2 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm">Get started</span>' : ''}</div>`;
    case 'casesummary': {
      const [title = 'Case', id = '', status = '', urgency = ''] = item.text.split('|').map(part => part.trim());
      const fields = lines(item.detail).map(entry => { const field = fieldLine(entry); return [field.label, field.value]; });
      return `<section class="grid gap-4 rounded-lg border bg-card p-5"><div class="flex flex-wrap items-start justify-between gap-3"><div class="grid gap-1"><p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">${e(id)}</p><h3 class="m-0 text-xl font-semibold">${e(title)}</h3></div><div class="flex flex-wrap items-center gap-2">${o.status && status ? `<span class="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(status)}">${e(status)}</span>` : ''}${o.priority && urgency ? `<span class="whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Urgency ${e(urgency)}</span>` : ''}</div></div><dl class="m-0 grid gap-x-6 gap-y-3" style="grid-template-columns:${fitColumns(Number(o.columns) || 3, 120, 1.5)}">${fields.map(([label, value]) => `<div class="grid gap-0.5"><dt class="text-xs text-muted-foreground">${e(label)}</dt><dd class="m-0 text-sm font-medium wrap-anywhere">${e(value || '—')}</dd></div>`).join('')}</dl></section>`;
    }
    case 'stages': {
      const stages = lines(item.detail), current = Math.min(Math.max(item.value, 1), Math.max(stages.length, 1));
      return `<nav class="@container" aria-label="${e(item.text)}"><ol class="m-0 flex list-none gap-1 p-0">${stages.map((stage, index) => { const done = index + 1 < current, active = index + 1 === current; return `<li class="flex min-w-0 ${active ? 'flex-1' : 'flex-none @2xl:flex-1'} items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium ${active ? 'bg-primary text-primary-foreground' : done ? 'bg-primary/15 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]' : 'bg-muted text-muted-foreground'}" style="clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%${index ? ',10px 50%' : ''})"${active ? ' aria-current="step"' : ''}>${done ? svg('check', 14) : o.labels || !active ? `<span class="text-xs opacity-70${o.labels ? '' : ' @2xl:hidden'}">${index + 1}</span>` : ''}<span class="truncate${active ? '' : ' hidden @2xl:inline'}"${active ? '' : ` title="${e(stage)}"`}>${e(stage)}</span></li>`; }).join('')}</ol></nav>`;
    }
    case 'todo': return `<section class="grid gap-2">${label}<ul class="m-0 list-none rounded-lg border p-0">${lines(item.detail).map(entry => { const [task = '', caseId = '', due = ''] = entry.split('|').map(part => part.trim()); return `<li class="flex items-center gap-3 border-b px-4 py-3 last:border-0"><span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]">${svg('check', 15)}</span><span class="grid flex-1 gap-0.5"><span class="text-sm font-medium">${e(task)}</span><span class="text-xs text-muted-foreground">${e(caseId)}${o.due && due ? ` · ${svg('clock', 11, ' class="inline -mt-0.5"')} ${e(due)}` : ''}</span></span>${o.go ? '<span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Go</span>' : ''}</li>`; }).join('')}</ul></section>`;
    case 'pulse': return `<section class="grid gap-3">${label}${o.composer ? `<div class="flex items-center gap-2 rounded-lg border px-3 py-2"><span class="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">ME</span><span class="flex-1 text-sm text-muted-foreground">Start a conversation… use @ to mention</span><span class="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Post</span></div>` : ''}<ul class="m-0 grid list-none gap-3 p-0">${lines(item.detail).map(entry => { const [author = '', message = '', time = ''] = entry.split('|').map(part => part.trim()); return `<li class="flex gap-3"><span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">${e(author.split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase())}</span><div class="grid flex-1 gap-1"><p class="m-0 text-sm"><span class="font-medium">${e(author)}</span> <span class="text-xs text-muted-foreground">${e(time)}</span></p><p class="m-0 text-sm">${e(message)}</p>${o.likes ? `<p class="m-0 flex gap-3 text-xs text-muted-foreground" title="Like and Reply work on the live case (Pega, Run in Pega, the exported app)"><span class="inline-flex items-center gap-1">${svg('heart', 12)}Like</span><span class="inline-flex items-center gap-1">${svg('reply', 12)}Reply</span></p>` : ''}</div></li>`; }).join('')}</ul></section>`;
    case 'attachments': {
      const files = lines(item.detail).map(entry => entry.split('|').map(part => part.trim()));
      const head = `<div class="flex items-center justify-between">${label}${o.add ? `<span class="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium">${svg('plus', 12)}Add</span>` : ''}</div>`;
      const tile = ([name = '', size = '', by = '']: string[]) => `<span class="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]">${svg('file', 17)}</span><span class="grid min-w-0 flex-1 gap-0.5"><span class="truncate text-sm font-medium">${e(name)}</span><span class="text-xs text-muted-foreground">${[size, by].filter(Boolean).map(e).join(' · ')}</span></span>`;
      return o.view === 'grid' ? `<section class="grid gap-2">${head}<div class="grid grid-cols-2 gap-2">${files.map(file => `<div class="flex items-center gap-2 rounded-lg border p-3">${tile(file)}</div>`).join('')}</div></section>`
        : `<section class="grid gap-2">${head}<ul class="m-0 list-none rounded-lg border p-0">${files.map(file => `<li class="flex items-center gap-3 border-b px-3 py-2.5 last:border-0">${tile(file)}<span class="text-muted-foreground" title="Downloads the file on the live case (Pega, Run in Pega, the exported app)">${svg('download', 15)}</span></li>`).join('')}</ul></section>`;
    }
    case 'details': return `<section class="grid gap-3">${item.text ? `<p class="m-0 text-sm font-semibold">${e(item.text)}</p>` : ''}<dl class="m-0 grid gap-x-8" style="grid-template-columns:${fitColumns(Number(o.columns) || 2, 140, 2)}">${lines(item.detail).map(entry => { const { label: name, value } = fieldLine(entry); return `<div class="grid gap-0.5 py-2${o.dividers ? ' border-b' : ''}"><dt class="text-xs text-muted-foreground">${e(name)}</dt><dd class="m-0 text-sm wrap-anywhere">${e(value || '—')}</dd></div>`; }).join('')}</dl></section>`;
    case 'hero': {
      const [primary = 'Get started', secondary = ''] = lines(item.detail).slice(1);
      const center = o.align === 'center';
      return `<section class="grid gap-4 rounded-xl px-8 py-12 ${o.gradient ? 'bg-gradient-to-br from-primary/15 via-background to-accent' : 'bg-muted/50'} ${center ? 'justify-items-center text-center' : ''}"><h2 class="m-0 max-w-2xl text-3xl font-semibold tracking-tight">${e(item.text)}</h2><p class="m-0 max-w-xl text-base text-muted-foreground">${e(lines(item.detail)[0] ?? '')}</p>${o.cta ? `<div class="flex flex-wrap gap-2"><span class="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm">${e(primary)}</span>${secondary ? `<span class="inline-flex h-10 items-center rounded-md border bg-background px-5 text-sm font-medium">${e(secondary)}</span>` : ''}</div>` : ''}</section>`;
    }
    case 'tree': {
      const nodes = lines(item.detail).map(entry => { const depth = (entry.match(/^>+/)?.[0].length ?? 0); return { depth, text: entry.replace(/^>+\s*/, '') }; });
      const visible = o.expanded ? nodes : nodes.filter(entry => entry.depth === 0);
      return `<div class="grid gap-1">${item.text ? label : ''}<ul class="m-0 list-none p-0" role="tree" aria-label="${e(item.text)}">${visible.map((entry, index) => { const parent = (nodes[nodes.indexOf(entry) + 1]?.depth ?? -1) > entry.depth; return `<li role="treeitem" class="flex items-center gap-1.5 rounded px-2 py-1 text-sm ${index === 0 ? 'bg-accent' : ''}" style="padding-left:${0.5 + entry.depth * 1.25}rem">${parent ? `<span class="text-muted-foreground${o.expanded ? ' rotate-90' : ''}">${svg('chevron', 13)}</span>` : '<span class="w-[13px]"></span>'}${o.icons ? `<span class="text-muted-foreground">${svg(parent ? 'folder' : 'file', 15)}</span>` : ''}${e(entry.text)}</li>`; }).join('')}</ul></div>`;
    }
    // A progress bar drawn as markup: the exported app's live stage progress (runtime/StudioCase.tsx) uses it.
    case 'progress': { const value = Math.min(100, Math.max(0, Number(item.value) || 0)); return `<div class="grid gap-2"><div class="flex justify-between text-sm"><span class="font-medium">${e(item.text)}</span><span class="text-muted-foreground">${value}%</span></div><div class="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="${e(item.text)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"><div class="h-full rounded-full bg-primary" style="width:${value}%"></div></div></div>`; }
    case 'progressring': {
      const size = Number(o.size) || 120, stroke = Math.max(6, size / 12), r = (size - stroke) / 2, c = 2 * Math.PI * r, value = Math.min(100, Math.max(0, item.value));
      return `<figure class="m-0 grid justify-items-center gap-2"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${e(item.text)}: ${value}%"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" class="stroke-muted" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" class="stroke-primary" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - value / 100)).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>${o.label ? `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" class="fill-foreground" font-size="${Math.round(size / 5)}" font-weight="700">${value}%</text>` : ''}</svg><figcaption class="text-sm text-muted-foreground">${e(item.text)}</figcaption></figure>`;
    }
    case 'link': {
      const url = safeUrl(item.detail);
      return `<a class="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4"${url ? ` href="${e(url)}"` : ''}${url ? ' rel="noopener noreferrer"' : ''}${o.external ? ' target="_blank"' : ''}>${svg('link', 14)}${e(item.text)}${o.external ? svg('external', 13) : ''}</a>`;
    }
    case 'confirmation': {
      const [message = '', ...next] = lines(item.detail);
      return `<section class="grid justify-items-center gap-3 rounded-lg border bg-card px-6 py-10 text-center"><span class="flex size-14 items-center justify-center rounded-full bg-success/15 text-success">${svg('check', 28)}</span><h3 class="m-0 text-xl font-semibold">${e(item.text)}</h3><p class="m-0 max-w-md text-sm text-muted-foreground">${e(message)}</p>${o.next && next.length ? `<div class="mt-2 grid w-full max-w-md gap-2 text-left"><p class="m-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What happens next</p><ol class="m-0 grid gap-1.5 ps-5 text-sm">${next.map(step => `<li>${e(step)}</li>`).join('')}</ol></div>` : ''}</section>`;
    }
    case 'errorstate': return `<div role="alert" class="flex flex-col items-center justify-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-10 text-center"><span class="flex size-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">${svg('alert', 22)}</span><p class="m-0 font-medium">${e(item.text)}</p><p class="m-0 max-w-sm text-sm text-muted-foreground">${e(item.detail)}</p>${o.retry ? '<span class="mt-2 inline-flex h-9 items-center rounded-md border bg-background px-4 text-sm font-medium">Try again</span>' : ''}</div>`;
    case 'stakeholders': return `<section class="grid gap-2"><div class="flex items-center justify-between">${label}${o.add ? `<span class="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium">${svg('plus', 12)}Add</span>` : ''}</div><ul class="m-0 grid list-none gap-2 p-0">${lines(item.detail).map(entry => { const [name = '', role = '', contact = ''] = entry.split('|').map(part => part.trim()); return `<li class="flex items-center gap-3 rounded-lg border px-3 py-2.5"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">${e(name.split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase())}</span><span class="grid min-w-0 flex-1 gap-0.5"><span class="truncate text-sm font-medium">${e(name)}</span><span class="text-xs text-muted-foreground">${e(role)}</span></span>${o.contact && contact ? `<span class="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">${svg('mail', 12)}${e(contact)}</span>` : ''}</li>`; }).join('')}</ul></section>`;
    case 'casehierarchy': return `<section class="grid gap-2">${label}<ul class="m-0 grid list-none gap-1 rounded-lg border p-2">${item.detail.split('\n').filter(line => line.trim()).map(entry => { const depth = Math.min(4, Math.floor((entry.length - entry.trimStart().length) / 2)); const [id = '', name = '', status = ''] = entry.trim().split('|').map(part => part.trim()); return `<li class="flex items-center gap-2 rounded-md px-2 py-1.5" style="padding-left:${0.5 + depth * 1.25}rem">${depth ? `<span class="text-muted-foreground">${svg('chevron', 12)}</span>` : svg('folder', 15, ' class="text-primary"')}<span class="text-xs text-muted-foreground">${e(id)}</span><span class="flex-1 truncate text-sm font-medium">${e(name)}</span>${o.status && status ? `<span class="rounded-full px-2 py-0.5 text-xs font-semibold ${statusTone(status)}">${e(status)}</span>` : ''}</li>`; }).join('')}</ul></section>`;
    case 'articles': return `<section class="grid gap-3">${label}${o.search ? `<div class="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">${svg('search', 14)}Search knowledge</div>` : ''}<ul class="m-0 grid list-none gap-2 p-0">${lines(item.detail).map(entry => { const [title = '', summary = '', updated = ''] = entry.split('|').map(part => part.trim()); return `<li class="grid gap-1 rounded-lg border px-4 py-3"><span class="flex items-center gap-2 text-sm font-semibold text-primary">${svg('book', 14)}${e(title)}</span>${o.summary && summary ? `<span class="text-sm text-muted-foreground">${e(summary)}</span>` : ''}${updated && !/^(https:\/\/|case:|action:)/i.test(updated) ? `<span class="text-xs text-muted-foreground">${e(updated)}</span>` : ''}</li>`; }).join('')}</ul></section>`;
    case 'guidance': return `<section class="grid gap-2"><p class="m-0 flex items-center gap-1.5 text-sm font-semibold">${svg('sparkle', 15, ' class="text-primary"')}${e(item.text)}</p><ul class="m-0 grid list-none gap-2 p-0">${lines(item.detail).map(entry => { const [action = '', why = '', confidence = ''] = entry.split('|').map(part => part.trim()); return `<li class="grid gap-2 rounded-lg border bg-card px-4 py-3"><div class="flex items-start justify-between gap-3"><span class="grid gap-0.5"><span class="text-sm font-semibold">${e(action)}</span><span class="text-xs text-muted-foreground">${e(why)}</span></span>${o.confidence && confidence ? `<span class="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">${e(confidence)}</span>` : ''}</div>${o.actions ? '<div class="flex gap-2"><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Accept</span><span class="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium">Dismiss</span></div>' : ''}</li>`; }).join('')}</ul></section>`;
    case 'icon': {
      // The text is the icon's meaning for screen readers; empty means decorative (hidden from assistive technology).
      const name = (String(o.name) in icon ? String(o.name) : 'star') as keyof typeof icon;
      const size = Math.max(12, Math.min(96, Number(o.size) || 32));
      const tone = { primary: 'text-primary', foreground: 'text-foreground', muted: 'text-muted-foreground', success: 'text-success', warning: 'text-warning', destructive: 'text-destructive' }[String(o.tone)] ?? 'text-primary';
      const label = item.text.trim();
      return `<span class="inline-flex ${tone}"${label ? ` role="img" aria-label="${e(label)}"` : ''}>${svg(name, size)}</span>`;
    }
    // Pega Constellation UX kit pieces (static: they show the look; Pega or the app supplies the behaviour).
    case 'counter': {
      const tone = { primary: 'bg-primary text-primary-foreground', destructive: 'bg-destructive text-white', muted: 'bg-muted text-muted-foreground' }[String(o.tone)] ?? 'bg-destructive text-white';
      const count = Math.max(0, Math.round(item.value));
      return `<span class="inline-flex items-center gap-2 text-sm font-medium">${e(item.text)}<span class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold leading-5 ${tone}" aria-label="${count} ${e(item.text)}">${count > 99 ? '99+' : count}</span></span>`;
    }
    case 'menubutton': {
      const variant = { primary: 'bg-primary text-primary-foreground', secondary: 'border bg-background', ghost: '' }[String(o.variant)] ?? 'border bg-background';
      return `<div class="relative inline-grid gap-1"><span class="inline-flex h-9 w-fit items-center gap-1.5 rounded-md px-3 text-sm font-medium ${variant}" role="button" aria-haspopup="menu" aria-expanded="${o.open ? 'true' : 'false'}">${e(item.text)}${svg('chevron', 14, ' style="transform:rotate(90deg)"')}</span>${o.open ? `<ul class="m-0 grid w-48 list-none gap-0.5 rounded-md border bg-card p-1 shadow-md" role="menu">${lines(item.detail).map(entry => `<li class="rounded px-2.5 py-1.5 text-sm hover:bg-muted" role="menuitem">${e(pair(entry)[0])}</li>`).join('')}</ul>` : ''}</div>`;
    }
    case 'dialog': {
      const [body = '', actions = 'Confirm|Cancel'] = lines(item.detail);
      const [primary = 'Confirm', secondary = 'Cancel'] = actions.split('|').map(part => part.trim());
      const confirm = o.variant === 'confirm';
      return `<section class="mx-auto grid w-full max-w-md gap-3 rounded-xl border bg-card p-5 shadow-lg" role="dialog" aria-label="${e(item.text)}"><div class="flex items-start justify-between gap-3"><h3 class="m-0 text-base font-semibold">${confirm ? svg('alert', 18, ` class="mr-1.5 inline ${o.danger ? 'text-destructive' : 'text-warning'}"`) : ''}${e(item.text)}</h3>${confirm ? '' : `<span class="text-muted-foreground" aria-hidden="true">${svg('x', 16)}</span>`}</div><p class="m-0 text-sm text-muted-foreground">${e(body)}</p><div class="flex justify-end gap-2"><span class="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium">${e(secondary)}</span><span class="inline-flex h-9 items-center rounded-md px-3 text-sm font-medium ${o.danger ? 'bg-destructive text-white' : 'bg-primary text-primary-foreground'}">${e(primary)}</span></div></section>`;
    }
    case 'toast': {
      const tone = { success: ['text-success', 'check'], info: ['text-primary', 'info'], warning: ['text-warning', 'alert'], error: ['text-destructive', 'alert'] }[String(o.tone)] ?? ['text-success', 'check'];
      return `<div class="flex w-full max-w-sm items-start gap-3 rounded-lg border bg-card p-3 shadow-lg" role="status"><span class="${tone[0]}">${svg(tone[1] as keyof typeof icon, 18)}</span><span class="grid min-w-0 flex-1 gap-0.5"><strong class="text-sm">${e(item.text)}</strong>${item.detail.trim() ? `<span class="text-xs text-muted-foreground">${e(lines(item.detail)[0] ?? '')}</span>` : ''}</span>${o.action ? '<span class="text-sm font-medium text-primary">Undo</span>' : ''}<span class="text-muted-foreground" aria-hidden="true">${svg('x', 14)}</span></div>`;
    }
    case 'popover': {
      const rows = lines(item.detail);
      if (o.variant === 'glimpse') return `<div class="grid w-72 gap-3 rounded-xl border bg-card p-4 shadow-lg"><div class="flex items-center gap-3"><span class="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-semibold">${e(item.text.split(/\s+/).map(word => word[0] ?? '').join('').slice(0, 2).toUpperCase())}</span><span class="grid"><strong class="text-sm">${e(item.text)}</strong><span class="text-xs text-muted-foreground">${e(rows[0] ?? '')}</span></span></div><dl class="m-0 grid gap-1.5 text-xs">${rows.slice(1).map(row => { const [label, value = ''] = row.split('|').map(part => part.trim()); return `<div class="flex justify-between gap-3"><dt class="text-muted-foreground">${e(label)}</dt><dd class="m-0 font-medium">${e(value)}</dd></div>`; }).join('')}</dl></div>`;
      if (o.variant === 'form') return `<div class="grid w-72 gap-3 rounded-xl border bg-card p-4 shadow-lg"><strong class="text-sm">${e(item.text)}</strong>${rows.map(row => `<label class="grid gap-1 text-xs font-medium">${e(row)}<span class="h-8 rounded-md border bg-background"></span></label>`).join('')}<div class="flex justify-end gap-2"><span class="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium">Cancel</span><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Save</span></div></div>`;
      return `<div class="relative grid w-72 gap-1.5 rounded-xl border bg-card p-4 shadow-lg" role="tooltip"><strong class="flex items-center gap-1.5 text-sm">${svg('info', 15, ' class="text-primary"')}${e(item.text)}</strong>${rows.map(row => `<p class="m-0 text-xs text-muted-foreground">${e(row)}</p>`).join('')}</div>`;
    }
    case 'lightbox': {
      const shots = lines(item.detail);
      if (o.from === 'attachments' && (o.opens === 'in the page' || o.files === 'pictures and PDFs')) {
        // The case's files as Pega and the app show them: a button per file, and the file itself when it opens in the page.
        const names = o.files === 'pictures and PDFs' ? ['Repair estimate.pdf', 'Front of the car.jpg'] : ['Front of the car.jpg', 'Number plate.jpg'];
        return `<section class="grid gap-2"><p class="m-0 text-sm font-semibold">${e(item.text)}</p><div class="flex flex-wrap gap-2">${names.map((name, index) => `<span class="inline-flex h-9 items-center rounded-md border px-3 text-sm ${index === 0 && o.opens === 'in the page' ? 'bg-muted font-semibold' : 'bg-background'}">${name}</span>`).join('')}</div>${o.opens === 'in the page' ? `<div class="grid h-80 place-items-center rounded-md border bg-muted/50 text-muted-foreground"><span class="grid justify-items-center gap-2 text-sm">${svg('image', 32)}The file shows here</span></div>` : ''}</section>`;
      }
      const url = (entry: string) => { const value = entry.split('|').pop()!.trim(); return imageUrl(value); };
      const first = shots[0] ? url(shots[0]) : '';
      return `<figure class="m-0 grid gap-2 rounded-xl bg-black/90 p-3 text-white"><div class="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-white/10">${first ? `<img src="${e(first)}" alt="${e(shots[0].split('|')[0].trim())}" class="h-full w-full object-contain" />` : `${svg('image', 40, ' class="opacity-60"')}`}</div><figcaption class="flex items-center justify-between text-xs"><span>${e(item.text)}</span><span class="opacity-70">1 / ${Math.max(shots.length, 1)}</span></figcaption><div class="flex gap-2 overflow-x-auto">${(shots.length ? shots : ['Photo']).map((entry, index) => `<span class="flex size-12 shrink-0 items-center justify-center rounded-md bg-white/10 ${index === 0 ? 'ring-2 ring-white' : 'opacity-70'}">${url(entry) ? `<img src="${e(url(entry))}" alt="" class="size-12 rounded-md object-cover" />` : svg('image', 16)}</span>`).join('')}</div></figure>`;
    }
    case 'fieldgroups': {
      const groups = lines(item.detail).map(entry => { const [title, fields = ''] = entry.split('|').map(part => part.trim()); return { title, fields: fields.split(';').map(field => field.trim()).filter(Boolean).map(field => { const [label, value = ''] = field.split(':').map(part => part.trim()); return { label, value }; }) }; });
      return `<section class="grid gap-3"><h3 class="m-0 text-sm font-semibold">${e(item.text)}</h3>${groups.map(group => `<div class="grid gap-2 rounded-lg border p-3"><p class="m-0 text-sm font-medium">${e(group.title)}</p><dl class="m-0 grid gap-x-6 gap-y-2" style="grid-template-columns:${fitColumns(Number(o.columns) || 2, 120, 1.5)}">${group.fields.map(field => `<div class="grid gap-0.5"><dt class="text-xs text-muted-foreground">${e(field.label)}</dt><dd class="m-0 text-sm">${e(field.value || '—')}</dd></div>`).join('')}</dl></div>`).join('')}<span class="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary">${svg('plus', 14)}Add item</span></section>`;
    }
    case 'filters': return `<div class="flex flex-wrap items-center gap-2" role="group" aria-label="${e(item.text)}"><span class="text-sm font-medium">${e(item.text)}</span>${lines(item.detail).map((entry, index) => `<span class="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm ${index === 0 ? 'border-primary bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]' : 'bg-background'}">${e(entry)}${svg('chevron', 12, ' style="transform:rotate(90deg)"')}</span>`).join('')}<span class="text-sm text-primary">Clear all</span></div>`;
    case 'interaction': {
      const rows = lines(item.detail).map(summaryRow);
      return `<section class="grid gap-3 rounded-xl border bg-card p-4"><div class="flex items-center gap-2">${svg('chat', 16, ' class="text-primary"')}<h3 class="m-0 text-sm font-semibold">${e(item.text)}</h3></div><dl class="m-0 grid gap-2">${rows.map(([label, value = '']) => `<div class="grid grid-cols-[8rem_1fr] gap-2 text-sm"><dt class="text-muted-foreground">${e(label)}</dt><dd class="m-0">${e(value)}</dd></div>`).join('')}</dl></section>`;
    }
    case 'callpop': {
      const [number = '', reason = '', verified = ''] = lines(item.detail);
      // A "Label | Value" line (e.g. "Content | {.RecipeContentConfirmed}") shows its label and value, as the interaction
      // summary splits the same format (QA matrix finding 10); any other line shows as written.
      const callLine = (entry: string, valueClass: string) => { if (!entry.includes('|')) return e(entry); const [label, value] = summaryRow(entry); return `<span class="text-muted-foreground">${e(label)}</span> <span class="${valueClass}">${e(value)}</span>`; };
      return `<section class="grid w-full max-w-sm gap-3 rounded-xl border bg-card p-4 shadow-lg" role="alertdialog" aria-label="Incoming call"><div class="flex items-center gap-3"><span class="flex size-10 items-center justify-center rounded-full bg-success/15 text-success">${svg('phone', 18)}</span><span class="grid"><span class="text-xs text-muted-foreground">Incoming call</span><strong class="text-sm">${e(item.text)}</strong><span class="text-xs text-muted-foreground">${callLine(number, 'font-medium text-foreground')}</span></span></div>${reason ? `<p class="m-0 text-sm">${callLine(reason, 'font-medium')}</p>` : ''}${verified ? `<p class="m-0 flex items-center gap-1 text-xs text-success">${svg('check', 12)}${callLine(verified, 'font-medium')}</p>` : ''}<div class="flex gap-2"><span class="inline-flex h-9 flex-1 items-center justify-center rounded-md bg-success px-3 text-sm font-medium text-white">Accept</span><span class="inline-flex h-9 flex-1 items-center justify-center rounded-md border px-3 text-sm font-medium">Decline</span></div></section>`;
    }
    case 'mailcompose': {
      const [to = '', ...body] = lines(item.detail);
      return `<section class="grid gap-0 overflow-hidden rounded-xl border bg-card"><div class="grid gap-0 border-b text-sm"><div class="flex gap-2 border-b px-3 py-2"><span class="w-14 text-muted-foreground">To</span><span>${e(to)}</span></div><div class="flex gap-2 px-3 py-2"><span class="w-14 text-muted-foreground">Subject</span><strong>${e(item.text)}</strong></div></div><div class="grid gap-2 px-3 py-3 text-sm">${body.map(paragraph => `<p class="m-0">${e(paragraph)}</p>`).join('')}</div><div class="flex items-center justify-between border-t px-3 py-2"><span class="flex gap-2 text-muted-foreground">${svg('file', 16)}${svg('link', 16)}</span><span class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">${svg('mail', 14)}Send</span></div></section>`;
    }
    case 'aicoach': {
      const tips = lines(item.detail);
      return `<section class="grid gap-3 rounded-xl border bg-card p-4"><div class="flex items-center gap-2">${svg('sparkle', 16, ' class="text-primary"')}<h3 class="m-0 text-sm font-semibold">${e(item.text)}</h3><span class="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">AI</span></div><ul class="m-0 grid list-none gap-2 p-0">${tips.map(tip => `<li class="flex items-start gap-2 rounded-lg bg-muted/60 p-2.5 text-sm">${svg('sparkle', 13, ' class="mt-0.5 shrink-0 text-primary"')}<span>${e(tip)}</span></li>`).join('')}</ul>${o.prompt ? `<div class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground"><span class="flex-1">Ask the coach…</span>${svg('arrow', 14, ' class="text-primary"')}</div>` : ''}<p class="m-0 text-xs text-muted-foreground">AI suggestions; check before you act.</p></section>`;
    }
    case 'sentiment': {
      const score = Math.max(0, Math.min(100, item.value));
      const mood = score >= 60 ? 'Positive' : score >= 40 ? 'Neutral' : 'Negative';
      const tone = score >= 60 ? 'text-success' : score >= 40 ? 'text-warning' : 'text-destructive';
      const fill = score >= 60 ? 'bg-success' : score >= 40 ? 'bg-warning' : 'bg-destructive';
      const face = `<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" class="${tone}"><circle cx="12" cy="12" r="10"/><path d="M9 9h.01M15 9h.01"/><path d="${score >= 60 ? 'M8 14s1.5 2 4 2 4-2 4-2' : score >= 40 ? 'M8 15h8' : 'M16 16s-1.5-2-4-2-4 2-4 2'}"/></svg>`;
      return `<section class="grid gap-2" aria-label="${e(item.text)}: ${mood}, ${score} of 100">${label}${o.look === 'face' ? `<div class="flex items-center gap-3">${face}<span class="grid"><span class="text-lg font-semibold ${tone}">${mood}</span><span class="text-xs text-muted-foreground">${e(item.detail)}</span></span></div>` : `<div class="flex items-center justify-between text-sm"><span class="font-semibold ${tone}">${mood}</span><span class="text-muted-foreground">${score}/100</span></div><div class="h-2 overflow-hidden rounded-full bg-muted"><div class="h-full rounded-full ${fill}" style="width:${score}%"></div></div><p class="m-0 text-xs text-muted-foreground">${e(item.detail)}</p>`}</section>`;
    }
    // Dynamic components: a still picture for the canvas and static exports; Preview and the targets run them live.
    case 'timer': {
      // T0-15: threshold 0 = off, matching StudioWidgets.tsx timerTone/note (lines 147-150, 189).
      const warnAt = Number(o.warnAt) || 0, alertAt = Number(o.alertAt) || 0;
      const thresholds = [warnAt > 0 ? `Amber after ${warnAt} min` : '', alertAt > 0 ? `red after ${alertAt} min` : ''].filter(Boolean).join(', ');
      return `<div class="grid gap-2 rounded-lg border bg-card p-4"><div class="flex items-center justify-between"><p class="m-0 text-sm font-semibold">${e(item.text)}</p><span class="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-success"><span class="size-2 rounded-full bg-current"></span>Running</span></div><p class="m-0 text-3xl font-semibold tabular-nums text-success">04:27</p><div class="flex gap-2"><span class="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium">Hold</span><span class="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium">Stop</span></div>${thresholds ? `<p class="m-0 text-xs text-muted-foreground">${thresholds}</p>` : ''}</div>`;
    }
    case 'countdown': return `<div class="grid gap-2 rounded-lg border bg-card p-4"><div class="flex items-center justify-between"><p class="m-0 text-sm font-semibold">${e(item.text)}</p><span class="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-warning"><span class="size-2 rounded-full bg-current"></span>Due soon</span></div><p class="m-0 text-3xl font-semibold tabular-nums text-warning">${svg('clock', 22, ' class="inline -mt-1 me-1"')}01:42:10</p><div class="h-1.5 overflow-hidden rounded-full bg-muted"><div class="h-full w-3/4 rounded-full bg-warning"></div></div><p class="m-0 text-xs text-muted-foreground">Goal: ${e(item.detail || '+2h')}</p></div>`;
    case 'signature': return `<div class="grid gap-2 rounded-lg border bg-card p-4"><p class="m-0 text-sm font-semibold">${e(item.text)}</p><div class="flex h-32 items-end rounded-md border border-dashed bg-background p-3"><svg viewBox="0 0 200 40" width="180" height="36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 30c10-20 20-25 25-10s10 15 20-5 15-10 20 5 20 0 30-12 15 15 25 8 25-6 40 2"/></svg></div><div class="flex gap-2"><span class="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium">Clear</span><span class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Attach signature</span></div></div>`;
    case 'ranking': return `<div class="grid gap-2 rounded-lg border bg-card p-4"><p class="m-0 text-sm font-semibold">${e(item.text)}</p><ol class="m-0 grid list-none gap-1.5 p-0">${lines(item.detail).map((option, index) => `<li class="flex items-center gap-2.5 rounded-md border bg-background px-3 py-2 text-sm"><span class="inline-flex size-5 items-center justify-center rounded-full bg-muted text-xs font-semibold">${index + 1}</span><span class="flex-1">${e(option)}</span><span class="text-muted-foreground">↑ ↓</span></li>`).join('')}</ol></div>`;
    case 'custom': return `<div class="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">${svg('sparkle', 15)}Your component (${e(item.text || 'not available in this design')})</div>`;
    case 'quicklinks': return `<section class="grid gap-3">${item.text ? `<p class="m-0 text-sm font-semibold">${e(item.text)}</p>` : ''}<div class="grid gap-3" style="grid-template-columns:${fitColumns(Number(o.columns) || 3, 180, 0.75)}">${lines(item.detail).map(entry => { const [title = '', sub = ''] = pipeParts(entry); return `<div class="flex items-start gap-3 rounded-lg border bg-card p-4 shadow-sm">${o.icons ? `<span class="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]">${svg('arrow', 16)}</span>` : ''}<span class="grid gap-0.5"><span class="text-sm font-semibold">${e(title)}</span><span class="text-xs text-muted-foreground">${e(sub)}</span></span></div>`; }).join('')}</div></section>`;
    case 'relatedcases': {
      // One related case per line: "Case ID | Name | Status". In an exported app each row opens that case.
      const rows = lines(item.detail).map(entry => entry.split('|').map(part => part.trim()));
      return `<section class="grid gap-3">${item.text ? `<p class="m-0 text-sm font-semibold">${e(item.text)}</p>` : ''}<ul class="m-0 grid list-none gap-2 p-0">${rows.map(([id = '', name = '', status = '']) => `<li class="flex items-center gap-3 rounded-lg border px-3 py-2"><span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[color-mix(in_oklab,var(--color-primary)_78%,black)]">${svg('folder', 15)}</span><span class="grid flex-1 gap-0.5"><span class="text-sm font-medium">${e(name || id)}</span><span class="text-xs text-muted-foreground">${e(id)}</span></span>${o.status && status ? `<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(status)}">${e(status)}</span>` : ''}</li>`).join('')}</ul>${o.add ? '<div class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground"><span class="flex-1">Relate a case by its ID…</span><span class="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Relate</span></div>' : ''}</section>`;
    }
    case 'appnav': {
      // The app's menu: "Label | target" per line (work, cases, create, create:<case type ID>, or any label). In an
      // exported app on a Pega backend each item opens its page; data-studio-nav carries the target for that.
      const side = o.layout !== 'top';
      // Panel: the app's edge-to-edge pane (full height beside the page, or a full-width bar); card: a floating box.
      const panel = o.look !== 'card';
      const active = Number(item.value) || 0;
      const items = lines(item.detail).map(entry => { const [label, target] = pair(entry); return { label, target: (target || label).toLowerCase().startsWith('create:') ? target : (target || label).toLowerCase() }; });
      const iconOf = (target: string) => target.startsWith('create') ? svg('plus', 16) : target === 'cases' ? svg('folder', 16) : target === 'work' ? svg('inbox', 16) : target === 'queues' ? svg('users', 16) : /^page:/i.test(target) ? svg('dashboard', 16) : svg('home', 16);
      const link = (entry: { label: string; target: string }, index: number) => {
        const create = entry.target.startsWith('create');
        const current = index + 1 === active && !create;
        return `<li><span data-studio-nav="${e(entry.target)}" role="link" tabindex="0" title="${e(entry.label)}" class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${create ? 'bg-primary text-primary-foreground shadow-sm' : current ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}"${current ? ' aria-current="page"' : ''}>${o.icons ? iconOf(entry.target) : ''}<span class="truncate">${e(entry.label)}</span></span></li>`;
      };
      const signout = o.signout ? `<span data-studio-nav="signout" role="link" tabindex="0" title="Sign out" class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground">${o.icons ? svg('logout', 16) : ''}Sign out</span>` : '';
      return side
        ? `<nav class="flex h-full min-h-[360px] flex-col gap-4 bg-muted/40 p-3 ${panel ? 'border-r' : 'rounded-lg border'}" aria-label="${e(item.text || 'Main')}"><p class="m-0 px-3 pt-1 text-base font-semibold">${e(item.text)}</p><ul class="m-0 grid list-none gap-1 p-0">${items.map(link).join('')}</ul><div class="mt-auto">${signout}</div></nav>`
        : `<nav class="flex flex-wrap items-center gap-3 bg-muted/40 px-3 py-2 ${panel ? 'border-b' : 'rounded-lg border'}" aria-label="${e(item.text || 'Main')}"><p class="m-0 mr-3 text-base font-semibold">${e(item.text)}</p><ul class="m-0 flex flex-1 flex-wrap list-none gap-1 p-0">${items.map(link).join('')}</ul>${signout}</nav>`;
    }
    default: return '';
  }
}
