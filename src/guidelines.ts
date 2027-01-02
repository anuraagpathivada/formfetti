import { interactionLabels } from './interaction.ts';
/**
 * Pega guideline checker: pure, data-driven checks of a studio design against Pega Constellation
 * guidance (binding, layout, accessibility, content and data). No UI; the Checks panel consumes it.
 */
import { chatFields, chatKinds, chatNodes } from './chat.ts';
import { normalizeStyle, parseGradient } from './style.ts';
import { READABLE_SHADE, contrastOnPicture, looseOnPicture, pictureBehind, textOnPicture, withPicture } from './picture-background.ts';
import { UNSLOP_DOCS, gradientKind, hasEmoji, hasExclamation, hasTrailingPeriod, hypeWord, isGreeting, isStickerBadge, withoutEmoji, withoutExclamation } from './ai-look.ts';
import { actionKinds, defaultSource, filterKinds, isBindable, isTableKind, pagedKinds, parseParameters, roles } from './data-source.ts';
import type { BindableKind } from './data-source.ts';
import { RULE_OP_LABELS, clauseHolds, conditionClauses, opNeedsValue, ruleProperties, whenRuleName } from './rules.ts';
import type { FieldRules } from './rules.ts';
import { lookOf } from './rich.ts';
import { DESIGN_WIDTH, clickTargetOf, convertFormToGrid, formCanvas, freeWidth, catalogue, createNode, fieldKinds, findNode, flatten, isContainer, isRich, libraryInfo, libraryOf, lines, parentOf, parseDesign, propertyName, removeNode, updateNode } from './studio.ts';
import { placeholdersIn } from './pega-catalog.ts';
import { MAX_RECORD_DEPTH, casePlaceholders, isRecordLayout, parseSample, plainPlaceholders, recordChain, recordForbidden, recordReferences, recordScopes, recordValueAt } from './record-source.ts';
import type { Design, Kind, StudioNode, UsedFor } from './studio.ts';
import { opensInOf } from './studio.ts';
import { dxDecision, dxFieldKinds } from './pega-dx.ts';
import { choiceParts, defaultOptions, tableData } from './rich.ts';
import { hidesTyping } from './field-types.ts';
import { templateDraws, unmetRequirements } from './pega-requirements.ts';
import { pegaSupport } from './pega-support.ts';
import { isBoundDisplay } from './pega-bound-display.ts';
import { displayAsFieldKinds, embeddedFieldKinds, pegaFieldKinds } from './pega-fields.ts';
import { pegaFontProblems } from './pega-theme.ts';
import { knownA11yIssues } from './pega-a11y-known.ts';
import { readableOn, resolveTheme } from './themes.ts';
import type { ThemeToken } from './themes.ts';
import { contrastRatio, findFreeSpot, fitInside, overlaps } from './editing.ts';
import { PEGA_SURFACES } from './pega-surfaces.ts';
import { keptColoursOf, readablePlan } from './readable-colours.ts';
import type { ColourFix } from './readable-colours.ts';
import type { Box } from './editing.ts';
import { humanise } from './humanise.ts';
import { choiceSourceOf } from './widgets.ts';
import { closeLaterSections, laterSections, neverCloses } from './closed-sections.ts';
import { groupIntoSections, needsScreens, screensOf, sectionGroups, sectionName, sectionTarget, splitIntoScreens } from './form-sections.ts';
/** A condition that always holds: empty or filled in, of one property. How "read-only in Pega" is stored (alwaysCondition
 *  in flow.ts): it does not depend on what is typed, so no check about a rule's own value applies. */
export function alwaysHolds(condition: FieldRules['readOnly']): boolean {
  if (!condition || typeof condition !== 'object' || !('match' in condition) || condition.match !== 'any') return false;
  const clauses = conditionClauses(condition);
  return clauses.some(clause => clause.op === 'empty' && clauses.some(other => other.op === 'filled' && other.property === clause.property));
}

export { humanise };

export type Severity = 'error' | 'warning' | 'info';
export type RuleCategory = 'Pega binding' | 'Constellation layout' | 'Accessibility' | 'Content' | 'Data' | 'Looks AI-made';
export interface Autofix { label: string; apply: (design: Design) => Design }
export interface Issue {
  /** Stable identifier: rule + node id (+ a qualifier for design-level issues with several findings). */
  id: string;
  rule: string;
  severity: Severity;
  /** The node the issue belongs to; the root id for design-level issues. */
  nodeId: string;
  /** Every node a combined issue speaks for (nodeId is the first): a selection keeps it when any is inside. */
  nodeIds?: string[];
  title: string;
  /** Why it matters in Pega. */
  message: string;
  /** What to do, concretely. */
  fix: string;
  autofix?: Autofix;
  docs?: string;
}
export interface RuleInfo { id: string; severity: Severity; title: string; description: string; category: RuleCategory }
export interface CheckOptions {
  /** Resolved theme colours (token → hex); defaults to resolveTheme(design.theme). */
  colors?: Record<string, string>;
  /** Rule ids to skip. */
  disabled?: string[];
  /**
   * Measured layout on the desktop page, in design px: rendered size of free-canvas items and the content width
   * of free canvases. Without it, declared sizes are used (w or 240, height or 80; root canvas = DESIGN_WIDTH).
   */
  layout?: { sizes?: Record<string, { w: number; h: number }>; widths?: Record<string, number> };
  /** What the design is for (publish-kinds.ts usedForOf); the used-for rules run only when it is set. */
  usedFor?: UsedFor;
  /** True in the publish gates: adds checks that only matter when publishing (a step form's unbound fields). */
  atPublish?: boolean;
  /** The exact Infinity patch of the connected server (pega.ts patchOf): components needing a newer one are reported. */
  pegaPatch?: string;
  /** Property paths of the connected application (pega-catalog), without the dot: `{.Property}` placeholders not in
   *  it are reported. Left out when the studio is not connected (nothing to compare with). */
  knownProperties?: string[];
  /** The form's Publishing mode (PublishTemplate). Left out: "pega", the recommended one (as partLevel assumes). */
  fieldsMode?: 'pega' | 'editable' | 'snapshot';
  /** Data pages of the connected application (pega-catalog): a record layout's mode is checked against their type. */
  dataPages?: { id: string; structure: string; parameters: string[]; queryable?: boolean }[];
  /** The most characters Pega keeps per property path (pega-catalog `maxLength`), when the studio is connected. */
  propertyLengths?: Record<string, number>;
  /** Names of the case steps (flows) that show this design. Pega titles every step form with the step's name, so a
   *  heading with the same words shows twice, and the step needs no heading of its own. */
  stepNames?: string[];
  /** How the design's template looks in Pega (its last publish, publish-kinds publishedLook; RedesignCaseType's choice):
   *  'design' keeps the design's own colours, so the rule 'pega-dark-mode' checks them against Pega's other mode. Left
   *  out or 'theme': the template follows the app's Pega theme and the rule stays quiet. */
  look?: 'theme' | 'design';
  /** The last publish with the design's own colours corrected them for Pega's light and dark mode (publish record
   *  keepOwnColours, readable-colours.ts): the rule 'pega-dark-mode' then reports only the colours the person kept
   *  ("Use my colour anyway"). False or left out: a publish from before the correction, every failing colour counts. */
  lookAdjusted?: boolean;
}

export const rules: RuleInfo[] = [
  { id: 'property-length', severity: 'warning', category: 'Pega binding', title: 'The value may not fit the property', description: 'A ranking writes every item\'s label, one per line, and tags write every tag, into one text property; rich text saves HTML (a pasted picture inside it) and a text area takes free text. Pega keeps a limited number of characters in a single-line text property (256 on Infinity 26.1) and refuses the whole Submit when the value is longer (seen live with a ranking of 100 recipe names). Bind it to a paragraph property, which has no such limit, or keep the list short.' },
  { id: 'sensitive-field', severity: 'info', category: 'Pega binding', title: 'Hidden on the screen only', description: 'Hide what is typed draws dots over the value; a screen reader still reads it out. Pega still saves it as typed and sends it to everyone who may open the case. To protect it, give the property an access control policy in Pega: Pega then masks it on the server (Pega docs: Masking the values of sensitive properties).' },
  { id: 'field-label', severity: 'error', category: 'Pega binding', title: 'Field has no label', description: 'Every field needs a visible label; Pega uses it as the field label and for screen readers. A placeholder is not a label.' },
  { id: 'property-name', severity: 'error', category: 'Pega binding', title: 'Invalid property name', description: 'Property names must start with a letter, use only letters, digits and underscores (dots separate embedded pages), be at most 64 characters per segment and not start with px, py or pz.' },
  { id: 'duplicate-property', severity: 'warning', category: 'Pega binding', title: 'Fields share a property', description: 'Two fields bound to the same property overwrite each other. Error when the fields are different kinds, warning when they are the same kind.' },
  { id: 'choice-options', severity: 'error', category: 'Pega binding', title: 'Choice field has no options', description: 'Dropdowns, radio buttons and toggle groups need at least one option.' },
  { id: 'choice-option-values', severity: 'error', category: 'Pega binding', title: 'Choice options to fix', description: 'Each fixed option must be a label or label|value, with both parts filled in, and option values must be unique. Pega\'s property needs a label and a value for every option; unique values are the studio\'s own rule, so each choice saves a value of its own. Set up does not create a choice field until its options pass.' },
  { id: 'radio-many-options', severity: 'warning', category: 'Pega binding', title: 'Too many radio buttons', description: 'Radio buttons suit up to five options; use a dropdown for longer lists.' },
  { id: 'input-format', severity: 'info', category: 'Pega binding', title: 'Pega can format this as people type', description: "On Infinity '26 an Input Format rule on the property (App Studio: Data model → the field → Input format) inserts separators while people type in fields Pega draws. Seen live on 26.1.1 with a dash: Pega saved the value without it, so a check that includes the separators would refuse the saved value: drop them from the check if you add the format. The studio cannot create the rule (Pega's authoring tool does not create Input Formats): make it in App Studio." },
  { id: 'operator-rule-app-only', severity: 'warning', category: 'Pega binding', title: 'Rule on the signed-in person works in the exported app only', description: 'A condition on OperatorID (the signed-in person\'s access group, operator ID or work group) is read by the exported app. Pega\'s step data does not carry it, so published to Pega the condition never holds. It only shapes what the app draws: what a person may open or do is set by Pega\'s access groups and roles.' },
  { id: 'part-style-app-only', severity: 'info', category: 'Pega binding', title: 'Style shows outside Pega only', description: 'A part in a style other than Pega\'s look is drawn that way in the studio and the exported app. A template published to Pega, Run in Pega and the Pega preview draw it in Pega\'s look.' },
  { id: 'select-few-options', severity: 'info', category: 'Pega binding', title: 'Dropdown with few options', description: 'A dropdown with one or two options hides choices that could be shown directly as radio buttons or a toggle.' },
  { id: 'library-unsupported', severity: 'info', category: 'Pega binding', title: 'Library has no such component', description: 'The component is set to a library (for example Pega) that has no equivalent, so it renders with shadcn styling, including in the Pega runner.' },
  { id: 'free-overlap', severity: 'warning', category: 'Constellation layout', title: 'Components overlap', description: 'Two components on a free canvas cover each other, so one hides part of the other.' },
  { id: 'free-offpage', severity: 'warning', category: 'Constellation layout', title: 'Component extends past the page', description: 'Part of the component is beyond the right edge of the desktop page, so the whole free canvas falls back to a stacked layout.' },
  { id: 'free-layout-fields', severity: 'warning', category: 'Constellation layout', title: 'Fields on a free canvas', description: 'Constellation views use responsive templates; absolute positions are not preserved in Pega views.' },
  { id: 'too-many-columns', severity: 'warning', category: 'Constellation layout', title: 'More than three columns of fields', description: 'Pega form templates support one to three columns.' },
  { id: 'three-columns', severity: 'info', category: 'Constellation layout', title: 'Three columns of fields', description: "Pega's design system advises one or two columns for forms: three columns are hard to scan and squeeze inputs (design.pega.com, Forms)." },
  { id: 'side-by-side-tall', severity: 'info', category: 'Constellation layout', title: 'Tall input beside other fields', description: "Text areas, radio buttons and checkbox groups change height; side by side with other fields they leave gaps and break the reading order. Pega's design system keeps them on their own row (design.pega.com, Forms)." },
  { id: 'too-many-fields', severity: 'warning', category: 'Constellation layout', title: 'Long form', description: 'More than 15 fields in one view; split it into steps or sections.' },
  { id: 'long-step-closed', severity: 'info', category: 'Constellation layout', title: 'Long step, every section open', description: 'A step with more than 24 fields on one screen, drawn in cards. Sections after the first can start closed; what is closed stays in the form, and a field that needs correcting opens its section.' },
  { id: 'starts-closed-not', severity: 'info', category: 'Constellation layout', title: 'Section cannot start closed', description: '"Starts closed" needs a card with a heading as its first part. A Pega group always opens expanded, and the only card of a screen is the whole form.' },
  { id: 'long-step-screens', severity: 'warning', category: 'Constellation layout', title: 'Still a long screen', description: "The fields are in sections, but every section is on one screen: Pega opens each group expanded (there is no 'start folded' setting on Infinity 26.1.1), so the step is as long as before. Pega's way is a multi-step form: the step's sections over several screens with Next and Previous." },
  { id: 'crowded-container', severity: 'info', category: 'Constellation layout', title: 'Crowded section', description: 'More than 8 fields in one container; group related fields.' },
  { id: 'deep-nesting', severity: 'warning', category: 'Constellation layout', title: 'Deeply nested layout', description: 'Layouts nested more than four levels deep are hard to rebuild with Constellation templates.' },
  { id: 'fixed-height', severity: 'info', category: 'Constellation layout', title: 'Fixed container height', description: 'Constellation sizes regions to their content; fixed heights are not carried over.' },
  { id: 'custom-buttons', severity: 'warning', category: 'Constellation layout', title: 'Custom button in a form', description: 'Constellation renders the assignment actions (Submit, Back, Cancel, Save for later) automatically; buttons inside a view do not submit.' },
  { id: 'colour-overrides', severity: 'info', category: 'Constellation layout', title: 'Per-component colours', description: 'Pega applies the Cosmos theme; per-component colours do not carry over to App Studio views.' },
  { id: 'field-rules', severity: 'warning', category: 'Pega binding', title: 'Rule reads a field that is not here', description: 'A shown/required/read-only rule reads a property that no field on this screen fills in. It works only when the case already has that value (Run in Pega, published forms); in Preview and the exported apps the condition never changes.' },
  { id: 'condition-nested', severity: 'info', category: 'Pega binding', title: 'Condition on a property two pages deep', description: "App Studio's Condition Builder cannot pick a property two or more page levels deep (Pega known issue, Infinity 24.1.2 to 26.1.1). Set up writes such a condition into the view and Pega evaluates it, but editing that condition later in App Studio's visual editor may lose it. Pega's recommended alternative: a top-level property that mirrors the value, set by a data transform." },
  { id: 'pega-a11y-known', severity: 'info', category: 'Accessibility', title: "Pega's own control has a known accessibility issue", description: "A part of the design becomes one of Pega's own controls (its table, date field, rich text editor or text area), and Pega lists a known accessibility issue for that control on this version (Pega's support articles, its Constellation conformance report and accessibility release notes). The studio cannot change Pega's control: the note says what Pega states and the workaround, if any." },
  { id: 'test-id-unique', severity: 'warning', category: 'Pega binding', title: 'Two fields with the same test ID', description: "Automated UI tests find a field by its data-testid. Pega's own fields take the label as their Test ID (\"<label>:<type>:control\"), the template's drawn fields take the property, so two fields with the same label or property get the same test ID and a Playwright locator finds both (Pega support doc: missing or non-unique test IDs in Constellation). Give one a different label, or a Test ID in its gear in App Studio." },
  { id: 'when-rule-25', severity: 'info', category: 'Pega binding', title: 'When rule on Pega 25.1', description: "On Pega Infinity 25.1, When rules that hide, require or lock a field are reported unreliable when the view opens in a modal (a case action, a list's modal) or the field sits in an embedded table (forums.pega.com, 25.1.2): Pega works out a When rule on the server, a Condition in the browser. On a normal step they work. Where the logic fits a Condition, a Condition avoids it." },
  { id: 'warn-message', severity: 'error', category: 'Pega binding', title: 'Warning without a message', description: '"Warn when" shows a message under the field while its condition holds and never stops Submit (Pega \'25 and newer: the field\'s Show field input warning). Without a message there is nothing to show, and Pega needs one.' },
  { id: 'warn-pega-25', severity: 'info', category: 'Pega binding', title: "Field warnings need Pega '25", description: "Pega documents field warnings (Show field input warning, \"Adding form messages to a field\") from Infinity '25; '24.2 has no such setting. On an older server Pega's own field shows no warning, and Set up's change is not understood." },
  { id: 'when-rule-unsent', severity: 'warning', category: 'Pega binding', title: 'When rule no field uses', description: 'Pega sends a When rule\'s result with a step only when a field of the step\'s view uses that When rule. A part that is not a field (heading, text, layout…) can follow a When rule only if a field on the same step uses it too: Set up in Pega puts it on that field.' },
  { id: 'label-dynamic-text', severity: 'info', category: 'Pega binding', title: "A value in Pega's field label", description: "In Pega fields mode a label is Pega's own and shows as written. Pega shows a case value in a label through Dynamic Text (\"Configuring Dynamic Text\", from '25: the field's Value type → Source from Library, then pick the rule under Custom field label; values go in with Insert field)." },
  { id: 'hide-not-security', severity: 'info', category: 'Pega binding', title: 'Hiding is not access control', description: "A rule that hides a button only changes what people see. Pega's Security FAQ says to secure data and actions with ABAC and RBAC policies (for assignments: a property on the case read by the canPerform Access When rule)." },
  { id: 'form-refresh', severity: 'info', category: 'Pega binding', title: 'Form refresh is a Pega setting', description: "\"When this field changes, refresh the form\" runs a data transform in Pega while the form is open (the flow action's form refresh conditions). It works once the flow action has that condition: Set up in Pega adds it (the data transform must already exist), or add it in App Studio. Preview, the exported app and the canvas do not run it." },
  { id: 'reload-on-case-unbound', severity: 'info', category: 'Pega binding', title: 'Reload switch without a data page', description: '"Reload when the case moves on" reloads a part that reads a Pega data page. The part reads none, so the switch does nothing until a data page is chosen.' },
  { id: 'placeholder', severity: 'warning', category: 'Pega binding', title: 'Placeholder text', description: 'Pega design system: placeholders should never be used. They fail contrast, disappear while typing and look like a pre-filled value; use the label and short helper text.' },
  { id: 'one-primary', severity: 'warning', category: 'Constellation layout', title: 'More than one primary button', description: 'Pega design system: show one primary action at a time, on the right; other actions are secondary.' },
  { id: 'conversation', severity: 'info', category: 'Constellation layout', title: 'Conversation layout', description: 'A conversation asks fields one at a time. Pega has no such pattern (it prefers multi-step forms and progressive disclosure); it publishes as part of a custom FORM template. Best for short, customer-facing intake.' },
  { id: 'unverified-in-pega', severity: 'info', category: 'Pega binding', title: 'Not proven live in Pega yet', description: 'The component is built and tested offline, but nobody has seen it working live in Pega yet (for example a part that needs a newer Pega patch than the test server). Check it in Pega after publishing.' },
  { id: 'picture-in-pega', severity: 'info', category: 'Pega binding', title: 'A picture in Pega', description: 'The component is drawn as designed in Pega but does not work there yet (no clicks, sample content), or it is a mockup of a Pega product the studio does not connect to. Warning when publishing.' },
  { id: 'pega-version', severity: 'error', category: 'Pega binding', title: 'Needs a newer Pega version', description: 'The component uses something Pega added to Cosmos in a later Infinity patch than the one picked under Connect to Pega; it would not build or work on that server.' },
  { id: 'used-for-widget-inputs', severity: 'error', category: 'Pega binding', title: 'Inputs on page content', description: 'A widget or app page does not save what people type: Pega saves values only from a step form. Move the inputs to a step form, or set Used for to Step form.' },
  { id: 'used-for-field-shape', severity: 'error', category: 'Pega binding', title: 'Not a single field', description: 'A design used as a single field must hold exactly one field of a kind Pega has a field type for (text, number, currency, date and so on).' },
  { id: 'used-for-step-unbound', severity: 'error', category: 'Pega binding', title: 'Field without a Pega property', description: 'Every field on a step form needs a Pega property, here or in the template settings in App Studio; without one it publishes unbound and saves nothing. Checked when you publish.' },
  { id: 'used-for-widget-width', severity: 'warning', category: 'Constellation layout', title: 'Too wide for the Utilities panel', description: 'On the case page, Pega gives a widget in Utilities 368 px. A table with more than 3 columns or a board scrolls sideways there. Fine in a tab or on a landing page.' },
  { id: 'checkbox-in-grid', severity: 'warning', category: 'Constellation layout', title: 'Checkbox between fields', description: "A checkbox or switch in a row of 2 or 3 columns sits beside a taller field and leaves a gap. Pega's Default form gives it a row of its own; the fix moves it below the row's fields." },
  { id: 'heading-repeats-step', severity: 'warning', category: 'Constellation layout', title: 'Heading repeats the step name', description: "Pega titles every step form with the step's name. A heading with the same words shows the title twice; remove it or make it add something." },
  { id: 'pega-font', severity: 'warning', category: 'Constellation layout', title: 'Font Pega does not ship', description: 'This design goes into Pega but uses a font Pega does not ship, so Pega\'s own screens around it (and a Pega theme made from it) show another font. Use a font Pega ships.' },
  { id: 'used-for-step-grid', severity: 'info', category: 'Constellation layout', title: 'Step form on a free canvas', description: "Pega forms are laid out on a grid (one to three columns). A form on a free canvas publishes as a custom, absolutely positioned template, so Pega's form layout and field widths do not apply. Converting keeps every component and can be undone." },
  { id: 'modal-confirmation', severity: 'warning', category: 'Constellation layout', title: 'Confirmation in a modal', description: "A screen that opens in a modal is a case action (such as Edit details). After Submit, Pega closes the modal and shows a short success message; it shows no confirmation screen there (seen live on Pega 26.1.1: with the case type's confirmation view on, a step ended on it, while the Edit details modal closed with only a 'Successfully submitted!' message). A Confirmation part on this screen is never seen after Submit." },
  { id: 'modal-not-step', severity: 'info', category: 'Pega binding', title: 'Opens in a modal, but not a step form', description: 'Opens in: Modal is for a form that Pega opens as a case action. This design is used as something else, so the setting is ignored: Set up and the modal checks treat it as a page.' },
  { id: 'used-for-step-empty', severity: 'info', category: 'Pega binding', title: 'Step form without fields', description: 'This step form has no fields, so it only shows information. That is fine for a review or confirmation step.' },
  { id: 'conversation-field', severity: 'warning', category: 'Pega binding', title: 'Field a conversation cannot ask', description: 'Tags and ranges are not asked in a conversation; they are left out of it.' },
  { id: 'custom-widget', severity: 'info', category: 'Constellation layout', title: 'Custom component', description: 'Components without an out-of-the-box Constellation equivalent publish as custom DX widgets or need native region content.' },
  { id: 'region-name', severity: 'warning', category: 'Constellation layout', title: 'Unnamed region', description: 'Regions become named slots in the Pega template; without a name authors cannot tell them apart.' },
  { id: 'contrast', severity: 'warning', category: 'Accessibility', title: 'Low text contrast', description: 'Text must meet WCAG 2.1 AA contrast: 4.5:1, or 3:1 for headings.' },
  { id: 'picture-text', severity: 'warning', category: 'Accessibility', title: 'Hard to read on a picture', description: 'Text on a background picture must be readable whatever the picture shows: darken the picture and use white text. Put everything but headings and text in a plain card.' },
  { id: 'pega-dark-mode', severity: 'warning', category: 'Accessibility', title: "Unreadable in the portal's other mode", description: "The template keeps the design's own colours (Look in Pega: \"Keep the design's own colours\"), but Pega's portal can switch between light and dark mode. Text the design draws on Pega's page, field borders and Pega's own fields inside the design's cards then meet colours they were not made for (seen live on 26.1.1 in dark mode: the design's text at 1.4:1, fields without a visible edge at 1:1, Pega's white field text on the design's white card). Compared with Pega's documented surfaces (Cosmos base light, Aries 2023 Dark). A publish with the design's own colours now uses the nearest readable shade of each such colour (switching with the portal's mode where one shade cannot serve both), so this rule lists only what is left: colours kept with \"Use my colour anyway\", or a template published before that correction. Publish with \"Follow the app's Pega theme\" so the template takes the portal's colours in both modes." },
  { id: 'theme-contrast', severity: 'warning', category: 'Accessibility', title: 'Low theme contrast', description: 'Theme text and background pairs must meet WCAG 2.1 AA contrast (4.5:1).' },
  { id: 'image-alt', severity: 'warning', category: 'Accessibility', title: 'Image without alternative text', description: 'Images need alternative text for screen readers.' },
  { id: 'no-heading', severity: 'info', category: 'Accessibility', title: 'No heading', description: 'Headings give the view structure for screen reader and keyboard users.' },
  { id: 'heading-level', severity: 'info', category: 'Accessibility', title: 'Heading level', description: 'One page title, then sections, then subsections, with none skipped. In Pega the step or widget already has a title, so a design there starts at Section.' },
  { id: 'label-instruction', severity: 'info', category: 'Content', title: 'Label written as an instruction', description: "Pega's text guidelines name a field with a noun (\"Date of birth\"), not an instruction (\"Enter your date of birth\"); the instruction goes in helper text." },
  { id: 'tooltip-help', severity: 'info', category: 'Content', title: 'Field help in a tooltip', description: "Pega keeps tooltips for icon-only buttons. Help for a field belongs in its helper text or More information (ⓘ), which touch and screen-reader users can reach." },
  { id: 'long-label', severity: 'warning', category: 'Content', title: 'Long label', description: 'Field labels over 40 characters are hard to scan; keep labels short and move guidance to helper text.' },
  { id: 'generic-button', severity: 'info', category: 'Content', title: 'Generic button text', description: 'Button text should say what happens, not "Click here" or "OK".' },
  { id: 'all-caps-label', severity: 'info', category: 'Content', title: 'Label in capitals', description: 'Labels in capitals are harder to read; Pega uses sentence case.' },
  { id: 'writing-ampersand', severity: 'info', category: 'Content', title: '"&" instead of "and"', description: 'Pega\'s writing guidelines spell out "and" in labels, headings and buttons.' },
  { id: 'writing-title-case', severity: 'info', category: 'Content', title: 'Title Case text', description: 'Pega uses sentence case for headings, tabs, buttons and labels.' },
  { id: 'writing-plural-s', severity: 'info', category: 'Content', title: '"(s)" in text', description: 'Pega\'s writing guidelines avoid "(s)"; use the plural.' },
  { id: 'writing-filler', severity: 'info', category: 'Content', title: 'Filler word in a label', description: 'Labels name the field; "Please", "Select" or "Choose" belong in helper text, if anywhere.' },
  { id: 'tabs-count', severity: 'warning', category: 'Constellation layout', title: 'More than 7 tabs', description: 'Pega keeps tabs to seven or fewer; more are hard to scan, and they overflow on narrow screens.' },
  { id: 'tabs-nested', severity: 'warning', category: 'Constellation layout', title: 'Tabs inside tabs', description: 'Pega does not nest tabs: a second row of tabs is hard to follow, for screen reader users most of all.' },
  { id: 'switch-in-form', severity: 'info', category: 'Pega binding', title: 'Switch in a form', description: 'Pega draws a Boolean as a checkbox in forms; switches are for settings that apply at once.' },
  { id: 'uppercase-style', severity: 'info', category: 'Accessibility', title: 'Capitals style (not recommended in Pega)', description: 'Buttons or badges set in capitals are read out letter by letter by some screen readers; Pega avoids them.' },
  { id: 'pega-group-mixed', severity: 'warning', category: 'Pega binding', title: 'Not a Pega group', description: 'A layout set to "Make it a Pega group" can hold only fields: Pega\'s Group holds fields. With other parts inside, the template draws it.' },
    { id: 'rule-reads-below', severity: 'warning', category: 'Pega binding', title: 'Condition reads a field below', description: 'Conditions run top to bottom: a part should depend only on fields above it. A condition on a field below (or on the part itself) asks for something the user has not reached yet.' },
  { id: 'rule-value-separator', severity: 'warning', category: 'Pega binding', title: 'Number with separators in a condition', description: 'A number written with thousands separators (1,000 or 1.000) is not a number to Pega or the studio: the condition compares it as text, so "at least 1,000" gives wrong answers. In some languages 1.000 means one thousand, in others one.' },
  { id: 'rule-value-equals', severity: 'warning', category: 'Pega binding', title: 'Condition value with "="', description: 'Pega rewrites the first "=" in a condition to "==", even inside the value, so the condition means something else in Pega.' },
  { id: 'rule-never-holds', severity: 'warning', category: 'Pega binding', title: 'Condition no choice can meet', description: 'A part of a condition on a property filled only by dropdowns, radio buttons or toggle groups with fixed choices, that none of the listed choices (nor leaving it empty) makes true: e.g. "is more than 5" on choices that are not numbers or ISO dates, or "is" with a label instead of the stored value. With only these choices it is never true.' },
  { id: 'check-not-text', severity: 'warning', category: 'Pega binding', title: 'Text check on a value that is not text', description: 'Length and pattern checks read the value as text. A checkbox or switch holds true / false (a pattern can block Submit when it is left unticked), a date is written in one format (a length check always passes or always fails), and a list of choices is checked as one joined text, so such a check does not check what it seems to.' },
  { id: 'rule-on-list', severity: 'warning', category: 'Pega binding', title: 'Condition on a list', description: 'Pega\'s conditions have no list operators: any condition on a list of choices (is, is not, contains, is filled in…) gives the same answer whatever is chosen.' },
  { id: 'pega-field-rules-setup', severity: 'info', category: 'Pega binding', title: 'Rules wait for Set up in Pega', description: 'With Publishing mode "Pega fields", Pega draws the field and applies only what its view and the flow action\'s validate rule hold. The design\'s "required when", "read-only when" and value checks on such a field do nothing in Pega until Set up in Pega writes them there; "shown when" is applied by the template. Warning when publishing.' },
  { id: 'rule-targets', severity: 'info', category: 'Pega binding', title: 'Where its rules apply', description: 'The studio evaluates a rule the same way everywhere, but not every target applies every rule: a When rule only where Pega sends its result, rules on a Pega field only once Set up writes them into Pega, and a condition on a property no field fills never changes in Preview and the exported apps. This line says where the part\'s rules apply and where not.' },
  { id: 'unknown-placeholder', severity: 'warning', category: 'Data', title: 'Property not found in Pega', description: 'A {.Property} placeholder in text names a property the connected application does not report. Pega shows it as nothing until the property exists and has a value.' },
  { id: 'record-source', severity: 'error', category: 'Data', title: 'Record source incomplete', description: 'A layout showing a record needs a data page, valid JSON parameters and a valid sample record.' },
  { id: 'record-content', severity: 'error', category: 'Data', title: 'Part not allowed in a record layout', description: 'A layout showing a record holds display parts (headings, text, metrics, badges, alerts, pictures) and data parts only: no fields, Pega regions, Pega groups, case widgets, conversations or free canvases.' },
  { id: 'record-nesting', severity: 'error', category: 'Data', title: 'Record layouts nested too deep', description: 'A repeat inside a repeat multiplies the queries (rows × rows × parts), and record layouts nest at most two deep.' },
  { id: 'record-reference', severity: 'error', category: 'Data', title: '@R outside a record layout', description: '"@R .Property" reads the record of the record layout around a part; outside one there is no record and the part waits forever.' },
  { id: 'record-placeholder', severity: 'warning', category: 'Data', title: 'Property not in the sample record', description: 'Inside a record layout {.Property} reads the record. A property the sample record lacks may not be on the record either: Pega shows nothing for it.' },
  { id: 'record-behaviour', severity: 'info', category: 'Data', title: 'What a record layout does where it ships', description: 'A repeat stacks its copies one under another; a published record layout makes a form template (not a landing page or a widget); the React SDK and blueprint exports draw it without loading its record.' },
  { id: 'record-case-reads', severity: 'warning', category: 'Data', title: 'Reads the case inside a record layout', description: 'A bound hero or alert fills {.Property} in its words from the case, and so does a "When clicked" target: inside a record layout they do not read the record.' },
  { id: 'record-mode', severity: 'warning', category: 'Data', title: 'Record mode and data page type differ', description: 'One record needs a page data page; one per row needs a list data page.' },
  { id: 'data-binding', severity: 'warning', category: 'Data', title: 'Data binding incomplete', description: 'A data-bound component needs a data page, valid parameters and mapped properties.' },
  { id: 'row-case-key', severity: 'info', category: 'Data', title: 'Rows open their case by its key', description: 'A row that opens its case, or runs a case action on it, needs the case key (pzInsKey) in each row. When the data page\'s report has no pzInsKey column, the row has only the case ID.' },
  { id: 'sample-data', severity: 'info', category: 'Data', title: 'Sample data', description: 'Tables, charts, lists and KPIs show static sample data until bound to a data page.' },
  { id: 'table-columns', severity: 'warning', category: 'Data', title: 'Inconsistent table columns', description: 'Every table row should have as many cells as the header row.' },
  // Looks AI-made (src/ai-look.ts; adapted from unslop by Damir Sokolovsky, CC BY 4.0).
  { id: 'look-emoji', severity: 'warning', category: 'Looks AI-made', title: 'Emoji in interface text', description: 'Emoji in headings, labels, buttons and badges are the clearest sign of a generated screen, and screen readers read them out by name. Use words, or an icon component.' },
  { id: 'look-exclamation', severity: 'info', category: 'Looks AI-made', title: 'Exclamation mark', description: 'Interface text states things calmly; exclamation marks read as shouting.' },
  { id: 'look-hype', severity: 'info', category: 'Looks AI-made', title: 'Hype word', description: 'Words like seamless, supercharge, unlock or magic say nothing about what the screen does. Say what it does, with its own nouns.' },
  { id: 'look-greeting', severity: 'info', category: 'Looks AI-made', title: 'Greeting as a headline', description: 'A greeting ("Welcome back!") takes the place of a title. Name the page or the case instead.' },
  { id: 'look-caps-heading', severity: 'info', category: 'Looks AI-made', title: 'Heading or badge in capitals', description: 'Capitals with wide spacing are a template habit and harder to read. Use sentence case.' },
  { id: 'look-trailing-period', severity: 'info', category: 'Looks AI-made', title: 'Period after a short label', description: 'Headings, buttons, badges and labels end without a period; only paragraphs keep theirs.' },
  { id: 'look-sticker-badge', severity: 'info', category: 'Looks AI-made', title: 'Marketing badge', description: 'PRO, New or Beta badges on everything turn the screen into an advert. Keep one only where it means something.' },
  { id: 'look-hue-gradient', severity: 'info', category: 'Looks AI-made', title: 'Colour-to-colour gradient', description: 'Gradients from one hue to another, purple to blue above all, are the most common generated look. Use one surface colour; a gradient only as a small tone shift inside one colour.' },
  { id: 'look-gradients', severity: 'info', category: 'Looks AI-made', title: 'Gradients everywhere', description: 'When many surfaces carry a gradient nothing stands out. Keep colour for the one or two things that matter.' },
  { id: 'look-effects', severity: 'info', category: 'Looks AI-made', title: 'Glass, glow and mesh together', description: 'Frosted glass, mesh glows and gradient buttons at once make every surface compete. Depth comes from quiet surfaces and hairlines.' },
  { id: 'look-glow', severity: 'info', category: 'Looks AI-made', title: 'Glow on hover', description: 'Coloured glows are decoration, not feedback. A small lift or a surface change on hover is enough.' },
  { id: 'look-entrances', severity: 'info', category: 'Looks AI-made', title: 'Many entrance animations', description: 'Components flying in from different directions slow people down. Use one short entrance for the whole screen, or none.' },
  { id: 'look-off-grid', severity: 'info', category: 'Looks AI-made', title: 'Spacing off the grid', description: 'Padding, gaps and margins that are not steps of one grid give the screen an uneven rhythm.' },
  { id: 'look-sparklines', severity: 'info', category: 'Looks AI-made', title: 'A sparkline on every KPI', description: 'Mini charts on every number make the row busy. Show the number, its label and its change; keep a chart where the trend matters.' },
];
const ruleOrder = new Map(rules.map((rule, index) => [rule.id, index]));
const ruleInfo = (id: string) => rules.find(rule => rule.id === id)!;

const LABEL_MAX = 40;
const SEGMENT_MAX = 64;
const FORM_MAX_FIELDS = 15;
const CONTAINER_MAX_FIELDS = 8;
const MAX_DEPTH = 4;
const MAX_COLUMNS = 3;
const MAX_RADIO = 5;
const RESERVED = /^p[xyz]/i;
const WCAG_CONTRAST = 'https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html';
const WCAG_NON_TEXT = 'https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html';

/** Choice fields whose options are one per line in `detail`. */
const choiceKinds: ReadonlySet<string> = new Set(['select', 'radio', 'togglegroup', 'multiselect', 'checkboxgroup']);
/** Kinds whose fixed options Pega refuses when a label/value is empty or a value repeats: select, radio, toggle group
 *  and tags parse them with fixedChoices (src/pega-fields.ts). Multi-select and checkbox group split "label|value"
 *  loosely in src/widgets.ts choicesOf, so an empty value there is not an error. */
const fixedChoiceKinds: ReadonlySet<string> = new Set(['select', 'radio', 'togglegroup', 'tags']);
/** Static data visuals that should be bound to a data page, with the Pega way to do it. */
const dataKinds: Record<string, string> = {
  datatable: 'a List view or Table sourced from a data page',
  table: 'a List view or Table sourced from a data page',
  chart: 'an Insight (chart) on a data page',
  list: 'a List view sourced from a data page',
  stat: 'an Insight or a calculated property in a Details view',
};
/**
 * Studio look-alikes of components Pega Constellation already provides for every case or portal.
 * Keyed by kind name (string) so the table survives kinds being added or renamed in studio.ts.
 */
const ootbBuiltIn: Record<string, string> = {
  stakeholders: 'the Stakeholders (participants) widget of the case',
  casehierarchy: 'the case hierarchy Pega shows for parent and child cases',
  confirmation: 'the confirmation Pega shows after the last step',
  timeline: 'the case history Pega records automatically',
  casesummary: 'the case summary region of the case view',
  stages: 'the case lifecycle stages Pega shows at the top of every case',
  todo: 'the To do widget, which lists the user\'s assignments',
  pulse: 'the Pulse utility for case conversations',
  attachments: 'the Attachments utility',
  details: 'a Details view (one, two or three column)',
  relatedcases: 'the Related cases widget',
};
/** Out-of-the-box Constellation alternatives, where one exists. */
const ootbAlternatives: Record<string, string> = {
  fileupload: 'an Attachment field or the Attachments utility',
  stepper: 'case stages and a multi-step form',
  breadcrumb: 'the portal header and case navigation Pega provides',
  pagination: 'List views, which paginate automatically',
  search: 'the portal search or List view filters',
  skeleton: 'Pega\'s own loading states',
  empty: 'the empty state List views show automatically',
};

const kindLabel = (kind: Kind) => catalogue.find(item => item.kind === kind)?.label ?? kind;
const isField = (node: StudioNode) => fieldKinds.has(node.kind);
/** Inputs whose height changes with their content or options (design.pega.com Forms: keep them on their own row). */
const TALL_KINDS: ReadonlySet<string> = new Set(['textarea', 'radio', 'checkboxgroup', 'richtext']);
/** A label that starts with an instruction verb ("Enter your…", "Please select…"). */
const INSTRUCTION = /^(please\s+)?(enter|select|choose|provide|specify|fill in|upload|write|tell us)\s+\w/i;
const hasField = (node: StudioNode) => flatten(node).some(item => item !== node && isField(item));
const label = (node: StudioNode) => node.text.trim();
const quote = (text: string) => `“${text.length > 48 ? `${text.slice(0, 45)}…` : text}”`;
/** How a message names a part: its words, or for a layout (row, stack, card, free canvas: they show no text of their own,
 *  only the "Add your supporting text here." default) its name. */
const nameOf = (node: StudioNode) => {
  if (isContainer(node) && node.kind !== 'conversation') return node.name.trim() ? quote(node.name.trim()) : kindLabel(node.kind);
  return label(node) ? quote(label(node)) : kindLabel(node.kind);
};

/** Applies a node patch, returning the design unchanged when the node no longer exists. */
const patchNode = (id: string, patch: Partial<StudioNode>) => (design: Design): Design =>
  findNode(design.root, id) ? { ...design, root: updateNode(design.root, id, patch) } : design;
/** Applies a node patch only while `still` holds for the current node, so stale autofixes are harmless. */
const patchIf = (id: string, still: (node: StudioNode, design: Design) => boolean, patch: Partial<StudioNode> | ((node: StudioNode, design: Design) => Partial<StudioNode>)) => (design: Design): Design => {
  const node = findNode(design.root, id);
  if (!node || !still(node, design)) return design;
  return { ...design, root: updateNode(design.root, id, typeof patch === 'function' ? patch(node, design) : patch) };
};
/** Replaces a node (any fields, including kind and children). */
const replaceNode = (id: string, change: (node: StudioNode) => StudioNode) => (design: Design): Design => {
  const visit = (node: StudioNode): StudioNode => node.id === id ? change(node) : { ...node, children: node.children.map(visit) };
  return findNode(design.root, id) ? { ...design, root: visit(design.root) } : design;
};

/** The table or list a retired part belongs to: a bound one (it has a data source) of the given kinds, in the same
 *  layout first (nearest by position), else the first in the design. */
function partFor(design: Design, node: StudioNode, kinds: ReadonlySet<string>): StudioNode | undefined {
  const fits = (item: StudioNode) => kinds.has(item.kind) && item.kind !== 'search' && !!item.source;
  const parent = parentOf(design.root, node.id);
  const at = parent ? parent.children.findIndex(child => child.id === node.id) : -1;
  const near = parent ? parent.children.map((child, index) => ({ child, distance: Math.abs(index - at) })).filter(({ child }) => fits(child)).sort((a, b) => a.distance - b.distance)[0]?.child : undefined;
  return near ?? flatten(design.root).find(fits);
}
/** The filter boxes a promoted-filters part stands for on its table: the table's columns whose name or heading a chip
 *  names ("Status: Open" → Status); none named: its first column. At most six (the setting's limit). */
export function filterBoxesFor(chips: string, table: StudioNode): string[] {
  const source = table.source!;
  const words = (text: string) => text.toLowerCase().replace(/^\./, '').replace(/[^a-z0-9]/g, '');
  const named = lines(chips).map(line => words(line.split(':')[0] ?? ''));
  const columns = source.fields.map((field, index) => ({ field: field.replace(/^\./, ''), names: [words(field), words(field.split('.').pop() ?? ''), words(source.labels?.[index] ?? '')].filter(Boolean) }));
  const picked = columns.filter(column => column.names.some(name => named.includes(name))).map(column => column.field);
  return (picked.length ? picked : columns.slice(0, 1).map(column => column.field)).slice(0, 6);
}
/** Review A6: a retired part (Pagination, Promoted filters) turned into the setting that replaced it on its table or
 *  list (Data section → Rows per page / Filter boxes), then removed; with no bound table or list, only removed. The app menu
 *  in a design that goes into Pega: removed (Pega's portal has its own navigation). Stale fixes change nothing. */
function retiredFix(node: StudioNode, design: Design, usedFor?: UsedFor): Autofix | undefined {
  const gone = (current: Design) => ({ ...current, root: removeNode(current.root, node.id) });
  const still = (current: Design) => findNode(current.root, node.id)?.kind === node.kind;
  if (node.kind === 'pagination' || node.kind === 'filters') {
    const paging = node.kind === 'pagination';
    const target = partFor(design, node, paging ? pagedKinds : filterKinds);
    if (!target) return { label: `Remove the ${paging ? 'pagination' : 'promoted filters'} (no bound table or list to ${paging ? 'page' : 'filter'})`, apply: current => (still(current) ? gone(current) : current) };
    const name = target.name || target.text || kindLabel(target.kind);
    const boxes = paging ? [] : filterBoxesFor(node.detail, target);
    return {
      label: paging ? `Page ${name} instead (Rows per page ${target.source!.pageSize || 10})` : `Filter boxes on ${name} instead (${boxes.join(', ')})`,
      apply: current => {
        const table = findNode(current.root, target.id);
        if (!still(current) || !table?.source) return current;
        const source = paging ? { ...table.source, pageSize: table.source.pageSize || 10 } : { ...table.source, filters: [...new Set([...(table.source.filters ?? []), ...boxes])].slice(0, 6) };
        return gone({ ...current, root: updateNode(current.root, target.id, { source }) });
      },
    };
  }
  if (node.kind === 'appnav' && usedFor && usedFor !== 'page') return { label: "Remove the app menu (Pega's portal has its own navigation)", apply: current => (still(current) ? gone(current) : current) };
  return undefined;
}

/** "Customer.FirstName" → "First name". */

/** Problems with a Pega property reference, or [] when valid. */
export function propertyProblems(property: string): string[] {
  const problems: string[] = [];
  const segments = property.split('.');
  if (segments.some(segment => !segment)) problems.push('has an empty segment (check for leading, trailing or double dots)');
  for (const segment of segments.filter(Boolean)) {
    if (!/^[A-Za-z]/.test(segment)) problems.push(`“${segment}” must start with a letter`);
    if (/[^A-Za-z0-9_]/.test(segment)) problems.push(`“${segment}” may only contain letters, digits and underscores`);
    if (segment.length > SEGMENT_MAX) problems.push(`“${segment.slice(0, 20)}…” is longer than ${SEGMENT_MAX} characters`);
    if (RESERVED.test(segment)) problems.push(`“${segment}” starts with ${segment.slice(0, 2)}, which Pega reserves for its own properties`);
  }
  return problems;
}

/** Turns any text into a valid Pega property reference (dots kept as embedded page separators). */
export function sanitiseProperty(property: string): string {
  const segment = (raw: string) => {
    const kept = raw.replace(/[^A-Za-z0-9_]/g, '');
    let value = kept.replace(/^[^A-Za-z]+/, '');
    if (value !== kept) value = value.charAt(0).toUpperCase() + value.slice(1);
    if (RESERVED.test(value)) {
      const rest = value.slice(2).replace(/^[^A-Za-z]+/, '');
      value = /^[A-Z]/.test(rest) ? rest : `Prop${value[0].toUpperCase()}${value.slice(1)}`;
    }
    return value.slice(0, SEGMENT_MAX);
  };
  const segments = property.split('.').map(segment).filter(Boolean);
  // parseDesign caps the whole reference at 121 characters; keep the leaf property when too long.
  while (segments.length > 1 && segments.join('.').length > 121) segments.shift();
  return segments.join('.').slice(0, 121) || 'Field';
}

/** A property name not used by any other field in the design (case-insensitive). */
function uniqueProperty(design: Design, base: string, exceptId: string): string {
  const used = new Set(flatten(design.root).filter(item => isField(item) && item.id !== exceptId).map(item => propertyName(item).toLowerCase()));
  const stem = sanitiseProperty(base).slice(0, SEGMENT_MAX - 3);
  for (let n = 2; ; n++) if (!used.has(`${stem}${n}`.toLowerCase())) return `${stem}${n}`;
}

const buttonVariant = (node: StudioNode) => node.variant || (node.tone === 'neutral' ? 'outline' : node.tone === 'red' ? 'destructive' : 'default');
const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
const isAllCaps = (text: string) => {
  const letters = text.replace(/[^A-Za-z]/g, '');
  return letters.length > 4 && /\s/.test(text.trim()) && text === text.toUpperCase();
};
const GENERIC_BUTTON = /^(click here|click|here|ok|okay|go|button|more|read more|learn more|link)$/i;

/** Kinds that draw no text of their own, so text contrast is not checked on them. */
const nonTextKinds: ReadonlySet<string> = new Set(['spacer', 'divider', 'skeleton', 'image', 'video', 'map', 'progress']);

interface Ctx {
  layout: NonNullable<CheckOptions['layout']>;
  design: Design;
  nodes: StudioNode[];
  colors: Record<string, string>;
  /** What the design is for (CheckOptions.usedFor). */
  usedFor?: UsedFor;
  /** The connected server's exact patch (CheckOptions.pegaPatch). */
  pegaPatch?: string;
  /** Data pages of the connected application (CheckOptions.dataPages). */
  dataPages?: CheckOptions['dataPages'];
  /** CheckOptions.stepNames. */
  stepNames?: string[];
  add: (issue: Omit<Issue, 'id' | 'severity' | 'title'> & { severity?: Severity; title?: string; key?: string }) => void;
}

/** A check pattern of fixed shape (digit or letter runs of a set length with literal separators), e.g. ^\d{3}-\d{4}$. */
export const fixedShapePattern = (pattern: string): boolean =>
  /\{\d+\}/.test(pattern) && /^\^?(?:\\d\{\d+\}|\[(?:A-Z|a-z|A-Za-z|0-9)\]\{\d+\}|\\[-/.() ]|[-/ ])+\$?$/.test(pattern) && /\\[-/.() ]|[-/ ]/.test(pattern);

/**
 * A fixed-shape check pattern (fixedShapePattern) as Pega's Input Format pattern, or '' when it cannot be written
 * exactly. Pega's syntax (the Input Format form's own text, read live on 26.1.1, 2026-12-21): 0 a digit, * any character,
 * a a lowercase letter, A an uppercase letter, [ ] optional characters, { } fixed text. So \d{n} and [0-9]{n} give n
 * zeros, [A-Z]{n} n "A", [a-z]{n} n "a", and each single separator one {x} (e.g. ^[A-Z]{2}-\d{3}$ → AA{-}000, the shape
 * the live probe saved). Refused until proven live: two or more separators in a row (one {…} of several characters; the
 * probe saved only a one-character group). Refused always: [A-Za-z] (no exact Pega mark; * is wider), a run of length 0.
 * Letter case: the kept check is case-sensitive on the server too (pxContainsViaRegex's third argument does not ignore
 * case, seen live); whether Pega's "A" / "a" marks accept exactly the letters [A-Z] /
 * [a-z] do (e.g. accented letters) is unconfirmed. The studio's own bound (not Pega's): at most 256 characters.
 */
export function inputFormatOf(pattern: string): string {
  if (!fixedShapePattern(pattern)) return '';
  const body = pattern.replace(/^\^/, '').replace(/\$$/, '');
  const token = /\\d\{(\d+)\}|\[(A-Z|a-z|A-Za-z|0-9)\]\{(\d+)\}|\\([-/.() ])|([-/ ])/y;
  const marks: Record<string, string> = { '0-9': '0', 'A-Z': 'A', 'a-z': 'a' };
  let out = '', literal = '';
  for (let index = 0; index < body.length;) {
    token.lastIndex = index;
    const match = token.exec(body);
    if (!match) return '';
    index = token.lastIndex;
    const separator = match[4] ?? match[5];
    if (separator !== undefined) { if (literal) return ''; literal = separator; continue; }
    const count = Number(match[1] ?? match[3]);
    const mark = marks[match[1] !== undefined ? '0-9' : match[2]];
    if (!mark || !Number.isSafeInteger(count) || count < 1) return '';
    if (literal) { out += `{${literal}}`; literal = ''; }
    out += mark.repeat(Math.min(count, 257));
    if (out.length > 256) return '';
  }
  if (literal) out += `{${literal}}`;
  return out.length > 256 ? '' : out;
}

/** The check without its fixed separators (what Pega saves once an Input Format is on the field, live 2026-12-21):
 *  only separators outside [...] are dropped, escaped or not (inputFormatOf accepts only those shapes). */
export function withoutSeparators(pattern: string): string {
  let out = '', inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (inClass) { out += char; if (char === ']') inClass = false; continue; }
    if (char === '[') { inClass = true; out += char; continue; }
    if (char === '\\') { const next = pattern[i + 1] ?? ''; i++; if (!'-/.() '.includes(next) || !next) out += char + next; continue; }
    if ('-/ '.includes(char)) continue;
    out += char;
  }
  return out;
}

function checkBinding(ctx: Ctx) {
  const { nodes, add } = ctx;
  const fields = nodes.filter(isField);
  // C11: on a connected '26 server, a fixed-shape pattern check can get Pega's Input Format too (shown as people type).
  // Live on 26.1.1 (2026-12-21, RC-34007, Pega's own text input with pattern AA{-}000): typing AB123 showed AB-123,
  // lowercase letters were refused as typed, and Pega SAVED AB123 (no separator). Pega's create-rule refuses
  // Rule-UI-Format, so the studio cannot make it: the note gives the App Studio steps.
  if (ctx.pegaPatch?.startsWith('26.')) for (const node of fields) {
    const pattern = (node.rules as { check?: { pattern?: string } } | undefined)?.check?.pattern;
    if (!node.property || !pattern || !fixedShapePattern(pattern)) continue;
    const format = inputFormatOf(pattern);
    const manual = `App Studio → Data model → ${node.property} → Display and validation → Input format → create an Input Format rule (User Interface category) for this shape${format ? ` (pattern ${format})` : ''} → Save.`;
    const bare = withoutSeparators(pattern);
    add({ rule: 'input-format', nodeId: node.id, message: `${label(node) || 'This field'} has a fixed shape (${pattern}). Pega '26 can show the separators as people type with an Input Format rule on .${node.property}, on fields Pega draws itself. Seen live with a dash (typed AB-123, saved AB123): Pega saves the value without the separators, so if you add the format, change this check to ${bare}, or it would refuse the saved value.`, fix: manual });
  }
  for (const node of fields) {
    if (!label(node)) {
      const text = node.property ? humanise(node.property) || kindLabel(node.kind) : kindLabel(node.kind);
      add({
        rule: 'field-label', nodeId: node.id,
        message: `This ${kindLabel(node.kind).toLowerCase()} has no label${node.detail.trim() && !choiceKinds.has(node.kind) ? '; the placeholder text disappears as soon as someone types, so it cannot replace a label' : ''}. Pega shows the label above the field and screen readers announce it.`,
        fix: 'Give the field a short, visible label in Basics → Field label.',
        autofix: { label: `Label it “${text}”`, apply: patchIf(node.id, item => !label(item), { text }) },
      });
    }
    const property = propertyName(node);
    // A single reference saves the record's key under its page, the way Pega binds it: ".RecipeCollection.pyGUID".
    // That last part is Pega's own key property, so only the page path is checked.
    const checked = node.kind === 'reference' && /\.(pyGUID|pzInsKey|pyID|pyUserIdentifier)$/.test(property) ? property.replace(/\.[^.]+$/, '') : property;
    // A property the designer named on purpose with Pega's prefix (pyNote, pyDescription) is one of Pega's own: binding to
    // it is fine, and the studio never creates properties. Only a name derived from the label must avoid the prefix.
    const problems = propertyProblems(checked).filter(problem => !(node.property && /which Pega reserves/.test(problem)));
    if (problems.length) {
      const fixed = sanitiseProperty(property);
      add({
        rule: 'property-name', nodeId: node.id,
        message: `The property ${node.property ? '' : `derived from the label, `}“${property}”, ${problems.join('; ')}. Pega will not accept it when you create the property or publish the view.`,
        fix: 'Set the Data section → Pega property to a name like CustomerName or Customer.FirstName.',
        autofix: { label: `Rename to ${fixed}`, apply: patchIf(node.id, item => propertyProblems(propertyName(item)).length > 0, item => ({ property: sanitiseProperty(propertyName(item)) })) },
      });
    }
    if (choiceKinds.has(node.kind)) {
      const count = lines(node.detail).length;
      if (!count) add({
        rule: 'choice-options', nodeId: node.id,
        message: `${nameOf(node)} has no options, so users cannot choose anything and Pega has nothing to validate against.`,
        fix: 'Add options in Settings, one per line, or source them from a data page when you publish.',
      });
      if (node.kind === 'radio' && count > MAX_RADIO) add({
        rule: 'radio-many-options', nodeId: node.id,
        message: `${nameOf(node)} has ${count} radio buttons. Long radio lists push the rest of the form down; Pega recommends radio buttons for up to ${MAX_RADIO} options.`,
        fix: 'Use a dropdown instead.',
        autofix: { label: 'Change to a dropdown', apply: replaceNode(node.id, item => item.kind !== 'radio' ? item : ({ ...item, kind: 'select', name: item.name === kindLabel('radio') ? kindLabel('select') : item.name, options: defaultOptions('select') })) },
      });
      if (node.kind === 'select' && count > 0 && count <= 2) add({
        rule: 'select-few-options', nodeId: node.id,
        message: `${nameOf(node)} has only ${count} option${count === 1 ? '' : 's'}; a dropdown hides choices that could be visible at a glance.`,
        fix: count === 1 ? 'Use a checkbox or a read-only value instead.' : 'Consider radio buttons or a toggle group.',
      });
    }
    // One predicate with Set up (pega-authoring.ts propertyContent) and the checklist line: a valid D_ name (choiceSourceOf).
    const sourcedChoices = choiceSourceOf(node) !== undefined;
    if (fixedChoiceKinds.has(node.kind) && !sourcedChoices) {
      const choices = lines(node.detail).map(entry => {
        const at = entry.indexOf('|');
        return at < 0 ? { label: entry.trim(), value: entry.trim() } : { label: entry.slice(0, at).trim(), value: entry.slice(at + 1).trim() };
      });
      if (choices.some(choice => !choice.label || !choice.value)) add({
        rule: 'choice-option-values', nodeId: node.id, key: 'empty',
        message: `${nameOf(node)}: Each option must be a label or label|value.`,
        fix: 'Write each option as "Label" or "Label|value" with both parts filled in, e.g. Easy|E. Pega\'s property needs a label and a value for every option.',
      });
      if (new Set(choices.map(choice => choice.value)).size !== choices.length) add({
        rule: 'choice-option-values', nodeId: node.id, key: 'unique',
        message: `${nameOf(node)}: Option values must be unique.`,
        fix: 'Give every option its own value after the "|" (or leave it as a plain label, where the label is also the value).',
      });
    }
  }
  // Duplicate bindings (case-insensitive), including names derived from labels.
  const groups = new Map<string, StudioNode[]>();
  for (const node of fields) {
    const key = propertyName(node).toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), node]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const mixed = new Set(group.map(item => item.kind)).size > 1;
    const [first, ...rest] = group;
    for (const node of rest) add({
      rule: 'duplicate-property', nodeId: node.id, severity: mixed ? 'error' : 'warning',
      message: `${nameOf(node)} and ${nameOf(first)} both bind to “${propertyName(first)}”${mixed ? `, but as different kinds of field (${kindLabel(node.kind).toLowerCase()} and ${kindLabel(first.kind).toLowerCase()}), so Pega cannot store one value type for both` : ', so editing one overwrites the other'}.`,
      fix: 'Bind each field to its own property in the Data section → Pega property, unless you deliberately show the same value twice.',
      autofix: {
        label: 'Bind to a new property',
        apply: patchIf(node.id, (item, current) => flatten(current.root).some(other => other.id !== item.id && isField(other) && propertyName(other).toLowerCase() === propertyName(item).toLowerCase()),
          (item, current) => ({ property: uniqueProperty(current, propertyName(item), item.id) })),
      },
    });
  }
  for (const node of nodes) {
    if (!node.library || libraryOf(ctx.design, node) === node.library) continue;
    const library = libraryInfo[node.library]?.label ?? node.library;
    add({
      rule: 'library-unsupported', nodeId: node.id,
      message: node.library === 'pega'
        ? `${kindLabel(node.kind)} has no Pega React SDK component, so it renders with shadcn styling in the Pega runner even though it is set to Pega.`
        : `${library} has no ${kindLabel(node.kind).toLowerCase()} component, so this renders with shadcn styling even though it is set to ${library}.`,
      fix: 'Set Component library to Inherit, or accept the shadcn look for this component.',
      autofix: { label: 'Inherit the design library', apply: patchNode(node.id, { library: '' }) },
    });
  }
}

/** Free canvases: no overlapping siblings, nothing past the right edge of the desktop page. */
function checkFreeCanvas(ctx: Ctx) {
  const { nodes, add, layout, design } = ctx;
  for (const canvas of nodes.filter(node => node.kind === 'free')) {
    const width = layout.widths?.[canvas.id] ?? (canvas.id === design.root.id ? DESIGN_WIDTH - canvas.padding * 2 : 0);
    const boxes: Box[] = canvas.children.map(child => {
      const size = layout.sizes?.[child.id];
      return { id: child.id, x: child.x, y: child.y, w: child.w || size?.w || freeWidth(child), h: size?.h || child.height || 80 };
    });
    boxes.forEach((box, index) => {
      const child = canvas.children[index];
      if (width > 0 && box.x + box.w > width + 1) {
        const fit = fitInside(box, width);
        add({
          rule: 'free-offpage', nodeId: child.id,
          message: `“${child.name}” ends at ${Math.round(box.x + box.w)}px but the page content is ${Math.round(width)}px wide.`,
          fix: fit.w ? `Make it ${fit.w}px wide and move it to the left edge.` : `Move it to x ${fit.x}px so it ends at the page edge.`,
          autofix: { label: 'Move inside the page', apply: patchIf(child.id, node => node.x === child.x && (node.w || 0) === (child.w || 0), fit.w ? { x: fit.x, w: fit.w } : { x: fit.x }) },
        });
      }
      const earlier = boxes.slice(0, index).find(other => overlaps(box, other));
      if (earlier) {
        const other = canvas.children.find(item => item.id === earlier.id)!;
        const spot = findFreeSpot(box, boxes.filter(item => item.id !== box.id));
        add({
          rule: 'free-overlap', nodeId: child.id, key: other.id,
          message: `“${child.name}” covers part of “${other.name}”.`,
          fix: 'Move one of them so they no longer cover each other, or use Columns so they sit side by side.',
          autofix: { label: 'Move below', apply: patchIf(child.id, node => node.x === child.x && node.y === child.y, { y: spot.y }) },
        });
      }
    });
  }
}

/** Fields Pega's Default form gives a row of their own: a checkbox or switch beside another field in a multi-column row
 *  leaves a short control next to a tall one and an empty gap under it. */
const LONE_ROW_KINDS: ReadonlySet<string> = new Set(['checkbox', 'switch']);
function checkLoneFields(ctx: Ctx) {
  for (const row of ctx.nodes) {
    if (row.kind !== 'row' || (row.columns ?? 1) < 2) continue;
    const lone = row.children.filter(child => LONE_ROW_KINDS.has(child.kind));
    if (!lone.length || lone.length === row.children.length) continue;
    for (const node of lone) ctx.add({
      rule: 'checkbox-in-grid', nodeId: node.id,
      message: `${node.name || 'This checkbox'} sits in a ${row.columns}-column row beside other fields, so it leaves an empty gap and breaks the line of inputs. Pega's Default form gives a checkbox a row of its own.`,
      fix: 'Move it to a full-width row below these fields (with any other checkboxes of the row).',
      autofix: {
        label: 'Move checkboxes below',
        apply: current => {
          const holder = findNode(current.root, row.id);
          if (!holder) return current;
          const moving = holder.children.filter(child => LONE_ROW_KINDS.has(child.kind));
          if (!moving.length || moving.length === holder.children.length) return current;
          const below: StudioNode = { ...createNode('row'), name: moving.length === 1 ? moving[0].name || 'Checkbox' : 'Checkboxes', columns: 1, gap: holder.gap, children: moving };
          const visit = (node: StudioNode): StudioNode => {
            const index = node.children.findIndex(child => child.id === row.id);
            const children = node.children.map(visit);
            if (index < 0) return { ...node, children };
            children[index] = { ...children[index], children: children[index].children.filter(child => !LONE_ROW_KINDS.has(child.kind)) };
            children.splice(index + 1, 0, below);
            return { ...node, children };
          };
          return { ...current, root: visit(current.root) };
        },
      },
    });
  }
}

function checkLayout(ctx: Ctx) {
  const { nodes, add, design } = ctx;
  checkLoneFields(ctx);
  const fields = nodes.filter(isField);
  // Fields already in collapsible Pega groups (sections) count as grouped: the long form is then structured.
  const loose = fields.filter(field => !flatten(design.root).some(node => node.options?.pegaGroup === true && node.id !== design.root.id && findNode(node, field.id)));
  if (fields.length > FORM_MAX_FIELDS && loose.length > FORM_MAX_FIELDS) {
    // The fields come in groups of the app's own data (embedded pages, lists): one click puts each group in a collapsible
    // Pega group (src/form-sections.ts), which Set up in Pega writes as Pega's own Group.
    const target = sectionTarget(design);
    const sections = target ? sectionGroups(target).filter(group => group.key && group.parts.length > 1).map(group => sectionName(group.key)) : [];
    add({
      rule: 'too-many-fields', nodeId: design.root.id,
      message: `This view has ${fields.length} fields${sections.length ? ` from ${sections.length} parts of the case (${sections.join(', ')})` : ''}. Long forms are slow to complete and hard to review in Constellation.`,
      fix: sections.length
        ? "Group them into sections: each part becomes a collapsible Pega group with its fields in the form's columns (Set up in Pega writes them as Pega's own Groups). Or split the step into a multi-step form."
        : `Split it into steps (a multi-step form) or sections so each view has ${FORM_MAX_FIELDS} fields or fewer.`,
      ...(target ? { autofix: { label: 'Group into sections', apply: (current: Design) => groupIntoSections(current, target.id) } } : {}),
    });
  }
  if (needsScreens(design)) add({
    rule: 'long-step-screens', nodeId: design.root.id,
    message: `This step has ${fields.length} fields in ${screensOf(design)[0].sections.length} sections on one screen. Pega opens every section expanded, so people still scroll through all of them.`,
    fix: "Split it into steps: Pega's multi-step form puts the sections on several screens with Next and Previous (Set up in Pega adds the screens to the step's screen flow).",
    autofix: { label: 'Split into steps', apply: (current: Design) => splitIntoScreens(current) },
  });
  const later = laterSections(design.root);
  if (later.length) add({
    rule: 'long-step-closed', nodeId: later[0].id,
    message: `This step has ${fields.length} fields on one screen. ${later.length === 1 ? 'One section' : `${later.length} sections`} after the first could start closed: people see the headings and open what they need.`,
    fix: 'Close the later sections (Starts closed, on each card). Sections with a required field stay open.',
    autofix: { label: 'Close later sections', apply: closeLaterSections },
  });
  for (const card of neverCloses(design.root)) add({
    rule: 'starts-closed-not', nodeId: card.id,
    message: `"${card.name}" is set to start closed, but it stays open.`,
    fix: card.options?.pegaGroup === true ? 'Pega opens its own groups expanded: turn off "Starts closed" or the Pega group.' : design.root.children.length === 1 ? 'It is the only card of this screen: put the later fields in cards of their own, or turn off "Starts closed".' : 'Put a heading first in the card, or turn off "Starts closed".',
  });
  const visit = (node: StudioNode, depth: number) => {
    if (!isContainer(node)) return;
    const level = depth + 1;
    if (level === MAX_DEPTH + 1) add({
      rule: 'deep-nesting', nodeId: node.id,
      message: `This ${kindLabel(node.kind).toLowerCase()} is nested ${level} levels deep. Constellation views are built from flat templates (one, two or three columns, details), so deep nesting cannot be rebuilt in App Studio.`,
      fix: 'Flatten the layout: move content up a level or into a separate section.',
    });
    if (node.kind === 'free' && hasField(node) && !(ctx.usedFor === 'step' && formCanvas(design)?.id === node.id)) add({
      rule: 'free-layout-fields', nodeId: node.id,
      message: 'This free canvas contains fields. Constellation views use responsive templates (one, two or three column, details); absolute positions are not preserved in Pega views.',
      fix: 'Use a stack or columns for form fields.',
      autofix: {
        label: 'Convert to a stack', apply: replaceNode(node.id, item => item.kind !== 'free' ? item : ({
          ...item, kind: 'column', height: 0, name: item.name === kindLabel('free') ? kindLabel('column') : item.name,
          children: [...item.children].sort((a, b) => a.y - b.y || a.x - b.x).map(child => ({ ...child, x: 0, y: 0, w: 0 })),
        })),
      },
    });
    if (node.kind === 'row' && node.columns > MAX_COLUMNS && hasField(node)) add({
      rule: 'too-many-columns', nodeId: node.id,
      message: `These columns hold fields in ${node.columns} columns. Pega form templates support one to three columns, so the layout will not match in Pega.`,
      fix: 'Use two or three columns, or split the fields into sections.',
      autofix: { label: 'Use three columns', apply: patchNode(node.id, { columns: MAX_COLUMNS }) },
    });
    if (node.kind === 'row' && node.columns === MAX_COLUMNS && hasField(node)) add({
      rule: 'three-columns', nodeId: node.id,
      message: "These fields sit in three columns. Pega's design system advises one or two columns for forms.",
      fix: 'Use two columns, or split the fields into sections.',
      autofix: { label: 'Use two columns', apply: patchNode(node.id, { columns: 2 }) },
    });
    if (node.kind === 'row' && node.columns > 1) {
      const fieldsHere = node.children.filter(isField);
      const tall = fieldsHere.find(child => TALL_KINDS.has(child.kind));
      if (tall && fieldsHere.length > 1) add({
        rule: 'side-by-side-tall', nodeId: tall.id,
        message: `${quote(label(tall) || kindLabel(tall.kind))} changes height and sits beside other fields, which leaves gaps and breaks the reading order.`,
        fix: 'Give it its own row (move it out of the columns).',
      });
    }
    const direct = node.children.filter(isField).length;
    if (direct > CONTAINER_MAX_FIELDS) add({
      rule: 'crowded-container', nodeId: node.id,
      message: `This ${kindLabel(node.kind).toLowerCase()} holds ${direct} fields. Large blocks of fields are hard to scan.`,
      fix: 'Group related fields into cards or sections with headings.',
    });
    if (node.kind !== 'free' && node.height > 0) add({
      rule: 'fixed-height', nodeId: node.id,
      message: `This ${kindLabel(node.kind).toLowerCase()} has a fixed height of ${node.height}px. Constellation sizes regions to their content, so the height is not carried over and content may overflow in the studio preview.`,
      fix: 'Set the height to automatic.',
      autofix: { label: 'Use automatic height', apply: patchNode(node.id, { height: 0 }) },
    });
    node.children.forEach(child => visit(child, level));
  };
  visit(design.root, 0);

  const formHasFields = fields.length > 0;
  // Rules read properties: the ones fields of this screen fill in; questions of a conversation get their own note.
  const screenProperties = new Set(fields.map(propertyName));
  const fieldWhens = new Set(fields.flatMap(field => (['visible', 'required', 'readOnly', 'warn'] as const).map(key => whenRuleName(field.rules?.pega?.[key]))).filter(Boolean));
  const inConversation = new Set(nodes.filter(node => node.kind === 'conversation').flatMap(node => chatNodes(node).map(item => item.id)));
  // One primary action at a time (Pega design system).
  const primaries = nodes.filter(node => node.kind === 'button' && (node.variant ? node.variant === 'default' : node.tone !== 'neutral' && node.tone !== 'red'));
  // Pega's own controls with a known accessibility issue on this version (backlog item 13; src/pega-a11y-known.ts).
  for (const { issue, node } of knownA11yIssues(nodes, ctx.pegaPatch)) add({
    rule: 'pega-a11y-known', nodeId: node.id, key: issue.id,
    message: `${nameOf(node)}: where this is ${issue.part}, Pega lists a known issue (${issue.versions}): ${issue.issue}`,
    fix: `${issue.workaround} Source: ${issue.source}`,
  });
  // Test IDs (backlog item 9): Pega's field takes its label as Test ID, a drawn field its property; equal ones clash.
  const byLabel = new Map<string, StudioNode[]>();
  for (const node of fields.filter(item => embeddedFieldKinds.has(item.kind))) {
    const key = (node.text || node.name).trim().toLowerCase();
    if (key) byLabel.set(key, [...(byLabel.get(key) ?? []), node]);
  }
  for (const same of byLabel.values()) {
    if (same.length < 2) continue;
    for (const node of same.slice(1)) add({
      rule: 'test-id-unique', nodeId: node.id,
      message: `${nameOf(node)} has the same label as ${nameOf(same[0])}. Published with Pega's fields both get the test ID "${(node.text || node.name).trim()}:…:control", so an automated UI test cannot tell them apart.`,
      fix: "Give one a different label, or set a Test ID in the field's gear in App Studio.",
    });
  }
  for (const node of primaries.slice(1)) add({
    rule: 'one-primary', nodeId: node.id,
    message: `${nameOf(node)} is a primary button, and ${nameOf(primaries[0])} already is. Pega's design system shows one primary action at a time, on the right.`,
    fix: 'Make the other actions secondary.',
    autofix: { label: 'Make it secondary', apply: patchNode(node.id, { variant: 'secondary' }) },
  });
  for (const node of nodes) {
    if (node.kind === 'button' && formHasFields) add({
      rule: 'custom-buttons', nodeId: node.id,
      message: `${nameOf(node)} sits in a form. Constellation renders Submit, Back, Cancel and Save for later for the assignment automatically; a button inside a view does not submit the form.`,
      fix: 'Remove the button and use the assignment actions, or configure a flow action or local action in Pega.',
    });
    // Behaviour switches (src/behaviour.ts): form refresh lives in Pega's flow action; a reload switch needs a data page.
    if (isField(node) && node.refreshForm) add({
      rule: 'form-refresh', nodeId: node.id,
      message: `${nameOf(node)} asks Pega to run ${node.refreshForm} when .${propertyName(node)} changes. That is a condition on the step's flow action in Pega, so it works only once the flow action has it, and only in Pega and Run in Pega.${propertyName(node).includes('.') ? ` .${propertyName(node)} is inside another property: Pega users report that the refresh does not run for those, so try it on the step.` : ''}`,
      ...(propertyName(node).includes('.') ? { docs: 'https://forums.pega.com/t/9751' } : {}),
      fix: `Tick "Refresh the form when a field changes" in Set up in Pega (${node.refreshForm} must already exist), or add the condition in App Studio: the flow action, Form refresh conditions.`,
    });
    if (node.source?.reloadOnCase && !node.source.dataPage) add({
      rule: 'reload-on-case-unbound', nodeId: node.id,
      message: `${nameOf(node)} has "Reload when the case moves on" on but reads no data page, so there is nothing to reload.`,
      fix: 'Choose its data page in the Data section, or turn the switch off.',
    });
    if (lookOf(node)) add({
      rule: 'part-style-app-only', nodeId: node.id,
      message: `${nameOf(node)} uses the ${lookOf(node)} style. The studio and the exported app draw it that way; published to Pega (and in Run in Pega) it is drawn Classic.`,
      fix: 'Keep it for the exported app, or set Style to Classic to see what Pega draws.',
    });
    // A condition on the signed-in person (OperatorID.…, RulesEditor OPERATOR_PROPERTIES): the exported app reads it from
    // D_OperatorID; Pega gets the part without that condition (rules.ts pegaRulesOf), as if it had no such rule.
    const operatorRules = (['visible', 'required', 'readOnly', 'warn'] as const).filter(key => conditionClauses(node.rules?.[key]).some(clause => /^OperatorID\./.test(clause.property)));
    if (operatorRules.length) add({
      rule: 'operator-rule-app-only', nodeId: node.id,
      message: `${nameOf(node)} has a rule on the signed-in person (OperatorID). The exported app follows it; in Pega (published template, Run in Pega, Set up) that rule is left out, so the part is ${[operatorRules.includes('visible') ? 'shown to everyone' : '', operatorRules.includes('required') ? 'not required' : '', operatorRules.includes('readOnly') ? 'editable' : '', operatorRules.includes('warn') ? 'without that warning' : ''].filter(Boolean).join(', ')} there.`,
      fix: 'Keep it for the exported app. For Pega, use a When rule on the access group (Behaviour → Rules → When rule). Either way it only shapes the screen: Pega\'s access groups decide what a person may do.',
    });
    // The same for a Surface (Motion and tooltip): exported app and studio only (interaction.ts forPega).
    if (node.interaction?.surface) add({
      rule: 'part-style-app-only', nodeId: node.id,
      message: `${nameOf(node)} has the ${interactionLabels.surface[node.interaction.surface]} surface. The studio and the exported app draw it; published to Pega (and in Run in Pega) the part keeps Pega's look.`,
      fix: 'Keep it for the exported app, or set Surface to "As it is" to see what Pega draws.',
    });
    // A When rule on a part that is not a field: Pega sends its result only when a field of the view uses it.
    // Only "shown when" for parts that are not fields: the editor offers nothing else there.
    const unsent = isField(node) ? [] : [whenRuleName(node.rules?.pega?.visible)].filter(name => name && !fieldWhens.has(name));
    if (unsent.length) add({
      rule: 'when-rule-unsent', nodeId: node.id,
      message: `${nameOf(node)} follows the When rule ${[...new Set(unsent)].join(', ')}, which no field of this design uses. Pega sends a When rule's result only when a field of the step's view uses it, so unless Pega's view already has such a field the part stays shown.`,
      fix: 'Give one field of this step the same When rule (Behaviour → Rules → When rule) and run Set up in Pega, or switch this rule to Condition.',
    });
    // Warn only (Pega '25+ field warning): a message is a must; an older server has no such setting.
    const warns = isField(node) && (conditionClauses(node.rules?.warn).some(clause => clause.property) || !!node.rules?.pega?.warn);
    if (warns && !node.rules?.warnMessage?.trim()) add({
      rule: 'warn-message', nodeId: node.id,
      message: `${nameOf(node)} has "Warn when" but no message, so nothing would show under the field.`,
      fix: 'Type the message in Rules → Warn when, or turn the warning off.',
    });
    const major = Number(/^(\d+)\./.exec(ctx.pegaPatch ?? '')?.[1] ?? NaN);
    if (warns && Number.isFinite(major) && major < 25) add({
      rule: 'warn-pega-25', nodeId: node.id,
      message: `${nameOf(node)} has "Warn when", and your Pega server is ${ctx.pegaPatch}. Pega documents field warnings from Infinity '25 on, so Pega's own field will not show it there.`,
      fix: "Use it on Pega '25 or newer. The template's own drawn field still shows it.",
    });
    // Pega 25.1: When rules on fields in modal views and embedded tables are reported unreliable.
    // A note on the connected 25.1 only; the fix switches to the field's own built condition when it still has one.
    const named25 = ctx.pegaPatch?.startsWith('25.') && isField(node) ? (['visible', 'required', 'readOnly'] as const).filter(key => whenRuleName(node.rules?.pega?.[key])) : [];
    if (named25.length) {
      const withCondition = named25.filter(key => node.rules?.[key]);
      const words = { visible: 'shown when', required: 'required when', readOnly: 'read-only when' };
      const whens = named25.map(key => `${words[key]} ${whenRuleName(node.rules?.pega?.[key])}`).join(', ');
      // The design says it opens in a modal (Design.opensIn): the "if" is known, so the note becomes a warning.
      const modal = opensInOf(ctx.design) === 'modal' && (!ctx.usedFor || ctx.usedFor === 'step');
      add({
        rule: 'when-rule-25', nodeId: node.id, ...(modal ? { severity: 'warning' as const } : {}),
        message: modal
          ? `${nameOf(node)} is ${whens}, and this screen opens in a modal (a case action). On Pega 25.1, When rules in a view opened in a modal are reported unreliable.`
          : `${nameOf(node)} is ${whens}. On Pega 25.1 this is reported unreliable when the view opens in a modal (a case action) or the field sits in an embedded table; on a normal step it works.`,
        fix: modal
          ? (withCondition.length ? 'Switch to the condition the field already has.' : 'Use a Condition (Behaviour → Rules) where the logic fits one.')
          : withCondition.length ? 'If this view opens in a modal or a table, switch to the condition the field already has.' : 'If this view opens in a modal or a table, use a Condition (Behaviour → Rules) where the logic fits one.',
        ...(withCondition.length ? { autofix: { label: 'Use the condition instead', apply: patchNode(node.id, { rules: { ...node.rules, pega: Object.fromEntries(Object.entries(node.rules?.pega ?? {}).filter(([key]) => !withCondition.includes(key as 'visible'))) } }) } } : {}),
      });
    }
    // A condition reading a property two page levels deep (.A.B.C): Pega's Condition Builder cannot show it (support doc,
    // known issue 24.1.2–26.1.1). Checked live 2026-12-04: Set up wrote "@E .CookingDetails.MainIngredient.IngredientName
    // == 'Beans'", Pega sent it with the step and its expression engine evaluated it (true for Beans, false otherwise).
    const deep = node.rules ? [...new Set(ruleProperties(node.rules).filter(property => property.replace(/^\./, '').split('.').length >= 3))] : [];
    if (deep.length) add({
      rule: 'condition-nested', nodeId: node.id,
      message: `${nameOf(node)} has a rule reading ${deep.map(property => `.${property.replace(/^\./, '')}`).join(', ')}, two or more page levels deep. Set up writes it and Pega evaluates it, but App Studio's Condition Builder cannot show or edit it, so a later edit there may drop it.`,
      fix: 'Keep editing this rule in the studio and run Set up again, or, as Pega recommends, mirror the value in a top-level property (set by a data transform) and use that.',
    });
    // Rules (src/rules.ts): every property a rule reads should be a field of this screen (or a known case value).
    if (node.rules && !inConversation.has(node.id)) {
      // The signed-in person (OperatorID.…) is not a field of any screen: the exported app reads it (operator-rule-app-only).
      const missing = ruleProperties(node.rules).filter(property => !screenProperties.has(property) && !/^OperatorID\./.test(property));
      if (missing.length) add({
        rule: 'field-rules', nodeId: node.id,
        message: `${nameOf(node)} has a rule that reads ${missing.map(property => `.${property}`).join(', ')}, which no field on this screen fills in.`,
        fix: 'Add a field for it, pick another property, or keep it if the case always has that value before this step.',
      });
      // A warning on its own value is Pega's intended use (feedback on what was typed; it never hides, locks or blocks).
      if (ruleProperties({ ...node.rules, warn: undefined, ...(alwaysHolds(node.rules.readOnly) ? { readOnly: undefined } : {}) }).includes(propertyName(node)) && fieldKinds.has(node.kind)) add({
        rule: 'field-rules', nodeId: node.id, key: 'self',
        message: `${nameOf(node)} has a rule on its own value: a field that hides or locks itself by what is typed into it cannot be changed back.`,
        fix: 'Make the rule read another field.',
      });
    }
    if ((node.kind === 'input' || node.kind === 'textarea') && node.detail.trim()) add({
      rule: 'placeholder', nodeId: node.id,
      message: `${nameOf(node)} shows placeholder text ("${node.detail.trim().slice(0, 40)}"). Pega's design system says placeholders should never be used: they fail contrast, vanish while typing and look like a pre-filled answer.`,
      fix: 'Move the hint to helper text (shown under the field, Pega\'s helper text), or put it in the label.',
      autofix: { label: 'Move it to helper text', apply: patchNode(node.id, { detail: '', helper: node.helper || node.detail.trim() }) },
    });
    if (hidesTyping(node)) add({
      rule: 'sensitive-field', nodeId: node.id,
      message: `${nameOf(node)} is hidden on the screen only. Pega still sends the value to everyone who may open the case.`,
      fix: 'If only some people may see it, ask for an access control policy on the property in Pega. Pega then masks it on the server, and the studio\'s forms respect that.',
    });
    if (node.kind === 'conversation') {
      add({
        rule: 'conversation', nodeId: node.id,
        message: `${nameOf(node)} asks its ${chatFields(node).length} question${chatFields(node).length === 1 ? '' : 's'} one at a time. Pega's design system has no conversation pattern (it prefers multi-step forms); keep it short and for customer-facing intake. It publishes inside a custom FORM template.`,
        fix: 'Keep conversations to a handful of questions; use a normal form for case workers.',
      });
      for (const item of chatNodes(node).filter(item => !chatKinds.has(item.kind))) add({
        rule: 'conversation-field', nodeId: item.id,
        message: `${nameOf(item)} is a ${kindLabel(item.kind).toLowerCase()}, which a conversation cannot ask; it is left out of the conversation.`,
        fix: 'Move it out of the conversation into a normal form section.',
      });
    }
    if (node.color || node.background || node.borderColor) add({
      rule: 'colour-overrides', nodeId: node.id,
      message: 'This component has its own colours. Pega applies the Cosmos theme, so per-component colours do not carry over to App Studio views unless the design is exported as a custom DX component.',
      fix: 'Use theme colours, or publish this part as a custom DX component.',
      autofix: { label: 'Use theme colours', apply: patchNode(node.id, { color: '', background: '', borderColor: '' }) },
    });
    if (node.kind === 'region' && !node.name.trim()) {
      const index = nodes.filter(item => item.kind === 'region').indexOf(node) + 1;
      add({
        rule: 'region-name', nodeId: node.id,
        message: 'This region has no name. Regions become named slots in the Pega template, and App Studio authors pick them by name.',
        fix: 'Name the region after what goes in it, for example “Customer details”.',
        autofix: { label: `Name it “Region ${index}”`, apply: patchIf(node.id, item => !item.name.trim(), { name: `Region ${index}` }) },
      });
    }
    // Several choices: Pega's own control is a list Data Reference (Mode Multi-select); a template leaves a region for it.
    if (node.kind === 'multiselect' || node.kind === 'checkboxgroup') {
      add({
        rule: 'custom-widget', nodeId: node.id,
        message: `${kindLabel(node.kind)} is Pega's own list Data Reference control in a case: the published template leaves a region for it (a custom Pega field saves one value only).`,
        fix: `In App Studio, place a Data Reference field set to List of records in that region, with Mode Multi-select and Display as ${node.kind === 'multiselect' ? 'Combobox' : 'Checkbox group'}.`,
      });
      continue;
    }
    // Pega field types drawn by Pega's own control in a published template (a region for it), live everywhere else.
    const pegaControl: Record<string, string> = {
      richtext: 'a Text (paragraph) property shown as Rich text editor',
      userref: `a User reference property shown as ${node.options?.display === 'dropdown' ? 'Drop-down list' : 'Search box'}`,
      location: 'a Location property',
      reference: `a Data reference (single record) shown as ${node.options?.display === 'table' ? 'Table' : node.options?.display === 'dropdown' ? 'Dropdown' : 'Combobox'}${node.options?.dataPage ? ` from ${node.options.dataPage}` : ''}`,
    };
    if (pegaControl[node.kind]) {
      add({
        rule: 'custom-widget', nodeId: node.id,
        message: `${kindLabel(node.kind)} is Pega's own control in a case: the published template leaves a region for it, and Run in Pega shows Pega's control. Preview and exported apps draw it from the design.`,
        fix: `In App Studio, place ${pegaControl[node.kind]} in that region.`,
      });
      continue;
    }
    const builtIn = ootbBuiltIn[node.kind];
    const custom = !(node.kind in dataKinds) && ((isRich(node.kind) && !embeddedFieldKinds.has(node.kind)) || node.kind in ootbAlternatives || !!builtIn);
    if (builtIn) add({
      rule: 'custom-widget', nodeId: node.id,
      message: `${kindLabel(node.kind)} recreates something Constellation already provides: ${builtIn}. A copy publishes as a custom DX widget, does not stay in sync with the case and misses Pega upgrades.`,
      fix: `Use ${builtIn} in App Studio instead; keep this only as a visual guide.`,
    });
    else if (custom) {
      const alternative = ootbAlternatives[node.kind];
      add({
        rule: 'custom-widget', nodeId: node.id,
        message: `${kindLabel(node.kind)} has no out-of-the-box Constellation component; it publishes as a custom DX widget or needs native region content.`,
        fix: alternative ? `Consider ${alternative} instead.` : 'Keep it as a custom DX widget, or replace it with a standard Constellation view.',
      });
    }
  }
}

/** Effective text and background colours of a node, walking the ancestor chain. */
function effectiveColours(path: StudioNode[], colors: Record<string, string>) {
  let fg = colors.foreground, bg = colors.background;
  for (const node of path) {
    if (node.kind === 'card') { fg = colors['card-foreground']; bg = colors.card; }
    if (node.kind === 'button') {
      const variant = buttonVariant(node);
      if (variant === 'default') { fg = colors['primary-foreground']; bg = colors.primary; }
      else if (variant === 'secondary') { fg = colors['secondary-foreground']; bg = colors.secondary; }
      else if (variant === 'destructive') { fg = '#ffffff'; bg = colors.destructive; }
      else if (variant === 'link') fg = colors.primary;
    }
    if (node.color) fg = node.color;
    if (node.background) bg = node.background;
  }
  return { fg, bg };
}

/** The colours a publish with the design's own colours corrects for Pega's light and dark mode (one per colour; the
 *  rule 'pega-dark-mode' and Look → Colours use it): the form template's card and what is on it (with Pega's own
 *  fields inside when `pegaFields`), and, for fields Pega has no control for (published as field components on
 *  Pega's page), the page colours. Field edges only when the design has fields. */
export function readableFixesOf(design: Design, colors: Record<string, string>, pegaFields: boolean): ColourFix[] {
  const nodes = flatten(design.root);
  const hasFields = nodes.some(isField);
  const keep = keptColoursOf(design);
  const plans = [readablePlan(colors, { context: 'card', pegaFields, keep })];
  if (pegaFields && nodes.some(node => displayAsFieldKinds.has(node.kind))) plans.push(readablePlan(colors, { context: 'page', keep }));
  const seen = new Set<string>();
  return plans.flatMap(plan => plan.fixes).filter(fix => (fix.role !== 'edge' || hasFields) && !seen.has(fix.token) && !!seen.add(fix.token));
}

/** The design's own colours in Pega's light and dark mode (rule 'pega-dark-mode'; readable-colours.ts has the
 *  correction, pega-surfaces.ts the sources and the live evidence). A publish with the design's own colours keeps
 *  every colour as designed unless "Make it readable for me" is on (Design.readableColours), so kept colours are
 *  reported with the advice to check Pega's light and dark mode; a template published before the
 *  correction existed reports every failing colour (its next publish fixes them). One issue per colour. */
function checkOtherMode(ctx: Ctx, pegaFields: boolean, adjusted: boolean) {
  const what = { text: 'Text', edge: 'Field edges', surface: "The card under Pega's own field text" };
  for (const fix of readableFixesOf(ctx.design, ctx.colors, pegaFields)) {
    if (adjusted && !fix.kept) continue;
    const mode = fix.before.light < fix.need && fix.before.light <= fix.before.dark ? 'light' : 'dark';
    const surface = PEGA_SURFACES.find(item => item.mode === mode)!;
    ctx.add({
      rule: 'pega-dark-mode', nodeId: ctx.design.root.id, key: `${fix.token}:${mode}`, docs: WCAG_CONTRAST,
      message: `In the portal's ${mode} mode (${surface.theme}): ${what[fix.role]} in the design's colour ${fix.from} (${fix.token}) ${fix.before[mode].toFixed(2)}:1; WCAG 2.1 AA needs at least ${fix.need}:1.${fix.kept ? (ctx.design.readableColours ? ' Kept as designed ("Use my colour anyway").' : ' Published as designed.') : ''}`,
      fix: fix.kept
        ? ctx.design.readableColours
          ? `Let the studio adjust it (Look → Colours → ${fix.token} → Adjust for readability), or publish with "Follow the app's Pega theme" (Publish → What goes in → Look in Pega).`
          : `Check the step in Pega's light and dark mode (theme menu in Pega's header) to see that it still reads. To fix it: "Make it readable for me" (Publish → What goes in, or Look → Colours) publishes the nearest readable shade, or publish with "Follow the app's Pega theme".`
        : `Publish again: the publish now starts with "Follow the app's Pega theme"; if you keep the design's own colours, this one is published as ${fix.light === fix.dark ? fix.light : `${fix.light} in light mode and ${fix.dark} in dark mode`}.`,
    });
  }
}

function checkAccessibility(ctx: Ctx) {
  const { nodes, add, design, colors } = ctx;
  for (const holder of nodes) {
    if (!holder.backgroundImage) continue;
    const shade = holder.backgroundShade ?? 0, where = holder.name || (holder.kind === 'card' ? 'the card' : 'the group');
    const weak = textOnPicture(holder).filter(item => contrastOnPicture(item.color || (holder.kind === 'card' ? colors['card-foreground'] : colors.foreground), shade) < 4.5);
    if (weak.length) add({
      rule: 'picture-text', nodeId: holder.id, docs: WCAG_CONTRAST,
      message: `${weak.length === 1 ? 'A text' : `${weak.length} texts`} on the background picture of ${where} may not be readable: a picture can have light and dark spots right behind the words.`,
      fix: `Darken the picture to ${READABLE_SHADE}% and use white text (Look → Background picture).`,
      autofix: { label: 'Darken and use white text', apply: replaceNode(holder.id, item => item.backgroundImage ? withPicture(item, item.backgroundImage, Math.max(READABLE_SHADE, item.backgroundShade ?? 0), true) : item) },
    });
    const loose = looseOnPicture(holder);
    if (loose.length) add({
      rule: 'picture-text', nodeId: loose[0].id, key: 'loose', docs: WCAG_CONTRAST,
      message: `${loose.length === 1 ? `${nameOf(loose[0])} lies` : `${loose.length} parts lie`} straight on the background picture of ${where} and ${loose.length === 1 ? 'keeps' : 'keep'} the theme's colours, which are hard to read there.`,
      fix: `Put ${loose.length === 1 ? 'it' : 'them'} in a plain card, or take the picture away.`,
    });
  }
  const walk = (node: StudioNode, path: StudioNode[]) => {
    const here = [...path, node];
    const gradient = parseGradient(node.gradient);
    // What lies on a background picture is judged above.
    if ((node.color || node.background || gradient) && !nonTextKinds.has(node.kind) && !node.backgroundImage && !pictureBehind(design.root, node.id)) {
      const { fg, bg: base } = effectiveColours(here, colors);
      // On a gradient the weaker end decides.
      const bg = gradient ? [gradient.from, gradient.to].reduce((worst, stop) => (contrastRatio(fg, stop) ?? 21) < (contrastRatio(fg, worst) ?? 21) ? stop : worst) : base;
      const ratio = contrastRatio(fg, bg);
      const min = node.kind === 'heading' ? 3 : 4.5;
      if (ratio !== null && ratio < min) {
        const better = readableOn(bg);
        const betterRatio = contrastRatio(better, bg) ?? 0;
        add({
          rule: 'contrast', nodeId: node.id, docs: WCAG_CONTRAST,
          message: `Text contrast is ${ratio.toFixed(2)}:1 (${fg} on ${bg}); WCAG 2.1 AA, which Pega follows, needs at least ${min}:1${min === 3 ? ' for large text' : ''}.`,
          fix: 'Use a darker text colour or a lighter background (or the reverse), or remove the colour override.',
          autofix: betterRatio >= min ? { label: `Use ${better} text`, apply: patchNode(node.id, { color: better }) } : undefined,
        });
      }
    }
    node.children.forEach(child => walk(child, here));
  };
  walk(design.root, []);

  const pairs: [ThemeToken, ThemeToken, string][] = [
    ['foreground', 'background', 'Page text'],
    ['primary-foreground', 'primary', 'Primary button text'],
    ['muted-foreground', 'background', 'Muted text'],
  ];
  for (const [text, surface, what] of pairs) {
    const ratio = contrastRatio(colors[text], colors[surface]);
    if (ratio === null || ratio >= 4.5) continue;
    const better = readableOn(colors[surface]);
    const betterRatio = contrastRatio(better, colors[surface]) ?? 0;
    add({
      rule: 'theme-contrast', nodeId: design.root.id, key: text, docs: WCAG_CONTRAST,
      message: `${what} in the theme has a contrast of ${ratio.toFixed(2)}:1 (${colors[text]} on ${colors[surface]}); WCAG 2.1 AA needs at least 4.5:1.`,
      fix: `Adjust the ${text} or ${surface} colour in the Themes panel.`,
      autofix: betterRatio >= 4.5 ? {
        label: `Set ${text} to ${better}`,
        apply: current => ({ ...current, theme: { ...current.theme, overrides: { ...current.theme.overrides, [text]: better } } }),
      } : undefined,
    });
  }

  for (const node of nodes) {
    if (node.kind === 'image' && !label(node)) add({
      rule: 'image-alt', nodeId: node.id, docs: WCAG_NON_TEXT,
      message: 'This image has no alternative text, so screen reader users do not know what it shows.',
      fix: 'Describe the image in Basics → Alt text, for example “Branch exterior on the high street”.',
    });
  }
  // A step form is titled by Pega with the step's name (an h2 above the form), so it needs no heading of its own.
  if (!ctx.stepNames?.length && !nodes.some(node => node.kind === 'heading')) {
    const canInsert = design.root.kind !== 'free';
    add({
      rule: 'no-heading', nodeId: design.root.id,
      message: 'This design has no heading. Headings give the view structure and let screen reader and keyboard users jump between sections.',
      fix: 'Add a heading that says what the view is for.',
      autofix: canInsert ? {
        label: 'Add a heading',
        apply: current => current.root.kind === 'free' || current.root.children.some(item => item.kind === 'heading') ? current
          : { ...current, root: { ...current.root, children: [{ ...createNode('heading'), ...(current.usedFor === 'page' ? { level: 'page' as const } : {}), text: current.name.trim() || 'Heading' }, ...current.root.children] } },
      } : undefined,
    });
  }
}

function checkContent(ctx: Ctx) {
  const { nodes, add } = ctx;
  for (const node of nodes) {
    const text = label(node);
    if (isField(node) && node.kind !== 'checkbox' && text.length > LABEL_MAX) add({
      rule: 'long-label', nodeId: node.id,
      message: `This label is ${text.length} characters. Pega field labels sit above narrow inputs and wrap badly; keep them to ${LABEL_MAX} characters or fewer.`,
      fix: 'Shorten the label and move guidance to helper text.',
    });
    if (isField(node) && INSTRUCTION.test(text)) add({
      rule: 'label-instruction', nodeId: node.id,
      message: `${quote(text)} reads as an instruction. Pega's text guidelines name the field instead.`,
      fix: 'Name the field (for example "Date of birth") and move the instruction to helper text.',
    });
    if (isField(node) && node.interaction?.tooltip) add({
      rule: 'tooltip-help', nodeId: node.id,
      message: 'This field explains itself in a tooltip. Touch and keyboard users often miss tooltips, and Pega keeps them for icon buttons.',
      fix: 'Move the text to helper text or More information (ⓘ).',
      autofix: { label: 'Move it to More information', apply: patchNode(node.id, { info: node.interaction.tooltip.slice(0, 400), interaction: { ...node.interaction, tooltip: '' } }) },
    });
    if (isField(node) && isAllCaps(text)) add({
      rule: 'all-caps-label', nodeId: node.id,
      message: `${quote(text)} is in capitals, which is harder to read and can be read out letter by letter by screen readers.`,
      fix: 'Use sentence case.',
      autofix: { label: `Change to “${sentenceCase(text)}”`, apply: patchIf(node.id, item => isAllCaps(label(item)), item => ({ text: sentenceCase(label(item)) })) },
    });
    if (node.kind === 'button' && text && (GENERIC_BUTTON.test(text) || (/^submit$/i.test(text) && buttonVariant(node) !== 'default'))) add({
      rule: 'generic-button', nodeId: node.id,
      message: `${quote(text)} does not say what the button does, which matters most for screen reader users who list buttons out of context.`,
      fix: 'Name the action, for example “Save address” or “View case details”.',
    });
  }
}

// Pega's writing guidelines (docs.pega.com): info only, with a one-click fix where it is safe.
const WRITING_KINDS: ReadonlySet<string> = new Set(['heading', 'button', 'tabs', 'link', 'badge', 'card', 'menubutton', 'quicklinks', 'alert', 'dialog']);
const TITLE_SMALL = /^(a|an|and|as|at|but|by|for|from|in|into|of|on|or|the|to|via|with)$/i;
/** "Upload Recipe Photos" (three or more words, most of them capitalised, not all caps). */
function isTitleCase(text: string): boolean {
  const words = text.split(/\s+/).filter(word => /^[A-Za-z]/.test(word));
  if (words.length < 3 || isAllCaps(text)) return false;
  // Small words, acronyms and IDs (PDF, RC-44) do not count either way.
  const rest = words.slice(1).filter(word => !TITLE_SMALL.test(word) && !/^[A-Z0-9-]{2,}$/.test(word) && !/\d/.test(word));
  return rest.length >= 2 && rest.every(word => /^[A-Z][a-z]/.test(word));
}
/** Sentence case that keeps acronyms, IDs and names with digits (Pega, RC-44, PDF) as they are. */
const toSentence = (text: string) => text.split(/(\s+)/).map((word, index) => index === 0 || /^[A-Z0-9-]{2,}$/.test(word) || /\d/.test(word) ? word : /^[A-Z][a-z]/.test(word) ? word.toLowerCase() : word).join('');
const tabNames = (node: StudioNode) => node.detail.split('\n').map(line => line.split('|')[0].trim()).filter(Boolean);

function checkWriting(ctx: Ctx) {
  const { nodes, add } = ctx;
  for (const node of nodes) {
    const texts = node.kind === 'tabs' ? [label(node), ...tabNames(node)] : [label(node)];
    const writing = isField(node) || WRITING_KINDS.has(node.kind);
    if (!writing) continue;
    if (texts.some(text => /\s&\s/.test(text))) add({
      rule: 'writing-ampersand', nodeId: node.id, message: `${quote(texts.find(text => /\s&\s/.test(text))!)} uses "&".`, fix: 'Write "and".',
      autofix: { label: 'Replace "&" with "and"', apply: patchIf(node.id, item => /\s&\s/.test(item.text) || /\s&\s/.test(item.detail), item => ({ text: item.text.replace(/\s&\s/g, ' and '), ...(item.kind === 'tabs' ? { detail: item.detail.replace(/\s&\s/g, ' and ') } : {}) })) },
    });
    const titled = texts.find(isTitleCase);
    if (titled) add({
      rule: 'writing-title-case', nodeId: node.id, message: `${quote(titled)} is in Title Case.`, fix: `Use sentence case: “${toSentence(titled)}”.`,
      autofix: { label: 'Change to sentence case', apply: patchIf(node.id, item => isTitleCase(item.text) || (item.kind === 'tabs' && tabNames(item).some(isTitleCase)), item => ({ text: isTitleCase(item.text) ? toSentence(item.text) : item.text, ...(item.kind === 'tabs' ? { detail: item.detail.split('\n').map(line => { const [name, ...rest] = line.split('|'); return [isTitleCase(name.trim()) ? ` ${toSentence(name.trim())} `.trimStart() : name, ...rest].join('|'); }).join('\n') } : {}) })) },
    });
    if (texts.some(text => /\w\(s\)/.test(text))) add({ rule: 'writing-plural-s', nodeId: node.id, message: `${quote(texts.find(text => /\w\(s\)/.test(text))!)} uses "(s)".`, fix: 'Use the plural ("Attach files").' });
    if (isField(node) && /^(please|select|choose)\b/i.test(label(node))) add({ rule: 'writing-filler', nodeId: node.id, message: `${quote(label(node))} starts with a filler word.`, fix: 'Name the field, for example "Country" instead of "Select a country".' });
  }
}

/** Pega's layout and component rules for forms (product direction §3–4). */
function checkPegaRules(ctx: Ctx, usedFor?: UsedFor) {
  const { nodes, add, design } = ctx;
  const parents = new Map<string, StudioNode>();
  for (const node of nodes) for (const child of node.children) parents.set(child.id, node);
  const ancestors = (node: StudioNode) => { const out: StudioNode[] = []; for (let at = parents.get(node.id); at; at = parents.get(at.id)) out.push(at); return out; };
  for (const node of nodes) {
    if (node.kind !== 'tabs') continue;
    const count = tabNames(node).length;
    if (count > 7) add({ rule: 'tabs-count', nodeId: node.id, message: `${count} tabs. Pega keeps tabs to seven or fewer.`, fix: 'Merge tabs, or move rarely used content to a separate step or page.' });
    if (ancestors(node).some(item => item.kind === 'tabs')) add({ rule: 'tabs-nested', nodeId: node.id, message: 'These tabs sit inside other tabs.', fix: 'Use one row of tabs; show the inner content as sections or field groups.' });
  }
  if (usedFor === 'step') for (const node of nodes) if (node.kind === 'switch') add({
    rule: 'switch-in-form', nodeId: node.id, message: `${quote(label(node) || 'This switch')} is in a step form. Pega draws a Boolean as a checkbox there.`, fix: 'Use a checkbox; keep switches for settings that apply at once.',
    autofix: { label: 'Use a checkbox', apply: patchIf(node.id, item => item.kind === 'switch', () => ({ kind: 'checkbox' as const, name: 'Checkbox' })) },
  });
  const parts = normalizeStyle(design.theme.style).components ?? {};
  const capitals = (['button', 'badge'] as const).filter(part => (parts[part] as { uppercase?: boolean } | undefined)?.uppercase === true);
  if (capitals.length) add({ rule: 'uppercase-style', nodeId: design.root.id, message: `The design's ${capitals.join(' and ')} style sets text in capitals.`, fix: 'Turn off Capitals under Look → Components (it stays possible; Pega does not recommend it).' });
}

/** `{.Property}` placeholders in text: each should name a property Pega reports (any case), or a property under a page
 *  Pega reports (the catalogue lists only the embedded properties Pega shows; deeper ones are reported as maybe). */
function checkPlaceholders(ctx: Ctx, known: string[]) {
  const scoped = recordScopes(ctx.design.root);
  const lower = new Set(known.map(id => id.toLowerCase()));
  // A page is known when Pega reports it or any property under it (CookingDetails.CookingTime → CookingDetails).
  const pages = new Set(known.flatMap(id => id.toLowerCase().split('.').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('.'))));
  const underKnownPage = (path: string) => { const parts = path.toLowerCase().split('.'); return parts.length > 1 && pages.has(parts[0]); };
  for (const node of ctx.nodes) {
    // Inside a record layout "{.X}" is the record's (record-placeholder checks it against the sample); "{@P .X}" the case's.
    const text = `${node.text ?? ''}\n${node.detail ?? ''}`;
    const missing = [...new Set([...(scoped.has(node.id) ? [] : placeholdersIn(text)), ...casePlaceholders(text)])].filter(path => !lower.has(path.toLowerCase()));
    const unknown = missing.filter(path => !underKnownPage(path));
    const unsure = missing.filter(underKnownPage);
    if (unknown.length) ctx.add({
      rule: 'unknown-placeholder', nodeId: node.id,
      message: `${unknown.map(path => `{.${path}}`).join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not among the properties of the connected application. In Pega ${unknown.length > 1 ? 'they show' : 'it shows'} as nothing until the property exists and has a value.`,
      fix: 'Type {. in the text and pick a property from the list, or add the property to the case type in App Studio (Data model).',
    });
    if (unsure.length) ctx.add({
      rule: 'unknown-placeholder', nodeId: node.id, key: 'nested', severity: 'info', title: 'Property under a page: not confirmed',
      message: `${unsure.map(path => `{.${path}}`).join(', ')}: the page is known, but Pega does not list every property inside pages, so the studio cannot confirm ${unsure.length > 1 ? 'these' : 'this one'}. In Pega a missing one shows as nothing.`,
      fix: 'Check the name in App Studio (Data model → the page\'s data object), or pick a listed property after typing {.',
    });
  }
}

/** Audit P7: in Publishing mode "Pega fields" a field is Pega's own (pegaFieldKinds, or Display as for the others), and
 *  Pega applies only the conditions in its view and the flow action's validate rule (viewConditionUpdate and
 *  validateRule in pega-authoring.ts write them; the template applies only "shown when" to the field's region, studio.ts
 *  render → StudioRule). So the design's "required when", "read-only when" and value checks wait for Set up in Pega.
 *  Fields the template still draws (they need something Pega's field lacks, requirementsOf) and conversations apply
 *  their rules themselves. */
export function rulesWaitingForSetup(nodes: StudioNode[]): { node: StudioNode; waiting: string[] }[] {
  const inConversation = new Set(nodes.filter(node => node.kind === 'conversation').flatMap(node => flatten(node).map(item => item.id)));
  const out: { node: StudioNode; waiting: string[] }[] = [];
  for (const node of nodes) {
    if (!(pegaFieldKinds.has(node.kind) || displayAsFieldKinds.has(node.kind)) || inConversation.has(node.id) || templateDraws(node)) continue;
    const rules = node.rules as FieldRules | undefined;
    const { message: _message, ...check } = rules?.check ?? {};
    const waiting = [
      conditionClauses(rules?.required).some(clause => clause.property) ? '"required when"' : '',
      conditionClauses(rules?.readOnly).some(clause => clause.property) ? '"read-only when"' : '',
      Object.values(check).some(value => value !== undefined && value !== '') ? 'value checks' : '',
      rules?.warnMessage && conditionClauses(rules?.warn).some(clause => clause.property) ? '"warn when"' : '',
    ].filter(Boolean);
    if (waiting.length) out.push({ node, waiting });
  }
  return out;
}
const listed = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];
/** The publish dialog's note for mode "Pega fields" ('' when nothing waits): which fields' rules wait for Set up. */
export function pegaFieldRulesNote(design: Design): string {
  const found = rulesWaitingForSetup(flatten(design.root));
  if (!found.length) return '';
  return `With "Pega fields", Pega applies only what the view and the flow action's validate rule hold: ${found.map(({ node, waiting }) => `${node.text.trim() || node.name} (${listed(waiting)})`).join(', ')} ${found.length > 1 ? 'do' : 'does'} nothing in Pega until you run Set up in Pega (step 4) ("Add field conditions" and "Add server checks"), or set ${found.length > 1 ? 'them' : 'it'} with the field's gear in App Studio.`;
}
function checkPegaFieldRules(ctx: Ctx, atPublish: boolean) {
  const found = rulesWaitingForSetup(ctx.nodes);
  // At publish one line for the whole design (pilot P-5: the publish checks listed the same warning once per field);
  // while designing each field keeps its own note on the canvas.
  if (atPublish && found.length > 1) {
    ctx.add({
      rule: 'pega-field-rules-setup', nodeId: found[0].node.id, nodeIds: found.map(({ node }) => node.id), severity: 'warning',
      message: `${found.length} fields have rules Pega does not apply yet: ${found.map(({ node, waiting }) => `${nameOf(node)} (${listed(waiting)})`).join(', ')}. Published with "Pega fields", Pega draws these fields and applies only what their view and the flow action's validate rule hold, so these rules do nothing in Pega until Set up in Pega writes them there.`,
      fix: 'After publishing, run Set up in Pega with "Add field conditions" and "Add server checks" ticked (or set them with each field\'s gear in App Studio). With "Fields drawn by the template" the template applies them itself.',
    });
    return;
  }
  for (const { node, waiting } of found) ctx.add({
    rule: 'pega-field-rules-setup', nodeId: node.id, severity: atPublish ? 'warning' : 'info',
    message: `${nameOf(node)} has ${listed(waiting)}. Published with "Pega fields", Pega draws this field and applies only what its view and the flow action's validate rule hold, so ${waiting.length > 1 ? 'these do' : 'this does'} nothing in Pega until Set up in Pega writes ${waiting.length > 1 ? 'them' : 'it'} there.`,
    fix: 'After publishing, run Set up in Pega with "Add field conditions" and "Add server checks" ticked (or set them with the field\'s gear in App Studio). With "Fields drawn by the template" the template applies them itself.',
  });
}

/** Review A1: where a part's rules apply, for each part whose rules do not apply on every target (Checks "rule-targets",
 *  one line per part). The gaps (designing.md "Where the same rule differs"): a When rule only where Pega sends its result
 *  with the step; on a Pega field ("Pega fields" mode) required / read-only / checks only once Set up writes them, and
 *  Pega's field does not re-check its condition while typing in the form; a condition on a property no field fills never
 *  changes in Preview and the exported apps. (A conversation applies its questions' rules itself: StudioChat ruleOf.) */
export function ruleTargetGaps(node: StudioNode, context: { fieldsMode: 'pega' | 'editable' | 'snapshot'; screenProperties: ReadonlySet<string>; inConversation: boolean }): string[] {
  const rules = node.rules as FieldRules | undefined;
  if (!rules) return [];
  const gaps: string[] = [];
  const whens = [...new Set((['visible', 'required', 'readOnly', 'warn'] as const).map(key => whenRuleName(rules.pega?.[key])).filter(Boolean))];
  if (whens.length) gaps.push(`When rule ${whens.join(', ')}: applied in Run in Pega, the published form and the app on a Pega backend, where Pega sends its result with the step; not in the canvas Preview or the Constellation preview (there the part is shown, editable and not required).`);
  const pegaField = context.fieldsMode === 'pega' && !context.inConversation && (pegaFieldKinds.has(node.kind) || displayAsFieldKinds.has(node.kind)) && !templateDraws(node);
  if (pegaField) {
    const waiting = rulesWaitingForSetup([node])[0]?.waiting ?? [];
    if (waiting.length) gaps.push(`${listed(waiting)}: applied in the canvas Preview, the Constellation preview, Run in Pega and the exported apps; in the published form only after Set up in Pega writes ${waiting.length > 1 ? 'them' : 'it'} into Pega's view (Publishing mode "Pega fields").`);
    if (conditionClauses(rules.visible).some(clause => clause.property) || waiting.some(item => item.includes('when'))) gaps.push('In the published form Pega\'s field works out its condition when the step opens and does not re-check it while you type in the form\'s other fields.');
  }
  const unfilled = [...new Set(ruleProperties(rules).filter(property => !context.screenProperties.has(property) && !/^OperatorID\./.test(property)))];
  if (unfilled.length && !context.inConversation) gaps.push(`Reads ${unfilled.map(property => `.${property}`).join(', ')}, which no field here fills: the condition follows the case's value in Run in Pega, the published form and the app on a Pega backend, but never changes in the canvas Preview or a React app without Pega.`);
  return gaps;
}
/** Pega fields mode: a {.Property} in a Pega field's label is sent as written; Pega's way is Dynamic Text. A button
 *  hidden by a rule: a note that hiding is not security (Pega's Security FAQ). */
function checkPegaLabelsAndHiding(ctx: Ctx, fieldsMode: 'pega' | 'editable' | 'snapshot') {
  for (const node of ctx.nodes) {
    const pegaField = fieldsMode === 'pega' && (pegaFieldKinds.has(node.kind) || displayAsFieldKinds.has(node.kind)) && !templateDraws(node);
    if (pegaField && /\{\.[A-Za-z_][\w.]*\}/.test(node.text)) ctx.add({ rule: 'label-dynamic-text', nodeId: node.id, message: `${nameOf(node)}'s label has a {.Property}: Pega's own field shows it as written.`, fix: "In App Studio give the field a Dynamic Text label (Value type → Source from Library → Custom field label), or remove the value from the label." });
    if (node.kind === 'button' && node.rules?.visible) ctx.add({ rule: 'hide-not-security', nodeId: node.id, message: `${nameOf(node)} is hidden by a rule. People who should not use it can still reach the action another way.`, fix: "If it must not be used, secure the action in Pega (an access policy or the assignment's canPerform Access When rule); the rule only changes what people see." });
  }
}
function checkRuleTargets(ctx: Ctx, fieldsMode: 'pega' | 'editable' | 'snapshot') {
  const screenProperties = new Set(ctx.nodes.filter(isField).map(propertyName));
  const inConversation = new Set(ctx.nodes.filter(node => node.kind === 'conversation').flatMap(node => chatNodes(node).map(item => item.id)));
  for (const node of ctx.nodes) {
    const gaps = ruleTargetGaps(node, { fieldsMode, screenProperties, inConversation: inConversation.has(node.id) });
    if (gaps.length) ctx.add({ rule: 'rule-targets', nodeId: node.id, message: `${nameOf(node)}: ${gaps.join(' ')}`, fix: 'Nothing to change unless a target matters to you: then use a condition instead of a When rule, run Set up in Pega after publishing, or add a field for the property it reads.' });
  }
}

/** Conditions as Pega evaluates them: top to bottom; no "=" inside a value (Pega's @E parser rewrites the first single
 *  "=" to "==" before tokenising, quotes included — constellation-core `ho`); no list operators in Pega's grammar. */
function checkConditionsForPega(ctx: Ctx) {
  const order = new Map<string, number>();
  const listProperties = new Set<string>();
  ctx.nodes.forEach((node, index) => {
    if (!fieldKinds.has(node.kind)) return;
    const property = propertyName(node);
    if (!order.has(property)) order.set(property, index);
    if (node.kind === 'multiselect' || node.kind === 'checkboxgroup') listProperties.add(property);
  });
  // The values a property can take on this screen when every field that fills it has fixed choices (none read from a
  // data page, no free field): the union of their stored values. Left out when any other field fills the property.
  const fixedChoice = (node: StudioNode) => ['select', 'radio', 'togglegroup'].includes(node.kind) && !choiceSourceOf(node) && lines(node.detail).length > 0;
  const choiceValues = new Map<string, string[]>();
  const freeProperties = new Set<string>();
  ctx.nodes.forEach(node => {
    if (!fieldKinds.has(node.kind)) return;
    const property = propertyName(node);
    if (!fixedChoice(node)) { freeProperties.add(property); return; }
    choiceValues.set(property, [...new Set([...(choiceValues.get(property) ?? []), ...lines(node.detail).map(line => choiceParts(line).value)])]);
  });
  freeProperties.forEach(property => choiceValues.delete(property));
  ctx.nodes.forEach(node => {
    // Length / pattern on a value that is not free text (PG2): read as text (rules.ts valueProblem), so it never fails or checks the wrong thing.
    const check = (node.rules as FieldRules | undefined)?.check;
    if (!check || !fieldKinds.has(node.kind) || (check.minLength === undefined && check.maxLength === undefined && !check.pattern)) return;
    const lengthCheck = check.minLength !== undefined || check.maxLength !== undefined;
    const why = node.kind === 'checkbox' || node.kind === 'switch' ? 'holds true or false, checked as the text "true" / "false" (a pattern can block Submit when it is left unticked)'
      : node.kind === 'date' && lengthCheck ? 'is written in one format, so a length check on it always passes or always fails'
      : ['multiselect', 'checkboxgroup', 'tags'].includes(node.kind) ? 'is a list of choices, checked as one joined text, not choice by choice' : '';
    if (why) ctx.add({ rule: 'check-not-text', nodeId: node.id, message: `${node.name} ${why}.`, fix: node.kind === 'date' ? 'Remove the length check (a required date is checked by Required).' : 'Remove the length and pattern check; use Required, or a condition on the value.' });
  });
  const PEGA_REWRITE = /[A-Za-z0-9_)"'\s]=[A-Za-z0-9_("'\s]/;
  const GROUPED_NUMBER = /^\s*[-+]?\d{1,3}(?:[,.\s']\d{3})+(?:[.,]\d+)?\s*$/;
  ctx.nodes.forEach((node, index) => {
    const rules = node.rules as FieldRules | undefined;
    if (!rules) return;
    const clauses = (['visible', 'required', 'readOnly', 'warn'] as const).filter(key => key !== 'readOnly' || !alwaysHolds(rules.readOnly)).flatMap(key => conditionClauses(rules[key]).map(clause => ({ ...clause, warn: key === 'warn' }))).filter(clause => clause.property);
    const own = fieldKinds.has(node.kind) ? propertyName(node) : '';
    // A field's warning may read the field itself (Pega's "real-time feedback" on what was typed); fields below still count.
    const below = [...new Set(clauses.filter(clause => (clause.property === own && !clause.warn) || (order.get(clause.property) ?? -1) > index).map(clause => clause.property))];
    if (below.length) ctx.add({ rule: 'rule-reads-below', nodeId: node.id, message: `${node.name}'s condition reads ${below.map(property => `.${property}`).join(', ')}, which ${below.length > 1 ? 'are' : 'is'} ${below.includes(own) ? 'the part itself or ' : ''}placed below it. Conditions run top to bottom.`, fix: 'Move the field the condition reads above this part, or base the condition on a field above.' });
    const withEquals = clauses.filter(clause => clause.value && PEGA_REWRITE.test(` ${clause.value} `));
    if (withEquals.length) ctx.add({ rule: 'rule-value-equals', nodeId: node.id, message: `${node.name}'s condition compares with ${withEquals.map(clause => `"${clause.value}"`).join(', ')}; Pega rewrites the "=" in it, so the condition would not match in Pega.`, fix: 'Use a value without "=" (Pega compares values exactly).' });
    // "1,000" / "1.000" / "1 000": grouping separators make the value text, in Pega (quoted in the @E expression) and in
    // the studio (rules.ts compares numbers only for plain numerals), so comparisons go by text order.
    const grouped = clauses.filter(clause => clause.value && GROUPED_NUMBER.test(clause.value));
    if (grouped.length) ctx.add({ rule: 'rule-value-separator', nodeId: node.id, message: `${node.name}'s condition compares with ${grouped.map(clause => `"${clause.value}"`).join(', ')}; with separators it is text to Pega, so it compares as text, not as a number.`, fix: `Write the number without separators, e.g. ${(grouped[0].value ?? '').replace(/[,.\s']/g, '')} (or ${(grouped[0].value ?? '').replace(/[,\s']/g, '')} if the dot is a decimal point).` });
    // Any operator: Pega's == / != on a list (an object) is always false / true, so "is filled in" fails too.
    const onList = clauses.filter(clause => listProperties.has(clause.property));
    // A comparison or value no fixed choice can meet (PG3): e.g. "more than 5" on choices that are not numbers or ISO dates.
    const never = clauses.filter(clause => {
      const values = choiceValues.get(clause.property);
      return !!values && ![...values, ''].some(value => clauseHolds(clause, () => value));
    });
    if (never.length) {
      const clause = never[0], values = (choiceValues.get(clause.property) ?? []).filter(Boolean);
      const shown = `${values.slice(0, 4).join(', ')}${values.length > 4 ? ', …' : ''}`;
      ctx.add({ rule: 'rule-never-holds', nodeId: node.id, message: `In ${node.name}'s condition, ".${clause.property} ${RULE_OP_LABELS[clause.op]}${opNeedsValue(clause.op) ? ` ${clause.value ?? ''}` : ''}" is never true for the choices listed here (${shown}).`,
        fix: /^(gt|lt|gte|lte)$/.test(clause.op) ? 'Compare with "is" / "is not" on one of the choices, or, when the choices are ordered, store numbers as their values (label|value lines; this changes what is saved in Pega).'
          : opNeedsValue(clause.op) ? 'Use one of the stored choice values exactly (the part after "|" in a "label|value" line; case and spaces count).' : 'Use an operator that fits a choice field ("is" / "is not" one of the choices).' });
    }
    if (onList.length) ctx.add({ rule: 'rule-on-list', nodeId: node.id, message: `${node.name}'s condition uses "${onList[0].op}" on the list .${onList[0].property}; Pega has no list operators, so it never holds in Pega.`, fix: 'Base the condition on a single-value field (Pega cannot evaluate conditions on a list).' });
  });
}

function checkData(ctx: Ctx) {
  const { nodes, add } = ctx;
  for (const node of nodes) {
    const target = dataKinds[node.kind];
    if (target && !node.source?.dataPage && !(node.kind === 'datatable' && node.property)) add({
      rule: 'sample-data', nodeId: node.id,
      message: `${kindLabel(node.kind)} shows static sample data. In Pega, data comes from a data page, so these values will not appear in a real case.`,
      fix: isBindable(node.kind) ? 'Open the Data section → Data source and choose a Pega data page.' : `Bind to a data page: use ${target}.`,
      ...(isBindable(node.kind) ? { autofix: { label: 'Bind to a data page', apply: patchIf(node.id, item => !item.source, item => ({ source: defaultSource(item.kind as BindableKind) })) } } : {}),
    });
    if (isBindable(node.kind) && node.source) {
      const source = node.source;
      if (!source.dataPage) add({ rule: 'data-binding', nodeId: node.id, severity: 'error', title: 'Data page missing', message: 'This component is set to read from a Pega data page, but no data page is named.', fix: 'Enter the list data page name (for example D_CaseList) under Data source, or switch back to Sample data.' });
      const needed = isTableKind(node.kind) ? 1 : (roles[node.kind as BindableKind]?.length ?? 1);
      const mapped = source.fields.filter(Boolean).length;
      if (source.dataPage && (node.kind === 'stat' ? source.aggregate !== 'count' && !source.fields[0] : mapped < needed)) add({ rule: 'data-binding', nodeId: node.id, key: 'fields', title: 'Fields not mapped', message: `Map ${node.kind === 'datatable' ? 'at least one column' : roles[node.kind as BindableKind].join(', ').toLowerCase()} to data page properties so the component has something to show.`, fix: 'Fill in the property names under Data source (Load from Pega lists the available ones).' });
      // Filters and search run in Pega only on a queryable data page ("Allow querying"); otherwise the browser filters
      // the first page it got (Constellation 101 t/11942; a report definition source alone is not enough, live 26.1.1).
      const page = ctx.dataPages?.find(item => item.id === source.dataPage);
      if (page && page.queryable === false && (source.filters?.length || node.kind === 'search')) add({ rule: 'data-binding', nodeId: node.id, key: 'queryable', title: 'Data page cannot be queried', message: `${source.dataPage} does not allow querying, so Pega cannot ${node.kind === 'search' ? 'search' : 'filter'} it on the server: only the rows already loaded are ${node.kind === 'search' ? 'searched' : 'filtered'}.`, fix: `In Pega, open ${source.dataPage} and tick "Allow querying" (its source must be a report definition), or pick a queryable data page. Set up's own data pages allow it.` });
      // A row that opens its case or runs a case action on it reads the case key (pzInsKey, StudioData caseKeyOf); a report
      // without that column gives only pyID (forum t/14505). Named key properties are the designer's choice.
      const opensCase = actionKinds.has(node.kind) && (source.action === 'open' || source.action === 'action');
      if (source.dataPage && opensCase && !source.actionField?.trim() && !source.fields.some(field => field.replace(/^\./, '') === 'pzInsKey')) add({ rule: 'row-case-key', nodeId: node.id, message: `${node.name}'s items open their case by its key (pzInsKey). If ${source.dataPage} comes from a report definition without a pzInsKey column, each item has only its case ID.`, fix: 'Add pzInsKey as a column of the report definition behind the data page, or name the row property that holds the case key in Data → Data source → "Case key property".' });
      try { parseParameters(source.parameters); } catch (error) { add({ rule: 'data-binding', nodeId: node.id, key: 'params', severity: 'error', title: 'Invalid data page parameters', message: error instanceof Error ? error.message : 'Invalid parameters.', fix: 'Use a JSON object such as {"Status": "Open"}, or {} for none.' }); }
    }
    if (node.kind === 'table' || node.kind === 'datatable') {
      const [head = [], ...rows] = lines(node.detail).map(row => row.split(',').map(cell => cell.trim()));
      const bad = rows.map((row, index) => [index + 2, row.length] as const).filter(([, count]) => count !== head.length);
      if (head.length && bad.length) add({
        rule: 'table-columns', nodeId: node.id,
        message: `The header has ${head.length} column${head.length === 1 ? '' : 's'}, but ${bad.length === 1 ? `line ${bad[0][0]} has ${bad[0][1]}` : `lines ${bad.map(([line]) => line).join(', ')} differ`}. Misaligned cells show values under the wrong column.`,
        fix: 'Give every row the same number of comma-separated cells as the header.',
      });
    }
  }
}

/** Record layouts (src/record-source.ts): their source, what they hold, nesting,
 *  "@R" outside one, {.X} the sample lacks, mode against the data page's type (when connected), free canvases. */
function checkRecords(ctx: Ctx, dataPages: NonNullable<CheckOptions['dataPages']>) {
  const { nodes, add, design } = ctx;
  const scoped = recordScopes(design.root);
  const parents = new Map(nodes.flatMap(node => node.children.map(child => [child.id, node] as const)));
  for (const node of nodes) {
    const owner = scoped.get(node.id);
    // The record layout around this part (for a record layout: the one around it, its own parameters read that one).
    const inside = isRecordLayout(node) ? recordChain(design.root, node.id)[1] : owner;
    if (isRecordLayout(node)) {
      const record = node.record!;
      if (!record.dataPage) add({ rule: 'record-source', nodeId: node.id, key: 'page', message: `${nameOf(node)} is set to show a record, but no data page is named. Until then it shows its sample record everywhere.`, fix: 'Data section → Record source: enter the data page (D_Recipe for one record, D_RecipeList for one per row), or switch Record source to None.' });
      try { parseParameters(record.parameters); } catch (error) { add({ rule: 'record-source', nodeId: node.id, key: 'params', message: error instanceof Error ? error.message : 'Invalid parameters.', fix: 'Use a JSON object such as {"pyGUID": "@P .RecipeID"}, or {} for none.' }); }
      try { parseSample(record.sample); } catch (error) { add({ rule: 'record-source', nodeId: node.id, key: 'sample', severity: 'warning', message: error instanceof Error ? error.message : 'Invalid sample record.', fix: 'Type the sample as a JSON object, or read one with "Read a sample from Pega".' }); }
      const chain = recordChain(design.root, node.id);
      if (chain.length > MAX_RECORD_DEPTH) add({ rule: 'record-nesting', nodeId: node.id, key: 'depth', message: `${nameOf(node)} is a record layout ${chain.length} levels deep. Record layouts nest at most ${MAX_RECORD_DEPTH} deep.`, fix: 'Move it out of the record layout around it, or switch one of them to Record source None.' });
      if (record.mode === 'repeat' && chain.slice(1).some(outer => outer.record?.mode === 'repeat')) add({ rule: 'record-nesting', nodeId: node.id, key: 'repeat', message: `${nameOf(node)} repeats per row inside a layout that already repeats per row: every row would query its own list (rows × rows × parts).`, fix: 'Make one of them show one record, or show the inner list with a data part (a list or table whose parameters use "@R .Property").' });
      if (parents.get(node.id)?.kind === 'free') add({ rule: 'record-content', nodeId: node.id, key: 'free', message: `${nameOf(node)} sits on a free canvas: its copies (one per row) would overlap at the same position.`, fix: 'Convert the free canvas to a grid, or move the record layout into a stack or columns.' });
      if (node.options?.pegaGroup === true) add({ rule: 'record-content', nodeId: node.id, key: 'group', message: `${nameOf(node)} is set to show a record and to become a Pega group. A Pega group holds the case's fields; a record layout is drawn by the template. The two cannot be combined.`, fix: 'Turn off Data section → In Pega → Make it a Pega group, or switch Record source to None.' });
      const known = dataPages.find(page => page.id.toLowerCase() === record.dataPage.toLowerCase());
      if (known && (known.structure.toLowerCase() === 'page') !== (record.mode === 'single')) add({ rule: 'record-mode', nodeId: node.id, message: `${record.dataPage} is a ${known.structure.toLowerCase()} data page, but ${nameOf(node)} is set to ${record.mode === 'single' ? 'show one record' : 'repeat per row'}.`, fix: record.mode === 'single' ? 'Choose One per row, or a page data page (D_Recipe, looked up by its key).' : 'Choose One record, or a list data page (D_RecipeList).' });
      // What a record layout does where it ships (disclosure; wording only).
      add({ rule: 'record-behaviour', nodeId: node.id, message: `${nameOf(node)} shows ${record.mode === 'repeat' ? 'one copy per row, stacked one under another (a list), whatever the layout around it' : 'one record'}. Published, it makes the view a form template drawn by the studio (not a landing page or a widget). The React SDK starter, the SDK component and the engineers' handover draw it as designed without loading its record.`, fix: 'Nothing to change: this says what the layout does. Records load in a published Pega template, Run in Pega and the React app export.' });
      if (inside) for (const path of recordReferences(record.parameters)) if (!Object.prototype.hasOwnProperty.call(sampleOf(inside), path.split('.')[0]) && Object.keys(sampleOf(inside)).length) add({ rule: 'record-placeholder', nodeId: node.id, key: `param-${path}`, message: `"@R .${path}" reads ${nameOf(inside)}'s record, whose sample has no ${path}.`, fix: `Check the property name, or add ${path} to that layout's sample record.` });
    }
    if (inside) {
      const why = recordForbidden(node);
      if (why) add({ rule: 'record-content', nodeId: node.id, message: `${nameOf(node)} is inside ${nameOf(inside)}, which shows a record: ${why}. It is not drawn there (in Pega, Run in Pega or the exported app), even with this check switched off.`, fix: 'Move it out of the record layout. A record layout holds headings, text, metrics, badges, alerts, pictures and data parts.' });
      // Parts that still read the case inside a record layout: a bound hero's or alert's words, a "When clicked" target.
      const caseWords = (node.kind === 'hero' || node.kind === 'alert') && isBoundDisplay(node) && /\{\./.test(`${node.text}\n${node.detail}`);
      const clickWords = /\{(@P\s+)?\./.test(clickTargetOf(node));
      if (caseWords || clickWords) add({ rule: 'record-case-reads', nodeId: node.id, message: `${nameOf(node)} is inside ${nameOf(inside)}, but its ${caseWords ? 'words' : '"When clicked" target'} fill {.Property} from the case, not from the record.`, fix: caseWords ? 'Use a heading or text for record values, or unbind the banner (Data section → Pega property).' : 'Write the target without {.Property}, or move the part out of the record layout.' });
    }
    // "@R .X" in a data part's (or a nested record layout's) parameters needs a record layout around it.
    const parameters = [node.source?.dataPage ? node.source.parameters : '', ...(isRecordLayout(node) ? [node.record!.parameters] : [])].filter(Boolean);
    const around = inside;
    if (!around && parameters.some(text => recordReferences(text).length)) add({ rule: 'record-reference', nodeId: node.id, message: `${nameOf(node)} has a parameter "@R .Property", but no record layout is around it, so it has no record to read and waits.`, fix: 'Use "@P .Property" for a case value, or move the part into a record layout (Data section → Record source on a card, stack or columns).' });
    // "{.X}" inside a record layout reads the record: one its sample lacks is reported (only when the sample has values).
    if (owner) {
      const sample = sampleOf(owner);
      // A nested value ({.Customer.Name}) is checked only when the sample holds that page: a sample without the page at
      // all (typed flat, or read before pages were kept) says nothing about it.
      const lacking = [...new Set(plainPlaceholders(`${node.text ?? ''}\n${node.detail ?? ''}`))].filter(path => recordValueAt(sample, path) === undefined && (!path.includes('.') || recordValueAt(sample, path.split('.')[0]) !== undefined));
      if (Object.keys(sample).length && lacking.length) add({ rule: 'record-placeholder', nodeId: node.id, message: `${lacking.map(path => `{.${path}}`).join(', ')} ${lacking.length > 1 ? 'read' : 'reads'} ${nameOf(owner)}'s record, whose sample record has no such value. Inside a record layout {.Property} is the record's value, never the case's (that is {@P .Property}).`, fix: 'Check the property name against the data page, add it to the sample record (Read a sample from Pega), or write {@P .Property} for a case value.' });
    }
  }
}
const sampleOf = (node: StudioNode): Record<string, unknown> => { try { return parseSample(node.record?.sample ?? '{}'); } catch { return {}; } };

/** Kinds whose text is interface copy (headings, labels, buttons…), not content or data. */
const copyKinds: ReadonlySet<string> = new Set(['heading', 'button', 'badge', 'tabs', 'alert', 'link', 'hero', 'card', 'stat', 'empty', 'menubutton', 'quicklinks', 'toast', 'dialog', 'confirmation', 'errorstate']);
const isCopy = (node: StudioNode) => isField(node) || copyKinds.has(node.kind);
/** Short copy (a label or title), as opposed to running text. */
const isShortCopy = (node: StudioNode) => isField(node) || ['heading', 'button', 'badge', 'link', 'menubutton', 'stat'].includes(node.kind);

/** Columns a table fits in Pega's Utilities panel (368 px) without scrolling. */
const UTILITY_COLUMNS = 3;

/** Checks that follow from what the design is for (Design.usedFor or its inferred value). */
function checkUsedFor(ctx: Ctx, usedFor: UsedFor, atPublish: boolean) {
  const { design, add } = ctx;
  const content = flatten(design.root).filter(node => node.id !== design.root.id);
  const fields = content.filter(node => embeddedFieldKinds.has(node.kind));
  if (usedFor === 'widget' || usedFor === 'page') {
    const what = usedFor === 'widget' ? 'page content (a widget)' : 'an app page';
    // On an app page, an upload area or tags without a property work on the open case (its attachments, its tags).
    const caseAction = (node: StudioNode) => usedFor === 'page' && (node.kind === 'fileupload' || node.kind === 'tags') && !node.property.trim();
    for (const node of fields) if (!caseAction(node)) add({
      rule: 'used-for-widget-inputs', nodeId: node.id,
      message: `This design is used as ${what}, so values will not be saved: Pega saves what people type only from a step form.`,
      fix: 'Move the field to a step form, remove it, or set Used for to Step form in the design settings.',
    });
  }
  if (usedFor === 'widget') for (const node of content) {
    const columns = node.kind === 'datatable' ? (node.source?.dataPage ? node.source.fields.length : tableData(node.detail).head.length) : 0;
    if (columns > UTILITY_COLUMNS || node.kind === 'kanban') add({
      rule: 'used-for-widget-width', nodeId: node.id,
      message: node.kind === 'kanban'
        ? 'In the case page\'s Utilities panel a widget gets 368 px, so this board scrolls sideways there.'
        : `In the case page's Utilities panel a widget gets 368 px: this table has ${columns} columns, so it wraps tightly and may scroll sideways there.`,
      fix: node.kind === 'kanban' ? 'Place the widget in a case tab or on a landing page, or use a list for Utilities.' : `Keep ${UTILITY_COLUMNS} columns for Utilities (check it on the 368 artboard), or place the widget in a case tab or on a landing page.`,
    });
  }
  // Into Pega (step form, widget, field): the font must be one Pega ships, or Pega's screens around it differ.
  if (usedFor === 'step' || usedFor === 'widget' || usedFor === 'field') {
    const problems = pegaFontProblems(normalizeStyle(design.theme.style));
    if (problems.length) add({
      rule: 'pega-font', nodeId: design.root.id,
      message: `${problems.map(problem => `${problem.part === 'font' ? 'The text uses' : 'Headings use'} ${problem.family}`).join('; ')}, which Pega does not ship: Pega's own screens around this ${usedFor === 'step' ? 'form' : usedFor} and a Pega theme made from it would show another font.`,
      fix: `Use ${[...new Set(problems.map(problem => problem.useFamily))].join(' and ')} (Pega ships it), or upload the font to the Pega application yourself.`,
      autofix: { label: `Use ${[...new Set(problems.map(problem => problem.useFamily))].join(' and ')}`, apply: current => ({ ...current, theme: { ...current.theme, style: { ...normalizeStyle(current.theme.style), ...Object.fromEntries(problems.map(problem => [problem.part, problem.use])) } } }) },
    });
  }
  if (usedFor === 'field') {
    const node = fields.length === 1 ? fields[0] : undefined;
    const decision = node && dxFieldKinds.has(node.kind) ? dxDecision([node]) : undefined;
    // Your own component on a typed Pega property publishes as a Field too (pega-dx ownFieldOf; 2026-12-11: the damage
    // map was refused here although Export DX publishes it as a Field).
    const own = content.filter(item => item.kind === 'custom');
    const ownField = fields.length === 0 && own.length === 1 && dxDecision(own, design).type === 'Field';
    if (!ownField && (!node || decision?.type !== 'Field' || !decision.subtype)) add({
      rule: 'used-for-field-shape', nodeId: node ? node.id : design.root.id,
      message: fields.length === 0 ? 'This design is used as a single field but holds no field.'
        : fields.length > 1 ? `This design is used as a single field but holds ${fields.length} fields.`
        : `A ${kindLabel(node!.kind).toLowerCase()} has no matching Pega field type, so it cannot publish as a single field.`,
      fix: fields.length > 1 ? 'Keep one field, or set Used for to Step form.' : 'Use a text, number, currency, date or choice field, or set Used for to Page content.',
    });
  }
  if (usedFor === 'step') {
    const canvas = formCanvas(design);
    if (canvas) add({
      rule: 'used-for-step-grid', nodeId: canvas.id,
      message: "Pega forms are laid out on a grid (1–3 columns). This form is on a free canvas, so it publishes as a custom template with fixed positions: Pega's form layout and field widths do not apply.",
      fix: 'Convert this canvas to a grid so Pega\'s form layout and field widths apply? Components side by side become columns, the rest stack in order. You can undo. Keep the canvas if the exact positions matter more.',
      autofix: { label: 'Convert to a grid', apply: current => formCanvas(current)?.id === canvas.id ? convertFormToGrid(current, ctx.layout.sizes) : current },
    });
    if (!fields.length) add({
      rule: 'used-for-step-empty', nodeId: design.root.id,
      message: 'This step form has no fields, so the step only shows information.',
      fix: 'Add fields if people should enter something here; otherwise nothing to do.',
    });
    if (atPublish) for (const node of fields) if (!node.property.trim()) add({
      rule: 'used-for-step-unbound', nodeId: node.id,
      message: `“${label(node) || kindLabel(node.kind)}” has no Pega property. It is published bound to .${propertyName(node)} (from its label): if the case type has no such property, Pega refuses the whole Submit of the step.`,
      fix: 'Set the Data section → Pega property to an existing property (type . to pick one). Only tick Publish anyway if you will change the binding in the template\'s settings in App Studio before anyone uses the step.',
    });
    if (atPublish) for (const node of fields) if (node.kind === 'range' && node.property.trim() && !String(node.options.upperProperty ?? '').trim()) add({
      rule: 'used-for-step-unbound', nodeId: node.id,
      message: `“${label(node) || kindLabel(node.kind)}” has no upper value property, so its upper end is published unbound and saves nothing.`,
      fix: 'Set Options > Upper value property to a second number property, or give it one in the template\'s settings in App Studio after publishing.',
    });
  }
}

/** Checks for a screen that opens in a modal (Design.opensIn 'modal'): a case-wide action Pega opens over the case. */
function checkOpensIn(ctx: Ctx) {
  const { design, add, usedFor } = ctx;
  if (opensInOf(design) !== 'modal') return;
  if (usedFor && usedFor !== 'step') {
    add({ rule: 'modal-not-step', nodeId: design.root.id, message: `This design is set to open in a modal, but it is used as ${usedFor === 'widget' ? 'page content (a widget)' : usedFor === 'field' ? 'a single field' : 'an app page'}, so the setting is ignored.`, fix: 'Set Used for to Step form in the design settings, or set Opens in back to Page.' });
    return;
  }
  // Proven live on Pega 26.1.1 (2026-12-07): a case-wide action opened in the Work Portal's modal (Edit details) closed
  // after Submit with only a "Successfully submitted!" toast, while a flow step of the same case type (pyEnableConfirmView
  // on) ended on the confirmation view. So a Confirmation part here is never seen after Submit.
  for (const node of ctx.nodes) if (node.kind === 'confirmation') add({
    rule: 'modal-confirmation', nodeId: node.id,
    message: `${node.name || 'The confirmation'} is on a screen that opens in a modal. After Submit, Pega closes a case action's modal and shows a short success message instead of a confirmation screen, so nobody sees this part after Submit.`,
    fix: 'Remove it, or put it on the last step of the case flow (a screen that opens as a page).',
    autofix: { label: 'Remove the confirmation', apply: current => findNode(current.root, node.id)?.kind === 'confirmation' ? { ...current, root: removeNode(current.root, node.id) } : current },
  });
}

function checkLook(ctx: Ctx) {
  const { design, nodes, add } = ctx;
  const docs = UNSLOP_DOCS;
  for (const node of nodes) {
    const text = label(node);
    if (!text || node.kind === 'image') continue;
    if (hasEmoji(text) && (isCopy(node) || node.kind === 'text')) add({
      rule: 'look-emoji', nodeId: node.id, docs,
      message: `${quote(text)} has an emoji. Emoji in interface text make a screen look generated, and screen readers read each one out by name.`,
      fix: 'Remove the emoji; if the meaning needs a picture, add an Icon component.',
      autofix: withoutEmoji(text) ? { label: `Change to “${withoutEmoji(text)}”`, apply: patchIf(node.id, item => hasEmoji(label(item)), item => ({ text: withoutEmoji(label(item)) })) } : undefined,
    });
    if (hasExclamation(text) && isShortCopy(node)) add({
      rule: 'look-exclamation', nodeId: node.id, docs,
      message: `${quote(text)} ends on an exclamation mark, which reads as shouting in an interface.`,
      fix: 'State it plainly.',
      autofix: withoutExclamation(text) ? { label: `Change to “${withoutExclamation(text)}”`, apply: patchIf(node.id, item => hasExclamation(label(item)), item => ({ text: withoutExclamation(label(item)) })) } : undefined,
    });
    const hype = hypeWord(`${text} ${['text', 'hero', 'card', 'alert', 'empty'].includes(node.kind) ? node.detail : ''}`);
    if (hype && (isCopy(node) || node.kind === 'text')) add({
      rule: 'look-hype', nodeId: node.id, docs,
      message: `“${hype}” says nothing about what this screen does; it is the most common word in generated copy.`,
      fix: 'Say what happens, with the case’s own nouns, for example “Approve the claim in one step”.',
    });
    if (node.kind === 'heading' && isGreeting(text)) add({
      rule: 'look-greeting', nodeId: node.id, docs,
      message: `${quote(text)} greets instead of naming the page, so people cannot tell where they are.`,
      fix: 'Name the page, the case or the period, for example “My work” or “November 2026”.',
    });
    if (['heading', 'badge', 'button'].includes(node.kind) && /[A-Za-z]{3}/.test(text) && text === text.toUpperCase() && text.replace(/[^A-Za-z]/g, '').length > 3) add({
      rule: 'look-caps-heading', nodeId: node.id, docs,
      message: `${quote(text)} is in capitals, a template habit that is harder to read.`,
      fix: 'Use sentence case.',
      autofix: { label: `Change to “${sentenceCase(text)}”`, apply: patchIf(node.id, item => label(item) === label(item).toUpperCase(), item => ({ text: sentenceCase(label(item)) })) },
    });
    if (isShortCopy(node) && hasTrailingPeriod(text)) add({
      rule: 'look-trailing-period', nodeId: node.id, docs,
      message: `${quote(text)} ends with a period. Headings, buttons, badges and labels end without one.`,
      fix: 'Remove the period.',
      autofix: { label: `Change to “${text.slice(0, -1)}”`, apply: patchIf(node.id, item => hasTrailingPeriod(label(item)), item => ({ text: label(item).trim().slice(0, -1) })) },
    });
    if (node.kind === 'badge' && isStickerBadge(text)) add({
      rule: 'look-sticker-badge', nodeId: node.id, docs,
      message: `${quote(text)} is a marketing badge; on a work screen it competes with the status people need to see.`,
      fix: 'Remove it, or use the badge for a real status such as “Pending approval”.',
    });
  }
  // Colour and effects.
  const gradiented = nodes.filter(node => parseGradient(node.gradient));
  for (const node of gradiented) {
    const gradient = parseGradient(node.gradient)!;
    const kind = gradientKind(gradient.from, gradient.to);
    if (kind !== 'neutral') add({
      rule: 'look-hue-gradient', nodeId: node.id, docs,
      message: kind === 'violet'
        ? `${nameOf(node)} has a ${gradient.from} → ${gradient.to} gradient through purple, the most common look of generated screens.`
        : `${nameOf(node)} has a gradient from one colour to another (${gradient.from} → ${gradient.to}).`,
      fix: 'Use one surface colour. If you want depth, a gradient between two shades of the same colour.',
      autofix: { label: 'Remove the gradient', apply: patchIf(node.id, item => !!item.gradient, { gradient: '' }) },
    });
  }
  if (gradiented.length > 2) add({
    rule: 'look-gradients', nodeId: design.root.id, docs,
    message: `${gradiented.length} components have a gradient, so none of them stands out.`,
    fix: 'Keep a gradient on the one component that matters most, or on none.',
  });
  const style = normalizeStyle(design.theme.style);
  const effects = [style.surface === 'glass' && 'frosted glass', style.backdrop === 'mesh' && 'mesh glows', style.backdrop === 'gradient' && 'a gradient page', style.gradientButtons && 'gradient buttons', style.gradientAccent && 'gradient accent bars'].filter(Boolean) as string[];
  if (effects.length >= 3 || (effects.length >= 2 && (style.surface === 'glass' || style.backdrop === 'mesh'))) add({
    rule: 'look-effects', nodeId: design.root.id, docs,
    message: `The style uses ${effects.join(', ').replace(/, ([^,]*)$/, ' and $1')} at once, so every surface competes.`,
    fix: 'In Look → Style choose plain surfaces and a plain page; keep at most one effect.',
    autofix: { label: 'Quiet the style (soft surfaces, plain page, no gradient buttons or bars)', apply: current => ({ ...current, theme: { ...current.theme, style: { ...normalizeStyle(current.theme.style), surface: 'soft', backdrop: 'plain', gradientButtons: false, gradientAccent: false } } }) },
  });
  for (const node of nodes) if (node.interaction?.hover === 'glow') add({
    rule: 'look-glow', nodeId: node.id, docs,
    message: `${nameOf(node)} glows on hover; coloured glows are decoration rather than feedback.`,
    fix: 'Use Lift, or no hover effect.',
    autofix: { label: 'Use Lift instead', apply: patchIf(node.id, item => item.interaction?.hover === 'glow', item => ({ interaction: { ...item.interaction!, hover: 'lift' } })) },
  });
  const entering = nodes.filter(node => node.interaction?.enter && node.interaction.enter !== 'none');
  const entranceKinds = new Set(entering.map(node => node.interaction!.enter));
  if (entering.length > 4 || entranceKinds.size > 1) add({
    rule: 'look-entrances', nodeId: design.root.id, docs,
    message: `${entering.length} components have their own entrance (${[...entranceKinds].join(', ')}), so the screen arrives in pieces.`,
    fix: 'Leave entrances to the design’s motion setting (Look → Style → Motion), or use one kind for all.',
    autofix: { label: 'Use the design’s motion setting for all', apply: current => ({ ...current, root: (function walk(node: StudioNode): StudioNode { return { ...node, ...(node.interaction?.enter && node.interaction.enter !== 'none' ? { interaction: { ...node.interaction, enter: '' as const } } : {}), children: node.children.map(walk) }; })(current.root) }) },
  });
  // Spacing on the design's grid (Themes → Type → spacing grid; 4 px when none is set).
  // Any multiple of the unit is on the grid (28 or 104 are fine on a 4 px grid); off-grid values round to the nearest one.
  const unit = style.components.space?.unit || 4;
  const snap = (value: number) => value <= 0 ? 0 : Math.max(unit, Math.round(value / unit) * unit);
  const spacing = ['padding', 'gap', 'marginTop', 'marginBottom'] as const;
  const offGridNodes = nodes.filter(node => spacing.some(field => typeof node[field] === 'number' && node[field] !== snap(node[field])));
  if (offGridNodes.length) add({
    rule: 'look-off-grid', nodeId: design.root.id, docs,
    message: `${offGridNodes.length} component${offGridNodes.length === 1 ? ' has' : 's have'} padding, gaps or margins off the ${unit} px grid (multiples of ${unit}), which makes the rhythm uneven.`,
    fix: 'Snap the spacing to the grid (Look → Style → Spacing → Snap to the grid).',
    autofix: { label: `Snap spacing to the ${unit} px grid`, apply: current => ({ ...current, root: (function walk(node: StudioNode): StudioNode { const next = { ...node, children: node.children.map(walk) }; for (const field of spacing) if (typeof node[field] === 'number') next[field] = snap(node[field]); return next; })(current.root) }) },
  });
  const sparkStats = nodes.filter(node => node.kind === 'stat' && node.options?.sparkline !== false && !node.source);
  if (sparkStats.length >= 3 && sparkStats.length === nodes.filter(node => node.kind === 'stat').length) add({
    rule: 'look-sparklines', nodeId: sparkStats[0].id, docs,
    message: `All ${sparkStats.length} KPIs carry a sparkline, so the row is busy and no trend stands out.`,
    fix: 'Turn the sparkline off where the trend does not matter (Basics → Options → Sparkline).',
    autofix: { label: 'Keep the sparkline on the first KPI only', apply: current => ({ ...current, root: (function walk(node: StudioNode): StudioNode { return { ...node, ...(node.kind === 'stat' && node.id !== sparkStats[0].id ? { options: { ...node.options, sparkline: false } } : {}), children: node.children.map(walk) }; })(current.root) }) },
  });
}

/** Headings with a level (src/heading-level.ts): one page title, none skipped, none that competes with Pega's own title.
 *  Headings made before levels existed say nothing about their place, so they are not judged. */
function checkHeadingLevels(ctx: Ctx, options: CheckOptions) {
  const headings = ctx.nodes.filter(node => node.kind === 'heading');
  if (!headings.length || headings.some(node => !node.level)) return;
  const relevel = (change: (node: StudioNode) => StudioNode['level']) => (current: Design): Design => {
    const visit = (node: StudioNode): StudioNode => ({ ...node, ...(node.kind === 'heading' && node.level ? { level: change(node) } : {}), children: node.children.map(visit) });
    return { ...current, root: visit(current.root) };
  };
  const titles = headings.filter(node => node.level === 'page');
  // Until it is known where the design goes (chosen, used by a step, or being published), a page title is fine.
  const inPega = (options.usedFor ?? ctx.design.usedFor ?? 'page') !== 'page' && (!!ctx.design.usedFor || !!options.atPublish || !!ctx.stepNames?.length);
  if (titles.length && inPega) ctx.add({
    rule: 'heading-level', nodeId: titles[0].id,
    message: `Pega already shows a title above this design, so the page title "${titles[0].text.trim()}" would be a second one.`,
    fix: 'Move every heading down one level: the page title becomes a Section, sections become Subsections.',
    autofix: { label: 'Move headings down one level', apply: relevel(node => node.level === 'page' ? 'section' : 'subsection') },
  });
  else for (const extra of titles.slice(1)) ctx.add({
    rule: 'heading-level', nodeId: extra.id,
    message: `"${extra.text.trim()}" is a second page title. A page has one, so people and screen readers know what it is about.`,
    fix: 'Make it a Section.',
    autofix: { label: 'Make it a Section', apply: relevel(node => node.id === extra.id ? 'section' : node.level) },
  });
  const first = headings.findIndex(node => node.level === 'section'), sub = headings.findIndex(node => node.level === 'subsection');
  if (sub >= 0 && (first < 0 || first > sub)) ctx.add({
    rule: 'heading-level', nodeId: headings[sub].id,
    message: `The Subsection "${headings[sub].text.trim()}" has no Section above it, so a level is skipped.`,
    fix: 'Make it a Section.',
    autofix: { label: 'Make it a Section', apply: relevel(node => node.id === headings[sub].id ? 'section' : node.level) },
  });
}
/** Words of a title, compared without case, extra spaces or end punctuation. */
const titleWords = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.:!?·-]+$/, '').trim();
/** A heading that repeats the name of a step showing the design: Pega already shows the step name above the form. */
function checkStepHeading(ctx: Ctx) {
  const names = new Map((ctx.stepNames ?? []).map(name => [titleWords(name), name.trim()]));
  if (!names.size) return;
  for (const node of ctx.nodes) {
    if (node.kind !== 'heading') continue;
    const step = names.get(titleWords(node.text ?? ''));
    if (!step) continue;
    ctx.add({
      rule: 'heading-repeats-step', nodeId: node.id,
      message: `Pega shows the step name "${step}" above this form, so this heading repeats it: people read the same title twice.`,
      fix: 'Remove the heading, or make it say something the step name does not (what to check, what happens next).',
      autofix: {
        label: 'Remove the heading',
        apply: current => {
          const drop = (item: StudioNode): StudioNode => ({ ...item, children: item.children.filter(child => child.id !== node.id).map(drop) });
          return findNode(current.root, node.id) ? { ...current, root: drop(current.root) } : current;
        },
      },
    });
  }
}

const severityRank: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

/** Checks a design against Pega Constellation guidance. Sorted error > warning > info, then document order. */
/** Parts that write several values into one text property (ranking: one label per line; tags: one tag per line) against
 *  the most characters Pega keeps in it (data view metadata `maxLength`). Seen live on 26.1.1: a ranking of 100 recipe
 *  names in .ValidationNotes (256) made Pega refuse the Submit. */
const JOINED_VALUE_KINDS: ReadonlySet<Kind> = new Set(['ranking', 'tags']);
/** Parts whose saved value can easily be long: rich text saves HTML (with any pasted picture inside it) and a text area
 *  takes free text. On a short Text property (Pega keeps at most the property's Max length, sent as `maxLength` in the
 *  data view metadata; 256 seen live on 26.1.1) a longer value makes Pega refuse the Submit (forum t/14405: a file's content in a Text property). */
const LONG_VALUE_KINDS: ReadonlySet<Kind> = new Set(['richtext', 'textarea']);
const SHORT_TEXT = 256;
function checkPropertyLengths(ctx: Ctx, lengths: Record<string, number>) {
  for (const node of ctx.nodes) {
    if (LONG_VALUE_KINDS.has(node.kind)) {
      const property = propertyName(node);
      const limit = property ? lengths[property] : undefined;
      // Rich text grows with its markup: any known limit is worth a warning; a text area only on a short property.
      if (!limit || (node.kind === 'textarea' && limit > SHORT_TEXT)) continue;
      const what = node.kind === 'richtext' ? 'formatted text as HTML (a pasted picture too)' : 'free text';
      ctx.add({ rule: 'property-length', nodeId: node.id, message: `${node.name} saves ${what} into .${property}, and Pega keeps at most ${limit} characters there: a longer value makes Pega refuse the whole Submit.`, fix: 'Bind it to a paragraph (multi-line text) property, which has no such limit.' });
      continue;
    }
    if (!JOINED_VALUE_KINDS.has(node.kind)) continue;
    const property = propertyName(node);
    const limit = property ? lengths[property] : undefined;
    if (!limit) continue;
    const what = node.kind === 'ranking' ? "every item's label, one per line" : 'every tag, one per line';
    ctx.add({ rule: 'property-length', nodeId: node.id, message: `${node.name} writes ${what} into .${property}, and Pega keeps at most ${limit} characters there: a longer value makes Pega refuse the whole Submit.`, fix: `Bind it to a paragraph (multi-line text) property, which has no such limit, or keep the list short enough to fit ${limit} characters.` });
  }
}

export function checkDesign(design: Design, options: CheckOptions = {}): Issue[] {
  const disabled = new Set(options.disabled ?? []);
  const base = resolveTheme(design.theme);
  const colors: Record<string, string> = { ...base, ...(options.colors ?? {}) };
  const nodes = flatten(design.root);
  const order = new Map(nodes.map((node, index) => [node.id, index]));
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const ctx: Ctx = {
    layout: options.layout ?? {}, design, nodes, colors, usedFor: options.usedFor, pegaPatch: options.pegaPatch, dataPages: options.dataPages, stepNames: options.stepNames,
    add: ({ key, severity, title, ...issue }) => {
      if (disabled.has(issue.rule)) return;
      const info = ruleInfo(issue.rule);
      const id = `${issue.rule}:${issue.nodeId}${key ? `:${key}` : ''}`;
      if (seen.has(id)) return;
      seen.add(id);
      const result: Issue = { id, severity: severity ?? info.severity, title: title ?? info.title, ...issue };
      if (!result.autofix) delete result.autofix;
      issues.push(result);
    },
  };
  checkBinding(ctx);
  checkLayout(ctx);
  checkFreeCanvas(ctx);
  checkAccessibility(ctx);
  checkContent(ctx);
  checkWriting(ctx);
  checkPegaRules(ctx, options.usedFor);
  checkData(ctx);
  checkRecords(ctx, options.dataPages ?? []);
  checkLook(ctx);
  checkStepHeading(ctx);
  checkHeadingLevels(ctx, options);
  if (options.look === 'design') checkOtherMode(ctx, (options.fieldsMode ?? 'pega') === 'pega', options.lookAdjusted === true);
  if (options.knownProperties?.length) checkPlaceholders(ctx, options.knownProperties);
  if (options.propertyLengths) checkPropertyLengths(ctx, options.propertyLengths);
  checkConditionsForPega(ctx);
  if ((options.fieldsMode ?? 'pega') === 'pega') checkPegaFieldRules(ctx, options.atPublish === true);
  checkRuleTargets(ctx, options.fieldsMode ?? 'pega');
  checkPegaLabelsAndHiding(ctx, options.fieldsMode ?? 'pega');
  for (const node of ctx.nodes) {
    if (!(node.kind === 'card' || node.kind === 'column' || node.kind === 'row') || node.options?.pegaGroup !== true) continue;
    const others = flatten(node).filter(child => child.id !== node.id && !isContainer(child) && !fieldKinds.has(child.kind));
    if (others.length) ctx.add({ rule: 'pega-group-mixed', nodeId: node.id, message: `${node.name} is set to become one Pega group, but it also holds ${others.slice(0, 3).map(child => child.name).join(', ')}${others.length > 3 ? '…' : ''}. Pega's Group holds fields only, so the template draws this layout.`, fix: 'Move the other parts out of this layout, or turn the option off (Data section → In Pega → Make it a Pega group).' });
  }
  if (options.usedFor) checkUsedFor(ctx, options.usedFor, options.atPublish === true);
  checkOpensIn(ctx);
  for (const node of nodes) {
    const support = pegaSupport(node);
    if (support.level === 'unverified') {
      ctx.add({ rule: 'unverified-in-pega', nodeId: node.id, message: `${node.name || node.kind}: ${support.note}`, fix: 'Publish it and check it in Pega (and report what you find), or leave it out of what you publish.' });
      continue;
    }
    if (support.level !== 'picture' && support.level !== 'mockup' && support.level !== 'needs') continue;
    const titles = { picture: 'A picture in Pega', mockup: 'A mockup in Pega', needs: 'Needs data to be live in Pega' } as const;
    ctx.add({
      rule: 'picture-in-pega', nodeId: node.id, severity: options.atPublish ? 'warning' : 'info',
      title: titles[support.level],
      message: `${node.name || node.kind}: ${support.note}`,
      ...(support.level === 'picture' ? (() => { const autofix = retiredFix(node, ctx.design, options.usedFor); return autofix ? { autofix } : {}; })() : {}),
      fix: { mockup: 'Keep it for presenting the idea, or remove it before publishing.', needs: (node.kind === 'datatable' || node.kind === 'fieldgroups') && node.property && !node.source?.dataPage ? 'After publishing, place the page list in its region: Set up in Pega lists the App Studio steps.' : (['fieldgroups', 'map', 'casepreview'].includes(node.kind) ? 'Bind its property: Data section → Pega property.' : node.kind === 'inlineedit' ? 'Name a property on its lines ("Label | .Property").' : ['guidance', 'interaction', 'callpop'].includes(node.kind) ? 'Write {.Property} in its text or lines, e.g. "Customer | {.CustomerName}".' : node.record ? 'Name its data page: Data section → Record source.' : 'Pick its data page: Data section → Data source.'), picture: node.kind === 'pagination' ? 'Retired: tables and lists page themselves (Data section → Rows per page). The fix turns it into that setting on its table or list.' : node.kind === 'filters' ? 'Retired: tables and lists filter themselves (Data section → Filter boxes). The fix turns it into filter boxes on its table or list.' : 'Publish it knowing it is a picture, or leave it out of what you publish.' }[support.level],
    });
  }
  if (options.pegaPatch) for (const { node, requirement } of unmetRequirements(nodes, options.pegaPatch)) ctx.add({
    rule: 'pega-version', nodeId: node.id, key: requirement.id,
    message: `${requirement.label} needs Infinity ${requirement.minPatch} or newer, and your Pega server is ${options.pegaPatch} (Connect to Pega). ${requirement.why}`,
    fix: `${requirement.instead} If your server runs a newer version, pick it under Connect to Pega.`,
    ...(requirement.id === 'scanner' ? { autofix: { label: 'Use a text input', apply: patchIf(node.id, item => requirement.applies(item), item => ({ options: { ...item.options, type: 'text' } })) } } : {}),
    ...(requirement.id === 'previewpanel' ? { autofix: { label: 'Show the preview in place', apply: patchIf(node.id, item => requirement.applies(item), item => ({ options: { ...item.options, panel: false } })) } } : {}),
    ...(requirement.id === 'voice' ? { autofix: { label: 'Turn voice input off', apply: patchIf(node.id, item => requirement.applies(item), item => ({ options: { ...item.options, voice: false } })) } } : {}),
    ...(requirement.id === 'rewrite' ? { autofix: { label: 'Turn Rewrite with AI off', apply: patchIf(node.id, item => requirement.applies(item), item => ({ options: { ...item.options, rewrite: false } })) } } : {}),
  });
  return issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]
    || (order.get(a.nodeId) ?? 0) - (order.get(b.nodeId) ?? 0)
    || (ruleOrder.get(a.rule) ?? 0) - (ruleOrder.get(b.rule) ?? 0)
    || a.id.localeCompare(b.id));
}

export function summarize(issues: Issue[]): { error: number; warning: number; info: number } {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const issue of issues) counts[issue.severity]++;
  return counts;
}

export const issuesFor = (issues: Issue[], nodeId: string): Issue[] => issues.filter(issue => issue.nodeId === nodeId);

/** Applies every autofix in order; each step is re-validated with parseDesign and skipped if it fails. */
export function applyAllAutofixes(design: Design, issues: Issue[]): Design {
  let current = parseDesign(structuredClone(design));
  for (const issue of issues) {
    if (!issue.autofix) continue;
    try {
      current = parseDesign(structuredClone(issue.autofix.apply(current)));
    } catch {
      // An autofix that would produce an invalid design is skipped; the issue stays for manual fixing.
    }
  }
  return current;
}
