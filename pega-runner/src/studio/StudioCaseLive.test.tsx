import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CaseLive } from './StudioCaseLive';

/** A fake Pega: the open case, its Pulse and attachments through the rest client; every call is recorded. */
function fakePega(category = 'File') {
  const calls: { path: string; method: string; body: unknown }[] = [];
  const downloads: unknown[][] = [];
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' }, PUB_SUB_EVENTS: {} }),
    getEnvironmentInfo: () => ({ getOperatorIdentifier: () => 'ada@example.com' }),
    getAttachmentUtils: () => ({ downloadAttachment: async (...args: unknown[]) => { downloads.push(args); return { data: btoa('hello'), headers: {} }; } }),
    getRestClient: () => ({
      invokeCustomRestApi: async (path: string, options: { method: string; body: unknown }) => {
        calls.push({ path, method: options.method, body: options.body });
        if (path.includes('/messages?')) return { data: { messages: [{ ID: 'PEGASOCIAL M-1', message: 'Looks good', postedByUser: { name: 'Ada' }, likedByMe: false, likeCount: 2, replies: [{ ID: 'PEGASOCIAL M-2', message: 'Thanks', postedByUser: { name: 'Sam' }, likedByMe: true, likeCount: 1 }] }] } };
        if (path.includes('/attachments')) return { data: { attachments: [{ ID: 'LINK-ATTACHMENT A-1', name: 'Recipe', extension: 'pdf', type: 'FILE', category }] } };
        return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', content: {} } } } };
      },
    }),
  };
  const getPConnect = () => ({ getValue: (path: string) => (path === 'caseInfo.ID' ? 'MYORG-APP-WORK RC-7' : undefined), getContextName: () => 'app/primary_1' });
  return { calls, downloads, getPConnect };
}
afterEach(() => { delete (window as any).PCore; });

test('Pulse: Like and Reply on the live case go to Pega (messages/{ID}/likes, a reply with parentMessageId)', async () => {
  const { calls, getPConnect } = fakePega();
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: 'Sam | Sample | now', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Looks good');
  expect(screen.getByText('Thanks')).toBeTruthy(); // replies are listed under their message
  fireEvent.click(screen.getAllByRole('button', { name: 'Like' })[0]);
  await waitFor(() => expect(calls.some(call => call.method === 'POST' && call.path.endsWith('/messages/PEGASOCIAL%20M-1/likes'))).toBe(true));
  // A reply the user already liked: pressing again takes the like back.
  fireEvent.click(await screen.findByRole('button', { name: 'Liked' }));
  await waitFor(() => expect(calls.some(call => call.method === 'DELETE' && call.path.endsWith('/messages/PEGASOCIAL%20M-2/likes'))).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
  fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'On it' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Reply' }).pop()!);
  await waitFor(() => expect(calls.find(call => call.method === 'POST' && call.path.endsWith('/messages'))?.body).toEqual({ context: 'PEGASOCIAL M-1', parentMessageId: 'PEGASOCIAL M-1', message: 'On it' }));
});

test('Stages: a sample value past the last stage clamps to the last stage', () => {
  render(<CaseLive spec={{ kind: 'stages', text: 'Claim', detail: 'Intake\nReview\nPay', value: 99, options: {} }} />);
  const current = document.querySelector('[aria-current="step"]');
  expect(current?.textContent).toContain('Pay');
  expect(current?.textContent).not.toContain('99');
});

test('Pulse without a live case (or with Like & reply off) shows no Like or Reply controls', async () => {
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: 'Sam | Sample | now', value: 0, options: {} }} />);
  expect(screen.getByText('Sample')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Like' })).toBeNull();
});

test('Attachments: Download reads the file through Pega\'s attachment utils and saves it under its name', async () => {
  const { downloads, getPConnect } = fakePega();
  const saved: string[] = [];
  (URL as any).createObjectURL = () => 'blob:file';
  (URL as any).revokeObjectURL = () => undefined;
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: 'Sample.pdf | 1 MB | Ada', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  fireEvent.click(screen.getByRole('button', { name: /Download/ }));
  await waitFor(() => expect(saved).toEqual(['Recipe.pdf']));
  expect(downloads[0]).toEqual(['LINK-ATTACHMENT A-1', 'app/primary_1', undefined]);
  click.mockRestore();
});

test('Attachments: a generated document (pxDocument) downloads through the same documented downloadAttachment (live 26.1.1: downloadDocument answered 404)', async () => {
  const { downloads, getPConnect } = fakePega('pxDocument');
  const saved: string[] = [];
  (URL as any).createObjectURL = () => 'blob:file';
  (URL as any).revokeObjectURL = () => undefined;
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: 'Sample.pdf | 1 MB | Ada', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  fireEvent.click(screen.getByRole('button', { name: /Download/ }));
  await waitFor(() => expect(saved).toEqual(['Recipe.pdf']));
  expect(downloads[0]).toEqual(['LINK-ATTACHMENT A-1', 'app/primary_1', undefined]);
  click.mockRestore();
});

// ── Plan track 1c (2026-11-28): Pega's documented collaboration utilities, case events, failed reads ───────────────
/** A fake Pega with the documented utilities (catalog references/pcore-case-collaboration-details.md); every call is
 *  recorded as [utility.method, ...arguments]. The case itself still comes through the rest client. */
function documentedPega(overrides: Record<string, unknown> = {}, view: { context?: string; values?: Record<string, unknown> } = {}) {
  const calls: unknown[][] = [];
  const rest: { path: string; method: string; body: unknown }[] = [];
  const subscribed: string[] = [];
  const record = (name: string, answer: unknown) => async (...args: unknown[]) => { calls.push([name, ...args]); return typeof answer === 'function' ? (answer as () => unknown)() : answer; };
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' } }),
    getEvents: () => ({ getCaseEvent: () => ({ CASE_LOAD: 'caseLoad', CASE_ATTACHMENTS_UPDATED_FROM_CASEVIEW: 'caseAttachmentsUpdateFromCaseview' }) }),
    getPubSubUtils: () => ({ subscribe: (name: string) => subscribed.push(name), unsubscribe: () => undefined }),
    getEnvironmentInfo: () => ({ getOperatorIdentifier: () => 'ada@example.com' }),
    getCaseFollowerApi: () => ({ getCaseFollowers: record('getCaseFollowers', []), addCaseFollower: record('addCaseFollower', {}), deleteCaseFollower: record('deleteCaseFollower', {}) }),
    getRelatedCasesApi: () => ({ getRelatedCases: record('getRelatedCases', [{ ID: 'MYORG-APP-WORK RC-9', name: 'Sourdough', businessID: 'RC-9' }]), addRelatedCases: record('addRelatedCases', { data: { results: [] } }) }),
    getAttachmentUtils: () => ({ getCaseAttachments: record('getCaseAttachments', [{ ID: 'LINK-ATTACHMENT A-1', name: 'Recipe', category: 'File' }]) }),
    getFeedUtils: () => ({ postMessage: record('postMessage', '') }),
    getRestClient: () => ({
      invokeCustomRestApi: async (path: string, options: { method: string; body: unknown }) => {
        rest.push({ path, method: options.method, body: options.body });
        if (path.includes('/messages?')) return { data: { messages: [{ ID: 'PEGASOCIAL M-1', message: 'Looks good', postedByUser: { name: 'Ada' }, replies: [] }] } };
        return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', name: 'Lemon cake', status: 'Open', content: {} } } } };
      },
    }),
    ...overrides,
  };
  const refreshed: unknown[][] = [];
  const getPConnect = () => ({
    getValue: (path: string) => (path === 'caseInfo.ID' ? 'MYORG-APP-WORK RC-7' : view.values?.[path]), getContextName: () => view.context ?? 'app/primary_1',
    getActionsApi: () => ({ refreshCaseView: async (...args: unknown[]) => { refreshed.push(args); return {}; } }),
  });
  return { calls, rest, subscribed, refreshed, getPConnect };
}

test('case events come from PCore.getEvents().getCaseEvent() (plan A4; live P0.1: the same names getConstants held)', async () => {
  const { subscribed, getPConnect } = documentedPega();
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  // Pega's case events, plus the template's own "StudioAttachmentsChanged" (its upload/signature/Add tell the part to
  // reload: QA matrix finding 4b, live 2026-11-28 on RC-14008).
  expect(subscribed.sort()).toEqual(['StudioAttachmentsChanged', 'caseAttachmentsUpdateFromCaseview', 'caseLoad']);
});

test('follow goes through CaseFollowerApi, then Pega\'s own case views refresh (plans A5, A25)', async () => {
  const { calls, rest, refreshed, getPConnect } = documentedPega();
  render(<CaseLive spec={{ kind: 'casesummary', text: 'Case', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Follow this case' }));
  await waitFor(() => expect(calls).toContainEqual(['addCaseFollower', 'MYORG-APP-WORK RC-7', ['ada@example.com'], 'app/primary_1']));
  expect(calls[0]).toEqual(['getCaseFollowers', 'MYORG-APP-WORK RC-7', 'app/primary_1']);
  expect(rest.some(call => call.path.includes('/followers'))).toBe(false);
  await waitFor(() => expect(refreshed).toEqual([['MYORG-APP-WORK RC-7', 'pyCaseSummary', '']]));
});

test('related cases are read and related through RelatedCasesApi; Pega\'s refusal in its 207 answer is shown (plan A7)', async () => {
  const refusal = { data: { results: [{ error: { errorDetails: [{ localizedValue: 'Case type is not related' }] } }] } };
  const { calls, refreshed, getPConnect } = documentedPega();
  (window as any).PCore.getRelatedCasesApi = () => ({
    getRelatedCases: async (...args: unknown[]) => { calls.push(['getRelatedCases', ...args]); return [{ ID: 'MYORG-APP-WORK RC-9', name: 'Sourdough', businessID: 'RC-9' }]; },
    addRelatedCases: async (...args: unknown[]) => { calls.push(['addRelatedCases', ...args]); return refusal; },
  });
  render(<CaseLive spec={{ kind: 'relatedcases', text: 'Related', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Sourdough');
  fireEvent.change(screen.getByLabelText('Case ID'), { target: { value: 'rc-12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Relate' }));
  await screen.findByText('Case type is not related');
  expect(calls).toContainEqual(['addRelatedCases', 'MYORG-APP-WORK RC-7', [{ ID: 'MYORG-APP-WORK RC-12' }], 'app/primary_1']);
  expect(refreshed).toEqual([]); // refused: nothing to refresh
});

test('attachments are listed through AttachmentUtils.getCaseAttachments (plan A8)', async () => {
  const { calls, rest, getPConnect } = documentedPega();
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  expect(calls).toContainEqual(['getCaseAttachments', 'MYORG-APP-WORK RC-7', 'app/primary_1']);
  expect(rest.some(call => call.path.endsWith('/attachments'))).toBe(false);
});

/** A PConnect that holds Pega's feed state (what FeedUtils.postMessage adds a saved message to). */
const feedState = { 'pulse.messageIDs': ['PEGASOCIAL M-1'], 'pulse.messages': { 'PEGASOCIAL M-1': { ID: 'PEGASOCIAL M-1' } } };

test('Pulse posts and replies go through FeedUtils.postMessage where the PConnect holds Pega\'s feed state (plan A10; live P0.6); the feed is read through DX', async () => {
  const { calls, rest, getPConnect } = documentedPega({}, { values: feedState });
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Looks good');
  expect(rest.some(call => call.path.includes('/messages?filterBy=context'))).toBe(true);
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Ready to bake' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(calls.find(call => call[0] === 'postMessage')?.slice(1, 3)).toEqual(['MYORG-APP-WORK RC-7', 'Ready to bake']));
  fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
  fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'On it' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Reply' }).pop()!);
  await waitFor(() => expect(calls.filter(call => call[0] === 'postMessage').length).toBe(2));
  const reply = calls.filter(call => call[0] === 'postMessage')[1];
  expect([reply[1], reply[2], reply[4], reply[5]]).toEqual(['PEGASOCIAL M-1', 'On it', undefined, true]);
  expect(rest.some(call => call.method === 'POST')).toBe(false);
});

test('a read that fails shows Pega\'s answer with Retry, never an empty list; Retry reads again (plan A13)', async () => {
  let fail = true;
  const { calls, getPConnect } = documentedPega();
  (window as any).PCore.getAttachmentUtils = () => ({
    getCaseAttachments: async (...args: unknown[]) => {
      calls.push(['getCaseAttachments', ...args]);
      if (fail) throw { response: { data: { errorDetails: [{ localizedValue: 'No access to attachments' }] } } };
      return [{ ID: 'LINK-ATTACHMENT A-1', name: 'Recipe', category: 'File' }];
    },
  });
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('No access to attachments');
  expect(screen.queryByText('No attachments')).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('Recipe');
  expect(screen.queryByText('No access to attachments')).toBeNull();
});

// ── Review of b17b4cc (2026-11-28) ────────────────────────────────────────────────────────────────────────────────
/** A rest client whose Pulse feed grows when a message is saved (by FeedUtils or a DX POST). */
function growingFeed(rest: { path: string; method: string; body: unknown }[]) {
  const feed: any[] = [{ ID: 'PEGASOCIAL M-1', message: 'Looks good', postedByUser: { name: 'Ada' }, replies: [] }];
  const client = {
    invokeCustomRestApi: async (path: string, options: { method: string; body: unknown }) => {
      rest.push({ path, method: options.method, body: options.body });
      if (path.includes('/messages?')) return { data: { messages: feed.map(item => ({ ...item, replies: [...item.replies] })) } };
      return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', name: 'Lemon cake', status: 'Open', content: {} } } } };
    },
  };
  return { feed, client };
}

test('a post Pega saved but FeedUtils rejects with undefined (no feed state in PConnect, PCore buildMessageObject) is read back from the feed: no error, never posted twice', async () => {
  const rest: { path: string; method: string; body: unknown }[] = [];
  const { feed, client } = growingFeed(rest);
  const posted: unknown[][] = [];
  // PCore 26.1 feed/index.ts: the POST is saved, then building the message from pConn's state fails and the catch
  // rethrows error.response, which a TypeError does not have.
  const postMessage = async (...args: unknown[]) => { posted.push(args); feed.unshift({ ID: 'PEGASOCIAL M-2', message: String(args[1]), postedByUser: { name: 'Ada' }, replies: [] }); throw undefined; };
  const { getPConnect } = documentedPega({ getRestClient: () => client, getFeedUtils: () => ({ postMessage }) }, { values: feedState });
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Looks good');
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Ready to bake' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post' }));
  await screen.findByText('Ready to bake');
  await waitFor(() => expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe(''));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(posted).toHaveLength(1);
  expect(rest.some(call => call.method === 'POST')).toBe(false); // no second post through DX
});

test('without Pega\'s feed state in the PConnect, posts and replies go through the verified DX POST, not FeedUtils (review of b17b4cc, #1)', async () => {
  const rest: { path: string; method: string; body: unknown }[] = [];
  const { client } = growingFeed(rest);
  const postMessage = jest.fn();
  const { getPConnect } = documentedPega({ getRestClient: () => client, getFeedUtils: () => ({ postMessage }) });
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Looks good');
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Ready to bake' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(rest.find(call => call.method === 'POST')?.body).toEqual({ context: 'MYORG-APP-WORK RC-7', message: 'Ready to bake' }));
  expect(postMessage).not.toHaveBeenCalled();
});

test('a reply where the PConnect has message IDs but no pulse.messages goes through DX (FeedUtils would fail on Object.values(undefined))', async () => {
  const rest: { path: string; method: string; body: unknown }[] = [];
  const { client } = growingFeed(rest);
  const postMessage = jest.fn();
  const { getPConnect } = documentedPega({ getRestClient: () => client, getFeedUtils: () => ({ postMessage }) }, { values: { 'pulse.messageIDs': [] } });
  render(<CaseLive spec={{ kind: 'pulse', text: 'Pulse', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Looks good');
  fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
  fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'On it' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Reply' }).pop()!);
  await waitFor(() => expect(rest.find(call => call.method === 'POST')?.body).toEqual({ context: 'PEGASOCIAL M-1', parentMessageId: 'PEGASOCIAL M-1', message: 'On it' }));
  expect(postMessage).not.toHaveBeenCalled();
});

test('Pega\'s own case views are refreshed from the case page only, not from a step form (work area) or a dialog (review of b17b4cc, #3)', async () => {
  for (const context of ['app/primary_1/workarea_1', 'app/modal_1']) {
    const { calls, refreshed, getPConnect } = documentedPega({}, { context });
    const { unmount } = render(<CaseLive spec={{ kind: 'casesummary', text: 'Case', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Follow this case' }));
    await waitFor(() => expect(calls).toContainEqual(['addCaseFollower', 'MYORG-APP-WORK RC-7', ['ada@example.com'], context]));
    await act(async () => { await new Promise(done => setTimeout(done, 50)); }); // the change and its follow-up have run
    expect(refreshed).toEqual([]);
    unmount();
  }
});

test('the case itself failing to read shows the title, Pega\'s answer and Retry, never the design\'s sample as the case (review of b17b4cc, #4)', async () => {
  let fail = true;
  const { getPConnect } = documentedPega({
    getRestClient: () => ({
      invokeCustomRestApi: async () => {
        if (fail) throw { response: { data: { errorDetails: [{ localizedValue: 'You do not have access to this case' }] } } };
        return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', name: 'Lemon cake', status: 'Open', content: { Cuisine: 'British' } } } } };
      },
    }),
  });
  render(<CaseLive spec={{ kind: 'details', text: 'Recipe details', detail: 'Cuisine | Sample cuisine', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('You do not have access to this case');
  expect(screen.getByText('Recipe details')).toBeTruthy();
  expect(screen.queryByText('Sample cuisine')).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('British');
  expect(screen.queryByText('You do not have access to this case')).toBeNull();
});

test('a 404 on a read that used to be swallowed (participants) stays an error with Retry: nothing documents 404 as "none" (review of b17b4cc, #5)', async () => {
  const { getPConnect } = documentedPega({
    getRestClient: () => ({
      invokeCustomRestApi: async (path: string) => {
        if (path.endsWith('/participants')) throw { response: { status: 404, data: { localizedValue: 'Resource not found' } } };
        return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', name: 'Lemon cake', content: {} } } } };
      },
    }),
  });
  render(<CaseLive spec={{ kind: 'stakeholders', text: 'People', detail: 'Sam | Chef', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Resource not found');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  expect(screen.queryByText('No participants')).toBeNull();
});

test('lists a Pega utility resolves still wrapped ({ attachments }) and a 207 answer that is the body itself are read too', async () => {
  const refusal = { results: [{ error: { errorDetails: [{ localizedValue: 'Case type is not related' }] } }] };
  const { getPConnect } = documentedPega({
    getAttachmentUtils: () => ({ getCaseAttachments: async () => ({ attachments: [{ ID: 'LINK-ATTACHMENT A-1', name: 'Recipe', category: 'File' }] }) }),
    getRelatedCasesApi: () => ({ getRelatedCases: async () => ({ relatedCases: [{ ID: 'MYORG-APP-WORK RC-9', name: 'Sourdough', businessID: 'RC-9' }] }), addRelatedCases: async () => refusal }),
  });
  const { unmount } = render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  unmount();
  render(<CaseLive spec={{ kind: 'relatedcases', text: 'Related', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Sourdough');
  fireEvent.change(screen.getByLabelText('Case ID'), { target: { value: 'rc-12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Relate' }));
  await screen.findByText('Case type is not related');
});

test('Attachments: Refresh re-reads the list from Pega (Pega\'s own Attachments widget fires no event, plan A4b)', async () => {
  const { calls, getPConnect } = fakePega();
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: 'Sample.pdf | 1 MB | Ada', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  const reads = () => calls.filter(call => call.method === 'GET' && call.path.includes('/attachments')).length;
  const before = reads();
  // Cosmos puts the list's actions in its own Actions menu (Pega's pattern for a SummaryList header).
  fireEvent.click(screen.getByRole('button', { name: 'Actions - Files' }));
  fireEvent.click(await screen.findByText('Refresh'));
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
});

// Product extension 2a (backlog "Product extensions" 2): changes made in another session reach the page only as a push
// over Pega's messaging service. Every case widget subscribes for the case it shows with Pega's case filter (matcher
// CASE, criteria { caseId }: catalog cookbook realtime-case-subscription.md, Pega's own getCaseSubscription), reads the
// case again when it arrives, and unsubscribes when it goes.
function messagingPega() {
  const pushes: Array<{ id: string; filter: unknown; handler: () => void; context: unknown }> = [];
  const dropped: string[] = [];
  const pega = documentedPega({ getMessagingServiceManager: () => ({
    subscribe: (filter: unknown, handler: () => void, context: unknown, id: string) => { pushes.push({ id, filter, handler, context }); return id; },
    unsubscribe: (id: string) => dropped.push(id),
  }) });
  return { ...pega, pushes, dropped };
}

test('a case push from another session (matcher CASE, criteria caseId) reads the case again; unmounting unsubscribes', async () => {
  const { rest, pushes, dropped, getPConnect } = messagingPega();
  const { unmount } = render(<CaseLive spec={{ kind: 'casesummary', text: 'Case', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Lemon cake');
  const casePush = pushes.find(push => (push.filter as { matcher: string }).matcher === 'CASE')!;
  expect(casePush.filter).toEqual({ matcher: 'CASE', criteria: { caseId: 'MYORG-APP-WORK RC-7' } });
  expect(casePush.context).toBe('app/primary_1');
  const reads = () => rest.filter(call => call.path.includes('/cases/MYORG-APP-WORK%20RC-7')).length;
  const before = reads();
  act(() => { casePush.handler(); casePush.handler(); });
  await waitFor(() => expect(reads()).toBe(before + 1)); // two pushes in a row: one read
  unmount();
  expect(dropped).toContain(casePush.id);
});

test('the attachments widget keeps its file push (ATTACHMENTS) beside the case push', async () => {
  const { pushes, getPConnect } = messagingPega();
  render(<CaseLive spec={{ kind: 'attachments', text: 'Files', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  await screen.findByText('Recipe');
  expect(pushes.map(push => push.filter)).toEqual(expect.arrayContaining([
    { matcher: 'ATTACHMENTS', criteria: { ID: 'MYORG-APP-WORK RC-7' } },
    { matcher: 'CASE', criteria: { caseId: 'MYORG-APP-WORK RC-7' } },
  ]));
});

test('a case preview listens for the case it previews, not the open case', async () => {
  const { pushes, getPConnect } = messagingPega();
  const preview = () => ({ ...getPConnect(), getValue: (path: string) => (path === 'caseInfo.ID' ? 'MYORG-APP-WORK RC-7' : path === '.OtherCase' ? 'RC-9' : undefined) });
  render(<CaseLive spec={{ kind: 'casepreview', text: 'Preview', detail: '', value: 0, options: {}, property: 'OtherCase' }} getPConnect={preview} />);
  await waitFor(() => expect(pushes.map(push => push.filter)).toContainEqual({ matcher: 'CASE', criteria: { caseId: 'MYORG-APP-WORK RC-9' } }));
  expect(pushes.some(push => (push.filter as { criteria: { caseId?: string } }).criteria.caseId === 'MYORG-APP-WORK RC-7')).toBe(false);
});

test('without Pega\'s messaging service (on-premises without it) the widget still shows the case', async () => {
  const { getPConnect } = documentedPega({ getMessagingServiceManager: () => { throw new Error('no service'); } });
  render(<CaseLive spec={{ kind: 'casesummary', text: 'Case', detail: '', value: 0, options: {} }} getPConnect={getPConnect} />);
  expect(await screen.findByText('Lemon cake')).toBeTruthy();
});
