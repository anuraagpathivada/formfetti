# Architecture

## The three apps

```
 Browser                                            Your machine (dev servers)                 Pega Infinity
┌────────────────────────────┐   fetch /pega/*    ┌──────────────────────────────┐   HTTPS   ┌───────────────┐
│ Studio  127.0.0.1:5173     │ ─────────────────▶ │ Vite: /pega proxy            │ ────────▶ │ DX API v2     │
│ React 19 + Vite            │   /publish-template│      /publish-template ─▶ DXCB bundler ─▶ │ publish_comp. │
│                            │   /ai, /backup     │      /ai (Claude API), /backup│          │ OAuth2        │
└──────┬──────────▲──────────┘                    └──────────────────────────────┘           └───────▲───────┘
       │postMessage│ (design, templates, DX requests ⇄ responses)                                       │
┌──────▼──────────┴──────────┐   fetch /pega/*    ┌──────────────────────────────┐   HTTPS           │
│ Runner localhost:3502/3503 │ ─────────────────▶ │ webpack: /pega, /pega-token  │ ──────────────────┘
│ Pega React SDK 25.1 / 26.1 │                    │ proxies                      │
└────────────────────────────┘                    └──────────────────────────────┘
```

- **Studio:**
  - the designer (`src/App.tsx`), the domain model (`src/studio.ts`) and the exporters;
  - the DX client (`src/pega.ts`, `src/dx-api.ts`);
  - the case flows (`src/flow.ts`, `src/FlowEditor.tsx`).
- **Runner:** the official `pegasystems/react-sdk`, plus `pega-runner/src/studio/*`:
  - hybrid fields;
  - the theme from the design;
  - studio-published templates (`StudioTemplate.tsx`);
  - the Constellation preview page;
  - the **DX bridge** (`dx-bridge.ts`) that records as the signed-in user.
- **Proxies:** both dev servers proxy Pega to avoid CORS, and guard their endpoints (see [Security](security.md)).

## Online (Vercel + Supabase)

```
 Browser                                   Vercel (studio project)                        Pega Infinity
┌──────────────────────────────┐  /pega/*            ┌────────────────────────────────┐    ┌───────────────┐
│ Studio                       │ ──────────────────▶ │ pega-function   (relay)        │ ─▶ │ DX API v2     │
│ constellation-studio         │  /ai/*              │ ai-function     (Claude API)   │    │ OAuth2        │
│ .vercel.app                  │  /publish-template/ │ publish-25/26   (DXCB builder) │ ─▶ │ publish_comp. │
└──────┬──────────▲────────────┘                     └───────────────┬────────────────┘    └───────▲───────┘
       │ window + │ postMessage                                     │ session checks, RPCs        │
       │ #ticket  │ (preview frame, DX bridge)                       ▼                             │
┌──────▼──────────┴────────────┐  /pega/*, /pega-token  ┌──────────────────────────┐ ┌──────────────┐ │
│ Runner (React SDK 25.1/26.1) │ ─────────────────────▶ │ runner-function (relay)  │─┤ Supabase      │ │
│ formfetti-runner-25/26       │  /runner-session,      │ ticket cookie, design    │ │ auth, RLS,    │ │
│ .vercel.app                  │  /runner-payload       └────────────┬─────────────┘ │ tickets, keys │ │
└──────────────────────────────┘                                     └───────────────┴──────────────┘─┘
```

- **Studio** (`npm run build:hosted` → `scripts/build-hosted.mjs`): the same app built with `VITE_HOSTED=1`, behind a
  sign-in gate (`src/HostedGate.tsx`), with functions in `server/`: `pega-function.ts` (relay), `ai-function.ts`
  (AI; each person's key comes from their browser, `src/ai-key-browser.ts`), `publish-function.ts` (one per Pega version; the
  builder's packages ship as one pack, `server/pack.ts`, unpacked into `/tmp` on first use; the packages and their
  versions are Pega's recommended ones from `scripts/publish-packages.mjs`, see [version-policy.md](version-policy.md)),
  `local-only-function.ts`, `keepalive-function.ts` (a daily call that keeps a free Supabase project from pausing) and
  `health-function.ts`.
- **Runners** (`scripts/build-runner-hosted.mjs 25|26`): the runner built with `--env hosted`, trusting only the online
  studio (`pega-runner/src/studio/origins.ts`), with `server/runner-function.ts` for the ticket session, the design
  pickup and the relay.
- **Database** (`supabase/migrations/`): teams, items, locks, versions, sign-up with GitHub (hook: verified address) or a password for listed addresses (`signup_allowed`; owner tools `npm run accounts`), `pega_servers`,
  `runner_tickets` + `runner_payloads`, `studio_limits`, the component library, design kits, problem reports (feedback),
  prototype links and comments, rate limits, the audit log, browser error reports and terms acceptance (with its
  history). Tests: `npm run test:db`.
- **Checks:** `npm run pentest` (add `--runner <url>`, or `--live <studio url>`), `npm run test:cloud`,
  `scripts/e2e-runner.mjs`, `scripts/verify-publish-hosted.ts 25|26`, `scripts/verify-publish-linux.mjs`,
  `npm run check:pega-versions`, `scripts/verify-publish-local.ts` (local bundling path, also on Windows in CI).

## Code map (studio)

| File | Role |
|---|---|
| `src/studio.ts` | Model (`Design`, `StudioNode`), validation (`parseDesign`), blueprint/SDK exporters, FORM template generator |
| `src/App.tsx` | The whole studio UI |
| `src/pega.ts` | `PegaClient` (auth, `requestRaw`, token renewal), `parseFields`, `toContent`, error descriptions, `runnerLaunch`, `publishProblem` |
| `src/dx-api.ts` | `DxApi` over any transport with `requestRaw`; `dxEndpoints` catalogue; data view normalisation |
| `src/pega-proxy.ts` | Proxy header allow-lists and the `fromStudio` request guard |
| `src/runner-bridge.ts` | `RunnerTransport` (DX calls through the runner window) and `connectRunner` |
| `src/flow.ts` / `src/FlowEditor.tsx` | Case flows, recorder helpers (`syncStages`, `stopReason`, `automaticEvents`…) and UI |
| `src/flow-export.ts` / `src/portal-export.ts` | App on a Pega backend (portal, sign-in, screens) |
| `src/react-export.ts` | React app export for 8 libraries |
| `src/pega-dx.ts`, `src/pega-fields.ts`, `src/pega-data.ts`, `src/pega-components.ts` | DX component export, embedded fields, live data, companions |
| `src/data-source.ts`, `src/runtime/StudioData.tsx` | Data binding model and the shared runtime (copied to the runner by `npm run sync:runtime`) |
| `src/guidelines.ts` | Pega guideline checks |
| `src/rules.ts`, `src/RulesEditor.tsx` | Rules that depend on other fields (one evaluator, copied to exports, templates and the runner) |
| `src/evidence*.ts`, `src/EvidencePanel.tsx`, `pega-runner/src/studio/evidence-page.ts` | Test this screen: four states drawn by the runner's preview page, judged in the studio, kept per release (IndexedDB) |
| `src/a11y.ts`, `src/a11y-run.ts`, `scripts/audit-a11y.ts` | Accessibility audit with axe-core (studio, runner preview, command line) |
| `src/prototype*.ts`, `src/ShareDialog.tsx`, `prototype.html` | Clickable prototypes: files, private links and their viewer page |
| `src/pega-theme.ts` | Design kit → Pega theme (Cosmos theme overrides) |
| `src/pega-authoring.ts`, `src/pega-setup.ts`, `src/authoring-server.ts`, `src/PegaSetup.tsx` | Set up in Pega: view/condition/validate-rule builders, the step sequence, the local server running Pega's Infinity Authoring tool, the Publish dialog step |
| `src/pega-overview.ts`, `src/PegaOverview.tsx` | Explain the Pega application (read-only overview through Pega's authoring tool) |
| `src/ai-look.ts` | "Looks AI-made" checks (adapted from unslop, CC BY 4.0) |
| `src/style.ts`, `src/interaction.ts`, `src/themes.ts` | Style, interaction, themes |
| `src/ai-design.ts`, `src/ai-server.ts`, `src/secret-store.ts` | AI assist |
| `src/backup.ts`, `src/backup-server.ts` | Backups |
| `src/pega-support.ts`, `src/PartLevel.tsx` | The level of every part (Pega, Custom, App only, Mockup) in the palette, the inspector and the publish dialogs |
| `src/publish-kinds.ts`, `src/PublishTemplate.tsx`, `src/DxExport.tsx` | What a selection publishes as and why, publishing modes, the publish dialogs and their result lines |
| `src/pega-static.ts`, `src/pega-configuration.ts` | Static parts drawn in the page (no frames, no inline styles) and Cosmos's configuration wrapper for published components |
| `src/pega-cosmos.ts`, `src/pega-requirements.ts`, `src/pega-detect.ts` | Pega's 26.1 Cosmos pieces in templates, what a design needs from the server's version, and reading the server's exact patch |
| `src/pega-bound-display.ts`, `src/record-source.ts` | Display parts bound to a case property; layouts showing one record |
| `src/rich.ts`, `src/ClickTarget.tsx` | Option schemas and markup of the rich components; Behaviour → When clicked |
| `src/custom-components.ts`, `src/component-library.ts` | Your own components and the library's team rules |
| `src/design-kits.ts`, `src/pega-theme-push.ts`, `src/pega-font-package.ts` | Design kits; Push to a theme rule; Font package for Pega |
| `src/cloud.ts`, `src/sync.ts`, `src/Account.tsx` | Accounts, spaces and teams on Supabase, background sync, the Account dialog |
| `src/authoring-rules.ts`, `src/ai-grounding.ts` | The allowed calls of Pega's authoring tool; the AI grounded in Pega's skills |
| `src/studio-token.ts` | Install key (HttpOnly cookie from the printed link) required by the local studio's endpoints |
| `server/setup-helper.ts` | The setup helper: Pega's authoring tool on the person's computer for the online studio |
| `scripts/fetch-pega-vendor.mjs` | Downloads Pega's lint config, component check and PCore catalog at setup (`.pega-vendor/`) |
| `vite.config.ts` | Dev middlewares (proxy, publish, AI, backups), watch and file-serving rules |

## How a recording as the signed-in user works

1. The studio opens (or reuses) the runner window by name and pings it until the runner says `studio-dx-ready`, which
   happens once Pega is ready and the user is signed in.
2. `DxApi` runs on `RunnerTransport`. Each call becomes a `studio-dx-request` message (method, relative path, JSON body,
   If-Match).
3. The runner's bridge checks the origin and the path, then calls Pega through its own signed-in REST client. It answers
   with status, data and eTag.
4. The recorder works the same as with the studio operator. Only the "who" and the stop wording differ.

## Tests and validation

| Command | Covers |
|---|---|
| `npm test` | Studio unit tests: model, exporters, Pega client, DX API, flows, checks, AI, backups, security guards |
| `npm run check` | Tests + `tsc -b` + Vite build |
| `npm run test:runner` | Runner tests on both SDK versions (fields, theme, templates, preview, DX bridge, config) |
| `npm run verify:dx` | Pega's lint on generated components (`lint-dx.ts`), Pega's component check (`check-components.ts --strict`), `check:pcore-catalog`, then bundles one DX component of each type as Publish to Pega does (Pega's locked packages, 25.1 and 26.1) and runs their generated tests, then `check:csp` |
| `npm run verify:react` | Installs packages, type-checks and builds the React app and the case flow (portal) app |
| `npm run audit:layout` | Renders every template at three sizes and checks nothing overflows |
| `npm run check:pega-versions` | The publish packages match Pega's versions (starter project and Cosmos per patch) |
| `npm run check:pcore-catalog`, `npm run check:components`, `npm run check:csp` | Every PCore / PConnect call is in Pega's catalog; Pega's component check; published parts under a strict content security policy |
| `npm run test:db`, `npm run test:cloud`, `npm run pentest` | Database rules (local Supabase), browser tests of the online studio, the security test |
| `npm run verify:patches`, `npm run audit:a11y`, `npm run check:pega-skills` | Pega's lint and a bundle for every Pega patch (not only the base one); the accessibility audit; Set up's rule payloads against the examples in Pega's authoring skills |
| `npm run check:publish-dialogs` | Opens the publish dialogs (with Also publish as…) in a browser against the running studio, every Pega call mocked; screenshots in `.publish-dialogs/`. Start the studio first (`npm run dev`) |

The repository has two workflows: `.github/workflows/ci.yml` (check, audit:layout, a start smoke test,
check:pega-versions, the local publish path, both runner builds with their tests, and the database tests; docs-only
pushes skip it) and `.github/workflows/windows.yml` (check, runner tests, DPAPI, start smoke test; weekly, on demand and
when Windows-sensitive files change). GitHub Actions are switched off for this repository to save minutes, so run the
checks by hand before every push; `verify:dx`, `verify:react` and `check:publish-dialogs` are never in CI.

To regenerate the endpoint reference: `node --experimental-strip-types scripts/docs-endpoints.ts > docs/dx-api-endpoints.md`.
