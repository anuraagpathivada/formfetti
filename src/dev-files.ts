// Which files of the project folder the studio's dev server hands out (vite.config.ts server.fs). Any program on this
// computer can ask it, an AI tool's shell included, so only what the page itself loads is served: its source, the packages,
// the three pages and the two scripts the source imports. Everything else (backups, exports, notes, recordings, the
// person's own files, settings) answers 403. src/dev-files.test.ts compares this with what the page really loads.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const SERVED = ['src', 'public', 'node_modules', 'index.html', 'component-sandbox.html', 'prototype.html', 'scripts/publish-packages.mjs', 'pega-runner/scripts/static-css.mjs'] as const;

export function servedFiles(root: string): string[] {
  const own = SERVED.map(name => path.join(root, name));
  // A worktree can have its packages behind a link: Vite compares real paths.
  const packages = path.join(root, 'node_modules'), real = existsSync(packages) ? realpathSync(packages) : packages;
  return real === packages ? own : [...own, real];
}
