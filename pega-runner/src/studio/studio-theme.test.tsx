import { mix, studioCssVariables, studioPalette, studioTheme } from './studio-theme';
import type { StudioPayload } from './design';

const design = (colors: Record<string, string>, dark = false): StudioPayload => ({
  type: 'studio-design', name: 'Loan', library: 'pega', caseType: '', colors, radius: 6, dark, fields: [],
});
const cosmos = { primary: '#2563eb', 'primary-foreground': '#ffffff', background: '#f8fafc', foreground: '#0f172a', card: '#ffffff', border: '#e2e8f0', 'muted-foreground': '#64748b', secondary: '#f1f5f9', 'secondary-foreground': '#0f172a', destructive: '#dc2626' };

test('the SDK theme takes its colours, radius and mode from the studio design', () => {
  const theme = studioTheme(design(cosmos)) as any;
  expect(theme.palette.mode).toBe('light');
  expect(theme.palette.primary.main).toBe('#2563eb');
  expect(theme.palette.primary.contrastText).toBe('#ffffff');
  expect(theme.palette.background.default).toBe('#f8fafc');
  expect(theme.palette.text.primary).toBe('#0f172a');
  expect(theme.shape.borderRadius).toBe(6);
  expect(theme.actionButtons.primary).toEqual({ backgroundColor: '#2563eb', color: '#ffffff' });
  expect(theme.card.borderLeftColor).toBe('#2563eb');
  // No pink or deep-purple sample colours remain in the variables the SDK components read.
  const vars = studioCssVariables(design(cosmos));
  expect(vars['--app-primary-color']).toBe('#2563eb');
  expect(vars['--app-background-color']).toBe('#f8fafc');
  expect(Object.values(vars).join(' ')).not.toMatch(/#C70BB5|#060326|#f50057|#cc0f60/i);
});

test('dark studio themes give a dark SDK theme; invalid colours fall back safely', () => {
  const theme = studioTheme(design({ primary: '#a78bfa', background: '#09090b', foreground: '#fafafa' }, true)) as any;
  expect(theme.palette.mode).toBe('dark');
  expect(theme.palette.background.default).toBe('#09090b');
  const palette = studioPalette(design({ primary: 'not-a-colour' }));
  expect(palette.primary).toBe('#18181b');
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
});
