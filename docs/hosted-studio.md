# The online studio

> **Closed for now** (30 December 2026). The author's online studio is offline while it is checked thoroughly. The studio
> [on your own computer](getting-started.md) does not need it. This page also applies to a studio you
> [host for a team](hosting.md).

For people who use a studio with accounts, online. Your work is saved to your account, and you can share it with a team. This page covers accounts, teams, limits and what the
online studio does with your Pega server.

New here? [Install the studio on your own computer](getting-started.md).

## Signing in

Click **Continue with GitHub**. Anyone with a GitHub account can use the studio: the first time, this creates your account.
GitHub must have verified your email address.

To sign out, click the round button with your initials at the top right, then **Sign out**.

- **Sign out on a shared computer.** This also removes your AI key from that browser.
- **After 30 days without use** you are signed out everywhere, and your Pega server is no longer registered. Your designs stay.

Would you rather not use GitHub? [Run the studio on your own computer](installing.md), without an account.

## How much you can keep

The online studio is for trying things out. Each person can keep:

- **One case type.**
- **30 designs.** A recorded screen and its redesign are two designs, so that is about 15 forms.

This counts what you made in all your spaces together. The trash does not count. **My work** shows how many you have.

To record another case type, first remove the one you have: **Case type → Manage case types**, then the bin next to it.
It says **Delete**, or **Start over** when the case type has redesigned screens. Its designs stay in **My work** until you
delete them.

A studio on [your own computer](installing.md) has no such limit.

## Keep your own copy

The online studio has no backup you can ask for, so download your work now and then.

1. Go to **My work → Your own copy** and click **Download my work**. You get one file with every design, case type, component
   and kit of the open space.
2. To bring it back, click **Restore from a file**, choose the file and click **Add them**. Everything is added as copies.
   Nothing is replaced.

The file does not hold earlier versions, comments, share links or publish records.

## Your spaces

A space holds designs, case types and saved components. Choose the space at the top of **My work**.

- **Personal space:** only you see it.
- **A team:** everyone in the team sees it.
- **This device only:** stays in this browser and is not saved to your account. Did you make designs here before you signed
  in? Click **Copy into my space** to add them.

In every online space:

- **One person edits a design at a time.** The others see it read-only meanwhile.
- **Every saved version is kept.** Restore one from the **History** tab.
- **Deleted work stays in the trash** for 30 days.

## Teams: working with others

![Account, Your spaces: a team with its members, roles, the Publisher column, the invite form and Waiting to join](tutorial/account-teams.jpg)

**Make a team and invite someone:**

1. Click your initials at the top right, then **Account and teams**.
2. Under **Your spaces**, type a name and click **Create team**. You are its owner.
3. Select the team, type the person's email address, choose a role and click **Invite**.
4. Under **Waiting to join**, click **Copy invitation** and send the text by email or chat. The studio sends nothing itself.

The text holds an invite code that works for 7 days and is shown only once. Lost it? Click **New code**. The old code then
stops working.

**Join a team:**

1. Sign in with the GitHub account that has the invited email address, verified.
2. Open **Account and teams**, type the code next to the invitation and click **Join**.

| Role | Can do |
|---|---|
| **Owner** | Everything: invite and remove people, change roles, rename or delete the team |
| **Developer** | Create, change and delete the team's designs, case types and components |
| **Viewer** | Open and preview only |

An owner can also tick **Publisher** for a developer. A Publisher may publish designs that contain
[your own components](your-components.md#approval-and-who-may-do-what) to Pega.

## Connecting to Pega from the online studio

The online studio reaches Pega through its own server. Your Pega server must allow that:

- **The internet can reach it.** A server that only works inside a company network or VPN cannot be used online. Use the studio
  [on a computer inside that network](installing.md).
- **Its address starts with `https://`** and has a public host name. IP addresses, ports and internal names are refused.
- **Its certificate is public.** A certificate from your company's own authority is refused.

When you click **Connect**, that server is registered for your account. Only you can reach it through your account, and the
studio forwards your calls to no other server. If you connect to a different server later, it replaces the first one.

What to prepare in Pega: [Pega-side setup](pega-setup.md).

## Constellation preview

**Preview → Constellation** draws your design with Pega's own components, in your browser. Pega licenses these for use with Pega
software only, so connect to your Pega server once first. This also counts for **Test this screen**.

## Run in Pega and recording as the signed-in user

Both open the **runner** in a new window, where you sign in to Pega as yourself and work a real case.

**Once per Pega server**, add the runner's address as a redirect URI of the runner's OAuth client
([how to make it](installing.md#step-6-create-the-runners-client-in-pega)):

- Pega 26.1: `https://formfetti-runner-26.vercel.app/studio`
- Pega 25.1: `https://formfetti-runner-25.vercel.app/studio`

The studio opens the runner of your Pega version. Its link works for 12 hours, only for you and only for your registered Pega
server. After that, click **Run in Pega** again.

## Publish to Pega

You [publish](publishing.md) as in any studio. Online, the studio's server builds the component with Pega's own component
builder and sends it to your registered Pega server only, with your Pega sign-in.

The first publish after a quiet period takes 15 to 30 seconds longer.

## Set up in Pega and Explain: the setup helper

**Set up in Pega** and **Explain the Pega application** use Pega's authoring tool, which cannot run in a browser. Online, you
start a small program on your own computer for it: [The setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega).

## AI assist

![AI settings: the saved key shown as a hint, with Remove, and the model and quality](tutorial/ai-settings.jpg)

AI needs your own Anthropic API key. [How to add it and use it](designing-ai-and-sharing.md#ai-assist).

- **The key stays in this browser, not encrypted.** Another browser asks for it again. **Remove** in **AI settings** deletes it,
  and so does signing out.
- **Each request sends it** through the studio's server to Anthropic. The server does not keep or log it.
- **Make a key only for the studio**, with a spending limit. Anthropic bills the use to its account.

## Audit log

![Account, Audit log: the entries of the space and the CSV / JSON export](tutorial/audit-log.jpg)

**Account and teams → Audit log** shows who did what: edits, publishes to Pega, team and role changes, invitations, approvals
and sign-ins. Nobody can change or remove an entry.

- The owner of a space sees everything in it. Everyone sees their own account.
- **CSV** and **JSON** export all entries you can see.
- It never holds the content of designs, passwords, keys or Pega credentials.

## Report a problem or suggest an idea

![Report a problem with "Show what else is sent" open](tutorial/report-problem.jpg)

Choose **Help** (*?*) → **Report a problem**. Say what happened and what you expected. You can attach the open design.

- **Also sent:** the studio version, your browser, where you were in the studio and its last error messages, without server
  addresses and tokens. **Show what else is sent** lists it all.
- **Never sent:** your Pega server address, passwords, keys and Pega data.
- **Who reads it:** only the people who build the studio. The same form shows the status of your reports.
- You can send 20 reports a day.
- **On your own computer, without an account:** click **Open on GitHub**. The project's public form opens, filled in. Check it
  there before you submit: everyone can read it.

<!-- repo-only -->
For the administrator: `scripts/feedback-daily.mjs` (LaunchAgent, 09:00) shows a macOS notification
when new reports wait. `npm run feedback` lists new reports (Supabase CLI login), `npm run feedback -- show <id>`
shows one (and saves an attached design to `.feedback/`, git-ignored), `npm run feedback -- set <id> fixed "note" --yes`
sets the status the reporter sees. The same functions work in the SQL editor: `select * from
public.feedback_inbox('new')`, `select public.feedback_triage('<id>', 'fixed', 'note')`. Nothing administrative is
reachable through the API.
<!-- /repo-only -->

## Disabling your account

**Account and teams → Disable my account…** signs you out everywhere, and you cannot sign in again. **Nothing is deleted**: your
designs, versions and settings stay, and your teams keep their designs. The administrator can switch the account on again.

Do you want everything deleted? See the [Privacy notice](privacy-notice.md).<!-- repo-only --> For the administrator:
[Privacy](privacy.md#removing-your-data).<!-- /repo-only -->

## Limits of the online studio

| What | Limit |
|---|---|
| Case types and designs | 1 case type and 30 designs per person |
| Publishing | 20 publishes an hour, 4 MB per component |
| AI | 40 requests in 10 minutes, 60 an hour. One request takes at most about 5 minutes |
| A picture for AI | About 2.8 MB. Larger ones are scaled down first |
| One call to Pega | About 4.5 MB and 25 seconds. Large attachments and very large data views can fail |
| A shared prototype | 60 screens, about 4 MB, 300 comments. The link works 7, 30 or 90 days |

When you reach a limit on requests, the studio says "Too many …". Wait a few minutes.

<!-- repo-only -->
## Privacy and security

- Your designs are stored in the studio's database (Supabase). Every read and write is checked against your spaces and
  roles by the database itself.
- Pega passwords and access tokens are never stored. A client secret is kept for the browser tab, and stored in this
  browser only when you switch on **Remember client secret on this device**.
- AI keys are not stored: they stay in each person's browser (see [AI assist](#ai-assist)); runner tickets only as fingerprints.
- The online studio, both runners, AI assist and publishing were security-tested against a local copy and the live
  sites. See [Security](security.md).
<!-- /repo-only -->
