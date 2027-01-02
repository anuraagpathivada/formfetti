# Tutorial: redesign a case type

Record a case type, redesign one of its screens, publish it into Pega and run a case on it. You can do it in one sitting.

You need:

- the studio [on your computer](installing.md);
- a Pega Infinity 26.1 **development** server with a Constellation application (on 25.1, do step 9 by hand in App Studio);
- an operator who may work the cases;
- an unlocked ruleset version for the components, and an existing branch;
- [the OAuth clients](pega-setup.md#oauth-clients).

The pictures and names come from a small recipe application with a case type called **Recipe Organization**. Use your own case
type instead.

## 1. Connect to Pega

![Connect to Pega filled in with a sample server, and Pega 26.1 connected at the top](tutorial/demo-connect-status.jpg)

1. Press **Connect** at the top right.
2. Enter the server address, the application alias and the OAuth client's ID and secret.
3. Press **Connect**. The button at the top turns green and shows *Pega 26.1*.

The studio now suggests your application's properties and data pages wherever you type one.

**Showing this to others?** Press ⌘K and choose **Presentation mode**. It hides the server address, names and email addresses.

## 2. Record the case

> This creates a **real case** in Pega and submits its steps.

1. Click **Case type** at the top and pick your case type.
2. Open **2 Record**. Under **Record as**, choose **Signed-in user**. Click **Open the runner and sign in**, and sign in to
   Pega in the new window.
3. Back in the studio, click **Start recording**.
4. Fill in sample values and click **Submit and continue**, until the case is finished.

Each screen is now a design with its real fields, types and choices, in your case type's own stages. More:
[Record from Pega](case-flows.md#record-from-pega).

## 3. Redesign a screen

1. Open **3 Redesign** and click **Redesign** on a step. The example uses *Update Preferences*, a plain form with 11 fields.
2. Change the layout on the canvas. In the example:
   - a card with two columns: the Recipe and Recipe collection pickers on the left, a **Gauge** on the right that shows
     *Organization completeness*;
   - Meal category as a **Toggle group**, so the choices are chips.
3. Use only fields the step already has. To add another field, add it to the step's view in App Studio first and record again.
4. Click **Back to case type** above the canvas.

**Redesigned where available** is chosen by default, so previews, publishing and the exported app now use your redesign.

## 4. Bind a field to its Pega property

Recorded fields already have their property. When you add a part yourself:

![A toggle group named Dietary category, bound to Pega's .DietaryCategory: the chip shows it and the Data section confirms Pega has that property](tutorial/demo-property-match.jpg)

1. Under **Add → Parts**, search for a part, such as **Toggle group**, and drag it onto the canvas.
2. In **Basics**, type its label, such as *Dietary category*.
3. If Pega has a property with that name, the studio binds it: *✓ Matches Pega's .DietaryCategory from the label*. The choices
   become Pega's own.

If Pega has no such property, you see *New property*. [Set up in Pega](set-up-in-pega.md) can create it when you publish a single
design.

## 5. Show real data

![The API panel, Data views: D_RecipeList run, its rows, and Insert as data table / list / chart](tutorial/demo-data-views-insert.jpg)

1. Click **API** at the bottom and open **Data views**.
2. Enter a data page, such as `D_RecipeList`, and click **Run query**.
3. Click **Insert as data table**. The table stays bound to the data page.
4. Turn on **Live data** above the canvas to see the real rows.

## 6. Fix what the checks find

![Checks: numbered markers on the canvas and the list below it; each finding says what is wrong, why and how to fix it, with its one-click fix](tutorial/demo-checks-panel.jpg)

1. Click **Checks** at the bottom. Each finding says what is wrong, why it matters in Pega and how to fix it.
2. Click **Fix** where it is offered. Red must be fixed, amber should be.
3. Click **Run audit** to check accessibility.

## 7. Try it on a real case

1. Choose **Publish → Run in Pega**. The runner opens in its own window.
2. Sign in and create a case, or open one.
3. Work the redesigned step. Pega's routing and validation apply.

No rule in Pega has changed yet. The case and its values are real.

## 8. Publish into Pega

1. Click **Case type** and open **5 Publish to Pega**.
2. Under **Where it is written**, enter the **Ruleset**, the **Ruleset version** and an existing **Branch**, such as `BP-1`.
   The studio never creates them.
3. Click **Preview changes**. The first time, Pega asks you to sign in. Nothing is written yet.
4. Read the list. Untick a view to leave its screen out.
5. Click **Publish to Pega**. The studio saves each view first, then publishes the screens and places them on their steps.

Online, this needs the [setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) running on your computer.

![Publish to Pega: every screen of the case type, and where it is written](tutorial/11-flow-publish.jpg)

What each choice does: [Redesign a whole case type](case-flows.md#same-look-for-all-screens).

## 9. Look at it in App Studio

The published screens are ordinary Pega components. In App Studio, open the step's view: it uses the new template, and each
field sits in a region named after it. The gear shows Pega's own field settings.

You can also place single parts:

- **A Field:** choose it under **Display as** for a property of its type.
- **A widget on the case page:** case type → **UX → Full Page View**, in a tab or in **Utilities**.
- **A widget on a landing page:** **Channels → Work Portal → Portal navigation** → the page → **Region A → Add → Widgets**.

The portal's own **UI Designer** offers only Pega's built-in widgets.

## 10. Run the case in the Work Portal

1. Create a case in the Work Portal and go to the redesigned step.
2. Check that you see your layout, with Pega's fields in it. Leave a required field empty and submit: Pega shows its message.
3. Fill in the step and submit. The case moves on.

Fields keep the rules they have in Pega. A rule you added in the studio (**Rules**, on the right) is not written by this run: add
it to the field in App Studio.

Back in the studio, choose under **Put back or keep?**:

- **Put back** returns every view to how it was.
- **Keep the changes** ends the run. Review and merge the branch in Pega as usual.

## 11. Give Pega's own screens the same look

![Look → Kit → Use in Pega: Download Pega theme, Copy JSON and Push to a theme rule](tutorial/demo-use-in-pega.jpg)

1. Open **Look → Kit** and pick a kit. **Apply to** can cover every screen of the case type.
2. Under **Use in Pega**, click **Copy JSON**.
3. In Pega, open **Application → Settings → Themes**. Click **Add Theme**, open the new theme, paste the JSON into **Theme
   Json** and save.
4. Choose the theme for the portal under **Channels → Work Portal → Portal UX → Portal theming**. Save and reload the portal.

More: [Use the look in Pega](designing-look.md#use-the-look-in-pega).

## 12. Export an app of your own

**6 Export app** gives you a React app that runs the same case type, with Pega behind it. The next tutorial shows how:
[A whole app on Pega](tutorial-app.md).

One of your steps may read better as a chat: see [A form as a conversation](tutorial-conversation.md).
