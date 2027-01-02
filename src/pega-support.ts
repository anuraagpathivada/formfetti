// What a component really does once it is published INTO Pega (form template, widget, Field), said plainly, so the studio
// never offers a picture as a working part. Kept by hand next to the generators (studio.ts exportFormTemplate,
// pega-fields.ts, pega-data.ts, pega-cosmos.ts) and the live tests: when a kind starts
// working in Pega, move it here and record the live check there.
//   works    – does its job in Pega (a field that saves, content that is just text or a picture by nature)
//   live     – shows live data from Pega (bound to a data page or a case property)
//   needs    – live in Pega once set up (a data page, a property): until then it shows its sample
//   picture  – drawn as designed but frozen in Pega: no clicks, sample content only
//   mockup   – a design mockup of a Pega product this studio does not connect to (kept for presenting ideas)
//   unverified – built and tested offline, but not yet seen working live in Pega (review A4): said, never sold as "works"
import type { Design, Kind, StudioNode } from './studio.ts';
import { isBoundDisplay, isStageProgress } from './pega-bound-display.ts';
import { chartCaseProperties } from './chart.ts';
import { pegaFieldKinds } from './pega-fields.ts';
import { pegaControlKinds } from './widgets.ts';
import { compareVersions, templateDraws } from './pega-requirements.ts';
import { fieldLine } from './edit-widget.ts';

export type PegaSupport = 'works' | 'live' | 'needs' | 'picture' | 'mockup' | 'unverified';

/** The words for something built and tested offline that nobody has seen working live in Pega yet (review A4). */
export const UNVERIFIED_LABEL = 'Not proven live yet';
/** Features (not parts) offered as working but not yet checked live, with the plain note shown where they are offered.
 *  Move one out once its live check is recorded (the "prove everything live" rule). */
export const unverifiedFeatures: Readonly<Record<string, string>> = {
  // Auto-save, case page widgets (Attachments, Related cases) and the exported app's time zone were proven live 2026-12-05 (history).
  // Case hierarchy (Set up's case page tick) proven live 2026-12-21 in the Work Portal (history).
};

/** Parts (other than fields and bound displays) that take a case property in Data section → Pega property, with what it does. */
export const propertyPartHelp: Readonly<Record<string, string>> = {
  fieldgroups: 'A page list property: published, the template leaves a region for Pega\'s own field group of that list.',
  classification: 'A text property: the marking shows the case\'s value (Pega 26.1+, Run in Pega, exported app), the designed marking until it has one.',
  datatable: 'Or a page list property of the case (leave Data source empty): published, the template leaves a region for Pega\'s own editable table of that list, where people add, change and remove rows and Pega saves them with the case.',
  map: 'A property holding a location (a Pega Location field): published, the template leaves a region for Pega\'s own Location field, shown read-only with its map (Set up in Pega places it). Until then Pega shows the design. The exported app shows the case\'s address (or "lat, lng") with an OpenStreetMap link.',
  selecteditems: 'Optional: a list of references of the case (Data reference "List of records", e.g. .PairedRecipes) whose records the data page lists. The chips are the records in the list (matched by Record key property), and on a step × takes one out the way Pega\'s own multi-select does (sent with the step\'s Submit): Run in Pega and the exported app. Published, Pega shows the chips; people remove records with Pega\'s own multi-select in a region.',
  casepreview: 'A property holding a case ID (RC-1001 for a case of the same type, else the full case key): shows that case\'s key facts live in Pega and in the exported app on a Pega backend. Fact lines "Label | Sample | .Property" read that property of the previewed case.',
};
export const propertyPartKinds: ReadonlySet<string> = new Set(Object.keys(propertyPartHelp));

/** Pega products these parts stand for; the studio has no connection to them (user's choice 2026-11-23: keep, marked). */
export const mockupKinds: Readonly<Record<string, string>> = { mailcompose: 'Pega Customer Service', aicoach: 'Pega GenAI' };
/** Parts that look like another Pega product's widget but show the case's own data once bound (2026-11-29: live
 *  components, not mockups): articles from a list data page, guidance / interaction / call pop from {.Property} in their
 *  text. Unbound they show sample content, which Checks says ("Needs data to be live in Pega"). */
export const lookAlikeKinds: Readonly<Record<string, string>> = {
  articles: 'Pega Knowledge', guidance: 'Pega Customer Decision Hub (next best action)', interaction: 'Pega Customer Service', callpop: 'Pega Customer Service',
};

/** What the level of a part depends on: its kind, data source and property; text and detail for {.Property}. */
export type SupportNode = Pick<StudioNode, 'kind' | 'source' | 'property'> & Partial<Pick<StudioNode, 'text' | 'detail' | 'options' | 'record'>>;
/** A row, stack or card showing a record of a data page (src/record-source.ts). */
const recordLayout = (node: SupportNode) => (node.kind === 'row' || node.kind === 'column' || node.kind === 'card') && !!node.record;
/** Pega's own way to show what a record layout shows (Set up in Pega lists it). */
export const RECORD_PEGA_WAY = "Pega's own way: one record = a Page property referring to the data page (its parameters mapped to case properties), its fields placed read-only in the view; one per row = the rows copied into a case list (PageList) shown as a table, or on '26 as a read-only repeating view (each nested level shown, can start collapsed); a list per record = a property on the data object and a tab on its own page (pyDetails).";
/** A mockup kind bound to the case and so live, not a mockup any more: articles reading a data page (title, summary,
 *  link), guidance, interaction and call pop whose text shows case values ({.Property}). The others stay mockups. */
export function boundMockup(node: SupportNode): boolean {
  if (node.kind === 'articles') return !!node.source?.dataPage;
  // Guidance, an interaction's facts and a call pop's caller lines show case values through {.Property} in their text
  // (Pega's template, the runner and the exported app fill every part's text the same way).
  if (node.kind === 'guidance' || node.kind === 'interaction' || node.kind === 'callpop') return /\{\.[A-Za-z_][\w.]*\}/.test(`${node.text ?? ''}\n${node.detail ?? ''}`);
  return false;
}

/** Interactive parts and case widgets that are frozen pictures inside Pega today. */
export const pictureKinds: ReadonlySet<string> = new Set([
  // nothing to act on in Pega yet (need data or a Pega page of their own)
  'pagination', 'appnav', 'filters',
]);
/** Live in Pega once bound to a data page (Data section → Data source); the sample shows until then. */
export const dataKinds: ReadonlySet<string> = new Set(['datatable', 'list', 'chart', 'timeline', 'stat', 'kanban', 'calendar', 'selecteditems']);
/** Pega case widgets: live on the open case inside Pega (runtime/StudioCaseLive.tsx), checked on 26.1 on 2026-11-23. */
export const caseLiveNotes: Readonly<Record<string, string>> = {
  casesummary: 'Shows the open case live in Pega: ID, status, urgency, the fields you list, and Follow.',
  details: 'Shows the open case\'s values live in Pega.',
  stages: 'Shows the case type\'s stages live in Pega, the current one marked.',
  todo: 'Shows the open case\'s tasks live in Pega; Go opens the task.',
  pulse: 'Shows the case\'s Pulse live in Pega and posts as the signed-in user.',
  attachments: 'Shows the case\'s files live in Pega: download and add files as the signed-in user.',
  relatedcases: 'Shows related cases live in Pega: open them and relate another by its ID.',
  stakeholders: 'Shows the case\'s participants live in Pega.',
  casehierarchy: 'Shows the case\'s parent and child cases live in Pega (checked on a case without any).',
};

/** Interactive parts: real controls inside Pega (runtime/StudioInteractive.tsx), checked on 26.1 on 2026-11-23. */
export const interactiveNotes: Readonly<Record<string, string>> = {
  tabs: 'Switches tabs in Pega.', accordion: 'Sections open and close in Pega.', carousel: 'Slides move in Pega.',
  tree: 'Branches open and close in Pega.', popover: 'Opens and closes in Pega.', toast: 'Shows in Pega and can be dismissed; set to "Shown: action" or "failure" it appears when a button, link, menu item or "When clicked" on the page runs (or could not).',
  lightbox: 'Opens each picture in Pega.', dialog: 'Opens from its button in Pega; the main button runs its action.',
  menubutton: 'Opens in Pega; each item runs its action (link, case action or open a case).',
  button: 'Runs its action in Pega: a link, one of the case\'s actions, or opening a case.',
  link: 'Opens its link (or runs its action) in Pega.', quicklinks: 'Each link runs its action in Pega.',
  video: 'Plays an .mp4/.webm/.ogg file in Pega.', search: 'Opens a case by its ID in Pega.',
};
/** Live updates (backlog "Product extensions" 2, decided 2026-12-07: automatic wherever Pega pushes the change, no
 *  setting; a part that cannot be live says so). What a live part does when its case or data changes elsewhere:
 *  - attachments: Pega's server pushes { matcher ATTACHMENTS, criteria ID } for a new file (seen live 2026-12-06, t/13772);
 *  - the other case widgets: Pega's case push { matcher CASE, criteria caseId } (catalog cookbook
 *    realtime-case-subscription.md; the filter of Pega's own getCaseSubscription), not yet seen arriving live;
 *  - parts reading a data page: DataPageUtils.subscribeToDataPageUpdates (DATAPAGE_UPDATED), live 2026-12-08 once the
 *    app announces it (Set up's StudioAnnounce… activity); case widgets also hear TASKLIST { ID } (live 2026-12-08).
 *  Inside one browser tab they already follow Pega's case and action events. The exported app reads Pega over the DX
 *  API (requests only: nothing is pushed to it). Reword a line once its live proof is recorded. */
export const liveUpdateNotes = {
  attachments: 'Updates by itself when a file is added anywhere (another person, another tab, Pega itself): Pega\'s messaging service tells it.',
  case: 'Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega\'s messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab.',
  data: 'Reloads by itself after Pega\'s actions in this browser tab. For changes made elsewhere it reloads when the application announces its data page changed (Set up: "Announce list changes after this step"; Pega\'s messaging service).',
  exported: 'In the exported app it does not update by itself: the DX API answers requests but pushes nothing.',
} as const;
/** The live-update sentences for a part's help ('' when it shows nothing that changes by itself). */
export function liveUpdateNote(node: SupportNode): string {
  const tail = (line: string) => `${line} ${liveUpdateNotes.exported}`;
  if (recordLayout(node)) return node.record?.dataPage ? tail(liveUpdateNotes.data) : '';
  // The same order as pegaSupport: a part reading a data page is a data part, whatever its kind.
  if (node.source?.dataPage) return tail(liveUpdateNotes.data);
  if (node.kind === 'attachments') return tail(liveUpdateNotes.attachments);
  if (caseLiveNotes[node.kind] || isStageProgress({ kind: node.kind as Kind, options: node.options ?? {} }) || (node.kind === 'casepreview' && node.property)) return tail(liveUpdateNotes.case);
  return '';
}
export function pegaSupport(node: SupportNode): { level: PegaSupport; note: string } {
  const support = supportOf(node);
  const live = support.level === 'live' ? liveUpdateNote(node) : '';
  return live ? { ...support, note: `${support.note} ${live}` } : support;
}
function supportOf(node: SupportNode): { level: PegaSupport; note: string } {
  if (recordLayout(node)) return node.record?.dataPage
    ? { level: 'live', note: `Shows ${node.record.mode === 'repeat' ? `one copy per row of ${node.record.dataPage}` : `a record of ${node.record.dataPage}`} in Pega, Run in Pega and the exported app ({.Property} inside reads the record; read-only).` }
    : { level: 'needs', note: 'Live once you name its data page (Data section → Record source); until then it shows the sample record.' };
  if (mockupKinds[node.kind]) return { level: 'mockup', note: `A design mockup: it stands for ${mockupKinds[node.kind]}, which the studio does not connect to. In Pega and every export it is a picture with sample content.` };
  if (lookAlikeKinds[node.kind] && !boundMockup(node)) return { level: 'needs', note: `Live in Pega, Run in Pega and the exported app once bound${node.kind === 'articles' ? ' to a list data page with a link field (Data section → Data source)' : ': write {.Property} in its text or lines to show the case\'s values, e.g. "Customer | {.CustomerName}"'}; until then it shows sample content. It looks like ${lookAlikeKinds[node.kind]}'s widget; the studio does not connect to that product.` };
  if (node.kind === 'guidance' && boundMockup(node)) return { level: 'live', note: 'Shows the case\'s values for {.Property} in its text in Pega, Run in Pega and the exported app; the rest is the designed text.' };
  if ((node.kind === 'interaction' || node.kind === 'callpop') && boundMockup(node)) return { level: 'live', note: `Shows the case's values for {.Property} in its title and lines in Pega, Run in Pega and the exported app; the rest is the designed text.${node.kind === 'callpop' ? ' Accept and Decline stay a picture: the studio has no connection to Pega Customer Service\'s telephony.' : ''}` };
  if (node.source?.dataPage) {
    const action = node.source.action && node.source.action !== 'none' ? (node.source.action === 'action' ? `; clicking an item opens the case action ${node.source.actionName || '(set its ID)'} on its case` : '; clicking an item opens its ' + (node.source.action === 'open' ? 'case' : node.source.action === 'assignment' ? 'assignment' : 'web address')) : '';
    const bulk = node.kind === 'datatable' && node.source.bulk ? `; selected rows' cases ${node.source.bulk.kind === 'stage' ? `move to stage ${node.source.bulk.id}` : `run ${node.source.bulk.id}`} through DX, one at a time, after a confirmation, with a result per case` : node.kind === 'datatable' && node.source.select ? '; rows can be selected' : '';
    const paging = node.source.pageSize ? `; ${node.source.pageSize} rows per page, Previous / Next read the data page` : '';
    const filters = node.source.filters?.length && node.kind !== 'search' ? `; filter boxes for ${node.source.filters.join(', ')} (Pega filters: a data page it can query)` : '';
    if (node.kind === 'search') return { level: 'live', note: `Searches its data page in Pega: the rows whose ${(node.source.filters?.length ? node.source.filters : node.source.fields.slice(0, 1)).join(' or ')} contain what was typed (Pega filters: a data page it can query)${action}.` };
    return { level: 'live', note: `Shows live rows from its data page in Pega${action}${bulk}${paging}${filters}.` };
  }
  // A chart whose lines take their values from case properties ("Parts, {.RepairEstimate.PartsCost}"; src/chart.ts).
  if (node.kind === 'chart' && chartCaseProperties(node.detail ?? '').length) return { level: 'unverified', note: "Draws the case's values for {.Property} in its lines in Pega, Run in Pega and the exported app (a value that is not a number shows as 0); built and tested offline, not checked live in Pega yet. Pega sends a template only the properties of its step's view: Set up in Pega adds them as hidden fields." };
  if (isStageProgress({ kind: node.kind as Kind, options: node.options ?? {} })) return { level: 'live', note: 'Shows how far the open case is through its stages, live in Pega.' };
  if ((node.kind === 'gauge' && node.property) || isBoundDisplay({ kind: node.kind as Kind, property: node.property ?? '', options: node.options ?? {} })) return { level: 'live', note: 'Shows the case property\'s value in Pega.' };
  if (node.kind === 'empty' && typeof node.options?.emptyWhen === 'string' && /^\s*D_/.test(node.options.emptyWhen)) return { level: 'live', note: 'Shows only while its data page has no rows, in Pega.' };
  // A page list cannot be a template setting in Pega (the step fails to load, seen live 2026-11-28 on 26.1.1).
  if (node.kind === 'empty' && typeof node.options?.emptyWhen === 'string' && node.options.emptyWhen.trim()) return { level: 'needs', note: 'In Pega it follows a data page only (a page list as a template setting makes Pega refuse the step): choose the data page of a list or table in this design. Until then Pega always shows it; Run in Pega and the exported app follow the page list.' };
  if (caseLiveNotes[node.kind]) return { level: 'live', note: caseLiveNotes[node.kind] };
  if (interactiveNotes[node.kind]) return { level: 'works', note: interactiveNotes[node.kind] };
  if (node.kind === 'casepreview' && node.property) return { level: 'live', note: `Shows the case whose ID is in .${node.property} live in Pega (its name, status, stage and the facts you list) with Open; in place, not in Pega's preview panel.` };
  if (node.kind === 'map' && node.property) return { level: 'needs', note: `Pega's own Location field for .${node.property}, read-only with its map, once it is placed in its region (Set up in Pega places it); until then Pega shows the design.` };
  if (node.kind === 'datatable' && node.property && !node.source?.dataPage) return { level: 'needs', note: `Pega's own editable table once the page list .${node.property} is placed in its region in App Studio (Set up in Pega lists the steps); until then Pega shows the design.` };
  if (node.kind === 'fieldgroups' && node.property) return { level: 'needs', note: `Pega's own field group once the page list .${node.property} is placed in its region in App Studio (Set up in Pega lists the steps); until then Pega shows the design.` };
  // Unbound parts that become Pega's own control once given a property: not a picture, they wait for their data.
  // Pega's Cosmos InlineEdit: the pencil opens a small form whose Submit writes the bound properties (pega-cosmos.ts).
  if (node.kind === 'inlineedit') return (node.detail ?? '').split('\n').some(line => fieldLine(line).property) ? { level: 'live', note: 'Shows the case\'s values in Pega; the pencil opens a small form and saving writes the bound properties.' } : { level: 'needs', note: 'Live in Pega once its lines name a property ("Label | .Property"); until then it shows the designed values.' };
  if (node.kind === 'relatedcontent') return { level: 'unverified', note: 'Pega\'s Related content panel (Infinity 26.1.2+): built to open and close its side panel with the designed text, but not checked live yet: the test server runs 26.1.1.' };
  if (node.kind === 'fieldgroups') return { level: 'needs', note: "Pega's own field group once you bind it to a page list (Data section → Pega property); until then Pega shows the design." };
  if (node.kind === 'map') return { level: 'needs', note: "Pega's own Location field with its map once you bind it to a location property (Data section → Pega property); until then Pega shows the design." };
  if (node.kind === 'casepreview') return { level: 'needs', note: 'Live in Pega once you bind it to a property holding a case ID (Data section → Pega property); until then it shows the sample case.' };
  if (dataKinds.has(node.kind)) return { level: 'needs', note: 'Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows.' };
  if (node.kind === 'gauge') return { level: 'needs', note: 'Live in Pega once you bind it to a case property; until then it shows the sample reading.' };
  if (!pictureKinds.has(node.kind)) return { level: 'works', note: '' };
  return { level: 'picture', note: 'A picture in Pega for now: drawn as designed, but it does not react to clicks or show the case\'s real data.' };
}

export const supportLabel: Record<PegaSupport, string> = { works: '', live: 'Live in Pega', needs: 'Needs data to be live', picture: 'Picture in Pega', mockup: 'Mockup', unverified: UNVERIFIED_LABEL };

// ── The level of every part (agreed 2026-11-23) ──────────────────────────────────────────
//   pega    – level 1: Pega's own configuration (Pega's field or control in its region, set up with Pega's gear)
//   custom  – level 2: part of a custom DX component (template, widget, Field): a guardrail break, maintained by the team
//   app     – level 3 only: works in the exported app; inside Pega it is a picture
//   mockup  – stands for a Pega product the studio does not connect to (kept marked by the user's choice)
// The level says what the part becomes TODAY when published; `pegaWay` names Pega's own way where there is one, which
// Set up in Pega offers as it grows (step 3 of the work order).
export type PartLevel = 'pega' | 'custom' | 'app' | 'mockup';

export const levelLabel: Record<PartLevel, string> = { pega: 'Pega', custom: 'Custom', app: 'App only', mockup: 'Mockup' };

/** The guardrail note shown wherever a part or a publish is custom. */
export const GUARDRAIL_NOTE = 'Custom component: from Infinity \'26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade.';

/** One line per level, for the palette legend and help. */
export const levelHelp: Record<PartLevel, string> = {
  pega: "Pega's own configuration: Pega's field or control, set up with Pega's gear. Keeps Pega's guardrails.",
  custom: 'Drawn by a custom component inside Pega: from Infinity \'26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade.',
  app: 'Works in the exported app (your app on Pega). Inside Pega it is only a picture.',
  mockup: 'A design mockup of a Pega product the studio does not connect to: a picture everywhere.',
};

/** Pega's own way to do the same job, where there is one (offered by Set up in Pega as it grows). */
export const pegaWays: Readonly<Record<string, string>> = {
  heading: "the view's own heading", text: "the step's instructions",
  // Infinity 26.1 (forums.pega.com, 2026): a Dynamic Text rule shown as a Message Banner, picked under "Override case step instructions".
  alert: "a step instruction banner (on 26.1: a Dynamic Text rule shown as a Message Banner, chosen under the step's Override case step instructions)",
  // 26.1.2: a Paragraph property shown as a signature; 26.1: jumping between the steps of a multi-step form.
  signature: 'a Paragraph property shown as a signature',
  stepper: "a multi-step form, whose steps people can jump between on 26.1 (pyEnableMultistepFormJump and pyShowAllLabels in the pyC11nFeatureMap data transform, read live on 26.1.1); a step's assignment can also allow navigating back to it only",
  // '26 (Pega's What's New: "Navigation when closing a Case"); the case type carries pyEnableConfirmView (read live on 26.1.1, Recipe Capture).
  // Forum t/14240, probed live on 26.1.1 (RC-25001): with pyEnableConfirmView on, a step of the case's flow ends on the
  // confirmation view, but a case-wide action opened in a modal (Edit details) closes with a toast and no confirmation.
  confirmation: "the case type's own confirmation view after the last step (Pega's \"Navigation when closing a Case\"; the case type rule's pyEnableConfirmView, read live on 26.1.1). It follows a step of the case's flow only: a case-wide action opened in a modal closes with a toast and shows no confirmation (seen on 26.1.1)",
  button: "Pega's own action buttons (Submit, case actions)", fileupload: "Pega's attachment field (bind it to an attachment property; from '24.2 it can also sit in embedded data)",
  pulse: "Pega's Pulse on the case page (its Pulse tab)", attachments: "Pega's Attachments utility on the case page (Set up in Pega can add it for you)",
  relatedcases: "Pega's Related cases utility on the case page (Set up in Pega can add it for you)", stages: "Pega's stages on the case page",
  stakeholders: "the case type's participants (case type → Settings → Participants), shown where the case page places them",
  // Pega's "Widgets in Constellation": Case hierarchy is a Utilities widget, not on mobile
  // (forum t/10072); Set up writes it as App Studio does (read back live 26.1.1, 2026-12-21) and it was seen drawn in the Work Portal.
  // "Configuring list Views" (row 43): several views per list view, filters, promoted filters, Timeline.
  casehierarchy: "Pega's Case hierarchy widget in the case page's Utilities (not on mobile; Set up in Pega can add it for you)",
  casesummary: "the case page's own summary", details: "Pega's Details view", todo: "Pega's tasks on the case page",
  datatable: "Pega's own table (a list property shown as a table in a view, or a list view) or an existing Insight; to act on many cases at once, Pega's bulk actions (an optional action with bulk processing, on a list whose data page returns pyID; on '26 also bulk transfer of assignments; the selected cases must be in the same stage)",
  table: "Pega's own table (a list property shown as a table in a view; from '25 rows can be edited in a modal from a View or an Action, with text wrapping and the Add button's own label)", list: "Pega's own list view (a data page shown in a view; on a data object's list view, Pega's own create, edit and delete actions on a landing page; several views of one list view that people switch between, with filters and promoted filters)",
  timeline: "Pega's case history, or a list view shown as a Timeline (a date and time and a title per row)",
  fieldgroups: "Pega's own repeating view (bind it to a page list: the template leaves a region for it)", chart: 'an existing Insight', stat: 'an existing Insight',
  row: "Pega's form templates (one, two or three columns)", column: "Pega's form templates (one, two or three columns)",
  card: "Pega's form templates (one, two or three columns)", free: "Pega's form templates (one, two or three columns)",
  slider: "Pega's own field (a Display as companion is custom)", rating: "Pega's own field (a Display as companion is custom)",
  togglegroup: "Pega's own field (a Display as companion is custom)", tags: "Pega's own field (a Display as companion is custom)",
  // Infinity '26 built-ins (Constellation 101, 2026: "What's new in UX '26", "Dynamic badge styling", UI Gallery 4.0.5).
  badge: "a field displayed as a Badge, its colour (info, warn, success, urgent) taken from another property",
  quicklinks: "Pega's Shortcuts widget on a landing page",
  carousel: "a card gallery for a query list (a list view of cards)",
  richtext: "Pega's own Rich Text field (on '26 with toolbar modes, and link or image insert that can be switched off)",
  image: "a URL property shown as an Image field (read-only, with width and alternative text)",
  select: "Pega's own Dropdown or, for records, a reference field (on '26: up to four secondary search fields and Create New)",
  reference: "Pega's own reference field (from '25 also shown as cards, single or multi select; on '26: up to four secondary search fields, and Create New that selects the new record)",
  // Pega's "Configuring reference field as search and select" ('26) / "Configuring search and select" ('24.2, "Advanced search").
  search: "Pega's search and select on a reference field (search groups; text fields match with contains, others with equals; the data page must be queryable; an external source through a wrapper data page)",
  // Pega's "Configuring forms" ('26): a hierarchical form is a step's view whose form groups show as tabs (up to two levels).
  tabs: "a hierarchical form: one step whose form groups Pega shows as tabs (up to two levels)",
  // Pega's "Pre-selecting items on multi-select fields": a Run Data Transform step placed before the step.
  multiselect: "Pega's own multi-select (choices picked in advance by a data transform in a Run Data Transform step before the step)",
};

/** The first Infinity patch that has Pega's own way, for the ways that did not exist before it (sources: the comments
 *  beside each way above). A way without an entry is in every version the studio supports, or its text names what a newer
 *  version adds. "'26" in Pega's articles = 26.1.0. */
export const pegaWaySince: Readonly<Record<string, string>> = {
  signature: '26.1.2', confirmation: '26.1.0', badge: '26.1.0', quicklinks: '26.1.0', carousel: '26.1.0',
};
/** '26.1.0' reads as the release ("26.1"), a later patch as the patch ("26.1.2"). */
export const versionText = (patch: string) => patch.replace(/^(\d+\.\d+)\.0$/, '$1');

/** Pega's own way against the version people actually have: clients run different versions, so a part Pega has built in
 *  since '26 still fills a gap on 25.1. `patch` = the version the connected Pega itself reported (never the one only
 *  preselected under Connect to Pega); undefined = not known. */
export function pegaAdvice(info: Pick<PartLevelInfo, 'level' | 'state' | 'pegaWay' | 'pegaWaySince' | 'pegaWayText'>, patch?: string): { state: 'always' | 'has' | 'lacks' | 'unknown'; title: string; text: string } | null {
  if (!info.pegaWay) return null;
  const since = info.pegaWaySince;
  const also = 'Pega can also do this:';
  if (!since) return { state: 'always', title: also, text: `${info.pegaWay}. Worth a look first; keep this part when you need what it adds.` };
  if (!patch) return { state: 'unknown', title: also, text: `${info.pegaWay}. Worth a look first on those versions; keep this part for older ones, or when you need what it adds.` };
  // Only a part that works inside Pega fills a gap there.
  const works = info.level === 'custom' && info.state !== 'picture';
  if (compareVersions(patch, since) >= 0) return { state: 'has', title: `Your Pega (Infinity ${patch}) has this built in:`, text: `${info.pegaWayText}. Worth a look first; keep this part when you need what it adds.` };
  return { state: 'lacks', title: `Your Pega (Infinity ${patch}) does not have this built in.`, text: `${works ? 'This part fills the gap. ' : ''}From Infinity ${versionText(since)} Pega has its own way: ${info.pegaWayText}. Look at it again after an upgrade.` };
}

export interface LevelContext {
  /** How the form is published: 'pega' (default for new keys) places Pega's own fields; 'editable' draws them itself. */
  fieldsMode?: 'pega' | 'editable' | 'snapshot';
  /** The part sits inside a conversation (chat form): the conversation asks the question itself. */
  inConversation?: boolean;
}
export interface PartLevelInfo { level: PartLevel; label: string; note: string; state: PegaSupport; stateNote: string;
  /** Pega's own way, with the version it starts from when it is newer than the oldest supported one; '' = none known. */
  pegaWay: string;
  /** The same without the version, and that version ('' = every supported version). */
  pegaWayText: string; pegaWaySince: string }

export function partLevel(node: SupportNode, context: LevelContext = {}): PartLevelInfo {
  const support = pegaSupport(node);
  const way = pegaWays[node.kind] ?? '', since = way ? pegaWaySince[node.kind] ?? '' : '';
  const base = { state: support.level, stateNote: support.note, pegaWay: since ? `on ${versionText(since)} and later, ${way}` : way, pegaWayText: way, pegaWaySince: since };
  const mode = context.fieldsMode ?? 'pega';
  const at = (level: PartLevel, note: string): PartLevelInfo => ({ ...base, level, label: levelLabel[level], note });
  if (support.level === 'mockup') return at('mockup', support.note);
  if (node.kind === 'region') return at('pega', "A Pega region: App Studio fills it with Pega's own fields, views or widgets.");
  // A layout sourced by a data page: Pega has none, so the template draws it (also when it is set to be a Pega group:
  // the two cannot be combined, Checks say so).
  if (recordLayout(node)) return at('custom', `A layout showing ${node.record?.mode === 'repeat' ? 'one copy per row of a list data page' : 'a record of a data page'}, drawn by the template: Pega has no layout sourced by a data page. ${GUARDRAIL_NOTE} ${RECORD_PEGA_WAY}`);
  if ((node.kind === 'card' || node.kind === 'column' || node.kind === 'row') && node.options?.pegaGroup === true && mode === 'pega') return at('pega', "Pega's own group (Data → In Pega → Make it a Pega group): its fields go in one region as Pega's Group, with this layout's heading and its \"show when\" as Pega's visibility condition (a When rule goes onto Pega's fields inside; Set up in Pega places it). Only when every part inside is a Pega field.");
  if (mode !== 'snapshot' && !context.inConversation && pegaControlKinds.has(node.kind)) return at('pega', "Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it.");
  if (mode === 'pega' && !context.inConversation && pegaFieldKinds.has(node.kind) && !templateDraws({ kind: node.kind, options: node.options ?? {} })) return at('pega', "Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.");
  if (node.kind === 'fileupload' && node.property && mode !== 'snapshot') return at('pega', "Pega's attachment field: placed in its region in App Studio.");
  if (node.kind === 'fieldgroups' && node.property && mode !== 'snapshot') return at('pega', `Pega's own field group: the template leaves a region where App Studio places the page list .${node.property} shown as a field group (Set up in Pega lists the steps); the design is drawn there until then.`);
  if (node.kind === 'map' && node.property && mode !== 'snapshot') return at('pega', `Pega's own Location field: the template leaves a region where Set up in Pega (or App Studio) places .${node.property}, read-only with Pega's map.`);
  if (node.kind === 'datatable' && node.property && !node.source?.dataPage && mode !== 'snapshot') return at('pega', `Pega's own editable table: the template leaves a region where App Studio places the page list .${node.property} shown as an editable table (Set up in Pega lists the steps); the design is drawn there until then.`);
  if (node.kind === 'datatable' && node.source?.dataPage && node.source.bulk) return at('custom', `Bulk action on selected rows drawn by the studio: it changes each case through DX (custom). ${GUARDRAIL_NOTE} Pega's own bulk actions (an optional action with bulk processing on a list view) keep the guardrails: Set up in Pega lists the steps.`);
  if (node.kind === 'appnav') return at('app', 'The app menu of the exported app. Inside Pega the portal has its own navigation; this is only a picture there.');
  const why = context.inConversation && (pegaFieldKinds.has(node.kind) || pegaControlKinds.has(node.kind)) ? 'Asked by the conversation, which is custom. '
    : mode === 'editable' && pegaFieldKinds.has(node.kind) ? 'Drawn by the template (Publishing mode "Fields drawn by the template"). ' : '';
  // Drawn with one of Pega's own Cosmos components (src/pega-cosmos.ts cosmosKinds): still a custom component in Pega.
  const cosmos = COSMOS_PARTS[node.kind];
  const look = cosmos && !(node.kind === 'casepreview' && (node.options?.panel !== true || node.property)) ? `Drawn with Pega's own ${cosmos} component inside the studio's custom component. ` : '';
  return at('custom', `${why}${look}${GUARDRAIL_NOTE}`);
}
/** Parts a published template draws with Pega's Cosmos components (kept in step with src/pega-cosmos.ts cosmosKinds). */
const COSMOS_PARTS: Readonly<Record<string, string>> = { inlineedit: 'InlineEdit', classification: 'ClassificationMarking', relatedcontent: 'RelatedContentPanel', casepreview: 'case preview panel' };

/** A part's level within a design: knows whether it sits inside a conversation. */
export function levelIn(design: Design, nodeId: string, context: LevelContext = {}): PartLevelInfo | null {
  const walk = (node: StudioNode, inConversation: boolean): PartLevelInfo | null => {
    if (node.id === nodeId) return partLevel(node, { ...context, inConversation });
    for (const child of node.children) { const found = walk(child, inConversation || node.kind === 'conversation'); if (found) return found; }
    return null;
  };
  return walk(design.root, false);
}

export interface LevelPart { id: string; name: string; kind: string; info: PartLevelInfo }
export interface LevelSummary { pega: LevelPart[]; custom: LevelPart[]; app: LevelPart[]; mockup: LevelPart[] }

/** Every part of a design (the page root excepted) by level, as it publishes with these options. */
export function levelSummary(design: Design, context: LevelContext = {}): LevelSummary {
  const summary: LevelSummary = { pega: [], custom: [], app: [], mockup: [] };
  const walk = (node: StudioNode, inConversation: boolean) => {
    for (const child of node.children) {
      const info = partLevel(child, { ...context, inConversation });
      summary[info.level].push({ id: child.id, name: child.name || child.text || child.kind, kind: child.kind, info });
      walk(child, inConversation || child.kind === 'conversation');
    }
  };
  walk(design.root, false);
  return summary;
}

/** The publish dialog's plain sentence about guardrails: how many custom component rules this publish creates. */
export function guardrailLine(componentCount: number): string {
  return componentCount === 1
    ? 'This publish creates 1 custom component rule in Pega. From Infinity \'26, Pega raises a guardrail warning wherever it is used, and your team maintains it through every Pega upgrade.'
    : `This publish creates ${componentCount} custom component rules in Pega. From Infinity '26, Pega raises a guardrail warning wherever they are used, and your team maintains them through every Pega upgrade.`;
}
