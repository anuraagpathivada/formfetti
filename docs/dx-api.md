# DX API workbench

Try Pega's DX API from the studio: work a case, query a data page, or call any endpoint. You need a
[connection to Pega](getting-started.md#connect-to-pega). Open it with **API** at the bottom, and close it with Esc.

> The workbench calls your real server. Creating a case or sending a change saves it in Pega.

- **Cases:** create a case, open one by its ID, and work its assignments.
- **Data views:** type a data page and click **Run query**. Choose columns, a filter such as `pyStatusWork=Open; Amount>5`, and a page
  size. Then insert the rows as a data table, a list or a chart. The new part stays bound to the data page.
- **API explorer:** call any of the [68 endpoints](dx-api-endpoints.md) and see the status, eTag, headers and timing. Each one has notes
  on how Pega answers. **Copy as cURL** copies the call.

![The DX API workbench, Cases tab: create a case, open one by ID, and Pega's JSON response with its eTag](tutorial/f18-workbench-cases.jpg)

## Pega DX API behaviours worth knowing

For people who call the DX API themselves:

- **Case types:** `GET casetypes/{ID}` and `GET cases/{ID}/history` answer 404. The create form is
  `casetypes/{ID}/actions/Create` (read-only) or the first assignment after `POST cases`. History is the data view
  `D_pyWorkHistory` with `CaseInstanceKey`.
- **Pulse:** posts need the case key in `context`. A `contextID` field is silently ignored. The feed answers
  `{ entryCount, messages }`. Only the poster may delete a message.
- **Participants:** add, update and remove need If-Match. The participant ID is the role ID. The list is in
  `data.content.pyParticipants`.
- **Stages:** `stages/next` is a POST.
- **Recalculate:** takes `calculations: { fields, whens }` and only works for calculated properties (others give 500).
- **Navigation steps:** use the step IDs from `uiResources.navigation`.
- **Attachments:** a File attachment downloads as base64 text.
- **Stale or missing eTags:** these can come back as **403 `Pega_API_021`/`Pega_API_020`** or 400 `ifMatchHeader`, not
  only as 409/412. Read the case again and retry.
- **Locks:** a locked case answers **423** (`Pega_API_031`). It is open in another session. The lock
  ends by itself.

## Data records

Saving a data record through a savable data page is **not** `PATCH data_views/{ID}`: that answers 405 on 26.1, even
for a savable page. Do this instead:

1. `POST data_views/{ID}/views/{viewID}` with `{ dataViewParameters: { pyGUID } }` opens the record in a view (e.g.
   `pyEdit`).
2. `PATCH data/{ID}` with `{ data: { pyGUID, ...changes }, pageInstructions: [] }` saves it.
3. `POST data/{ID}`, `PUT data/{ID}` and `DELETE data/{ID}?dataViewParameters=...` create, replace and delete.

Pega sends **no eTag** for data records. An operator without edit rights on the data class gets **500 "lockInfo is null"**.
