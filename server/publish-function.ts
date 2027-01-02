// Publish to Pega in the online studio (Vercel Node function, one per Pega version, built by scripts/build-hosted.mjs),
// routed from /publish-template. The same job as the local studio's /publish-template (vite.config.ts): bundle the
// generated component with Pega's DX Component Builder (pega-runner/scripts/bundle-template.mjs, the same script),
// then publish it with the caller's Pega token. Online it also requires:
//  - a signed-in studio user calling from the studio page (same-origin fetch metadata, matching Origin);
//  - the Pega server registered for that person (as the /pega relay): the token goes nowhere else;
//  - a request budget per person, 4.5 MB requests (Vercel's limit).
// Every publish runs the bundler in its own process and its own temporary folder, removed afterwards, so publishes
// running at the same time never see each other's files. Nothing is logged: requests carry Pega tokens.
// Configuration: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, STUDIO_ORIGIN.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromHostedStudio, rateLimiter, registeredHost, runnerTarget, sessionToken } from '../src/hosted-proxy.ts';
import { forgetUnpacked, makeReadOnly, makeWritable, unpacked } from './pack.ts';
// @ts-expect-error plain JavaScript module (bundled into the function by esbuild)
import { isBasePatch, lineOfPatch, pegaPatches, pegaTargets } from '../scripts/publish-packages.mjs';
import { UpstreamError, checkedAddress, pinnedRequest } from './pinned-request.ts';
import { durableBudget, perPersonSlots } from './rate-limit.ts';
import { removeWorkspace, workspace } from './publish-workspace.ts';
import { rpcAs, sessionUser } from './session.ts';
import { customGate, hasOwnComponents } from './custom-gate.ts';
import { parseRecipe, sameAsGenerated } from '../src/publish-recipe.ts';
import { NOT_PEGA, isPegaServer } from './pega-probe.ts';
import { logEvent, withRequestLog } from './log.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const json = (res: ServerResponse, status: number, body: Record<string, unknown>) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

/**
 * The studio CSS for the Tailwind step of widget snapshots, next to the packages: Tailwind resolves
 * `tailwindcss/theme.css` from the CSS file's folder upwards, so it must sit beside the unpacked node_modules.
 */
export function studioCssBeside(modules: string, base = here): string {
  const studio = path.join(path.dirname(modules), 'studio');
  if (!existsSync(path.join(studio, 'src', 'styles.css'))) {
    mkdirSync(path.join(studio, 'src'), { recursive: true });
    for (const file of ['index.css', 'styles.css']) copyFileSync(path.join(base, 'studio', 'src', file), path.join(studio, 'src', file));
  }
  return studio;
}

/** Bundles one component in its own process and folder. `base` holds bundle-template.mjs and studio/; `modules` the packages. */
/**
 * At most two builds at a time per function instance: Vercel can run concurrent requests in one instance, and three or
 * more builds with Pega's packages (Cosmos 9) exceed its 2 GB, killing the builder (checked in the Linux container,
 * scripts/verify-publish-linux.mjs). Further publishes wait their turn.
 */
const BUILDS_AT_ONCE = 2;
let running = 0;
const waiting: Array<() => void> = [];
export async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= BUILDS_AT_ONCE) await new Promise<void>(resolve => waiting.push(resolve));
  running++;
  try { return await job(); } finally { running--; waiting.shift()?.(); }
}

export function bundle(input: Record<string, unknown>, base = here, modules = path.join(base, 'node_modules'), patch?: { overlay: string | null; cosmos: string }): Promise<{ result: { ok: boolean; error?: string; lint?: string; configContent?: string; zipContent?: string }; log: string }> {
  const studio = studioCssBeside(modules, base);
  const dir = workspace(modules, patch?.overlay);
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(base, 'bundle-template.mjs')], {
      cwd: dir,
      env: {
        // HOME and TMPDIR inside this publish's own folder (removed afterwards): nothing is left in the shared /tmp.
        PATH: process.env.PATH ?? '', HOME: dir, TMPDIR: dir, NODE_ENV: 'production',
        BUNDLE_ROOT: dir, BUNDLE_MODULES: modules, BUNDLE_STUDIO: studio,
        ...(patch?.overlay ? { BUNDLE_OVERLAY: patch.overlay } : {}), ...(patch ? { BUNDLE_COSMOS: patch.cosmos } : {}),
        BUNDLE_TAILWIND: path.join(modules, '@tailwindcss', 'node', 'dist', 'index.mjs'),
      },
    });
    let out = '', errors = '';
    child.stdout.on('data', data => { out += data; });
    child.stderr.on('data', data => { errors += data; });
    const timer = setTimeout(() => { errors += '\nBundling timed out after 4 minutes.'; child.kill('SIGKILL'); }, 240_000);
    child.on('error', error => { errors += `\n${error.message}`; });
    child.on('close', code => {
      clearTimeout(timer);
      removeWorkspace(dir);
      const lines = out.trim().split(/\r?\n/);
      const at = lines.map(line => line.startsWith('{"ok"')).lastIndexOf(true);
      let result: { ok: boolean; error?: string; lint?: string } = { ok: false, error: `The component builder stopped (${code}).` };
      if (at >= 0) try { result = JSON.parse(lines.splice(at, 1)[0]); } catch { /* keep the default */ }
      // No server paths reach the caller: the workspace, the packages and the function's own folder are cut out.
      const scrub = (text: string) => scrubPaths(text, [dir, modules, ...(patch?.overlay ? [patch.overlay] : []), base, tmpdir()]);
      const log = scrub([...lines, ...errors.split(/\r?\n/)].filter(line => /error|warn|compiled/i.test(line)).slice(-8).join('\n'));
      if (result.error) result.error = scrub(result.error);
      if (result.lint) result.lint = scrub(result.lint);
      resolve({ result, log });
    });
    child.stdin.end(JSON.stringify(input));
  });
}

/**
 * The builder's packages ship as one pack (Vercel limits how many files a deployment lists): unpacked into /tmp once
 * per running instance. Node finds packages only in a folder named node_modules.
 */
let prepared: Promise<string> | null = null;
export async function prepareModules(base = here): Promise<string> {
  prepared ??= (async () => {
    const id = JSON.parse(readFileSync(path.join(base, 'pack.json'), 'utf8')).id as string;
    const modules = await unpacked(path.join(base, 'modules.pack.gz'), path.join(tmpdir(), `studio-publish-${id}`, 'node_modules'));
    studioCssBeside(modules, base);
    mkdirSync(path.join(path.dirname(modules), 'patches'), { recursive: true });
    // Read-only from here on: a build cannot change the packages (or the studio CSS) a later publish on this warm
    // instance loads. Only the folder the publisher itself unpacks patch overlays into stays writable for it.
    makeReadOnly(path.dirname(modules));
    chmodSync(path.join(path.dirname(modules), 'patches'), 0o755);
    return modules;
  })();
  prepared.catch(() => { prepared = null; });
  return prepared;
}

/**
 * One Pega patch's own packages (its Cosmos and what comes with it; scripts/publish-lock.mjs installPatch), shipped as
 * patches/<patch>.pack.gz and unpacked on first use into `<packages>/../patches/<patch>/node_modules`, where packages
 * the overlay lacks are found in the base install by walking up the folders. /tmp holds 512 MB: before unpacking a
 * patch, other patches no build is using are removed (26.1.2 alone is ~180 MB, Cosmos brings a PDF viewer's fonts).
 */
const overlays = new Map<string, Promise<string>>();
const overlayUse = new Map<string, number>();
export async function prepareOverlay(modules: string, patch: string, base = here): Promise<string | null> {
  if (isBasePatch(patch)) return null;
  let job = overlays.get(patch);
  if (!job) {
    const patches = path.join(path.dirname(modules), 'patches');
    for (const other of readdirSync(patches)) {
      if (other === patch || (overlayUse.get(other) ?? 0) > 0) continue;
      const home = path.join(patches, other);
      try { makeWritable(home); } catch { /* a partial unpack */ }
      rmSync(home, { recursive: true, force: true });
      forgetUnpacked(path.join(home, 'node_modules'));
      overlays.delete(other);
    }
    job = (async () => {
      const target = await unpacked(path.join(base, 'patches', `${patch}.pack.gz`), path.join(patches, patch, 'node_modules'));
      makeReadOnly(path.dirname(target));
      return target;
    })();
    job.catch(() => overlays.delete(patch));
    overlays.set(patch, job);
  }
  return job;
}
/** Runs `work` while the patch's overlay is marked in use (never removed for another patch meanwhile). */
export async function usingOverlay<T>(patch: string, work: () => Promise<T>): Promise<T> {
  overlayUse.set(patch, (overlayUse.get(patch) ?? 0) + 1);
  try { return await work(); } finally { overlayUse.set(patch, (overlayUse.get(patch) ?? 1) - 1); }
}

/** Cuts server paths out of text sent to the caller: each root becomes "…", other absolute paths keep their file name. */
export function scrubPaths(text: string, roots: string[]): string {
  let out = text;
  for (const root of [...new Set(roots.filter(Boolean))].sort((a, b) => b.length - a.length)) {
    out = out.split(`${root}${path.sep}`).join('').split(root).join('…');
    const real = (() => { try { return realpathSync(root); } catch { return root; } })();
    if (real !== root) out = out.split(`${real}${path.sep}`).join('').split(real).join('…');
  }
  return out.replace(/(?<![\w@.+~:/\\-])(?:[A-Za-z]:)?(?:[\\/][\w@.+~-]+){2,}[\\/]?/g, match => `…/${match.split(/[\\/]/).filter(Boolean).pop() ?? ''}`);
}

// A first, cheap guard per instance, then the durable budget in the database (all instances): 20 builds an hour.
const budget = rateLimiter(20, 10 * 60_000);
const hourly = durableBudget('publish', 20, 3600, 'Too many publishes this hour. Wait a while and try again.');
// One build per person at a time (the dialogs publish one component after another); two per instance (above).
const slots = perPersonSlots(1);
// Lint only (the component dialog's "Pega's lint" check, run after each AI change): its own budget, so checking never
// uses up publishes; it shares the one-build-at-a-time slot.
const lintBudget = rateLimiter(30, 10 * 60_000);
const lintHourly = durableBudget('publish-lint', 60, 3600, 'Too many lint checks this hour. Wait a while and try again.');

/**
 * x-publish-mode: lint: Pega's config check and lint on a component, nothing built or sent anywhere. No Pega server or token is
 * involved, so neither is required; drafts may be checked (the approval gate is for what reaches Pega). The files go
 * through the same bundler and its guards as a publish (publish-guard.mjs before anything is written).
 */
async function lintOnly(req: IncomingMessage, res: ServerResponse, user: string, token: string) {
  if (!lintBudget(user)) return json(res, 429, { error: 'Too many lint checks. Wait a few minutes and try again.' });
  const durable = await lintHourly(user, token);
  if (!durable.ok) return json(res, durable.status, { error: durable.message });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 4_400_000) return json(res, 413, { error: 'The component is too large to check online (4 MB).' }); chunks.push(chunk as Buffer); }
  let input: { componentKey?: unknown; files?: unknown; pegaPatch?: unknown };
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'Invalid JSON.' }); }
  if (typeof input.componentKey !== 'string' || !input.files || typeof input.files !== 'object' || Array.isArray(input.files)) return json(res, 400, { error: 'Invalid component.' });
  const line = process.env.PUBLISH_SDK === '26' ? '26' : '25';
  const patch = input.pegaPatch === undefined ? pegaTargets[line].infinity as string : input.pegaPatch;
  if (typeof patch !== 'string' || lineOfPatch(patch) !== line) return json(res, 400, { error: `Unknown Pega ${line}.1 patch: pick the version under Connect to Pega.` });
  const release = slots(user);
  if (!release) return json(res, 429, { error: 'Your previous publish or check is still running. Wait for it to finish.' });
  let built: Awaited<ReturnType<typeof bundle>> | null;
  try {
    built = await usingOverlay(patch, async () => {
      let modules: string;
      let overlay: string | null;
      try { modules = await prepareModules(); overlay = await prepareOverlay(modules, patch); }
      catch { return null; }
      return limited(() => bundle({ componentKey: input.componentKey, files: input.files, sdk: Number(line), lintOnly: true }, here, modules, { overlay, cosmos: pegaPatches[line][patch] }));
    });
  } finally { release(); }
  if (!built) return json(res, 503, { error: 'The component builder could not be prepared. Try again in a minute.' });
  const { result } = built;
  return json(res, 200, { ok: result.ok, ...(result.ok ? {} : { error: result.error, lint: result.lint ?? '' }) });
}

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  // Uptime monitoring (docs/monitoring.md): the function starts and its packed component builder is there.
  if (req.method === 'GET' && new URL(req.url ?? '/', 'http://local').searchParams.get('__health') === '1') return json(res, existsSync(path.join(here, 'pack.json')) ? 200 : 503, { ok: existsSync(path.join(here, 'pack.json')) });
  if (!fromHostedStudio(req.headers, process.env.STUDIO_ORIGIN) || req.headers.origin === undefined) return json(res, 403, { error: 'Only the studio page can publish.' });
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  const token = sessionToken(req.headers);
  const user = token ? await sessionUser(token) : null;
  if (!user || !token) return json(res, 401, { error: 'Sign in to the studio to publish.' });
  if (req.headers['x-publish-mode'] === 'lint') return lintOnly(req, res, user, token);
  if (!budget(user)) return json(res, 429, { error: 'Too many publishes. Wait a few minutes and try again.' });
  const durable = await hourly(user, token);
  if (!durable.ok) return json(res, durable.status, { error: durable.message });
  const auth = String(req.headers.authorization ?? '');
  if (!/^Bearer [A-Za-z0-9._~+/=-]{8,4096}$/.test(auth)) return json(res, 401, { error: 'Connect to Pega first.' });

  const root = String(req.headers['x-pega-root'] ?? '');
  const registered = registeredHost(await rpcAs<string | null>(token, 'pega_server_for_proxy').catch(() => null));
  if (!registered) return json(res, 403, { error: 'Your account has no Pega server yet. Open Connect to Pega and connect first.' });
  const target = runnerTarget(root, registered);
  if (!target) return json(res, 403, { error: `Your account allows https://${registered}. Publish to that server, or connect to the new one first.` });
  const appPath = new URL(root).pathname.replace(/\/+$/, '');
  // Review F9: only to a host that answers like Pega (server/pega-probe.ts), under the app path's first segment.
  if (!(await isPegaServer(target.origin, `/${appPath.split('/')[1] ?? ''}`))) return json(res, 403, { error: NOT_PEGA(target.hostname) });
  try { await checkedAddress(target.hostname); }
  catch (error) { return json(res, error instanceof UpstreamError ? error.status : 502, { error: error instanceof UpstreamError ? error.message : `Cannot find ${target.hostname}.` }); }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 4_400_000) return json(res, 413, { error: 'The component is too large to publish online (4 MB).' }); chunks.push(chunk as Buffer); }
  let input: { componentKey?: unknown; files?: unknown; devBuild?: unknown; rulesetName?: unknown; rulesetVersion?: unknown; teamId?: unknown; itemId?: unknown; pegaPatch?: unknown; recipe?: unknown };
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'Invalid JSON.' }); }
  if (typeof input.rulesetName !== 'string' || !/^\w[\w-]*$/.test(input.rulesetName) || typeof input.rulesetVersion !== 'string' || !/^\d{2}-\d{2}-\d{2}$/.test(input.rulesetVersion)) return json(res, 400, { error: 'Enter a ruleset name and a version like 01-01-01.' });
  if (typeof input.componentKey !== 'string' || !input.files || typeof input.files !== 'object' || Array.isArray(input.files)) return json(res, 400, { error: 'Invalid component.' });
  // The server's exact patch (older studios send none: the line's base patch). It picks the Cosmos the component bundles.
  const line = process.env.PUBLISH_SDK === '26' ? '26' : '25';
  const patch = input.pegaPatch === undefined ? pegaTargets[line].infinity as string : input.pegaPatch;
  if (typeof patch !== 'string' || lineOfPatch(patch) !== line) return json(res, 400, { error: `Unknown Pega ${line}.1 patch: pick the version under Connect to Pega.` });
  // Your own components: only approved versions of the caller's space, and only by its owner or a Publisher.
  // The space comes from the design itself when the studio names it (itemId), never only from what the browser says.
  const team = await spaceOf(input.itemId, input.teamId, token);
  if (team.error) return json(res, 403, { error: team.error });
  const refused = await customGate(input.files as Record<string, unknown>, team.id, (name, args) => rpcAs(token, name, args));
  if (refused) return json(res, 403, { error: refused });
  // Review F7: with your own components, the files must be exactly what the studio generates from the design saved with
  // the item (src/publish-recipe.ts), so code written into them by a changed browser is refused.
  if (hasOwnComponents(input.files as Record<string, unknown>)) {
    const recipe = parseRecipe(input.recipe);
    if (!recipe) return json(res, 403, { error: 'Publishing your own components needs the studio\'s build recipe. Reload the studio and publish again.' });
    let stored: unknown;
    try { stored = ((await restAs(token, `items?id=eq.${input.itemId}&select=data&deleted_at=is.null`)) as { data?: unknown }[])[0]?.data; }
    catch { return json(res, 503, { error: 'The studio could not read the saved design. Try again in a minute.' }); }
    if (!stored) return json(res, 403, { error: 'This design is not in a space you can open. Reload the studio and try again.' });
    const differs = sameAsGenerated(stored, recipe, { componentKey: input.componentKey, files: input.files as Record<string, unknown> });
    if (differs) return json(res, 403, { error: `This publish is not what the studio generates from the saved design: ${differs}. Save the design (wait for "Saved"), reload the studio and publish again.` });
  }

  const release = slots(user);
  if (!release) return json(res, 429, { error: 'Your previous publish is still building. Wait for it to finish.' });
  let built: Awaited<ReturnType<typeof bundle>> | null;
  try {
    built = await usingOverlay(patch, async () => {
      let modules: string;
      let overlay: string | null;
      try { modules = await prepareModules(); overlay = await prepareOverlay(modules, patch); }
      catch { return null; }
      return limited(() => bundle({ componentKey: input.componentKey, files: input.files, devBuild: input.devBuild === true, sdk: Number(line) }, here, modules, { overlay, cosmos: pegaPatches[line][patch] }));
    });
    if (!built) return json(res, 503, { error: 'The component builder could not be prepared. Try again in a minute.' });
  } finally { release(); }
  const { result, log } = built;
  // Pega's config check or lint refused it: its report goes to the dialog (lint), nothing reaches Pega.
  if (!result.ok) return json(res, 500, { error: result.error, log, ...(result.lint ? { lint: result.lint } : {}) });
  try {
    // Connected to the checked address; Pega's answer is read up to 1 MB (only its start is shown).
    const upstream = await pinnedRequest(`${target.origin}${appPath}/PRRestService/dev/v1/publish_component`, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ configContent: result.configContent, zipContent: result.zipContent, componentKey: input.componentKey, publishFor: 'constellation', rulesetName: input.rulesetName, rulesetVersion: input.rulesetVersion, category: '' }),
      timeoutMs: 50_000,
      maxBytes: 1024 * 1024,
    });
    const text = upstream.body.toString('utf8');
    const ok = upstream.status >= 200 && upstream.status < 300;
    // Audit log: who published what where, with the person's own session (never blocks the answer).
    await rpcAs(token, 'audit_publish', {
      team: team.id ?? null, component: input.componentKey, ruleset: input.rulesetName, ruleset_version: input.rulesetVersion,
      pega_server: target.origin, pega_patch: patch, design_id: typeof input.itemId === 'string' ? input.itemId : '', ok, status: upstream.status,
    }).catch(() => logEvent('warn', 'audit_publish_failed', { status: upstream.status }));
    json(res, ok ? 200 : upstream.status, { ok, status: upstream.status, response: text.slice(0, 2000), log });
  } catch (error) {
    json(res, error instanceof UpstreamError && error.status !== 502 ? error.status : 502, { error: error instanceof UpstreamError && /too large|private/.test(error.message) ? error.message : `Cannot reach ${target.hostname}.` });
  }
}

/**
 * The space whose component approvals apply. With the design's item id the database answers (the caller must be able
 * to read the item: row-level security); a teamId sent alongside must agree. Without an item id there is no space
 * (review F7: the browser's teamId alone is never trusted), so a publish with your own components is refused by
 * customGate; one without them needs no space.
 */
export async function spaceOf(itemId: unknown, teamId: unknown, token: string, read: (path: string) => Promise<unknown> = path => restAs(token, path)): Promise<{ id?: string; error?: string }> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (itemId === undefined || itemId === null || itemId === '') return {};
  if (typeof itemId !== 'string' || !uuid.test(itemId)) return { error: 'The design to publish is not valid. Reload the studio and try again.' };
  let rows: unknown;
  try { rows = await read(`items?id=eq.${itemId}&select=team_id&deleted_at=is.null`); }
  catch { return { error: 'The studio could not check the design\'s space. Try again in a minute.' }; }
  const found = Array.isArray(rows) && rows.length === 1 && typeof (rows[0] as { team_id?: unknown }).team_id === 'string' ? (rows[0] as { team_id: string }).team_id : null;
  if (!found) return { error: 'This design is not in a space you can open. Reload the studio and try again.' };
  if (teamId !== undefined && teamId !== null && teamId !== found) return { error: 'This design belongs to another space than the one open. Switch to its space and publish again.' };
  return { id: found };
}

async function restAs(token: string, path: string): Promise<unknown> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('The studio database is not configured.');
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${path}`, { headers: { apikey: key, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`The studio database refused (${response.status}).`);
  return response.json();
}

export default withRequestLog(`publish-${process.env.PUBLISH_SDK === '26' ? '26' : '25'}`, handler);
