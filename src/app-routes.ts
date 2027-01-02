// Addresses of the exported app on a Pega backend (backlog "Decisions 2026-12-07" item 7): /case/<case ID or key>
// opens that case's page and /assignment/<assignment key> that task, also after signing in (Pega's sign-in returns to
// the app's root, so the address asked for is kept in this tab until then). The app keeps its address bar in step with
// the page it shows, so any case or task page can be shared as a link. Pure; exported apps ship it as src/routes.ts
// (scripts/sync-runtime.mjs → src/runtime/studio-routes-source.ts); tested in app-routes.test.ts.
// Only what the app already does with DX API v2: a case key opens GET cases/{key}, an assignment key the step screen.

/** A page an address opens. */
export type Route = { name: 'work' } | { name: 'cases' } | { name: 'queues' } | { name: 'case'; id: string } | { name: 'assignment'; id: string; caseID: string } | { name: 'page'; id: string };
/** A menu page's address name ("/page/claims-report"): lower-case letters, digits and dashes (App shell menu items). */
export const PAGE_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/** A case key: the work pool (class group) and the case ID, e.g. "MYORG-DIYRECIPE-WORK RC-14002" (read live on 26.1.1). */
const CASE_KEY = /^[A-Z][\w-]* [A-Z][\w-]*$/i;
/** A case ID as people see it, e.g. RC-14002 (the same form as the app's top bar case search). */
const CASE_ID = /^[A-Z][A-Z0-9_]*-\d+$/i;
/** An assignment key, "ASSIGN-WORKLIST <case key>!<flow>" (Pega's typedefs example for openAssignment); its case key is
 *  read from it as the app's worklist rows do. */
const ASSIGNMENT_KEY = /^ASSIGN-[A-Z0-9_-]+ ([A-Z][\w-]* [A-Z][\w-]*)![\w.-]+$/i;

/** The work pool of a case type ID ("MyOrg-DIYRecipe-Work-RecipeCapture" → "MYORG-DIYRECIPE-WORK"), as the app's top
 *  bar search builds a case key from a typed case ID; '' without a case type. */
export function workPoolOf(caseTypeID: string): string {
  const parts = String(caseTypeID ?? '').trim().split('-');
  return parts.length > 1 ? parts.slice(0, -1).join('-').toUpperCase() : '';
}

function decoded(text: string): string {
  try { return decodeURIComponent(text).trim(); } catch { return ''; }
}

/** The page an address path asks for ("/case/RC-1", "/case/MYORG-APP-WORK%20RC-1", "/assignment/ASSIGN-WORKLIST%20…",
 *  "/cases", "/work" or "/"); null for anything else. A case ID without its work pool takes the case type's (workPool);
 *  without one only a full case key opens. */
export function routeOf(path: string, workPool: string): Route | null {
  const clean = String(path ?? '').split(/[?#]/)[0].replace(/\/+$/, '');
  if (clean === '' || clean === '/work') return { name: 'work' };
  if (clean === '/cases') return { name: 'cases' };
  if (clean === '/queues') return { name: 'queues' };
  const pageMatch = /^\/page\/([^/]+)$/.exec(clean);
  if (pageMatch) { const slug = decoded(pageMatch[1]); return PAGE_SLUG.test(slug) ? { name: 'page', id: slug } : null; }
  const match = /^\/(case|assignment)\/([^/]+)$/.exec(clean);
  if (!match) return null;
  const value = decoded(match[2]);
  if (!value || value.length > 300) return null;
  if (match[1] === 'assignment') {
    const key = ASSIGNMENT_KEY.exec(value);
    return key ? { name: 'assignment', id: value, caseID: key[1] } : null;
  }
  if (CASE_KEY.test(value)) return { name: 'case', id: value };
  if (CASE_ID.test(value) && workPool) return { name: 'case', id: `${workPool} ${value.toUpperCase()}` };
  return null;
}

/** The address of a page, for the address bar: a case of the case type's work pool by its case ID, another by its
 *  full key; a case action shows its case's address. */
export function pathOf(page: Route | { name: 'action'; caseID: string; action: string }, workPool: string): string {
  const caseAddress = (key: string) => {
    const short = workPool && key.toUpperCase().startsWith(`${workPool} `) ? key.slice(workPool.length + 1) : '';
    return `/case/${encodeURIComponent(short && CASE_ID.test(short) ? short : key)}`;
  };
  switch (page.name) {
    case 'cases': return '/cases';
    case 'queues': return '/queues';
    case 'case': return caseAddress(page.id);
    case 'action': return caseAddress(page.caseID);
    case 'assignment': return `/assignment/${encodeURIComponent(page.id)}`;
    case 'page': return `/page/${encodeURIComponent(page.id)}`;
    default: return '/';
  }
}

const KEPT = 'studio-app.route';
/** Keeps the address asked for while Pega's sign-in runs (it returns to the app's root). */
export function keepRoute(path: string): void {
  try { if (path && path !== '/') sessionStorage.setItem(KEPT, path); } catch { /* storage blocked: the root opens */ }
}
/** The address kept before signing in, once ('' when none). */
export function takeRoute(): string {
  try {
    const path = sessionStorage.getItem(KEPT) ?? '';
    sessionStorage.removeItem(KEPT);
    return path;
  } catch { return ''; }
}
