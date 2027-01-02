// The checks to run before every push (GitHub Actions are off): npm run check, audit:layout, audit:controls, audit:design,
// check:pega-versions and test:runner (plus lint:dx when src/ changed), one at a time, stopping at the first failure. Run by .githooks/pre-push once
// `npm run hooks:install` has pointed git at .githooks; run by hand with `npm run check:pre-push`.
// Skip once (for example a docs-only push) with `git push --no-verify`.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const steps = ['check', 'audit:layout', 'audit:controls', 'audit:design', 'check:pega-versions', 'test:runner'];
// Studio source reaches the components Pega receives, and Pega refuses a publish with any lint warning (2026-12-22: a
// runner fix pushed runTarget to cognitive complexity 46 of 45 and every template with clicks failed to publish).
// So Pega's lint (lint:dx) runs whenever the refs being pushed (git passes "<local ref> <local sha> <remote ref> <remote sha>"
// lines on stdin) change non-test files under src/, the lint itself or the Pega locks; always when run by hand, for a new
// branch, or when a diff cannot be read.
const ZERO = /^0+$/;
const pushed = (() => { try { return process.stdin.isTTY ? '' : readFileSync(0, 'utf8'); } catch { return ''; } })()
  .split('\n').map(line => line.trim().split(/\s+/)).filter(parts => parts.length === 4);
const lintable = file => (/^src\//.test(file) && !/\.test\.tsx?$/.test(file)) || /^scripts\/lint-dx\.ts$|^publish-locks\//.test(file);
const needsLint = !pushed.length || pushed.some(([, local, , remote]) => {
  if (ZERO.test(local)) return false;
  if (ZERO.test(remote)) return true;
  const diff = spawnSync('git', ['diff', '--name-only', `${remote}...${local}`], { encoding: 'utf8' });
  return diff.status !== 0 || diff.stdout.split('\n').some(lintable);
});
if (needsLint) steps.push('lint:dx');
const memory = { 'lint:dx': '--max-old-space-size=6144' };
for (const step of steps) {
  console.log(`\npre-push: npm run ${step}`);
  const started = Date.now();
  const env = memory[step] ? { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} ${memory[step]}`.trim() } : process.env;
  const result = spawnSync(npm, ['run', step], { stdio: 'inherit', shell: process.platform === 'win32', env });
  if (result.status !== 0) {
    console.error(`\npre-push: npm run ${step} failed, so nothing was pushed. Fix it, or push with --no-verify.`);
    process.exit(result.status ?? 1);
  }
  console.log(`pre-push: npm run ${step} passed (${Math.round((Date.now() - started) / 1000)} s).`);
}
console.log('\npre-push: all checks passed.');
