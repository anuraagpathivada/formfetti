// Library mode's second layer (the standalone build's guardWebpack, publish-guard.mjs): Pega's library build runs webpack
// in a child process (`npx webpack`, @pega/constellation-dx-components-build-utils lib/build/build.js:182), so the guard is
// put on that process's webpack through NODE_OPTIONS=--import (bundle-library.mjs). STUDIO_LIBRARY_GUARD names the
// folders a build may read: the library workspace and the library builder's packages; loaders only from the packages.
import { createRequire } from 'node:module';
import path from 'node:path';
import { guardWebpack } from './publish-guard.mjs';

const options = JSON.parse(process.env.STUDIO_LIBRARY_GUARD ?? 'null');
if (options?.componentDir && options?.modules && options?.marker) {
  let webpack = null;
  try { webpack = createRequire(path.join(options.modules, 'studio-guard.cjs'))('webpack'); } catch { /* npx's own process has no webpack to guard */ }
  if (webpack) {
    guardWebpack(webpack, { componentDir: options.componentDir, modules: options.modules, overlay: null, marker: options.marker });
    if (process.env.STUDIO_LIBRARY_GUARD_SAY) process.stderr.write(`StudioPublishGuard active in ${process.pid}\n`);
  }
}
