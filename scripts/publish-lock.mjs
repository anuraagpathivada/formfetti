// Installs the publisher's packages for one Pega version from publish-locks/<v> with `npm ci`, so the local studio, the
// online build (for Linux) and the verify scripts all get the same dependency tree. Skips the install when the folder
// already holds that exact lock and its packages.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockFolder, lockManifest } from './lock-publish-packages.mjs';
import { isBasePatch, libraryPackages, lineOfPatch } from './publish-packages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The lock for a Pega version (or one patch of it), checked against scripts/publish-packages.mjs. */
export function publishLock(version, patch) {
  const folder = lockFolder(String(version), patch);
  const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
  if (JSON.stringify(manifest.dependencies) !== JSON.stringify(lockManifest(String(version), patch && !isBasePatch(patch) ? patch : undefined).dependencies)) {
    throw new Error(`${path.relative(root, folder)} does not match scripts/publish-packages.mjs: run "npm run lock:publish".`);
  }
  const lock = readFileSync(path.join(folder, 'package-lock.json'), 'utf8');
  return { folder, id: createHash('sha256').update(lock).digest('hex').slice(0, 16) };
}

/** Installs (or reuses) the locked packages into `target` (its node_modules). `platform` adds npm's --os/--cpu/--libc. */
export function installFromLock(version, target, platform = []) {
  const { folder, id } = publishLock(version);
  const stamp = `${id} ${platform.join(' ')}`.trim();
  const installed = ['@pega/dx-component-builder-sdk', 'react', 'eslint'].every(name => existsSync(path.join(target, 'node_modules', name, 'package.json')));
  if (installed && existsSync(path.join(target, 'stamp.json')) && readFileSync(path.join(target, 'stamp.json'), 'utf8') === stamp) return { id, installed: false };
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const file of ['package.json', 'package-lock.json', '.npmrc']) copyFileSync(path.join(folder, file), path.join(target, file));
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', ...platform], { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' });
  writeFileSync(path.join(target, 'stamp.json'), stamp);
  return { id, installed: true };
}

/**
 * The packages of a patch that differ from its line's base install: the top-level package folders whose version is
 * new or different in the patch's lock (Cosmos and the few packages it brings along). A package folder carries its own
 * nested node_modules, so those come with it.
 */
export function overlayPackages(version, patch) {
  const read = folder => JSON.parse(readFileSync(path.join(folder, 'package-lock.json'), 'utf8')).packages;
  const base = read(lockFolder(String(version)));
  const own = read(lockFolder(String(version), patch));
  return Object.keys(own).filter(key => key.split('node_modules/').length === 2 && (!base[key] || base[key].version !== own[key].version || base[key].resolved !== own[key].resolved)).sort();
}

/** The folder a patch's overlay lives in: `<base>/patches/<patch>/node_modules`. Node and webpack look for a package
 * there first and then, walking up the folders, in `<base>/node_modules`: the base install fills in everything else. */
export const overlayFolder = (target, patch) => path.join(target, 'patches', patch, 'node_modules');

/**
 * Installs (or reuses) one patch's overlay next to the base install in `target` (call installFromLock first): the
 * patch's whole lock is installed into a staging folder with `npm ci`, the packages that differ from the base are kept,
 * the rest is removed. Returns null for the base patch (it needs no overlay).
 */
export function installPatch(patch, target, platform = []) {
  const version = lineOfPatch(patch);
  if (!version) throw new Error(`Unknown Pega patch ${patch}.`);
  if (isBasePatch(patch)) return null;
  const { id: baseId } = publishLock(version);
  const { folder, id } = publishLock(version, patch);
  const overlay = overlayFolder(target, patch);
  const home = path.dirname(overlay);
  const stamp = `${baseId} ${id} ${platform.join(' ')}`.trim();
  if (existsSync(path.join(home, 'stamp.json')) && readFileSync(path.join(home, 'stamp.json'), 'utf8') === stamp) return { id, installed: false, overlay };
  const staging = `${home}.staging`;
  rmSync(home, { recursive: true, force: true });
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  for (const file of ['package.json', 'package-lock.json', '.npmrc']) copyFileSync(path.join(folder, file), path.join(staging, file));
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', ...platform], { cwd: staging, stdio: 'inherit', shell: process.platform === 'win32' });
  mkdirSync(overlay, { recursive: true });
  // Optional platform packages of another OS are not installed: only folders that exist are kept.
  for (const key of overlayPackages(version, patch)) if (existsSync(path.join(staging, key))) cpSync(path.join(staging, key), path.join(home, key), { recursive: true, verbatimSymlinks: true });
  rmSync(staging, { recursive: true, force: true });
  writeFileSync(path.join(home, 'stamp.json'), stamp);
  return { id, installed: true, overlay };
}

/**
 * Installs (or reuses) the library-mode build tree for a release line from publish-locks/<line>-library into `target`
 * (.publish-modules/<line>-library), checked against scripts/publish-packages.mjs libraryPackages like publishLock.
 */
export function installLibraryFromLock(version, target) {
  const folder = path.join(root, 'publish-locks', `${version}-library`);
  const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
  const wanted = Object.fromEntries((libraryPackages[version] ?? []).map(spec => [spec.slice(0, spec.lastIndexOf('@')), spec.slice(spec.lastIndexOf('@') + 1)]));
  if (JSON.stringify(manifest.dependencies) !== JSON.stringify(wanted)) throw new Error(`publish-locks/${version}-library does not match scripts/publish-packages.mjs libraryPackages.`);
  const id = createHash('sha256').update(readFileSync(path.join(folder, 'package-lock.json'), 'utf8')).digest('hex').slice(0, 16);
  const installed = ['@pega/constellation-dx-components-build-utils', 'react', 'webpack'].every(name => existsSync(path.join(target, 'node_modules', name, 'package.json')));
  if (installed && existsSync(path.join(target, 'stamp.json')) && readFileSync(path.join(target, 'stamp.json'), 'utf8') === id) return { id, installed: false };
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const file of ['package.json', 'package-lock.json', '.npmrc']) copyFileSync(path.join(folder, file), path.join(target, file));
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' });
  writeFileSync(path.join(target, 'stamp.json'), id);
  return { id, installed: true };
}
