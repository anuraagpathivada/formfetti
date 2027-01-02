import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ALLOWED, check, parseCatalog, readCatalog, scanSource, scannedFiles, stripComments } from './check-pcore-catalog.ts';

const README = `| [references/pconnect-actions-api.md](./references/pconnect-actions-api.md) | \`ActionsApi\` | \`pConn.getActionsApi()\` |
| [references/pconnect-case-info.md](./references/pconnect-case-info.md) | \`CaseInfo\`, \`LocalizationService\` | \`pConn.getCaseInfo()\`, \`pConn.getLocalizationService()\` |`;

const small = () => parseCatalog({
  'README.md': README,
  'references/pcore-misc-utilities.md': '# PCore\n## `getConstants()`\n## `getContainerUtils()`\n## `getAttachmentUtils()`\n## `getStore()`\nprose `notAMethod(` in text\n',
  'references/pcore-case-details.md': '# Details\nintro `ignored()`\n## ContainerUtils (via `PCore.getContainerUtils()`)\n| Method | Signature |\n| `getActiveContainerItemName(target)` | `(target: string)` |\n## AttachmentUtils (via `PCore.getAttachmentUtils()`)\n| `downloadAttachment(id, context)` | x |\n',
  'references/pconnect-state-config.md': '# PConnect\n## `getValue(path)`\n## `getActionsApi()`\n## `getLocalizationService()`\n## `isVisible()`\n',
  'references/pconnect-actions-api.md': '# ActionsApi\n## Case\n### `openLocalAction(actionID, options)`\n### `approveCase(id)` / `rejectCase(id)`\n',
  'references/pconnect-case-info.md': '# Both\n## CaseInfo\n### `getID()`\n## LocalizationService\n### `getLocalizedText(input)`\n',
});

test('parseCatalog reads headings, method tables, "via" sections and the README sub-API table', () => {
  const catalog = small();
  const has = (receiver: string, name: string) => catalog.methods.get(receiver)?.has(name) ?? false;
  assert.ok(has('PCore', 'getContainerUtils'));
  assert.ok(!has('PCore', 'notAMethod'), 'prose is not a method');
  assert.ok(has('ContainerUtils', 'getActiveContainerItemName'));
  assert.ok(!has('ContainerUtils', 'ignored'), 'text before the first section belongs to no class');
  assert.ok(has('AttachmentUtils', 'downloadAttachment'));
  assert.ok(has('PConnect', 'isVisible'));
  assert.ok(has('ActionsApi', 'approveCase') && has('ActionsApi', 'rejectCase'), 'both names of a combined heading');
  assert.ok(has('CaseInfo', 'getID') && has('LocalizationService', 'getLocalizedText') && !has('CaseInfo', 'getLocalizedText'));
  assert.equal(catalog.returns.get('PCore.getContainerUtils'), 'ContainerUtils');
  assert.equal(catalog.returns.get('PConnect.getActionsApi'), 'ActionsApi');
  assert.equal(catalog.returns.get('PConnect.getLocalizationService'), 'LocalizationService');
  assert.ok(has('Store', 'subscribe') && catalog.returns.get('PCore.getStore') === 'Store');
});

test("the vendored catalog (Pega's 26.1.12 kit) documents the swaps the plan names and not the calls it replaces", () => {
  const catalog = readCatalog();
  const has = (receiver: string, name: string) => catalog.methods.get(receiver)?.has(name) ?? false;
  for (const [receiver, name] of [['PCore', 'getContainerUtils'], ['ContainerUtils', 'getActiveContainerItemName'], ['ContainerUtils', 'getDataContextName'], ['PConnect', 'isVisible'], ['PConnect', 'getValue'], ['ActionsApi', 'openLocalAction'], ['ActionsApi', 'refreshCaseView'], ['LocalizationService', 'getLocalizedDataPage'], ['AttachmentUtils', 'downloadAttachment'], ['CaseFollowerApi', 'addCaseFollower'], ['PubSubUtils', 'subscribe'], ['ListActions', 'getSelectedRows'], ['RestClient', 'invokeCustomRestApi'], ['DataPageUtils', 'getDataAsync']]) {
    assert.ok(has(receiver, name), `${receiver}.${name} documented`);
  }
  for (const [receiver, name] of [['ContainerUtils', 'getActiveContainerItemContext'], ['PConnect', 'getComputedVisibility'], ['AttachmentUtils', 'downloadDocument'], ['PConnect', 'getLocaleRuleNameFromKeys']]) {
    assert.ok(!has(receiver, name), `${receiver}.${name} not documented`);
  }
});

const uses = (source: string) => scanSource(source, 'x.tsx', small()).map(use => `${use.receiver}.${use.member}`);

test('scanSource follows PCore and PConnect chains, casts and optional calls', () => {
  assert.deepEqual(uses('PCore.getContainerUtils().getActiveContainerItemContext("app/primary")'), ['PCore.getContainerUtils', 'ContainerUtils.getActiveContainerItemContext']);
  assert.deepEqual(uses('(window as unknown as { PCore?: any }).PCore?.getAttachmentUtils?.()?.downloadDocument?.(id)'), ['PCore.getAttachmentUtils', 'AttachmentUtils.downloadDocument']);
  assert.deepEqual(uses('window.PCore.getConstants().CASE_INFO.CASE_INFO_ID'), ['PCore.getConstants'], 'members of an undescribed result are not checked');
  assert.deepEqual(uses('getPConnect().getActionsApi().openLocalAction("a", {})'), ['PConnect.getActionsApi', 'ActionsApi.openLocalAction']);
  assert.deepEqual(uses('item.getPConnect?.().getComputedVisibility?.()'), ['PConnect.getComputedVisibility']);
  assert.deepEqual(uses('(pConnect as any).viewName || (child.props.getPConnect() as any).isVisible()'), ['PConnect.viewName', 'PConnect.isVisible'], 'properties count; casts keep the type');
  assert.deepEqual(uses('pConn\n  .getValue(".A")'), ['PConnect.getValue'], 'chains across lines');
  assert.deepEqual(uses('foo.pConnect.bar(); thing.PCore.x(); const { PCore } = y;'), [], 'only receivers that start an expression');
});

test('scanSource resolves aliases to their nearest declaration', () => {
  assert.deepEqual(uses('const pcore = (): any => (window as any).PCore;\nconst core = pcore();\ncore.getAttachmentUtils().downloadDocument(1); pcore()?.getConstants?.();'),
    ['PCore.getAttachmentUtils', 'AttachmentUtils.downloadDocument', 'PCore.getConstants']);
  assert.deepEqual(uses('const actions = pConnect?.getActionsApi?.();\nactions.openLocalAction("x"); actions.fly();'), ['PConnect.getActionsApi', 'ActionsApi.openLocalAction', 'ActionsApi.fly']);
  assert.deepEqual(uses('function a() { const actions = pConn.getActionsApi(); actions.approveCase(1); }\nfunction b() { let actions: ListActions | undefined; actions.insert({}); }'),
    ['PConnect.getActionsApi', 'ActionsApi.approveCase'], 'a later declaration without a known value ends the alias');
  assert.deepEqual(uses('const pConnect = (() => { try { return getPConnect?.(); } catch { return undefined; } })();\npConnect.getValue(".A");'),
    ['PConnect.getValue'], 'the usual names stay a PConnect when their value is not understood');
});

test('scanSource reads generated code strings and skips comments', () => {
  assert.deepEqual(uses("const code = '  const pcore = (window as any).PCore;\\n  pcore?.getLocaleUtils?.();';"), ['PCore.getLocaleUtils']);
  assert.deepEqual(uses('// PCore.getContainerUtils().old()\n/* pConn.gone() */ const url = "https://x"; pConn.isVisible();'), ['PConnect.isVisible']);
  assert.equal(stripComments('a // b\nc').split('\n').length, 2, 'line numbers stay');
  assert.equal(scanSource('\n\npConn.isVisible()', 'x', small())[0].line, 3);
});

test('check fails on undocumented calls and on allow-list entries nothing uses', () => {
  const catalog = small();
  const report = check({ 'a.tsx': 'pConn.getComputedVisibility(); pConn.isVisible(); PCore.getContainerUtils().getActiveContainerItemContext(); pConn.mystery();' }, catalog, {
    'PConnect.getComputedVisibility': { plan: 'A3', kind: 'replace', why: '' },
    'ContainerUtils.getActiveContainerItemContext': { plan: 'A2', kind: 'replace', why: '' },
    'AttachmentUtils.downloadDocument': { plan: 'A9', kind: 'replace', why: '' },
  });
  assert.deepEqual(report.failures.map(use => `${use.receiver}.${use.member}`), ['PConnect.mystery']);
  assert.deepEqual(report.allowed.map(use => use.plan).sort(), ['A2', 'A3']);
  assert.deepEqual(report.stale, ['AttachmentUtils.downloadDocument']);
});

test('the code shipped into Pega and the runner passes, every allow-list entry is still used and cites the plan', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const files = scannedFiles();
  assert.ok(files.includes('src/runtime/StudioCaseLive.tsx') && files.includes('pega-runner/src/studio/StudioForm.tsx') && files.includes('src/pega-fields.ts') && files.includes('src/studio.ts'));
  assert.ok(!files.some(file => /\.test\.|-source\.ts$/.test(file)));
  const report = check(Object.fromEntries(files.map(file => [file, readFileSync(path.join(root, file), 'utf8')])), readCatalog());
  assert.deepEqual(report.failures, []);
  assert.deepEqual(report.stale, []);
  for (const [key, entry] of Object.entries(ALLOWED)) assert.ok(entry.kind === 'unplanned' ? entry.plan === 'none yet' : /^A\d+/.test(entry.plan), key);
});
