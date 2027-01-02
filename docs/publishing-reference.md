# Publishing reference

Details to look up when you need them. To publish step by step, start with [Publish a design to Pega](publishing.md).

- **What you publish:** [the kinds](#the-kinds), [how the studio decides](#how-the-studio-decides),
  [names](#names), [Also publish as…](#also-publish-as), [where each kind goes](#where-each-kind-goes)
- **Fields:** [Pega fields](#pega-fields-configure-fields-like-any-pega-view),
  [data reference fields](#data-reference-fields-pick-a-record), [fields without a property](#fields-without-a-pega-property)
- **Look and words:** [look in Pega](#look-in-pega-the-apps-theme-or-the-designs-own-colours), [translations](#translations)
- **For developers and testers:** [test IDs](#test-ids-for-automated-ui-tests),
  [accessibility issues in Pega's controls](#known-accessibility-issues-in-pegas-own-controls),
  [component libraries](#publish-as-a-pega-component-library-pega-261),
  [package versions](#which-package-versions-the-publisher-uses), [known gaps](#known-gaps)

## The kinds

| Kind | What you select | What it is in Pega | Use it for |
|---|---|---|---|
| **Form template** | The whole design, or a part with fields | A view template (FORM) | The whole screen of a step |
| **Field** | One field | A Field component for one property type | One property shown your way, in any view |
| **Widget** | A part without fields, or one part that reads a data page | A PAGE/CASE widget | A header, a KPI, a live list or chart on a page |
| **Read-only display** | **Also publish as…** | A view template (DETAILS) | Case data to read, on a case page |
| **Editable widget** | **Also publish as…** | A PAGE/CASE widget | Case fields to edit and save on a case page |
| **Companions** | Nothing: the studio adds them | Fields and widgets that a form template needs | Range sliders, timelines, live data |

## How the studio decides

**Publish → To Pega** always publishes the whole design as a **form template**. To publish a part, select it and click **Export**
(the box icon) at the top of its settings, or press **⌘K** (Ctrl+K on Windows) and choose **Export selection as DX component**.
The window shows **Publishes as:** with the reason.

![Export as DX component: "Publishes as: Form template (FORM)" with its reason, the part levels and the guardrail line](tutorial/publish-publishes-as.jpg)

| You selected | It publishes as |
|---|---|
| One field | A **Field**. Its type follows the field: a dropdown is a Picklist, a currency input a Decimal-Currency |
| Anything with a field or a record layout in it | A **form template** |
| One part that reads a data page, alone or in a card with a heading, text, badges or dividers | A **live widget** that reads the data page in Pega |
| One Pega case widget (case summary, stages, Pulse, attachments, related cases and so on), alone or in such a card | A **live widget** on the open case. It reads and changes that case as the signed-in user |
| Anything else | A **static widget**: it shows what you designed, with sample data |

A range slider with two properties is not one Field: it publishes as a form template.

Below the reason, the window counts the parts by [level](designing.md#pega-custom-or-app-only-the-level-of-every-part) (Pega,
Custom, App only, Mockup) and says how many custom component rules you add. Pega raises a guardrail warning for each one.

### A widget that reads a data page

- **Data page without parameters:** set the source and the columns in the widget's gear in App Studio, under **Data page**. Until
  you pick a data page there, the widget reads the one from the design.
- **Data page with parameters:** the gear has settings for the data page's name and its parameters.
- **A parameter from the case** (`@P .Property`) works on a case page. A landing page has no case, so the widget waits for a
  value. Pega's way to set one is a `pyDefault` data transform in the application's UI pages class, limited to that page with
  `Param.pageID == "<landing page rule name>"`.

![The widget's gear: a Data page section with Pega's source and one property per column](tutorial/pub-05-data-page-gear.jpg)

![The widget on a case, showing the data page's rows](tutorial/pub-06-data-widget-live.jpg)

A **static widget** shows its title in a card header, like Pega's own widgets, and the design below it. Its **Maximum height**
setting limits its height.

### Used for

What you choose under **Used for** in [Design settings](designing.md#used-for) changes these checks:

- **Step form with a field that has no Pega property:** an error when you publish. See
  [Fields without a Pega property](#fields-without-a-pega-property).
- **Page content or App page with inputs:** an error, because Pega saves values only from a step form.
- **Single field that is not exactly one field:** an error.
- **App page:** cannot be published. The [exported app](exports.md) draws app pages.
- **Page content or Single field, but you choose Publish → To Pega:** you must confirm, because this makes a form template. It
  asks only when you set *Used for* yourself.

## Names

A component's key is `Organisation_Library_Name`, such as `Studio_Forms_RecipeReview`. Views point at this key.

- **Suggested names** carry the kind: `Studio_Forms_…`, `Studio_Fields_…`, `Studio_Widgets_…`, `Studio_Details_…`, and
  `Studio_Flows_…` for the screens of a case type. You can change every part. The studio suggests your last name next time.
- **A static and an editable widget** of the same design get the same suggested name. Rename one to keep both.
- **Do not put dates in a name:** each new name must be chosen again in every view. To keep versions, publish into a new
  ruleset version that the application's owner makes in Pega.
- **Published again:** a form template that is already in Pega gets the next name (`…V2`), as described in
  [Publish a change](publishing.md#publish-a-change).

### What a republish under the same name keeps

- **Settings made in App Studio stay:** properties, labels and data page settings live in the view, not in the component.
- **Fields keep their property**, also when you moved or renamed them in the design.
- **A new field** has no property in the view yet. Add it in its region, or pick its property in the template's settings, or run
  Set up in Pega.
- **A removed field** leaves its old setting in the view, and Pega still reads that property. A leftover list setting can stop the
  step from loading. Set up in Pega writes the settings again without it.
- **Another kind under the same name breaks views.** A view with a form template cannot use a Field or a widget. Use a new name.

### The overwrite warning

The studio remembers what this browser published. It warns, and asks for a tick, when you are about to replace a component that
was last published:

- from another design, or from another part of this design;
- as another kind, or as the other sort of widget (static or editable).

When you publish again, the window also lists which fields keep their property, which are new and which are removed. It does not
compare texts, layout or data page settings.

**Its limits:**

- **Pega itself does not warn.** It replaces a component of the same name, whatever its kind.
- **The record is in this browser only.** Components published from another browser, or outside the studio, give no warning. The
  window says so when you typed the name yourself.
- **It is the same for all your spaces.** After you switch, a warning about "another design" can be wrong.
- **Companions** are published too, but the warning and the list cover only the main component.

## Also publish as…

Publishes the same content as other kinds at the same time, each under its own name. You find it in step 2 of **Publish → To
Pega** and in **Export as DX component**.

![Also publish as… with both offered kinds ticked, each with its own suggested name and component key](tutorial/also-publish-as.jpg)

| Your content | What you can add |
|---|---|
| Several fields | **Editable widget**, **Read-only display** |
| One field | **Field** (or **Form template**, when the Field is the main one), **Read-only display** |
| No fields | **Widget** (or **Static step screen**, when the widget is the main one): a step's screen that saves nothing |

- Nothing is offered for an app page, a live data widget or a display-only snapshot.
- Two components cannot have the same name.
- They are published one after another, the main one first. If one fails, the rest are not tried, and what was published stays.
- Your ticks are remembered for this design, so the copies stay up to date.

### Read-only display

It has the design's layout and look, but every field is a label with the case's value. Nothing can be typed or saved. *Shown
when* rules work; value checks and upload areas are left out. Pega's own fields go in **Region A**.

In App Studio, choose it as the template of a **Details** view (Other Views → **Partial**). A form view does not list it.

### Editable widget

It shows the design with values from the **open case**, and a **Save** button that uses Pega's **Edit details** action.

![An editable widget on a tab of a case in Pega's portal: the case's fields in the design's layout, Save, and "Saved to the case."](tutorial/editable-widget-case-tab.jpg)

- **Only on a case page.** On a landing page it shows a note instead of fields.
- **Only fields in the case type's Edit details view can be saved.** Others are read-only, with the reason.
- **Some kinds are always read-only here:** file uploads, signatures, multi-selects, references, rich text, timers and rankings.
- **Every field needs its Pega property in the studio.** A widget has no setting for it in App Studio. A range also needs a
  property for its upper value.
- **Save checks first:** if a required field or a value check fails, it shows the message and sends nothing. Then Pega's own
  checks run.
- **If Pega refuses,** it shows Pega's message, or says that someone else has the case open, that the case changed since it was
  loaded (reload and try again), or that you may not edit the case.

Place it on a case page: **Full Page View → Tabs** → a tab → **Region A → Add → Widgets**, or in **Utilities**.

### Where each kind goes

| Place in App Studio | What to put there |
|---|---|
| Other Views → **Form** (a step's view) | Form template |
| Other Views → **Partial** (Details) | Read-only display |
| Any view, a property's gear → **Display as** | Field |
| Full Page View → **Tabs** → a tab's region | Widgets. The editable widget saves here |
| Full Page View → **Utilities** | Widgets. They open from an icon in the side rail |
| Full Page View → **Summary** | A Field, under Display as. Pega offers widgets here too |
| Landing pages and Home | Widgets |
| Other Views → **List** (tables) | None: Pega does not accept a custom table template |

- **Width in Utilities:** a widget gets **368 px** there. Design it with the **368** button in the canvas toolbar. A table with
  more than 3 columns, or a board, scrolls sideways.
- **Pega's UI Designer** (the purple tab in the portal) lists only Pega's own widgets. Place yours in App Studio. From Infinity
  '26 you can also add a widget on the landing page's rule form in Infinity Studio.

## Pega fields: configure fields like any Pega view

**Publishing mode** in step 2 decides who draws the fields:

| Mode | Who draws the fields | Where you set them |
|---|---|---|
| **Pega fields, set up with Pega's gear** (recommended) | Pega | Each field's gear in the view |
| **Fields drawn by the template** | The template, as designed | The template's settings in the view |
| **Display-only canvas snapshot** | Nobody: it is a picture | Nothing to set, nothing is saved |

The rest of this section is about **Pega fields**. Each field has **its own region**, named after it. You add the property there
and set it with Pega's gear: label, Display as, placeholder, helper text and conditions. The template shows it at the designed
place. An empty region shows a dashed box in the form.

![The gear opens Pega's own field window: Display as, label, edit mode, placeholder, helper text and conditions](tutorial/pub-03-field-gear.jpg)

Some parts are different:

- **Rating, slider, toggle group and tags:** Pega has no such control. The publish adds a Field component for each one, such as
  `Studio_Fields_RecipeFormRating`. Choose it under **Display as** in the field's gear. Set up in Pega does this for you.
- **User reference and Location:** Pega's own controls, each in its own region. A **map** is placed by Set up only when its
  property is a Location field in Pega.
- **A layout marked Make it a Pega group** (**Data → In Pega**): one region for the whole group. Set up fills it with a Pega Group.
  It can hold fields only.
- **Parts Pega has no field for** (a range with two properties, charts, timers, your own components): the template draws them. Set
  them in the template's settings.

**Rules.** *Shown when* works at once. *Required when*, *read-only when*, *warn when* and value checks do nothing in Pega fields
until they are in Pega. Set up in Pega adds them with **Add field conditions** and **Add server checks**. By hand, set conditions
in each field's gear, and value checks in a validate rule.

![On a case: with Difficulty level Advanced, Pega shows Estimated cooking time and marks it required](tutorial/pub-07-condition-required.jpg)

**Good to know**

- **Changing back to a Pega template** (such as Default form) moves the fields into that template's list. Remove the ones you do
  not want.
- **Changing the mode under the same name:** the views that use the template need their fields placed or bound again. The window
  says so. A template keeps the mode it was last published with.
- **Fields of an embedded page** (`.CookingDetails.CookingTime`): App Studio → **Add** → the page → **Fields**. Set up does it too.
  When Pega draws the page as one form of its own, all its fields come together where you placed the first one, and sections that
  held only the others are left out.
- **A field inside a list of pages** cannot be a form field. Use a table or a repeating view.

### Data reference fields (pick a record)

A data reference lets the user pick a record of a data object, such as a customer or a product. In the form it is **Pega's own
picker**, at the designed place.

![A published form in Pega's portal: Pega's own Recipe collection picker in its designed place, between the other fields](tutorial/pub-08-data-reference.jpg)

**1. In Pega, once per field** (App Studio, the case type):

1. **Data model → Add field**, type *Data reference*. Choose the data object, and *Single record* or *List of records*.
2. **UX → Other views → Edit → Add → Fields**, and add the field. In its gear, set **Display as**, the data source (such as
   `D_RecipeCollectionList`) and the display field. Set up copies the field from this view.

**2. In the studio:**

1. Add a **Reference** part for one record, or a **Multi-select** or **Checkbox group** for a list.
2. Set its **Pega property**:
   - one record: the field, then `.pyGUID`, such as `RecipeCollection.pyGUID`;
   - a list: the field itself, such as `PairedRecipes`.
3. For a list, set the **Label property** too, such as `.CuisineType`. Without it, the choices can show the record's key.
4. Publish with **Pega fields, set up with Pega's gear**.

**3. Place it:**

- **With Set up in Pega:** tick **Use the template on the step's view**. A single record keeps its Display as and data source from
  the Edit view. A list becomes Pega's Combobox or Checkbox group, as designed.
- **By hand:** in the region named after the field, choose **Add → Fields** and the field. Set its gear and save.

The part's **Data page** option changes only what you see on the canvas. In Pega, the field's gear decides.

## Fields without a Pega property

You can publish a field without a property: tick **Publish anyway** in step 1. It saves nothing until it has a real property.

| Published as | What Pega shows | How to link it later |
|---|---|---|
| Form template | The studio guesses a property name from the label. If it does not exist, Pega refuses the step when someone types: "The page contains an undefined property…". With no name at all, the field is disabled: "Bind this field to a case property." | In App Studio: the view → the template → the field's property setting |
| Read-only display | No value | The same |
| Editable widget | "No Pega property was chosen for this field, so it cannot be saved." | Only in the studio. Then publish again |

![A published form in Pega's portal: Tasting notes has no real property, and Pega shows "The page contains an undefined property"](tutorial/field-without-property.jpg)

**Better: set it in the studio before you publish** (**Basics → Saves to**). It then works for every kind, in Run in Pega and in
the exported app. Set up in Pega can create a property that does not exist yet.

**A field you add later** says "Bind this field to a case property." in views that already use the template under that name. Pick
its property in the view once, or run Set up in Pega.

## Look in Pega: the app's theme or the design's own colours

![Step 2 of the publish window: Look in Pega next to Publishing mode, with its note](tutorial/look-in-pega-select.jpg)

| | **Follow the app's Pega theme** (recommended) | **Keep the design's own colours** |
|---|---|---|
| Colours, corners, font | From your application | From your design |
| When the application's theme changes | Changes with it, no new publish | Stays the same |
| Light and dark mode | Follows the portal | You must check both |
| Choose it when | The screen should match the rest of Pega | The screen should stand out, or you cannot change the theme |

- **Want all of Pega in your look?** Follow the theme, and add your look to Pega as its theme: **Look → Kit → Use in Pega**
  ([how](designing-look.md#use-the-look-in-pega)). It also changes the portal and Pega's own screens.
- **Which one is chosen at first?** Follow the theme. But a design with a kit other than Pega Cosmos starts with its own colours at
  its first publish. *Keep the design's own colours* is remembered for the component.
- **"Check Pega's light and dark mode":** a colour of yours may be hard to read there. Your colours are published as designed.
  Open the step in the portal in both modes, or click **Make it readable for me** to use the nearest readable shade
  ([Readable in light and dark](designing-checks.md#readable-in-light-and-dark)).
- **What a Pega theme cannot set** stays as designed: gradients, the details of sliders, badges, cards and buttons, colours on
  single parts, and colours inside charts. The window lists them.
- **App Studio's preview** always shows Pega's default theme. Check the look in the portal.
- **An exported app** always has the design's own look.

## Translations

In **Pega fields** mode, Pega translates the field labels like any other field. The other words are sent with the component:
headings, texts, buttons, chart labels, column names and messages. Pega's localization looks them up when the form opens. Without a
translation, the words stay as designed.

- **To translate them,** use Pega's **Localization wizard**. The studio does not translate, and Set up does not write
  translations.
- **Messages with a number or a name** use a placeholder: translate `Enter {0} or more.` and keep `{0}`.
- **To change words without publishing again** ('25 and '26):
  1. Create a localization rule labelled `<application name>_overrides`, context **bundle**, applied to `@baseclass`, with the
     words and their new text.
  2. Save it and generate the localization bundle. If there is one already, delete it first.
- **To test:** Pega uses the browser's language, unless the operator's profile sets a locale.

## Test IDs for automated UI tests

UI tests (Playwright, Pega's Business Actions) find a field by its `data-testid`: `<Test ID>:<type>:control` for the control, and
`…:label` for its label. The type is `input`, `text-area`, `select`, `number-input`, `currency-input`, `phone-input`, `slider`,
`date-input` or `checkbox`.

Step 2 of the publish window lists them under **Test IDs for UI tests**. **Copy Playwright locators** copies a ready file, with
Pega's Submit and Cancel buttons.

- **Pega fields:** the Test ID is the field's label, or the Test ID from its gear. Two fields with the same label get the same
  ID, and the checks warn about it. Pega leaves the label out for a date and a checkbox: set a Test ID in the gear.
- **Fields drawn by the template:** the Test ID is the property, such as `Servings:number-input:control`. An option of a radio
  group, toggle group or rating is `<property>:<value>`.
- **In Run in Pega:** the same IDs, except:
  - a date has three parts: `<property>:date-input:control-month`, `…-day` and `…-year`;
  - Submit and Cancel have none: find them by their text;
  - fields have none when the step does not use the published template.

## Known accessibility issues in Pega's own controls

Some parts become Pega's own controls, such as a date field, a rich text editor or a table of a page list. If Pega lists a known
accessibility issue for such a control in your version, the checks show a note with Pega's workaround and the source. Not
connected? Then you see only the issues that are still open.

Two examples: screen readers do not announce "No results" in an empty Pega table (24.2.1 to 26.1.1), and table columns cannot be
moved with the keyboard (25.1). The studio cannot change Pega's controls.

## Publish as a Pega component library (Pega 26.1)

A library holds several components under one name and version, such as `Formfetti_Forms` 1.0.0. Pega recommends it. It is offered
only on Pega 26.1 and only in a studio on your own computer.

1. In step 3, open **More options**. Under **Package as**, choose **Pega component library**.
2. Check the **Library version** and publish. The result says *Read back from Pega: all listed*, or names what is missing.
3. In Infinity Studio, open **App → Records → User Interface → Component Library** and open the library.
4. On its **Components** tab, tick each component. Save, save the application rule too, and refresh the browser.

> **Do steps 3 and 4 after every publish:** Pega clears the ticks each time.

- **Pega replaces the whole version** at each publish. So the studio sends all its components again, built from the designs saved in
  this browser. If it cannot rebuild one, for example one from another browser, it refuses and sends nothing.
- **Not possible:** a branch ruleset, a name that is already used by a standalone component, or **Also publish as…** in the same
  publish.
- **The Build Date** in Pega can show 31/12/1969. It does no harm.
- **The list of libraries** comes from your operator's default application. The result names it.

## Which package versions the publisher uses

Pega loads your component inside its own page, so it is built with the versions Pega recommends: Cosmos for your Infinity patch,
React 18, styled-components 5 and TypeScript 5.5. These are not the newest on purpose: with other versions, a component can load and
show nothing.<!-- repo-only --> Details: [Package versions and upgrades](version-policy.md).<!-- /repo-only -->

Before the build, the component must pass Pega's config check and Pega's own lint rules. An error or a warning stops the publish.
Components the studio makes pass them, so you should see this only for your own React code. If not, please report it.

**To review or change the code,** open **More options** in step 3 and click **Download DX source**. You get the source with a mock,
stories, a test and docs, for a `@pega/custom-dx-components` project.

## Known gaps

The studio was tested on Pega Infinity 26.1.1 and 26.1.2. Not yet seen working in Pega:

- everything on Infinity **25.1**: it is only checked with Pega's 25.1 builder and lint;
- an editable widget when the case is locked, or changed by someone else;
- a read-only condition placed by Set up;
- slider, toggle group and tags under Display as (the rating was seen working).
