# Look: kits, colours and style

Give a screen, or a whole case type, your brand's look, and take the same look into Pega. Open a design and click
**Look** on the left.

## Design kits, themes and style

<!-- video: series/06-looks.mp4 | Tutorial 6: Looks. Under a minute, narrated. -->

![Look → Kit](tutorial/f03-themes.jpg)

1. Open **Look → Kit**. If the screen belongs to a case type, choose under **Apply to**: **This screen** or **Case type**
   (every screen and page).
2. Click a kit to open it, then press **Apply to this screen** (or **Apply to … screens**). A kit is a complete look:
   colours, fonts, spacing, corners and buttons.
3. In **Look → Colours**, set **Primary colour** to your brand colour. The canvas changes at once.
4. Change anything else in **Type** and **Style**.

The card at the top of **Kit** lists what you changed on this screen. **Reset to kit** removes those changes. **Leave kit**
keeps the look but stops following the kit. **Update** appears when the kit has a newer version, and keeps your changes.

If **Look** says that the screen takes its look from its App shell, change the look in that shell. The button opens it.

| Tab | What you can change |
|---|---|
| **Kit** | The whole look in one step, your own kits, and **Use in Pega** |
| **Colours** | 20 base themes (light and dark), the primary colour, and every other colour |
| **Type** | Body and heading font, body size, line height, and how much bigger each heading level is |
| **Style** | Spacing, shape, surfaces, background and gradient, motion, and the look of all buttons, inputs, sliders, cards, headings and badges |

Good to know:

- **Spacing grid** (Style → Spacing): applying a kit moves all spacing to steps of 4 or 8 px. For later changes, press the
  **Snap … to the grid** button.
- **Motion** is skipped for people who turned on reduced motion.
- An empty box means "as the theme". A colour you pick can follow the theme or stay fixed.
- The style shows in Preview, Run in Pega, published forms and exported apps. **Pega's own buttons and views keep Pega's
  theme.** To change those, see [Use the look in Pega](#use-the-look-in-pega).
- **Web fonts** (18 to choose from) load from Google Fonts. If Pega blocks them, people see a system font. To allow them,
  add `fonts.googleapis.com` and `fonts.gstatic.com` to the application's content security policy. Exported apps carry
  their fonts with them.

### Starting kits and your own

- **Pega Cosmos** is closest to what Pega draws.
- **Light:** Hairline, Fintech indigo, Enterprise square, Gallery, Paper, Marketplace coral, Editorial cream.
- **Dark:** Midnight lavender, Night studio, Infrastructure.

Every starting kit passes the WCAG AA text contrast check. The ideas behind the ten light and dark kits come from the open
[awesome-claude-design](https://github.com/VoltAgent/awesome-claude-design) collection
([getdesign.md](https://getdesign.md), MIT). Each kit names its source.

To make your own kit:

1. Style a screen the way you want.
2. Press **Save this look as a kit**, name it and press **Save**. You can use it at once.
3. Press **Edit** to add a description and principles, one rule per line. [AI assist](designing-ai-and-sharing.md#ai-assist)
   follows them. Each saved change is a new version.

In a team space, press **Submit** when the kit's contrast checks pass. The owner approves it for everyone. Until a new
version is approved, the approved one stays in use.

## Change one part

Select the part and open **Look** in the right-hand pane.

- **Style**: another way to draw the part ([below](#styles-of-a-part)).
- **Motion and tooltip**: what happens on hover, how the part enters, which screen sizes show it, whether a layout sticks to
  the top, and a tooltip of up to 300 characters. Screen readers read the tooltip too. **Surface** (glass, soft, clay…)
  shows in the exported app only.
- **Colours**: text, background, border and **Gradient**. The contrast is shown under them.
- **Background picture**, on a card, columns or a stack: see [below](#a-picture-behind-a-card).
- **Size & spacing**: width, height, and space above and below.
- **Component library**: see [Libraries](#libraries).

### A picture behind a card

Good for a banner or a welcome card. Upload a picture or give its `https://` address. An uploaded picture is scaled down and kept in the
design.

The studio darkens the picture by 60% and makes the text on it white, so it reads whatever the picture shows. **Darken** changes that; the
line below it says whether the text still reads. **Remove picture** lets white text follow the theme again.

Put only headings and text on the picture. Fields, lists and charts go in a plain card: they keep the theme's colours. [Checks](designing-checks.md) warns about both.

### Styles of a part

Ten parts can be drawn in more than one style. **Pega's look** is how Pega draws the part.

| Part | Other styles |
|---|---|
| Stepper | Dots, Progress bar |
| KPI card | Accent bar, Big number |
| Breadcrumb | Pills, Slashes |
| List | Cards, Compact |
| Search bar | Pill, Underline |
| Progress ring | Thick, Half |
| Alert | Soft, Side bar |
| Status badge | Dot, Outline |
| Avatar | Square, Ring |
| Timeline | Cards, Compact |

**Styles show in the studio and in exported apps only.** A published template, Run in Pega and the Constellation preview
always draw Pega's look. The checks remind you of this. For other parts, use the theme or a kit.

## Libraries

The component library matters only for an **exported React app**. Publishing to Pega always uses Pega's own components.

You can choose shadcn/ui, Pega React SDK (MUI), MUI, Ant Design, Fluent, Mantine, Carbon or Bootstrap. A design has a
default library, and a part can use another one: **Look → Component library**.

The canvas shows only an approximation: mainly the shape and size of inputs, dropdowns, labels and buttons. The exported
app uses the library's real components. A part that the library does not have uses shadcn/ui.

## Use the look in Pega

![Look → Kit → Use in Pega: Download Pega theme, Copy JSON and Push to a theme rule](tutorial/use-in-pega-panel.jpg)

Turn your look into a Pega theme, so that Pega's portal, case pages and forms match your screens. This is the way Pega
recommends to style an application. You need rights to change themes, and an unlocked ruleset.

**A theme restyles the whole application.** Try it on a copy first (⋮ → **Save as** on the theme).

1. In the studio: **Look → Kit → Use in Pega → Copy JSON**.
2. In Pega: **Application** menu → **Settings → Themes → Add Theme**, or ⋮ → **Save as** on the theme you use. Save it
   into an unlocked ruleset.
3. ⋮ → **Open** the new theme, paste the JSON into **Theme Json** and save.
4. **Channels → Work Portal → Portal UX → Portal theming**: choose it as **Light theme** or **Dark theme**, and save.
5. Reload the portal. Pega's screens now have your look.

Publish your components with **Look in Pega → Follow the app's Pega theme** (the default). They then take their colours,
corners and font from this theme. See
[Look in Pega](publishing-reference.md#look-in-pega-the-apps-theme-or-the-designs-own-colours).

If you change the look later, the panel says **Changed since you took it to Pega**. Copy it again into the same theme.

On Pega 26.1 the theme also appears in the portal's **UI Designer → Design → Theme gallery**. Picking it there applies it.

### Push to a theme rule

Instead of copying and pasting, the studio can replace the JSON of a theme rule **your application already has**.

1. [Connect to Pega](getting-started.md), then type the rule's name under **Push to a theme rule** and press **Find**.
2. Check the rule and the ruleset or branch it names.
3. Press **Replace its Theme Json**. Every portal that uses that theme changes, or, in a branch, changes after the merge.

- **Put back the earlier one** restores what the rule held before. It is not offered when the push made a copy in your
  branch: undo that in Pega.
- The studio never creates a theme rule, a ruleset or a branch, and never changes Pega's own themes.
- With branch development on, the theme goes into your branch. The ruleset must already be in that branch. Merge it in
  Pega, as any other change. With it off, the theme goes into the rule's own ruleset.
- **Skip branch … and save straight into …** goes around your branch review. This is not recommended.

### Fonts in Pega

A Pega theme only names a font. It cannot bring the font file. If your font is not in Pega, the studio does not export the
theme and offers two ways on:

- **Use** *font name* switches to the closest font Pega has. This is the easy way.
- **Font package for Pega** keeps your font. It downloads the font files, a style sheet and `STEPS.txt`:
  1. In Dev Studio, create a **Technical → Binary File** for each font file, as `STEPS.txt` says.
  2. Paste the CSS into the text file rule **pyC11nCustomFonts**.
  3. Back in the studio, tick **I uploaded the font to Pega**. The theme can now be exported.

The packaged fonts are under the SIL Open Font License. Keep the licence with them.

These studio fonts are already in Pega 26.1: Roboto Flex, Inter, Open Sans, Poppins, Montserrat, Work Sans and Lora.
Four starting kits use a font that is not: Hairline, Enterprise square, Marketplace coral and Editorial cream.

### What a theme cannot do

- Gradients, glass surfaces, slider styles and motion stay in studio screens. The panel lists them for your kit.
- Some settings stay with Pega, such as striped tables, detached panels and the announcement banner's gradient.
