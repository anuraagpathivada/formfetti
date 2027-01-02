# Working with Pega

What the studio does with your Pega server: how it connects, what it reads, and what it writes. Use a **development** server.

## What it reads and writes

| When you | The studio |
|---|---|
| Connect to Pega | Reads the case types, properties and data pages. Changes nothing |
| Turn on Live data, or query a data page | Reads rows |
| Record a case type | Creates a **real case** and submits its steps |
| Run in Pega | Creates or opens a **real case**. Submitting a step saves its values |
| Publish | Adds components to the ruleset you name |
| Set up in Pega, or publish a case type | Changes rules in the branch you name, after you have seen the list |
| Push a theme | Changes the theme rule you name |

It never creates rulesets, branches, classes or case types. Set up can create properties, views, data pages, report definitions,
When rules, validate rules and PegaUnit tests: see [What Set up can create](set-up-in-pega.md#what-set-up-can-create).

## Connection and versions

![Connect to Pega: server, application path and the Pega Infinity version, with sample values](tutorial/connect-dialog.jpg)

- **The API:** the studio uses Pega's DX API v2. Calls go through the studio's own server, so Pega needs no CORS setup.
- **The version:** choose your exact Infinity version in the Connect window, under **Server**. It decides which runner opens
  and which Pega packages your components are built with. Connect fills it in when Pega reports it.
- **Two sign-ins:**
  - The studio works as the operator of its **confidential** OAuth client.
  - The runner works as **you**, through the **public** OAuth client.

  They can have different work and different rights.
- **Expired sign-in:** a token often lasts an hour. The studio signs in again by itself while the client secret is still in the tab.

How to register the clients: [Pega-side setup](pega-setup.md).

## Run in Pega

Draws a real case with Pega's official React SDK and puts your design on the step it fits: [Try a design on a real case](run-in-pega.md).

## Publish to Pega (form templates)

The studio builds your design with Pega's DX Component Builder and uploads it as a form template.

- The ruleset version must be unlocked and in your application. The operator needs the right to publish.
- If Pega refuses it, the window shows Pega's reason.
- Range sliders, timelines and gauges bring a small component of their own.

Step by step: [Publish a design to Pega](publishing.md). Then
[put it on a step](publishing.md#how-to-use-them-in-pega), by hand or with [Set up in Pega](set-up-in-pega.md).

## Export as a DX component

You can publish or download a single field, a group of fields, or static content as a Pega Field, form template or widget.

1. Select it and click **Export** (the box icon) at the top of its settings.
2. Publish it, or click **Download DX source**.

The source works with `@pega/custom-dx-components` and includes Storybook stories, a mock, a test and docs.

<!-- repo-only -->`npm run verify:dx` bundles one of each with the DX Component Builder and runs their tests on both Pega versions.<!-- /repo-only -->

## Data pages

- The data page must be enabled for API access. The operator's access group needs the role `PegaRULES:PegaAPI`.
- In the studio, rows are read with the studio's operator. In Pega and in your own app, they are read as the signed-in person.
- To save a record through a savable data page, see [Data records](dx-api.md#data-records).

## Pega suggestions

After you connect, the studio suggests property and data page names wherever you type one. They come from each case type's list data
page and create form, plus standard pages such as `D_pyMyWorkList`. The browser keeps them for each server.

## Explain the Pega application

For Pega 26.1. It reads the application you are connected to and changes nothing. Use it before a redesign, or to describe an
application in a ticket. It needs the same tool as Set up: online, pair [the setup helper](set-up-in-pega.md#the-setup-helper-for-set-up-in-pega) first.

1. Press **⌘K** (Ctrl+K on Windows) and choose **Explain the Pega application**.
2. Click **Read the application**. You see its description, what it is built on and its case types.
3. Open a case type to read its step views, flows, fields and data pages, and which views already use a studio form.
4. **Copy as text** copies the overview.

![Explain the Pega application: the case types, one opened to its step views and templates](tutorial/explain-application.jpg)

**Constellation readiness** lists properties of the case type that Constellation handles differently:

- **Page Group:** not fully supported. Keep it for storage and show the data as a Page List.
- **Value List** and **Value Group:** not supported yet in embedded fields.
- **Percentage:** Constellation stores 25 for 25 %. Traditional UI stored 0.25.

For sections, flow actions and activities, use Pega's own Constellation Modernization Assistant.

## Pega's own documentation

- [PCore and PConnect](https://docs.pega.com/bundle/platform/page/platform/user-experience/pcore-and-pconnect-public-apis.html)
- [DX API](https://docs.pega.com/bundle/platform/page/platform/user-experience/exploring-pega-digital-experience-dx-api.html)
- [Constellation DX components](https://docs.pega.com/bundle/platform/page/platform/user-experience/creating-custom-dx-components-con.html)
  and the [component kit on npm](https://www.npmjs.com/package/@pega/custom-dx-components)
- [Constellation SDKs](https://docs.pega.com/bundle/platform/page/platform/user-experience/constellation-sdks.html) and
  [pegasystems/react-sdk](https://github.com/pegasystems/react-sdk)
- [Pega's Infinity Authoring tool](https://github.com/pegasystems/infinity-ai-plugins), which Set up in Pega uses
