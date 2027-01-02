// The first-visit tour: what it says and where its card goes. Shown once per browser, again from Help → Take the tour.
export interface TourStep { id: string; target?: string; title: string; text: string }
export const TOUR_STEPS: readonly TourStep[] = [
  { id: 'welcome', title: 'Welcome to Formfetti', text: 'Design Pega Constellation screens, then publish them to Pega or export an app. It is a new, free side project: expect rough edges, and tell us what breaks or what you miss.' },
  { id: 'places', target: '.top-places', title: 'Two ways to work', text: 'Design is for one screen. Case type records the screens of a real Pega case, so you can redesign all of them.' },
  { id: 'add', target: '.library-panel', title: 'Add parts', text: 'Drag a field, layout or ready-made block onto the page, or click it.' },
  { id: 'settings', target: '.inspector-panel', title: 'Change the selected part', text: 'Click anything on the page. Its text, Pega data, rules and look are here.' },
  { id: 'connect', target: '.top-connect', title: 'Connect to Pega when you are ready', text: 'You can design without it. Use a development server, never production.' },
  { id: 'publish', target: '.top-publish', title: 'Publish', text: 'Send the design to Pega, export it as code or share a link. You see each step before anything is sent to Pega.' },
  { id: 'help', target: '[data-menu-button="help"]', title: 'Stuck, or something broken?', text: 'The documentation, Report a problem and this tour are here. Feedback is welcome.' },
];

const SEEN_KEY = 'constellation-studio.tour-seen';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** First visit in this browser. Not over a shared or invite link, and not for a scripted browser (tests, docs pictures). */
export function tourDue(store: Store, search: string, scripted: boolean): boolean {
  try { return !scripted && !new URLSearchParams(search).size && !store.getItem(SEEN_KEY); } catch { return false; }
}
export function tourSeen(store: Store) { try { store.setItem(SEEN_KEY, '1'); } catch { /* storage blocked: it shows again next time */ } }

export interface Box { left: number; top: number; width: number; height: number }
/** Beside a tall target (a side panel), below a small one, always inside the window; in the middle without a target. */
export function cardPlace(target: Box | null, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const gap = 12;
  const inside = (value: number, size: number, room: number) => Math.max(gap, Math.min(value, room - size - gap));
  if (!target) return { left: inside((view.width - card.width) / 2, card.width, view.width), top: inside((view.height - card.height) / 2, card.height, view.height) };
  if (target.height > view.height / 2) {
    const right = target.left + target.width + gap;
    return { left: inside(right + card.width + gap <= view.width ? right : target.left - card.width - gap, card.width, view.width), top: inside(target.top + 48, card.height, view.height) };
  }
  return { left: inside(target.left + target.width / 2 - card.width / 2, card.width, view.width), top: inside(target.top + target.height + gap, card.height, view.height) };
}
