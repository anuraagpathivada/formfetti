# Developing the studio

This page is for people who change the studio's code. To install and start it, follow
[Install on your computer](installing.md); you need nothing more for development.

Keep these ports: Pega's OAuth redirect and the message channels between the apps depend on them. Register
`http://localhost:3502/studio` (and `3503`) as redirect URIs of the public OAuth client (see
[Pega-side setup](pega-setup.md)). `npm run dev` starts only the studio; `npm run runner` / `npm run runner26` start one
runner. Press **Ctrl+C** once to stop everything.

## Project layout

| Folder | What is in it |
|---|---|
| `src/` | The studio (React 19, Vite): model (`studio.ts`), UI (`App.tsx`), Pega client, publishing, Set up, exports, checks |
| `src/runtime/` | The runtime shared by published templates, the runners and exported apps (`npm run sync:runtime` copies it) |
| `pega-runner/` | Pega's React SDK runners for Infinity 25.1 and 26.1 (`pega-runner/sdk26`), with the studio's additions in `src/studio` |
| `server/` | Functions for the hosted studio (publishing, runner tickets, the setup helper) |
| `supabase/` | Database schema and policies for accounts and teams |
| `scripts/` | Setup, checks, the docs site build, hosted builds |
| `docs/` | User and contributor documentation |

## Settings file

Optional: Connect, publishing and Run in Pega are set up in the studio's **Connect** window, not here. For the features
below, copy `.env.example` to `.env.local` (git-ignored) and fill in what you use:

| Variable | Needed for |
|---|---|
| `PEGA_SERVER` | Optional: the Pega server used when none is entered in **Connect** |
| `PEGA_AUTHORING_CLIENT_ID` | Set up in Pega and Explain the application: the client ID of an OAuth client for Pega's authoring tool ([Install, step 8](installing.md#step-8-optional-set-up-in-pega)) |
| `ANTHROPIC_API_KEY` | Optional: AI assist. You can also enter the key in the studio, which stores it in your operating system's keychain |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Optional: accounts and teams. Commented out in `.env.example`, so the studio runs in local mode and keeps everything in your browser; uncomment them only with a real Supabase project (any URL switches the studio to accounts and sign-in) |

Running on your own computer needs no studio sign-in (only your Pega sign-in): sign-in appears only when the Supabase
settings above are set. Designs are saved in the browser (localStorage) at http://127.0.0.1:5173, so stopping and
starting the studio keeps them; another address (localhost), another browser or clearing site data does not see them.
Every few minutes the studio also copies them, with case types and settings but never secrets, to `.studio-backups`
in the project: **Designs → Backups → Restore** brings them back.

## Pega's files: downloaded at setup, not in this repository

Some files the studio needs belong to Pega, under Pega's own licence (the Cosmos License: for use with Pegasystems
software only). This repository does not include them; `npm run setup` downloads them from Pega's npm packages:

| What | From (npm) | Where it goes | Used by |
|---|---|---|---|
| Pega's DX Component Builder, Cosmos, React 18 and the other publish packages, at Pega's versions | `@pega/dx-component-builder-sdk`, `@pega/cosmos-react-*` … (`scripts/publish-packages.mjs`) | `.publish-modules/<25\|26>/` | Publish to Pega, Export as DX component |
| Pega's starter lint config | `@pega/custom-dx-components` 25.1.11 and 26.1.11 | `.pega-vendor/lint/<25\|26>/` | Pega's lint before every publish; `verify:dx` |
| Pega's component check and PCore / PConnect catalog, with Pega's LICENSE | `@pega/custom-dx-components` 26.1.12 | `.pega-vendor/check/26/` | `verify:dx` |

`scripts/fetch-pega-vendor.mjs` checks each download against the sha512 pinned in the script and extracts only these
files, unchanged. Both folders are git-ignored: never commit them. Pega's Infinity Authoring tool and its skills are not
stored either: they are fetched when Set up runs.

## How the local studio differs

- **Saving:** designs live in this browser's storage instead of your account; a backup is written to
  `.studio-backups/` every 2 minutes (Designs → Backups restores one). Use **Import design / Save editable design** to
  move work between browsers.

  ![Designs → Backups: the studio's copies of this browser's designs, each with Restore](tutorial/f22-backups.jpg)
- **AI key:** kept in the operating system's secret store (macOS Keychain, Windows DPAPI) or `ANTHROPIC_API_KEY` in
  `.env.local`.
- **Publishing and Run in Pega** use the same code as online, on your computer instead of the studio's servers.
- **Constellation preview** needs the runner started (`npm start`).

## Check after a code change

```bash
npm run check          # tests + type check + build
npm run test:runner    # runner tests (25.1 and 26.1)
npm run verify:dx      # Pega's lint and component check, PCore catalog, bundles with Pega's builder (25.1, 26.1), CSP check
npm run verify:react   # installs real packages, type-checks and builds the exported apps
npm run audit:layout   # every template at desktop, tablet and mobile: nothing overflows
npm run check:publish-dialogs  # publish dialogs in a browser, Pega mocked (studio running: npm run dev)
```

Run them by hand before a pull request. The workflows in `.github/workflows/` (CI on Linux, a Windows run) do not cover `verify:dx`, `verify:react` or
`check:publish-dialogs` ([Architecture → Tests and validation](architecture.md#tests-and-validation)). Architecture, code map and
deployment: [Architecture](architecture.md); package versions: [Package versions and upgrades](version-policy.md).
