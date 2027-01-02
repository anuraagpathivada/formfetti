# Install on your computer

Run the whole studio on your own computer and connect it to your Pega server. No account is needed, and your designs stay
in your browser. (A remote machine, a team or Docker? See [Hosting the studio elsewhere](hosting.md).)

**You do not download the Pega SDK yourself.** Step 2 downloads it, with everything else. These are the parts you get:

| Part | What it does | Address |
|---|---|---|
| **Studio** | Where you design | `http://127.0.0.1:5173` |
| **Runner 26.1** | Opens a real case from Pega Infinity 26.1 with your design on it (Pega's React SDK) | `http://localhost:3503/studio` |
| **Runner 25.1** | The same for Pega Infinity 25.1 | `http://localhost:3502/studio` |

The studio and the runners find each other by these addresses, so do not change them.

How far you need to go:

- **Only designing:** steps 1 to 3. No Pega server needed.
- **Record from Pega and publish to Pega:** also steps 4 and 5.
- **Try a design on a real case (Run in Pega):** also steps 6 and 7.
- **Let the studio make the App Studio changes for you (Set up in Pega, 26.1):** also step 8.

## Step 1: Install Node.js and Git

- **Node.js 24**: from [nodejs.org](https://nodejs.org), or `nvm install 24`. Node 25 and newer do not work: Pega's component
  builder fails there.
- **Git**: from [git-scm.com](https://git-scm.com).
- About **4 GB** of free disk space, and a network that allows `registry.npmjs.org`.

Check it in a terminal (Terminal on a Mac, PowerShell on Windows):

```bash
node --version    # should start with v24
```

It is tested on macOS. Windows and Linux are untested so far:
[tell us](https://github.com/anuraagpathivada/formfetti/issues) if something fails.

## Step 2: Download the studio and the Pega SDK

```bash
git clone https://github.com/anuraagpathivada/formfetti.git
cd formfetti
npm run setup
```

`npm run setup` downloads everything from npm: the studio, both runners with Pega's React SDK, and Pega's packages for
publishing. It takes a few minutes, longer on a slow connection. "Deprecated" warnings are normal. It worked when you see
`Pega files fetched into .pega-vendor` near the end.

On Windows, use a short folder outside OneDrive, such as `C:\src`. If PowerShell blocks `npm`, type `npm.cmd` instead.

## Step 3: Start it

```bash
npm start
```

This starts the studio and both runners together. Keep the window open.

1. The first time, find this in the terminal and open **your** link in your browser. It links this browser to your studio,
   which connecting to Pega needs:

   ```text
   Open the studio from this link once per browser (it links the browser to this studio):
   http://127.0.0.1:5173/link-browser?key=…
   ```

   Missed it? Run `npm run studio-link` in a second terminal, in the same folder.
2. After that, open `http://127.0.0.1:5173`.

Stop with **Ctrl+C**. Next time, only `npm start` is needed. Your designs are kept in this browser, at this address.

**You can design now.** The next steps connect your Pega server.

## Step 4: Create the studio's client in Pega

The studio signs in to Pega with an OAuth client. Someone who may create security records in Pega does this once, on a
**development** server.

1. In Dev Studio's header: **Create → Security → OAuth 2.0 Client Registration**.
2. Give it a short description and a name, such as `FormfettiStudio`, and click **Create and open**.
3. **Type of client**: **Confidential**.
4. **Supported grant types**: tick **Client credentials**. Choose **Access group** and pick one of your Constellation
   application. To publish, that access group needs developer or admin rights.
5. Click **View & download**, then **Download credentials**. Keep the file: it holds the **client ID** and **client
   secret**.
6. Click **Save**.

These are Pega's own steps:
[OAuth 2.0 client registration](https://docs.pega.com/bundle/platform/page/platform/security/configure-oauth-2-client-registration.html).

## Step 5: Connect the studio to Pega

In the studio, click **Connect** at the top right and fill in:

| Field | What to enter |
|---|---|
| **Pega server URL** | Your server without `/prweb`, such as `https://pega.example.com` |
| **Application alias** | The part after `/prweb/app/` in your application's address |
| **Sign in** | Choose **Client credentials** |
| **Client ID**, **Client secret** | From the file of step 4 |

Click **Connect**. It worked when the window says *Connected to …* with your Pega version and the number of case types. The
version also decides which runner the studio uses: 26.1 or 25.1.

You can now record a case type's screens and publish. Publishing also needs an unlocked ruleset version in your
application: see [Publishing components](pega-setup.md#publishing-components).

## Step 6: Create the runner's client in Pega

The runner shows a real case, so there **you** sign in to Pega as yourself. That needs a second OAuth client, of another
type:

1. **Create → Security → OAuth 2.0 Client Registration** again, with a name such as `FormfettiRunner`.
2. **Type of client**: **Public**.
3. **Supported grant types**: tick **Authorization code**.
4. **List of redirect URIs**: add the address of your version's runner, exactly as written here (you may add both):
   - Pega 26.1: `http://localhost:3503/studio`
   - Pega 25.1: `http://localhost:3502/studio`
5. Tick **Enable Proof Key for Code Exchange**.
6. Copy the **Client ID** and click **Save**. A public client has no secret.

No CORS setting is needed: the runner's calls to Pega go through your own computer.

## Step 7: Connect the runner to the studio

You connect the runner **from the studio**. There is no file to edit.

1. Click **Connect** again and open **Run in Pega · not set up** at the bottom of that window.
2. **SDK client ID**: paste the client ID of step 6.
3. **Case type to run**: the class of your case type, such as `MyOrg-MyApp-Work-Claim`. The **Case type** list in the same
   window shows each class in brackets.
4. Open a design and choose **Publish → Run in Pega**. The runner opens in a new tab with your server, client and design
   already filled in. If nothing opens, allow pop-ups for `127.0.0.1:5173`.
5. The first time, the runner asks whether to sign in to your Pega server. Check the address and choose **OK**. (If you choose
   **Cancel**, it says *Connect to Pega first*: click **Run in Pega** again.)
6. Sign in to Pega and start a case.

Keep both tabs open: change the design in the studio, go back to the runner, and it shows the latest version. The server
address must start with `https://`.

## Step 8 (optional): Set up in Pega

After a publish, **Set up in Pega** can choose the template and place the fields in App Studio for you, on Pega 26.1. It
runs Pega's own authoring tool on your computer, so it needs three more things:

1. **Java 17 or newer**, such as [Eclipse Temurin](https://adoptium.net). Check with `java -version`.
2. A third OAuth client, made like the one in step 6 (**Public**, **Authorization code**, **Enable Proof Key for Code
   Exchange**), with the redirect URI `http://localhost:8888/callback`.
3. A settings file with that client's ID. In the `formfetti` folder, copy `.env.example` to `.env.local`, open it in a text
   editor, and fill in this line:

   ```text
   PEGA_AUTHORING_CLIENT_ID=the client ID
   ```

Then stop the studio with **Ctrl+C** and run `npm start` again. What it changes in Pega:
[Set up in Pega](set-up-in-pega.md#what-it-changes-on-the-step).

## If something does not work

| What you see | What to do |
|---|---|
| `Dependencies missing for: …` | Run `npm run setup` again and let it finish |
| `Node … is too old`, or a warning that publishing will fail | Install Node.js 24, then run `npm run setup` again |
| A port is already in use | Another copy of the studio is running: close it, then `npm start` |
| Connect or AI is refused in the studio | This browser is not linked yet: open the link from `npm run studio-link` |
| `redirect_uri` error when the runner signs in | The redirect URI in step 6 must match exactly: `http`, `localhost`, the port and `/studio` |
| Run in Pega opens the Connect window | The server or the SDK client ID is missing (step 7) |
| The runner's page does not load | Check that `npm start` is still running, and that the version in Connect is your server's |
| The install fails behind a company proxy | Run `NODE_OPTIONS=--use-system-ca npm run setup`, and set `HTTPS_PROXY` if your network needs it. Never switch TLS checks off |

More: [Troubleshooting](troubleshooting.md) and [Pega-side setup](pega-setup.md). To update later: stop the studio, then
`git pull`, `npm run setup` and `npm start`.
