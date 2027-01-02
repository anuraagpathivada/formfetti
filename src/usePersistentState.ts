// A studio setting kept in this browser (a tab, an engine, a text size): read once from localStorage, written on every
// change. Storage blocked or full: the setting lasts for this tab only (src/storage.ts).
import { useState } from 'react';
import { readStored, writeStored } from './storage';

/** [value, set]: parse turns the stored text (null when none or blocked) into the value; set stores it as text. */
export function usePersistentState<T extends string>(key: string, parse: (stored: string | null) => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => parse(readStored(key)));
  const set = (next: T) => { setValue(next); writeStored(key, next); };
  return [value, set];
}
