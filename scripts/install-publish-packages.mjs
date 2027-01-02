// Installs the packages the local studio publishes Pega components with (Pega's recommended versions, locked in
// publish-locks/<v>) into .publish-modules/<25|26>/node_modules: the same tree the online publisher ships.
// Skips a version that is already installed from the same lock. Run by `npm run setup`;
// Every other patch of the line gets a small overlay (scripts/publish-lock.mjs installPatch).
// usage: node scripts/install-publish-packages.mjs [25|26] [--base-only]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFromLock, installLibraryFromLock, installPatch } from './publish-lock.mjs';
import { isBasePatch, libraryPackages, patchesOf } from './publish-packages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// --base-only: skip the other patches (each adds only Cosmos and the packages that come with it).
const asked = process.argv.slice(2).filter(arg => arg === '25' || arg === '26');
const baseOnly = process.argv.includes('--base-only');
for (const version of asked.length ? asked : ['25', '26']) {
  console.log(`Pega ${version}.1 publish packages (Pega's recommended versions, locked)…`);
  const target = path.join(root, '.publish-modules', version);
  const { installed } = installFromLock(version, target);
  console.log(installed ? '  installed' : '  up to date');
  // Library mode's own build tree (Pega's build-utils; scripts/publish-packages.mjs libraryPackages).
  if (libraryPackages[version]) {
    const { installed: library } = installLibraryFromLock(version, path.join(root, '.publish-modules', `${version}-library`));
    console.log(`  library mode: ${library ? 'installed' : 'up to date'}`);
  }
  if (baseOnly) continue;
  for (const patch of patchesOf(version).filter(patch => !isBasePatch(patch))) {
    const { installed: added } = installPatch(patch, target);
    console.log(`  ${patch}: ${added ? 'installed' : 'up to date'}`);
  }
}
