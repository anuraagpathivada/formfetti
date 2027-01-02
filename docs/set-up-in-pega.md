# Set up in Pega

After you publish a form, the studio can make the App Studio changes for you: choose the template on a step, place the
fields, create missing properties and add conditions. You see every change before it is written, and you can put the changed
rules back.

## What you need

- **Pega Infinity 26.1** on a **development** server. On 25.1, [do it by hand](publishing.md#how-to-use-them-in-pega).
- **An existing branch** in your application, such as `BP-1`. The studio never creates branches or rulesets.
- **An OAuth client for Pega's authoring tool:** a public client with authorization code, PKCE and the redirect URI
  `http://localhost:8888/callback`. See [OAuth clients](pega-setup.md#oauth-clients).
- **Pega's authoring tool on your computer:**
  - Online studio: start [the setup helper](#the-setup-helper-for-set-up-in-pega) first.
  - Studio on your own computer: Java 17 or newer and the client ID in `.env.local`, as in
    [step 8 of the installation](installing.md#step-8-optional-set-up-in-pega). No helper is needed.

## How a run goes

![Set up in Pega: the step it works on, the branch, the ticked options, and the last run with Put back](tutorial/setup-preview.jpg)

1. [Publish the design](publishing.md) and go to step 4, **Set up**. Is the form already in Pega? Click **Skip to Set up** in
   step 3.
2. Fill in where the form goes:
   - **Case type class**, such as `MyOrg-App-Work-Claim`.
   - **Step view**: the name of the step's view, such as `ReportIncident`.
   - **Flow action**: leave it empty when it has the same name as the view.
   - **Branch for new rules**: the branch that receives the changes.
3. Choose what to do. The usual choices are already ticked. The ⓘ next to each one explains it, and so does
   [the list below](#what-it-changes-on-the-step).
4. Click **Preview changes**. The first time, Pega asks you to sign in in your browser. Use the operator who should make the
   changes: they are saved under that name. Nothing is written yet.
5. Read the list and untick what you do not want. If you unticked something another change needs, that change is unticked too.
6. Click **Apply ticked changes**. Each line then says what it changed, or why it could not.
7. Open a case in the Work Portal and work the step.
8. Happy with it? Merge the branch in App Studio (**Branches → Merge**).

If you change a field, an option or the design after the preview, preview again: Apply only writes what you saw.

**What the lines tell you**

- **Developer checklist:** what Set up does not create, with the App Studio steps. Click **Copy checklist** to pass it on.
- **A failed line:** Set up reads every rule back from Pega. If a rule is not as it was sent, or a test fails, it stops there
  and does not run the rest.
- **Created in this run:** the new rules, shown when a run stops part-way. They stay in the branch.
- **Download proof:** a file for a story or a review, with each change and what Pega read back. Server addresses and
  credentials are hidden, but read it before you share it outside your team.

## Undo: put it back

After Apply, a line at the bottom shows **Last set up**, with how many rules it changed and created.

- **Put back** returns every rule it *changed* (the view, the flow action, the flow, the checks) to how it was. It asks first.
- **Keep** ends the offer. Nothing changes in Pega.

Good to know:

- Rules it *created* stay, because Pega's authoring tool cannot delete rules. They are listed: delete them in Dev Studio if you
  do not want them.
- A rule that someone changed since then is left alone and named. **Download how they were** gives you a file with the old
  versions, to put back by hand.
- Screens added to a flow stay in it, no longer connected. Delete them in Dev Studio.
- After several runs, Put back takes them back one at a time, newest first.
- **Use the same browser.** The old versions are saved there, for the last 12 runs.

## Setting up a form that is already in Pega

You can set up a published form later, or on a second step. Open the design, go to step 3 and click **Skip to Set up**. The
window says which version it uses.

If you changed the design's fields or settings since the publish, publish it again first. The window tells you.

## The setup helper (for Set up in Pega)

**Only for the online studio.** Pega's authoring tool cannot run in a browser. A small program on your own computer, the setup
helper, runs it. You need it for Set up in Pega and for *Explain the Pega application*.

You need **Node.js 22 or newer** from [nodejs.org](https://nodejs.org), and the client ID from [What you need](#what-you-need).

**1. Start it**

1. In the studio, go to **Publish → To Pega**, step 4, and click **Download setup-helper.mjs**.
2. Open a terminal and run the line for your computer, with your own client ID:

   Mac (Terminal):

   ```bash
   cd ~/Downloads && PEGA_AUTHORING_CLIENT_ID=<client ID> node setup-helper.mjs
   ```

   Windows (PowerShell):

   ```powershell
   cd $HOME\Downloads; $env:PEGA_AUTHORING_CLIENT_ID="<client ID>"; node setup-helper.mjs
   ```

3. Keep the window open. It shows a **pairing code**, such as `K7QD-9WXM`.

**2. Pair it**

![Set up in the online studio with the helper's pairing code entered next to Pair](tutorial/setup-helper-pairing.jpg)

1. In the studio, click **check again**. If the browser asks whether the studio may reach apps or devices on this computer,
   choose **Allow**.
2. Enter the code and click **Pair**. The Set up form appears.

**3. Sign in**

At your first **Preview changes**, the studio shows **Sign in to Pega**. Click it and sign in to Pega in the new tab. When the
tab ends on a `localhost` page, close it. The studio continues by itself.

Good to know:

- **The first run downloads** Pega's authoring tool, and Java if your computer has none: about 190 MB, kept in
  `.constellation-studio-setup` in your home folder. The network must allow `github.com` and `api.adoptium.net`.
- **Next time,** start the helper again, pair with the new code and sign in again. A pairing also ends after 12 hours without
  use.
- **It says it stopped pairing?** It was already paired, or it got five wrong codes. Stop it with **Ctrl+C** and start it again.
- **It is safe to keep open:** only your own computer can reach it, it answers only the studio, and only after pairing. It runs
  Pega's tool with your own Pega sign-in, which the studio never sees.
- **It is temporary.** We expect to drop it when Pega or the online studio can do this without it.

## What it changes on the step

These are the usual choices. All are ticked from the start.

- **Use the template on the step's view:** the view gets your form as its template, with each field in its region. Set up copies
  each field from the case type's **Edit** view, or from the step's own view. A field that is in neither is listed for you to
  add. Placed fields are removed from *Additional fields*, so the step does not show them twice.
- **Fields Pega does not have yet** and **Data pages Pega does not have yet:** see
  [What Set up can create](#what-set-up-can-create).
- **Add field conditions:** the design's *shown when*, *required when* and *read-only when* rules become Pega conditions on the
  view's fields. One limit: a Pega field inside your form checks its condition when the step opens, not while you type in a
  field the template draws.
- **Add server checks:** required fields and value checks become a validate rule on the flow action, named `StudioChecks` and
  the view's name. Pega then refuses wrong values from any source, also through an API, and shows your message.
- **Refresh the form when a field changes:** shown when a field has this behaviour (**Rules → Behaviour**). The data transform
  must already be in Pega. Existing refresh conditions stay as they are.

If the regions in the view are in another order than in the form, Set up does not touch the view. It asks you to pick the
template in App Studio.

**Keep Pega's own form.** When your design has sections marked as Pega groups, two more choices appear. They use no template:

- **Group the step's own fields into sections:** puts the step's fields into Pega's own collapsible groups.
- **Split the step into screens:** makes Pega's multi-step form, with Next and Previous. It works only for a step in a screen
  flow (a create form or a multi-step form).

## What Set up can create

Each new rule is a line of its own in the preview. Only ticked lines are created, in your branch.

- **Properties:** one for each field whose property is not in Pega. The preview shows its type and class. Time-only fields go on
  the checklist: add them in App Studio.
- **Data pages:** a list data page with its report definition, when the page has no parameters and its columns are properties
  of the case type. Others go on the checklist.
- **When rules:** when the design names a When rule that Pega does not have and also holds its condition. Not for read-only
  rules, as Pega advises.
- **PegaUnit tests** (under **More options**): one per data page (it must return rows) and one per When rule. They run right
  after they are added. A When rule gets a test only when its condition uses *is* or *is not* on text fields.

Tests need an existing **test ruleset**: enter its name under **Test ruleset**. Without it, no tests are added. To make one in
Dev Studio:

1. Open the application rule. Under *Application rulesets*, add a last row, such as `MyAppTests:01-01`.
2. Click its **Open** icon and choose **Create and open**.
3. On the ruleset's **Category** tab, tick *Use this ruleset to store test cases*.
4. Save the ruleset, then the application.

**Choices from a data page are checked too.** For a dropdown that reads a data page, the preview says whether its value field is
unique. If it repeats, the list shows duplicates: choose a unique field, usually `pyGUID` or `pyID`.

## Set up on a case action (a screen that opens in a modal)

When the design's **Opens in** is **Modal** ([Design settings](designing.md#opens-in-a-page-or-a-modal)), it goes on a case
action, such as *Edit details*, instead of a step.

1. Enter the **Case action**, such as `pyUpdateCaseDetails`. **Find case actions** reads the list from Pega.
2. Leave **Its view** empty when it has the same name.
3. Preview and apply, as for a step.

The action must already exist on the case type: the studio never creates flow actions. If Set up does not find the view, open the
flow action in Pega, note the view it shows and enter that. If the view belongs to a parent class, first save a copy in the case
type's class.

## Optional extras

They are under **More options**, and off unless the text says otherwise. Some appear only when the design has the matching part.

- **With PegaUnit tests** (on from the start): see [What Set up can create](#what-set-up-can-create).
- **Reset the template's settings to the design:** after you publish again, the step keeps the labels, Required and choices that
  were set in Pega. Tick this to use the design's values instead, for this run only.
- **Show the step's alert as Pega's banner:** Pega draws the design's alert as its own message banner. You create the Dynamic
  Text rule in App Studio (the checklist says how) and enter its name here.
- **Check Pega's auto-save for this case type:** only reads the setting. To turn it on: App Studio → the case type →
  **Settings → General → Autosave assignment forms**. It counts for every step of the case type.
- **Submit values set by form refresh:** Pega does not save a value that a form refresh sets in a field the step does not show
  as editable. This lists those values in the flow action's **Properties to submit**, so Pega saves them.
- **Announce list changes after this step:** after Submit, lists on other people's open screens read their data again. It adds
  an activity, which carries a Pega guardrail warning. If the flow action already runs another activity after Submit, Set up
  does not change it, and the checklist says what to add.
- **Add Pega's own widgets to the case page:** adds Attachments, Related cases and Case hierarchy to the case page's
  **Utilities**, when they are missing. Case hierarchy does not show on mobile. Related cases and Case hierarchy show in the
  Work Portal only, not in the runner. Pulse, stakeholders and history go on the checklist.
- **Suggest existing Insights for the charts and KPIs:** names the closest Insight for each chart and how to place it. It writes
  nothing.

**Not in Set up: these you do in App Studio**

- **Format as people type (Input Format):** Pega's tool cannot create this rule. When a field's check has a fixed shape,
  **Checks** shows the App Studio steps and the pattern. Pega saves the value **without** the separator: a user sees `AB-123`,
  Pega saves `AB123`. Change the field's check to match that.
- **More information (ⓘ):** App Studio → **Data model** → the field → **Advanced → Additional info**. In read-only views, Pega
  shows it only when the When rule `pyEnableAdditionalInfoIconForDetailsView` is true.
- **Files from a conversation:** to file them under a category, add an Attachment field to the step, in the question's region.
  Without it, the files are attached to the case.

## How it works and what to expect

- **It uses Pega's own tool**, the
  [Infinity Authoring tool](https://github.com/pegasystems/infinity-ai-plugins), with your Pega sign-in. No AI is involved: the
  same design always gives the same changes.
- **Everything goes into the branch you name.** A rule from the application's ruleset is copied into your branch, and the
  original stays as it was.
- **"Branch ruleset not candidate"** means that the rule is already in another branch. Set up stops before it writes anything and
  names that branch. Use that branch, or merge it first.
- **The branch's rulesets must exist.** Set up also stops when a ruleset such as `<ruleset>_Branch_<branch>` does not exist yet.
- **It asks Pega first** whether your application can use the published form. If not, nothing is written.
- **It leaves notes on the branch:** open tasks and a short summary, for the next person or session. Put back does not remove
  them.
- **Pega's review findings** are shown on the line. Nothing is changed because of them: you decide.
