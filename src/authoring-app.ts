// The application Pega's authoring tool works in, on the studio's side: the connection's application alias (Connect to
// Pega → Application alias) goes with every call, and the authoring server (src/authoring-server.ts applicationContext)
// switches Pega's tool to it and proves it first; its answer names the application, kept here for the Set up panel's
// "Works in …" line. No imports, so lazy panels (Show it on a step) can show the line without loading Set up.

export interface SwitchedApplication { alias: string; label: string; name: string }

/** Applications Pega's authoring tool was switched to, by alias, as its switch answer named them. */
const switchedTo = new Map<string, SwitchedApplication>();

/** Keeps the application a call ran in (from the authoring server's answer, `application: {alias, label, name}`). */
export function rememberApplication(answer: unknown) {
  const app = (answer as { application?: { alias?: unknown; label?: unknown; name?: unknown } } | null)?.application;
  if (app && typeof app.alias === 'string' && app.alias) switchedTo.set(app.alias, { alias: app.alias, label: typeof app.label === 'string' && app.label ? app.label : app.alias, name: typeof app.name === 'string' ? app.name : '' });
}

/** The application seen for this alias, or null before the first call. */
export const switchedApplication = (alias: string) => switchedTo.get(alias.trim()) ?? null;

/** The body of one call to the authoring server: the call, and the application it must run in when the connection
 *  names one. */
export function authoringBody(server: string, name: string, args: Record<string, unknown>, application = '') {
  return JSON.stringify({ server, name, arguments: args, ...(application.trim() ? { application: application.trim() } : {}) });
}

/** Which application Set up (and Show it on a step) works in, said before anything runs. */
export function setupApplicationLine(alias: string): string {
  const id = alias.trim();
  if (!id) return 'Works in your default application in Pega. To pick another, name it under Connect to Pega → Application alias.';
  const known = switchedTo.get(id);
  return known ? `Works in ${known.label} (${id}).` : `Works in the application ${id}, named under Connect to Pega.`;
}
