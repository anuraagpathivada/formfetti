// Pega's to-do list (the "next work" rows after an assignment, Pega's Confirmation view) with two fixes over the SDK's
// ToDo: the whole row opens the item (the SDK only wires its chevron button), and that button gets an accessible name
// ("Open <assignment>"; the SDK's icon button has none).
import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import ToDo from '@pega/react-sdk-components/lib/components/widget/ToDo';

const ROW = '.psdk-todo-avatar-header';

/** Names each row's open button after the assignment and marks the row clickable. */
export function labelRows(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(ROW).forEach(row => {
    const button = row.querySelector<HTMLButtonElement>('button');
    if (!button) return;
    const name = row.querySelector('h1, h2, h3, h4, h5, h6')?.textContent?.trim() || 'this assignment';
    const label = `Open ${name}`;
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    row.style.cursor = 'pointer';
  });
}

/** A click anywhere on a row (not on its own button) opens the item like the button does. */
export function openRow(event: MouseEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  if (target.closest('button, a, input, select, textarea')) return;
  const row = target.closest<HTMLElement>(ROW);
  if (!row || !event.currentTarget.contains(row)) return;
  row.querySelector<HTMLButtonElement>('button')?.click();
}

export default function StudioTodo(props: Record<string, unknown>) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    labelRows(element);
    const observer = new MutationObserver(() => labelRows(element));
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the row's own button is the keyboard path
  return <div ref={root} className='sr-todo' onClick={openRow}><ToDo {...(props as any)} /></div>;
}
