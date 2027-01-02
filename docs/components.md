# Component reference

Every part the studio offers (95), as it looks on the canvas with its sample content. Drag one from **Add → Parts**, or
click it to add it to the selected layout. It starts with the twenty parts most screens need; **Show everything** at the end
(or the search box) is there for the rest. Every text, list and setting below is edited on the right, under **Settings**.

Also listed: **Your component** (your own components, added from **Add → Yours**) and 4 retired parts (Static table, Pagination, Promoted filters, App navigation), which older designs still use but Add no longer offers.

**What "Custom" costs.** A part marked **Custom** below is drawn by a custom component inside Pega. From Infinity '26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade. See [the level of every part](designing.md#pega-custom-or-app-only-the-level-of-every-part).

## Layout

### Columns

Responsive, equal-width columns. It holds other components.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Make it a Pega group, Can be collapsed, Starts a new screen.

**In Pega:** Custom. Pega can also do this with Pega's form templates (one, two or three columns).

![Columns](tutorial/component-row.jpg)

### Stack

Arrange content vertically. It holds other components.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Make it a Pega group, Can be collapsed, Starts a new screen.

**In Pega:** Custom. Pega can also do this with Pega's form templates (one, two or three columns).

![Stack](tutorial/component-column.jpg)

### Free canvas

Place and size anything anywhere. It holds other components.

**In Pega:** Custom. Pega can also do this with Pega's form templates (one, two or three columns).

![Free canvas](tutorial/component-free.jpg)

### Card

A surface for related content. It holds other components.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Make it a Pega group, Can be collapsed, Starts a new screen.

**When clicked** (Rules): nothing, open a web page, open a case or open one of the case's actions.

**In Pega:** Custom. Pega can also do this with Pega's form templates (one, two or three columns).

![Card](tutorial/component-card.jpg)

### Conversation

Ask the fields inside one at a time, as a chat. It holds other components.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Summary of answers at the end, Assistant avatar.

**In Pega:** Custom.

- **Text** is the assistant's opening message; **Supporting text** is its name (e.g. *Recipe assistant*).
- Each field becomes a question, in order: text inputs and text areas are typed answers, picklists, radio buttons and
  toggle groups become buttons (up to five) or a searchable list (more), checkboxes and switches Yes/No, dates a date
  picker, sliders a number, ratings stars, and an **upload area an attachment question** (files are attached to the
  case in exported apps, Run in Pega and the published template). A field's helper text shows under its question.
- Optional questions can be skipped; every answer can be changed later; a summary of all answers ends it.
- Answers are stored under each field's Pega property, so the case gets the same values as from a normal form.
- Follows Pega's form rules: no placeholders, the Next button is never disabled (an empty required answer shows its
  error on the question).
- While editing, the fields show normally inside a dashed frame; **Preview** runs the conversation.
- Pega's design system has no conversation pattern: the checks note it, so keep it short and use it for
  customer-facing intake.
- Step by step: [Tutorial: a form as a conversation](tutorial-conversation.md).

![Conversation](tutorial/component-conversation.jpg)

### Pega region

A slot for fields, views, and widgets.

**Settings** (Basics): **Placeholder hint**

**In Pega:** Pega. A Pega region: App Studio fills it with Pega's own fields, views or widgets.

![Pega region](tutorial/component-region.jpg)

### Spacer

Empty space you can resize freely.

**In Pega:** Custom.

![Spacer](tutorial/component-spacer.jpg)

## Content

### Heading

Give your content a clear hierarchy.

**In Pega:** Custom. Pega can also do this with the view's own heading.

![Heading](tutorial/component-heading.jpg)

### Text

Supporting copy and descriptions.

**In Pega:** Custom. Pega can also do this with the step's instructions.

![Text](tutorial/component-text.jpg)

### Metric

Highlight a value and its context.

**Settings** (Basics): **Value (sample)** (text) · **Metric label**

**When clicked** (Rules): nothing, open a web page, open a case or open one of the case's actions.

**In Pega:** Custom.

![Metric](tutorial/component-metric.jpg)

### Status badge

A concise, semantic status.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Tones by value, Style.

**In Pega:** Custom. Pega can also do this, on 26.1 and later, with a field displayed as a Badge, its colour (info, warn, success, urgent) taken from another property.

![Status badge](tutorial/component-badge.jpg)

### Button

Visual action placeholder.

**Settings** (Basics): **Action**: What the button does in Pega: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Hold to confirm.

**In Pega:** Custom. Runs its action in Pega: a link, one of the case's actions, or opening a case. Pega can also do this with Pega's own action buttons (Submit, case actions).

![Button](tutorial/component-button.jpg)

### Divider

Separate groups of content.

**In Pega:** Custom.

![Divider](tutorial/component-divider.jpg)

### Link

A text link to a page or document (https).

**Settings** (Basics): **Link or action**: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Opens in a new tab.

**In Pega:** Custom. Opens its link (or runs its action) in Pega.

**Text** is the link text, **Supporting text** the address (https only).

![Link](tutorial/component-link.jpg)

### Your component

A component from your library.

**In Pega:** Custom.

Your own components (template or React code), from Insert → Yours: see [your-components.md](your-components.md).

![Your component](tutorial/component-custom.jpg)

### Icon

An icon from the studio set, sized and coloured from the theme.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Icon, Size (px), Colour.

**In Pega:** Custom.

42 icons: star, heart, home, users, mail, phone, calendar, bell, shield, lock, utensils, cart, truck, trophy and more. Size 12–96 px; the colour is a theme colour, so the icon follows light and dark themes. **Content** is what the icon means for screen readers; leave it empty for a decorative icon.

![Icon](tutorial/component-icon.jpg)

### Keyboard shortcut

Keys of a shortcut and what it does.

**Settings** (Basics): **Keys (e.g. Ctrl + K)** (text) · **What it does**

**In Pega:** Custom.

Keys separated by `+` in **Text**, what the shortcut does in **Supporting text**. From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target.

![Keyboard shortcut](tutorial/component-kbd.jpg)

### Hero banner

Headline, intro and call to action.

**Settings** (Basics): **Headline** (text) · **Intro and buttons**: Line 1: intro text. Line 2: primary button. Line 3: secondary button.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Call-to-action buttons, Alignment, Gradient background.

**When clicked** (Rules): nothing, open a web page, open a case or open one of the case's actions.

**In Pega:** Custom.

![Hero banner](tutorial/component-hero.jpg)

## Form

Every field has **Helper text** (shown under the field, Pega's helper text) and **More information (ⓘ)** (behind an ⓘ
under the field). In a published template both are template settings, filled with the design's text. The checks'
placeholder rule offers **Move it to helper text**: a placeholder disappears as soon as someone types.

### Text input

Single-line text field. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Placeholder**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Type, Hide what is typed.

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

**Type** (Options): text, number, currency, percentage, email, phone or URL, Pega's own Currency, Number, Email, Phone and URL components. Each target draws the matching input (numbers are saved as numbers), the conversation checks email and web addresses, and a published Pega Field gets the matching subtype (`Decimal-Currency`, `Text-Email`…), so App Studio offers it for properties of that type. **scan** is Pega's barcode / QR **Scanner**: a camera button beside the input (typing still works). It needs **Infinity 26.1.1 or newer**: with an older version picked under Connect to Pega, Checks reports it and publishing waits until you switch it back to text.

![Text input](tutorial/component-input.jpg)

### Text area

Multi-line text field. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Placeholder**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Voice input, Rewrite with AI.

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

**Voice input** (Options): Pega's microphone button (SpeechToTextButton) beside the text area; what the person says is added to the end of the text. It works in browsers with speech recognition (Chrome, Edge, Safari) and needs **Infinity 25.1.2 or newer** (the checks offer *Turn voice input off* for older servers). Scan and voice fields are always drawn by the published template, also with *Pega fields*, because Pega's own field has no camera or microphone button.

**Rewrite with AI** (Options): a button under the field in Pega and the runner. It opens Pega's own window: improve, shorter, professional or friendly, with room for a wish of your own. People see the suggestion first and choose **Submit** to put it in the field. It uses the AI your organisation set up in Pega and shows only where Pega's GenAI is switched on. It needs **Infinity 26.1 or newer**. The published template draws this field itself, also with *Pega fields*. The exported app has no such button: it talks to Pega without the part of Pega that offers this. A question in a conversation has none either.

Only the text of that field is sent. Pega puts it in the web address of its own call, so it can appear in server logs: leave the option off where people write personal or medical details. A very long text may be refused; the text in the field then stays as it was.

![Text area](tutorial/component-textarea.jpg)

### Dropdown

Choose one option from a list. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Options**: One option per line: label, or label|value

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Choices from a data page, Data page parameters, Choice value property, Choice label property.

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place. Pega can also do this with Pega's own Dropdown or, for records, a reference field (on '26: up to four secondary search fields and Create New).

![Dropdown](tutorial/component-select.jpg)

### Date

Date picker field. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Type.

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

**Type** (Options): date, date-time or time (Pega's DateTime component; published Fields get `Date`, `DateTime` or `TimeOfDay`).

![Date](tutorial/component-date.jpg)

### Checkbox

Confirm or opt in. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Label** (text)

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

![Checkbox](tutorial/component-checkbox.jpg)

### Switch

Toggle a setting on or off. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Label** (text)

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

![Switch](tutorial/component-switch.jpg)

### Radio group

Choose one of a few options. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Options**: One option per line: label, or label|value

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Choices from a data page, Data page parameters, Choice value property, Choice label property.

**In Pega:** Pega. Pega's own field: placed in its region and set up with Pega's gear (label, required, visibility); the template only gives it its place.

![Radio group](tutorial/component-radio.jpg)

### Slider

Pick a value in a range. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Default value** (0–100 %)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Minimum, Maximum, Step.

**In Pega:** Custom. Pega can also do this with Pega's own field (a Display as companion is custom).

![Slider](tutorial/component-slider.jpg)

### Range slider

Pick a minimum and maximum. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Lower value** (0–100)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Upper value, Minimum, Maximum, Step, Upper value property.

**In Pega:** Custom.

![Range slider](tutorial/component-range.jpg)

### Rating

Star rating input. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Default stars** (0–10)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Number of stars.

**In Pega:** Custom. Pega can also do this with Pega's own field (a Display as companion is custom).

![Rating](tutorial/component-rating.jpg)

### File upload

Drag-and-drop attachments. It adds files to the open case in an exported app on a Pega backend when it has no Pega property.

**Settings** (Basics): **Field label** (text) · **Hint**

**In Pega:** Custom. Pega can also do this with Pega's attachment field (bind it to an attachment property; from '24.2 it can also sit in embedded data).

![File upload](tutorial/component-fileupload.jpg)

### Tags input

Multiple values as chips. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Tags**: One tag per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Removable chips, Choices from a data page, Data page parameters, Choice value property, Choice label property.

**In Pega:** Custom. Pega can also do this with Pega's own field (a Display as companion is custom).

![Tags input](tutorial/component-tags.jpg)

### Toggle group

Segmented single choice. It becomes a real field when published to Pega (bound to the Pega property you set).

**Settings** (Basics): **Field label** (text) · **Options**: One option per line: label, or label|value

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Choices from a data page, Data page parameters, Choice value property, Choice label property.

**In Pega:** Custom. Pega can also do this with Pega's own field (a Display as companion is custom).

![Toggle group](tutorial/component-togglegroup.jpg)

### Multi-select

Search and choose several (chips); a list Data Reference in Pega.

**Settings** (Basics): **Field label** (text) · **Choices**: One per line: Label|key (key = the record key, e.g. pyGUID)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Record key property, Label property.

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it. Pega can also do this with Pega's own multi-select (choices picked in advance by a data transform in a Run Data Transform step before the step).

A searchable box with removable chips.
**Choices**: one per line, `Label|key` (the key is the record's key in Pega, usually its `pyGUID`).
In Pega, several choices are a **Data Reference** field set to **List of records**. A published form template
leaves a region for that Pega field (a custom Pega field can only save one value). **Set up in Pega** places it there
with **Display as** Combobox (Multi-select) or Checkbox group and the part's **Label property** as Pega's display
field; by hand, set **Mode** Multi-select and the same Display as in the field's gear in App Studio. Run in Pega shows Pega's own
control. Record from Pega turns such a field into the matching studio component. In exported apps the choice works
live, and an app on a Pega backend saves it the way Pega needs for lists (the old entries removed, the chosen ones added).

![Multi-select](tutorial/component-multiselect.jpg)

### Reference

Pick one record or case (drop-down, combobox or table); Pega's single Data reference.

**Settings** (Basics): **Field label** (text) · **Records**: One per line: Label|key|column|column. Used when no data page is set (Options)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Display as, Data page, Label property, Key property, Table columns.

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it. Pega can also do this with Pega's own reference field (from '25 also shown as cards, single or multi select; on '26: up to four secondary search fields, and Create New that selects the new record).

Pega's single **Data reference**: one record or case, shown as a drop-down, a combobox (search) or a table with one choice.
Bind it the way Pega does: the **Pega property** is the reference page's key, e.g. `RecipeCollection.pyGUID`. In **Options**,
set the **Data page** Pega lists the records from (its `referenceList`, e.g. `D_RecipeCollectionList`), the **Label property**
shown for each record (`displayField`) and the **Key property** (`pyGUID`); **Table columns** add properties as columns.
An exported app on a Pega backend loads the records live from that data page; elsewhere the records in **Supporting text** are used.
A published template leaves a region for Pega's own picker; Run in Pega shows Pega's control. Record from Pega turns a
single Data reference into this component with its data page, label and key filled in.
Checked against Pega 26.1: saving `RecipeCollection.pyGUID` stored the collection on the case, and Pega filled in its name.

![Reference](tutorial/component-reference.jpg)

### User reference

Pick a person (search box or drop-down); Pega's User reference.

**Settings** (Basics): **Field label** (text) · **People**: One per line: Name|operator ID. Used when no data page is set (Options)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Display as, Operators data page, Name property, Operator ID property.

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it.

Pega's **User reference**: a search box or drop-down of people; the value is the operator ID. Without a data page the people in **Supporting text** (`Name|operator ID`) are used; an exported app on a Pega backend can load a data page that lists operators. Published templates leave a region for Pega's own control; **Set up in Pega** places Pega's field there (copied from the case type's Edit view, or the step's own view).

![User reference](tutorial/component-userref.jpg)

### Rich text editor

Formatted text: bold, italic, lists, links; Pega's Rich text editor.

**Settings** (Basics): **Field label** (text) · **Sample text**: One paragraph per line; "- " starts a list item

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Toolbar, Height (lines).

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it. Pega can also do this with Pega's own Rich Text field (on '26 with toolbar modes, and link or image insert that can be switched off).

Pega's **Rich text editor** (a Text (paragraph) property shown as rich text). Basic toolbar: bold, italic, lists; full adds underline, headings and links. The saved value is HTML kept to a safe subset (paragraphs, bold, italic, underline, lists, headings and https links); scripts, styles and other addresses are removed. Published templates leave a region for Pega's own editor.

![Rich text editor](tutorial/component-richtext.jpg)

### Location

An address or place, with a map link and the current location; Pega's Location.

**Settings** (Basics): **Field label** (text) · **Sample address**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Show on map link, Use my location button.

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it.

Pega's **Location**: an address or place. **Use my location** fills in the browser's latitude and longitude (the person is asked first); **Show on map** opens the place on OpenStreetMap. Published templates leave a region for Pega's own control; **Set up in Pega** places Pega's field there (copied from the case type's Edit view, or the step's own view).

![Location](tutorial/component-location.jpg)

### Checkbox group

Tick several options; a list Data Reference in Pega.

**Settings** (Basics): **Field label** (text) · **Choices**: One per line: Label|key

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Record key property, Label property.

**In Pega:** Pega. Pega's own control: the template leaves a region where App Studio (or Set up in Pega) places it.

A list of checkboxes.
**Choices**: one per line, `Label|key` (the key is the record's key in Pega, usually its `pyGUID`).
In Pega, several choices are a **Data Reference** field set to **List of records**. A published form template
leaves a region for that Pega field (a custom Pega field can only save one value). **Set up in Pega** places it there
with **Display as** Combobox (Multi-select) or Checkbox group and the part's **Label property** as Pega's display
field; by hand, set **Mode** Multi-select and the same Display as in the field's gear in App Studio. Run in Pega shows Pega's own
control. Record from Pega turns such a field into the matching studio component. In exported apps the choice works
live, and an app on a Pega backend saves it the way Pega needs for lists (the old entries removed, the chosen ones added).

![Checkbox group](tutorial/component-checkboxgroup.jpg)

### Timer

Handling timer: start, hold, stop; saves the seconds.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Amber after (minutes), Red after (minutes).

**In Pega:** Custom.

**Start**, **Hold**, **Resume**, **Stop** (then **Reset**). Green while running, amber and red after the minutes you set. With a **Pega property**, the elapsed seconds are saved on Hold and Stop (an Integer property).

![Timer](tutorial/component-timer.jpg)

### Signature

Draw a signature; attached to the case.

**In Pega:** Custom. Pega can also do this, on 26.1.2 and later, with a Paragraph property shown as a signature.

Draw with a mouse, pen or finger. **Attach signature** adds it to the case as `signature.png` (exported apps, Run in Pega, published templates); Preview only checks that something was drawn.

![Signature](tutorial/component-signature.jpg)

### Ranking

Drag options into order; saves the order.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Items from a data page, Item label property.

**In Pega:** Custom.

Put options in order by dragging, with the ↑ ↓ buttons or the arrow keys. **Supporting text** holds the options, one per line. With a **Pega property**, the order is saved as one option per line (a Text property).

![Ranking](tutorial/component-ranking.jpg)

## Data display

### Tabs

Switch between related views.

**Settings** (Basics): **First tab content** (text) · **Tabs**: One per line: Tab name | Text shown on that tab (else the text above)

**In Pega:** Custom. Switches tabs in Pega. Pega can also do this with a hierarchical form: one step whose form groups Pega shows as tabs (up to two levels).

![Tabs](tutorial/component-tabs.jpg)

### Accordion

Expandable sections. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Section content** (text) · **Sections**: One per line: Title | Text shown when the section is open (else the text above)

**In Pega:** Custom. Sections open and close in Pega.

![Accordion](tutorial/component-accordion.jpg)

### Static table

Rows you type only (older designs). Table does this and more. It can read rows from a Pega data page (Data source).

**Retired:** kept for older designs only; not in Add or ⌘K.

**Settings** (Basics): **Table caption** (text) · **Rows**: One row per line, cells separated by commas. The first row is the header.

**In Pega:** Custom. Pega can also do this with Pega's own table (a list property shown as a table in a view; from '25 rows can be edited in a modal from a View or an Action, with text wrapping and the Add button's own label).

![Static table](tutorial/component-table.jpg)

### Avatar

A person with initials and a role.

**Settings** (Basics): **Person's name** (text) · **Role**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Photo property, Style.

**When clicked** (Rules): nothing, open a web page, open a case or open one of the case's actions.

**In Pega:** Custom.

![Avatar](tutorial/component-avatar.jpg)

### Timeline

Case history or steps. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Accessible title** (text) · **Events**: One event per line: Title | When

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Style.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows. Pega can also do this with Pega's case history, or a list view shown as a Timeline (a date and time and a title per row).

![Timeline](tutorial/component-timeline.jpg)

### Table

Typed rows, rows from a Pega data page, or an editable page list of the case; search, sort, paging, selection. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Table title** (text) · **Rows**: One row per line, cells separated by commas. The first row is the header.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Search box, Sortable columns, Rows per page, Row density, Striped rows, Cell borders, Row selection, Row actions menu, Export button, Status column as badges, Cell colours, Icons with the colours, Keep headers in view, Group rows by column.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows. Pega can also do this with Pega's own table (a list property shown as a table in a view, or a list view) or an existing Insight; to act on many cases at once, Pega's bulk actions (an optional action with bulk processing, on a list whose data page returns pyID; on '26 also bulk transfer of assignments; the selected cases must be in the same stage).

**Group rows by column** (Options): a column header; rows are grouped under its values with a count, like a Pega table grouped by a column. **Row density** sets the row height (compact, normal, comfortable).

![Table](tutorial/component-datatable.jpg)

### SLA countdown

Time left to a goal or deadline, amber then red.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Due soon within (hours).

**In Pega:** Custom.

Green, amber within the hours you set, red and "Past due" after. **Supporting text** is the target, a date-time (`2026-11-20T17:00`) or a time from now (`+2h`, `+30m`, `+3d`); with a **Pega property** (a DateTime, e.g. the goal of an assignment) it counts down to the case's own date.

![SLA countdown](tutorial/component-countdown.jpg)

### Sentiment

Customer sentiment as a bar or a face.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Look.

**In Pega:** Custom.

**Value** from 0 to 100: positive, neutral or negative, as a coloured bar or a face.

![Sentiment](tutorial/component-sentiment.jpg)

### Counter badge

A label with a count (unread, waiting items).

**Settings** (Basics): **Label** (text) · **Count** (0–999)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Colour.

**In Pega:** Custom.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. A label with a count (99+ above 99).

![Counter badge](tutorial/component-counter.jpg)

### Field group list

Repeating groups of fields (items of a list).

**Settings** (Basics): **Title** (text) · **Items**: One per line: Title | Label: value; Label: value

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Columns.

**In Pega:** Custom. Pega's own field group once you bind it to a page list (Data section → Pega property); until then Pega shows the design. Pega can also do this with Pega's own repeating view (bind it to a page list: the template leaves a region for it).

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Repeating groups of fields: `Title | Label: value; Label: value` per line.

![Field group list](tutorial/component-fieldgroups.jpg)

### Selected items

The items chosen in a list or table, with Clear all. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Label after the count** (text) · **Items**: One per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Clear all, Record key property.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. The count and the chosen items (one per line), with Clear all.

![Selected items](tutorial/component-selecteditems.jpg)

### Tree view

Nested items and folders. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Title** (text) · **Items**: One item per line; prefix > per nesting level (e.g. >> File)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Folder icons, Expanded.

**In Pega:** Custom. Branches open and close in Pega.

![Tree view](tutorial/component-tree.jpg)

## Feedback

### Alert

Important message or banner.

**Settings** (Basics): **Title** (text) · **Message**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Tones by value, Style.

**In Pega:** Custom. Pega can also do this with a step instruction banner (on 26.1: a Dynamic Text rule shown as a Message Banner, chosen under the step's Override case step instructions).

![Alert](tutorial/component-alert.jpg)

### Progress

Show completion of a task.

**Settings** (Basics): **Label** (text) · **Value** (0–100 %)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Stage progress of the case.

**In Pega:** Custom.

![Progress](tutorial/component-progress.jpg)

### Skeleton

Loading placeholder.

**Settings** (Basics): **Accessible label** (text)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Text lines, Avatar placeholder.

**In Pega:** Custom.

![Skeleton](tutorial/component-skeleton.jpg)

### Empty state

Nothing here yet message.

**Settings** (Basics): **Title** (text) · **Message**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Call-to-action button, Shown when this list is empty.

**In Pega:** Custom.

![Empty state](tutorial/component-empty.jpg)

### Error state

Something went wrong, with a retry.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Try again button.

**In Pega:** Custom.

**Text** is the title, **Supporting text** the advice; **Try again** is an option.

![Error state](tutorial/component-errorstate.jpg)

### Confirmation

Success screen after the last step, with what happens next.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): What happens next.

**In Pega:** Custom. Pega can also do this, on 26.1 and later, with the case type's own confirmation view after the last step (Pega's "Navigation when closing a Case"; the case type rule's pyEnableConfirmView, read live on 26.1.1). It follows a step of the case's flow only: a case-wide action opened in a modal closes with a toast and shows no confirmation (seen on 26.1.1).

The screen after the last step: a check mark, the title, a message and **What happens next** (one step per line after the message). Pega shows its own confirmation after a case's last step; the checks note it.

![Confirmation](tutorial/component-confirmation.jpg)

### Dialog

A modal or confirm dialog: title, message, actions.

**Settings** (Basics): **Title** (text) · **Message and actions**: Line 1: message. Line 2: Primary|Secondary button. Line 3 (optional): what the primary button does. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Kind, Destructive action.

**In Pega:** Custom. Opens from its button in Pega; the main button runs its action.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Title; line 1 the message, line 2 `Primary|Secondary`; destructive option.

![Dialog](tutorial/component-dialog.jpg)

### Toast

A short notification with an optional Undo.

**Settings** (Basics): **Message** (text) · **Details**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Tone, Undo action, Shown.

**In Pega:** Custom. Shows in Pega and can be dismissed; set to "Shown: action" or "failure" it appears when a button, link, menu item or "When clicked" on the page runs (or could not).

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Message, details and tone; optional Undo.

![Toast](tutorial/component-toast.jpg)

### Popover

Information popover, glimpse (hover card) or form popover.

**Settings** (Basics): **Title** (text) · **Content**: Information: one paragraph per line. Glimpse: line 1 subtitle, then Label | Value. Form: one field label per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Kind.

**In Pega:** Custom. Opens and closes in Pega.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Information popover, glimpse (hover card) or form popover.

![Popover](tutorial/component-popover.jpg)

## Charts & data

### Chart

Bar, line, area, pie or donut chart. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Chart title** (text) · **Data**: One point per line: Label, value. A value can be a case property: Parts, {.RepairEstimate.PartsCost}

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Chart type, Legend, Grid lines, Value labels.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows. Pega can also do this with an existing Insight.

Chart types: bar (columns), **horizontal** bars, line, area, pie, donut, **Pareto** (largest first, with the cumulative share on a 0–100% scale) and **bubble**.

![Chart](tutorial/component-chart.jpg)

### Speedometer

Needle gauge with a numeric scale and coloured bands.

**Settings** (Basics): **Gauge title** (text) · **Unit (e.g. mph, points, %)**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Sample reading, Scale maximum, Higher is better, Show scale ticks, Show numeric reading.

**In Pega:** Custom. Live in Pega once you bind it to a case property; until then it shows the sample reading.

![Speedometer](tutorial/component-gauge.jpg)

### KPI card

Value with trend and sparkline. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Value (sample)** (text) · **Metric label** · **Change** (0–100 %)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Trend direction, Sparkline, Style.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows. Pega can also do this with an existing Insight.

![KPI card](tutorial/component-stat.jpg)

### List

Items with avatars and sub-text. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Title** (text) · **Items**: One item per line: Title | Subtitle

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Dividers, Leading avatars, Navigation chevrons, Style.

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows. Pega can also do this with Pega's own list view (a data page shown in a view; on a data object's list view, Pega's own create, edit and delete actions on a landing page; several views of one list view that people switch between, with filters and promoted filters).

![List](tutorial/component-list.jpg)

### Kanban

Work grouped into columns. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Title** (text) · **Columns**: One column per line: Title: card, card

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows.

![Kanban](tutorial/component-kanban.jpg)

### Calendar

Month view with events. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Month (e.g. June 2026)** (text) · **Events**: One event per line: Day | Title

**In Pega:** Custom. Live in Pega once you give it a data page (Data section → Data source); until then Pega shows the sample rows.

![Calendar](tutorial/component-calendar.jpg)

### Promoted filters

Filter chips above a table or list (older designs). Tables and lists filter themselves: Data section → Filter boxes.

**Retired:** kept for older designs only; not in Add or ⌘K.

**Settings** (Basics): **Label** (text) · **Filters**: One per line

**In Pega:** Custom. A picture in Pega for now: drawn as designed, but it does not react to clicks or show the case's real data.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Filter chips above a table or list: one filter per line.

![Promoted filters](tutorial/component-filters.jpg)

### Progress ring

Circular completion indicator.

**Settings** (Basics): **Caption** (text) · **Value** (0–100 %)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Size (px), Show percentage, Stage progress of the case, Style.

**In Pega:** Custom.

![Progress ring](tutorial/component-progressring.jpg)

## Media

### Carousel

Rotating slides or promotions. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Title** (text) · **Slides**: One slide per line: Title | Caption

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Arrows, Dots, Autoplay (canvas preview).

**In Pega:** Custom. Slides move in Pega. Pega can also do this, on 26.1 and later, with a card gallery for a query list (a list view of cards).

![Carousel](tutorial/component-carousel.jpg)

### Image

Picture from an https address or an uploaded image.

**Settings** (Basics): **Alt text** (text) · **Image**: An https address, or Upload image (kept in the design)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Aspect ratio, Fit, Rounded corners.

**In Pega:** Custom. Pega can also do this with a URL property shown as an Image field (read-only, with width and alternative text).

**Upload image** takes a PNG, JPEG, WebP or GIF: the picture is scaled down (at most 1200 px, about 370 KB) and kept in the design, so it shows in every export and in Pega without hosting it anywhere. A design syncs online up to 2 MB, so the studio refuses a picture that would not fit (use an https address then).

![Image](tutorial/component-image.jpg)

### Map

Location pin (offline or OpenStreetMap).

**Settings** (Basics): **Caption** (text) · **Coordinates**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Zoom, Live OpenStreetMap.

**In Pega:** Custom. Pega's own Location field with its map once you bind it to a location property (Data section → Pega property); until then Pega shows the design.

![Map](tutorial/component-map.jpg)

### Video

Video player or placeholder.

**Settings** (Basics): **Title** (text) · **Video URL (https .mp4/.webm)**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Player controls.

**In Pega:** Custom. Plays an .mp4/.webm/.ogg file in Pega.

![Video](tutorial/component-video.jpg)

### Lightbox

A large image with thumbnails to step through. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Caption** (text) · **Photos**: One per line: Caption | https image URL (optional)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Files from, Show, Opens.

**In Pega:** Custom. Opens each picture in Pega.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. A large image with thumbnails: `Caption | image` per line (https or uploaded).

**The case's files** (Options → Files from: attachments): a button per file; the file is read when it is opened. **Show → pictures and PDFs** adds PDFs, in the browser's own viewer. **Opens → in the page** keeps the file next to the form, so people can read a document while they fill it in. Works in Pega, Run in Pega and an app on a Pega backend. Where a PDF cannot be shown, people download it: on many phones, and in a Pega application whose Content Security Policy blocks embedded files (it must allow `blob:` in `object-src` and `frame-src`).

![Lightbox](tutorial/component-lightbox.jpg)

## Navigation

### Breadcrumb

Where you are in the app.

**Settings** (Basics): **Accessible label** (text) · **Path**: One level per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Items, Style.

**In Pega:** Custom.

![Breadcrumb](tutorial/component-breadcrumb.jpg)

### Pagination

Move between pages (older designs). Tables and lists page themselves: Data section → Rows per page.

**Retired:** kept for older designs only; not in Add or ⌘K.

**Settings** (Basics): **Accessible label** (text)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Total pages.

**In Pega:** Custom. A picture in Pega for now: drawn as designed, but it does not react to clicks or show the case's real data.

![Pagination](tutorial/component-pagination.jpg)

### Stepper

Multi-step process indicator.

**Settings** (Basics): **Accessible label** (text) · **Steps**: One step per line · **Current step** (1–10)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Orientation, Steps and position, Position property, Style.

**In Pega:** Custom. Pega can also do this with a multi-step form, whose steps people can jump between on 26.1 (pyEnableMultistepFormJump and pyShowAllLabels in the pyC11nFeatureMap data transform, read live on 26.1.1); a step's assignment can also allow navigating back to it only.

![Stepper](tutorial/component-stepper.jpg)

### Search bar

Global or list search. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Accessible label** (text) · **Placeholder**

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Style.

**In Pega:** Custom. Opens a case by its ID in Pega. Pega can also do this with Pega's search and select on a reference field (search groups; text fields match with contains, others with equals; the data page must be queryable; an external source through a wrapper data page).

![Search bar](tutorial/component-search.jpg)

### Menu button

A button that opens a menu of actions. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Button label** (text) · **Menu items**: One per line: Label | action. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Show the menu open, Button.

**In Pega:** Custom. Opens in Pega; each item runs its action (link, case action or open a case).

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Button label; one menu item per line; shown open or closed.

![Menu button](tutorial/component-menubutton.jpg)

### Quick links

Grid of shortcut tiles for portals. It can read rows from a Pega data page (Data source).

**Settings** (Basics): **Title** (text) · **Links**: One per line: Title | Description | action. Action: https://… opens a link, action:<action ID> runs one of the case’s Pega actions (e.g. action:pyUpdateCaseDetails), case:<case ID> opens a case

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Columns, Icons.

**In Pega:** Custom. Each link runs its action in Pega. Pega can also do this, on 26.1 and later, with Pega's Shortcuts widget on a landing page.

![Quick links](tutorial/component-quicklinks.jpg)

### App navigation

The exported app's menu: start one in Add → App shells. It is the menu of an exported app (App pages → App shell).

**Retired:** kept for older designs only; not in Add or ⌘K.

**Settings** (Basics): **App name** (text) · **Menu items**: One per line: Label | page. Pages: work (My work), cases (My cases), create (new case of the flow's type), create:<case type ID>. Current item picks the one shown as selected on the canvas (the app highlights the page it is on). · **Current item** (1–10)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Layout, Look, Icons, Sign out.

**In Pega:** App only. The app menu of the exported app. Inside Pega the portal has its own navigation; this is only a picture there. A picture in Pega for now: drawn as designed, but it does not react to clicks or show the case's real data.

![App navigation](tutorial/component-appnav.jpg)

## Pega widgets

### Stakeholders

People involved in the case and their roles. It shows the open case live in an exported app on a Pega backend.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Contact details, Add stakeholder button.

**In Pega:** Custom. Shows the case's participants live in Pega. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with the case type's participants (case type → Settings → Participants), shown where the case page places them.

One person per line, `Name | Role | Email`. Pega has its own Stakeholders (participants) widget; the checks note it.

![Stakeholders](tutorial/component-stakeholders.jpg)

### Case hierarchy

Parent and child cases as a tree. It shows the open case live in an exported app on a Pega backend.

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Status badges.

**In Pega:** Custom. Shows the case's parent and child cases live in Pega (checked on a case without any). Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's Case hierarchy widget in the case page's Utilities (not on mobile; Set up in Pega can add it for you).

One case per line, `ID | Name | Status`, indented two spaces per level.

![Case hierarchy](tutorial/component-casehierarchy.jpg)

### Knowledge articles

Help articles with search. It can read rows from a Pega data page (Data source).

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Search box, Summaries.

**In Pega:** Custom. Live in Pega, Run in Pega and the exported app once bound to a list data page with a link field (Data section → Data source); until then it shows sample content. It looks like Pega Knowledge's widget; the studio does not connect to that product.

One article per line, `Title | Summary | Updated`.

![Knowledge articles](tutorial/component-articles.jpg)

### Next best action

Suggested actions with confidence (Pega guidance).

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Confidence, Accept and dismiss.

**In Pega:** Custom. Live in Pega, Run in Pega and the exported app once bound: write {.Property} in its text or lines to show the case's values, e.g. "Customer | {.CustomerName}"; until then it shows sample content. It looks like Pega Customer Decision Hub (next best action)'s widget; the studio does not connect to that product.

One action per line, `Action | Why | Confidence`, with Accept and Dismiss (Pega's Intelligent Guidance).

![Next best action](tutorial/component-guidance.jpg)

### Interaction summary

Customer service: what the interaction was about.

**Settings** (Basics): **Title** (text) · **Summary**: One per line: Label | Value

**In Pega:** Custom. Live in Pega, Run in Pega and the exported app once bound: write {.Property} in its text or lines to show the case's values, e.g. "Customer | {.CustomerName}"; until then it shows sample content. It looks like Pega Customer Service's widget; the studio does not connect to that product.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Customer service: what an interaction was about, `Label | Value` per line.

![Interaction summary](tutorial/component-interaction.jpg)

### Call pop

Customer service: an incoming call to accept.

**Settings** (Basics): **Caller** (text) · **Call**: Line 1: number. Line 2: reason. Line 3: verified note

**In Pega:** Custom. Live in Pega, Run in Pega and the exported app once bound: write {.Property} in its text or lines to show the case's values, e.g. "Customer | {.CustomerName}"; until then it shows sample content. It looks like Pega Customer Service's widget; the studio does not connect to that product.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Customer service: an incoming call (number, reason, verified note).

![Call pop](tutorial/component-callpop.jpg)

### Compose email

Customer service: an email being written.

**Settings** (Basics): **Subject** (text) · **To and body**: Line 1: recipient. Then one paragraph per line

**In Pega:** Mockup. A design mockup: it stands for Pega Customer Service, which the studio does not connect to. In Pega and every export it is a picture with sample content. A design mockup: it stands for Pega Customer Service, which the studio does not connect to. In Pega and every export it is a picture with sample content.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. Customer service: an email being written (recipient, then paragraphs).

![Compose email](tutorial/component-mailcompose.jpg)

### GenAI Coach

AI suggestions with a prompt box.

**Settings** (Basics): **Title** (text) · **Suggestions**: One per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Prompt box.

**In Pega:** Mockup. A design mockup: it stands for Pega GenAI, which the studio does not connect to. In Pega and every export it is a picture with sample content. A design mockup: it stands for Pega GenAI, which the studio does not connect to. In Pega and every export it is a picture with sample content.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. AI suggestions with a prompt box: one suggestion per line.

![GenAI Coach](tutorial/component-aicoach.jpg)

### Case preview

A side panel previewing a case: title, status, key facts, Open and Assign. It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title|Case ID|Status** (text) · **Key facts**: One per line: Label|Value

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Actions, Opens in Pega's preview panel.

**In Pega:** Custom. Live in Pega once you bind it to a property holding a case ID (Data section → Pega property); until then it shows the sample case.

From Pega's Constellation UX kit '24.2 (Figma); drawn in the design's theme on every target. **Text** is `Title|Case ID|Status`; **Supporting text** the key facts, `Label|Value` per line.

![Case preview](tutorial/component-casepreview.jpg)

### Inline edit

Values with a pencil that opens a small form to change them in place (Pega's InlineEdit, Infinity 26.1.0+).

**Settings** (Basics): **Title (also the pencil's label)** (text) · **Fields**: One per line: Label | Sample value | .Property (the property is written when someone submits)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Show the edit form.

**In Pega:** Custom. Drawn with Pega's own InlineEdit component inside the studio's custom component. Custom component: from Infinity '26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade. Live in Pega once its lines name a property ("Label | .Property"); until then it shows the designed values.

Pega's **InlineEdit** (Infinity 26.1.0+): values with a pencil; the pencil opens a small form for the same fields and **Submit** writes them to the case. **Supporting text**: one field per line, `Label | Sample value | .Property`. Options: **Show the edit form** (studio only).

![Inline edit](tutorial/component-inlineedit.jpg)

### Classification marking

Marks content as Confidential, Secret… with bars above and below (Pega's ClassificationMarking, Infinity 26.1.0+).

**Settings** (Basics): **Marking (e.g. Confidential)** (text) · **Marked content**: One paragraph per line

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Colour.

**In Pega:** Custom. Drawn with Pega's own ClassificationMarking component inside the studio's custom component. Custom component: from Infinity '26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade.

Pega's **ClassificationMarking** (Infinity 26.1.0+): bars with the marking (Confidential, Secret…) above and below the content. Pega's component draws the bars at the top and bottom of the whole screen; the studio keeps them on the component, so they never cover the step's buttons. **Text** is the marking, **Supporting text** the content, one paragraph per line. Options: **Colour**.

![Classification marking](tutorial/component-classification.jpg)

### Related content

Main content with a collapsible side panel of related items (Pega's RelatedContentPanel, Infinity 26.1.2+).

**Settings** (Basics): **Title | Text | Text…** (text) · **Related items**: One per line: Title | Note

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Related items collapsed, Related heading.

**In Pega:** Custom. Drawn with Pega's own RelatedContentPanel component inside the studio's custom component. Custom component: from Infinity '26 Pega raises a guardrail warning wherever a custom DX component is used (maintainability, accessibility, usability, security; ones published earlier too), and your team maintains it through every Pega upgrade. Pega's Related content panel (Infinity 26.1.2+): built to open and close its side panel with the designed text, but not checked live yet: the test server runs 26.1.1.

Pega's **RelatedContentPanel** (Infinity 26.1.2+): the main content with a collapsible side panel of related items. **Text** is `Title|Text|Text…`, **Supporting text** the related items, `Title | Note` per line. Options: **Related heading**, **Related items collapsed**.

![Related content](tutorial/component-relatedcontent.jpg)

### Case summary

Case header: ID, status, urgency and key fields. It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title | Case ID | Status | Urgency** (text) · **Fields**: One field per line: Label | Sample value | .Property. The property (optional) is the case property an exported app shows live, e.g. Recipe title | Lemon tart | .RecipeTitle

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Status badge, Urgency, Field columns.

**In Pega:** Custom. Shows the open case live in Pega: ID, status, urgency, the fields you list, and Follow. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with the case page's own summary.

Live: the case's ID, status, urgency and key facts, with **Follow this case**. Follow is not offered when Pega hides it (the When rule `pyHideFollowAction`, read from Pega's feature map). Its words are translated by Pega's localization.

![Case summary](tutorial/component-casesummary.jpg)

### Case stages

Case life cycle stages (chevrons). It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Accessible label** (text) · **Stages**: One stage per line · **Current stage** (1–10)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Stage numbers.

**In Pega:** Custom. Shows the case type's stages live in Pega, the current one marked. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's stages on the case page.

![Case stages](tutorial/component-stages.jpg)

### To do

Assignments waiting for the user (worklist). It can read rows from a Pega data page (Data source); shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title** (text) · **Assignments**: One per line: Task | Case | Due

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Due dates, Go buttons.

**In Pega:** Custom. Shows the open case's tasks live in Pega; Go opens the task. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's tasks on the case page.

![To do](tutorial/component-todo.jpg)

### Pulse

Case conversation feed with @mentions. It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title** (text) · **Messages**: One per line: Author | Message | When

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Message composer, Like & reply actions.

**In Pega:** Custom. Shows the case's Pulse live in Pega and posts as the signed-in user. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's Pulse on the case page (its Pulse tab).

Live: the case's Pulse messages, Post, Reply and Like. Its words are translated by Pega's localization.

![Pulse](tutorial/component-pulse.jpg)

### Attachments

Case files with add and download. It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title** (text) · **Files**: One per line: File name | Size | Added by

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Add button, Layout.

**In Pega:** Custom. Shows the case's files live in Pega: download and add files as the signed-in user. Updates by itself when a file is added anywhere (another person, another tab, Pega itself): Pega's messaging service tells it. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's Attachments utility on the case page (Set up in Pega can add it for you).

Live in Pega, Run in Pega and an app on a Pega backend: the case's files, Download, Refresh and **Add**. New files go into an attachment category the person may create in ("File" when allowed, else the first such category, from Pega's categories for the case); when no category allows it, **Add** is not offered, as in Pega '26. Its words (Add, Refresh, Download, No attachments) are translated by Pega's localization.

![Attachments](tutorial/component-attachments.jpg)

### Related cases

Cases linked to this one, each opening its case; relate another by ID. It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title** (text) · **Related cases**: One per line: Case ID | Name | Status (sample; an exported app shows the open case's related cases)

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Relate a case box, Status badges, Remove a relation.

**In Pega:** Custom. Shows related cases live in Pega: open them and relate another by its ID. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's Related cases utility on the case page (Set up in Pega can add it for you).

Live: the case's related cases, opening one, and **Relate** by case ID. Its words are translated by Pega's localization.

![Related cases](tutorial/component-relatedcases.jpg)

### Details

Read-only label/value pairs (Details template). It shows the open case live in an exported app on a Pega backend.

**Settings** (Basics): **Title** (text) · **Fields**: One field per line: Label | Sample value | .Property. The property (optional) is the case property an exported app shows live, e.g. Recipe title | Lemon tart | .RecipeTitle

**Options** (Basics → Options; data pages and properties: Data; Pega grouping: Data → In Pega): Columns, Row dividers, Edit button.

**In Pega:** Custom. Shows the open case's values live in Pega. Updates by itself when the case moves on anywhere (a step submitted or a stage change, in another tab or by another person: Pega's messaging service tells it) and after changes in this browser tab. Other changes made elsewhere (a Pulse post, a new follower) show when you come back to the tab. In the exported app it does not update by itself: the DX API answers requests but pushes nothing. Pega can also do this with Pega's Details view.

In an exported app on a Pega backend, **Edit** turns the fields into controls that save through the case's own *Edit details* action (`pyUpdateCaseDetails`), so Pega decides which fields may change (those in the case type's Edit view). Turn the option off to keep Details read-only.

![Details](tutorial/component-details.jpg)
