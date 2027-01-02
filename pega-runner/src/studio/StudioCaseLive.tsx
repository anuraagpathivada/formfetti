// Pega widgets that show the OPEN CASE live inside Pega (published form templates and widgets). Each widget reads and
// changes the case through Pega's documented utilities (catalog references/pcore-case-collaboration-details.md:
// AttachmentUtils, CaseFollowerApi, RelatedCasesApi, FeedUtils) and, where Pega documents none for the job (the case
// itself, the Pulse read, likes, participants, the hierarchy), through Pega's own rest client
// (PCore.getRestClient().invokeCustomRestApi): Pega signs every request, so this code never sees a token. It acts as the
// signed-in user: download and add attachments, post in Pulse, follow, relate cases, open assignments and cases. It is
// drawn with Pega's Cosmos components, so it follows the application's theme.
// Without an open case (a landing page, App Studio's preview, tests) it shows the design's sample text instead.
// Shipped as text by scripts/sync-runtime.mjs (src/runtime/studio-case-live-source.ts) and built by Pega's component
// builder: it must pass Pega's publish lint as it is (no nested ternaries, template strings, keys from content).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Avatar, Button, Card, CardContent, FieldValueList, Progress, Status, SummaryList, Text, TextArea } from '@pega/cosmos-react-core';
import { Stages, Tasks } from '@pega/cosmos-react-work';
import styled from 'styled-components';

// Layout as styled-components: Pega's component rules allow no inline styles (strict content security policy).
const Stack = styled.div`display: flex; flex-direction: column; gap: 0.75rem;`;
const TightStack = styled.div`display: flex; flex-direction: column; gap: 0.5rem;`;
const Spread = styled.div`display: flex; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;`;
const Row = styled.div`display: flex; gap: 0.5rem; align-items: center;`;
const InputRow = styled.div`display: flex; gap: 0.5rem; align-items: flex-end;`;
const Grow = styled.div`flex: 1;`;
const Feed = styled.ul`list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.75rem;`;
const FeedItem = styled.li`display: flex; gap: 0.5rem;`;
const Message = styled.div`display: flex; flex-direction: column; gap: 0.125rem;`;
const Byline = styled.div`display: flex; gap: 0.5rem; align-items: baseline;`;

/** The kinds this file draws live (casepreview: another case, named by a case property). */
export const CASE_LIVE_KINDS = ['casesummary', 'details', 'stages', 'todo', 'pulse', 'attachments', 'relatedcases', 'stakeholders', 'casehierarchy', 'casepreview'];

/** One designed widget: its kind, the design's text and sample lines, and its options. property: the case property a
 *  case preview reads the other case's ID from. */
export interface CaseSpec { kind: string; text: string; detail: string; value: number; options: Record<string, unknown>; property?: string }

/** The case a preview shows: the ID in its property, as a full case key ("MYORG-APP-WORK-CASE RC-12") or a business ID
 *  ("RC-12", taken to be of the open case's type). '' when the property is empty. */
export function previewKey(value: unknown, openCase: string): string {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!text) return '';
  if (text.includes(' ')) return text;
  const type = openCase.includes(' ') ? openCase.split(' ')[0] : '';
  return type ? `${type} ${text.toUpperCase()}` : text;
}

interface PConnect { getValue?: (path: string, ...rest: unknown[]) => unknown; getActionsApi?: () => any; getContextName?: () => string; [name: string]: unknown }
type Json = Record<string, any>;
interface Row { id: string; primary: string; secondary: string; status: string; raw: Json }

const pcore = (): any => (window as unknown as { PCore?: any }).PCore;
const lines = (text: string) => String(text ?? '').split('\n').map(line => line.trim()).filter(Boolean);
const parts = (line: string) => line.split('|').map(part => part.trim());

/** Published by the design's own parts that attach files to the case (file upload, signature, conversation upload,
 *  this file's Add) once Pega linked them, so the design's attachments widgets read the case again (plan finding A4b:
 *  Pega fires no event for a new attachment; seen live on 26.1.1, QA matrix finding 4b). Pega's documented
 *  PubSubUtils publish(eventType, payload?) / subscribe(eventType, handler, name?) take any event type (catalog
 *  references/pcore-messaging-details.md; typedefs utils/pubsub-utils.d.ts). src/studio.ts ATTACHMENTS_CHANGED
 *  holds the same name for the generated template. */
export const ATTACHMENTS_CHANGED = 'StudioAttachmentsChanged';
/** Tells the attachments widgets of this page that the case's attachments changed. */
export function announceAttachments(caseID: string): void {
  try { pcore()?.getPubSubUtils?.()?.publish?.(ATTACHMENTS_CHANGED, { caseID }); } catch { /* widgets refresh on their next read */ }
}
/** Whether an announcement concerns the case a widget shows (one without a case ID concerns every case). */
export function announcedFor(payload: unknown, caseId: string): boolean {
  const announced = String((payload as { caseID?: unknown } | undefined)?.caseID ?? '');
  return !announced || announced === caseId;
}
/** The messaging-service filter of Pega's server pushes for one case (the case key, e.g. "MYORG-APP-WORK RC-7"): the
 *  matcher and criteria Pega's own getCaseSubscription(caseId) subscribes with (constellation-core
 *  messagingservice/case-subscription.ts) and the catalog's recipe uses (realtime-case-subscription.md). */
export function casePushFilter(caseKey: string): { matcher: string; criteria: Record<string, string> } {
  return { matcher: 'CASE', criteria: { caseId: caseKey } };
}
/** Every server push that says the case changed: Pega's CASE subscription above, and the push Pega's own task list
 *  widget refreshes from (matcher = the widget name upper-cased, criteria { ID: the case key }: Pega-API
 *  pxC11NSetWidgetRefreshPayload, sent by pxC11NPublishCaseWidgetsRefresh from ProcessEvent, TaskList by default). Seen
 *  live on 26.1.1 (2026-12-08, RC-27010): a submit and a stage move from another session each pushed TASKLIST
 *  {ID: case key} with no change to the application; CASE pushed nothing. */
export function casePushFilters(caseKey: string): Array<{ matcher: string; criteria: Record<string, string> }> {
  return [casePushFilter(caseKey), { matcher: 'TASKLIST', criteria: { ID: caseKey } }];
}
const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
const on = (spec: CaseSpec, name: string) => spec.options?.[name] !== false;
const read = (pConnect: PConnect | undefined, path: string): unknown => {
  try { return pConnect?.getValue ? pConnect.getValue(path) : undefined; } catch { return undefined; }
};

/** A DX API v2 call through Pega's own rest client. */
async function dx(path: string, method = 'GET', body?: unknown): Promise<any> {
  const options = { method, body: body === undefined ? '' : body, headers: {}, withoutDefaultHeaders: false };
  const response = await pcore().getRestClient().invokeCustomRestApi(`/api/application/v2/${path}`, options as unknown, '');
  return response?.data ?? {};
}
/** What went wrong, in Pega's words when it sent some. An axios error carries Pega's answer in response.data;
 *  FeedUtils.postMessage rethrows the response itself (PCore 26.1 source feed/index.ts: `throw error.response`). */
function problemOf(error: unknown): string {
  const failed = error as { response?: { data?: Json }; data?: Json } | undefined;
  const data = failed?.response?.data ?? failed?.data;
  const details = Array.isArray(data?.errorDetails) ? data.errorDetails.map((item: Json) => clean(item?.localizedValue)).filter(Boolean) : [];
  if (details.length) return details.join(' ');
  if (data?.localizedValue) return clean(data.localizedValue);
  return error instanceof Error ? error.message : 'Pega refused the request.';
}

/** "Label | Sample | .Property": the property a designed field line reads ('' when the line names none). */
function propertyOf(line: string): string {
  const last = parts(line).pop() ?? '';
  return /^(@P\s+)?\.[A-Za-z_][\w.]*$/.test(last) ? last.replace(/^@P\s+/, '').slice(1) : '';
}
const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
function shown(value: unknown): string {
  if (value === undefined || value === null || typeof value === 'object') return '';
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}T/.test(text) ? new Date(text).toLocaleString() : text;
}
/** The designed fields with the open case's values (by property, else by label). */
function caseFields(detail: string, content: Json, pConnect: PConnect | undefined): { name: string; value: string }[] {
  return lines(detail).map(line => {
    const label = parts(line)[0] ?? '';
    const property = propertyOf(line) || Object.keys(content).find(name => compact(name) === compact(label)) || '';
    const value = property ? property.split('.').reduce<any>((at, key) => at?.[key], content) : undefined;
    const fallback = property ? read(pConnect, `.${property}`) : undefined;
    return { name: label, value: shown(value) || shown(fallback) || '—' };
  });
}
const sampleFields = (detail: string) => lines(detail).map(line => { const [name = '', value = ''] = parts(line); return { name, value: value || '—' }; });

function statusVariant(value: string): 'success' | 'warn' | 'urgent' | 'pending' | 'info' {
  const text = value.toLowerCase();
  // Bad news first: Pega's "Resolved-Rejected" is resolved, but not good news.
  if (/reject|fail|error|overdue|cancel|withdraw|denied|declin|disapprov|abandon|revok|fraud/.test(text)) return 'urgent';
  if (/\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved)|duplicate/.test(text)) return 'pending';
  if (/resolved|complete|approved|done/.test(text)) return 'success';
  if (/pending|wait|review/.test(text)) return 'pending';
  if (/open|new|progress/.test(text)) return 'info';
  return 'warn';
}
function ago(value: unknown): string {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return clean(value);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return date.toLocaleDateString();
}

/** The first list in a DX answer (Pega nests some lists, e.g. descendants, under a name that varies). */
const firstList = (value: unknown): Json[] => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const found = Object.values(value as Json).find(item => Array.isArray(item));
  return Array.isArray(found) ? found : [];
};
/** Everything the widgets read about the open case, loaded once per case and reloaded after a change. failed: what
 *  went wrong reading the widget's own list ('' when it was read): a failed read is never shown as an empty list
 *  (Pega's kit, widget-patterns W2; plan A13). */
interface Live { info: Json; content: Json; pulse: Json[]; attachments: Json[]; uploadCategory: string | null; related: Json[]; participants: Json[]; ancestors: Json[]; descendants: Json[]; me: string; following: boolean; failed: string }
const list = (value: unknown): Json[] => (Array.isArray(value) ? value : []);
/** A list a Pega utility resolves: PCore 26.1 resolves the array itself (response.data.attachments / relatedCases /
 *  followers); an answer still wrapped in that object is read the same way. */
const listIn = (name: string) => (value: unknown): Json[] => (Array.isArray(value) ? value : list((value as Json | undefined)?.[name]));
/** The Pulse feed of a case (DX messages, see loadCase). */
const readFeed = (caseKey: string): Promise<Json[]> => dx(`messages?filterBy=context&filterFor=${encodeURIComponent(caseKey)}`).then(data => list(data.messages));
/** The attachment category new files go into, from Pega's categories for the case (AttachmentUtils
 *  getAttachmentCategories(caseID, 'File', context): { attachment_categories: [{ ID, name, canCreate, … }] }, live 26.1.1).
 *  Pega '26 offers Add only when a category grants Create (Constellation 101 t/13410): "File" when it does, else the
 *  first that does; null when none does (no Add); '' when Pega did not answer (Pega's default category, as before). */
export function uploadCategoryOf(answer: unknown): string | null {
  const categories = list((answer as Json | undefined)?.attachment_categories ?? answer);
  if (!categories.length) return '';
  const creatable = categories.filter(item => item.canCreate === true).map(item => String(item.ID ?? ''));
  if (!creatable.length) return null;
  return creatable.includes('File') ? 'File' : creatable[0];
}
async function loadCase(caseId: string, kinds: string[], context: string): Promise<Live> {
  const id = encodeURIComponent(caseId);
  const need = (kind: string) => kinds.includes(kind);
  const core = pcore();
  const attachmentUtils = core?.getAttachmentUtils?.();
  const relatedApi = core?.getRelatedCasesApi?.();
  const followerApi = core?.getCaseFollowerApi?.();
  const opened = await dx(`cases/${id}?viewType=none`);
  const info: Json = opened?.data?.caseInfo ?? opened?.caseInfo ?? {};
  const optional = (wanted: boolean, run: () => Promise<Json[]>): Promise<Json[]> => (wanted ? run() : Promise.resolve([]));
  // Each read on its own: one that fails shows its error, the others still load (Promise.allSettled; plan A13).
  // A 404 stays an error too (also for the Pulse, participants and hierarchy reads, which used to be swallowed):
  // neither src/dx-api.ts nor Pega's catalog says a 404 there means "none", so it is not read as an empty list; the
  // live re-test list asks Pega's answer for a case without any (plan QA4 7.25).
  const settled = await Promise.allSettled([
    // The Pulse read stays on DX: the catalog lists FeedUtils.getFeeds' parameters only as (...), and the values of
    // feedID, feedClass and filters are not documented (plan A10; P0.6: calls with assumed arguments failed in Pega).
    optional(need('pulse'), () => readFeed(caseId)),
    // AttachmentUtils.getCaseAttachments(caseID, context) resolves the attachments array (PCore 26.1 source
    // attachment/index.ts: response.data.attachments; Pega's React SDK FileUtility reads it the same way; plan A8).
    optional(need('attachments'), () => (attachmentUtils?.getCaseAttachments ? attachmentUtils.getCaseAttachments(caseId, context).then(listIn('attachments')) : dx(`cases/${id}/attachments`).then(data => list(data.attachments)))),
    // RelatedCasesApi.getRelatedCases(caseID, context) resolves response.data.relatedCases (PCore 26.1 source
    // related-cases/index.ts); Pega answers {} when there are none (src/dx-api.ts related.list, verified 26.1.1; A7).
    optional(need('relatedcases'), () => (relatedApi?.getRelatedCases ? relatedApi.getRelatedCases(caseId, context).then(listIn('relatedCases')) : dx(`cases/${id}/related_cases`).then(data => list(data.relatedCases)))),
    // Participants stay on DX (plan A6): StakeholderUtils.getParticipants catches its own errors and resolves void
    // (PCore 26.1 source stakeholders/index.ts), so a failed read could not be told from a case without participants
    // (A13). Pega answers { data: { content: { pyParticipants: [...] } } } (26.1, seen live 2026-11-23).
    optional(need('stakeholders'), () => dx(`cases/${id}/participants`).then(data => list(data.data?.content?.pyParticipants ?? data.participants))),
    // CaseFollowerApi.getCaseFollowers(caseID, context): Follower[] ({ name, ID, email }; catalog; plan A5).
    optional(need('casesummary'), () => (followerApi?.getCaseFollowers ? followerApi.getCaseFollowers(caseId, context).then(listIn('followers')) : dx(`cases/${id}/followers`).then(data => list(data.followers)))),
    // The case hierarchy: no documented PCore resource (plan A11), DX through Pega's rest client.
    optional(need('casehierarchy'), () => dx(`cases/${id}/ancestors`).then(firstList)),
    optional(need('casehierarchy'), () => dx(`cases/${id}/descendants`).then(firstList)),
  ]);
  const [pulse, attachments, related, participants, followers, ancestors, descendants] = settled.map(result => (result.status === 'fulfilled' ? result.value : []));
  // Where new files may go (uploadCategoryOf); a failed read keeps Add with Pega's default category.
  let uploadCategory: string | null = '';
  if (need('attachments') && attachmentUtils?.getAttachmentCategories) {
    try { uploadCategory = uploadCategoryOf(await attachmentUtils.getAttachmentCategories(caseId, 'File', context)); } catch { uploadCategory = ''; }
  }
  const rejected = settled.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  const me = String(core?.getEnvironmentInfo?.()?.getOperatorIdentifier?.() ?? '');
  const following = !!me && followers.some(item => String(item.ID ?? '').toLowerCase() === me.toLowerCase());
  return { info, content: info.content ?? {}, pulse, attachments, uploadCategory, related, participants, ancestors, descendants, me, following, failed: rejected ? problemOf(rejected.reason) : '' };
}

/** A file to save: its bytes and the name to save it under. */
interface Saved { blob: Blob; name: string }
/** The text Pega sent as bytes: base64 unless Pega says the content is binary (React SDK AttachmentUtils
 *  isContentBinary / isContentBase64: the content-transfer-encoding header). */
function bytesOf(data: unknown, headers: Json | undefined, email = false): ArrayBuffer {
  const text = String(data ?? '');
  const encoding = headers?.['content-transfer-encoding'];
  // An email (saved as .html) is decoded only when Pega says base64, else used as it is (AttachmentUtils fileDownload).
  const plain = email ? encoding !== 'base64' : encoding === 'binary';
  const raw = plain ? text : atob(text.trim());
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index) & 255;
  return buffer;
}
/** The name a file is saved under: its file name, else its name with its extension (as Pega's own widget names it). */
function fileNameOf(file: Json): string {
  const fileName = clean(file.fileName);
  if (fileName) return fileName;
  const name = clean(file.name) || 'attachment';
  const extension = clean(file.extension);
  return extension && !name.toLowerCase().endsWith(`.${extension.toLowerCase()}`) ? `${name}.${extension}` : name;
}
/**
 * One attachment, read the way Pega's own Attachments widget does (React SDK AttachmentUtils useFileDownload and
 * fileDownloadVar): PCore.getAttachmentUtils().downloadAttachment(ID, context, responseType) for every category
 * (incl. pxDocument); a link (URL) opens in a new tab (https only) and gives nothing to save; an email is saved as .html. Where
 * Pega's attachment utils are missing, DX GET attachments/{ID} through Pega's rest client (base64 text, verified on
 * 26.1.1, src/dx-api.ts attachments.get).
 */
async function readAttachment(file: Json, context: string): Promise<Saved | null> {
  const type = String(file.type ?? 'FILE').toUpperCase();
  const utils = pcore()?.getAttachmentUtils?.();
  let content: Json = {};
  if (type === 'URL' && file.url) content = { data: file.url };
  // Pega's documented download for every category (catalog references/pcore-case-collaboration-details.md:43). Live on
  // 26.1.1 (2026-11-28, RS-5001): it returns a generated pxDocument PDF too, while the undocumented downloadDocument
  // answered 404 for it.
  else if (utils?.downloadAttachment) content = (await utils.downloadAttachment(String(file.ID), context, file.responseType)) ?? {};
  else {
    const options = { method: 'GET', body: '', headers: {}, withoutDefaultHeaders: false };
    const path = `/api/application/v2/attachments/${encodeURIComponent(String(file.ID))}`;
    content = (await pcore().getRestClient().invokeCustomRestApi(path, options as unknown, '')) ?? {};
  }
  if (type === 'URL') {
    const url = String(content.data ?? file.url ?? '');
    if (url.toLowerCase().startsWith('https://')) window.open(url, '_blank', 'noopener');
    return null;
  }
  const bytes = bytesOf(content.data, content.headers, type === 'EMAIL');
  if (type === 'EMAIL') return { blob: new Blob([bytes], { type: 'text/html' }), name: `${clean(file.name) || 'email'}.html` };
  return { blob: new Blob([bytes], clean(file.mimeType) ? { type: clean(file.mimeType) } : {}), name: fileNameOf(file) };
}
/** Adds files to the case the way Pega's own Attachments utility does: upload, then link to the case (React SDK
 *  FileUtility; the 'File' argument is the attachment type), in the category the operator may create in. */
async function upload(caseId: string, files: File[], context: string, category: string): Promise<void> {
  const utils = pcore().getAttachmentUtils();
  const uploaded = await Promise.all(files.map(file => utils.uploadAttachment(file, () => undefined, () => undefined, context, undefined, category || undefined)));
  await utils.linkAttachmentsToCase(caseId, category ? uploaded.map((item: Json) => ({ ...item, category })) : uploaded, 'File', context);
  announceAttachments(caseId);
}

interface ViewProps {
  spec: CaseSpec;
  live: Live | null;
  pConnect: PConnect | undefined;
  busy: boolean;
  caseId: string;
  context: string;
  /** Runs a change against the case, shows Pega's refusal, and reloads the case afterwards (reload false: downloads).
   *  caseView: the change shows in Pega's own case views too (follow, relate, attach): refresh them (plan A25). */
  act: (run: () => Promise<void>, reload?: boolean, caseView?: boolean) => void;
  /** The widget's own words in the user's language (Pega's localization for the view; English where Pega has none). */
  t: (text: string) => string;
}
/** Pega's localization of the view (getLocalizationService().getLocalizedText), as the template's other words: the
 *  widget's fixed words were English only (Constellation 101 t/14229, review 2026-12-05). Words as they are without it. */
function wordsOf(pConnect: PConnect | undefined): (text: string) => string {
  let service: { getLocalizedText?: (text: string) => string } | undefined;
  try { service = (pConnect as any)?.getLocalizationService?.(); } catch { service = undefined; }
  return (text: string) => { try { return service?.getLocalizedText ? service.getLocalizedText(text) || text : text; } catch { return text; } };
}
/** Pega hides Follow when its When rule pyHideFollowAction is true (Platform docs "Following a case"; Pega's feature map
 *  pyC11nFeatureMap .pyHideFollowAction, read through PCore.getEnvironmentInfo().getFeatureMap(), Pega's PCore catalog;
 *  live 26.1.1: false; Constellation 101 t/11345). */
const followHidden = (): boolean => { try { return pcore()?.getEnvironmentInfo?.()?.getFeatureMap?.()?.pyHideFollowAction === true; } catch { return false; } };
/** Follow or unfollow through CaseFollowerApi (catalog: addCaseFollower(caseID, [userID], context),
 *  deleteCaseFollower(caseID, followerID, context); plan A5); DX where Pega lacks it (the same POST / DELETE). */
async function followCase(live: Live, follow: boolean, context: string): Promise<void> {
  const caseKey = String(live.info.ID);
  const followerApi = pcore()?.getCaseFollowerApi?.();
  if (follow && followerApi?.addCaseFollower) { await followerApi.addCaseFollower(caseKey, [live.me], context); return; }
  if (!follow && followerApi?.deleteCaseFollower) { await followerApi.deleteCaseFollower(caseKey, live.me, context); return; }
  const path = `cases/${encodeURIComponent(caseKey)}/followers`;
  if (follow) await dx(path, 'POST', { users: [{ ID: live.me }] });
  else await dx(`${path}/${encodeURIComponent(live.me)}`, 'DELETE');
}
/** Pega's 207 answer to relating cases lists a result per case; one with an error is Pega's refusal ("Case type is
 *  not related", src/dx-api.ts related.add, verified 26.1.1). '' when every case was related. */
function refusedIn(data: Json | undefined): string {
  const failed = list(data?.results).find(item => item?.error);
  if (!failed) return '';
  return clean(failed.error?.errorDetails?.[0]?.localizedValue ?? failed.error?.localizedValue) || 'Pega refused the change.';
}

function Title({ text }: { text: string }) {
  return text ? <Text variant='h3'>{text}</Text> : null;
}
function Problem({ text }: { text: string }) {
  return text ? <Text variant='secondary' role='alert'>{text}</Text> : null;
}

function SummaryView({ view }: { view: ViewProps }) {
  const { spec, live, pConnect, busy, act, context } = view;
  const [title = 'Case', id = '', status = '', urgency = ''] = parts(spec.text);
  const info = live?.info ?? {};
  const fields = live ? caseFields(spec.detail, live.content, pConnect) : sampleFields(spec.detail);
  const caseStatus = live ? clean(info.status) : status;
  const caseUrgency = live ? clean(info.urgency) : urgency;
  return <Card><CardContent>
    <Stack>
      <Spread>
        <div><Text variant='secondary'>{live ? clean(info.businessID ?? info.ID) : id}</Text><Text variant='h2'>{live ? clean(info.name) : title}</Text></div>
        <Row>
          {on(spec, 'status') && caseStatus && <Status variant={statusVariant(caseStatus)}>{caseStatus}</Status>}
          {on(spec, 'priority') && caseUrgency && <Status variant='info'>{view.t('Urgency {0}').replace('{0}', caseUrgency)}</Status>}
        </Row>
      </Spread>
      <FieldValueList variant='stacked' fields={fields} />
      {live && !live.failed && on(spec, 'follow') && !followHidden() && <div><Button variant='secondary' disabled={busy} onClick={() => act(() => followCase(live, !live.following, context), true, true)}>{live.following ? view.t('Following') : view.t('Follow this case')}</Button></div>}
    </Stack>
  </CardContent></Card>;
}

function DetailsView({ view }: { view: ViewProps }) {
  const { spec, live, pConnect } = view;
  const fields = live ? caseFields(spec.detail, live.content, pConnect) : sampleFields(spec.detail);
  return <TightStack>
    <Title text={spec.text} />
    <FieldValueList variant='stacked' fields={fields} />
  </TightStack>;
}

function StagesView({ view }: { view: ViewProps }) {
  const { spec, live } = view;
  const stages: Json[] = live ? list(live.info.stages) : lines(spec.detail).map((name, index) => ({ ID: `s${index + 1}`, name, visited_status: index + 1 < spec.value ? 'completed' : '' }));
  const current = live ? String(live.info.stageID ?? '') : `s${Math.min(stages.length, Math.max(1, spec.value))}`;
  if (!stages.length) return <Text variant='secondary'>{view.t('No stages.')}</Text>;
  return <Stages caseTitle={live ? clean(live.info.name) : spec.text} current={current}
    stages={stages.map(stage => ({ id: String(stage.ID), name: clean(stage.name), completed: stage.visited_status === 'completed' }))} />;
}

/**
 * How far the case is through its stages, in percent: the primary stages Pega marks completed (caseInfo.stages[] with
 * visited_status 'completed', as StagesView reads them, seen live) out of all primary stages; alternate stages
 * (type 'Alternate', as the exported app's stages widget leaves them out) do not count. A resolved case is at 100.
 * -1 when the case has no stages.
 */
export function stagePercent(info: Json): number {
  if (/^resolved/i.test(String(info.status ?? ''))) return 100;
  const stages = list(info.stages).filter(stage => stage.type !== 'Alternate');
  if (!stages.length) return -1;
  return Math.round((100 * stages.filter(stage => stage.visited_status === 'completed').length) / stages.length);
}

/** A progress bar or ring with "Stage progress of the case": the open case's stage progress, the design's sample elsewhere. */
function StageProgressView({ view }: { view: ViewProps }) {
  const { spec, live } = view;
  const sample = Math.max(0, Math.min(100, Number(spec.value) || 0));
  const percent = live ? stagePercent(live.info) : sample;
  const label = clean(spec.text) || 'Case progress';
  if (percent < 0) return <Text variant='secondary'>{view.t('No stages.')}</Text>;
  return <TightStack>
    <Text>{label}</Text>
    <Progress variant={spec.kind === 'progressring' ? 'ring' : 'bar'} placement='block' value={percent} message={label.concat(': ', String(percent), '%')} />
  </TightStack>;
}

function TodoView({ view }: { view: ViewProps }) {
  const { spec, live, pConnect } = view;
  const samples = lines(spec.detail).map(line => { const [task = '', caseName = ''] = parts(line); return { ID: `${task}-${caseName}`, name: task, processName: caseName }; });
  const items: Json[] = live ? list(live.info.assignments) : samples;
  const open = (item: Json) => {
    const actions = pConnect?.getActionsApi?.();
    // Documented options only (catalog pconnect-actions-api.md openAssignment; plan A15).
    if (live && actions?.openAssignment) actions.openAssignment(String(item.ID), String(live.info.caseTypeID ?? ''), { containerName: 'primary' });
  };
  return <Tasks name={spec.text || 'To do'} count={items.length} items={items.map(item => ({
    id: String(item.ID), name: clean(item.name), processName: clean(item.processName ?? item.assigneeInfo?.name),
    onOpen: live && item.canPerform !== false && item.canPerform !== 'false' ? () => open(item) : undefined,
  }))} />;
}

/** One Pulse message or reply as the widget shows it. */
interface Post { ID: string; author: string; message: string; time: string; liked: boolean; likes: number; replies: Post[] }
const yes = (value: unknown) => value === true || value === 'true';
function postOf(item: Json): Post {
  return {
    ID: String(item.ID), author: clean(item.postedByUser?.name ?? item.pxCreateOpName), message: clean(item.message),
    time: ago(item.postedTime ?? item.pxCreateDateTime), liked: yes(item.likedByMe), likes: Number(item.likeCount) || 0,
    replies: list(item.replies).map(postOf),
  };
}
/**
 * Like (or take back a like) through DX API v2 as the signed-in user, what Constellation's own Pulse calls
 * (src/dx-api.ts messages.like / messages.unlike: POST or DELETE messages/{ID}/likes; verified on 26.1.1, 2026-11-15).
 * Not FeedUtils.likeMessage: the catalog documents its parameter as { context, likedBy, messageID, pConn }, but PCore
 * 26.1 (source feed/index.ts) reads { pulseContext, likedBy, messageID, isReply, pConnectObj } and returns nothing, so
 * the documented call would not reach the message and a refusal could not be shown (plan A10).
 */
const likePost = (post: Post) => dx(`messages/${encodeURIComponent(post.ID)}/likes`, post.liked ? 'DELETE' : 'POST');
/**
 * Post (to the case) or reply (to a message) through FeedUtils.postMessage(context, message, pConn, attachmentIDs?,
 * isReply?) (catalog references/pcore-case-collaboration-details.md; plan A10). Live on 26.1.1 (P0.6, 2026-11-28):
 * postMessage(caseKey, text, pConn) posts; postMessage(parentMessageID, text, pConn, undefined, true) replies under it.
 * Without Pega's feed utils, a PConnect or its feed state (below): DX POST messages (src/dx-api.ts messages.post /
 * messages.reply, verified), as before plan A10.
 *
 * postMessage keeps its own feed in the PConnect's state: after Pega saved the message it adds it to pulse.messageIDs /
 * pulse.messages (PCore 26.1 source feed/index.ts buildMessageObject). Without that state (a widget's PConnect that
 * shows no Pega feed) it fails after the save and rejects with undefined (its catch rethrows error.response). So
 * FeedUtils only where pulse.messageIDs is a list (and pulse.messages an object for a reply); and an undefined
 * rejection is never shown as a refusal: the feed is read again and decides (never posted twice).
 */
function feedReady(pConnect: PConnect | undefined, reply: boolean): boolean {
  if (!Array.isArray(read(pConnect, 'pulse.messageIDs'))) return false;
  const messages = read(pConnect, 'pulse.messages');
  return !reply || (!!messages && typeof messages === 'object');
}
/** How often the text stands in the feed: as a message of the case, or as a reply under the parent message. */
function postsIn(feed: Json[], message: string, parent: string): number {
  const same = (item: Json) => clean(item?.message) === clean(message);
  if (!parent) return feed.filter(same).length;
  return list(feed.find(item => String(item?.ID) === parent)?.replies).filter(same).length;
}
const pause = (ms: number) => new Promise(done => { setTimeout(done, ms); });
async function postTo(caseKey: string, context: string, message: string, pConnect: PConnect | undefined, reply: boolean, before: Json[]): Promise<void> {
  const feed = pcore()?.getFeedUtils?.();
  if (!feed?.postMessage || !pConnect || !feedReady(pConnect, reply)) {
    await dx('messages', 'POST', reply ? { context, parentMessageId: context, message } : { context, message });
    return;
  }
  try {
    await (reply ? feed.postMessage(context, message, pConnect, undefined, true) : feed.postMessage(context, message, pConnect));
  } catch (error) {
    if (error !== undefined) throw error;
    // Pega lists a new post a moment later (seen live): read the feed now and once more after a few seconds.
    const had = postsIn(before, message, reply ? context : '');
    if (postsIn(await readFeed(caseKey), message, reply ? context : '') > had) return;
    await pause(3000);
    if (postsIn(await readFeed(caseKey), message, reply ? context : '') > had) return;
    throw new Error('Pega gave no answer for this message and it is not in the feed yet. Read the feed again before posting it once more.');
  }
}

function PulseView({ view }: { view: ViewProps }) {
  const { spec, live, busy, act, pConnect } = view;
  const [draft, setDraft] = useState('');
  const [replying, setReplying] = useState('');
  const [answer, setAnswer] = useState('');
  const samples: Post[] = lines(spec.detail).map(line => { const [author = '', message = '', time = ''] = parts(line); return { ID: `${author}-${message}`, author, message, time, liked: false, likes: 0, replies: [] }; });
  const messages: Post[] = live ? live.pulse.map(postOf) : samples;
  const caseKey = String(live?.info.ID ?? '');
  const feed = live?.pulse ?? [];
  const post = () => act(async () => { await postTo(caseKey, caseKey, draft.trim(), pConnect, false, feed); setDraft(''); });
  const reply = (parent: string) => act(async () => { await postTo(caseKey, parent, answer.trim(), pConnect, true, feed); setAnswer(''); setReplying(''); });
  // Like and Reply only on live messages (the design's sample has nothing to like) and when the design shows them.
  const actions = !!live && on(spec, 'likes');
  const entry = (item: Post, nested: boolean): ReactNode => <FeedItem key={item.ID}>
    <Avatar name={item.author || '?'} />
    <Message>
      <Byline><Text variant='h4'>{item.author}</Text><Text variant='secondary'>{item.time}</Text></Byline>
      <Text>{item.message}</Text>
      {actions && <Row>
        <Button variant='link' disabled={busy} aria-pressed={item.liked} onClick={() => act(() => likePost(item))}>{item.liked ? view.t('Liked') : view.t('Like')}</Button>
        {item.likes > 0 && <Text variant='secondary'>{String(item.likes)}</Text>}
        {!nested && <Button variant='link' onClick={() => { setReplying(replying === item.ID ? '' : item.ID); setAnswer(''); }}>{view.t('Reply')}</Button>}
      </Row>}
      {item.replies.length > 0 && <Feed>{item.replies.map(child => entry(child, true))}</Feed>}
      {actions && !nested && replying === item.ID && <InputRow>
        <Grow><TextArea label={view.t('Reply')} labelHidden rows={1} placeholder={view.t('Write a reply…')} value={answer} onChange={(event: { target: { value: string } }) => setAnswer(event.target.value)} /></Grow>
        <Button variant='secondary' disabled={busy || !answer.trim()} onClick={() => reply(item.ID)}>{view.t('Reply')}</Button>
      </InputRow>}
    </Message>
  </FeedItem>;
  return <Stack>
    <Title text={spec.text} />
    {live && on(spec, 'composer') && <InputRow>
      <Grow><TextArea label={view.t('Message')} labelHidden placeholder={view.t('Start a conversation…')} value={draft} onChange={(event: { target: { value: string } }) => setDraft(event.target.value)} /></Grow>
      <Button variant='primary' disabled={busy || !draft.trim()} onClick={post}>{view.t('Post')}</Button>
    </InputRow>}
    {messages.length ? <Feed>{messages.map(item => entry(item, false))}</Feed> : <Text variant='secondary'>{view.t('No messages yet.')}</Text>}
  </Stack>;
}

function AttachmentsView({ view }: { view: ViewProps }) {
  const { spec, live, act, caseId, context } = view;
  const input = useRef<HTMLInputElement>(null);
  const samples: Row[] = lines(spec.detail).map(line => { const [name = '', size = '', by = ''] = parts(line); return { id: name, primary: name, secondary: [size, by].filter(Boolean).join(' · '), status: '', raw: {} }; });
  const rows: Row[] = live ? live.attachments.map(item => ({ id: String(item.ID), primary: clean(item.name ?? item.fileName), secondary: [clean(item.category), clean(item.createdByName), ago(item.createTime)].filter(Boolean).join(' · '), status: '', raw: item })) : samples;
  const add = (files: File[]) => act(() => upload(caseId, files, context, live?.uploadCategory ?? ''), true, true);
  // Add only when the operator may create in some category (Pega '26 Attachments widget; uploadCategoryOf).
  const canAdd = !!live && live.uploadCategory !== null;
  // Saving goes through a link of this widget's own (a React ref, no document work): its address is the file's bytes.
  const saver = useRef<HTMLAnchorElement>(null);
  const save = (file: Json) => act(async () => {
    const saved = await readAttachment(file, context);
    const link = saver.current;
    if (!saved || !link) return;
    const address = URL.createObjectURL(saved.blob);
    link.href = address;
    link.download = saved.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 1000);
  }, false);
  return <>
    {live && <a ref={saver} hidden aria-hidden='true' tabIndex={-1} href='#download'>{view.t('Download')}</a>}
    {live && canAdd && <input ref={input} type='file' multiple hidden aria-label={view.t('Add attachments')} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) add(files); }} />}
    <SummaryList name={spec.text || view.t('Attachments')} count={rows.length} noItemsText={view.t('No attachments')}
      // Refresh (user decision 2026-11-28, plan finding A4b): Pega's own Utilities > Attachments widget fires no event when
      // it adds a file (live 26.1.1, RC-14002), so this list re-reads Pega on request. Icon 'reset' ships in Cosmos 25.1
      // and 26.1 (cosmos-react-core components/Icon/icons/reset.icon).
      actions={live ? [...(on(spec, 'add') && canAdd ? [{ id: 'add', text: view.t('Add'), icon: 'plus', onClick: () => input.current?.click() }] : []), { id: 'refresh', text: view.t('Refresh'), icon: 'reset', onClick: () => act(async () => undefined) }] : undefined}
      items={rows.map(row => ({
        id: row.id, primary: row.primary, secondary: row.secondary, visual: <Avatar name={row.primary || 'File'} icon='document-doc' shape='squircle' />,
        actions: live ? [{ id: 'download', text: view.t('Download'), icon: 'download', onClick: () => save(row.raw) }] : undefined,
      }))} />
  </>;
}

function RelatedView({ view }: { view: ViewProps }) {
  const { spec, live, busy, act, pConnect, context } = view;
  const [caseRef, setCaseRef] = useState('');
  const samples: Row[] = lines(spec.detail).map(line => { const [id = '', name = '', status = ''] = parts(line); return { id, primary: name || id, secondary: id, status, raw: {} }; });
  const rows: Row[] = live ? live.related.map(item => ({ id: String(item.ID ?? item.pzInsKey ?? ''), primary: clean(item.name ?? item.pyLabel ?? item.ID), secondary: clean(item.businessID ?? String(item.ID ?? '').split(' ').pop()), status: clean(item.status ?? item.pyStatusWork), raw: item })) : samples;
  const open = (row: Row) => pConnect?.getActionsApi?.()?.openWorkByHandle?.(row.id, String(row.raw.caseTypeID ?? row.raw.classID ?? ''));
  // RelatedCasesApi.addRelatedCases(caseID, relatedCases, context) (catalog; plan A7), each related case as
  // { ID: <case key> }: the shape of PCore 26.1's own example (source related-cases/index.ts) and of the DX body it
  // sends ({ cases: [...] }, src/dx-api.ts related.add, verified 26.1.1). The catalog's cookbook writes { caseID }, which
  // the DX route does not name. The list is read again afterwards (cookbook relate-cases.md).
  const relate = () => act(async () => {
    const own = String(live?.info.ID ?? '');
    const key = caseRef.includes(' ') ? caseRef.trim() : `${own.split(' ')[0]} ${caseRef.trim().toUpperCase()}`;
    const relatedApi = pcore()?.getRelatedCasesApi?.();
    // addRelatedCases resolves Pega's response (PCore 26.1: invokeRestApi), its 207 answer in .data; an answer that is
    // the 207 body itself is read the same way.
    const sent = relatedApi?.addRelatedCases ? await relatedApi.addRelatedCases(own, [{ ID: key }], context) : undefined;
    const answer = relatedApi?.addRelatedCases ? (sent?.data ?? sent) : await dx(`cases/${encodeURIComponent(own)}/related_cases`, 'POST', { cases: [{ ID: key }] });
    const refused = refusedIn(answer);
    if (refused) throw new Error(refused);
    setCaseRef('');
  }, true, true);
  return <Stack>
    <SummaryList name={spec.text || view.t('Related cases')} count={rows.length} noItemsText={view.t('No related cases')}
      items={rows.map(row => ({ id: row.id, primary: live ? <Button variant='link' onClick={() => open(row)}>{row.primary}</Button> : row.primary, secondary: row.secondary, visual: row.status && on(spec, 'status') ? <Status variant={statusVariant(row.status)}>{row.status}</Status> : undefined }))} />
    {live && on(spec, 'add') && <InputRow>
      <Grow><TextArea label={view.t('Case ID')} labelHidden rows={1} placeholder={view.t('Relate a case by its ID…')} value={caseRef} onChange={(event: { target: { value: string } }) => setCaseRef(event.target.value)} /></Grow>
      <Button variant='secondary' disabled={busy || !caseRef.trim()} onClick={relate}>{view.t('Relate')}</Button>
    </InputRow>}
  </Stack>;
}

function PeopleView({ view }: { view: ViewProps }) {
  const { spec, live } = view;
  const samples: Row[] = lines(spec.detail).map(line => { const [name = '', role = '', email = ''] = parts(line); return { id: `${name}-${role}`, primary: name, secondary: [role, email].filter(Boolean).join(' · '), status: '', raw: {} }; });
  const rows: Row[] = live ? live.participants.map(item => ({ id: String(item.ID ?? item.pxPartyRole ?? item.pyFullName), primary: clean(item.pyFullName ?? item.name), secondary: [clean(item.pyPartyLabel ?? item.pxPartyRole), clean(item.pyEmail1)].filter(Boolean).join(' · '), status: '', raw: item })) : samples;
  return <SummaryList name={spec.text || view.t('Stakeholders')} count={rows.length} noItemsText={view.t('No participants')}
    items={rows.map(row => ({ id: row.id, primary: row.primary, secondary: row.secondary, visual: <Avatar name={row.primary || '?'} /> }))} />;
}

function HierarchyView({ view }: { view: ViewProps }) {
  const { spec, live, pConnect } = view;
  const samples: Row[] = lines(spec.detail).map(line => { const [id = '', name = '', status = ''] = parts(line); return { id, primary: name || id, secondary: id, status, raw: {} }; });
  const family: Json[] = live ? [...live.ancestors.map(item => ({ ...item, role: 'Parent' })), ...live.descendants.map(item => ({ ...item, role: 'Child' }))] : [];
  const liveRows: Row[] = family.map(item => ({ id: String(item.ID ?? ''), primary: clean(item.name ?? item.ID), secondary: [item.role, clean(item.businessID ?? String(item.ID ?? '').split(' ').pop())].join(' · '), status: clean(item.status), raw: item }));
  const rows = live ? liveRows : samples;
  const open = (row: Row) => pConnect?.getActionsApi?.()?.openWorkByHandle?.(row.id, String(row.raw.caseTypeID ?? ''));
  return <SummaryList name={spec.text || view.t('Case hierarchy')} count={rows.length} noItemsText={view.t('No parent or child cases')}
    items={rows.map(row => ({ id: row.id, primary: live ? <Button variant='link' onClick={() => open(row)}>{row.primary}</Button> : row.primary, secondary: row.secondary, visual: row.status ? <Status variant={statusVariant(row.status)}>{row.status}</Status> : undefined }))} />;
}

/** Another case's key facts: the case named by the preview's property (loaded like the open case), with Open. */
function PreviewView({ view }: { view: ViewProps }) {
  const { spec, live, pConnect, caseId } = view;
  if (!live) {
    if (caseId) return <Text variant='secondary'>{`No case to preview yet: .${spec.property ?? ''} is empty.`}</Text>;
    const [title = 'Case', id = '', status = ''] = parts(spec.text);
    return <Card><CardContent><TightStack>
      <Spread><div><Text variant='secondary'>{id}</Text><Text variant='h3'>{title}</Text></div>{status && <Status variant={statusVariant(status)}>{status}</Status>}</Spread>
      <FieldValueList variant='stacked' fields={sampleFields(spec.detail)} />
    </TightStack></CardContent></Card>;
  }
  const { info } = live;
  const status = clean(info.status);
  const open = () => pConnect?.getActionsApi?.()?.openWorkByHandle?.(String(info.ID ?? ''), String(info.caseTypeID ?? ''));
  return <Card><CardContent><TightStack>
    <Spread>
      <div><Text variant='secondary'>{clean(info.businessID ?? info.ID)}</Text><Text variant='h3'>{clean(info.name)}</Text></div>
      {status && <Status variant={statusVariant(status)}>{status}</Status>}
    </Spread>
    <FieldValueList variant='stacked' fields={[...(info.stageLabel ? [{ name: 'Stage', value: clean(info.stageLabel) }] : []), ...caseFields(spec.detail, live.content, undefined)]} />
    {on(spec, 'actions') && <div><Button variant='secondary' onClick={open}>{view.t('Open')}</Button></div>}
  </TightStack></CardContent></Card>;
}

const VIEWS: Record<string, (props: { view: ViewProps }) => ReactNode> = {
  casesummary: SummaryView, details: DetailsView, stages: StagesView, todo: TodoView, pulse: PulseView,
  attachments: AttachmentsView, relatedcases: RelatedView, stakeholders: PeopleView, casehierarchy: HierarchyView,
  casepreview: PreviewView, progress: StageProgressView, progressring: StageProgressView,
};

/** One case widget: live on an open case, the design's sample elsewhere. */
/** getPConnect is Pega's (its typedefs differ between 25.1 and 26.1, so it is taken loosely). */
export function CaseLive({ spec, getPConnect }: { spec: CaseSpec; getPConnect?: () => any }) {
  const pConnect: PConnect | undefined = getPConnect ? getPConnect() : undefined;
  const caseInfoId = pcore()?.getConstants?.()?.CASE_INFO?.CASE_INFO_ID;
  const caseId = String((caseInfoId && read(pConnect, caseInfoId)) ?? '');
  const context = String(pConnect?.getContextName?.() ?? '');
  const [live, setLive] = useState<Live | null>(null);
  const [problem, setProblem] = useState('');
  // The case itself could not be read: Pega's answer, shown with Retry instead of the design's sample, which would
  // pass for the case's real values (Pega's kit, widget-patterns W2/W4).
  const [unread, setUnread] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  // A case preview loads the case its property names (it changes as the property does), every other widget the open case.
  const target = spec.kind === 'casepreview' ? previewKey(spec.property ? read(pConnect, `.${spec.property}`) : '', caseId) : caseId;
  useEffect(() => {
    if (!target || !pcore()) { setLive(null); setUnread(''); return undefined; }
    let active = true;
    loadCase(target, [spec.kind], context).then(loaded => { if (active) { setLive(loaded); setUnread(''); setProblem(''); } }, error => { if (active) { setLive(null); setUnread(problemOf(error)); } });
    return () => { active = false; };
  }, [target, spec.kind, version]);
  // Follow changes made elsewhere while the step stays open (Pega's own widgets do): Pega's case events, a new
  // last-update time of the case in Pega's store, and coming back to the browser tab. No polling.
  useEffect(() => {
    const core = pcore();
    if (!caseId || !core) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => setVersion(count => count + 1), 400); };
    const stops: Array<() => void> = [];
    // Pega's case event names from PCore.getEvents().getCaseEvent() (catalog references/pcore-messaging-details.md;
    // plan A4). Live on 26.1.1 (P0.1) it holds the same 26 names and values as the undocumented
    // getConstants().PUB_SUB_EVENTS.CASE_EVENTS read before, incl. CASE_ATTACHMENTS_UPDATED_FROM_CASEVIEW, so the
    // widgets hear exactly the events they heard before.
    // Plan finding A4b: adding an attachment through Pega's own Utilities > Attachments widget fires no case or data
    // event (P0.1, RC-14002), so the attachments widget refreshes on the next case event, a new lastUpdateTime, coming
    // back to the tab, or its Refresh action (user decision 2026-11-28).
    const caseEvents: Json = core.getEvents?.()?.getCaseEvent?.() ?? {};
    const names = new Set<string>(Object.values(caseEvents).filter((name): name is string => typeof name === 'string'));
    const pubsub = core.getPubSubUtils?.();
    const id = `studio-case-live-${spec.kind}-${Math.random().toString(36).slice(2)}`;
    if (pubsub?.subscribe) for (const name of names) { try { pubsub.subscribe(name, refresh, id); stops.push(() => pubsub.unsubscribe?.(name, id)); } catch { /* an event this Pega does not have */ } }
    // The design's own upload and signature parts announce their attachments (ATTACHMENTS_CHANGED, finding 4b).
    if (pubsub?.subscribe && spec.kind === 'attachments') {
      try { pubsub.subscribe(ATTACHMENTS_CHANGED, (payload: unknown) => { if (announcedFor(payload, caseId)) refresh(); }, id); stops.push(() => pubsub.unsubscribe?.(ATTACHMENTS_CHANGED, id)); } catch { /* refreshes on its other triggers */ }
      // Attachments added anywhere else (Pega's own Attachments utility, another user, the server: forum t/13772) reach
      // the page only as a push over Pega's messaging service, never as a case event: subscribe the way Pega's catalog
      // documents (MessagingServiceManager.subscribe(filter, handler, contextName, id)); the filter is the one Pega's
      // server sends for an attachment (matcher ATTACHMENTS, criteria ID = the case key; read live on 26.1.1, 2026-12-06).
      try {
        const messaging = core.getMessagingServiceManager?.();
        const subscription = messaging?.subscribe?.({ matcher: 'ATTACHMENTS', criteria: { ID: caseId } }, refresh, pConnect?.getContextName?.(), `${id}-messaging`);
        if (subscription) stops.push(() => messaging.unsubscribe?.(subscription));
      } catch { /* no messaging service (on-premises without it): refreshes on its other triggers */ }
    }
    const stamp = () => String(read(pConnect, 'caseInfo.lastUpdateTime') ?? '');
    let last = stamp();
    const store = core.getStore?.();
    if (store?.subscribe) stops.push(store.subscribe(() => { const now = stamp(); if (now && now !== last) { last = now; refresh(); } }));
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', visible);
    stops.push(() => document.removeEventListener('visibilitychange', visible));
    return () => { clearTimeout(timer); stops.forEach(stop => { try { stop(); } catch { /* gone */ } }); };
  }, [caseId, spec.kind]);
  // Changes made in another session (another person, another browser tab, the server) never reach this page as a case
  // event: Pega's server pushes them over its messaging service. Listen the way Pega's catalog documents (cookbook
  // pconnect-data-subscriptions/realtime-case-subscription.md: MessagingServiceManager.subscribe({ matcher: 'CASE',
  // criteria: { caseId } }, handler, contextName), unsubscribe on unmount) with the filter Pega's own case subscription
  // uses (constellation-core messagingservice/case-subscription.ts, 25.1 and 26.1: matcher CASE, criteria { caseId: the
  // case key }; the 26.1 React SDK's HierarchicalForm refreshes from it). A case preview follows the case it shows.
  useEffect(() => {
    const core = pcore();
    if (!target || !core) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => setVersion(count => count + 1), 400); };
    let messaging: any;
    const subscriptions: string[] = [];
    try {
      messaging = core.getMessagingServiceManager?.();
      casePushFilters(target).forEach(filter => {
        const subscription = messaging?.subscribe?.(filter, refresh, pConnect?.getContextName?.(), `studio-case-live-${spec.kind}-${filter.matcher.toLowerCase()}-${Math.random().toString(36).slice(2)}`);
        if (subscription) subscriptions.push(subscription);
      });
    } catch { /* no messaging service (on-premises without it): refreshes on its other triggers */ }
    return () => { clearTimeout(timer); subscriptions.forEach(subscription => { try { messaging.unsubscribe?.(subscription); } catch { /* gone */ } }); };
  }, [target, spec.kind]);
  const act = useCallback((run: () => Promise<void>, reload = true, caseView = false) => {
    setBusy(true); setProblem('');
    // Pega lists some changes a moment later (a new Pulse post took a few seconds, seen live): reload now and again soon.
    run().then(() => {
      if (!reload) return;
      setVersion(count => count + 1);
      setTimeout(() => setVersion(count => count + 1), 3000);
      // Pega's own views of the open case (case summary, utilities) show the change too:
      // getActionsApi().refreshCaseView(caseID, 'pyCaseSummary', '') (catalog pconnect-actions-api.md; live on 26.1.1,
      // P0.8: it resolved with the case's data; plan A25). Only for the open case, never another case's preview, and
      // only on the case page, where P0.8 was seen: not from a step form or a dialog (a context with a work area or a
      // modal, e.g. app/primary_1/workarea_1), where nothing shows it working and a refreshed case view could replace
      // the step being filled in.
      if (caseView && caseId && target === caseId && !/workarea|modal/i.test(context)) {
        try { Promise.resolve(pConnect?.getActionsApi?.()?.refreshCaseView?.(caseId, 'pyCaseSummary', '')).catch(() => undefined); } catch { /* Pega's own views refresh on their next load */ }
      }
    }, error => setProblem(problemOf(error))).finally(() => setBusy(false));
  }, [caseId, target, pConnect, context]);
  const View = VIEWS[spec.kind];
  if (!View) return null;
  const t = wordsOf(pConnect);
  const again = <Button variant='link' onClick={() => setVersion(count => count + 1)}>{t('Retry')}</Button>;
  if (unread) {
    return <section data-studio-case={spec.kind}>
      <TightStack><Title text={parts(spec.text)[0] ?? ''} /><Row><Text variant='secondary' role='alert'>{unread}</Text>{again}</Row></TightStack>
    </section>;
  }
  // The widget's own list could not be read: Pega's answer and Retry, never an empty list (plan A13). The case summary
  // still shows the case (only its follow state is unknown, so Follow is hidden).
  const failed = live?.failed ?? '';
  const retry = failed ? <Row><Text variant='secondary' role='alert'>{failed}</Text>{again}</Row> : null;
  const summary = spec.kind === 'casesummary';
  // A section (unnamed: the template's slot already names this place): the Cosmos cards inside keep their headers to
  // themselves (not page banners).
  return <section data-studio-case={spec.kind} aria-busy={busy}>
    {failed && !summary ? <TightStack><Title text={spec.text} />{retry}</TightStack> : <View view={{ spec, live, pConnect, busy, caseId, context, act, t }} />}
    {failed && summary ? retry : null}
    <Problem text={problem} />
  </section>;
}
