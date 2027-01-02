// Checks that the packages the publisher builds Pega components with (scripts/publish-packages.mjs) are the ones Pega
// recommends: Cosmos = the dist-tag Pega publishes for the Infinity patch we target, everything else within the ranges
// of the package.json Pega's starter project (@pega/custom-dx-components) generates. Needs the npm registry.
// Every patch in `pegaPatches` is checked against its own dist-tag, and a patch Pega has tagged for a release line
// that is not listed yet is reported (people on it could not pick it): add it to pegaPatches + src/pega.ts, then
// npm run lock:publish and npm run verify:patches.
// Usage: npm run check:pega-versions   (exit 1 on drift)
import { vendorPath } from './fetch-pega-vendor.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBasePatch, libraryPackages, lintPackages, patchPackages, patchesOf, pegaPatches, pegaTargets, publishPackages } from './publish-packages.mjs';
import { publishLock } from './publish-lock.mjs';

// npm's own messages stay visible (a registry error must not read as "Command failed"). On Windows npm.cmd needs a
// shell; ranges are quoted there so cmd keeps ^ < > as they are.
const npmOnce = (...args) => process.platform === 'win32'
  ? execFileSync('npm.cmd', args.map(arg => `"${arg}"`), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: true })
  : execFileSync('npm', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
/** A registry hiccup must not fail the check (and every PR in CI): three tries, 2 s and 6 s apart. */
const npm = (...args) => {
  for (let attempt = 1; ; attempt++) {
    try { return npmOnce(...args); } catch (error) {
      if (attempt === 3) throw error;
      console.log(`  npm ${args[0]} failed (try ${attempt} of 3), retrying…`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt === 1 ? 2000 : 6000);
    }
  }
};
/** Infinity patch tags compared as numbers: pega-25.1.10 is newer than pega-25.1.3. */
const patchOf = tag => Number(tag.split('.').pop());
const json = (...args) => { const out = npm(...args, '--json').trim(); return out ? JSON.parse(out) : null; };
const split = spec => { const at = spec.lastIndexOf('@'); return [spec.slice(0, at), spec.slice(at + 1)]; };
/** Versions npm resolves for a range (npm does the semver maths). */
const inRange = (name, range, version) => [].concat(json('view', `${name}@${range}`, 'version') ?? []).includes(version);

/** Whether npm has this exact version: only npm's own E404 means "no"; any other failure (network) stops the check. */
const published = (name, version) => {
  try { return [].concat(json('view', `${name}@${version}`, 'version') ?? []).includes(version); }
  catch (error) { if (/E404|No match found/.test(`${error.stdout ?? ''}${error.stderr ?? ''}${error.message}`)) return false; throw error; }
};
/** The @pega/cosmos-react-* packages a version depends on at exact versions npm does not have (2026-12-22: Pega's
 *  pega-26.1.3 tag moved work/condition-builder/wss to 9.49.1, which need cosmos-react-core 9.49.1, never published). */
const unpublishedPegaDeps = (name, version) => Object.entries(json('view', `${name}@${version}`, 'dependencies') ?? {})
  .filter(([dep]) => dep.startsWith('@pega/cosmos-react-'))
  .filter(([dep, wanted]) => /^\d/.test(wanted) && !published(dep, wanted))
  .map(([dep, wanted]) => `${dep}@${wanted}`);

let problems = 0;
const report = (ok, text) => { if (!ok) problems++; console.log(`${ok ? '✓' : '✗'} ${text}`); };

for (const [major, target] of Object.entries(pegaTargets)) {
  console.log(`\nPega ${major === '26' ? '26.1' : '25.1'} (server ${target.infinity}, starter @pega/custom-dx-components@${target.starter})`);
  const pinned = Object.fromEntries([...publishPackages[major], ...lintPackages[major]].map(split));
  const work = mkdtempSync(path.join(tmpdir(), 'pega-starter-'));
  try {
    const file = npm('pack', `@pega/custom-dx-components@${target.starter}`, '--pack-destination', work).trim().split(/\r?\n/).pop();
    execFileSync('tar', ['xzf', path.join(work, file), '-C', work]);
    const template = readFileSync(path.join(work, 'package/src/tasks/init/template/package.json.mustache'), 'utf8');
    const ranges = Object.fromEntries([...template.matchAll(/"((?:@pega\/cosmos-react-[a-z-]+)|react|react-dom|styled-components|typescript|@pega\/pcore-pconnect-typedefs|@types\/react|@types\/react-dom|@types\/styled-components|eslint|typescript-eslint|eslint-plugin-(?:sonarjs|import|react|react-hooks)|@pega\/tsconfig)":\s*"([^"]+)"/g)].map(m => [m[1], m[2]]));
    for (const [name, range] of Object.entries(ranges)) {
      if (name.startsWith('@pega/cosmos-react-')) continue; // Cosmos follows the patch dist-tag (below), not the starter's x.0 range
      report(pinned[name] && inRange(name, range, pinned[name]), `${name} ${pinned[name] ?? '(missing)'} within Pega's starter range ${range}`);
    }
    const line = target.infinity.split('.').slice(0, 2).join('.');
    for (const name of Object.keys(ranges).filter(name => name.startsWith('@pega/cosmos-react-'))) {
      const tags = json('view', name, 'dist-tags') ?? {};
      // Every listed patch: the Cosmos its build uses is the one Pega tagged for it.
      for (const patch of patchesOf(major)) {
        const ours = split(patchPackages(major, patch).find(spec => spec.startsWith(`${name}@`)) ?? `${name}@`)[1];
        const tagged = tags[`pega-${patch}`];
        const label = `${name} for ${patch}${isBasePatch(patch) ? ' (base)' : ''}: ${ours || '(missing)'} = Pega's pega-${patch} tag (${tagged ?? 'no such tag'})`;
        const missing = ours && tagged && ours !== tagged ? unpublishedPegaDeps(name, tagged) : [];
        if (missing.length) console.log(`! ${label}: NOT taken, Pega's ${tagged} needs ${missing.join(', ')}, which npm does not have (the tag cannot be installed); kept on ${ours}`);
        else report(!!ours && ours === tagged, label);
      }
      if (name !== '@pega/cosmos-react-core') continue;
      const unlisted = Object.keys(tags).filter(tag => tag.startsWith(`pega-${line}.`) && !Object.hasOwn(pegaPatches[major], tag.slice(5))).sort((a, b) => patchOf(a) - patchOf(b));
      report(!unlisted.length, unlisted.length ? `Pega has tagged ${unlisted.join(', ')}: add ${unlisted.length > 1 ? 'them' : 'it'} to pegaPatches (scripts/publish-packages.mjs and src/pega.ts), then npm run lock:publish and npm run verify:patches` : `every ${line} patch Pega has tagged is offered`);
    }
    const [, builder] = split(publishPackages[major].find(spec => spec.startsWith('@pega/dx-component-builder-sdk@')));
    report(builder.startsWith(`${major === '26' ? '26' : '25'}.1.`), `@pega/dx-component-builder-sdk ${builder} is the ${major === '26' ? '26' : '25'}.1 release line`);
    report(!publishPackages[major].some(spec => /^react(-dom)?@19/.test(spec)), 'no React 19 (Pega\'s portal runs React 18)');
    // The publish lint runs with the starter's own config files, copied verbatim.
    for (const file of ['eslint.config.mjs', 'tsconfig.json']) {
      const ours = readFileSync(vendorPath('lint', major, file), 'utf8');
      report(ours === readFileSync(path.join(work, 'package/src/tasks/init/template', file), 'utf8'), `.pega-vendor/lint/${major}/${file} is the starter's own (else bump scripts/fetch-pega-vendor.mjs SOURCES)`);
    }
    for (const patch of [undefined, ...patchesOf(major).filter(patch => !isBasePatch(patch))]) {
      let locked = true;
      try { publishLock(major, patch); } catch { locked = false; }
      report(locked, `publish-locks/${major}${patch ? `/patches/${patch}` : ''} matches the list (else run npm run lock:publish)`);
    }
    // No Cosmos version written by hand where a build is started (codebase review 2026-12-23: the local library route kept
    // 9.25.1-35 after the pin moved, so every local library publish was refused): they all read pegaPatches.
    if (major === '26') {
      const vite = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vite.config.ts'), 'utf8');
      report(!/BUNDLE_COSMOS:\s*['"`]/.test(vite), 'vite.config.ts takes every BUNDLE_COSMOS from pegaPatches (no version written by hand)');
    }
    // Library mode's own tree (2026-12-22: a moved Cosmos pin left publish-locks/26-library behind; only the
    // publisher install noticed).
    if (libraryPackages[major]) {
      const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'publish-locks', `${major}-library`);
      const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')).dependencies;
      const wanted = Object.fromEntries(libraryPackages[major].map(split));
      report(JSON.stringify(manifest) === JSON.stringify(wanted), `publish-locks/${major}-library matches libraryPackages (else update it with npm install --package-lock-only --before=<3 days ago> in that folder)`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
console.log(problems ? `\n${problems} difference(s) from Pega's recommended versions.` : '\nThe publisher uses Pega\'s recommended versions.');
process.exit(problems ? 1 : 0);
