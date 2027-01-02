# Known Pega behaviours

Things in Pega Constellation that surprise people, and what the studio does about them or what you can do. Look something up
here when Pega does not do what you expect. For an error message, start with [Troubleshooting](troubleshooting.md).

## Saving and Submit

| In Pega | What to know |
|---|---|
| Pega refuses read-only fields in a Submit (422), or ignores them | The studio shows read-only fields and does not send them |
| Date-times lose their time, or are a day off | Date-time fields keep their time and go to Pega as UTC. A date without a time stays a date |
| A long text is refused | The property has a **Max length** on its Advanced tab. The Checks warn when rich text, or a text area on a short property, uses such a property |
| Validation problems (422) | The studio shows each one at its field |
| After a refused Submit, you do not see values the server changed | When a step's post-processing changes a value and then sets a page-level error, Pega keeps none of the changes and sends only the error. Check first and change after, or change values in a step that completes |
| '26 **Properties to submit** | Set up in Pega lists only values that a form refresh sets and the step does not show as editable |
| A changed case, reported as 403 or 400 | The studio says that the case changed: load it again and retry |

## Lists, tables and data pages

| In Pega | What to know |
|---|---|
| Filters or Insights say "limited set of features" | The data page does not allow querying. Data pages that Set up creates do. The Checks warn about the others |
| A filter or sort ignores a column | Pega cannot filter or sort on fields that a response data transform adds. Compute the column in the data page's source |
| **Export to Excel** is missing | Pega offers it only on tables whose data page is queryable |
| A list has no paging | Turn on **Support paging** on the data page: [Data pages](pega-setup.md#data-pages) |
| A long list scrolls its header away | Turn on **Keep headers in view** on the studio's table |
| You want to colour a column by its value | Turn on **Cell colours** on the studio's table. Example: `Status: Approved=success, Rejected=urgent; Amount: >1000=warn` |
| A link to a case in a list opens nothing | The list must return the case's key. Add `pzInsKey` to the report definition behind the data page, or name the key in **Case key property** |
| An embedded data table with hundreds of rows has no page numbers | Pega means embedded data for lists people type themselves. Keep long lists in a data object and read them through a data page, with **Rows only after a filter is filled** |
| A dropdown shows old choices after the list changed | Pega does not refresh data pages by itself. When the server calls `pxC11NPublishDatapageUpdate`, the studio's lists, dropdowns and rankings load again |
| A field filled from a data page shows slowly | The time is spent in the data page's source. Check its refresh strategy, and whether the property refers to the page or copies from it: [Data pages in Constellation](https://docs.pega.com/r/platform/platform/data-integration/data-pages-constellation.html) |
| A data reference on an **abstract** data class does not work | Pega supports it only with a single-record data page with alternate key storage, a list data page, and the class added under Data types. Search and select is not supported. Pega advises against it |

## Attachments

| In Pega | What to know |
|---|---|
| An upload fails on '26 when the "File" category does not allow Create | The studio uses a category you may create in, and hides **Add** when there is none |
| Files that others add show only after a refresh | The studio's attachments part listens to Pega and updates by itself |
| Some people should not see some files | Attachment categories have a **List** permission (26.1.1 and newer), separate from **View**. It is not tested yet whether Pega leaves such files out of what the studio's parts read |

## Fields and the case page

| In Pega | What to know |
|---|---|
| More information (ⓘ) on read-only views | The studio follows Pega's switch `pyEnableAdditionalInfoIconForDetailsView` |
| **Follow** is hidden with `pyHideFollowAction` | The studio's Follow follows this switch too |
| A read-only reference is a link | Clear **Link the selected reference** on Pega's field to show plain text |
| Rich text should not allow pictures or links ('26) | On Pega's field in App Studio, set Features to **Secure**, or to **Custom** and switch off what you do not want |
| People should be able to go back a step | Turn on **Allow users to go back to the previous Step** on the process in App Studio. It works within one process and its subprocesses |
| A case action does not show | Optional actions are in the case's **Actions** menu. Opening one saves the step's unsaved changes first |
| People remove a related case by mistake | Pega's widget has no setting for this. In an exported app, the studio's part asks first, and you can turn off **Remove a relation** |

## Portals, language and deployment

| In Pega | What to know |
|---|---|
| Words in a published widget are not translated | The widget's own words go through Pega's localisation: [Translations](publishing-reference.md#translations) |
| To-do and assignment names stay in English on 26.1.1 | People report this as a 26.1.1 problem, fixed in 26.1.2 ([forum topic](https://forums.pega.com/t/13106)). Until then, add the view to your localisation bundle with an override |
| The logo differs between portals | Each portal has its own: **Channels** → the portal → **Configuration → Logo**. The studio's Brand sets the exported app's logo only |
| The addresses of landing pages are out of date (25.1 and newer) | Application Definition → **Advanced → Generate routing table**, then Save |
| Home has no list of followed cases | Pega's Home has App announcements, Pulse, Quick create and To do. Followers is a widget in a case's utilities |
| New properties are missing after you move the app to another server | A product rule takes only what you name. Include the ruleset versions that hold the new properties |
| The DX API shows who changed a record, with names and email addresses | That is what Pega returns. For a demo, turn on [Presentation mode](designing-ai-and-sharing.md#presentation-mode-demos-and-screen-shares) |
