// Prettier check for new files only: the existing code predates the Prettier config and is not reformatted (a
// codebase-wide rewrite would bury every real change). Checks the files given as arguments, or else the .ts/.tsx/
// .mjs/.js/.json/.css files added since this branch left main (plus untracked ones).
// Usage: npm run format:check [-- files...]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
let files = process.argv.slice(2);
if (!files.length) {
  const base = git('merge-base', 'HEAD', 'main');
  files = git('diff', '--name-only', '--diff-filter=A', base, 'HEAD')
    .split('\n')
    .concat(git('ls-files', '--others', '--exclude-standard').split('\n'))
    .filter(file => file && /\.(tsx?|mjs|js|json|css)$/.test(file) && existsSync(file));
}
if (!files.length) {
  console.log('format:check: no new files to check.');
  process.exit(0);
}
const result = spawnSync(process.execPath, ['node_modules/prettier/bin/prettier.cjs', '--check', ...files], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
