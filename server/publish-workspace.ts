// The project folder the DX Component Builder needs for one publish, shared by the online publisher
// (server/publish-function.ts) and the local studio's /publish-template (vite.config.ts): config files plus the
// builder's packages (Pega's recommended versions, scripts/publish-packages.mjs) linked in as node_modules.
// bundle-template.mjs adds Pega's starter eslint.config.mjs and tsconfig.json before it lints the component.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const LINK = process.platform === 'win32' ? 'junction' : 'dir';

/**
 * The workspace's node_modules for one Pega patch: a folder of links, one per package, to the patch overlay where it
 * holds that package (Cosmos of that patch and what comes with it) and to the base install otherwise. Node, webpack and
 * TypeScript follow a link to the package's real folder and look for its own dependencies upwards from there: an
 * overlay package finds the overlay first and then the base install (scripts/publish-lock.mjs `overlayFolder`).
 */
function linkPackages(target: string, modules: string, overlay: string): void {
  mkdirSync(target);
  const own = (scope: string, name: string) => existsSync(path.join(overlay, scope, name, 'package.json'));
  for (const name of readdirSync(modules)) {
    if (name.startsWith('@')) {
      mkdirSync(path.join(target, name));
      for (const inner of readdirSync(path.join(modules, name))) symlinkSync(path.join(own(name, inner) ? overlay : modules, name, inner), path.join(target, name, inner), LINK);
    } else symlinkSync(path.join(modules, name), path.join(target, name), LINK);
  }
  // Packages only the patch has (none of the base's names).
  for (const name of readdirSync(overlay)) {
    if (name.startsWith('@')) {
      if (!existsSync(path.join(target, name))) mkdirSync(path.join(target, name));
      for (const inner of readdirSync(path.join(overlay, name))) if (!existsSync(path.join(target, name, inner))) symlinkSync(path.join(overlay, name, inner), path.join(target, name, inner), LINK);
    } else if (!existsSync(path.join(target, name))) symlinkSync(path.join(overlay, name), path.join(target, name), LINK);
  }
}

/** A fresh project folder for one publish: the builder's config files, its packages linked in. With `overlay` (a
 * patch's own packages, scripts/publish-lock.mjs installPatch) those replace the base install's. */
export function workspace(modules: string, overlay?: string | null): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'publish-'));
  // A junction on Windows: directory symlinks there need administrator rights.
  if (overlay) linkPackages(path.join(dir, 'node_modules'), modules, overlay);
  else symlinkSync(modules, path.join(dir, 'node_modules'), LINK);
  mkdirSync(path.join(dir, 'src', 'components'), { recursive: true });
  mkdirSync(path.join(dir, 'constellation-tsconfigs'));
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'studio-publish', private: true, type: 'module' }));
  // lintAction "block": the builder's lint stops on any error or warning (Pega's default; bundle-template.mjs runs it).
  writeFileSync(path.join(dir, 'sdk-config.json'), JSON.stringify({ dxcbConfig: { componentDefaults: { lintAction: 'block' } } }));
  writeFileSync(path.join(dir, 'src', 'dxcb.config.json'), JSON.stringify({ sdkType: 'SDK-React' }));
  writeFileSync(path.join(dir, 'constellation-tsconfigs', 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      outDir: './dist/', experimentalDecorators: true, strict: true, sourceMap: true, module: 'ES2022', target: 'ES2022', lib: ['ES2022', 'DOM'],
      moduleResolution: 'Node', jsx: 'react-jsx', allowJs: true, noImplicitAny: false, allowSyntheticDefaultImports: true, esModuleInterop: true,
      typeRoots: ['../node_modules/@types', '../node_modules/@pega'], types: ['pcore-pconnect-typedefs'],
    },
  }));
  writeFileSync(path.join(dir, 'constellation-tsconfigs', 'tsconfig.build.json'), JSON.stringify({
    extends: './tsconfig.json',
    include: ['../src/components/custom-constellation/**/**/*.ts', '../src/components/custom-constellation/**/**/*.tsx', '../src/components/custom-constellation/**/**/*.js', '../src/components/custom-constellation/**/**/*.jsx'],
    exclude: ['node_modules', '../src/**/*.stories.tsx', '../src/**/*.stories.ts', '../src/**/*.test.ts', '../src/**/*.test.tsx'],
    compilerOptions: { noEmit: false, composite: true, outDir: '../lib', rootDir: '../src', allowSyntheticDefaultImports: true, skipLibCheck: true },
  }));
  return dir;
}

/** Removes a publish folder. Never throws: on Windows a virus scanner or a builder child still running in the folder can
 * hold a file (EBUSY/EPERM); a leftover in the temp folder is harmless, an exception would leave the request unanswered. */
export function removeWorkspace(dir: string): void {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* harmless leftover */ }
}

/** The bundler's environment: what Node, npm and the builder need (paths, temp, proxy, extra CAs) and nothing else, so
 * the local studio builds like the online publisher (production mode, no studio secrets such as ANTHROPIC_API_KEY). */
export function bundlerEnv(extra: Record<string, string>): Record<string, string> {
  const keep = /^(PATH|Path|HOME|USERPROFILE|TMPDIR|TEMP|TMP|SystemRoot|SYSTEMROOT|ComSpec|PATHEXT|APPDATA|LOCALAPPDATA|HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE)$/;
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined && keep.test(name)) env[name] = value;
  return { ...env, NODE_ENV: 'production', ...extra };
}
