import { AUTH_FAILURES, actionProblem, chooseLook, embedAttributes, embedScriptUrl, parseWebEmbedConfig, safeServer, webEmbedProblems } from './web-embed';

const runner = { server: 'https://pega.example/prweb', appAlias: 'claims-app', clientId: 'SDK-CLIENT', caseType: 'MyOrg-Claims-Work-Claim' };
const full = {
  defaultLook: 'webEmbed',
  scriptUrl: 'https://static.pega.com/pega-embed.js',
  clientId: '55781676112059009508',
  authService: 'pega',
  themeID: 'pzBootes',
  casePage: 'assignmentWithStages',
  assignmentHeader: false,
  pegaServerUrl: '',
  frameOrigins: ['https://idp.example', 'ftp://nope'],
};

describe('webEmbedConfig parsing', () => {
  test('reads every documented setting and keeps only safe values', () => {
    expect(parseWebEmbedConfig(full)).toEqual({
      defaultLook: 'webEmbed',
      scriptUrl: 'https://static.pega.com/pega-embed.js',
      clientId: '55781676112059009508',
      authService: 'pega',
      themeID: 'pzBootes',
      casePage: 'assignmentWithStages',
      assignmentHeader: false,
      pegaServerUrl: '',
      frameOrigins: ['https://idp.example'],
    });
  });

  test('missing or broken config means the SDK look and nothing set up', () => {
    for (const raw of [undefined, null, 'text', 42, {}]) {
      expect(parseWebEmbedConfig(raw)).toEqual({ defaultLook: 'sdk', scriptUrl: '', clientId: '', authService: '', themeID: '', casePage: '', pegaServerUrl: '', frameOrigins: [] });
    }
    expect(parseWebEmbedConfig({ defaultLook: 'pega' }).defaultLook).toBe('sdk');
  });

  test('the embed script must be pega-embed.js over https (http only on this machine)', () => {
    expect(embedScriptUrl('https://static.pega.com/pega-embed.js')).toBe('https://static.pega.com/pega-embed.js');
    expect(embedScriptUrl('http://localhost:8080/c11n/pega-embed.js')).toBe('http://localhost:8080/c11n/pega-embed.js');
    expect(embedScriptUrl('http://static.example/pega-embed.js')).toBe('');
    expect(embedScriptUrl('https://static.example/other.js')).toBe('');
    expect(embedScriptUrl('https://user:pw@static.example/pega-embed.js')).toBe('');
    expect(embedScriptUrl('javascript:alert(1)//pega-embed.js')).toBe('');
    expect(embedScriptUrl(42)).toBe('');
  });

  test('theme, case page and server values that are not plain names or addresses are dropped', () => {
    const parsed = parseWebEmbedConfig({ themeID: 'pz"Bootes', casePage: 'full; x', pegaServerUrl: 'ftp://pega', clientId: 'a b' });
    expect(parsed).toMatchObject({ themeID: '', casePage: '', pegaServerUrl: '', clientId: '' });
    expect(parseWebEmbedConfig({ pegaServerUrl: 'https://pega.example/prweb/' }).pegaServerUrl).toBe('https://pega.example/prweb');
  });
});

describe('not configured: the runner says which setting is missing', () => {
  test('nothing set up names the script, the client ID and the server', () => {
    const problems = webEmbedProblems(parseWebEmbedConfig({}), {});
    expect(problems.map(problem => problem.setting)).toEqual(['webEmbedConfig.scriptUrl', 'webEmbedConfig.clientId', 'Pega server']);
    expect(problems[0].fix).toMatch(/Generate web embed code/);
  });

  test('set up: no problems; the studio\'s server is used when the snippet\'s is left empty', () => {
    expect(webEmbedProblems(parseWebEmbedConfig(full), runner, full)).toEqual([]);
    expect(webEmbedProblems(parseWebEmbedConfig({ ...full, pegaServerUrl: 'https://pega.example/prweb' }), {}, full)).toEqual([]);
  });

  test('values written but not accepted are reported, not silently ignored', () => {
    const raw = { ...full, scriptUrl: 'https://cdn.example/other.js', grantType: 'clientCreds', casePage: 'full page', themeID: 'my theme' };
    const settings = webEmbedProblems(parseWebEmbedConfig(raw), runner, raw).map(problem => problem.setting);
    expect(settings).toEqual(['webEmbedConfig.scriptUrl', 'webEmbedConfig.grantType', 'webEmbedConfig.casePage', 'webEmbedConfig.themeID']);
    expect(webEmbedProblems(parseWebEmbedConfig(raw), runner, raw)[0].fix).toMatch(/Not an https address ending in \/pega-embed\.js/);
    expect(webEmbedProblems(parseWebEmbedConfig(full), runner, { ...full, grantType: 'authCode' })).toEqual([]);
  });

  test('the online runner says the mode is local only', () => {
    expect(webEmbedProblems(parseWebEmbedConfig(full), runner, full, true)).toEqual([expect.objectContaining({ setting: 'Local runner only' })]);
  });
});

describe('<pega-embed> attributes', () => {
  test('create a case: Pega\'s attribute names, defaults left out, sign-in back to the runner\'s auth.html', () => {
    const attributes = embedAttributes(parseWebEmbedConfig(full), runner, { action: 'createCase', caseTypeID: runner.caseType }, 'http://localhost:3503');
    expect(attributes).toEqual({
      id: 'studioEmbed',
      action: 'createCase',
      caseTypeID: 'MyOrg-Claims-Work-Claim',
      appAlias: 'claims-app',
      pegaServerUrl: 'https://pega.example/prweb',
      clientId: '55781676112059009508',
      redirectUri: 'http://localhost:3503/auth.html',
      resumeOnReload: 'false',
      deferLoad: 'true',
      authService: 'pega',
      themeID: 'pzBootes',
      casePage: 'assignmentWithStages',
      assignmentHeader: 'false',
    });
    // Never the attributes Pega marks as not guardrail compliant, discouraged or not for production.
    for (const name of ['customCSS', 'theme', 'clientSecret', 'userIdentifier', 'password', 'staticContentUrl']) expect(attributes).not.toHaveProperty(name);
  });

  test('open an assignment; empty theme, case page and alias are left to Pega', () => {
    const attributes = embedAttributes(parseWebEmbedConfig({ scriptUrl: full.scriptUrl, clientId: 'C1' }), { server: 'https://pega.example/prweb' }, { action: 'openAssignment', assignmentID: 'ASSIGN-WORKLIST MYORG-APP-WORK C-1!STEP' }, 'http://localhost:3502');
    expect(attributes).toEqual({
      id: 'studioEmbed',
      action: 'openAssignment',
      assignmentID: 'ASSIGN-WORKLIST MYORG-APP-WORK C-1!STEP',
      pegaServerUrl: 'https://pega.example/prweb',
      clientId: 'C1',
      redirectUri: 'http://localhost:3502/auth.html',
      deferLoad: 'true',
    });
  });

  test('the snippet\'s own pegaServerUrl wins over the studio\'s server', () => {
    const attributes = embedAttributes(parseWebEmbedConfig({ ...full, pegaServerUrl: 'https://other.example' }), runner, { action: 'createCase', caseTypeID: 'A-B-Work-C' }, 'http://localhost:3503');
    expect(attributes.pegaServerUrl).toBe('https://other.example');
  });

  test('the action needs a case type class or an assignment ID', () => {
    expect(actionProblem({ action: 'createCase', caseTypeID: 'MyOrg-Claims-Work-Claim' })).toBe('');
    expect(actionProblem({ action: 'createCase', caseTypeID: '' })).toMatch(/case type class/);
    expect(actionProblem({ action: 'createCase', caseTypeID: 'a"><script>' })).toMatch(/case type class/);
    expect(actionProblem({ action: 'openAssignment', assignmentID: ' ' })).toMatch(/pyAssignmentKey/);
  });
});

describe('which look the runner opens with', () => {
  test('address beats the saved pick, which beats the config', () => {
    expect(chooseLook('?look=webEmbed', 'sdk', { defaultLook: 'sdk' })).toBe('webEmbed');
    expect(chooseLook('?look=sdk', 'webEmbed', { defaultLook: 'webEmbed' })).toBe('sdk');
    expect(chooseLook('', 'webEmbed', { defaultLook: 'sdk' })).toBe('webEmbed');
    expect(chooseLook('?look=other', 'nonsense', { defaultLook: 'webEmbed' })).toBe('webEmbed');
    expect(chooseLook('', null, { defaultLook: 'sdk' })).toBe('sdk');
  });

  test('review 2026-12-21: no wildcard hosts, no user info, no plain-http Pega server (the embed signs in directly)', () => {
    const parsed = parseWebEmbedConfig({ ...full, scriptUrl: 'https://*/pega-embed.js', pegaServerUrl: 'http://pega.example/prweb', frameOrigins: ['https://*', 'https://*.example.com', 'https://idp.example'] });
    expect(parsed.scriptUrl).toBe('');
    expect(parsed.pegaServerUrl).toBe('');
    expect(parsed.frameOrigins).toEqual(['https://idp.example']);
    expect(safeServer('https://pega.example/prweb/')).toBe('https://pega.example/prweb');
    expect(safeServer('http://localhost:8080/prweb')).toBe('http://localhost:8080/prweb');
    for (const bad of ['http://pega.example/prweb', 'https://*.example', 'https://u:p@pega.example', 'javascript:alert(1)']) expect(safeServer(bad)).toBe('');
    // A refused pegaServerUrl is named; an http studio server is not used by the embed.
    const set = parseWebEmbedConfig({ scriptUrl: full.scriptUrl, clientId: full.clientId, pegaServerUrl: 'http://pega.example/prweb' });
    expect(webEmbedProblems(set, runner, { pegaServerUrl: 'http://pega.example/prweb' }).map(p => p.setting)).toEqual(['webEmbedConfig.pegaServerUrl']);
    const httpRunner = { ...runner, server: 'http://pega.example/prweb' };
    expect(webEmbedProblems(parseWebEmbedConfig({ scriptUrl: full.scriptUrl, clientId: full.clientId }), httpRunner).map(p => p.setting)).toEqual(['Pega server']);
    expect(embedAttributes(parseWebEmbedConfig({ scriptUrl: full.scriptUrl, clientId: full.clientId }), httpRunner, { action: 'createCase', caseTypeID: 'A-B' }, 'http://localhost:3503').pegaServerUrl).toBe('');
  });

  test('every documented embedauthfail reason has a plain message', () => {
    expect(Object.keys(AUTH_FAILURES).sort()).toEqual(['login_cancelled', 'popup_blocked', 'popup_disallowed', 'server_error', 'timeout_exceeded']);
  });
});
