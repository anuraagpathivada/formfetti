import { execFileSync } from 'node:child_process';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fromStudio, methodHasBody, proxyRequestHeaders, proxyResponseHeaders } from './src/pega-proxy.ts';
import { aiMiddleware } from './src/ai-server.ts';
import { authoringMiddleware, replaceAuthoring } from './src/authoring-server.ts';
import { pinnedLaunch } from './server/pega-tool-runtime.ts';
import { teamFolderMiddleware } from './src/team-folder-server.ts';
import { redesignFolderMiddleware } from './src/redesign-folder-server.ts';
import { figmaMiddleware } from './src/figma-server.ts';
import { screenFolderMiddleware } from './src/screen-folder-server.ts';
import { screenChangeMiddleware } from './src/screen-change-server.ts';
import { ownToolMiddleware } from './src/own-tool-server.ts';
import { backupMiddleware } from './src/backup-server.ts';
import { activityMiddleware } from './src/activity-server.ts';
import { runnerPayloadMiddleware } from './src/runner-payload-server.ts';
import { createSecretStore } from './src/secret-store.ts';
import { loadStudioKey, studioLink, studioTokenGate } from './src/studio-token.ts';
import { servedFiles } from './src/dev-files.ts';
import { sandboxModule, sandboxPolicy, studioFramePolicy } from './src/dev-sandbox.ts';

/**
 * Dev-only proxy for /pega/* that avoids CORS. The target comes from the studio UI
 * (x-pega-server header, set in "Connect to Pega"), falling back to PEGA_SERVER in .env.local.
 * Forwards every method with the raw request body and an allow-list of headers (incl. If-Match); copies back
 * content-type, etag etc. (see src/pega-proxy.ts). TLS verification stays on; nothing is logged.
 */
function pegaProxy(fallback: string): Plugin {
  return {
      name: 'studio-pega-proxy',
      // Dev server only: a build (hosted studio) never carries the key or these middlewares.
      apply: 'serve',
      configureServer(server) {
        // The studio's endpoints (/ai, /backup, /pega, /pega-authoring, /publish-template, the /runner-payload POST)
        // need this install's key as an HttpOnly cookie on top of their Host/Origin checks. The key is never in a page:
        // the browser gets the cookie from the link printed here (src/studio-token.ts, review F6).
        const token = loadStudioKey(fileURLToPath(new URL('.', import.meta.url)));
        server.middlewares.use(studioTokenGate(token));
        server.httpServer?.once('listening', () => server.config.logger.info(`\n  Open the studio from this link once per browser (it links the browser to this studio):\n  ${studioLink(token, `http://127.0.0.1:${server.config.server.port ?? 5173}`)}\n  (npm run studio-link prints it again)\n`));
        // The component sandbox (component-sandbox.html) runs in a frame with an opaque origin ("null"), so the browser
        // loads its module scripts with CORS. Only GETs of what that page loads get an open CORS header: its own page and
        // modules, Vite's client and React refresh, and pre-bundled dependencies. Nothing else (files in the project
        // folder, the studio's endpoints) is readable from an opaque origin, i.e. from any website's sandboxed frame.
        server.middlewares.use((req, res, next) => {
          if (req.method === 'GET' && req.headers.origin === 'null' && sandboxModule(req.url ?? '')) res.setHeader('Access-Control-Allow-Origin', '*');
          next();
        });
        // The sandbox may run component code but never connect anywhere (same policy as the online studio,
        // scripts/build-hosted.mjs sandboxHeaders; dev additionally allows Vite's inline React-refresh preamble).
        server.middlewares.use((req, res, next) => {
          if ((req.url ?? '').split('?')[0] === '/component-sandbox.html') res.setHeader('Content-Security-Policy', sandboxPolicy(String(req.headers.host ?? '')));
          // Every other page: what it may frame (a sandboxed component cannot navigate its frame to an outside address).
          else res.setHeader('Content-Security-Policy', studioFramePolicy(String(req.headers.host ?? '')));
          next();
        });
        server.middlewares.use('/pega', async (req, res) => {
          if (!fromStudio(req.headers)) { res.statusCode = 403; res.end(); return; }
          const target = String(req.headers['x-pega-server'] || fallback || '').replace(/\/+$/, '');
          if (!/^https?:\/\/[^\s/]+/i.test(target)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ errorDetails: [{ localizedValue: 'Enter the Pega server URL in Connect to Pega (or set PEGA_SERVER in .env.local).' }] }));
            return;
          }
          const limitMinutes = /multipart\/form-data/i.test(String(req.headers['content-type'] ?? '')) || /\/attachments\/upload|\/publish-(template|library)/.test(req.url ?? '') ? 10 : 5;
          try {
            // Raw bytes (JSON, form-encoded or multipart attachment uploads) are buffered and forwarded unchanged.
            // Capped (an attachment upload is the biggest legitimate body) and time-limited (a sleeping server never answers).
            const chunks: Buffer[] = [];
            let size = 0;
            // Too large: the rest is read and dropped, so the caller gets the 413 rather than a reset connection.
            for await (const chunk of req) { size += (chunk as Buffer).length; if (size <= 100 * 1024 * 1024) chunks.push(chunk as Buffer); }
            if (size > 100 * 1024 * 1024) { res.statusCode = 413; res.end('Request too large for the local Pega proxy (100 MB).'); return; }
            const body = methodHasBody(req.method) && chunks.length ? Buffer.concat(chunks) : undefined;
            const upstream = await fetch(target + (req.url ?? ''), {
              method: req.method,
              headers: proxyRequestHeaders(req.headers),
              body,
              // Uploads and publishing as long as the studio waits for them (src/pega.ts timedFetch), the rest 5 minutes.
              signal: AbortSignal.timeout(limitMinutes * 60_000),
            });
            res.statusCode = upstream.status;
            for (const [key, value] of Object.entries(proxyResponseHeaders(upstream.headers))) res.setHeader(key, value);
            res.end(Buffer.from(await upstream.arrayBuffer()));
          } catch (error) {
            const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
            res.statusCode = timedOut ? 504 : 502;
            res.setHeader('Content-Type', 'application/json');
            // No low-level error codes: they would tell a caller which internal ports are open.
            res.end(JSON.stringify({ errorDetails: [{ localizedValue: timedOut ? `${target} did not answer within ${limitMinutes} minutes. Check that the server is awake, then try again.` : `Cannot reach ${target}. Check the server URL and your network or proxy.` }] }));
          }
        });
      },
    };
  }

  /**
   * Dev-only POST /publish-template: bundles a generated Constellation component with the DX Component Builder
   * (Pega's recommended package versions in .publish-modules, in a temporary workspace like the online publisher), then publishes it with the caller's bearer token to <x-pega-root>/PRRestService/dev/v1/publish_component.
   */
  function publishTemplate(): Plugin {
    const json = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
      res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body));
    };
    return {
      name: 'studio-publish-template',
      configureServer(server) {
        server.middlewares.use('/publish-template', async (req, res) => {
          if (!fromStudio(req.headers) || req.headers.origin === undefined) return json(res, 403, { error: 'Only the studio page can publish.' });
          if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
          // x-publish-mode: lint: Pega's config check and lint only (the component dialog's check); nothing is built or
          // sent to Pega, so no Pega server or token is needed.
          const lintOnly = req.headers['x-publish-mode'] === 'lint';
          const target = String(req.headers['x-pega-root'] || '').replace(/\/+$/, '');
          const auth = String(req.headers.authorization || '');
          if (!lintOnly && !/^https?:\/\/[^\s/]+/i.test(target)) return json(res, 400, { error: 'Missing Pega server.' });
          if (!lintOnly && !/^Bearer \S+$/.test(auth)) return json(res, 401, { error: 'Connect to Pega first.' });
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += (chunk as Buffer).length;
            if (size > 32 * 1024 * 1024) return json(res, 413, { error: 'The component is too large to publish (32 MB maximum).' });
            chunks.push(chunk as Buffer);
          }
          let input: { componentKey: string; files: Record<string, string>; devBuild?: boolean; rulesetName: string; rulesetVersion: string; pegaVersion?: string; pegaPatch?: string };
          try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'Invalid JSON.' }); }
          if (!lintOnly && (!/^\w[\w-]*$/.test(input.rulesetName ?? '') || !/^\d{2}-\d{2}-\d{2}$/.test(input.rulesetVersion ?? ''))) return json(res, 400, { error: 'Enter a ruleset name and a version like 01-01-01.' });
          const { spawn } = await import('node:child_process');
          const path = await import('node:path');
          const { existsSync } = await import('node:fs');
          // Next to this config file, so it works whatever folder the dev server was started from.
          const studioRoot = fileURLToPath(new URL('.', import.meta.url));
          const runner = path.join(studioRoot, 'pega-runner');
          const version = input.pegaVersion === '26.1' ? 26 : 25;
          // Pega's recommended versions, the same packages the online publisher ships (scripts/publish-packages.mjs,
          // installed by `npm run setup` into .publish-modules), never the runner's own packages.
          const modules = path.join(studioRoot, '.publish-modules', String(version), 'node_modules');
          if (!existsSync(path.join(modules, '@pega/dx-component-builder-sdk'))) return json(res, 500, { error: `The Pega ${version}.1 component builder is not installed. Run "npm run setup:publish".` });
          // The server's exact patch: its Cosmos (a small overlay next to the line's base install, npm run setup:publish).
          // @ts-expect-error plain JavaScript module
          const { isBasePatch, lineOfPatch, pegaPatches, pegaTargets } = await import('./scripts/publish-packages.mjs');
          const patch = input.pegaPatch === undefined ? pegaTargets[version].infinity : input.pegaPatch;
          if (lineOfPatch(patch) !== String(version)) return json(res, 400, { error: `Unknown Pega ${version}.1 patch: pick the version under Connect to Pega.` });
          const overlay = isBasePatch(patch) ? null : path.join(studioRoot, '.publish-modules', String(version), 'patches', patch, 'node_modules');
          if (overlay && !existsSync(overlay)) return json(res, 500, { error: `The Pega ${patch} packages are not installed. Run "npm run setup:publish".` });
          const { bundlerEnv, removeWorkspace, workspace } = await import('./server/publish-workspace.ts');
          let dir: string;
          try { dir = workspace(modules, overlay); } catch (error) { return json(res, 500, { error: `Cannot prepare the build folder: ${error instanceof Error ? error.message : error}` }); }
          const systemCa = process.allowedNodeEnvironmentFlags.has('--use-system-ca') ? ['--use-system-ca'] : [];
          const child = spawn(process.execPath, [...systemCa, path.join(runner, 'scripts', 'bundle-template.mjs')], {
            cwd: dir,
            env: bundlerEnv({ BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, ...(overlay ? { BUNDLE_OVERLAY: overlay } : {}), BUNDLE_COSMOS: pegaPatches[version][patch], BUNDLE_STUDIO: studioRoot, BUNDLE_TAILWIND: path.join(studioRoot, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
          });
          // stdout carries the result line (a large JSON zip); stderr warnings (e.g. Node deprecation notices from the 26.1
          // builder) must not land inside it, so they are collected separately and only joined for the log.
          let out = '';
          let errors = '';
          child.stdout.on('data', data => { out += data; });
          child.stderr.on('data', data => { errors += data; });
          child.stdin.end(JSON.stringify({ componentKey: input.componentKey, files: input.files, devBuild: !!input.devBuild, sdk: version, lintOnly }));
          // A missing runner install (spawn error) or a hung bundle must not hang the request or crash the dev server.
          const timer = setTimeout(() => { errors += '\nBundling timed out after 5 minutes.'; child.kill(); }, 5 * 60 * 1000);
          const code = await new Promise<number>(resolve => {
            child.on('error', error => { errors += `\n${error.message}`; resolve(-1); });
            child.on('close', status => resolve(status ?? -1));
          }).finally(() => { clearTimeout(timer); removeWorkspace(dir); });
          const log = out.trim().split(/\r?\n/);
          let bundle: { ok: boolean; error?: string; lint?: string; configContent?: string; zipContent?: string } = { ok: false, error: `Bundler exited with ${code}.` };
          const resultLine = log.map(line => line.startsWith('{"ok"')).lastIndexOf(true);
          if (resultLine >= 0) try { bundle = JSON.parse(log.splice(resultLine, 1)[0]); } catch { /* keep default */ }
          const tail = [...log, ...errors.split(/\r?\n/)].filter(line => /error|warn|compiled/i.test(line)).slice(-8).join('\n');
          // Pega's config check or lint refused it: its report goes to the dialog (lint), nothing reaches Pega.
          if (lintOnly) return json(res, 200, { ok: bundle.ok, ...(bundle.ok ? {} : { error: bundle.error, lint: bundle.lint ?? '' }) });
          // Node 25+ removed fs.rmdir's recursive option, which Pega's builder uses (2026-12-12, Node 26).
          if (!bundle.ok && /options\.recursive/.test(`${bundle.error ?? ''}\n${errors}`)) return json(res, 500, { error: `Pega's component builder does not run on Node ${process.versions.node} (it uses an option Node 25 removed). Restart the studio with Node 24 (.nvmrc) and publish again.`, log: tail });
          if (!bundle.ok) return json(res, 500, { error: bundle.error, log: tail, ...(bundle.lint ? { lint: bundle.lint } : {}) });
          try {
            const upstream = await fetch(`${target}/PRRestService/dev/v1/publish_component`, {
              method: 'POST',
              headers: { Authorization: auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({ configContent: bundle.configContent, zipContent: bundle.zipContent, componentKey: input.componentKey, publishFor: 'constellation', rulesetName: input.rulesetName, rulesetVersion: input.rulesetVersion, category: '' }),
            });
            const text = await upstream.text();
            json(res, upstream.ok ? 200 : upstream.status, { ok: upstream.ok, status: upstream.status, response: text.slice(0, 2000), log: tail });
          } catch (error) {
            json(res, 502, { error: `Cannot reach ${target}: ${error instanceof Error ? error.message : error}` });
          }
        });
      },
    };
  }

  /**
   * Dev-only POST /publish-library: library mode. Every component of the library is checked
   * like a standalone publish, then built together with Pega's library build (pega-runner/scripts/bundle-library.mjs),
   * then sent with the caller's bearer token to <x-pega-root>/PRRestService/dev/v1/publish_component_library, the body
   * DXCB 26.1.12's publish-lib sends. Infinity 26.1 on the patch the library tree is built for; never a branch ruleset.
   */
  function publishLibrary(): Plugin {
    const json = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
      res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body));
    };
    return {
      name: 'studio-publish-library',
      configureServer(server) {
        server.middlewares.use('/publish-library', async (req, res) => {
          if (!fromStudio(req.headers) || req.headers.origin === undefined) return json(res, 403, { error: 'Only the studio page can publish.' });
          if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
          const target = String(req.headers['x-pega-root'] || '').replace(/\/+$/, '');
          const auth = String(req.headers.authorization || '');
          if (!/^https?:\/\/[^\s/]+/i.test(target)) return json(res, 400, { error: 'Missing Pega server.' });
          if (!/^Bearer \S+$/.test(auth)) return json(res, 401, { error: 'Connect to Pega first.' });
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += (chunk as Buffer).length;
            if (size > 64 * 1024 * 1024) return json(res, 413, { error: 'The library is too large to publish (64 MB maximum).' });
            chunks.push(chunk as Buffer);
          }
          // Pega's component libraries (DXCB 26.1.12 list-pub getInfinityLibraries: GET list_component_libraries for the
          // application and version in the access token, every ruleset), plus the target ruleset version's own list
          // (the same URL's ruleset segments): a library publish replaces a whole version, so it is planned against
          // this, checked again just before the POST and read back after (src/library-guard.ts).
          const { libraryGuardProblem, mergeLibraryLists, parseLibraryList } = await import('./src/library-guard.ts');
          type Listed = import('./src/library-guard.ts').PegaLibrary;
          const listLibraries = async (scope?: { ruleset: string; rulesetVersion: string }): Promise<{ libraries: Listed[]; application: string } | { error: string; status: number }> => {
            let claims: { app_name?: unknown; app_version?: unknown } = {};
            try { claims = JSON.parse(Buffer.from(auth.slice(7).split('.')[1] ?? '', 'base64url').toString('utf8')); } catch { /* not a JWT */ }
            const app = typeof claims.app_name === 'string' ? claims.app_name : '';
            const appVersion = typeof claims.app_version === 'string' ? claims.app_version : '';
            if (!/^[\w-]+$/.test(app) || !/^[\w.-]+$/.test(appVersion)) return { status: 400, error: 'Cannot tell which Pega application this sign-in is for (the access token names none), so the libraries Pega already has cannot be read. Library publishing stops here.' };
            const url = (ruleset: string, rulesetVersion: string) => `${target}/PRRestService/dev/v1/list_component_libraries/app-name/${encodeURIComponent(app)}/app-version/${encodeURIComponent(appVersion)}/rulesetname/${ruleset}/rulesetversion/${rulesetVersion}`;
            const urls = [url('""', '""'), ...(scope ? [url(encodeURIComponent(scope.ruleset), encodeURIComponent(scope.rulesetVersion))] : [])];
            const lists: Listed[][] = [];
            for (const address of urls) {
              try {
                const upstream = await fetch(address, { headers: { Authorization: auth } });
                const body = await upstream.text();
                let data: unknown = null;
                try { data = JSON.parse(body); } catch { /* below */ }
                if (!upstream.ok) return { status: upstream.status, error: `Pega did not list its component libraries (${upstream.status}): ${body.slice(0, 300)}` };
                const parsed = parseLibraryList(data);
                if ('error' in parsed) return { status: 502, error: `${parsed.error} (${address === urls[0] ? 'application list' : 'ruleset list'}; Pega answered ${upstream.status}: ${body.slice(0, 300)})` };
                lists.push(parsed.libraries);
              } catch (error) {
                return { status: 502, error: `Cannot reach ${target}: ${error instanceof Error ? error.message : error}` };
              }
            }
            return { libraries: mergeLibraryLists(...lists), application: `${app} ${appVersion}` };
          };
          if (req.headers['x-publish-mode'] === 'list') {
            let scope: { rulesetName?: unknown; rulesetVersion?: unknown } = {};
            try { scope = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return json(res, 400, { error: 'Invalid JSON.' }); }
            if (typeof scope.rulesetName !== 'string' || !/^\w[\w-]*$/.test(scope.rulesetName) || typeof scope.rulesetVersion !== 'string' || !/^\d{2}-\d{2}-\d{2}$/.test(scope.rulesetVersion)) return json(res, 400, { error: 'Enter a ruleset name and a version like 01-01-01.' });
            const listed = await listLibraries({ ruleset: scope.rulesetName, rulesetVersion: scope.rulesetVersion });
            if ('error' in listed) return json(res, listed.status, { error: listed.error });
            return json(res, 200, { ok: true, ...listed });
          }
          let input: { libraryName: string; version: string; components: Array<{ componentKey: string; files: Record<string, string> }>; rulesetName: string; rulesetVersion: string; pegaVersion?: string; pegaPatch?: string };
          try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'Invalid JSON.' }); }
          if (!/^\w[\w-]*$/.test(input.rulesetName ?? '') || !/^\d{2}-\d{2}-\d{2}$/.test(input.rulesetVersion ?? '')) return json(res, 400, { error: 'Enter a ruleset name and a version like 01-01-01.' });
          // Pega: a library can never go into a branch ruleset (DXCB refuses a name containing "_branch").
          if (/_branch/i.test(input.rulesetName)) return json(res, 400, { error: 'A component library cannot go into a branch ruleset (Pega). Pick an unlocked ruleset version outside any branch.' });
          // @ts-expect-error plain JavaScript module
          const { libraryPatch, pegaPatches, pegaTargets } = await import('./scripts/publish-packages.mjs');
          const patch = input.pegaPatch ?? pegaTargets[26].infinity;
          if (input.pegaVersion !== '26.1' || !libraryPatch(patch)) return json(res, 400, { error: `Library mode is built for Infinity 26.1.1 so far (this server: ${input.pegaVersion ?? '?'} ${patch}). Publish as standalone components instead.` });
          // @ts-expect-error plain JavaScript module
          const { libraryInputProblem } = await import('./pega-runner/scripts/bundle-library.mjs');
          const problem = libraryInputProblem(input);
          if (problem) return json(res, 400, { error: problem });
          const { spawn } = await import('node:child_process');
          const path = await import('node:path');
          const { existsSync } = await import('node:fs');
          const studioRoot = fileURLToPath(new URL('.', import.meta.url));
          const modules = path.join(studioRoot, '.publish-modules', '26', 'node_modules');
          const libraryModules = path.join(studioRoot, '.publish-modules', '26-library', 'node_modules');
          if (!existsSync(path.join(modules, '@pega/dx-component-builder-sdk')) || !existsSync(path.join(libraryModules, '@pega/constellation-dx-components-build-utils'))) return json(res, 500, { error: 'The Pega 26.1 library build is not installed. Run "npm run setup:publish".' });
          const { bundlerEnv, removeWorkspace, workspace } = await import('./server/publish-workspace.ts');
          let libraryDir = '';
          let checkDir = '';
          // An empty overlay makes the workspace's node_modules a real folder of links, so the library build's own caches
          // (babel-loader's node_modules/.cache) land in the temporary workspace and go with it, not in the shared install.
          const { mkdtempSync, rmSync } = await import('node:fs');
          const { tmpdir } = await import('node:os');
          const emptyOverlay = mkdtempSync(path.join(tmpdir(), 'publish-overlay-'));
          try { libraryDir = workspace(libraryModules, emptyOverlay); checkDir = workspace(modules); }
          catch (error) { if (libraryDir) removeWorkspace(libraryDir); rmSync(emptyOverlay, { recursive: true, force: true }); return json(res, 500, { error: `Cannot prepare the build folder: ${error instanceof Error ? error.message : error}` }); }
          const systemCa = process.allowedNodeEnvironmentFlags.has('--use-system-ca') ? ['--use-system-ca'] : [];
          // Its own process group: a timeout stops the checks and Pega's webpack it starts too (they run synchronously).
          const child = spawn(process.execPath, [...systemCa, path.join(studioRoot, 'pega-runner', 'scripts', 'bundle-library.mjs')], {
            cwd: libraryDir, detached: process.platform !== 'win32',
            env: bundlerEnv({ BUNDLE_ROOT: libraryDir, BUNDLE_CHECK_ROOT: checkDir, BUNDLE_MODULES: modules, BUNDLE_COSMOS: pegaPatches[26][patch], BUNDLE_STUDIO: studioRoot, BUNDLE_TAILWIND: path.join(studioRoot, 'node_modules', '@tailwindcss', 'node', 'dist', 'index.mjs') }),
          });
          let out = '';
          let errors = '';
          child.stdout.on('data', data => { out += data; });
          child.stderr.on('data', data => { errors += data; });
          child.stdin.end(JSON.stringify({ libraryName: input.libraryName, version: input.version, components: input.components }));
          const timer = setTimeout(() => { errors += '\nThe library build timed out after 10 minutes.'; try { if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL'); else child.kill(); } catch { child.kill(); } }, 10 * 60 * 1000);
          const code = await new Promise<number>(resolve => {
            child.on('error', error => { errors += `\n${error.message}`; resolve(-1); });
            child.on('close', status => resolve(status ?? -1));
          }).finally(() => { clearTimeout(timer); removeWorkspace(libraryDir); removeWorkspace(checkDir); rmSync(emptyOverlay, { recursive: true, force: true }); });
          const lines = out.trim().split(/\r?\n/);
          let bundle: { ok: boolean; error?: string; lint?: string; zipContent?: string; configContent?: string; localizationsContent?: string; manifestContent?: string; svgContent?: unknown[] } = { ok: false, error: `The library build exited with ${code}.` };
          const at = lines.map(line => line.startsWith('{"ok"')).lastIndexOf(true);
          if (at >= 0) try { bundle = JSON.parse(lines.splice(at, 1)[0]); } catch { /* keep default */ }
          const tail = [...lines, ...errors.split(/\r?\n/)].filter(line => /error|warn|compiled|successfully/i.test(line)).slice(-8).join('\n');
          if (!bundle.ok) return json(res, 500, { error: bundle.error, log: tail, ...(bundle.lint ? { lint: bundle.lint } : {}) });
          // Pega replaces the whole version: the built library must hold exactly the components asked for, or nothing is sent.
          let built: string[] = [];
          try { built = (JSON.parse(bundle.configContent ?? '') as Array<{ name?: unknown }>).map(config => String(config?.name ?? '')).sort(); } catch { built = []; }
          const wanted = input.components.map(component => component.componentKey).sort();
          if (built.join('|') !== wanted.join('|')) return json(res, 500, { error: `The built library does not hold exactly the components asked for (built: ${built.join(', ') || 'none'}). Nothing was sent to Pega.`, log: tail });
          // Checked again here, just before the POST (the build takes minutes; the browser's check is not the last word).
          const before = await listLibraries({ ruleset: input.rulesetName, rulesetVersion: input.rulesetVersion });
          if ('error' in before) return json(res, before.status, { error: `${before.error} Nothing was sent.` });
          const guard = libraryGuardProblem(before.libraries, { libraryName: input.libraryName, version: input.version, ruleset: input.rulesetName, rulesetVersion: input.rulesetVersion, keys: input.components.map(component => component.componentKey) });
          if (guard) return json(res, 409, { error: `${guard} Nothing was sent.` });
          try {
            const upstream = await fetch(`${target}/PRRestService/dev/v1/publish_component_library`, {
              method: 'POST',
              headers: { Authorization: auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                configContent: bundle.configContent, zipContent: bundle.zipContent, publishFor: 'constellation',
                rulesetName: input.rulesetName, rulesetVersion: input.rulesetVersion, libraryName: input.libraryName, version: input.version,
                category: '', localizationsContent: bundle.localizationsContent ?? '[]', svgContent: bundle.svgContent ?? [], manifestContent: bundle.manifestContent ?? '',
              }),
            });
            const text = await upstream.text();
            // Read back: what Pega lists for this library now.
            const after = upstream.ok ? await listLibraries({ ruleset: input.rulesetName, rulesetVersion: input.rulesetVersion }) : null;
            const readBack = after && !('error' in after) ? after.libraries.filter(library => library.ruleset.toLowerCase() === input.rulesetName.toLowerCase() && library.rulesetVersion === input.rulesetVersion && library.label.trim().split(/\s+/)[0].toLowerCase() === input.libraryName.toLowerCase()) : null;
            // Anything Pega listed before and not after (any library, any ruleset) is reported, never silent.
            const names = (list: Listed[]) => new Set(list.flatMap(library => library.components.map(component => `${library.ruleset}:${library.rulesetVersion} ${component}`)));
            const gone = after && !('error' in after) ? [...names(before.libraries)].filter(name => !names(after.libraries).has(name)) : [];
            json(res, upstream.ok ? 200 : upstream.status, { ok: upstream.ok, status: upstream.status, response: text.slice(0, 2000), log: tail, readBack: readBack ?? (after && 'error' in after ? after.error : null), gone });
          } catch (error) {
            json(res, 502, { error: `Cannot reach ${target}: ${error instanceof Error ? error.message : error}` });
          }
        });
      },
    };
  }

  /**
   * Dev-only /ai/* endpoints for AI assist (src/ai-server.ts). The Anthropic API key lives in the OS secret store
   * (macOS Keychain / Windows DPAPI / private file) or ANTHROPIC_API_KEY in .env.local, and never reaches the browser.
   */
  function aiAssist(envKey: string): Plugin {
    return {
      name: 'studio-ai-assist',
      configureServer(server) {
        server.middlewares.use('/ai', aiMiddleware({ store: createSecretStore(), envKey }));
        // Snapshots of the studio's browser storage (designs, flows, settings without secrets) in .studio-backups/.
        server.middlewares.use('/backup', backupMiddleware(fileURLToPath(new URL('./.studio-backups', import.meta.url))));
        // Designs as files in the team's own Git repository (STUDIO_TEAM_FOLDER; src/team-folder-server.ts).
        server.middlewares.use('/team-folder', teamFolderMiddleware(() => process.env.STUDIO_TEAM_FOLDER));
        // A case type's brief for the person's own AI tool, and the plan it wrote (src/redesign-folder-server.ts).
        server.middlewares.use('/redesign-folder', redesignFolderMiddleware(fileURLToPath(new URL('./redesigns/mine', import.meta.url))));
        // The open design as a file for that tool, and what it changed (src/screen-change-server.ts). Before /screen-folder, which would take it.
        server.middlewares.use('/screen-folder/change', screenChangeMiddleware(fileURLToPath(new URL('./screens/mine/changes', import.meta.url))));
        // Screens the person's own AI tool wrote, only ever read (src/screen-folder-server.ts).
        server.middlewares.use('/screen-folder', screenFolderMiddleware(fileURLToPath(new URL('./screens/mine', import.meta.url))));
        // How to connect that tool, and what it can read (src/own-tool-server.ts, scripts/mcp.mjs).
        server.middlewares.use('/own-tool', ownToolMiddleware(fileURLToPath(new URL('.', import.meta.url))));
        // One frame from Figma as a new screen (src/figma-server.ts).
        server.middlewares.use('/figma', figmaMiddleware());
        // The activity log: rolling files in logs/activity, plus stdout or a collector by STUDIO_ACTIVITY_* (src/activity-server.ts).
        server.middlewares.use('/activity-log', activityMiddleware(fileURLToPath(new URL('./logs/activity', import.meta.url))));
        // The latest Run in Pega design, for every runner tab (src/runner-payload-server.ts).
        server.middlewares.use('/runner-payload', runnerPayloadMiddleware());
        // Pega's Infinity Authoring tool for "Set up in Pega" (src/authoring-server.ts), local studio only.
        // Started from Pega's release files checked against pinned SHA-256 values (server/pega-tool-runtime.ts), not npx.
        const authoringFolder = fileURLToPath(new URL('./.studio-authoring', import.meta.url));
        server.middlewares.use('/pega-authoring', replaceAuthoring(authoringMiddleware(authoringFolder, undefined, { launch: pinnedLaunch(join(authoringFolder, 'tool'), text => server.config.logger.info(`[pega-authoring] ${text}`)) })));
      },
    };
  }

  /** The studio's version for problem reports: the commit it was built from and the build date. */
  function studioVersion() {
    try { return `${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()} · ${new Date().toISOString().slice(0, 10)}`; }
    catch { return `dev · ${new Date().toISOString().slice(0, 10)}`; }
  }

  export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    // Pega's authoring tool signs in with the person's own OAuth client (.env.local; src/authoring-server.ts reads it).
    process.env.PEGA_AUTHORING_CLIENT_ID ??= env.PEGA_AUTHORING_CLIENT_ID;
    // Activity log streaming settings (.env.local; server/activity-sink.ts sinkSettings).
    for (const [key, value] of Object.entries(env)) if (key.startsWith('STUDIO_ACTIVITY_') || key === 'STUDIO_INSTANCE' || key === 'STUDIO_TEAM_FOLDER') process.env[key] ??= value;
    return {
    define: { __STUDIO_VERSION__: JSON.stringify(studioVersion()) },
    plugins: [react(), tailwindcss(), pegaProxy(env.PEGA_SERVER ?? ''), publishTemplate(), publishLibrary(), aiAssist(env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? '')],
    // Notes, tests, backups and the runner are not part of the studio page: a change there must not reload the
    // studio (a reload drops an in-progress recording, the Pega connection and the runner link).
    server: {
      // The studio reads nothing cross-origin; other local pages must not read its files (backups, logs) through CORS.
      cors: false,
      // Only what the page loads is served (src/dev-files.ts); the names below stay refused even there. Also applies to
      // /@fs/ and ?raw / ?import requests.
      fs: { allow: servedFiles(fileURLToPath(new URL('.', import.meta.url))), deny: ['.env', '.env.*', '**/*.env', '*.{crt,pem}', '**/.git/**', '**/.studio-*/**', '**/.feedback/**', '**/*.log', '**/logs/**', '**/.video/**', '**/*.zip', '**/.vercel*/**', '**/supabase/**', '**/.agents/**', '**/.claude/**', '**/.publish-modules/**'] },
      watch: { ignored: ['**/.vercel/**', '**/.vercel-*/**', '**/*.md', '**/.github/**', '**/*.test.ts', '**/*.test.tsx', '**/.studio-backups/**', '**/.studio-authoring/**', '**/pega-runner/**', '**/.claude/**', '**/.publish-modules/**', '**/.vercel-publish-cache/**'] } },
    build: {
      rollupOptions: {
        // The component sandbox (src/sandbox/main.tsx) is its own page with its own security policy.
        input: { main: 'index.html', sandbox: 'component-sandbox.html', prototype: 'prototype.html' },
        output: {
          // Libraries change less often than the studio, so they cache separately.
          // React's own packages only (node_modules/react/…): matching any "react-dom" folder also took
          // @floating-ui/react-dom, so react ↔ vendor imported each other and the built studio crashed on start
          // ("reading 'useLayoutEffect'" of undefined).
          manualChunks: id => !id.includes('node_modules') ? undefined
            : /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id) ? 'react'
            : /[\\/](radix-ui|@radix-ui)[\\/]/.test(id) ? 'radix'
            : /[\\/]lucide-react[\\/]/.test(id) ? 'icons'
            : 'vendor',
        },
      },
    },
  };
});
