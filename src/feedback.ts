// Report a problem / suggest an idea (supabase/migrations/20261117200000_feedback.sql). What a report carries besides the
// person's own words: the studio version, the browser, where they were in the studio and the last errors the studio
// showed. Never the Pega server address, tokens, keys or Pega data; the open design only when they tick it.
import { logActivity } from './activity-log.ts';

/** The last error messages the studio showed (toasts and uncaught errors), newest last, for a bug report. */
const recent: { at: string; text: string }[] = [];
export function rememberError(text: string) {
  const clean = cleanError(text);
  logActivity({ area: 'studio', status: 'error', title: String(text).split('\n')[0], detail: String(text).includes('\n') ? String(text) : undefined });
  recent.push({ at: new Date().toISOString(), text: clean });
  while (recent.length > 8) recent.shift();
}
export const recentErrors = () => [...recent];
let watching = false;
/** Also keeps uncaught errors (once per page); `report` (online: src/error-reporting.ts) also sends each one, cleaned. */
export function watchErrors(report?: (text: string) => void) {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  const uncaught = (text: string) => { rememberError(text); report?.(cleanError(text)); };
  window.addEventListener('error', event => uncaught(event.message || 'Script error'));
  window.addEventListener('unhandledrejection', event => uncaught(event.reason instanceof Error ? event.reason.message : String(event.reason)));
}
/** An error message without addresses or anything that looks like a token, key or secret. */
export const cleanError = (text: string) => String(text)
  .replace(/https?:\/\/[^\s"'<>]+/g, '<address>')
  .replace(/\b(Bearer|token|key|secret)\b[:= ]+\S+/gi, '$1 <hidden>')
  .replace(/(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\S*|sk-ant-[A-Za-z0-9_-]+|[A-Za-z0-9+/_-]{40,})/g, '<hidden>')
  .slice(0, 300);

export interface ReportContext {
  version: string;
  browser: string;
  screen: string;
  place: Record<string, string | number | boolean>;
  errors: { at: string; text: string }[];
}
/** Describes the browser without its full fingerprint: name, major version and platform. */
export function browserName(agent: string): string {
  const match = /(Edg)\/(\d+)/.exec(agent) ?? /(Firefox|Chrome|Version)\/(\d+)/.exec(agent);
  const name = !match ? 'Unknown browser' : match[1] === 'Edg' ? 'Edge' : match[1] === 'Version' ? 'Safari' : match[1];
  const platform = /Windows/.test(agent) ? 'Windows' : /Mac OS X/.test(agent) ? 'macOS' : /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Linux/.test(agent) ? 'Linux' : '';
  return `${name}${match ? ` ${match[2]}` : ''}${platform ? ` on ${platform}` : ''}`;
}
export function reportContext(place: ReportContext['place'], version: string): ReportContext {
  return {
    version,
    browser: typeof navigator === 'undefined' ? '' : browserName(navigator.userAgent),
    screen: typeof window === 'undefined' ? '' : `${window.innerWidth}×${window.innerHeight}`,
    place: Object.fromEntries(Object.entries(place).map(([key, value]) => [key.slice(0, 40), typeof value === 'string' ? value.slice(0, 120) : value])),
    errors: recentErrors(),
  };
}

export const FEEDBACK_KINDS = ['bug', 'suggestion'] as const;
export type FeedbackKind = typeof FEEDBACK_KINDS[number];
export interface FeedbackDraft { kind: FeedbackKind; title: string; body: string; attachDesign: boolean }
/** What is wrong with a draft before sending ('' when it can go). Mirrors the database's checks. */
export function feedbackProblem(draft: FeedbackDraft): string {
  if (draft.title.trim().length < 3) return 'Give it a short title (at least 3 characters).';
  if (draft.title.length > 140) return 'Keep the title under 140 characters.';
  if (draft.body.length > 4000) return 'Keep the description under 4000 characters.';
  return '';
}
/** Without an account there is no inbox to send to: the project's public issue form, filled in. The person reads it on
 *  GitHub and submits it there. The errors shown here are already cleaned; where they were in the studio is left out. */
export function issueUrl(draft: FeedbackDraft, context: ReportContext): string {
  const bug = draft.kind === 'bug';
  const facts = [`Studio ${context.version} · ${context.browser}`, ...context.errors.slice(-3).map(item => `Error shown: ${item.text}`)].join('\n');
  const link = (body: string) => `https://github.com/anuraagpathivada/formfetti/issues/new?${new URLSearchParams({
    template: bug ? 'problem.yml' : 'idea.yml', title: draft.title.trim(), [bug ? 'what' : 'need']: bug ? `${body}\n\n${facts}`.trim() : body,
    ...(bug && context.place.pegaConnected && context.place.pegaVersion ? { version: String(context.place.pegaVersion) } : {}),
  })}`;
  // GitHub refuses very long addresses: cut the text, never the facts.
  let body = draft.body.trim();
  while (link(body).length > 7000) body = `${[...body].slice(0, Math.floor([...body].length * 0.85)).join('').replace(/…$/, '')}…`;
  return link(body);
}
export const statusLabel: Record<string, string> = { new: 'Received', investigating: 'Looking into it', planned: 'Planned', fixed: 'Fixed', wontfix: 'Not planned', duplicate: 'Already reported' };
