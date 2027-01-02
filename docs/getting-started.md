# Getting started

Install the studio, try the sample claim, make your first screen, then connect your Pega server. You need no account, and a
Pega server only for the last part.

## Open the studio

You need [Node.js 24](https://nodejs.org) and Git. In a terminal:

```bash
git clone https://github.com/anuraagpathivada/formfetti.git
cd formfetti
npm run setup     # once: downloads the studio's packages and Pega's React SDK
npm start         # every time: then open http://127.0.0.1:5173
```

Stuck, or on Windows? [Install on your computer](installing.md) goes through it step by step.

A short tour shows where things are. To see it again, choose **Help** (*?*) → **Take the tour**.

Your designs stay in this browser. Clearing its site data deletes them, so [keep a copy](designing.md#saving) of what matters.

> **Development and test servers only.** Never connect a production server, and never use production data.

## Try the sample claim

The first time, the studio opens on **Motor claim (sample)**: six made-up screens, from reporting an accident to paying for it.
No Pega server needed.

1. Pick a **Design kit** and a **Layout**, then click **Redesign 6 screens**. The pictures change to the new look.
2. Click **Preview flow** and use **Next** to go through the claim.
3. Click a picture to open that screen and change it.

The sample can't be published to Pega, because your application has no such case type. When you are ready,
[connect to Pega](#connect-to-pega) and click **Use my own case type**.

Not there? You have used this browser with Formfetti before. Open **Case type** → **Manage case types** → **Try the sample claim**.

## First screen

![My work: your designs, case types, app shells, components and what you published](tutorial/projects-home.jpg)

1. Click the logo at the top left to open **My work**. Click **New**, then **Blank screen**, or pick a template.
2. Drag a part from the **Add** tab on the left onto the canvas. It shows the parts most screens need. **Show everything**
   shows the rest.
3. Add a part between two others with the **+** that appears there. Double-click a text to change it.
4. Select a field. On the right, under **Basics**, type its **Field label**. **Saves to** is the Pega property it fills:
   you can leave it for later.
5. Click **Preview** to try the screen.

Your work is saved as you go. The **History** tab on the right keeps earlier versions. To come back to **My work**, click
the logo at the top left.

## Connect to Pega

<!-- video: series/02-connect.mp4 | Tutorial 2: Connect to Pega. Under a minute, narrated. -->

Connect to record a case type, use your application's real properties, try a design on a real case, and publish.

**What Pega needs first:**

- **Pega Infinity 25.1 or 26.1** with a Constellation application. It was tested live on 26.1.1 and 26.1.2 only. Use other
  versions with caution.
- **A server your computer can reach.** Behind a VPN? Connect to the VPN first.
- **An OAuth client for the studio**, and a second one for Run in Pega. Someone who may create security records makes them
  once: [Pega-side setup](pega-setup.md#oauth-clients).
- **An unlocked ruleset version**, only to publish.

![Connect to Pega with sample values: Server, Sign in, More options and Run in Pega](tutorial/connect-dialog.jpg)

**No client yet?** [Prepare your Pega server](pega-setup.md) first, then come back here.

**Then connect:**

1. Click **Connect** at the top right.
2. **Pega server URL**: your server without `/prweb`, such as `https://pega.example.com`.
3. **Application alias**: the part after `/prweb/app/` in your application's address.
4. Under **Sign in**, choose how the studio signs in:

   | Choice | What you enter |
   |---|---|
   | **Client credentials** (recommended) | The studio client's ID and secret |
   | **Password** | A client ID, an operator ID and its password. The client secret too, if the client has one |
   | **Access token** | A token you already have |

5. Click **Connect**. The window now says *Connected to …*, with your Pega version and the number of case types.

The client secret is forgotten when you close the tab. **Remember client secret on this device** keeps it in this browser,
**not encrypted**: leave it off on a shared computer.

**To try designs on a real case**, open **Run in Pega** at the bottom of the same window. Fill in the **SDK client ID** (the
second client) and **Case type to run**, such as `MyOrg-MyApp-Work-Claim`.

Something went wrong? [Look up the message](troubleshooting.md#connect).

## Next

- [Design your screen](designing.md): parts, look, rules and data.
- [Redesign a whole case type](case-flows.md): record its screens from Pega first.
- [Try a design on a real case](run-in-pega.md), before you publish anything.
- [Publish it to Pega](publishing.md), then [put it on a step](set-up-in-pega.md).
- [Host it for a team](hosting.md).

Formfetti is new, so expect rough edges. Tell us with **Help** (*?*) → **Report a problem**.
