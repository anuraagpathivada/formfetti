# Package versions and upgrades

Formfetti produces three kinds of code. Each kind runs in a different place, so each follows different
version rules.

| What | Where it runs | Versions follow | Where they are set |
|---|---|---|---|
| **1. Components published to Pega** (form templates, Fields, Widgets, DX component export) | Inside Pega's portal, next to Pega's own React and Cosmos | **Pega exactly** | `scripts/publish-packages.mjs`, locked in `publish-locks/<v>` (installed with `npm ci` for the local studio by `npm run setup` into `.publish-modules/`, and for the online publisher by `npm run build:hosted`) |
| **2. Apps we host or export as standalone apps** (the studio itself, the React app export, the app on a Pega backend) | Their own website; they talk to Pega only through the DX API | **Latest stable** | `package.json`, `src/react-export.ts`, `src/portal-export.ts` |
| **3. Pega React SDK apps** (the runner behind Run in Pega and the Constellation preview, the SDK starter export) | Standalone, built on Pega's React SDK | **Pega's React SDK release** for that Infinity version | `pega-runner/package.json` (25.1), `pega-runner/sdk26/package.json` (26.1) |

## 1. Components published to Pega

Pega loads a published component into its own page. The component brings its own copy of Cosmos, styled-components and
React's JSX runtime. It uses Pega's React (React 18 on Infinity 25.1 and 26.1). If these do not match what Pega expects,
the component can load and then draw nothing.

This happened once:
- The online 26.1 publisher bundled React 19's JSX runtime.
- Pega's React 18 refused the elements: "Minified React error #31, Objects are not valid as a React child".
- The published widget showed as blank space, with no message.

So the versions come from Pega, never from our runner:

| Package | Comes from | 25.1 (server 25.1.3) | 26.1 (server 26.1.1) |
|---|---|---|---|
| `@pega/cosmos-react-core`, `-work`, `-condition-builder` (`-wss` on 26.1) | The npm dist-tag Pega publishes for the person's exact Infinity patch (`npm view @pega/cosmos-react-core dist-tags`; table below) | 8.21.9-35 (`pega-25.1.3`, base) | 9.25.1-28 (`pega-26.1.1`, base) |
| `react`, `react-dom` | Pega's starter project (`@pega/custom-dx-components`, `src/tasks/init/template/package.json.mustache`) | 18.3.1 | 18.3.1 |
| `react-is` | Pinned by us to match React 18 (styled-components 5 accepts any version; npm would pick 19) | 18.3.1 | 18.3.1 |
| `styled-components` | Pega's starter project | 5.3.11 | 5.3.11 |
| `typescript`, `@types/react`, `@types/react-dom`, `@types/styled-components` | Pega's starter project | 5.5.4, 18.3.31, 18.3.7, 5.1.36 | 5.5.4, 18.3.31, 18.3.7, 5.1.36 |
| `@pega/pcore-pconnect-typedefs` | Pega's starter project | 4.1.4 | 5.1.1 |
| `@pega/dx-component-builder-sdk` | That Infinity release line | 25.1.18 | 26.1.11 |
| `eslint`, `typescript-eslint`, `eslint-plugin-sonarjs`, `-import`, `-react`, `-react-hooks`, `@pega/tsconfig` (the publish lint) | Pega's starter project, at the versions it names (the lower end of its `^` ranges); installed with legacy peer dependencies like the starter's own `.npmrc` | 9.27.0, 8.32.1, 0.23.0, 2.31.0, 7.37.5, 5.2.0, 0.16.3 | 9.27.0, 8.44.1, 0.23.0, 2.31.0, 7.37.5, 5.2.0, 0.16.3 |

**Every patch is supported.** People stay on the Pega patch they installed, so the person picks their exact version
under Connect to Pega and each component is built with the Cosmos Pega tagged for that patch (Cosmos is bundled into
the component; React and PCore come from Pega's portal):

| Release line | Patch → Cosmos |
|---|---|
| 25.1 | 25.1.0 → 8.4.3-2, 25.1.1 → 8.8.2-26, 25.1.2 → 8.15.2-33, **25.1.3 → 8.21.9-37** (base), 25.1.4 → 8.34.5-14, 25.1.5 → 8.38.7 |
| 26.1 | 26.1.0 → 9.5.5-8, **26.1.1 → 9.25.1-38** (base), 26.1.2 → 9.48.3-8, 26.1.3 → 9.49.2 |

Everything else in the table above is the same for the whole release line. How it is installed:
- `publish-locks/<line>/` locks the base patch; `publish-locks/<line>/patches/<patch>/` locks each other patch (the same
  list with that patch's Cosmos). `npm run lock:publish` writes them all.
- `npm run setup:publish` installs the base into `.publish-modules/<line>/node_modules` and, for each other patch, only
  the packages that differ from the base (Cosmos and what it brings) into `.publish-modules/<line>/patches/<patch>/node_modules`
  (about 36 MB per 25.1 patch; 26.1.2 is ~240 MB because its Cosmos brings a PDF viewer with fonts).
- A publish for such a patch gets a workspace whose `node_modules` links the patch's own packages and the base install
  for the rest (`server/publish-workspace.ts`); Node, webpack and TypeScript find an overlay package's own dependencies
  in the overlay first and then, walking up, in the base. The bundler checks it resolved exactly that patch's Cosmos
  (`BUNDLE_COSMOS`).
- Online, each publisher function ships one small pack per patch (`patches/<patch>.pack.gz`) and unpacks it on first use;
  idle patches are removed first, so /tmp (512 MB) never holds more than needed.
- Settings saved before patches were offered use the base patch (25.1.3 / 26.1.1), the ones verified live.

The lint uses the starter's own `eslint.config.mjs` and `tsconfig.json`, downloaded unchanged
into `.pega-vendor/lint/<25|26>/` by `scripts/fetch-pega-vendor.mjs` (`npm run check:pega-versions` compares them with the published starter). The
lower end of the ranges is used because it is what a Pega project may still resolve and it reported more than the newest
releases in range (ESLint 9.27's `no-shadow` also flags function-type parameter names); the generated code was checked
against both.

**Checks:**
- `npm run check:pega-versions` compares `scripts/publish-packages.mjs` with Pega's starter template and Cosmos dist-tags on
  npm. It fails if a Cosmos package differs from the patch tag, or if another package is outside the starter's range
  (`react-is` is ours and not compared). It checks every listed patch against its own tag and fails when Pega has tagged
  a patch the studio does not offer yet.
- `npm run verify:patches` lints every component kind (59) with Pega's config and bundles each verify:dx package (12)
  with every patch's own Cosmos.
- The bundler (`pega-runner/scripts/bundle-template.mjs`) refuses to build if the component would use a React other than 18.
- `node --experimental-strip-types scripts/verify-publish-hosted.ts 25|26` builds one of each component type (Field,
  form template, Widget, bound form, bound widget) with these packages.
- `node scripts/verify-publish-linux.mjs` does the same in a Linux container shaped like the online servers.
- `node --experimental-strip-types scripts/verify-publish-local.ts 25|26` runs the local studio's bundling path
  (`.publish-modules`, temporary workspace, cleanup); CI runs it on Ubuntu and Windows.
- `npm run verify:dx` first runs `npm run lint:dx` (every kind of component the studio publishes, `scripts/dx-samples.ts`,
  linted with Pega's starter config for 25.1 and 26.1; any error or warning fails), then bundles one of each component
  type exactly as Publish to Pega does (Pega's config check and lint first, both blocking) and runs its generated demo
  tests in Jest. It also checks that a lint finding and an invalid `config.json` stop the bundle.

**Which patch a server runs.** Connect to Pega asks Pega, read-only: first the bootstrap configuration
(`data_views/D_pxBootstrapConfig`), whose static content address names the Constellation build the server's own portals
load (`…/26.1.1-105720/react/prod/`), then the session details (`D_pxSessionDetails`). The first answer preselects the
patch (`src/pega-detect.ts`, remembered per server in this browser); the person can still change it. On 26.1.1
only the bootstrap configuration named the patch. The runner is not a source: `PCore.getPCoreVersion()`
there is the React SDK's bundled Constellation (it said 26.1.0 against the 26.1.1 server).

**Features that need a newer patch** (`src/pega-requirements.ts`; check `pega-version` blocks publishing to an older
server, with a quick fix):

| Feature | Needs | Pega's piece |
| --- | --- | --- |
| Barcode / QR scan field (input Type *scan*) | Infinity 26.1.1 | Cosmos `Scanner` |
| Voice input on a text area | Infinity 25.1.2 | Cosmos `SpeechToTextButton` + `useSpeechRecognition` |
| Rewrite with AI on a text area | Infinity 26.1.0 | Cosmos `AIRewrite` + `PCore.getGenAIUtils().rewriteText` |
| Inline edit (component) | Infinity 26.1.0 | Cosmos `InlineEdit` (Submit writes the bound properties with `updateFieldValue`) |
| Classification marking (component) | Infinity 26.1.0 | Cosmos `ClassificationMarking` |
| Case preview, *Opens in Pega's preview panel* | Infinity 26.1.0 | Cosmos `PreviewPanel` |
| Related content (component) | Infinity 26.1.2 | Cosmos `RelatedContentPanel` |

Whole components that need a newer patch are greyed out in the Components panel when the connected server is older
(they show the version they need either way). Published templates embed them as Pega's own components
(`src/pega-cosmos.ts`); the Constellation preview draws them with Pega's components where the runner's Cosmos has them.
AI Rewrite (26.1.0) is not offered: it needs a GenAI service to call, which Pega exposes to its own fields only.

These fields are always drawn by the published template, also in *Pega fields* mode, because Pega's own field has no
camera or microphone button. `npm run verify:patches` builds them on every patch that meets the rule and checks they are
refused on the others.

**When Pega releases a new patch** (`npm run check:pega-versions` reports it):
1. Add it to `pegaPatches` in `scripts/publish-packages.mjs` and `src/pega.ts` with the Cosmos version of its
   `pega-<patch>` tag (a test keeps the two lists equal).
2. Run `npm run lock:publish`, `npm run setup:publish`, then `npm run verify:patches -- <patch>`. Commit the new lock.
3. Run `npm run build:hosted` and deploy.
Existing patches stay; nobody has to upgrade. Moving the *base* patch of a line (`pegaTargets`) is only worth it when
most people have moved, since every other patch is stored as a difference from it.

**When a vulnerability is reported in this group:**
- **Build-only tools** (TypeScript, webpack, the component builder) run only on the build server and never reach Pega or
  the browser. Low risk: update within Pega's allowed range.
- **Code bundled into the component** (Cosmos, styled-components, React's JSX runtime) runs in the user's browser:
  1. If Pega has tagged a patch with the fix, move to it.
  2. Otherwise, pin the vulnerable *transitive* package to a fixed version within the same major (npm `overrides`), then
     run the checks above.
  3. If only a new major version fixes it, report it to Pega and record the exception. Do not take a major upgrade on our
     own; it can break the component inside Pega.
- Pega's own React and Cosmos in the portal are patched by upgrading the Pega server.

## 2. Apps we host or export

These never run inside Pega, so they use the latest stable versions. Handle vulnerabilities normally (`npm audit`,
upgrade, run `npm run check`). The studio uses React 19.

The React app export and the app on a Pega backend generate:
- React 19 with Vite 8 and TypeScript 7;
- MUI 9, Ant Design 6, Mantine 9, Fluent UI 9, Carbon 11 (`@carbon/react` 1.120), React Bootstrap 2 and shadcn 4.

`npm run verify:react` installs those real packages, then type-checks and builds an app containing every component in every library.

## 3. Pega React SDK apps

The runner is Pega's React SDK sample app with studio additions. It follows the SDK release for each Infinity version:
- 25.1: `@pega/react-sdk-components` 25.1.x with React 18 and Cosmos 8;
- 26.1: SDK 26.1.10 with React 19, Cosmos 9 and constellationjs 26.1. The 26.1 SDK allows React 18 or 19.

Upgrade when Pega ships a new SDK patch, within the ranges the SDK declares. Then run `npm run test:runner` and Run in
Pega on a real case.

## Automation

- **CI** runs `npm run check:pega-versions` on pushes to `main` and on pull requests (Ubuntu job). It fails if the publisher's packages differ from Pega's recommendation for the targeted patch.
- **Dependabot** (`.github/dependabot.yml`):
  - opens weekly update PRs for the studio;
  - opens update PRs for the runners, without major jumps of Pega's packages or React;
  - never touches the publisher's packages, which are pinned in `scripts/publish-packages.mjs`.
- **Security alerts** for all `package.json` files come from GitHub (Dependabot alerts). Decide on each one using the group rules above.
