# Tutorial: from App Studio to a finished app

Take one Pega case type from its default screens to a finished redesign: on your Pega server, and in an app of your own.
You need the studio [on your computer](installing.md) and a Pega Infinity 26.1
**development** server. Chapters 2, 4 and 11 work without a server.

## Rather watch? Fourteen short videos

Each video shows one job in under a minute.<!-- repo-only --> They play on the
[documentation site](https://formfetti-docs.vercel.app/tutorial.html), at the top of the section they belong to.<!-- /repo-only -->

| | Video | What you see |
|---|---|---|
| 1 | [Find your way around](designing.md#the-studio-at-a-glance) | My work, the page, the settings, and Command K |
| 2 | [Connect to Pega](getting-started.md#connect-to-pega) | Server, OAuth client, and what changes once you are connected |
| 3 | [Build a screen](designing.md#canvas-and-layout) | Drag, resize, side by side, blocks, phone width, undo |
| 4 | [Fields and Pega data](designing-data.md#data-on-the-canvas) | A property on a field, a data page on a table, live rows |
| 5 | [Rules](designing-rules.md#rules-that-depend-on-other-fields) | Required, shown when, read-only when, Pega's own When rules |
| 6 | [Looks](designing-look.md#design-kits-themes-and-style) | Kits, your own colour, part styles, what looks different in Pega |
| 7 | [Your own component, with AI](your-components.md#make-one) | Describe it, approve the plan, see every state, review it |
| 8 | [Check and test](designing-checks.md#test-this-screen) | Checks and their fixes, four states in Pega's components, the report |
| 9 | [Publish, set up, put back](publishing.md#how-to-publish) | The four steps, one change to a branch, and taking it back |
| 10 | [Redesign a whole case type](case-flows.md#same-look-for-all-screens) | Record a real case, one look for every screen, open any of them |
| 11 | [Export your own app](case-flows.md#app-pages) | Name, logo and colour, download, and a real case in your app |
| 12 | [Share and work together](designing-ai-and-sharing.md#share-a-clickable-prototype) | A link for comments, a team, one space for its designs |
| 13 | [Design with your own AI tool](designing-ai-and-sharing.md#use-your-own-ai-tool) | A new screen from Claude Code, Copilot or Cursor, then a change to it, without an API key |
| 14 | [Redesign with your own AI tool](case-flows.md#use-your-own-ai-tool) | A plan for every screen of a case type, next to the ready-made layout |

## The chapters

| Chapter | What you do |
|---|---|
| [1. Getting in](#1-getting-in) | Sign in and invite your team |
| [2. A first screen](#2-a-first-screen) | Design a screen that is checked against Pega's guidelines |
| [3. Connecting to Pega](#3-connecting-to-pega) | Use your real properties and data pages |
| [4. Seeing it as Pega would](#4-seeing-it-as-pega-would) | Draw the design with Pega's own components |
| [5. Recording the real process](#5-recording-the-real-process) | Capture every screen of the case type from a real case |
| [6. Redesigning the flow](#6-redesigning-the-flow) | Redesign the steps and click through them |
| [7. Real data](#7-real-data) | Show rows from a data page |
| [8. A real case before publishing](#8-a-real-case-before-publishing) | Try the design on a real case |
| [9. Putting it into Pega](#9-putting-it-into-pega) | Publish into a ruleset, for the Work Portal |
| [10. A whole app on Pega](#10-a-whole-app-on-pega) | Export a separate app that runs the same cases |
| [11. Designing with AI](#11-designing-with-ai) | Start a screen from a sentence |
| [12. Other ways out](#12-other-ways-out) | Hand code to another team |
| [13. Working as a team](#13-working-as-a-team) | Share work without losing any |

## The example

The pictures use the **DIY Recipe Tracker**, a real Pega Infinity 26.1 application. Its main case type, **Recipe Capture**,
takes a recipe from a cook, routes it for approval and publishes it. Use a case type of your own as you follow along.

Two made-up people appear. **Sam** is the Pega developer. **Priya** is a designer.

*Sam built Recipe Capture in an afternoon, and Constellation drew every screen. But the first form is long and plain, and the
cooks do not like it. Priya has a sketch. A custom component by hand would take Sam days, and again for every change.*

Formfetti builds that component for you, with Pega's own DX Component Builder. Pega still runs the case: stages, routing,
validation, SLAs and history stay in your rules. Formfetti is not a Pega product.

---

## 1. Getting in

1. [Install the studio](installing.md), run `npm start` and open the address it prints. No account is needed.
2. Click the logo. **My work** opens. Your work stays in this browser.

![My work → New: a blank screen, a case type from Pega, an app shell, and the templates](tutorial/f01-designs.jpg)

For a team with accounts and shared work, see [Hosting the studio elsewhere](hosting.md).

---

## 2. A first screen

*Priya starts with the screen the cooks complain about: Enter Recipe Details.*

![Priya's "Capture a new recipe" screen in the studio](tutorial/01-studio.jpg)

1. In **My work**, press **New** and choose a blank screen or a template.
2. Open the **Add** tab on the left. Drag a part onto the canvas from **Parts**, or a ready-made group from **Blocks**, such as
   a case header or an approval panel. The tab starts with the twenty parts most screens need. **Show everything** lists all 95.
3. Select a part and edit it on the right. **Basics** holds its label and options.
4. Open the **Look** tab on the left and pick a **design kit**. It sets colours, type and style in one step. Fine-tune them
   under **Colours**, **Type** and **Style**.
5. Try the sizes above the canvas: **1024**, **768** and **390** (phone). Columns wrap on small screens.
6. Look at **Checks** at the bottom. Parts with a problem carry a number on the canvas. Click **Checks** for the list. Most
   findings have a one-click fix.

![Checks: numbered markers on the canvas and the list below it, with one-click fixes](tutorial/f04-checks.jpg)

There are 98 checks based on Pega's guidelines and on accessibility. Another 14 suggest changes when a screen looks AI-made.
Errors hold a publish until you fix them or tick **Publish anyway**.

*Priya's screen gets a "Long form" warning: more than 15 fields in one view. Her Approve and Reject buttons on another screen
are flagged too, because in Constellation that decision belongs to the flow action.*

![Look → Kit: the look this screen follows, what it changed, and the kits to choose from](tutorial/f03-themes.jpg)

![Look → Style: spacing, shape, surfaces, background and gradient, motion, component styles](tutorial/f05-style-gradient.jpg)

**Tip:** ⌘K (Ctrl+K on Windows) finds any action, part, block or layer.

More: [Designing screens](designing.md), [Component reference](components.md).

---

## 3. Connecting to Pega

Connect so that your fields use the application's real properties. You need a server URL, the application alias and an OAuth
client. [Pega-side setup](pega-setup.md) shows how to register one.

1. Press **Connect** at the top right.
2. **Server:** enter the server URL and the application alias, such as `diy-recipe-tracker`.
3. **Sign in:** enter the ID and secret of a confidential OAuth 2.0 client (client credentials).
4. **Run in Pega:** enter the ID of a public OAuth client. You need it in chapter 8.
5. Press **Connect**. The button at the top now shows your Pega version.

![Connect to Pega: server, application path, Infinity version, OAuth](tutorial/02-connect.jpg)

Now select a field. Under **Data**, the **Pega property** box suggests the application's properties. Picking one fills in the
label and the choices.

![The Data section of the right-hand pane: the Pega property the field saves to, and the part's level in Pega](tutorial/f16-pega-property.jpg)

Connecting only reads from Pega. It changes nothing there.

---

## 4. Seeing it as Pega would

**Preview** draws your design with **Cosmos**, the components Constellation is made of, in the version of your Pega release.

1. Click **Preview** above the canvas.
2. Choose **Constellation** to see Pega's components, or **Studio** to see your own look.
3. Try the phone width too. Click **Edit** to go back.

![Priya's screen drawn by Cosmos: Pega's own banner, inputs and date picker](tutorial/s-preview-recipe.jpg)

*Priya's coloured banner becomes a Pega banner, and her inputs become Pega inputs.*

![Preview with the Studio engine on the 390 (phone) artboard; the Constellation / Studio switch at the top left](tutorial/f10-preview-studio-engine.jpg)

---

## 5. Recording the real process

Recording walks one case and saves every screen Pega shows, with its real fields in Pega's order. You do not have to redraw
the screens by hand.

> Recording creates a **real case** and submits its steps. Use a development server.

1. Click **Case type** at the top and pick your case type.
2. Open step **2 Record**.
3. Under **Record as**, choose who works the case: the studio operator, or yourself, signed in through the runner. As
   yourself, your own access group and work queues apply.
4. Click **Start recording**.
5. Fill in sample values and click **Submit and continue**. Repeat this for each screen.

![Recording: the create form of a real case, with its real fields](tutorial/03-record.jpg)

What you may meet on the way:

- **An approval:** choose the **Decision**. Reject records the rejection path.
- **An alternate stage**, such as rework: use **Or move the case to a stage**.
- **Several steps at once:** they are listed under **Parallel steps open**. Record them one by one.
- **The recording stops:** the **Waiting** panel says why, for example because a step is in someone else's work queue.

![Approval: the Decision goes to Pega as pyApprovalResult](tutorial/04-record-approval.jpg)

![Parallel processes: Select Recipe and Review Recipe Photos open at the same time](tutorial/s-parallel-steps.jpg)

The log also lists what Pega did on its own, such as stage and status changes.

![The log: recorded screens, and Pega's own actions in blue](tutorial/05-record-log.jpg)

More: [Case types](case-flows.md#record-from-pega).

---

## 6. Redesigning the flow

*Priya redesigns Enter Recipe Details and leaves the approval as Pega drew it.*

1. In **Case type**, open step **3 Redesign**. You see the stages from left to right, with their steps.
2. Click **Redesign** on a step. The studio copies the recorded screen into a new design. The recorded one stays as it was.
3. Change the design, then click **Back to case type** above the canvas.
4. Leave **Screens to use** on *Redesigned where available*.
5. Open step **6 Export app** and click **Preview flow**. **Next** and **Back** walk through the stages. Pega is not needed.

![Redesign: stages left to right, each step showing its screen (as recorded or redesigned)](tutorial/06-steps-redesign.jpg)

| As recorded | Redesigned |
|---|---|
| ![The recorded Enter Recipe Details](tutorial/07-recorded-screen.jpg) | ![Priya's redesign](tutorial/01-studio.jpg) |

![Preview flow: one screen of the case type, with the stage, the step count, Back and Next](tutorial/preview-flow.jpg)

To give every screen the same new look in one go, see [Redesign a whole case type](case-flows.md#same-look-for-all-screens).

---

## 7. Real data

*The cooks want to see the recipes they already have, so that nobody adds one twice. Sam has a data page for it:
`D_RecipeList`.*

1. Click **API** at the bottom and open **Data views**.
2. Enter `D_RecipeList` and click **Run query**. The rows appear.
3. Insert the rows as a table, a list or a chart. The new part is bound to the data page.
4. Turn on **Live data** above the canvas to see real rows in the design.

![The API panel: query a data page and insert it as a bound component](tutorial/f19-data-views.jpg)

To bind a part you already have, select it and set **Data → Data source**. A data page parameter can use a value of the open
case: write `@P .Property`.

![Live data on the canvas; Data source in the Data section binds the table](tutorial/f21-live-data.jpg)

In Pega, the part reads the data page as the signed-in user, so the data page's own access rules apply.

The **API explorer** tab lets you try 68 DX API endpoints.

![API explorer: every catalogued endpoint, with notes from live checks](tutorial/f20-api-explorer.jpg)

More: [Data on the canvas](designing-data.md), [The API workbench](dx-api.md).

---

## 8. A real case before publishing

**Run in Pega** opens the **runner**: a window that draws your designs on a real case with Pega's React SDK. Nothing is
published.

1. Once per server, add the runner's address as a redirect URI of the public OAuth client:

   | Pega 26.1 | Pega 25.1 |
   |---|---|
   | `http://localhost:3503/studio` | `http://localhost:3502/studio` |

2. Choose **Publish → Run in Pega**. The runner opens in its own window.
3. Sign in with your own Pega login.
4. Create a case and work it. You see your design on its step.
5. Keep designing. When you switch back to the runner, it picks up the latest design.

![Run in Pega: a real case on the designed screen](tutorial/10-run-in-pega.jpg)

Values are saved to the real case when you submit. Pega's own validation and routing apply.

---

## 9. Putting it into Pega

Publishing turns a design into a Constellation component in your ruleset. What it becomes depends on what you publish:

| Kind | Made from | Where you choose it in App Studio |
|---|---|---|
| **Form template** | A whole design | The template of a step's view |
| **Field** | One field | **Display as**, on a property of that type |
| **Widget** | One part that shows content or data | **Add → Widgets** on a landing page or a case page |

You need an unlocked ruleset version in your application, such as `CustomConstellation:01-01-01`.

### One screen

Choose **Publish → To Pega**. A window with four steps opens:

1. **Checks:** fix what is listed. **Fix them for me** applies the one-click fixes. Then click **Continue**.
2. **What goes in:** keep the recommended choices for a first publish.
3. **Review and publish:** enter the ruleset and its version, then click **Publish to Pega**.
4. **Set up:** put the template on the step's view. On Pega 26.1, [Set up in Pega](set-up-in-pega.md) does it for you, in a
   branch. On 25.1, [do it in App Studio](publishing.md#how-to-use-them-in-pega).

### Every screen you redesigned

1. In **Case type**, open step **5 Publish to Pega**. It shows what happens to each screen.
2. Enter the **Ruleset**, the **Ruleset version** and an existing **Branch**.
3. Click **Preview changes**. This only reads from Pega.
4. Check the list, then click **Publish to Pega**. The studio saves each view before it changes it.
5. Open a case in the Work Portal. Then choose **Put back** or **Keep the changes**.

![Publish to Pega: what happens to each screen, and where it is written](tutorial/11-flow-publish.jpg)

This needs Pega 26.1. Online it also needs the
[setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) on your computer.

*The next case opens on Priya's screen. Steps nobody redesigned keep Pega's look.*

| Published design | Pega's default |
|---|---|
| ![Enter Recipe Details in the Work Portal](tutorial/12-pega-portal-designed.jpg) | ![Upload Recipe Photos, unchanged](tutorial/12b-pega-default-upload.jpg) |

### One part

1. Select the part and click **Export** (the box icon) at the top of its settings.
2. The window says what the part becomes, for example *Field · Text*. Publish it from there.
3. Or click **Download DX source** to get the code.

![Export as DX component](tutorial/f17-dx-component.jpg)

*Sam publishes a table bound to `D_pyMyWorkList` as a Widget and adds it to a landing page. Each person sees their own work.*

![A published live widget on the Recipe Capture landing page](tutorial/s-portal-live-widget.jpg)

**After you publish over the same name,** save the application rule once, or people keep seeing the old version. See
[After republishing](publishing.md#after-republishing-save-the-application-rule-once).

More: [Publish a design to Pega](publishing.md)<!-- repo-only -->, [Package versions and upgrades](version-policy.md)<!-- /repo-only -->.

---

## 10. A whole app on Pega

*The recipe club wants its own site for cooks, with its own menu and case page. Sam wants Pega to keep running every case.*

The studio can export a React app for the case type. The case, its routing, its rules and its history stay in Pega.

1. In **Case type**, open step **4 App pages**. Set the **App shell** (the menu and frame), the **Home page** and the **Case
   page**. Leave them *Ready-made*, or press **Design a new one**.

   ![App pages: the app shell, Home page and Case page, each ready-made or a design of yours](tutorial/app-01-app-pages.jpg)

2. If you design an App shell, edit its menu, its header and the pane beside an open case.

   ![The App shell and its App navigation](tutorial/app-02-app-shell.jpg)

3. If you design a Case page, give each details line its property: `Recipe title | Sample | .RecipeTitle`.

   ![The Case page: each Details line names its Pega property](tutorial/app-04-case-page-fields.jpg)

4. Open step **6 Export app**. Click **Export the app**, then **Download .zip**.
5. Unzip it and follow its README: run `npm install`, put your Pega server and public OAuth client ID in `.env.local`, start
   it, and sign in with Pega.

![Home: the designed menu and the person's assignments](tutorial/app-05-app-home.jpg)

![The case page, live from Pega](tutorial/app-06-app-case.jpg)

The case parts work on the open case. People can upload and download attachments, post, reply and like in Pulse, follow the
case, add tags and relate other cases. Steps without a design get a form made from Pega's own view.

| Pulse: an edited message | Pulse: deleting asks first |
|---|---|
| ![Edited from the app](tutorial/s-pulse-edited.jpg) | ![Delete for everyone?](tutorial/s-pulse-delete.jpg) |

**"Case type is not related"?** Pega shows this when you relate a case of a type that is not allowed. In App Studio, open the
case type → **Settings → Related case types**, add the type and save.

![RC-41 related to RC-44 from the app; × removes the relation](tutorial/s-related-case.jpg)

Full walkthrough: [A whole app on Pega](tutorial-app.md). Reference: [Exports](exports.md).

---

## 11. Designing with AI

AI assist uses Claude with your own Anthropic API key. Anthropic bills the usage to your key.

1. Open the **AI** tab on the right, then **AI settings**.
2. Paste your key and click **Verify & save**. Online, the key stays in this browser. On your own computer, the studio's local
   server keeps it.
3. Open **Generate**, choose what to do, and describe it:
   - make a **new design**;
   - **add a section** to the open design;
   - **change this design**. Bindings, colours and positions stay, and one Undo takes it back;
   - or add a screenshot or a Figma frame to start from.
4. Click **Generate**.

![AI assist](tutorial/f12-ai.jpg)

Every result goes through the same checks as a design you make by hand.

![The result, checked against Pega's rules](tutorial/ai-pega-rules.jpg)

More: [AI assist](designing-ai-and-sharing.md#ai-assist).

---

## 12. Other ways out

Choose **Publish → As an app or code** to hand a screen to another team. Pick one:

- **A React app I can run**, with components from one of eight UI libraries;
- **For Pega's SDK starter**, or **One component for an SDK app**, for a team that uses Pega's React SDK;
- **A handover for engineers**: HTML, CSS and notes to rebuild the screen.

![Export: a React app, Pega's SDK starter, one component for an SDK app, or a handover for engineers (the Constellation blueprint)](tutorial/f13-export-sdk.jpg)

More: [Exports](exports.md).

---

## 13. Working as a team

- **Spaces:** you have a personal space, and one for each team. Pick the space at the top of **My work**.
- **One editor at a time:** while someone edits a design, others can only read it.
- **History:** every change is saved. Ctrl/⌘+S names a version. You can restore any version.
- **Trash:** deleted work stays for 30 days.
- **Yours**, under **Add**: save a part or a block once and use it in any design of the space.

![History: named versions, restore any](tutorial/f11-history.jpg)

These need a [hosted studio](hosting.md) with accounts.

---

## What was tested, and the limits

Everything in this tutorial was done on a real Pega Infinity **26.1.1** server. Pega 25.1 is checked with Pega's 25.1 build
tools only, apart from an early try of Connect, Record and Run in Pega on 25.1.3.

- **Private servers:** the online studio calls Pega from the internet. If your server is only reachable inside your company
  network, [run the studio there](installing.md).
- **Where components can go:** Constellation decides this. Pega's List views, for example, take only Pega's own Table template.
  See [Where each kind goes](publishing-reference.md#where-each-kind-goes).
- **Recording follows your rights:** work that waits for someone else is reported, not performed.

Next: [Pega-side setup](pega-setup.md), [Troubleshooting](troubleshooting.md)<!-- repo-only -->, [Privacy](privacy.md)<!-- /repo-only -->.
