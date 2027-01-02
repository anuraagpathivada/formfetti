// Interactive parts in an exported React app (link, menu button, quick links, dialog, popover, toast, carousel, tree,
// lightbox, search): real controls with the studio's look, the way the published template's StudioInteractive.tsx makes
// them work inside Pega with Cosmos (E16): menus open, dialogs and popovers open and close, slides move, branches fold.
// Links, menu items, quick links, a dialog's main button and search run their target (E13–E15): "https://…" opens in a
// new tab; "case:<ID>" and "action:<ID>" are handed to the app (act), which in an app on a Pega backend opens that case
// or that case action's form (DX API v2). The dialog and the toast are drawn with the studio's own markup (markup:
// rich.ts's richMarkup, passed in). React only; shipped as text by scripts/sync-runtime.mjs (studio-active-source.ts).
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';

/** A design's part as the view hands it over ("{.Property}" already filled with the case's values). */
export interface ActiveNode { kind: string; text: string; detail: string; options: Record<string, unknown>; [key: string]: unknown }
/** Runs a "case:" / "action:" target in the app; returns what to tell the person ('' when it ran). */
export type ActRun = (target: string, label: string) => string;
/** Kinds this runtime draws (the others keep their library control or the studio's markup). */
export const ACTIVE_KINDS: readonly string[] = ['link', 'menubutton', 'quicklinks', 'dialog', 'popover', 'toast', 'carousel', 'tree', 'lightbox', 'search'];

const lines = (text: string) => String(text ?? '').split('\n').map(line => line.trim()).filter(Boolean);
const parts = (line: string) => line.split('|').map(part => part.trim());
const https = (value: string) => /^https:\/\/[^\s"'<>]+$/i.test(value.trim()) ? value.trim() : '';

/** What an action did: ran (ok) or not, with the reason. A toast set to show "after an action" shows it. */
export interface ActionResult { ok: boolean; label: string; message: string }
const resultListeners = new Set<(result: ActionResult) => void>();
/** Tells the page's toasts what an action did (buttons, links, menus, "When clicked"; the view's clickOn calls it too). */
export function announce(result: ActionResult): void {
  resultListeners.forEach(listener => listener(result));
}
/** The last action result while `on` (a toast shown after actions), null before the first one. */
function useActionResult(on: boolean): [ActionResult | null, () => void] {
  const [result, setResult] = useState<ActionResult | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    const listener = (next: ActionResult) => setResult(next);
    resultListeners.add(listener);
    return () => { resultListeners.delete(listener); };
  }, [on]);
  return [result, () => setResult(null)];
}

/** What a click does, as the published template's runTarget: a link opens; a case or case action goes to the app. */
export function runActive(target: string, label: string, act?: ActRun): string {
  const value = String(target ?? '').trim();
  if (https(value)) { window.open(value, '_blank', 'noopener,noreferrer'); announce({ ok: true, label, message: '' }); return ''; }
  if (/^(case|action):\s*\S/i.test(value)) {
    const note = act ? act(value, label) : 'Cases and case actions open in an app on a Pega backend.';
    announce({ ok: !note, label, message: note });
    return note;
  }
  // "Open this record" (a part inside a record layout) uses Pega's own record page (showData): Pega only.
  if (/^record:$/i.test(value)) { const note = 'Records open on their own page in Pega.'; announce({ ok: false, label, message: note }); return note; }
  return `"${label}" has no action yet.`;
}

function Note({ text }: { text: string }) {
  return text ? <p className="m-0 mt-1 text-xs text-muted-foreground" role="status">{text}</p> : null;
}

/** Closes on Escape and on a click outside (menus and popovers). */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    const click = (event: globalThis.MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) close(); };
    document.addEventListener('keydown', key);
    document.addEventListener('mousedown', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', click); };
  }, [open, close]);
  return ref;
}

function LinkPart({ node, act }: { node: ActiveNode; act?: ActRun }) {
  const [note, setNote] = useState('');
  const target = node.detail.trim();
  const look = 'inline-flex items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4';
  if (https(target)) return <a className={look} href={https(target)} rel="noopener noreferrer" target={node.options.external ? '_blank' : undefined}>{node.text}</a>;
  return <div><button type="button" className={`${look} cursor-pointer border-0 bg-transparent p-0`} onClick={() => setNote(runActive(target, node.text, act))}>{node.text}</button><Note text={note} /></div>;
}

function MenuPart({ node, act }: { node: ActiveNode; act?: ActRun }) {
  const items = lines(node.detail).map(line => { const [label = '', target = ''] = parts(line); return { label, target }; });
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const ref = useDismiss(open, () => setOpen(false));
  const variant = ({ primary: 'bg-primary text-primary-foreground', secondary: 'border bg-background', ghost: '' } as Record<string, string>)[String(node.options.variant)] ?? 'border bg-background';
  return <div ref={ref} className="relative inline-grid gap-1">
    <button type="button" className={`inline-flex h-9 w-fit cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium ${variant}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>{node.text} <span aria-hidden="true">▾</span></button>
    {open && <ul className="absolute left-0 top-full z-10 m-0 mt-1 grid w-48 list-none gap-0.5 rounded-md border bg-card p-1 shadow-md" role="menu">
      {items.map((item, index) => <li key={index} role="none"><button type="button" role="menuitem" className="w-full cursor-pointer rounded border-0 bg-transparent px-2.5 py-1.5 text-left text-sm hover:bg-muted"
        onClick={() => { setOpen(false); setNote(runActive(item.target, item.label, act)); }}>{item.label}</button></li>)}
    </ul>}
    <Note text={note} />
  </div>;
}

function QuickLinksPart({ node, act }: { node: ActiveNode; act?: ActRun }) {
  const links = lines(node.detail).map(line => { const [label = '', description = '', target = ''] = parts(line); return { label, description, target }; });
  const [note, setNote] = useState('');
  return <nav className="grid gap-3" aria-label={node.text || 'Quick links'}>
    {node.text && <p className="m-0 text-sm font-semibold">{node.text}</p>}
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, 180px), 1fr))` }}>
      {links.map((link, index) => <button key={index} type="button" className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-4 text-left shadow-sm hover:bg-muted/50"
        onClick={() => setNote(runActive(link.target, link.label, act))}>
        <span className="grid gap-0.5"><span className="text-sm font-semibold">{link.label}</span><span className="text-xs text-muted-foreground">{link.description}</span></span>
      </button>)}
    </div>
    <Note text={note} />
  </nav>;
}

/** The designed dialog in a native <dialog> (Escape closes it, focus goes back): its second button closes it, the
 * main one runs the target on the dialog's third line. */
function DialogPart({ node, markup, act }: { node: ActiveNode; markup: (node: ActiveNode) => string; act?: ActRun }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  const [, actions = 'Confirm|Cancel', target = ''] = lines(node.detail);
  const [primary = 'Confirm'] = parts(actions);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const click = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.querySelector('[role="dialog"]');
    const buttons = Array.from(box?.querySelector('.justify-end')?.children ?? []);
    const hit = (element: Element | undefined) => !!element && element.contains(event.target as Node);
    if (hit(buttons[1])) { setOpen(false); setNote(target ? runActive(target, primary, act) : ''); }
    else if (hit(buttons[0]) || hit(box?.firstElementChild?.querySelector(':scope > span[aria-hidden="true"]') ?? undefined)) setOpen(false);
  };
  return <div>
    <button type="button" className="inline-flex h-9 cursor-pointer items-center rounded-md border bg-background px-3 text-sm font-medium" onClick={() => setOpen(true)}>{node.text}</button>
    <dialog ref={ref} aria-label={node.text} className="m-auto border-0 bg-transparent p-0" onClose={() => setOpen(false)}>
      <div className="cursor-default [&_.justify-end>span]:cursor-pointer" onClick={click} dangerouslySetInnerHTML={{ __html: markup(node) }} />
    </dialog>
    <Note text={note} />
  </div>;
}

function PopoverPart({ node, markup }: { node: ActiveNode; markup: (node: ActiveNode) => string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return <div ref={ref} className="relative inline-block">
    <button type="button" className="inline-flex h-9 cursor-pointer items-center rounded-md border bg-background px-3 text-sm font-medium" aria-expanded={open} onClick={() => setOpen(value => !value)}>{node.text}</button>
    {open && <div className="absolute left-0 top-full z-10 mt-1" dangerouslySetInnerHTML={{ __html: markup(node) }} />}
  </div>;
}

/** The designed toast; its × dismisses it. Shown (options.show): always, after an action ("action": the design's toast
 *  when it ran, the reason in the error tone when it could not), or only when one could not run ("failure"). */
function ToastPart({ node, markup }: { node: ActiveNode; markup: (node: ActiveNode) => string }) {
  const show = String(node.options.show ?? 'always');
  const [shown, setShown] = useState(true);
  const [result, clear] = useActionResult(show !== 'always');
  const failed = !!result && !result.ok;
  if (show !== 'always' && (!result || (show === 'failure' && !failed))) return null;
  if (show === 'always' && !shown) return null;
  // A failed action: the design's toast with Pega's (or the app's) reason, in the error tone.
  const drawn = failed ? { ...node, detail: result!.message || node.detail, options: { ...node.options, tone: 'error', action: false } } : node;
  return <div key={result ? `${result.label}:${result.ok}` : 'toast'} className="[&_[role=status]>span:last-child]:cursor-pointer" onClick={event => {
    const close = event.currentTarget.querySelector('[role="status"]')?.lastElementChild;
    if (close && close.contains(event.target as Node)) { setShown(false); clear(); }
  }} dangerouslySetInnerHTML={{ __html: markup(drawn) }} />;
}

function CarouselPart({ node }: { node: ActiveNode }) {
  const slides = lines(node.detail).map(line => { const [title = '', ...rest] = line.split('|'); return { title: title.trim(), caption: rest.join('|').trim() }; });
  const [index, setIndex] = useState(0);
  const count = slides.length;
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (node.options.autoplay !== true || count < 2 || still) return undefined;
    const timer = setInterval(() => setIndex(at => (at + 1) % count), 5000);
    return () => clearInterval(timer);
  }, [node.options.autoplay, count]);
  const slide = slides[index % Math.max(count, 1)] ?? { title: 'Add slides', caption: 'One slide per line: Title | Caption' };
  const arrow = 'absolute top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border bg-background shadow-sm';
  return <div className="grid gap-2" role="region" aria-roledescription="carousel" aria-label={node.text || 'Slides'}>
    {node.text && <p className="m-0 text-sm font-medium">{node.text}</p>}
    <div className="relative overflow-hidden rounded-xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent">
      <div className="flex min-h-40 flex-col items-center justify-center gap-1 px-14 py-10 text-center" aria-live="polite"><p className="m-0 text-xl font-semibold">{slide.title}</p><p className="m-0 text-sm text-muted-foreground">{slide.caption}</p></div>
      {node.options.arrows !== false && count > 1 && <><button type="button" aria-label="Previous slide" className={`${arrow} left-3`} onClick={() => setIndex(at => (at + count - 1) % count)}>‹</button><button type="button" aria-label="Next slide" className={`${arrow} right-3`} onClick={() => setIndex(at => (at + 1) % count)}>›</button></>}
      {node.options.dots !== false && count > 1 && <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">{slides.map((_, at) => <button key={at} type="button" aria-label={`Slide ${at + 1} of ${count}`} aria-current={at === index} className={`h-1.5 cursor-pointer rounded-full border-0 p-0 ${at === index ? 'w-4 bg-primary' : 'w-1.5 bg-foreground/25'}`} onClick={() => setIndex(at)} />)}</div>}
    </div>
  </div>;
}

interface Branch { text: string; children: Branch[] }
function branchesOf(detail: string): Branch[] {
  const root: Branch = { text: '', children: [] };
  const stack: { depth: number; node: Branch }[] = [{ depth: -1, node: root }];
  for (const line of lines(detail)) {
    const depth = /^>+/.exec(line)?.[0].length ?? 0;
    const node: Branch = { text: line.replace(/^>+\s*/, ''), children: [] };
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ depth, node });
  }
  return root.children;
}
function Branches({ nodes, open }: { nodes: Branch[]; open: boolean }) {
  return <ul className="m-0 list-none pl-4">
    {nodes.map((node, index) => <li key={index} className="text-sm">
      {node.children.length ? <details open={open}><summary className="cursor-pointer rounded px-2 py-1 hover:bg-muted">{node.text}</summary><Branches nodes={node.children} open={open} /></details> : <span className="block rounded px-2 py-1">{node.text}</span>}
    </li>)}
  </ul>;
}
function TreePart({ node }: { node: ActiveNode }) {
  return <nav className="grid gap-1" aria-label={node.text || 'Tree'}>
    {node.text && <p className="m-0 text-sm font-medium">{node.text}</p>}
    <div className="-ml-4"><Branches nodes={branchesOf(node.detail)} open={node.options.expanded === true} /></div>
  </nav>;
}

function LightboxPart({ node }: { node: ActiveNode }) {
  const shots = lines(node.detail).map(line => { const all = parts(line); return { caption: all[0] ?? '', url: https(all[all.length - 1] ?? '') }; });
  const [index, setIndex] = useState(0);
  const shot = shots[index];
  const count = shots.length;
  return <figure className="m-0 grid gap-2 rounded-xl bg-black/90 p-3 text-white">
    <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-white/10">{shot?.url ? <img src={shot.url} alt={shot.caption} className="h-full w-full object-contain" /> : <span className="text-sm opacity-60">{shot?.caption || 'No picture yet'}</span>}</div>
    <figcaption className="flex items-center justify-between gap-2 text-xs"><span>{node.text}</span><span className="flex items-center gap-2">
      {count > 1 && <button type="button" aria-label="Previous picture" className="cursor-pointer border-0 bg-transparent text-white" onClick={() => setIndex(at => (at + count - 1) % count)}>‹</button>}
      <span className="opacity-70">{Math.min(index + 1, Math.max(count, 1))} / {Math.max(count, 1)}</span>
      {count > 1 && <button type="button" aria-label="Next picture" className="cursor-pointer border-0 bg-transparent text-white" onClick={() => setIndex(at => (at + 1) % count)}>›</button>}
    </span></figcaption>
    <div className="flex gap-2 overflow-x-auto">{shots.map((item, at) => <button key={at} type="button" aria-label={item.caption || `Picture ${at + 1}`} aria-current={at === index} onClick={() => setIndex(at)}
      className={`flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border-0 bg-white/10 p-0 ${at === index ? 'ring-2 ring-white' : 'opacity-70'}`}>{item.url ? <img src={item.url} alt="" className="size-12 object-cover" /> : <span className="text-[10px]">{at + 1}</span>}</button>)}</div>
  </figure>;
}

/** The search box's hint: the design's own, except the App shell's former default "Case ID, for example C-1001" (its
 *  sample prefix is not this app's; shells made before 2026-12-23 still carry it). */
export function searchHint(detail: string | undefined): string {
  return !detail || /^Case ID, for example C-1001$/.test(detail.trim()) ? 'Case ID' : detail;
}

/** Search opens a case by its ID, as the published template's search does. */
function SearchPart({ node, act }: { node: ActiveNode; act?: ActRun }) {
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const submit = () => {
    const id = value.trim();
    // No example ID: a prefix this app does not use would mislead ("RC-44" in a claims app, live 2026-12-23).
    if (!/^[A-Za-z]+-\d+$/.test(id)) { setNote('Enter a case ID: letters, a dash and a number, as in My work.'); return; }
    setNote(runActive(`case:${id}`, id, act));
  };
  // Not a <form>: a step's screen may sit inside the app's own form.
  return <div role="search" aria-label={node.text || 'Search'}>
    <div className="flex h-9 w-full items-center gap-2 rounded-md border bg-background px-3 text-sm shadow-sm">
      <input className="w-full border-0 bg-transparent text-foreground outline-none" aria-label={node.text || 'Case ID'} placeholder={searchHint(node.detail)} value={value}
        onChange={event => setValue(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } }} />
      <button type="button" className="cursor-pointer rounded border bg-muted px-2 text-xs font-medium" onClick={submit}>Open</button>
    </div>
    <Note text={note} />
  </div>;
}

/** One interactive part. markup: the studio's markup for the parts drawn as designed (dialog, popover, toast). */
export function ActivePart({ node, markup, act }: { node: ActiveNode; markup: (node: ActiveNode) => string; act?: ActRun }) {
  switch (node.kind) {
    case 'link': return <LinkPart node={node} act={act} />;
    case 'menubutton': return <MenuPart node={node} act={act} />;
    case 'quicklinks': return <QuickLinksPart node={node} act={act} />;
    case 'dialog': return <DialogPart node={node} markup={markup} act={act} />;
    case 'popover': return <PopoverPart node={node} markup={markup} />;
    case 'toast': return <ToastPart node={node} markup={markup} />;
    case 'carousel': return <CarouselPart node={node} />;
    case 'tree': return <TreePart node={node} />;
    case 'lightbox': return <LightboxPart node={node} />;
    case 'search': return <SearchPart node={node} act={act} />;
    default: return <div dangerouslySetInnerHTML={{ __html: markup(node) }} />;
  }
}
