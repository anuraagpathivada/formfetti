# Troubleshooting

Find the message or problem you see, grouped by where it happens. Search this page (Ctrl+F or ⌘F) for a few words of it.

- Problems while you install or start the studio: [If something does not work](installing.md#if-something-does-not-work).
- Pega does something you did not expect: [Known Pega behaviours](pega-behaviours.md).
- Not here? Choose **Help** (*?*) → **Report a problem** in the studio. **Activity** at the bottom shows Pega's own answers.

## Any message with a Pega status

These can appear anywhere the studio calls Pega.

| Message | What to do |
|---|---|
| "The case is locked: it is open in another session…" (423) | The case, or its parent, is open somewhere else, often in a closed runner window. Wait until Pega's lock ends (often 30 minutes), or use a new case |
| "The If-Match eTag is stale…" or "The case changed since it was loaded…" (412, 409, sometimes 403 or 400) | Someone or something changed the case. Load it again and retry |
| "The access token is missing or expired; reconnect to Pega." (401) | Click **Connect** and sign in again |
| "The operator or OAuth client is not allowed to do this…" (403) | Rights are missing, or the data page is not enabled for the API. See [Data pages](pega-setup.md#data-pages) |
| "Pega is not answering: the server may be stopped, asleep or restarting…" (502, 503) | Start or wake the server, wait a few minutes and try again |
| "Too large: the online studio passes at most about 4 MB per request…" (413) | Attach large files in Pega itself, or use the studio [on your own computer](installing.md) |
| "lockInfo is null" (500) when you save a data record | The operator may not edit that data. Use one with edit rights on the data object |

## Connect

| Message or problem | What to do |
|---|---|
| "This browser is not linked to the local studio yet…" | Your own computer only. Run `npm run studio-link` in the `formfetti` folder and open the link it prints |
| "Cannot reach … Check the server URL…" | Check the address, your VPN and your proxy. The online studio reaches only [servers on the internet](hosted-studio.md#connecting-to-pega-from-the-online-studio) |
| "… does not answer like a Pega server…" | Check **Pega server URL**, and the **Application path** under **More options** (usually `/prweb`) |
| "Pega does not accept this client ID and secret…" | Check both. A new secret made in Pega replaces the old one |
| "Pega found no application at the alias …" | **Application alias** is the part after `/prweb/app/` in the application's address |
| "… is not a Constellation application…" | In Pega, give the operator and the OAuth client an access group of a Constellation application. Then connect again |
| "Your account has no Pega server yet…" | Online only. Click **Connect** and connect: this registers the server for your account |
| "Your account allows https://…" | Online only. You use another server than the registered one. Connect to the new one: it replaces the old one |

## Record from Pega

| Message or problem | What to do |
|---|---|
| "… is waiting on … in work queue …, which the studio operator cannot perform…" | Record as someone who may work that queue, or move the case to another stage in the same panel |
| "…waiting on something without a screen…" | Pega runs a wait, a background step or a child case. Wait, or move the case to another stage |
| Pega's "Problem Flow Assignment" | The flow itself failed in Pega. Fix it there |
| A step without fields, `ActionStubDraftMode` | The flow is in draft mode: a connector has no flow action. See [Flow pitfalls](pega-setup.md#flow-pitfalls) |
| "The runner window was closed…" | Open the runner again, sign in and start a new recording. Pega keeps the old case locked for a while |

More: [Why a recording stops](case-flows.md#why-a-recording-stops).

## Run in Pega

| Message or problem | What to do |
|---|---|
| Run in Pega opens the Connect window | The server or the **SDK client ID** is missing. Fill in **Run in Pega** in that window |
| "Allow pop-ups to open the Pega runner." | Allow pop-ups for the studio's address, then click again |
| A `redirect_uri` error, or "Pega rejected the sign-in" | Add the runner's address to its OAuth client, exactly as in [OAuth clients](pega-setup.md#oauth-clients) |
| "Connect to Pega first" or "Add the SDK client ID" in the runner | Go back to the studio, complete **Connect** and click **Run in Pega** again |
| "This runner link has expired…", "This runner session has expired…" or "Open the runner from the studio…" | Click **Run in Pega** in the studio again. Online, a link works for 12 hours |
| A number is refused although it looks right | The fields read numbers in your own language's way: `1.234,50` in German, `1,234.50` in English. Something they cannot read for certain, such as `1.234,56,7`, goes to Pega as you typed it, and Pega refuses it. Nothing is changed in silence |
| A dropdown shows "… (not available)" | The case holds a value that is not in the list now, for example after you changed the field the list depends on. The value stays in the case until you choose another |
| "This record opens on its own page in the Work Portal…" | Expected: the runner cannot show Pega's record pages. Try that click in the Work Portal |

## Preview

| Message or problem | What to do |
|---|---|
| "Connect to Pega first" in the Constellation preview | Pega licenses its components for use with Pega only. Connect to your server once |
| The Constellation preview stays empty | Check your connection and click **Retry**. On your own computer, check that `npm start` still runs |

## Publish

| Message or problem | What to do |
|---|---|
| "The ruleset version is locked…" | Unlock it in Pega, or choose an unlocked version in your application's stack |
| "Ruleset … does not exist in Pega…" | The studio never creates rulesets. Choose a ruleset version your application has |
| "Could not confirm that ruleset … exists…" | The operator you connect with must be allowed to search rules |
| "Component Not Found" in Pega, or "… is in Pega, but your application cannot use it…" | The ruleset is not in your application's stack. Add it to the application rule, or publish to a ruleset that is in the stack |
| The old version still shows in Pega | Browsers keep components for 7 days. [Save the application rule once](publishing.md#after-republishing-save-the-application-rule-once) |
| A published component is a blank space in Pega | Most often also an old copy: save the application rule as above. Still blank? Publish it again |
| "The component builder could not be prepared…" | Online only. Try again in a minute |
| "The component builder resolves React …" or "… resolves Cosmos …" | On your own computer, run `npm run setup` again. Online, report it<!-- repo-only -->. Maintainers: [Package versions](version-policy.md)<!-- /repo-only --> |
| "This publish is not what the studio generates from the saved design…" | Wait until the top bar says the design is saved, reload the studio and publish again |

## Set up in Pega

| Message or problem | What to do |
|---|---|
| "Pega's authoring tool needs the client ID of an OAuth client…" | Set `PEGA_AUTHORING_CLIENT_ID` and start again: on [your own computer](installing.md#step-8-optional-set-up-in-pega) or in [the setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) |
| "Pega's authoring tool needs Java 17 or newer…" | Install Java 17 or newer, then start the studio again |
| "Pega's authoring tool cannot open … for your operator…" | Add the application's access group to your operator in Pega, or correct the **Application alias** in Connect |
| "Pega's authoring tool is still waiting for the sign-in…" | Click **Sign in to Pega**, sign in, then try again |
| "The setup helper no longer accepts this studio…" | The helper was restarted. Enter its new pairing code |
| "The helper stopped pairing…" | Stop the helper with Ctrl+C, start it again and click **check again** |
| The helper refuses the studio after the studio's address changed | Download the helper again from the studio you use now |
| A region of the step stays empty, or the runner says "Not set up" | The field is in neither the case type's **Edit** view nor the step's view. Add it to one of them and run Set up again, or [place it yourself in App Studio](publishing.md#how-to-use-them-in-pega) |

## On the case, in Pega

| Message or problem | What to do |
|---|---|
| "The case is open by someone else (locked)…" | An [editable widget](publishing-reference.md#editable-widget) could not save. Wait and try again |
| "The case changed since you opened it…" | Reload the case page, then edit again |
| A masked value, such as `*0871`, replaced the real one after Submit | The form was published before 31 December 2026 and sent the mask back. Publish it again and set it up on the step. Correct the values that were already replaced |
| A widget in the case page's **Utilities** is only an icon | That is how Pega shows utilities. Click the icon. To show it in the page itself, [use a case-page tab](publishing-reference.md#where-each-kind-goes) |
| No confirmation after an action in a modal | Expected: Pega's confirmation view follows a step of the case's flow only. Make the action a step if you need one |
| Why is a field hidden, required or read-only? | Use Pega's own tools: the UI Inspector and X-Ray in the portal, or the Tracer with View rules on. X-Ray needs the When rule `pxEnableC1Dev` to be true for you |

## Online studio

| Message or problem | What to do |
|---|---|
| "GitHub has not verified your email address yet…" | Verify it in GitHub (**Settings → Emails**), then try again |
| "Formfetti is not taking new accounts at the moment…" | [Run the studio on your own computer](installing.md) |
| "The online studio keeps 1 case type per person…" or "… 30 designs per person…" | Delete some first. See [How much you can keep](hosted-studio.md#how-much-you-can-keep) |
| "Your designs and their versions fill the space your account has…" | Delete designs you no longer need, or [run the studio yourself](installing.md) |
| "Accept the current terms of use first: reload the studio." | Reload the page and accept the terms |
| "Too many …" | You reached a [limit on requests](hosted-studio.md#limits-of-the-online-studio). Wait a few minutes |
| AI: "Generating took longer than the online studio allows…" | Choose a lower quality level or a faster model, or ask for a smaller screen |
| AI: "That image is too large for the online studio…" | Crop the picture, or use a smaller one |

In a studio that you or your company hosts, you may also see:

| Message or problem | What to do |
|---|---|
| "Wrong email or password…" | Ask the studio's owner for a temporary password |
| "New accounts are created with GitHub…" | Click **Continue with GitHub**, or ask the owner to [list your email address](hosting.md#other-ways-to-sign-in-microsoft-google-sso) |
| "This email address already has an account…" | **Sign in** instead of creating one |
| "Single sign-on is not set up for …" | Sign in another way, or ask the studio's administrator to connect your company |

## Exported app

| Message or problem | What to do |
|---|---|
| "Failed to resolve import @/components/ui/…" | Run `npm run ui:add` in the app's folder |
| Pega refuses the sign-in | The redirect URI must be the app's exact address and port, such as `http://localhost:5174/`. See [OAuth clients](pega-setup.md#oauth-clients) |
| "Your Pega session ended. Sign in again." | Sign in again. Pega ended the session or the token ran out |
| "… is a case ID, not its full key…" | The data page behind that list must also return `pzInsKey` or `pxRefObjectKey` |
| A link to a case shows "not found" after you put the app on a server | The server must answer the app's own addresses with `index.html`. See [Exports](exports.md) |

## Designs are gone

- **On your own computer**, designs are in one browser at one address. Open the same browser at `http://127.0.0.1:5173`. If you
  cleared the site data, restore from **Backups** at the bottom of **My work → Designs**.
- **Online**, check the space at the top of **My work**, then the **Trash** at the bottom of **My work → Designs**. It keeps
  deleted work for 30 days.

Never clear your browser data to see a republished component:
[save the application rule once](publishing.md#after-republishing-save-the-application-rule-once) instead.

<!-- repo-only -->
## For people changing the studio's code

- **Studio reloaded and lost a recording:** a code change under `src/` reloads the page, and an open recording or connection
  is lost. Reconnect. Notes, tests, backups and the runner folder do not cause a reload.
- **Windows:** use `npm.cmd` if PowerShell blocks `npm.ps1`. The launcher adds `--use-system-ca` for corporate TLS inspection.
<!-- /repo-only -->
