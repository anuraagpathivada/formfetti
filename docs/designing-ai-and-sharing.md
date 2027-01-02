# AI and sharing

Let AI draft a screen, ask the documentation a question, send a clickable prototype to a colleague, and see what the studio
did. AI in the studio needs your own Anthropic API key. [Your own AI tool](#use-your-own-ai-tool), [Figma](#start-from-figma) and everything
else work without one.

## AI assist

Describe a screen, or show a picture of one, and Claude builds it with the studio's parts.

**Add your key once:**

1. Open the **AI** tab on the right, then **AI settings**.
2. Paste a key from [console.anthropic.com](https://console.anthropic.com) and press **Verify & save**. Anthropic bills the
   use to that key's account.

**Then make a screen:**

1. In **Generate**, describe the screen. Or add a screenshot or a Figma frame exported as PNG.
2. Under **Result**, choose **Create a new design**, **Add a section** or **Change this design**.
3. Press **Generate**. It usually takes 20 to 90 seconds.
4. Read the note under the button. It says what the checks fixed and what is left for you.

You can keep editing meanwhile. If you change the design, your version stays, and you can open the answer as a new design.

- **It follows Pega's guidance.** If you ask for Approve and Reject buttons, it points to Pega's own, because Pega adds
  them itself.
- **It follows the screen's [kit](designing-look.md#starting-kits-and-your-own)** and its principles when it adds to a screen or
  changes one.
- **It can use your data.** When you are connected to Pega, it gets the names of the application's data pages and their fields,
  and can fill tables, lists and [record layouts](designing-data.md#show-a-record-from-a-data-page-record-layouts). Check the
  property names it proposes: some may not exist in Pega yet.

![AI assist following the Pega rules: a review decision panel that uses Pega's own Approve and Reject actions](tutorial/ai-pega-rules.jpg)

**What is sent, and where your key is:**

- Your description and the picture go to Anthropic. So does the open design when you add to it or change it, and the names
  of data pages, properties and fields when you are connected.
- **Online**: the key stays in this browser, **not encrypted**, until you remove it or sign out. Sign out on a shared
  computer. Each request goes through the studio's server. It is never in the studio's database. See
  [The online studio](hosted-studio.md#ai-assist).
- **On your own computer**: the studio keeps it in the macOS Keychain, encrypted for your Windows account, or in a file
  that only you can read (`~/.config/constellation-studio`). You can also set `ANTHROPIC_API_KEY` in `.env.local`.

## Start from Figma

Turn a frame in Figma into a design. No AI is used: the studio follows fixed rules. It works with the studio on your own computer.

1. In Figma, right-click the frame and choose **Copy/Paste as → Copy link to selection**.
2. Make a token once: in Figma, open **Settings → Security** and click **Generate new token**. Give it read access to file content
   (`file_content:read`) and nothing else.
3. In the studio, open **My work → New → From Figma**. Paste the link and the token, then click **Read the frame**.
4. Look at the picture and the notes beside your frame in Figma. Then click **Open as new design**.

![My work → New → From Figma: the link, the token, and the frame as a design](tutorial/from-figma.jpg)

- **What comes along:** headings, texts, fields with their labels, buttons, cards, rows and simple tables. Dropdowns, tick boxes, radio buttons
  and switches come along when their layer or component is called so, such as *Select* or *Checkbox*.
- **What does not:** colours, fonts, icons and pictures. The studio's theme gives the look. Set your brand colour under **Look**.
- **It goes by what it sees.** Without such a name, a box with words above it or to its left is a text field. The notes say what was guessed
  and what was left out. Still compare every field with your frame: a drawing does not say everything.
- **A frame with fields becomes a step form**, and its Submit, Next and Cancel buttons are left out, because Pega draws its own. A frame without
  fields becomes a page.
- **Property names are suggestions**, made from the labels.
- **Reads are limited by Figma.** Each import is one read. A View seat, and a file in a free plan, get only a few a month
  ([Figma's limits](https://developers.figma.com/docs/rest-api/rate-limits/)).
- **The token** goes to Figma and nowhere else. The studio never stores it, and forgets it when you close the tab.

Is your AI tool connected to Figma? Then it can look at the frame itself: give it the link, and ask for the screen as described below.

## Use your own AI tool

<!-- video: series/13-own-ai-tool.mp4 | Tutorial 13: Design with your own AI tool. Under a minute, narrated. -->

Claude Code, Copilot, Cursor or another AI tool can design a new screen too. The studio needs no API key for this.

1. [Connect your tool, once](own-ai-tool.md#connect-it-once).
2. Ask for the screen. Add a picture if you have one. For example:

   > Use Formfetti. Design a screen where a tenant reports a water leak.

3. The tool designs it, has it checked, and looks at pictures of it on a phone and on a computer.
4. In the studio, open **My work → New → From your AI tool**. Your 50 newest screens are there. Each one that is ready has a
   picture.
5. Read what still needs attention, then click **Open as new design**. Your other designs stay as they are.

![My work → New → From your AI tool: the request to paste, and a screen the tool wrote](tutorial/own-ai-screen.jpg)

From here it is a design like any other. Change it, add rules, run it and publish it.

- **The names are suggestions.** The tool makes up property names. When you are connected to Pega, the studio lists those your
  application does not have.
- **Numbers and rows are examples**, until you [connect them to Pega](designing-data.md).
- **Want a change?** Change the design in the studio, or let the tool [change it](#change-a-design-you-already-have).

### Change a design you already have

1. Open the design, then the **AI** tab on the right, then **Your tool**.
2. Choose **Share this design**. Your tool can now read a copy of it: texts, example rows, and the names of properties and data pages with
   their parameters. Rules, uploaded pictures and example records stay out.
   [What your AI tool can see](own-ai-tool.md#what-your-ai-tool-can-see)
3. Write what should change, copy the request and paste it in your AI tool.
4. Come back to the studio. It shows a picture of the changed design and lists what was added, changed, moved and taken out. A field that
   was taken out is named first.
5. Choose **Use this change**. Undo brings the old design back.
6. Choose **Stop sharing** when you are done.

![AI → Your tool: a picture of the changed design, what is different, and Use this change](tutorial/own-ai-change.jpg)

Your tool is told that a part has rules, its own colours or an uploaded picture. It cannot change them: a part that stays keeps them. If
you change the design in the studio in the meantime, share it again first.

For the screens of a whole case type, see [Redesign with your own AI tool](case-flows.md#use-your-own-ai-tool). For a part the studio does not
have, see [Build it with your own AI tool](your-components.md#build-it-with-your-own-ai-tool).

## Ask the docs

Open **Help** (*?*) → **Studio guide** and type in the box at the top.

- **Search** shows matching sections as you type. It needs no AI.
- **Ask** answers your question from those sections, with links to them. It uses your AI key, and a few thousand tokens per
  question. It also sends which part you selected and the latest problem in the activity log. If the documentation has no
  answer, it says so.

## Share a clickable prototype

<!-- video: series/12-share.mp4 | Tutorial 12: Share and work together. Under a minute, narrated. -->

![Publish → As a link: a private link created, and the list of links with views, comments and Revoke](tutorial/share-dialog.jpg)

Let someone click through your screens without Pega and without an account.

1. Choose **Publish → As a link**.
2. If the design belongs to a case type, choose the whole **Case flow** or **This screen**. Steps without a design are left
   out.
3. Then either:
   - **Download prototype** saves one HTML file. It opens in any browser, also offline.
   - **Create link** (online studio, signed in) makes a private link for 7, 30 or 90 days. Tick **Viewers can comment** if
     you want comments.
4. **Copy the link now.** It is shown only once.

- **Anyone who has the link can open it.** **Revoke** in the same window stops it at once.
- The same window lists your links with their views and comments. A prototype takes at most 300 comments.
- The screens are static. People can type in fields and change the width, but rules, data and buttons do not run. Nothing
  reaches Pega.

## Activity log

Click **Activity** at the bottom to see what the studio did and what Pega and the AI answered, newest first. The number counts
new warnings and errors.

| Filter | What it lists |
|---|---|
| **Pega API** | Every call to Pega, with Pega's own message when it refused |
| **Running app** | The case you opened with Run in Pega: steps, data pages, times and errors |
| **Set up** | Every call to Pega's authoring tool |
| **Publish** | Each published component, and why Pega refused one |
| **AI** | Each request, its model and its tokens |
| **Studio** | Messages and unexpected errors |

- **Problems** shows only warnings and errors. Open an entry for its details.
- **Copy** copies what you see, for a bug report. **Download** saves everything as JSON lines.
- The log stays on this device for 7 days, at most 5,000 entries. You cannot clear it.
- It never keeps tokens, keys, secrets or server addresses. Pega's own messages are kept, and can contain a value: read them
  before you share the log.
- Pega's server logs are not here. Look at those in Pega (Admin Studio or Dev Studio, Tracer).

## Presentation mode (demos and screen shares)

Hide your server and people's names before you share your screen.

1. Press ⌘K (Ctrl+K) and choose **Presentation mode (hide server and names)**. The top bar shows **Presenting**.
2. Click **Presenting** to turn it off. It stays on in this browser until you do.

It hides the server address, the application path and the client IDs. In the API panel it also hides names, operator IDs and
email addresses. Run in Pega leaves out the server address too.

**It does not hide what Pega shows itself**: the address bar, the sign-in page and the portal.
