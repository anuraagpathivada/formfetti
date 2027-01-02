# Pega-side setup

What to prepare in Pega Infinity, once, before you connect, run a case or publish. Do it on a **development** server, with an
operator who may create security records.

## OAuth clients

The studio signs in to Pega with OAuth 2.0 clients. Make only the ones you need. Each link shows the clicks
in Dev Studio.

| Client | You need it for | How to make it |
|---|---|---|
| **Studio** | Connect, Record from Pega, Publish | [Step 4](installing.md#step-4-create-the-studios-client-in-pega) |
| **Runner** | Run in Pega, and recording as the signed-in user | [Step 6](installing.md#step-6-create-the-runners-client-in-pega) |
| **Pega's authoring tool** | Set up in Pega, Explain the Pega application (26.1) | [Step 8](installing.md#step-8-optional-set-up-in-pega) |
| **Exported app** | Signing in to an app you exported | Like the runner's, step 6 |

What to choose in each client:

| Client | Type | Grant type | Redirect URI |
|---|---|---|---|
| **Studio** | Confidential | Client credentials | None |
| **Runner** | Public | Authorization code, with PKCE | See the next table |
| **Pega's authoring tool** | Public | Authorization code, with PKCE | `http://localhost:8888/callback` |
| **Exported app** | Public | Authorization code, with PKCE | The app's own address, such as `http://localhost:5174/` |

The runner's redirect URI depends on your Pega version. One client can hold both:

| Pega | Redirect URI |
|---|---|
| **26.1** | `http://localhost:3503/studio` |
| **25.1** | `http://localhost:3502/studio` |

A studio you [host yourself](hosting.md) uses its own runner's address instead.

Good to know:

- **A redirect URI must match exactly**: `http` or `https`, the host, the port and the path. Pega 26.1 requires PKCE.
- **The studio's client needs an access group** of your Constellation application. To publish, that access group needs publish
  rights. If you map the client to an operator instead, use one made for this client, not a person's own.
- **Where each client ID goes:**
  - Studio: **Connect** → **Client ID** and **Client secret**.
  - Runner: **Connect** → **Run in Pega** → **SDK client ID**.
  - Authoring tool: `PEGA_AUTHORING_CLIENT_ID`, in `.env.local` on your own computer, or when you start
    [the setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) for a hosted studio.
  - Exported app: `VITE_PEGA_CLIENT_ID` in [the app's settings](exports.md).
- **Other ways to connect**, for development only: **Password** and **Access token**. When the token runs out, connect again.
  Only **Client credentials** renews by itself.
- **No CORS policy is needed.** The studio, the runner and the exported app call Pega through their own server. If your own
  code calls Pega from a browser, list `ETag` under *Exposed headers* in the CORS policy.

## Publishing components

- **Ruleset:** an **unlocked** ruleset version in your application's stack, such as `CustomConstellation:01-01-01`. The studio
  never creates rulesets.
- **Rights:** a developer or admin access group that may publish DX components.
- **A copy of the view:** save one before you choose a new template in App Studio.

Then follow [Publish a design to Pega](publishing.md).

## Data pages

- **API access:** enable it on each data page the studio reads. The access group also needs the role `PegaRULES:PegaAPI`.
- **Paging:** turn on **Support paging** on the data page.
- **Saving records:** use a **Savable** lookup data page with data save options. App Studio data objects have these. The
  operator also needs edit rights on the data class.

## Who may perform work-queue steps

- **Being a member does not restrict anything.** The **Contacts** of a work queue only feed *Get next work*.
- **To restrict a queue,** add **Roles** on the work queue record. Only operators whose access group has one of those roles can
  then work its steps.

## Flow pitfalls

- **A step without fields (`ActionStubDraftMode`):** a new connector from an assignment has no flow action, so the flow is in
  draft mode. Set the flow action in the full flow rule.
- **Sending a case back for approval (26.1):** an alternate stage only offers "Wait for a user action" or "Resolve the case".
  End the rework process with "Change to a stage" instead.
- **"No routing information was provided for this assignment":** seen with "Specific user" and a typed name. Route to a work
  queue instead.
