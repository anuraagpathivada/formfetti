# Tutorial: a form as a conversation

<!-- video: conversation.mp4 | A conversation form on a real Pega 26.1 case type, in one minute. -->

<!-- repo-only -->The video plays on the [documentation site](https://formfetti-docs.vercel.app/tutorial-conversation.html); the repository holds no video files.<!-- /repo-only -->

Turn a form into a chat that asks one question at a time and shows a summary before Submit. The answers are saved under the same
Pega properties as in a normal form, so Pega validates and routes the case as before.

> **When to use one:** for a short form that customers fill in now and then. People who fill in the same form all day are faster
> with a normal form. Pega's design system has no conversation pattern, so the checks add a note about it.

## 1. Put the fields inside a Conversation

1. Under **Add → Parts**, search for "conversation" and drag it onto the page.
2. Drag the fields **into** the conversation, in the order you want to ask them. The example has a text input, a dropdown, a
   number input and an upload area.
3. Select each field and set it under **Basics**:
   - **Field label** is the question;
   - **Saves to** is the Pega property for the answer;
   - **Required** means people cannot skip it;
   - **Helper text** shows under the question.
4. Select the conversation itself:
   - **Opening message** is what the assistant says first;
   - **Assistant name** is shown with its messages;
   - **Options** turn the summary at the end and the assistant's avatar on or off.

While you edit, the fields show as a normal form inside a dashed frame. The line at the top says how many questions it will ask.

![The conversation on the canvas: its four fields inside the dashed frame, and its settings in the right-hand pane](tutorial/conversation-1-editing.jpg)

**How each field is asked:**

| Field | How it is asked |
|---|---|
| Text input, text area | A typed answer. Numbers, email addresses, phone numbers and URLs are checked |
| Dropdown, radio buttons, toggle group | Buttons for up to five choices, a searchable list for more |
| Checkbox, switch | Yes or No |
| Date | A date picker |
| Slider | A number |
| Rating | Stars |
| Upload area | An attachment question. The files go to the case |

Tags, ranges, multi-select and checkbox groups cannot be asked, and neither can Pega-only pickers for a case or a data record.
Keep them in a normal section, outside the conversation.

## 2. Try it in Preview

1. Click **Preview** above the canvas. You see the opening message and the first question.

   ![Preview: the opening message and the first question, with its helper text](tutorial/conversation-2-first-question.jpg)

2. Type an answer and press **Next** or Enter. For a dropdown, click a choice. Optional questions also have **Skip**.

   ![The cuisine dropdown asked as buttons](tutorial/conversation-3-choices.jpg)

3. After the last question, read the summary of every answer.

   ![Every answer in the chat and in the summary at the end](tutorial/conversation-4-summary.jpg)

4. Click **Change** next to an answer to ask that question again.

   ![Changing the cuisine: the question opens again with Italian selected](tutorial/conversation-5-change.jpg)

If you press **Next** on an empty required question, the error appears on that question.

## 3. Check it

Open **Checks** at the bottom. You see a note about the conversation and one about the upload area. Notes are tips and do not hold
the publish.

A **warning** means that a field inside the conversation cannot be asked and is left out. Move it to a normal section.

![The checks list: the conversation note and the upload area note](tutorial/conversation-6-checks.jpg)

## 4. Publish it

1. Choose **Publish → To Pega** and follow [the four steps](publishing.md#how-to-publish).
2. Put the form template on the step's view: let [Set up in Pega](set-up-in-pega.md) do it, or pick the template in App Studio.
3. If you do it in App Studio, check the **value property** of each question in the template's settings. It starts with the
   property from your design.
4. Open a case in the Work Portal. The answers are written to the case, and the files are attached.

![The conversation form published into Pega, on a case in the Work Portal](tutorial/conversation-in-portal.jpg)

## Where else it runs

| Where | What happens |
|---|---|
| **Run in Pega** | The runner draws the conversation on a real case |
| **Your own app** ([Case type → Export app](exports.md#app-on-a-pega-backend)) | The step asks its fields. Answers and files go to the case |
| **A React app without Pega** | The conversation works, and the answers are the app's form values |

![An exported app asking Enter Recipe Details as a conversation, with the summary before Submit](tutorial/app-11-conversation.jpg)

## Good to know

- Four to six questions are enough. A longer form reads better in several steps.
- Fields outside the conversation stay a normal form on the same screen.
