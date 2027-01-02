# Terms of use

*Version 2026-12-30.*

These terms apply to Formfetti (https://formfetti.vercel.app, "the studio"). By creating an account
you agree to them and to the [Privacy notice](privacy-notice.md).

**A personal project.** The studio is a personal project, built and run by one person, Anuraag Pathivada, in their own time ("we" below).
It is not a company product, it is not made on behalf of any employer or client, and it comes with no support
commitment, uptime promise or guarantee that it will keep running. Use it on that understanding.

**Built largely with AI.** Most of the studio's code, tests and documentation were written with AI tools (Anthropic's
Claude) under one person's direction and review, including the parts that connect to your Pega server and publish
into it. AI-written software can contain mistakes, including security mistakes, that neither the AI nor its reviewer
caught. If you do not trust software built this way, do not create an account or use the studio. If you use it, you
accept that risk: check what it does before relying on it, test its output in a non-production Pega environment first,
and review anything it publishes or changes in Pega (Set up's changes go into a branch you pick, for you to review
before merging).

**For development and test use only.** Connect the studio only to development, test or trial Pega servers, never to a
production one, and use made-up or test data. Do not put real customer data, personal data, health or payment data, or
anything confidential into a design, a sample value, a picture, a component, an AI prompt, a comment or a problem report.

**Tested on Pega Infinity 26.1.1 and 26.1.2 only.** The studio is tested live only against Pega Infinity 26.1.1 and 26.1.2 servers, and not every feature has had its live test yet.
Other versions (25.1, other 26.1 patches) were checked offline with Pega's own build and lint tools, never live. If you
use it with another version, do so with extra caution and in a non-production environment first. Report any problem, on any version, with **Report a problem** in the studio (the warning icon at the bottom left, or ⌘K → Report a problem), or as an issue on the GitHub repository.

## 1. The studio

The studio lets you design screens and components for Pega Constellation, connect to a Pega server you have access to,
and publish what you design into it. It is an independent tool: it is **not** made, endorsed or supported by
Pegasystems. Pega, Pega Infinity and Constellation are trademarks of Pegasystems Inc.

The studio is under active development. Features may change, and we may add, limit or remove them. As a personal
project it can be paused or shut down; if that happens we will give reasonable notice where we can, so you can export
your work.

## 2. Your account

- You create an account with your GitHub account (or, if you already have one here, sign in with your password). Keep
  both to yourself. You are responsible for what happens under your account.
- You must be at least 16 and able to agree to these terms. If you sign up for an organisation, you confirm that you may
  bind it.
- Tell us at pathivada.anuraag@gmail.com if you think someone else has used your account.

## 3. Your content

- What you build (designs, flows, components, kits) stays **yours**. You give us only the permission needed to store,
  display, copy and process it to run the studio for you and for the teams you share it with.
- In a team space, the team's members see and may change the team's work according to their roles.
- **Keep your own copies.** We do not promise any backup, and we may not be able to bring back work that is lost or
  deleted. **My work → Your own copy → Download my work** saves everything in a space as one file; do this regularly.
- The online studio limits how much one person can keep (shown in the studio). We may change those limits.

## 4. Pega and other services

- Only connect to Pega servers, and publish into Pega applications, that you are authorised to use. You are responsible
  for what you publish or change there, and for following your agreements with Pegasystems and your organisation.
- AI assist uses your own Anthropic API key under your own agreement with Anthropic. The key is kept in your browser, not
  in our database; look after it there. Review what AI assist produces before you use it.

- **You need your own licensed Pega.** Parts of the studio and its runners use Pegasystems' own components (Cosmos and the
  ConstellationJS engine). Pegasystems licenses them for use only with Pegasystems software, so use those parts (the
  Constellation preview, Test this screen, Run in Pega, publishing) only with a Pega server that you or your organisation
  are licensed to use, a trial included. Their licence texts are on each runner under `/licenses/index.txt`.
- The studio's own source code is available separately under the MIT licence. These terms are for the online studio; the
  licence is for the code.

## 5. Acceptable use

Do not use the studio to break the law or anyone's rights, to attack, overload, probe or get around the security of the
studio or of any Pega server, to access other people's data, to upload malware, or to resell or share access to the
studio without our permission.

## 6. Plans and payment

The studio is free. We do not take any payment. If paid plans are ever offered, their limits, prices, billing and
cancellation are shown before you buy and form part of these terms.

## 7. Suspension and ending

You can stop using the studio at any time and ask us to delete your account. We may suspend or close an account that
breaks these terms or puts the studio or others at risk, and we may end the service with reasonable notice, giving you
time to export your work.

## 8. No warranty

The studio is provided **"as is"** and "as available", without warranties of any kind, including fitness for a
particular purpose. Check and test what you publish into Pega before it goes anywhere near production.

## 9. Liability

To the extent the law allows, we are not liable for indirect or consequential losses, lost profits or lost data, and
our total liability is limited to the greater of the amount you paid us in the 12 months before the claim and
GBP 100. Nothing here limits liability that cannot be limited by law.

## 10. Changes and law

We may update these terms; the version date above changes and we tell signed-in users of material changes. Continuing
to use the studio means you accept the update. These terms are governed by the laws of England and Wales, and the courts of
England and Wales have jurisdiction, unless your local consumer law says otherwise.

Questions: pathivada.anuraag@gmail.com.
