# Formfetti documentation

Formfetti is a design studio for **Pega Constellation**. Design a screen on a canvas, try it on a real case, then publish it
to Pega or export it as a React app. It runs on your own computer, and it is free and
open source. It is not a Pega product.

## Start here

From an empty canvas to a screen in your Pega application. Each page leads to the next.

<div class="start">

1. [Make your first screen](getting-started.md) Install the studio and design. No Pega server needed.
2. [Prepare your Pega server](pega-setup.md) Two sign-in clients, once, on a development server.
3. [Design your screen](designing.md) Parts, look, rules and data.
4. [Check and test it](designing-checks.md) Pega's guidance and accessibility.
5. [Try it on a real case](run-in-pega.md) Run in Pega, before you publish anything.
6. [Publish it to Pega](publishing.md) Then put it on a step of your case.

</div>

- **A whole case type?** [Record its screens from Pega and redesign them together](case-flows.md).
- **Want an app instead?** [Export a React app that runs on Pega](exports.md).
- **Rather watch?** [The tour takes about 3 minutes](tour.md).
- **The whole installation?** [Step by step](installing.md), with Pega and the runner.
- **Stuck?** [Look up the message you see](troubleshooting.md).

## Design

- [Designing screens](designing.md): the studio at a glance, the canvas and its parts
- [Look](designing-look.md): design kits, themes and your brand colour
- [Rules](designing-rules.md): show, require or lock a field depending on another one
- [Data](designing-data.md): show live data and records from Pega
- [Checks and tests](designing-checks.md): Pega's guidance, accessibility, light and dark
- [AI and sharing](designing-ai-and-sharing.md): AI assist, share links, activity log
- [Use your own AI tool](own-ai-tool.md): connect Claude Code or Copilot, and what it can see
- [Share with your team](sharing.md): designs as files in your team's Git repository
- [Your own components](your-components.md): build them by hand, with AI, or with your own AI tool

## Put it into Pega

- [Try a design on a real case](run-in-pega.md), before you publish
- [Publish a design to Pega](publishing.md) as a form template
- [Set up in Pega](set-up-in-pega.md): let the studio put a published design on a step, and undo it
- [Redesign a whole case type](case-flows.md): record its screens, change them together, put them back
- [Export](exports.md): a React app, code or a handover document

## Learn

- [Tutorial: from App Studio to a finished app](tutorial.md), with fourteen short videos
- [Tutorial: redesign a case type](tutorial-demo.md)
- [Tutorial: a whole app on Pega](tutorial-app.md)
- [Tutorial: a form as a conversation](tutorial-conversation.md)

## Reference

- [Every component](components.md), with its settings
- [Publishing reference](publishing-reference.md): component kinds, Pega fields, translations, test IDs
- [Working with Pega](pega-integration.md): what the studio reads and writes, and how it connects
- [Known Pega behaviours](pega-behaviours.md) and how the studio handles them
- [DX API workbench](dx-api.md), its [endpoints](dx-api-endpoints.md) and the [Web Embed runner look](web-embed-setup.md)

## Hosting and plans

- [Hosting the studio elsewhere](hosting.md): a remote machine, a team or Docker
- [Roadmap](roadmap.md)

<!-- repo-only -->
## In the repository only

| Read this | When you want to |
|---|---|
| [Privacy](privacy.md) | What the online studio stores, where, who can see it and how to remove it |
| [Security](security.md) | What stays where, the local servers' guards, the security test and its results |
| [Package versions and upgrades](version-policy.md) | Which versions each output uses (Pega's for published components, latest for standalone apps), upgrades and vulnerability fixes |
| [Architecture](architecture.md) | Code map, how the parts talk, tests and validation commands |
| [Developing the studio](developing.md) | For people changing the studio's code (local install, tests); not needed to use it |
<!-- /repo-only -->

<!-- repo-only -->
The repository's top-level [README](../README.md) is the short guide: what the studio is, how to run it yourself and
how to contribute.
<!-- /repo-only -->

## What was checked against a real Pega server

**Proven live before release (26.1.1, December 2026):** Set up's step rules (7 rows) and publishing (15 core rows:
Publish to Pega with Pega fields and Display-as companions, republish as a new version, your own component as a Field,
Export as DX component as a Form template with an Editable widget and a Read-only display, a live data widget), and a
whole case type (Record from Pega, Redesign case type, Publish all and Set up on all 7 steps of a real case type). Each was
checked in Pega's Work Portal and in the 26.1 runner on real cases, then Pega was put back.
Sampled: fields drawn by a template with Shown / Read-only / Required conditions on Submit (10 field kinds, saved values),
an exported app's basic path (sign in, steps, Pega's refusals, saved values, sign out and in) and a theme push into a
branch. Also: publishing as a Pega component library (two designs in one library version, drawn in the Work Portal
and the 26.1 runner, values saved). "Skip branch" for a theme push is not proven live.

All of this was checked on Pega Infinity **26.1.1**, much of it again on **26.1.2**; early on, Connect, Record from Pega and Run in Pega were also tried on
a 25.1.3 server.
- Connect, case types, and the Pega suggestions for properties and data pages.
- Record from Pega:
  - as the studio operator and as a signed-in user;
  - alternate stages, approvals and parallel steps;
  - why it stops, including the work-queue stop with a real non-admin operator;
  - what Pega did on its own between screens.
- Run in Pega with designed screens, including a step drawn in the design's layout with Pega's own controls inside it.
- Publish to Pega: FORM templates, Fields and Widgets into an unlocked ruleset, each seen in the Pega portal; a live
  data widget on a landing page reading the signed-in person's worklist.
- Form templates with **Pega fields** (each field in its region, set with Pega's gear), placed by Set up in Pega with the
  design's rules as Pega conditions; a rating as a Display as component; a read-only display; an editable widget saving
  from a case-page tab; a data widget using Pega's data page picker.
- Data pages live on the canvas and in the runner.
- Style and interaction in the Pega portal.
- The DX endpoints in the [catalogue](dx-api-endpoints.md) marked as checked, including saving a data record, Pulse
  (post, reply, like, mention, edit, delete), followers, tags and related cases.
- The exported app on a Pega backend: sign-in, worklist, cases, creating a case, assignments on designed screens,
  approval, and the designed Home, Case page and App shell with every case widget live.
- AI assist with a real API key: new design, add a section, from a screenshot, and change a design by instruction.

<!-- repo-only -->
Not yet checked live:
- the corporate Windows machine (the Windows workflow in `.github/workflows/windows.yml` would cover GitHub's Windows
  machines, but GitHub Actions are switched off for this repository).
<!-- /repo-only -->
