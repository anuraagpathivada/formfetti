<!-- Read by the connection for the person's own AI tool (server/own-tool-guide.ts), which adds the steps and leaves out what
     names a file. People read docs/own-ai-tool.md. -->

# What a screen may say

## The file

```json
{
  "name": "Report a leak",
  "about": "A tenant reports a water leak. What is urgent comes first.",
  "for": "step",
  "theme": "neutral",
  "parts": [
    {
      "kind": "card",
      "name": "The leak",
      "children": [
        { "kind": "heading", "variant": "section", "text": "The leak" },
        {
          "kind": "row",
          "columns": 2,
          "children": [
            { "kind": "select", "text": "Room", "detail": "Kitchen\nBathroom", "property": "LeakRoom", "required": true },
            { "kind": "date", "text": "First noticed", "property": "LeakNoticedOn" }
          ]
        }
      ]
    }
  ]
}
```

| Key | What it is |
|---|---|
| `name` | What the screen is called in the studio, at most 120 characters |
| `about` | Optional. One or two sentences for the person, at most 500 characters |
| `for` | What the screen is used for. `step`: a form in a case. `page`: a page of the exported app, to read and to click. `widget`: content on a Pega page. Fields belong on a `step`; on a `page` or a `widget` nothing would save them. Leave it out when nobody knows yet; the check then looks at less |
| `theme` | Optional, one of the themes in PARTS.md. `neutral` when left out. The person can change the look afterwards |
| `parts` | The parts from top to bottom |

## A part

Only `kind` is always needed. A part that shows words also needs its `text`, and its `detail` when PARTS.md gives it an example.

| Key | What it is |
|---|---|
| `kind` | The part, from PARTS.md |
| `children` | The parts inside it. Only parts marked "holds parts" can have them |
| `text` | What people read: a field's label, a heading's words |
| `detail` | The rest: a dropdown's choices, a table's rows. One item per line (`\n`). Follow the example of that part in PARTS.md exactly. Leave it out on a text field: it would show as grey text inside the field. `""` for none |
| `name` | Optional. What the part is called in the studio's list of layers. Useful on cards and rows |
| `property` | Form fields: the Pega property the answer is saved in, such as `LeakRoom`. Capitals at the start of each word, no spaces. A property inside another is written with a dot: `IncidentDetails.IncidentDate` |
| `required` | `true` when people must answer |
| `options` | Settings of that part, as an object: `{ "type": "email" }`. Only those PARTS.md lists |
| `columns` | On a `row`: 1 to 4 parts side by side. They wrap on a phone |
| `variant` | On a `heading`: `page` (the title of a `page`, at the top), `section` (when left out) or `subsection`. On a button: `default`, `secondary`, `outline`, `ghost`, `destructive`, `link`. On a badge: `default`, `secondary`, `success`, `warning`, `destructive`, `outline` |
| `tone` | `neutral`, `purple`, `green`, `amber` or `red`, on parts where PARTS.md says so. Use it only where the colour means something |
| `value` | A whole number, needed on the parts where PARTS.md says "Its `value`": a percentage for progress, the step you are on (from 1) for a stepper |
| `gap`, `padding` | Pixels, 0 to 96. Best left out |

Every other key is refused, and so is a key on a part that does not use it, or a key written twice. A spelling mistake never goes unseen.

## Rows from Pega

A list, a table, a chart and a few other parts can show rows of a Pega data page. Use this only when the person told you the name of
the data page and of its fields, or when you read them from their application. Never make one up: write example rows in `detail`
instead, and the person connects the part in the studio.

```json
{
  "kind": "datatable",
  "text": "Open repairs",
  "detail": "Repair, Status\nR-102, Open\nR-103, Done",
  "source": { "dataPage": "D_RepairList", "fields": ["pyID", "pyStatusWork"], "labels": ["Repair", "Status"], "limit": 25 }
}
```

`detail` stays useful: it shows while the person designs. `parameters` in `source` is an object, such as
`{ "TenantID": "@P .TenantID" }`, where `@P` reads a property of the case.

A `row`, `column` or `card` can show one record, or repeat once for every row:
`"record": { "dataPage": "D_RepairList", "mode": "repeat", "limit": 10, "sample": { "pyLabel": "Kitchen tap" } }`. Texts inside then
read the record: `{.pyLabel}`. For one record use `"mode": "single"` and say which in `parameters`.

## What makes a good screen

- Put first what people must know or answer to go on. Leave out what nobody asked for.
- On a step form, no title at the top: Pega shows the step's name there. Start with a short text or the first card.
- On a step form, no Submit, Next, Cancel, Accept, Approve or Reject buttons: Pega draws its own. When a picture has one, leave it out and
  tell the person.
- `stat` shows a change, and going up is always green. Use `metric` in a card for a number without a change, or where more is worse. The
  studio writes "Sample value" under a metric until it is connected; that line is not published.
- A table draws a "…" menu on each row, and a bar or line chart repeats its numbers below. Set `"actions": false` and `"legend": false` when
  nobody needs them.
- Lists, tables, charts and details show their own `text` as a title. Do not put a heading with the same words above it.
- When someone reads the answers later, such as a manager, make that a second screen. Show the answers in a `details` part there, and say
  that its values are examples: the person connects them in the studio.
- Prefer parts marked **Pega** on a step form. They are Pega's own fields, and Pega checks and saves them.
- Keep together what people think of together, in a card with a `section` heading. Under ten fields in a card.
- Two columns suit short fields that belong side by side. Long text, choices with long labels and a form of three fields or fewer
  read better in one.
- Numbers, names and rows you write are examples. Tell the person, so nobody takes them for real.
- Labels are short, in plain words, with a capital only at the start. Write example content that fits the person's work, never filler.
- Ask for each thing once. Do not ask for what Pega already knows, such as today's date.
- Given a picture, follow its structure, order and words. Say what you could not copy. The same for a Figma link, when you can read Figma
  through a tool of your own. Otherwise ask for a picture, or point to **My work → New → From Figma** in the studio.

## What you cannot do here

- Rules, such as "show this only when…" or "the return date is after the start date". The person adds them in the studio, under **Rules**.
  Tell them which ones you would add.
- Colours, fonts and spacing of your own. Those are in the studio, under **Look**.
- Anything in Pega. The person looks at the screen first and publishes it from the studio.
