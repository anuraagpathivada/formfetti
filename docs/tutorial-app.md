# Tutorial: a whole app on Pega

<!-- video: app.mp4 | An app designed in the studio, running on a real Pega 26.1 case type, in one minute. -->

<!-- repo-only -->The video plays on the [documentation site](https://formfetti-docs.vercel.app/tutorial-app.html); the repository holds no video files.<!-- /repo-only -->

Design an app in the studio, download it and run it on your Pega cases. The app has its own menu, home page and case page. Pega
still runs the cases: stages, routing, validation and data.

![The finished case page: menu, case header, life-cycle chevrons, details read from Pega](tutorial/app-06-app-case.jpg)

## 1. Before you start

You need:

- **A case type in the studio** with at least one screen. To get one, [record it](tutorial.md#5-recording-the-real-process).
- **A connection to Pega** (**Connect** at the top right). New pages then start with your real fields.
- **A public OAuth client** in Pega (authorization code + PKCE). Its redirect URI is the address the app runs at, here
  `http://localhost:5174/`. See [Pega-side setup](pega-setup.md).
- **Node.js** on your computer, to run the app.

The pictures use a case type called **Recipe Capture**.

## 2. Open App pages

Click **Case type** at the top, pick your case type and open step **4 App pages**.

![Case type → App pages: the app shell, Home page and Case page, each ready-made or a design of yours](tutorial/app-01-app-pages.jpg)

| Page | What it is |
|---|---|
| **App shell** | The frame around every page: the menu, a header, and a pane beside an open case |
| **Home page** | What people see after they sign in |
| **Case page** | One open case |

Each one is **Ready-made** or **My design**. Ready-made needs no work: pick a look, add your name and logo, and go to
[step 6](#6-export-and-run). The next three steps design your own pages.

If you switch back to **Ready-made** later, your design is kept.

## 3. The menu: menu, theme and page transitions

Under **App shell**, press **Design a new one**. The design opens with four areas:

![The menu design (App shell): the App navigation component and its menu items](tutorial/app-02-app-shell.jpg)

| Area | What it is for |
|---|---|
| **Menu** | The app's name and the menu items |
| **Header** | Above every page. It starts with a search box: type a case ID and press Enter to open the case |
| **Work area** | Where the pages and the case screens appear. You design nothing here |
| **Right pane** | Beside an open case, like Pega's Utilities. On narrow screens it moves below the page |

**Change the menu**

1. Click the menu on the canvas. Its settings open on the right, under **Basics**.
2. Type the **App name**.
3. Edit the **Menu items**. Each one has a label and a list of what it opens: My work, My cases, Work queues, a new case, or a
   page you designed. Use the arrows to move an item.
4. Click **Add a menu item** for more.

To add a page of your own, make a design and set its **Used for** to App page in the design settings. It then appears in the
list.

You can delete the Header or the Right pane if you do not want them.

**Choose the look of the whole app**

![Look → Style on the menu design: gradient wash, gradient buttons and expressive motion for the whole app](tutorial/app-03-shell-style.jpg)

Open the **Look** tab on the left while the App shell is open:

- **Kit** sets everything in one step. **Colours** and **Type** change it further.
- **Style → Motion** sets the page transitions: **Subtle**, **Expressive** or **Off**. People who ask their computer for
  reduced motion never see them.

What you choose here applies to every page. The canvas draws your other pages and step screens with it too.

## 4. Home

Go back to **App pages**. Under **Home page**, press **Design a new one**.

![The Home design on the studio canvas: the greeting and My work with its to-do list, before export](tutorial/app-home-canvas.jpg)

It starts with a heading and a list of the signed-in person's tasks, most urgent first. A click on a task opens it.

Add what you like from **Add**, for example quick links, or a KPI strip that counts rows of `D_pyMyWorkList` (**Data → Data
source**). Each person sees the data they have access to in Pega.

## 5. The Case page

Under **Case page**, press **Design a new one**. If the studio is connected, the page starts with your case type's own
properties.

![The Case page design: Details lists Recipe title, Cuisine type… each with its Pega property](tutorial/app-04-case-page-fields.jpg)

**Name the property of each line.** In *Case summary* and *Details*, a line looks like this:

```
Label | Sample value | .Property
```

For example `Cuisine type | Italian | .CuisineType`. The canvas shows the sample. The app shows the property's value. If you
leave the property out, the app looks for a property with the same name as the label.

**What the parts do in the app:**

| Part | In the app |
|---|---|
| **Case summary** | Name, ID, status, urgency and the fields you list, with a button to follow the case |
| **Case stages** | The case type's stages, with the current one highlighted |
| **Details** | The fields you list. **Edit** lets people change them |
| **To do** (*Open tasks*) | What is waiting on the case, and who has it |
| **Timeline** | The case history |
| **Pulse** | Post, reply, like and mention people with `@` |
| **Attachments** | The case's files. A click downloads one |
| **File upload** with no Pega property | Adds files to the case |
| **Tags** with no Pega property | The case's tags, to add and remove. Spaces become hyphens, because Pega refuses spaces |
| **Related cases** | The linked cases, and a box to link another one by its ID |

Arrange the sections as you like, then check the page at **768** and **390** above the canvas.

## 6. Export and run

1. In **Case type**, open **6 Export app**. Click **Export the app**, then **Download .zip**.
2. Unzip it, open a terminal in the folder and run:

   ```bash
   npm install
   npm run ui:add          # only for shadcn/ui: gets the parts your screens use
   cp .env.example .env.local
   ```

3. In `.env.local`, set:
   - `VITE_PEGA_SERVER`: your Pega URL with the application path, such as
     `https://pega.example.com/prweb/app/diy-recipe-tracker`;
   - `VITE_PEGA_CLIENT_ID`: the ID of the public OAuth client.
4. Run `npm run dev -- --port 5174`. The port must match the redirect URI of the OAuth client.
5. Open `http://localhost:5174/` and click **Sign in with Pega**.

You land on **Home**, with your real tasks:

![Home in the exported app: the designed menu and the signed-in person's assignments](tutorial/app-05-app-home.jpg)

### Try it on a case

1. Open **My cases** and click a case. Your case page shows its real values, stages and history.
2. Click **Go** on a task. The step opens with the screen you designed. A step without a design gets a form made from Pega's own
   view.
3. Submit it. Pega decides what comes next.

If a field has a problem, its message appears with the field and a screen reader reads it out.

**Files.** Files you add are attached to the case in Pega.

![Documents: a file uploaded from the page is attached to the case; history and Pulse above come from Pega](tutorial/app-07-app-documents.jpg)

**Pulse.** Your own messages also have **Edit** and **Delete**. Pega notifies the people you mention.

![Pulse in the exported app: a liked message, a reply that mentions Recipe Tester, Follow this case](tutorial/app-08-pulse.jpg)

**Related cases.** Pega only links case types that are set up for it. If you see *Case type is not related*, open the case type in
App Studio → **Settings → Related case types** and add the type. The × removes the link, not the case.

![Tags and related cases on the case page: tags added from the app, and Pega's own related cases](tutorial/app-09-tags-related.jpg)

**Edit the details.** People can change the fields that are in the case type's **Edit** view in App Studio. The others stay
read-only. To remove the button, turn off **Edit button** in the settings of the Details part.

![Details in edit mode on RC-44: Pega's Edit view fields as controls, Save and Cancel](tutorial/app-10-edit-details.jpg)

**A step as a conversation.** Put a step's fields inside a **Conversation** part, and the app asks them one at a time. See
[A form as a conversation](tutorial-conversation.md).

![Enter Recipe Details as a conversation: answers, the attached notes and the summary before Submit](tutorial/app-11-conversation.jpg)

## 7. Change it and export again

Change the design in the studio and export again. The next export replaces the generated files, so do not edit those by hand.
The app's `README.md` lists which file comes from which page.

Is a part or a setting missing? Press ⌘K and choose **Suggest an idea**.

## Good to know

- **Not a Pega portal:** Pega regions and Pega's own widgets cannot be placed in the exported app. For pages inside Pega's
  portal, [publish the components](publishing.md) instead.
- **Before you put it online:** read [App on a Pega backend](exports.md#app-on-a-pega-backend).
- **What each part can do:** see the [Component reference](components.md).
