# Privacy: what the online studio stores

This page lists what the online studio (https://formfetti.vercel.app) keeps about you and your work, where it
is kept, who can see it, and how to remove it. (A copy run locally by developers keeps everything in that browser and
on that computer instead; see [Developing the studio](developing.md).)

**Built largely with AI.** The code that stores, encrypts and deletes this data was mostly written with AI tools
(Anthropic's Claude) under one person's direction and review, and may contain mistakes. If you do not trust software
built this way with your data, do not use the online studio. See the [Terms of use](terms.md) and
[Privacy notice](privacy-notice.md).

## What is stored

| What | Where | Who can see it | Kept |
|---|---|---|---|
| Your email address and display name | The studio's database (Supabase) | You, and the members of teams you are in | While your account exists |
| Designs, case flows, saved components, design kits | The database, in your personal space or a team space | You (personal space); the team's members (team space) | Until deleted; deleted items stay in the trash for 30 days |
| Version history of those items | The database | The same people as the item | With the item |
| The Pega server address you connected to | The database (`pega_servers`) | Only you, and the studio's relay to check where it may forward your calls | Until you connect to another server, or 30 days without use |
| Your Anthropic API key (AI assist) | Your own browser only, unencrypted; it passes through the studio's server with each AI request and is not kept there | Anyone who can use your browser profile; the studio shows only `sk-ant-…abcd` | Until you remove it in AI settings or sign out |
| Runner tickets | The database, only as a fingerprint (SHA-256) | Nobody | 12 hours |
| The design sent to Run in Pega | The database, one per person | Only the runner window holding your ticket | Replaced by the next Run in Pega |
| Your last activity time | The database | Used only for the 30-day rule | While your account exists |
| When you accepted the terms and privacy notice (each acceptance, with its version) | The database | Only you | While your account exists |
| Problem reports you send (text, browser, place in the studio, recent errors with addresses and tokens removed), and a design you attach | The database (`feedback`) | You and the studio's administrator | 12 months |
| Prototype links you create, and the comments viewers leave | The database | You; viewers of the link see the prototype and its comments | Until the link expires (7, 30 or 90 days) or you revoke it; expired links are removed by the daily clean-up |
| The audit log: who did what (sign-ins, edits, publishes to Pega, team and key changes), with the person's email at the time; never design contents, tokens or keys | The database (`audit_events`) | You (your own entries); a team's owners (the team's entries); the administrator | Entries are never changed; the email is cleared when an account is erased |
| Browser error reports from the online studio (message with addresses and token-like text removed, browser, place, version) | The database (`client_errors`) | Only the administrator | 90 days |

**Not stored by the studio:**
- Pega passwords and Pega access tokens (they stay in your browser tab).
- Case data you open in Pega (it passes through the relays and is not logged).
- Prompts and images you send to AI assist. They go to Anthropic with your own key, under your agreement with Anthropic.

The Pega client secret stays in your browser tab, and in this browser's storage only if you switch on **Remember client
secret**.

## Where it runs

- The studio and the runners run on **Vercel**.
- The database and sign-in run on **Supabase**.
- The studio sends no emails; sign-in runs on Supabase, and a forgotten password is reset by the studio's owner.
- Nothing is sold or shared, and there are no advertising scripts. The studio loads its own scripts and interface
  fonts. Google Fonts is reached on every runner page that works a case (Run in Pega: the page from Pega's React SDK
  loads Roboto and Material Icons from it), and in the studio and the runners for a web font a design uses (picked in
  Style → Type or set by a design kit).
- Visits to the studio and the docs site are counted with **Vercel Web Analytics**: anonymous page views (page, referrer,
  country, browser and device type), no cookies, nothing that identifies a person and no link to your account.

## Removing your data

![Account, Delete account: Disable my account](tutorial/account-disable.jpg)

- **Designs, flows, components:** delete them; they leave the trash after 30 days. A team owner can delete the whole team.
- **AI key:** AI settings → Remove.
- **Pega server:** connecting to another server replaces it; after 30 days without use it is removed automatically.
- **Your account:** Account → **Disable my account**. This is a soft delete:
  - your sign-in is blocked and you are signed out everywhere;
  - your Pega relay, runner windows and AI assist stop working for you at once;
  - **nothing is deleted**: designs, versions, teams and settings stay, and teammates keep working with team designs.

  The studio's administrator can switch the account on again (`select public.enable_account('you@example.com');` in
  the database's SQL editor).
- **Permanent erasure** (for example on a data-erasure request) is a separate, deliberate step by the administrator, in
  the database's SQL editor: `select public.erase_account('you@example.com', 'you@example.com');` (the address twice,
  as confirmation).
  - It only works for an account that is already disabled.
  - It removes the account, its personal space and items, memberships, invites, Pega server and runner tickets,
    its error reports, and its entries in the sign-up list and in Supabase's sign-in log.
  - The audit log keeps that something happened and when, with the account's random id. The address, the names of
    private designs and links, and the Pega server are removed from it.
  - Shared teams the person created are handed to another member (an owner, else the longest-standing member), so
    teammates keep the team, its designs and its versions. A team with nobody else in it is removed.
  - Items and versions in shared teams stay; their author fields are emptied.
  - It cannot be undone. It is not callable from the studio or its API.
  - Backups made earlier still hold the account until they are replaced (the newest 14 are kept). After restoring one,
    erase the account again.

## Security

How all of this is protected, and the results of the security tests: [Security](security.md).
