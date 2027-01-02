import { fireEvent, render, screen } from '@testing-library/react';
import { ReadabilityNotes } from './ReadabilityNotes';
import type { ReadabilityReport } from './readability-audit';

const item = (kind: 'text' | 'field', text: string, ratio: number) => ({ kind, text, ratio, inTemplate: true, pegaStyle: false });
const report = (items: any[], gaps: string[] = []): ReadabilityReport => ({ mode: 'light', checked: { text: 12, fields: 3 }, items, gaps } as any);
const twoNotes = report([item('field', 'Policy number', 1.4), item('text', 'Hint text', 2.1)]);

describe('ReadabilityNotes (runner)', () => {
  it('shows nothing but the button before there is a report', () => {
    render(<ReadabilityNotes report={null} asked={false} onCheck={() => {}} />);
    expect(screen.getByRole('button', { name: 'Check readability' })).toBeTruthy();
    expect(screen.queryByText(/Readability:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /details/ })).toBeNull();
  });

  it('is one summary line, collapsed by default: the full notes are not in the page', () => {
    const { container } = render(<ReadabilityNotes report={twoNotes} asked={false} onCheck={() => {}} />);
    expect(screen.getByText('Readability: 2 notes')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Show details' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region')).toBeNull();
    expect(container.querySelector('.sr-warn')).toBeNull();
    expect(container.textContent).not.toContain('hardly stand out');
  });

  it('expands to the full notes in a labelled region the toggle controls, and collapses again', () => {
    const { container } = render(<ReadabilityNotes report={twoNotes} asked={false} onCheck={() => {}} />);
    const toggle = screen.getByRole('button', { name: 'Show details' });
    fireEvent.click(toggle);
    const region = screen.getByRole('region', { name: 'Readability notes' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe(region.id);
    expect(region.textContent).toContain('Input boxes that hardly stand out: "Policy number"');
    expect(region.textContent).toContain('Text that is too faint: "Hint text"');
    expect(container.querySelectorAll('.sr-warn')).toHaveLength(2);
    expect(container.querySelectorAll('.sr-hint')).toHaveLength(1); // the "Checked the step…" line
    fireEvent.click(screen.getByRole('button', { name: 'Hide details' }));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('counts a "Not set up" line as a note and says "1 note" for one', () => {
    render(<ReadabilityNotes report={report([], ['Set up hint'])} asked={false} onCheck={() => {}} />);
    expect(screen.getByText('Readability: 1 note')).toBeTruthy();
  });

  it('after "Check readability" with nothing wrong: says all readable, and the summary line stays in the details', () => {
    const calls: number[] = [];
    render(<ReadabilityNotes report={report([])} asked onCheck={() => calls.push(1)} />);
    expect(screen.getByText('Readability: all readable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check readability' }));
    expect(calls).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    expect(screen.getByRole('region').textContent).toContain('all readable');
  });

  it('stays quiet when the automatic audit found nothing and nobody asked', () => {
    render(<ReadabilityNotes report={report([])} asked={false} onCheck={() => {}} />);
    expect(screen.queryByText(/Readability:/)).toBeNull();
  });

  it('announces the summary politely', () => {
    render(<ReadabilityNotes report={twoNotes} asked={false} onCheck={() => {}} />);
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
  });
});
