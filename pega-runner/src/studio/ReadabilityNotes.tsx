import { useId, useState } from 'react';
import { describe } from './readability-audit';
import type { ReadabilityReport } from './readability-audit';

/**
 * The runner's readability findings, compact: "Check readability" plus one small summary line ("Readability: 2 notes")
 * with a disclosure button; the full notes (the yellow boxes) are in a region that is collapsed by default, so they do
 * not push the form down. Same information as before, nothing dropped.
 */
export function ReadabilityNotes({ report, asked, onCheck }: { report: ReadabilityReport | null; asked: boolean; onCheck: () => void }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const shown = !!report && (report.items.length > 0 || report.gaps.length > 0 || asked);
  const lines = shown ? describe(report, 'runner') : [];
  // The "Checked the step … all readable / N are hard to see" line is the plain summary (it follows a "Not set up" line
  // when there is one); every other line is a note.
  const isSummary = (line: string) => line.startsWith('Checked ');
  const notes = lines.filter(line => !isSummary(line)).length;
  const label = notes === 0 ? 'Readability: all readable' : `Readability: ${notes} ${notes === 1 ? 'note' : 'notes'}`;
  return (
    <div className='sr-readability'>
      <div className='sr-readability-bar'>
        <button type='button' onClick={onCheck}>Check readability</button>
        {shown && (
          <>
            <span className={notes === 0 ? 'sr-readability-summary' : 'sr-readability-summary has-notes'} role='status' aria-live='polite'>{label}</span>
            <button
              type='button'
              className='sr-readability-toggle'
              aria-expanded={open}
              aria-controls={regionId}
              onClick={() => setOpen(value => !value)}
            >
              {open ? 'Hide details' : 'Show details'}
            </button>
          </>
        )}
      </div>
      {shown && open && (
        <div id={regionId} role='region' aria-label='Readability notes'>
          <ul>
            {lines.map((line, index) => <li key={index} className={isSummary(line) ? 'sr-hint' : 'sr-warn'}>{line}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
