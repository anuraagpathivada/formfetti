// Calls the studio's AI endpoints (dev server /ai/*, online the AI function) for your own components.
import { HOSTED } from './HostedGate';
import { aiKeyHeaders } from './ai-key-browser';
import { currentSession } from './cloud';
import { packageFromOutput, planFromOutput, reviewFromOutput } from './ai-component';
import type { ComponentPlan, ComponentReview } from './ai-component';
import type { CustomPackage } from './custom-components';
import { groundingFor } from './ai-grounding-client';
import { tracked } from './activity-log.ts';
import { sectionPlanFrom } from './ai-moves.ts';
import { isAiModel } from './ai-design.ts';
import type { AiModel } from './ai-design.ts';
import type { Design } from './studio.ts';

function settings() {
  try { const raw = JSON.parse(localStorage.getItem('constellation-studio.ai') ?? '{}'); return { model: raw.model, effort: raw.effort }; } catch { return {}; }
}
const aiOutcome = (result: unknown) => { const data = result as { model?: string; usage?: { input?: number; output?: number } } | null; return { detail: data?.usage ? `${data.model ?? 'model'}: ${(data.usage.input ?? 0).toLocaleString()} in / ${(data.usage.output ?? 0).toLocaleString()} out tokens` : undefined }; };
async function call<T>(path: string, body: unknown): Promise<T> {
  return tracked('ai', `AI ${path.replace(/^\//, '')}`, () => callRaw<T>(path, body), aiOutcome);
}
async function callRaw<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    const session = HOSTED ? currentSession()?.access_token : undefined;
    response = await fetch(`/ai${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'x-studio-ai': '1', ...(session ? { 'x-studio-session': session, ...aiKeyHeaders(currentSession()?.user.id) } : {}) } });
  } catch { throw new Error(HOSTED ? 'The studio server could not be reached. Check your connection and try again.' : 'The studio server is not reachable. Is npm start running?'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || `AI request failed (${response.status}).`), { status: response.status });
  return data as T;
}

/** Builds (or changes) a component from a description; the result is a draft the studio then checks. */
export async function generateComponent(prompt: string, current: CustomPackage | undefined, kind: 'template' | 'react' = 'template'): Promise<CustomPackage> {
  const { output } = await call<{ output: unknown }>('/component', { prompt, kind, current: current ? JSON.stringify({ name: current.name, description: current.description, markup: current.kind === 'react' ? current.code : current.markup, settings: current.settings, sample: current.sample }) : undefined, ...settings() });
  const pkg = packageFromOutput(output, current, kind);
  return { ...pkg, review: pkg.why ? `What the AI built: ${pkg.why}` : current?.review };
}

/** Pega's AI kit: the contract to approve before building (or a changed one). */
export async function planComponent(prompt: string, options: { kind?: 'template' | 'react'; library?: string[]; current?: ComponentPlan } = {}): Promise<ComponentPlan> {
  // D2: Pega's field type selection and data field decision tree, and the app's names, when Pega's tool is there.
  const pega = await groundingFor('plan');
  const { plan } = await call<{ plan: unknown }>('/component-plan', { prompt, kind: options.kind, library: options.library, current: options.current ? JSON.stringify(options.current) : undefined, grounding: pega.text || undefined, ...settings() });
  return { ...planFromOutput(plan), grounding: pega.note };
}

/** The independent review (Pega's review-component checklist): the brief, source, states and check table, never the
 *  AI's own summary of what it built. */
export async function reviewComponent(pkg: CustomPackage, checks: string[]): Promise<ComponentReview> {
  const brief = pkg.plan?.brief || `- **Name:** ${pkg.name}\n- **Description:** ${pkg.description || '(none)'}`;
  const { review } = await call<{ review: unknown }>('/review', { brief, fromPlan: !!pkg.plan, kind: pkg.kind, source: pkg.kind === 'react' ? pkg.code ?? '' : pkg.markup, settings: pkg.settings, states: pkg.plan?.states ?? [], checks, ...settings() });
  return reviewFromOutput(review);
}

/** The model the AI settings name (the server's default when none is chosen): for the cost shown before a call. */
export const chosenModel = (): AiModel => { const model = settings().model; return isAiModel(model) ? model : 'claude-opus-5-5'; };

/** AI redesign (the redesign plan row 2): a section plan for one recorded screen from the server's /moves
 *  (retries and checks: sectionPlanFrom, src/ai-moves.ts). */
export async function aiSectionPlan(recorded: Design) {
  const { model, effort } = settings();
  return sectionPlanFrom(recorded, payload => call('/moves', { payload, model, effort }));
}

/** The docs helper: a question answered from the docs sections the page found for it (ai-server /ask). */
export async function askDocs(question: string, sections: { title: string; url: string; text: string }[], context: string): Promise<{ answer: string; model: string; usage: { input: number; output: number } }> {
  return call('/ask', { question, sections, context });
}
