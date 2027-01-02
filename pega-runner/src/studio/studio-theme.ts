// Themes the official React SDK (Material UI) components from the studio design, so Run in Pega looks like the
// canvas instead of the SDK sample's demo theme (sdk-config "theme"). Used by StudioRunner when a design arrives.
import { createTheme } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import type { StudioPayload } from './design';

const HEX = /^#(?:[0-9a-f]{6})$/i;
const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
const toHex = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
/** Mixes `hex` toward `target` by `amount` (0..1). */
export function mix(hex: string, target: string, amount: number): string {
  return `#${[1, 3, 5].map(at => toHex(channel(hex, at) + (channel(target, at) - channel(hex, at)) * amount)).join('')}`;
}
const pick = (colors: Record<string, string>, token: string, fallback: string) => (HEX.test(colors[token] ?? '') ? colors[token] : fallback);

/** The studio palette with safe fallbacks (studio themes always send 6-digit hex). */
export function studioPalette(design: Pick<StudioPayload, 'colors' | 'dark'>) {
  const c = design.colors ?? {};
  const dark = !!design.dark;
  const background = pick(c, 'background', dark ? '#0b0b0f' : '#ffffff');
  const foreground = pick(c, 'foreground', dark ? '#fafafa' : '#18181b');
  return {
    dark, background, foreground,
    card: pick(c, 'card', background),
    cardForeground: pick(c, 'card-foreground', foreground),
    primary: pick(c, 'primary', '#18181b'),
    primaryForeground: pick(c, 'primary-foreground', '#ffffff'),
    secondary: pick(c, 'secondary', dark ? '#27272a' : '#f4f4f5'),
    secondaryForeground: pick(c, 'secondary-foreground', foreground),
    muted: pick(c, 'muted', dark ? '#27272a' : '#f4f4f5'),
    mutedForeground: pick(c, 'muted-foreground', dark ? '#a1a1aa' : '#71717a'),
    accent: pick(c, 'accent', dark ? '#27272a' : '#f4f4f5'),
    border: pick(c, 'border', dark ? '#27272a' : '#e4e4e7'),
    destructive: pick(c, 'destructive', '#dc2626'),
    success: pick(c, 'success', '#16a34a'),
    warning: pick(c, 'warning', '#d97706'),
  };
}

/** The React SDK sample's own CSS variables (see src/theme.ts), mapped to the studio palette. */
export function studioCssVariables(design: Pick<StudioPayload, 'colors' | 'dark'>): Record<string, string> {
  const p = studioPalette(design);
  const toward = p.dark ? '#ffffff' : '#000000';
  return {
    '--app-primary-color': p.primary,
    '--app-primary-dark-color': mix(p.primary, '#000000', 0.2),
    '--app-primary-light-color': mix(p.primary, '#ffffff', 0.3),
    '--app-secondary-color': p.secondary,
    '--app-neutral-color': p.mutedForeground,
    '--app-neutral-light-color': p.muted,
    '--app-neutral-dark-color': mix(p.foreground, p.background, 0.15),
    '--app-error-color': p.destructive,
    '--app-error-light-color': mix(p.destructive, '#ffffff', 0.4),
    '--app-error-dark-color': mix(p.destructive, '#000000', 0.2),
    '--app-warning-color': p.warning,
    '--app-warning-color-light': mix(p.warning, '#ffffff', 0.4),
    '--app-warning-color-dark': mix(p.warning, '#000000', 0.2),
    '--app-background-color': p.background,
    '--app-form-bg-color': p.card,
    '--app-nav-bg': p.card,
    '--app-nav-color': p.cardForeground,
    '--modal-background-color': p.dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(15, 23, 42, 0.35)',
    '--modal-top-color': p.card,
    '--modal-border-color': p.border,
    '--modal-box-shadow-color': p.dark ? '#000000' : '#94a3b8',
    '--utility-count-background-color': p.primary,
    '--utility-card-border-color': p.border,
    '--link-button-color': p.primary,
    '--banner-text-color': p.foreground,
    '--app-text-color': p.foreground,
    '--utility-background-color': p.card,
    '--table-header-background': p.muted,
    '--step-line-color': p.border,
    '--selected-step-label-color': p.foreground,
    '--step-label-color': p.mutedForeground,
    '--svg-color': p.dark ? 'invert(100%)' : 'invert(0%)',
    '--secondary-button-text-color': p.secondaryForeground,
    '--text-primary-color': p.foreground,
    '--text-secondary-color': p.mutedForeground,
    '--stepper-completed-bg-color': p.success,
    '--studio-ring': mix(p.primary, toward, 0.1),
  };
}

/** A Material UI theme for the React SDK components, from the studio design (colours, radius, light/dark). */
export function studioTheme(design: StudioPayload): Theme {
  const p = studioPalette(design);
  const radius = Math.max(0, Math.min(24, Number(design.radius) || 8));
  const font = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return createTheme({
    palette: {
      mode: p.dark ? 'dark' : 'light',
      primary: { main: p.primary, contrastText: p.primaryForeground, dark: mix(p.primary, '#000000', 0.2), light: mix(p.primary, '#ffffff', 0.3) },
      secondary: { main: p.dark ? mix(p.secondary, '#ffffff', 0.15) : mix(p.secondary, '#000000', 0.08), contrastText: p.secondaryForeground },
      error: { main: p.destructive },
      success: { main: p.success },
      warning: { main: p.warning },
      background: { default: p.background, paper: p.card },
      text: { primary: p.foreground, secondary: p.mutedForeground },
      divider: p.border,
    },
    shape: { borderRadius: radius },
    typography: { fontFamily: font, button: { textTransform: 'none', fontWeight: 600 } },
    components: {
      MuiCssBaseline: { styleOverrides: { ':root': studioCssVariables(design), body: { background: p.background, color: p.foreground } } },
      MuiTextField: { defaultProps: { size: 'small' }, styleOverrides: { root: { width: '100%' } } },
      MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: p.dark ? p.muted : p.card }, notchedOutline: { borderColor: p.border } } },
      MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: radius } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    },
    // Extra keys the React SDK components read (see src/theme.ts).
    headerNav: { backgroundColor: p.card, navLinkColor: p.cardForeground, navLinkHoverColor: p.primary, menuToggleColor: p.cardForeground },
    actionButtons: {
      primary: { backgroundColor: p.primary, color: p.primaryForeground },
      secondary: { backgroundColor: p.secondary, color: p.secondaryForeground },
    },
    modal: { backgroundColor: p.dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(15, 23, 42, 0.35)', topColor: p.card },
    embedded: { resolutionTextColor: p.mutedForeground },
    backgroundColor: p.background,
    card: { backgroundColor: p.card, borderLeft: '4px solid', borderLeftColor: p.primary },
  } as Parameters<typeof createTheme>[0]);
}
