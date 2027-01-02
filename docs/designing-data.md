# Data: live rows, case values and records

Show real data from Pega on a screen: rows of a data page, values of the case, or one record. You need a
[connection to Pega](getting-started.md) and the name of a data page or property.

## Data on the canvas

<!-- video: series/04-data.mp4 | Tutorial 4: Fields and Pega data. Under a minute, narrated. -->

### Show rows from a data page

![Data → Data source of a table: the Pega data page, its parameters and columns (the canvas shows the sample rows until Live data is on)](tutorial/data-source-panel.jpg)

1. Add a **Table**, select it and open **Data** on the right.
2. Under **Data source**, choose **Pega data page**.
3. Fill in **Data page**, such as `D_pyMyWorkList`. After you connect, the box suggests the application's data pages.
4. Fill in a property and a **Heading** for each column. **Add column** adds one.
5. Click **Load from Pega**. The canvas shows rows from your server and keeps them as the sample.

This works for tables, lists, charts, KPI cards, timelines, to do, kanban, calendar, carousel, tree view, quick links, menu
button, accordion, selected items, knowledge articles, search bar and lightbox.

**Live data**, above the canvas, shows the current rows of every such part and refreshes them every 30 seconds. They are
never saved into the design.

### Pass case values to the data page

In **Parameters**, write JSON. `"@P .Property"` passes a value of the open case:

```json
{"CustomerID": "@P .CustomerID"}
```

There is no open case while you design. Fill in **Test values while designing** to see rows.

### Paging, filters and row clicks

These are all in **Data source**:

- **Row limit**: up to 500 rows. **Rows per page** (tables and lists) adds Previous and Next.
- **Filter boxes** (tables and lists): the properties people can filter on, separated by commas. Pega does the filtering, so
  it must be a data page that Pega can query.
- **Rows only after a filter is filled**: nothing is read until someone filters. Use it for large data pages.
- **Link column** (tables) or **Clicking an item**: what a click does. It can open the row's case, a web address, a case
  action or an assignment. A case action opens in a dialog only for the case that is already open. For another case, Pega
  opens that case, and the action is in its **Actions** menu.

### Let people select rows

For a table, set **Row selection** to **One row** or **Several rows**. The selection stays while people page and filter.

**On selected rows** adds a button that moves each selected case to a stage, or runs a case action on it. It asks first,
then changes one case at a time as the signed-in user, and lists every case it could not change.

- Look at **Pega's own bulk actions first**, under the setting: this button is a custom part.
- On a worklist, set **Case key property** to `pxRefObjectKey`.
- It works on live rows only: in Pega, Run in Pega and an exported app on Pega.

### Choices from a data page

For a dropdown, radio group, toggle group or tags input: **Basics → Options → Choices from a data page**. Then name the
properties for the choice's value and label.

This is for fields that the template draws. If you publish with **Pega fields**, Pega's own dropdown takes its choices
from the property: [Set up in Pega](set-up-in-pega.md) lists the steps in App Studio.

### Show a value of the case

- **In a text**: type `{.` and pick a property. `{.Customer.FirstName}` shows the customer's first name.
- **In a part**: set **Data → Pega property**. This works for metric, status badge, progress, progress ring, counter badge,
  sentiment, avatar, image, video, hero banner and alert. A badge can give each value a colour:
  `Approved=success, Rejected=urgent`.
- **A list of the case**: set it to a page list on a **Field group list**. Pega then places its own field group there. For
  an editable table, do the same on a **Table** and leave its data source empty.
- **Another case**: set a **Case preview** to a property that holds a case ID.
- **Classification marking** shows a property's value on Infinity 26.1 or newer.
- **Next best action**, **Interaction summary** and **Call pop** need `{.Property}` in their text. Without it, they show
  sample content.

### Design with the values of a real case

A screen you [recorded from Pega](case-flows.md#record-from-pega) opens with that case's own values. The chip above the
canvas names the case. **Use another case…** reads another one, and the cross clears the values.

They stay in this browser tab. They are never saved in the design, an export or a share link.

## Show a record from a data page (record layouts)

A **Columns**, **Stack** or **Card** can show a record of a data page instead of the case.

![Data → Record source of a card: the data page D_Recipe, One record, its pyGUID parameter taken from the case, and a sample record for the canvas](tutorial/record-source-panel.jpg)

1. Select the layout. Under **Data → Record source**, choose **From a data page**.
2. Fill in **Data page**, and choose:
   - **One record** for a data page that returns one page, such as `D_Recipe`;
   - **One per row** for a list, such as `D_RecipeList`. The layout repeats for every row.
3. Fill in **Parameters**. `{"pyGUID": "@P .Recipe.pyGUID"}` passes a value of the case.
4. Click **Read a sample from Pega**. The canvas shows that record while you design.
5. Put text inside, with `{.Property}` for a value of the record. `{@P .Property}` still reads the case.

![Pega's Work Portal, Approve Recipe step: the selected recipe from D_Recipe, three recipes from D_RecipeList with "Showing 3 of 5", and each collection of D_RecipeCollectionList read from D_RecipeCollection with "Showing 2 of 5"](tutorial/record-layouts-portal.jpg)

What you need to know:

- **What can go inside**: headings, text, metrics, badges, alerts, pictures and data parts. Not fields, Pega regions, case
  widgets or conversations: record values are read-only.
- **How many rows**: 25 at most, or 10 when the layout holds data parts. "Showing 3 of 5" appears when Pega has more.
- **A layout inside a layout** can read its own data page. `"@R .Property"` passes a value of the record around it. Two
  levels at most, and no **One per row** inside another.
- **A parameter without a value** makes the layout wait. It does not ask Pega.
- **The sample** stays in the design. Published templates and exported apps never carry it.
- **Where it loads**: a published form, Run in Pega, and an exported React app on Pega. The React SDK starter and the
  handover show it as designed, without records.
- **It is a custom part.** Pega has no layout of its own that reads a data page. Set up in Pega lists Pega's nearest way.

### Open this record

A card, metric, hero banner or avatar inside a record layout can open the record's own page in Pega: **Rules → When
clicked → Open this record**. It works in Pega only.

![Pega's own page for a recipe, opened by clicking its row in a record layout: Roasted Root Vegetable Medley with its Details, Recipe photos and Pulse tabs](tutorial/record-open-page.jpg)

If Pega does not find the page, the data type needs a lookup data page: **Data type → Settings → Default data sources**. For
an external source, also tick *Is this page used for alternate key storage?*
