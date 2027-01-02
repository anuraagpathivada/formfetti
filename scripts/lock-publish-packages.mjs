// Writes publish-locks/<25|26>/package.json and package-lock.json from scripts/publish-packages.mjs (plus Tailwind for the
// snapshot documents), so every install of the publisher's packages (local studio, online build, verify scripts) gets
// exactly the same dependency tree with `npm ci`. Run after changing publish-packages.mjs: npm run lock:publish
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBasePatch, lintPackages, patchPackages, patchesOf, publishPackages, tailwindPackages } from './publish-packages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const split = spec => { const at = spec.lastIndexOf('@'); return [spec.slice(0, at), spec.slice(at + 1)]; };

/** Pega's lint plugins declare older ESLint peers (eslint-plugin-sonarjs 0.23: eslint <= 8); Pega's starter installs
 * them anyway, so the lock is made and installed with legacy peer dependencies. */
export const NPMRC = 'legacy-peer-deps=true\n';

/** The package.json a lock is made from: exact versions, nothing else. With `patch`, that patch's Cosmos. */
export function lockManifest(version, patch) {
  const packages = patch ? patchPackages(String(version), patch) : publishPackages[version];
  return { name: patch ? `studio-publish-${patch}` : `studio-publish-${version}`, private: true, dependencies: Object.fromEntries([...packages, ...lintPackages[version], ...tailwindPackages].map(split).sort(([a], [b]) => a.localeCompare(b))) };
}

/** Where a lock lives: publish-locks/<line> for the base install, publish-locks/<line>/patches/<patch> for the others. */
export const lockFolder = (version, patch) => patch && !isBasePatch(patch) ? path.join(root, 'publish-locks', String(version), 'patches', patch) : path.join(root, 'publish-locks', String(version));

// Supply-chain guard (2026-12-07): every lock is updated from the lock it replaces, so npm changes only what a moved
// pin requires and every other package keeps the version that was locked (and checked) before. Locking from scratch
// pulled 48 versions published within hours (TipTap, js-yaml, html5-qrcode…) into the publisher with a Pega patch.
// …and nothing published in the last three days is chosen, for any package (the nightly job's age rule, applied to the
// whole tree, not only Pega's packages). LOCK_BEFORE (an ISO date) overrides it.
const LOCK_BEFORE = process.env.LOCK_BEFORE || new Date(Date.now() - 3 * 86_400_000).toISOString();
// Read before any folder is removed: the base lock removes the line's folder, patch locks included.
const previousLocks = new Map();
for (const line of ['25', '26']) {
  const walk = dir => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'package-lock.json') previousLocks.set(path.dirname(full), readFileSync(full, 'utf8'));
    }
  };
  walk(path.join(root, 'publish-locks', line));
}

function writeLock(folder, manifest, label) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  if (previousLocks.has(folder)) writeFileSync(path.join(folder, 'package-lock.json'), previousLocks.get(folder));
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(path.join(folder, '.npmrc'), NPMRC);
  console.log(`Locking the ${label} publish packages…`);
  // The lock lists optional platform packages for every OS, so the same lock installs on macOS, Windows and Linux.
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', `--before=${LOCK_BEFORE}`], { cwd: folder, stdio: 'inherit', shell: process.platform === 'win32' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // npm run lock:publish [-- 25|26]: the base lock of each line (written first: it removes the line's folder) and one
  // lock per other patch.
  const asked = process.argv.slice(2).filter(arg => arg === '25' || arg === '26');
  for (const version of asked.length ? asked : ['25', '26']) {
    writeLock(lockFolder(version), lockManifest(version), `Pega ${version}.1 (base)`);
    for (const patch of patchesOf(version).filter(patch => !isBasePatch(patch))) writeLock(lockFolder(version, patch), lockManifest(version, patch), `Pega ${patch}`);
  }
}
