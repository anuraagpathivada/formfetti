// Several screens of one or more case types get a new version in one go (Redesign, All case types together, a plan from
// the person's own AI tool). Every case type is changed whole or not at all: a design is never left without its step, and
// the answer names what was really saved. Who may change a case type is asked by the caller (src/FlowEditor.tsx).
import type { CaseFlow } from './flow.ts';
import type { Design } from './studio-model.ts';

/** Gives the changed case type, or the same one when there is nothing to do. `keep` saves a design and gives its id. */
export type FlowBuild = (flow: CaseFlow, keep: (design: Design) => string) => CaseFlow;
export interface FlowsChanged { /** Case types that were changed and saved. */ saved: ReadonlySet<string>; /** Each in a sentence. */ problems: string[] }
export type ChangeFlows = (ids: readonly string[], build: FlowBuild) => Promise<FlowsChanged>;

export function changeAll(flows: readonly CaseFlow[], build: FlowBuild, designs: { create: (design: Design) => string; remove: (id: string) => void }, save: (changed: CaseFlow[]) => void): FlowsChanged {
  const changed: CaseFlow[] = [], made: string[] = [], problems: string[] = [];
  const words = (error: unknown) => error instanceof Error ? error.message : String(error);
  for (const [index, flow] of flows.entries()) {
    const own: string[] = [];
    try {
      const next = build(flow, design => { const id = designs.create(design); own.push(id); return id; });
      if (next === flow) { own.forEach(designs.remove); continue; }
      changed.push(next); made.push(...own);
    } catch (error) { own.forEach(designs.remove); const rest = flows.slice(index + 1).map(item => item.name); problems.push(`${flow.name} was not changed: ${words(error)}${rest.length ? ` Not tried: ${rest.join(', ')}.` : ''}`); break; } // full storage or a full account: the next ones would fail too
  }
  if (!changed.length) return { saved: new Set(), problems };
  try { save(changed); } catch (error) { made.forEach(designs.remove); return { saved: new Set(), problems: [...problems, `Nothing was changed: ${words(error)}`] }; }
  return { saved: new Set(changed.map(flow => flow.id)), problems };
}
