# Your own components

Build a part the studio does not have, save it in your library and use it like any other part: on the canvas, in Pega and in
exported apps. Three ways to make one:

- [With the AI in the studio](#make-one). This needs [your Anthropic API key](designing-ai-and-sharing.md#ai-assist).
- [With your own AI tool](#build-it-with-your-own-ai-tool), such as Claude Code or Copilot. No API key in the studio.
- By hand: [a template](#write-the-template-yourself) or [React code](#react-components).

## Make one

<!-- video: series/07-own-component.mp4 | Tutorial 7: Your own component, with AI. Under a minute, narrated. -->

1. Open **Add → Yours** and click **New component**. You can also start from **My work → Components**.
2. Type a name.
3. Under **Build or change it with AI**, describe it. For example: *a KPI tile with a label, a big number, a trend arrow and a
   small bar*.
4. Click **Plan it first**. The AI writes a plan, not code.
5. Read the plan. Answer its **Questions before building** in the box and click **Change the plan**.
6. Click **Approve and build**. The component appears in the preview. Try its states above the preview.
7. Want something different? Type it in the box, for example *make the number smaller*, and click **Change with AI**.
8. Click **Independent review**. A second AI review checks the component against Pega's checklist.
9. When the badge says **Pega + apps**, click **Save draft**. The component is now under **Add → Yours**.
10. When it is ready for Pega, click **See all components** there, and then **Approve**.

![New component: name and description, the AI prompt box (Plan it first / Build now), the template, settings, the live preview and the checks with the "Pega + apps" badge](tutorial/custom-component-dialog.jpg)

**Build now** skips the plan. You can also start without AI: click **Import HTML, SVG or package**, or write the template
yourself.

### Plan it first

![The plan to approve: settings, states, limits, Questions before building, and Approve and build / Discard plan](tutorial/custom-component-plan.jpg)

The plan lists the kind of component, its settings and the states it must cover. **Already there** names anything that does the job
already, so you may not need a new one. **Discard plan** drops the plan. An approved plan stays with the component.

### Independent review

![The Independent review: verdict and findings marked Blocker and Major with checklist ids](tutorial/custom-component-review.jpg)

The verdict is **Ready**, **Ready after minor fixes** or **Not ready**. Findings are marked Blocker, Major or Minor. **Plan trace**
shows whether each point of the plan was met.

Click **Fix with AI** to repair Blockers, Majors and failed checks. Then click **Review again**. The review is advice: the studio's
own [checks](#the-checks) decide whether you can use the component.

## Build it with your own AI tool

Use the AI coding tool you already have. It gets a guide, finished examples and the studio's own checks.

1. [Connect your tool, once](own-ai-tool.md#connect-it-once).
2. Ask for the component. For example:

   > Use Formfetti. Build a component where people choose how bad the damage is, from 1 to 5. It saves to DamageSeverity.

3. The tool sends its code. The check opens the component in every state, presses its buttons, and runs Pega's own component check and
   lint for 25.1 and 26.1. The component is saved when nothing is left to fix.
4. In the studio, open **Add → Yours → New component → From your AI tool** and click **Use this one**.
5. Look at the preview and its states, and read the code. Then click **Save draft**.
6. When it is ready for Pega, open **Add → Yours → See all components** and click **Approve**.

To change it later, ask your tool to change it and save it under the same name. Then open the component in the studio with **Edit** and
choose the new version there, so designs that use it get the update.

The check sends nothing to Pega. It runs the component's code on your computer, without access to your files
([what that means](own-ai-tool.md#what-your-ai-tool-can-see)). It cannot judge the look: that is your part.

## Write the template yourself

A component is a **template** (HTML or SVG) with **settings**. Write `{{key}}` where a setting's value goes. **Add settings for …**
creates the settings you used but did not define. Designers change them on the right, like the settings of any part.

| Setting type | What designers set |
|---|---|
| Text, Number, Yes/No, Choice | The value |
| Colour | A colour of the theme. It follows light and dark mode |
| Pega property | A property. The component shows its value from the case |

A template only draws. For something that reacts to clicks, typing or time, write a React component.

## React components

Choose **React code** in the window and write one TSX file. The AI can write it too.

```tsx
import * as React from 'react';
import type { StudioComponentProps } from './studio-component';

export default function Component({ settings, value, set }: StudioComponentProps) {
  // settings: what designers set
  // value / set: the first "Pega property" setting, to read and write
  // values: every "Pega property" setting's value, read-only, e.g. values.prepTime
  // theme: the design's colours
  …
}
```

The rules:

- Import only `react`, and use only React 18 features. Pega builds components with React 18.
- No network calls, browser storage, cookies, other windows, raw HTML (`dangerouslySetInnerHTML`, `innerHTML`), `eval` or
  `new Function`.
- No fixed colours or fonts. Use `var(--studio-…)`.

In the studio and in Run in Pega, the code runs in a closed-off frame. It cannot reach the studio, your sign-in or your Pega session.
In an exported app it is a file of its own, `src/custom/Custom….tsx`.

## The checks

The badge says **Pega + apps** when every check passes, or **Needs changes**.

| Check | What it wants | Quick fix |
|---|---|---|
| **Safe markup** | Plain HTML or SVG, without scripts, event handlers, frames or style blocks | **Keep only the safe markup** |
| **No outside addresses** | Images inside the component (`data:image/…;base64`). Links only to `https://` or an `#anchor`. No `{{key}}` in `src` or `href` | |
| **Follows the theme** | No fixed colours or fonts | A one-click fix for each colour |
| **Settings** | A setting for every `{{key}}` | **Add settings for …** |
| **Accessibility** | Alt text on images. A label on drawings, or a mark that they are decoration | |
| **Renders** | It draws with its sample values | |
| **Pega's lint** (React code) | The rules Pega applies when you publish | **Run Pega's lint**, then **Fix with AI** |
| **Secrets** | No keys, tokens or passwords | |

Online, Pega's lint needs you to be signed in. It does not need a Pega connection.

## Approval and who may do what

![My work → Components: your library with each component's status, and Approve on a draft](tutorial/library-approval.jpg)

A new component is a draft. **Drafts never go into Pega.**

- **Alone** (your personal space, or a studio on your computer): approve it yourself once its checks pass.
- **In a team:** click **Submit**. The owner clicks **Approve** or **Ask for changes**.

| | Owner | Publisher | Developer | Viewer |
|---|---|---|---|---|
| Make a component and use own drafts | ✓ | ✓ | ✓ | |
| Submit a draft for the team | ✓ | ✓ | ✓ | |
| Approve, or ask for changes | ✓ | | | |
| Use approved components | ✓ | ✓ | ✓ | view |
| Publish designs with your own components to Pega | ✓ | ✓ | | |

The owner makes a developer a **Publisher** in the team's list of members.

The approved version stays in use while a newer draft is reviewed. Designs then show **Update to approved version N**.

## In Pega

Publish a design that contains your component as you [publish any design](publishing.md). In App Studio, each **Pega property**
setting becomes a setting of the template, so the component shows the case's value.

In Run in Pega and in Pega itself, a React component can save the first **Pega property** setting. It only reads the others.

## Published to Pega: where each one is used, and what needs an update

**My work → Published** lists the components this browser published to the connected Pega server. Click a name for its details.

### See where a component is used

1. Connect to Pega. Online, also pair the [setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega).
2. Click **Check usage in Pega**. It only reads.
3. Open a component. Its details list each view that uses it, with its class, branch and ruleset.

This covers the connected application only. If you have several applications, connect to each one and check again.

| Status | What it means | What to do |
|---|---|---|
| **Used in N views** | These views show it | |
| **Not used in …** | No view of this application shows it | Check your other applications on the same ruleset. Then delete it in Dev Studio, as its details explain. The studio never deletes rules |
| **Not in this app** | This application does not have the component | It went to another server or application |
| **Update needed** | It was built with older Pega packages than today's | Click **Republish**. The name stays the same, so views keep working |
| **Unknown — republish to record it** | The studio did not note its packages at the time | Republish it once |

### Let Pega draw the fields

**Use Pega's own fields** appears for a form that draws its fields itself. It opens the publish window with **Pega fields** chosen.
Pega then draws the fields, and only the layout stays custom.

After you publish, run [Set up in Pega](set-up-in-pega.md) on each view that uses the form. Until then those views miss the fields if
you kept the same name.

### Guardrail report

**Guardrail report** downloads a file for the team that owns the application. It lists every component you published to this server,
the parts each one draws itself, and Pega's own configuration that may do the same job. Click **Check usage in Pega** first to
include the views.

Pega '26 raises a guardrail warning for each custom component. The report does not read Pega's own guardrail score.

### Move them to another environment

Do not publish again from the studio. Move the rules with your normal deployment. **Move them to another environment** opens a
checklist for it, and **Copy the checklist** copies all of it. The main points:

- The ruleset version must be in the ruleset stack of the target application.
- Move a component library as a whole. Tick its components again in the Component Library rule, because Pega clears the ticks each
  time a library is republished.
- Save the application rule after the import.
