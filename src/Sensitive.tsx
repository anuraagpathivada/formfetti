// Canvas and preview: a text input with "Hide what is typed" on (field-types.ts hidesTyping). The dots are drawn by the
// browser over the real value, so what is saved stays the same and no password manager offers to keep it.
import { useState } from 'react';
import type { ReactNode } from 'react';

export function Sensitive({ label, children }: { label: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return <div className="studio-sensitive" data-shown={shown || undefined} spellCheck={false}>
    {children}
    <button type="button" className="studio-sensitive-toggle" aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
  </div>;
}
