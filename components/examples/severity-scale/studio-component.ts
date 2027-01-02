export interface StudioComponentProps {
  /** The values designers set in Properties (by setting key). */
  settings: Record<string, string | number | boolean>;
  /** The bound Pega property's value (the first "Pega property" setting), if any. */
  value?: unknown;
  /** Writes the bound property (published templates: updateFieldValue). */
  set?: (next: unknown) => void;
  /** Every "Pega property" setting's value from the case, by setting key (read-only; value and set are the first one's). */
  values?: Record<string, unknown>;
  /** The design's theme colours (hex), also available as CSS variables var(--studio-primary) …. */
  theme: Record<string, string>;
}
