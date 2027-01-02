#!/usr/bin/env node
// Leak check for a public tree (release step; codebase review 2026-12-23: the guard was a hand-run grep, and once a
// private file slipped in through a merge). Run it in the folder of the tree to publish:
//   LEAK_PATTERNS='name|other' node scripts/check-leaks.mjs [folder]    (or --no-names to check without names)
// It fails (exit 1) when a tracked file is on a private path (internal notes, QA records, live-run scripts, review
// briefs) or holds a Pega trial host or a personal mail address. Personal names are not written here (this file is
// public): give them as regular expressions in LEAK_PATTERNS ("a|b", case ignored), allowed only in the files Pega's
// licence and the terms name their author in (NAME_ALLOWED below).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const noNames = args.includes('--no-names');
const folder = path.resolve(args.find(arg => !arg.startsWith('--')) ?? '.');
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);

/** Paths that stay in the private working repo. */
const PRIVATE_PATHS = [
  /^CLAUDE\.md$/, /^AGENTS\.md$/, /^\.github\/copilot-instructions\.md$/, /^\.claude\//, /^brief-[^/]*\.md$/,
  /^docs\/(history|backlog|operations|product-direction|pega-docs-coverage|pega-configuration|pega-guidance|capabilities)\.md$/, /^docs\/[^/]*plan[^/]*\.md$/,
  /^docs\/(qa|ux|security)\//, /^scripts\/(video|b08|h3)\//, /^scripts\/qa-/, /^scripts\/docs-capabilities\.ts$/, /^scripts\/(pega-versions-nightly|feedback-daily)\.mjs$/,
  /^scripts\/snapshot-templates\.ts$/, /^server\/fake-authoring-tool\.mjs$/, /^src\/authoring-app\.test\.ts$/, /^src\/redesign-guard\.test\.ts$/,
  /^\.db-backups\//, /^migration\//, /^\.feedback\//, /^\.release-runs\//, /^\.env(\.|$)(?!example$)/,
];
/** Files that may name the author and give a contact address (licence, notice, terms and privacy notice). */
const NAME_ALLOWED = new Set(['LICENSE', 'NOTICE', 'docs/terms.md', 'docs/privacy-notice.md']);
const CONTENT = [
  { name: 'a Pega trial host', pattern: /\b[a-z0-9][a-z0-9-]*\.pegace\.net\b/i },
  { name: 'a personal mail address', pattern: /\b[\w.+-]+@(gmail|googlemail|outlook|hotmail|live|msn|aol|yahoo|icloud|me|protonmail|gmx|yandex|zoho)\.com\b|\b[\w.+-]+@(proton\.me|pm\.me|gmx\.(de|net)|yahoo\.co\.\w+|hotmail\.co\.\w+|outlook\.\w+)\b/i, allowed: NAME_ALLOWED },
];
const extra = (process.env.LEAK_PATTERNS ?? '').trim();
const names = extra ? new RegExp(extra, 'i') : undefined;
// Without names the check would pass while the author's name is still in the tree: refuse unless asked not to.
if (!names && !noNames) { console.error('Leak check: give the names to look for in LEAK_PATTERNS ("a|b"), or pass --no-names.'); process.exit(2); }

const problems = [];
for (const file of files) {
  if (PRIVATE_PATHS.some(pattern => pattern.test(file))) { problems.push(`${file}: a private path`); continue; }
  let text;
  try { text = readFileSync(path.join(folder, file)); } catch { continue; }
  if (text.includes(0)) continue; // binary
  const content = text.toString('utf8');
  for (const { name, pattern, allowed } of CONTENT) if (!allowed?.has(file) && pattern.test(content)) problems.push(`${file}: ${name}`);
  // The public repository's own address may stand anywhere: it is how people clone it.
  if (names && !NAME_ALLOWED.has(file) && names.test(content.replaceAll('github.com/anuraagpathivada/formfetti', ''))) problems.push(`${file}: a name from LEAK_PATTERNS`);
}
// Files not added yet count too (a regenerated tree before its commit). Pictures are not read: they come only from the
// docs build's redacted copies (scripts/build-docs.mjs).
// Only file names and the kind of leak are printed, never the matched text.
if (problems.length) { console.error(`Leak check failed (${problems.length}):\n${problems.map(line => `  ${line}`).join('\n')}`); process.exit(1); }
console.log(`Leak check passed: ${files.length} files${names ? ', names checked' : ' (--no-names: names not checked)'}.`);
