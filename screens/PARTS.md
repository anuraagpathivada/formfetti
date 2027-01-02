<!-- Written by npm run guide:screens from the studio's catalogue. Do not edit. -->

# Parts and themes

Each line: the part, where it comes from, what it is, an example of its text and detail, its
options. Write options as JSON: `{ "columns": 2, "sortable": true, "type": "bar" }`. An option you leave out keeps its usual value.

- **Pega**: Pega's own field or control. Prefer these on a step form.
- **Custom**: drawn by the studio's component. Infinity '26 shows a guardrail warning for each published component.
- **App only**: works in the exported app, not inside Pega.
- **Mockup**: a picture of an idea. It does nothing when published.

## Layout

- `row` (holds parts) **Custom** (Columns): Responsive, equal-width columns. Example text: "Add your supporting text here.". Options: pegaGroup=true|false, pegaGroupCollapsible=true|false, pegaGroupNewScreen=true|false.
- `column` (holds parts) **Custom** (Stack): Arrange content vertically. Example text: "Add your supporting text here.". Options: pegaGroup=true|false, pegaGroupCollapsible=true|false, pegaGroupNewScreen=true|false.
- `card` (holds parts) **Custom** (Card): A surface for related content. Example text: "Add your supporting text here.". Options: target=text, startsClosed=true|false, pegaGroup=true|false, pegaGroupCollapsible=true|false, pegaGroupNewScreen=true|false.
- `conversation` (holds parts) **Custom** (Conversation): Ask the fields inside one at a time, as a chat. Example text: "Hi! A few quick questions, one at a time."; detail: "Assistant". Options: summary=true|false, avatar=true|false.
- `region` **Pega** (Pega region): A slot for fields, views, and widgets. Example text: "Add your supporting text here."; detail: "Fields, views, widgets & insights".
- `spacer` **Custom** (Spacer): Empty space you can resize freely. Example text: "Add your supporting text here.".

## Content

- `heading` **Custom** (Heading): Give your content a clear hierarchy. Example text: "Section heading".
- `text` **Custom** (Text): Supporting copy and descriptions. Example text: "Add your supporting text here.". Takes a `tone`.
- `metric` **Custom** (Metric): Highlight a value and its context. Example text: "1,240"; detail: "Total value". Options: target=text. Takes a `tone`.
- `badge` **Custom** (Status badge): A concise, semantic status. Example text: "Active". Options: tones=text, look=Classic|Dot|Outline. Takes a `tone`.
- `button` **Custom** (Button): Visual action placeholder. Example text: "View details". Options: hold=true|false. Takes a `tone`.
- `divider` **Custom** (Divider): Separate groups of content. Example text: "Add your supporting text here.".
- `hero` **Custom** (Hero banner): Headline, intro and call to action. Example text: "Everything you need, in one place"; detail: "Track your applications, upload documents and talk to us.\nStart an application\nTrack a request". Options: cta=true|false, align=left|center, gradient=true|false, target=text.
- `link` **Custom** (Link): A text link to a page or document (https). Example text: "Read the recipe guidelines"; detail: "https://design.pega.com/". Options: external=true|false.
- `icon` **Custom** (Icon): An icon from the studio set, sized and coloured from the theme. Options: name=star|heart|check|sparkle|home|users|mail|phone|chat|calendar|clock|bell|info|alert|shield|lock|settings|search|file|folder|book|bookmark|image|camera|pin|globe|link|tag|gift|trophy|thumbsup|cart|card|truck|utensils|upload|download|arrow|plus|external|inbox|play, size=12..96, tone=primary|foreground|muted|success|warning|destructive.
- `kbd` **Custom** (Keyboard shortcut): Keys of a shortcut and what it does. Example text: "Ctrl + K"; detail: "Search or run a command".

## Form

- `input` **Pega** (Text input): Single-line text field. Example text: "Full name". Options: type=text|number|currency|percentage|email|phone|url|scan, sensitive=true|false.
- `textarea` **Pega** (Text area): Multi-line text field. Example text: "Notes". Options: voice=true|false, rewrite=true|false.
- `select` **Pega** (Dropdown): Choose one option from a list. Example text: "Account type"; detail: "Current account\nSavings account\nMortgage". Options: dataPageName=text, dataPageParameters=text, keyProperty=text, labelProperty=text.
- `checkbox` **Pega** (Checkbox): Confirm or opt in. Example text: "I agree to the terms and conditions".
- `switch` **Pega** (Switch): Toggle a setting on or off. Example text: "Email notifications".
- `radio` **Pega** (Radio group): Choose one of a few options. Example text: "Contact preference"; detail: "Email\nPhone\nPost". Options: dataPageName=text, dataPageParameters=text, keyProperty=text, labelProperty=text.
- `slider` **Custom** (Slider): Pick a value in a range. Example text: "Loan term". Options: min=-1000..1000, max=1..10000, step=1..1000. Its `value`: default value in %.
- `date` **Pega** (Date): Date picker field. Example text: "Date of birth". Options: type=date|datetime|time.
- `range` **Custom** (Range slider): Pick a minimum and maximum. Example text: "Budget range (£k)". Options: high=-1000..10000, min=-1000..1000, max=1..10000, step=1..1000, upperProperty=text. Its `value`: lower value. Always set `high`.
- `rating` **Custom** (Rating): Star rating input. Example text: "How was your experience?". Options: max=3..10. Its `value`: default stars.
- `fileupload` **Pega** (File upload): Drag-and-drop attachments. Example text: "Supporting documents"; detail: "PDF, PNG or JPG up to 10 MB".
- `tags` **Custom** (Tags input): Multiple values as chips. Example text: "Skills"; detail: "Mortgages\nSavings\nInsurance". Options: removable=true|false, dataPageName=text, dataPageParameters=text, keyProperty=text, labelProperty=text.
- `togglegroup` **Custom** (Toggle group): Segmented single choice. Example text: "View"; detail: "Day\nWeek\nMonth". Options: dataPageName=text, dataPageParameters=text, keyProperty=text, labelProperty=text.
- `multiselect` **Pega** (Multi-select): Search and choose several (chips); a list Data Reference in Pega. Example text: "Paired recipes"; detail: "Lemon drizzle cake\nThai green curry\nRustic sourdough\nGarden salad". Options: keyProperty=text, labelProperty=text.
- `checkboxgroup` **Pega** (Checkbox group): Tick several options; a list Data Reference in Pega. Example text: "Dietary needs"; detail: "Vegetarian\nVegan\nGluten free\nNut free". Options: keyProperty=text, labelProperty=text.
- `richtext` **Pega** (Rich text editor): Formatted text: bold, italic, lists, links; Pega's Rich text editor. Example text: "Method"; detail: "Whisk the eggs and sugar until pale.\n- Fold in the flour\n- Bake for 25 minutes". Options: toolbar=basic|full, rows=3..20.
- `userref` **Pega** (User reference): Pick a person (search box or drop-down); Pega's User reference. Example text: "Reviewer"; detail: "Priya Shah|priya.shah\nMarco Rossi|marco.rossi\nAiko Tanaka|aiko.tanaka". Options: display=search|dropdown, dataPage=text, labelProperty=text, keyProperty=text.
- `location` **Pega** (Location): An address or place, with a map link and the current location; Pega's Location. Example text: "Pickup location"; detail: "221B Baker Street, London". Options: map=true|false, current=true|false.
- `reference` **Pega** (Reference): Pick one record or case (drop-down, combobox or table); Pega's single Data reference. Example text: "Recipe collection"; detail: "Weeknight dinners|COL-1|12 recipes\nBaking basics|COL-2|8 recipes\nSummer salads|COL-3|5 recipes". Options: display=dropdown|combobox|table, dataPage=text, labelProperty=text, keyProperty=text, columns=text.
- `timer` **Custom** (Timer): Handling timer: start, hold, stop; saves the seconds. Example text: "Call handling time". Options: warnAt=0..600, alertAt=0..600.
- `signature` **Custom** (Signature): Draw a signature; attached to the case. Example text: "Customer signature".
- `ranking` **Custom** (Ranking): Drag options into order; saves the order. Example text: "Rank what matters most"; detail: "Price\nTaste\nPreparation time\nHealthiness". Options: dataPageName=text, labelProperty=text.

## Data display

- `tabs` **Custom** (Tabs): Switch between related views. Example text: "Overview"; detail: "Overview\nDocuments\nHistory".
- `accordion` **Custom** (Accordion): Expandable sections. Example text: "Show the content of each section here."; detail: "Eligibility\nRequired documents\nNext steps".
- `table` **Custom** (Static table): Rows you type only (older designs). Table does this and more. Example text: "Recent cases"; detail: "Case, Status, Owner\nC-1024, Open, Alex Morgan\nC-1025, Resolved, Sam Lee\nC-1026, Pending, Priya Shah".
- `avatar` **Custom** (Avatar): A person with initials and a role. Example text: "Alex Morgan"; detail: "Relationship manager". Options: target=text, photoProperty=text, look=Classic|Square|Ring.
- `timeline` **Custom** (Timeline): Case history or steps. Example text: "Case history"; detail: "Case created | 2 days ago\nDocuments verified | Yesterday\nAwaiting approval | Today". Options: look=Classic|Cards|Compact.
- `datatable` **Custom** (Table): Typed rows, rows from a Pega data page, or an editable page list of the case; search, sort, paging, selection. Example text: "Open cases"; detail: "Case ID, Customer, Status, Amount, Updated\nC-1024, Alex Morgan, Open, £1200, Today\nC-1025, Sam Lee, Resolved, £860, Yesterday\nC-1026, Priya Shah, Pending, £4300, 2 days ago\nC-1027, Jordan Blake, Rejected, £300, 3 days ago\nC-1028, Chen Wu, Open, £2150, 4 days ago\nC-1029, Maria Lopez, Pending, £740, 5 days ago". Options: search=true|false, sortable=true|false, pageSize=5|10|25|all, density=normal|compact|comfortable, striped=true|false, bordered=true|false, selectable=true|false, actions=true|false, exportCsv=true|false, statusBadges=true|false, cellTones=text, cellIcons=true|false, stickyHeader=true|false, groupBy=text.
- `tree` **Custom** (Tree view): Nested items and folders. Example text: "Documents"; detail: "Applications\n> Home loan L-20431\n>> Passport.pdf\n>> Payslip-April.pdf\n> Credit card C-1102\nPolicies\n> Lending policy 2026". Options: icons=true|false, expanded=true|false.
- `sentiment` **Custom** (Sentiment): Customer sentiment as a bar or a face. Example text: "Customer sentiment"; detail: "From the last 5 interactions". Options: look=bar|face.
- `counter` **Custom** (Counter badge): A label with a count (unread, waiting items). Example text: "Waiting for you". Options: tone=primary|destructive|muted. Its `value`: count.
- `fieldgroups` **Custom** (Field group list): Repeating groups of fields (items of a list). Example text: "Ingredients"; detail: "Flour | Quantity: 250 g; Unit: grams; Optional: No\nLemon | Quantity: 2; Unit: pieces; Optional: No". Options: columns=1..4.
- `selecteditems` **Custom** (Selected items): The items chosen in a list or table, with Clear all. Example text: "selected"; detail: "Lemon ricotta pasta\nThai green curry\nRustic sourdough". Options: clear=true|false, keyProperty=text.
- `countdown` **Custom** (SLA countdown): Time left to a goal or deadline, amber then red. Example text: "Time to resolve"; detail: "+2h". Options: warnHours=0..720.

## Feedback

- `alert` **Custom** (Alert): Important message or banner. Example text: "Heads up!"; detail: "Please review the information before you submit.". Options: tones=text, look=Classic|Soft|Side bar. Takes a `tone`.
- `progress` **Custom** (Progress): Show completion of a task. Example text: "Application progress". Options: stageProgress=true|false. Its `value`: value in %.
- `skeleton` **Custom** (Skeleton): Loading placeholder. Example text: "Loading content". Options: lines=1..8, avatar=true|false.
- `empty` **Custom** (Empty state): Nothing here yet message. Example text: "No cases yet"; detail: "When cases are assigned to you, they will appear here.". Options: action=true|false, emptyWhen=text.
- `confirmation` **Custom** (Confirmation): Success screen after the last step, with what happens next. Example text: "Recipe submitted"; detail: "Thanks! We have your recipe and will check it within one working day.\nA reviewer checks the ingredients and photos\nYou get an email when it is approved\nApproved recipes appear in the collection". Options: next=true|false.
- `errorstate` **Custom** (Error state): Something went wrong, with a retry. Example text: "We could not load your cases"; detail: "Check your connection and try again. If it keeps happening, contact support.". Options: retry=true|false.
- `dialog` **Custom** (Dialog): A modal or confirm dialog: title, message, actions. Example text: "Discard changes?"; detail: "Your changes to this recipe are not saved yet.\nDiscard|Keep editing". Options: variant=modal|confirm, danger=true|false.
- `toast` **Custom** (Toast): A short notification with an optional Undo. Example text: "Recipe saved"; detail: "Lemon drizzle cake is in your collection". Options: tone=success|info|warning|error, action=true|false, show=always|action|failure.
- `popover` **Custom** (Popover): Information popover, glimpse (hover card) or form popover. Example text: "About estimated cost"; detail: "Worked out from the ingredient prices this week.\nTaxes and delivery are not included.". Options: variant=information|glimpse|form.

## Charts & data

- `chart` **Custom** (Chart): Bar, line, area, pie or donut chart. Example text: "Cases per month"; detail: "Jan, 42\nFeb, 58\nMar, 51\nApr, 74\nMay, 66\nJun, 89". Options: type=bar|horizontal|line|area|pie|donut|pareto|bubble, legend=true|false, grid=true|false, values=true|false.
- `gauge` **Custom** (Speedometer): Needle gauge with a numeric scale and coloured bands. Example text: "Risk score"; detail: "points". Options: reading=0..1000, max=1..1000, reverse=true|false, ticks=true|false, showValue=true|false. Always set `reading`.
- `stat` **Custom** (KPI card): Value with trend and sparkline. Example text: "£48,250"; detail: "Monthly revenue". Options: trend=up|down|flat, sparkline=true|false, look=Classic|Accent bar|Big number. Its `value`: change in %.
- `list` **Custom** (List): Items with avatars and sub-text. Example text: "Team members"; detail: "Alex Morgan | Relationship manager\nSam Lee | Underwriter\nPriya Shah | Case worker". Options: dividers=true|false, avatars=true|false, chevrons=true|false, look=Classic|Cards|Compact.
- `kanban` **Custom** (Kanban): Work grouped into columns. Example text: "Work board"; detail: "To do: Verify identity, Request payslips\nIn progress: Credit check\nDone: Application received, Welcome call".
- `calendar` **Custom** (Calendar): Month view with events. Example text: "June 2026"; detail: "3 | Case review\n12 | Customer call\n24 | Payment due".
- `progressring` **Custom** (Progress ring): Circular completion indicator. Example text: "Profile complete". Options: size=64..240, label=true|false, stageProgress=true|false, look=Classic|Thick|Half. Its `value`: value in %.
- `filters` **Custom** (Promoted filters): Filter chips above a table or list (older designs). Tables and lists filter themselves: Data section → Filter boxes. Example text: "Filter"; detail: "Status: Open\nCuisine\nDifficulty\nCreated".

## Media

- `carousel` **Custom** (Carousel): Rotating slides or promotions. Example text: "Featured offers"; detail: "Switch and save | 5.1% fixed for 2 years\nCashback card | 1% back on everything\nTravel insurance | Cover from £19 a year". Options: arrows=true|false, dots=true|false, autoplay=true|false.
- `image` **Custom** (Image): Picture from an https address or an uploaded image. Example text: "Product image". Options: aspect=16/9|4/3|1/1|21/9, fit=cover|contain, rounded=true|false.
- `map` **Custom** (Map): Location pin (offline or OpenStreetMap). Example text: "Branch location"; detail: "51.5072, -0.1276". Options: zoom=3..18, live=true|false.
- `video` **Custom** (Video): Video player or placeholder. Example text: "Product walkthrough". Options: controls=true|false.
- `lightbox` **Custom** (Lightbox): A large image with thumbnails to step through. Example text: "Recipe photos"; detail: "Finished dish\nIngredients\nPreparation step". Options: from=design|attachments, files=pictures|pictures and PDFs, opens=in a window|in the page.

## Navigation

- `breadcrumb` **Custom** (Breadcrumb): Where you are in the app. Example text: "Breadcrumb"; detail: "Home\nCustomers\nAlex Morgan". Options: from=fixed|hierarchy, look=Classic|Pills|Slashes.
- `pagination` **Custom** (Pagination): Move between pages (older designs). Tables and lists page themselves: Data section → Rows per page. Example text: "Pagination". Options: pages=1..99.
- `stepper` **Custom** (Stepper): Multi-step process indicator. Example text: "Application steps"; detail: "Details\nDocuments\nReview\nSubmit". Options: orientation=horizontal|vertical, from=fixed|stages|property, positionProperty=text, look=Classic|Dots|Progress bar. Its `value`: current step.
- `search` **Custom** (Search bar): Global or list search. Example text: "Search"; detail: "Search cases, customers…". Options: look=Classic|Pill|Underline.
- `quicklinks` **Custom** (Quick links): Grid of shortcut tiles for portals. Example text: "Quick links"; detail: "New application | Start a loan, card or account\nMy requests | Track everything in progress\nDocuments | Upload and view your files\nMessages | Talk to your advisor\nPayments | Make or schedule a payment\nHelp centre | Guides and FAQs". Options: columns=2|3|4, icons=true|false.
- `appnav` **App only** (App navigation): The exported app's menu: start one in Add → App shells. Example text: "My app"; detail: "My work | work\nMy cases | cases\nNew case | create". Options: layout=side|top, look=panel|card, icons=true|false, signout=true|false. Its `value`: current item.
- `menubutton` **Custom** (Menu button): A button that opens a menu of actions. Example text: "Actions"; detail: "Edit details\nAdd a note\nAssign to me\nClose case". Options: open=true|false, variant=secondary|primary|ghost.

## Pega widgets

- `casesummary` **Custom** (Case summary): Case header: ID, status, urgency and key fields. Example text: "Home loan application | L-20431 | Pending approval | 30"; detail: "Customer | Alex Morgan\nLoan amount | £250,000\nTerm | 25 years\nCreated | 12 May 2026\nOwner | Sam Lee\nSLA | Due tomorrow". Options: status=true|false, priority=true|false, columns=2|3|4.
- `stages` **Custom** (Case stages): Case life cycle stages (chevrons). Example text: "Case stages"; detail: "Intake\nVerification\nUnderwriting\nApproval\nResolution". Options: labels=true|false. Its `value`: current stage.
- `todo` **Custom** (To do): Assignments waiting for the user (worklist). Example text: "My work"; detail: "Verify identity documents | L-20431 · Home loan | Today\nReview credit report | L-20419 · Home loan | Tomorrow\nApprove exception | C-1027 · Complaint | Overdue". Options: due=true|false, go=true|false.
- `pulse` **Custom** (Pulse): Case conversation feed with @mentions. Example text: "Pulse"; detail: "Sam Lee | @Priya can you check the payslip dates? | 2h ago\nPriya Shah | Done — both payslips are within 3 months. | 1h ago". Options: composer=true|false, likes=true|false.
- `attachments` **Custom** (Attachments): Case files with add and download. Example text: "Attachments"; detail: "Passport.pdf | 1.2 MB | Alex Morgan\nPayslip-April.pdf | 340 KB | Alex Morgan\nValuation-report.docx | 2.4 MB | Sam Lee". Options: add=true|false, view=list|grid.
- `details` **Custom** (Details): Read-only label/value pairs (Details template). Example text: "Customer details"; detail: "Full name | Alex Morgan\nDate of birth | 14 Feb 1988\nEmail | alex.morgan@example.com\nPhone | 07700 900123\nAddress | 10 High Street, London\nCustomer since | 2019". Options: columns=1|2|3, dividers=true|false, edit=true|false.
- `relatedcases` **Custom** (Related cases): Cases linked to this one, each opening its case; relate another by ID. Example text: "Related cases"; detail: "RC-1042 | Lemon drizzle cake | Resolved-Completed\nRS-1007 | Share: Sunday roast | Pending-Review". Options: add=true|false, status=true|false, remove=true|false.
- `stakeholders` **Custom** (Stakeholders): People involved in the case and their roles. Example text: "Stakeholders"; detail: "Priya Shah | Case owner | priya@example.com\nSam Lee | Reviewer | sam@example.com\nAlex Morgan | Customer | alex@example.com". Options: contact=true|false, add=true|false.
- `casehierarchy` **Custom** (Case hierarchy): Parent and child cases as a tree. Example text: "Case hierarchy"; detail: "RC-12 | Recipe collection | Open\n  RC-13 | Lemon drizzle cake | Resolved\n  RC-14 | Thai green curry | In review\n    RC-15 | Photo check | Pending". Options: status=true|false.
- `articles` **Custom** (Knowledge articles): Help articles with search. Example text: "Knowledge"; detail: "Writing a great recipe | Clear steps, exact amounts and a photo of every stage | Updated 2 days ago\nAllergen labelling | Which allergens to declare and how | Updated last week\nPhoto guidelines | Light, framing and file sizes | Updated last month". Options: search=true|false, summary=true|false.
- `guidance` **Custom** (Next best action): Suggested actions with confidence (Pega guidance). Example text: "Next best action"; detail: "Offer the recipe of the month | Customer cooked 3 Italian recipes this month | 92%\nSuggest a cooking class | Rated two recipes as hard | 71%". Options: confidence=true|false, actions=true|false.
- `interaction` **Custom** (Interaction summary): Customer service: what the interaction was about. Example text: "Interaction summary"; detail: "Reason | Recipe will not save\nChannel | Chat\nSentiment | Neutral\nNext step | Follow-up email in 2 days".
- `callpop` **Custom** (Call pop): Customer service: an incoming call to accept. Example text: "Priya Shah"; detail: "+44 20 7946 0958\nAsking about a shared recipe\nVerified customer".
- `mailcompose` **Mockup** (Compose email): Customer service: an email being written. Example text: "Your recipe is published"; detail: "priya@example.com\nHi Priya,\nYour lemon drizzle cake is now in the collection. Thank you for sharing it.\nThe Recipe team".
- `aicoach` **Mockup** (GenAI Coach): AI suggestions with a prompt box. Example text: "GenAI Coach"; detail: "The recipe has no cooking time: ask for it before approving.\nTwo ingredients have no quantity.\nA similar recipe exists: RC-41 Lemon tart.". Options: prompt=true|false.
- `casepreview` **Custom** (Case preview): A side panel previewing a case: title, status, key facts, Open and Assign. Example text: "Lemon ricotta pasta|RC-4012|Pending review"; detail: "Cuisine|Italian\nCooking time|25 minutes\nAuthor|Priya Shah\nUpdated|2 hours ago". Options: actions=true|false, panel=true|false.
- `inlineedit` **Custom** (Inline edit): Values with a pencil that opens a small form to change them in place (Pega's InlineEdit, Infinity 26.1.0+). Example text: "Cooking details"; detail: "Cuisine | Italian | .CuisineType\nServings | 4 | .Servings\nCooking time | 25 minutes | .CookingTime". Options: editing=true|false.
- `classification` **Custom** (Classification marking): Marks content as Confidential, Secret… with bars above and below (Pega's ClassificationMarking, Infinity 26.1.0+). Example text: "Confidential"; detail: "Internal recipe costing: share only inside the kitchen team.\nSupplier prices change every quarter.". Options: tone=red|amber|green|blue|grey.
- `relatedcontent` **Custom** (Related content): Main content with a collapsible side panel of related items (Pega's RelatedContentPanel, Infinity 26.1.2+). Example text: "Lemon ricotta pasta|A bright weeknight pasta with lemon zest and ricotta.|Serves 4 · 25 minutes"; detail: "Thai green curry|Same cuisine group\nRustic sourdough|Often served together\nRecipe costing sheet|Updated last week". Options: collapsed=true|false, related=text.

## Themes

- `constellation`: Constellation
- `neutral`: Neutral
- `ocean`: Ocean
- `forest`: Forest
- `rose`: Rose
- `cosmos`: Pega Cosmos
- `indigo`: Indigo
- `teal`: Teal
- `sunset`: Sunset
- `amber`: Amber
- `grape`: Grape
- `slate`: Slate
- `banking`: Banking
- `healthcare`: Healthcare
- `contrast`: High contrast
- `midnight`: Midnight, dark
- `nord`: Nord, dark
- `dusk`: Dusk, dark
- `carbon-dark`: Graphite, dark
- `emerald-night`: Emerald night, dark

## Options that take text

- `target` (When clicked), such as `case:{.RelatedCaseID}`: Optional: makes the whole card clickable. Type one of: a web address (https://…) to open a page · action:ActionID to open one of the case's actions · case:CaseID or case:{.Property} to open a case. Only for a card with no fields or buttons inside. Works in Pega and Run in Pega; the exported app on a Pega backend opens pages, cases and case actions (an action's form as a page of the app).
- `tones` (Tones by value), such as `Approved=success, Rejected=urgent`: For a badge or alert bound to a case property: value=tone pairs, comma separated.
- `dataPageName` (Choices from a data page), such as `D_…`: a list data page whose records are the choices (Pega, Run in Pega and the exported app on a Pega backend).
- `dataPageParameters` (Data page parameters), such as `{"Category": "Dessert"}`: the data page's parameters as a JSON object of fixed values (text, numbers or null), e.g. {"Category": "Dessert"}.
- `keyProperty` (Choice value property): Saved under the field's property, e.g. pyID
- `labelProperty` (Choice label property): Shown for each choice, e.g. pyLabel
- `photoProperty` (Photo property): a property holding the person's photo as an https address; Pega and the exported app show it (else the initials).
- `cellTones` (Cell colours), such as `Status: Approved=success, Rejected=urgent; Amount: >1000=warn`: Per column: the column header, a colon, then value=tone pairs; a semicolon starts the next column (tones: success, warn, urgent, pending, info). A value matches the cell text exactly (any case); >, <, >= and <= compare plain numbers (1,500 counts as 1500). Matching cells show as coloured badges.
- `groupBy` (Group rows by column), such as `Status`: A column header; rows are grouped under its values, as in a grouped table in Pega.
- `positionProperty` (Position property): With "property": a number property of the case holding the current step (1 = first), e.g. CurrentStep
- `upperProperty` (Upper value property): A second number property for the upper end (the lower end uses the Pega property above).
- `emptyWhen` (Shown when this list is empty), such as `.Orders or D_OrderList`: a page list property of the case (.Orders), or the data page of a list or table in this design (D_…).
- `related` (Related heading), such as `Related`: The heading of the side panel.
- `dataPage` (Operators data page), such as `D_…`: a data page listing operators; exported apps on a Pega backend load it live.
- `columns` (Table columns), such as `Cuisine, Servings`: Display as table: up to 8 properties shown as columns
