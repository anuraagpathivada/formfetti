// Undo history of the design editor (App.tsx): pure steps plus a hook that keeps the history and the last coalescable
// edit. The editor's own checks (a locked design, a design that does not parse) run before these are called.
import { useRef, useState } from 'react';

export interface UndoHistory<T> { past: T[]; present: T; future: T[] }

/** Steps kept to undo (the oldest drop off). */
export const HISTORY_LIMIT = 100;

/** A new present: the old one goes onto the past (at most HISTORY_LIMIT), or is replaced when the edit merges. */
export function pushHistory<T>(current: UndoHistory<T>, next: T, merge: boolean): UndoHistory<T> {
  return merge && current.past.length
    ? { past: current.past, present: next, future: [] }
    : { past: [...current.past.slice(-(HISTORY_LIMIT - 1)), current.present], present: next, future: [] };
}
export function undoHistory<T>(current: UndoHistory<T>): UndoHistory<T> {
  return current.past.length ? {
    past: current.past.slice(0, -1), present: current.past[current.past.length - 1],
    future: [current.present, ...current.future],
  } : current;
}
export function redoHistory<T>(current: UndoHistory<T>): UndoHistory<T> {
  return current.future.length ? {
    past: [...current.past, current.present], present: current.future[0], future: current.future.slice(1),
  } : current;
}

/** Whether an edit joins the previous one: the same coalesce key (one inspector field, one held arrow key) within 1 s. */
export function mergesWith(last: { key: string; at: number } | null, coalesce: string | undefined, now: number): boolean {
  return !!coalesce && last?.key === coalesce && now - last.at < 1000;
}

/** The editor's history: record(next, coalesce) adds an undo step (or merges a coalescable one), undo/redo move in it,
 *  reset starts it fresh (another design opened). */
export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState<UndoHistory<T>>({ past: [], present: initial, future: [] });
  /** Last coalescable edit: typing in one inspector field or holding an arrow key becomes one undo step. */
  const lastEdit = useRef<{ key: string; at: number } | null>(null);
  const record = (next: T, coalesce?: string) => {
    const now = Date.now();
    const merge = mergesWith(lastEdit.current, coalesce, now);
    lastEdit.current = coalesce ? { key: coalesce, at: now } : null;
    setHistory(current => pushHistory(current, next, merge));
  };
  const undo = () => { lastEdit.current = null; setHistory(undoHistory); };
  const redo = () => { lastEdit.current = null; setHistory(redoHistory); };
  const reset = (present: T) => setHistory({ past: [], present, future: [] });
  return { history, setHistory, record, undo, redo, reset };
}
