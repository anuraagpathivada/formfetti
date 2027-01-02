import { fireEvent, render, screen, within } from '@testing-library/react';
import ConstellationPreview, { studioLookKinds, validPreview } from './ConstellationPreview';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';
import { cellVariant, statusVariant, toneRules } from './ConstellationRich';

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}): PreviewNode => ({
  id: `r${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, html: `<p>${kind} snapshot</p>`, ...props, children: []
});
const page = (...children: PreviewNode[]): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Rich', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#7c5cc4' },
  themeCss: '', css: '.x{}', root: { ...n('column'), html: undefined, children }
});

test('data components render with Cosmos: table with status badges, search and paging; list; KPI; details', () => {
  const rows = Array.from({ length: 7 }, (_, index) => `C-${index + 1},${index % 2 ? 'Resolved' : 'Pending'}`).join('\n');
  render(<ConstellationPreview payload={page(
    n('datatable', { text: 'Open cases', detail: `Case,Status\n${rows}`, options: { search: true, pageSize: '5', statusBadges: true } }),
    n('list', { text: 'Recent requests', detail: 'Home loan | Pending approval\nAddress change | Resolved', options: { avatars: true } }),
    n('stat', { text: '128', detail: 'Open cases', options: { trend: 'down' } }),
    n('details', { text: 'Customer', detail: 'Full name | Alex Morgan\nPhone | 0770', options: { columns: '2' } })
  )} />);
  const table = screen.getByRole('table');
  expect(within(table).getByText('C-1')).toBeInTheDocument();
  expect(within(table).queryByText('C-6')).not.toBeInTheDocument(); // page size 5
  expect(within(table).getAllByText('Resolved').length).toBeGreaterThan(0);
  fireEvent.change(screen.getByPlaceholderText('Search Open cases'), { target: { value: 'C-7' } });
  expect(within(screen.getByRole('table')).getByText('C-7')).toBeInTheDocument();
  expect(within(screen.getByRole('table')).queryByText('C-1')).not.toBeInTheDocument();
  expect(screen.getByText('Home loan')).toBeInTheDocument();
  expect(screen.getByText('128')).toBeInTheDocument();
  expect(screen.getByText(/▼ 0%/)).toBeInTheDocument();
  expect(screen.getByText('vs last period')).toBeInTheDocument();
  expect(screen.getByText('Alex Morgan')).toBeInTheDocument();
  expect(screen.queryByTitle(/design snapshot/)).toBeNull();
});

test('Pega widgets render with Cosmos work components: case summary, stages, to do, attachments', () => {
  render(<ConstellationPreview payload={page(
    n('casesummary', { text: 'Home loan application | L-20431 | Pending approval | 30', detail: 'Customer | Alex Morgan\nLoan amount | £250,000', options: { status: true, priority: true, columns: '3' } }),
    n('stages', { text: 'Loan stages', detail: 'Intake\nVerification\nUnderwriting', value: 2 }),
    n('todo', { text: 'Waiting for you', detail: 'Review documents | L-20431 | Due today', options: { due: true, go: true } }),
    n('attachments', { text: 'Attachments', detail: 'Passport.pdf | 1.2 MB | Alex Morgan', options: { add: true } })
  )} />);
  expect(screen.getByText('Home loan application')).toBeInTheDocument();
  expect(screen.getByText('Pending approval')).toBeInTheDocument();
  expect(screen.getByText('Urgency 30')).toBeInTheDocument(); // same wording as the studio
  expect(screen.getByText('£250,000')).toBeInTheDocument();
  expect(screen.getAllByText('Verification').length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Review documents/).length).toBeGreaterThan(0);
  expect(screen.getByText('Passport.pdf')).toBeInTheDocument();
  expect(screen.queryByTitle(/design snapshot/)).toBeNull();
});

test('components without a Cosmos equivalent keep the studio look and are listed', () => {
  // Every studio component has a Cosmos drawing today; a kind the runner does not know (a newer studio) falls back.
  const image = n('newkind', { name: 'Local picture' });
  const payload = page(image, n('tags', { text: 'Tags', detail: 'VIP\nNew' }));
  expect(studioLookKinds(payload.root)).toEqual(['Local picture']);
  render(<ConstellationPreview payload={payload} />);
  expect(screen.getByTitle('Local picture (design snapshot)')).toBeInTheDocument();
  expect(screen.getByText(/No Pega equivalent, shown with the studio look: Local picture/)).toBeInTheDocument();
  expect(screen.getByText('VIP')).toBeInTheDocument();
});

test('charts, gauge, calendar, carousel, video, map, range, Pulse, related cases and the app menu use Cosmos', () => {
  const payload = page(
    n('chart', { text: 'Cases per month', detail: 'Jan, 4\nFeb, 9', options: { type: 'bar', legend: true, grid: true } }),
    n('chart', { text: 'Share', detail: 'A, 1\nB, 3', options: { type: 'donut', legend: true } }),
    n('gauge', { text: 'Risk score', detail: 'points', options: { reading: 65, max: 100 } }),
    n('calendar', { text: 'June 2026', detail: '3 | Case review' }),
    n('carousel', { text: 'Offers', detail: 'First | One\nSecond | Two', options: { arrows: true, dots: true } }),
    n('video', { text: 'Walkthrough' }),
    n('map', { text: 'Branch', detail: '51.5, -0.12' }),
    n('range', { text: 'Budget', value: 25, options: { high: 75 } }),
    n('pulse', { text: 'Pulse', detail: 'Sam Lee | Hello | 2h ago', options: { composer: true, likes: true } }),
    n('relatedcases', { text: 'Related', detail: 'RC-1 | Cake | Resolved-Completed', options: { add: true, status: true } }),
    n('appnav', { text: 'My app', detail: 'My work | work\nNew case | create', value: 1, options: { layout: 'side', signout: true } })
  );
  expect(studioLookKinds(payload.root)).toEqual([]);
  expect(studioLookKinds(page(n('image', { name: 'No address' })).root)).toEqual([]);
  render(<ConstellationPreview payload={payload} />);
  expect(screen.queryByTitle(/design snapshot/)).toBeNull();
  expect(screen.getByRole('img', { name: 'Cases per month' })).toBeInTheDocument();
  expect(screen.getByText('Total')).toBeInTheDocument();
  expect(screen.getByRole('meter', { name: 'Risk score' })).toHaveAttribute('aria-valuenow', '65');
  expect(screen.getByText('Case review')).toBeInTheDocument();
  expect(screen.getByText('First')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
  expect(screen.getByText('Second')).toBeInTheDocument();
  expect(screen.getByText('51.5000, -0.1200')).toBeInTheDocument();
  expect(screen.getByText('25 – 75')).toBeInTheDocument();
  expect(screen.getByText('Hello')).toBeInTheDocument();
  expect(screen.getByText('Resolved-Completed')).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'My app' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
});

test('a slider and a range use their Minimum, Maximum and Step (F1), the sample kept on the scale', () => {
  render(<ConstellationPreview payload={page(
    n('range', { text: 'Budget', value: 25, options: { high: 2000, min: 100, max: 1000, step: 50 } }),
    n('slider', { text: 'Loan term', value: 30, options: { min: 5, max: 25, step: 5 } })
  )} />);
  // The range's sample 25 – 2000 is outside 100–1000: it shows at the ends.
  expect(screen.getByText('100 – 1000')).toBeInTheDocument();
  const ranges = screen.getAllByRole('slider');
  const attrs = ranges.map(input => [input.getAttribute('aria-valuemin'), input.getAttribute('aria-valuemax'), input.getAttribute('aria-valuenow')]);
  // Cosmos' Slider is an ARIA slider (no step attribute); the slider's sample 30 shows at 25.
  expect(attrs).toEqual([['100', '1000', '100'], ['100', '1000', '1000'], ['5', '25', '25']]);
  // One step down from 25 is 20 (Step 5).
  fireEvent.keyDown(ranges[2], { key: 'ArrowLeft' });
  expect(ranges[2]).toHaveAttribute('aria-valuenow', '20');
});

test('status keywords match the studio badge colours', () => {
  expect(statusVariant('Resolved')).toBe('success');
  expect(statusVariant('pending')).toBe('warn');
  expect(statusVariant('Overdue')).toBe('urgent');
  expect(statusVariant('Something else')).toBe('info');
  expect(statusVariant('In progress')).toBe('info'); // grey in the studio too
});

test('table paging never goes past the last page when rows shrink (search, Live data refresh)', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => `C-${index + 1}`).join('\n');
  const table = (count: number) => page(n('datatable', { id: 'tbl', text: 'Cases', detail: `Case\n${rows(count)}`, options: { search: false, pageSize: '5' } }));
  const { rerender } = render(<ConstellationPreview payload={table(12)} />);
  const next = () => screen.getAllByRole('button').find(button => /next/i.test(button.getAttribute('aria-label') ?? ''))!;
  fireEvent.click(next());
  fireEvent.click(next());
  expect(screen.getByText('C-11')).toBeInTheDocument();
  rerender(<ConstellationPreview payload={table(6)} />);
  expect(screen.getByText('C-6')).toBeInTheDocument();
  expect(screen.queryByText('C-1')).not.toBeInTheDocument();
});

test('details read across rows like the studio grid; payloads from older studios without options still render', () => {
  const details = n('details', { text: 'Customer', detail: 'A | 1\nB | 2\nC | 3\nD | 4', options: { columns: '2' } });
  const { container } = render(<ConstellationPreview payload={page(details)} />);
  const names = Array.from(container.querySelectorAll('.cp-details dt, .cp-details [class*="Field"]')).map(element => element.textContent).filter(text => /^[ABCD]$/.test(text ?? ''));
  expect(names.slice(0, 4)).toEqual(['A', 'B', 'C', 'D']);
  const old = page(n('text', { text: 'Hi' }));
  delete (old.root.children[0] as Partial<PreviewNode>).options;
  expect(validPreview(old)).toBe(true);
});

test('a bound KPI shows the real number without the sample trend (like the canvas)', () => {
  render(<ConstellationPreview payload={page(n('stat', { text: '22', detail: 'Open assignments', options: { trend: 'up', bound: true } }))} />);
  expect(screen.getByText('22')).toBeInTheDocument();
  expect(screen.getByTitle('22')).toBeInTheDocument();
  expect(screen.queryByText('vs last period')).toBeNull();
});

test('a KPI value cuts with an ellipsis on the heading itself, which directly holds the text (T0-6)', () => {
  const value = 'A-very-long-value-without-any-spaces-at-all';
  render(<ConstellationPreview payload={page(n('stat', { text: value, detail: 'Open cases', options: { bound: true } }))} />);
  const heading = screen.getByTitle(value);
  expect(heading.tagName).toBe('H1');
  expect(heading.textContent).toBe(value);
  expect(Array.from(heading.childNodes).some(node => node.nodeType === 3 && node.textContent === value)).toBe(true);
  expect(heading.style.textOverflow).toBe('ellipsis');
  expect(heading.style.overflow).toBe('hidden');
  expect(heading.style.whiteSpace).toBe('nowrap');
  expect(heading.style.minWidth).toBe('0');
  // No block child between the ellipsis and the text (a wrapper-only ellipsis never paints).
  expect(heading.children.length).toBe(0);
});

test('hero, quick links, stepper, kanban and https images render with Cosmos (no studio snapshot)', () => {
  render(<ConstellationPreview payload={page(
    n('hero', { text: 'Everything in one place', detail: 'Track your work\nStart now\nLearn more', options: { cta: true } }),
    n('quicklinks', { text: 'Quick links', detail: 'New request | Start a request | https://example.com/new\nDocuments | Your files', options: { columns: '2' } }),
    n('stepper', { text: 'Progress', detail: 'Details\nDocuments\nReview', value: 2 }),
    n('kanban', { text: 'Board', detail: 'To do: Call Alex, Check ID\nDone: Send letter' }),
    n('image', { text: 'Office', detail: 'https://example.com/office.png', options: { aspect: '16/9' } })
  )} />);
  expect(screen.getByText('Everything in one place')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start now' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Documents' })).toBeInTheDocument();
  expect(screen.getByText('Start a request')).toBeInTheDocument();
  expect(screen.queryByText(/https:\/\/example\.com/)).toBeNull();
  expect(screen.getByText('Review')).toBeInTheDocument();
  expect(screen.getByText('Documents', { selector: 'li *' }).closest('li')).toHaveAttribute('aria-current', 'step');
  expect(screen.getByText('Call Alex')).toBeInTheDocument();
  expect(screen.getByAltText('Office')).toHaveAttribute('src', 'https://example.com/office.png');
  expect(screen.queryByTitle(/design snapshot/)).toBeNull();
});

test('Pega look table: cell colours by column and a header that stays in view (forum t/14375, t/14507)', () => {
  const table = n('datatable', { text: 'Claims', detail: 'Case,Payout\nM-1,1500\nM-2,20', options: { stickyHeader: true, statusBadges: false, cellToneRules: JSON.stringify([{ column: 'Payout', op: '>', value: '1000', tone: 'urgent' }]) } });
  const rules = toneRules(table);
  expect(cellVariant(rules, 'payout', '1,500')).toBe('urgent');
  expect(cellVariant(rules, 'Payout', '20')).toBeUndefined();
  expect(toneRules(n('datatable', { options: { cellToneRules: 'not json' } }))).toEqual([]);
  expect(toneRules(n('datatable', { options: { cellToneRules: JSON.stringify([{ column: 'A', op: '>', value: '1', tone: 'purple' }, { column: 'A', op: '~', value: '1', tone: 'warn' }]) } }))).toEqual([]);
  const { container } = render(<ConstellationPreview payload={page(table)} />);
  expect(container.querySelector('.cp-sticky')).not.toBeNull();
  expect(within(screen.getByRole('table')).getByText('1500')).toBeInTheDocument();
});

test('Pega look table: an icon beside each coloured cell when Icons with the colours is on (WCAG 1.4.1)', () => {
  const rules = JSON.stringify([{ column: 'Payout', op: '>', value: '1000', tone: 'urgent' }]);
  const on = render(<ConstellationPreview payload={page(n('datatable', { text: 'Claims', detail: 'Case,Payout\nM-1,1500\nM-2,20', options: { cellIcons: true, cellToneRules: rules } }))} />);
  const icons = on.container.querySelectorAll('svg.cp-tone-icon');
  expect(icons).toHaveLength(1);
  expect(icons[0]).toHaveAttribute('aria-hidden', 'true');
  expect(icons[0].closest('td')?.textContent).toBe('1500');
  expect(on.container.innerHTML).not.toContain('[object Object]');
  on.unmount();
  const off = render(<ConstellationPreview payload={page(n('datatable', { text: 'Claims', detail: 'Case,Payout\nM-1,1500', options: { cellToneRules: rules } }))} />);
  expect(off.container.querySelector('svg.cp-tone-icon')).toBeNull();
});

test('a live data payload with a malformed table look is refused, a good one passes (review: a bad cellTones crashed render)', () => {
  const { validLiveData } = require('./LiveParts');
  const base = { dataPage: 'D_Claims', parameters: '{}', spec: { kind: 'datatable', title: 'Claims', fields: ['pyID'], labels: ['ID'], limit: 10 } };
  expect(validLiveData(base)).toBe(true);
  expect(validLiveData({ ...base, spec: { ...base.spec, stickyHeader: true, plainStatus: false, cellTones: [{ index: 0, column: 'ID', op: '>', value: '5', tone: 'warn' }] } })).toBe(true);
  for (const cellTones of ['x', [null], [{ index: 0, op: '>', value: 'abc', tone: 'warn' }], [{ index: 0, op: '=', value: 'a', tone: 'purple' }], [{ index: -1, op: '=', value: 'a', tone: 'warn' }]]) {
    expect(validLiveData({ ...base, spec: { ...base.spec, cellTones } })).toBe(false);
  }
  expect(validLiveData({ ...base, spec: { ...base.spec, stickyHeader: 'yes' } })).toBe(false);
  expect(validLiveData({ ...base, spec: { ...base.spec, cellIcons: true } })).toBe(true);
  expect(validLiveData({ ...base, spec: { ...base.spec, cellIcons: 'yes' } })).toBe(false);
  expect(toneRules(n('datatable', { options: { cellToneRules: JSON.stringify([{ column: 'A', op: '>', value: '', tone: 'warn' }]) } }))).toEqual([]);
});
