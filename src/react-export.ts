// Standalone React app export: every node renders with its resolved component library
// (shadcn/ui, Material UI, Ant Design, Fluent UI, Mantine, Carbon, React Bootstrap; Pega maps to MUI).
import { fontImports, fontPackage, gradientBox, normalizeStyle, reactHooks, styleCss, styleWebFonts } from './style.ts';
import { FOLD_CSS, foldOf } from './closed-sections.ts';
import { STUDIO_FOLD_TSX } from './runtime/studio-fold-source.ts';
import { INTERACTION_CSS, usesInteraction, withInteraction } from './interaction.ts';
import { clickLabelOf, clickTargetOf, columnTemplate, droppedLayouts, liveNavigationOf, containers, flatten, fieldKinds, freeHeight, freeName, freeStackCss, freeIds, initials, libraryOf, lines, parseDesign, propertyName, tableRows } from './studio.ts';
import { choiceParts, lookOf, pair, richMarkup, scaleOf } from './rich.ts';
import { dataSpec, isBindable, sampleRows } from './data-source.ts';
import type { BindableKind } from './data-source.ts';
import { STUDIO_DATA_TSX } from './runtime/studio-data-source.ts';
import { STUDIO_RECORD_TSX } from './runtime/studio-record-source.ts';
import { forbiddenInRecords, isRecordLayout, recordSpecOf } from './record-source.ts';
import { STUDIO_RULES_TS } from './runtime/studio-rules-source.ts';
import { readsOperatorIn, whenRuleName } from './rules.ts';
import { STUDIO_CHAT_TSX } from './runtime/studio-chat-source.ts';
import { STUDIO_WIDGETS_TSX } from './runtime/studio-widgets-source.ts';
import { CUSTOM_COMPONENTS_TS } from './runtime/studio-custom-source.ts';
import { REACT_CONTRACT, themeStyle, valuesOf } from './custom-components.ts';
import { nodeHash } from './pega-components.ts';
import { EXPORTED_BOUND_HELPERS, EXPORTED_LIST_EMPTY, emptyDataNode, emptyListOf, exportedBound, isBoundDisplay, isStageProgress } from './pega-bound-display.ts';
import type { CustomPackage } from './custom-components.ts';
import { headingRank, type HeadingPlace } from './heading-level.ts';
import { choiceSourceOf, dynamicKinds, widgetColors, widgetSpec } from './widgets.ts';
import { dateTypeOf, hidesTyping, htmlInputType, isNumericInput, phoneBlur } from './field-types.ts';
/** A typed value expression: numbers for number, currency and percentage inputs (Pega numeric properties). */
const numeric = (item: StudioNode, expr: string) => isNumericInput(item) ? `${expr} === '' ? '' : Number(${expr})` : expr;
import { chatFields, chatNodes, chatSpec } from './chat.ts';
import { CHART_TS, GAUGE_TS, RICH_TS, STUDIO_CASE_TSX } from './runtime/studio-case-source.ts';
import { STUDIO_EDIT_TS } from './runtime/studio-edit-source.ts';
import { fieldLine } from './edit-widget.ts';
import { EXPORT_NOTE } from './export-note.ts';
import { STUDIO_ACTIVE_TSX } from './runtime/studio-active-source.ts';

/** Interactive parts the exported app draws as real controls (src/runtime/StudioActive.tsx, E16): what the published
 * template's StudioInteractive.tsx does inside Pega. Buttons, tabs and accordions are the libraries' own controls. */
const activeKinds: ReadonlySet<string> = new Set(['link', 'menubutton', 'quicklinks', 'dialog', 'popover', 'toast', 'carousel', 'tree', 'lightbox', 'search']);
/** A button's target (its Detail, as StudioInteractive.tsx targetOf reads it): an https address, a case or a case action. */
/** Hold to confirm's bar and hint (exported app only). Without motion the bar fills at once while held. */
export const HOLD_CSS = [
  '.studio-hold { display: inline-grid; gap: 4px; width: fit-content; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }',
  '.studio-hold-bar { height: 3px; border-radius: 2px; overflow: hidden; background: color-mix(in srgb, var(--muted-foreground) 22%, transparent); }',
  '.studio-hold-bar i { display: block; width: 0; height: 100%; background: var(--primary); }',
  '.studio-hold[data-holding="true"] .studio-hold-bar i { width: 100%; transition: width 1s linear; }',
  '.studio-hold-hint { font-size: 12px; line-height: 1.3; color: var(--muted-foreground); }',
  '@media (prefers-reduced-motion: reduce) { .studio-hold[data-holding="true"] .studio-hold-bar i { transition: none; } }',
].join('\n');
/** A button with Hold to confirm on and a case or case action target (links open straight from the click). */
const holdsToConfirm = (item: StudioNode) => item.kind === 'button' && item.options?.hold === true && /^(case|action):/i.test(buttonTarget(item));
const buttonTarget = (item: StudioNode) => { const value = String(item.detail ?? '').trim(); return /^(https:\/\/\S+|(case|action):\s*\S.*)$/i.test(value) ? value : ''; };
import { STUDIO_DATES_TS } from './runtime/studio-dates-source.ts';

/** Pega widgets that show the open case (or the user's work) live in the exported app on a Pega backend. */
export const caseWidgetKinds: ReadonlySet<string> = new Set(['casesummary', 'stages', 'todo', 'pulse', 'attachments', 'details', 'fileupload', 'appnav', 'relatedcases', 'casepreview', 'stakeholders', 'casehierarchy']);
/** The studio's node type, reduced to what rich.ts reads, for exported apps that draw live Pega widgets. */
export const STUDIO_NODE_TS = `// The studio's component type, reduced to what rich.ts reads.\nexport interface StudioNode { id: string; kind: string; name: string; text: string; detail: string; value: number; required: boolean; tone: string; options: Record<string, string | number | boolean>; [key: string]: any }\n`;
import type { Design, StudioNode, Tone } from './studio.ts';
import { libraryInfo, ramp } from './libraries.ts';
import type { Library } from './libraries.ts';
import { resolveTheme, themeCss, themes } from './themes.ts';

const js = (text: string) => JSON.stringify(text);
/** Text a person sees (labels, headings, button text, placeholders, table cells…): "{.Property}" in it shows the case's
 * value at run time through the view's fill() (values entered here, else the open case's; E12), like Pega's own
 * "{.Property}" text and the runner's fillCase (src/runtime/StudioInteractive.tsx); other text is a plain literal. */
const tx = (text: string) => /\{(?:@P\s+)?\.[A-Za-z_][\w.]*\}/.test(String(text ?? '')) ? `fill(${JSON.stringify(text)})` : JSON.stringify(text);
type Emit = (item: StudioNode, c: Ctx) => string | undefined;
interface Ctx {
  /** Headings with a level: the heading rank here (1–4). */
  rank: 1 | 2 | 3 | 4;
  /** Element id for labels. */
  id: string;
  /** JS string literal of the property name. */
  prop: string;
  /** Expression reading the current value. */
  value: string;
  /** Expression `(value) => void` that stores the value. */
  set: string;
  /** `{"Label"}` JSX text. */
  label: string;
  options: string[];
  /** One "Name | Text" line (tabs, accordion): the name before the first "|" and its body (the part's text when none). */
  entries: { label: string; body: string }[];
  /** One element per choice: `tpl` gets JS expressions for the value, label and an element id. Fixed choices are written
   *  out; choices from a data page (exported app on a Pega backend) are mapped at run time. */
  each: (tpl: (value: string, label: string, id: string) => string) => string;
  /** The choices as a JS array expression: the fixed strings (`objects`: { value, label }), or { value, label } records. */
  list: (objects?: boolean) => string;
  /** Expression of the first choice's value ('' without choices). */
  first: string;
  style: string;
  /** Rendered children (containers only). */
  kids: () => string;
  use: (module: string, ...names: string[]) => void;
}
/** A label with an aria-hidden " *" when required (the control carries `required`); for required-when rules (item.required holds an expression) decided at run time. */
const starLabel = (item: StudioNode, hidden = false) => {
  // Carbon's DatePickerInput takes no `required` prop: its label says "(required)" in Carbon's own hidden class.
  const mark = `<span aria-hidden="true"> *</span>${hidden ? '<span className="cds--visually-hidden"> (required)</span>' : ''}`;
  return typeof item.required === 'string' ? `<>{${tx(item.text)}}{${item.required} && <>${mark}</>}</>` : item.required ? `<>{${tx(item.text)}}${mark}</>` : tx(item.text);
};
const toneTo = <T,>(map: Record<Tone, T>, tone: Tone) => map[tone];
const buttonKind = (item: StudioNode) => item.variant || (item.tone === 'neutral' ? 'outline' : item.tone === 'red' ? 'destructive' : 'default');
/** A tags field's value as Pega's template keeps it: one text value, one tag per line (src/pega-fields.ts tagsOf); the
 *  case's tags, never the design's choices (shown as the design's picture in the exported app, live RC-15001). */
const tagList = (c: Ctx) => `String(${c.value} ?? '').split(/\\r?\\n/).map(tag => tag.trim()).filter(Boolean)`;
const tagsSet = (c: Ctx) => `((next: string[]) => ${c.set}(next.join('\\n')))`;
/** A slider's or range's bounds as Pega's template has them (Minimum, Maximum, Step; src/pega-fields.ts fieldDefinitions). */
const numberOption = (item: StudioNode, key: string, fallback: number) => typeof item.options[key] === 'number' && Number.isFinite(item.options[key]) ? Number(item.options[key]) : fallback;
const boundsOf = (item: StudioNode) => scaleOf(item);
/** A slider's sample on its scale, for the libraries' sliders: `min`/`max`/`step` props, the sample kept inside. */
const sliderSample = (item: StudioNode) => { const { min, max } = boundsOf(item); return Math.min(max, Math.max(min, item.value)); };
/** A range's upper value property (a separate number, Pega's template "Upper value property"); '' without one. */
export const upperPropertyOf = (item: StudioNode) => item.kind === 'range' && typeof item.options.upperProperty === 'string' ? item.options.upperProperty.trim().replace(/^\./, '') : '';
/** A number from the case: the case's value; empty ('' or none) shows `empty` (the bound's end) on a case, the design's
 *  sample only without one (the prototype). */
const caseNumber = (value: string, empty: number, sample: number) => `((value: unknown) => value === undefined || value === null || value === '' ? (context ? ${empty} : ${sample}) : Number(value))(${value})`;

const shadcn: Emit = (item, c) => {
  const ui = (file: string, ...names: string[]) => c.use(`@/components/ui/${file}`, ...names);
  // The star is for the eye only (aria-hidden); a control without its own `required` (input/date: required, rating's
  // radiogroup: aria-required) gets a hidden "(required)", so it is said once.
  const mark = `<span aria-hidden="true" className="text-destructive"> *</span>${item.kind === 'input' || item.kind === 'date' || item.kind === 'rating' ? '' : '<span className="sr-only"> (required)</span>'}`;
  const req = typeof item.required === 'string' ? `{${item.required} && <>${mark}</>}` : item.required ? mark : '';
  const wrap = (control: string) => { ui('label', 'Label'); return `<div className="grid gap-2"${c.style}><Label htmlFor={${js(c.id)}}>${c.label}${req}</Label>${control}</div>`; };
  switch (item.kind) {
    case 'heading': if (item.level) return `<h${c.rank} className="${({ page: 'text-2xl', section: 'text-xl', subsection: 'text-base' })[item.level]} font-semibold tracking-tight"${c.style}>${c.label}</h${c.rank}>`; return `<h2 className="text-xl font-semibold tracking-tight"${c.style}>${c.label}</h2>`;
    case 'text': return `<p className="text-sm text-muted-foreground"${c.style}>${c.label}</p>`;
    case 'button': ui('button', 'Button'); return `<Button variant="${buttonKind(item)}" className="w-fit"${c.style}>${c.label}</Button>`;
    case 'badge': ui('badge', 'Badge'); return `<Badge variant="${item.variant || toneTo({ neutral: 'secondary', purple: 'default', green: 'secondary', amber: 'outline', red: 'destructive' }, item.tone)}"${c.style}>${c.label}</Badge>`;
    case 'alert': ui('alert', 'Alert', 'AlertTitle', 'AlertDescription'); return `<Alert${item.tone === 'red' ? ' variant="destructive"' : ''}${c.style}><AlertTitle>${c.label}</AlertTitle><AlertDescription>{${tx(item.detail)}}</AlertDescription></Alert>`;
    case 'divider': ui('separator', 'Separator'); return `<Separator${c.style} />`;
    case 'input': ui('input', 'Input'); return wrap(`<Input id={${js(c.id)}} type="${htmlInputType(item)}" placeholder={${tx(item.detail)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(${numeric(item, 'e.target.value')})}${phoneBlur(item, c.set)} />`);
    case 'date': ui('input', 'Input'); return wrap(`<Input id={${js(c.id)}} type="${htmlInputType(item)}" required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`);
    case 'textarea': ui('textarea', 'Textarea'); return wrap(`<Textarea id={${js(c.id)}} placeholder={${tx(item.detail)}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`);
    case 'select': ui('select', 'Select', 'SelectContent', 'SelectItem', 'SelectTrigger', 'SelectValue'); return wrap(`<Select value={${c.value} as string | undefined} onValueChange={${c.set}}><SelectTrigger id={${js(c.id)}} className="w-full"><SelectValue placeholder="Select an option" /></SelectTrigger><SelectContent>${c.each((value, label) => `<SelectItem value={${value}}>{${label}}</SelectItem>`)}</SelectContent></Select>`);
    case 'checkbox': ui('checkbox', 'Checkbox'); ui('label', 'Label'); return `<div className="flex items-center gap-2"${c.style}><Checkbox id={${js(c.id)}} checked={!!${c.value}} onCheckedChange={value => ${c.set}(value === true)} /><Label htmlFor={${js(c.id)}}>${c.label}${req}</Label></div>`;
    case 'switch': ui('switch', 'Switch'); ui('label', 'Label'); return `<div className="flex items-center gap-2"${c.style}><Switch id={${js(c.id)}} checked={!!${c.value}} onCheckedChange={${c.set}} /><Label htmlFor={${js(c.id)}}>${c.label}${req}</Label></div>`;
    case 'radio': ui('radio-group', 'RadioGroup', 'RadioGroupItem'); ui('label', 'Label'); return `<div className="grid gap-2"${c.style}><Label id={${js(`${c.id}-label`)}}>${c.label}${req}</Label><RadioGroup aria-labelledby={${js(`${c.id}-label`)}} value={${c.value} as string | undefined} onValueChange={${c.set}}>${c.each((value, label, id) => `<div className="flex items-center gap-2"><RadioGroupItem value={${value}} id={${id}} /><Label htmlFor={${id}}>{${label}}</Label></div>`)}</RadioGroup></div>`;
    // The group is named by its label (aria-labelledby), so the label's hidden "(required)" is part of its name.
    case 'togglegroup': ui('label', 'Label'); return `<div className="grid gap-2"${c.style}><Label id={${js(`${c.id}-label`)}}>${c.label}${req}</Label><div role="group" aria-labelledby={${js(`${c.id}-label`)}} className="inline-flex w-fit flex-wrap rounded-md border p-0.5">${c.each((value, label) => `<button type="button" aria-pressed={${c.value} === ${value}} onClick={() => ${c.set}(${value})} className={${c.value} === ${value} ? 'rounded px-3 py-1.5 text-sm bg-primary text-primary-foreground shadow-sm' : 'rounded px-3 py-1.5 text-sm text-muted-foreground'}>{${label}}</button>`)}</div></div>`;
    case 'slider': { ui('slider', 'Slider'); const { min, max, step } = boundsOf(item); return wrap(`<Slider id={${js(c.id)}} value={[Number(${c.value} ?? (context ? ${min} : ${sliderSample(item)}))]} min={${min}} max={${max}} step={${step}} onValueChange={([value]) => ${c.set}(value)} />`); }
    // A range: the lower value in the property, the upper one in its own property (Pega's template; live RC-15002 it was
    // the design's picture, 25 – 75, on a case with no values). Without an upper property only the lower value is kept.
    case 'range': {
      ui('slider', 'Slider');
      const { min, max, step } = boundsOf(item);
      const upper = upperPropertyOf(item);
      const lowSample = Math.min(max, Math.max(min, item.value));
      const highSample = Math.min(max, Math.max(min, numberOption(item, 'high', max)));
      const lower = caseNumber(c.value, min, lowSample);
      const high = upper ? caseNumber(`read(${js(upper)})`, max, highSample) : String(max);
      const shown = `((low: unknown, high: unknown) => low === undefined || low === null || low === '' ? (context ? '—' : \`${lowSample} – ${highSample}\`) : \`\${low}\${high === undefined || high === null || high === '' ? '' : ' – ' + high}\`)(${c.value}, ${upper ? `read(${js(upper)})` : 'undefined'})`;
      return wrap(`<div className="grid gap-1"><span className="text-xs text-muted-foreground">{${shown}}</span><Slider id={${js(c.id)}} value={[${lower}, ${high}]} min={${min}} max={${max}} step={${step}} minStepsBetweenThumbs={0} aria-label={${tx(item.text)}} onValueChange={([low, high]) => { ${c.set}(low);${upper ? ` set(${js(upper)})(high);` : ''} }} /></div>`);
    }
    case 'progress': { ui('progress', 'Progress'); ui('label', 'Label'); const value = Math.min(100, Math.max(0, item.value)); return `<div className="grid gap-2"${c.style}><Label>${c.label}</Label><Progress value={${value}} aria-label={${tx(item.text || 'Progress')}} /></div>`; }
    // Tags: the case's tags as chips (× takes one out), typed ones added with Enter or a comma (a fixed choice by its
    // label), as Pega's template does; the choices are suggestions.
    case 'tags': {
      const removable = item.options.removable !== false;
      return wrap(`{(() => { const tags = ${tagList(c)}; const choices: { value: string; label: string }[] = ${c.list(true)}; const save = ${tagsSet(c)}; const labelOf = (key: string) => choices.find(choice => choice.value === key)?.label ?? key; const add = (input: HTMLInputElement) => { const text = input.value.trim(); input.value = ''; if (!text) return; const key = choices.find(choice => choice.label === text)?.value ?? text; if (!tags.includes(key)) save([...tags, key]); }; return <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">{tags.map(tag => <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">{labelOf(tag)}${removable ? `<button type="button" aria-label={'Remove ' + labelOf(tag)} className="opacity-60 hover:opacity-100" onClick={() => save(tags.filter(item => item !== tag))}>×</button>` : ''}</span>)}<input id={${js(c.id)}} className="min-w-20 flex-1 border-0 bg-transparent text-sm outline-none" placeholder="Add…" list={${js(`${c.id}-choices`)}} onKeyDown={event => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); add(event.currentTarget); } }} onBlur={event => add(event.currentTarget)} /><datalist id={${js(`${c.id}-choices`)}}>{choices.map(choice => <option key={choice.value} value={choice.label} />)}</datalist></div>; })()}`);
    }
    // A rating is a field (it was a picture of the design's stars, not editable, live RC-13022): the ARIA radio-group
    // pattern — one tab stop, arrow keys, Home/End, labelled by its label; a second click on the chosen star clears an
    // optional rating. The design's sample only shows without a case (the prototype).
    case 'rating': {
      const max = Number(item.options.max) || 5;
      const sample = Math.min(max, Math.max(0, item.value));
      const now = `Number(${c.value} ?? (context ? 0 : ${sample}))`;
      const labelId = js(`${c.id}-label`);
      ui('label', 'Label');
      return `<div className="grid gap-2"${c.style}><Label id={${labelId}}>${c.label}${req}</Label><div role="radiogroup" aria-labelledby={${labelId}} aria-required={${item.required}} className="flex gap-1">{Array.from({ length: ${max} }, (_, index) => index + 1).map(star => <button key={star} type="button" role="radio" aria-checked={${now} === star} aria-label={\`\${star} of ${max}\`} tabIndex={${now} === star || (${now} < 1 && star === 1) ? 0 : -1} onClick={() => ${c.set}(${now} === star && !(${item.required}) ? '' : star)} onKeyDown={event => { const keys: Record<string, number> = { ArrowRight: Math.min(${max}, star + 1), ArrowUp: Math.min(${max}, star + 1), ArrowLeft: Math.max(1, star - 1), ArrowDown: Math.max(1, star - 1), Home: 1, End: ${max} }; const next = keys[event.key]; if (!next) return; event.preventDefault(); ${c.set}(next); (event.currentTarget.parentElement?.children[next - 1] as HTMLElement | undefined)?.focus(); }} className={${now} >= star ? 'text-2xl leading-none text-primary' : 'text-2xl leading-none text-muted-foreground'}>{${now} >= star ? '★' : '☆'}</button>)}</div></div>`;
    }
    case 'tabs': { ui('tabs', 'Tabs', 'TabsList', 'TabsTrigger', 'TabsContent'); return `<Tabs defaultValue="0"${c.style}><TabsList className="max-w-full overflow-x-auto">${c.entries.map((tab, index) => `<TabsTrigger value="${index}">{${tx(tab.label)}}</TabsTrigger>`).join('')}</TabsList>${c.entries.map((tab, index) => `<TabsContent value="${index}" className="text-sm text-muted-foreground">{${tx(tab.body)}}</TabsContent>`).join('')}</Tabs>`; }
    case 'accordion': ui('accordion', 'Accordion', 'AccordionItem', 'AccordionTrigger', 'AccordionContent'); return `<Accordion type="single" collapsible${c.style}>${c.entries.map((entry, index) => `<AccordionItem value="${index}"><AccordionTrigger>{${tx(entry.label)}}</AccordionTrigger><AccordionContent>{${tx(entry.body)}}</AccordionContent></AccordionItem>`).join('')}</Accordion>`;
    case 'avatar': ui('avatar', 'Avatar', 'AvatarFallback'); return `<div className="flex items-center gap-3"${c.style}><Avatar><AvatarFallback>{${js(initials(item.text))}}</AvatarFallback></Avatar><div><p className="text-sm font-medium">${c.label}</p><p className="text-xs text-muted-foreground">{${tx(item.detail)}}</p></div></div>`;
    case 'table': { ui('table', 'Table', 'TableBody', 'TableCell', 'TableHead', 'TableHeader', 'TableRow'); const [head = [], ...rows] = tableRows(item.detail); return `<Table aria-label={${tx(item.text)}}${c.style}><TableHeader><TableRow>${head.map(cell => `<TableHead>{${tx(cell)}}</TableHead>`).join('')}</TableRow></TableHeader><TableBody>${rows.map(row => `<TableRow>${row.map(cell => `<TableCell>{${tx(cell)}}</TableCell>`).join('')}</TableRow>`).join('')}</TableBody></Table>`; }
    case 'card': ui('card', 'Card'); return `<Card className="flex flex-col"${c.style}>\n${c.kids()}\n</Card>`;
  }
  return undefined;
};

const mui: Emit = (item, c) => {
  const m = (...names: string[]) => c.use('@mui/material', ...names);
  const severity = toneTo({ neutral: 'info', purple: 'info', green: 'success', amber: 'warning', red: 'error' }, item.tone);
  switch (item.kind) {
    case 'heading': if (item.level) { m('Typography'); return `<Typography variant="${({ page: 'h5', section: 'h6', subsection: 'subtitle1' })[item.level]}" component="h${c.rank}"${c.style}>${c.label}</Typography>`; } m('Typography'); return `<Typography variant="h5" component="h2"${c.style}>${c.label}</Typography>`;
    case 'text': m('Typography'); return `<Typography variant="body2" color="text.secondary"${c.style}>${c.label}</Typography>`;
    case 'button': { m('Button'); const kind = buttonKind(item); return `<Button variant="${kind === 'default' || kind === 'destructive' ? 'contained' : kind === 'outline' || kind === 'secondary' ? 'outlined' : 'text'}"${kind === 'destructive' ? ' color="error"' : ''} sx={{ width: 'fit-content' }}${c.style}>${c.label}</Button>`; }
    case 'badge': m('Chip'); return `<Chip size="small" label={${tx(item.text)}} color="${toneTo({ neutral: 'default', purple: 'primary', green: 'success', amber: 'warning', red: 'error' }, item.tone)}" sx={{ width: 'fit-content' }}${c.style} />`;
    case 'alert': m('Alert', 'AlertTitle'); return `<Alert severity="${severity}"${c.style}><AlertTitle>${c.label}</AlertTitle>{${tx(item.detail)}}</Alert>`;
    case 'divider': m('Divider'); return `<Divider${c.style} />`;
    case 'input': m('TextField'); return `<TextField id={${js(c.id)}} type="${htmlInputType(item)}" label={${tx(item.text)}} placeholder={${tx(item.detail)}} required={${item.required}} fullWidth size="small" value={${c.value} ?? ''} onChange={e => ${c.set}(${numeric(item, 'e.target.value')})}${phoneBlur(item, c.set)}${c.style} />`;
    case 'textarea': m('TextField'); return `<TextField id={${js(c.id)}} label={${tx(item.text)}} placeholder={${tx(item.detail)}} required={${item.required}} fullWidth multiline minRows={3} value={${c.value} ?? ''} onChange={e => ${c.set}(e.target.value)}${c.style} />`;
    case 'date': m('TextField'); return `<TextField id={${js(c.id)}} type="${htmlInputType(item)}" label={${tx(item.text)}} required={${item.required}} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }} value={${c.value} ?? ''} onChange={e => ${c.set}(e.target.value)}${c.style} />`;
    case 'select': m('TextField', 'MenuItem'); return `<TextField id={${js(c.id)}} select label={${tx(item.text)}} required={${item.required}} fullWidth size="small" value={${c.value} ?? ''} onChange={e => ${c.set}(e.target.value)}${c.style}>${c.each((value, label) => `<MenuItem value={${value}}>{${label}}</MenuItem>`)}</TextField>`;
    case 'checkbox': m('FormControlLabel', 'Checkbox'); return `<FormControlLabel control={<Checkbox checked={!!${c.value}} onChange={(_, checked) => ${c.set}(checked)} />} label={${tx(item.text)}} required={${item.required}}${c.style} />`;
    case 'switch': m('FormControlLabel', 'Switch'); return `<FormControlLabel control={<Switch checked={!!${c.value}} onChange={(_, checked) => ${c.set}(checked)} />} label={${tx(item.text)}}${c.style} />`;
    case 'radio': m('FormControl', 'FormLabel', 'RadioGroup', 'FormControlLabel', 'Radio'); return `<FormControl required={${item.required}}${c.style}><FormLabel id={${js(`${c.id}-label`)}}>${c.label}</FormLabel><RadioGroup aria-labelledby={${js(`${c.id}-label`)}} value={${c.value} ?? ''} onChange={(_, value) => ${c.set}(value)}>${c.each((value, label) => `<FormControlLabel value={${value}} control={<Radio />} label={${label}} />`)}</RadioGroup></FormControl>`;
    case 'slider': m('Box', 'Typography', 'Slider'); return `<Box${c.style}><Typography gutterBottom>${c.label}</Typography><Slider value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} onChange={(_, value) => ${c.set}(value)} valueLabelDisplay="auto" /></Box>`;
    case 'progress': { m('Box', 'Typography', 'LinearProgress'); const value = Math.min(100, Math.max(0, item.value)); return `<Box${c.style}><Typography variant="body2" gutterBottom>${c.label}</Typography><LinearProgress variant="determinate" value={${value}} aria-label={${tx(item.text || 'Progress')}} /></Box>`; }
    case 'tabs': {
      m('Tabs', 'Tab', 'Box');
      const key = js(c.id);
      return `<div${c.style}><Tabs value={selectedTabs[${key}] ?? 0} onChange={(_event, value) => setSelectedTabs(current => ({ ...current, [${key}]: Number(value) }))}>${c.entries.map((tab, index) => `<Tab value={${index}} id={${js(`${c.id}-tab-${index}`)}} aria-controls={${js(`${c.id}-panel-${index}`)}} label={${tx(tab.label)}} />`).join('')}</Tabs>${c.entries.map((tab, index) => `<Box role="tabpanel" id={${js(`${c.id}-panel-${index}`)}} aria-labelledby={${js(`${c.id}-tab-${index}`)}} hidden={(selectedTabs[${key}] ?? 0) !== ${index}}>{${tx(tab.body)}}</Box>`).join('')}</div>`;
    }
    case 'accordion': m('Accordion', 'AccordionSummary', 'AccordionDetails', 'Typography'); return `<div${c.style}>${c.entries.map(entry => `<Accordion disableGutters><AccordionSummary><Typography>{${tx(entry.label)}}</Typography></AccordionSummary><AccordionDetails>{${tx(entry.body)}}</AccordionDetails></Accordion>`).join('')}</div>`;
    case 'avatar': m('Stack', 'Avatar', 'Typography', 'Box'); return `<Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}${c.style}><Avatar>{${js(initials(item.text))}}</Avatar><Box><Typography variant="subtitle2">${c.label}</Typography><Typography variant="caption" color="text.secondary">{${tx(item.detail)}}</Typography></Box></Stack>`;
    case 'table': { m('TableContainer', 'Paper', 'Table', 'TableHead', 'TableBody', 'TableRow', 'TableCell'); const [head = [], ...rows] = tableRows(item.detail); return `<TableContainer component={Paper} variant="outlined"${c.style}><Table size="small" aria-label={${tx(item.text)}}><TableHead><TableRow>${head.map(cell => `<TableCell>{${tx(cell)}}</TableCell>`).join('')}</TableRow></TableHead><TableBody>${rows.map(row => `<TableRow>${row.map(cell => `<TableCell>{${tx(cell)}}</TableCell>`).join('')}</TableRow>`).join('')}</TableBody></Table></TableContainer>`; }
    case 'card': m('Card', 'CardContent'); return `<Card variant="outlined"><CardContent sx={{ display: 'flex', flexDirection: 'column', gap: ${item.gap / 8} }}${c.style}>\n${c.kids()}\n</CardContent></Card>`;
  }
  return undefined;
};

const antd: Emit = (item, c) => {
  const a = (...names: string[]) => c.use('antd', ...names);
  // Ant draws its own star with CSS ::before, which Chrome reads into the field's name: the label carries an aria-hidden
  // star and a hidden "(required)" instead (Form.Item without `required`).
  const antStar = `<span aria-hidden="true" style={{ color: 'var(--ant-color-error, #ff4d4f)' }}> *</span>`;
  const antHidden = (inner: string) => `<span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>${inner}</span>`;
  const antMark = `${antStar}${antHidden(' (required)')}`;
  const when = (mark: string) => typeof item.required === 'string' ? `{${item.required} && <>${mark}</>}` : item.required ? mark : '';
  const antLabel = item.required ? `<>{${tx(item.text)}}${when(antMark)}</>` : `{${tx(item.text)}}`;
  // Form.Item's <label htmlFor> names only a control that has that id (input, textarea, select, date picker, tags). A
  // control that is not an <input> (radio group, slider handle, rating, segmented control) is named by the label's span
  // instead (aria-labelledby; its hidden "(required)" included), and its label gets no htmlFor that points nowhere.
  const antLabelId = js(`${c.id}-label`);
  // 'plain': the control says "(required)" in its own name, so the visible label keeps only the aria-hidden star.
  const formItem = (control: string, labelled: 'for' | 'named' | 'plain' = 'for') => { a('Form'); const label = labelled === 'named' ? `{<span id={${antLabelId}}>${antLabel}</span>}` : labelled === 'plain' && item.required ? `{<>{${tx(item.text)}}${when(antStar)}</>}` : antLabel.startsWith('{') ? antLabel : `{${antLabel}}`; return `<Form.Item label=${label}${labelled === 'for' ? ` htmlFor={${js(c.id)}}` : ''} style={{ margin: 0 }}>${control}</Form.Item>`; };
  switch (item.kind) {
    case 'heading': if (item.level) { a('Typography'); return `<Typography.Title level={${({ page: '3', section: '4', subsection: '5' })[item.level]}} role="heading" aria-level={${c.rank}} style={{ margin: 0 }}>${c.label}</Typography.Title>`; } a('Typography'); return `<Typography.Title level={4} style={{ margin: 0 }}>${c.label}</Typography.Title>`;
    case 'text': a('Typography'); return `<Typography.Text type="secondary"${c.style}>${c.label}</Typography.Text>`;
    case 'button': { a('Button'); const kind = buttonKind(item); return `<Button type="${kind === 'default' || kind === 'destructive' ? 'primary' : kind === 'link' ? 'link' : kind === 'ghost' ? 'text' : 'default'}"${kind === 'destructive' ? ' danger' : ''} style={{ width: 'fit-content' }}>${c.label}</Button>`; }
    case 'badge': a('Tag'); return `<Tag color="${toneTo({ neutral: 'default', purple: 'purple', green: 'success', amber: 'warning', red: 'error' }, item.tone)}" style={{ width: 'fit-content' }}>${c.label}</Tag>`;
    case 'alert': a('Alert'); return `<Alert type="${toneTo({ neutral: 'info', purple: 'info', green: 'success', amber: 'warning', red: 'error' }, item.tone)}" showIcon title={${tx(item.text)}} description={${tx(item.detail)}}${c.style} />`;
    case 'divider': a('Divider'); return `<Divider style={{ margin: 0 }} />`;
    case 'input': a('Input'); return formItem(`<Input id={${js(c.id)}} type="${htmlInputType(item)}" placeholder={${tx(item.detail)}} value={${c.value} as string} onChange={e => ${c.set}(${numeric(item, 'e.target.value')})}${phoneBlur(item, c.set)} />`);
    case 'textarea': a('Input'); return formItem(`<Input.TextArea id={${js(c.id)}} rows={3} placeholder={${tx(item.detail)}} value={${c.value} as string} onChange={e => ${c.set}(e.target.value)} />`);
    // The picker shows the case's day (a dayjs value) and writes the picked local day as YYYY-MM-DD (src/dates.ts).
    case 'date': if (dateTypeOf(item) !== 'date') { a('Input'); return formItem(`<Input id={${js(c.id)}} type="${htmlInputType(item)}" value={${c.value} as string} onChange={e => ${c.set}(e.target.value)} />`); } a('DatePicker'); return formItem(`<DatePicker id={${js(c.id)}} style={{ width: '100%' }} value={localDate(${c.value}) ? dayjs(localDate(${c.value})) : null} onChange={date => ${c.set}(date ? dateText(date.toDate()) : '')} />`);
    case 'select': a('Select'); return formItem(`<Select id={${js(c.id)}} placeholder="Select an option" value={${c.value} as string | undefined} onChange={${c.set}} options={${c.list(true)}} />`);
    // Checkbox: `required` (antd 6.7 es/checkbox/Checkbox.d.ts AbstractCheckboxProps.required, on the native input)
    // gives the required state, so the label adds only the aria-hidden star.
    case 'checkbox': a('Checkbox'); return `<Checkbox required={${item.required}} checked={!!${c.value}} onChange={e => ${c.set}(e.target.checked)}>${c.label}${when(antStar)}</Checkbox>`;
    // Switch: a <button role="switch"> (@rc-component/switch), named by a <label htmlFor> its documented `id` prop
    // (antd 6.7 es/switch/index.d.ts SwitchProps.id) ties to; role switch has no required state, so the label says it
    // as hidden text.
    case 'switch': a('Switch', 'Space'); return `<Space><Switch id={${js(c.id)}} checked={!!${c.value}} onChange={${c.set}} /><label htmlFor={${js(c.id)}}>${c.label}${when(antMark)}</label></Space>`;
    // Radio.Group takes ARIA attributes (antd 6.7 es/radio/interface.d.ts: RadioGroupProps extends
    // AbstractCheckboxGroupProps, which extends HTMLAriaDataAttributes = React.AriaAttributes; role "radiogroup").
    // aria-labelledby, not aria-label: an aria-label would replace the label's hidden "(required)".
    case 'radio': a('Radio'); return formItem(`<Radio.Group aria-labelledby={${antLabelId}} value={${c.value}} onChange={e => ${c.set}(e.target.value)} options={${c.list(true)}} />`, 'named');
    // The handle (role "slider") is named by antd's ariaLabelledByForHandle (antd 6.7 es/slider/index.d.ts
    // SliderBaseProps); a slider has no required state, so "(required)" comes from the label's hidden text.
    case 'slider': a('Slider'); return formItem(`<Slider ariaLabelledByForHandle={${antLabelId}} value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} onChange={${c.set}} />`, 'named');
    case 'progress': { a('Progress', 'Typography'); const value = Math.min(100, Math.max(0, item.value)); return `<div${c.style}><Typography.Text>${c.label}</Typography.Text><Progress percent={${value}} aria-label={${tx(item.text || 'Progress')}} /></div>`; }
    case 'tabs': a('Tabs'); return `<Tabs items={${JSON.stringify(c.entries.map((tab, index) => ({ key: String(index), label: tab.label, children: tab.body })))}} />`;
    case 'accordion': a('Collapse'); return `<Collapse items={${JSON.stringify(c.entries.map((entry, index) => ({ key: String(index), label: entry.label, children: entry.body })))}} />`;
    case 'avatar': a('Avatar', 'Space', 'Typography'); return `<Space${c.style}><Avatar>{${js(initials(item.text))}}</Avatar><div><Typography.Text strong>${c.label}</Typography.Text><br /><Typography.Text type="secondary">{${tx(item.detail)}}</Typography.Text></div></Space>`;
    case 'table': { a('Table'); const [head = [], ...rows] = tableRows(item.detail); return `<Table size="small" pagination={false} columns={${JSON.stringify(head.map((title, index) => ({ title, dataIndex: `c${index}`, key: `c${index}` })))}} dataSource={${JSON.stringify(rows.map((row, key) => Object.fromEntries([['key', key], ...row.map((cell, index) => [`c${index}`, cell])])))}} />`; }
    case 'card': a('Card', 'Flex'); return `<Card${c.style}><Flex vertical gap={${item.gap}}>\n${c.kids()}\n</Flex></Card>`;
    case 'timeline': a('Timeline'); return `<Timeline items={${JSON.stringify(c.options.map(entry => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return { content: time ? `${title} — ${time}` : title }; }))}} />`;
    // Rate: a <ul> of role "radio" stars; @rc-component/rate 1.0 passes aria-* and role to it (pickAttrs aria + attr),
    // so it becomes a radiogroup named by the label's span.
    case 'rating': { a('Rate'); const max = Number(item.options.max) || 5; return formItem(`<div role="radiogroup" aria-labelledby={${antLabelId}}><Rate count={${max}} value={Number(${c.value} ?? (context ? 0 : ${Math.min(max, Math.max(0, item.value))}))} onChange={${c.set}} /></div>`, 'named'); }
    case 'tags': a('Select'); return formItem(`<Select mode="tags" id={${js(c.id)}} value={${tagList(c)}} onChange={${tagsSet(c)}} options={${c.list(true)}} />`);
    case 'breadcrumb': a('Breadcrumb'); return `<Breadcrumb aria-label={${tx(item.text || 'Breadcrumb')}} items={${JSON.stringify(c.options.map(title => ({ title })))}} />`;
    case 'pagination': a('Pagination'); return `<Pagination defaultCurrent={1} total={${(Number(item.options.pages) || 10) * 10}} />`;
    case 'stepper': { a('Steps'); const current = Math.min(Math.max(item.value, 1), Math.max(1, lines(item.detail).length)); return `<Steps current={${current - 1}}${item.options.orientation === 'vertical' ? ' orientation="vertical"' : ''} items={${JSON.stringify(c.options.map(title => ({ title })))}} />`; }
    // Upload.Dragger's focusable part is a <span role="button"> named by its content (@rc-component/upload 1.1
    // AjaxUploader: aria-* go to the hidden file input only), so the content starts with the label as hidden text.
    case 'fileupload': a('Upload', 'Button'); return formItem(`<Upload.Dragger multiple beforeUpload={() => false}><p>${antHidden(`${antLabel}, `)}Click or drag files here</p><p>{${tx(item.detail)}}</p></Upload.Dragger>`, 'plain');
    // Segmented: a role "radiogroup" div that takes div props (@rc-component/segmented 1.4 SegmentedProps extends
    // React.HTMLProps<HTMLDivElement>); aria-labelledby wins over its built-in aria-label "segmented control".
    case 'togglegroup': a('Segmented'); return formItem(`<Segmented aria-labelledby={${antLabelId}} options={${c.list(true)}} value={${c.value} as string | undefined} onChange={${c.set}} />`, 'named');
    case 'skeleton': a('Skeleton'); return `<Skeleton avatar={${!!item.options.avatar}} paragraph={{ rows: ${Number(item.options.lines) || 3} }} active />`;
    case 'empty': a('Empty'); return `<Empty description={${tx(item.text)}} />`;
  }
  return undefined;
};

const fluent: Emit = (item, c) => {
  const f = (...names: string[]) => c.use('@fluentui/react-components', ...names);
  const field = (control: string) => { f('Field'); return `<Field label={${tx(item.text)}} required={${item.required}}${c.style}>${control}</Field>`; };
  switch (item.kind) {
    case 'heading': if (item.level) { const name = ({ page: 'Title3', section: 'Subtitle1', subsection: 'Subtitle2' })[item.level]; f(name); return `<${name} as="h${c.rank}"${c.style}>${c.label}</${name}>`; } f('Title3'); return `<Title3 as="h2"${c.style}>${c.label}</Title3>`;
    case 'text': f('Body1'); return `<Body1${c.style}>${c.label}</Body1>`;
    case 'button': { f('Button'); const kind = buttonKind(item); return `<Button appearance="${kind === 'default' || kind === 'destructive' ? 'primary' : kind === 'outline' ? 'outline' : kind === 'ghost' ? 'subtle' : kind === 'link' ? 'transparent' : 'secondary'}" style={{ width: 'fit-content' }}>${c.label}</Button>`; }
    case 'badge': f('Badge'); return `<Badge appearance="tint" color="${toneTo({ neutral: 'informative', purple: 'brand', green: 'success', amber: 'warning', red: 'danger' }, item.tone)}">${c.label}</Badge>`;
    case 'alert': f('MessageBar', 'MessageBarBody', 'MessageBarTitle'); return `<MessageBar intent="${toneTo({ neutral: 'info', purple: 'info', green: 'success', amber: 'warning', red: 'error' }, item.tone)}"${c.style}><MessageBarBody><MessageBarTitle>${c.label}</MessageBarTitle>{${tx(item.detail)}}</MessageBarBody></MessageBar>`;
    case 'divider': f('Divider'); return `<Divider${c.style} />`;
    case 'input': f('Input'); return field(`<Input type="${htmlInputType(item)}" placeholder={${tx(item.detail)}} value={String(${c.value} ?? '')} onChange={(_, data) => ${c.set}(${numeric(item, 'data.value')})}${phoneBlur(item, c.set)} />`);
    case 'textarea': f('Textarea'); return field(`<Textarea placeholder={${tx(item.detail)}} value={String(${c.value} ?? '')} onChange={(_, data) => ${c.set}(data.value)} />`);
    case 'date': f('Input'); return field(`<Input type="${htmlInputType(item)}" value={String(${c.value} ?? '')} onChange={(_, data) => ${c.set}(data.value)} />`);
    case 'select': f('Dropdown', 'Option'); return field(`<Dropdown placeholder="Select an option" selectedOptions={${c.value} ? [String(${c.value})] : []} value={(${c.list(true)} as { value: string; label: string }[]).find(choice => choice.value === ${c.value})?.label ?? String(${c.value} ?? '')} onOptionSelect={(_, data) => ${c.set}(data.optionValue)}>${c.each((value, label) => `<Option value={${value}}>{${label}}</Option>`)}</Dropdown>`);
    case 'checkbox': f('Checkbox'); return `<Checkbox label={${tx(item.text)}} required={${item.required}} checked={!!${c.value}} onChange={(_, data) => ${c.set}(data.checked === true)} />`;
    case 'switch': f('Switch'); return `<Switch label={${tx(item.text)}} checked={!!${c.value}} onChange={(_, data) => ${c.set}(data.checked)} />`;
    case 'radio': f('RadioGroup', 'Radio'); return field(`<RadioGroup value={${c.value} as string | undefined} onChange={(_, data) => ${c.set}(data.value)}>${c.each((value, label) => `<Radio value={${value}} label={${label}} />`)}</RadioGroup>`);
    case 'slider': f('Slider'); return field(`<Slider value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} onChange={(_, data) => ${c.set}(data.value)} />`);
    case 'progress': { f('ProgressBar', 'Field'); const value = Math.min(100, Math.max(0, item.value)); return `<Field label={${tx(item.text)}}><ProgressBar value={${value / 100}} /></Field>`; }
    case 'tabs': {
      f('TabList', 'Tab');
      const key = js(c.id);
      return `<div${c.style}><TabList selectedValue={String(selectedTabs[${key}] ?? 0)} onTabSelect={(_event, data) => setSelectedTabs(current => ({ ...current, [${key}]: Number(data.value) }))}>${c.entries.map((tab, index) => `<Tab value="${index}" id={${js(`${c.id}-tab-${index}`)}} aria-controls={${js(`${c.id}-panel-${index}`)}}>{${tx(tab.label)}}</Tab>`).join('')}</TabList>${c.entries.map((tab, index) => `<div role="tabpanel" id={${js(`${c.id}-panel-${index}`)}} aria-labelledby={${js(`${c.id}-tab-${index}`)}} hidden={(selectedTabs[${key}] ?? 0) !== ${index}}>{${tx(tab.body)}}</div>`).join('')}</div>`;
    }
    case 'accordion': f('Accordion', 'AccordionItem', 'AccordionHeader', 'AccordionPanel'); return `<Accordion collapsible${c.style}>${c.entries.map((entry, index) => `<AccordionItem value="${index}"><AccordionHeader>{${tx(entry.label)}}</AccordionHeader><AccordionPanel>{${tx(entry.body)}}</AccordionPanel></AccordionItem>`).join('')}</Accordion>`;
    case 'avatar': f('Persona'); return `<Persona name={${tx(item.text)}} secondaryText={${tx(item.detail)}}${c.style} />`;
    case 'table': { f('Table', 'TableHeader', 'TableRow', 'TableHeaderCell', 'TableBody', 'TableCell'); const [head = [], ...rows] = tableRows(item.detail); return `<Table aria-label={${tx(item.text)}}${c.style}><TableHeader><TableRow>${head.map(cell => `<TableHeaderCell>{${tx(cell)}}</TableHeaderCell>`).join('')}</TableRow></TableHeader><TableBody>${rows.map(row => `<TableRow>${row.map(cell => `<TableCell>{${tx(cell)}}</TableCell>`).join('')}</TableRow>`).join('')}</TableBody></Table>`; }
    case 'card': f('Card'); return `<Card${c.style}>\n${c.kids()}\n</Card>`;
  }
  return undefined;
};

const mantine: Emit = (item, c) => {
  const m = (...names: string[]) => c.use('@mantine/core', ...names);
  // `required`, not `withAsterisk`: Mantine lib/components/Input/InputWrapper/InputWrapper.d.ts — required "Adds
  // required attribute to the input and a red asterisk", withAsterisk "Does not add required attribute"; the asterisk
  // InputLabel draws is aria-hidden (esm/components/Input/InputLabel/InputLabel.mjs), and Radio.Group's radiogroup gets
  // aria-required from it (esm/utils/InputsGroupFieldset). Read in @mantine/core 9.9.1, what the exports' ^9.8.0 resolves
  // to today; 9.8.x itself was not in the offline npm cache, so it was not read.
  const star = '<span aria-hidden="true" style={{ color: "var(--mantine-color-error)" }}> *</span>';
  const when = (mark: string) => typeof item.required === 'string' ? `{${item.required} && <>${mark}</>}` : item.required ? mark : '';
  const hiddenRequired = () => { m('VisuallyHidden'); return `${star}<VisuallyHidden> (required)</VisuallyHidden>`; };
  const labelId = js(`${c.id}-label`);
  const color = toneTo({ neutral: 'gray', purple: 'brand', green: 'green', amber: 'yellow', red: 'red' }, item.tone);
  switch (item.kind) {
    case 'heading': if (item.level) { m('Title'); return `<Title order={${c.rank}} size={${({ page: '24', section: '20', subsection: '16' })[item.level]}}${c.style}>${c.label}</Title>`; } m('Title'); return `<Title order={3}${c.style}>${c.label}</Title>`;
    case 'text': m('Text'); return `<Text size="sm" c="dimmed"${c.style}>${c.label}</Text>`;
    case 'button': { m('Button'); const kind = buttonKind(item); return `<Button variant="${kind === 'default' || kind === 'destructive' ? 'filled' : kind === 'outline' ? 'outline' : kind === 'secondary' ? 'light' : 'subtle'}"${kind === 'destructive' ? ' color="red"' : ''} w="fit-content">${c.label}</Button>`; }
    case 'badge': m('Badge'); return `<Badge variant="light" color="${color}" w="fit-content">${c.label}</Badge>`;
    case 'alert': m('Alert'); return `<Alert variant="light" color="${color === 'gray' ? 'blue' : color}" title={${tx(item.text)}}${c.style}>{${tx(item.detail)}}</Alert>`;
    case 'divider': m('Divider'); return `<Divider${c.style} />`;
    case 'input': m('TextInput'); return `<TextInput type="${htmlInputType(item)}" label={${tx(item.text)}} placeholder={${tx(item.detail)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(${numeric(item, 'e.currentTarget.value')})}${phoneBlur(item, c.set)}${c.style} />`;
    case 'textarea': m('Textarea'); return `<Textarea label={${tx(item.text)}} placeholder={${tx(item.detail)}} required={${item.required}} autosize minRows={3} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.currentTarget.value)}${c.style} />`;
    case 'date': m('TextInput'); return `<TextInput type="${htmlInputType(item)}" label={${tx(item.text)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.currentTarget.value)}${c.style} />`;
    case 'select': m('Select'); return `<Select label={${tx(item.text)}} placeholder="Select an option" required={${item.required}} data={${c.list(true)}} value={(${c.value} as string) ?? null} onChange={${c.set}}${c.style} />`;
    // Checkbox and Switch take the input's own props (CheckboxProps / SwitchProps extend ElementProps<'input'>), and
    // their label is a node. A checkbox: native `required` + an aria-hidden star. A switch (role "switch", no required
    // state): the star and a hidden "(required)" in its label.
    case 'checkbox': m('Checkbox'); return `<Checkbox label={${item.required ? `<>{${tx(item.text)}}${when(star)}</>` : tx(item.text)}} required={${item.required}} checked={!!${c.value}} onChange={e => ${c.set}(e.currentTarget.checked)}${c.style} />`;
    case 'switch': m('Switch'); return `<Switch label={${item.required ? `<>{${tx(item.text)}}${when(hiddenRequired())}</>` : tx(item.text)}} checked={!!${c.value}} onChange={e => ${c.set}(e.currentTarget.checked)}${c.style} />`;
    case 'radio': m('Radio', 'Stack'); return `<Radio.Group label={${tx(item.text)}} required={${item.required}} value={(${c.value} as string) ?? null} onChange={${c.set}}${c.style}><Stack gap="xs" mt="xs">${c.each((value, label) => `<Radio value={${value}} label={${label}} />`)}</Stack></Radio.Group>`;
    // Slider: the thumb (role "slider") takes `thumbProps` (Slider.d.ts: React.ComponentProps<'div'>, spread on the
    // thumb), so it is aria-labelledby its label; a slider has no required state, so the label says it as hidden text.
    case 'slider': m('Stack', 'Text', 'Slider'); return `<Stack gap={4}${c.style}><Text id={${labelId}} size="sm" fw={500}>${c.label}${item.required ? when(hiddenRequired()) : ''}</Text><Slider thumbProps={{ 'aria-labelledby': ${labelId} }} value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} onChange={${c.set}} /></Stack>`;
    case 'progress': { m('Stack', 'Text', 'Progress'); const value = Math.min(100, Math.max(0, item.value)); return `<Stack gap={4}${c.style}><Text size="sm" fw={500}>${c.label}</Text><Progress value={${value}} aria-label={${tx(item.text || 'Progress')}} /></Stack>`; }
    case 'tabs': m('Tabs'); return `<Tabs defaultValue="0"${c.style}><Tabs.List>${c.entries.map((tab, index) => `<Tabs.Tab value="${index}">{${tx(tab.label)}}</Tabs.Tab>`).join('')}</Tabs.List>${c.entries.map((tab, index) => `<Tabs.Panel value="${index}">{${tx(tab.body)}}</Tabs.Panel>`).join('')}</Tabs>`;
    case 'accordion': m('Accordion'); return `<Accordion${c.style}>${c.entries.map((entry, index) => `<Accordion.Item value="${index}"><Accordion.Control>{${tx(entry.label)}}</Accordion.Control><Accordion.Panel>{${tx(entry.body)}}</Accordion.Panel></Accordion.Item>`).join('')}</Accordion>`;
    case 'avatar': m('Group', 'Avatar', 'Text'); return `<Group gap="sm"${c.style}><Avatar radius="xl">{${js(initials(item.text))}}</Avatar><div><Text size="sm" fw={500}>${c.label}</Text><Text size="xs" c="dimmed">{${tx(item.detail)}}</Text></div></Group>`;
    case 'table': { m('Table'); const [head = [], ...rows] = tableRows(item.detail); return `<Table striped withTableBorder aria-label={${tx(item.text)}}${c.style}><Table.Thead><Table.Tr>${head.map(cell => `<Table.Th>{${tx(cell)}}</Table.Th>`).join('')}</Table.Tr></Table.Thead><Table.Tbody>${rows.map(row => `<Table.Tr>${row.map(cell => `<Table.Td>{${tx(cell)}}</Table.Td>`).join('')}</Table.Tr>`).join('')}</Table.Tbody></Table>`; }
    case 'card': m('Card', 'Stack'); return `<Card withBorder padding={${item.padding}}${c.style}><Stack gap={${item.gap}}>\n${c.kids()}\n</Stack></Card>`;
    case 'timeline': m('Timeline'); return `<Timeline active={${c.options.length - 1}}${c.style}>${c.options.map(entry => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return `<Timeline.Item title={${tx(title)}}>{${tx(time)}}</Timeline.Item>`; }).join('')}</Timeline>`;
    // Rating: native radio inputs in a root <div> that takes div props (RatingProps extends ElementProps<'div'>), made a
    // radiogroup named by its label and aria-required (said once: the star is aria-hidden, no hidden text).
    case 'rating': { m('Stack', 'Text', 'Rating'); const max = Number(item.options.max) || 5; return `<Stack gap={4}${c.style}><Text id={${labelId}} size="sm" fw={500}>${c.label}${when(star)}</Text><Rating role="radiogroup" aria-labelledby={${labelId}} aria-required={${item.required}} count={${max}} value={Number(${c.value} ?? (context ? 0 : ${Math.min(max, Math.max(0, item.value))}))} onChange={${c.set}} /></Stack>`; }
    case 'tags': m('TagsInput'); return `<TagsInput label={${tx(item.text)}} required={${item.required}} value={${tagList(c)}} onChange={${tagsSet(c)}} data={${c.list(true)}}${c.style} />`;
    case 'breadcrumb': m('Breadcrumbs', 'Anchor'); return `<nav aria-label={${tx(item.text || 'Breadcrumb')}}><Breadcrumbs${c.style}>${c.options.map(crumb => `<Anchor href="#">{${tx(crumb)}}</Anchor>`).join('')}</Breadcrumbs></nav>`;
    case 'pagination': m('Pagination'); return `<Pagination total={${Number(item.options.pages) || 10}}${c.style} />`;
    case 'stepper': { m('Stepper'); const current = Math.min(Math.max(item.value, 1), Math.max(1, lines(item.detail).length)); return `<Stepper active={${current - 1}}${item.options.orientation === 'vertical' ? ' orientation="vertical"' : ''}${c.style}>${c.options.map(title => `<Stepper.Step label={${tx(title)}} />`).join('')}</Stepper>`; }
    case 'togglegroup': {
      m('Stack', 'Text', 'SegmentedControl');
      m('VisuallyHidden');
      const mark = '<span aria-hidden="true" style={{ color: "var(--mantine-color-error)" }}> *</span><VisuallyHidden> (required)</VisuallyHidden>';
      const req = typeof item.required === 'string' ? `{${item.required} && <>${mark}</>}` : item.required ? mark : '';
      return `<Stack gap={4}${c.style}><Text id={${js(`${c.id}-label`)}} size="sm" fw={500}>${c.label}${req}</Text><SegmentedControl aria-labelledby={${js(`${c.id}-label`)}} data={${c.list(true)}} value={(${c.value} as string) ?? ${c.first}} onChange={${c.set}} /></Stack>`;
    }
    case 'skeleton': m('Stack', 'Skeleton'); return `<Stack gap="xs"${c.style}>${item.options.avatar ? '<Skeleton height={48} circle />' : ''}${Array.from({ length: Number(item.options.lines) || 3 }, () => '<Skeleton height={10} radius="xl" />').join('')}</Stack>`;
  }
  return undefined;
};

const carbon: Emit = (item, c) => {
  const k = (...names: string[]) => c.use('@carbon/react', ...names);
  switch (item.kind) {
    case 'heading': if (item.level) return `<h${c.rank} className="cds--type-heading-${({ page: '04', section: '03', subsection: '02' })[item.level]}"${c.style}>${c.label}</h${c.rank}>`; return `<h2 className="cds--type-heading-03"${c.style}>${c.label}</h2>`;
    case 'text': return `<p className="cds--type-body-01"${c.style}>${c.label}</p>`;
    case 'button': { k('Button'); const kind = buttonKind(item); return `<Button kind="${kind === 'default' ? 'primary' : kind === 'destructive' ? 'danger' : kind === 'outline' ? 'tertiary' : kind === 'ghost' || kind === 'link' ? 'ghost' : 'secondary'}" size="md">${c.label}</Button>`; }
    case 'badge': k('Tag'); return `<Tag type="${toneTo({ neutral: 'warm-gray', purple: 'purple', green: 'green', amber: 'magenta', red: 'red' }, item.tone)}" size="sm">${c.label}</Tag>`;
    case 'alert': k('InlineNotification'); return `<InlineNotification kind="${toneTo({ neutral: 'info', purple: 'info', green: 'success', amber: 'warning', red: 'error' }, item.tone)}" lowContrast hideCloseButton title={${tx(item.text)}} subtitle={${tx(item.detail)}} />`;
    case 'divider': return `<hr className="cds--divider"${c.style} />`;
    case 'input': k('TextInput'); return `<TextInput id={${js(c.id)}} type="${htmlInputType(item)}" labelText={${starLabel(item)}} required={${item.required}} placeholder={${tx(item.detail)}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(${numeric(item, 'e.target.value')})}${phoneBlur(item, c.set)} />`;
    case 'textarea': k('TextArea'); return `<TextArea id={${js(c.id)}} labelText={${starLabel(item)}} required={${item.required}} placeholder={${tx(item.detail)}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`;
    case 'date': if (dateTypeOf(item) !== 'date') { k('TextInput'); return `<TextInput id={${js(c.id)}} type="${htmlInputType(item)}" labelText={${starLabel(item)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`; } k('DatePicker', 'DatePickerInput'); return `<DatePicker datePickerType="single" value={localDate(${c.value}) ?? ''} onChange={dates => ${c.set}(dateText(dates[0]))}><DatePickerInput id={${js(c.id)}} labelText={${starLabel(item, true)}} placeholder="mm/dd/yyyy" /></DatePicker>`;
    case 'select': k('Select', 'SelectItem'); return `<Select id={${js(c.id)}} labelText={${starLabel(item)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)}><SelectItem value="" text="Select an option" />${c.each((value, label) => `<SelectItem value={${value}} text={${label}} />`)}</Select>`;
    case 'checkbox': k('Checkbox'); return `<Checkbox id={${js(c.id)}} labelText={${tx(item.text)}} checked={!!${c.value}} onChange={(_, { checked }) => ${c.set}(checked)} />`;
    case 'switch': k('Toggle'); return `<Toggle id={${js(c.id)}} labelText={${tx(item.text)}} toggled={!!${c.value}} onToggle={${c.set}} />`;
    case 'radio': k('RadioButtonGroup', 'RadioButton'); return `<RadioButtonGroup legendText={${tx(item.text)}} name={${js(c.id)}} orientation="vertical" valueSelected={${c.value} as string} onChange={value => ${c.set}(value)}>${c.each((value, label, id) => `<RadioButton id={${id}} labelText={${label}} value={${value}} />`)}</RadioButtonGroup>`;
    case 'slider': k('Slider'); return `<Slider id={${js(c.id)}} labelText={${tx(item.text)}} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} onChange={({ value }) => ${c.set}(value)} />`;
    case 'progress': { k('ProgressBar'); const value = Math.min(100, Math.max(0, item.value)); return `<ProgressBar label={${tx(item.text)}} value={${value}} />`; }
    case 'tabs': k('Tabs', 'TabList', 'Tab', 'TabPanels', 'TabPanel'); return `<Tabs><TabList aria-label={${tx(item.text)}}>${c.entries.map(tab => `<Tab>{${tx(tab.label)}}</Tab>`).join('')}</TabList><TabPanels>${c.entries.map(tab => `<TabPanel>{${tx(tab.body)}}</TabPanel>`).join('')}</TabPanels></Tabs>`;
    case 'accordion': k('Accordion', 'AccordionItem'); return `<Accordion>${c.entries.map(entry => `<AccordionItem title={${tx(entry.label)}}>{${tx(entry.body)}}</AccordionItem>`).join('')}</Accordion>`;
    case 'table': { k('Table', 'TableHead', 'TableRow', 'TableHeader', 'TableBody', 'TableCell'); const [head = [], ...rows] = tableRows(item.detail); return `<Table size="md" aria-label={${tx(item.text)}}><TableHead><TableRow>${head.map(cell => `<TableHeader>{${tx(cell)}}</TableHeader>`).join('')}</TableRow></TableHead><TableBody>${rows.map(row => `<TableRow>${row.map(cell => `<TableCell>{${tx(cell)}}</TableCell>`).join('')}</TableRow>`).join('')}</TableBody></Table>`; }
    case 'card': k('Tile'); return `<Tile style={{ display: 'flex', flexDirection: 'column', gap: ${item.gap} }}>\n${c.kids()}\n</Tile>`;
    case 'breadcrumb': k('Breadcrumb', 'BreadcrumbItem'); return `<Breadcrumb aria-label={${tx(item.text || 'Breadcrumb')}} noTrailingSlash>${c.options.map((crumb, index) => `<BreadcrumbItem href="#"${index === c.options.length - 1 ? ' isCurrentPage' : ''}>{${tx(crumb)}}</BreadcrumbItem>`).join('')}</Breadcrumb>`;
    case 'pagination': k('PaginationNav'); return `<PaginationNav totalItems={${Number(item.options.pages) || 10}} />`;
    case 'stepper': { k('ProgressIndicator', 'ProgressStep'); const current = Math.min(Math.max(item.value, 1), Math.max(1, lines(item.detail).length)); return `<ProgressIndicator currentIndex={${current - 1}}${item.options.orientation === 'vertical' ? ' vertical' : ''}>${c.options.map(title => `<ProgressStep label={${tx(title)}} />`).join('')}</ProgressIndicator>`; }
    case 'fileupload': k('FileUploaderDropContainer'); return `<FileUploaderDropContainer labelText={${tx(`${item.text}: ${item.detail}`)}} multiple />`;
    case 'skeleton': k('SkeletonText'); return `<SkeletonText paragraph lineCount={${Number(item.options.lines) || 3}} />`;
    case 'search': k('Search'); return `<Search labelText={${tx(item.text)}} placeholder={${tx(item.detail)}} />`;
  }
  return undefined;
};

const bootstrap: Emit = (item, c) => {
  const b = (...names: string[]) => c.use('react-bootstrap', ...names);
  const variant = toneTo({ neutral: 'secondary', purple: 'primary', green: 'success', amber: 'warning', red: 'danger' }, item.tone);
  // The star is for the eye only; a range input has no required state, so it says "(required)" hidden.
  const bsMark = `<span aria-hidden="true"> *</span>${item.kind === 'slider' ? '<span className="visually-hidden"> (required)</span>' : ''}`;
  const group = (control: string) => { b('Form'); return `<Form.Group controlId={${js(c.id)}}${c.style}><Form.Label>${c.label}${typeof item.required === 'string' ? `{${item.required} && <>${bsMark}</>}` : item.required ? bsMark : ''}</Form.Label>${control}</Form.Group>`; };
  switch (item.kind) {
    case 'heading': if (item.level) return `<h${c.rank} className="${({ page: 'h4', section: 'h5', subsection: 'h6' })[item.level]} mb-0"${c.style}>${c.label}</h${c.rank}>`; return `<h4 className="mb-0"${c.style}>${c.label}</h4>`;
    case 'text': return `<p className="text-body-secondary mb-0"${c.style}>${c.label}</p>`;
    case 'button': { b('Button'); const kind = buttonKind(item); return `<Button variant="${kind === 'default' ? 'primary' : kind === 'destructive' ? 'danger' : kind === 'outline' ? 'outline-secondary' : kind === 'link' || kind === 'ghost' ? 'link' : 'secondary'}" className="w-auto align-self-start">${c.label}</Button>`; }
    case 'badge': b('Badge'); return `<Badge bg="${variant}" className="align-self-start">${c.label}</Badge>`;
    case 'alert': b('Alert'); return `<Alert variant="${variant === 'primary' || variant === 'secondary' ? 'info' : variant}" className="mb-0"${c.style}><Alert.Heading as="h6">${c.label}</Alert.Heading>{${tx(item.detail)}}</Alert>`;
    case 'divider': return `<hr className="my-0"${c.style} />`;
    case 'input': return group(`<Form.Control type="${htmlInputType(item)}" placeholder={${tx(item.detail)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(${numeric(item, 'e.target.value')})}${phoneBlur(item, c.set)} />`);
    case 'textarea': return group(`<Form.Control as="textarea" rows={3} placeholder={${tx(item.detail)}} required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`);
    case 'date': return group(`<Form.Control type="${htmlInputType(item)}" required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)} />`);
    case 'select': return group(`<Form.Select required={${item.required}} value={String(${c.value} ?? '')} onChange={e => ${c.set}(e.target.value)}><option value="">Select an option</option>${c.each((value, label) => `<option value={${value}}>{${label}}</option>`)}</Form.Select>`);
    case 'checkbox': b('Form'); return `<Form.Check id={${js(c.id)}} type="checkbox" label={${tx(item.text)}} checked={!!${c.value}} onChange={e => ${c.set}(e.target.checked)} />`;
    case 'switch': b('Form'); return `<Form.Check id={${js(c.id)}} type="switch" label={${tx(item.text)}} checked={!!${c.value}} onChange={e => ${c.set}(e.target.checked)} />`;
    case 'radio': b('Form'); return `<Form.Group${c.style} role="radiogroup" aria-labelledby={${js(`${c.id}-label`)}}><Form.Label id={${js(`${c.id}-label`)}}>${c.label}</Form.Label>${c.each((value, label, id) => `<Form.Check type="radio" id={${id}} name={${js(c.id)}} label={${label}} checked={${c.value} === ${value}} onChange={() => ${c.set}(${value})} />`)}</Form.Group>`;
    case 'slider': return group(`<Form.Range value={Number(${c.value} ?? (context ? ${boundsOf(item).min} : ${sliderSample(item)}))} min={${boundsOf(item).min}} max={${boundsOf(item).max}} step={${boundsOf(item).step}} onChange={e => ${c.set}(Number(e.target.value))} />`);
    case 'progress': { b('ProgressBar'); const value = Math.min(100, Math.max(0, item.value)); return `<div${c.style}><div className="small mb-1">${c.label}</div><ProgressBar now={${value}} label={\`${value}%\`} /></div>`; }
    case 'tabs': b('Tabs', 'Tab'); return `<Tabs defaultActiveKey="0">${c.entries.map((tab, index) => `<Tab eventKey="${index}" title={${tx(tab.label)}}>{${tx(tab.body)}}</Tab>`).join('')}</Tabs>`;
    case 'accordion': b('Accordion'); return `<Accordion>${c.entries.map((entry, index) => `<Accordion.Item eventKey="${index}"><Accordion.Header>{${tx(entry.label)}}</Accordion.Header><Accordion.Body>{${tx(entry.body)}}</Accordion.Body></Accordion.Item>`).join('')}</Accordion>`;
    case 'table': { b('Table'); const [head = [], ...rows] = tableRows(item.detail); return `<Table striped bordered hover size="sm" aria-label={${tx(item.text)}}><thead><tr>${head.map(cell => `<th>{${tx(cell)}}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>{${tx(cell)}}</td>`).join('')}</tr>`).join('')}</tbody></Table>`; }
    case 'card': b('Card'); return `<Card${c.style}><Card.Body className="d-flex flex-column" style={{ gap: ${item.gap} }}>\n${c.kids()}\n</Card.Body></Card>`;
    case 'breadcrumb': b('Breadcrumb'); return `<Breadcrumb label={${tx(item.text || 'Breadcrumb')}}>${c.options.map((crumb, index) => `<Breadcrumb.Item${index === c.options.length - 1 ? ' active' : ' href="#"'}>{${tx(crumb)}}</Breadcrumb.Item>`).join('')}</Breadcrumb>`;
    case 'pagination': b('Pagination'); return `<Pagination>${Array.from({ length: Math.min(5, Number(item.options.pages) || 10) }, (_, index) => `<Pagination.Item active={${index === 0}}>{${index + 1}}</Pagination.Item>`).join('')}</Pagination>`;
  }
  return undefined;
};

const emitters: Record<Library, Emit> = { shadcn, pega: mui, mui, antd, fluent, mantine, carbon, bootstrap };
const prefixes: Record<Library, string> = { shadcn: '', pega: 'Mui', mui: 'Mui', antd: 'Antd', fluent: 'Fluent', mantine: 'Mantine', carbon: 'Carbon', bootstrap: 'Bs' };
const KIDS = '\u0000kids\u0000';
/** Prefixes JSX tags (`<Button`, `</Form.Item`) and component references (`{Paper}`) of the given names. */
function rename(jsx: string, names: Set<string>, prefix: string): string {
  if (!names.size) return jsx;
  const list = [...names].sort((a, b) => b.length - a.length).join('|');
  return jsx.replace(new RegExp(`(<\\/?)(${list})(?=[\\s>./])`, 'g'), `$1${prefix}$2`).replace(new RegExp(`\\{(${list})\\}`, 'g'), `{${prefix}$1}`);
}

/** Libraries actually used by a design (after fallbacks); Pega counts as MUI outside Pega. */
/** A part that can be hidden: a studio "shown when" or a Pega When rule (applied from the result Pega sends). */
/** The exported view's inline edit (Pega's InlineEdit): the case's values; on a step (set given) the pencil opens a small
 *  form and Save puts the values into the step, submitted with it like its fields. */
/** "Hide what is typed": dots over the value with a Show control, whatever library draws the input. A span with the role of
 *  a button: a real button would be dead inside the disabled fieldset of a read-only field. */
const SENSITIVE_TSX: string[] = [
  '',
  '/** Dots over what is typed until Show is pressed. The screen only: the value is saved and sent as typed. */',
  'function Sensitive({ label, style, children }: { label: string; style?: import(\'react\').CSSProperties; children: import(\'react\').ReactNode }) {',
  '  const [shown, setShown] = useState(false);',
  '  const toggle = () => setShown(!shown);',
  '  return (',
  '    <div className="studio-sensitive" style={style} data-shown={shown || undefined} spellCheck={false}>',
  '      {children}',
  "      <span role=\"button\" tabIndex={0} className=\"studio-sensitive-toggle\" aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} onClick={toggle}",
  "        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); } }}>{shown ? 'Hide' : 'Show'}</span>",
  '    </div>',
  '  );',
  '}',
];
export const SENSITIVE_CSS = [
  '.studio-sensitive { display: grid; gap: 2px; min-width: 0; }',
  '.studio-sensitive:not([data-shown]) input { -webkit-text-security: disc; }',
  '.studio-sensitive:not([data-shown]) input:placeholder-shown { -webkit-text-security: none; }',
  '.studio-sensitive-toggle { justify-self: start; display: inline-flex; align-items: center; min-height: 24px; padding: 0 2px; font-size: 12px; text-decoration: underline; cursor: pointer; }',
].join('\n');
const INLINE_EDIT_TSX: string[] = [
  '',
  '/** Pega\'s InlineEdit: the case\'s values with a pencil; Save puts the changed values into this step (sent with its Submit). */',
  'function InlineEditBox({ title, fields, read, set }: { title: string; fields: { label: string; sample: string; property: string }[]; read: (property: string) => unknown; set?: (property: string) => (value: unknown) => void }) {',
  '  const [editing, setEditing] = useState(false);',
  '  const [draft, setDraft] = useState<Record<string, string>>({});',
  "  const text = (value: unknown) => (value === undefined || value === null || value === '' || typeof value === 'object' ? '' : String(value));",
  "  const shown = (field: { sample: string; property: string }) => (field.property ? text(read(field.property)) : field.sample) || '—';",
  '  const editable = fields.filter(field => field.property);',
  '  return <section className="grid gap-3 rounded-lg border bg-card p-4" aria-label={title}>',
  '    <div className="flex items-center justify-between gap-3"><strong className="text-sm font-semibold">{title}</strong>',
  "      {set && editable.length && !editing ? <button type=\"button\" aria-label={'Edit ' + title} className=\"inline-flex size-8 items-center justify-center rounded-md border text-muted-foreground\" onClick={() => { setDraft(Object.fromEntries(editable.map(field => [field.property, text(read(field.property))]))); setEditing(true); }}>✎</button> : null}</div>",
  '    {editing && set',
  '      ? <form className="grid gap-3" onSubmit={event => { event.preventDefault(); for (const field of editable) if ((draft[field.property] ?? \'\') !== text(read(field.property))) set(field.property)(draft[field.property]); setEditing(false); }}>',
  "        {editable.map(field => <label key={field.property} className=\"grid gap-1 text-sm\"><span className=\"font-medium\">{field.label}</span><input className=\"flex h-9 rounded-md border bg-background px-3\" value={draft[field.property] ?? ''} onChange={event => setDraft(current => ({ ...current, [field.property]: event.target.value }))} /></label>)}",
  '        <div className="flex justify-end gap-2"><button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">Save</button></div>',
  '      </form>',
  '      : <dl className="m-0 grid gap-2">{fields.map(field => <div key={field.label + field.property} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 text-sm"><dt className="text-muted-foreground">{field.label}</dt><dd className="m-0 font-medium wrap-anywhere">{shown(field)}</dd></div>)}</dl>}',
  '  </section>;',
  '}',
];
const hidesBy = (item: StudioNode) => !!(item.rules?.visible || whenRuleName(item.rules?.pega?.visible));

export function usedLibraries(design: Design): Library[] {
  const used = new Set<Library>(['shadcn']);
  for (const item of flatten(design.root)) used.add(libraryOf(design, item) === 'pega' ? 'mui' : libraryOf(design, item));
  return [...used];
}

/** In the exported vite.config.ts: Carbon's styles name fonts on IBM's server. Every visitor's browser would ask for them;
 *  the app carries the font itself (@fontsource/ibm-plex-sans). */
export const OWN_FONTS = `// Carbon's styles fetch their fonts from IBM's server. The app brings its own, so no visitor's browser calls another site.
const ownFonts = {
  name: 'own-fonts', enforce: 'pre' as const,
  transform: (code: string, id: string) => /@carbon[\\\\/]styles.*\\.css/.test(id) ? code.replace(/@font-face\\s*\\{[^}]*\\}/g, '') : undefined,
};

`;

/** Builds a runnable Vite + React 18 app where every node renders with its component library. */
export function exportReactApp(design: Design, place: HeadingPlace = 'page'): Record<string, string> {
  const dropped = droppedLayouts(design.root);
  parseDesign(design);
  const imports = new Map<string, Set<string>>();
  const use = (module: string, ...names: string[]) => { const set = imports.get(module) ?? new Set<string>(); names.forEach(name => set.add(name)); imports.set(module, set); };
  const free = freeIds(design.root);
  const styleOf = (item: StudioNode, extra: Record<string, string | number> = {}) => {
    const rules: Record<string, string | number> = { ...extra };
    if (free.has(item.id)) Object.assign(rules, { position: 'absolute', left: item.x, top: item.y }, item.w ? { width: item.w } : {});
    if (item.width) rules.width = `${item.width}%`;
    if (item.height && item.kind !== 'spacer') rules.minHeight = item.height;
    if (item.marginTop) rules.marginTop = item.marginTop;
    if (item.marginBottom) rules.marginBottom = item.marginBottom;
    if (item.align !== 'stretch') rules.alignSelf = item.align === 'center' ? 'center' : `flex-${item.align}`;
    if (item.color) rules.color = item.color;
    if (item.background) rules.background = item.background;
    Object.assign(rules, gradientBox(item, containers));
    if (item.borderColor) rules.border = `1px solid ${item.borderColor}`;
    return Object.keys(rules).length ? ` style={${JSON.stringify(rules)}}` : '';
  };
  const fitCss: string[] = [];
  /** A metric: its label line, then the value large in the design's tone (the studio's tone-* colours, from the theme). */
  const metricMarkup = (item: StudioNode, pad: string, value: string) => {
    const tone = ({ neutral: '', purple: 'var(--primary)', green: 'var(--success)', amber: 'var(--warning)', red: 'var(--destructive)' } as Record<string, string>)[item.tone] ?? '';
    return `${pad}<div${styleOf(item)}><p style={{ margin: 0, fontSize: 14, opacity: 0.7 }}>{${tx(item.detail)}}</p><p style={{ margin: 0, fontSize: 30, fontWeight: 700${tone ? `, color: ${js(tone)}` : ''} }}${isBoundDisplay(item) ? ' aria-live="polite"' : ''}>{${value}}</p></div>`;
  };
  // Rules (src/rules.ts, shipped as src/rules.ts): shown/read-only when, required when, value checks under the field.
  const ruled: StudioNode[] = [];
  // Fields a Submit checks (required, or with rules): with the components with rules around them (hidden = not checked).
  const formFields: { id: string; property: string; label: string; required: boolean; within: string[] }[] = [];
  const ruleScope: string[] = [];
  // Every field inside (or itself) a component with rules: hidden there = its typed value is dropped (E18, probe 8).
  const hidable: { property: string; within: string[] }[] = [];
  /** A field's problem under it: once it was changed here, or for every field after a refused Submit (showProblems). */
  // The problem line is linked to the field's controls (FieldProblem: aria-invalid + aria-describedby), whatever UI library drew them.
  const problemOfCall = (item: StudioNode) => `problemOf(${js(item.id)}, ${js(propertyName(item))}, fill(${js(item.text || item.name)}), ${item.required})`;
  // Warn only (Pega '25+ field warning): a field with "warn when" gets its message under it (warningOf), never blocking.
  let warns = 0;
  // Parts with "When clicked" (metric, card, hero): the whole part is one control (clickOn in the view).
  let clicks = 0;
  // Buttons with Hold to confirm (holdOn in the view).
  let holds = 0;
  let boundHelpers = false;
  const clickable = (item: StudioNode, markup: string): string => {
    const target = clickTargetOf(item);
    if (!target) return markup;
    clicks++;
    return `<div role="button" tabIndex={0} className="studio-click" ${clickLabelOf(item) ? `aria-label={${tx(clickLabelOf(item))}}` : ''} onClick={() => clickOn(${JSON.stringify(target)})} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); clickOn(${JSON.stringify(target)}); } }}>\n${markup}\n</div>`;
  };
  // An empty state that follows a list (Options → Shown when this list is empty): drawn only while the list has no
  // rows — a page list of the case (read), or a data page a list or table of this design shows (ListEmpty).
  let listEmpties = 0;
  // Inline edits bound to case properties (InlineEditBox in the view).
  let inlineEdits = 0;
  let sensitive = 0;
  // Record layouts (src/record-source.ts): StudioRecord loads the record (or rows) and draws the layout with it; inside,
  // read() and fill() are the record's ("{@P .X}" stays the case's, caseRead) and data parts get it for "@R .X".
  const records: StudioNode[] = [];
  const wrapping = new Set<string>();
  let inRecord = 0;
  // Parts a record layout cannot hold (fields, regions, case widgets…): drawn nothing, whatever the Checks say.
  const forbidden = forbiddenInRecords(design.root);
  const render = (item: StudioNode, depth: number): string => {
    if (forbidden.has(item.id)) return '';
    if (isRecordLayout(item) && !wrapping.has(item.id)) {
      records.push(item);
      wrapping.add(item.id);
      inRecord += 1;
      const inner = render(item, depth + 2);
      inRecord -= 1;
      wrapping.delete(item.id);
      const pad = '  '.repeat(depth);
      return [
        `${pad}<StudioRecord spec={RECORDS[${JSON.stringify(item.id)}]} load={recordLoader} caseValue={caseRead}>{(record: RecordRow) => {`,
        // Plain values only: a page or a list of the record shows nothing (never "[object Object]").
        `${pad}  const read = (property: string): unknown => recordScalar(record, property);`,
        `${pad}  const fill = (text: string): string => recordText(text, record, caseRead);`,
        `${pad}  void read; void fill;`,
        `${pad}  return (<>`,
        inner,
        `${pad}  </>);`,
        `${pad}}}</StudioRecord>`,
      ].join('\n');
    }
    const drawn = renderRuled(item, depth);
    const list = emptyListOf(item);
    if (!list || (list.startsWith('D_') && !emptyDataNode(design, item))) return drawn;
    const pad = '  '.repeat(depth);
    if (list.startsWith('.')) return `${pad}{!(() => { const rows = read(${JSON.stringify(list.slice(1))}); return Array.isArray(rows) && rows.length > 0; })() && (<>\n${drawn}\n${pad}</>)}`;
    listEmpties++;
    const data = emptyDataNode(design, item)!;
    return `${pad}<ListEmpty dataPage={${JSON.stringify(list)}} parameters={${JSON.stringify(data.source?.parameters ?? '')}} values={{ ...context, ...values }} call={(liveCase as { call?: DxCall } | undefined)?.call}>\n${drawn}\n${pad}</ListEmpty>`;
  };
  const renderRuled = (item: StudioNode, depth: number): string => {
    const field = fieldKinds.has(item.kind);
    if (field && propertyName(item)) hidable.push({ property: propertyName(item), within: [...ruleScope, ...(hidesBy(item) ? [item.id] : [])] });
    // Every field is checked on Submit: its own rules, and Pega's own rules on its property in the step's view (an app on
    // a Pega backend: visible/required/read-only, When rules resolved with Pega's sent results; Pega's server does not
    // enforce a view's Required, probe RC-12017, live RC-16001: an empty When-required field was accepted).
    if (field) formFields.push({ id: item.id, property: propertyName(item), label: item.text || item.name, required: item.required, within: [...ruleScope] });
    if (!item.rules && !field) return clickable(item, withInteraction(renderPlain(item, depth), item.interaction, true));
    const rules = item.rules ?? {};
    if (item.rules) { ruled.push(item); ruleScope.push(item.id); }
    const inner = clickable(item, withInteraction(renderPlain(item, depth), item.interaction, true));
    if (item.rules) ruleScope.pop();
    const id = JSON.stringify(item.id);
    const pad = '  '.repeat(depth);
    // fieldset disabled makes every library's native controls read-only without changing their look much.
    const body = field || rules.readOnly || whenRuleName(rules.pega?.readOnly) ? `<fieldset className="studio-readonly" disabled={rule(${id}).readOnly}>\n${inner}\n${pad}</fieldset>` : inner;
    const visible = field || hidesBy(item) ? `rule(${id}).visible` : 'true';
    const warned = field && (item.rules?.warn || item.rules?.pega?.warn) && item.rules?.warnMessage?.trim();
    if (warned) warns++;
    if (field) return `${pad}{${visible} && (<FieldProblem id=${js(item.id)} property=${js(propertyName(item))} problem={${problemOfCall(item)}}${warned ? ` warning={warningOf(${js(item.id)})}` : ''}>\n${body}\n${pad}</FieldProblem>)}`;
    return `${pad}{${visible} && (<>\n${body}\n${pad}</>)}`;
  };
  const renderPlain = (item: StudioNode, depth: number): string => {
    const pad = '  '.repeat(depth);
    const kids = () => item.children.map(child => render(child, depth + 1)).join('\n');
    const layout = { display: 'flex', flexDirection: 'column', gap: item.gap, padding: item.padding };
    // A bound video, hero, avatar, alert, and a map bound to a location (src/pega-bound-display.ts exportedBound).
    const bound = exportedBound(item, styleOf(item));
    if (bound) { boundHelpers = true; return `${pad}${bound}`; }
    // A progress bar or ring with "Stage progress of the case": the open case's stages (StudioCase liveNode), else the sample.
    if (isStageProgress(item)) { caseNodes.push(item); return `${pad}<div${styleOf(item)}><CaseWidget node={CASE_NODES[${JSON.stringify(item.id)}]} live={liveCase}>${sampleOf(item)}</CaseWidget></div>`; }
    // Display parts bound to a case property (src/pega-bound-display.ts): the open case's value, never the sample.
    if (isBoundDisplay(item)) {
      const prop = js(propertyName(item));
      const label = js((item.text || item.name).replace(/\{\.[^}]*\}/g, '').trim() || item.name);
      // A metric keeps its design (E17): its own label line (detail), size, tone and click; only the value is the case's,
      // numbers in the user's format and a dash when the case has none (as the published template's bound metric).
      if (item.kind === 'metric') return metricMarkup(item, pad, `(() => { const value = read(${prop}); return typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value) : String(value ?? '') || '—'; })()`);
      if (item.kind === 'progress' || item.kind === 'progressring') return `${pad}<div${styleOf(item)} className="grid gap-1"><span className="text-sm text-muted-foreground">{${label}}</span><progress max={100} value={Math.max(0, Math.min(100, Number(read(${prop})) || 0))} aria-label={${label}} /></div>`;
      if (item.kind === 'image') return `${pad}<div${styleOf(item)}>{/^https:\\/\\/[^\\s"'<>]+$/i.test(String(read(${prop}) ?? '')) ? <img src={String(read(${prop}))} alt={${label}} className="max-w-full rounded-md" /> : <p className="text-sm text-muted-foreground">No image on the case yet.</p>}</div>`;
      return `${pad}<div${styleOf(item)} className="grid gap-1"><span className="text-sm text-muted-foreground">{${label}}</span><strong className="text-2xl font-semibold" aria-live="polite">{String(read(${prop}) ?? '') || '—'}</strong></div>`;
    }
    switch (item.kind) {
      case 'free': fitCss.push(freeStackCss(item, `.${freeName(item)}`, `.${freeName(item)} > .studio-free`)); return `${pad}<div className="${freeName(item)}"${styleOf(item)}>\n${pad}  <div className="studio-free" style={${JSON.stringify({ position: 'relative', minHeight: freeHeight(item), padding: item.padding })}}>\n${kids()}\n${pad}  </div>\n${pad}</div>`;
      case 'column': if (dropped.has(item.id)) return '';
        return `${pad}<div${styleOf(item, layout)}>\n${kids()}\n${pad}</div>`;
      case 'row': if (dropped.has(item.id)) return '';
        return `${pad}<div className="studio-columns"${styleOf(item, { display: 'grid', gridTemplateColumns: columnTemplate(item.columns, item.gap), gap: item.gap, padding: item.padding })}>\n${kids()}\n${pad}</div>`;
      // A region holds Pega's own step content in an app on a Pega backend (liveCase.region: the step view's fields this
      // design does not draw, E2); on a live step with nothing for it, nothing (never the designer's placeholder text);
      // elsewhere (no backend) it is the designed placeholder.
      case 'region': regions.push(item); return `${pad}{(() => { const fill = (liveCase as { region?: (name: string) => import('react').ReactNode } | undefined)?.region; const pega = fill?.(${js(item.name)}); return pega ? <section className="studio-region-pega" aria-label={${js(item.name)}}${styleOf(item)}>{pega}</section> : fill ? null : <section className="studio-region" aria-label={${js(item.name)}}${styleOf(item)}>{${js(item.text)}}</section>; })()}`;
      case 'spacer': return `${pad}<div aria-hidden="true"${styleOf(item, { height: item.height || 32 })} />`;
      // A form asked one question at a time (shared runtime StudioChat.tsx); answers go into the view's values.
      // Its questions follow their rules and are checked on Submit like fields (P9, as the published template and the
      // runner): a hidden question is not asked and its answer dropped, a required-when one cannot be skipped, a read-only
      // one is shown, not asked; value checks show in the conversation.
      case 'conversation': {
        chats.push(item);
        let ruledQuestions = false;
        // Only questions the conversation asks and answers with a value (as the published template, studio.ts): a file
        // question attaches to the case (no value) and kinds it cannot ask never get one, so neither is checked.
        const asked = new Set(chatFields(item).filter(field => field.type !== 'file').map(field => field.id));
        for (const question of chatNodes(item).filter(node => asked.has(node.id))) {
          const property = propertyName(question);
          if (!property) continue;
          hidable.push({ property, within: [...ruleScope, ...(hidesBy(question) ? [question.id] : [])] });
          if (question.required || question.rules) { formFields.push({ id: question.id, property, label: question.text || question.name, required: question.required, within: [...ruleScope] }); ruledQuestions = true; }
          if (question.rules) ruled.push(question);
        }
        const rules = ruledQuestions ? ' ruleOf={field => rule(field.id, field.required)} check={(field, answer, label) => valueProblem(answer, RULES[field.id]?.check, false, label)}' : '';
        return `${pad}<div${styleOf(item, { padding: item.padding })}><StudioChat {...CHAT[${JSON.stringify(item.id)}]} values={{ ...context, ...values }} set={(property, value) => set(property)(value)}${rules} upload={(liveCase as { upload?: (files: File[]) => Promise<void> } | undefined)?.upload} /></div>`;
      }
      case 'metric': return metricMarkup(item, pad, tx(item.text));
    }
    // A lightbox of the open case's picture attachments: CaseWidget lists them (each downloads) on a Pega backend.
    if (item.kind === 'lightbox' && item.options?.from === 'attachments' && !item.source?.dataPage) { caseNodes.push(item); return `${pad}<div${styleOf(item)}><CaseWidget node={CASE_NODES[${JSON.stringify(item.id)}]} live={liveCase}>${sampleOf(item)}</CaseWidget></div>`; }
    if (activeKinds.has(item.kind) && !(isBindable(item.kind) && item.source?.dataPage)) {
      activeNodes.push(item);
      const node = `ACTIVE_NODES[${js(item.id)}]`;
      return `${pad}<div${styleOf(item)}><ActivePart node={{ ...${node}, text: fill(${node}.text), detail: fill(${node}.detail) }} markup={richMarkup as unknown as (node: ActiveNode) => string} act={appAct} /></div>`;
    }
    // A breadcrumb or stepper bound to the open case (its hierarchy, stages or a position property) or with targets on its
    // lines: drawn live by CaseWidget (the design sample until a case is open).
    if (liveNavigationOf(item)) { caseNodes.push(item); return `${pad}<div${styleOf(item)}><CaseWidget node={CASE_NODES[${JSON.stringify(item.id)}]} live={liveCase}>${sampleOf(item)}</CaseWidget></div>`; }
    const library = libraryOf(design, item);
    const prop = js(propertyName(item));
    // Library components are imported under a prefix (MuiButton, AntdButton…) so libraries can be mixed in one file.
    const called = new Set<string>();
    let children = '';
    // Choices from a data page: read at run time (CHOICES), the fixed choices until the app's Pega backend answers.
    const sourced = choiceSourceOf(item);
    if (sourced) choiceNodes.push(item);
    const runtime = `CHOICES(${js(item.id)}${item.kind === 'select' ? `, read(${prop})` : ''})`;
    const id = `f-${item.id.replace(/[^A-Za-z0-9_-]/g, "_")}`; // the whole id: two fields never share a label
    // Dates in Pega's formats (src/dates.ts): a date-time shows the stored ISO UTC value in the Pega time zone and
    // writes ISO UTC back; a time writes HH:mm:ss; a date stays YYYY-MM-DD (pickers convert with local days).
    const dateType = item.kind === 'date' ? dateTypeOf(item) : '';
    if (dateType) usesDates = true;
    if (dateType === 'date' && library === 'antd') usesDayjs = true;
    const valueExpr = dateType === 'datetime' ? `localDateTime(read(${prop}))` : `read(${prop})`;
    const setExpr = dateType === 'datetime' || dateType === 'time' ? `((input: string) => set(${prop})(pegaDateTime(${js(dateType)}, input)))` : `set(${prop})`;
    const ctx = (prefix: string): Ctx => ({
      id, prop, value: valueExpr, set: setExpr, label: `{${tx(item.text)}}`,
      each: tpl => sourced
        ? `{${runtime}.map((choice, index) => ${tpl('choice.value', 'choice.label', `\`${id}-\${index}\``).replace(/^<([\w.]+)/, '<$1 key={choice.value}')})}`
        : lines(item.detail).map((option, index) => { const { label, value } = choiceParts(option); return tpl(js(value), js(label), js(`${id}-${index}`)); }).join(''),
      list: objects => sourced ? runtime : JSON.stringify(objects ? lines(item.detail).map(option => { const { label, value } = choiceParts(option); return { value, label }; }) : lines(item.detail).map(option => choiceParts(option).value)),
      first: sourced ? `(${runtime}[0]?.value ?? '')` : js(choiceParts(lines(item.detail)[0] ?? '').value),
      // shadcn's Card only pads vertically (content is meant to sit in CardContent): use the designed padding and gap.
      options: lines(item.detail),
      entries: lines(item.detail).map(entry => { const [label, body] = pair(entry); return { label, body: body || item.text }; }),
      style: styleOf(item, item.kind === 'card' && library === 'shadcn' ? { padding: item.padding, gap: item.gap } : {}),
      use: (module, ...names) => { names.forEach(name => called.add(name)); use(module, ...names.map(name => prefix ? `${name} as ${prefix}${name}` : name)); },
      rank: headingRank(item, place),
      kids: () => {
        const fold = foldOf(item, design.root);
        if (fold) folds.push(item);
        const draw = (nodes: StudioNode[]) => nodes.map(child => render(child, depth + 1)).join('\n');
        children = fold ? `<StudioFold title={${tx(fold.title)}} className=${js(`fold-${item.gap}`)} heading={<>\n${render(fold.heading, depth + 1)}\n</>}>\n${draw(fold.rest)}\n</StudioFold>` : draw(item.children);
        return KIDS;
      },
    });
    // An upload area or tags that are not a form field (no property) work on the open case in an app on a Pega backend (files, case tags).
    if ((item.kind === 'fileupload' || item.kind === 'tags') && !item.property) { caseNodes.push(item); return `${pad}<div${styleOf(item)}><CaseWidget node={CASE_NODES[${JSON.stringify(item.id)}]} live={liveCase}>${sampleOf(item)}</CaseWidget></div>`; }
    // A field group bound to a page list shows the case's rows (each row's own values; read-only, changed in Pega, like
    // Pega's other lists here), never the design's sample rows (live RC-15003: "Flour 250 g" on a case without ingredients).
    if (item.kind === 'fieldgroups' && item.property) {
      const list = js(item.property.replace(/^\./, ''));
      return `${pad}<section${styleOf(item)} aria-label={${tx(item.text)}} className="grid gap-2"><h3 className="text-sm font-medium">{${tx(item.text)}}</h3>{(() => { const rows = read(${list}); const entries = Array.isArray(rows) ? rows.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object') : []; return entries.length ? entries.map((row, index) => <dl key={index} className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border p-3 text-sm">{Object.entries(row).filter(([name, value]) => !/^p[xyz][A-Z]/.test(name) && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') && value !== '').map(([name, value]) => <div key={name} className="contents"><dt className="text-muted-foreground">{name}</dt><dd>{String(value)}</dd></div>)}</dl>) : <p className="text-sm text-muted-foreground">No entries yet.</p>; })()}</section>`;
    }
    // A part bound to a data page reads it, whatever the library draws for its sample (live RC-15003: a bound accordion
    // came out as the library's static accordion of the design's lines).
    const chosenList = item.kind === 'selecteditems' && item.property ? JSON.stringify(item.property.replace(/^\./, '')) : '';
    if (isBindable(item.kind) && item.source?.dataPage) { live.push(item); return `${pad}<div${styleOf(item)}><BoundData {...BOUND[${JSON.stringify(item.id)}]} values={{ ...context, ...values }}${inRecord ? ' record={record} queue={limited}' : ''}${chosenList ? ` list={read(${chosenList})} setList={onChange ? set(${chosenList}) : undefined}` : ''} openCase={(liveCase as { openCase?: (id: string) => void } | undefined)?.openCase} call={(liveCase as { call?: DxCall } | undefined)?.call} appAct={appAct} /></div>`; }
    // Pega's InlineEdit with lines bound to case properties ("Label | Sample | .Property"): the case's values, and on a
    // step the pencil opens a small form whose Save puts the values into the step (submitted with it, like its fields).
    if (item.kind === 'inlineedit' && lines(item.detail).some(line => fieldLine(line).property)) {
      inlineEdits++;
      const fields = lines(item.detail).map(fieldLine).map(field => ({ label: field.label, sample: field.value, property: field.property.replace(/^\./, '') }));
      return `${pad}<div${styleOf(item)}><InlineEditBox title={${tx(item.text)}} fields={${JSON.stringify(fields)}} read={read} set={onChange ? set : undefined} /></div>`;
    }
    const prefix = prefixes[library];
    // Required when: the emitters write `required={…}` from item.required, so they get the live expression instead.
    const emitted = item.rules?.required || fieldKinds.has(item.kind) ? { ...item, required: `rule(${JSON.stringify(item.id)}, ${item.required}).required` as unknown as boolean } : item;
    // A part in a style other than Classic is drawn by the studio's own markup (rich.ts) in every library, as on the canvas.
    let out = lookOf(item) ? undefined : emitters[library](emitted, ctx(prefix));
    if (out === undefined && library !== 'shadcn' && !lookOf(item)) { called.clear(); out = shadcn(emitted, ctx('')); }
    else if (out !== undefined && prefix) out = rename(out, called, prefix);
    // A button whose Detail is a target runs it (E13): the library's own button, with a click.
    if (out !== undefined && item.kind === 'button' && buttonTarget(item)) {
      clicks++;
      const target = js(buttonTarget(item));
      // Hold to confirm (exported app only): the press is on a wrapper, so every library's button keeps its own markup;
      // a bar fills for the one second and the hint says what to do (keyboard: hold Enter or Space).
      // Not for links: a browser opens a new tab only straight from a click, not a second later (pop-up blocking).
      if (holdsToConfirm(item)) {
        holds++;
        const id = js(item.id);
        // The button's place on the page (free-canvas position, width, margins) moves to the wrapper, so the bar and
        // the hint stay with the button.
        const style = /^<[A-Za-z][\w.]*[^>]*?( style=\{\{[^{}]*\}\})/.exec(out)?.[1] ?? '';
        const inner = style ? out.replace(style, '') : out;
        out = `<span className="studio-hold"${style} data-holding={holding === ${id} ? 'true' : undefined} {...holdOn(${id}, ${target}, ${js(item.text || 'this')})}>${inner}<span className="studio-hold-bar" aria-hidden="true"><i /></span><span className="studio-hold-hint" aria-live="polite">{holding === ${id} ? 'Keep holding…' : 'Press and hold'}</span></span>`;
      }
      else out = out.replace(/^<([A-Za-z][\w.]*)/, `<$1 onClick={() => clickOn(${target})}`);
    }
    if (out !== undefined) {
      let jsx = out.replace(KIDS, () => children);
      if (hidesTyping(item)) {
        sensitive++;
        // The field's place on the page moves to the wrapper, as above: Show stays under its field on a free canvas.
        const style = /^<[A-Za-z][\w.]*[^>]*?( style=\{\{[^{}]*\}\})/.exec(jsx)?.[1] ?? '';
        if (style) jsx = jsx.replace(style, '');
        jsx = `<Sensitive label={${tx(item.text)}}${style}>${jsx.replace(/ type="(text|email|tel)"/, ' type="$1" autoComplete="off"')}</Sensitive>`;
      }
      // Fields: helper text under the field and more information behind ⓘ (as in Pega).
      if (fieldKinds.has(item.kind) && (item.helper || item.info)) return `${pad}<div className="grid gap-1">${jsx}${item.helper ? `<p className="text-xs text-muted-foreground">{${tx(item.helper)}}</p>` : ''}${item.info ? `<details className="text-xs text-muted-foreground"><summary aria-label={${tx(`More information about ${item.text}`)}}>ⓘ More information</summary><p>{${tx(item.info)}}</p></details>` : ''}</div>`;
      return `${pad}${jsx}`;
    }
    // Your own components: the design's copy of the package, drawn by the safe renderer; property settings show the
    // view's value of that property (or the open case's, through context).
    if (item.kind === 'custom') {
      const pkg = item.custom ? design.custom?.[item.custom.id] : undefined;
      if (!pkg) return `${pad}<div${styleOf(item)}>${richMarkup(item, true)}</div>`;
      const values = valuesOf(pkg, item.custom?.values);
      if (pkg.kind === 'react') {
        // Your React component: its own file, the design's theme, the first Pega property setting as value/set, every one as values.
        reactCustoms.set(pkg.id, pkg);
        const bound = pkg.settings.find(setting => setting.type === 'property' && values[setting.key]);
        // Without a leading dot, as read() takes it, so set() writes the same property (a hand-edited ".Prop" value).
        const path = bound ? String(values[bound.key]).trim().replace(/^\./, '') : '';
        const all = pkg.settings.filter(setting => setting.type === 'property' && values[setting.key]).map(setting => `${JSON.stringify(setting.key)}: read(${JSON.stringify(String(values[setting.key]).trim().replace(/^\./, ''))})`);
        // Pega's own state of that property in the step's view (an app on a Pega backend passes liveCase.viewRule): hidden
        // there hides the component, read-only there gives it no set (StudioComponentProps.set is optional), as Pega's
        // published template does (custom-components: set={readOnly ? undefined : …}).
        const view = path ? `((liveCase as { viewRule?: (property: string) => { visible: boolean; readOnly: boolean } } | undefined)?.viewRule?.(${JSON.stringify(path)}) ?? { visible: true, readOnly: false })` : '';
        return `${pad}<div${themedStyle(item)}${path ? ` hidden={!${view}.visible}` : ''}><${reactName(pkg)} settings={${JSON.stringify(values)}} theme={${JSON.stringify(resolveTheme(design.theme))}}${all.length ? ` values={{ ${all.join(', ')} }}` : ''}${path ? ` value={read(${JSON.stringify(path)})} set={${view}.readOnly ? undefined : set(${JSON.stringify(path)})}` : ''} /></div>`;
      }
      customs.set(pkg.id, pkg);
      const live = pkg.settings.filter(setting => setting.type === 'property' && values[setting.key]).map(setting => `${JSON.stringify(setting.key)}: (read(${JSON.stringify(String(values[setting.key]))}) ?? ${JSON.stringify(String(pkg.sample[setting.key] ?? ''))}) as string`);
      return `${pad}<div className="studio-custom"${themedStyle(item)} dangerouslySetInnerHTML={{ __html: renderCustom(CUSTOM[${JSON.stringify(pkg.id)}], { ...${JSON.stringify(values)}${live.length ? `, ${live.join(', ')}` : ''} }) }} />`;
    }
    // Dynamic components run the shared runtime; bound ones read and write the view's values by property.
    // A gauge bound to a property shows the case's value (empty: no needle), never the design's sample reading.
    if (item.kind === 'gauge' && item.property) {
      gauges.push(item);
      const o = item.options;
      return `${pad}<div${styleOf(item)} dangerouslySetInnerHTML={{ __html: gaugeMarkup({ label: ${js(item.text)}, unit: ${js(item.detail)}, value: read(${prop}), max: ${Number(o.max ?? 100) || 100}, reverse: ${o.reverse === true}, ticks: ${o.ticks !== false}, showValue: ${o.showValue !== false} }) }} />`;
    }
    if (dynamicKinds.has(item.kind)) { dynamic.push(item); const spec = widgetSpec(item); return `${pad}<div${styleOf(item)}><StudioWidget {...WIDGETS[${JSON.stringify(item.id)}]}${spec.property ? ` value={read(${JSON.stringify(spec.property)})} set={set(${JSON.stringify(spec.property)})}` : ''} upload={(liveCase as { upload?: (files: File[]) => Promise<void> } | undefined)?.upload} loadOptions={(liveCase as { options?: WidgetProps['loadOptions'] } | undefined)?.options} /></div>`; }
    // Selected items bound to a list of the case: its records (read), and on a step (onChange) × takes one out (set).
    // Pega widgets: live from the open case in the app on a Pega backend, else the design sample.
    if (caseWidgetKinds.has(item.kind)) { caseNodes.push(item); return `${pad}<div${styleOf(item)}><CaseWidget node={CASE_NODES[${JSON.stringify(item.id)}]} live={liveCase}>${sampleOf(item)}</CaseWidget></div>`; }
    // "{.Property}" in a part's text shows the case's value (values entered here, else the open case), as in Pega.
    if (/\{\.[A-Za-z_][\w.]*\}/.test(`${item.text}\n${item.detail}`) || (item.kind === 'classification' && item.property)) { caseNodes.push(item); filled.push(item); return `${pad}<div${styleOf(item)} dangerouslySetInnerHTML={{ __html: filledMarkup(CASE_NODES[${JSON.stringify(item.id)}], read) }} />`; }
    return `${pad}<div${styleOf(item)}>${richMarkup(item, true)}</div>`;
  };
  /** A Pega widget's design sample, shown until (or without) live data: "{.Property}" in its text or lines is the case's
   *  value (filledMarkup, E12), never the literal placeholder. */
  const sampleOf = (item: StudioNode) => {
    if (!/\{\.[A-Za-z_][\w.]*\}/.test(`${item.text}\n${item.detail}`)) return richMarkup(item, true);
    filled.push(item);
    return `<div dangerouslySetInnerHTML={{ __html: filledMarkup(CASE_NODES[${JSON.stringify(item.id)}], read) }} />`;
  };
  const live: StudioNode[] = [];
  const activeNodes: StudioNode[] = [];
  const regions: StudioNode[] = [];
  let usesDates = false;
  let usesDayjs = false;
  const choiceNodes: StudioNode[] = [];
  const filled: StudioNode[] = [];
  const caseNodes: StudioNode[] = [];
  const gauges: StudioNode[] = [];
  const chats: StudioNode[] = [];
  const folds: StudioNode[] = [];
  const dynamic: StudioNode[] = [];
  const customs = new Map<string, CustomPackage>();
  const reactCustoms = new Map<string, CustomPackage>();
  /** The Pega property your own React component on this screen writes (its first property setting: value/set): the
   *  design draws it, so Pega's form does not show it again after the design (live 2026-12-20: the damage map's "Damaged
   *  vehicle areas" came a second time as a text box below it, and an empty box there could overwrite the map's value).
   *  Pega's Required on it is still checked (REGIONS.own). Properties a component only shows (other settings, HTML
   *  components) keep Pega's own field: nothing else on the screen can fill them (review 2026-12-20). */
  const writesValue = (code: string) => /(?<![\w$.])set\s*(\?\.)?\s*\(|\bprops\.set\b|[{,]\s*set\s*[,}=:]/.test(code);
  const customProperties = (item: StudioNode): string[] => {
    const pkg = item.kind === 'custom' && item.custom ? design.custom?.[item.custom.id] : undefined;
    // Only a component whose code writes (calls set, or takes set from its props): a display-only one (set is optional in
    // the contract) keeps Pega's field, or a Required property nobody can fill would block every Submit (review 2026-12-20).
    if (!pkg || pkg.kind !== 'react' || !writesValue(pkg.code ?? '')) return [];
    const values = valuesOf(pkg, item.custom?.values);
    const bound = pkg.settings.find(setting => setting.type === 'property' && values[setting.key]);
    return bound ? [String(values[bound.key]).replace(/^\./, '')] : [];
  };
  const reactName = (pkg: CustomPackage) => `Custom${nodeHash(pkg.id)}`;
  // Theme CSS variables (--studio-primary …) are not in React's typed style properties: assert the type.
  const themedStyle = (item: StudioNode) => { const own = styleOf(item).match(/^ style=\{(.*)\}$/)?.[1]; return ` style={${JSON.stringify({ ...(own ? JSON.parse(own) : {}), ...CUSTOM_THEME })} as import('react').CSSProperties}`; };
  const CUSTOM_THEME = themeStyle(resolveTheme(design.theme));
  // MUI and Fluent tab lists are controlled here, so their panels (siblings of the list) follow the selected tab.
  const statefulTabs = flatten(design.root).some(item => item.kind === 'tabs' && ['mui', 'fluent'].includes(libraryOf(design, item)));
  const body = render(design.root, 3);
  const checks = ruled.length > 0 || formFields.length > 0;
  const used = usedLibraries(design);
  const colors = resolveTheme(design.theme);
  const dark = !!themes.find(theme => theme.id === design.theme.theme)?.dark;
  const shadcnFiles = [...imports.keys()].filter(module => module.startsWith('@/components/ui/')).map(module => module.slice('@/components/ui/'.length)).sort();
  const importLines = [...imports.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([module, names]) => `import { ${[...names].sort().join(', ')} } from '${module}';`);
  const fields = flatten(design.root).filter(item => fieldKinds.has(item.kind) && !forbidden.has(item.id));
  // A toast shown after an action: "When clicked" and buttons tell it what happened (StudioActive's announce).
  const toastAfter = clicks > 0 && activeNodes.some(node => node.kind === 'toast' && String(node.options?.show ?? 'always') !== 'always');
  const view = [
    '// Generated by Formfetti. Each component uses the library chosen in the studio.',
    choiceNodes.length || checks || holds ? "import { useEffect, useRef, useState } from 'react';" : "import { useRef, useState } from 'react';",
    ...importLines,
    usesDates ? "import { dateText, localDate, localDateTime, pegaDateTime, timeZone } from './dates';" : "import { timeZone } from './dates';",
    ...(usesDayjs ? ["import dayjs from 'dayjs';"] : []),
    ...(live.length ? [
      "import { StudioData, STUDIO_DATA_CSS, bulkRun, dxQuery, firstLoad, listKeys, querySelect, resolveParameters, useDataRows, useReload, valueAt } from './StudioData';",
      "import type { DataQueue, DataSpec, DxCall } from './StudioData';",
      '/** What an item does: an https address opens in a new tab; a case or a case action (a row\'s "action:<ID>@<case key>")',
      ' *  goes to the app on a Pega backend (liveCase.act: it opens that case, or that case action\'s form); without it a case',
      ' *  opens through liveCase.openCase. */',
      "const actOn = (openCase?: (id: string) => void, appAct?: (target: string, label: string) => string) => (target: string, label: string) => {",
      "  if (/^https:\\/\\/\\S+$/i.test(target)) { window.open(target, '_blank', 'noopener,noreferrer'); return; }",
      "  if (appAct) { const note = appAct(target, label); if (note) console.warn(note); return; }",
      "  if (/^assignment:/i.test(target)) { console.warn('Assignments open in an app on a Pega backend.'); return; }",
      "  const match =/^(case|action):\\s*(?:[^@]*@)?(.+)$/i.exec(target.trim());",
      "  if (match && openCase && (match[1].toLowerCase() === 'case' || target.includes('@'))) openCase(match[2].trim());",
      '};',
      '/** Data components bound to Pega data pages in the studio (spec, data page, parameters, design sample). */',
      `const BOUND: Record<string, { spec: DataSpec; dataPage: string; parameters: string; sample: unknown[] }> = ${JSON.stringify(Object.fromEntries(live.map(item => [item.id, { spec: dataSpec(item), dataPage: item.source!.dataPage, parameters: item.source!.parameters, sample: sampleRows(item.kind as BindableKind, item.source!, item.text, item.detail) }])), null, 2)};`,
      '',
      '/** "@P .Property" parameters read the values entered in this view (keys are Pega property names). */',
      '/** list / setList: selected items bound to a list of the case: its value (record pages or keys) and, on a step, the',
      ' *  writer of its record keys (submitted as page instructions under its key property, LIST_KEYS);',
      ' *  record: inside a record layout, its record ("@R .X" parameters read it). */',
      'function BoundData({ spec, dataPage, parameters, sample, values, record, queue, openCase, call, appAct, list, setList }: { spec: DataSpec; dataPage: string; parameters: string; sample: unknown[]; values: Record<string, unknown>; record?: Record<string, unknown>; queue?: DataQueue; openCase?: (id: string) => void; call?: DxCall; appAct?: (target: string, label: string) => string; list?: unknown; setList?: (keys: string[]) => void }) {',
      '  // values: the case content with what was entered here on top; "@P .Page.Property" reads nested pages too.',
      '  const { params, missing } = resolveParameters(parameters, path => valueOf({}, values, path), record ? path => valueAt(record, path) : undefined);',
      '  const caller = call ?? (token ? dxCall(token) : undefined);',
      '  const load = caller && !missing.length ? async () => {',
      "    // includeTotalCount: Pega's totalCount (as its own client sends it), so a cut-off list says how many there are.",
      "    const response = await caller('POST', `data_views/${encodeURIComponent(dataPage)}`, { dataViewParameters: params, includeTotalCount: true, paging: { pageNumber: 1, pageSize: Math.min(spec.limit, 500) } });",
      "    if (response.status < 200 || response.status >= 300) throw new Error(`${dataPage}: HTTP ${response.status}. Check VITE_PEGA_SERVER, the sign-in or VITE_PEGA_TOKEN and access to the data page.`);",
      '    const rows = Array.isArray(response.data?.data) ? response.data.data : [];',
      "    return { rows, total: typeof response.data?.totalCount === 'number' ? response.data.totalCount : undefined };",
      '  } : null;',
      '  // A bulk action reloads the rows afterwards, so the table shows the cases\' new state.',
      '  const [tick, reload] = useReload();',
      '  // queue: inside a record layout every row\'s query waits its turn with the record layouts\' (at most four at a time).',
      '  // Another page, a filter or a search: one page of the data page, filtered by Pega (data_views query.filter).',
      "  const query = caller && !missing.length && (spec.pageSize || spec.filters?.length || spec.kind === 'search') ? dxQuery(caller, dataPage, params, querySelect(spec)) : undefined;",
      '  // "Rows only after a filter is filled": nothing is read until a filter box has a value (firstLoad).',
      '  const state = useDataRows(firstLoad(spec, load, query), JSON.stringify([dataPage, params, tick]), sample, queue);',
      '  const run = caller && spec.bulk ? bulkRun(caller) : undefined;',
      '  const chosen = spec.list ? listKeys(list, spec.list.keyField) : undefined;',
      '  const remove = chosen && setList ? (key: string) => setList(chosen.filter(item => item !== key)) : undefined;',
      "  return <StudioData spec={spec} state={caller && missing.length ? { status: 'loading', rows: [], live: true, message: `Fill in ${missing.join(', ')} to load ${dataPage}.` } : state} source={dataPage} act={actOn(openCase, appAct)} run={run} reload={reload} query={query} chosen={chosen} remove={remove} />;",
      '}',
    ] : []),
    '',
    ...(live.length || records.length ? [
      '/** DX API v2 through the dev proxy with VITE_PEGA_TOKEN (an app with sign-in passes its own caller: liveCase.call). */',
      'const dxCall = (bearer: string) => async (method: string, path: string, body?: object, eTag?: string) => {',
      "  const response = await fetch(`/pega-api/${path}`, { method, headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(eTag ? { 'If-Match': eTag } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });",
      '  const data = await response.json().catch(() => ({}));',
      "  return { status: response.status, data, eTag: response.headers.get('etag') ?? '' };",
      '};',
      '/** DX API v2 through the dev proxy (vite.config.ts). Without VITE_PEGA_TOKEN (or a signed-in app\'s caller) the design sample is shown. */',
      "// Development only: a production build never carries the token (Vite reads .env.local for builds too).",
      "const token = import.meta.env.DEV ? import.meta.env.VITE_PEGA_TOKEN as string | undefined : undefined;",
      '',
    ] : []),
    ...(records.length ? [
      `import { StudioRecord, STUDIO_RECORD_CSS, dxRecordLoader, ${live.length ? 'limited, ' : ''}recordScalar, recordText } from './StudioRecord';`,
      "import type { RecordCall, RecordRow, RecordSpec } from './StudioRecord';",
      '/** Record layouts: the data page, single or repeat, parameters ("@P .X" the case, "@R .X" the record around), rows',
      ' *  drawn at most and the sample record (shown without a Pega backend). */',
      `const RECORDS: Record<string, RecordSpec> = ${JSON.stringify(Object.fromEntries(records.map(item => [item.id, recordSpecOf(item, true)])), null, 2)};`,
      '',
    ] : []),
    ...(boundHelpers ? [EXPORTED_BOUND_HELPERS] : []),
    // An empty state following a data page uses BoundData's helpers; without a bound list here it simply shows.
    ...(listEmpties ? (live.length ? [EXPORTED_LIST_EMPTY] : ['type DxCall = never;', "function ListEmpty({ children }: { children: import('react').ReactNode; [setting: string]: unknown }) { return <>{children}</>; }"]) : []),
    ...[...reactCustoms.values()].map(pkg => `import ${reactName(pkg)} from './custom/${reactName(pkg)}';`),
    ...(customs.size ? [
      "import { renderCustom } from './custom-components';",
      "import type { CustomPackage } from './custom-components';",
      '',
      '/** Your own components used here (approved packages; markup is re-checked by renderCustom). */',
      `const CUSTOM: Record<string, CustomPackage> = ${JSON.stringify(Object.fromEntries(customs), null, 2)};`,
      '',
    ] : []),
    ...(dynamic.length ? [
      "import { StudioWidget } from './StudioWidgets';",
      "import type { WidgetProps } from './StudioWidgets';",
      '',
      '/** Dynamic components of this design (timer, countdown, signature, ranking; see StudioWidgets.tsx). */',
      `const WIDGETS: Record<string, Pick<WidgetProps, 'spec' | 'colors' | 'radius'>> = ${JSON.stringify(Object.fromEntries(dynamic.map(item => [item.id, { spec: widgetSpec(item), colors: widgetColors(colors), radius: design.theme.radius }])), null, 2)};`,
      '',
    ] : []),
    ...(folds.length ? ["import { StudioFold } from './StudioFold';"] : []),
    ...(chats.length ? [
      "import { StudioChat } from './StudioChat';",
      '',
      '/** Conversations of this design: their questions and theme (see StudioChat.tsx). */',
      `const CHAT: Record<string, any> = ${JSON.stringify(Object.fromEntries(chats.map(item => [item.id, chatSpec(item, colors, design.theme.radius)])), null, 2)};`,
      '',
    ] : []),
    ...(gauges.length ? ["import { gaugeMarkup } from './gauge';", ''] : []),
    ...(activeNodes.length ? [
      toastAfter ? "import { ActivePart, announce } from './StudioActive';" : "import { ActivePart } from './StudioActive';",
      "import type { ActiveNode } from './StudioActive';",
      "import { richMarkup } from './rich';",
      '',
      '/** Interactive parts of this design (menus, dialogs, quick links, carousel…; see StudioActive.tsx). */',
      `const ACTIVE_NODES: Record<string, ActiveNode> = ${JSON.stringify(Object.fromEntries(activeNodes.map(item => [item.id, { id: item.id, kind: item.kind, name: item.name, text: item.text, detail: item.detail, value: item.value, required: item.required, tone: item.tone, options: item.options }])), null, 2)};`,
      '',
    ] : []),
    ...(caseNodes.length ? [
      `import { ${[...(caseNodes.length > filled.length ? ['CaseWidget'] : []), ...(filled.length ? ['filledMarkup'] : [])].join(', ')} } from './StudioCase';`,
      "import type { LiveCase } from './StudioCase';",
      '',
      '/** Pega widgets of this design (their sample is the fallback; live data comes from the app). */',
      `const CASE_NODES: Record<string, any> = ${JSON.stringify(Object.fromEntries(caseNodes.map(item => [item.id, { id: item.id, kind: item.kind, name: item.name, text: item.text, detail: item.detail, value: item.value, required: item.required, tone: item.tone, options: item.options, ...(item.property ? { property: item.property } : {}) }])), null, 2)};`,
    ] : ["/** No Pega widgets here: whatever the app passes (its upload, data page and case callers) is read by cast. */", "type LiveCase = object;"]),
    '',
    '/** Values keyed by Pega property name; submit them with the DX API (POST /cases content). */',
    'export type Values = Record<string, unknown>;',
    '/** Lists of references (multi-select, checkbox group): the property each chosen record is saved under (the part\'s',
    ' *  "Record key property"; Pega\'s own list field keeps it as its selection key). Read by the app\'s submit. */',
    `export const LIST_KEYS: Record<string, string> = ${JSON.stringify(Object.fromEntries(flatten(design.root).filter(node => (node.kind === 'multiselect' || node.kind === 'checkboxgroup' || (node.kind === 'selecteditems' && !!node.source?.dataPage)) && node.property).map(node => [propertyName(node), String(node.options?.keyProperty || 'pyGUID')])))};`,
    '/** Whether this screen has Pega widgets that show the open case (an app on a Pega backend then reads the case for it). */',
    `export const USES_CASE = ${caseNodes.length > 0};`,
    '/** Whether a rule here reads the signed-in person (OperatorID.…): the app waits for D_OperatorID before drawing it. */',
    `export const USES_OPERATOR = ${readsOperatorIn(design.root)};`,
    '/** The sides of this screen (its padding, its width) and its look: Pega\'s leftover fields after it line up and match. */',
    `export const EDGE = { style: ${JSON.stringify({ ...(design.root.kind !== 'free' && design.root.padding ? { paddingLeft: design.root.padding, paddingRight: design.root.padding } : {}), ...(design.root.width ? { width: `${design.root.width}%` } : {}) })}, look: '' };`,
    '/** Regions of this screen (by name) that hold Pega\'s own step content in an app on a Pega backend, and the properties',
    ' *  its parts draw: fields, widgets bound to a property (ranking, timer…) and bound displays. Those stay with the design;',
    ' *  Pega\'s form does not show them a second time (E2; live RC-15001: ranking and timer came twice). */',
    `export const REGIONS: { names: string[]; drawn: string[]; own: string[] } = ${JSON.stringify({ names: regions.map(item => item.name), own: [...new Set(flatten(design.root).flatMap(customProperties))], drawn: [...new Set([...fields.map(propertyName), ...dynamic.map(item => widgetSpec(item).property ?? ''), ...flatten(design.root).filter(item => !fieldKinds.has(item.kind) && item.property).map(item => item.property!), ...flatten(design.root).map(upperPropertyOf), ...flatten(design.root).filter(item => item.kind === 'inlineedit').flatMap(item => lines(item.detail).map(line => fieldLine(line).property)), ...flatten(design.root).flatMap(customProperties)].map(path => path.replace(/^\./, '')).filter(Boolean))] })};`,
    '/** A value by Pega property name: what was entered here (values, keyed by the full path), else the open case\'s. The',
    ' *  DX API returns embedded pages nested ({ CookingDetails: { CookingTime: 20 } }), so "CookingDetails.CookingTime"',
    ' *  walks the case content. Fields, rules, value checks and "@P" data page parameters all read through this. */',
    'export function valueOf(values: Values, context: Values | undefined, property: string): unknown {',
    '  if (property in values) return values[property];',
    '  if (!context) return undefined;',
    "  const found = property in context ? context[property] : property.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' && !Array.isArray(node) ? (node as Values)[key] : undefined), context);",
    '  // A list of references (multi-select, checkbox group) reads as its record keys, as the field holds them once changed,',
    '  // so a rule on it ("is", "is not", rules.ts: any entry) answers the same before and after a change. (Pega\'s own',
    '  // conditions have no list operators: the studio flags such a rule, rule-on-list; this app evaluates it in the browser.)',
    '  const key = LIST_KEYS[property];',
    '  return key && Array.isArray(found) ? found.map(item => (item && typeof item === \'object\' ? (item as Values)[key] : item)) : found;',
    '}',
    ...(inlineEdits ? INLINE_EDIT_TSX : []),
    ...(sensitive ? SENSITIVE_TSX : []),
    ...(choiceNodes.length ? [
      '',
      '/** Dropdowns, radio buttons and toggle groups whose choices come from a Pega list data page (key and label). */',
      'interface Choice { value: string; label: string }',
      'interface ChoiceSource { dataPage: string; labelProperty: string; keyProperty: string; columns: string[]; parameters?: Record<string, string | number | null> }',
      `const CHOICE_SOURCES: Record<string, ChoiceSource> = ${JSON.stringify(Object.fromEntries(choiceNodes.map(item => [item.id, choiceSourceOf(item)])), null, 2)};`,
      '/** Their fixed choices from the design, shown until the data page answers (and outside an app on a Pega backend). */',
      `const FIXED_CHOICES: Record<string, Choice[]> = ${JSON.stringify(Object.fromEntries(choiceNodes.map(item => [item.id, lines(item.detail).map(option => ({ value: option, label: option }))])), null, 2)};`,
    ] : []),
    ...(checks ? [
      `import { ${warns ? 'fieldWarning, ' : ''}formProblems, ruleState, sentWhens, valueProblem } from './rules';`,
      "import type { FieldRules } from './rules';",
      '',
      '/** Pega\'s When rule results sent with the step (context.summary_of_when_conditions__ from the DX response); a When',
      ' *  rule Pega did not send is not applied (rules.ts sentWhens). */',
      'const whenOf = (context?: Values) => sentWhens(context?.summary_of_when_conditions__);',
      '/** Rules of this design: shown/required/read-only when, value checks (see rules.ts). */',
      `const RULES: Record<string, FieldRules> = ${JSON.stringify(Object.fromEntries(ruled.map(item => [item.id, item.rules])), null, 2)};`,
      '/** Fields a Submit checks (required, or with rules) and the components with rules around them (hidden there = not checked). */',
      `const FORM_FIELDS: { id: string; property: string; label: string; required: boolean; within: string[] }[] = ${JSON.stringify(formFields)};`,
      '/** Pega\'s own rules on a property in the step\'s view (an app on a Pega backend passes liveCase.viewRule: visible,',
      ' *  required, read-only, its When rules resolved with the results Pega sent); a field follows them as well as its own. */',
      'export interface ViewRule { visible: boolean; required: boolean; readOnly: boolean }',
      'const OPEN: ViewRule = { visible: true, required: false, readOnly: false };',
      '/** A field with its problem under it. The problem line has an id and every control of the field points at it',
      ' *  (aria-invalid, aria-describedby), whichever UI library drew the control, so a screen reader reads the problem.',
      ' *  A warning ("warn when", Pega \'25+ field warning) shows the same way without a problem: described by, not invalid. */',
      'const PROBLEM_CONTROLS = \'input:not([type=hidden]), select, textarea, [role=combobox], [role=radiogroup], [role=switch], [role=checkbox], [role=slider], [role=spinbutton], [role=textbox]\';',
      'function FieldProblem({ id, property, problem, warning = \'\', children }: { id: string; property?: string; problem: string; warning?: string; children: import(\'react\').ReactNode }) {',
      '  const box = useRef<HTMLDivElement>(null);',
      '  const problemId = `studio-problem-${id}`;',
      '  const warningId = `studio-warning-${id}`;',
      '  const warned = problem ? \'\' : warning;',
      '  useEffect(() => {',
      '    box.current?.querySelectorAll<HTMLElement>(PROBLEM_CONTROLS).forEach(control => {',
      "      const others = (control.getAttribute('aria-describedby') ?? '').split(/\\s+/).filter(token => token && token !== problemId && token !== warningId);",
      "      if (problem) { control.setAttribute('aria-invalid', 'true'); control.setAttribute('aria-describedby', [...others, problemId].join(' ')); return; }",
      "      control.removeAttribute('aria-invalid');",
      "      if (warned) { control.setAttribute('aria-describedby', [...others, warningId].join(' ')); return; }",
      "      if (others.length) control.setAttribute('aria-describedby', others.join(' ')); else control.removeAttribute('aria-describedby');",
      '    });',
      '  });',
      '  return <div ref={box} className="studio-field">{children}{problem && <p id={problemId} className="studio-problem" data-property={property} role="alert">{problem}</p>}{warned && <p id={warningId} className="studio-warning" role="status"><span aria-hidden="true">⚠ </span>{warned}</p>}</div>;',
      '}',
      "const fieldView = (view: (property: string) => ViewRule, property: string): ViewRule => view(property.replace(/^\\./, ''));",
      '/** Problems of every visible, editable field for these values (what was entered, else the case\'s value):',
      ' *  { property: message }; empty = the screen can be submitted. The app calls it on Submit, before any request. */',
      '/** Fields a condition can hide, with the components whose "shown when" hides them. */',
      `const HIDABLE: { property: string; within: string[] }[] = ${JSON.stringify(hidable.filter(entry => hidable.some(other => other.property === entry.property && other.within.length)))};`,
      '/** Like Pega\'s own fields (probe 8, live 26.1): a field its condition hides goes back to the case\'s value, so a value',
      ' *  typed before it was hidden is dropped and never submitted.',
      ' *  A property another, visible part still shows is kept; dropping one value can hide more fields (a condition on it),',
      ' *  so this repeats until nothing changes. */',
      'export function withoutHidden(values: Values, context: Values = {}): Values {',
      '  let out = values;',
      '  for (let pass = 0; pass < HIDABLE.length + 1; pass += 1) {',
      '    const current = out;',
      '    const get = (property: string) => valueOf(current, context, property);',
      '    const shown = (field: { within: string[] }) => field.within.every(id => ruleState(RULES[id], false, get, whenOf(context)).visible);',
      '    const hidden = [...new Set(HIDABLE.filter(field => field.property in current).map(field => field.property))]',
      '      .filter(property => !HIDABLE.some(field => field.property === property && shown(field)));',
      '    if (!hidden.length) return current;',
      '    out = Object.fromEntries(Object.entries(current).filter(([property]) => !hidden.includes(property)));',
      '  }',
      '  return out;',
      '}',
      'export function problemsOf(values: Values, context: Values = {}, view: (property: string) => ViewRule = () => OPEN): Record<string, string> {',
      '  const get = (property: string) => valueOf(values, context, property);',
      '  // A label with "{.Property}" names the case value in its message, as the field shows it.',
      "  const named = (label: string) => label.replace(/\\{(?:@P\\s+)?\\.([A-Za-z_][\\w.]*)\\}/g, (_found, property: string) => { const value = get(property); return value === undefined || value === null || typeof value === 'object' ? '' : String(value); });",
      '  return formProblems(FORM_FIELDS.filter(field => !fieldView(view, field.property).readOnly).map(field => ({ ...field, label: named(field.label), required: field.required || fieldView(view, field.property).required, rules: RULES[field.id], visible: fieldView(view, field.property).visible && field.within.every(id => ruleState(RULES[id], false, get, whenOf(context)).visible) })), get, whenOf(context));',
      '}',
    ] : [
      '/** No field of this screen is required or has checks: nothing can stop its Submit. */',
      'export function problemsOf(_values: Values, _context: Values = {}, _view?: unknown): Record<string, string> { return {}; }',
    ]),
    '',
    '/** liveCase: the open case or the user\'s work (app on a Pega backend); context: case values for "@P" parameters and rules.',
    ' * onChange gets the values and their problems (submit only when there are none); showProblems: after a refused',
    ' * Submit every checked field shows its problem, also fields nobody touched. */',
    'export default function StudioView({ onChange, liveCase, context, showProblems = false }: { onChange?: (values: Values, problems: Record<string, string>) => void; liveCase?: LiveCase; context?: Values; showProblems?: boolean }) {',
    '  void liveCase; void context; void showProblems;',
    '  // values holds what was changed here (only that is submitted); fields show it, else the case\'s current value.',
    '  const [values, setValues] = useState<Values>({});',
    ...(statefulTabs ? [
      '  // Selected tab of each MUI / Fluent tab list, so the panels beside the list follow the click.',
      '  const [selectedTabs, setSelectedTabs] = useState<Record<string, number>>({});',
    ] : []),
    '  // The latest values, so a change reports to the step outside a state updater (React runs updaters while rendering:',
    '  // calling the step from one updated it during render, seen live 2026-11-29).',
    '  const latest = useRef<Values>(values);',
    '  const read = (property: string): unknown => valueOf(values, context, property);',
    '  void read;',
    '  // "{.Property}" in text a person sees: the value (date-times in the signed-in user\'s Pega time zone on a Pega backend,',
    '  // else the browser\'s), empty when the case has none.',
    "  const fill = (text: string): string => text.replace(/\\{(?:@P\\s+)?\\.([A-Za-z_][\\w.]*)\\}/g, (_found, property: string) => { const value = read(property); return value === undefined || value === null || typeof value === 'object' ? '' : /^\\d{4}-\\d{2}-\\d{2}T/.test(String(value)) ? new Date(String(value)).toLocaleString(undefined, { timeZone: timeZone() }) : String(value); });",
    '  void fill;',
    ...(records.length ? [
      '  // Record layouts: the case\'s values stay readable inside them ("{@P .X}" and "@P" parameters); records load',
      '  // through the app\'s DX caller (an app on a Pega backend), else VITE_PEGA_TOKEN, else the sample record shows.',
      '  const caseRead = read;',
      '  const recordCaller = (liveCase as { call?: RecordCall } | undefined)?.call ?? (token ? dxCall(token) : undefined);',
      '  const recordLoader = recordCaller ? dxRecordLoader(recordCaller) : undefined;',
    ] : []),
    '  // Cases and case actions a click names go to the app (an app on a Pega backend: liveCase.act opens that case, or that',
    '  // case action\'s form, through the DX API); it returns what to tell the person (\'\' when it ran).',
    '  const appAct = (liveCase as { act?: (target: string, label: string) => string } | undefined)?.act;',
    '  void appAct;',
    ...(clicks ? [
      '  // "When clicked" and buttons with a target: an https address opens in a new tab; a case (case:<ID>) or a case action',
      '  // (action:<ID>), {.Property} filled from the case, goes to the app; without one a case opens through liveCase.openCase.',
      '  const [clickNote, setClickNote] = useState(\'\');',
      // What happened is said under the part and, with a toast shown after actions, in that toast.
      `  const tell = (target: string, note: string) => { setClickNote(note);${toastAfter ? ' announce({ ok: !note, label: target, message: note });' : ''} };`,
      '  const clickOn = (target: string) => {',
      '    const filled = fill(target).trim();',
      "    if (/^https:\\/\\/\\S+$/i.test(filled)) { window.open(filled, '_blank', 'noopener,noreferrer'); tell(filled, ''); return; }",
      '    if (appAct) { tell(filled, appAct(filled, \'\')); return; }',
      "    const id = /^case:\\s*(.+)$/i.exec(filled)?.[1]?.trim();",
      '    const openCase = (liveCase as { openCase?: (caseId: string) => void } | undefined)?.openCase;',
      "    if (id && openCase) { openCase(id); tell(filled, ''); } else tell(filled, 'Cases and case actions open in an app on a Pega backend.');",
      '  };',
      ...(holds ? [
        '  // Hold to confirm: the target runs after one second of pressing (pointer, or Enter / Space held); letting go,',
        '  // moving off, leaving the button (Tab), leaving the window or the page closing before then cancels it. One',
        '  // button at a time (by part id). A screen reader, switch or voice control clicks without a press: it is asked.',
        "  const [holding, setHolding] = useState('');",
        '  const holdTimer = useRef<number | undefined>(undefined);',
        '  const holdKey = useRef(false);',
        "  const stopHold = () => { if (holdTimer.current !== undefined) window.clearTimeout(holdTimer.current); holdTimer.current = undefined; setHolding(''); };",
        "  const startHold = (id: string, target: string) => { stopHold(); setHolding(id); holdTimer.current = window.setTimeout(() => { holdTimer.current = undefined; setHolding(''); clickOn(target); }, 1000); };",
        '  useEffect(() => {',
        "    const stop = () => { if (holdTimer.current !== undefined) window.clearTimeout(holdTimer.current); holdTimer.current = undefined; setHolding(''); };",
        "    window.addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);",
        "    return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };",
        '  }, []);',
        '  const holdOn = (id: string, target: string, label: string) => ({',
        '    onPointerDown: (event: { isPrimary: boolean; button: number; pointerId: number; target: EventTarget }) => {',
        '      const on = event.target as Element;',
        "      if (!event.isPrimary || event.button !== 0 || on.closest('.studio-hold-bar, .studio-hold-hint')) return;",
        '      // Touch captures the pointer on the button: released, sliding the finger off ends the hold (pointerleave).',
        '      if (on.hasPointerCapture?.(event.pointerId)) on.releasePointerCapture(event.pointerId);',
        '      startHold(id, target);',
        '    },',
        '    onPointerUp: stopHold, onPointerLeave: stopHold, onPointerCancel: stopHold, onBlur: stopHold,',
        "    onKeyDown: (event: { key: string; repeat: boolean; preventDefault: () => void }) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); holdKey.current = true; if (!event.repeat) startHold(id, target); } },",
        "    onKeyUp: (event: { key: string; preventDefault: () => void }) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); stopHold(); window.setTimeout(() => { holdKey.current = false; }, 0); } },",
        "    onClick: (event: { detail: number }) => { if (event.detail === 0 && !holdKey.current && holdTimer.current === undefined && window.confirm(fill(label) + ': are you sure?')) clickOn(target); },",
        '    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),',
        '  });',
      ] : []),
    ] : []),
    ...(checks ? [
      '  const get = read;',
      '  // Pega\'s own rules on a field\'s property in the step\'s view count as well as the design\'s (shown only when both say so).',
      '  const viewRule = (liveCase as { viewRule?: (property: string) => ViewRule } | undefined)?.viewRule ?? (() => OPEN);',
      '  const fieldOf = (id: string) => FORM_FIELDS.find(field => field.id === id);',
      '  const rule = (id: string, required = false) => { const own = ruleState(RULES[id], required, get, whenOf(context)); const field = fieldOf(id); const view = field ? fieldView(viewRule, field.property) : OPEN; return { visible: own.visible && view.visible, required: own.required || view.required, readOnly: own.readOnly || view.readOnly }; };',
      '  // A field\'s problem shows once it was changed here, or after a refused Submit; a read-only field has none.',
      '  // What Pega refused about a field on the last Submit (an app on a Pega backend), until its value changes.',
      "  const refusedOf = (property: string): string => (liveCase as { refused?: (property: string) => string } | undefined)?.refused?.(property) ?? '';",
      '  const problemOf = (id: string, property: string, label: string, required: boolean) => { const state = rule(id, required); return (showProblems || property in values) && !state.readOnly ? valueProblem(read(property), RULES[id]?.check, state.required, label) || refusedOf(property) : refusedOf(property); };',
      ...(warns ? [
        '  // Warn only: the message while "warn when" holds on a shown, editable field; never one of the problems (Submit goes on).',
        '  const warningOf = (id: string) => { const state = rule(id); return state.visible && !state.readOnly ? fieldWarning(RULES[id], get, whenOf(context)) : \'\'; };',
      ] : []),
      '  void rule; void problemOf;',
    ] : []),
    ...(choiceNodes.length ? [
      '  // Choices from Pega data pages (app on a Pega backend: liveCase.options reads a data page); the fixed choices',
      '  // until then, none (with the reason in the console) when Pega refuses.',
      '  const loadChoices = (liveCase as { options?: (source: ChoiceSource) => Promise<Choice[]> } | undefined)?.options;',
      '  const [loadedChoices, setLoadedChoices] = useState<Record<string, Choice[]>>({});',
      '  useEffect(() => {',
      '    if (!loadChoices) return undefined;',
      '    let active = true;',
      '    for (const [id, source] of Object.entries(CHOICE_SOURCES)) loadChoices(source).then(',
      '      rows => { if (active) setLoadedChoices(current => ({ ...current, [id]: rows.map(row => ({ value: row.value, label: row.label })) })); },',
      '      error => { console.error(`Cannot load choices from ${source.dataPage}:`, error); if (active) setLoadedChoices(current => ({ ...current, [id]: [] })); });',
      '    return () => { active = false; };',
      '  }, [loadChoices]);',
      '  // A dropdown keeps showing the value of the case while its choices load, or when they no longer hold it.',
      '  const CHOICES = (id: string, kept?: unknown): Choice[] => {',
      '    const choices = loadedChoices[id] ?? FIXED_CHOICES[id] ?? [], value = String(kept ?? \'\');',
      '    if (!value || choices.some(choice => choice.value === value)) return choices;',
      '    return [...choices, { value, label: loadedChoices[id] ? `${value} (not available)` : value }];',
      '  };',
    ] : []),
    `  const set = (property: string) => (value: unknown) => { const next = ${checks ? 'withoutHidden({ ...latest.current, [property]: value }, context)' : '{ ...latest.current, [property]: value }'}; latest.current = next; setValues(next); onChange?.(next, problemsOf(next, context${checks ? ', viewRule' : ''})); };`,
    '  void set;',
    '  return (',
    '    <div className="studio-view">',
    ...(live.length ? ['      <style>{STUDIO_DATA_CSS}</style>'] : []),
    ...(records.length ? ['      <style>{STUDIO_RECORD_CSS}</style>'] : []),
    body,
    ...(clicks ? ['      {clickNote && <p className="studio-click-note" role="status">{clickNote}</p>}'] : []),
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
  const radius = design.theme.radius;
  const brand = ramp(colors.primary, 10, 6);
  const fluentRamp = ramp(colors.primary, 16, 7);
  const providers: [string, string, string][] = [];
  const mainImports: string[] = [];
  if (used.includes('mui')) {
    mainImports.push("import { ThemeProvider, createTheme } from '@mui/material/styles';");
    providers.push(['ThemeProvider theme={muiTheme}', 'ThemeProvider', `const muiTheme = createTheme({ palette: { mode: '${dark ? 'dark' : 'light'}', primary: { main: '${colors.primary}' }, error: { main: '${colors.destructive}' }, success: { main: '${colors.success}' }, warning: { main: '${colors.warning}' }, background: { default: '${colors.background}', paper: '${colors.card}' }, text: { primary: '${colors.foreground}', secondary: '${colors['muted-foreground']}' } }, shape: { borderRadius: ${radius} } });`]);
  }
  if (used.includes('antd')) {
    mainImports.push("import { ConfigProvider, theme as antTheme } from 'antd';");
    providers.push(['ConfigProvider theme={antdTheme}', 'ConfigProvider', `const antdTheme = { algorithm: antTheme.${dark ? 'darkAlgorithm' : 'defaultAlgorithm'}, token: { colorPrimary: '${colors.primary}', colorError: '${colors.destructive}', colorSuccess: '${colors.success}', colorWarning: '${colors.warning}', borderRadius: ${radius}, colorBorder: '${colors.border}' } };`]);
  }
  if (used.includes('fluent')) {
    mainImports.push(`import { FluentProvider, ${dark ? 'createDarkTheme' : 'createLightTheme'} } from '@fluentui/react-components';`, "import type { BrandVariants } from '@fluentui/react-components';");
    providers.push(['FluentProvider theme={fluentTheme}', 'FluentProvider', `const brand: BrandVariants = { ${fluentRamp.map((hex, index) => `${(index + 1) * 10}: '${hex}'`).join(', ')} };\nconst fluentTheme = ${dark ? 'createDarkTheme' : 'createLightTheme'}(brand);`]);
  }
  if (used.includes('mantine')) {
    mainImports.push("import '@mantine/core/styles.css';", "import { MantineProvider, createTheme as createMantineTheme } from '@mantine/core';");
    providers.push([`MantineProvider theme={mantineTheme} defaultColorScheme="${dark ? 'dark' : 'light'}"`, 'MantineProvider', `const mantineTheme = createMantineTheme({ primaryColor: 'brand', colors: { brand: ${JSON.stringify(brand)} as [string, string, string, string, string, string, string, string, string, string] }, defaultRadius: ${radius} });`]);
  }
  if (used.includes('carbon')) {
    mainImports.push(...[300, 400, 600].map(weight => `import '@fontsource/ibm-plex-sans/${weight}.css';`), "import '@carbon/styles/css/styles.css';", "import { Theme } from '@carbon/react';");
    providers.push([`Theme theme="${dark ? 'g100' : 'white'}"`, 'Theme', '']);
  }
  if (used.includes('bootstrap')) mainImports.push("import 'bootstrap/dist/css/bootstrap.min.css';");
  const open = providers.map(([tag]) => `<${tag}>`).join('');
  const close = [...providers].reverse().map(([, tag]) => `</${tag}>`).join('');
  const main = [
    "import { StrictMode } from 'react';",
    "import { createRoot } from 'react-dom/client';",
    ...mainImports,
    // Web fonts of the design style, bundled with the app (no request to Google Fonts at run time).
    ...styleWebFonts(normalizeStyle(design.theme.style)).flatMap(id => fontImports(id).map(file => `import '${file}';`)),
    "import './index.css';",
    "import StudioView from './StudioView';",
    '',
    ...providers.map(([, , setup]) => setup).filter(Boolean),
    '',
    ...(dark ? ["document.documentElement.classList.add('dark');", ''] : []),
    "createRoot(document.getElementById('root')!).render(",
    `  <StrictMode>${open}<StudioView />${close}</StrictMode>,`,
    ');',
    '',
  ].join('\n');
  // A standalone app (it talks to Pega only through the DX API), so it uses the latest stable versions
  // (docs/version-policy.md, group 2); components published INTO Pega use Pega's versions instead.
  const dependencies: Record<string, string> = { react: '^19.3.1', 'react-dom': '^19.3.1' };
  for (const library of used) Object.assign(dependencies, libraryInfo[library].packages);
  if (shadcnFiles.length) Object.assign(dependencies, { '@radix-ui/react-slot': '^1.5.0' });
  // Your own components import styled-components (the only package besides React they may use, custom-components.ts
  // "imports" check); the app needs it installed (live 2026-12-20: the damage map's screen went blank, styled-components
  // was found only because the app sat inside this repo, which has it).
  if ([...reactCustoms.values()].some(pkg => /from\s+['"]styled-components['"]/.test(pkg.code ?? ''))) dependencies['styled-components'] = '^6.7.0';
  for (const id of styleWebFonts(normalizeStyle(design.theme.style))) dependencies[fontPackage(id)] = '^5.3.0';
  if (used.includes('carbon')) dependencies['@fontsource/ibm-plex-sans'] = '^5.3.0';
  const pkg = {
    name: (design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio-view').slice(0, 60), private: true, version: '0.1.0', type: 'module',
    scripts: { dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview', ...(shadcnFiles.length ? { 'ui:add': `shadcn add ${shadcnFiles.join(' ')}` } : {}) },
    dependencies: Object.fromEntries(Object.entries(dependencies).sort()),
    devDependencies: { '@types/react': '^19.3.0', '@types/react-dom': '^19.3.0', '@vitejs/plugin-react': '^6.3.0', typescript: '~7.0.2', vite: '^8.3.8', ...(shadcnFiles.length ? { shadcn: '^4.23.0' } : {}) },
  };
  return {
    'package.json': JSON.stringify(pkg, null, 2),
    'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${design.name.replace(/[<>&]/g, '')}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`,
    'vite.config.ts': "import { defineConfig, loadEnv } from 'vite';\nimport react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\nimport path from 'node:path';\n\n" + OWN_FONTS + "export default defineConfig(({ mode }) => {\n  // .env.local is not in process.env inside this file, so load it explicitly.\n  const server = loadEnv(mode, process.cwd(), '').VITE_PEGA_SERVER;\n  return {\n    plugins: [ownFonts, react(), tailwindcss()],\n    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },\n    // Data components call the Pega DX API through this proxy (avoids CORS). Set VITE_PEGA_SERVER in .env.local.\n    server: server ? { proxy: { '/pega-api': { target: server, changeOrigin: true, secure: true, rewrite: (url: string) => url.replace(/^\\/pega-api/, '/api/application/v2') } } } : undefined,\n  };\n});\n",
    'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'ESNext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, skipLibCheck: true, noEmit: true, paths: { '@/*': ['./src/*'] } }, include: ['src'] }, null, 2),
    'components.json': JSON.stringify({ $schema: 'https://ui.shadcn.com/schema.json', style: 'new-york', rsc: false, tsx: true, tailwind: { config: '', css: 'src/index.css', baseColor: 'zinc', cssVariables: true }, aliases: { components: '@/components', utils: '@/lib/utils', ui: '@/components/ui', lib: '@/lib', hooks: '@/hooks' }, iconLibrary: 'lucide' }, null, 2),
    'src/lib/utils.ts': "import { clsx, type ClassValue } from 'clsx';\nimport { twMerge } from 'tailwind-merge';\n\nexport function cn(...inputs: ClassValue[]) {\n  return twMerge(clsx(inputs));\n}\n",
    'src/index.css': [
      '@import "tailwindcss";',
      // shadcn/ui's dark: classes follow the design (a .dark class), not the computer's dark mode: a light design on a Mac
      // in dark mode drew every input grey (dark:bg-input/30; live 2026-12-11, Motor Claims exported app).
      '@custom-variant dark (&:where(.dark, .dark *));',
      '',
      '/* Theme tokens from Formfetti (shadcn/ui variables). */',
      themeCss(design.theme, ':root'),
      '',
      '@theme inline {',
      ...['background', 'foreground', 'card', 'card-foreground', 'popover', 'popover-foreground', 'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground', 'accent', 'accent-foreground', 'destructive', 'border', 'input', 'ring'].map(token => `  --color-${token}: var(--${token});`),
      '  --radius-lg: var(--radius);',
      '  --radius-md: calc(var(--radius) - 2px);',
      '  --radius-sm: calc(var(--radius) - 4px);',
      '  --radius-xl: calc(var(--radius) + 4px);',
      '}',
      '',
      '/* shadcn/ui base: borders and focus rings use the theme (Tailwind 4 otherwise draws borders in the text colour). */',
      '@layer base { *, ::after, ::before, ::backdrop { border-color: var(--border); outline-color: var(--ring); } }',
      `body { margin: 0; min-height: 100vh; background: var(--background); color: var(--foreground); font-family: system-ui, sans-serif; }`,
      '.studio-view { max-width: 1120px; margin: 0 auto; }',
      '.studio-region { border: 1px dashed var(--border); border-radius: var(--radius); padding: 16px; color: var(--muted-foreground); font-size: 14px; }',
      // Your components' links look like links (Tailwind's base takes colour and underline away; WCAG 1.4.1).
      ...(customs.size ? ['.studio-custom a { color: var(--studio-primary, var(--primary)); text-decoration: underline; text-underline-offset: 2px; }'] : []),
      ...(checks ? ['.studio-readonly { border: 0; margin: 0; padding: 0; min-width: 0; }', '.studio-readonly:disabled { opacity: .7; }', '.studio-problem { margin: 4px 0 0; font-size: 13px; color: var(--destructive); }', '.studio-warning { margin: 4px 0 0; font-size: 13px; color: var(--warning); }'] : []),
      '@media (max-width: 640px) { .studio-columns { grid-template-columns: 1fr !important; } }',
      // Number, currency and percentage inputs without the browser's spin buttons, as Pega's own number fields draw them.
      "input[type='number']::-webkit-inner-spin-button, input[type='number']::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; } input[type='number'] { -moz-appearance: textfield; appearance: textfield; }",
      ...fitCss,
      ...(() => { const css = styleCss(design.theme.style, colors, reactHooks); return css ? ['', '/* Design style from Formfetti: motion, surfaces, gradients, density, font. */', css] : []; })(),
      ...(usesInteraction(design.root) ? ['', '/* Per-component hover, entrance, visibility per screen size, sticky. */', INTERACTION_CSS] : []),
      ...(folds.length ? ['', '/* Sections that start closed. */', FOLD_CSS, ...[...new Set(folds.map(item => item.gap))].map(gap => `.fold-${gap} { gap: ${gap}px; }`)] : []),
      ...(flatten(design.root).some(holdsToConfirm) ? ['', '/* Hold to confirm: a bar fills while the button is held. */', HOLD_CSS] : []),
      ...(flatten(design.root).some(hidesTyping) ? ['', '/* Hide what is typed: dots over the value. */', SENSITIVE_CSS] : []),
      ...(used.includes('bootstrap') ? ['', '/* React Bootstrap: use the studio primary colour. */', `.btn-primary { --bs-btn-bg: ${colors.primary}; --bs-btn-border-color: ${colors.primary}; --bs-btn-hover-bg: ${colors.primary}; --bs-btn-hover-border-color: ${colors.primary}; --bs-btn-active-bg: ${colors.primary}; }`, `:root { --bs-primary: ${colors.primary}; --bs-border-radius: ${radius}px; }`] : []),
      '',
    ].join('\n'),
    'src/main.tsx': main,
    'src/StudioView.tsx': view,
    'fields.json': JSON.stringify(fields.map(item => ({ property: `.${propertyName(item)}`, label: item.text, component: item.kind, library: libraryOf(design, item), required: item.required })), null, 2),
    'design.json': JSON.stringify(design, null, 2),
    'src/vite-env.d.ts': '/// <reference types="vite/client" />\n',
    ...(chats.length ? { 'src/StudioChat.tsx': STUDIO_CHAT_TSX } : {}),
    ...(checks ? { 'src/rules.ts': STUDIO_RULES_TS } : {}),
    // Always: "{.Property}" date-times in text use the zone dates.ts holds (the Pega profile's on a Pega backend).
    'src/dates.ts': STUDIO_DATES_TS,
    ...(dynamic.length ? { 'src/StudioWidgets.tsx': STUDIO_WIDGETS_TSX } : {}),
    ...(customs.size ? { 'src/custom-components.ts': CUSTOM_COMPONENTS_TS } : {}),
    ...(reactCustoms.size ? { 'src/custom/studio-component.ts': REACT_CONTRACT, ...Object.fromEntries([...reactCustoms.values()].map(pkg => [`src/custom/${reactName(pkg)}.tsx`, pkg.code ?? ''])) } : {}),
    ...(gauges.length ? { 'src/gauge.ts': GAUGE_TS } : {}),
    ...(caseNodes.length ? { 'src/StudioCase.tsx': STUDIO_CASE_TSX, 'src/rich.ts': RICH_TS, 'src/chart.ts': CHART_TS, 'src/gauge.ts': GAUGE_TS, 'src/edit-widget.ts': STUDIO_EDIT_TS, 'src/studio.ts': STUDIO_NODE_TS } : {}),
    ...(activeNodes.length ? { 'src/StudioActive.tsx': STUDIO_ACTIVE_TSX, 'src/rich.ts': RICH_TS, 'src/chart.ts': CHART_TS, 'src/gauge.ts': GAUGE_TS, 'src/edit-widget.ts': STUDIO_EDIT_TS, 'src/studio.ts': STUDIO_NODE_TS } : {}),
    ...(records.length ? { 'src/StudioRecord.tsx': STUDIO_RECORD_TSX } : {}),
    ...(folds.length ? { 'src/StudioFold.tsx': STUDIO_FOLD_TSX } : {}),
    ...(live.length || records.length ? {
      ...(live.length ? { 'src/StudioData.tsx': STUDIO_DATA_TSX } : {}),
      '.env.example': [
        '# Pega Infinity server including the application path, e.g. https://pega.example.com/prweb/app/myapp',
        'VITE_PEGA_SERVER=',
        '# Development only: an OAuth access token (Connect to Pega in the studio, or your OAuth client). Never commit it.',
        'VITE_PEGA_TOKEN=',
        '',
      ].join('\n'),
    } : {}),
    'README.md': [
      `# ${design.name} — React app (Formfetti export)`,
      '',
      `Libraries: ${used.map(library => `${libraryInfo[library].label} (${libraryInfo[library].docs})`).join(', ')}.`,
      '',
      '```bash',
      'npm install',
      ...(shadcnFiles.length ? ['npm run ui:add   # copies the shadcn/ui components this view uses into src/components/ui'] : []),
      'npm run dev',
      '```',
      '',
      `## ${EXPORT_NOTE.title}`,
      '',
      ...EXPORT_NOTE.lines,
      '',
      '## How it works',
      '',
      '- `src/StudioView.tsx` is the view. Every field stores its value under its Pega property name (see `fields.json`).',
      '- Send the values to Pega with the DX API v2, e.g. `POST /prweb/api/application/v2/cases` with `{ caseTypeID, content: values }`.',
      '- Components set to the Pega library render with Material UI here (the Pega React SDK is Material UI based). Inside Pega, use the studio\'s "Run in Pega" or "Publish to Pega" instead.',
      '- Rich components without an equivalent in a library (charts, kanban, maps…) render as static Tailwind markup.',
      '- Theme: generated from the studio theme for every library used (MUI theme, AntD tokens, Fluent brand ramp, Mantine colours, Carbon theme, Bootstrap variables).',
      ...(live.length ? [
        `- Live data: ${live.map(item => `${item.text || item.name} → \`${item.source!.dataPage}\``).join(', ')}. Copy \`.env.example\` to \`.env.local\`, set \`VITE_PEGA_SERVER\` and \`VITE_PEGA_TOKEN\` (development only), then \`npm run dev\`. Without a token the design sample is shown.`,
        '- In production, replace the token with your OAuth flow (authorization code + PKCE) and keep calling `POST /api/application/v2/data_views/{ID}`.',
      ] : []),
      '',
    ].join('\n'),
  };
}
