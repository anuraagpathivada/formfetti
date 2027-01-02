import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

/** "More options": opens by itself when something inside needs to be seen, and only the person closes it. */
export function Fold({ summary, openWhen = false, className = '', children }: { summary: ReactNode; openWhen?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(openWhen);
  useEffect(() => { if (openWhen) setOpen(true); }, [openWhen]);
  return <details className={`pt-details ${className}`} open={open} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>{summary}</summary>{children}</details>;
}
