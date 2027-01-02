<!-- Read by the connection for the person's own AI tool (server/own-tool-guide.ts), which adds the steps and leaves out what
     names a file. People read docs/own-ai-tool.md. -->

# What a component may be

## component.json

```json
{
  "name": "Severity scale",
  "description": "Five steps from minor to severe. Choosing one saves its number to Pega.",
  "kind": "react",
  "settings": [
    { "key": "label", "label": "Label", "type": "text", "default": "How bad is the damage?" },
    { "key": "severity", "label": "Severity", "type": "property", "pegaType": "Integer", "default": "DamageSeverity" }
  ],
  "sample": { "severity": 3 },
  "states": [
    { "name": "Nothing chosen", "shows": "Five empty steps", "values": { "severity": "" } },
    { "name": "Read-only", "shows": "The choice, which cannot be changed", "values": { "severity": 2 }, "readOnly": true }
  ]
}
```

- **name**: at most 80 characters. **description**: what it does, for the people who will pick it; at most 2000.
- **settings**: what a designer may change, at most 40. Make every text people read a setting; do not fix wording in the code.
- **sample**: an example value for each Pega property. The preview uses it.
- **states**: at most 8. Other situations worth looking at, such as empty or full. The studio's preview offers each one.

| Setting type | Its default | More |
|---|---|---|
| `text` | A text | |
| `number` | A number, without quotes | |
| `boolean` | `true` or `false`, without quotes | |
| `select` | One of the choices | `"choices": ["A", "B"]` |
| `colour` | The name of a theme colour, such as `"primary"` | |
| `property` | The **name** of a Pega property, such as `"DamageSeverity"` | `"pegaType"`: `Text`, `Integer`, `Decimal`, `TrueFalse` or `Date` |

**Put the property the component saves first.** Only the first `property` in `settings` can be saved. The others can only be read.
The check prints which property receives the value; make sure it is the right one.

- **sample** has an example for every property. Write numbers plainly, such as `1650.5`: Pega sends them without separators or a
  currency sign.
- **states** only list what differs: every other setting keeps its sample or default. Each state needs at least one value.
  `"readOnly": true` shows the component as on a screen where the field cannot be changed.

Never invent the names of Pega properties. Ask the person, or say clearly that the name is a guess. They can change it in the studio.

## React components

```tsx
export default function Component({ settings, value, set, values }: StudioComponentProps)
```

- `settings`: the values of all settings that are not Pega properties, by key.
- `value`: the **first** `property` setting's value from the case. `set(next)` saves a new one.
- `values`: every `property` setting's value, by key. Read-only. Only the first property can be saved.
- `theme`: the colours as hex. You rarely need it.

**Pega's values**

- A value can be missing, `""`, or a number or true/false sent as text (`"3"`, `"true"`). Convert it, and draw something sensible
  for "nothing yet".
- `value` can change while the component is open. If you copy it into state, follow it with `useEffect`.
- The text of a button and the value it saves are two things. Make the text a setting and keep the saved value fixed in the code,
  so that new wording never changes what Pega stores. Tell the person which values are saved.
- A case may hold a value you do not offer. Show it, and do not replace it.
- `set` is missing when the field is read-only. Then show the value and disable the controls.
- Call `set` only after something the person did. Never while drawing, and never in an effect that runs on opening: that would
  change the case just because somebody looked at it.
- Save a date as `2027-01-15`, and a true/false property as `true` or `false`.
- Save one text, number, or true/false. Pega cannot store an object or a list. Save several choices as one text, such as `"a, b"`.

**Colour settings and money**

- A `colour` setting holds a theme colour's name or a hex colour that the designer picked. Turn it into CSS yourself:
  ``const colourOf = (setting: unknown) => (String(setting).startsWith('#') ? String(setting) : `var(--studio-${String(setting)})`);``
- Pega sends an amount without its currency. Make the currency a `select` setting, and format with `toLocaleString(undefined, …)` so
  people see their own number style.

**Code rules**

- Import only `react`, `styled-components`, and the type from `./studio-component`. React 18 features only.
- Style with styled-components. No `style={{…}}`, no CSS files. Props that are only for styling start with `$`, such as `$chosen`.
- No Pega page objects (`PCore`, `getPConnect`), network calls, browser storage, cookies, other windows, raw HTML, `eval`, or `document.…`. Data comes from Pega through `value`
  and `values`.
- No passwords, keys, or server addresses.
- No comments that switch a check off (`eslint-disable`, `@ts-ignore`, `@ts-nocheck`). Change the code instead.
- Clean up timers and listeners when the component closes.

Pega refuses to publish code with any lint error or warning. The ones most often hit:

- no `? :` inside another `? :`; no `++`; no string joined with `+` (use a template literal)
- `type="button"` on every button; no list position as a React `key`
- no unused or repeated names; helpers stand above the code that uses them; no `console`

## Templates

- Plain HTML or SVG with `{{key}}` where a setting's value goes, in text or in an attribute, but never in `src` or `href`.
- Inline `style` is allowed here. No scripts, `<style>`, event handlers, forms, or frames.
- Images must be inside the file (`data:image/png;base64,…`), with `alt`. Links go to `https://` or `#anchor`.
- A placeholder of a `colour` setting becomes a CSS colour: `style="color: {{accent}}"`. Every other value appears exactly as it is,
  so an amount has no currency and no separators. Use React when it must be formatted.
- A template cannot decide anything: no "if", no working out, no other colour for a high number. Use React for that.

## How it should look

- Colours come only from the theme, so the component follows each design and dark mode. Never write a hex colour or a colour name.
  Use `var(--studio-NAME)` with one of these names:
  `primary`, `primary-foreground`, `secondary`, `secondary-foreground`, `accent`, `accent-foreground`, `background`, `foreground`,
  `card`, `card-foreground`, `muted`, `muted-foreground`, `border`, `ring`, `success`, `warning`, `destructive`
- Put text in the matching `-foreground` colour, for example `primary-foreground` on `primary`.
- `success`, `warning` and `destructive` have no matching text colour. Use them for bars, borders and icons, and keep the words in
  `foreground`.
- Never set a font. The component takes the design's font.
- It stands on a form next to Pega's fields. Take only the height the content needs, with spacing of 4, 8, 12 or 16 px. Work from
  280 px wide up, and keep the proportions of a drawing.

## For everybody

- In React, use real `<button>`, `<input>`, `<label>`, `<fieldset>`. A template has no controls. Everything works with the keyboard, and the focus is visible.
- Every control has a name. A drawing has `aria-label` or `<title>`, or `aria-hidden="true"` when it is decoration.
- Never say something with colour alone. Add a word, a number, or a shape.
