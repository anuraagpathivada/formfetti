import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserName, feedbackProblem, issueUrl, recentErrors, rememberError, reportContext } from './feedback.ts';

test('reports never carry addresses or tokens from error messages', () => {
  rememberError('Publish failed (401) at https://pega.example.com/prweb/api: Bearer abc.def.ghi rejected; secret=xyz');
  const [last] = recentErrors().slice(-1);
  assert.doesNotMatch(last.text, /pega\.example\.com|abc\.def\.ghi|xyz/);
  assert.match(last.text, /<address>/);
  for (let index = 0; index < 20; index++) rememberError(`error ${index}`);
  assert.equal(recentErrors().length, 8);
});

test('the browser is described without its full fingerprint', () => {
  assert.equal(browserName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'), 'Chrome 141 on macOS');
  assert.equal(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 Edg/141.0'), 'Edge 141 on Windows');
  assert.equal(browserName('nothing'), 'Unknown browser');
});

test('drafts follow the database limits; the context is trimmed', () => {
  assert.match(feedbackProblem({ kind: 'bug', title: 'ab', body: '', attachDesign: false }), /title/);
  assert.equal(feedbackProblem({ kind: 'bug', title: 'Publish stops', body: 'x', attachDesign: false }), '');
  assert.match(feedbackProblem({ kind: 'suggestion', title: 'Idea', body: 'x'.repeat(4001), attachDesign: false }), /4000/);
  const context = reportContext({ panel: 'x'.repeat(500), components: 3 }, 'abc123 · 2026-11-17');
  assert.equal((context.place.panel as string).length, 120);
  assert.ok(JSON.stringify(context).length < 8000);
});

test('without an account the issue form opens filled in, without the place in the studio, and never too long for GitHub', () => {
  const context = { ...reportContext({ panel: 'secret-panel', pegaConnected: true, pegaVersion: '26.1.2' }, 'abc123'), browser: 'Chrome 141 on macOS', errors: [{ at: '', text: 'Failed at <address>' }] };
  const bug = new URL(issueUrl({ kind: 'bug', title: ' Publish & stops ', body: 'I clicked #1', attachDesign: false }, context));
  assert.equal(bug.origin + bug.pathname, 'https://github.com/anuraagpathivada/formfetti/issues/new');
  assert.equal(bug.searchParams.get('template'), 'problem.yml');
  assert.equal(bug.searchParams.get('title'), 'Publish & stops');
  assert.equal(bug.searchParams.get('version'), '26.1.2');
  assert.match(bug.searchParams.get('what')!, /^I clicked #1\n\nStudio abc123 · Chrome 141 on macOS\nError shown: Failed at <address>$/);
  assert.doesNotMatch(bug.href, /secret-panel/);
  const idea = new URL(issueUrl({ kind: 'suggestion', title: 'Idea', body: '日本🙂'.repeat(1300), attachDesign: false }, context));
  assert.equal(idea.searchParams.get('template'), 'idea.yml');
  assert.ok(idea.href.length <= 7000 && idea.searchParams.get('need')!.endsWith('…'));
});
