# Exports and the app on a Pega backend

Download a screen as code, or a whole case type as an app that runs on Pega. For a screen inside Pega's own portal,
[publish it](publishing.md) instead.

**What you export is yours to check.** Before real people use it, have your own team review the code, sign-in and access,
hosting, accessibility and package updates. Keep access rules in Pega: hiding a field on a screen doesn't protect its data.

## Export one screen

1. Open the design and choose **Publish → As an app or code**.
2. Pick what you need:

   | Choice | What you get |
   |---|---|
   | **A React app I can run** | A Vite and React app with the UI libraries of your design |
   | **For Pega's SDK starter** | A starter project with Pega's React SDK |
   | **One component for an SDK app** | A component for a project that uses Pega's React SDK. A proof of concept |
   | **A handover for engineers** | HTML, CSS and notes to rebuild the screen. Nothing connects to Pega |

3. Click **Look at the files** to check them, or **Download .zip**.
4. Unzip it and follow the `README.md` inside.

![The Export dialog's four choices (A React app I can run, For Pega's SDK starter, One component for an SDK app, A handover for engineers) and the React app's files](tutorial/export-dialog.jpg)

If the design still has findings, the window says so. You can export anyway.

### Hand over without code: user story and design tokens

The **Also** row in the same window has four more ways. Nothing is sent anywhere.

- **Copy as story** copies a user story as Markdown, for Jira or Azure DevOps. It lists the fields with their Pega properties and
  rules, the data pages, acceptance criteria made from the rules, and what the checks found. Fill in the "As a …, I want …" line
  yourself.
- **Plain text** copies the same story without Markdown.
- **Design tokens** downloads the colours, fonts, corners and sizes in the
  [W3C Design Tokens](https://www.designtokens.org/tr/2025.10/format/) format, for tools such as Style Dictionary.
- **CSS** downloads the same values as CSS variables, such as `--color-primary`.

<!-- repo-only -->`npm run verify:react` installs the real packages, then type-checks and builds a React app that uses every component
and library, and a case flow app.<!-- /repo-only -->

## App on a Pega backend

Export a case type to get a complete React app for it. Pega runs the cases: stages, routing, validation and automation. The app is
what people see.

**Do you need it?** Pega's own advice is to use its portal first, with your published components. Next comes **Web Embed**, which
puts a Pega case into another site with little work. Choose an app like this one when you need full control of the front end. Your
team then builds and maintains it.

### Set it up

1. In Pega, register a **public** OAuth 2.0 client (authorization code + PKCE). Its redirect URI is the app's address, such as
   `http://localhost:5174/`. See [OAuth clients](pega-setup.md#oauth-clients).
2. In the studio, open **Case type → Export app**. Click **Export the app**, then **Download .zip**.
3. Unzip it, open a terminal in the folder and run:

   ```bash
   npm install
   npm run ui:add          # only if the app uses shadcn/ui
   cp .env.example .env.local
   ```

   If you see "Failed to resolve import @/components/ui/…", you skipped `npm run ui:add`.
4. In `.env.local`, set these two:

   | Setting | Value |
   |---|---|
   | `VITE_PEGA_SERVER` | The server with the application path, such as `https://pega.example.com/prweb/app/myapp` |
   | `VITE_PEGA_CLIENT_ID` | The public client's ID |

5. Run `npm run dev -- --port 5174 --strictPort`. Use the port of your redirect URI.
6. Open the address and click **Sign in with Pega**.

`VITE_PEGA_TOKEN` is an alternative to signing in, for development only. Never commit it. `VITE_PEGA_CASE_TYPE` and
`VITE_PEGA_CASE_LIST` change the case type and its list data page.

Without a Pega server, the app is a click-through of your screens.

### What the app does

| Page | What people can do |
|---|---|
| **My work** | See their tasks and open one |
| **My cases** | See the cases of this type |
| **New …** | Create a case |
| **Case page** | See status, stages, open tasks and history. Use Pulse and attachments |
| **A task** | Fill in your screen, or approve or reject. Pega then decides what comes next |

You can design the menu, the home page and the case page too: see [A whole app on Pega](tutorial-app.md).

![The exported app's sign-in page: Sign in with Pega](tutorial/13-app-signin.jpg)

![My work: the signed-in user's assignments, each linking to its case and task](tutorial/14-app-my-work.jpg)

![My cases: the case type's cases with status and last update](tutorial/15-app-my-cases.jpg)

![An assignment opened on its designed screen (Enter Recipe Details)](tutorial/17-app-designed-screen.jpg)

![The case page of a resolved case: stages, what is waiting, history and Pulse](tutorial/20-app-resolved.jpg)

**How a task behaves**

- It starts from the case's current values. Only what the person changes is submitted.
- A step without a design gets a form made from Pega's own view.
- Lists that people edit, and tables of a case's rows, are not shown in such a form. Finish those steps in Pega.
- **When Pega refuses a step**, the message shows at the field. The app opens the section, puts the cursor in the first field
  to correct, and says above Submit how many are left.
- **When rules** on the Pega view apply: a field can be hidden, required or read-only. Pega *expressions* are not evaluated.
- Pega's server does not check that a field is required by a When rule. The app does.

**Links:** each case and task has its own address, such as `/case/RC-1`. Share it, and the other person signs in and lands there.
For a case type with another ID prefix, use the full key: `/case/MYORG-APP-WORK%20RC-1`.

### Where the look comes from

- **Screens:** each step uses the screen chosen in the case type. See [Redesigned screens](case-flows.md#redesigned-screens).
- **Colours, fonts and motion:** from the look or the App shell you chose under
  [App pages](case-flows.md#app-pages). With the *Original* look, from the first designed step.

### Put it online

The download has all you need in **`HOSTING.md`** and the `hosting` folder:

- a **Dockerfile** that builds the app and serves it, so it runs wherever containers run
- a web server configuration that forwards calls to Pega and sends security headers
- the same rules in a table, for IIS, Apache, a CDN or another web server
- a checklist for your team before real people use the app

With Docker, it comes down to this:

```bash
docker build -t my-app \
  --build-arg VITE_PEGA_SERVER=https://pega.example.com/prweb/app/myapp \
  --build-arg VITE_PEGA_CLIENT_ID=<the public client's ID> .
docker run -p 8080:8080 my-app
```

Put your load balancer in front of it for `https`, and add the app's address to the OAuth client's redirect URIs in Pega.

The app holds no password or secret, and the sign-in token stays in the browser tab. The security headers allow scripts and calls
only from the app's own address.

### Good to know

Pega returns only part of a case when you read it through the API. To check a saved value, look in Pega or in a list data page.
