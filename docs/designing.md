# Designing screens

Draw a Pega screen here: add parts to a page, arrange them, and say which Pega property each field saves to. You need
only the studio open. A Pega server is not needed until you want real data.

New here? [Getting started](getting-started.md) makes a first screen in about ten minutes.

## The studio at a glance

<!-- video: series/01-around.mp4 | Tutorial 1: Find your way around. Under a minute, narrated. -->

![The studio: the side panel with Add open, the canvas, the settings on the right, and Checks, Activity and API along the bottom](tutorial/01-studio.jpg)

| Where | What you find there |
|---|---|
| **Top left** | The logo opens [My work](#my-work). **Case type** opens the [case type workspace](case-flows.md), **Design** the canvas. Next to them: the design's name (click it for **Design settings**) and whether it is saved |
| **Top right** | **Search** (⌘K or Ctrl+K), **Connect** (*Pega 26.1* once connected), **Display** (*Aa*), **Help** (*?*), your account and **Publish** |
| **Left** | Four tabs: **Layers** (the page as a tree), **Add** (parts and blocks), **Look** ([colours, type and style](designing-look.md)) and **Designs** (recent and pinned) |
| **Middle** | The canvas: your page. The bar above it has undo and redo, **Live data**, the page widths, the zoom and **Preview** |
| **Right** | Three tabs: **Settings** ([the selected part](#the-right-hand-pane)), **History** and **AI** |
| **Bottom** | **Checks**, **Activity** and **API**. A number says that something needs a look. Esc closes the panel |

**Publish** is where your work leaves the studio:

- **To Pega**: [a template for App Studio](publishing.md).
- **As an app or code**: [a React app, code or a handover](exports.md).
- **As a link**: [a clickable prototype](designing-ai-and-sharing.md#share-a-clickable-prototype).
- **Run in Pega**: a real case with this design.

Colours in the studio mean the same everywhere. Black is the next thing to do, burnt orange is what you selected, blue
is what lives in Pega, and a green tick is something done.

### Change how the studio looks

Open **Display** (*Aa*). Your choices are kept in this browser and change nothing in your designs.

- **Text size**: Small, Normal, Large or Extra large. The canvas keeps its real size.
- **Studio**: Light or Dark.
- **Layout**: New (described here) or Classic, the earlier one.
- **Parts and settings**: [Simple or Everything](#simple-and-everything).

### My work

![My work: tabs for Designs, Case types, App shells, Components and Published, with search, filters and New](tutorial/projects-home.jpg)

**My work** lists everything you made. It opens when you start the studio, and from the logo. Esc takes you back to your
design.

- **New** starts a **Blank screen**, a **Case type from Pega**, an **App shell**, or a screen from a template.
- **Search**, filter and sort to find a design. **Pin** keeps it in the **Designs** tab on the left.
- **Case types** also lists the ones in the connected application that you have not recorded yet.
- **Published** lists the components you sent to Pega.

Designs are grouped in projects. **A project is one Pega application on one server**, so the same application on two
servers is two projects.

- A design you make while connected goes into that application's project. Other designs go into **My designs**.
- To move a design, use the **Project** list in its row.
- Each project remembers its connection, never your password. The client secret is kept only if you chose that. One
  connection is live at a time.

## Canvas and layout

<!-- video: series/03-build.mp4 | Tutorial 3: Build a screen. Under a minute, narrated. -->

1. Open **Add** on the left and click a part, or drag it onto the page. It appears on the canvas, selected.
2. Double-click a text or button to change its words.
3. In the **Settings** tab on the right, fill in **Field label** and **Saves to** for each field.
4. Click **Preview** above the canvas to try it. Click **Edit** to come back.

### The Add tab

- **Parts**: single parts, such as a text input or a card.
- **Blocks**: 15 ready-made groups, such as a case header or an approval panel. Every part in them stays editable.
- **App shells**: the menu and frame of an [exported app](case-flows.md#app-pages). To start one, open **My work → App
  shells**. Pega's portal keeps its own menu.
- **Yours**: blocks you saved, and [your own components](your-components.md).

**Blocks that fill themselves in.** Connect to Pega and open a screen of a case type. Blocks marked **From** *your case
type* then use its fields and lists: the Details form gets the fields of the Create form, the Report lists its cases. The
canvas shows sample values; Pega and the exported app show the real ones. Blocks marked **Layout only** use no Pega data.
If the Details form stays empty, connect again.

### Simple and Everything

![Simple: the twenty parts most screens need, as pictures](tutorial/simple-mode.jpg)

- **Simple** (where you start) shows the twenty parts most screens need. A part's extra settings wait behind **More
  settings**.
- **Everything** shows all 95 parts and every setting.

Switch with **Show everything** at the end of the parts list, and back with **Show fewer parts (Simple)**. In Simple, the
search box still finds every part.

### Work on the page

- **Add between two parts**: move the pointer between them and press the **+**, then find a part by name.
- **Move**: drag a part and drop it where the line shows: above, below, or on the left or right edge to put it beside.
- **Edit text**: double-click it, or press Enter. Enter keeps the words, Escape leaves them as they were.
- **Use the small toolbar** at the selected part to move it, edit its text, make a field **Required**, put it beside the
  part above, add a part under it, duplicate it or remove it.
- **Select several parts**: hold Shift or ⌘/Ctrl and click.

| Keys (Ctrl on Windows) | What they do |
|---|---|
| ⌘Z, and Shift+⌘Z or ⌘Y | Undo and redo |
| ⌘C, ⌘X, ⌘V, ⌘D | Copy, cut, paste, duplicate |
| ⌘K | Find any part or command |
| ⌘S | Name a version in **History** |
| Delete | Remove the selection |
| Arrow keys | Move a part on a free canvas (with Shift: 8 px) |

![The command palette (Ctrl/Cmd+K): actions, parts and blocks to add](tutorial/f08-command-palette.jpg)

**Hard to click?** Use the **Layers** tab. You can also hide or lock a part there. This only affects the editor, never
what you publish.

![Layers: the page structure as a tree, next to the canvas](tutorial/f02-layers.jpg)

### Page, sizes and columns

Choose the page width above the canvas:

- **Full** fills your window, as the page does on a person's screen.
- **1440**, **1024**, **768** and **390** are a large laptop, a laptop, a tablet and a phone.
- **368** is Pega's Utilities panel. Use it for a widget that opens there.

The checks measure the width you see, so look at more than one.

Three layouts arrange the parts inside them:

- **Stack**: one under another.
- **Columns**: side by side, and under each other when there is no room.
- **Free canvas**: anywhere you like. Parts snap to 8 px (hold Alt for free) and stack on narrow screens. Select several
  to align or distribute them. Pega forms use a grid, so avoid it for step forms.

### Keep a long form short

Select a card that starts with a heading and tick **Starts closed** under Basics. People see the heading and open the
section when they need it. This works in Pega, in the runner and in exported apps.

- Closed, the line says how many required fields are still empty ("3 to fill in"), or how many to correct.
- A section opens by itself when Pega refuses one of its fields. Closed fields keep their values and are submitted.
- Over 24 fields, Checks offers **Close later sections**. It leaves open the first section and every section with a required
  field. A new layout of a long screen starts that way.

### See it as Pega draws it

- **Exported app | Pega**, above the canvas: **Pega** puts a dashed outline around the parts that look different in Pega.
- **Preview → Constellation** draws the screen with Pega's own components. **Preview → Studio** draws it as on the canvas.

## The right-hand pane

![The right-hand pane: chips, the part's problems, and the sections Basics, Data, Rules and Look, one open](tutorial/pane-sections.jpg)

Select a part to see its settings. Under its name are short chips, such as *Required* or *Shown when…*: click one to go
to that setting. Problems with the part come next, with a **Fix** button when there is one. Then four sections, one open
at a time:

| Section | What you set there |
|---|---|
| **Basics** | The most used settings. For a field: **Field label**, **Saves to** and **Required** |
| **Data** | The [Pega property or data page](designing-data.md) a part shows, and what the part is in Pega |
| **Rules** | [When it shows, is required or is read-only](designing-rules.md), and what a click does |
| **Look** | [Style, motion, colours, size and spacing](designing-look.md#change-one-part) |

**Saves to** is the case property a field reads and writes, for example `.Customer.Name`. After you connect, it suggests
the application's real properties. Picking one also fills in the label and the choices of a list.

## Parts

There are 95 parts. The [Component reference](components.md) shows each one, its settings and what it does in Pega.

| Group | Examples |
|---|---|
| Layout (7) | Columns, stack, card, conversation, Pega region (a slot for Pega's own fields and views) |
| Content (10) | Heading, text, metric, status badge, button, hero banner |
| Form (22) | Text input, dropdown, date, checkbox, rating, file upload, signature |
| Data display (11) | Table, tabs, accordion, timeline, field group list |
| Feedback (9) | Alert, progress, confirmation, dialog |
| Charts & data (7) | Chart, KPI card, list, kanban, calendar |
| Media (5) | Image, carousel, map, video, lightbox |
| Navigation (5) | Stepper, breadcrumb, search bar, quick links |
| Pega widgets (19) | Case summary, case stages, to do, Pulse, attachments, related cases |

- **Conversation** asks the fields inside it one at a time, as a chat:
  [Tutorial: a form as a conversation](tutorial-conversation.md).
- **Attachments** does not notice a file added through Pega's own Attachments widget straight away. It shows the file at
  the next case change, when you come back to the tab, or on **Refresh**.
- **Older designs** may hold a static table, pagination or promoted filters. In Pega these are only pictures. The checks
  offer a one-click fix that turns pagination and promoted filters into settings of a real table or list.

### Pega, Custom or App only: the level of every part

![Add → Parts in Everything, with the level mark on each part and the legend's ⓘ note open](tutorial/part-levels-palette.jpg)

Each part has a level. It tells you who draws the part in Pega, and what that costs you.

| Mark | Level | What it means |
|---|---|---|
| ● blue dot | **Pega** | Pega's own field or control, set up with Pega's gear. It keeps Pega's guardrails |
| ◇ amber diamond | **Custom** | Drawn by a custom component inside Pega. Pega raises a guardrail warning for it, and your team maintains it through every Pega upgrade |
| ■ grey square | **App only** | Works in the exported app. Inside Pega it is only a picture |
| dashed ring | **Mockup** | Stands for a Pega product the studio does not connect to. A picture everywhere |

- You see the marks in the parts list in Everything, and next to the name of the selected part.
- **Data → In Pega** says what the part does in Pega today, and Pega's own way to do the same job. Look at that way first,
  and keep the part when you need what it adds.
- After you connect, it also says whether your Pega version has the part built in. The studio is tested live on Infinity
  26.1. For other versions, this comes from Pega's published notes.
- A form field is **Pega** when you publish with Pega fields (the default). It is **Custom** when the template draws the
  fields, or inside a conversation.

Custom parts are fine when you choose them. When you publish, the studio counts the parts per level and says how many
custom component rules it creates.

## Design settings

Click the design's name at the top to rename it and to say what it is for.

### Used for

| Choose | When the design is |
|---|---|
| **Step form** | The form of a case step. Only a step form saves what people type |
| **Page content (widget)** | Shown in a page region, such as a landing page. It saves nothing |
| **Single field** | One field, published as a Pega Field |
| **App page** | The menu, home page or case page of the exported app. It is not published into Pega. **Which page** says where the case type offers it |

Leave it on **Automatic** and the studio works it out. The checks and the publish window follow this choice. You can
publish the same design as other kinds too: see [Also publish as…](publishing-reference.md#also-publish-as).

**A step form on a free canvas** gets a suggestion to **Convert to a grid**. Items side by side become columns, three at
most. Every part is kept, and undo brings the canvas back.

### Opens in: a page or a modal

A step form can open in one of two places:

- **Page (a step of the case)**: the default.
- **Modal (a case action)**: a form that Pega opens in a modal over the case, such as **Edit details**.

With **Modal**:

- The canvas gets a Pega modal width of **820**. Check wider widths too: Pega's Work Portal draws the modal almost as wide
  as the window.
- Do not use a **Confirmation** part. After Submit, Pega closes the modal and shows only a short message.
- On Pega 25.1, When rules are reported to be unreliable in a modal. The checks warn you.
- Set up in Pega asks for the case action instead of a step. See
  [Set up on a case action](set-up-in-pega.md#set-up-on-a-case-action-a-screen-that-opens-in-a-modal).

## Saving

![The History tab: name a version, or restore an earlier one](tutorial/f11-history.jpg)

Your work is saved as you go. The top bar says so.

- **Online**: designs are in your account, in your personal space or a team space, from any browser.
- **On your own computer**: designs are in this browser only.<!-- repo-only --> The studio also copies them to
  `.studio-backups` every few minutes: **My work → Designs → Backups**. See
  [the settings file](developing.md#settings-file).<!-- /repo-only -->
- **Earlier versions**: open **History** on the right. Name a version before a big change, and use **Restore** to go back.
- **Deleted by mistake** (online): **Trash**, at the bottom of **My work → Designs**, keeps deleted work for 30 days.
- **A copy of everything** (online): [Download my work](hosted-studio.md#keep-your-own-copy).
- **As a file**: the download button at the bottom of the side panel (**Save editable design**) saves the open design.
  **Import design** opens such a file, or a ZIP you exported, as a new design.

## Next

- [Look](designing-look.md): kits, colours, fonts and your brand, in the studio and in Pega
- [Rules](designing-rules.md): show, require or lock a field depending on another one
- [Data](designing-data.md): show live rows, case values and records from Pega
- [Checks and tests](designing-checks.md): Pega's guidance, accessibility, light and dark mode
- [AI and sharing](designing-ai-and-sharing.md): AI assist, share links, the activity log
