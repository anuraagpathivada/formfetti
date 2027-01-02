# Pega look in the runner (Web Embed)

Show a case in the runner with Pega's own Constellation UI and an App Studio theme, instead of your studio design. This is optional.
You need a studio **on your own computer** (the online runner does not offer it) and someone who can change settings in Pega.

The runner has two looks:

- **Your design (SDK):** the case is drawn with your studio design. This works without the steps below.
- **Pega look (Web Embed):** Pega draws the case itself, through its Web Embed. Your design is not used.

It was tested on Pega Infinity 26.1.1 with the 26.1 runner. *Open an assignment* and the 25.1 runner were not tested.

## What the Pega owner does in Pega

### 1. Create a Web Embed channel

1. In App Studio, open **Channels**, create a new channel interface and choose **Web Embed**.
2. Enter a channel name and check the **URL**.
3. Choose the **Grant type** (authorization code) and the **Authentication service**.
4. Under **Action**, choose **Create a Case** and the **Case Type**.
5. Under *Display options*, choose the **Theme** and the **Case presentation**.
6. Click **Generate web embed code**, then **Copy**, then **Save**. Keep the code: you copy values from it later.

Pega's help: [Creating web embed](https://docs.pega.com/bundle/platform/page/platform/user-experience/creating-an-embedded.html).

### 2. Register an OAuth client for the embed

1. In the App Studio header, choose **Create → Security → OAuth 2.0 Client Registration**.
2. **Type of client:** **Public**.
3. **Supported grant types:** **Authorization code**.
4. **List of redirect URIs:** `http://localhost:3503/auth.html` for the 26.1 runner. For the 25.1 runner, add
   `http://localhost:3502/auth.html`.
5. Turn on **Enable refresh token**. **Enable Proof Key for Code Exchange** is optional and adds security.

> **Use a client made only for this runner, never your production one.** Pega advises against redirect URIs on your own computer. Any
> web page could open Pega's sign-in with this client ID, and could receive a sign-in code if you are signed in. Give the client no
> access beyond your test application.

The code from step 1 also names a client that App Studio made for the channel. Use your own client instead.

Pega's help:
[OAuth 2.0 client registration](https://docs.pega.com/bundle/platform/page/platform/security/configure-oauth-2-client-registration.html).

### 3. Allow the runner's address (CORS)

The embed calls Pega straight from the browser. On Infinity 26.1.1 nothing had to change, because Pega allows every origin for these
calls by default. If your server is stricter:

1. Choose **Create → Security → Cross Origin Resource Sharing** and add `http://localhost:3503` under **Allowed origins** (and
   `http://localhost:3502` for the 25.1 runner).
2. Under **Configure → Integration → Services → Endpoint-CORS Policy Mapping**, map the endpoints `api/`, `api/application/` and
   `app/` to that policy.

Pega's help: [Creating a CORS policy](https://docs.pega.com/bundle/platform/page/platform/security/creating-cors-policy.html),
[Mapping an endpoint](https://docs.pega.com/bundle/platform/page/platform/security/map-endpoint-cors-policy.html).

### 4. Only with another sign-in service

Skip this if the authentication service is `pega`. Otherwise, every page the sign-in passes through must allow the runner as a frame
ancestor, and must not send `X-Frame-Options: SAMEORIGIN` or `DENY`. If one does not, Pega opens a sign-in window after about five
seconds instead.

Pega's help:
[Troubleshooting web embeds](https://docs.pega.com/bundle/platform/page/platform/user-experience/troubleshooting-web-embeds-1.html).

## What goes in the runner config

Open `pega-runner/sdk-config.json` in the studio's folder and fill in `webEmbedConfig`. Most values are in the code from step 1.

> Never put a client secret in this file. It needs only the public client ID.

**You always need:**

| Setting | Value |
|---|---|
| `scriptUrl` | The `src` of the `<script>` tag in the code. It starts with `https` and ends in `/pega-embed.js` |
| `clientId` | The ID of the client from step 2 |
| `themeID` | The `themeID` in the code, such as `pzBootes`. If it is empty you get Pega's standard theme, **not** your application's |

**Only when you want something else than the default:**

| Setting | Value |
|---|---|
| `defaultLook` | The look the runner opens with: `sdk` or `webEmbed` |
| `authService` | The sign-in service. Empty means `pega` |
| `casePage` | `full`, `assignment` (Pega's default), `assignmentWithStages`, `simplifiedAssignment`, or the ID of a case view |
| `assignmentHeader` | `true` or `false` |
| `pegaServerUrl` | Empty means the server the studio is connected to |
| `frameOrigins` | The https addresses another sign-in service passes through |

Leave `grantType` out. The runner refuses every value except Pega's default.

Pega's help:
[Attributes in web embed](https://docs.pega.com/bundle/platform/page/platform/user-experience/attributes-web-embed.html).

## Use it

1. In the studio, choose **Publish → Run in Pega**.
2. In the runner's header, switch to **Pega look (Web Embed)**. The page reloads.
3. Check the case type and click **Create case**. Pega's sign-in opens the first time.
4. Work the case in Pega's own form.
5. For the next one, click **Start another case**. The page reloads first, because Pega allows one embed per page.

If a setting is missing, the runner names it and says where to find it. If the page says something was blocked, reload it: it learns
your Pega server's address when it loads.

## Good to know

- To choose between the two looks for your own site, Pega advises a web embed with a theme for the standard Constellation look, and the
  SDK for strict branding. See
  [Best practices for branding web embeds](https://docs.pega.com/bundle/platform/page/platform/user-experience/branding-web-embeds.html).
- The runner does not use `customCSS` or a theme as JSON, because Pega does not recommend them.
