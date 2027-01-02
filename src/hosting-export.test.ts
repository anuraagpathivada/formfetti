import assert from 'node:assert/strict';
import test from 'node:test';
import { createDesign } from './studio.ts';
import { addStep, createFlow, createStep } from './flow.ts';
import { exportFlowApp } from './flow-export.ts';
import { SECURITY_HEADERS } from './hosting-export.ts';
import { parseLintReport } from './pega-lint.ts';
import { CUSTOM_FORMAT, checkCustom, parseCustom } from './custom-components.ts';

test('an exported case type app carries what it needs to go online, and its guide names the real headers', () => {
  let flow = createFlow('Claims `x`\n# y', 'ORG-App-Work-Claim');
  flow = addStep(flow, flow.stages[0].id, createStep('Enter', 'assignment', 'a', 'Enter'));
  const files = exportFlowApp(flow, { a: createDesign('blank') });
  for (const name of ['Dockerfile', '.dockerignore', 'HOSTING.md', 'hosting/nginx.conf.template', 'hosting/security-headers.conf', 'hosting/pega.envsh']) assert.ok(files[name], name);
  for (const [name, value] of SECURITY_HEADERS) { assert.ok(files['HOSTING.md'].includes(value), name); assert.ok(files['hosting/security-headers.conf'].includes(`add_header ${name} "${value}" always;`), name); }
  assert.match(files['HOSTING.md'].split('\n')[0], /^# Put Claims +x +# y online$/);
  assert.match(files['.dockerignore'], /^\.env\*$/m);
  assert.match(files['hosting/nginx.conf.template'], /proxy_ssl_verify on;/);
  assert.match(SECURITY_HEADERS[0][1], /script-src 'self'; /);
  assert.match(files['README.md'], /HOSTING\.md/);
  assert.match(files['vite.config.ts'], /plugins: \[ownFonts,/);
});

test('a parse error in Pega\'s lint report is a problem, not a pass', () => {
  assert.deepEqual(parseLintReport('/x/Custom1.tsx\n  4:18  error  Parsing error: Expression expected\n  5:1  error  Unexpected console statement  no-console\n', 'Custom1.tsx').map(item => [item.line, item.message, item.rule]), [[4, 'Parsing error: Expression expected', 'syntax'], [5, 'Unexpected console statement', 'no-console']]);
});

test('a colour word in a title is a word; in a style it is a colour', () => {
  const named = (markup: string) => checkCustom(parseCustom({ format: CUSTOM_FORMAT, name: 'T', kind: 'template', markup, settings: [] }), {}).checks.some(check => check.id === 'colour-named');
  assert.equal(named('<p title="Gold and silver members">Hello there</p>'), false);
  assert.equal(named('<p style="color: gold">Hello there</p>'), true);
  assert.equal(named('<svg aria-label="x"><rect fill="red" /></svg>'), true);
});
