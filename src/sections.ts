// Section gallery: prebuilt groups of components (hero, KPI strip, approval panel, activity, …) inserted into the
// selected layout in one click. Built from ordinary studio components, so every target (canvas, Constellation preview,
// runner, Pega publishing, exports) supports them and everything stays editable after insertion.
import { shellTemplates } from './shell-templates.ts';
import { createNode } from './studio.ts';
import type { Kind, StudioNode } from './studio.ts';
import type { CatalogDataPage, PegaCatalog } from './pega-catalog.ts';
import { isNumericType, kindForPegaType } from './pega.ts';
import { pegaDateType, pegaInputType } from './flow.ts';

/** What a block can fill itself from: the case type of the open design, as read
 *  from Pega by Connect (the catalogue). Absent: the block keeps its samples. Nothing here is invented: every property
 *  and data page comes from the catalogue, D_pyMyWorkList / D_pyWorkHistory are Pega's standard ones the studio already
 *  uses (pega-catalog STANDARD_DATA_PAGES; worklist fields checked live 2026-11-27). */
export interface BlockContext {
  /** Case type name, e.g. "Motor Claim". */
  caseType: string;
  /** Case type class, e.g. MyOrg-MotorClaims-Work-MotorClaim. */
  caseTypeId: string;
  /** The case type's own properties (not px/py/pz, not embedded, not pages or lists), in the catalogue's order.
   *  `form`: on its Create form as a field people fill in, not read-only (only these go into a form block). */
  fields: { label: string; property: string; type: string; options: string[]; form: boolean; kind?: string }[];
  /** The case type's list data page, when Pega listed it with its fields. */
  listPage?: { id: string; fields: string[] };
  /** The case type's stages, in order (from its recorded flow). */
  stages: string[];
  /** The design is a screen of a case (a step, or the exported app's Case page): blocks that read the open case (its
   *  history, its summary) can bind. False on the Home page and the menu, where no case is open (review 968ebb8 F4). */
  onCase: boolean;
}

export interface Section {
  id: string;
  title: string;
  detail: string;
  /** Layout: blocks with no Pega data of their own (text, tiles, a rating): kept apart so the others read as data blocks. */
  group: 'Headers' | 'Insights' | 'Work' | 'Forms' | 'Layout';
  /** Accent for the gallery card (gradient stops). */
  accent: [string, string];
  /** Fills itself from the case type when `context` is given (see BlockContext). */
  build: (context?: BlockContext) => StudioNode;
  /** What the block takes from the case type, when it takes something from this one (the gallery's "From …" tag says
   *  so only then: a catalogue without the case type's fields must not promise a filled Details form). */
  pegaAware?: (context: BlockContext) => boolean;
}

const isOwnProperty = (id: string) => !/^p[xyz][A-Z]/.test(id) && !id.includes('.');
/** The open design's case type, from its flow and the catalogue (pure, for the gallery and tests). */
export function blockContextFor(flow: { name: string; caseTypeID: string; stages: { name: string }[] } | undefined, catalog: Pick<PegaCatalog, 'properties' | 'dataPages'>, onCase = true): BlockContext | undefined {
  if (!flow?.caseTypeID.trim()) return undefined;
  const classId = flow.caseTypeID.trim().toLowerCase();
  const fields = catalog.properties
    // Pages and lists are not single values a field can send (Pega rejects text there; the recorder skips them too).
    .filter(item => (item.caseTypeIds ?? []).some(id => id.toLowerCase() === classId) && isOwnProperty(item.id))
    // This case type's own Create form decides (another case type's form may show the same name differently).
    .map(item => ({ item, onForm: item.forms?.[classId] }))
    .filter(({ item, onForm }) => !/^(Page|Page List|region)$/i.test(onForm?.type || item.type) && onForm?.kind !== 'region')
    .map(({ item, onForm }) => ({ label: item.label || item.id, property: item.id, type: onForm?.type || item.type, options: onForm ? onForm.options ?? ((item.caseTypeIds ?? []).length <= 1 ? item.options : []) : item.options, form: !!onForm && !onForm.readOnly, ...(onForm?.kind ? { kind: onForm.kind } : {}) }));
  const list: CatalogDataPage | undefined = catalog.dataPages.find(page => page.className.toLowerCase() === classId && /list/i.test(page.structure) && page.fields.length > 0);
  if (!fields.length && !list) return undefined;
  return { caseType: flow.name, caseTypeId: flow.caseTypeID, fields, listPage: list ? { id: list.id, fields: list.fields } : undefined, stages: flow.stages.map(stage => stage.name).filter(Boolean), onCase };
}
/** A field part for a catalogue property: its own label, property, Pega type's part and picklist values. */
function fieldFor(field: BlockContext['fields'][number]): StudioNode {
  // The form's own part (TextArea, Dropdown…) when Connect read it, else the property type's.
  const typed = (field.kind as Kind | undefined) ?? kindForPegaType(field.type);
  // A choice list needs Pega's values: a picklist without them stays a plain input, never the part's sample choices.
  const kind = field.options.length ? (typed === 'input' ? 'select' : typed) : typed === 'select' || typed === 'radio' ? 'input' : typed;
  // As the recorder does (flow.ts): Pega's options or nothing (no sample placeholder), and the Pega type picks the input or date type.
  const made = node(kind, { text: field.label, name: field.label, property: field.property, detail: field.options.join('\n') });
  const type = kind === 'input' ? pegaInputType(field.type) : kind === 'date' ? pegaDateType(field.type) : '';
  return type ? { ...made, options: { ...made.options, type } } : made;
}
/** Up to `count` of the list page's fields, the case ID first, for a table's columns. */
function listColumns(page: NonNullable<BlockContext['listPage']>, count: number): string[] {
  const preferred = ['pyID', 'pyLabel', 'pyStatusWork', 'pxUpdateDateTime', 'pxCreateDateTime'].filter(id => page.fields.includes(id));
  return [...new Set([...preferred, ...page.fields])].slice(0, count);
}
const humanLabel = (property: string) => ({ pyID: 'Case ID', pyLabel: 'Title', pyStatusWork: 'Status', pxUpdateDateTime: 'Updated', pxCreateDateTime: 'Created' } as Record<string, string>)[property]
  ?? property.replace(/^p[xyz]/, '').replace(/([a-z])([A-Z])/g, '$1 $2');

type Props = Partial<Omit<StudioNode, 'id' | 'kind' | 'children'>>;
const node = (kind: Kind, props: Props = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });
const row = (columns: number, children: StudioNode[], props: Props = {}) => node('row', { columns, gap: 16, ...props }, children);
const card = (name: string, children: StudioNode[], props: Props = {}) => node('card', { name, padding: 24, gap: 16, ...props }, children);
const heading = (text: string, props: Props = {}) => node('heading', { text, ...props });
const text = (value: string, props: Props = {}) => node('text', { text: value, ...props });
const button = (label: string, variant = 'default', props: Props = {}) => node('button', { text: label, variant, ...props });

// One-hue tone shifts (no colour-to-colour gradients: see the look-hue-gradient check); white text passes WCAG AA on both ends.
const INDIGO = '#3730a3,#4338ca,135';

/** Case header lines ("Label | — | .Property") for the case type's first fields; samples without a case type. */
function headerLines(context: BlockContext | undefined): string[] {
  return (context?.fields ?? []).map(field => `${field.label} | — | .${field.property}`);
}

export const sections: Section[] = [
  {
    id: 'hero', title: 'Welcome hero', detail: 'Today’s focus and two calls to action on a tinted panel', group: 'Layout', accent: ['#3730a3', '#4338ca'],
    build: () => card('Welcome hero', [
      heading('Your work today'),
      text('You have 3 cases waiting for you and 1 is due today.', { tone: 'neutral' }),
      row(2, [button('Open my work', 'secondary'), button('Create a case', 'ghost')], { name: 'Actions', gap: 12 }),
    ], { gradient: INDIGO, color: '#ffffff', padding: 32 }),
  },
  {
    id: 'case-header', title: 'Case header', detail: 'Case ID, status, key facts and the life-cycle stages', group: 'Headers', accent: ['#0369a1', '#4338ca'],
    pegaAware: context => context.onCase,
    build: context => {
      const lines = headerLines(context);
      const summary = node('casesummary');
      const stages = node('stages', { value: 3 });
      if (!context?.onCase) return node('column', { name: 'Case header', gap: 12 }, [summary, stages]);
      const id = `${context.caseType.split(/\s+/).filter(word => /^[A-Za-z]/.test(word)).map(word => word[0]).join('').toUpperCase().slice(0, 3) || 'C'}-1001`;
      return node('column', { name: 'Case header', gap: 12 }, [
        { ...summary, text: `${context.caseType} | ${id} | New | 10`, detail: lines.length ? lines.slice(0, 3).join('\n') : `Stage | ${context.stages[0] ?? 'First stage'}\nCreated | Today\nCreated by | You` },
        context.stages.length ? { ...stages, detail: context.stages.join('\n'), value: 1 } : stages,
      ]);
    },
  },
  {
    id: 'kpis', title: 'KPI strip', detail: 'Four headline numbers with their trend', group: 'Insights', accent: ['#15803d', '#0f766e'],
    pegaAware: () => true,
    build: context => context ? row(context.listPage ? 2 : 1, [
      // Counts Pega's own lists: the signed-in person's assignments (D_pyMyWorkList) and the case type's cases (its list
      // data page); the sample number stays on the canvas, the exported app and Pega show the count.
      node('stat', { text: '12', detail: 'Assigned to me', options: { trend: 'flat', sparkline: false }, source: { dataPage: 'D_pyMyWorkList', parameters: '{}', fields: ['pxRefObjectInsName'], labels: [], limit: 500, aggregate: 'count' } }),
      ...(context.listPage ? [node('stat', { text: '128', detail: `${context.caseType} cases`, options: { trend: 'flat', sparkline: false }, source: { dataPage: context.listPage.id, parameters: '{}', fields: [listColumns(context.listPage, 1)[0]], labels: [], limit: 500, aggregate: 'count' as const } })] : []),
    ], { name: 'KPI strip' }) : row(4, [
      node('stat', { text: '128', detail: 'Open cases', options: { trend: 'up', sparkline: false } }),
      node('stat', { text: '342', detail: 'Resolved this week', options: { trend: 'up', sparkline: false } }),
      node('stat', { text: '2.4 days', detail: 'Average resolution', options: { trend: 'down', sparkline: false } }),
      node('stat', { text: '7', detail: 'At risk of SLA', options: { trend: 'flat', sparkline: false } }),
    ], { name: 'KPI strip' }),
  },
  {
    id: 'report', title: 'Report', detail: 'Chart beside a searchable table', group: 'Insights', accent: ['#0369a1', '#0e7490'],
    pegaAware: context => !!context.listPage,
    build: context => {
      if (!context?.listPage) return row(2, [card('Trend', [node('chart', { text: 'Cases per month' })]), card('Latest cases', [node('datatable', { text: 'Latest cases' })])], { name: 'Report' });
      const page = context.listPage;
      const columns = listColumns(page, 4);
      // The canvas sample speaks the list's own columns (the exported app and Pega show the rows).
      const sample = [columns.map(humanLabel).join(', '), ...[1, 2, 3].map(n => columns.map(column => column === 'pyID' ? `C-100${n}` : '—').join(', '))].join('\n');
      const table = node('datatable', { text: `${context.caseType} cases`, detail: sample, source: { dataPage: page.id, parameters: '{}', fields: columns, labels: columns.map(humanLabel), limit: 20, aggregate: 'count', action: 'open', linkColumn: 0 } });
      // A chart draws one bar per row from a number (StudioData Chart: no grouping), so it is offered only for a numeric
      // property of the case type that the list carries; otherwise the table takes the whole row.
      const amount = context.fields.find(field => isNumericType(field.type) && page.fields.includes(field.property));
      if (!amount) return card(`Latest ${context.caseType} cases`, [table], { name: 'Report' });
      const label = page.fields.includes('pyID') ? 'pyID' : columns.find(column => column !== amount.property) ?? columns[0];
      const chart = node('chart', { text: `${amount.label} per case`, source: { dataPage: page.id, parameters: '{}', fields: [label, amount.property], labels: [], limit: 20, aggregate: 'count' } });
      return row(2, [card(amount.label, [chart]), card(`Latest ${context.caseType} cases`, [table])], { name: 'Report' });
    },
  },
  {
    id: 'insight', title: 'Progress insight', detail: 'Progress ring with a short explanation', group: 'Layout', accent: ['#fdf2f8', '#eef2ff'],
    build: () => card('Progress insight', [
      row(2, [node('progressring', { text: 'Onboarding complete', value: 72 }), node('column', { name: 'Explanation', gap: 8 }, [heading('You’re nearly there'), text('Two documents and a signature are left before the account opens.', { tone: 'neutral' })])], { name: 'Ring and text' }),
    ], { gradient: '#fdf2f8,#eef2ff,135' }),
  },
  {
    id: 'approval', title: 'Approval panel', detail: 'What needs a decision, the facts, a comment and approve / reject', group: 'Work', accent: ['#c2410c', '#be185d'],
    build: () => card('Approval panel', [
      heading('Approval needed'),
      node('alert', { text: 'Above your approval limit', detail: 'This loan is £20,000 over your limit; a second approver will be added.', tone: 'amber' }),
      node('details', { text: 'Application' }),
      node('textarea', { text: 'Comment for the case worker', detail: 'Optional', property: 'ApprovalComment' }),
      row(3, [button('Approve'), button('Request information', 'outline'), button('Reject', 'destructive')], { name: 'Decision', gap: 12 }),
    ]),
  },
  {
    id: 'activity', title: 'Activity', detail: 'Case history beside the conversation feed', group: 'Work', accent: ['#4338ca', '#6d28d9'],
    pegaAware: context => context.onCase,
    // The history reads Pega's D_pyWorkHistory for the open case, as the exported app's case page does (appPageStarter).
    build: context => row(2, [card('History', [node('timeline', { text: 'Case history', ...(context?.onCase ? { source: { dataPage: 'D_pyWorkHistory', parameters: '{"CaseInstanceKey":"@P .pzInsKey"}', fields: ['pyMessageKey', 'pxTimeCreated'], labels: [], limit: 20, aggregate: 'count' as const } } : {}) })]), card('Conversation', [node('pulse')])], { name: 'Activity' }),
  },
  {
    id: 'documents', title: 'Document checklist', detail: 'Files on the case and an upload area', group: 'Work', accent: ['#0f766e', '#15803d'],
    build: () => card('Documents', [heading('Documents'), text('Upload what’s missing; we’ll check it within one working day.', { tone: 'neutral' }), node('attachments'), node('fileupload', { text: 'Add documents' })]),
  },
  {
    id: 'worklist', title: 'My work', detail: 'Task list with a search bar', group: 'Work', accent: ['#0369a1', '#0f766e'],
    build: () => card('My work', [heading('My work'), node('search', { text: 'Search my work' }), node('todo', { text: 'Assignments' })]),
  },
  {
    id: 'form-section', title: 'Details form', detail: 'A titled card with two columns of fields', group: 'Forms', accent: ['#6d28d9', '#4338ca'],
    pegaAware: context => context.fields.some(field => field.form),
    build: context => context?.fields.some(field => field.form) ? card('Details', [
      heading(`${context.caseType} details`),
      row(2, context.fields.filter(field => field.form).slice(0, 6).map(fieldFor), { name: 'Fields' }),
    ]) : card('Details', [
      heading('Your details'), text('We use these to contact you about this request.', { tone: 'neutral' }),
      row(2, [
        node('input', { text: 'Full name', detail: '', property: 'FullName', required: true }),
        node('input', { text: 'Email', detail: '', property: 'Email', required: true }),
        node('input', { text: 'Phone', detail: '', property: 'Phone' }),
        node('date', { text: 'Date of birth', property: 'DateOfBirth' }),
      ], { name: 'Fields' }),
    ]),
  },
  {
    id: 'onboarding', title: 'Guided steps', detail: 'Stepper, the current step and overall progress', group: 'Forms', accent: ['#0e7490', '#0369a1'],
    pegaAware: context => context.stages.length > 0,
    build: context => card('Guided steps', [node('stepper', { text: context?.stages.length ? `${context.caseType} stages` : 'Application steps', value: 2, ...(context?.stages.length ? { detail: context.stages.join('\n') } : {}) }), ...(context?.stages.length ? [heading(context.stages[Math.min(1, context.stages.length - 1)]), text(`Stage ${Math.min(2, context.stages.length)} of ${context.stages.length}.`, { tone: 'neutral' })] : [heading('Upload your documents'), text('Step 2 of 4. You can save and come back at any time.', { tone: 'neutral' })]), node('progress', { text: 'Application progress', value: 50 })]),
  },
  {
    id: 'feedback', title: 'Feedback', detail: 'Star rating, a comment and send', group: 'Layout', accent: ['#be185d', '#c2410c'],
    build: () => card('Feedback', [heading('How did we do?'), node('rating', { text: 'Your rating' }), node('textarea', { text: 'Tell us more', detail: 'Optional', property: 'FeedbackComment' }), button('Send feedback')]),
  },
  {
    id: 'quick-actions', title: 'Quick actions', detail: 'Shortcut tiles to common tasks', group: 'Layout', accent: ['#15803d', '#0e7490'],
    build: () => card('Quick actions', [heading('What would you like to do?'), node('quicklinks')]),
  },
  {
    id: 'contact', title: 'Contact card', detail: 'Person, role and key details', group: 'Layout', accent: ['#4338ca', '#0369a1'],
    build: () => card('Contact', [node('avatar', { text: 'Alex Morgan', detail: 'Relationship manager' }), node('details', { text: 'Contact details' }), row(2, [button('Message', 'secondary'), button('Schedule a call', 'outline')], { name: 'Actions', gap: 12 })]),
  },
  {
    id: 'empty', title: 'Empty state', detail: 'Friendly message with a next step', group: 'Layout', accent: ['#fdf2f8', '#eef2ff'],
    build: () => node('empty', { text: 'No cases yet', detail: 'When cases are assigned to you, they will appear here.' }),
  },
];
/** Areas of an App shell design, found by their container's name (App pages → App shell). */
// Header / Right pane are the Work Portal-style names (shell-templates.ts); Top bar / Right rail the older ones.
export const SHELL_AREAS = { top: /^(top bar|header)$/i, rail: /^(right rail|right pane)$/i };
/** The older names only: they count anywhere in a shell that is not the Work Portal frame. */
export const OLD_SHELL_AREAS = { top: /^top bar$/i, rail: /^right rail$/i };
export const sectionGroups = [...new Set(sections.map(section => section.group))];

/** Starter app pages for a case flow's exported app (FlowEditor → App pages), made only of studio sections, so the
 * user changes them like any design. Their Pega widgets show live data in the exported app: the case page's header,
 * stages, Pulse and attachments show the open case, its history timeline reads D_pyWorkHistory for the open case
 * ("@P .pzInsKey"), and the home page's to-do lists the signed-in user's work. */
export function appPageStarter(page: 'home' | 'casePage' | 'shell', flowName: string, fields: { label: string; property: string }[] = [], flow: { stages?: string[]; steps?: string[] } = {}): StudioNode {
  const build = (id: string) => sections.find(section => section.id === id)!.build();
  // The canvas samples speak the case type's language, never the sections' generic loan example: its name, an ID with
  // its initials, its own stages and steps (all replaced by the open case's values in the exported app).
  const id = `${flowName.split(/\s+/).filter(Boolean).map(word => word[0]).join('').toUpperCase().slice(0, 3) || 'C'}-1001`;
  const stages = (flow.stages ?? []).filter(Boolean);
  const steps = (flow.steps ?? []).filter(Boolean);
  const tasks = steps.length ? steps.slice(0, 3).map((step, index) => `${step} | ${id} · ${flowName} | ${index ? 'Next' : 'Today'}`).join('\n') : `Open task | ${id} · ${flowName} | Today`;
  const withTasks = (item: StudioNode): StudioNode => ({ ...item, ...(item.kind === 'todo' ? { detail: tasks } : {}), children: item.children.map(withTasks) });
  // The App shell is the Work Portal frame (shell-templates.ts), the same one Insert → App shells starts.
  if (page === 'shell') return shellTemplates[0].build(flowName, []);
  if (page === 'home') {
    return node('column', { name: 'Home', gap: 20 }, [
      node('column', { name: 'Welcome', gap: 4 }, [heading('My work'), text(`Your open ${flowName} tasks, most urgent first.`, { tone: 'neutral' })]),
      // The page already has the heading, and the App shell's top bar the search: the card keeps the list only.
      (card => ({ ...card, children: card.children.filter(child => child.kind !== 'heading' && child.kind !== 'search') }))(withTasks(build('worklist'))),
    ]);
  }
  const activity = build('activity');
  const history = activity.children[0]?.children.find(child => child.kind === 'timeline');
  if (history) history.source = { dataPage: 'D_pyWorkHistory', parameters: '{"CaseInstanceKey":"@P .pzInsKey"}', fields: ['pyMessageKey', 'pxTimeCreated'], labels: [], limit: 20, aggregate: 'count' };
  // The case type's own properties (known after Connect to Pega) in the header and a Details card, each naming its
  // property, so the exported app shows the case's values; without them the samples stay for the user to edit.
  const header = build('case-header');
  const lines = fields.map(field => `${field.label} | — | .${field.property.replace(/^\./, '')}`);
  header.children[0] = { ...header.children[0], text: `${flowName} | ${id} | New | 10`, detail: lines.length ? lines.slice(0, 3).join('\n') : `Stage | ${stages[0] ?? 'First stage'}\nCreated | Today\nCreated by | You` };
  header.children[1] = { ...header.children[1], detail: stages.length ? stages.join('\n') : 'Create\nReview\nResolve', value: 1 };
  const details = lines.length ? [card('Details', [node('details', { text: '', detail: lines.join('\n') })])] : [];
  // Tags without a Pega property are the case's own tags in an exported app; Related cases lists linked cases.
  const links = row(2, [card('Tags', [node('tags', { text: 'Case tags', detail: 'priority\nfollow-up' })]), card('Related cases', [node('relatedcases')])], { name: 'Tags and related cases' });
  const neutral = (item: StudioNode): StudioNode => ({
    ...item,
    ...(item.kind === 'pulse' ? { detail: `Sam Lee | Can you check the details before it moves on? | 2h ago\nPriya Shah | Done, it all looks right. | 1h ago` } : {}),
    ...(item.kind === 'attachments' ? { detail: 'Notes.pdf | 120 KB | Sam Lee\nPhoto.jpg | 1.4 MB | Priya Shah' } : {}),
    children: item.children.map(neutral),
  });
  return node('column', { name: 'Case page', gap: 20 }, [header, ...details, card('Waiting on this case', [node('todo', { text: 'Open tasks', detail: tasks })]), neutral(activity), neutral(build('documents')), links]);
}

