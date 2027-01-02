// Browser side of the AI grounding (src/ai-grounding.ts): finds Pega's authoring tool (the local dev server, or the
// paired setup helper online), reads the named skills once per page session, and adds the connected application's
// names and version. Read-only; when the tool is not there the AI runs as before and `reason` says why.
import { HOSTED } from './HostedGate';
import { loadConfig } from './PegaConnect';
import { GROUNDING_SKILLS, appNames, groundingNote, groundingText, loadSkills } from './ai-grounding';
import type { Grounding, GroundingUse, SkillExcerpt } from './ai-grounding';
import { catalogServer, getCatalog } from './pega-catalog';
import { patchOf } from './pega';
import { authoringStatus, localAuthoring } from './pega-setup';
import type { AuthoringCall } from './pega-setup';
import { helperAuthoring, helperStatus } from './setup-helper-client';

const cache = new Map<string, SkillExcerpt>();
const running = new Map<GroundingUse, Promise<Grounding>>();

async function tool(server: string): Promise<{ call: AuthoringCall } | { reason: string }> {
  if (HOSTED) return await helperStatus() ? { call: helperAuthoring(server) } : { reason: 'the setup helper is not running or not paired on this computer (Set up in Pega shows how)' };
  const status = await authoringStatus();
  if (!status) return { reason: 'Pega’s authoring tool is not available from this studio' };
  return status.java >= 17 ? { call: localAuthoring(server) } : { reason: 'Pega’s authoring tool needs Java 17 or newer on this computer' };
}

async function read(use: GroundingUse): Promise<Grounding> {
  const config = loadConfig();
  const catalog = getCatalog();
  const names = config.server && catalog.server === catalogServer(config) ? appNames(catalog) : '';
  const base = { version: config.server ? patchOf(config) : '', names, skills: [] as SkillExcerpt[] };
  if (!config.server) return { ...base, reason: 'not connected to Pega' };
  if (config.pegaVersion !== '26.1') return { ...base, reason: 'Pega’s authoring tool needs Pega Infinity 26.1' };
  const found = await tool(config.server);
  if ('reason' in found) return { ...base, reason: found.reason };
  const { skills, problem } = await loadSkills(found.call, GROUNDING_SKILLS[use], cache);
  return { ...base, skills, reason: skills.length ? '' : `Pega’s skills could not be read (${problem || 'no answer'})` };
}

/** The grounding for one use. Started early (when a dialog opens) and awaited at most `wait` ms by the request: the
 *  first start of Pega's tool can take a while, and the AI must not wait for it. */
export function startGrounding(use: GroundingUse): Promise<Grounding> {
  const current = running.get(use);
  if (current) return current;
  const next = read(use).catch(error => ({ version: '', names: '', skills: [], reason: error instanceof Error ? error.message : String(error) }));
  running.set(use, next);
  // A result without skills is not kept, so the next request tries again (e.g. after the helper is paired).
  void next.then(result => { if (!result.skills.length) running.delete(use); });
  return next;
}

/** What goes with an AI request: the system block text and the line the dialog shows. */
export async function groundingFor(use: GroundingUse, wait = 20_000): Promise<{ text: string; grounded: boolean; note: string }> {
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), wait));
  const grounding = await Promise.race([startGrounding(use), timeout]);
  if (!grounding) {
    const config = loadConfig();
    const fallback: Grounding = { version: config.server ? patchOf(config) : '', names: '', skills: [], reason: 'Pega’s authoring tool is still starting' };
    return { text: groundingText(fallback, use), grounded: false, note: groundingNote(fallback) };
  }
  return { text: groundingText(grounding, use), grounded: grounding.skills.length > 0, note: groundingNote(grounding) };
}
