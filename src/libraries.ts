// Component libraries a design can render with. Each node uses its own library ('' = the design
// default) when that library has an equivalent component; everything else falls back to shadcn/ui.

export const libraries = ['shadcn', 'pega', 'mui', 'antd', 'fluent', 'mantine', 'carbon', 'bootstrap'] as const;
export type Library = typeof libraries[number];

export interface LibraryInfo {
  id: Library;
  label: string;
  /** Short tag shown on the canvas. */
  short: string;
  description: string;
  /** npm dependencies of a generated React app that uses this library. */
  packages: Record<string, string>;
  docs: string;
  /** How the live React SDK runner renders this library's fields. */
  runner: 'pega' | 'styled';
}

export const libraryInfo: Record<Library, LibraryInfo> = {
  shadcn: { id: 'shadcn', label: 'shadcn/ui', short: 'shadcn', description: 'Radix primitives styled with Tailwind; you own the source.', packages: { tailwindcss: '^4.3.5', '@tailwindcss/vite': '^4.3.5', 'class-variance-authority': '^0.7.1', clsx: '^2.1.1', 'tailwind-merge': '^3.7.0', 'lucide-react': '^1.73.0' }, docs: 'https://ui.shadcn.com', runner: 'styled' },
  pega: { id: 'pega', label: 'Pega React SDK', short: 'Pega', description: "Pega's own Constellation components (Material UI based in the React SDK).", packages: { '@mui/material': '^9.5.0', '@emotion/react': '^11.14.0', '@emotion/styled': '^11.14.1' }, docs: 'https://github.com/pegasystems/react-sdk', runner: 'pega' },
  mui: { id: 'mui', label: 'Material UI', short: 'MUI', description: "Google's Material Design for React (MUI v9).", packages: { '@mui/material': '^9.5.0', '@emotion/react': '^11.14.0', '@emotion/styled': '^11.14.1' }, docs: 'https://mui.com/material-ui/', runner: 'pega' },
  antd: { id: 'antd', label: 'Ant Design', short: 'AntD', description: 'Enterprise-grade components from Ant Group (v6).', packages: { antd: '^6.7.0', dayjs: '^1.11.23' }, docs: 'https://ant.design/components/overview', runner: 'styled' },
  fluent: { id: 'fluent', label: 'Fluent UI', short: 'Fluent', description: "Microsoft's Fluent 2 design system (v9).", packages: { '@fluentui/react-components': '^9.75.2' }, docs: 'https://react.fluentui.dev', runner: 'styled' },
  mantine: { id: 'mantine', label: 'Mantine', short: 'Mantine', description: 'Full-featured, accessible components and hooks (v9).', packages: { '@mantine/core': '^9.8.0', '@mantine/hooks': '^9.8.0' }, docs: 'https://mantine.dev', runner: 'styled' },
  carbon: { id: 'carbon', label: 'IBM Carbon', short: 'Carbon', description: "IBM's open-source design system for products (v11).", packages: { '@carbon/react': '^1.120.0', '@carbon/styles': '^1.119.0' }, docs: 'https://carbondesignsystem.com', runner: 'styled' },
  bootstrap: { id: 'bootstrap', label: 'React Bootstrap', short: 'Bootstrap', description: 'Bootstrap 5 components rebuilt for React.', packages: { 'react-bootstrap': '^2.10.10', bootstrap: '^5.3.9' }, docs: 'https://react-bootstrap.github.io', runner: 'styled' },
};

/** Kinds Pega renders natively through the React SDK. */
export const pegaKindList = ['input', 'textarea', 'select', 'date', 'checkbox', 'radio', 'button', 'badge', 'alert', 'heading', 'text'] as const;
/** Kinds every third-party library below has a direct component for. */
const commonKinds = ['heading', 'text', 'button', 'badge', 'alert', 'divider', 'input', 'textarea', 'select', 'date', 'checkbox', 'switch', 'radio', 'slider', 'progress', 'tabs', 'avatar', 'table', 'card'] as const;
export const libraryKinds: Record<Library, ReadonlySet<string>> = {
  shadcn: new Set<string>(),
  pega: new Set<string>(pegaKindList),
  mui: new Set<string>([...commonKinds, 'accordion']),
  antd: new Set<string>([...commonKinds, 'accordion', 'timeline', 'rating', 'tags', 'breadcrumb', 'pagination', 'stepper', 'fileupload', 'togglegroup', 'skeleton', 'empty']),
  fluent: new Set<string>([...commonKinds, 'accordion']),
  mantine: new Set<string>([...commonKinds, 'accordion', 'timeline', 'rating', 'tags', 'breadcrumb', 'pagination', 'stepper', 'togglegroup', 'skeleton']),
  carbon: new Set<string>([...commonKinds.filter(kind => kind !== 'avatar'), 'accordion', 'breadcrumb', 'pagination', 'stepper', 'fileupload', 'skeleton', 'search']),
  bootstrap: new Set<string>([...commonKinds.filter(kind => kind !== 'avatar' && kind !== 'switch'), 'switch', 'accordion', 'breadcrumb', 'pagination']),
};
/** True when `library` has its own component for `kind` (shadcn has every kind). */
export const supports = (library: Library, kind: string) => library === 'shadcn' || libraryKinds[library].has(kind);
/** Libraries that offer a component for `kind`, shadcn first. */
export const librariesFor = (kind: string): Library[] => libraries.filter(library => supports(library, kind));

/** Mixes two hex colours: t = 0 gives `a`, 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return `#${[0, 1, 2].map(index => Math.round(channel(a, index) + (channel(b, index) - channel(a, index)) * t).toString(16).padStart(2, '0')).join('')}`;
}
/** A light-to-dark ramp of `count` shades around `hex` (the middle shade is `hex`). */
export function ramp(hex: string, count: number, middle = Math.floor(count / 2)): string[] {
  return Array.from({ length: count }, (_, index) => index < middle ? mix(hex, '#ffffff', (middle - index) / (middle + 1) * 0.92)
    : index > middle ? mix(hex, '#000000', (index - middle) / (count - middle) * 0.8) : hex.toLowerCase());
}
