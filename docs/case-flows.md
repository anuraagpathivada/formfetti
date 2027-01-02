# Redesign a whole case type

Redesign a whole Pega case type: record its screens from a real case, change them, and put them back into Pega or into an app of
your own. You need a [connection to Pega](getting-started.md#connect-to-pega), on a **development** server.

Open the workspace with **Case type** at the top. The steps are on the left:

| Step | What you do |
|---|---|
| **1 Connect** | Connect to Pega and pick the case type |
| **2 Record** | Walk a real case. Every step gets its screen |
| **3 Redesign** | Change the screens, one by one or all at once |
| **4 App pages** (optional) | Set the menu, home page and case page of your own app |
| **5 Publish to Pega** | Put the redesigned screens into Pega, in a branch, with a way back |
| **6 Export app** | Download a React app that runs the case type |

Steps 5 and 6 are both a finish. Do one, or both. Each step shows how far you are, and the button at the bottom takes you to the
next one.

## Connect

1. Click **Connect to Pega** and fill in the server and sign-in. Already connected? Go to the next step.
2. Pick your case type and click **Start**.

No Pega server at hand? Click **Try the sample claim** for [six made-up screens](getting-started.md#try-the-sample-claim), or choose
**Build one by hand** and add stages and steps yourself.

**Another case type later:** open **Manage case types** at the bottom left → **New case type**. The online studio limits
[how many you can keep](hosted-studio.md#how-much-you-can-keep).

## Record from Pega

> Recording creates a **real case** and submits its steps. Use a development server.

1. Choose **Record as**:
   - *Studio operator* works the case with the account from Connect to Pega;
   - *Signed-in user* works it as you. Click **Open the runner and sign in** first.
2. Click **Start recording**.
3. Fill in sample values and click **Submit and continue**. The studio saves the screen as a design and shows the next one.
4. For an approval, choose the **Decision**. Reject records the rejection path.
5. To reach an alternate stage, use **Or move the case to a stage**.
6. Go on until the case is finished, or click **Stop**.

Good to know:

- **Read-only fields** are shown but not sent back to Pega.
- **Several steps at once** are listed under **Parallel steps open**. Record them in any order.
- **What Pega did on its own**, such as stage moves, status changes and correspondence, is listed after each screen. Steps that
  leave nothing in the case history do not show.
- **Recording again** takes [what changed in Pega](#when-pega-changes-after-a-recording). It does not touch your redesigns.
- **No heading:** a recorded screen has none, because Pega already shows the step's name.

### When Pega changes after a recording

A recording is a snapshot. It does not follow later changes in Pega. After a change, record the case type again in the same case
flow. The log names what changed in each step.

- **A step you did not redesign** shows the new screen.
- **A step you redesigned** keeps your redesign and is marked **Changed in Pega**.

To bring the changes into your redesign:

1. Click **Changed in Pega** on the step.
2. Tick what to take. Changes where your redesign has its own label or text are not ticked at first.
3. Click **Take into a new version**. Your earlier version stays in the list. **Use this one** goes back to it.

**Leave my redesign as it is** closes the list. The changes are not offered again.

- **Renamed fields are a guess.** Pega only shows that one field is gone and another is new. Untick the rename to treat them as
  two changes.
- **Whole numbers and decimals** look the same to the studio, so a change between them is not listed.
- **The runner window** can only name the changes. Record as the studio's operator to take them.
- **A step that already shows your published screen** is compared by its fields and their types only.

### Why a recording stops

The **Waiting** panel says why:

| Reason | What to do |
|---|---|
| The case is resolved | You are done |
| The step is in a work queue, or with another person | Let the recording operator work it, or move the case to another stage |
| The case is open but has no assignment | Pega is working on something without a screen. Move the case to another stage if you can |
| A flow problem | Fix the flow in Pega, then record again |

### Who may perform a step

The recorder follows what Pega allows the operator to do. If a work queue has **Roles** (in Dev Studio, on the work queue record),
only operators whose access group has one of them can work its steps. A queue without roles stops nobody.

### The runner window during a recording

Keep the runner window open when you record as the signed-in user. If you close it, the next submit fails and the screen keeps your
values. Click **Reopen the runner** and sign in again.

If Pega then says the case is locked by another user, start a new recording. Pega's lock ends by itself, often after 30 minutes.

## Redesigned screens

1. In **Redesign**, click **Redesign** on a step. The studio copies the recorded screen into a new design and opens it.
2. Change it. The recorded screen stays as it was.
3. Click **Back to case type**.

**Screens to use** decides what **Preview flow**, **Publish to Pega** and **Export app** take:

- *Redesigned where available*: the redesign if there is one, else the recorded screen;
- *As recorded*: always the recorded screen. Your redesigns are kept.

> **Use only the fields the step already has in Pega.** If your redesign reads another field, the preview names it and nothing is
> written. Add the field to the view in App Studio first.

### Groups of fields on one page

Some steps show a whole form of another page, such as Driver details or Vehicle details. Pega keeps those fields in one form of
their own, so the published screen shows that form whole, in the place of its first field:

- It takes the columns of your design. One of Pega's single-column forms becomes two columns, on this screen only. Pega's
  own view does not change, so other screens that use it look as before.
- It has one title. If your design spreads the page over several sections, they become one, with the page's name.

### Versions of a step

A step can have up to 20 redesigns of the same screen. One of them is **In use**. Click the arrow on the card to work with them:

- **Another version** copies the one in use, so that you can try something else.
- **Compare** shows the versions side by side.
- **Use this one** switches to a version. **Use the recorded screen** goes back to the recording.
- **Link a design as a version** adds a design you already have.
- **Remove** takes a version off the step. The design stays in My work.

A redesign goes into Pega only through **Publish to Pega** on this page, because that saves the view first. The normal publish
window refuses it, also after you remove it from the step. In a team space, a case type with redesigned screens cannot be deleted.

## Same look for all screens

<!-- video: series/10-case-type.mp4 | Tutorial 10: Redesign a whole case type. Under a minute, narrated. -->

Give every step form the same new look in one go. This covers the create form, ordinary steps and approvals, not confirmation
screens, case pages or actions that open in a modal.

1. Record the case type first. Steps without a recorded screen are left out.
2. In **Redesign**, go to **Same look for all screens** below the stages.
3. Pick a **Design kit**.
4. Choose **Look in Pega**: follow the application's Pega theme (recommended), or keep the kit's own colours.
5. Pick a **Layout pattern**:
   - *Two columns*: fields side by side, long fields across the full width;
   - *One column*: every field on its own line;
   - *Sections by group*: a titled section for each group of fields.
6. Click **Redesign N screens**.

Every field stays, with Pega's label, required mark, helper text and conditions. Open any screen and change it as you like.
Earlier redesigns stay in My work.

### Lay out one screen with AI

The AI can suggest a better grouping for one screen. It needs [your Anthropic API key](designing-ai-and-sharing.md#ai-assist).

1. Open **Lay out one screen with AI** and pick the **Screen**.
2. Read what is sent and the most it can cost. Field labels, property names and required marks are sent. Case values, choices and
   the server's name are not.
3. Click **Ask the AI for a layout**. The two layouts appear side by side.
4. Click **Use the AI layout for this step** or **Keep the rule layout**.

The AI only groups and orders the fields that are there. It cannot add, remove or rename one. The screen must have been recorded on
this server and application, and be unchanged since. If not, record it again.

### Use your own AI tool

<!-- video: series/14-own-ai-redesign.mp4 | Tutorial 14: Redesign with your own AI tool. Under a minute, narrated. -->

Claude Code, Copilot, Cursor or another AI tool can suggest the layout of every screen at once. The studio needs no API key for this.
[Connect your tool](own-ai-tool.md#connect-it-once) first. It works with the studio on your own computer.

1. Open the case type and go to **Redesign**. Open **Lay out every screen with your own AI tool**.
2. Click **Share the brief**. Your tool can now read what is on each screen: labels, property names, which fields are
   required or read-only and which depend on each other, the names of steps and stages, and the names of your design kits. No case
   values and no server address.
3. Click **Copy**, paste the request in your tool, and add what you want, such as "put the money fields together". The tool sends its
   plan, and the studio's check tells it what to fix.
4. Click **Look for the plan**. Every screen shows its layout now, beside the plan.
5. Untick the screens you don't want. Tick **Use its section names** if you like them; otherwise the studio's own names stay.
6. Click **Use … screens**.

![Redesign → Lay out every screen with your own AI tool: the brief, the request to paste, and the tool's plan beside each screen](tutorial/own-ai-tool.jpg)

Each screen gets a new [version](#versions-of-a-step), so the earlier ones are kept. Nothing goes into Pega until you
[publish](#publish-to-pega).

**Embedded pages:** when a step shows a page of data, such as driver details, as Pega's own form, Pega keeps drawing that form whole. It goes where
its first field is in the plan. The plan's sections inside it show in the exported app only.

The tool groups, orders and names. It cannot add, remove or rename a field: the studio checks every screen against its recording
before it shows it. To see the whole path without Pega, try it on the sample claim.

## All case types together

With more than one case type you can give all of them one look in one go.

1. [Record](#record-from-pega) each case type. The list on this page also names the ones in Pega you have not recorded yet.
2. In the case type steps on the left, choose **All case types together**. It is also in **My work → Case types**.
3. Untick the case types you want to leave as they are. When you are connected, those of another application start unticked. One that is
   set to use its recorded screens is left alone.
4. Choose the design kit, the layout and the look in Pega. Click **Redesign … screens**. Screens that were redesigned before stay as they
   are, unless you tick **Also make a new version**.
5. To let your own AI tool suggest the layouts, open **Or lay out every case type with your own AI tool**. It works as
   [for one case type](#use-your-own-ai-tool), in the studio on your own computer, with one brief for all of them, so the same fields get the same place and name everywhere.
6. Publish or export each case type from the list at the bottom of the page.

![All case types together: the ticked case types, one design kit and layout for all of them, and the button that redesigns their screens](tutorial/all-case-types.jpg)

Each screen gets a new [version](#versions-of-a-step). You publish one case type at a time, so you can look at each one first and put it
back by itself.

## App pages

<!-- video: series/11-your-app.mp4 | Tutorial 11: Export your own app. Under a minute, narrated. -->

This step is only for the app you export. Pega's own portal does not change.

![Case type → App pages: the app shell, Home page and Case page, each ready-made or a design of yours](tutorial/app-01-app-pages.jpg)

1. Choose the look of the ready-made menu.
2. Under **Brand**, type the **Name in the menu**, click **Add a logo** and pick a **Brand colour**.
3. Leave the **Home page** and **Case page** on *Ready-made*, or design your own.
4. Go on to **Export app**.

Each page is one of two:

- **Ready-made:** the app draws the page.
- **My design:** your own design draws it. Press **Design a new one**, or pick a design you have. The list shows only designs that
  fit. If you go back to Ready-made, your design is kept.

[A whole app on Pega](tutorial-app.md) shows how to design each page.

### The App shell

The App shell is the frame around every page. The ready-made one has a menu with My work, My cases, New and Sign out.

| Look | What it is |
|---|---|
| **Original** | A plain menu. Your screens keep their own colours |
| **Daylight** | White pages with a sky-blue accent. New case types start with it |
| **Dusk** | Dark navy with an amber accent |
| **Aurora Glass** | Soft colours behind frosted cards |
| **Soft Tactile** | Warm grey with raised cards |
| **Bloom** | Warm cream with a rose accent |
| **One colour** | You pick one colour, and Calm or Vivid. The light and dark look are made from it |

- Every look except Original sets the colours of the whole app, your screens too.
- **One colour** follows your brand colour. If you move the slider, **Back to the brand colour** undoes it. It adjusts the shades
  until text is readable. Red, green and amber keep their meaning.
- **The logo** can be PNG, JPEG, WebP or SVG, up to 150 KB.

If you design your own App shell, it brings its own look. Its areas are found by name:

| Area | Where it shows |
|---|---|
| **Menu** | Beside every page, or above it |
| **Header** | Above every page. Type a case ID in its search box to open the case |
| **Right pane** | Beside an open case. Below it on narrow screens |

You can delete the Header or the Right pane. In older designs they are called *Top bar* and *Right rail*, and still work.

### The Case page

The ready-made page is the **Case cockpit** or **Simple lists**.

The cockpit shows the title and status, a **Continue** button for the next task, the stages with their dates, the history by day,
attachments and Pulse. Set it up here:

- **Title property:** the property for the title. If it is empty, the app looks for a title in the Summary view, else it shows the
  case ID.
- **Header fields:** up to five, one per line, as `Label | .Property`.
- **Preview with sample data** shows the page.
- **Make it editable…** starts a design with the same parts. It then replaces the cockpit.

**A header field shows "—"?** The app reads the case type's **Summary view**. Add the property to that view in App Studio.

**Simple lists** shows stages, tasks, history and Pulse as plain lists. Case types saved before the cockpit existed keep it until
you change it.

### Step buttons

For each step you can set the words on its **Submit** button, up to 40 characters, such as *Send claim*. You can also hide **Back to
the case**. This works only in the exported app: Pega does not let its own buttons be renamed. Approvals keep Pega's Approve and
Reject.

## Publish to Pega

![Publish to Pega: what happens to each screen, and where it is written](tutorial/11-flow-publish.jpg)

You need Pega 26.1, an unlocked ruleset version and an existing branch. The studio never creates rulesets or branches. Online, you
also need the [setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega). On your own computer, set up
[Set up in Pega](installing.md#step-8-optional-set-up-in-pega) once.

1. Look at **Screens**. Each one is marked **Publish**, **Held back** (with the reason) or **Stays Pega's**.
2. Under **Where it is written**, enter the **Ruleset**, the **Ruleset version** and the **Branch**.
3. Click **Preview changes**. The studio reads each view and lists what would change. Nothing is written.
4. In the review, open a screen to see its changes. Untick a view to leave its screen out.
5. Click **Publish to Pega**. The components are published first. Then each screen is placed on its step.
6. Open a case in the Work Portal and check the steps.
7. Under **Put back or keep?**, choose one:
   - **Put back** returns every view to how it was;
   - **Keep the changes** ends the run. Review and merge the branch in Pega as usual.

**What changes in Pega**

- Only the views of the redesigned steps, in your branch: their template and where each field sits.
- Fields keep the rules and checks they have in Pega. A rule you added in the studio is not written. The review names it, so that
  you can add it in App Studio.
- Each view is saved on your device before it is changed. If that fails, nothing is written.

**If something goes wrong**

- The run stops at the first problem. It says what was done, what failed and what was not tried.
- Put back leaves a view alone if someone else changed it since, and names it.
- **Download snapshot** saves the original views as a file. Do this before you clear your browser data.
- You must put back or keep a run before you can start the next one.
- After **Keep the changes**, undo a screen in App Studio, or throw away the branch before you merge it.

### Check against Pega

Open **Check against Pega**, enter the full key of an open case and click **Compare N screens**. The studio reads each step's view and lists
what differs from your design: fields, field types, order, required marks, labels, helper text and template. It changes nothing.

### Publish all screens

To publish screens you did not redesign too, open **More: publish the other screens as templates too, or download them all**.

- **Publish all screens** puts them into the ruleset as form templates. Then choose each template on its step's view in
  [App Studio](publishing.md#how-to-use-them-in-pega).
- **Download templates + setup guide** gives you a ZIP. Its `SETUP.txt` lists the template for each step.

### Where a change shows up

| Where | When you change a design |
|---|---|
| The canvas and **Preview flow** | At once |
| **Run in Pega** | The next time you click Run in Pega |
| Pega's Work Portal | After you publish again |
| Your exported app | After you export again |

Still seeing the old screen in the portal? See
[After republishing](publishing.md#after-republishing-save-the-application-rule-once).

## Export the app

1. Click **Preview flow** to click through every screen first. **Next** and **Back** follow the stages. Pega is not needed.
2. Click **Export the app**, then **Download .zip**.
3. Set it up as described in [App on a Pega backend](exports.md#app-on-a-pega-backend).

## Stages and steps

**Record** and **Redesign** show the case type like Pega's case designer: stages from left to right, steps below them.

![Record and Redesign: stages left to right, each step showing its screen (as recorded or redesigned)](tutorial/06-steps-redesign.jpg)

- **The label on a card** says which screen the step uses: *Redesigned*, *As recorded*, or *Pega's own screen*.
- **Open** opens that screen on the canvas. Above the canvas, **Back to case type** brings you back.
- **The arrow** on a card shows its details: the type of step, its versions and its link to Pega. **Earlier** and **Later** move
  the step.
- **Click a name** to change it.
- **Alternate stages** are in a row of their own.
- **A stage without screens** says so. Pega runs it on its own.

Leave **Link to Pega** as the recording set it. It holds the flow action and the view, and decides which screen belongs to which
Pega assignment.

## History

In the online studio, **Version history** on the left lists the saved versions of the case type. **Restore** makes one current
again. A studio without accounts has no version history for case types.

![Version history: the case type's saved versions with Restore](tutorial/case-flow-history.jpg)
