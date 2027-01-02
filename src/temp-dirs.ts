// Temporary folders for tests and dry runs that delete themselves: every folder made here is removed when the process
// exits (a normal end, a failed assertion or process.exit). Tests ran hundreds of thousands of times (planted-bug runs)
// used to leave one folder per call in the system temp folder.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const made = new Set<string>();
let hooked = false;

/** A new empty folder under the system temp folder (name starts with `prefix`), removed when the process exits. */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.add(dir);
  if (!hooked) {
    hooked = true;
    process.once('exit', removeTempDirs);
  }
  return dir;
}

/** Removes every folder made by tempDir so far (also run on exit). */
export function removeTempDirs(): void {
  for (const dir of made) {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* already gone or busy: nothing to keep */ }
  }
  made.clear();
}
