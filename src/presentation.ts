// Presentation mode: for demos, screen shares and recordings. The studio keeps working the same, but what it SHOWS hides
// the Pega server's address, client IDs and the names and email addresses Pega puts in its raw data (pxUpdateOpName…).
// Saved per browser (it is about this screen, not the design); the runner gets it with Run in Pega.
const KEY = 'constellation-studio.presentation';
const listeners = new Set<() => void>();

export function presentationOn(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function setPresentation(on: boolean) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* storage blocked: this tab only */ }
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-presenting', on);
  listeners.forEach(listener => listener());
}
export function subscribePresentation(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** Applies the saved choice to the page (call once at start). */
export function applyPresentation() { if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-presenting', presentationOn()); }

/** The server as shown on screen: the real one, or a neutral stand-in while presenting. */
export const shownServer = (server: string, on = presentationOn()) => (on && server ? 'your Pega server' : server);

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Pega's own "who" fields: operator names and IDs on create/update/save, owners, assignees. */
const PERSON_KEY = /^(p[xyz](Create|Update|Save)(OpName|Operator|OperatorName|OperatorID)|p[xyz](Owner|AssignedOperator|AssignedTo|CreateOpName|UpdateOpName)|p[xyz]Operator(ID|Name)?|pyUserIdentifier|pyUserName)$/i;
const HIDDEN = '•••';

/** A copy of Pega data with people's names, operator IDs and email addresses hidden (for showing on screen only). */
export function hidePersonal<T>(value: T): T {
  const walk = (item: unknown, key = ''): unknown => {
    if (typeof item === 'string') return PERSON_KEY.test(key) && item ? HIDDEN : item.replace(EMAIL, HIDDEN);
    if (Array.isArray(item)) return item.map(entry => walk(entry));
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([name, entry]) => [name, walk(entry, name)]));
    return item;
  };
  return walk(value) as T;
}
/** The same for text already formatted (headers, raw bodies). */
export const hidePersonalText = (text: string) => text.replace(EMAIL, HIDDEN);
