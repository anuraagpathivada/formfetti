/**
 * Typed Pega DX API v2 surface (Infinity 25.1.x, `/prweb/api/application/v2/...`) on top of a connected `PegaClient`.
 *
 * Entry point:
 *   const client = new PegaClient(config); await client.authenticate();
 *   const dx = new DxApi(client);
 *   const created = await dx.createCase({ caseTypeID: 'ORG-App-Work-Loan', content: { Amount: 10 } });
 *   const info = caseInfoOf(created.data, created.eTag);
 *   await dx.performAssignmentAction(info.assignments[0].id, info.assignments[0].actions[0].id, { content }, created.eTag);
 *
 * Typed methods resolve to a `DxResponse` (data + eTag + headers) and throw `PegaError` (with `details`) on HTTP errors.
 * `dx.call(endpointId, ...)` drives any entry of `dxEndpoints` generically and never throws on HTTP errors (API explorer).
 * Endpoints checked against a live server carry a `verified` note (26.1.1, 2026-11-13); the rest an `uncertain` one.
 */
import { PegaError, dxErrorDetails, parseFields, toPegaError } from './pega.ts';
import type { DxRequestInit, DxResponse, PegaClient, PegaField, Query } from './pega.ts';

export { PegaClient, PegaError, describeDxError, dxErrorDetails, toPegaError, withQuery } from './pega.ts';
export type { DxErrorDetail, DxRequestInit, DxResponse, Query, QueryValue } from './pega.ts';

// ---------------------------------------------------------------------------------------------------------------
// Response / request shapes (loose: Pega adds fields between releases)

/** `none` = data only, `form` = the action's form view, `page` = full case page (use with `pageName`). */
export type ViewType = 'none' | 'form' | 'page';
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface DxActionRef { ID: string; name?: string; type?: string; links?: Record<string, unknown>; [key: string]: unknown }
export interface DxAssignmentRef {
  ID: string; name?: string; processID?: string; processName?: string; canPerform?: boolean | string; isMultiStep?: boolean | string;
  urgency?: string | number; instructions?: string; assigneeInfo?: { ID?: string; name?: string; type?: string };
  actions?: DxActionRef[]; [key: string]: unknown;
}
export interface DxStageRef { ID: string; name?: string; type?: string; visited_status?: string; entryTime?: string; [key: string]: unknown }
export interface DxCaseInfoRaw {
  ID?: string; businessID?: string; caseTypeID?: string; caseTypeName?: string; name?: string; status?: string; urgency?: string | number;
  stageID?: string; stageLabel?: string; stages?: DxStageRef[]; assignments?: DxAssignmentRef[]; availableActions?: DxActionRef[];
  availableProcesses?: DxActionRef[]; content?: Record<string, unknown>; owner?: string; createTime?: string; createdBy?: string;
  lastUpdateTime?: string; lastUpdatedBy?: string; parentCaseInfo?: { ID?: string }; [key: string]: unknown;
}
export interface DxUiResources {
  root?: any; resources?: { views?: Record<string, any>; fields?: Record<string, any[]>; datapages?: Record<string, any>; [key: string]: unknown };
  actionButtons?: { main?: DxButton[]; secondary?: DxButton[] }; navigation?: any; context_data?: any; [key: string]: unknown;
}
export interface DxButton { name: string; jsAction: string; actionID?: string; links?: unknown }
/** Body of case / assignment / action responses. */
export interface DxCaseResponse {
  data?: { caseInfo?: DxCaseInfoRaw; [key: string]: unknown };
  uiResources?: DxUiResources;
  nextAssignmentInfo?: { ID?: string; className?: string; context?: string };
  nextPageInfo?: { pageName?: string; context?: string };
  confirmationNote?: string;
  [key: string]: unknown;
}
export interface DxCaseTypesResponse { applicationCaseTypes?: { ID: string; name: string; links?: unknown }[]; caseTypes?: { ID: string; name: string }[]; [key: string]: unknown }
/** Body for case/assignment action submit, refresh and save. */
export interface DxActionBody { content?: Record<string, unknown>; pageInstructions?: DxPageInstruction[]; attachments?: DxAttachmentLink[]; [key: string]: unknown }
/** Embedded page / page-list edits, e.g. `{ instruction: 'APPEND', target: '.Addresses', content: {...} }`. */
export interface DxPageInstruction { instruction: 'UPDATE' | 'REPLACE' | 'DELETE' | 'APPEND' | 'INSERT' | 'MOVE' | 'ADD' | 'REMOVE' | string; target: string; listIndex?: number; content?: Record<string, unknown>; [key: string]: unknown }
export interface DxAttachmentLink { type: 'File' | 'URL'; category?: string; ID?: string; url?: string; name?: string; [key: string]: unknown }
export interface CreateCaseInput {
  caseTypeID: string;
  content?: Record<string, unknown>;
  parentCaseID?: string;
  /** Starting process (when the case type has several). */
  processID?: string;
  pageInstructions?: DxPageInstruction[];
  attachments?: DxAttachmentLink[];
  viewType?: ViewType;
  pageName?: string;
}
export interface ViewOptions { viewType?: ViewType; pageName?: string; originChannel?: string }

// Data views
export interface DvField { field: string; [key: string]: unknown }
export interface DvCondition { lhs: { field: string }; comparator: DvComparator | string; rhs?: { value?: unknown; field?: string }; ignoreCase?: boolean }
export type DvComparator = 'EQ' | 'NEQ' | 'GT' | 'GTE' | 'LT' | 'LTE' | 'IN' | 'NOT_IN' | 'CONTAINS' | 'NOT_CONTAINS' | 'STARTS_WITH' | 'NOT_STARTS_WITH' | 'ENDS_WITH' | 'NOT_ENDS_WITH' | 'IS_NULL' | 'IS_NOT_NULL' | 'IS_TRUE' | 'IS_FALSE';
export interface DvFilter { filterConditions: Record<string, DvCondition>; logic: string }
export interface DvSort { field: string; type?: 'ASC' | 'DESC' }
export interface DvPaging { pageNumber?: number; pageSize?: number; maxResultsToFetch?: number }
export interface DataViewQuery {
  /** Data page parameters. */
  parameters?: Record<string, unknown>;
  /** Field names or `{ field }` objects; omitted = all fields of the data page. */
  select?: (string | DvField)[];
  filter?: DvFilter;
  sortBy?: DvSort[];
  distinctResultsOnly?: boolean;
  aggregations?: Record<string, { field: string; summaryFunction: string }>;
  paging?: DvPaging;
  useExtendedTimeout?: boolean;
}
export interface DataViewResult { data?: Record<string, unknown>[] | Record<string, unknown>; pageNumber?: number; pageSize?: number; resultCount?: number; totalCount?: number; hasMoreResults?: boolean; fetchDateTime?: string; [key: string]: unknown }
export interface DataViewCount { resultCount?: number; totalCount?: number; hasMoreResults?: boolean; [key: string]: unknown }
export interface NormalizedTable { columns: string[]; rows: Record<string, unknown>[]; total?: number; hasMore?: boolean }

// ---------------------------------------------------------------------------------------------------------------
// Endpoint catalogue (for an API explorer UI)

export interface DxEndpoint {
  id: string;
  group: 'Case types' | 'Cases' | 'Case views & actions' | 'Stages' | 'Attachments' | 'Followers' | 'Related cases' | 'Tags' | 'Participants' | 'Assignments' | 'Data views' | 'Messages' | 'Portals';
  method: HttpMethod;
  /** Relative to `/api/application/v2/`, with `{placeholders}` for path parameters. */
  path: string;
  summary: string;
  /** Example JSON body. */
  body?: unknown;
  /** Supported query parameter names. */
  query?: string[];
  /** Send the latest case eTag as If-Match. */
  needsETag?: boolean;
  /** Body is multipart/form-data (attachment upload). */
  multipart?: boolean;
  /** Present when the path/body is not verified against a live 25.1.3 server; explains what is unsure. */
  uncertain?: string;
  /** What a live server confirmed (server version, required headers, response shape). */
  verified?: string;
}

const view = ['viewType', 'pageName', 'originChannel'];
const actionBody = { content: { FirstName: 'Ada' }, pageInstructions: [] };
export const dxEndpoints: readonly DxEndpoint[] = [
  { id: 'casetypes.list', group: 'Case types', method: 'GET', path: 'casetypes', summary: 'List the case types the operator can create' },
  { id: 'casetypes.get', group: 'Case types', method: 'GET', path: 'casetypes/{caseTypeID}', summary: 'Case type with its create view (uiResources)', verified: 'Not served: 404 on Infinity 25.1 and 26.1.1. In Constellation the create form is the first assignment after POST cases, or casetypes.action with Create.' },
  { id: 'casetypes.action', group: 'Case types', method: 'GET', path: 'casetypes/{caseTypeID}/actions/{actionID}', summary: 'Case type action (create flow) view', verified: 'GET …/actions/Create returns the create view on 26.1.1.' },

  { id: 'cases.create', group: 'Cases', method: 'POST', path: 'cases', summary: 'Create a case', query: view, body: { caseTypeID: 'ORG-App-Work-Loan', content: { Amount: 1000 }, parentCaseID: '' } },
  { id: 'cases.get', group: 'Cases', method: 'GET', path: 'cases/{caseID}', summary: 'Case details (caseInfo, assignments, actions) and its view', query: view },
  { id: 'cases.delete', group: 'Cases', method: 'DELETE', path: 'cases/{caseID}', summary: 'Delete a case that is still in its create stage' },
  { id: 'cases.history', group: 'Cases', method: 'GET', path: 'cases/{caseID}/history', summary: 'Audit history of a case (not served by Infinity 26.1: use data view D_pyWorkHistory)', verified: 'Not served: 404 on Infinity 26.1.1; getCaseHistory uses the D_pyWorkHistory data view instead.' },

  { id: 'cases.view', group: 'Case views & actions', method: 'GET', path: 'cases/{caseID}/views/{viewID}', summary: 'A named view of the case (e.g. pyDetails)' },
  { id: 'cases.view.refresh', group: 'Case views & actions', method: 'PATCH', path: 'cases/{caseID}/views/{viewID}/refresh', summary: 'Re-evaluate a case view with pending changes', body: actionBody, needsETag: true },
  { id: 'cases.action', group: 'Case views & actions', method: 'GET', path: 'cases/{caseID}/actions/{actionID}', summary: 'Case-wide (optional) action and its form', query: ['viewType'] },
  { id: 'cases.action.perform', group: 'Case views & actions', method: 'PATCH', path: 'cases/{caseID}/actions/{actionID}', summary: 'Submit a case-wide action', query: ['viewType', 'originChannel'], body: actionBody, needsETag: true },
  { id: 'cases.action.refresh', group: 'Case views & actions', method: 'PATCH', path: 'cases/{caseID}/actions/{actionID}/refresh', summary: 'Refresh a case action form (refresh-on-change)', query: ['refreshFor'], body: actionBody, needsETag: true },
  { id: 'cases.action.recalculate', group: 'Case views & actions', method: 'PATCH', path: 'cases/{caseID}/actions/{actionID}/recalculate', summary: 'Recalculate calculated fields of a case action form', body: { ...actionBody, calculations: { fields: [], whens: [] } }, needsETag: true, verified: 'Verified on 26.1.1 (pyUpdateCaseDetails). `calculations.fields` may only name calculated (declare expression) properties; any other property gives a 500 Execution error.' },

  { id: 'cases.stages', group: 'Stages', method: 'GET', path: 'cases/{caseID}/stages', summary: 'Stages of the case with visit status' },
  { id: 'cases.stages.next', group: 'Stages', method: 'POST', path: 'cases/{caseID}/stages/next', summary: 'Move the case to the next stage', needsETag: true, verified: 'POST verified on 26.1.1 (Recipe Intake → Recipe Validation); needs the case-level "change stage" privilege.' },
  { id: 'cases.stages.jump', group: 'Stages', method: 'PUT', path: 'cases/{caseID}/stages/{stageID}', summary: 'Jump the case to a given stage', needsETag: true, verified: 'PUT verified on 26.1.1 (moved a case into an alternate stage); needs the "change stage" privilege.' },

  { id: 'attachments.list', group: 'Attachments', method: 'GET', path: 'cases/{caseID}/attachments', summary: 'Attachments of a case', query: ['includeThumbnails'] },
  { id: 'attachments.link', group: 'Attachments', method: 'POST', path: 'cases/{caseID}/attachments', summary: 'Attach uploaded files or URLs to a case', body: { attachments: [{ type: 'File', category: 'File', ID: '<temporary ID from attachments.upload>' }, { type: 'URL', category: 'URL', url: 'https://example.com', name: 'Link' }] } },
  { id: 'attachments.upload', group: 'Attachments', method: 'POST', path: 'attachments/upload', summary: 'Upload a file (multipart field "content"); returns a temporary attachment ID', multipart: true, query: ['appendUniqueIdToFileName'] },
  { id: 'attachments.get', group: 'Attachments', method: 'GET', path: 'attachments/{attachmentID}', summary: 'Download an attachment', verified: 'A File attachment comes back as base64 text (verified on 26.1.1).' },
  { id: 'attachments.delete', group: 'Attachments', method: 'DELETE', path: 'attachments/{attachmentID}', summary: 'Delete an attachment' },
  { id: 'attachments.categories', group: 'Attachments', method: 'GET', path: 'cases/{caseID}/attachment_categories', summary: 'Attachment categories the operator may use on the case', query: ['type'], verified: 'Verified on 26.1.1 → { attachment_categories: [{ ID, name, canCreate… }] }; cases/{caseID}/attachments/categories is 404.' },

  { id: 'followers.list', group: 'Followers', method: 'GET', path: 'cases/{caseID}/followers', summary: 'Followers of a case', verified: 'Verified on 26.1.1 (2026-11-15): { followers: [{ name, ID, email }] }, or {} when nobody follows.' },
  { id: 'followers.add', group: 'Followers', method: 'POST', path: 'cases/{caseID}/followers', summary: 'Add followers', body: { users: [{ ID: 'operator@example.com' }] }, verified: 'Verified on 26.1.1 (2026-11-15): ID is the operator ID (D_OperatorID .pyUserIdentifier).' },
  { id: 'followers.remove', group: 'Followers', method: 'DELETE', path: 'cases/{caseID}/followers/{followerID}', summary: 'Remove a follower', verified: 'Verified on 26.1.1 (2026-11-15): followerID is the operator ID.' },

  { id: 'related.list', group: 'Related cases', method: 'GET', path: 'cases/{caseID}/related_cases', summary: 'Related cases', verified: 'Verified on 26.1.1 (2026-11-15): {} when there are none; otherwise relatedCases with ID, name, caseTypeLabel, createTime and links (open, delete), no status.' },
  { id: 'related.add', group: 'Related cases', method: 'POST', path: 'cases/{caseID}/related_cases', summary: 'Relate cases', body: { cases: [{ ID: 'ORG-APP-WORK L-1002' }] }, verified: 'Verified on 26.1.1 (2026-11-15): answers 207 with a result per case; Pega relates only case types set up for it in the case type settings, otherwise the result carries "Case type is not related". Set up in App Studio: case type → Settings → Related case types (verified relating RC-41 to RC-44 after adding Recipe Capture there).' },
  { id: 'related.remove', group: 'Related cases', method: 'DELETE', path: 'cases/{caseID}/related_cases/{relatedCaseID}', summary: 'Remove a related case', verified: 'Verified on 26.1.1 (2026-11-15): the relatedCaseID is the full case key, as in the list\'s links.delete.' },

  { id: 'tags.list', group: 'Tags', method: 'GET', path: 'cases/{caseID}/tags', summary: 'Tags on a case', verified: 'Verified on 26.1.1 (2026-11-15): { tagsList: [{ tagName, tagKey }] }.' },
  { id: 'tags.add', group: 'Tags', method: 'POST', path: 'cases/{caseID}/tags', summary: 'Add tags', body: { tags: [{ Name: 'urgent' }] }, verified: 'Verified on 26.1.1 (2026-11-15): answers 207 with a result per tag; a name with a space is refused ("Couldn\'t add tag.").' },
  { id: 'tags.remove', group: 'Tags', method: 'DELETE', path: 'cases/{caseID}/tags/{tagID}', summary: 'Remove a tag', verified: 'Verified on 26.1.1 (2026-11-15): tagID is the tagKey from tags.list; with the tag name Pega answers 200 and keeps the tag.' },

  { id: 'participants.list', group: 'Participants', method: 'GET', path: 'cases/{caseID}/participants', summary: 'Participants of a case' },
  { id: 'participants.get', group: 'Participants', method: 'GET', path: 'cases/{caseID}/participants/{participantID}', summary: 'One participant' },
  { id: 'participants.add', group: 'Participants', method: 'POST', path: 'cases/{caseID}/participants', summary: 'Add a participant', body: { content: { pyFirstName: 'Ada', pyEmail1: 'ada@example.com' }, participantRoleID: 'Customer' }, needsETag: true, verified: 'Verified on 26.1.1; If-Match required (400 ifMatchHeader without). The participant ID is the role ID (e.g. Customer).' },
  { id: 'participants.update', group: 'Participants', method: 'PATCH', path: 'cases/{caseID}/participants/{participantID}', summary: 'Update a participant', body: { content: { pyEmail1: 'ada@example.com' } }, needsETag: true, verified: 'Verified on 26.1.1; If-Match required.' },
  { id: 'participants.remove', group: 'Participants', method: 'DELETE', path: 'cases/{caseID}/participants/{participantID}', summary: 'Remove a participant', needsETag: true, verified: 'Verified on 26.1.1; If-Match required.' },
  { id: 'participants.roles', group: 'Participants', method: 'GET', path: 'cases/{caseID}/participant_roles', summary: 'Participant roles of the case type' },
  { id: 'participants.role', group: 'Participants', method: 'GET', path: 'cases/{caseID}/participant_roles/{participantRoleID}', summary: 'One participant role and its view' },

  { id: 'assignments.get', group: 'Assignments', method: 'GET', path: 'assignments/{assignmentID}', summary: 'Assignment with its default action form', query: view },
  { id: 'assignments.action', group: 'Assignments', method: 'GET', path: 'assignments/{assignmentID}/actions/{actionID}', summary: 'Assignment action form', query: ['viewType'] },
  { id: 'assignments.action.perform', group: 'Assignments', method: 'PATCH', path: 'assignments/{assignmentID}/actions/{actionID}', summary: 'Submit an assignment action', query: ['viewType', 'originChannel'], body: actionBody, needsETag: true },
  { id: 'assignments.action.refresh', group: 'Assignments', method: 'PATCH', path: 'assignments/{assignmentID}/actions/{actionID}/refresh', summary: 'Refresh an assignment form (refresh-on-change)', query: ['refreshFor'], body: actionBody, needsETag: true },
  { id: 'assignments.action.save', group: 'Assignments', method: 'PATCH', path: 'assignments/{assignmentID}/actions/{actionID}/save', summary: 'Save the assignment form for later', body: actionBody, needsETag: true },
  { id: 'assignments.action.recalculate', group: 'Assignments', method: 'PATCH', path: 'assignments/{assignmentID}/actions/{actionID}/recalculate', summary: 'Recalculate calculated fields of an assignment form', body: { ...actionBody, calculations: { fields: [], whens: [] } }, needsETag: true, verified: 'Verified on 26.1.1. `calculations.fields` may only name calculated (declare expression) properties; any other property gives a 500 Execution error.' },
  { id: 'assignments.navigation', group: 'Assignments', method: 'PATCH', path: 'assignments/{assignmentID}/navigation_steps/{stepID}', summary: 'Jump to a step of a multi-step (screen flow) assignment', body: actionBody, needsETag: true, verified: 'Verified on 26.1.1 with step IDs from uiResources.navigation (AssignmentSF1…); jumping to the current step gives 409 Error_Jump_To_Same_Step.' },

  { id: 'dataviews.query', group: 'Data views', method: 'POST', path: 'data_views/{dataViewID}', summary: 'Query a data page (select, filter, sort, paging)', body: { dataViewParameters: {}, query: { select: [{ field: 'pyID' }], filter: { filterConditions: { F1: { lhs: { field: 'pyStatusWork' }, comparator: 'EQ', rhs: { value: 'Open' } } }, logic: 'F1' } }, paging: { pageNumber: 1, pageSize: 50 }, useExtendedTimeout: false } },
  { id: 'dataviews.count', group: 'Data views', method: 'POST', path: 'data_views/{dataViewID}/count', summary: 'Count the results of a data page query', body: { dataViewParameters: {}, query: { filter: { filterConditions: {}, logic: '' } } } },
  { id: 'dataviews.metadata', group: 'Data views', method: 'GET', path: 'data_views/{dataViewID}/metadata', summary: 'Data page metadata (fields, parameters, queryability)' },
  { id: 'dataobjects.list', group: 'Data views', method: 'GET', path: 'data_objects', summary: 'The application\'s data objects (and case types) with their default list data view: Pega\'s own data page discovery', verified: 'Verified on 26.1.1 (2026-11-28, plan P0.4): dataObjects[] with classID, dataObjectID, defaultListDataView (e.g. D_RecipeList), isDefaultListDataViewQueryable and a metadata link.' },
  { id: 'dataviews.get', group: 'Data views', method: 'GET', path: 'data_views/{dataViewID}', summary: 'GET of a data page (page-type pages need it); parameters as a JSON object in dataViewParameters', query: ['dataViewParameters'] },
  { id: 'dataviews.update', group: 'Data views', method: 'PATCH', path: 'data_views/{dataViewID}', summary: 'Legacy: save through a data view (405 on 26.1: use the data object calls below)', body: { dataViewParameters: {}, data: { pyGUID: '...' } }, verified: 'Checked on 26.1.1: answers 405 even for a savable data page (D_Recipe); Constellation saves data records through data/{dataViewID} instead.' },
  { id: 'dataobjects.view', group: 'Data views', method: 'POST', path: 'data_views/{dataViewID}/views/{viewID}', summary: 'Open a data record in a view (e.g. pyEdit) of its lookup data page', body: { dataViewParameters: { pyGUID: '...' } }, verified: 'Verified on 26.1.1 (D_Recipe, pyEdit): returns the record and the view; used by Constellation before editing a data object.' },
  { id: 'dataobjects.create', group: 'Data views', method: 'POST', path: 'data/{dataViewID}', summary: 'Create a data record through a savable data page', body: { data: {}, pageInstructions: [] } },
  { id: 'dataobjects.update', group: 'Data views', method: 'PATCH', path: 'data/{dataViewID}', summary: 'Update a data record through a savable data page (keys in data)', body: { data: { pyGUID: '...' }, pageInstructions: [] }, verified: 'Verified on 26.1.1 (D_Recipe, operator with the app admin role): 200 with responseData; no eTag. An operator without edit rights on the data class gets 500 "lockInfo is null".' },
  { id: 'dataobjects.replace', group: 'Data views', method: 'PUT', path: 'data/{dataViewID}', summary: 'Replace a data record through a savable data page', body: { data: { pyGUID: '...' }, pageInstructions: [] } },
  { id: 'dataobjects.delete', group: 'Data views', method: 'DELETE', path: 'data/{dataViewID}', summary: 'Delete a data record (keys as dataViewParameters JSON)', query: ['dataViewParameters'] },

  { id: 'messages.list', group: 'Messages', method: 'GET', path: 'messages', summary: 'Pulse messages of a context (filterBy=context, filterFor=case ID)', query: ['filterBy', 'filterFor'] },
  { id: 'messages.post', group: 'Messages', method: 'POST', path: 'messages', summary: 'Post a Pulse message to a context (field `context` = case key)', body: { context: 'ORG-APP-WORK L-1001', message: 'Hello' }, verified: 'Verified on 26.1.1: the case key goes in `context`; a `contextID` field is ignored and the message lands in no feed.' },
  { id: 'messages.get', group: 'Messages', method: 'GET', path: 'messages/{messageID}', summary: 'One Pulse message (ID like PEGASOCIAL M-1)', verified: 'Verified on 26.1.1.' },
  { id: 'messages.edit', group: 'Messages', method: 'PUT', path: 'messages/{messageID}', summary: 'Change the text of your own Pulse message or reply (Pega marks it isEdited)', body: { message: 'Corrected text' }, verified: 'Verified on 26.1.1 (2026-11-15): the list then shows the new text with isEdited true.' },
  { id: 'messages.delete', group: 'Messages', method: 'DELETE', path: 'messages/{messageID}', summary: 'Delete a Pulse message', verified: 'Verified on 26.1.1; only the operator who posted it may delete it (403 otherwise). The list\'s pyIsDeleteEnabled was false even for the author\'s own message, so it does not tell who may delete.' },
  { id: 'messages.reply', group: 'Messages', method: 'POST', path: 'messages', summary: 'Reply to a Pulse message: `context` and `parentMessageId` are the parent message ID', body: { context: 'PEGASOCIAL M-1', parentMessageId: 'PEGASOCIAL M-1', message: 'Thanks!' }, verified: 'Verified on 26.1.1 (2026-11-15): the reply comes back nested in the parent message\'s `replies` (full messages) in messages.list.' },
  { id: 'messages.like', group: 'Messages', method: 'POST', path: 'messages/{messageID}/likes', summary: 'Like a Pulse message or reply', verified: 'Verified on 26.1.1 (2026-11-15): what Constellation itself calls; messages.list then reports likedByMe/likeCount.' },
  { id: 'messages.unlike', group: 'Messages', method: 'DELETE', path: 'messages/{messageID}/likes', summary: 'Take back a like', verified: 'Verified on 26.1.1 (2026-11-15).' },
  { id: 'mentions.types', group: 'Messages', method: 'GET', path: 'mention_types', summary: 'What can be mentioned in Pulse (Users, Cases…)', verified: 'Verified on 26.1.1 (2026-11-15): [{ type: "Users", label: "User" }, { type: "Cases", label: "Case" }].' },
  { id: 'mentions.search', group: 'Messages', method: 'GET', path: 'mentions', summary: 'People (or cases) to mention: mentionsType is a type from mention_types, e.g. Users', query: ['context', 'mentionsType', 'searchFor', 'listSize'], verified: 'Verified on 26.1.1 (2026-11-15): returns [{ mentionsID, caption }]; mentionsType must be the type ("Users"), the label gives 400. A message mentions someone by "@<mentionsID>" in its text (Pega parses it into the message\'s `mentions`); other markups are not recognised.' },

  { id: 'portals.get', group: 'Portals', method: 'GET', path: 'portals/{portalName}', summary: 'Portal definition (navigation, pages) for the operator' },
  { id: 'components.get', group: 'Portals', method: 'GET', path: 'components/{componentKey}', summary: 'A published DX component as Pega serves it (JavaScript; use the key with .js, e.g. Studio_Forms_MyForm.js)' },
];
export const dxEndpoint = (id: string): DxEndpoint => {
  const found = dxEndpoints.find(item => item.id === id);
  if (!found) throw new PegaError(`Unknown DX endpoint "${id}".`);
  return found;
};

/** Placeholder names of a path template, e.g. `cases/{caseID}/tags/{tagID}` → ['caseID', 'tagID']. */
export const pathParams = (template: string) => [...template.matchAll(/\{(\w+)\}/g)].map(match => match[1]);

/** Fills `{placeholders}` with URI-encoded values; throws on missing/blank ones. Case IDs contain spaces, so encoding matters. */
export function fillPath(template: string, params: Record<string, string | number | undefined | null> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === null || String(value).trim() === '') throw new PegaError(`Missing path parameter "${name}" for ${template}.`);
    return encodeURIComponent(String(value));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The client

export interface CallOptions {
  params?: Record<string, string | number | undefined | null>;
  query?: Query;
  /** JSON body, or FormData/Blob for multipart endpoints. */
  body?: unknown;
  eTag?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
type Transport = Pick<PegaClient, 'requestRaw'>;
const isRaw = (body: unknown) => (typeof FormData !== 'undefined' && body instanceof FormData) || (typeof Blob !== 'undefined' && body instanceof Blob);
const viewQuery = (options: ViewOptions = {}): Query => ({ viewType: options.viewType, pageName: options.pageName, originChannel: options.originChannel });

export class DxApi {
  private client: Transport;
  constructor(client: Transport) { this.client = client; }

  /** Calls any catalogue endpoint by id. Resolves for every HTTP status (check `ok`). */
  async call<T = any>(endpointId: string, options: CallOptions = {}): Promise<DxResponse<T>> {
    const endpoint = dxEndpoint(endpointId);
    return this.client.requestRaw<T>(fillPath(endpoint.path, options.params), this.init(endpoint.method, options));
  }

  private init(method: HttpMethod, options: CallOptions): DxRequestInit {
    const headers: Record<string, string> = { ...options.headers };
    if (options.eTag) headers['If-Match'] = options.eTag;
    const init: DxRequestInit = { method, headers, query: options.query, signal: options.signal };
    if (options.body !== undefined) {
      if (isRaw(options.body)) init.body = options.body as BodyInit;
      else init.json = options.body;
    }
    return init;
  }

  /** Typed call: fills the path, throws `PegaError` on HTTP errors. `needsETag` names the operation when If-Match is mandatory. */
  private async send<T = any>(endpointId: string, options: CallOptions & { needsETag?: string } = {}): Promise<DxResponse<T>> {
    if (options.needsETag && !options.eTag) throw new PegaError(`${options.needsETag} needs the case eTag (If-Match). Load the case or assignment first and pass its eTag.`, 428);
    const response = await this.call<T>(endpointId, options);
    if (!response.ok) throw toPegaError(response, `${dxEndpoint(endpointId).summary} failed`);
    return response;
  }

  // Case types ----------------------------------------------------------------------------------------------
  getCaseTypes() { return this.send<DxCaseTypesResponse>('casetypes.list'); }
  /** Case type with its create view in `uiResources` (see `uiFieldsOf`). */
  getCaseType(caseTypeID: string) { return this.send<DxCaseResponse>('casetypes.get', { params: { caseTypeID } }); }
  /** Uncertain endpoint, see catalogue. */
  getCaseTypeAction(caseTypeID: string, actionID: string) { return this.send<DxCaseResponse>('casetypes.action', { params: { caseTypeID, actionID } }); }

  // Cases ---------------------------------------------------------------------------------------------------
  createCase(input: CreateCaseInput) {
    const { viewType, pageName, ...rest } = input;
    const body: Record<string, unknown> = { caseTypeID: rest.caseTypeID, content: rest.content ?? {} };
    if (rest.parentCaseID) body.parentCaseID = rest.parentCaseID;
    if (rest.processID) body.processID = rest.processID;
    if (rest.pageInstructions?.length) body.pageInstructions = rest.pageInstructions;
    if (rest.attachments?.length) body.attachments = rest.attachments;
    return this.send<DxCaseResponse>('cases.create', { body, query: { viewType, pageName } });
  }
  getCase(caseID: string, options: ViewOptions = {}) { return this.send<DxCaseResponse>('cases.get', { params: { caseID }, query: viewQuery(options) }); }
  /** Only cases still in their create stage can be deleted. */
  deleteCase(caseID: string, eTag?: string) { return this.send('cases.delete', { params: { caseID }, eTag }); }
  /** Case audit history: the D_pyWorkHistory data view (what Constellation's History widget reads; verified on 26.1.1). */
  getCaseHistory(caseID: string) { return this.queryDataView('D_pyWorkHistory', { parameters: { CaseInstanceKey: caseID }, paging: { pageNumber: 1, pageSize: 100 } }); }
  getCaseView(caseID: string, viewID: string) { return this.send<DxCaseResponse>('cases.view', { params: { caseID, viewID } }); }
  refreshCaseView(caseID: string, viewID: string, body: DxActionBody = {}, eTag?: string) {
    return this.send<DxCaseResponse>('cases.view.refresh', { params: { caseID, viewID }, body, eTag });
  }
  getCaseAction(caseID: string, actionID: string, options: Pick<ViewOptions, 'viewType'> = {}) {
    return this.send<DxCaseResponse>('cases.action', { params: { caseID, actionID }, query: { viewType: options.viewType } });
  }
  performCaseAction(caseID: string, actionID: string, body: DxActionBody, eTag: string, options: Pick<ViewOptions, 'viewType' | 'originChannel'> = {}) {
    return this.send<DxCaseResponse>('cases.action.perform', { params: { caseID, actionID }, body, eTag, needsETag: 'Performing a case action', query: { viewType: options.viewType, originChannel: options.originChannel } });
  }
  refreshCaseAction(caseID: string, actionID: string, body: DxActionBody = {}, eTag?: string, refreshFor?: string) {
    return this.send<DxCaseResponse>('cases.action.refresh', { params: { caseID, actionID }, body, eTag, query: { refreshFor } });
  }
  /** Uncertain endpoint, see catalogue. */
  recalculateCaseAction(caseID: string, actionID: string, body: DxActionBody & { calculations?: unknown }, eTag?: string) {
    return this.send<DxCaseResponse>('cases.action.recalculate', { params: { caseID, actionID }, body, eTag });
  }

  // Stages --------------------------------------------------------------------------------------------------
  getStages(caseID: string) { return this.send<{ stages?: DxStageRef[]; data?: unknown }>('cases.stages', { params: { caseID } }); }
  /** Uncertain endpoint, see catalogue. */
  nextStage(caseID: string, eTag: string) { return this.send<DxCaseResponse>('cases.stages.next', { params: { caseID }, eTag, needsETag: 'Changing stage' }); }
  /** PUT cases/{ID}/stages/{stageID} with If-Match: verified on 26.1.1 (2026-11-28: ALT3 → Resolved-Rejected). */
  jumpToStage(caseID: string, stageID: string, eTag: string) { return this.send<DxCaseResponse>('cases.stages.jump', { params: { caseID, stageID }, eTag, needsETag: 'Changing stage' }); }

  // Attachments ---------------------------------------------------------------------------------------------
  getAttachments(caseID: string, includeThumbnails?: boolean) { return this.send<{ attachments?: Record<string, unknown>[] }>('attachments.list', { params: { caseID }, query: { includeThumbnails } }); }
  /** Two-step attach: `uploadAttachment` → temporary ID → `linkAttachments(caseID, [{ type: 'File', category: 'File', ID }])`. */
  linkAttachments(caseID: string, attachments: DxAttachmentLink[]) { return this.send('attachments.link', { params: { caseID }, body: { attachments } }); }
  /** Multipart upload (field `content`); Content-Type is left to the browser so the boundary is set. Returns `{ ID }`. */
  uploadAttachment(file: Blob, fileName?: string, appendUniqueIdToFileName?: boolean) {
    const form = new FormData();
    if (fileName) form.append('content', file, fileName); else form.append('content', file);
    return this.send<{ ID?: string; [key: string]: unknown }>('attachments.upload', { body: form, query: { appendUniqueIdToFileName } });
  }
  getAttachment(attachmentID: string) { return this.send<unknown>('attachments.get', { params: { attachmentID } }); }
  deleteAttachment(attachmentID: string) { return this.send('attachments.delete', { params: { attachmentID } }); }
  /** Uncertain path, see catalogue. */
  getAttachmentCategories(caseID: string, type?: 'File' | 'URL') { return this.send<{ attachment_categories?: unknown[]; [key: string]: unknown }>('attachments.categories', { params: { caseID }, query: { type } }); }

  // Followers / related cases / tags ------------------------------------------------------------------------
  getFollowers(caseID: string) { return this.send<{ followers?: Record<string, unknown>[] }>('followers.list', { params: { caseID } }); }
  addFollowers(caseID: string, userIDs: string[]) { return this.send('followers.add', { params: { caseID }, body: { users: userIDs.map(ID => ({ ID })) } }); }
  removeFollower(caseID: string, followerID: string) { return this.send('followers.remove', { params: { caseID, followerID } }); }
  getRelatedCases(caseID: string) { return this.send<{ relatedCases?: Record<string, unknown>[] }>('related.list', { params: { caseID } }); }
  addRelatedCases(caseID: string, caseIDs: string[]) { return this.send('related.add', { params: { caseID }, body: { cases: caseIDs.map(ID => ({ ID })) } }); }
  removeRelatedCase(caseID: string, relatedCaseID: string) { return this.send('related.remove', { params: { caseID, relatedCaseID } }); }
  getTags(caseID: string) { return this.send<{ tags?: Record<string, unknown>[] }>('tags.list', { params: { caseID } }); }
  addTags(caseID: string, tags: string[]) { return this.send('tags.add', { params: { caseID }, body: { tags: tags.map(Name => ({ Name })) } }); }
  removeTag(caseID: string, tagID: string) { return this.send('tags.remove', { params: { caseID, tagID } }); }

  // Participants --------------------------------------------------------------------------------------------
  getParticipants(caseID: string) { return this.send<{ participants?: Record<string, unknown>[] }>('participants.list', { params: { caseID } }); }
  getParticipant(caseID: string, participantID: string) { return this.send('participants.get', { params: { caseID, participantID } }); }
  /** Uncertain body shape, see catalogue. */
  addParticipant(caseID: string, body: { content?: Record<string, unknown>; participantRoleID?: string; [key: string]: unknown }, eTag?: string) {
    return this.send('participants.add', { params: { caseID }, body, eTag });
  }
  /** Uncertain body shape, see catalogue. */
  updateParticipant(caseID: string, participantID: string, body: { content?: Record<string, unknown>; [key: string]: unknown }, eTag?: string) {
    return this.send('participants.update', { params: { caseID, participantID }, body, eTag });
  }
  removeParticipant(caseID: string, participantID: string, eTag?: string) { return this.send('participants.remove', { params: { caseID, participantID }, eTag }); }
  getParticipantRoles(caseID: string) { return this.send<{ participantRoles?: Record<string, unknown>[] }>('participants.roles', { params: { caseID } }); }
  getParticipantRole(caseID: string, participantRoleID: string) { return this.send('participants.role', { params: { caseID, participantRoleID } }); }

  // Assignments ---------------------------------------------------------------------------------------------
  getAssignment(assignmentID: string, options: ViewOptions = {}) { return this.send<DxCaseResponse>('assignments.get', { params: { assignmentID }, query: viewQuery(options) }); }
  getAssignmentAction(assignmentID: string, actionID: string, options: Pick<ViewOptions, 'viewType'> = {}) {
    return this.send<DxCaseResponse>('assignments.action', { params: { assignmentID, actionID }, query: { viewType: options.viewType } });
  }
  /** Submits the assignment form; the response carries the next assignment (`nextAssignmentInfo`) and a new eTag. */
  performAssignmentAction(assignmentID: string, actionID: string, body: DxActionBody, eTag: string, options: Pick<ViewOptions, 'viewType' | 'originChannel'> = {}) {
    return this.send<DxCaseResponse>('assignments.action.perform', { params: { assignmentID, actionID }, body, eTag, needsETag: 'Submitting an assignment', query: { viewType: options.viewType, originChannel: options.originChannel } });
  }
  refreshAssignmentAction(assignmentID: string, actionID: string, body: DxActionBody = {}, eTag?: string, refreshFor?: string) {
    return this.send<DxCaseResponse>('assignments.action.refresh', { params: { assignmentID, actionID }, body, eTag, query: { refreshFor } });
  }
  saveAssignmentAction(assignmentID: string, actionID: string, body: DxActionBody, eTag: string) {
    return this.send<DxCaseResponse>('assignments.action.save', { params: { assignmentID, actionID }, body, eTag, needsETag: 'Saving an assignment' });
  }
  /** Uncertain endpoint, see catalogue. */
  recalculateAssignmentAction(assignmentID: string, actionID: string, body: DxActionBody & { calculations?: unknown }, eTag?: string) {
    return this.send<DxCaseResponse>('assignments.action.recalculate', { params: { assignmentID, actionID }, body, eTag });
  }
  /** Uncertain endpoint, see catalogue. */
  navigateAssignmentStep(assignmentID: string, stepID: string, body: DxActionBody, eTag: string) {
    return this.send<DxCaseResponse>('assignments.navigation', { params: { assignmentID, stepID }, body, eTag, needsETag: 'Navigating a screen flow' });
  }

  // Data views ----------------------------------------------------------------------------------------------
  queryDataView(dataViewID: string, query: DataViewQuery = {}) { return this.send<DataViewResult>('dataviews.query', { params: { dataViewID }, body: dataViewBody(query) }); }
  countDataView(dataViewID: string, query: DataViewQuery = {}) {
    const body = dataViewBody(query);
    delete body.paging;
    return this.send<DataViewCount>('dataviews.count', { params: { dataViewID }, body });
  }
  getDataViewMetadata(dataViewID: string) { return this.send<Record<string, unknown>>('dataviews.metadata', { params: { dataViewID } }); }
  /** Pega's data objects and their default list data views (GET data_objects; plan C6/B3). */
  getDataObjects() { return this.send<{ dataObjects?: { classID?: string; dataObjectID?: string; defaultListDataView?: string; isDefaultListDataViewQueryable?: boolean }[] }>('dataobjects.list'); }
  /** Legacy GET; scalar parameters go on the query string. Works for page data pages such as D_OperatorID. */
  getDataView(dataViewID: string, parameters: Record<string, string | number | boolean> = {}) { return this.send<DataViewResult & Record<string, unknown>>('dataviews.get', { params: { dataViewID }, query: parameters }); }
  /** Uncertain body shape, see catalogue. */
  /** Opens a data record in a view of its lookup data page (Constellation does this before editing). */
  openDataObject(dataViewID: string, viewID: string, keys: Record<string, unknown>) {
    return this.send('dataobjects.view', { params: { dataViewID, viewID }, body: { dataViewParameters: keys } });
  }
  /** Updates a data record through its savable data page; `data` must hold the record's keys (e.g. pyGUID). */
  updateDataObject(dataViewID: string, data: Record<string, unknown>) {
    return this.send('dataobjects.update', { params: { dataViewID }, body: { data, pageInstructions: [] } });
  }
  /** Creates a data record through a savable data page. */
  createDataObject(dataViewID: string, data: Record<string, unknown>) {
    return this.send('dataobjects.create', { params: { dataViewID }, body: { data, pageInstructions: [] } });
  }
  /** Deletes a data record by its keys. */
  deleteDataObject(dataViewID: string, keys: Record<string, unknown>) {
    return this.send('dataobjects.delete', { params: { dataViewID }, query: { dataViewParameters: JSON.stringify(keys) } });
  }
  /** Legacy data view save; 26.1 answers 405 (use updateDataObject). */
  updateDataView(dataViewID: string, data: Record<string, unknown>, parameters?: Record<string, unknown>) {
    return this.send('dataviews.update', { params: { dataViewID }, body: parameters ? { dataViewParameters: parameters, data } : { data } });
  }
  /** Query + normalise in one go. */
  async table(dataViewID: string, query: DataViewQuery = {}): Promise<NormalizedTable> {
    return normalizeDataView((await this.queryDataView(dataViewID, query)).data, query.select);
  }

  // Worklist / operator (conventions: standard Pega data pages, not dedicated endpoints) ----------------------
  /** The operator's worklist via `D_pyMyWorkList` (standard data page; fields vary by release). */
  getWorklist(query: DataViewQuery = {}) { return this.queryDataView(worklistDataView, { paging: { pageNumber: 1, pageSize: 50 }, ...query }); }
  /** The signed-in operator via `D_OperatorID` (standard page data page). */
  getOperator() { return this.getDataView(operatorDataView); }

  // Messages (Pulse) / portals --------------------------------------------------------------------------------
  /** Pulse messages of a case: GET messages?filterBy=context&filterFor=<case ID> (verified on 26.1.1). */
  getMessages(contextID: string) { return this.send<{ entryCount?: number; messages?: Record<string, unknown>[]; [key: string]: unknown }>('messages.list', { query: { filterBy: 'context', filterFor: contextID } }); }
  /** Uncertain body field name, see catalogue. */
  /** The case key goes in `context` (verified on 26.1.1: `contextID` is accepted but ignored, so the post never shows in the case feed). */
  postMessage(contextID: string, message: string) { return this.send('messages.post', { body: { context: contextID, message } }); }
  getMessage(messageID: string) { return this.send('messages.get', { params: { messageID } }); }
  editMessage(messageID: string, message: string) { return this.send('messages.edit', { params: { messageID }, body: { message } }); }
  deleteMessage(messageID: string) { return this.send('messages.delete', { params: { messageID } }); }
  replyToMessage(parentID: string, message: string) { return this.send('messages.reply', { body: { context: parentID, parentMessageId: parentID, message } }); }
  likeMessage(messageID: string, like = true) { return this.send(like ? 'messages.like' : 'messages.unlike', { params: { messageID } }); }
  searchMentions(contextID: string, searchFor: string, mentionsType = 'Users', listSize = 5) { return this.send<{ mentionsID?: string; caption?: string }[]>('mentions.search', { query: { context: contextID, mentionsType, searchFor, listSize } }); }
  getPortal(portalName: string) { return this.send<Record<string, unknown>>('portals.get', { params: { portalName } }); }
}

export const worklistDataView = 'D_pyMyWorkList';
export const operatorDataView = 'D_OperatorID';

// ---------------------------------------------------------------------------------------------------------------
// Data view helpers

/** Builds the POST data_views body from a friendly query. */
export function dataViewBody(query: DataViewQuery): { dataViewParameters: Record<string, unknown>; query?: Record<string, unknown>; paging?: DvPaging; useExtendedTimeout?: boolean } {
  const body: ReturnType<typeof dataViewBody> = { dataViewParameters: query.parameters ?? {} };
  const inner: Record<string, unknown> = {};
  if (query.select?.length) inner.select = query.select.map(item => typeof item === 'string' ? { field: item } : item);
  if (query.filter && Object.keys(query.filter.filterConditions).length) inner.filter = query.filter;
  if (query.sortBy?.length) inner.sortBy = query.sortBy;
  if (query.distinctResultsOnly) inner.distinctResultsOnly = true;
  if (query.aggregations) inner.aggregations = query.aggregations;
  if (Object.keys(inner).length) body.query = inner;
  if (query.paging) body.paging = query.paging;
  if (query.useExtendedTimeout !== undefined) body.useExtendedTimeout = query.useExtendedTimeout;
  return body;
}

const noValue = new Set(['IS_NULL', 'IS_NOT_NULL', 'IS_TRUE', 'IS_FALSE']);
/**
 * Filter builder: `dvFilter({ pyStatusWork: 'Open' })` or `dvFilter([['Amount', 'GT', 100], ['Name', 'CONTAINS', 'a']], 'OR')`.
 * Conditions are named F1..Fn and joined with `logic` ('AND' | 'OR').
 */
export function dvFilter(conditions: Record<string, unknown> | [string, DvComparator | string, unknown?][], logic: 'AND' | 'OR' = 'AND'): DvFilter {
  const list = Array.isArray(conditions) ? conditions : Object.entries(conditions).map(([field, value]) => [field, 'EQ', value] as [string, string, unknown]);
  const filterConditions: Record<string, DvCondition> = {};
  list.forEach(([field, comparator, value], index) => {
    filterConditions[`F${index + 1}`] = noValue.has(comparator) ? { lhs: { field }, comparator } : { lhs: { field }, comparator, rhs: { value } };
  });
  return { filterConditions, logic: Object.keys(filterConditions).join(` ${logic} `) };
}

const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function flattenRow(row: Record<string, unknown>, prefix = '', depth = 0, out: Record<string, unknown> = {}) {
  for (const [key, value] of Object.entries(row)) {
    if (key === 'links') continue;
    const name = prefix + key;
    if (isPlain(value) && depth < 2) flattenRow(value, `${name}.`, depth + 1, out);
    else out[name] = value;
  }
  return out;
}

/**
 * Normalises a data view response (POST query, GET list or page data page) into columns + flat rows.
 * Nested pages become dotted columns (`Customer.Name`, two levels deep). Column order follows `select` when given.
 */
export function normalizeDataView(data: unknown, select?: (string | DvField)[]): NormalizedTable {
  const result = isPlain(data) ? data as DataViewResult : {};
  const source = Array.isArray(data) ? data : Array.isArray(result.data) ? result.data : isPlain(result.data) ? [result.data] : isPlain(data) && !('data' in data) ? [data] : [];
  const rows = source.filter(isPlain).map(row => flattenRow(row));
  const columns: string[] = (select ?? []).map(item => typeof item === 'string' ? item : item.field).map(name => name.replace(/^\./, ''));
  // Pega adds system fields such as pxObjClass to every row even when they were not selected: with a column list they
  // only show when asked for.
  const chosen = columns.length > 0;
  for (const row of rows) for (const key of Object.keys(row)) if (!columns.includes(key) && !(chosen && /^p[xz][A-Z]/.test(key))) columns.push(key);
  const total = typeof result.totalCount === 'number' ? result.totalCount : typeof result.resultCount === 'number' && result.hasMoreResults === false ? result.resultCount : undefined;
  const table: NormalizedTable = { columns, rows };
  if (total !== undefined) table.total = total;
  if (typeof result.hasMoreResults === 'boolean') table.hasMore = result.hasMoreResults;
  else if (total !== undefined && typeof result.pageNumber === 'number' && typeof result.pageSize === 'number') table.hasMore = result.pageNumber * result.pageSize < total;
  return table;
}

const cell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.every(item => !isPlain(item) && !Array.isArray(item)) ? value.map(cell).join(' ') : `${value.length} items`;
  if (isPlain(value)) return '';
  return String(value).replace(/[,\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
};
/**
 * Studio table/datatable `detail` text: header line then one line per row, cells joined with ", ".
 * Commas and newlines inside values are replaced by spaces (the studio splits on them). `maxRows` caps the rows.
 */
export function tableToDetail(table: Pick<NormalizedTable, 'columns' | 'rows'>, options: { columns?: string[]; maxRows?: number } = {}): string {
  const columns = options.columns ?? table.columns;
  const head = columns.map(name => cell(name.split('.').pop()!.replace(/^(px|py|pz)(?=[A-Z])/, '')) || cell(name));
  const rows = table.rows.slice(0, options.maxRows ?? table.rows.length).map(row => columns.map(name => cell(row[name])).join(', '));
  return [head.join(', '), ...rows].join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Response extraction helpers

export interface CaseAction { id: string; name: string; type: string }
export interface CaseAssignment { id: string; name: string; processId: string; processName: string; canPerform: boolean; instructions: string; assignee: string; /** assigneeInfo.type: worklist (a person) or workbasket (a work queue). */ assigneeType: string; actions: CaseAction[] }
export interface CaseSummary {
  id: string; businessId: string; caseTypeId: string; caseTypeName: string; name: string; status: string; urgency: string;
  stage: { id: string; label: string };
  stages: { id: string; name: string; status: string; type: string }[];
  eTag: string;
  assignments: CaseAssignment[];
  availableActions: CaseAction[];
  content: Record<string, unknown>;
  /** From create/submit responses. */
  nextAssignmentId: string;
  confirmationNote: string;
}
const str = (value: unknown) => value === undefined || value === null ? '' : String(value);
const toAction = (item: any): CaseAction => ({ id: str(item?.ID ?? item?.id), name: str(item?.name ?? item?.ID), type: str(item?.type) });
const bool = (value: unknown) => value === true || value === 'true';

/** Picks caseInfo from any case/assignment/action response (`data.caseInfo`, `caseInfo`, or a bare caseInfo). */
export function caseInfoOf(response: unknown, eTag = ''): CaseSummary {
  const body = response as any;
  const info: DxCaseInfoRaw = body?.data?.caseInfo ?? body?.caseInfo ?? (body?.ID && body?.caseTypeID ? body : {});
  return {
    id: str(info.ID ?? body?.ID), businessId: str(info.businessID), caseTypeId: str(info.caseTypeID), caseTypeName: str(info.caseTypeName),
    name: str(info.name), status: str(info.status), urgency: str(info.urgency),
    stage: { id: str(info.stageID), label: str(info.stageLabel) },
    stages: (Array.isArray(info.stages) ? info.stages : []).map(item => ({ id: str(item.ID), name: str(item.name), status: str(item.visited_status), type: str(item.type) })),
    eTag,
    assignments: (Array.isArray(info.assignments) ? info.assignments : []).map(item => ({
      id: str(item.ID), name: str(item.name), processId: str(item.processID), processName: str(item.processName),
      canPerform: bool(item.canPerform), instructions: str(item.instructions), assignee: str(item.assigneeInfo?.name ?? item.assigneeInfo?.ID), assigneeType: str(item.assigneeInfo?.type),
      actions: (Array.isArray(item.actions) ? item.actions : []).map(toAction).filter(action => action.id),
    })),
    availableActions: (Array.isArray(info.availableActions) ? info.availableActions : []).map(toAction).filter(action => action.id),
    content: isPlain(info.content) ? info.content : {},
    nextAssignmentId: str(body?.nextAssignmentInfo?.ID),
    confirmationNote: str(body?.confirmationNote),
  };
}

/** Actions of one assignment (or of every assignment) in a case/assignment response, tagged with their assignment ID. */
export function assignmentActionsOf(response: unknown, assignmentID?: string): (CaseAction & { assignmentId: string })[] {
  return caseInfoOf(response).assignments.filter(item => !assignmentID || item.id === assignmentID)
    .flatMap(item => item.actions.map(action => ({ ...action, assignmentId: item.id })));
}

/** Form fields of the view in `uiResources`, in view order (same parser as the case-type form generator). */
export const uiFieldsOf = (response: unknown): PegaField[] => parseFields(response);

/** Main/secondary buttons of an assignment form (`uiResources.actionButtons`). */
export function actionButtonsOf(response: unknown): { main: DxButton[]; secondary: DxButton[] } {
  const buttons = (response as any)?.uiResources?.actionButtons ?? {};
  const list = (items: unknown) => Array.isArray(items) ? items.filter(isPlain).map(item => ({ ...item, name: str(item.name), jsAction: str(item.jsAction) }) as DxButton) : [];
  return { main: list(buttons.main), secondary: list(buttons.secondary) };
}

/** Validation errors keyed by property (without leading dot), e.g. `{ FirstName: ['Value cannot be blank'] }`. */
export function validationErrorsOf(errorOrData: unknown): Record<string, string[]> {
  const data = errorOrData instanceof PegaError ? errorOrData.data : errorOrData;
  const out: Record<string, string[]> = {};
  for (const detail of dxErrorDetails(data)) {
    const key = detail.field || detail.fieldInPage || '';
    if (detail.message) (out[key] ??= []).push(detail.message);
  }
  return out;
}
