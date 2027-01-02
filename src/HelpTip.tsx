// The studio's help pop-up (ⓘ): opens on hover or keyboard focus, stays open when clicked, closes on a click outside
// or Escape, and opens above and/or to the left when it would not fit below or to the right, so it never needs scrolling
// and never pushes its panel sideways. Use it for every helper that shows more than one line (DX API explorer first).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

export function HelpTip({ id, label, children, width = 340, height = 380 }: { id: string; label: string; children: ReactNode; width?: number; height?: number }) {
  const [pinned, setPinned] = useState(false);
  // The card is placed against the window (position: fixed), so a scrolling panel or a narrow side panel never clips it.
  const [spot, setSpot] = useState<{ top?: number; bottom?: number; left: number }>({ left: 8 });
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!pinned) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setPinned(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setPinned(false); };
    // Follow the button when a panel scrolls or the window changes size.
    const follow = () => place();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', follow);
    document.addEventListener('scroll', follow, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('resize', follow); document.removeEventListener('scroll', follow, true); };
  }, [pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = () => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    const shown = Math.min(width, window.innerWidth * 0.8);
    const above = window.innerHeight - box.bottom < height && box.top > window.innerHeight - box.bottom;
    // Start at the button's left edge; slide left as far as needed to stay on screen.
    const left = Math.max(8, Math.min(box.left - 8, window.innerWidth - shown - 8));
    setSpot(above ? { bottom: window.innerHeight - box.top + 6, left } : { top: box.bottom + 6, left });
  };
  const cardId = `help-${id}`.replace(/[^\w-]/g, '-');
  return <span ref={root} className={`help-tip${pinned ? ' pinned' : ''}`} onMouseEnter={place} onFocus={place}>
    <button type="button" className="help-tip-button" aria-label={label} aria-describedby={cardId} aria-expanded={pinned}
      onClick={event => { event.preventDefault(); place(); setPinned(value => !value); }}><Info size={13} aria-hidden="true" /></button>
    <span className="help-tip-card" role="tooltip" id={cardId} style={{ width: `min(${width}px, 80vw)`, maxHeight: `min(${height - 20}px, 55vh)`, top: spot.top ?? 'auto', bottom: spot.bottom ?? 'auto', left: spot.left }}>{children}</span>
  </span>;
}
