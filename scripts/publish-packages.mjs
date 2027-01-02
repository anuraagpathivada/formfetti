// Packages that build the components the studio publishes to Pega (DX components run INSIDE Pega's portal), per Pega
// version. They follow Pega, not our runner:
//   - Cosmos: the dist-tag Pega publishes for the Infinity patch release we target (`npm view @pega/cosmos-react-core
//     dist-tags`: pega-25.1.3, pega-26.1.1). Cosmos is bundled into every component, so it should match the server.
//   - react, react-dom, styled-components, typescript, @types/*, pcore typedefs: the package.json Pega's own starter
//     project generates (@pega/custom-dx-components <version>, src/tasks/init/template/package.json.mustache),
//     resolved to exact versions so every build is the same.
//   - the builder: @pega/dx-component-builder-sdk of that release line.
// Pega's portal runs React 18 on 25.1 and 26.1. React 19 here once made a widget draw nothing (React error #31, live
// 2026-11-15); bundle-template.mjs refuses such a bundle. `npm run check:pega-versions` compares this file with
// Pega's starter template and dist-tags on npm and fails when they drift (e.g. a new Infinity patch).
// The runner (Run in Pega, Constellation preview) is Pega's standalone React SDK app and keeps its own versions.

export const pegaTargets = {
  25: { infinity: '25.1.3', starter: '25.1.11' },
  26: { infinity: '26.1.1', starter: '26.1.11' },
};

// Every Infinity patch of each release line the studio publishes for, with the Cosmos version Pega tagged for it
// (`npm view @pega/cosmos-react-core dist-tags`: pega-<patch>). People stay on the patch they installed, so a component
// is built with the Cosmos of the person's own server. Everything else (React 18, styled-components 5, TypeScript, the
// builder, Pega's lint) is the same for a whole release line. The line's `infinity` patch above is the base install;
// every other patch adds only the packages that differ from it (scripts/publish-lock.mjs, "patch overlays").
// `npm run check:pega-versions` reports a patch Pega tagged that is not listed here yet.
export const pegaPatches = {
  25: { '25.1.0': '8.4.3-2', '25.1.1': '8.8.2-26', '25.1.2': '8.15.2-33', '25.1.3': '8.21.9-37', '25.1.4': '8.34.5-14', '25.1.5': '8.38.7' },
  26: { '26.1.0': '9.5.5-8', '26.1.1': '9.25.1-38', '26.1.2': '9.48.3-8', '26.1.3': '9.49.2' },
};

/** The patches of a release line, oldest first. */
export const patchesOf = line => Object.keys(pegaPatches[line]);
/** The release line ('25' | '26') of a patch like '26.1.0', or null. */
export const lineOfPatch = patch => Object.keys(pegaPatches).find(line => Object.hasOwn(pegaPatches[line], patch)) ?? null;
/** Whether a patch is the base install of its line (no overlay). */
export const isBasePatch = patch => { const line = lineOfPatch(patch); return !!line && pegaTargets[line].infinity === patch; };

/** The publish packages for one patch: the line's list with every Cosmos package at that patch's version. */
export function patchPackages(line, patch) {
  const cosmos = pegaPatches[line][patch];
  if (!cosmos) throw new Error(`Unknown Pega patch ${patch} for ${line}.1`);
  return publishPackages[line].map(spec => spec.startsWith('@pega/cosmos-react-') ? `${spec.slice(0, spec.lastIndexOf('@'))}@${cosmos}` : spec);
}

export const publishPackages = {
  25: [
    '@pega/dx-component-builder-sdk@25.1.18',
    '@pega/cosmos-react-core@8.21.9-37', '@pega/cosmos-react-work@8.21.9-37', '@pega/cosmos-react-condition-builder@8.21.9-37',
    'react@18.3.1', 'react-dom@18.3.1', 'styled-components@5.3.11', 'typescript@5.5.4',
    '@pega/pcore-pconnect-typedefs@4.1.4', '@types/react@18.3.31', '@types/react-dom@18.3.7', '@types/styled-components@5.1.36',
    'react-is@18.3.1', // styled-components 5 accepts any react-is >= 16.8; keep it on React 18 like react itself
    'prettier@3.6.2', // the builder imports prettier without declaring it
  ],
  26: [
    '@pega/dx-component-builder-sdk@26.1.11',
    '@pega/cosmos-react-core@9.25.1-38', '@pega/cosmos-react-work@9.25.1-38', '@pega/cosmos-react-condition-builder@9.25.1-38', '@pega/cosmos-react-wss@9.25.1-38',
    'react@18.3.1', 'react-dom@18.3.1', 'styled-components@5.3.11', 'typescript@5.5.4',
    '@pega/pcore-pconnect-typedefs@5.1.1', '@types/react@18.3.31', '@types/react-dom@18.3.7', '@types/styled-components@5.1.36',
    'react-is@18.3.1', // styled-components 5 accepts any react-is >= 16.8; keep it on React 18 like react itself
    'prettier@3.6.2', // the builder imports prettier without declaring it
  ],
};
// Library mode (Pega's default and preferred way since DXCB 25.1.10): the components of a
// library are built together into one versioned library (shared chunks) by Pega's
// @pega/constellation-dx-components-build-utils, the build tool DXCB 26.1.12 (`@pega/custom-dx-components`) uses for
// `buildLib`. It needs its own tree: it brings Babel 8 and webpack 5.113, which clash with the standalone builder's
// Babel 7 when both share one node_modules (tried 2026-12-21). Cosmos is the Infinity patch's own (only the line's base
// patch for now); React and styled-components are the ones the studio's generated code is built and tested with.
// Lock: publish-locks/<line>-library (npm install --before three days ago, like the standalone lock).
export const libraryTargets = { 26: { patch: '26.1.1', dxcb: '26.1.12', buildUtils: '2.0.18' } };
export const libraryPackages = {
  26: [
    '@pega/constellation-dx-components-build-utils@2.0.18',
    '@pega/cosmos-react-core@9.25.1-38', '@pega/cosmos-react-work@9.25.1-38', '@pega/cosmos-react-condition-builder@9.25.1-38', '@pega/cosmos-react-wss@9.25.1-38',
    'react@18.3.1', 'react-dom@18.3.1', 'react-is@18.3.1', 'styled-components@5.3.11',
  ],
};
/** Whether library mode can build for this Pega patch (its Cosmos is the library tree's). */
export const libraryPatch = patch => Object.values(libraryTargets).some(target => target.patch === patch);

// Pega's publish lints every component before it bundles it (DXCB lintComponent, lintAction "block": any error or
// warning stops the publish) with the starter project's eslint.config.mjs and tsconfig.json (copied verbatim into
// .pega-vendor/lint/<v>/). These are the lint devDependencies of that starter's package.json, at the
// versions it names (the lower end of its ^ ranges: the oldest a Pega project can resolve, and the strictest seen, e.g.
// ESLint 9.27's no-shadow also reports function-type parameter names that later 9.x releases skip). Generated code must
// pass these and the newest releases in range; scripts/lint-dx.ts checks the first, npm run check:pega-versions the
// ranges. eslint-plugin-sonarjs 0.23 declares eslint <= 8 as a peer, so the lock installs with legacy peer
// dependencies, as the starter's own .npmrc does.
export const lintPackages = {
  25: ['eslint@9.27.0', 'typescript-eslint@8.32.1', 'eslint-plugin-sonarjs@0.23.0', 'eslint-plugin-import@2.31.0', 'eslint-plugin-react@7.37.5', 'eslint-plugin-react-hooks@5.2.0', '@pega/tsconfig@0.16.3'],
  26: ['eslint@9.27.0', 'typescript-eslint@8.44.1', 'eslint-plugin-sonarjs@0.23.0', 'eslint-plugin-import@2.31.0', 'eslint-plugin-react@7.37.5', 'eslint-plugin-react-hooks@5.2.0', '@pega/tsconfig@0.16.3'],
};
export const tailwindPackages = ['tailwindcss@4.3.3', '@tailwindcss/node@4.3.3'];
