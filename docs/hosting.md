# Hosting the studio elsewhere

To run it on your own computer, follow [Install on your computer](installing.md). This page is for the other ways: on a
remote machine, online for a team, or in Docker. Pick by **who uses it** and **where your Pega server is**: the studio,
its runners and Pega's authoring tool call your Pega server, so they must reach it on the network.

| Way | For | Tested |
|---|---|---|
| [1. On a remote machine, reached through SSH](#1-on-a-remote-machine-ec2-or-any-vm-reached-through-ssh) | One person; Pega reachable only from that machine, or no install on your laptop | Same software as the normal install; the SSH set-up itself is not tested on EC2 |
| [2. Online on Vercel and Supabase](#2-online-on-vercel-and-supabase) | A team: accounts, teams, shared designs, nothing to install | Yes: the author's online copy ran this way (offline for now) |
| [3. Online on your own server](#3-online-on-your-own-server-ec2-any-vm) | A team, on infrastructure you run | Partly: passes the security tests locally; not yet run as a production service |
| [Docker and Kubernetes (EKS)](#docker-and-kubernetes-eks) | Containers | Docker for one person: available (`docker/`); for a team: planned |

Whatever you choose, Pega's own packages (component builder, Cosmos, the ConstellationJS engine) are downloaded from
Pega's npm by your own install, never shipped with the studio<!-- repo-only --> ([details](developing.md#pegas-files-downloaded-at-setup-not-in-this-repository))<!-- /repo-only -->.
Pega itself (your Pega Infinity server) is never part of any of these: you connect to your own.

## 1. On a remote machine (EC2 or any VM), reached through SSH

Use this when your Pega server is only reachable from inside a network (a VPC, a VPN) where a machine of yours runs, or
when you do not want Node and Java on your laptop. It is the [normal install](installing.md) on another machine: **one person**, and the studio's
servers stay on that machine's loopback address. **Never open ports 5173, 3502, 3503 or 8888 to the network**: the local
studio is a development tool with a relay to Pega, not a hardened shared service. You reach it through an SSH tunnel, so
your browser still talks to `localhost` and the OAuth redirect URIs of the normal install work unchanged.

**The machine** (EC2 example): Ubuntu 24.04 LTS, at least 2 vCPUs and 8 GB memory (t3.large or larger; the two runners
and publishing build JavaScript bundles), 30 GB disk. Security group: **inbound SSH (22) only**, from your address.
Outbound: HTTPS to npmjs.org, to your Pega server, and to api.anthropic.com if you use AI assist.

```bash
# On the machine
sudo apt-get update && sudo apt-get install -y git openjdk-17-jre-headless
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - && sudo apt-get install -y nodejs
git clone https://github.com/anuraagpathivada/formfetti.git && cd formfetti
npm run setup
cp .env.example .env.local && nano .env.local    # PEGA_SERVER, PEGA_AUTHORING_CLIENT_ID
npm start                                         # keep it running (tmux or screen)
```

```bash
# On your computer: forward the studio, both runners and the authoring tool's sign-in callback
ssh -N -L 5173:127.0.0.1:5173 -L 3502:127.0.0.1:3502 -L 3503:127.0.0.1:3503 -L 8888:127.0.0.1:8888 ubuntu@<machine>
```

Then, on your computer, open the link the studio printed on the machine (`npm run studio-link` there prints it
again). The browser keeps the designs, so they live on your computer, not on the machine. AI assist keeps its key in a
file only you can read on the machine (`~/.config/constellation-studio`), or use `ANTHROPIC_API_KEY` in `.env.local`.

## 2. Online on Vercel and Supabase

How the author's online copy ran: four Vercel projects (the studio, the publisher and two runners; static files and
Node functions), and Supabase for sign-in, teams, designs and the audit log. The **publisher** is the part that builds
and sends components for Publish to Pega. It has its own project, apart from the
studio's own settings; the studio forwards `/publish-template` to it, so the browser only ever talks to the
studio's address. Pega's authoring tool cannot run there (it needs
Java and your Pega sign-in on your computer): people install the small **setup helper** on their own computer for Set up
in Pega, and start it with `PEGA_AUTHORING_CLIENT_ID` set to the client ID of their Pega's OAuth client for the
authoring tool ([The setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega)).

1. **Supabase:** create a project. Apply the schema: `npx supabase link --project-ref <ref>` then
   `npx supabase db push`. Then [set up how people sign in](#other-ways-to-sign-in-microsoft-google-sso). Note the project
   URL and publishable key (never the service-role key).
2. **Four Vercel projects** (studio, publisher, runner 25, runner 26), each with its own address. Environment
   variables:

   | Project | Variables |
   |---|---|
   | Studio | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CRON_SECRET` (for the daily keep-alive), `STUDIO_ORIGIN` (the studio's own address, recommended: the functions then accept calls only from that origin instead of comparing it with the Host header), optionally `STUDIO_VERSION` (shown by `/api/health`) |
   | Publisher | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `STUDIO_ORIGIN` (the studio's address: the only origin it answers). Nothing else |
   | Runners | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `RUNNER_ORIGIN` (the runner's own address) |

3. **Build and deploy** from a clone with `npm run setup` done (the builds bundle Pega's packages for Linux). With
   `PUBLISHER_ORIGIN` set, `npm run build:hosted` writes the publish functions to `.vercel-publisher` instead of the
   studio's own output. **Deploy the publisher first**, so the studio never forwards to a publisher that is not there:

   ```bash
   export STUDIO_ORIGIN=https://<studio> PUBLISHER_ORIGIN=https://<publisher>
   export RUNNER_25_ORIGIN=https://<runner-25> RUNNER_26_ORIGIN=https://<runner-26>
   VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… npm run build:hosted
   (cd .vercel-publisher && VERCEL_ORG_ID=<team> VERCEL_PROJECT_ID=<publisher project> npx vercel deploy --prebuilt --prod)
   VERCEL_ORG_ID=<team> VERCEL_PROJECT_ID=<studio project> npx vercel deploy --prebuilt --prod
   for v in 25 26; do
     RUNNER_ORIGIN=https://<runner-$v> node scripts/build-runner-hosted.mjs $v
     (cd .vercel-runner-$v && VERCEL_ORG_ID=<team> VERCEL_PROJECT_ID=<runner-$v project> npx vercel deploy --prebuilt --prod)
   done
   ```

   There is **no limit** on the number of designs or case types unless you set one in the `studio_limits` table. The same
   table limits the space one person can use (50 MB) and stops new accounts when the database reaches 350 MB: change these
   numbers to fit your Supabase plan. A studio on your own computer or a remote machine has no accounts at all.

   The runners serve Pega's components only to people with a registered Pega server ([Online security](security.md#online-security)).
   Runner deployments made before 31 December 2026 do not have this lock and keep their own addresses: delete them in
   Vercel after you deploy. A browser that refuses cookies in frames shows the studio's own preview instead.

4. **Pega:** add `https://<runner-25>/studio` and `https://<runner-26>/studio` as redirect URIs of the runner's public
   OAuth client.

The documentation site is optional: `npm run build:docs`, then deploy `.vercel-docs` the same way. Set
`DOCS_PRIVATE_TERMS` (your Pega host's name, people's names, `|`-separated) so the build covers them in screenshots and
refuses pages that contain them.

### Other ways to sign in (Microsoft, Google, SSO)

This is for options 2 and 3. You decide who may sign in to your studio. The sign-in page shows only the methods you switch on
in the Supabase dashboard, under **Authentication → Sign In / Providers**.

> **Keep "Confirm email" on** (Sign In / Providers → Email) before you switch on any provider. With it off, Supabase links a
> sign-in to an existing account even when the provider did not verify the address. Someone could then enter another person's
> account.

Every provider asks for a callback address. It is `https://<project>.supabase.co/auth/v1/callback`.

**Who gets a new account:**

- **GitHub:** anyone whose email address GitHub has verified. With GitHub on, the page shows no password form.
- **Email and password:** only the addresses you list with `npm run accounts -- allow <email>`. A listing lasts 30 days.
- **Microsoft, Google and SSO:** also only listed addresses, until you add a line for the provider to the database rule
  `hook_before_user_created`.

**GitHub**

1. In GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**. Homepage: your studio's address. Callback: the
   address above.
2. In Supabase, open **GitHub**, switch it on and enter the client ID and secret.

**Microsoft (Entra ID)**

1. In the Azure portal: **App registrations → New registration**. Choose "Accounts in any organizational directory", and the
   callback as redirect URI (Web). Create a client secret.
2. In Supabase, open **Azure**, switch it on and enter the client ID and secret. Leave the tenant URL empty for any company, or enter
   `https://login.microsoftonline.com/<tenant-id>` for one company.

**Google**

1. In Google Cloud: **APIs & Services → Credentials → OAuth client ID** (Web application), with the callback as redirect URI.
   Fill in the consent screen with your studio's name and the links to your terms and privacy notice.
2. In Supabase, open **Google**, switch it on and enter the client ID and secret.

**SAML SSO for a company** (Okta, Entra, Ping, ADFS). This needs Supabase's Pro plan, which bills per monthly SSO user.

1. In Supabase, turn on **SAML 2.0**.
2. Add the company:

   ```bash
   npx supabase sso add --type saml --metadata-url '<their metadata URL>' --domains acme.com --project-ref <ref>
   ```

3. Give the company the studio's details (entity ID, ACS URL, metadata), from `npx supabase sso info --project-ref <ref>`.

People then choose **Sign in with SSO** and type their work email address. Its domain picks the company.

Good to know:

- An SSO account is separate from a password account with the same email address. Supabase does not merge them.
- A Microsoft or Google sign-in with the same verified address opens the existing account.
- `supabase/config.toml` keeps Microsoft and Google off, so `config push` never turns them on by accident.
- Microsoft, Google and SAML sign-in were not yet tested with a real account. Try them before you invite people.

## 3. Online on your own server (EC2, any VM)

The same build as option 2, served by `scripts/serve-hosted.mjs` instead of Vercel: it applies the build's routes and
security headers, serves the static files and runs the Node functions. Build it **without** `PUBLISHER_ORIGIN`: the
publish functions then stay in the studio's own output, and the studio server runs them itself (no separate
publisher). **Status:** this is how the online copy is
tested locally (the security test suite passes against it), but it has not yet been run as a production service, and
two limits are known:

- `serve-hosted.mjs` listens on `127.0.0.1` only, so the reverse proxy must run **on the same machine** (Caddy, nginx or
  Apache httpd). A load balancer on another machine cannot reach it.
- **Publishing uses Pega Infinity 25.1's component builder for both versions**: on Vercel each publish function gets its
  version from its own settings (`PUBLISH_SDK` in the build's `.vc-config.json`), which `serve-hosted.mjs` does not
  apply. Publishing to a 26.1 server from this copy is not supported yet; use the [normal install](installing.md), option 1 or option 2 for that.

Try it in a test environment first, and expect to add process supervision, logging and backups yourself.

You need Supabase (cloud, or [self-hosted](https://supabase.com/docs/guides/self-hosting)) and **three HTTPS addresses**,
one each for the studio and the two runners: they must be separate origins (the runners' sign-in and the studio's
messages to them are checked by origin).

```bash
# Build on a Linux machine (the publish functions carry Pega's packages installed for Linux)
npm run setup
STUDIO_ORIGIN=https://studio.example.com RUNNER_25_ORIGIN=https://runner25.example.com RUNNER_26_ORIGIN=https://runner26.example.com \
  VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… npm run build:hosted
for v in 25 26; do STUDIO_ORIGIN=https://studio.example.com RUNNER_ORIGIN=https://runner$v.example.com node scripts/build-runner-hosted.mjs $v; done

# Run the three servers (behind a process manager such as systemd)
PORT=8080 STUDIO_ORIGIN=https://studio.example.com SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… CRON_SECRET=… \
  node scripts/serve-hosted.mjs
PORT=8081 OUTPUT=.vercel-runner-25/.vercel/output RUNNER_ORIGIN=https://runner25.example.com SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… \
  node scripts/serve-hosted.mjs
PORT=8082 OUTPUT=.vercel-runner-26/.vercel/output RUNNER_ORIGIN=https://runner26.example.com SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… \
  node scripts/serve-hosted.mjs
```

Put a TLS reverse proxy on the same machine (Caddy, nginx or Apache httpd) that sends each host name to its port; ports
8080–8082 only listen on the machine itself (security group: 443 from your users, 22 for administration). Call
`https://studio.example.com/api/keepalive` daily with the header `Authorization: Bearer <CRON_SECRET>` (a cron job with
curl) if your Supabase plan pauses idle projects. Register the runners' `/studio` addresses as redirect URIs in Pega,
as in option 2.

## Questions people ask: Tomcat, Apache and your own PostgreSQL

- **Apache Tomcat cannot run the studio.** Tomcat runs Java web applications; the studio's server side is Node
  (the Pega relay, publishing, AI assist, the runners' sign-in tickets). Tomcat could only serve the static files, and
  the studio does not work without its Node functions. Do not deploy it into the Tomcat that runs Pega either.
- **Apache HTTP Server (httpd) or nginx in front is fine**, as the TLS reverse proxy of option 3 (`mod_proxy` to the
  three Node ports, one virtual host per address).
- **Your own PostgreSQL, yes, through self-hosted Supabase; plain PostgreSQL alone, no.** The online studio uses more
  than the database: Supabase Auth for sign-in, its REST layer (PostgREST) for every read and write, row-level security
  rules written against Supabase's signed-in user (`auth.uid()`), and `pg_cron` for clean-up jobs. Self-hosted Supabase
  (Docker) brings all of these with its own PostgreSQL, which you host, own and back up; then apply
  `supabase/migrations` to it. Using an existing PostgreSQL server instead is possible only with Supabase's roles and
  extensions installed there (Supabase's self-hosting guide). A single person needs no database at all:
  the normal install and option 1 keep everything in the browser.

## Docker and Kubernetes (EKS)

**Docker for one person** is the [normal install](installing.md) in a container:

```bash
cp .env.example .env.local                        # PEGA_SERVER, PEGA_AUTHORING_CLIENT_ID (optional, read by compose)
docker compose -f docker/compose.yaml up --build  # then open the "link-browser" link the studio prints in the log
```

- The image (`docker/Dockerfile`, about 1.1 GB) holds only the studio's own source, Node 24 and Java 17. Nothing of
  Pega's is in it: on the first start `docker/start.sh` runs `npm run setup` (the same pinned, hash-checked downloads)
  into volumes, one per dependency folder, which takes 15–20 minutes; later starts, and a recreated container, reuse
  them and install again only when a lock file changed.
- Ports 5173 (studio), 3502 and 3503 (runners) and 8888 (the authoring tool's sign-in callback) are published on this
  computer's `127.0.0.1` only, never on the network, so the OAuth redirect URIs of the normal install work unchanged. Pega's
  authoring tool listens for its sign-in inside the container on its loopback only; `docker/callback-relay.mjs`
  passes the callback on to it.
- Checked on macOS (Docker Desktop) against Pega Infinity 26.1.1: Connect, Publish to Pega (built with Pega's component
  builder inside the container), Set up in Pega's sign-in and preview. Run in Pega signs in to Pega in the runner as in
  the normal install.
- Designs stay in your browser. Stop with `docker compose -f docker/compose.yaml down` (add `-v` to
  remove the installed dependencies too).

**For a team, still planned:**

- **Docker or EKS for a team:** option 3 in containers: three services (studio, runner 25, runner 26) behind an ingress
  with TLS (on EKS, the AWS Load Balancer Controller with ACM), with Supabase outside the cluster and the secrets in
  Kubernetes secrets or AWS Secrets Manager.

Until then, run option 2 or 3 for a team.
