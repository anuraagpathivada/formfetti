// What each component's Properties fields mean (shown in the inspector and in the component reference docs).
import type { Kind } from './studio.ts';

export const detailLabels: Partial<Record<Kind, [string, string]>> = {
  metric: ['Metric label', ''], region: ['Placeholder hint', ''], input: ['Placeholder', ''], textarea: ['Placeholder', ''],
  select: ['Options', 'One option per line: label, or label|value'], radio: ['Options', 'One option per line: label, or label|value'], tabs: ['Tabs', 'One per line: Tab name | Text shown on that tab (else the text above)'], button: ['Action', 'What the button does in Pega: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case'],
  accordion: ['Sections', 'One per line: Title | Text shown when the section is open (else the text above)'], table: ['Rows', 'One row per line, cells separated by commas. The first row is the header.'],
  avatar: ['Role', ''], timeline: ['Events', 'One event per line: Title | When'], alert: ['Message', ''],
  datatable: ['Rows', 'One row per line, cells separated by commas. The first row is the header.'], chart: ['Data', 'One point per line: Label, value. A value can be a case property: Parts, {.RepairEstimate.PartsCost}'],
  stat: ['Metric label', ''], list: ['Items', 'One item per line: Title | Subtitle'], kanban: ['Columns', 'One column per line: Title: card, card'],
  calendar: ['Events', 'One event per line: Day | Title'], carousel: ['Slides', 'One slide per line: Title | Caption'], image: ['Image', 'An https address, or Upload image (kept in the design)'],
  map: ['Coordinates', ''], video: ['Video URL (https .mp4/.webm)', ''], breadcrumb: ['Path', 'One level per line'], stepper: ['Steps', 'One step per line'],
  search: ['Placeholder', ''], fileupload: ['Hint', ''], tags: ['Tags', 'One tag per line'], togglegroup: ['Options', 'One option per line: label, or label|value'], reference: ['Records', 'One per line: Label|key|column|column. Used when no data page is set (Options)'], userref: ['People', 'One per line: Name|operator ID. Used when no data page is set (Options)'], richtext: ['Sample text', 'One paragraph per line; "- " starts a list item'], location: ['Sample address', ''], kbd: ['What it does', ''], inlineedit: ['Fields', 'One per line: Label | Sample value | .Property (the property is written when someone submits)'], classification: ['Marked content', 'One paragraph per line'], relatedcontent: ['Related items', 'One per line: Title | Note'], casepreview: ['Key facts', 'One per line: Label|Value'], selecteditems: ['Items', 'One per line'], multiselect: ['Choices', 'One per line: Label|key (key = the record key, e.g. pyGUID)'], checkboxgroup: ['Choices', 'One per line: Label|key'], empty: ['Message', ''],
  gauge: ['Unit (e.g. mph, points, %)', ''],
  link: ['Link or action', 'https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case'],
  menubutton: ['Menu items', 'One per line: Label | action. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case'], dialog: ['Message and actions', 'Line 1: message. Line 2: Primary|Secondary button. Line 3 (optional): what the primary button does. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case'],
  toast: ['Details', ''], popover: ['Content', 'Information: one paragraph per line. Glimpse: line 1 subtitle, then Label | Value. Form: one field label per line'],
  lightbox: ['Photos', 'One per line: Caption | https image URL (optional)'], fieldgroups: ['Items', 'One per line: Title | Label: value; Label: value'],
  filters: ['Filters', 'One per line'], interaction: ['Summary', 'One per line: Label | Value'], callpop: ['Call', 'Line 1: number. Line 2: reason. Line 3: verified note'],
  mailcompose: ['To and body', 'Line 1: recipient. Then one paragraph per line'], aicoach: ['Suggestions', 'One per line'],
  casesummary: ['Fields', 'One field per line: Label | Sample value | .Property. The property (optional) is the case property an exported app shows live, e.g. Recipe title | Lemon tart | .RecipeTitle'], stages: ['Stages', 'One stage per line'],
  todo: ['Assignments', 'One per line: Task | Case | Due'], pulse: ['Messages', 'One per line: Author | Message | When'],
  attachments: ['Files', 'One per line: File name | Size | Added by'], relatedcases: ['Related cases', 'One per line: Case ID | Name | Status (sample; an exported app shows the open case\'s related cases)'], details: ['Fields', 'One field per line: Label | Sample value | .Property. The property (optional) is the case property an exported app shows live, e.g. Recipe title | Lemon tart | .RecipeTitle'],
  hero: ['Intro and buttons', 'Line 1: intro text. Line 2: primary button. Line 3: secondary button.'],
  tree: ['Items', 'One item per line; prefix > per nesting level (e.g. >> File)'], quicklinks: ['Links', 'One per line: Title | Description | action. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case'],
  appnav: ['Menu items', 'One per line: Label | page. Pages: work (My work), cases (My cases), create (new case of the flow\'s type), create:<case type ID>. Current item picks the one shown as selected on the canvas (the app highlights the page it is on).'],
};
export const textLabels: Partial<Record<Kind, string>> = {
  metric: 'Value (sample)', input: 'Field label', textarea: 'Field label', select: 'Field label', date: 'Field label', checkbox: 'Label',
  switch: 'Label', radio: 'Field label', slider: 'Field label', tabs: 'First tab content', accordion: 'Section content', table: 'Table caption',
  avatar: 'Person\'s name', timeline: 'Accessible title', alert: 'Title', progress: 'Label',
  datatable: 'Table title', chart: 'Chart title', gauge: 'Gauge title', stat: 'Value (sample)', list: 'Title', kanban: 'Title', calendar: 'Month (e.g. June 2026)',
  carousel: 'Title', image: 'Alt text', map: 'Caption', video: 'Title', breadcrumb: 'Accessible label', pagination: 'Accessible label',
  stepper: 'Accessible label', search: 'Accessible label', range: 'Field label', rating: 'Field label', fileupload: 'Field label',
  tags: 'Field label', togglegroup: 'Field label', reference: 'Field label', userref: 'Field label', richtext: 'Field label', location: 'Field label', kbd: 'Keys (e.g. Ctrl + K)', inlineedit: 'Title (also the pencil\'s label)', classification: 'Marking (e.g. Confidential)', relatedcontent: 'Title | Text | Text…', casepreview: 'Title|Case ID|Status', selecteditems: 'Label after the count', multiselect: 'Field label', checkboxgroup: 'Field label', skeleton: 'Accessible label', empty: 'Title',
  casesummary: 'Title | Case ID | Status | Urgency', stages: 'Accessible label', todo: 'Title', pulse: 'Title', attachments: 'Title',
  details: 'Title', relatedcases: 'Title', counter: 'Label', menubutton: 'Button label', dialog: 'Title', toast: 'Message', popover: 'Title',
  lightbox: 'Caption', fieldgroups: 'Title', filters: 'Label', interaction: 'Title', callpop: 'Caller', mailcompose: 'Subject', aicoach: 'Title', hero: 'Headline', tree: 'Title', progressring: 'Caption', quicklinks: 'Title', appnav: 'App name',
};
export const valueLabels: Partial<Record<Kind, [string, number, number, string]>> = {
  progress: ['Value', 0, 100, '%'], slider: ['Default value', 0, 100, '%'], stat: ['Change', 0, 100, '%'], range: ['Lower value', 0, 100, ''],
  rating: ['Default stars', 0, 10, ''], counter: ['Count', 0, 999, ''], stepper: ['Current step', 1, 10, ''], stages: ['Current stage', 1, 10, ''], appnav: ['Current item', 1, 10, ''], progressring: ['Value', 0, 100, '%'],
};
/** Parts whose colour follows their tone. */
export const toneKinds: ReadonlySet<Kind> = new Set(['text', 'metric', 'badge', 'button', 'alert']);
