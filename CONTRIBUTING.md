# Contributing

Formfetti is a side project, kept up by one person in spare time. You can make it better, and you do not have to write code:

| You can | How |
|---|---|
| **Try it and say what breaks** | [Report a problem](https://github.com/anuraagpathivada/formfetti/issues/new?template=problem.yml) |
| **Test it on your Pega version** | [Tell us what worked](https://github.com/anuraagpathivada/formfetti/issues/new?template=tested.yml). So far it was tested live on 26.1.1 and 26.1.2 only, so this helps the most |
| **Suggest something** | [Share an idea](https://github.com/anuraagpathivada/formfetti/issues/new?template=idea.yml). What is planned: [Roadmap](docs/roadmap.md) |
| **Fix or build something** | Open a pull request, see below |
| **Take it your own way** | Fork it. The code is under the MIT licence; give your version its own name and logo |

## What to expect

- **Answers and releases have no fixed schedule.** It can take a while, and some ideas will not make it in.
- **Pega's releases:** new Pega Infinity patches are picked up as time allows, once the checks pass with them.
- **Every change is checked before everyone gets it:** the automatic checks, a review, and a test on a real Pega server when it
  reaches Pega.

## Never share

Leave these out of text, screenshots and design files: your Pega server's address, client IDs, tokens, operator names and
customer data. Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Sending a pull request

1. For anything bigger than a small fix, open an issue first. Then nobody builds something that cannot go in.
2. Fork the repository and install it: [Install on your computer](docs/installing.md). How the code is laid out:
   [Developing](docs/developing.md).
3. Keep the change small and follow the existing patterns: the model in `src/studio.ts`, then the screen, then the exporters
   and tests.
4. Run `npm run check` and `npm run test:runner`. The other checks are listed in
   [Developing](docs/developing.md#check-after-a-code-change).
5. Say what you changed, and how you tested it. For anything that reaches Pega, name the Pega version. No Pega server? Say so:
   it can be tested before it is merged.

Code written with AI is fine, as this project shows. Read it and test it before you send it. What you contribute is published
under the same [MIT licence](LICENSE).
