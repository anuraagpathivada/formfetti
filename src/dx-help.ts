// Plain-language help for the DX API explorer (Data → API explorer): what an endpoint is for and what each parameter
// means, in two registers: "In plain words" for product people, "Technical" for developers, plus a link to Pega's
// documentation. Pure data, shared by the explorer and its tests.

export const PEGA_DX_DOCS = 'https://academy.pega.com/topic/constellation-dx-api/v2';
export const PEGA_DX_DOCS_LABEL = 'Pega Academy: The Constellation DX API';

export interface Choice {
  value: string;
  /** What you get, in plain words. */
  plain: string;
}

export interface ParamHelp {
  /** What it is, in plain words. */
  plain: string;
  /** Why you would set it, and how it changes the answer. */
  why: string;
  /** What to type (with an example). */
  give: string;
  /** For developers. */
  technical: string;
  /** Fixed values Pega accepts here, each explained; the explorer offers them as a list. */
  choices?: Choice[];
  /** What Pega uses when it is left empty. */
  fallback?: string;
  docs?: string;
}

export interface EndpointHelp {
  /** What it does, in plain words. */
  plain: string;
  /** When you would use it. */
  when: string;
  /** What comes back, in plain words. */
  returns: string;
  /** For developers. */
  technical: string;
  docs?: string;
  /** Help for this endpoint's parameters, where it differs from the shared help below. */
  params?: Record<string, Partial<ParamHelp>>;
}

const withDocs = <T extends { docs?: string }>(entries: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, { docs: PEGA_DX_DOCS, ...value }]));

// Shared wording, so the same idea is explained the same way everywhere.
const ETAG = 'You need the case\'s current version (its eTag, a stamp Pega gives with every case answer): the explorer sends the last one it saw. If someone changed the case in the meantime, Pega refuses with "conflict" and you open the case again.';
const ETAG_TECH = 'Requires If-Match with the case eTag from the last case/assignment response (412/409 on a stale one); the new eTag comes back in the etag response header.';
const ACTION_BODY = 'Body: { content: { <Property>: value, … }, pageInstructions: [ … ] }. content holds simple field values by property name (embedded pages as nested objects); pageInstructions change lists and pages (APPEND, DELETE, UPDATE, REPLACE with a listIndex/target).';
const NOT_SERVED_26 = 'Pega 26.1 does not answer this one (404).';

const VIEW_NONE: Choice = { value: 'none', plain: 'Data only: the case\'s fields, status and next steps, no screen design. The smallest, fastest answer.' };
const VIEW_FORM: Choice = { value: 'form', plain: 'Data plus just the form of this action: the fields someone fills in, as Pega lays them out.' };
const VIEW_PAGE: Choice = { value: 'page', plain: 'Data plus the whole page around it (header, tabs, widgets), as the Work Portal shows it. The biggest answer.' };
const BOOL = (yes: string, no: string): Choice[] => [{ value: 'true', plain: yes }, { value: 'false', plain: no }];

/** Parameters shared by many endpoints. */
export const paramHelp: Record<string, ParamHelp> = withDocs<ParamHelp>({
  // ---- Path parameters ----
  caseID: {
    plain: 'Which case: its full key, not only the short number you see on screen.',
    why: 'Pega looks the case up by this key. With only the short number (RC-44) it usually answers "Case not found".',
    give: 'The case class and its number, e.g. "O9KX-DIYRECIP-WORK RC-44". You find it as ID in any case answer, or in the pzInsKey column of your worklist (D_pyMyWorkList).',
    technical: 'Path parameter: the case\'s pzInsKey, URL-encoded (the explorer encodes it). caseInfo.ID of a case response; businessID is the short one.',
  },
  caseTypeID: {
    plain: 'Which kind of case: the case type, such as Recipe Capture.',
    why: 'Pega needs to know which kind of case you mean before it can show or start one.',
    give: 'The case type\'s class name, e.g. "O9KX-DIYRecip-Work-RecipeCapture". Copy it from the ID column of "List case types".',
    technical: 'Path parameter: the case type ID (its Work- class), as returned in casetypes[].ID.',
  },
  actionID: {
    plain: 'Which action: the named thing you want to do, such as "Edit details" or "Enter Recipe Details".',
    why: 'Each action has its own form and its own rules, so Pega needs its name.',
    give: 'The action\'s ID (not its label), e.g. "pyUpdateCaseDetails" for Edit details, or the step\'s flow action such as "EnterRecipeDetails". Find them in availableActions or in an assignment\'s actions.',
    technical: 'Path parameter: the flow action rule name (Rule-Obj-FlowAction), as in caseInfo.availableActions[].ID or assignments[].actions[].ID.',
  },
  viewID: {
    plain: 'Which screen design (view) to use.',
    why: 'A case or record has several views (details, edit, summary). This picks the one you want.',
    give: 'The view\'s name, e.g. "pyDetails" for a case, "pyEdit" for a data record.',
    technical: 'Path parameter: the Rule-UI-View name, resolved on the case or data class.',
  },
  stageID: {
    plain: 'Which stage of the case life cycle, such as Recipe Validation.',
    why: 'Pega moves the case to exactly this stage.',
    give: 'The stage ID, not its label, e.g. "PRIM2" for a primary stage or "ALT1" for an alternate one. "Stages of the case" lists them.',
    technical: 'Path parameter: the stage ID from cases/{caseID}/stages (stages[].ID).',
  },
  attachmentID: {
    plain: 'Which attachment (file or link) on a case.',
    why: 'Pega fetches or removes exactly this attachment.',
    give: 'The attachment\'s ID from "Attachments of a case", e.g. "LINK-ATTACHMENT O9KX-DIYRECIP-WORK RC-44!…".',
    technical: 'Path parameter: attachments[].ID from cases/{caseID}/attachments (the Link-Attachment key), URL-encoded.',
  },
  followerID: {
    plain: 'Which person to stop following the case.',
    why: 'Pega removes exactly this person from the case\'s followers.',
    give: 'The person\'s operator ID, e.g. "DemoUser" (as in the followers list).',
    technical: 'Path parameter: the operator ID (followers[].ID; D_OperatorID .pyUserIdentifier).',
  },
  relatedCaseID: {
    plain: 'Which related case to unlink.',
    why: 'Pega removes the link to exactly this case; the case itself stays.',
    give: 'The related case\'s full key, e.g. "O9KX-DIYRECIP-WORK RC-41", as in the related cases list.',
    technical: 'Path parameter: the full case key, as in relatedCases[].links.delete.',
  },
  tagID: {
    plain: 'Which tag to take off the case.',
    why: 'Pega removes the tag by its key. With the tag\'s name it answers "OK" but keeps the tag.',
    give: 'The tagKey from "Tags on a case", not the visible name.',
    technical: 'Path parameter: tagsList[].tagKey from cases/{caseID}/tags. The tag name returns 200 and changes nothing.',
  },
  participantID: {
    plain: 'Which participant (a person in a role on the case, such as the customer).',
    why: 'Pega reads, changes or removes exactly this participant.',
    give: 'The participant\'s ID, which is its role ID, e.g. "Customer".',
    technical: 'Path parameter: the participant ID from cases/{caseID}/participants; Pega uses the role ID.',
  },
  participantRoleID: {
    plain: 'Which role people can have on the case, such as Customer or Owner.',
    why: 'Pega answers with that role and the form to fill in for it.',
    give: 'The role ID from "Participant roles", e.g. "Customer".',
    technical: 'Path parameter: participant_roles[].ID.',
  },
  assignmentID: {
    plain: 'Which piece of work: a step someone has to do on a case.',
    why: 'Pega opens or submits exactly this step.',
    give: 'The assignment\'s full key, e.g. "ASSIGN-WORKLIST O9KX-DIYRECIP-WORK RC-44!RECIPEINTAKE_FLOW". Find it in a case answer (assignments[].ID) or the worklist (D_pyMyWorkList).',
    technical: 'Path parameter: the assignment pzInsKey (Assign-Worklist or Assign-WorkBasket), URL-encoded. Pega can reuse the same ID for the next step of the same flow.',
  },
  stepID: {
    plain: 'Which screen of a multi-screen step to go to.',
    why: 'Some steps have several screens with Back/Next; this jumps to one of them.',
    give: 'The step ID from the assignment\'s navigation, e.g. "AssignmentSF1".',
    technical: 'Path parameter: uiResources.navigation steps[].ID of a screen-flow assignment.',
  },
  dataViewID: {
    plain: 'Which data page: a named list or record Pega can deliver, such as the list of recipes.',
    why: 'Pega fetches (or saves) the data through exactly this data page.',
    give: 'Its name, starting with D_, e.g. "D_RecipeList" or "D_pyMyWorkList".',
    technical: 'Path parameter: the Rule-Declare-Pages name of a data page exposed to the DX API.',
  },
  messageID: {
    plain: 'Which Pulse message (a post in the case\'s conversation).',
    why: 'Pega opens, changes, deletes or likes exactly this message.',
    give: 'The message ID from the messages list, e.g. "PEGASOCIAL M-1".',
    technical: 'Path parameter: messages[].ID (Pega-Social key), URL-encoded.',
  },
  portalName: {
    plain: 'Which portal: the whole app screen people sign in to, such as the Work Portal.',
    why: 'Pega answers with that portal\'s menu and pages.',
    give: 'The name of the portal rule (ask your Pega developer, or see App Studio → Channels → the portal\'s name).',
    technical: 'Path parameter: the Rule-Portal name (Constellation portal).',
  },
  componentKey: {
    plain: 'Which published component (a custom screen part uploaded to Pega).',
    why: 'Pega sends the component\'s code as it serves it to the browser.',
    give: 'The component name with ".js", e.g. "Studio_Forms_RecipeCaptureForm.js".',
    technical: 'Path parameter: the DX component key (<Org>_<Library>_<Name>) plus .js.',
  },

  // ---- Query parameters ----
  viewType: {
    plain: 'How much of the screen design comes back together with the case data.',
    why: 'Choose "none" when you only need the data (your own screen, a report, a check): the answer is much smaller and faster. Choose "page" when you want to draw the case the way Pega\'s portal does.',
    give: 'Pick one from the list, or leave it empty.',
    technical: 'Query parameter. Controls whether uiResources (view metadata, resolved components, context data) is in the response; data.caseInfo is always there.',
    choices: [
      { value: 'none', plain: 'Data only: the case\'s fields, status, stage, assignments and actions. No screen design.' },
      { value: 'page', plain: 'Data plus the full case page: header, tabs and widgets, as the Work Portal shows it. The biggest answer.' },
    ],
    fallback: 'page',
  },
  pageName: {
    plain: 'Which page design to send back when the view type includes the screen design.',
    why: 'Only matters with view type "page". Pega sends the case\'s standard page unless your application uses another top-level page for it.',
    give: 'Usually leave it empty. If your app has its own case page, its name, e.g. "pyDetails".',
    technical: 'Query parameter: the name of the top-level View rule to resolve. Pega\'s default top-level page in Constellation is pyDetails.',
    fallback: 'pyDetails',
  },
  originChannel: {
    plain: 'Where the request says it comes from: the web, a mobile app, and so on.',
    why: 'Pega can keep a different version of a rule for a channel (for example a shorter form on mobile). Saying the channel lets Pega pick that version. If your app has no channel-specific rules, the answer is the same either way.',
    give: 'Leave it empty, or "Web" / "Mobile" if your application has rules circumstanced by channel.',
    technical: 'The request\'s origin, which Pega uses to pick circumstanced rules. Pega documents it as the x-origin-channel header; the studio sends it as a query parameter here.',
  },
  refreshFor: {
    plain: 'Which field just changed, so Pega knows what to update on the form.',
    why: 'Forms can react to a change (show other fields, fill in values). Naming the field lets Pega run just the reactions for it.',
    give: 'The changed field\'s property, with its leading dot, e.g. ".CuisineType". Leave empty to refresh the whole form.',
    technical: 'Query parameter: the property reference that triggered refresh-on-change; Pega runs the refresh actions (data transforms, when rules) configured for it.',
  },
  includeThumbnails: {
    plain: 'Whether to send small preview pictures of image attachments.',
    why: 'Handy for a gallery. Leave it off for a quick list: thumbnails make the answer much bigger.',
    give: 'Pick true or false.',
    technical: 'Query parameter (boolean): adds base64 thumbnails for image attachments.',
    choices: BOOL('Include a small preview of each picture.', 'Names and details only.'),
    fallback: 'false',
  },
  appendUniqueIdToFileName: {
    plain: 'Whether Pega adds a unique number to the uploaded file\'s name.',
    why: 'Stops two uploads with the same name (photo.jpg) from being confused.',
    give: 'Pick true or false.',
    technical: 'Query parameter (boolean): Pega appends a unique suffix to the stored file name.',
    choices: BOOL('Add a unique number to the name.', 'Keep the name exactly as uploaded.'),
  },
  type: {
    plain: 'Which kind of attachment you are asking about: files or links.',
    why: 'A person can be allowed to add files but not links (or the other way round), with different categories for each.',
    give: 'Pick File or URL, or leave empty for both.',
    technical: 'Query parameter: attachment type filter for the categories list.',
    choices: [
      { value: 'File', plain: 'Categories for uploaded files.' },
      { value: 'URL', plain: 'Categories for web links.' },
    ],
  },
  dataViewParameters: {
    plain: 'The inputs a data page needs, such as which record or which customer.',
    why: 'Some data pages answer differently per input (one recipe, one customer). Without the inputs Pega cannot pick the data.',
    give: 'A JSON object, e.g. {"pyGUID":"5c1f…"} for one recipe. Leave empty when the data page has no parameters.',
    technical: 'Query parameter: a JSON object of the data page parameters (URL-encoded by the explorer). data_views/{ID}/metadata lists the parameters.',
  },
  filterBy: {
    plain: 'What to filter the messages by.',
    why: 'Pulse messages belong to something (usually a case). This says that you are filtering by that.',
    give: 'Pick "context".',
    technical: 'Query parameter: filter type for the Pulse feed; "context" with filterFor = a case key gives that case\'s feed.',
    choices: [{ value: 'context', plain: 'Messages of one case (or other item), named in filterFor.' }],
  },
  filterFor: {
    plain: 'Whose messages: the case you want the conversation of.',
    why: 'Pega sends only the messages posted on this case.',
    give: 'The case\'s full key, e.g. "O9KX-DIYRECIP-WORK RC-44".',
    technical: 'Query parameter: the context key (case pzInsKey) for filterBy=context.',
  },
  context: {
    plain: 'Which case the mention is for.',
    why: 'Pega suggests the people (or cases) that make sense on this case.',
    give: 'The case\'s full key, e.g. "O9KX-DIYRECIP-WORK RC-44".',
    technical: 'Query parameter: the context key (case pzInsKey) of the message being written.',
  },
  mentionsType: {
    plain: 'What kind of thing to mention: people or cases.',
    why: 'Pega searches only that kind.',
    give: 'Pick Users or Cases. Use the type, not its label ("User" is refused).',
    technical: 'Query parameter: a type from mention_types (type, not label; the label gives 400).',
    choices: [
      { value: 'Users', plain: 'People you can mention with @.' },
      { value: 'Cases', plain: 'Cases you can mention.' },
    ],
  },
  searchFor: {
    plain: 'What you have typed so far after the @.',
    why: 'Pega returns the people (or cases) whose name matches.',
    give: 'A few letters of the name, e.g. "Dem".',
    technical: 'Query parameter: search text matched against the mention captions.',
  },
  listSize: {
    plain: 'How many suggestions to send back at most.',
    why: 'Keeps the suggestion list short.',
    give: 'A number, e.g. 5.',
    technical: 'Query parameter (integer): maximum number of results.',
  },
});

const actionView: Partial<ParamHelp> = {
  plain: 'How much of the screen design comes back with this action.',
  why: 'Choose "form" to get the fields to fill in (what you need to draw the action yourself); "page" for the whole page around it.',
  give: 'Pick one from the list.',
  technical: 'Query parameter: uiResources with the action\'s view ("form") or the full page ("page"); data.caseInfo is always there.',
  choices: [VIEW_FORM, VIEW_PAGE],
  fallback: undefined,
};
const submitView: Partial<ParamHelp> = {
  plain: 'How much screen design comes back after the submit.',
  why: 'Choose "none" when your own screen draws the next step: the answer is small. Choose "form" or "page" to get the next step\'s form straight away.',
  give: 'Pick one from the list; "none" is usual.',
  technical: 'Query parameter: controls uiResources in the response; the case data (and nextAssignmentInfo for assignments) is always there.',
  choices: [VIEW_NONE, VIEW_FORM, VIEW_PAGE],
  fallback: undefined,
};
const caseAction = (example: string): Partial<ParamHelp> => ({
  plain: 'Which case-wide action: something you can do on the case at any time, outside the normal steps.',
  give: `The action ID from the case's availableActions, e.g. ${example}.`,
});
const stepAction: Partial<ParamHelp> = {
  plain: 'Which action of this step: usually the step\'s own form.',
  give: 'The action ID from the assignment\'s actions, e.g. "EnterRecipeDetails". For an approval step, "Approve" or "Reject" style actions.',
};
const savable: Partial<ParamHelp> = {
  plain: 'Which savable data page: the one Pega uses to look up and save one record.',
  give: 'Its name, e.g. "D_Recipe" (one recipe), not a list page such as D_RecipeList.',
  technical: 'Path parameter: a savable lookup data page (with a save plan).',
};
const recordKeys: Partial<ParamHelp> = {
  plain: 'The key of the record to delete.',
  why: 'Pega deletes exactly the record these keys name.',
  give: 'A JSON object with the record\'s keys, e.g. {"pyGUID":"5c1f…"}.',
  technical: 'Query parameter: JSON object of the savable data page\'s key parameters.',
};

/** What each endpoint is for, in plain words and for developers. */
export const endpointHelp: Record<string, EndpointHelp> = withDocs<EndpointHelp>({
  // ---- Case types ----
  'casetypes.list': {
    plain: 'Lists the kinds of cases you are allowed to start, such as Recipe Capture.',
    when: 'Find the case type ID before creating a case, or show a "New" menu in your own app.',
    returns: 'Each case type with its ID and name, and the action that starts it.',
    technical: 'GET casetypes. 200: { applicationIsConstellation, caseTypes: [{ ID, name, links: { create } }] }. Only case types the operator may create are listed.',
  },
  'casetypes.get': {
    plain: `Would give one case type with its start form. ${NOT_SERVED_26} Pega 25.1 does not either.`,
    when: 'Do not use it: open the start form with "Case type action" (action Create) instead, or create the case and open its first step.',
    returns: 'Nothing useful: Pega answers "not found".',
    technical: 'GET casetypes/{caseTypeID}: 404 on Infinity 25.1 and 26.1. In Constellation the create form is GET casetypes/{ID}/actions/Create, or the first assignment after POST cases.',
  },
  'casetypes.action': {
    plain: 'Gives the start form of a case type: the fields someone fills in to create a case.',
    when: 'Draw your own "new case" screen, or check which fields a case starts with.',
    returns: 'The form\'s design (fields, labels, layout) and any default values.',
    technical: 'GET casetypes/{caseTypeID}/actions/{actionID}. Use actionID Create; 200 with data.caseInfo.content defaults and uiResources (the create view).',
    params: { actionID: { plain: 'Which start action of the case type.', give: 'Usually "Create".' } },
  },

  // ---- Cases ----
  'cases.create': {
    plain: 'Starts a new case of a given kind, optionally with some values already filled in.',
    when: 'Your own app starts a case (a "New recipe" button), or you need a test case such as RC-45.',
    returns: 'The new case (its ID, status, stage) and the first step someone has to do, plus the case\'s version (eTag) for later changes.',
    technical: 'POST cases. Body: { caseTypeID, content: { <Property>: value }, parentCaseID? } (content only for fields the create view allows). 201: { ID, data: { caseInfo }, nextAssignmentInfo, uiResources? }, etag header.',
    params: { viewType: { plain: 'How much screen design comes back with the new case.', why: 'Choose "none" if you only need the new case ID; "form" or "page" to get the first step\'s screen at once.', choices: [VIEW_NONE, VIEW_FORM, VIEW_PAGE], fallback: undefined } },
  },
  'cases.get': {
    plain: 'Opens one case and gives back everything you are allowed to see about it.',
    when: 'Show a case in your own app, check where a case is (status, stage), or find the step someone has to work on next.',
    returns: 'The case\'s data and status, the stage it is in, its open assignments (with who has them) and the actions you can take, plus the screen design when the view type asks for it. The answer also carries the case\'s version (eTag): you need it later to change the case.',
    technical: 'GET /api/application/v2/cases/{caseID}. 200: { data: { caseInfo: { ID, businessID, status, stageLabel, content, assignments[], availableActions[] … } }, uiResources? }. The etag response header is the case version for If-Match on PATCH/stage calls. 404 when the key is wrong or the case is outside your access. content only holds the properties of the case\'s default view; read others through an action (e.g. pyUpdateCaseDetails) or the case type\'s list data page.',
  },
  'cases.delete': {
    plain: 'Deletes a case, but only while it is still being created (before it was submitted the first time).',
    when: 'Clean up a case someone started by mistake or a test case that never got past its first screen.',
    returns: 'Nothing but a confirmation. A case that is past its create stage is refused.',
    technical: 'DELETE cases/{caseID}. Only allowed in the create stage; afterwards resolve or withdraw the case instead (e.g. move it to an alternate stage).',
  },
  'cases.history': {
    plain: `Would give the audit history of a case. ${NOT_SERVED_26} Use the data page D_pyWorkHistory instead.`,
    when: 'Do not use it on 26.1: query D_pyWorkHistory with "Query a data page" and the case key as a parameter.',
    returns: 'On 26.1: "not found".',
    technical: 'GET cases/{caseID}/history: 404 on Infinity 26.1. Use data_views/D_pyWorkHistory with dataViewParameters { CaseInstanceKey: <pzInsKey> }.',
  },

  // ---- Case views & actions ----
  'cases.view': {
    plain: 'Shows one named screen design of a case, filled with the case\'s values.',
    when: 'Draw a part of the case (its details, a summary tab) in your own app, or read properties the default view leaves out.',
    returns: 'The view\'s design and the case values it shows.',
    technical: 'GET cases/{caseID}/views/{viewID}. 200: { data: { caseInfo }, uiResources: { root, resources: { views } } }. Also the reliable way to read a view\'s current config (template, region children).',
  },
  'cases.view.refresh': {
    plain: 'Asks Pega to redraw a case screen with values you changed but have not saved yet.',
    when: 'A field on a case view changed and other fields depend on it (show/hide, computed values).',
    returns: 'The view again, updated for your changes. Nothing is saved.',
    technical: `PATCH cases/{caseID}/views/{viewID}/refresh. ${ACTION_BODY} ${ETAG_TECH}`,
  },
  'cases.action': {
    plain: 'Opens the form of a case-wide action, such as "Edit details", with the case\'s current values.',
    when: 'Draw the form yourself before saving, or read properties that the case\'s default view leaves out.',
    returns: 'The action\'s form (fields, labels, rules) filled with the case values, plus the eTag to save with.',
    technical: 'GET cases/{caseID}/actions/{actionID}. 200: { data: { caseInfo: { content } }, uiResources }, etag header. Example: pyUpdateCaseDetails?viewType=form returns the Edit details fields and their values.',
    params: { viewType: actionView, actionID: caseAction('"pyUpdateCaseDetails" (Edit details)') },
  },
  'cases.action.perform': {
    plain: 'Submits a case-wide action with the values someone entered, for example saving "Edit details".',
    when: 'Save changes to a case outside its normal steps.',
    returns: `The updated case and its new version. ${ETAG}`,
    technical: `PATCH cases/{caseID}/actions/{actionID}. ${ACTION_BODY} Send only changed values. ${ETAG_TECH} 422 with validationMessages when a field fails a check.`,
    params: { viewType: submitView, actionID: caseAction('"pyUpdateCaseDetails"') },
  },
  'cases.action.refresh': {
    plain: 'Asks Pega to update a case action\'s form after a field changed, without saving.',
    when: 'A field on the form changed and others depend on it (shown/hidden, filled in automatically).',
    returns: 'The form again with updated values and visibility. Nothing is saved.',
    technical: `PATCH cases/{caseID}/actions/{actionID}/refresh?refreshFor=<property>. ${ACTION_BODY} ${ETAG_TECH}`,
    params: { actionID: caseAction('"pyUpdateCaseDetails"') },
  },
  'cases.action.recalculate': {
    plain: 'Asks Pega to work out calculated fields (totals, derived values) on a case action\'s form, without saving.',
    when: 'Show a total or other computed value while someone is still typing.',
    returns: 'The calculated values. Nothing is saved.',
    technical: `PATCH cases/{caseID}/actions/{actionID}/recalculate. ${ACTION_BODY} Plus calculations: { fields: [{ field, context }], whens: [{ name, context }] }; fields may only name calculated (declare expression) properties, anything else gives a 500 Execution error. ${ETAG_TECH}`,
    params: { actionID: caseAction('"pyUpdateCaseDetails"') },
  },

  // ---- Stages ----
  'cases.stages': {
    plain: 'Lists the stages of a case\'s life cycle and which ones it has passed.',
    when: 'Draw a stage bar (chevrons) or find a stage ID to move the case to.',
    returns: 'Each stage with its ID, name, type (primary or alternate) and whether it is done, current or still to come.',
    technical: 'GET cases/{caseID}/stages. 200: { stages: [{ ID, name, type, visited_status … }] }.',
  },
  'cases.stages.next': {
    plain: 'Moves the case on to its next stage.',
    when: 'Push a case forward when the current stage has nothing left to do.',
    returns: `The case in its new stage. ${ETAG}`,
    technical: `POST cases/{caseID}/stages/next. ${ETAG_TECH} The operator needs the case type's change-stage privilege.`,
  },
  'cases.stages.jump': {
    plain: 'Moves the case straight to a chosen stage, also to an alternate one (such as a rejection stage).',
    when: 'Send a case back, close it through a rejection stage, or skip ahead.',
    returns: `The case in that stage. ${ETAG}`,
    technical: `PUT cases/{caseID}/stages/{stageID}. ${ETAG_TECH} Needs the change-stage privilege. Used to close test cases via an alternate stage (e.g. ALT3 → Resolved-Rejected).`,
  },

  // ---- Attachments ----
  'attachments.list': {
    plain: 'Lists the files and links attached to a case.',
    when: 'Show a case\'s documents, or find an attachment ID to download or delete.',
    returns: 'Each attachment with its ID, name, type (file or link), category, who added it and when.',
    technical: 'GET cases/{caseID}/attachments. 200: { attachments: [{ ID, name, type, category, createdBy, createTime, links … }] }.',
  },
  'attachments.link': {
    plain: 'Adds files (uploaded first) or web links to a case.',
    when: 'Second half of attaching a file: after "Upload a file", link it to the case. Or attach a web link directly.',
    returns: 'A confirmation; the attachments then show up in the case\'s list.',
    technical: 'POST cases/{caseID}/attachments. Body: { attachments: [{ type: "File", category, ID: <temporary ID from attachments/upload> } | { type: "URL", category: "URL", url, name }] }.',
  },
  'attachments.upload': {
    plain: 'Uploads a file to Pega so it can be attached to a case.',
    when: 'First half of attaching a file; then use "Attach uploaded files" with the ID you get back.',
    returns: 'A temporary ID for the file. It is not on any case until you link it.',
    technical: 'POST attachments/upload, multipart/form-data with the file in field "content". 201: { ID } (temporary, expires if not linked). Large files are refused by the server\'s size limit.',
  },
  'attachments.get': {
    plain: 'Downloads one attachment.',
    when: 'Open or save a file from a case.',
    returns: 'The file\'s contents. Files come back as base64 text (letters and digits that encode the bytes), which your app turns back into the file.',
    technical: 'GET attachments/{attachmentID}. A File attachment is returned as base64 text, not raw bytes; a URL attachment returns its link.',
  },
  'attachments.delete': {
    plain: 'Removes an attachment from its case.',
    when: 'Take off a wrong or outdated file or link.',
    returns: 'A confirmation.',
    technical: 'DELETE attachments/{attachmentID}. Subject to the category\'s delete permission.',
  },
  'attachments.categories': {
    plain: 'Lists the attachment categories (such as "Recipe photo") you may use on a case.',
    when: 'Fill a category picker before an upload, or check whether a person may attach at all.',
    returns: 'Each category with its ID, name and whether you may add to it.',
    technical: 'GET cases/{caseID}/attachment_categories. 200: { attachment_categories: [{ ID, name, canCreate … }] }. (cases/{ID}/attachments/categories is 404.)',
  },

  // ---- Followers ----
  'followers.list': {
    plain: 'Lists the people who follow a case (they get told about changes).',
    when: 'Show who is watching a case, or check whether you follow it.',
    returns: 'Each follower with name, operator ID and email; an empty answer when nobody follows.',
    technical: 'GET cases/{caseID}/followers. 200: { followers: [{ name, ID, email }] }, or {} when there are none.',
  },
  'followers.add': {
    plain: 'Makes people follow a case.',
    when: 'A "Follow" button, or adding a colleague who should be kept informed.',
    returns: 'A confirmation per person.',
    technical: 'POST cases/{caseID}/followers. Body: { users: [{ ID: <operator ID, e.g. DemoUser> }] } (D_OperatorID .pyUserIdentifier).',
  },
  'followers.remove': {
    plain: 'Stops a person following a case.',
    when: 'An "Unfollow" button.',
    returns: 'A confirmation.',
    technical: 'DELETE cases/{caseID}/followers/{followerID}; followerID is the operator ID.',
  },

  // ---- Related cases ----
  'related.list': {
    plain: 'Lists the cases linked to this one.',
    when: 'Show "Related cases" on a case page.',
    returns: 'Each related case with its ID, name, case type and when it was created (no status); an empty answer when there are none.',
    technical: 'GET cases/{caseID}/related_cases. 200: { relatedCases: [{ ID, name, caseTypeLabel, createTime, links: { open, delete } }] }, or {} when empty.',
  },
  'related.add': {
    plain: 'Links other cases to this one.',
    when: 'Connect cases that belong together (a recipe and its shared copy).',
    returns: 'A result per case. Pega links only case types that are set up to be related; otherwise that case\'s result says "Case type is not related".',
    technical: 'POST cases/{caseID}/related_cases. Body: { cases: [{ ID: <full case key> }] }. 207 Multi-Status with a result per case. Allowed pairs are set in App Studio: case type → Settings → Related case types.',
  },
  'related.remove': {
    plain: 'Unlinks a related case. Both cases stay; only the link goes.',
    when: 'Remove a link made by mistake.',
    returns: 'A confirmation.',
    technical: 'DELETE cases/{caseID}/related_cases/{relatedCaseID}; relatedCaseID is the full case key, as in links.delete of the list.',
  },

  // ---- Tags ----
  'tags.list': {
    plain: 'Lists the tags (short labels such as "urgent") on a case.',
    when: 'Show tags, or find a tag\'s key before removing it.',
    returns: 'Each tag with its name and its key.',
    technical: 'GET cases/{caseID}/tags. 200: { tagsList: [{ tagName, tagKey }] }.',
  },
  'tags.add': {
    plain: 'Adds tags to a case. A tag cannot contain spaces.',
    when: 'Label a case so people can find or group it.',
    returns: 'A result per tag; a name with a space is refused ("Couldn\'t add tag.").',
    technical: 'POST cases/{caseID}/tags. Body: { tags: [{ Name }] }. 207 Multi-Status, one result per tag. Replace spaces (e.g. with hyphens) first.',
  },
  'tags.remove': {
    plain: 'Takes a tag off a case, using the tag\'s key.',
    when: 'Remove a label that no longer applies.',
    returns: 'A confirmation. Careful: with the tag\'s name instead of its key Pega also says OK but keeps the tag.',
    technical: 'DELETE cases/{caseID}/tags/{tagID}; tagID = tagKey from the list. The tag name returns 200 and is a no-op.',
  },

  // ---- Participants ----
  'participants.list': {
    plain: 'Lists the people with a role on a case, such as the customer or the owner.',
    when: 'Show who is involved in a case.',
    returns: 'Each participant with their role and contact details.',
    technical: 'GET cases/{caseID}/participants. The list is in data.content.pyParticipants; the participant ID is the role ID.',
  },
  'participants.get': {
    plain: 'Opens one participant\'s details.',
    when: 'Show or edit one person\'s contact details on a case.',
    returns: 'The participant\'s details and the form to edit them.',
    technical: 'GET cases/{caseID}/participants/{participantID} (participantID = role ID). Returns content and the role\'s view.',
  },
  'participants.add': {
    plain: 'Adds a person to a case in a role, such as the customer.',
    when: 'Record who a case is for or who else is involved.',
    returns: `The case with the new participant. ${ETAG}`,
    technical: `POST cases/{caseID}/participants. Body: { participantRoleID, content: { pyFirstName, pyEmail1 … } } (use made-up test data such as demo@example.com). ${ETAG_TECH} Without If-Match: 400 ifMatchHeader.`,
  },
  'participants.update': {
    plain: 'Changes a participant\'s details, such as their email address.',
    when: 'Correct contact details of someone on a case.',
    returns: `The updated participant. ${ETAG}`,
    technical: `PATCH cases/{caseID}/participants/{participantID}. Body: { content: { <property>: value } } with only the changed values. ${ETAG_TECH}`,
  },
  'participants.remove': {
    plain: 'Takes a person off a case.',
    when: 'Someone is no longer involved.',
    returns: `A confirmation. ${ETAG}`,
    technical: `DELETE cases/{caseID}/participants/{participantID}. ${ETAG_TECH}`,
  },
  'participants.roles': {
    plain: 'Lists the roles people can have on this kind of case.',
    when: 'Fill a role picker before adding a participant.',
    returns: 'Each role with its ID and name.',
    technical: 'GET cases/{caseID}/participant_roles. 200: { participant_roles: [{ ID, name }] }.',
  },
  'participants.role': {
    plain: 'Opens one role and the form to fill in for a person in that role.',
    when: 'Draw an "Add participant" form.',
    returns: 'The role and its form design.',
    technical: 'GET cases/{caseID}/participant_roles/{participantRoleID}. Returns the role\'s view in uiResources.',
  },

  // ---- Assignments ----
  'assignments.get': {
    plain: 'Opens one step someone has to do, with its form.',
    when: 'Draw a step in your own app (the worklist item someone clicked).',
    returns: 'The step, the case it belongs to, the actions you can take, and the step\'s form, plus the case\'s eTag for submitting.',
    technical: 'GET assignments/{assignmentID}. 200: { data: { caseInfo }, uiResources }, etag header. Do not send viewType=none here: Pega answers 400 pyInvalidValue; leave it empty or use form/page.',
    params: { viewType: { ...actionView, why: 'Leave it empty or choose "form"/"page". "none" is refused here (400).' } },
  },
  'assignments.action': {
    plain: 'Opens the form of one action of a step, such as "Enter Recipe Details".',
    when: 'Draw the step\'s form yourself.',
    returns: 'The form\'s fields, labels and rules filled with the case values, plus the eTag to submit with.',
    technical: 'GET assignments/{assignmentID}/actions/{actionID}?viewType=form. 200: { data: { caseInfo: { content } }, uiResources }, etag header.',
    params: { viewType: actionView, actionID: stepAction },
  },
  'assignments.action.perform': {
    plain: 'Submits a step with the values someone entered, so the case moves on.',
    when: 'The "Submit" (or Approve/Reject) button of a step in your own app.',
    returns: `The updated case and what comes next (the next step, if it is yours). ${ETAG}`,
    technical: `PATCH assignments/{assignmentID}/actions/{actionID}. ${ACTION_BODY} Approvals send pyApprovalResult. ${ETAG_TECH} 200: { data: { caseInfo }, nextAssignmentInfo? }; 422 with validationMessages when a field fails a check; 423 when the case is locked by another session.`,
    params: { viewType: submitView, actionID: stepAction },
  },
  'assignments.action.refresh': {
    plain: 'Asks Pega to update a step\'s form after a field changed, without submitting.',
    when: 'A field changed and others depend on it (shown/hidden, filled in automatically).',
    returns: 'The form again with updated values and visibility. Nothing is saved.',
    technical: `PATCH assignments/{assignmentID}/actions/{actionID}/refresh?refreshFor=<property>. ${ACTION_BODY} ${ETAG_TECH}`,
    params: { actionID: stepAction },
  },
  'assignments.action.save': {
    plain: 'Saves what someone typed into a step so far, without submitting it.',
    when: 'A "Save for later" button: the person comes back and finishes the step.',
    returns: `A confirmation; the step stays open with the saved values. ${ETAG}`,
    technical: `PATCH assignments/{assignmentID}/actions/{actionID}/save. ${ACTION_BODY} ${ETAG_TECH} No validation, no flow movement.`,
    params: { actionID: stepAction },
  },
  'assignments.action.recalculate': {
    plain: 'Asks Pega to work out calculated fields (totals, derived values) on a step\'s form, without saving.',
    when: 'Show a computed value while someone is still filling in the step.',
    returns: 'The calculated values. Nothing is saved.',
    technical: `PATCH assignments/{assignmentID}/actions/{actionID}/recalculate. ${ACTION_BODY} Plus calculations: { fields, whens }; fields may only name calculated (declare expression) properties, anything else gives a 500 Execution error. ${ETAG_TECH}`,
    params: { actionID: stepAction },
  },
  'assignments.navigation': {
    plain: 'Jumps to another screen of a step that has several screens (Back/Next).',
    when: 'A "Back" button or a clickable step list inside a multi-screen step.',
    returns: `That screen with the values so far. Jumping to the screen you are already on is refused. ${ETAG}`,
    technical: `PATCH assignments/{assignmentID}/navigation_steps/{stepID}. ${ACTION_BODY} Step IDs come from uiResources.navigation (AssignmentSF1…); the current step gives 409 Error_Jump_To_Same_Step. ${ETAG_TECH}`,
  },

  // ---- Data views ----
  'dataviews.query': {
    plain: 'Asks a data page for rows: pick the columns, filter, sort and page through them, like a small report.',
    when: 'Fill a table or chart, search records, or read your worklist (D_pyMyWorkList) or the recipe list (D_RecipeList).',
    returns: 'The matching rows (only the columns you asked for), and paging details.',
    technical: 'POST data_views/{dataViewID}. Body: { dataViewParameters, query: { select: [{ field }], filter: { filterConditions: { F1: { lhs: { field }, comparator, rhs: { value } } }, logic: "F1" }, sortBy? }, paging: { pageNumber, pageSize }, useExtendedTimeout }. 200: { data: [rows], pageNumber, pageSize, fetchDateTime }. Only queryable (list) data pages.',
  },
  'dataviews.count': {
    plain: 'Counts how many rows a data page query would return, without sending them.',
    when: 'Show a number ("12 open recipes") or a page count.',
    returns: 'The number of matching rows.',
    technical: 'POST data_views/{dataViewID}/count. Body: { dataViewParameters, query: { filter } }. 200: { totalCount } or { resultCount, hasMoreResults }.',
  },
  'dataviews.metadata': {
    plain: 'Describes a data page: its columns, their types, the inputs it needs and whether it can be filtered.',
    when: 'Before binding a table or chart: find the column names and parameters.',
    returns: 'The fields (name, type, label), parameters and what the data page supports.',
    technical: 'GET data_views/{dataViewID}/metadata. 200: { name, className, isQueryable, isSearchable, parameters[], fields[] … }.',
  },
  'dataobjects.list': {
    plain: 'Lists the application\'s data objects and case types, each with the list data page Pega uses for it by default.',
    when: 'Find the data page that lists a case type\'s cases or a data object\'s records, instead of guessing its name.',
    returns: 'Each object\'s class, ID, default list data page and whether that page can be filtered.',
    technical: 'GET data_objects. 200: { dataObjects: [{ classID, dataObjectID, defaultListDataView, isDefaultListDataViewQueryable and a metadata link }] }.',
  },
  'dataviews.get': {
    plain: 'Reads a data page as a whole, for example one record by its key.',
    when: 'Data pages that hold one record (a page, not a list) cannot be queried: read them with this.',
    returns: 'The data page\'s content.',
    technical: 'GET data_views/{dataViewID}?dataViewParameters=<JSON>. Needed for page-type data pages; list pages return { data: [rows] }.',
  },
  'dataviews.update': {
    plain: 'An older way to save data through a data page. Pega 26.1 refuses it (405); use "Update a data record" instead.',
    when: 'Do not use it on 26.1.',
    returns: 'On 26.1: "method not allowed", even for a data page that can save.',
    technical: 'PATCH data_views/{dataViewID}: 405 on Infinity 26.1. Constellation saves data records through data/{dataViewID} (dataobjects.*).',
  },
  'dataobjects.view': {
    plain: 'Opens one data record (such as one recipe) in a screen design, ready to edit.',
    when: 'Before editing a data record in your own app: get the record and its form.',
    returns: 'The record\'s values and the form\'s design.',
    technical: 'POST data_views/{dataViewID}/views/{viewID}. Body: { dataViewParameters: { <key>: value } }. dataViewID is the lookup data page (e.g. D_Recipe), viewID e.g. pyEdit. What Constellation calls before editing a data object.',
    params: { dataViewID: savable, viewID: { give: 'Usually "pyEdit".' } },
  },
  'dataobjects.create': {
    plain: 'Creates a new data record (such as a new recipe in a reference list).',
    when: 'An "Add" button for reference data.',
    returns: 'The saved record.',
    technical: 'POST data/{dataViewID}. Body: { data: { <Property>: value }, pageInstructions: [] }. The data page must be savable; the operator needs edit rights on the data class.',
    params: { dataViewID: savable },
  },
  'dataobjects.update': {
    plain: 'Changes some fields of a data record. The record\'s key goes with the values.',
    when: 'Edit reference data from your own app.',
    returns: 'The saved record. Data records have no eTag. Someone without edit rights on that data gets an error ("lockInfo is null").',
    technical: 'PATCH data/{dataViewID}. Body: { data: { <key>: value, <changed fields> }, pageInstructions: [] }. 200 with responseData, no eTag. Without edit rights on the data class: 500 "lockInfo is null".',
    params: { dataViewID: savable },
  },
  'dataobjects.replace': {
    plain: 'Replaces a data record as a whole with the values you send.',
    when: 'Overwrite a record completely (fields you leave out are cleared).',
    returns: 'The saved record.',
    technical: 'PUT data/{dataViewID}. Body: { data: { <key>, <all fields> }, pageInstructions: [] }. Same rights as update.',
    params: { dataViewID: savable },
  },
  'dataobjects.delete': {
    plain: 'Deletes a data record, named by its key.',
    when: 'Remove reference data that is no longer needed.',
    returns: 'A confirmation.',
    technical: 'DELETE data/{dataViewID}?dataViewParameters=<JSON keys>. The data page must be savable with delete support.',
    params: { dataViewID: savable, dataViewParameters: recordKeys },
  },

  // ---- Messages (Pulse) ----
  'messages.list': {
    plain: 'Gives the conversation (Pulse) on a case: messages, replies and likes.',
    when: 'Show the case\'s feed in your own app.',
    returns: 'The number of messages and each message with its text, author, time, replies, likes (and whether you liked it).',
    technical: 'GET messages?filterBy=context&filterFor=<case key>. 200: { entryCount, messages: [{ ID, message, postedBy, postedTime, replies[], likeCount, likedByMe, isEdited … }] }. pyIsDeleteEnabled does not tell who may delete.',
  },
  'messages.post': {
    plain: 'Posts a message to a case\'s conversation. Mention someone by writing @ and their operator ID.',
    when: 'A comment box on a case.',
    returns: 'The new message.',
    technical: 'POST messages. Body: { context: <case key>, message }. The case key must be in context; a contextID field is ignored and the message lands in no feed. "@<mentionsID>" in the text becomes a mention.',
  },
  'messages.get': {
    plain: 'Opens one message.',
    when: 'Refresh a single message after a change.',
    returns: 'The message with its replies and likes.',
    technical: 'GET messages/{messageID}.',
  },
  'messages.edit': {
    plain: 'Changes the text of your own message or reply. Pega marks it as edited.',
    when: 'An "Edit" button on your own message.',
    returns: 'The changed message; the feed then shows the new text as edited.',
    technical: 'PUT messages/{messageID}. Body: { message }. The list then shows isEdited true.',
  },
  'messages.delete': {
    plain: 'Deletes a message. Only the person who posted it can delete it.',
    when: 'A "Delete" button on your own message.',
    returns: 'A confirmation; someone else\'s message is refused.',
    technical: 'DELETE messages/{messageID}. 403 for anyone but the author. The list\'s pyIsDeleteEnabled is false even for the author, so decide by author yourself.',
  },
  'messages.reply': {
    plain: 'Replies to a message in a case\'s conversation.',
    when: 'A "Reply" button under a message.',
    returns: 'The reply; it then shows under its parent message in the feed.',
    technical: 'POST messages. Body: { context: <parent message ID>, parentMessageId: <parent message ID>, message }. Replies come back nested in the parent\'s replies in messages.list.',
  },
  'messages.like': {
    plain: 'Likes a message or reply.',
    when: 'A "Like" button.',
    returns: 'A confirmation; the feed then shows the new like count and that you liked it.',
    technical: 'POST messages/{messageID}/likes (what Constellation itself calls); messages.list reports likedByMe / likeCount.',
  },
  'messages.unlike': {
    plain: 'Takes back your like.',
    when: 'Clicking "Like" again.',
    returns: 'A confirmation.',
    technical: 'DELETE messages/{messageID}/likes.',
  },
  'mentions.types': {
    plain: 'Lists what you can mention with @ in a message: people, cases.',
    when: 'Before searching for someone to mention.',
    returns: 'Each kind with its type and label, e.g. type "Users", label "User".',
    technical: 'GET mention_types. 200: [{ type: "Users", label: "User" }, { type: "Cases", label: "Case" }]. Use type, not label, in mentions.',
  },
  'mentions.search': {
    plain: 'Finds people (or cases) to mention while someone types after @.',
    when: 'The suggestion list under a comment box.',
    returns: 'Matching people with their ID and display name. Put "@" plus that ID in the message text to mention them.',
    technical: 'GET mentions?context=<case key>&mentionsType=Users&searchFor=<text>&listSize=5. 200: [{ mentionsID, caption }]. A message mentions by "@<mentionsID>"; other markups are not recognised.',
  },

  // ---- Portals ----
  'portals.get': {
    plain: 'Gives the setup of a portal: its menu and pages, as you are allowed to see them.',
    when: 'Build your own app shell or menu that follows Pega\'s portal.',
    returns: 'The portal\'s menu items, pages and settings.',
    technical: 'GET portals/{portalName}. 200: { data, uiResources } with the portal\'s navigation and page views.',
  },
  'components.get': {
    plain: 'Downloads a published custom component as Pega serves it to browsers.',
    when: 'Check that Pega has the latest version of a component you published.',
    returns: 'The component\'s JavaScript code.',
    technical: 'GET components/{componentKey}.js (e.g. Studio_Forms_RecipeCaptureForm.js). Browsers cache it by the ?v= stamp, which Pega keeps across republishes.',
  },
});

/** The help for one parameter of one endpoint (endpoint-specific text wins), or null when there is none yet. */
export function helpFor(endpointId: string, param: string): ParamHelp | null {
  const shared = paramHelp[param];
  const own = endpointHelp[endpointId]?.params?.[param];
  if (!shared && !own) return null;
  return { ...shared, ...own } as ParamHelp;
}
