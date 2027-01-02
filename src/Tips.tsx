// The studio's tooltip: one layer for every button, link, tab and drop-down that has a `title`. It shows sooner than the
// browser's own, on hover and on keyboard focus, also over a button that is switched off (so it can say why). The title
// is emptied only while the tip shows, so the browser does not draw a second one. The canvas keeps its own titles.
import { useEffect, useRef } from 'react';

const TARGET = 'button[title], a[title], summary[title], select[title], label[title], [role="tab"][title], [role="radio"][title], [data-tip-held]';
const WAIT = 350;

/** After a question is answered with Keep, the keyboard goes back to the button that asked. */
export const refocus = (selector: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());

export function Tips() {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = card.current;
    if (!tip) return;
    let held: HTMLElement | null = null, text = '', timer = 0, over: Element | null = null;
    const watch = new MutationObserver(() => { if (held && held.getAttribute('title') !== '') hide(); });
    const hide = () => {
      window.clearTimeout(timer); over = null;
      if (held) {
        // React may have written a new title or taken it away meanwhile: that wins.
        watch.disconnect();
        if (held.getAttribute('title') === '') held.setAttribute('title', text);
        held.removeAttribute('data-tip-held');
        held = null;
      }
      if (tip.matches(':popover-open')) tip.hidePopover();
    };
    const show = (target: HTMLElement) => {
      const title = target.getAttribute('title')?.trim() ?? '';
      if (!title || !target.isConnected) return;
      held = target; text = title;
      target.setAttribute('data-tip-held', ''); target.setAttribute('title', '');
      watch.observe(target, { attributes: true, attributeFilter: ['title'] });
      tip.textContent = title;
      tip.showPopover(); // the browser's top layer: above every window, never clipped by a panel
      const box = target.getBoundingClientRect(), size = tip.getBoundingClientRect();
      const below = box.bottom + 6 + size.height <= window.innerHeight - 4;
      tip.style.left = `${Math.max(6, Math.min(box.left + box.width / 2 - size.width / 2, window.innerWidth - size.width - 6))}px`;
      tip.style.top = `${below ? box.bottom + 6 : Math.max(4, box.top - size.height - 6)}px`;
    };
    const targetOf = (element: Element | null) => {
      const found = element?.closest<HTMLElement>(TARGET) ?? null;
      return found && !found.closest('.canvas-document') ? found : null;
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons) return;
      // By place, not by event.target: a button that is switched off gets no pointer events of its own.
      const target = targetOf(document.elementFromPoint(event.clientX, event.clientY));
      if (target === over) return;
      hide(); over = target;
      if (target) timer = window.setTimeout(() => show(target), WAIT);
    };
    const focus = (event: FocusEvent) => {
      const target = targetOf(event.target as Element);
      if (!target || target === held || !target.matches(':focus-visible')) return;
      hide(); over = target;
      timer = window.setTimeout(() => show(target), WAIT);
    };
    const events: [string, EventListener][] = [['pointermove', move as EventListener], ['focusin', focus as EventListener], ['focusout', hide], ['pointerdown', hide], ['keydown', hide], ['scroll', hide]];
    events.forEach(([name, run]) => document.addEventListener(name, run, true));
    window.addEventListener('blur', hide);
    document.documentElement.addEventListener('pointerleave', hide);
    return () => { hide(); events.forEach(([name, run]) => document.removeEventListener(name, run, true)); window.removeEventListener('blur', hide); document.documentElement.removeEventListener('pointerleave', hide); };
  }, []);
  return <div ref={card} className="studio-tip" popover="manual" aria-hidden="true" />;
}
