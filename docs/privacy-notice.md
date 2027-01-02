# Privacy notice

*Version 2026-12-30.*

This notice explains what personal data Formfetti (https://formfetti.vercel.app, "the studio")
collects when you create and use an account, why, who processes it, and the choices you have. Where it says "we", read
"I": the studio is run by one person, Anuraag Pathivada.

**Who is responsible:** Formfetti is a **personal project** run by Anuraag Pathivada, not by a
company, and not on behalf of any employer or client. That person is responsible for your data. Write to pathivada.anuraag@gmail.com for any
privacy question or request.

**Built largely with AI.** Most of the studio's code, including the code that stores, encrypts and deletes your data,
was written with AI tools (Anthropic's Claude) under one person's direction and review. AI-written software can contain
mistakes, including in how data is protected, that neither the AI nor its reviewer caught. If you do not trust software
built this way with your data, do not create an account or use the studio. (Separately, AI assist sends your prompts to
Anthropic with your own key, as described below.) The studio is tested on Pega Infinity 26.1.1 and 26.1.2 only; see the
[Terms of use](terms.md).

## What we collect

| Data | Why | Kept |
|---|---|---|
| From GitHub, when you continue with GitHub: your email address, name, user name, GitHub account number and the address of your profile picture. We ask GitHub only for your profile and email addresses, never for your code or repositories | To create your account and sign you in | While your account exists |
| For accounts with a password: your email address, name and password (stored only as a one-way hash by our sign-in provider) | To sign you in (a forgotten password is reset by the studio's owner) | While your account exists |
| The date you accepted these terms and this notice | To show that you agreed | While your account exists |
| What you build: designs, case flows, components, design kits, their versions, and team memberships | To provide the studio to you and to the teams you share with | Until you delete them (deleted items stay in the trash for 30 days) |
| The address of the Pega server you connect to | To forward your calls to that server only | Until you connect another server, or 30 days without use |
| Your Anthropic API key, if you use AI assist | To call Anthropic on your behalf | Not stored by us: it stays in your browser and passes through our server with each AI request |
| Reports you send with **Report a problem**: your text, the browser, the place in the studio and recent error messages (addresses and tokens removed) | To fix problems | 12 months |
| Prototype share links you create, and comments people leave on them | To show your prototype to the people you share it with | Until the link expires (after 7, 30 or 90 days, as you chose) or you revoke it |
| Your last activity time | To sign out accounts unused for 30 days | While your account exists |
| A log of what was done in the studio (sign-ins, edits, publishes to Pega, team and key changes), with your email address at the time; never what your designs contain | Security, and so team owners can see what changed in their team | Entries are kept; your email, the names of your private designs and your Pega server are removed from them when your account is erased |
| Error messages from your browser while you use the studio (addresses and anything that looks like a token removed) | To find and fix problems before they are reported | 90 days |
| Technical logs kept by our hosting providers (IP address, time, the page or API called) | Security and running the service | As set by the provider (typically days to weeks) |

**We do not** collect Pega passwords or Pega access tokens (they stay in your browser), store case data you open in Pega
(it passes through without being logged), or keep the prompts and images you send to AI assist (they go to Anthropic
under your own agreement with Anthropic). We do not sell personal data, show advertising, or use tracking cookies.
Visits are counted with Vercel Web Analytics: anonymous page views (page, referrer, country, browser and device type),
without cookies and without anything that identifies you or links a visit to your account.

**Use test data only.** The studio is for development and test Pega servers. Do not put real customer or personal data
into designs, samples, pictures, prompts or reports.

**How it is protected.** The database is encrypted where it is stored and on the way to and from your browser. Each
person and team can reach only their own work: the database checks that on every request. Your Anthropic key is not
in the database: it stays in your browser. The person who runs the studio can technically read what is stored
there, except passwords.

## Legal basis (EU/UK)

- **Contract:** your account and what you build, so we can provide the studio you signed up for.
- **Legitimate interests:** security logs, problem reports and the 30-day inactivity rule, to keep the service safe and
  working.
- **Consent:** where we ask for it; you can withdraw it at any time.

## Who processes it for us

- **Supabase** (database and sign-in; the database is in Ireland).
- **GitHub**, when you continue with GitHub: it learns that you signed in to the studio.
- **Vercel** (hosting the studio and its server functions).
- **Google Fonts**, which receives your IP address when fonts are loaded from it: on **every runner page that works a
  case** (Run in Pega: the runner's page, from Pega's React SDK, loads the Roboto and Material Icons fonts from Google),
  and in the studio and the runners when a design uses one of the optional web fonts (picked in Style → Type, or set by
  a design kit, as most kits do), when you open that font picker, or when you build a font package for Pega. The
  studio's own interface fonts are served by the studio itself.
- **Anthropic**, only when you use AI assist with your own key.
- No payment provider: the studio is free. If paid plans ever exist, the provider is added here first.

These providers may process data outside your country, including in the United States, under their standard
contractual safeguards.

## Storage in your browser (cookies)

The studio uses your browser's storage only for things it needs to work: keeping you signed in, your designs and
settings while you work, and your preferences (for example dark mode). It sets no advertising or tracking cookies, so it
does not ask for cookie consent. Clearing your browser's site data signs you out and removes anything not yet saved to
your account.

## Your rights

You can ask to see, correct, export or delete your personal data, object to or restrict its use, and complain to your
data protection authority. Much of this is in the studio itself: edit your name in **Account**, delete your designs, and
**Disable my account** (signs you out everywhere). For a full deletion, write to pathivada.anuraag@gmail.com: we erase the account,
its personal space and its data; work in shared team spaces stays with the team, with your name removed. Backups made before that are kept only until newer
ones replace them, and an erased account is erased again if one is ever restored.

## Children

The studio is for professionals and not meant for anyone under 16.

## Changes

If we change this notice, we update the version date above and tell signed-in users of material changes.

Formfetti is an independent tool. It is not made, endorsed or supported by Pegasystems. Pega, Pega
Infinity and Constellation are trademarks of Pegasystems Inc.
