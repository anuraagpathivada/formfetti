# Rules: show, require or lock a field

Make a part appear, become required or become read-only depending on another field, and check what people type. You need a
design with at least two fields. No code, and no expression to write.

## Rules that depend on other fields

<!-- video: series/05-rules.mp4 | Tutorial 5: Rules. Under a minute, narrated. -->

![The Rules section: the rules as sentences, then Conditions with Shown when set to Condition, two lines in an "Any of these" group, and the condition as Pega writes it](tutorial/rules-editor.jpg)

Example: show *Reason* only when *Decision* is Rejected.

1. Select the *Reason* field and open **Rules** on the right.
2. Under **Shown when**, choose **Condition**.
3. Pick the property (*Decision*), the comparison (**is**) and the value (*Rejected*).
4. Click **Preview** and change *Decision*. *Reason* appears and disappears.

On the canvas, the part now has a small amber chip that says it has a rule.

| Rule | What it does |
|---|---|
| **Shown when** | Hidden until the condition holds. Works on any part, also on cards and layouts. A hidden field is not checked |
| **Required when** | Required only while the condition holds |
| **Read-only when** | Shown, but cannot be changed |
| **Check the value** | Lowest and highest number, or length and a pattern (a regular expression), with your own message |
| **Warn when** | Shows a message under the field. **Submit still goes through.** Needs Pega '25 or newer |

All but **Shown when** are for fields only. **Warn when** needs a **Message**: without one, nothing shows. To stop a wrong
value, use **Required when** or **Check the value** instead. A read-only field shows no warning.

**Hiding a field is not security.** Pega's access rules decide who may see data. A condition on the signed-in person, such
as their access group, works in the exported app only.

### More than one condition

- **Another condition** adds a line. Then choose **All of these** or **Any of these**.
- **A group (A or B)** is for mixed conditions, such as *Difficulty is Advanced, and (Servings is more than 10 or Servings
  is less than 2)*. A group cannot hold another group.
- A condition holds up to 8 lines and groups, and a group up to 8 lines.

A rule can also read a case property that is not on this screen. For numbers, write digits, and a dot for decimals: `1.5`,
not `1,5`.

### Use a When rule from Pega

1. Under the rule, choose **When rule** instead of **Condition**.
2. Type the name of a When rule in your application.

Pega then decides. Preview cannot show the result, but Pega, Run in Pega and the exported app follow it.

**The When rule does not exist yet?** Click **Add the condition to create it from**. [Set up in Pega](set-up-in-pega.md)
then offers to create it in your branch. You tick it first. This is not offered for **Read-only when**, because Pega
advises against locking a field with a When rule.

On a part that is not a field, a When rule works only if a field on the same step uses it too.

### Where rules work

Conditions work in Preview, Run in Pega, published forms and exported apps. Four cases are different:

| Case | What happens |
|---|---|
| A **When rule** | Not applied in Preview, or in a React app without Pega |
| Required, read-only, value checks or warnings on a **Pega field** (you publish with Pega fields) | They reach Pega only when **Set up in Pega** writes them, or you set them with the field's gear. Publish warns you |
| A **condition on a Pega field** that reads a field of your form | Pega works it out when the step opens, not again while people type |
| A condition on a **property that no field on the screen fills** | Follows the case's value in Pega. It never changes in Preview |

The checks show **Where its rules apply** for each part concerned.

**Value checks run in the browser only.** In a published form, Submit waits until they pass. For anything that must never
be saved wrong, add a validate rule in Pega too.

### Rules from a recording, and in a conversation

- When you [record a case type](case-flows.md#record-from-pega), Pega's simple conditions come along. When rules and
  expressions with functions stay in Pega.
- In a [conversation](tutorial-conversation.md), a hidden question is not asked, a read-only one shows its value, and a
  required one cannot be skipped.

## When clicked

Make a whole **card, metric, hero banner or avatar** clickable: **Rules → When clicked**.

| Choose | What to fill in |
|---|---|
| **Open a web page** | An address that starts with `https://`. It opens in a new tab |
| **Open a case** | A case ID, or `{.Property}` for a property that holds one |
| **Open a case action** | The action's ID, such as `pyUpdateCaseDetails` |
| **Open this record** | Nothing. Only inside a [record layout](designing-data.md#show-a-record-from-a-data-page-record-layouts), and only in Pega |

In Pega, all of them work. Run in Pega opens web pages and cases. An exported app on a Pega server opens web pages, cases
and case actions. A card that holds fields, buttons or data parts is not
clickable as a whole: its own parts stay clickable.

## Behaviour switches

These are in **Rules → Behaviour**.

### Reload when the case moves on

For lists, tables, charts and other parts that read a data page. Off by default. The part reads its data again when a step
is submitted or a case is created **on the same page**, in Pega and Run in Pega.

- Without the switch, a part already reloads after a case action, when you come back to the browser tab, and on **Refresh**.
- Changes made by **other people** do not arrive by themselves. For that, tick **Announce list changes after this step** in
  [Set up in Pega](set-up-in-pega.md).
- The case parts (case summary, stages, to do and the others) follow the case without any setting, whoever changed it.
- An exported app reads its lists when a screen opens.

### When this field changes, refresh the form

For form fields. Type the name of a **data transform that already exists in Pega**. When the field changes, Pega runs it
and the open form shows the result.

1. Fill in the name and publish the design.
2. In [Set up in Pega](set-up-in-pega.md), tick **Refresh the form when a field changes**. Or add it yourself in App Studio:
   the flow action's **Form refresh conditions**.

- Set up checks that the data transform exists. It never creates one, and never replaces a condition that is already there.
- Does the data transform fill a field that people cannot edit on this step? Then also tick **Submit values set by form
  refresh** (Pega 26.1), or the value is not saved.
- Preview and the exported app do not run it.
