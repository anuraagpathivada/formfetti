// Downloads the Pega files the studio's checks and publisher need from Pega's own npm package, instead of shipping them in
// this repository: they are under Pega's Cosmos License ("used only with Pegasystems Software"), not the studio's MIT
// licence, so each user gets them from Pega under Pega's terms (NOTICE, README "Licence and Pega").
//   .pega-vendor/lint/<25|26>/{eslint.config.mjs,tsconfig.json}  the starter project's lint config (Pega's publish lint)
//   .pega-vendor/check/26/check-component.mjs                     Pega's component check (scripts/check-components.ts)
//   .pega-vendor/check/26/catalog/                                Pega's PCore/PConnect catalog (check:pcore-catalog)
//   .pega-vendor/check/26/LICENSE                                 the package's licence, unchanged
// Each package is fetched with `npm pack`, its sha512 compared with the value pinned below (npm's dist.integrity), and only
// the named files extracted, unchanged. Runs from `npm run setup`; again with --force. Usage: node scripts/fetch-pega-vendor.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VENDOR = path.join(root, '.pega-vendor');
const PKG = '@pega/custom-dx-components';
/** What comes from where (versions: scripts/publish-packages.mjs pegaTargets starters; the check and catalog 26.1.12). */
export const SOURCES = [
  { version: '25.1.11', integrity: 'sha512-jmgWddle6czoc2jcHAmtqwKeTx/+G5p2jcmlvLbZety1iu/VjEWC0YQ7mzRP3sBuw3igfw2aZyyE1BzmOASb1w==',
    copy: [['src/tasks/init/template/eslint.config.mjs', 'lint/25/eslint.config.mjs'], ['src/tasks/init/template/tsconfig.json', 'lint/25/tsconfig.json']] },
  { version: '26.1.11', integrity: 'sha512-mme5ryWbEyEf+0RhZWgGb/WYRuAeTZNXkQ/9k77He/ll0gvISJIApFcBOssPFGrazj2S/g1iribTu/j1L56j2A==',
    copy: [['src/tasks/init/template/eslint.config.mjs', 'lint/26/eslint.config.mjs'], ['src/tasks/init/template/tsconfig.json', 'lint/26/tsconfig.json']] },
  { version: '26.1.12', integrity: 'sha512-urKgq+6rfpJ0KmyUW7OyQrGo8YicZ7E7Bsvv+jL7P2BZceLGzJd2t07Hqzm/Gj7fKKZVCFxB4XXftxOz4tpKqQ==',
    copy: [['src/ai/project/.claude/skills/validate-component/scripts/check-component.mjs', 'check/26/check-component.mjs'], ['src/ai/catalog', 'check/26/catalog'], ['LICENSE', 'check/26/LICENSE']] },
];
const MARKER = path.join(VENDOR, 'fetched.json');
const wanted = JSON.stringify(SOURCES.map(({ version, integrity }) => ({ version, integrity })));

export function vendorReady() {
  return existsSync(MARKER) && readFileSync(MARKER, 'utf8') === wanted;
}

export function fetchPegaVendor({ force = false, log = console.log } = {}) {
  if (!force && vendorReady()) { log('Pega files already in .pega-vendor (use --force to fetch again).'); return; }
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const staging = mkdtempSync(path.join(tmpdir(), 'pega-vendor-'));
  try {
    const out = path.join(staging, 'out');
    for (const source of SOURCES) {
      const work = path.join(staging, source.version);
      mkdirSync(work, { recursive: true });
      const file = execFileSync(npm, ['pack', `${PKG}@${source.version}`, '--pack-destination', work, '--silent'], { encoding: 'utf8', shell: process.platform === 'win32' }).trim().split(/\r?\n/).pop();
      const tarball = path.join(work, file);
      const integrity = `sha512-${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;
      if (integrity !== source.integrity) throw new Error(`${PKG}@${source.version}: the download does not match its pinned sha512 (got ${integrity}).`);
      execFileSync('tar', ['xzf', tarball, '-C', work]);
      for (const [from, to] of source.copy) {
        const target = path.join(out, to);
        mkdirSync(path.dirname(target), { recursive: true });
        cpSync(path.join(work, 'package', from), target, { recursive: true });
      }
    }
    writeFileSync(path.join(out, 'fetched.json'), wanted);
    writeFileSync(path.join(out, 'README.md'), `Downloaded by scripts/fetch-pega-vendor.mjs from ${PKG} (npm, ${SOURCES.map(source => source.version).join(', ')}).\nPega's files, Pega's Cosmos License (check/26/LICENSE): for use with Pegasystems software only. Not part of the studio's MIT licence; do not commit.\n`);
    // Emptied, not removed: in the Docker setup the folder is a volume's mount point, which cannot be deleted.
    mkdirSync(VENDOR, { recursive: true });
    for (const entry of readdirSync(VENDOR)) rmSync(path.join(VENDOR, entry), { recursive: true, force: true });
    cpSync(out, VENDOR, { recursive: true });
    log(`Pega files fetched into .pega-vendor from ${PKG} ${SOURCES.map(source => source.version).join(', ')} (hashes checked).`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/** A path inside .pega-vendor, fetching it first when missing (checks call this, so they never run without Pega's files). */
export function vendorPath(...parts) {
  if (!vendorReady()) fetchPegaVendor();
  return path.join(VENDOR, ...parts);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { fetchPegaVendor({ force: process.argv.includes('--force') }); }
  catch (error) { console.error(error instanceof Error ? error.message : error); process.exit(1); }
}
