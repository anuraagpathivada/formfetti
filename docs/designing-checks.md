# Checks and tests

Find out what is wrong with a screen before you publish it: against Pega's guidance, for accessibility, and in Pega's own
components. Open a design and click **Checks** at the bottom.

## Pega guideline checks

The checks run on every change. Problems also show as markers on the canvas and at the top of the selected part's settings.

1. Click **Checks** at the bottom. The number is how many errors and warnings there are.
2. Click a finding to select the part it is about.
3. Press its fix button, or follow the advice under it. **Apply … automatic fixes** does all the one-click fixes. Undo brings
   everything back.

| | What it means |
|---|---|
| **Errors** (red) | Must be fixed. They stop **Publish to Pega** until you fix them or tick **Publish anyway** |
| **Warnings** (amber) | Should be fixed. They do not stop you |
| **Tips** | Suggestions |

**As an app or code** and **As a link** only show a short note.

To switch a rule off, open **Rules** at the end of the list and press its bell.

There are almost 100 rules, for example:

- **Fields**: a label and a Pega property for each one, no two fields on one property, choices for each list.
- **Layout**: one or two columns of fields, no long forms, one primary button, nothing that overlaps.
- **Text**: sentence case, short labels, no "&" and no "(s)". An instruction goes in the helper text, not in the label.
- **Accessibility**: text contrast (WCAG 2.1 AA), headings, alternative text for images.
- **Data and rules**: conditions that can never hold, data pages without columns, sample data left in.

Many of them follow what the design is [used for](designing.md#used-for). A step form gets other checks than a widget.

### Looks AI-made

14 more rules look for habits that make a screen look generated: emoji in labels, hype words, purple gradients, glow on
hover, or a sparkline on every KPI. They never stop you from publishing.

The list is adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0).

## Test this screen

<!-- video: series/08-test.mp4 | Tutorial 8: Check and test. Under a minute, narrated. -->

See your design in Pega's own components, in four states. Nothing is sent to Pega.

Click **Checks → Test this screen → Test**. It is also in step 1 of the Publish window. Then look at each state:

| State | What is checked |
|---|---|
| **Filled in** | Every field shows its value |
| **Empty** | Every field is drawn, with nothing filled in |
| **Read-only** | Every field shows its value and none can be changed |
| **With errors** | Every required field says that it is required |

The test fills in made-up values. It also runs the accessibility audit on each state and checks your conditions.

- **Report** saves the four pictures and all results as one file. Pictures from a web address and web fonts are missing
  in it.
- **Not tested** lists what this test cannot prove: choices that come from Pega, When rules, the questions of a
  conversation, ratings, uploads and your own components.
- **In Pega's own components** lists accessibility problems that Pega's controls have, whatever you design.
- If you publish the design exactly as you tested it, the report is kept: **My work → Published → Test report**. This browser
  keeps the last 60.

It does not prove the published screen on a real case. Use **Publish → Run in Pega** for that.

## Accessibility audit

Click **Checks → Run audit**. It checks the screen against WCAG 2.2 A and AA with
[axe-core](https://github.com/dequelabs/axe-core), a widely used test tool. It looks at two versions:

- **Studio preview**: how the exported app looks;
- **Constellation (Pega)**: the same screen in Pega's own components<!-- repo-only --> (on your own computer, the runner must be
  running: `npm start` starts it)<!-- /repo-only -->.

Each finding names the part (click it to select it), how serious it is and what to do. Some have a fix button. A finding in
Pega's own components says so: you cannot change it in the design.

The rules for a whole page, such as "every page needs a level-one heading", are left out: a step is part of Pega's page.

<!-- repo-only -->To audit every template from the command line, run `npm run audit:a11y`. Add `-- --details` for what axe
measured, or `-- --strict` to fail on serious findings.<!-- /repo-only -->

On a real case, **Run in Pega** has **Check accessibility** too. It tests your parts and Pega's fields together. **Show
details** lists each problem.

An automatic test does not find everything. Also try the screen with the keyboard and a screen reader.

## Readable in light and dark

Pega's portal has a light and a dark mode. A design with fixed colours can become unreadable in one of them, such as dark
text on Pega's dark page.

**The easy way: do nothing.** Publish with **Look in Pega → Follow the app's Pega theme**, the default. The screen then takes
the portal's colours in both modes.

**If you choose Keep the design's own colours**, the studio warns you about each colour that may be hard to read. You see it
in step 2 of the Publish window, in **Look → Colours** and in **Checks**. Then choose:

- **Make it readable for me**: the studio publishes the nearest shade that can be read. Where one shade cannot serve both
  modes, it switches with the portal. **Use my colour anyway** keeps a single colour as it is.
- **Publish as designed**: your colours stay. Open the step in the portal in both modes and look (theme menu in Pega's
  header).

The limits are those of WCAG: 4.5:1 for text and 3:1 for the edges of fields.

**On a real case**, Run in Pega measures each step by itself and lists what is hard to read. **Check readability** runs it
again. It measures the mode the page is in, so switch to the other mode and check that too.
