# Formfetti

**A design studio for Pega Constellation.** Design a screen on a canvas, try it on a real Pega case, then publish it to Pega
or export it as a React app.

![Designing a claim form: a field is dragged in, named, and bound to its Pega property](docs/tutorial/tour-1-design.gif)

- **[Install it on your computer](docs/installing.md)**: step by step, free, no account needed
- **[Watch the tour](https://formfetti-docs.vercel.app/tour.html)**: about 3 minutes, or [seven short clips](docs/tour.md)

## What you can do

- **Design** with 95 parts, templates and themes. Checks point out what Pega's guidance and accessibility rules would not like.
- **Record a case type** from your Pega server and redesign all its screens in one go.
- **Run in Pega**: work a real case with your design, through Pega's React SDK.
- **Publish to Pega** as Constellation components. On 26.1, the studio can also put them on the step, in a branch, and undo it.
- **Export** a React app that runs on your Pega server.
- **Make your own components**, by hand, with AI in the studio (your own Anthropic key), or
  [with Claude Code or another AI tool](docs/your-components.md#build-it-with-your-own-ai-tool).
- **Give a whole application one look**: [all its case types together](docs/case-flows.md#all-case-types-together), then publish them one by one.
- **Design new screens with your own AI tool**, such as Claude Code or Copilot: [connect it once](docs/own-ai-tool.md), describe the screen
  and open it in the studio, or let it [change a design you have](docs/designing-ai-and-sharing.md#change-a-design-you-already-have). No API key needed.
- **Redesign a whole case type with your own AI tool**: it suggests, [you choose](docs/case-flows.md#use-your-own-ai-tool). No
  API key needed.

Only for Constellation: it does not make Traditional UI (sections, harnesses, skins).

## Before you use it

- **It is new: expect rough edges.** Feedback is welcome, in the studio (**Help → Report a problem**) or as an
  [issue](https://github.com/anuraagpathivada/formfetti/issues).
- **Use a development server, never production.** It was tested live on Pega Infinity 26.1.1 and 26.1.2 only. 25.1 and other
  26.1 patches were checked offline. [What was tested](docs/README.md#what-was-checked-against-a-real-pega-server).
- **It was built largely with AI** (Anthropic's Claude), under one person's direction and review. Read the code before you
  rely on it.
- **What you export or publish is yours to check.** Before real people use it, have your own team review the code, sign-in
  and access, hosting, accessibility and package updates. Keep access rules in Pega: hiding a field on a screen doesn't
  protect its data.

## Install

You need [Node.js 24](https://nodejs.org) and Git.

```bash
git clone https://github.com/anuraagpathivada/formfetti.git
cd formfetti
npm run setup     # downloads the studio's packages and Pega's React SDK
npm start         # then open the link it prints
```

The first start opens a sample motor claim: redesign its six screens and click through them, no Pega server needed. To connect your Pega server and run a real case, follow
[Install on your computer](docs/installing.md). For a remote machine, a team or Docker, see
[Hosting the studio elsewhere](docs/hosting.md).

## Documentation

| To | Read |
|---|---|
| Make your first screen | [Getting started](docs/getting-started.md) |
| See the whole journey | [Tutorial](docs/tutorial.md) |
| Prepare your Pega server | [Pega-side setup](docs/pega-setup.md) |
| Publish a design | [Publishing components](docs/publishing.md) |
| Fix a problem | [Troubleshooting](docs/troubleshooting.md) |
| Find anything else | [All pages](docs/README.md) |

## Contributing

This is a side project, so updates come as time allows. Help is very welcome: try it, test it on your Pega version, suggest
something, send a pull request or fork it. [How to contribute](CONTRIBUTING.md). Report security problems privately, as
[SECURITY.md](SECURITY.md) explains.

## Built on Pega's open doors

Formfetti is possible because Pega has opened its platform, to developers and to AI: Constellation and its Cosmos
components, PCore and PConnect, DX API v2, the React SDK, the component builder, and authoring tools that let an AI
assistant work with real Pega rules. One person could not have built this without them.

## Licence

The code is under the [MIT License](LICENSE). The name "Formfetti" and its logo are not part of it: give a changed version its
own name and logo. [NOTICE](NOTICE) lists third-party material.

Pega's packages are not in this repository: your own install downloads them from Pega, under Pega's terms (Cosmos License:
for use with Pegasystems software only). Offering the studio as a hosted or paid service runs Pega's tools for other
people: check Pega's terms first.

Formfetti is a free community project. It is not made, endorsed or supported by Pegasystems. Pegasystems, Pega, and the
Pega logo are trademarks or registered trademarks of Pegasystems Inc. and/or its affiliates. All other trademarks are the
property of their respective owners.
