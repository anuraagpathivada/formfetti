// Cosmos's withConfiguration, without its default font loading. Pega's builder bundles Cosmos into every component
// (only PCore is shared), so a component's own Configuration is the first on its copy of Cosmos and would add a Google
// Fonts stylesheet inside Pega, which Pega's strict content security policy blocks (scripts/csp-check.ts). The app's
// fonts come from Pega's theme (or the font package, src/pega-font-package.ts) instead. No imports: used by every
// generator of components published into Pega.

/** The component file's default export: `name` wrapped in a Configuration that loads no outside fonts. */
export const configuredExport = (name: string) => `function ${name}Configured(props: Parameters<typeof ${name}>[0]) {
  return <Configuration disableDefaultFontLoading><${name} {...props} /></Configuration>;
}

export default ${name}Configured;`;
