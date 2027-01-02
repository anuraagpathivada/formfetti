// What Pega's launcher (@pega/infinity-authoring-plugin, `npx … run-server`) does, done by the setup helper itself so
// a person needs nothing installed: Pega's tool (jar + skills) from Pega's GitHub release, checked against the SHA-256
// values Pega publishes in the launcher's artifacts.json, and Java 17+ (the computer's own, or Eclipse Temurin from
// Adoptium, checked against the pinned checksum) in the helper's own folder. Then Java starts Pega's tool exactly as the
// launcher does (`java -jar <jar> --spring.profiles.active=stdio`, PEGA_SKILLS_PATH = the skills folder).
// Temurin is pinned too (TEMURIN: one exact release and its SHA-256 per platform, taken from Adoptium and checked against
// the .sha256.txt files of Adoptium's GitHub releases on 2026-11-20), so a changed API answer cannot swap the runtime.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { arch as osArch, platform as osPlatform } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { unzipSync } from 'fflate';

/** Pega's tool, pinned to the version the studio was built and tested with (launcher 0.2.2, artifacts.json). */
export const PEGA_TOOL = {
  version: '0.2.2',
  jar: { url: 'https://github.com/pegasystems/infinity-ai-plugins/releases/download/release-0.2.2/infinity-rules-mcp-0.7.17.jar', sha256: '71b65c866976a8e20e9982c6a358ea645c80cd853c3470ea45b1eaebe3d1dfa9' },
  skills: { url: 'https://github.com/pegasystems/infinity-ai-plugins/releases/download/release-0.2.1/infinity-skills-0.1.14.zip', sha256: 'c50ea26417defdf8374e3f2543e861c83fa12e7f4034ffeca4e988ffb3ef9057' },
  profileArg: '--spring.profiles.active=stdio',
  javaMajor: 17,
};
const MAX_DOWNLOAD = 256 * 1024 * 1024;

/** Eclipse Temurin 21 JRE builds the helper may download, by `<os>-<arch>` (adoptiumTarget names). */
const temurin = (release: string, file: string, sha256: string) => ({ url: `https://github.com/adoptium/temurin21-binaries/releases/download/${release.replace('+', '%2B')}/${file}`, sha256 });
export const TEMURIN: Record<string, { url: string; sha256: string }> = {
  'mac-aarch64': temurin('jdk-21.0.13.1+2', 'OpenJDK21U-jre_aarch64_mac_hotspot_21.0.13.1_2.tar.gz', '848feb1906c7de79de4f8391636042193fbd46eff86e26299506c4656f62c260'),
  'mac-x64': temurin('jdk-21.0.13.1+2', 'OpenJDK21U-jre_x64_mac_hotspot_21.0.13.1_2.tar.gz', '10cee6ba4cd83fd4613a3f0bb3ef9dddd68c68d5f3ccfcc7e456707c9e1eafe0'),
  'linux-x64': temurin('jdk-21.0.13.1+2', 'OpenJDK21U-jre_x64_linux_hotspot_21.0.13.1_2.tar.gz', '18f44fab9065217f3ba61d0eef8a7b5f3c3713aa7293001b0d4ac10ede3850f0'),
  'linux-aarch64': temurin('jdk-21.0.13+9', 'OpenJDK21U-jre_aarch64_linux_hotspot_21.0.13_9.tar.gz', 'b1734db7ade49c3f6acc6ae06233b8c2dd90e3e2f00f67000ae1c972aaa64d8c'),
  'windows-x64': temurin('jdk-21.0.13.1+2', 'OpenJDK21U-jre_x64_windows_hotspot_21.0.13.1_2.zip', 'e15ee1e54a5a3b38027a09cedfa87bc3348d7dd3ce50866dd3d9671d7fffc6c1'),
  'windows-aarch64': temurin('jdk-21.0.12.1+1', 'OpenJDK21U-jre_aarch64_windows_hotspot_21.0.12.1_1.zip', 'e82cc17e0bf89a25b0b0ed106d072f2ea420587d0a6870534b71b1dce3ae28c3'),
};

export const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

/** Downloads a file and refuses it unless its SHA-256 matches. */
export async function download(url: string, expected: string, say: (text: string) => void = () => {}): Promise<Uint8Array> {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}): ${url}`);
  const total = Number(response.headers.get('content-length') ?? 0);
  const chunks: Uint8Array[] = [];
  let size = 0, shown = -1;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_DOWNLOAD) throw new Error(`Download too large: ${url}`);
    chunks.push(chunk);
    const percent = total ? Math.floor((size / total) * 10) * 10 : -1;
    if (percent !== shown && percent >= 0) { shown = percent; say(`${percent}%`); }
  }
  const data = Buffer.concat(chunks);
  const digest = sha256(data);
  if (digest !== expected.toLowerCase()) throw new Error(`Refused ${url}: its checksum does not match (expected ${expected}, got ${digest}).`);
  return data;
}

/** Extracts a ZIP safely (no entries outside the folder). */
export async function extractZip(data: Uint8Array, folder: string) {
  const root = resolve(folder);
  const files = unzipSync(data);
  for (const [name, contents] of Object.entries(files)) {
    if (name.startsWith('__MACOSX')) continue;
    const target = resolve(root, name);
    if (!target.startsWith(root + sep)) throw new Error(`Refused a ZIP entry outside its folder: ${name}`);
    if (name.endsWith('/')) { await mkdir(target, { recursive: true }); continue; }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, { mode: 0o600 });
  }
}

/** Pega's skills archive may wrap its version folders (24-2, 25-1, 26-1) in one folder: find the folder holding them. */
export function skillsRoot(folder: string): string {
  const entries = readdirSync(folder, { withFileTypes: true }).filter(entry => entry.name !== '__MACOSX');
  if (entries.length === 1 && entries[0].isDirectory() && !/^\d{2}-\d+$/.test(entries[0].name)) return skillsRoot(join(folder, entries[0].name));
  return folder;
}

/** Pega's tool in `<home>/pega-tool-<version>`, downloaded and checked on first use. */
export async function ensurePegaTool(home: string, say: (text: string) => void = () => {}): Promise<{ jar: string; skills: string }> {
  const folder = join(home, `pega-tool-${PEGA_TOOL.version}`);
  const jar = join(folder, 'infinity-rules-mcp.jar');
  const skills = join(folder, 'skills');
  if (existsSync(jar) && existsSync(skills) && sha256(await readFile(jar)) === PEGA_TOOL.jar.sha256) return { jar, skills };
  const staging = `${folder}.staging-${process.pid}`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    say('Downloading Pega’s authoring tool from Pega’s GitHub release (first run only)…');
    await writeFile(join(staging, 'infinity-rules-mcp.jar'), await download(PEGA_TOOL.jar.url, PEGA_TOOL.jar.sha256, percent => say(`  tool ${percent}`)));
    say('Downloading Pega’s rule guides…');
    const zip = await download(PEGA_TOOL.skills.url, PEGA_TOOL.skills.sha256);
    await extractZip(zip, join(staging, 'archive'));
    await rename(skillsRoot(join(staging, 'archive')), join(staging, 'skills'));
    await rm(join(staging, 'archive'), { recursive: true, force: true });
    await rm(folder, { recursive: true, force: true });
    await rename(staging, folder);
  } catch (error) { await rm(staging, { recursive: true, force: true }); throw error; }
  return { jar, skills };
}

/** The major version `java -version` reports (0 when there is no Java). */
export function javaMajor(command = 'java'): number {
  const result = spawnSync(command, ['-version'], { encoding: 'utf8', timeout: 15_000 });
  const match = /version "(\d+)(?:\.(\d+))?/.exec(`${result.stderr ?? ''}${result.stdout ?? ''}`);
  if (!match) return 0;
  const major = Number(match[1]);
  return major === 1 ? Number(match[2] ?? 0) : major;
}

/** Adoptium's names for this computer, or null where Temurin has no build. */
export function adoptiumTarget(platform = osPlatform(), arch = osArch()): { os: string; arch: string; ext: 'tar.gz' | 'zip' } | null {
  const os = platform === 'darwin' ? 'mac' : platform === 'win32' ? 'windows' : platform === 'linux' ? 'linux' : '';
  const cpu = arch === 'arm64' ? 'aarch64' : arch === 'x64' ? 'x64' : '';
  return os && cpu ? { os, arch: cpu, ext: os === 'windows' ? 'zip' : 'tar.gz' } : null;
}

/** The java executable inside an unpacked Temurin folder. */
export function javaIn(folder: string, platform = osPlatform()): string {
  if (!existsSync(folder)) return '';
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidates = platform === 'darwin' ? [join(folder, entry.name, 'Contents', 'Home', 'bin', 'java'), join(folder, entry.name, 'bin', 'java')]
      : [join(folder, entry.name, 'bin', platform === 'win32' ? 'java.exe' : 'java')];
    const found = candidates.find(candidate => existsSync(candidate));
    if (found) return found;
  }
  return '';
}

/** Java 17+: the computer's own, an earlier download, or Eclipse Temurin 21 (JRE) downloaded now and checked. */
export async function ensureJava(home: string, say: (text: string) => void = () => {}): Promise<string> {
  if (javaMajor() >= PEGA_TOOL.javaMajor) return 'java';
  const folder = join(home, 'java');
  const existing = javaIn(folder);
  if (existing && javaMajor(existing) >= PEGA_TOOL.javaMajor) return existing;
  const target = adoptiumTarget();
  if (!target) throw new Error('No Java 17+ on this computer and no Temurin build for it: install Java 17 or newer.');
  const pkg = TEMURIN[`${target.os}-${target.arch}`];
  if (!pkg) throw new Error('No Java 17+ on this computer and no Temurin build for it: install Java 17 or newer.');
  say('No Java 17+ found: downloading Eclipse Temurin 21 (Java runtime, first run only)…');
  const data = await download(pkg.url, pkg.sha256, percent => say(`  Java ${percent}`));
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const archive = join(folder, `temurin.${target.ext}`);
  await writeFile(archive, data);
  if (target.ext === 'zip') await extractZip(data, folder);
  else await new Promise<void>((done, fail) => spawn('tar', ['-xzf', archive, '-C', folder], { stdio: 'ignore' }).on('exit', code => code === 0 ? done() : fail(new Error('Could not unpack the Java runtime.'))).on('error', fail));
  await rm(archive, { force: true });
  const java = javaIn(folder);
  if (!java) throw new Error('The downloaded Java runtime has no java program. Install Java 17 or newer.');
  if (osPlatform() !== 'win32') spawnSync('chmod', ['+x', java]);
  return java;
}

/** How to start Pega's tool from the checked files, as Pega's launcher does (`java -jar <jar> --spring.profiles.active=stdio`,
 * PEGA_SKILLS_PATH = the skills folder), with `home` as its folder (downloads; Pega's tool writes its logs there). Used by
 * the local studio (vite.config.ts) and the setup helper (setup-helper.ts helperLaunch, which adds
 * PEGA_OAUTH_OPEN_BROWSER=false). Unlike `npx -y @pega/infinity-authoring-plugin@…` (review Info, 2026-12-04), nothing
 * runs that was not checked against a pinned SHA-256 (or is the computer's own Java). */
export function pinnedLaunch(home: string, say: (text: string) => void = () => {}, env: Record<string, string> = {}) {
  return async (root: string, configFile: string): Promise<{ command: string; args: string[]; env: Record<string, string>; cwd: string }> => {
    const java = await ensureJava(home, say);
    const tool = await ensurePegaTool(home, say);
    say('Starting Pega’s authoring tool…');
    return { command: java, args: ['-jar', tool.jar, PEGA_TOOL.profileArg], env: { PEGA_SKILLS_PATH: tool.skills, PEGA_BASE_URL: root, INFINITY_RULES_MCP_CONFIG_FILE: configFile, ...env }, cwd: home };
  };
}
