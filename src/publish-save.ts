// Review F7: the online publisher rebuilds a component with your own components from the design saved with the item
// (src/publish-recipe.ts), so the studio saves the design right before such a publish and refuses to send it while the
// saved copy is behind (the publisher would refuse it anyway, with a less helpful message).
import { ownCodeItem } from './component-library.ts';

const HOSTED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_HOSTED === '1';

/** Saves the design first when an online publish will be checked against the saved copy; throws when it cannot. */
export async function savedForPublish(design: { custom?: Record<string, unknown> }, designId: string, deps: { hosted?: boolean; save?: () => Promise<void>; behind?: (id: string) => boolean } = {}): Promise<void> {
  if (!(deps.hosted ?? HOSTED) || !ownCodeItem(design, designId)) return;
  const sync = deps.save && deps.behind ? null : await import('./sync.ts');
  await (deps.save ?? sync!.syncNow)();
  if ((deps.behind ?? sync!.unsynced)(designId)) throw new Error('The design is not saved yet, and Pega gets your own components only as the studio generates them from the saved design. Wait for "Saved" next to the design name, then publish again.');
}
