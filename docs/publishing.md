# Publish a design to Pega

Turn a finished design into a form template in your Pega application, then use it on a step. It works the same in the
online studio and on your own computer. Use a **development** server, never production.

## What you need

- **A connection to Pega:** [connect the studio](getting-started.md#connect-to-pega) and choose your Pega version there.
- **The right to publish:** the connection's access group needs
  [developer or admin rights](pega-setup.md#publishing-components).
- **An unlocked ruleset version** in your application, such as `CustomConstellation:01-01-01`. The studio never creates
  rulesets.

Give every field its Pega property first (**Basics → Saves to**). If a property does not exist in Pega yet, Set up can
create it in step 4 (Pega 26.1).

## How to publish

<!-- video: series/09-publish.mp4 | Tutorial 9: Publish, set up, put back. Under a minute, narrated. -->

Open the design and choose **Publish → To Pega**. A window with four steps opens.

### 1. Checks

![Step 1 of the publish window: the design's findings, Fix them for me and Continue](tutorial/publish-sheet-checks.jpg)

1. Read the findings. Click **Fix them for me** to apply every fix the studio can make by itself.
2. Fix the errors that are left. They hold **Continue** until they are fixed, or until you tick **Publish anyway**.
3. Optional: run **Test this screen**. It draws the design filled in, empty, read-only and with errors, and checks each
   one. [More about the test](designing-checks.md#test-this-screen).
4. Click **Continue**.

### 2. What goes in

![Step 2: the publishing mode, the look, the name and the list of fields](tutorial/pub-01-pega-fields-dialog.jpg)

For a first publish, you can leave everything as it is and click **Continue**. These are the choices:

| Choice | What it means |
|---|---|
| **Publishing mode** | **Pega fields, set up with Pega's gear** (recommended): your layout, with Pega's own fields in it. [The other modes](publishing-reference.md#pega-fields-configure-fields-like-any-pega-view) |
| **Look in Pega** | **Follow the app's Pega theme** (recommended) uses your application's colours and font. **Keep the design's own colours** keeps yours. [Compare them](publishing-reference.md#look-in-pega-the-apps-theme-or-the-designs-own-colours) |
| **Name in Pega** | Click **Change** to edit it. **Label in App Studio** is the name you will look for in Pega, so make it easy to recognise |
| **What gets published** | Open it to see each field and where it goes |
| **Also publish as…** | Publishes the same content as a widget or a read-only display too. [When to use it](publishing-reference.md#also-publish-as) |

### 3. Review and publish

![Step 3: the ruleset, its version and the publish button](tutorial/publish-sheet-review.jpg)

1. Enter the **Ruleset** and **Ruleset version**.
2. Read any warning. If a publish would replace a component made from another design or of another kind, you must tick a
   box first.
3. Click **Publish to Pega**. It takes about 20 to 40 seconds, and up to 15 seconds more after a quiet period online.

The studio checks and builds the component with Pega's own tools before it sends it. If a check fails, nothing is sent and
the window shows the reason. If the ruleset version does not exist, or Pega does not let you search for it, nothing is sent
either.

When it is done, click **Continue**.

### 4. Set up

![Step 4 after a publish: the result with Run in Pega, and Set up in Pega below it](tutorial/publish-sheet-done.jpg)

*Published to Pega* means the component is in your ruleset. No step uses it yet. Open **What Pega accepted** for the
details.

- **"Component Not Found":** the studio also asks Pega whether your application can use the component (online, only when
  the [setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) is paired). If the answer is no, add the
  ruleset to your application, or publish to a ruleset that is already in it.
- **Run in Pega** opens a real case with your design. The runner draws the design itself, so still check the published
  component in Pega's portal.

Now put the template on a step, in one of two ways: let the studio do it, or do it by hand.

## Set up in Pega (Pega 26.1)

On Pega 26.1, step 4 can choose the template and place the fields for you, in a branch. It can also add the missing
properties, the conditions and the server checks. You see every change first, and you can put the changed rules back.

Follow [Set up in Pega](set-up-in-pega.md). On Pega 25.1, do it by hand.

## How to use them in Pega

Work in a branch, or save a copy of the view before you change it.

**A form template** (what **Publish → To Pega** makes):

1. In App Studio, open the step's view and choose **Edit**.
2. Pick your template in the template list. Look for its label.
3. The template has one region per field, named after it, such as *Servings (.Servings)*. In each region, choose
   **Add → Fields** and pick that property.
4. Click the **gear** of a field to set its label, Required, Disabled and Visibility, as in any Pega view. A slider, rating,
   toggle group or tags field needs one more choice: your component, under **Display as**.
5. Save the view, then open a case in the Work Portal to check it.

![App Studio: one region per field, each with Pega's field and its gear; the preview shows them in the designed card](tutorial/pub-02-fields-in-regions.jpg)

Did you choose **Fields drawn by the template** in step 2? Then there are no fields to add. Pick each field's property in the
template's settings instead. They are grouped by field.

**A Field or a widget.** To publish one part of a design, select it and click **Export** (the box icon) at the top of its
settings.

- **Field:** in a view, open the gear of a property of the same type and choose your component under **Display as**.
- **Widget on a landing page:** open the portal (such as **Work Portal**) → **Portal navigation** → the page, then
  **Region A → Add → Widgets**.
- **Widget on a case page:** open the case type → **UX → Full Page View**, then add it to a tab's region or to
  **Utilities**.

[Where each kind goes](publishing-reference.md#where-each-kind-goes) lists every place.

**What works in the published form**

- **Rules in Pega fields mode:** *shown when* works at once. *Required when*, *read-only when* and value checks do nothing until
  they are in Pega: use Set up (**Add field conditions** and **Add server checks**), or set them in Pega yourself.
- **Rules on fields the template draws:** the template applies them itself. Pega's Submit waits until every required field
  is filled in and every value is valid.
- **Values that must always be right**, also through an API, need a check on Pega's server: tick **Add server checks** in
  Set up, or add a validate rule to the flow action.

## Publish a change

Change the design and publish it again. When the form is already in Pega, the studio publishes it under the next name, such as
`…V2`, and says so. Open portals then load the new version at once.

The step still uses the earlier version. Run [Set up in Pega](set-up-in-pega.md) again, or pick the new template in the view.
Other views that use the earlier version do not change.

The studio cannot always give a new name. It publishes over the same name when:

- you publish a Field, a widget, or a Pega component library;
- this browser did not make the earlier publish;
- you work online and the setup helper is not paired.

If Pega gives no clear answer about the name, click **Check again**, or tick **Publish under this name without the check**.

> **Pega replaces a component of the same name without asking**, even one of another kind. The studio only warns about what was
> published from this browser. If you type a name yourself, make sure nobody else uses it.

[What a publish over the same name keeps](publishing-reference.md#what-a-republish-under-the-same-name-keeps)

### After republishing: save the application rule once

**The old version still shows?** Browsers keep a component for 7 days when its name stays the same. The studio tells you with a
line that starts with *Republished*.

- **For everyone:** in App Studio, open the Application menu → **View Application Rule** → **Save**. You do not need to
  change anything. Portals that are already open need a reload.
- **Only for you, while testing:** use a private window, or open the browser's DevTools → **Network**, tick **Disable cache**
  and reload.

## Good practice

- **Try before you publish:** Run in Pega shows the design on a real case and publishes nothing.
- **Use a ruleset of its own** for these components, never a locked or production one. Move them to other environments with
  your normal deployment, not by publishing again.
- **Keep names clear:** one organisation for your team, one library per area.
- **Show real data:** connect tables, lists, charts and KPIs to data pages. Sample rows are only for designing.
- **Keep forms short:** more than 15 fields in one view gives a warning.
- **Know the cost:** Pega '26 raises a guardrail warning for each custom component, and your team maintains it through Pega
  upgrades. Step 2 says how many you add.

## Next

- [Set up in Pega](set-up-in-pega.md): let the studio put the form on a step, and put it back.
- [Publishing reference](publishing-reference.md): kinds of component, names, data reference fields, translations, test IDs.
- [Case types](case-flows.md): publish all screens of a case type in one go.
- [Troubleshooting](troubleshooting.md): messages and what to do.
