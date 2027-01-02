// A folder as one gzip file, for the online publisher: Vercel refuses deployments that list tens of thousands of
// files, so each publisher ships its packages (node_modules) as one pack and unpacks it into /tmp on first use.
// Format (inside gzip), per entry: "F" or "L" (file or symlink), u16 path length, path (UTF-8, relative, '/'),
// u32 mode, u32 size, then size bytes (a symlink's target). Only paths inside the target folder are written.
import { chmodSync, createReadStream, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createGunzip, gzipSync } from 'node:zlib';

/** Packs every file and symlink under `folder` that `keep` accepts (relative '/' paths). */
export function packFolder(folder: string, keep: (relative: string) => boolean = () => true): Buffer {
  const parts: Buffer[] = [];
  const walk = (relative: string) => {
    for (const name of readdirSync(path.join(folder, relative)).sort()) {
      const rel = relative ? `${relative}/${name}` : name;
      const full = path.join(folder, rel);
      const info = lstatSync(full);
      if (info.isDirectory()) { walk(rel); continue; }
      if (!keep(rel)) continue;
      const link = info.isSymbolicLink();
      // Link targets use '/' like entry paths: Windows reports them with '\\', and the pack is unpacked on Linux.
      const data = link ? Buffer.from(readlinkSync(full).split(path.sep).join('/')) : readFileSync(full);
      const name16 = Buffer.from(rel);
      const head = Buffer.alloc(11);
      head.write(link ? 'L' : 'F', 0);
      head.writeUInt16BE(name16.length, 1);
      head.writeUInt32BE(info.mode & 0o777, 3);
      head.writeUInt32BE(data.length, 7);
      parts.push(head.subarray(0, 3), name16, head.subarray(3), data);
    }
  };
  walk('');
  return gzipSync(Buffer.concat(parts), { level: 6 });
}

/** Unpacks a pack into `target` (created; must not exist). Rejects paths that would leave it. */
export async function unpack(file: string, target: string): Promise<number> {
  mkdirSync(target, { recursive: true });
  const root = path.resolve(target);
  let pending = Buffer.alloc(0), count = 0;
  const take = (): boolean => {
    if (pending.length < 3) return false;
    const nameLength = pending.readUInt16BE(1);
    if (pending.length < 3 + nameLength + 8) return false;
    const size = pending.readUInt32BE(3 + nameLength + 4);
    const total = 3 + nameLength + 8 + size;
    if (pending.length < total) return false;
    const kind = pending.toString('utf8', 0, 1);
    const name = pending.toString('utf8', 3, 3 + nameLength);
    const mode = pending.readUInt32BE(3 + nameLength);
    const data = pending.subarray(3 + nameLength + 8, total);
    const full = path.resolve(root, name);
    if (!full.startsWith(root + path.sep) || name.includes('\0')) throw new Error(`Unsafe path in pack: ${name}`);
    mkdirSync(path.dirname(full), { recursive: true });
    if (kind === 'L') {
      const destination = path.resolve(path.dirname(full), data.toString());
      if (!destination.startsWith(root + path.sep)) throw new Error(`Unsafe link in pack: ${name}`);
      symlinkSync(data.toString(), full);
    } else if (kind === 'F') writeFileSync(full, data, { mode: mode || 0o644 });
    else throw new Error('Corrupt pack.');
    pending = pending.subarray(total);
    count++;
    return true;
  };
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(file).pipe(createGunzip());
    stream.on('data', (chunk: Buffer) => { try { pending = pending.length ? Buffer.concat([pending, chunk]) : chunk; while (take()) { /* next entry */ } } catch (error) { stream.destroy(error as Error); } });
    stream.on('end', () => pending.length ? reject(new Error('Truncated pack.')) : resolve());
    stream.on('error', reject);
  });
  return count;
}

const unpacking = new Map<string, Promise<string>>();
/** The unpacked folder for a pack, unpacked once per running instance (and reused while /tmp keeps it). */
export function unpacked(file: string, target: string): Promise<string> {
  let job = unpacking.get(target);
  if (!job) {
    job = (async () => {
      if (existsSync(path.join(target, '.complete'))) return target;
      mkdirSync(path.dirname(target), { recursive: true });
      const temporary = `${target}.partial-${process.pid}-${Date.now()}`;
      rmSync(temporary, { recursive: true, force: true });
      await unpack(file, temporary);
      writeFileSync(path.join(temporary, '.complete'), '');
      rmSync(target, { recursive: true, force: true });
      renameSync(temporary, target);
      return target;
    })();
    job.catch(() => unpacking.delete(target));
    unpacking.set(target, job);
  }
  return job;
}

/** Forgets an unpacked folder (after removing it), so the next `unpacked` call unpacks it again. */
export function forgetUnpacked(target: string): void {
  unpacking.delete(target);
}

/**
 * Takes write permission away from every file and folder under `folder` (symlinks are left alone), so a build that runs
 * there cannot change the packages later builds on the same instance load. The owner can still remove it (after
 * makeWritable) and chmod back.
 */
export function makeReadOnly(folder: string): void {
  setWritable(folder, false);
}
/** Gives write permission back (for removal in tests and tools). */
export function makeWritable(folder: string): void {
  setWritable(folder, true);
}
function setWritable(folder: string, writable: boolean): void {
  const walk = (full: string) => {
    const info = lstatSync(full);
    if (info.isSymbolicLink()) return;
    const mode = info.mode & 0o7777;
    // Folders: give the owner write access before entering (to list and later remove), take it away after.
    if (info.isDirectory()) {
      if (writable) chmodSync(full, mode | 0o200);
      for (const name of readdirSync(full)) walk(path.join(full, name));
      if (!writable) chmodSync(full, mode & ~0o222);
    } else chmodSync(full, writable ? mode | 0o200 : mode & ~0o222);
  };
  walk(folder);
}
