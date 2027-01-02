# Security

## Reporting a security problem

Please report security problems privately, not as a public issue: use the repository's **Report a vulnerability** button
(GitHub's private vulnerability reporting, under Security). Include the version or commit, what you did, and what you
saw; leave out your Pega server's address, credentials and any customer data. You will get an answer; please give time
for a fix before you publish details.

Formfetti runs in two ways:

- **Locally** (`npm start`): its servers listen on your machine only (127.0.0.1 / localhost) and talk to the Pega
  server you configure. Most of this page is about this setup.
- **Online** at https://formfetti.vercel.app, with the Pega runners on their own addresses
  (`formfetti-runner-25/26.vercel.app`). See [Online security](#online-security) below and
  [The online studio](hosted-studio.md).

## Secrets: where they live

| Secret | Where | Never |
|---|---|---|
| Studio OAuth client secret | Kept for the browser tab. With **Remember client secret** it is stored unencrypted in browser storage. | Sent anywhere but Pega's token endpoint; included in backups |
| Studio access token | In memory (a private field of the client) | Written to storage or logs |
| Passwords | Used once to get a token, then dropped | Stored |
| Runner (signed-in user) token | Inside the runner page (Pega's auth library). Recording as the signed-in user sends request descriptions to the runner, never the token. | Seen by the studio |
| Exported app token | `sessionStorage` of the tab after sign-in (or a development `VITE_PEGA_TOKEN` in `.env.local`) | Committed |
| Anthropic API key (local studio) | macOS Keychain / Windows DPAPI / private file, or `ANTHROPIC_API_KEY` in `.env.local` | Sent to the browser |
| Anthropic API key (online) | The person's own browser storage, unencrypted, until they remove it or sign out. Sent with each AI request to the studio's AI function, which uses it for that request only | Stored in the database, logged, in backups or downloads, readable by teammates |
| Figma access token (local studio) | The memory of the browser tab, until it is closed. Sent with each import to the studio's own server, which sends it to api.figma.com | Stored, logged, in backups |
| Runner ticket (online) | 256-bit random value, 12 hours. The database stores only its SHA-256; the runner keeps it in an `HttpOnly`, `Secure`, `SameSite=Strict`, host-only cookie | Readable by page scripts, left in the address bar, sent to Pega |
| Studio session (online) | Supabase session in the studio page's storage; sent to the studio's own functions as `x-studio-session` | Sent to Pega or to the runner |

TLS checking always stays on. The launcher uses the system certificate store (`--use-system-ca`) for corporate TLS
inspection.

## Online security

**Accounts and work**
- The studio page shows only sign-in until Supabase confirms a session; new accounts come from
  GitHub, and only with an address GitHub has verified (database hook); a
  password account needs an address the owner listed (for 30 days). Until someone accepts the current terms, the database
  does no work for them. What one person can store is limited, and new accounts stop before the database is full. Joining a team needs the owner's one-time invite code as well as
  the invited address; only the code's hash is stored and it cannot be read.
- Every read and write of designs, flows, components, versions, locks and teams is checked by the database itself
  (row-level security and security-definer functions), so one person or team cannot read or change another's work,
  even with hand-made requests. The pen test checks this as two people (`mallory`, `victim`): reading by id or with
  `or=` filters, history, emails, planting items, joining teams, raising roles, forging lock columns or revisions, and
  a token with a swapped user id. The browser test checks it through the studio (a third person sees nothing of a team).

**The database** (Supabase, Ireland): encrypted where it is stored (AES-256) and in transit (TLS), as Supabase states for
all its projects. Row-level security is on for every table. Passwords are kept as one-way hashes, tokens and invite codes
as SHA-256 only. Anthropic keys are not in it at all: they stay in each person's browser. Designs are not
encrypted a second time: whoever administers the project can read them, so keep real customer data out of them.

**Every server function** (Pega relay, runner relay, AI, publishing) accepts only:
- calls from its own page (`Sec-Fetch-Site: same-origin` and a matching `Origin`), never from other sites;
- a valid session (the studio) or a live runner ticket (the runner), checked with Supabase;
- the Pega server registered for that person (`https://`, a public host name, no IPs, ports or internal names, the
  name is resolved and private addresses refused, no redirects followed);
- Pega REST paths only (no `..`, encoded tricks or other hosts);
- a request budget per person or ticket (Pega relay 300/min, runner 600/min, AI 40 and publishing 20 per 10 minutes).
  The Pega relay's budget holds across every warm instance: each instance takes blocks of 25 calls from the database
  (`public.take_rate_limit`), which also refuses a disabled account at its next block. A checked session is trusted
  for 15 seconds without asking Supabase again, so a sign-out or a disabled account takes effect within that time.
  The runner's budget is per ticket and per instance (a ticket has no database session to count with).
- Not checked: whether the registered server really is Pega (any public `https://` host can be registered; only
  Pega-shaped REST paths are relayed to it). A probe at registration would need registration to move from the
  database function into a server function.

**Pega's components need a pass.** They are licensed for use with Pega software only, so an online runner serves none of
its files to a visitor: only a small page that asks the studio for a runner ticket, and the licence texts. The ticket
exists only for a signed-in person with a registered Pega server, and that server must answer like Pega. The runner then
sets a pass (`HttpOnly`, `Secure`, `Partitioned`, 12 hours; the same for everyone, new at every build). It opens the
runner's files and nothing else. A server that imitates Pega's answer on purpose would still get one.

**Runners** live on their own addresses, so Pega's scripts never run next to the studio's session. A runner trusts
only the online studio (messages, preview frames); only the studio may frame the preview page; nothing may frame the
runner itself.

**Prototype links** (Share): the link carries a random 256-bit token in its `#` part, so it never reaches a server
log; the database stores only its SHA-256. Without the token nothing is reachable: there is no way to list links, and
a guessed token opens nothing and takes no comments (pen-tested). Only the author lists, revokes and reads comments of
their links. Viewers' comments are plain text with limits (1000 characters, 300 per prototype, 30 a minute). Screens
are cleaned of scripts, event handlers, frames, forms and script URLs when they are built, stored and shown, and are
drawn in frames that cannot run scripts. Live security test 2026-11-17: 98 of 98 with each runner.

**Publishing** builds what a browser sends, so the files are untrusted. The file-name allow-list (no dot files or
build-tool configs) alone does not stop webpack running submitted code: a request such as
`import '!!./Helper.js!./data.txt'` names a loader, and webpack loads it inside the bundler (found in an audit,
2026-11-20, now closed). The bundler (`pega-runner/scripts/publish-guard.mjs`, used by `bundle-template.mjs` locally and
online) therefore checks in layers, each refusing that request on its own:

- **Sources, before anything is written or run:** every script file is parsed with TypeScript's compiler (syntax tree,
  not text patterns). Every `import`, `export … from`, `require`, `import()` and type import must be a plain string
  that is either `./<file>` or one of the packages the studio's generated code uses (react, styled-components,
  `@pega/cosmos-react-core`, the Pega typedefs, Storybook and Testing Library for the demo files). Refused: loader
  syntax (`!`), queries and fragments (`?`, `#`), absolute paths, URL schemes (`file:`, `node:`, `data:`), `..`,
  computed requests, `require.context`, `import.meta` (webpackContext, `new URL(…, import.meta.url)`),
  `__non_webpack_require__`, triple-slash references outside the component. Submitted CSS may not `@import`,
  `@plugin`, `@config`, `@reference`, `@source`, compose, or point `url()`/`image-set()` at anything but `data:`/`https:`.
- **Inside webpack:** a plugin on every compiler the builder creates refuses requests with `!` from scripts, any loader
  outside the builder's own packages, and any file outside the component folder or the packages (so `/proc/…` or
  another build's files cannot be read into a bundle). Loaders resolve only from the packages.
- **The build's surroundings:** the unpacked packages and studio CSS are made read-only before the first build, so a
  build cannot change what later publishes on the same instance load; each build has its own folder (also its HOME and
  TMPDIR), removed afterwards. Server paths are cut out of the log, error and lint report sent back.
- **Budgets:** 20 publishes an hour per person across all instances (`public.take_rate_limit`, with a per-instance
  guard first), one build per person and two per instance at a time.

The tests (`server/publish-guard.test.ts`) run the audit's proof of concept through the real bundler (refused before
webpack, the marker file is never written), check the webpack layer alone, and check every component kind the studio
generates still passes. JavaScript files (`.js`, `.jsx`, `.mjs`, `.cjs`) are refused outright (the studio generates
TypeScript only), and module requests inside JSDoc types are read too. Remaining limit: function environment
variables are set per Vercel project, so the publisher's process has them too (the bundler child
gets a scrubbed environment); the guards keep submitted code from running there. Moving the publishers into their own
Vercel project without that secret is open.

**Your own components online:** the publisher checks the files it is about to build: approved template packages and
React files (`Custom<id>.tsx`, exactly the approved code), the shipped runtime and contract byte-for-byte the
studio's, and no other file using the component contract. React code written straight into `index.tsx` cannot be told
apart from generated code without generating the template on the server; such code still cannot run on the server and
only reaches the Pega server of the person's own Pega sign-in, who could publish it with Pega's own tools. The space
whose approvals apply comes only from the design's item (`itemId`, checked against the database); a publish with your
own components and no item is refused (the browser's `teamId` alone is never trusted). The approval is therefore a
**workflow control** for teams (a draft does not reach Pega by mistake), not a security boundary: a person can approve
their own components in their personal space. The security boundaries are the bundler guards and the person's own
Pega sign-in.

**Relays** (studio `/pega`, runner `/pega`, the publisher's upload): the Pega server's name is resolved once, every
address must be public (private, loopback, link-local, carrier NAT, test and benchmark ranges, 6to4, NAT64, Teredo,
site-local, ULA, multicast, mapped/compatible forms; anything unreadable counts as private) and the connection goes to
that checked address, with TLS still checked against the real name. Answers are read up to 6 MB (1 MB for publish
answers) and refused beyond it, also after decompression. Relayed answers carry `Content-Security-Policy: sandbox`,
never `WWW-Authenticate`, and a `Location` only when it is a path. The runner relay's target (header or its
`pega-server-*` cookie) is used only when it is the account's registered server (`runnerTarget`). AI assist allows 60
calls an hour per person across instances. The daily keep-alive refuses every call unless `CRON_SECRET` is set and
matches (constant-time).

**Headers**: CSP (the studio runs only its own scripts, connects only to itself and Supabase), HSTS, `nosniff`, no
framing, CORS limited to each site's own address, no source maps shipped. The component sandbox loads pictures only
from `data:`/`blob:` and connects nowhere; its page sandboxes itself (`Content-Security-Policy: sandbox allow-scripts`, so
its origin is opaque even if something frames it without the sandbox attribute) and runs component code only with an
opaque origin. The studio and runner pages may frame only the studio, the runners, `blob:`/`data:` previews and the
opt-in live map (`frame-src`), so a component cannot carry data out by navigating its frame elsewhere. The runners (local and online) send a report-only script policy (own files, Pega's CDN `https://release.constellation.pega.com`, eval for
Pega's component loader, inline scripts by hash; `pega-runner/runner-policy.cjs`): the console lists every load it would stop. It is not enforced because Pega names its script hosts at sign-in (per server) and the person's Pega server is registered at runtime, while the online route headers are fixed at build time; the policy to enforce, written per runner ticket, is in that file.

**Online security test (2026-11-14):** `npm run pentest` against a local copy of everything (local database, studio,
runner): 179 of 179 checks passed, in sections web surface, Pega relay, database access rules, sign-in, online runner,
AI assist and publishing. Against the live sites, with no account and changing nothing: 88 of 88 for the studio with
each runner. Browser tests (`npm run test:cloud`, `scripts/e2e-runner.mjs`) passed too.

## Local server guards

- **Studio endpoints** (`/pega`, `/publish-template`, `/ai/*`, `/backup`, `/pega-authoring` and the `/runner-payload`
  POST) answer only the studio page itself. Each needs this install's **key** as an `HttpOnly`, `SameSite=Strict`
  cookie (`src/studio-token.ts`). The key is never in a page (another program could read a page); it is kept in
  `.studio-local/studio-key` (readable by your computer account only), and the studio prints a link with it when it
  starts (`npm run studio-link` prints it again). Opening that link once gives the browser the cookie and takes the
  key out of the address bar. Delete the file to issue a new key. On top of that they check:
  - the **Host** header (127.0.0.1:5173 or localhost:5173);
  - the **Origin** (the studio);
  - **Sec-Fetch-Site** (same-origin).

  A DNS-rebinding page, another website or another local dev server is refused with 403. `/publish-template` also
  requires the studio's Origin; `/ai` and `/backup` also require a custom header.
- **Runner proxies** (`/pega`, `/pega-token`, `/runner-log`) have the same guard for the runner's own origin. They only
  forward to `https://` servers.
- **Proxy hygiene:** the proxies forward an allow-list of headers (no cookies, Origin or Host) and never return
  Set-Cookie. Their error messages do not reveal network details.
- **File serving:** the studio dev server serves no cross-origin reads (`server.cors: false`). It hands out only the files its
  page loads (`src/dev-files.ts`); every other file in the folder answers 403, such as settings, backups, notes and exports.
- **Your own AI tool:** it can connect to a small server that the tool starts itself (`scripts/mcp.mjs`), on standard input and output:
  no port is opened. It reads only what you shared and what was made through it, takes names but never paths, follows no links,
  and saves only what passes the studio's checks. It has no connection to Pega. Limits of this, and what sharing sends:
  [What your AI tool can see](own-ai-tool.md#what-your-ai-tool-can-see).
- **A component under check** runs in a process of its own that can read the installed packages only, and cannot write or start
  programs. On a Mac the system keeps it off the network; Node does so from version 25. With an older Node on Windows or Linux, Node's
  network functions are taken away, which stops ordinary code but not code written to get around it.
- **Bundler:** the component bundler writes only component source files (`.tsx/.ts/.js/.json/.css/.svg/.html/.md`);
  dot files and build-tool configs such as `postcss.config.js` are rejected. File names alone do not stop webpack
  running code (a loader named in an import would): the same source and webpack guards as online apply (see
  Publishing above).
- **Runner links:** a runner link that does not come from the studio must be confirmed before it sets a Pega server or
  OAuth client. That includes the first one.

- **Message channels:** messages between the studio, runner and preview check their origin (and their source). The
  runner's DX bridge accepts only relative DX v2 paths with JSON bodies.
- **Generated code:** exports escape user text in markup and generated code. Imported component IDs are reduced to safe
  characters.

## Security test (2026-11-13)

A local test of the running studio and runners covered the dev-server endpoints, the message channels, injection into
every export, secrets handling, and the dependencies. Every request went to localhost only.

| Finding | Severity | Status |
|---|---|---|
| `/pega` proxy usable by a DNS-rebinding page to read internal hosts and local files | High | Fixed (Host/Origin guard); re-test answers 403 |
| `/publish-template` reachable the same way; a `postcss.config.js` in the files would run code | High | Fixed (guard + file-name allow-list) |
| Backups and the runner log readable by other localhost pages through Vite's file serving + CORS | Medium | Fixed (`fs.deny`, `cors: false`); re-test answers 403 |
| Runner proxies reachable by a rebinding page (https targets only) | Medium | Fixed (guard); re-test answers 403 |
| Unescaped component ID in the blueprint export | Low | Fixed |
| First-time runner link could set the sign-in server silently; log lines could contain newlines | Low | Fixed |
| Dependencies: studio 0 issues; runner high issues come from the pinned Pega SDK (tinymce, dompurify, lodash, react-router, postcss) | — | Follow Pega SDK updates |

The studio injection test covered 880 generated files with HTML, JSX, `${}`, `*/` and `</script>` payloads; none ended
up unescaped.

## Good practice

- Use a development Pega environment: recording and the workbench create and change real data.
- Leave **Remember client secret** off on shared machines.
- Never commit `.env.local`, tokens or secrets. Never disable TLS verification.
