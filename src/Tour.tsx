// The first-visit tour (owner, 2026-12-30: not everyone reads the docs): a card that points at the real buttons.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { cardPlace, TOUR_STEPS } from './tour-steps';
import type { Box } from './tour-steps';

/** The target's box, or null when it is not on this screen (narrow window, classic layout): the card is then in the middle. */
function boxOf(selector?: string): Box | null {
  const box = selector ? document.querySelector(selector)?.getBoundingClientRect() : undefined;
  if (!box || !box.width || !box.height || box.left >= window.innerWidth || box.right <= 0) return null;
  return { left: box.left, top: box.top, width: box.width, height: box.height };
}

export function Tour({ onStep, onClose }: { onStep: (id: string) => void; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [target, setTarget] = useState<Box | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const before = useRef<Element | null>(null);
  const step = TOUR_STEPS[at]!;
  const last = at === TOUR_STEPS.length - 1;
  useEffect(() => {
    before.current = document.activeElement;
    return () => { if (before.current instanceof HTMLElement && before.current.isConnected) before.current.focus(); };
  }, []);
  useLayoutEffect(() => {
    const measure = () => {
      const found = boxOf(step.target), size = card.current?.getBoundingClientRect();
      setTarget(found);
      if (size) setPlace(cardPlace(found, size, { width: window.innerWidth, height: window.innerHeight }));
    };
    measure();
    // The canvas and its panels can still be opening after the start page.
    const timers = [80, 300, 800].map(wait => window.setTimeout(measure, wait));
    window.addEventListener('resize', measure);
    return () => { timers.forEach(window.clearTimeout); window.removeEventListener('resize', measure); };
  }, [step]);
  // Once the card has a place: a hidden button cannot take the focus.
  const placed = !!place;
  useEffect(() => { if (placed) next.current?.focus(); }, [placed, step]);
  const go = (to: number) => { onStep(TOUR_STEPS[to]!.id); setAt(to); };
  const onKey = (event: ReactKeyboardEvent) => {
    event.stopPropagation(); // the studio's shortcuts stay off while the tour is open
    if (event.key === 'Escape') { onClose(); return; }
    if (event.key !== 'Tab') return;
    const buttons = [...card.current!.querySelectorAll('button')];
    const edge = event.shiftKey ? buttons[0] : buttons.at(-1);
    if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus(); }
  };
  return <div className={`tour ${target ? '' : 'tour-dim'}`} onKeyDown={onKey} onMouseDown={event => { if (!card.current?.contains(event.target as Node)) event.preventDefault(); }}>
    {target && <div className="tour-ring" style={{ left: target.left - 4, top: target.top - 4, width: target.width + 8, height: target.height + 8 }} />}
    <div className="tour-place" ref={card} style={place ?? { left: 0, top: 0, visibility: 'hidden' }}>
      <section className="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-text">{step.text}</p>
        <footer>
          {at === 0 ? <button type="button" className="button ghost" onClick={onClose}>Skip the tour</button>
            : <><span className="tour-count">{at} of {TOUR_STEPS.length - 1}</span>
              {!last && <button type="button" className="button ghost" onClick={onClose}>Skip</button>}
              <button type="button" className="button ghost" onClick={() => go(at - 1)}>Back</button></>}
          <button type="button" className="button primary" ref={next} onClick={() => { if (last) onClose(); else go(at + 1); }}>{at === 0 ? 'Show me around' : last ? 'Done' : 'Next'}</button>
        </footer>
      </section>
    </div>
  </div>;
}
