import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintMessages, lintPackage, lintWithPega, parseLintReport } from './pega-lint.ts';
import { CUSTOM_FORMAT, checkCustom, parseCustom } from './custom-components.ts';
import { REACT_STARTER } from './react-starter.ts';
import { resolveTheme } from './themes.ts';

const colors = resolveTheme({ theme: 'constellation', radius: 10, primary: '' });
const react = (code: string) => parseCustom({ format: CUSTOM_FORMAT, name: 'Meter', kind: 'react', markup: '', code, settings: [{ key: 'label', label: 'Label', type: 'text', default: 'x' }], sample: {} });

// Seen live 2026-11-26: Publish to Pega refused an AI-built component that passed every studio check.
const REPORT = `Customfe17113eecdd8ac0.tsx
  86:5  error  Do not nest ternary expressions  no-nested-ternary
  88:9  error  Do not nest ternary expressions  no-nested-ternary

index.tsx
  3:1  warning  Unexpected console statement  no-console

✖ 3 problems (2 errors, 1 warning)`;

test("Pega's lint report: the component's own lines with line numbers; other files named in the message", () => {
  const problems = parseLintReport(REPORT, 'Customfe17113eecdd8ac0.tsx');
  assert.deepEqual(problems.map(problem => [problem.line, problem.severity, problem.rule]), [[86, 'error', 'no-nested-ternary'], [88, 'error', 'no-nested-ternary'], [0, 'warning', 'no-console']]);
  assert.match(problems[2].message, /^index\.tsx: Unexpected console/);
  assert.deepEqual(lintMessages({ ok: false, problems: problems.slice(0, 1), error: '' }), ["Pega's lint, line 86: Do not nest ternary expressions (no-nested-ternary)"]);
  assert.deepEqual(lintMessages({ ok: false, problems: [], error: 'config.json refused' }), ["Pega's lint: config.json refused"]);
  assert.deepEqual(lintMessages({ ok: true }), []);
});

test('the lint package is the component alone in a form template, its code in its own Custom file', () => {
  const pkg = react(REACT_STARTER);
  const { componentKey, file, files } = lintPackage(pkg, colors);
  assert.equal(componentKey, 'Studio_Forms_LintCheck');
  assert.match(file, /^Custom\w+\.tsx$/);
  assert.equal(files[file], REACT_STARTER);
  assert.ok(files['config.json'] && files['index.tsx'] && files['studio-component.ts']);
});

test('lintWithPega asks the publisher for lint only (no Pega token) and reads its answer', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const answer = (body: unknown, status = 200) => async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init: init! }); return new Response(JSON.stringify(body), { status }); };
  const pkg = react(REACT_STARTER);
  assert.deepEqual(await lintWithPega(pkg, colors, { pegaVersion: '26.1' }, 'session-token', answer({ ok: true }) as typeof fetch), { ok: true });
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(calls[0].url, '/publish-template/26.1');
  assert.equal(headers['x-publish-mode'], 'lint');
  assert.equal(headers['x-studio-session'], 'session-token');
  assert.equal(headers.Authorization, undefined);
  const { file } = lintPackage(pkg, colors);
  const refused = await lintWithPega(pkg, colors, { pegaVersion: '26.1' }, null, answer({ ok: false, error: 'lint', lint: REPORT.replace('Customfe17113eecdd8ac0.tsx', file) }) as typeof fetch);
  assert.equal(refused.ok, false);
  assert.equal(!refused.ok && refused.problems[0].line, 86);
  await assert.rejects(lintWithPega(pkg, colors, { pegaVersion: '26.1' }, null, answer({ error: 'Too many lint checks.' }, 429) as typeof fetch), /Too many lint checks/);
});

test('the React starter passes the studio checks (no inline styles: Pega refuses style={{…}})', () => {
  assert.doesNotMatch(REACT_STARTER, /style=\{\{/);
  const result = checkCustom(react(REACT_STARTER), colors);
  assert.deepEqual(result.checks.filter(check => !check.ok).map(check => check.message), []);
});

test("direct DOM work is refused like Pega's component skill asks (React state and refs instead)", () => {
  const code = REACT_STARTER.replace('const add = () => {', "const add = () => {\n    document.querySelector('p');");
  const failed = checkCustom(react(code), colors).checks.filter(check => !check.ok).map(check => check.message).join(' ');
  assert.match(failed, /direct DOM access/);
});
