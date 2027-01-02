<!-- Read by the connection for the person's own AI tool (server/own-tool-guide.ts), which adds the steps and leaves out what
     names a file. People read docs/own-ai-tool.md. -->

# What a plan may say

## plan.json

```json
{
  "stamp": "copied from brief.json",
  "about": "What the plan does across the case type (or the application), in one or two sentences.",
  "screens": [
    {
      "id": "report-the-incident",
      "why": "The policy and the incident come first. Injuries have a place of their own.",
      "sections": [
        { "name": "The incident", "columns": 2, "parts": ["p1", "p2"] },
        { "name": "What happened", "columns": 1, "parts": ["p3"] }
      ]
    }
  ]
}
```

| Key | What it is |
|---|---|
| `stamp` | Copy it from `brief.json`. It shows which brief the plan is for |
| `about` | Optional. Shown to the person above the screens |
| `kit` | Optional, and best left out: the person has chosen one. Only when they ask for another look, the id of one of the `kits` in the brief. They still decide |
| `screens` | One entry per screen you lay out, at least one. A screen you leave out stays as it is: name it in `about` and say why |
| `why` | Optional. One or two sentences for the person, at most 300 characters |
| `sections` | From top to bottom. Each has `parts` in reading order, `columns` (1 or 2), and optionally a `name`. In two columns the parts fill the rows from left to right, in your order; a `wide` part takes a row and starts a new one after it |

## What the brief says about a part

| Key | What it means |
|---|---|
| `id` | What you write in `parts`. It counts only on its own screen. The parts are listed in today's order; the studio's own layout keeps that order |
| `kind` | `input`, `textarea`, `select`, `date` and so on. `region` is a list, or another block that Pega draws, such as a table or attachments; you see only its name. `reference` is a picker for a record of another case or data type |
| `label`, `property` | What people read, and the Pega property behind it. A part without them is not a field |
| `required` | People must fill it in |
| `readOnly` | People read it and cannot change it |
| `wide` | It takes a whole row, even in two columns: long text, radio choices, lists. Only parts without it stand side by side. To give any other part a whole row, put it in a section of one column |
| `dependsOn` | The part shows, or becomes required or read-only, depending on these properties |
| `group` | `g0` is the step's own fields. Every other group is an embedded page or a list; its `property` names say which. Pega draws an embedded page's form whole, where its first field is in your plan, and leaves out the group's later sections with their names. Several sections for one group only show in the exported app: put them next to each other, and give the first a name that fits the whole group |

A screen's `kind` is the kind of step: `assignment` is work for someone, `approval` asks for a decision, `create` starts the case.

## Rules

The check refuses a plan that breaks one of these:

- Use every part of a screen exactly once. You cannot add, drop, rename or repeat a part, and you cannot add text or buttons.
- A section holds parts of one `group` only. A `region` has a section of its own: `"columns": 1`,
  and no `name` unless you have a better one than the list's own label, which is shown anyway.
- At most two columns.
- A section name is plain text of at most 60 characters, with at least one letter or digit, without `{ } @ < >` and without invisible
  characters.

## What makes a good plan

- Put first what people must know or enter to go on. Put notes and optional details last.
- Keep together what people think of together: a name with its phone number, an amount with its currency.
- Put a part right after the one it depends on. If that one is in another `group`, the group rule wins: put its section later.
- Separate what people only read from what they type. Where they decide, they read first. On a form that starts a case, what they only
  read is often still empty: put it last.
- Two columns suit short fields that belong side by side. Use one column for long text, for choices with long labels, and for a screen
  of three fields or fewer.
- Keep a section under ten fields, which is Pega's own advice. Do not make a section for every single field either, except where the
  group rule leaves no choice. A very long form simply has more sections; you cannot split it into screens.
- A `note` may stay when the other way is worse. Say so in `why` if the person would wonder.
- Name a section after what its fields are about, in the words of their labels. Use the same name for the same thing on every screen.
  Do not repeat the step's name: Pega shows it above the form. The studio leaves out a name that repeats the step's name, the name
  of the section above it, or the list in it.
- Your names are a suggestion. The studio uses its own until the person ticks yours, so `about` and `why` must make sense without
  them.
- If a screen is already as good as it gets, leave it out and say so in `about`. A screen with two parts often is. A plan for one
  screen is a fine plan.

## What you cannot do here

- Change fields, wording or rules. Those are in Pega.
- Send anything to Pega. The person looks at every screen first, and the studio does the rest.
