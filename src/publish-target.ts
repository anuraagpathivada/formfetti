// Before any Publish to Pega: the ruleset version must already exist (src/pega-setup.ts publishTargetProblem),
// checked with the person's own Pega sign-in, online and locally alike. After it: the "Component Not Found" check.
import { pegaSession, loadConfig } from './PegaConnect';
import { localAuthoring, publishTargetProblem } from './pega-setup';
import { registrationLines } from './pega-registration';
import { helperAuthoring, helperPaired } from './setup-helper-client';
import { HOSTED } from './HostedGate';

export async function checkPublishTarget(name: string, version: string): Promise<string> {
  const client = pegaSession();
  if (!client?.connected) return 'Connect to Pega first.';
  return publishTargetProblem((path, init) => client.requestRaw(path, init ?? {}), name, version);
}

/** After a publish: can the application see each component? Asked through Pega's authoring tool (the local studio; online
 *  when the setup helper is paired), as Publish to Pega does; null when it cannot be asked (then nothing is said). */
export async function checkPublished(componentKeys: string[], published: { rulesetName: string; rulesetVersion: string }): Promise<{ ok: string[]; problems: string[] } | null> {
  const server = loadConfig().server;
  if (!componentKeys.length || !server || (HOSTED && !helperPaired())) return null;
  return registrationLines(HOSTED ? helperAuthoring(server, loadConfig().appAlias) : localAuthoring(server, loadConfig().appAlias), componentKeys, published);
}
