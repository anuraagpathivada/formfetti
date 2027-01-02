// jsdom has no fetch; the module wraps window.fetch when it loads.
window.fetch = jest.fn(async () => new Response('')) as unknown as typeof fetch;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { applyConfigLink, chooseTicket, describeForStudio, restartSignIn, runnerConfig, signInChanges } = require('./config-override');

function store(entries: Record<string, string>) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

test('an expired or revoked Pega token is forgotten and sign-in restarts, at most once a minute', () => {
  const session = store({ rsTI_abc: 'token', rsSI_abc: 'session', other: 'keep', 'constellation-studio.run': 'design' });
  const local = store({ rsCI_abc: 'config', rsState: 'state', theme: 'light' });
  const reload = jest.fn();
  expect(restartSignIn([session, local], reload, 1_000_000)).toBe(true);
  expect([...session.data.keys()].sort()).toEqual(['constellation-studio.reauth', 'constellation-studio.run', 'other']);
  expect([...local.data.keys()]).toEqual(['theme']);
  expect(reload).toHaveBeenCalledTimes(1);
  // A server that keeps refusing within the minute shows its error instead of looping.
  session.setItem('rsTI_abc', 'token again');
  expect(restartSignIn([session, local], reload, 1_030_000)).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(restartSignIn([session, local], reload, 1_070_000)).toBe(true);
});

const link = (config: Record<string, unknown>) => btoa(JSON.stringify(config));

test('a configuration link that changes the Pega server, OAuth client or application is always confirmed', () => {
  localStorage.clear();
  const first = { server: 'https://pega.example/prweb', clientId: 'C1', appAlias: 'app', caseType: 'Org-App-Work-A' };
  const refuse = jest.fn(() => false);
  expect(applyConfigLink(link(first), refuse, [store({})])).toBe(false);
  expect(refuse).toHaveBeenCalledTimes(1);
  expect(runnerConfig()).toEqual({});

  const accept = jest.fn(() => true);
  expect(applyConfigLink(link(first), accept, [store({})])).toBe(true);
  expect(runnerConfig()).toMatchObject(first);

  // Same server, client and application: only the case type changes, no question.
  const silent = jest.fn(() => true);
  expect(applyConfigLink(link({ ...first, caseType: 'Org-App-Work-B' }), silent, [store({})])).toBe(true);
  expect(silent).not.toHaveBeenCalled();
  expect(runnerConfig().caseType).toBe('Org-App-Work-B');

  // Another application on the same server is asked too, and keeps the saved sign-in.
  const session = store({ rsTI_C1: 'token' });
  expect(applyConfigLink(link({ ...first, appAlias: 'other' }), accept, [session])).toBe(true);
  expect(accept).toHaveBeenCalledTimes(2);
  expect(session.data.has('rsTI_C1')).toBe(true);

  // Another server forgets the saved Pega sign-in; refused, nothing changes.
  const before = runnerConfig();
  expect(applyConfigLink(link({ ...first, server: 'https://evil.example/prweb' }), refuse, [session])).toBe(false);
  expect(runnerConfig()).toEqual(before);
  expect(session.data.has('rsTI_C1')).toBe(true);
  expect(applyConfigLink(link({ ...first, appAlias: 'other', server: 'https://new.example/prweb' }), accept, [session])).toBe(true);
  expect(session.data.has('rsTI_C1')).toBe(false);
  expect(signInChanges({ server: 'https://a', clientId: 'x' }, { server: 'https://a', clientId: 'y', appAlias: '' })).toEqual(['clientId']);
});

test('a runner ticket comes from the opening studio window; one in the address only with an opener and a confirmation', async () => {
  const hash = 'a'.repeat(64), sent = 'b'.repeat(64);
  const yes = jest.fn(() => true), no = jest.fn(() => false);
  expect(await chooseTicket(undefined, true, async () => sent, true, no)).toBe(sent);
  expect(await chooseTicket(hash, true, async () => sent, true, no)).toBe(sent);
  expect(no).not.toHaveBeenCalled();
  expect(await chooseTicket(hash, true, async () => null, false, yes)).toBeNull();
  expect(yes).not.toHaveBeenCalled();
  expect(await chooseTicket(hash, true, async () => null, true, no)).toBeNull();
  expect(await chooseTicket(hash, true, async () => null, true, yes)).toBe(hash);
  expect(await chooseTicket(undefined, false, async () => sent, true, yes)).toBeNull();
});

test('the studio gets Pega’s own words for a refusal, never a piece of the answer', () => {
  expect(describeForStudio(422, '{"errorDetails":[{"localizedValue":"Excess is required"}]}')).toBe('422: Excess is required');
  expect(describeForStudio(400, '{"customer":"Alice Smith"}')).toBeUndefined();
  expect(describeForStudio(403, '<html>Alice Smith</html>')).toBeUndefined();
});
