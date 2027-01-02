# A tour of the studio

<!-- video: tour.mp4 | The whole studio on a real Pega Infinity 26.1 application, narrated (about 3 minutes). -->

<!-- repo-only -->The video plays on the [documentation site](https://formfetti-docs.vercel.app/tour.html); the repository holds no video files.<!-- /repo-only -->

The video follows one insurance claim on a real **Pega Infinity 26.1** application (Claims Management): design the
screen, check it, publish it, put it on a step and run a claim. Short of time? The seven clips below show each part in
under a minute. To follow the steps yourself, read the [tutorial](tutorial.md).

## 1. Design a screen

Start from a template (**My work → New**), drag in the fields you need, and bind each one to its Pega property: the
canvas shows what every field reads and writes.

![Designing a claim form: a field is dragged in, named, and bound to its Pega property](tutorial/tour-1-design.gif)

## 2. Pega checks

The studio checks the screen against Pega's Constellation guidance as you work. **Checks** at the bottom opens the list:
each finding says what is wrong and why it matters in Pega, and some are fixed with one click.

![The Pega checks: one finding fixed with a click, then a second Submit button that Pega would not use](tutorial/tour-2-checks.gif)

## 3. A whole case type

**Record** (in the case type workspace) walks a real case through Pega and keeps one screen per step, with the stages
named as in Pega. **Redesign** then gives all of them one layout; Pega's fields, labels and required marks stay.

![Recording a motor claim from Pega, then redesigning its six screens in one go](tutorial/tour-3-case-type.gif)

## 4. Publish to Pega

**Publish → To Pega** builds the design with Pega's own component builder and uploads it to your ruleset. The checks run
first, and the progress shows each step until Pega accepts it.

![Publishing the claim form to a Pega ruleset, with live progress](tutorial/tour-4-publish.gif)

## 5. Put it on a step

**Set up** places the published template on a step's view, in the branch you name. *Preview changes* writes nothing and
shows what would change; *Put back* returns the step to how it was. This needs Pega 26.1.

![Set up in Pega: preview, apply one change to one view, then put it back](tutorial/tour-5-set-up.gif)

## 6. Run a real claim

**Publish → Run in Pega** opens the design on a real case: fill in the step, submit, and Pega moves the case on to its
next assignment. Your staff see the same screen in Pega's Work Portal, in the application's own theme.

![A real claim submitted in the runner, then the same screen in Pega's Work Portal](tutorial/tour-6-real-claim.gif)

## 7. Your own app

**Export app** (the last step of the case type workspace) downloads the case type as a React app on Pega's DX API, with your
redesigned screens. Pega still decides every next step.

![Exporting the case type as an app, then creating a real claim in it](tutorial/tour-7-your-app.gif)

## Next

- [Getting started](getting-started.md): sign in and connect to your Pega server.
- [Tutorial: from App Studio to a finished app](tutorial.md): the same journey, step by step.
- [Tutorial: a whole app on Pega](tutorial-app.md): design and run an app of your own.
