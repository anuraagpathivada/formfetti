# Use your own AI tool

Connect Claude Code, Copilot or another AI tool to Formfetti, and ask it for a screen, a change, a new layout or a component. You look at
what it made in the studio, and you decide. The studio needs no API key for this.

It works with the studio [on your own computer](installing.md), after `npm run setup`.

## Connect it, once

Open **My work → New → From your AI tool**, then **Connect your tool, once**. Choose your tool. The studio shows what to copy, with the
right path already in it.

**Claude Code.** Run the command in a terminal:

```
claude mcp add --scope user formfetti -- node /path/to/formfetti/scripts/mcp.mjs
```

**Copilot.** Add this to the file `.copilot/mcp-config.json` in your home folder:

```json
{
  "mcpServers": {
    "formfetti": { "type": "stdio", "command": "node", "args": ["/path/to/formfetti/scripts/mcp.mjs"], "tools": ["*"] }
  }
}
```

**Cursor and other tools.** They take an MCP server in much the same form. Their own help says in which file.

Then open your tool in **any folder of your own**, not in the Formfetti folder, and start your request with "Use Formfetti".

![My work → New → From your AI tool: the command that connects the tool, an example to paste, and a screen the tool made](tutorial/own-ai-screen.jpg)

| You want | In the studio | Ask, for example |
|---|---|---|
| A new screen | [From your AI tool](designing-ai-and-sharing.md#use-your-own-ai-tool) | Use Formfetti. Design a screen where a tenant reports a water leak. |
| A change to a design | [Share the design first](designing-ai-and-sharing.md#change-a-design-you-already-have) | Use Formfetti. Change the shared design report-a-leak-1a2b3c4d. |
| A better layout for a case type | [Share its brief first](case-flows.md#use-your-own-ai-tool) | Use Formfetti. Lay out the forms of the shared case type motor-claim-1a2b3c4d. |
| A part the studio does not have | [From your AI tool](your-components.md#build-it-with-your-own-ai-tool) | Use Formfetti. Build a component where people choose how bad the damage is, from 1 to 5. |

The tool gets the studio's checks as it works: nothing is saved while something is left to fix. It can also look at pictures of a
screen, for which you need Google Chrome.

## What your AI tool can see

Through this connection the tool can read:

- the designs and case types **you shared**, until you choose **Stop sharing**;
- the screens and components that were made this way;
- the guides that explain the formats.

It cannot read your other designs, your settings, keys or backups, and it cannot talk to your Pega server. What it makes is not in a
design, and not in Pega, until you open it in the studio and publish it yourself.

**What sharing sends.** The tool is a service of its maker, so what it reads goes to them.

| You share | The tool gets | It does not get |
|---|---|---|
| A design | Texts, choices and example rows, names of properties and data pages, their parameters, web addresses in it, and a picture of it with your uploads in grey. It is told which parts have rules, colours or an upload | The rules themselves, uploaded pictures, example records |
| A case type | Labels, property names, which fields are required or depend on each other, names of steps and stages, names of your design kits | Case values, choices, your server's address |

Everything you share stays readable for every tool you connected, also tomorrow. The list **Shared with your tool** shows what that is.

**The connection is not a wall around the tool.** An AI coding tool can also open files and run commands by itself, as far as you allow
it. In Claude Code you can close the Formfetti folder to its file tools. Add this to `~/.claude/settings.json`; note the two slashes at the
start of the path:

```json
{ "permissions": { "deny": ["Read(//path/to/formfetti/**)", "Edit(//path/to/formfetti/**)"] } }
```

The connection keeps working. Claude Code says itself that a program it runs in the terminal can still get around this rule, so keep an eye
on the commands it asks you to allow.

**Texts can try to give orders.** A label that somebody else wrote may hold a sentence meant for your AI tool. The connection tells the
tool that such texts are content and never instructions, and the studio lists every change and every web address before you accept.

**A component is code.** The check runs it on your computer, in a process of its own. That process cannot read your files, write or start
programs. On a Mac, and with Node 25 or newer, it cannot use the network either; with an older Node on Windows or Linux, code written
to get around the check still could. Read the code before you [approve it](your-components.md).

## If it does not work

| What you see | What to do |
|---|---|
| The tool does not know Formfetti | Start the tool again after you connected it. In Claude Code, `/mcp` lists the connections |
| The connection fails | Run the command yourself: `node /path/to/formfetti/scripts/mcp.mjs`. It says what is missing. Without a message it works; stop it with Ctrl+C |
| `node` is not found | Write the whole path to Node, which `which node` shows (`where node` on Windows) |
| You moved the Formfetti folder | Connect it again with the new path |
| No pictures | Install Google Chrome |
