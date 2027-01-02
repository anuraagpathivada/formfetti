import { fireEvent, render, screen } from '@testing-library/react';
import { AccessibilityNotes, findingLine } from './AccessibilityNotes';

const mockRun = jest.fn();
jest.mock('axe-core', () => ({ __esModule: true, default: { run: (...args: unknown[]) => mockRun(...args) } }));

const violation = (id: string, inDesign: boolean) => {
  const host = document.createElement('div');
  if (inDesign) host.setAttribute('data-node-id', 'node-7');
  const element = document.createElement('button');
  host.append(element);
  return { id, impact: 'serious', help: `${id} help.`, description: `${id} description.`, helpUrl: `https://dequeuniversity.com/rules/axe/4.14/${id}`, tags: [], nodes: [{ failureSummary: 'Fix any of the following:\n  x', element }] };
};

describe('AccessibilityNotes (runner, community research R5)', () => {
  beforeEach(() => { mockRun.mockReset(); });

  it('runs axe with the WCAG tags and the best-practice rules on the step, and names where each problem is', async () => {
    mockRun.mockResolvedValue({ violations: [violation('button-name', true), violation('tabindex', false)] });
    const root = document.createElement('section');
    render(<AccessibilityNotes getRoot={() => root} />);
    // The status line is there before the check, so screen readers announce the result when it arrives.
    expect(screen.getByRole('status').textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Check accessibility' }));
    await screen.findByText(/^Accessibility: \d+ problems?$/);
    const [context, options] = mockRun.mock.calls[0];
    expect(context.include).toEqual([root]);
    expect(options.runOnly.values).toContain('wcag22aa');
    expect(options.rules['heading-order']).toEqual({ enabled: true });
    expect(screen.getByRole('status').textContent).toBe('Accessibility: 2 problems');
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    const region = screen.getByRole('region', { name: 'Accessibility problems' });
    expect(region.textContent).toContain('in a part of the design');
    expect(screen.getAllByRole('link').map(link => link.getAttribute('aria-label'))[0]).toMatch(/^About the rule: /);
    expect(region.textContent).toContain("outside the design's parts");
    expect(region.textContent).toContain('tabindex above 0');
  });

  it('says so when nothing is found, and shows the error when axe fails', async () => {
    mockRun.mockResolvedValueOnce({ violations: [] });
    render(<AccessibilityNotes getRoot={() => document.body} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check accessibility' }));
    expect((await screen.findByText('Accessibility: no problems found')).getAttribute('role')).toBe('status');
    expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
    mockRun.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(screen.getByRole('button', { name: 'Check accessibility' }));
    expect((await screen.findByRole('alert')).textContent).toContain('boom');
  });

  it('a Pega-markup finding with no fix text of its own points at Pega’s component', () => {
    const line = findingLine({ id: 'x', rule: 'new-rule', impact: 'minor', title: 'T', message: 'm', fix: 'F', nodeId: '', target: 'runner', help: 'h', count: 3 });
    expect(line).toBe("Minor: T (outside the design's parts, 3 places). F");
  });
});
