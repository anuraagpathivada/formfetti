// Runs every unit test file of the studio with node's test runner: *.test.ts anywhere under src/, server/ and
// scripts/ (found here, so a new test file can never be left out of a hand-kept list). npm test runs it;
// npm run coverage adds node's built-in coverage report (--coverage).
// Usage: node scripts/run-tests.mjs [--coverage] [extra node --test flags]
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const TEST_DIRS = ['src', 'server', 'scripts'];

/** Every *.test.ts under src/, server/ and scripts/ (relative to the repo root, '/' separators, sorted). */
export function testFiles(base = root) {
  const found = [];
  const walk = dir => {
    for (const entry of readdirSync(path.join(base, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.test.ts')) found.push(rel);
    }
  };
  TEST_DIRS.forEach(walk);
  return found.sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const coverage = args.includes('--coverage');
  const extra = args.filter(arg => arg !== '--coverage');
  const flags = ['--experimental-strip-types', '--test', ...(coverage ? ['--experimental-test-coverage'] : []), ...extra];
  const result = spawnSync(process.execPath, [...flags, ...testFiles()], { stdio: 'inherit', cwd: root });
  process.exit(result.status ?? 1);
}
