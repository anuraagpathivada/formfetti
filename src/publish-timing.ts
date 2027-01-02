// How long publishing a component to Pega usually takes in this browser, and where a publish probably is
// (src/PublishProgress.tsx draws it). Pure apart from localStorage, so it is unit-tested.
const TIMES_KEY = 'constellation-studio.publish-times';
const DEFAULT_MS = 35_000;

/** How long one component usually takes on this Pega version (median of the last eight in this browser). */
export function typicalPublishMs(version: string): number {
  try {
    const all = JSON.parse(localStorage.getItem(TIMES_KEY) ?? '{}') as Record<string, number[]>;
    const list = (all[version] ?? []).filter(value => Number.isFinite(value) && value > 1000 && value < 600_000).sort((a, b) => a - b);
    return list.length ? list[Math.floor(list.length / 2)] : DEFAULT_MS;
  } catch { return DEFAULT_MS; }
}
export function recordPublishMs(version: string, ms: number) {
  try {
    const all = JSON.parse(localStorage.getItem(TIMES_KEY) ?? '{}') as Record<string, number[]>;
    all[version] = [...(all[version] ?? []), Math.round(ms)].slice(-8);
    localStorage.setItem(TIMES_KEY, JSON.stringify(all));
  } catch { /* storage blocked: the default estimate stays */ }
}

export const publishSteps = [
  ['pack', 'Packing your design', 'Pack'],
  ['build', 'Building with Pega’s component builder', 'Build'],
  ['upload', 'Uploading to Pega', 'Upload'],
  ['confirm', 'Waiting for Pega to accept it', 'Pega accepts'],
] as const;
export type PublishStep = typeof publishSteps[number][0];

/**
 * Where one component's publish is, from the time it has taken and the usual time: the step and the fraction (0–1).
 * Up to the usual time it moves evenly to 92%; after that it creeps towards 99% and never reaches it on its own.
 */
export function publishPhase(elapsedMs: number, typicalMs: number): { step: PublishStep; fraction: number; late: boolean } {
  const ratio = elapsedMs / Math.max(typicalMs, 1000);
  const late = ratio > 1.15;
  const fraction = ratio <= 1 ? ratio * 0.92 : 0.92 + 0.07 * (1 - Math.exp(-(ratio - 1) * 1.5));
  const step: PublishStep = ratio < 0.1 ? 'pack' : ratio < 0.78 ? 'build' : ratio < 0.92 ? 'upload' : 'confirm';
  return { step, fraction: Math.min(fraction, 0.99), late };
}

