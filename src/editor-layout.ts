/** The editor's layout switch (Display menu, search): the new layout beside the classic one. */
export type EditorLayout = 'classic' | 'new';
export const EDITOR_LAYOUT_KEY = 'constellation-studio.editor-layout';
/** The new layout unless the person chose Classic; the choice is stored only when someone makes it. */
export const parseEditorLayout = (saved: string | null): EditorLayout => saved === 'classic' ? 'classic' : 'new';

export type RightTab = 'settings' | 'history' | 'ai';
export type DockTab = 'checks' | 'activity' | 'api';
export const DOCK_TABS: readonly (readonly [DockTab, string])[] = [['checks', 'Checks'], ['activity', 'Activity'], ['api', 'API']];

type Snapshot = { id: string; design: unknown };
/** The answer may still go into the open design: always for a section, for a change only when nothing was edited since. */
export const answerFits = (mode: 'new' | 'add' | 'edit', started: Snapshot, now: Snapshot): boolean =>
  mode === 'new' || (started.id === now.id && (mode === 'add' || started.design === now.design));
/** Why an AI answer waits for the person instead of being applied by itself; '' applies it. `away`: a window, Preview or
 *  the case type page is open, so the canvas must not change underneath it. */
export function holdAnswer(mode: 'new' | 'add' | 'edit', started: Snapshot, now: Snapshot & { away: boolean }): string {
  if (!answerFits(mode, started, now)) {
    return started.id !== now.id ? 'Another design was opened while the AI worked, so the answer was not used there.'
      : 'You changed the design while the AI worked, so your version was kept.';
  }
  if (now.away) return 'The answer is ready.';
  if (mode === 'new' && (started.id !== now.id || started.design !== now.design)) return 'The new design is ready. The one you are working on stays open.';
  return '';
}
