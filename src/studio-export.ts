// What the studio generates from a design: blueprints, React SDK code, run payloads and Pega templates.
// Part of studio.ts (which re-exports it); the design model is in studio-model.ts.
import { EXPORT_NOTE } from './export-note.ts';
import { DEFAULT_TEXT, FULL_WIDTH_FIELDS, MIN_COLUMN, columnCap, columnTemplate, droppedLayouts, containers, fieldKinds, flatten, freeHeight, freeIds, freeName, freeStackCss, isContainer, isRich, lines, parseDesign } from './studio-model.ts';
import type { Align, Design, Kind, StudioNode, Tone } from './studio-model.ts';
import { dataSpec, defaultSource, isBindable, sampleRows } from './data-source.ts';
import { REACT_CONTRACT, previewValues, renderCustom, runnerReact, themeStyle, valuesOf } from './custom-components.ts';
import type { RunnerReact } from './custom-components.ts';
import { CUSTOM_COMPONENTS_TS } from './runtime/studio-custom-source.ts';
import type { CustomPackage } from './custom-components.ts';
import type { BindableKind } from './data-source.ts';
import { STUDIO_DATA_TSX } from './runtime/studio-data-source.ts';
import { STUDIO_CHAT_TSX } from './runtime/studio-chat-source.ts';
import { STATIC_RENDER_TSX, staticMarkupFile, staticPart } from './pega-static.ts';
import type { StaticPart } from './pega-static.ts';
import { STUDIO_RULES_TS } from './runtime/studio-rules-source.ts';
import { STUDIO_RULE_DISPLAY_TSX, STUDIO_RULE_FIELD_TSX, STUDIO_RULE_TSX } from './runtime/studio-rule-source.ts';
import { STUDIO_WIDGETS_TSX } from './runtime/studio-widgets-source.ts';
import { STUDIO_CASE_LIVE_TSX } from './runtime/studio-case-live-source.ts';
import { STUDIO_INTERACTIVE_TSX } from './runtime/studio-interactive-source.ts';
import { dynamicKinds, pegaControlKinds, widgetColors, widgetSpec } from './widgets.ts';
import { hidesTyping, htmlInputType, phoneBlur } from './field-types.ts';
import { templateDraws } from './pega-requirements.ts';
import { chatNodes, chatSpec } from './chat.ts';
import { embeddedForms } from './embedded-forms.ts';
import { FOLD_CSS, foldOf } from './closed-sections.ts';
import { STUDIO_FOLD_TSX } from './runtime/studio-fold-source.ts';
import { RECORD_CSS, forbiddenInRecords, isRecordLayout, recordScopes, recordSpecOf } from './record-source.ts';
import { STUDIO_RECORD_TSX } from './runtime/studio-record-source.ts';
import { followAppTheme } from './app-theme.ts';
import { generateReadable, keptColoursOf, readablePlan } from './readable-colours.ts';
import type { ReadablePlan } from './readable-colours.ts';
import { cosmosColors, cosmosTheme, resolveTheme, themeCss } from './themes.ts';
import { fontHref, fontStacks, gradientBox, normalizeStyle, runnerHooks, styleCss, templateHooks } from './style.ts';
import { INTERACTION_CSS, forPega, usesInteraction, withInteraction } from './interaction.ts';
import { pegaRulesOf, whenRuleName } from './rules.ts';
import { choiceParts, pair, richMarkup, withoutLook, scaleOf, withinScale } from './rich.ts';
import { LIVE_CHART_END, LIVE_CHART_START, chart, chartCaseProperties, chartWithCaseValues, onSurface } from './chart.ts';
import { CHART_TS } from './runtime/studio-case-source.ts';
import { BINDING, exportEmbeddedTimelines, nodeHash, property, withShadowStyles } from './pega-components.ts';
import { exportEmbeddedData } from './pega-data.ts';
import { displayAsFieldKinds, exportEmbeddedFields, fieldSettingGroups, flatSettings, pegaFieldKinds } from './pega-fields.ts';
import { exportEmbeddedGauges } from './pega-gauge.ts';
import { hasLevels, headingTag } from './heading-level.ts';
import { exportEmbeddedCosmos } from './pega-cosmos.ts';
import { exportEmbeddedBound, exportListEmpty, isBoundDisplay, isStageProgress, photoPropertyOf } from './pega-bound-display.ts';
import { libraryInfo } from './libraries.ts';
/** Text safe inside a generated // or /* comment: no line breaks (incl. U+2028/2029), comment ends, quotes or template syntax. */
export const commentText = (text: string) => text.replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\*\//g, '* /').replace(/[\\`$*"]/g, '');
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}
const alignSelf: Record<Align, string> = { stretch: '', start: 'flex-start', center: 'center', end: 'flex-end' };
/** Sizing and outer spacing shared by every component in the exported HTML. */
export function boxStyle(item: StudioNode): string {
  return [
    item.width ? `width:${item.width}%;max-width:100%` : '',
    item.height ? `min-height:${item.height / 16}rem` : '',
    item.marginTop ? `margin-top:${item.marginTop / 16}rem` : '',
    item.marginBottom ? `margin-bottom:${item.marginBottom / 16}rem` : '',
    alignSelf[item.align] ? `align-self:${alignSelf[item.align]};justify-self:${item.align}` : '',
    item.color ? `color:${item.color}` : '',
    item.background ? `background:${item.background}` : '',
    ...Object.entries(gradientBox(item, containers)).map(([key, value]) => `${key.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}:${value.replace(/"/g, '&quot;')}`),
    item.borderColor ? `border:1px solid ${item.borderColor}` : '',
  ].filter(Boolean).map(rule => `${rule};`).join('');
}
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
export const tableRows = (detail: string) => lines(detail).map(row => row.split(',').map(cell => cell.trim()));
/** A stable, Pega-style property name for a field, e.g. "Date of birth" becomes "DateOfBirth". */
export const propertyName = (item: StudioNode) => item.property || item.text.replace(/[^a-zA-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6).map(word => word[0].toUpperCase() + word.slice(1)).join('') || 'Field';
// Node IDs come from imported designs: keep only safe characters (they end up in id/for attributes).
const fieldId = (item: StudioNode) => `f-${item.id.slice(0, 8).replace(/[^A-Za-z0-9_-]/g, '_')}`;
function field(item: StudioNode, control: string, attr: string): string {
  return `<div class="studio-stack studio-field"${attr}><label for="${fieldId(item)}">${escapeHtml(item.text)}${item.required ? '<span aria-hidden="true"> *</span>' : ''}</label>${control}${fieldHelpHtml(item)}</div>`;
}
/** A field's helper text and ⓘ more information as static HTML (blueprint, snapshots). */
export function fieldHelpHtml(item: Pick<StudioNode, 'helper' | 'info' | 'text'>): string {
  return `${item.helper ? `<p class="studio-helper">${escapeHtml(item.helper)}</p>` : ''}${item.info ? `<details class="studio-info"><summary aria-label="More information about ${escapeHtml(item.text)}">ⓘ More information</summary><p>${escapeHtml(item.info)}</p></details>` : ''}`;
}
/** The design as Pega gets it: every part in its Classic style (styles show in the studio and the exported app only),
 *  without conditions on the signed-in person (rules.ts pegaRulesOf: the exported app's only). */
export const classicDesign = (design: Design): Design => {
  const classic = (node: StudioNode): StudioNode => { const { rules: _rules, ...rest } = withoutLook(node); const rules = pegaRulesOf(node.rules); return { ...rest, ...(rules ? { rules } : {}), children: node.children.map(classic) } as StudioNode; };
  return { ...design, root: classic(design.root) };
};

export function exportBlueprint(design: Design): Record<string, string> {
  design = classicDesign(design);
  return blueprintFiles(design, true);
}

export function blueprintFiles(design: Design, requireRegion: boolean): Record<string, string> {
  const dropped = droppedLayouts(design.root);
  parseDesign(design);
  const regions = flatten(design.root).filter(item => item.kind === 'region');
  if (requireRegion && regions.length === 0) throw new Error('Add at least one Pega region before exporting a template.');
  const regionKeys = new Map(regions.map((region, index) => [region.id, `Region${index + 1}`]));
  const name = `Studio_Templates_${design.name.replace(/[^a-zA-Z0-9]/g, '') || 'Layout'}`;
  const free = freeIds(design.root);
  const fitCss: string[] = [];
  const render = (item: StudioNode): string => withInteraction(renderPlain(item), forPega(item.interaction), false);
  const renderPlain = (item: StudioNode): string => {
    const pos = free.has(item.id) ? `position:absolute;left:${item.x}px;top:${item.y}px;${item.w ? `width:${item.w}px;` : ''}` : '';
    const style = `padding:${item.padding / 16}rem;gap:${item.gap / 16}rem;${boxStyle(item)}${pos}`;
    const box = boxStyle(item) + pos;
    const attr = box ? ` style="${box}"` : '';
    const content = escapeHtml(item.text);
    switch (item.kind) {
      case 'region': return `<section data-region="${regionKeys.get(item.id)}" aria-label="${escapeHtml(item.name)}"${attr}></section>`;
      case 'spacer': return `<div class="studio-spacer" aria-hidden="true"${attr}></div>`;
      case 'row': if (dropped.has(item.id)) return '';
        return `<div class="studio-row" style="${style}grid-template-columns:${columnTemplate(item.columns, item.gap, 'rem')}">${item.children.map(render).join('\n')}</div>`;
      case 'column': if (dropped.has(item.id)) return '';
        return `<div class="studio-stack" style="${style}">${item.children.map(render).join('\n')}</div>`;
      case 'free': fitCss.push(freeStackCss(item, `.${freeName(item)}`, `.${freeName(item)}>.studio-free`)); return `<div class="${freeName(item)}"${attr}><div class="studio-free" style="padding:${item.padding / 16}rem;min-height:${freeHeight(item)}px">${item.children.map(render).join('\n')}</div></div>`;
      case 'card': return `<section class="studio-card studio-stack" style="${style}">${item.children.map(render).join('\n')}</section>`;
      case 'heading': { const tag = headingTag(item, 'pega'); return `<${tag}${attr}>${content}</${tag}>`; }
      case 'text': return `<p class="tone-${item.tone}"${attr}>${content}</p>`;
      case 'badge': return `<span class="studio-badge tone-${item.tone}"${attr}>${content}</span>`;
      case 'metric': return `<div${attr}><p>${escapeHtml(item.detail)}</p><strong class="studio-metric tone-${item.tone}">${content}</strong></div>`;
      case 'button': return `<button type="button" disabled title="Action binding requires Pega integration"${attr}>${content}</button>`;
      case 'divider': return `<hr${attr} />`;
      case 'input': case 'date': return field(item, `<input id="${fieldId(item)}" type="${htmlInputType(item)}" placeholder="${escapeHtml(item.detail)}"${item.required ? ' required' : ''} />`, attr);
      case 'textarea': return field(item, `<textarea id="${fieldId(item)}" placeholder="${escapeHtml(item.detail)}"${item.required ? ' required' : ''}></textarea>`, attr);
      case 'select': return field(item, `<select id="${fieldId(item)}"${item.required ? ' required' : ''}>${lines(item.detail).map(option => { const { label, value } = choiceParts(option); return `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`; }).join('')}</select>`, attr);
      case 'slider': { const scale = scaleOf(item); return field(item, `<input id="${fieldId(item)}" type="range" min="${scale.min}" max="${scale.max}" step="${scale.step}" value="${withinScale(item.value, scale)}" />`, attr); }
      case 'checkbox': case 'switch': return `<label class="studio-check"${attr}><input type="checkbox"${item.kind === 'switch' ? ' role="switch"' : ''}${item.required ? ' required' : ''} /> ${content}</label>`;
      case 'radio': return `<fieldset class="studio-stack"${attr}><legend>${content}</legend>${lines(item.detail).map(option => { const { label, value } = choiceParts(option); return `<label class="studio-check"><input type="radio" name="${fieldId(item)}" value="${escapeHtml(value)}" /> ${escapeHtml(label)}</label>`; }).join('')}</fieldset>`;
      case 'tabs': { const tabs = lines(item.detail).map(entry => { const [label, body] = pair(entry); return { label, body: body || item.text }; }); return `<div${attr}><div role="tablist">${tabs.map((tab, index) => `<button type="button" role="tab" aria-selected="${index === 0}">${escapeHtml(tab.label)}</button>`).join('')}</div>${tabs.map((tab, index) => `<div role="tabpanel"${index ? ' hidden' : ''}><p>${escapeHtml(tab.body)}</p></div>`).join('')}</div>`; }
      case 'accordion': { const sections = lines(item.detail).map(entry => { const [label, body] = pair(entry); return { label, body: body || item.text }; }); return `<div${attr}>${sections.map((section, index) => `<details${index === 0 ? ' open' : ''}><summary>${escapeHtml(section.label)}</summary><p>${escapeHtml(section.body)}</p></details>`).join('')}</div>`; }
      case 'table': { const [head = [], ...rows] = tableRows(item.detail); return `<table${attr} aria-label="${content}"><thead><tr>${head.map(cell => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${head.map((_, index) => `<td>${escapeHtml(row[index] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`; }
      case 'avatar': return `<div class="studio-check"${attr}><span class="studio-avatar">${escapeHtml(initials(item.text))}</span><span><strong>${content}</strong><br /><small>${escapeHtml(item.detail)}</small></span></div>`;
      case 'timeline': return `<ol class="relative ms-2 border-s ps-5"${attr} aria-label="${content}">${lines(item.detail).map(entry => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return `<li class="relative pb-4 last:pb-0" style="list-style:none"><span class="absolute -start-[1.6rem] top-1 size-2.5 rounded-full border-2 border-background bg-primary"></span><p class="text-sm font-medium">${escapeHtml(title)}</p><p class="text-xs text-muted-foreground">${escapeHtml(time)}</p></li>`; }).join('')}</ol>`;
      case 'alert': return `<div role="alert" class="studio-card tone-${item.tone}" style="padding:1rem;${box}"><strong>${content}</strong><p>${escapeHtml(item.detail)}</p></div>`;
      case 'progress': return `<label class="studio-stack"${attr}>${content}<progress max="100" value="${Math.min(100, Math.max(0, item.value))}"></progress></label>`;
      default: return `<div class="studio-rich"${attr}>${richMarkup(withoutLook(item))}</div>`;
    }
  };
  const body = render(design.root);
  // .sr-only: rich parts (src/rich.ts REQUIRED_MARK, table headers) hide text for screen readers with Tailwind's class;
  // this page has no Tailwind, so the rule (Tailwind 4's own declarations) is here.
  const css = `.studio-layout{font:1rem/1.5 system-ui,sans-serif;color:#202b3d}.studio-layout *{box-sizing:border-box}.studio-stack{display:flex;flex-direction:column}.studio-row{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr))}.studio-free{position:relative}.studio-card{border:1px solid #e4e7ed;border-radius:12px;background:white}.studio-layout h2,.studio-layout p{margin:0}.studio-layout .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border-width:0}.studio-helper{font-size:.75rem;opacity:.75;margin:0}.studio-info{font-size:.75rem;opacity:.85}.studio-info summary{cursor:pointer}.studio-layout h2{font-size:1.2rem}.studio-layout p{color:#667085}.studio-metric{font-size:2rem}.studio-badge{align-self:flex-start;border-radius:20px;padding:4px 10px;background:#eef2f6;font-size:.8rem}.studio-layout .tone-purple{color:#6951c5}.studio-layout .tone-green{color:#17734d}.studio-layout .tone-amber{color:#92610d}.studio-layout hr{border:0;border-top:1px solid #e4e7ed;width:100%}.studio-layout button{align-self:flex-start;padding:10px 16px}.studio-layout [data-region]{min-height:80px}.studio-spacer{min-height:2rem}.studio-field{gap:.4rem}.studio-check{display:flex;align-items:center;gap:.5rem}.studio-layout input,.studio-layout select,.studio-layout textarea{padding:.5rem;border:1px solid #d0d5dd;border-radius:6px}.studio-layout table{border-collapse:collapse;width:100%}.studio-layout th,.studio-layout td{border-bottom:1px solid #e4e7ed;padding:.5rem;text-align:left}.studio-avatar{display:grid;place-items:center;width:2.5rem;height:2.5rem;border-radius:50%;background:#eef2f6}.studio-layout .tone-red{color:#b42318}@media(max-width:640px){.studio-free{display:flex;flex-direction:column;gap:1rem;min-height:0!important}.studio-free>*{position:static!important;width:100%!important}.studio-row{grid-template-columns:1fr}.studio-layout [style*="width:"]{width:100%!important}}`;
  return {
    'design.json': JSON.stringify(design, null, 2),
    'template.html': `<div class="studio-layout">\n${body}\n</div>`.replace(/^/, `<style>\n${css}${fitCss.join('')}${usesInteraction(design.root) ? `\n${INTERACTION_CSS}` : ''}\n</style>\n`),
    'config.draft.json': JSON.stringify({
      name, label: design.name, description: design.description, organization: 'Studio',
      version: '0.1.0', library: 'StudioTemplates', componentKey: name, type: 'Template', subtype: 'DETAILS',
      properties: regions.map(region => ({
        name: regionKeys.get(region.id), label: region.name, format: 'CONTENTPICKER',
        addTypeList: ['Fields', 'Views', 'Widgets', 'Insights'],
      })),
    }, null, 2),
    'INTEGRATION.txt': [
      'FORMFETTI - DESIGN BLUEPRINT (NOT A DEPLOYABLE DX PACKAGE)',
      '',
      'design.json: editable studio design; import it to continue editing.',
      'template.html: structural HTML/CSS with named region slots. This is not a React implementation.',
      'config.draft.json: candidate authoring metadata; validate against your target Pega version.',
      '',
      'Next steps for a Pega engineer:',
      '1. Select the target Pega release and its compatible DX Component Builder.',
      '2. Create a Template component using that builder.',
      '3. Implement region rendering with the supported Pega runtime and validate this draft metadata.',
      '4. Replace generic visual styling with approved theme tokens and presentational components.',
      '5. Bind dynamic content and button actions through supported Pega APIs. Buttons here are disabled placeholders.',
      '6. Test accessibility, responsive layouts, and real data in Pega.',
      '7. Authenticate and publish using the builder to a development environment, then verify in App Studio.',
      '',
      'The studio does not connect to Pega, create rules, or deploy components.',
      'Static headings, metrics, and statuses are illustrative content, not live Pega data.',
      'No platform-version compatibility or accessibility certification is implied.',
      'Reference: https://github.com/pegasystems/constellation-ui-gallery',
    ].join('\n'),
  };
}

const js = (text: string) => JSON.stringify(text);
const variantFor: Record<Tone, string> = { neutral: 'secondary', purple: 'default', green: 'success', amber: 'warning', red: 'destructive' };
const componentName = (design: Design) => (design.name.replace(/[^a-zA-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('') || 'Studio').replace(/^\d/, 'View$&') + 'View';

/**
 * Generates a React SDK override component built from shadcn/ui primitives.
 * Fields read and write case data through PConnect; regions render the view's children.
 */
export function exportReactSdk(design: Design): Record<string, string> {
  const dropped = droppedLayouts(design.root);
  design = classicDesign(design);
  parseDesign(design);
  const name = componentName(design);
  const regions = flatten(design.root).filter(item => item.kind === 'region');
  const used = new Set<string>();
  const live: StudioNode[] = [];
  const free = freeIds(design.root);
  const style = (item: StudioNode, extra: Record<string, string | number> = {}) => {
    const rules: Record<string, string | number> = { ...extra };
    if (free.has(item.id)) Object.assign(rules, { position: 'absolute', left: item.x, top: item.y }, item.w ? { width: item.w } : {});
    if (item.width) rules.width = `${item.width}%`;
    if (item.height) rules.minHeight = `${item.height / 16}rem`;
    if (item.marginTop) rules.marginTop = `${item.marginTop / 16}rem`;
    if (item.marginBottom) rules.marginBottom = `${item.marginBottom / 16}rem`;
    if (item.align !== 'stretch') rules.alignSelf = item.align === 'center' ? 'center' : `flex-${item.align}`;
    if (item.color) rules.color = item.color;
    if (item.background) rules.background = item.background;
    Object.assign(rules, gradientBox(item, containers));
    if (item.borderColor) rules.border = `1px solid ${item.borderColor}`;
    return Object.keys(rules).length ? ` style={${JSON.stringify(rules)}}` : '';
  };
  const label = (item: StudioNode, id: string) => `<Label htmlFor={${js(id)}}>{${js(item.text)}}${item.required ? '<span aria-hidden="true" className="text-destructive"> *</span>' : ''}</Label>`;
  const render = (item: StudioNode, depth: number): string => withInteraction(renderPlain(item, depth), forPega(item.interaction), true);
  const renderPlain = (item: StudioNode, depth: number): string => {
    const pad = '  '.repeat(depth);
    const kids = () => item.children.map(child => render(child, depth + 1)).join('\n');
    const id = `f-${item.id.slice(0, 8)}`;
    const prop = js(`.${propertyName(item)}`);
    const bind = `defaultValue={pConn.getValue(${prop}) ?? ''} onChange={e => update(${prop}, e.target.value)}`;
    const layout = { gap: `${item.gap / 16}rem`, padding: `${item.padding / 16}rem` };
    const use = (...names: string[]) => names.forEach(entry => used.add(entry));
    const wrap = (control: string) => `${pad}<div className="grid gap-2"${style(item)}>\n${pad}  ${label(item, id)}\n${pad}  ${control}\n${pad}</div>`;
    switch (item.kind) {
      case 'free': return `${pad}<div className="relative"${style(item, { ...layout, minHeight: freeHeight(item) })}>\n${kids()}\n${pad}</div>`;
      case 'column': if (dropped.has(item.id)) return '';
        return `${pad}<div className="flex flex-col"${style(item, layout)}>\n${kids()}\n${pad}</div>`;
      case 'row': if (dropped.has(item.id)) return '';
        return `${pad}<div className="grid"${style(item, { ...layout, gridTemplateColumns: columnTemplate(item.columns, item.gap, 'rem') })}>\n${kids()}\n${pad}</div>`;
      case 'card': use('Card'); return `${pad}<Card className="flex flex-col"${style(item, layout)}>\n${kids()}\n${pad}</Card>`;
      case 'region': return `${pad}<section aria-label={${js(item.name)}}${style(item)}>{regions[${regions.indexOf(item)}]}</section>`;
      case 'spacer': return `${pad}<div aria-hidden="true"${style(item, { height: `${(item.height || 32) / 16}rem` })} />`;
      case 'heading': { const tag = headingTag(item, 'pega'); return `${pad}<${tag} className="${item.level === 'subsection' ? 'text-base' : 'text-xl'} font-semibold tracking-tight"${style(item)}>{${js(item.text)}}</${tag}>`; }
      case 'text': return `${pad}<p className="text-sm text-muted-foreground"${style(item)}>{${js(item.text)}}</p>`;
      case 'metric': return `${pad}<div${style(item)}><p className="text-sm text-muted-foreground">{${js(item.detail)}}</p><p className="text-3xl font-bold">{${js(item.text)}}</p></div>`;
      case 'badge': use('Badge'); return `${pad}<Badge variant="${item.variant || variantFor[item.tone]}"${style(item)}>{${js(item.text)}}</Badge>`;
      case 'button': use('Button'); return `${pad}<Button variant="${item.variant || (item.tone === 'neutral' ? 'outline' : item.tone === 'red' ? 'destructive' : 'default')}" className="w-fit"${style(item)}>{${js(item.text)}}</Button>`;
      case 'divider': use('Separator'); return `${pad}<Separator${style(item)} />`;
      case 'input': {
        use('Input', 'Label');
        const hidden = hidesTyping(item), control = `<Input id={${js(id)}} type="${htmlInputType(item)}" placeholder={${js(item.detail)}} required={${item.required}}${hidden ? ' autoComplete="off"' : ''} ${bind}${phoneBlur(item, `((typed: string) => update(${prop}, typed))`)} />`;
        return wrap(hidden ? `<Sensitive label={${js(item.text)}}>${control}</Sensitive>` : control);
      }
      case 'date': use('Input', 'Label'); return wrap(`<Input id={${js(id)}} type="${htmlInputType(item)}" required={${item.required}} ${bind} />`);
      case 'textarea': use('Textarea', 'Label'); return wrap(`<Textarea id={${js(id)}} placeholder={${js(item.detail)}} required={${item.required}} ${bind} />`);
      case 'select': use('Select', 'Label'); return wrap(`<Select defaultValue={pConn.getValue(${prop})} onValueChange={value => update(${prop}, value)}><SelectTrigger id={${js(id)}} className="w-full"><SelectValue placeholder="Select an option" /></SelectTrigger><SelectContent>${lines(item.detail).map(option => { const { label, value } = choiceParts(option); return `<SelectItem value={${js(value)}}>{${js(label)}}</SelectItem>`; }).join('')}</SelectContent></Select>`);
      case 'slider': { use('Slider', 'Label'); const scale = scaleOf(item); return wrap(`<Slider id={${js(id)}} defaultValue={[pConn.getValue(${prop}) ?? ${withinScale(item.value, scale)}]} min={${scale.min}} max={${scale.max}} step={${scale.step}} onValueCommit={([value]) => update(${prop}, value)} />`); }
      case 'checkbox': use('Checkbox', 'Label'); return `${pad}<div className="flex items-center gap-2"${style(item)}><Checkbox id={${js(id)}} defaultChecked={!!pConn.getValue(${prop})} onCheckedChange={value => update(${prop}, value === true)} />${label(item, id)}</div>`;
      case 'switch': use('Switch', 'Label'); return `${pad}<div className="flex items-center gap-2"${style(item)}><Switch id={${js(id)}} defaultChecked={!!pConn.getValue(${prop})} onCheckedChange={value => update(${prop}, value)} />${label(item, id)}</div>`;
      case 'radio': use('RadioGroup', 'Label'); return `${pad}<div className="grid gap-2"${style(item)}><Label>{${js(item.text)}}</Label><RadioGroup defaultValue={pConn.getValue(${prop})} onValueChange={value => update(${prop}, value)}>${lines(item.detail).map((option, index) => { const { label, value } = choiceParts(option); return `<div className="flex items-center gap-2"><RadioGroupItem id={${js(`${id}-${index}`)}} value={${js(value)}} /><Label htmlFor={${js(`${id}-${index}`)}} className="font-normal">{${js(label)}}</Label></div>`; }).join('')}</RadioGroup></div>`;
      case 'tabs': { use('Tabs'); const tabs = lines(item.detail).map(entry => { const [label, body] = pair(entry); return { label, body: body || item.text }; }); return `${pad}<Tabs defaultValue="0"${style(item)}><TabsList className="max-w-full overflow-x-auto">${tabs.map((tab, index) => `<TabsTrigger value="${index}">{${js(tab.label)}}</TabsTrigger>`).join('')}</TabsList>${tabs.map((tab, index) => `<TabsContent value="${index}">{${js(tab.body)}}</TabsContent>`).join('')}</Tabs>`; }
      case 'accordion': use('Accordion'); { const sections = lines(item.detail).map(entry => { const [label, body] = pair(entry); return { label, body: body || item.text }; }); return `${pad}<Accordion type="single" collapsible${style(item)}>${sections.map((section, index) => `<AccordionItem value="${index}"><AccordionTrigger>{${js(section.label)}}</AccordionTrigger><AccordionContent>{${js(section.body)}}</AccordionContent></AccordionItem>`).join('')}</Accordion>`; }
      case 'table': { use('Table'); const [head = [], ...rows] = tableRows(item.detail); return `${pad}<Table aria-label={${js(item.text)}}${style(item)}><TableHeader><TableRow>${head.map(cell => `<TableHead>{${js(cell)}}</TableHead>`).join('')}</TableRow></TableHeader><TableBody>${rows.map(row => `<TableRow>${head.map((_, index) => `<TableCell>{${js(row[index] ?? '')}}</TableCell>`).join('')}</TableRow>`).join('')}</TableBody></Table>`; }
      case 'avatar': use('Avatar'); return `${pad}<div className="flex items-center gap-3"${style(item)}><Avatar><AvatarFallback>{${js(initials(item.text))}}</AvatarFallback></Avatar><div><p className="text-sm font-medium">{${js(item.text)}}</p><p className="text-sm text-muted-foreground">{${js(item.detail)}}</p></div></div>`;
      case 'timeline': return `${pad}<ol className="relative border-s ps-4" aria-label={${js(item.text)}}${style(item)}>${lines(item.detail).map(entry => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return `<li className="mb-4"><p className="text-sm font-medium">{${js(title)}}</p><p className="text-xs text-muted-foreground">{${js(time)}}</p></li>`; }).join('')}</ol>`;
      case 'alert': use('Alert'); return `${pad}<Alert${item.tone === 'red' ? ' variant="destructive"' : ''}${style(item)}><AlertTitle>{${js(item.text)}}</AlertTitle><AlertDescription>{${js(item.detail)}}</AlertDescription></Alert>`;
      case 'progress': { use('Progress', 'Label'); const value = Math.min(100, Math.max(0, item.value)); return `${pad}<div className="grid gap-2"${style(item)}><Label>{${js(item.text)}}</Label><Progress value={${value}} /></div>`; }
      default: if (isBindable(item.kind) && item.source?.dataPage) { live.push(item); return `${pad}<div${style(item)}><BoundData getPConnect={getPConnect} {...BOUND[${JSON.stringify(item.id)}]} /></div>`; }
        return `${pad}<div${style(item)}>${richMarkup(withoutLook(item), true)}</div>`;
    }
  };
  const body = render(design.root, 3);
  const modules: Record<string, [string, string[]]> = {
    Accordion: ['accordion', ['Accordion', 'AccordionItem', 'AccordionTrigger', 'AccordionContent']],
    Alert: ['alert', ['Alert', 'AlertTitle', 'AlertDescription']], Avatar: ['avatar', ['Avatar', 'AvatarFallback']],
    Badge: ['badge', ['Badge']], Button: ['button', ['Button']], Card: ['card', ['Card']], Checkbox: ['checkbox', ['Checkbox']],
    Input: ['input', ['Input']], Label: ['label', ['Label']], Progress: ['progress', ['Progress']],
    RadioGroup: ['radio-group', ['RadioGroup', 'RadioGroupItem']],
    Select: ['select', ['Select', 'SelectContent', 'SelectItem', 'SelectTrigger', 'SelectValue']], Separator: ['separator', ['Separator']],
    Slider: ['slider', ['Slider']], Switch: ['switch', ['Switch']], Table: ['table', ['Table', 'TableBody', 'TableCell', 'TableHead', 'TableHeader', 'TableRow']],
    Tabs: ['tabs', ['Tabs', 'TabsContent', 'TabsList', 'TabsTrigger']], Textarea: ['textarea', ['Textarea']],
  };
  const imports = [...used].sort().map(key => `import { ${modules[key][1].join(', ')} } from '@/components/ui/${modules[key][0]}';`);
  const fields = flatten(design.root).filter(item => fieldKinds.has(item.kind)), hides = fields.some(hidesTyping);
  const boundSource = live.length ? [
    "import { StudioData, STUDIO_DATA_CSS, bulkRun, firstLoad, pegaAct, pegaCall, pegaQuery, querySelect, resolveParameters, useDataRows, useReload, withCaseInfo } from './StudioData';",
    "import type { DataSpec } from './StudioData';",
    '',
    '/** Data components bound to Pega data pages in the studio (spec, data page, parameters, design sample). */',
    `const BOUND: Record<string, { spec: DataSpec; dataPage: string; parameters: string; sample: unknown[] }> = ${JSON.stringify(Object.fromEntries(live.map(item => [item.id, { spec: dataSpec(item), dataPage: item.source!.dataPage, parameters: item.source!.parameters, sample: sampleRows(item.kind as BindableKind, item.source!, item.text, item.detail) }])), null, 2)};`,
    '',
    '/** Loads a list data page through PCore in the current case context; "@P .Property" parameters read the case. */',
    'function BoundData({ getPConnect, spec, dataPage, parameters, sample }: { getPConnect: () => any; spec: DataSpec; dataPage: string; parameters: string; sample: unknown[] }) {',
    '  const context = getPConnect().getContextName();',
    '  const { params, missing } = resolveParameters(parameters, withCaseInfo(path => getPConnect().getValue(`.${path}`), key => getPConnect().getValue(`caseInfo.${key}`)));',
    '  const load = missing.length ? null : async () => {',
    '    const response = await PCore.getDataPageUtils().getDataAsync(dataPage, context, params);',
    "    if (!Array.isArray(response?.data)) throw new Error(`${dataPage} did not return a list.`);",
    '    return response.data as unknown[];',
    '  };',
    "  // Reloads after a bulk action and when Pega's own modals finish (local or bulk action, data object; plan A16).",
    '  // "Reload when the case moves on" (spec.reloadOnCase): also after a step is submitted or a case created on this page.',
    '  const [tick, reload] = useReload(dataPage, params, !!spec.reloadOnCase);',
    '  // Another page, a filter or a search: one page of the data page, filtered by Pega.',
    "  const query = !missing.length && (spec.pageSize || spec.filters?.length || spec.kind === 'search') ? pegaQuery(dataPage, context, params, querySelect(spec)) : undefined;",
    '  // "Rows only after a filter is filled": nothing is read until a filter box has a value (firstLoad).',
    '  const state = useDataRows(firstLoad(spec, load, query), JSON.stringify([context, dataPage, params, tick]), sample);',
    "  return <StudioData spec={spec} state={missing.length ? { status: 'loading', rows: [], live: true, message: `Waiting for ${missing.map(path => '.' + path).join(', ')} on the case.` } : state} source={dataPage} act={pegaAct(getPConnect)} run={spec.bulk ? bulkRun(pegaCall()) : undefined} reload={reload} query={query} />;",
    '}',
    '',
  ] : [];
  const tsx = [
    '// Generated by Formfetti. React SDK override component built with shadcn/ui.',
    ...(hides ? ["import { useState } from 'react';"] : []),
    "import type { ReactNode } from 'react';",
    ...imports,
    ...boundSource,
    ...(hides ? [
      '',
      '/** Dots over what is typed until Show is pressed. The screen only: the value is saved and sent as typed. */',
      'function Sensitive({ label, children }: { label: string; children: ReactNode }) {',
      '  const [shown, setShown] = useState(false);',
      '  return (',
      "    <div className={`grid gap-1 ${shown ? '' : '[&_input:not(:placeholder-shown)]:[-webkit-text-security:disc]'}`} spellCheck={false}>",
      '      {children}',
      "      <button type=\"button\" className=\"min-h-6 justify-self-start px-0.5 text-xs underline\" aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>",
      '    </div>',
      '  );',
      '}',
    ] : []),
    '',
    'interface Props {',
    '  getPConnect: () => any;',
    '  children?: ReactNode[];',
    '}',
    '',
    `export default function ${name}({ getPConnect, children = [] }: Props) {`,
    '  const pConn = getPConnect();',
    '  // Region content (fields, views, widgets) configured in App Studio, in order.',
    '  const regions = children;',
    '  const update = (property: string, value: unknown) => pConn.getActionsApi().updateFieldValue(property, value);',
    '  void regions; void update;',
    '  return (',
    `    <div className="studio-view bg-background text-foreground">`,
    ...(live.length ? ['      <style>{STUDIO_DATA_CSS}</style>'] : []),
    body,
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
  const settings = design.theme;
  return {
    [`${name}.tsx`]: tsx,
    ...(live.length ? { 'StudioData.tsx': STUDIO_DATA_TSX } : {}),
    'theme.css': [
      '/* shadcn/ui theme tokens generated by Formfetti. Add to your Tailwind v4 entry CSS. */',
      themeCss(settings, '.studio-view'),
      '',
      '@theme inline {',
      ...['background', 'foreground', 'card', 'card-foreground', 'popover', 'popover-foreground', 'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground', 'accent', 'accent-foreground', 'destructive', 'border', 'input', 'ring'].map(token => `  --color-${token}: var(--${token});`),
      '  --radius-lg: var(--radius);',
      '  --radius-md: calc(var(--radius) - 2px);',
      '  --radius-sm: calc(var(--radius) - 4px);',
      '}',
    ].join('\n'),
    'fields.json': JSON.stringify(fields.map(item => ({ property: `.${propertyName(item)}`, label: item.text, component: item.kind, required: item.required })), null, 2),
    'design.json': JSON.stringify(design, null, 2),
    'README.txt': [
      `FORMFETTI - REACT SDK EXPORT (${name})`,
      '',
      'A proof-of-concept React SDK override built with shadcn/ui and Tailwind v4.',
      '',
      '1. In your React SDK project (e.g. a clone of pegasystems/react-sdk), set up Tailwind v4 and shadcn:',
      '   npx shadcn@latest init',
      `   npx shadcn@latest add ${[...used].sort().map(key => modules[key][0]).join(' ')}`,
      `2. Copy ${name}.tsx into src/components/override-sdk/ (or a custom-sdk folder) and theme.css into your CSS entry.`,
      '3. Register the component in sdk-local-component-map.js against the view or template it replaces.',
      '4. Create the properties listed in fields.json on your case type (or rename them in the .tsx).',
      `5. Regions render children[0..${Math.max(0, regions.length - 1)}] in order; configure them in App Studio.`,
      '6. Run the app against your Pega Infinity server with OAuth configured and test with real case data.',
      '',
      `${EXPORT_NOTE.title.toUpperCase()}:`,
      ...EXPORT_NOTE.lines,
      '',
      'Field binding uses PConnect getValue/getActionsApi().updateFieldValue. Validate against your SDK version.',
      ...(live.length ? [`Data components (${live.map(item => `${item.text || item.name} -> ${item.source!.dataPage}`).join(', ')}) load their list data page with PCore.getDataPageUtils().getDataAsync; copy StudioData.tsx next to the component.`] : []),
      // B5: Pega's documented assignment actions (catalog pconnect-actions-api.md:94,186,240,312; cookbook multi-step-wizard.md).
      'Buttons: keep Pega\'s own assignment buttons (Submit, Next, Previous, Cancel); the designed buttons only draw. If a designed button must act, call Pega\'s actions on the view\'s PConnect: getActionsApi().finishAssignment(containerItemID) to submit, saveAssignment(containerItemID) to save, cancelAssignment(containerItemID, false) to cancel, and saveAssignment before navigateToStep(stepID, containerItemID) to move between steps.',
      'Reference: https://github.com/pegasystems/react-sdk',
    ].join('\n'),
  };
}

/** Data sent to the React SDK runner (pega-runner) so it renders each Pega field with the chosen library. */
/** A non-field component shown next to the live case in the runner: live/sample data, or a static snapshot. */
export interface RunComponent {
  id: string; kind: Kind; title: string;
  data?: { spec: ReturnType<typeof dataSpec>; dataPage: string; parameters: string; sample: unknown[] };
  html?: string;
  /** Your React component: drawn by the runner in the studio's sandbox frame. */
  react?: RunnerReact;
}
/** Kinds the runner shows beside the case (fields come from the Pega view itself; layout and plain text are skipped). */
export function runComponents(design: Design, withHtml: boolean): RunComponent[] {
  design = classicDesign(design);
  return flatten(design.root).filter(item => isBindable(item.kind) || isRich(item.kind)).flatMap((item): RunComponent[] => {
    const title = item.text || item.detail || item.name;
    if (isBindable(item.kind)) {
      const kind = item.kind as BindableKind;
      const source = item.source ?? { ...defaultSource(kind), dataPage: '', fields: defaultSource(kind).fields.map((_, index) => `col${index}`) };
      const fields = item.source ? source.fields : (kind === 'datatable' ? (item.detail.split('\n')[0] ?? '').split(',').map((_, index) => `col${index}`) : source.fields);
      const bound = { ...source, fields, labels: kind === 'datatable' && !item.source ? (item.detail.split('\n')[0] ?? '').split(',').map(cell => cell.trim()) : source.labels };
      return [{ id: item.id, kind: item.kind, title, data: { spec: dataSpec({ ...item, source: bound }), dataPage: item.source?.dataPage ?? '', parameters: source.parameters, sample: sampleRows(kind, bound, item.text, item.detail) } }];
    }
    // Your own template components draw with the safe renderer (sample values for property settings, theme colours);
    // React components run in the studio's sandbox frame inside the runner (never in the runner's page); the html stays
    // as the fallback for older runners.
    const pkg = item.kind === 'custom' && item.custom ? design.custom?.[item.custom.id] : undefined;
    if (withHtml && pkg?.kind === 'react') return [{ id: item.id, kind: item.kind, title: pkg.name, html: richMarkup(withoutLook(item)), react: runnerReact(pkg, item.custom?.values, resolveTheme(design.theme)) }];
    if (withHtml && pkg && pkg.kind !== 'react') {
      const values = previewValues(pkg, item.custom?.values);
      const vars = Object.entries(themeStyle(resolveTheme(design.theme))).map(([name, value]) => `${name}: ${value}`).join('; ');
      return [{ id: item.id, kind: item.kind, title: pkg.name, html: `<div style="${vars.replace(/"/g, '&quot;')}">${renderCustom(pkg, values)}</div>` }];
    }
    return withHtml ? [{ id: item.id, kind: item.kind, title, html: richMarkup(withoutLook(item)) }] : [];
  });
}

export function runPayload(design: Design, colors: Record<string, string>, dark: boolean, caseType = '', css = '') {
  design = classicDesign(design);
  const forbidden = forbiddenInRecords(design.root);
  return {
    type: 'studio-design' as const, name: design.name, library: design.library, caseType, colors, radius: design.theme.radius, dark,
    /** Studio CSS (Tailwind utilities + theme) for static snapshots; '' when not rendered from the studio page. */
    css, theme: css ? themeCss(design.theme, ':root', '--sc-') : '',
    components: runComponents(design, !!css),
    /** Design style for the runner page around Pega's views (backdrop, surfaces, buttons, screen transitions). */
    styleCss: styleCss(design.theme.style, colors, runnerHooks),
    // Web fonts of the design style (Google Fonts stylesheet; the runner loads only this address pattern).
    fontHref: fontHref(normalizeStyle(design.theme.style)),
    // The design's body font for the runner's library fields (they drew the system font while the kit said Inter).
    fontFamily: fontStacks[normalizeStyle(design.theme.style).font],
    // Several-choice fields are Pega's own list Data Reference control in a running case: not a studio field there.
    // Fields a record layout holds are drawn nowhere (forbiddenInRecords).
    fields: flatten(design.root).filter(item => fieldKinds.has(item.kind) && !pegaControlKinds.has(item.kind) && !forbidden.has(item.id)).map(item => ({
      property: propertyName(item), library: item.library, variant: item.variant,
      color: item.color, background: item.background, borderColor: item.borderColor, detail: item.detail,
    })),
  };
}

/**
 * A ready-to-run starter on the official Pega React SDK (25.1.x) where each field type renders
 * with Pega's own component or a shadcn-styled control, per the studio design.
 */
export function exportSdkStarter(design: Design, colors: Record<string, string>, dark: boolean): Record<string, string> {
  parseDesign(design);
  const payload = runPayload(design, colors, dark);
  return {
    'studio-design.json': JSON.stringify(payload, null, 2),
    'sdk-config.patch.json': JSON.stringify({
      authConfig: { authService: 'pega', mashupClientId: '<OAuth client ID (public, auth code + PKCE)>', mashupGrantType: 'authCode' },
      serverConfig: { infinityRestServerUrl: 'https://<your-pega-host>/prweb', appAlias: '<your app alias>', appMashupCaseType: '<ORG-App-Work-CaseType>' },
    }, null, 2),
    'README.txt': [
      `FORMFETTI - REACT SDK STARTER (${design.name})`,
      '',
      `Default library: ${libraryInfo[design.library].label}${libraryInfo[design.library].runner === 'pega' && design.library !== 'pega' ? " (rendered with Pega's Material UI based SDK components)" : ''}`,
      `Fields: ${payload.fields.map(field => `.${field.property}=${field.library || design.library}`).join(', ') || 'none'}`,
      '',
      `${EXPORT_NOTE.title.toUpperCase()}:`,
      ...EXPORT_NOTE.lines,
      '',
      'This project uses the official @pega/react-sdk-components 25.1.x (Pega Infinity 24.2+ / 25).',
      'The pega-runner folder next to the studio is a complete, preconfigured copy of pegasystems/react-sdk.',
      '',
      '1. cd pega-runner && npm install',
      '2. Merge sdk-config.patch.json into pega-runner/sdk-config.json (server URL, app alias, OAuth client ID).',
      '   In Pega: create an OAuth 2.0 client registration (public, authorization code + PKCE) with',
      '   redirect URI http://localhost:3502/studio, and add http://localhost:3502 to the CORS allow-list.',
      '3. npm run start-dev, then open http://localhost:3502/studio',
      '4. In the studio, click "Run in Pega" to send this design live; or copy studio-design.json',
      '   into sessionStorage key "constellation-studio.run" for standalone use.',
      '',
      'How it works: sdk-local-component-map.js registers hybrid TextInput, TextArea, Dropdown, Checkbox,',
      'Date and RadioButtons. Each one renders the Pega SDK component or a shadcn-styled control based on',
      'the library chosen for that property. All other components are Pega\'s own.',
    ].join('\n'),
  };
}

/** details: a Read-only display (view Template subtype DETAILS) from the same generator: fields read-only with the label
 * beside the value (Pega's details look), nothing written, no submit checks, one region A for Pega's own content. */
/** editWidget: the layout of an Editable widget (pega-edit-widget.ts) drawn inside a widget, not a view: no region hints
 * (nothing can be put in them) and nothing added to Pega's form (no context-tree validators, no message manager). */
/** mode: 'pega' = fields Pega has its own control for live in the template's regions and are configured with Pega's
 * gear in App Studio (label, required, visibility, Display as), like Pega's own templates; 'editable' = the template
 * draws them itself with template settings (the older default, kept for templates already published that way);
 * 'snapshot' = a display-only picture. */
export interface TemplateOptions { organization: string; library: string; name: string; label: string; columns: number; mode?: 'pega' | 'editable' | 'snapshot'; details?: true; editWidget?: true;
  /** 'theme': colours, radius and font follow the Pega application's theme (src/app-theme.ts); missing = the design's own look. */
  look?: 'theme' | 'design' }
/** studio-frames.tsx: the roots of conversations and dynamic widgets in a published template (styled-components). */
function studioFrames(frames: string[]): string {
  const chat = frames.includes('StudioChatFrame'), widget = frames.includes('StudioWidgetFrame');
  return `import styled from 'styled-components';
import type { ReactNode } from 'react';
${chat ? "import { STUDIO_CHAT_CSS } from './StudioChat';\n" : ''}${widget ? "import { STUDIO_WIDGETS_CSS } from './StudioWidgets';\n" : ''}
// The roots of the studio's conversations and dynamic widgets inside Pega: their CSS variables and rules through
// styled-components (Pega's nonce), never as inline styles or <style> elements (Pega's strict content security policy).
const declarations = (vars: Record<string, string>): string => Object.entries(vars).map(([name, value]) => \`\${name}: \${value};\`).join(' ');
${chat ? `
const ChatScope = styled.div<{ $vars: Record<string, string> }>\`
  \${({ $vars }) => declarations($vars)}
  \${STUDIO_CHAT_CSS}
\`;

export function StudioChatFrame({ className, vars, children }: { className: string; vars: Record<string, string>; children: ReactNode }) {
  return <ChatScope $vars={vars}><div className={className}>{children}</div></ChatScope>;
}
` : ''}${widget ? `
const WidgetScope = styled.div<{ $vars: Record<string, string> }>\`
  \${({ $vars }) => declarations($vars)}
  \${STUDIO_WIDGETS_CSS}
\`;

export function StudioWidgetFrame({ vars, children }: { vars: Record<string, string>; children: ReactNode }) {
  return <WidgetScope $vars={vars}>{children}</WidgetScope>;
}
` : ''}`;
}
// Inline layout → classes for published templates (see `box` in the editable template).
const UNITLESS = new Set(['flex', 'flexGrow', 'flexShrink', 'order', 'zIndex', 'opacity', 'fontWeight', 'lineHeight']);
/** A React style object as CSS declarations: kebab-case names, px for plain numbers (as React does). */
export function boxCss(style: Record<string, string | number | undefined>): string {
  return Object.entries(style).filter(([, value]) => value !== undefined && value !== '').map(([name, value]) => {
    const property = name.startsWith('--') ? name : name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
    return `${property}: ${typeof value === 'number' && !UNITLESS.has(name) && !name.startsWith('--') ? `${value}px` : value};`;
  }).join(' ');
}
/** A short stable name for a set of declarations (FNV-1a). */
export function boxHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(36);
}
/** The box classes as rules inside the template's styled-components template literal (escaped for it). */
function boxRules(boxes: Map<string, string>): string {
  return [...boxes].map(([name, css]) => `  .${name} { ${css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')} }\n`).join('');
}
const pascal = (value: string, fallback: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || fallback;
export const templateDefaults = (design: Design): TemplateOptions => ({ organization: 'Studio', library: 'Forms', name: pascal(design.name, 'Form'), label: design.name.trim() || 'Studio form', columns: 2 });
export const templateKey = (options: TemplateOptions) => `${pascal(options.organization, 'Studio')}_${pascal(options.library, 'Forms')}_${pascal(options.name, 'Form')}`;
const FORM_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 12h10M7 16h6"/></svg>';

/** The event the template's own upload, signature and conversation upload publish (PubSubUtils publish) after Pega
 *  linked their files, so its attachments widgets read the case again: the same name as runtime/StudioCaseLive.tsx
 *  ATTACHMENTS_CHANGED (QA matrix finding 4b). */
export const ATTACHMENTS_CHANGED = 'StudioAttachmentsChanged';
/** Pega widgets drawn live on the open case inside Pega (runtime/StudioCaseLive.tsx CASE_LIVE_KINDS). */
export const caseLiveKinds: ReadonlySet<Kind> = new Set(['casesummary', 'details', 'stages', 'todo', 'pulse', 'attachments', 'relatedcases', 'stakeholders', 'casehierarchy']);
/** Interactive parts drawn as real controls inside Pega (runtime/StudioInteractive.tsx INTERACTIVE_KINDS). */
export const interactiveKinds: ReadonlySet<Kind> = new Set(['tabs', 'accordion', 'carousel', 'tree', 'popover', 'dialog', 'toast', 'lightbox', 'menubutton', 'button', 'link', 'quicklinks', 'video', 'search']);
/** Breadcrumb and stepper drawn live (runtime/StudioInteractive.tsx liveNavigation, the same rule): a breadcrumb of the
 *  case hierarchy or with targets on its lines, a stepper of the case's stages or with its position in a property. */
export function liveNavigationOf(item: Pick<StudioNode, 'kind' | 'detail' | 'options'>): boolean {
  const from = String(item.options?.from ?? 'fixed');
  if (item.kind === 'breadcrumb') return from === 'hierarchy' || item.detail.split('\n').some(line => /\|\s*(https:\/\/\S+|(action|case):\s*\S+)\s*$/i.test(line));
  if (item.kind === 'stepper') return from === 'stages' || (from === 'property' && /^[A-Za-z_][\w.]{0,120}$/.test(String(item.options?.positionProperty ?? '').trim().replace(/^\./, '')));
  return false;
}
/** Parts whose whole surface can run a target (Behaviour → When clicked): a metric, a card, a hero banner, an avatar. */
export const clickKinds: ReadonlySet<Kind> = new Set(['metric', 'card', 'hero', 'avatar']);
/** What clicking the part does ('' = nothing). A card holding fields or controls cannot be one control itself. */
export function clickTargetOf(item: StudioNode): string {
  const target = typeof item.options?.target === 'string' ? item.options.target.trim() : '';
  if (!target || !clickKinds.has(item.kind)) return '';
  if (item.kind === 'card' && flatten(item).some(child => child !== item && (fieldKinds.has(child.kind) || interactiveKinds.has(child.kind) || isBindable(child.kind) || dynamicKinds.has(child.kind) || child.kind === 'conversation' || (clickKinds.has(child.kind) && !!String(child.options?.target ?? '').trim()) || !!liveNavigationOf(child)))) return '';
  return target;
}
/** Words a clickable part is announced with. */
/** The accessible name of a part with a "When clicked" target. A metric, badge or avatar bound to a property shows the
 *  case's value in place of its designed text, so its name says "{.Property}" (filled from the case at run time by the
 *  template's fillCase and the exported app's fill); never the design's sample (live RC-15002: "Servings: QA metric"). */
export const clickLabelOf = (item: StudioNode): string => {
  // A layout (a card) shows its parts, never its own text: its name comes from what it holds ('' = no aria-label).
  if (containers.has(item.kind)) return '';
  const shown = item.property && (item.kind === 'metric' || item.kind === 'badge' || item.kind === 'avatar') ? `{.${item.property}}` : item.text;
  return item.kind === 'metric' ? [item.detail, shown].filter(Boolean).join(': ') || item.name : shown || item.name;
};
/** Display and action kinds: drawn as designed in a published template; their region is an optional override. */
export const dataSlotKinds: ReadonlySet<Kind> = new Set([
  'table', 'datatable', 'chart', 'stat', 'list', 'kanban', 'calendar', 'metric', 'progress',
  'button', 'tabs', 'accordion', 'carousel', 'breadcrumb', 'pagination', 'stepper', 'search',
]);
/** A field group list bound to a page list property: Pega's own field group goes in its region (App Studio: the page
 *  list shown as a field group); the design is drawn there until it is placed. */
export const isPegaFieldGroup = (item: Pick<StudioNode, 'kind' | 'property'>) => item.kind === 'fieldgroups' && !!item.property;
/** A table bound to a page list property of the case (not a data page): Pega's own editable table goes in its region
 *  (App Studio: the page list shown as a table, editable); the design is drawn there until it is placed. */
/** A map bound to a property (a Pega Location field): Pega's own Location field, read-only with its map, goes in its
 *  region; the design is drawn there until it is placed. */
export const isPegaMap = (item: Pick<StudioNode, 'kind' | 'property'>) => item.kind === 'map' && !!item.property;
export const isPegaEditableTable = (item: Pick<StudioNode, 'kind' | 'property' | 'source'>) => item.kind === 'datatable' && !!item.property && !item.source?.dataPage;
/** A case preview bound to a case property holding a case ID: shows that case live (runtime/StudioCaseLive.tsx). */
export const isLivePreview = (item: Pick<StudioNode, 'kind' | 'property'>) => item.kind === 'casepreview' && !!item.property;
export interface TemplateRegion { name: string; label: string; nodeId: string; kind: Kind; property: string }
/** The property whose Pega field a region shows: its own, or for a Pega region recorded from a list (Record from Pega
 *  names it "<Label> (.Property)" and gives it no property, since a list is never submitted; src/flow.ts) the one in
 *  its name. '' when none. */
export function regionProperty(region: TemplateRegion, node?: StudioNode): string {
  if (region.property) return region.property.replace(/^\./, '');
  if (region.kind !== 'region' || !node) return '';
  return /\(\.([A-Za-z_][\w.]*)\)$/.exec(node.name.trim())?.[1] ?? '';
}
/** The regions of a section that holds nothing but fields of embedded pages (and words): [region, property], else []. */
function pageRegionsOnly(section: StudioNode, regionOf: (item: StudioNode) => TemplateRegion | undefined): [string, string][] {
  const found: [string, string][] = [];
  for (const item of flatten(section).slice(1)) {
    if (['card', 'row', 'column', 'heading', 'text', 'divider', 'spacer'].includes(item.kind) && !regionOf(item)) continue;
    const region = regionOf(item), property = region ? regionProperty(region, item) : '';
    if (!region || !property.includes('.')) return [];
    found.push([region.name.toLowerCase(), property]);
  }
  return found;
}
/** A template region's name for a design node (Slot + its id, characters Pega does not allow spelled as _hex_). */
export const slotNameOf = (id: string) => `Slot${id.replace(/[^A-Za-z0-9]/g, char => `_${char.charCodeAt(0).toString(16)}_`)}`;
/** Layouts that can become Pega's own Group (Data → In Pega → "Make it a Pega group", off by default). */
export const PEGA_GROUP_KINDS: ReadonlySet<string> = new Set(['card', 'column', 'row']);
/** A Pega group's heading: the layout's name, or a card's own title when one was set (not the unused default text a new
 *  card carries, T0-11: a container's name is its heading, as record layouts are named by their name). */
export const pegaGroupHeading = (node: Pick<StudioNode, 'kind' | 'text' | 'name'>) => {
  const text = node.kind === 'card' ? node.text?.trim() : '';
  return text && text !== DEFAULT_TEXT ? text : node.name;
};
export const pegaGroupLabel = (node: Pick<StudioNode, 'kind' | 'text' | 'name'>) => `${pegaGroupHeading(node)} (Pega group)`;
/**
 * Layouts published as one Pega Group ("Pega fields" mode): a card, stack or columns with the option on whose every part
 * is one of Pega's own fields (isPegaField decides, so publish and Set up agree). The template leaves one region for the
 * layout; Set up fills it with Pega's Group (heading, collapsible, its "shown when" as Pega's own visibility) holding the
 * fields with their own conditions. The outermost such layout wins; one with other parts stays drawn by the template.
 */
export function pegaGroupsOf(design: Design, isPegaField: (node: StudioNode) => boolean): { node: StudioNode; members: StudioNode[] }[] {
  const out: { node: StudioNode; members: StudioNode[] }[] = [];
  const walk = (node: StudioNode) => {
    // A record layout is never a Pega group (the two cannot be combined; Checks say so).
    if (isRecordLayout(node)) return;
    if (node.id !== design.root.id && PEGA_GROUP_KINDS.has(node.kind) && node.options?.pegaGroup === true) {
      const parts = flatten(node).filter(child => child.id !== node.id && !isContainer(child));
      if (parts.length && parts.every(isPegaField)) { out.push({ node, members: parts }); return; }
    }
    node.children.forEach(walk);
  };
  walk(design.root);
  return out;
}
export function templateRegions(design: Design): TemplateRegion[] {
  // Parts inside a record layout show the record, drawn by the template (a region there would repeat Pega's content).
  const scoped = recordScopes(design.root);
  return flatten(design.root).filter(item => !scoped.has(item.id) && !(item.source?.dataPage && isBindable(item.kind)) &&(item.kind === 'region' || fieldKinds.has(item.kind) || dataSlotKinds.has(item.kind) || isPegaFieldGroup(item) || isPegaMap(item))).map(item => ({
    name: slotNameOf(item.id),
    label: `${item.kind === 'region' ? item.name : item.kind === 'metric' ? item.detail || item.name : item.text || item.name}${item.property ? ` (.${item.property})` : ''}`,
    nodeId: item.id, kind: item.kind, property: item.property,
  }));
}

function editableFormFiles(design: Design, options: TemplateOptions, files: Record<string, string>, theme: object, palette: { border: string; card: string; cardFg: string }, colors: Record<string, string>): Record<string, string> {
  const dropped = droppedLayouts(design.root);
  const key = templateKey(options);
  // Read-only display (DETAILS): no per-node regions; Pega's own content goes in region A.
  const details = options.details === true;
  // Pega's Default form caps a field column at 80 / 60 / 40 characters for one / two / three columns; text areas,
  // radio buttons, checkboxes, checkbox groups and attachments keep the full form width (docs.pega.com, Templates for
  // views; Pega's form layout blog lists checkboxes and tables too — tables are not capped fields here).
  const fieldCap = new Map<string, number>();
  for (const parent of flatten(design.root)) for (const child of parent.children ?? []) {
    if (fieldKinds.has(child.kind) && !FULL_WIDTH_FIELDS.has(child.kind) && parent.kind !== 'free') fieldCap.set(child.id, columnCap(parent.kind === 'row' ? parent.columns : 1));
  }
  const editWidget = options.editWidget === true;
  const regions = details ? [] : templateRegions(design);
  const regionName = details ? 'A' : 'Fields';
  let regionPlaced = false;
  const byId = new Map(regions.map(region => [region.nodeId, region]));
  // Parts a record layout cannot hold (fields, regions, case widgets…): drawn nothing and given no settings, whatever the
  // Checks say (a field there would write the case from inside a repeated record).
  const forbidden = forbiddenInRecords(design.root);
  const timelines = exportEmbeddedTimelines(design, colors, options).filter(timeline => !forbidden.has(timeline.nodeId));
  const timelineById = new Map(timelines.map(timeline => [timeline.nodeId, timeline]));
  // Pega fields mode: fields Pega has its own control for are Pega's fields in their region (no template settings);
  // questions of a conversation stay studio-drawn (the chat writes their settings), and so do fields using a Cosmos
  // control Pega's own field does not draw (scan, voice input: src/pega-requirements.ts).
  const inConversation = new Set(flatten(design.root).filter(item => item.kind === 'conversation').flatMap(item => flatten(item).map(child => child.id)));
  const pegaNodes = new Set(options.mode === 'pega' && !details && !editWidget
    ? flatten(design.root).filter(item => ((pegaFieldKinds.has(item.kind) && !templateDraws(item)) || (displayAsFieldKinds.has(item.kind) && !!item.property)) && !inConversation.has(item.id) && byId.has(item.id)).map(item => item.id) : []);
  const fields = exportEmbeddedFields(design, colors, options).filter(field => !pegaNodes.has(field.nodeId) && !forbidden.has(field.nodeId));
  const fieldById = new Map(fields.map(field => [field.nodeId, field]));
  // Layouts published as one Pega group: one region in the layout's place instead of a region per field.
  const groups = pegaNodes.size ? pegaGroupsOf(design, node => pegaNodes.has(node.id)) : [];
  const groupById = new Map(groups.map(group => [group.node.id, group]));
  const groupOf = new Map(groups.flatMap(group => group.members.map(member => [member.id, group.node.id] as const)));
  for (const group of groups) byId.set(group.node.id, { name: slotNameOf(group.node.id), label: pegaGroupLabel(group.node), nodeId: group.node.id, kind: group.node.kind, property: '' });
  // The template's regions in design order, each group once (where its first field was).
  const configRegions = regions.flatMap(region => { const owner = groupOf.get(region.nodeId); if (!owner) return [region]; return groups.find(group => group.node.id === owner)!.members[0].id === region.nodeId ? [byId.get(owner)!] : []; });
  // Gauges and Pega's 26.1 pieces (InlineEdit, ClassificationMarking, RelatedContentPanel, PreviewPanel): embedded components fed by settings.
  const gauges: Array<ReturnType<typeof exportEmbeddedCosmos>[number]> = [...exportEmbeddedGauges(design, colors, options), ...exportEmbeddedCosmos(design, colors, options), ...exportEmbeddedBound(design, colors, options), ...exportListEmpty(design, colors, options)].filter(gauge => !forbidden.has(gauge.nodeId));
  // Empty states that follow a list are wrappers around the designed part (render), not drawn in its place.
  const gaugeById = new Map(gauges.filter(gauge => !('wrapper' in gauge)).map(gauge => [gauge.nodeId, gauge]));
  const wrapperById = new Map(gauges.filter(gauge => 'wrapper' in gauge).map(gauge => [gauge.nodeId, gauge]));
  const data = exportEmbeddedData(design, colors, options).filter(entry => !forbidden.has(entry.nodeId));
  const dataById = new Map(data.map(entry => [entry.nodeId, entry]));
  const free = freeIds(design.root);
  const chats: StudioNode[] = [];
  const widgets: StudioNode[] = [];
  // Pega widgets that show the open case live inside Pega (runtime/StudioCaseLive.tsx).
  const caseLive: StudioNode[] = [];
  const interactive: StudioNode[] = [];
  // A live control (or the frozen picture for everything else).
  // A part with a "When clicked" target is wrapped in StudioClick (runtime/StudioInteractive.tsx).
  const clicks: StudioNode[] = [];
  const clickable = (item: StudioNode, markup: string): string => {
    const target = clickTargetOf(item);
    if (!target) return markup;
    clicks.push(item);
    // "Open this record": the record the part sits in, and how its layout reads it (runtime recordPageOf).
    const origin = target === 'record:' && recordVar && recordNode?.record ? ` record={${recordVar}} recordPage=${literal(recordNode.record.dataPage)} recordMode=${literal(recordNode.record.mode)}` : '';
    // Quoted attributes where JSX allows (Pega's lint refuses {"…"} for plain text: react/jsx-curly-brace-presence).
    return `<StudioClick target=${literal(target)} label=${literal(clickLabelOf(item))} getPConnect={getPConnect}${origin}>${markup}</StudioClick>`;
  };
  const drawn = (item: StudioNode): string => {
    if (!interactiveKinds.has(item.kind) && !liveNavigationOf(item)) return clickable(item, snapshot(item));
    interactive.push(item);
    const spec = { kind: item.kind, text: item.text, detail: item.detail, options: item.options };
    return `<StudioInteractive spec={${JSON.stringify(spec).replace(/</g, '\\u003c')}} getPConnect={getPConnect} />`;
  };
  const widgetSetting = (item: StudioNode) => `widget${nodeHash(item.id)}Value`;
  const customUses: { item: StudioNode; pkg: CustomPackage }[] = [];
  const reactName = (pkg: CustomPackage) => `Custom${nodeHash(pkg.id)}`;
  const customSetting = (item: StudioNode, key: string) => `custom${nodeHash(item.id)}${key[0].toUpperCase()}${key.slice(1)}`;
  const documents: Record<string, StaticPart> = {};
  // Charts drawn again at run time from the case (snapshot): their template ships chart-renderer.ts.
  const liveCharts: StudioNode[] = [];
  // Fixed text as a JSX attribute value or element text. Pega's publish lint (react/jsx-curly-brace-presence) refuses
  // {"text"} where plain JSX text would do; anything JSX would read differently (quotes, entities, braces, line breaks)
  // stays an escaped string expression.
  // A quoted JSX attribute takes braces as they are ("{.Property}" placeholders); Pega's lint refuses {"…"} for those.
  const literal = (value: string) => /^[^"\\&<>\r\n]*$/.test(value) ? `"${value}"` : `{${JSON.stringify(value).replace(/</g, '\\u003c')}}`;
  // The design's own words go through Pega's localization (t, defined in the template from getPConnect).
  // Inside a record layout "{.X}" reads the record of the nearest one (recordVar: its render prop's parameter) and
  // "{@P .X}" the case (src/record-source.ts); outside, both read the case.
  const records: StudioNode[] = [];
  let recordVar = '';
  let recordDepth = 0;
  // The record layout recordVar belongs to ("Open this record" needs its data page and mode).
  let recordNode: StudioNode | undefined;
  const recordBound = new Set<string>();
  const localized = (value: string) => recordVar ? `{recordWords(${recordVar}, ${JSON.stringify(value).replace(/</g, '\\u003c')})}` : `{t(${JSON.stringify(value).replace(/</g, '\\u003c')})}`;
  const textLiteral = (value: string) => /^[^\s"'\\&{}<>](?:[^"'\\&{}<>\r\n]*[^\s"'\\&{}<>])?$/.test(value) ? value : `{${JSON.stringify(value).replace(/</g, '\\u003c')}}`;
  // Rules (src/rules.ts): the node is drawn through StudioRule, which reads the case values it needs, hides it, makes a
  // field required or read-only and shows failed checks under the field (also sent to Pega's message manager).
  // Pega's assignment card is the screen's frame: the design's page (root) and a single card that wraps the whole
  // screen draw without their own frame there (live 26.1.1, 2026-12-10, Motor Claims: a card inside Pega's card).
  const only = design.root.children.length === 1 ? design.root.children[0] : undefined;
  const frameless = new Set([design.root.id, ...(only?.kind === 'card' ? [only.id] : [])]);
  const ruled: StudioNode[] = [];
  const folds: StudioNode[] = [];
  // A section whose fields Pega shows in the page's own embedded form, drawn whole in an earlier section: its heading
  // stood alone in an empty box (live 2027-01-02, Report Motor Incident: one page spread over four cards).
  let inForms = false;
  const pageForms = details ? { looks: {}, titles: {} } : embeddedForms(design.root);
  // The heading above a page's form, when the design spreads the page over sections that Pega's form brings together.
  const headingWords = (item: StudioNode, value: string): string => {
    const swap = pageForms.titles[item.id];
    if (!swap) return localized(value);
    inForms = true;
    return `{formNames.has(${JSON.stringify(swap.page)}) ? t(formNames.get(${JSON.stringify(swap.page)}) || ${JSON.stringify(swap.title)}) : t(${JSON.stringify(value).replace(/</g, '\\u003c')})}`;
  };
  const render = (item: StudioNode): string => {
    const out = renderRuled(item), wanted = out && ['card', 'row', 'column'].includes(item.kind) && !isRecordLayout(item) ? pageRegionsOnly(item, child => byId.get(child.id)) : [];
    if (!wanted.length) return out;
    inForms = true;
    return `<>{unlessInForm(${JSON.stringify(wanted)}, ${out})}</>`;
  };
  const renderRuled = (item: StudioNode): string => {
    if (forbidden.has(item.id) || dropped.has(item.id)) return '';
    const plain = withInteraction(renderPlain(item), forPega(item.interaction), true);
    // An empty state that follows a list (src/pega-bound-display.ts exportListEmpty): drawn only while the list is empty.
    const wrapper = wrapperById.get(item.id);
    const out = wrapper ? `<${wrapper.componentName} getPConnect={getPConnect} ${Object.entries(wrapper.propNames).map(([prop, name]) => `${prop}={props.${name}}`).join(' ')}>${plain}</${wrapper.componentName}>` : plain;
    // A read-only display keeps only "shown when" (nothing is entered, so required/read-only/checks do not apply).
    if (details) {
      if (!item.rules?.visible && !whenRuleName(item.rules?.pega?.visible)) return out;
      ruled.push(item);
      return `<StudioRule getPConnect={getPConnect} rules={RULES[${JSON.stringify(item.id)}]}>{() => (${out})}</StudioRule>`;
    }
    // Every field the template draws goes through StudioRule, so its Required (the design's, or the Required setting
    // changed in App Studio) blocks Pega's Submit too, not only an asterisk; other parts only when they have rules.
    const own = fieldById.get(item.id);
    // A conversation is drawn through StudioRule too: it then re-reads the case when Pega's store changes, so its
    // questions' rules (shown/required/read-only when) follow the values the conversation reads.
    const conversation = item.kind === 'conversation' && out.includes('chatRule(');
    if (!item.rules && !(own && !editWidget) && !conversation) return out;
    ruled.push(item);
    const field = own ? `property=${literal(propertyName(item))} setting=${literal(own.propNames.value)} label=${literal(item.text || item.name)} ${own.propNames.required ? `required={props.${own.propNames.required} === true}` : ''} ` : '';
    // A component with "shown when" around fields: hiding it resets them (each by its bound setting).
    const insideFields = !own && (item.rules?.visible || whenRuleName(item.rules?.pega?.visible)) ? flatten(item).slice(1).filter(child => fieldById.has(child.id)).map(child => [propertyName(child), fieldById.get(child.id)!.propNames.value]) : [];
    const contains = insideFields.length ? `contains={${JSON.stringify(insideFields)}} ` : '';
    // A drawn field shows its rule problem itself (aria-invalid, described by the message), not a second line under it.
    const body = own ? out.replace(`<${own.componentName} getPConnect={getPConnect} `, `<${own.componentName} getPConnect={getPConnect} problem={rule.problem} warning={rule.warning} `) : out;
    const inline = body !== out ? 'inline ' : '';
    return `<StudioRule getPConnect={getPConnect} rules={RULES[${JSON.stringify(item.id)}]} ${field}${inline}${contains}>{${/\brule\./.test(body) ? 'rule' : '()'} => (${body})}</StudioRule>`;
  };
  // A component Pega has no control for, drawn as designed: its studio markup (no scripts) in a frame sized to its
  // content, in the design's theme colours and fonts (dark themes stay readable).
  const designStyle = normalizeStyle(design.theme.style);
  const textFont = designStyle.font === 'system' ? 'system-ui, sans-serif' : fontStacks[designStyle.font];
  const headingFont = designStyle.headingFont === 'body' ? '' : fontStacks[designStyle.headingFont];
  const snapshot = (item: StudioNode): string => {
    // The section around the snapshot draws the background/gradient; the snapshot itself stays transparent and its
    // text follows the component's text colour (the theme greys would be unreadable on a custom surface).
    const surface = !!(item.background || item.gradient);
    // A chart whose values are case properties ("Parts, {.RepairEstimate.PartsCost}") is drawn again at run time from the
    // case (chart-renderer.ts liveChartHtml, values read like {.Property} text through t). The picture keeps it between
    // marks, drawn with 1 for each case value so every class the live chart uses is compiled into the part.
    const caseChart = item.kind === 'chart' && chartCaseProperties(item.detail).length > 0;
    const plainLeaf = { ...item, x: 0, y: 0, w: 0, width: 0, marginTop: 0, marginBottom: 0, background: '', gradient: '' };
    const leaf = caseChart ? { ...plainLeaf, detail: chartWithCaseValues(item.detail, () => '1') } : plainLeaf;
    const root = { ...design.root, kind: 'column' as const, padding: 0, height: 0, children: [leaf] };
    const onSurfaceCss = `${item.color ? '.studio-layout :is(p,h2,strong,span,small,td,th,li){color:inherit!important}.studio-layout{color:inherit}' : ''}${surface ? '.studio-layout .studio-card{background:transparent!important;border-color:transparent!important;padding:0!important}' : ''}`;
    // Drawn in the page (no frame): the part's own theme colours and fonts, scoped to it (src/pega-static.ts).
    let markup = blueprintFiles({ ...design, root }, false)['template.html'];
    // The chart's own markup, found once in the picture, is marked for the run-time drawing; else the picture stays.
    const sampleChart = caseChart ? onSurface(leaf, chart(leaf)) : '';
    const live = caseChart && markup.split(sampleChart).length === 2;
    if (live) { markup = markup.replace(sampleChart, () => `${LIVE_CHART_START}${sampleChart}${LIVE_CHART_END}`); liveCharts.push(item); }
    // Not found once: the picture stays fixed, so it shows 0 for each case value, never the sample's 1 (review 2026-12-21).
    else if (caseChart) markup = blueprintFiles({ ...design, root: { ...root, children: [{ ...plainLeaf, detail: chartWithCaseValues(item.detail, () => '0') }] } }, false)['template.html'];
    documents[item.id] = staticPart(item.id, `<fieldset class="studio-static-sample" disabled>${markup}</fieldset>`,
      `${themeCss(design.theme, ':root', '--sc-')}body{margin:0;background:transparent;font-family:${textFont};color:${item.color || 'var(--sc-foreground)'}}.studio-static-sample{border:0;margin:0;padding:0;min-width:0}.studio-static-sample:disabled{opacity:1}body *,body ::before,body ::after{border-color:var(--sc-border)}body .studio-layout{font-family:inherit;color:inherit}body .studio-card{background:var(--sc-card);border-color:var(--sc-border);color:var(--sc-card-foreground)}${headingFont ? `body :is(h1,h2,h3,h4,h5,h6){font-family:${headingFont}}` : ''}${onSurfaceCss}`);
    const words = recordVar ? `(text: string) => recordWords(${recordVar}, text)` : 't';
    return `<StaticPart id=${literal(item.id)} label=${literal(`${item.text || item.name} (static content)`)} t={${words}}${live ? ` fill={(html: string) => liveChartHtml(html, ${JSON.stringify({ text: item.text ?? '', detail: item.detail, options: item.options, color: leaf.color || '' }).replace(/</g, '\\u003c')}, ${recordVar ? `(text: string) => recordWords(${recordVar}, text)` : 't'})}` : ''} />`;
  };
  const uploads: StudioNode[] = [];
  const upload = (item: StudioNode): string => { uploads.push(item); return `<StudioUpload label=${literal(item.text || item.name || 'Attachments')} upload={readOnly ? undefined : files => chatUpload(getPConnect, files)} />`; };
  // Each part's own layout (padding, width, position, colours, gradient) as a class in the template's styled-components
  // stylesheet: Pega's component rules allow no inline styles, and its strict content security policy blocks style
  // attributes. Rules land last in styles.ts, so they win over the shared studio-native rules as the inline style did.
  const boxes = new Map<string, string>();
  const box = (style: Record<string, string | number>): string => {
    const css = boxCss(style);
    const name = `studio-box-${boxHash(css)}`;
    boxes.set(name, css);
    return name;
  };
  const renderPlain = (item: StudioNode): string => {
    const style: Record<string, string | number> = {
      padding: item.padding, gap: item.gap, marginTop: item.marginTop, marginBottom: item.marginBottom,
      minWidth: 0, ...(item.width ? { width: `${item.width}%` } : {}),
      ...(item.height ? { minHeight: item.height } : {}),
      ...(item.align !== 'stretch' ? { alignSelf: item.align } : {}),
      ...(item.color ? { color: item.color } : {}),
      ...(item.background ? { background: item.background } : {}),
      ...gradientBox(item, containers),
      ...(item.borderColor ? { border: `1px solid ${item.borderColor}` } : {}),
      ...(fieldCap.has(item.id) ? { maxWidth: `${fieldCap.get(item.id)}ch` } : {}),
    };
    if (free.has(item.id)) Object.assign(style, { position: 'absolute', left: item.x, top: item.y, width: item.w || 320 });
    const gauge = gaugeById.get(item.id);
    if (gauge) {
      // A bound display inside a record layout shows the record's property (not a template setting on the case).
      const inRecord = recordVar && isBoundDisplay(item);
      if (inRecord) recordBound.add(item.id);
      const fromRecord = (attributes: string) => inRecord ? attributes
        .replace(` value={props.${gauge.propNames.value}}`, ` value={recordScalar(${recordVar}, ${JSON.stringify(propertyName(item))}) ?? null}`)
        .replace(` photo={props.${gauge.propNames.photo}}`, ` photo={recordScalar(${recordVar}, ${JSON.stringify(photoPropertyOf(item))}) ?? null}`) : attributes;
      const attributes = fromRecord(gauge.arrays
        ? ` getPConnect={getPConnect} title={props.${gauge.propNames.title}} values={[${gauge.arrays.values.map(name => `props.${name}`).join(', ')}]} labels={[${gauge.arrays.labels.map(name => `props.${name} ?? ${JSON.stringify(String(gauge.defaults[name] ?? '')).replace(/</g, '\\u003c')}`).join(', ')}]} settings={${JSON.stringify(gauge.arrays.values)}}`
        : ` ${gauge.pconnect ? 'getPConnect={getPConnect} ' : ''}${Object.entries(gauge.propNames).map(([prop, name]) => `${prop}={props.${name}}`).join(' ')}`).trim();
      // A bound display keeps its "When clicked" (one control around the drawn part; clickable() leaves a part without a
      // target as it is). Only hero and avatar were wrapped before: a bound metric lost its click in Pega (live
      // 2026-11-28, QA matrix design 2).
      const drawnGauge = `<section className='studio-native-gauge ${box(style)}'><${gauge.componentName} ${attributes} /></section>`;
      return isBoundDisplay(item) ? clickable(item, drawnGauge) : drawnGauge;
    }
    // A progress bar or ring with "Stage progress of the case": drawn live from the open case's stages by the case-live
    // runtime (runtime/StudioCaseLive.tsx, the stages widget's data), before its optional region.
    if (isStageProgress(item)) {
      caseLive.push(item);
      const spec = { kind: item.kind, text: item.text, detail: item.detail, value: item.value, options: item.options };
      return `<div className='studio-native-content ${box(style)}'><CaseLive spec={${JSON.stringify(spec).replace(/</g, '\\u003c')}} getPConnect={getPConnect} /></div>`;
    }
    const live = dataById.get(item.id);
    // Inside a record layout its "@R .X" parameters read that record.
    if (live) return `<section className='studio-native-data ${box(style)}'><${live.componentName} getPConnect={getPConnect} ${recordVar ? `record={${recordVar}} queue={limited} ` : ''}${Object.entries(live.propNames).map(([prop, name]) => `${prop}={props.${name}}`).join(' ')} /></section>`;
    const timeline = timelineById.get(item.id);
    if (timeline) return `<section className='studio-native-timeline ${box(style)}'><${timeline.componentName} getPConnect={getPConnect} ${Object.entries(timeline.propNames).map(([prop, name]) => `${prop}={props.${name}}`).join(' ')} /></section>`;
    if (pegaNodes.has(item.id)) {
      // Pega's own field, placed in this region in App Studio (or by Set up in Pega) and configured with its gear.
      const region = byId.get(item.id)!;
      const hint = displayAsFieldKinds.has(item.kind)
        ? `Add the field ${region.label} here in App Studio (Add → Fields) and choose Display as "${item.text || item.name}" in its gear, or run Set up in Pega.`
        : `Add the field ${region.label} here in App Studio (Add → Fields), or run Set up in Pega.`;
      return `<section className='studio-native-field ${box(style)}'>{renderRegion(${JSON.stringify(region.name)}, ${JSON.stringify(region.label)}, <p className='studio-slot-help' hidden>${textLiteral(hint)}</p>, ${JSON.stringify((region.property ?? '').replace(/^\./, ''))})}</section>`;
    }
    const field = fieldById.get(item.id);
    if (field) {
      const region = details ? undefined : byId.get(item.id)!;
      const control = `<${field.componentName} getPConnect={getPConnect} testId=${literal(propertyName(item))} ${field.propNames.readOnly ? '' : 'readOnly={readOnly}'} ${field.propNames.displayMode ? '' : 'displayMode={displayMode}'} valueName=${literal(field.propNames.value)} ${field.propNames.upperValue ? `upperValueName=${literal(field.propNames.upperValue)}` : ''} ${Object.entries(field.propNames).map(([prop, name]) => {
        const format = field.properties.find(property => property.name === name)?.format;
        const fallback = format !== BINDING && field.defaults[name] !== undefined ? ` ?? ${JSON.stringify(field.defaults[name]).replace(/</g, '\\u003c')}` : '';
        return `${prop}={${prop === 'readOnly' ? `readOnly || (props.${name}${fallback})` : prop === 'displayMode' ? `displayMode || (props.${name}${fallback})` : `props.${name}${fallback}`}}`;
      }).join(' ')} />`;
      // Rules: required / read-only while their condition holds (StudioRule passes `rule`).
      // Read-only display: the field draws its case value itself (readOnly + LABELS_LEFT); no region to override it.
      if (!region) return `<section className='studio-native-field ${box(style)}'>${control}</section>`;
      const ruledControl = !item.rules ? control : control
        .replace(/ required=\{([^{}]*)\}/, (_all, expression: string) => ` required={${item.rules?.required ? 'rule.required || ' : ''}(${expression})}`)
        .replace(/ readOnly=\{([^{}]*)\}/, (_all, expression: string) => ` readOnly={${item.rules?.readOnly ? 'rule.readOnly || ' : ''}(${expression})}`);
      return `<section className='studio-native-field ${box(style)}'>{renderRegion(${JSON.stringify(region.name)}, ${JSON.stringify(region.label)}, ${ruledControl})}</section>`;
    }
    // A conversation asks its fields one at a time (shared runtime StudioChat.tsx). Each question keeps its field's
    // template setting, so App Studio binds it like any other field; answers are written with updateFieldValue.
    if (item.kind === 'conversation' && details) {
      // Read-only display: the answers as label/value lines, not a chat.
      return `<div className='studio-native-conversation ${box({ ...style, display: 'flex', flexDirection: 'column' })}'>${item.children.map(render).join('\n')}</div>`;
    }
    if (item.kind === 'conversation') {
      chats.push(item);
      // The DX export passes no colours: the design's own theme then.
      const spec = chatSpec(item, { ...resolveTheme(design.theme), ...colors }, design.theme.radius);
      const bound = spec.fields.map(question => [question.property, fieldById.get(question.id)?.propNames.value]).filter((entry): entry is [string, string] => !!entry[1]);
      // Each question bound to a property gets the same Submit check as a drawn field (StudioRule → studioSubmitCheck,
      // one node per property in Pega's form tree: a failing validator keeps Submit on the step, audit 2026-11-26 "R4
      // mechanism", live 26.1 RC-13007; one Pega already holds is left to Pega), drawn without its own problem
      // line (the conversation shows it). Its rules: a hidden question is not asked, not checked, and goes back to the
      // case value (StudioRule's reset, like Pega's own fields); value checks run in the conversation (rules.ts).
      const questions = editWidget ? [] : chatNodes(item).filter(question => spec.fields.some(asked => asked.id === question.id && asked.type !== 'file') && fieldById.has(question.id));
      const required = questions.map(question => [question.id, fieldById.get(question.id)!.propNames.required]).filter((entry): entry is [string, string] => !!entry[1]);
      const requiredNow = required.length ? `(({ ${required.map(([id, name]) => `${JSON.stringify(id)}: props.${name} === true`).join(', ')} } as Record<string, boolean | undefined>)[field.id] ?? field.required)` : 'field.required';
      ruled.push(...questions);
      const checks = questions.map(question => {
        const own = fieldById.get(question.id)!;
        return `<StudioRule getPConnect={getPConnect} rules={RULES[${JSON.stringify(question.id)}]} property=${literal(propertyName(question))} setting=${literal(own.propNames.value)} label=${literal(question.text || question.name)} ${own.propNames.required ? `required={props.${own.propNames.required} === true} ` : ''}quiet>{() => null}</StudioRule>`;
      }).join('');
      const rules = questions.length ? ` ruleOf={field => chatRule(getPConnect, field.id, ${requiredNow}, field.property)} check={(field, value, label) => chatCheck(field.id, value, label, t)}` : '';
      return `<section className='studio-native-conversation ${box(style)}'><StudioChat {...(${JSON.stringify(spec).replace(/</g, '\\u003c')} as ChatSettings)} frame={StudioChatFrame} values={{ ${bound.map(([property, name]) => `${JSON.stringify(property)}: props.${name}`).join(', ')} }} set={(property, value) => chatWrite(getPConnect, (${JSON.stringify(Object.fromEntries(bound))} as Record<string, string>)[property], value)} upload={readOnly ? undefined : (files, field) => chatUpload(getPConnect, files, field?.property)} t={t}${rules} />${checks}</section>`;
    }
    // Your own components: drawn by the safe renderer from the design's (approved) copy; each property setting becomes a
    // template setting ("@P .Prop", bound in App Studio like a field) whose value the template receives in props.
    if (item.kind === 'custom') {
      const pkg = item.custom ? design.custom?.[item.custom.id] : undefined;
      if (!pkg) return `<section className='studio-native-custom ${box(style)}' />`;
      customUses.push({ item, pkg });
      const values = valuesOf(pkg, item.custom?.values);
      if (pkg.kind === 'react') {
        // Your React component, compiled by Pega's builder with React 18; its first Pega property setting is bound (value/set),
        // every one is readable as values.
        const bound = pkg.settings.find(setting => setting.type === 'property' && values[setting.key]);
        const setting = bound ? customSetting(item, bound.key) : '';
        const theme = { ...resolveTheme(design.theme), ...colors };
        // Every bound Pega property setting reaches the code read-only as values (template settings, one per property).
        const all = pkg.settings.filter(entry => entry.type === 'property' && values[entry.key]).map(entry => `${JSON.stringify(entry.key)}: props.${customSetting(item, entry.key)}`);
        return `<section className='studio-native-custom ${box({ ...style, ...themeStyle(theme) })}'><${reactName(pkg)} settings={${JSON.stringify(values).replace(/</g, '\\u003c')}} theme={${JSON.stringify(theme)}}${all.length ? ` values={{ ${all.join(', ')} }}` : ''}${setting ? ` value={props.${setting}} set={readOnly ? undefined : value => chatWrite(getPConnect, ${JSON.stringify(setting)}, value)}` : ''} /></section>`;
      }
      const bound = pkg.settings.filter(setting => setting.type === 'property' && values[setting.key]).map(setting => `${JSON.stringify(setting.key)}: (props.${customSetting(item, setting.key)} ?? '') as string`);
      const theme = themeStyle({ ...resolveTheme(design.theme), ...colors });
      return `<section className='studio-native-custom ${box({ ...style, ...theme })}' >{markupElements(renderCustom(CUSTOM[${JSON.stringify(pkg.id)}], { ...${JSON.stringify(values).replace(/</g, '\\u003c')}${bound.length ? `, ${bound.join(', ')}` : ''} }), (text: string) => text, true)}</section>`;
    }
    // Dynamic components (shared runtime StudioWidgets.tsx). A bound one gets its own template setting ("@P .Prop",
    // bound in App Studio like a field) and writes with updateFieldValue; the signature attaches a PNG to the case.
    if (dynamicKinds.has(item.kind) && !pegaControlKinds.has(item.kind)) {
      widgets.push(item);
      const spec = widgetSpec(item);
      const setting = spec.property ? widgetSetting(item) : '';
      const settings = JSON.stringify({ spec, colors: widgetColors({ ...resolveTheme(design.theme), ...colors }), radius: design.theme.radius }).replace(/</g, '\\u003c');
      // A ranking whose items come from a data page reads them in the case's context (widgetRows).
      const rows = spec.kind === 'ranking' && spec.source ? ' loadOptions={source => widgetRows(getPConnect, source)}' : '';
      return `<section className='studio-native-widget ${box(style)}'><StudioWidget {...(${settings} as WidgetSettings)} frame={StudioWidgetFrame}${setting ? ` value={props.${setting}} set={readOnly ? undefined : value => chatWrite(getPConnect, ${JSON.stringify(setting)}, value)}` : ''} upload={readOnly ? undefined : files => chatUpload(getPConnect, files)}${rows} t={t} /></section>`;
    }
    if (details && (item.kind === 'region' || fieldKinds.has(item.kind) || dataSlotKinds.has(item.kind)) && !(item.source?.dataPage && isBindable(item.kind))) {
      // Read-only display: display components draw as designed; the first designed region holds region A (Pega's own
      // content); controls Pega draws itself (attachments, rich text, references…) belong in region A.
      if (dataSlotKinds.has(item.kind)) return `<section className='studio-native-slot ${box(style)}'>${drawn(item)}</section>`;
      if (item.kind !== 'region' || regionPlaced) return `<div className='studio-native-slot' hidden />`;
      regionPlaced = true;
      return `<section className='studio-native-slot ${box(style)}' aria-label='Region A'>{renderRegion('A', 'Region A')}</section>`;
    }
    const group = groupById.get(item.id);
    if (group) {
      // Pega's own Group (placed by Set up in Pega, or in App Studio): Pega draws the fields and applies the group's
      // visibility; the template only gives it its place.
      const region = byId.get(item.id)!;
      const hint = `Pega group "${pegaGroupHeading(item)}": run Set up in Pega, or in App Studio Add → Create Field Group here with the fields ${group.members.map(member => propertyName(member)).join(', ')}.`;
      return `<section className='studio-native-group ${box(style)}' aria-label=${literal(region.label)}>{renderRegion(${JSON.stringify(region.name)}, ${JSON.stringify(region.label)}, <p className='studio-slot-help' hidden>${textLiteral(hint)}</p>)}</section>`;
    }
    const region = byId.get(item.id);
    if (region) {
      // Display and action components draw as designed until a Pega developer puts content in their region (then
      // Pega's content wins); an attachment area without a property uploads to the case. Fields keep their hint.
      const fallback = dataSlotKinds.has(item.kind) || isPegaFieldGroup(item) || isPegaMap(item) ? drawn(item) : item.kind === 'fileupload' && !item.property ? upload(item) : '';
      const property = regionProperty(region, item);
      return `<section className='studio-native-slot ${box(style)}' aria-label=${literal(region.label)}>{renderRegion(${JSON.stringify(region.name)}, ${JSON.stringify(region.label)}${fallback ? `, ${fallback}` : property ? ', undefined' : ''}${property ? `, ${JSON.stringify(property)}` : ''})}</section>`;
    }
    if (isContainer(item)) {
      Object.assign(style, item.kind === 'free' ? { position: free.has(item.id) ? 'absolute' : 'relative', minHeight: freeHeight(item) }
        : item.kind === 'row' ? { display: 'grid', gridTemplateColumns: columnTemplate(item.columns, item.gap) }
          : { display: 'flex', flexDirection: 'column' });
      const fold = foldOf(item, design.root);
      if (fold) {
        folds.push(item);
        return `<div className='studio-native-card ${box(style)}'><StudioFold t={t} title=${headingWords(fold.heading, fold.title)} className=${literal(box({ gap: item.gap }))} heading={<>${render(fold.heading)}</>}>${fold.rest.map(render).join('\n')}</StudioFold></div>`;
      }
      if (!isRecordLayout(item)) return clickable(item, `<div className='studio-native-${item.kind}${frameless.has(item.id) ? ' studio-native-frame' : ''} ${box(style)}'>${item.children.map(render).join('\n')}</div>`);
      // A record layout (src/record-source.ts): StudioRecord loads the record (or the rows) and draws the layout with it
      // once, or once per row; the content reads it through the render prop's parameter.
      records.push(item);
      const outer = recordVar;
      const outerNode = recordNode;
      recordDepth += 1;
      recordVar = `record${recordDepth}`;
      recordNode = item;
      const name = recordVar;
      const inner = clickable(item, `<div className='studio-native-${item.kind} ${box(style)}'>${item.children.map(render).join('\n')}</div>`);
      recordVar = outer;
      recordNode = outerNode;
      recordDepth -= 1;
      const reads = new RegExp(`\\b${name}\\b`).test(inner);
      return `<StudioRecord spec={RECORDS[${JSON.stringify(item.id)}]} load={recordLoad} caseValue={recordCase} t={t}>{(${reads ? name : ''}) => (${inner})}</StudioRecord>`;
    }
    // A case preview bound to a case ID property shows that case live (in place; Pega's PreviewPanel is for the sample).
    if ((caseLiveKinds.has(item.kind) && !item.source?.dataPage) || isLivePreview(item)) {
      caseLive.push(item);
      const spec = { kind: item.kind, text: item.text, detail: item.detail, value: item.value, options: item.options, ...(isLivePreview(item) ? { property: item.property.replace(/^\./, '') } : {}) };
      return `<div className='studio-native-content ${box(style)}'><CaseLive spec={${JSON.stringify(spec).replace(/</g, '\\u003c')}} getPConnect={getPConnect} /></div>`;
    }
    let content: string;
    switch (item.kind) {
      case 'heading': { const tag = headingTag(item, 'pega'); content = item.level ? `<Text variant='${tag}' className='studio-level'>${headingWords(item, item.text)}</Text>` : `<${tag}>${headingWords(item, item.text)}</${tag}>`; break; }
      case 'text': content = `<p>${localized(item.text)}</p>`; break;
      case 'badge': content = `<span className='studio-native-badge'>${localized(item.text)}</span>`; break;
      case 'divider': content = '<hr />'; break;
      case 'spacer': content = '<span aria-hidden="true" />'; break;
      default: content = drawn(item);
    }
    return `<div className='studio-native-content ${box(style)}'>${content}</div>`;
  };
  const layout = render(design.root);
  // Bound displays inside a record layout read the record: their case-property settings are left out.
  const recordSettings = new Set(gauges.filter(gauge => recordBound.has(gauge.nodeId)).flatMap(gauge => [gauge.propNames.value, gauge.propNames.photo]).filter(Boolean));
  const settingsOf = (gauge: (typeof gauges)[number]) => gauge.properties.filter(setting => !recordSettings.has(setting.name));
  // Template settings of bound dynamic components (timer seconds, countdown date, ranking order) and of your own
  // components' property settings.
  const widgetSettings = [
    ...widgets.map(item => ({ item, spec: widgetSpec(item) })).filter(({ spec }) => spec.property)
      .map(({ item, spec }) => ({ name: widgetSetting(item), label: `${spec.label || item.name} — property`, property: spec.property })),
    ...customUses.flatMap(({ item, pkg }) => { const values = valuesOf(pkg, item.custom?.values); return pkg.settings.filter(setting => setting.type === 'property' && values[setting.key]).map(setting => ({ name: customSetting(item, setting.key), label: `${pkg.name} — ${setting.label.replace(/\s*\((Pega )?property\)\s*$/i, '')} (property)`, property: String(values[setting.key]).replace(/^\./, '') })); }),
  ];
  const config = JSON.parse(files['config.json']);
  // What App Studio's template list shows: Pega fields mode lays out Pega's own fields; editable draws the template's.
  config.description = `${design.description || design.name} (${options.mode === 'pega' ? "Formfetti layout of Pega's fields" : 'editable Formfetti layout'})`;
  config.properties = [
    { name: 'Fields', label: 'Additional fields (existing view content)', format: 'CONTENTPICKER', allowCreatingGroup: true },
    // One group per field (heading = the field's label), its choices in a collapsed group of their own: every setting
    // stays, App Studio shows them per field instead of one long list.
    ...fields.flatMap(field => fieldSettingGroups(field)),
    ...gauges.flatMap(settingsOf),
    ...configRegions.map(region => groupById.has(region.nodeId)
      ? { name: region.name, label: region.label, format: 'CONTENTPICKER', addTypeList: ['Fields'], allowCreatingGroup: true }
      : pegaNodes.has(region.nodeId)
      ? { name: region.name, label: region.label, format: 'CONTENTPICKER', addTypeList: ['Fields'] }
      : { name: region.name, label: fieldById.has(region.nodeId) ? `${region.label}: Pega field instead (optional)` : region.label, format: 'CONTENTPICKER', allowCreatingGroup: true }),
    ...timelines.flatMap(timeline => timeline.properties),
    ...data.flatMap(entry => entry.properties),
    ...widgetSettings.map(({ name, label, property: bound }) => property(name, label, BINDING, `@P .${bound}`)),
  ];
  config.defaultConfig = Object.assign({}, ...[...fields, ...gauges].map(field => Object.fromEntries(Object.entries(field.defaults).filter(([name]) => !recordSettings.has(name)))), ...widgetSettings.map(({ name, property: bound }) => ({ [name]: `@P .${bound}` })));
  if (details) {
    // Pega's DETAILS template: region A only (no highlighted fields). Each field keeps its VALUE setting ("@P .Prop"), so
    // it reads its case property; its other settings fall back to the design in the source. Other components keep the
    // settings they need to draw (data pages, timelines, gauges).
    config.subtype = 'DETAILS';
    config.icon = 'OneColumnDetails.svg';
    config.description = `${design.description || design.name} (read-only Formfetti display)`;
    config.properties = [
      // One property setting per field: a short flat list, each named after its field.
      ...fields.flatMap(field => field.properties.filter(setting => setting.format === BINDING).map(setting => ({ ...setting, label: `${field.label}: ${setting.label.toLowerCase()}` }))),
      ...gauges.flatMap(settingsOf),
      ...timelines.flatMap(timeline => timeline.properties),
      ...data.flatMap(entry => entry.properties),
      ...widgetSettings.map(({ name, label, property: bound }) => property(name, label, BINDING, `@P .${bound}`)),
      { name: 'A', label: 'Region A', format: 'CONTENTPICKER', addTypeList: ['Fields', 'Views'], allowCreatingGroup: true },
    ];
    const kept = new Set(flatSettings(config.properties).map(setting => setting.name));
    config.defaultConfig = Object.fromEntries(Object.entries(config.defaultConfig).filter(([name]) => kept.has(name)));
  }
  const helpers = chats.length || widgets.length || uploads.length || customUses.some(({ pkg }) => pkg.kind === 'react');
  // Only what this template uses is imported or declared (Pega's publish lint refuses unused code).
  const writes = layout.includes('chatWrite(');
  // A React component of your own needs getPConnect only when a Pega property is bound to it (it writes through
  // chatWrite(getPConnect, …)); an unbound one alone made Pega's lint refuse the template (no-unused-vars, 2026-11-26).
  const usesPConnect = caseLive.length || interactive.length || clicks.length || timelines.length || fields.length || data.length || chats.length || widgets.length || uploads.length || layout.includes('getPConnect') || ruled.length || gauges.some(gauge => gauge.pconnect) || records.length;
  // Designed text drawn by the template goes through Pega's localization (`localized`), and so do the words of the
  // parts that take a translator (pictures, conversations, widgets: `t={t}`): only then is `t` defined.
  const localizes = layout.includes('{t(') || layout.includes('? t(') || layout.includes(' t={t}');
  // Record layouts: their words read the record ("{.X}") through recordWords, their parts the record through recordValue.
  const recordWords = layout.includes('recordWords(');
  const recordImports = [...(records.length ? ['StudioRecord', 'pegaCaseValue', 'pegaRecordLoader'] : []), ...(recordWords ? ['recordText'] : []), ...(layout.includes('recordScalar(') ? ['recordScalar'] : []), ...(layout.includes('queue={limited}') ? ['limited'] : [])];
  const used = <T extends { componentName: string }>(list: T[]) => list.filter(entry => layout.includes(`<${entry.componentName} `));
  // Static parts (pictures) and your own template components are drawn as React elements by static-render.tsx.
  const customMarkup = customUses.some(({ pkg }) => pkg.kind !== 'react');
  const staticImports = [...(Object.keys(documents).length ? ['StaticPart', 'StaticUtilities'] : []), ...(customMarkup ? ['markupElements'] : [])];
  // Conversations and dynamic widgets draw their root through styled-components frames (studio-frames.tsx): no inline
  // style or <style> element under Pega's strict content security policy.
  const frames = [...(chats.length && helpers ? ['StudioChatFrame'] : []), ...(widgets.length ? ['StudioWidgetFrame'] : [])];
  // Rules run in the shipped rules runtime (src/runtime/StudioRuleDisplay.tsx, StudioRuleField.tsx, StudioRule.tsx):
  // a read-only display only hides (StudioRuleDisplay), an Editable widget's layout draws by the rules and leaves the
  // checks to the widget's Save (StudioRuleField), a view's field also joins Pega's Submit (StudioRule). Only the files
  // a template uses ship with it (a read-only display has no checks or writes in its source).
  const chatRules = !details && layout.includes('chatRule(');
  const drawsRules = ruled.length > 0 && layout.includes('<StudioRule ');
  const ruleFile: 'StudioRuleDisplay' | 'StudioRuleField' | 'StudioRule' = details ? 'StudioRuleDisplay' : editWidget ? 'StudioRuleField' : 'StudioRule';
  const ruleNames = [
    ...(drawsRules ? [details ? 'StudioRuleDisplay as StudioRule' : editWidget ? 'StudioRuleEdit as StudioRule' : 'StudioRule'] : []),
    ...(ruled.length && chatRules ? ['studioChatRule', 'studioChatCheck'] : []),
  ];
  const ruleImports = ruleNames.length ? `import { ${ruleNames.join(', ')} } from './${ruleFile}';\n` : '';
  const ruleFiles: Record<string, string> = !ruleNames.length ? {} : {
    'StudioRuleDisplay.tsx': STUDIO_RULE_DISPLAY_TSX,
    ...(ruleFile !== 'StudioRuleDisplay' ? { 'StudioRuleField.tsx': STUDIO_RULE_FIELD_TSX } : {}),
    ...(ruleFile === 'StudioRule' ? { 'StudioRule.tsx': STUDIO_RULE_TSX } : {}),
  };
  const hooks = uploads.length ? ', useState' : '';
  const index = `import { Children, Fragment, isValidElement${hooks} } from 'react';
import type { ReactNode } from 'react';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import { Configuration${hasLevels(flatten(design.root)) ? ', Text' : ''} } from '@pega/cosmos-react-core';
import './create-nonce';
import DetailsRender from './DetailsRender';
import StyledWrapper from './styles';
${staticImports.length ? `import { ${staticImports.join(', ')} } from './static-render';\n` : ''}${liveCharts.length ? `import { liveChartHtml } from './chart-renderer';\n` : ''}${used(timelines).map(timeline => `import ${timeline.componentName} from './${timeline.sourceFile.replace(/\.tsx$/, '')}';`).join('\n')}
${used(fields).map(field => `import ${field.componentName} from './${field.sourceFile.replace(/\.tsx$/, '')}';`).join('\n')}
${used(gauges).map(gauge => `import ${gauge.componentName} from './${gauge.sourceFile.replace(/\.tsx$/, '')}';`).join('\n')}
${used(data).map(entry => `import ${entry.componentName} from './${entry.sourceFile.replace(/\.tsx$/, '')}';`).join('\n')}
${[...new Map(customUses.filter(({ pkg }) => pkg.kind === 'react').map(({ pkg }) => [pkg.id, pkg])).values()].map(pkg => `import ${reactName(pkg)} from './${reactName(pkg)}';\n`).join('')}${customUses.some(({ pkg }) => pkg.kind !== 'react') ? `import { renderCustom } from './StudioCustom';
import type { CustomPackage } from './StudioCustom';

/** Your own components (approved packages, drawn by the safe renderer). */
const CUSTOM: Record<string, CustomPackage> = ${JSON.stringify(Object.fromEntries(customUses.filter(({ pkg }) => pkg.kind !== 'react').map(({ pkg }) => [pkg.id, pkg]))).replace(/</g, '\\u003c')};
` : ''}${frames.length ? `import { ${frames.join(', ')} } from './studio-frames';\n` : ''}${caseLive.length ? `import { CaseLive } from './StudioCaseLive';\n` : ''}${records.length ? `import { ${recordImports.join(', ')} } from './StudioRecord';
import type { ${recordWords ? 'RecordRow, ' : ''}RecordSpec } from './StudioRecord';

/** Record layouts: the data page, single or repeat, parameters ("@P .X" the case, "@R .X" the record around), rows
 *  drawn at most and the sample record. */
const RECORDS: Record<string, RecordSpec> = ${JSON.stringify(Object.fromEntries(records.map(item => [item.id, recordSpecOf(item, true)]))).replace(/</g, '\\u003c')};
` : ''}${folds.length ? `import { StudioFold } from './StudioFold';\n` : ''}${interactive.length || clicks.length ? `import { ${[...(interactive.length ? ['StudioInteractive'] : []), ...(clicks.length ? ['StudioClick'] : [])].join(', ')} } from './StudioInteractive';\n` : ''}${widgets.length ? `import { StudioWidget } from './StudioWidgets';
import type { WidgetProps } from './StudioWidgets';

type WidgetSettings = Pick<WidgetProps, 'spec' | 'colors' | 'radius'>;
` : ''}${helpers ? `${chats.length ? `import { StudioChat${layout.includes('chatUpload(') ? ', fillAttachmentField' : ''} } from './StudioChat';
import type { ChatProps } from './StudioChat';

type ChatSettings = Omit<ChatProps, 'values' | 'set' | 'upload' | 'ruleOf' | 'check'>;
` : ''}${writes ? `
/** A conversation's answer, written to the property its question's setting is bound to ("@P .Prop" → ".Prop"). */
function chatWrite(getPConnect: Props['getPConnect'], settingName: string | undefined, value: unknown) {
  const pConnect = getPConnect() as any;
  const reference = settingName ? pConnect.getStateProps()[settingName] : undefined;
  if (typeof reference !== 'string' || !reference.includes('.')) return;
  try {
    // A value Pega masks for this person (its field metadata says read-only) is never written: Pega would store the mask.
    if ([pConnect.getFieldMetadata?.(reference.replace(/^\\./, ''))].flat().some((entry: any) => entry?.isReadOnly === true)) return;
    pConnect.getActionsApi().updateFieldValue(reference, value);
  } catch { /* not editable here */ }
}
` : ''}${layout.includes('chatUpload(') ? `/** Attachment questions: upload, then link to the case, as Pega's own attachments utility does. */
async function chatUpload(getPConnect: Props['getPConnect'], files: File[]${chats.length ? ', property?: string' : ''}) {
  const pConnect = getPConnect() as any;
  const PCore = (window as any).PCore;
${chats.length ? `  // A question bound to Pega's attachment field of the step fills that field (Pega files it on Submit).
  if (property && await fillAttachmentField(pConnect, property, files, PCore)) return;
` : ''}  const utils = PCore.getAttachmentUtils();
  const context = pConnect.getContextName();
  const caseID = pConnect.getValue(PCore.getConstants().CASE_INFO.CASE_INFO_ID, '');
  // Into a category the operator may create in ("File" when allowed, else the first; Pega '26 Attachments widget).
  let category = '';
  try {
    const answer = await utils.getAttachmentCategories(caseID, 'File', context);
    const creatable = (answer?.attachment_categories ?? []).filter((item: any) => item.canCreate === true).map((item: any) => String(item.ID));
    category = creatable.includes('File') ? 'File' : creatable[0] ?? '';
  } catch { category = ''; }
  const uploaded = await Promise.all(files.map(file => utils.uploadAttachment(file, () => undefined, () => undefined, context, undefined, category || undefined)));
  await utils.linkAttachmentsToCase(caseID, category ? uploaded.map((item: any) => ({ ...item, category })) : uploaded, 'File', context);
  // The design's attachments widgets read the case again (Pega fires no event for a new attachment; finding 4b).
  try { PCore.getPubSubUtils?.()?.publish?.('${ATTACHMENTS_CHANGED}', { caseID }); } catch { /* they refresh on their next read */ }
}
` : ''}${layout.includes('widgetRows(') ? `/** A ranking's items from its list data page, in the case's context: each record's label (Installed PCore API:
 *  getDataAsync(dataPageName, context, parameters) resolves { data: [] }). */
async function widgetRows(getPConnect: Props['getPConnect'], source: { dataPage: string; labelProperty: string; keyProperty: string }) {
  const PCore = (window as any).PCore;
  const response = await PCore.getDataPageUtils().getDataAsync(source.dataPage, (getPConnect() as any).getContextName(), {});
  if (!Array.isArray(response?.data)) throw new Error(\`\${source.dataPage} did not return a list.\`);
  const read = (row: any, path: string) => path.split('.').reduce((value: any, key: string) => (value && typeof value === 'object' ? value[key] : undefined), row);
  return (response.data as any[]).map(row => ({ label: String(read(row, source.labelProperty) ?? '').trim(), value: String(read(row, source.keyProperty) ?? '') })).filter(row => row.label);
}
` : ''}` : ''}
${uploads.length ? `/** An attachment area: files go to the case, as Pega's own attachments utility does. */
function StudioUpload({ label, upload }: { label: string; upload?: (files: File[]) => Promise<void> }) {
  const [state, setState] = useState<{ busy: boolean; note: string }>({ busy: false, note: '' });
  return <label className='studio-upload'>
    <strong>{label}</strong>
    <input type='file' multiple disabled={!upload || state.busy} onChange={event => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (!files.length || !upload) return;
      setState({ busy: true, note: 'Uploading…' });
      upload(files).then(() => setState({ busy: false, note: \`Attached: \${files.map(file => file.name).join(', ')}\` }), () => setState({ busy: false, note: 'The upload failed. Try again.' }));
    }} />
    <span role='status'>{state.note}</span>
  </label>;
}
` : ''}${ruled.length ? `${ruleImports}import type { FieldRules } from './rules';
${details ? `/** "Shown when" rules of this design, per component (its own and a When rule's). */
const RULES: Record<string, FieldRules> = ${JSON.stringify(Object.fromEntries(ruled.map(item => [item.id, { visible: item.rules!.visible, ...(item.rules!.pega?.visible ? { pega: { visible: item.rules!.pega.visible } } : {}) }]))).replace(/</g, '\\u003c')};
` : `/** Rules of this design (shown/required/read-only when, value checks), per component. */
const RULES: Record<string, FieldRules> = ${JSON.stringify(Object.fromEntries(ruled.map(item => [item.id, item.rules]))).replace(/</g, '\\u003c')};
`}${chatRules ? `/** A conversation question's rules as they hold now, read from the case (as StudioRule reads them for a field). */
function chatRule(getPConnect: Props['getPConnect'], id: string, required: boolean, property?: string) {
  return studioChatRule(getPConnect, RULES[id], required, property);
}
/** A conversation question's value check (length, pattern, range…): the same check a field runs (rules.ts). */
function chatCheck(id: string, value: unknown, label: string, translate: (words: string) => string): string {
  return studioChatCheck(RULES[id], value, label, translate);
}
` : ''}` : ''}interface RegionProps {
  getPConnect: () => { getRawMetadata: () => { name?: string; children?: unknown[] } };
}
/** Stable React keys for the fields Pega put in a region (its property or name; repeats numbered). */
function itemKeys<T extends { getPConnect: () => any }>(items: T[]): { item: T; key: string }[] {
  const seen = new Map<string, number>();
  return items.map(item => {
    const config = item.getPConnect().getRawMetadata()?.config ?? {};
    const base = String(config.value ?? config.name ?? config.label ?? 'item');
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { item, key: count > 1 ? \`\${base}#\${count}\` : base };
  });
}
/** Whether a field Pega put in a region shows a property: its value, or a list's pagelistValue / referenceList. */
function showsProperty(item: { getPConnect: () => any }, property: string): boolean {
  const config = (item.getPConnect().getRawMetadata()?.config ?? {}) as Record<string, unknown>;
  const path = \`@P .\${property}\`;
  return [config.value, config.pagelistValue, config.referenceList].some(value => typeof value === 'string' && (value === path || value.startsWith(\`\${path}.\`)));
}
/** A reference to an embedded page's view (Pega's \"Cooking details\" sub-form) whose fields the template already places
 *  one by one in designed regions: drawing it again from Pega's field list would show those fields twice (seen live on
 *  26.1.1, 2026-12-08: Recipe Update's Update Cooking Details after a redesign). */
/** Also one of Pega's Groups that holds nothing but such forms (a sections run's Group around a moved form). */
function coversMetadata(metadata: { type?: string; config?: Record<string, unknown>; children?: unknown[] }, placed: Set<string>): boolean {
  if (metadata.type === 'Group') return !!metadata.children?.length && metadata.children.every(child => coversMetadata((child ?? {}) as typeof metadata, placed));
  const context = String(metadata.config?.context ?? '').replace(/^@P /, '');
  if (metadata.type !== 'reference' || !context.startsWith('.')) return false;
  return Array.from(placed).some(value => value.startsWith(\`@P \${context}.\`));
}
/** How the design lays out the fields of each embedded page. */
const FORM_LOOKS: Record<string, { at: string; columns: number; headed: boolean }> = ${JSON.stringify(pageForms.looks)};
/** Pega's own form of an embedded page, in the design's columns (one long column otherwise) and without Pega's title where
 *  the section has a heading. Only what this screen draws: the form's view in Pega, which other screens share, is not
 *  changed. Null: not a plain form, or an older Pega; it is then drawn as Pega has it. */
function designedForm(reference: any, look: { columns: number; headed: boolean }): ReactNode {
  try {
    const view = reference.getReferencedView()?.config ?? {};
    if (view.template !== 'DefaultForm') return null;
    const metadata = reference.getRawMetadata(), { config } = metadata;
    const inherited = ((config.inheritedProps ?? []) as { prop: string; value: unknown }[]).filter(entry => !look.headed || entry.prop !== 'showLabel');
    return reference.createComponent({ ...metadata, config: {
      ...config, NumCols: String(Math.max(look.columns, Number(view.NumCols) || 1)),
      inheritedProps: look.headed ? [...inherited, { prop: 'showLabel', value: false }] : inherited,
    } });
  } catch { return null; }
}
${inForms ? `/** What Pega calls the page (the label on its form in the view), when designedForm draws that form. */
function formName(reference: any): string | null {
  if (reference.getReferencedView?.()?.config?.template !== 'DefaultForm') return null;
  const label = ((reference.getRawMetadata().config.inheritedProps ?? []) as { prop: string; value: unknown }[]).find(entry => entry.prop === 'label')?.value;
  const words = typeof label === 'string' ? label.replace(/^@L /, '') : '';
  return words.startsWith('@') ? '' : words;
}
` : ''}/** A field moved out of Pega's list; an embedded form takes the section's whole width (studio-moved), and one Pega titles
 *  itself is marked, so the design's heading right before it is not said twice (styles.ts). */
function movedField(item: { getPConnect: () => any }, titled: Set<unknown>, property: string): ReactNode {
  if ((item.getPConnect().getRawMetadata() ?? {}).type !== 'reference') return item.getPConnect().getComponent();
  const look = FORM_LOOKS[property.slice(0, property.lastIndexOf('.'))];
  // studio-moved-whole: the section holds this form only, so it goes when Pega hides the form (styles.ts).
  const { visibility } = item.getPConnect().getRawMetadata().config ?? {};
  if (visibility === false || visibility === 'false') return <div className={look?.headed ? 'studio-moved studio-moved-whole' : 'studio-moved'} />;
  const designed = look && designedForm(item.getPConnect(), look);
  if (designed && look.headed) return <div className='studio-moved studio-moved-whole'>{designed}</div>;
  if (designed) return <div className={titled.has(item) ? 'studio-moved studio-moved-titled' : 'studio-moved'}>{designed}</div>;
  return <div className={titled.has(item) ? 'studio-moved studio-moved-titled' : 'studio-moved'}>{item.getPConnect().getComponent()}</div>;
}
function coversPlacedFields(item: { getPConnect: () => any }, placed: Set<string>): boolean {
  return coversMetadata(item.getPConnect().getRawMetadata() ?? {}, placed);
}
/** Designed regions left empty whose property Pega's own field list shows (Set up leaves a table it cannot copy there;
 *  seen live on 26.1.1, 2026-12-08: Recipe Update's Ingredients under the form, the region's App Studio hint shown to
 *  users): property → that field, drawn in the designed place and not again below. Worked out before anything is
 *  drawn, so the order in which React evaluates the regions does not matter. */
/** The page's embedded form in Pega's field list: the form itself, or inside one of Pega's Groups around it (a sections
 *  run puts the form in a Group). Pega titles a form that is a field of its own (Record Repair Estimate's "Repair
 *  estimate", live M-16002), not one inside a Group (Report Motor Incident's Incident details): those go in titled. */
function embeddedFormIn(entries: { getPConnect: () => any }[], page: string, nested: boolean, titled: Set<unknown>): { getPConnect: () => any } | undefined {
  for (const entry of entries) {
    const metadata = entry.getPConnect().getRawMetadata() ?? {};
    if (metadata.type === 'reference' && String(metadata.config?.context ?? '').replace(/^@P /, '') === \`.\${page}\`) {
      if (!nested) titled.add(entry);
      return entry;
    }
    const found = metadata.type === 'Group' ? embeddedFormIn((entry.getPConnect().getChildren?.() ?? []) as { getPConnect: () => any }[], page, true, titled) : undefined;
    if (found) return found;
  }
  return undefined;
}
function fieldsToMove(fieldsChild: ReactNode, regions: Map<string, ReactNode>, wanted: [string, string][], titled: Set<unknown> = new Set()): Map<string, { getPConnect: () => any }> {
  const moved = new Map<string, { getPConnect: () => any }>();
  if (!isValidElement<RegionProps>(fieldsChild)) return moved;
  const listed = ((fieldsChild.props.getPConnect() as any).getChildren?.() ?? []) as { getPConnect: () => any }[];
  const forms = new Set<string>();
  for (const [regionKey, property] of wanted) {
    const own = regions.get(regionKey);
    const empty = !isValidElement<RegionProps>(own) || own.props.getPConnect().getRawMetadata().children?.length === 0;
    let item = empty && !moved.has(property) ? listed.find(entry => showsProperty(entry, property)) : undefined;
    // A field of an embedded page that Pega shows as its embedded form (Report Motor Incident's Incident details): a
    // guarded redesign leaves the form whole in Pega's field list, so the page's first empty region draws the form.
    const page = property.includes('.') ? property.slice(0, property.lastIndexOf('.')) : '';
    if (!item && empty && page && !forms.has(page) && (FORM_LOOKS[page]?.at ?? property) === property) {
      item = embeddedFormIn(listed, page, false, titled);
      if (item) forms.add(page);
    }
    if (item) moved.set(property, item);
  }
  return moved;
}
interface Props {
  ${usesPConnect ? 'getPConnect: typeof GetPConnect;' : 'getPConnect?: typeof GetPConnect;'}
  children?: ReactNode;${details ? '' : ' readOnly?: boolean; displayMode?: string;'}
  ${timelines.flatMap(timeline => Object.values(timeline.propNames)).map(name => `${name}?: string;`).join('\n  ')}
  ${data.flatMap(entry => entry.properties).map(property => `${property.name}?: ${property.format === 'NUMBER' ? 'number | string' : 'string'};`).join('\n  ')}
  ${fields.flatMap(field => field.properties).map(property => `${property.name}?: ${property.format === BINDING ? 'string | number | boolean | null' : property.format === 'BOOLEAN' ? 'boolean | string' : property.format === 'NUMBER' ? 'number | string' : 'string'};`).join('\n  ')}
  ${widgetSettings.map(setting => `${setting.name}?: string | number | boolean | null;`).join('\n  ')}
  ${gauges.flatMap(settingsOf).map(property => `${property.name}?: ${property.format === BINDING ? 'string | number | boolean | null' : property.format === 'BOOLEAN' ? 'boolean | string' : property.format === 'NUMBER' ? 'number | string' : 'string'};`).join('\n  ')}
}
const theme = ${JSON.stringify(theme)};
function ${key}(props: Props) {
  ${details ? `const { children${usesPConnect || localizes ? ', getPConnect' : ''} } = props;
  // A read-only display (Pega's DETAILS template): every field shows its case value with the label beside it.
  const readOnly = true as boolean;
  const displayMode: string = 'LABELS_LEFT';` : `const { children, readOnly, displayMode${usesPConnect || localizes ? ', getPConnect' : ''} } = props;`}${localizes ? `
  // The design's own text in the user's language: Pega's localization for this view (Localization wizard); English where
  // Pega has no translation.
  const localization = (() => { try { return getPConnect?.().getLocalizationService() as { getLocalizedText?: (text: string) => string } | undefined; } catch { return undefined; } })();
  // "{.Property}" in the design's text is the open case's value (the design shows the placeholder or its sample).
  const caseValue = (path: string): string => {
    try {
      const value = getPConnect?.().getValue(\`.\${path}\`) as unknown;
      if (value === undefined || value === null || typeof value === 'object') return '';
      return /^\\d{4}-\\d{2}-\\d{2}T/.test(String(value)) ? new Date(String(value)).toLocaleString() : String(value);
    } catch { return ''; }
  };
  const t = (text: string): string => (localization?.getLocalizedText ? localization.getLocalizedText(text) || text : text).replace(/\\{(?:@P\\s+)?\\.([A-Za-z_][\\w.]*)\\}/g, (_found: string, path: string) => caseValue(path));` : ''}${recordWords ? `
  // Inside a record layout: "{.X}" is the record's value, "{@P .X}" the case's (StudioRecord.tsx recordText).
  const recordWords = (record: RecordRow, text: string): string => recordText(localization?.getLocalizedText ? localization.getLocalizedText(text) || text : text, record, caseValue);` : ''}${records.length ? `
  // Record layouts load through Pega's data page API in this view's context; "@P" parameters read this case.
  const recordLoad = pegaRecordLoader(getPConnect);
  const recordCase = pegaCaseValue(getPConnect);` : ''}
  const regions = new Map<string, ReactNode>();
  Children.forEach(children, child => {
    if (!isValidElement<RegionProps>(child) || !child.props.getPConnect) return;
    const metadata = child.props.getPConnect().getRawMetadata();
    if (metadata.name) regions.set(metadata.name.toLowerCase(), child);${details ? `
    // Like Pega's DETAILS template: the region's content is read-only, values only.
    try { const region = child.props.getPConnect() as any; region.setInheritedProp?.('readOnly', true); region.setInheritedProp?.('displayMode', 'DISPLAY_ONLY'); } catch { /* older Pega */ }` : ''}
  });
  // Pega's view may have no region named like a designed one and put that content (e.g. list editors) in its Fields
  // region instead: it is then drawn at the first such designed region, not under the form with a setup hint here.
  const fieldsChild = regions.get('${regionName.toLowerCase()}');
  const fieldsFilled = isValidElement<RegionProps>(fieldsChild) && (fieldsChild.props.getPConnect().getRawMetadata().children?.length ?? 0) > 0;
  let fieldsPlaced = false;
  // Properties shown in designed regions (other than the view's own field list), e.g. '@P .MealCategory'.
  const placedValues = new Set<string>();
  regions.forEach((child, regionKey) => {
    if (regionKey === '${regionName.toLowerCase()}' || !isValidElement<RegionProps>(child)) return;
    for (const item of (child.props.getPConnect().getRawMetadata().children ?? []) as { config?: { value?: unknown } }[]) if (typeof item?.config?.value === 'string') placedValues.add(item.config.value);
  });
  // Properties the template draws itself (its value settings, e.g. a conversation's questions): not drawn again below.
  try {
    const own = ((props as { getPConnect?: () => { getRawMetadata?: () => { config?: Record<string, unknown> } } }).getPConnect?.().getRawMetadata?.()?.config ?? {}) as Record<string, unknown>;
    for (const value of Object.values(own)) if (typeof value === 'string' && /^@P \\.[A-Za-z_][\\w.]*$/.test(value)) placedValues.add(value);
  } catch { /* older Pega: nothing to hide */ }
  const titledForms = new Set<unknown>();
  const moved = fieldsToMove(fieldsChild, regions, ${JSON.stringify(regions.map(region => [region.name.toLowerCase(), regionProperty(region, flatten(design.root).find(node => node.id === region.nodeId))] as const).filter(([, property]) => property))}, titledForms);
  const fromFields = (property: string): ReactNode => {
    const item = property ? moved.get(property) : undefined;
    if (!item) return undefined;
    // An embedded form takes the section's whole width (studio-moved), not one cell of the fields' row.
    return movedField(item, titledForms, property);
  };
  // A moved embedded form is drawn once, in its first region: its fields are not drawn again under the form.
  moved.forEach((item, property) => { if ((item.getPConnect().getRawMetadata() ?? {}).type === 'reference') placedValues.add(\`@P .\${property}\`); });
${inForms ? `  // A section is left out when every field in it is shown by an embedded form that is drawn in another section.
  const formPages = new Set(Array.from(moved).filter(([, item]) => (item.getPConnect().getRawMetadata() ?? {}).type === 'reference').map(([property]) => property.slice(0, property.lastIndexOf('.'))));
  const formNames = new Map<string, string>();
  moved.forEach((item, property) => {
    const page = property.slice(0, property.lastIndexOf('.')), name = formPages.has(page) ? formName(item.getPConnect()) : null;
    if (name !== null) formNames.set(page, name);
  });
  const unlessInForm = (wanted: string[][], section: ReactNode): ReactNode => wanted.every(([name, property]) => {
    const own = regions.get(name);
    return !moved.has(property) && formPages.has(property.slice(0, property.lastIndexOf('.'))) && (!isValidElement<RegionProps>(own) || own.props.getPConnect().getRawMetadata().children?.length === 0);
  }) ? null : section;
` : ''}  const renderRegion = (name: string, label: string, fallback?: ReactNode, property = ''): ReactNode => {
    const child = regions.get(name.toLowerCase());
    // Pega's additional fields take the place of an empty designed region only: a region that falls back to a designed
    // control (a field, or display content) keeps that control, so a field added before a republish still shows when
    // the saved view has no override region for it yet (seen live on 26.1, 2026-11-18).
    if (!isValidElement<RegionProps>(child) && fallback === undefined && name !== '${regionName}' && fieldsFilled && !fieldsPlaced) { fieldsPlaced = true; return renderRegion('${regionName}', 'additional fields'); }
    if (!isValidElement<RegionProps>(child)) return fromFields(property) ?? fallback ?? ${editWidget ? 'null' : "<p className='studio-slot-help' hidden>Add {label} in this region in App Studio.</p>"};
    const metadata = child.props.getPConnect().getRawMetadata();
    if (metadata.children?.length === 0) return fromFields(property) ?? fallback ?? ${editWidget ? 'null' : `(name === '${regionName}' ? null : <p className='studio-slot-help' hidden>Add {label} in this region in App Studio.</p>)`};
    // The view's own field list keeps a field that Set up (or App Studio) also placed in its designed region: draw it once,
    // in the designed place (Pega's update tool can patch the list but not remove from it). Seen live on 26.1, 2026-11-19.
    // A field the view always hides (visibility false: Set up's hidden field for a value the design only reads) is left
    // out too: drawn by the template it showed, editable (live 26.1.1, RC-13021). A field with a condition is Pega's to
    // apply (it hides it itself), so it is never decided here; both checks read the view's metadata, which never changes.
    const items = ((child.props.getPConnect() as any).getChildren?.() ?? []) as { getPConnect: () => any }[];
    const configOf = (item: { getPConnect: () => any }) => item.getPConnect().getRawMetadata()?.config ?? {};
    const valueOf = (item: { getPConnect: () => any }) => String(configOf(item).value ?? '');
    const alwaysHidden = (item: { getPConnect: () => any }) => configOf(item).visibility === false || configOf(item).visibility === 'false';
    const placedHere = (item: { getPConnect: () => any }) => name === '${regionName}' && ((valueOf(item) !== '' && placedValues.has(valueOf(item))) || Array.from(moved.keys()).some(movedProperty => showsProperty(item, movedProperty)) || coversPlacedFields(item, placedValues));
    const keep = items.filter(item => !placedHere(item) && !alwaysHidden(item));
    if (keep.length !== items.length) {
      if (readOnly || displayMode === 'DISPLAY_ONLY') return keep.length ? <DetailsRender child={child} skip={new Set(items.filter(placedHere).map(valueOf))} /> : null;
      return keep.length ? <div className='studio-extra-list'>{itemKeys(keep).map(({ item, key }) => <Fragment key={key}>{item.getPConnect().getComponent()}</Fragment>)}</div> : null;
    }
    return readOnly || displayMode === 'DISPLAY_ONLY' ? <DetailsRender child={child} /> : child;
  };
  return <Configuration theme={theme} disableDefaultFontLoading><StyledWrapper>
    ${Object.keys(documents).length ? '<StaticUtilities />' : ''}
    ${layout}
    ${details && regionPlaced ? '' : `<div className='studio-extra-fields'>{regions.has('${regionName.toLowerCase()}') && !fieldsPlaced && renderRegion('${regionName}', 'additional fields')}</div>`}
  </StyledWrapper></Configuration>;
}
export default ${key};
`;
  // The snapshot's whole-canvas picture is not part of the editable template (its own static parts come below).
  const { 'static-markup.json': _markup, 'static-markup.ts': _parts, 'static-render.tsx': _render, ...nativeFiles } = files;
  const out: Record<string, string> = {
    ...nativeFiles,
    ...Object.fromEntries(timelines.flatMap(timeline => Object.entries(timeline.files))),
    ...Object.fromEntries(fields.flatMap(field => Object.entries(field.files))),
    ...Object.fromEntries(gauges.flatMap(gauge => Object.entries(gauge.files))),
    ...Object.fromEntries(data.flatMap(entry => Object.entries(entry.files))),
    'config.json': JSON.stringify(config, null, 2),
    'index.tsx': index,
    ...(chats.length ? { 'StudioChat.tsx': STUDIO_CHAT_TSX } : {}),
    ...(widgets.length ? { 'StudioWidgets.tsx': STUDIO_WIDGETS_TSX } : {}),
    ...(frames.length ? { 'studio-frames.tsx': studioFrames(frames) } : {}),
    ...(caseLive.length ? { 'StudioCaseLive.tsx': STUDIO_CASE_LIVE_TSX } : {}),
    ...(interactive.length || clicks.length ? { 'StudioInteractive.tsx': STUDIO_INTERACTIVE_TSX } : {}),
    ...(records.length ? { 'StudioRecord.tsx': STUDIO_RECORD_TSX } : {}),
    ...(folds.length ? { 'StudioFold.tsx': STUDIO_FOLD_TSX } : {}),
    ...(ruled.length ? { 'rules.ts': STUDIO_RULES_TS } : {}),
    ...ruleFiles,
    ...(customUses.some(({ pkg }) => pkg.kind !== 'react') ? { 'StudioCustom.ts': CUSTOM_COMPONENTS_TS } : {}),
    ...(customUses.some(({ pkg }) => pkg.kind === 'react') ? { 'studio-component.ts': REACT_CONTRACT, ...Object.fromEntries(customUses.filter(({ pkg }) => pkg.kind === 'react').map(({ pkg }) => [`${reactName(pkg)}.tsx`, pkg.code ?? ''])) } : {}),
    ...(Object.keys(documents).length ? { 'static-markup.json': JSON.stringify(documents) } : {}),
    ...(staticImports.length || gauges.length ? { 'static-markup.ts': staticMarkupFile(documents), 'static-render.tsx': STATIC_RENDER_TSX } : {}),
    ...(liveCharts.length ? { 'chart-renderer.ts': CHART_TS } : {}),
    'BINDINGS.json': JSON.stringify(regions, null, 2),
    'TIMELINES.json': JSON.stringify(timelines.map(timeline => ({ nodeId: timeline.nodeId, properties: timeline.propNames })), null, 2),
    'FIELDS.json': JSON.stringify(fields.map(field => ({ nodeId: field.nodeId, properties: field.propNames, defaults: field.defaults })), null, 2),
    'GAUGES.json': JSON.stringify(gauges.map(gauge => ({ nodeId: gauge.nodeId, properties: gauge.propNames })), null, 2),
    'DATA.json': JSON.stringify(data.map(entry => ({ nodeId: entry.nodeId, properties: entry.propNames })), null, 2),
    'SETUP.txt': [
      'Select this FORM template in your Pega view. Save a copy of the view before changing templates.',
      'Supported Studio fields render directly. Their property pickers default to the bound Studio properties; check them in the template settings.',
      'Default property references derive from Studio property settings; properties must already exist in your case class.',
      'Dropdowns use Studio fixed choices unless a list data page is configured in the template settings.',
      'Configure dropdown key/label mappings and literal JSON parameters; failed data sources show errors, not sample options.',
      'Sliders bind one numeric property; dual ranges require separate lower/upper numeric properties.',
      'Optional native override regions preserve fields already configured in older views. Nonempty overrides replace the designed control.',
      'Remove an override item only when you want to use the directly rendered Studio control instead.',
      'Unsupported fields (including attachments) and data visuals still need native content in their named regions.',
      'Timelines are embedded directly: configure their list data page, JSON parameters and property mappings in the template settings.',
      'The separately published timeline Widget is optional for widget-capable PAGE/CASE views, not FORM field pickers.',
      'Select custom field presentation through the property control/component selector where supported.',
      'Existing Fields content stays in Additional fields.',
      'Region names use node IDs and stay stable across renames/reordering. Deleting/recreating a node creates a new region.',
      'Free placement stacks on narrow screens. Native Pega field heights may differ from canvas samples; allow room for validation.',
      'Static decorative content is not data-bound; it is drawn in the page (no frames, no inline styles), so it works under Pega\'s strict content security policy.',
      'This package does not create case properties, data pages, views or case steps automatically.',
      'Republished but the old version still shows? Pega keeps the component ?v= stamp: hard-reload with the browser cache disabled or open a fresh Pega session. If it persists, save the application rule again and clear the Constellation caches in Dev Studio.',
      '"Component not found" after publishing: check the ruleset version is unlocked and in the application stack, and that the component is enabled for the application (application definition, UI components).',
    ].join('\n'),
    'styles.ts': files['styles.ts'].replace(/\n`?\);\s*$/, '') + `
  .studio-upload { display: grid; gap: 8px; padding: 16px; border: 1px dashed currentColor; border-radius: 12px; }
  .studio-rule-problem { margin: 4px 0 0; font-size: 0.875em; color: #b91c1c; }
  .studio-rule-warning { margin: 4px 0 0; font-size: 0.875em; color: #a14a07; }
  .studio-native-card { background: ${palette.card}; color: ${palette.cardFg}; border: 1px solid ${palette.border}; border-radius: ${design.theme.radius}px; }
  .studio-native-frame { border: 0 !important; background: transparent !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; }
  .studio-native-free > * { box-sizing: border-box; }
  .studio-native-slot { min-height: 64px; }
  .studio-slot-help { padding: 0.75rem; border: 1px dashed currentColor; font-size: 0.875rem; }
  .studio-native-field:not(:has(> :not(.studio-slot-help[hidden]))), .studio-native-group:not(:has(> :not(.studio-slot-help[hidden]))) { display: contents; }
  .studio-native-content h2:where(:not(.studio-native-custom *)), .studio-native-content p:where(:not(.studio-native-custom *)) { margin: 0; }
  /* The design's section heading right before an embedded form that Pega titles with the same words. */
  .studio-native-content:has(> h2):is(:has(+ .studio-moved-titled), :has(+ * .studio-moved-titled)) { display: none; }
${hasLevels(flatten(design.root)) ? `  /* Headings with a level are Pega's own Text: the size comes from the application's theme, never from the kit's scale. */
  .studio-native-content .studio-level { margin: 0; color: inherit; zoom: 1 !important; }
  .studio-native-content:has(> :is(h3, h4)):is(:has(+ .studio-moved-titled), :has(+ * .studio-moved-titled)) { display: none; }
` : ''}  .studio-native-badge { border-radius: 1rem; padding: 0.25rem 0.75rem; background: rgba(0,0,0,0.06); }
  .studio-extra-fields { margin-top: 1rem; }
  /* Not the width limit of the field it takes the place of: Pega's form goes back to one column in a narrow place. */
  .studio-native-card:not(:has(.studio-native-card)):has(.studio-moved-whole:empty) { display: none !important; }
  *:has(> .studio-moved) { grid-column: 1 / -1; max-width: none !important; }
  /* Pega's additional fields: the whole region (its fields are direct children) or the ones not placed (the list). */
  .studio-extra-fields, .studio-extra-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  .studio-extra-fields > *, .studio-extra-list > * { min-width: 0; max-width: 100%; width: 100% !important; }
  @media(max-width: 640px) {
    .studio-native-free { display: flex; flex-direction: column; min-height: 0 !important; gap: 1rem; }
    .studio-native-free > * { position: static !important; width: 100% !important; }
    .studio-native-row { grid-template-columns: minmax(0, 1fr) !important; }
  }
${records.length ? RECORD_CSS.trim().split('\n').map(line => `  ${line}`).join('\n') : ''}
${boxRules(boxes)}\`);
`,
  };
  if (!details) return out;
  const { 'DefaultForm.svg': icon, ...rest } = out;
  return {
    ...rest,
    'OneColumnDetails.svg': icon,
    'SETUP.txt': [
      'Read-only display: choose this template for a Details view (for example on the case page). Save a copy of the view before changing templates.',
      'Every field shows the value of its case property, with the label beside it; nothing is entered or saved here.',
      'Each field\'s property setting defaults to the property bound in the studio; check them in the template settings.',
      'Region A holds the view\'s own content (fields and views Pega draws itself, such as attachments, rich text or references).',
      'Display components (charts, tables, cards) are drawn as designed; data-bound ones read their data page.',
      'Placement in a Details view is not yet verified on a live Pega server.',
      'This package does not create case properties, data pages or views automatically.',
    ].join('\n'),
  };
}

/**
 * A Constellation FORM template (DX Component) styled with the design's theme. Its config.json makes it
 * selectable as a view template in App Studio; fields come from the view (content picker), not the canvas.
 */
/** Snapshot frames cannot measure themselves (sandboxed, no scripts): a fitting default height per kind. */
export const staticHeight = (kind: string) => ({ alert: 96, metric: 120, avatar: 72, progress: 72, stat: 150, rating: 80, breadcrumb: 48, pagination: 56, tags: 80, skeleton: 120, search: 64 } as Record<string, number>)[kind] ?? 240;
export function exportFormTemplate(design: Design, colors: Record<string, string>, options: TemplateOptions): Record<string, string> {
  design = classicDesign(design);
  const build = (palette: Record<string, string>) => withShadowStyles(withDesignStyle(exportFormTemplateRaw(design, palette, options), [styleCss(design.theme.style, palette, templateHooks), usesInteraction(design.root) ? INTERACTION_CSS : '', flatten(design.root).some(item => foldOf(item, design.root)) ? FOLD_CSS : ''].filter(Boolean).join('\n')));
  // Published with the design's own colours: colours that would not read in Pega's light or dark mode are published
  // as their nearest readable shade (readable-colours.ts); without a wrapper to carry the mode, the theme look instead.
  if (options.look === 'design') return generateReadable(colors, templateReadablePlan(design, colors, options), build) ?? followAppTheme(build(colors), colors, design);
  const files = build(colors);
  return options.look === 'theme' ? followAppTheme(files, colors, design) : files;
}
/** The colours a form template published with the design's own colours corrects (it paints the design's card; with
 *  Pega fields, Pega's own field text sits on that card). */
export function templateReadablePlan(design: Design, colors: Record<string, string>, options: Pick<TemplateOptions, 'mode'>): ReadablePlan {
  return readablePlan(colors, { context: 'card', pegaFields: options.mode === 'pega', keep: keptColoursOf(design) });
}
/** Appends the design style to the template's styled-components wrapper (styles.ts), nested under "&". */
export function withDesignStyle(files: Record<string, string>, css: string): Record<string, string> {
  const styles = files['styles.ts'];
  if (!css || !styles) return files;
  const end = styles.lastIndexOf('`);');
  if (end < 0) return files;
  const safe = css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return { ...files, 'styles.ts': `${styles.slice(0, end)}\n  /* Design style (Formfetti) */\n${safe}\n${styles.slice(end)}` };
}
function exportFormTemplateRaw(design: Design, colors: Record<string, string>, options: TemplateOptions): Record<string, string> {
  parseDesign(design);
  const key = templateKey(options);
  const [organization, library, name] = key.split('_');
  const columns = Math.min(3, Math.max(1, Math.round(options.columns) || 1));
  const nodes = flatten(design.root);
  const heading = nodes.find(item => item.kind === 'heading');
  const intro = nodes.find(item => item.kind === 'text');
  const c = cosmosColors(colors);
  const radius = Math.max(0, Math.min(24, design.theme.radius));
  const canvasHtml = blueprintFiles(design, false)['template.html'];
  // The whole design as one static part, drawn in the page (no frame; src/pega-static.ts).
  const canvasPart = staticPart('canvas', `<fieldset class="studio-sample" disabled aria-label="Studio design preview; sample content, not connected to Pega">${canvasHtml}</fieldset>`,
    `${themeCss(design.theme, ':root', '--sc-')}body{margin:0;background:transparent;font-family:system-ui,sans-serif}fieldset.studio-sample{border:0;margin:0;padding:0;min-width:0}fieldset.studio-sample:disabled{opacity:1}.studio-sample input:disabled,.studio-sample select:disabled,.studio-sample textarea:disabled{opacity:1;color:inherit}.studio-sample button:disabled{opacity:1}.studio-layout{color:var(--sc-foreground);background:var(--sc-background)}.studio-layout .studio-card{background:var(--sc-card);color:var(--sc-card-foreground);border-color:var(--sc-border)}`);
  const theme = cosmosTheme(colors, radius, fontStacks[normalizeStyle(design.theme.style).font]);
  const config = {
    name: key, label: options.label.trim() || name, description: `${design.description || design.name} (Formfetti)`,
    organization, version: '1.0.0', library, componentKey: key, type: 'Template', subtype: 'FORM',
    icon: 'DefaultForm.svg',
    properties: [
      { format: 'SELECT', name: 'NumCols', label: 'Number of columns', defaultValue: String(columns), source: [{ key: '1', value: 'One' }, { key: '2', value: 'Two' }, { key: '3', value: 'Three' }] },
      { format: 'TEXT', name: 'heading', label: 'Heading', defaultValue: heading?.text ?? '' },
      { format: 'TEXT', name: 'intro', label: 'Introduction', defaultValue: intro?.text ?? '' },
      { format: 'INSTRUCTIONS' },
      { name: 'Fields', label: 'Fields', format: 'CONTENTPICKER', allowCreatingGroup: true },
    ],
  };
  const index = `import { Configuration, Grid, Flex, FieldGroup } from '@pega/cosmos-react-core';
import type { PConnFieldProps } from './PConnProps';
import './create-nonce';
import DetailsRender from './DetailsRender';
import StyledWrapper from './styles';
import { StaticPart, StaticUtilities } from './static-render';

// Generated by Formfetti from "${commentText(design.name)}". Colours come from the studio theme.
const theme = ${JSON.stringify(theme, null, 2)};
interface ${key}Props extends PConnFieldProps {
  showLabel: boolean;
  NumCols: string;
  heading?: string;
  intro?: string;
  children: any;
}

/** The snapshot's words stay as designed (it is sample content). */
const same = (text: string): string => text;

/** The design draws its own heading or introduction: the view's label is not repeated above it. */
const designedHeading: boolean = ${Boolean(heading || intro)};

function ${key}(props: ${key}Props) {
  const { children = [], NumCols = '${columns}', label, showLabel, heading, intro, getPConnect, readOnly, displayMode } = props;
  const propsToUse = { label, showLabel, ...getPConnect().getInheritedProps() };
  const nCols = parseInt(NumCols, 10) || ${columns};
  const title = heading || (propsToUse.showLabel ? propsToUse.label : '');
  const header = !designedHeading && (title || intro) ? (
    <header className='studio-form-header'>
      {title && <h2>{title}</h2>}
      {intro && <p>{intro}</p>}
    </header>
  ) : null;
  const canvas = <><StaticUtilities /><StaticPart id='canvas' label='Studio design (sample content)' t={same} /></>;

  if (readOnly === true || displayMode === 'DISPLAY_ONLY') {
    return (
      <Configuration theme={theme} disableDefaultFontLoading>
        <StyledWrapper>
          {header}
          {canvas}
          <FieldGroup name=''>
            <Grid container={{ cols: 'repeat(1, 1fr)', gap: 2 }}>
              {children.map((child: any, i: number) => (
                // @ts-ignore
                <Flex container={{ direction: 'column', alignItems: 'normal', colGap: 1, rowGap: 1.5 }} key={\`r-\${i + 1}\`}>
                  <DetailsRender child={child} />
                </Flex>
              ))}
            </Grid>
          </FieldGroup>
        </StyledWrapper>
      </Configuration>
    );
  }
  return (
    <Configuration theme={theme} disableDefaultFontLoading>
      <StyledWrapper>
        {header}
        {canvas}
        <FieldGroup name=''>
          <Grid container={{ cols: \`repeat(auto-fill, minmax(min(100%, max(${MIN_COLUMN}px, calc((100% - (\${nCols} - 1) * 1rem) / \${nCols} - 0.5px))), 1fr))\`, gap: 2 }}>{children}</Grid>
        </FieldGroup>
      </StyledWrapper>
    </Configuration>
  );
}

export default ${key};
`;
  const styles = `import styled, { css } from 'styled-components';

export default styled.div(() => css\`
  /* No frame of its own: the template sits in Pega's assignment card, which is the screen's frame. */
  color: ${c.cardFg};

  .studio-form-header { margin-bottom: 1.25rem; }
  .studio-form-header h2 { margin: 0 0 0.25rem; font-size: 1.25rem; font-weight: 600; color: ${c.cardFg}; }
  .studio-form-header p { margin: 0; color: ${c.muted}; }

  /* Pega writes the label of a date, time, phone or radio field as a span in a fieldset. */
  label:where(:not(.studio-native-custom *)), fieldset span[id$='-label']:where(:not(.studio-native-custom *)) { color: ${c.cardFg}; font-weight: 500; }
  :is(input, select, textarea):where(:not(.studio-native-custom *)) { border-color: ${c.input}; border-radius: ${radius}px; }
  :is(input, select, textarea):focus:where(:not(.studio-native-custom *)) { outline: 2px solid ${c.ring}; outline-offset: 1px; }
\`);
`;
  const files = {
    'config.json': JSON.stringify(config, null, 2),
    'index.tsx': index,
    'styles.ts': styles,
    'static-markup.json': JSON.stringify({ canvas: canvasPart }),
    'static-markup.ts': staticMarkupFile({ canvas: canvasPart }),
    'static-render.tsx': STATIC_RENDER_TSX,
    'create-nonce.ts': `// @ts-ignore
if (window?.__webpack_nonce__) {
  // @ts-ignore
  __webpack_nonce__ = window.__webpack_nonce__;
}
`,
    'PConnProps.d.ts': `import { PConnect } from '@pega/pcore-pconnect-typedefs';

export interface PConnProps {
  getPConnect: () => typeof PConnect;
}

export interface PConnFieldProps extends PConnProps {
  label: string;
  required: boolean;
  disabled: boolean;
  value: any;
  validatemessage: string;
  status?: string;
  onChange?: any;
  onBlur?: any;
  readOnly: boolean;
  testId: string;
  helperText: string;
  displayMode?: string;
  hideLabel: boolean;
  placeholder?: string;
  fieldMetadata?: any;
  additionalProps?: any;
}
`,
    'DetailsRender.tsx': `import { Fragment, ReactElement } from 'react';
import styled from 'styled-components';
import { FieldValueList } from '@pega/cosmos-react-core';

// Pega's scaffold set the gap inline; a styled list does the same without an inline style (strict CSP).
const FieldList = styled(FieldValueList)\`
  column-gap: 0;
\`;

interface DetailsRenderProps {
  children?: never;
  child: NonNullable<ReactElement>;
  /** Field values ('@P .Prop') already drawn elsewhere by the template: left out here. */
  skip?: Set<string>;
}

const DetailsRender = ({ child, skip }: DetailsRenderProps) => {
  // @ts-ignore
  const kids = child.props.getPConnect().getChildren();
  const items: ReactElement[] = [];
  Object.values(kids).forEach((value: any) => {
    const pConn = value.getPConnect();
    const { type, config } = pConn.getRawMetadata();
    if (skip && typeof config?.value === 'string' && skip.has(config.value)) return;
    // A field the view always hides is not shown in the read-only display either.
    if (config?.visibility === false || config?.visibility === 'false') return;
    const { hideLabel, variant, testId, label } = pConn.resolveConfigProps(pConn.getConfigProps());
    const key = String(items.length);
    if (type === 'reference') {
      items.push(pConn.getComponent());
      return;
    }
    items.push(
      <Fragment key={key}>
        <FieldList
          variant={hideLabel ? 'stacked' : variant}
          data-testid={testId}
          fields={[{ id: '1', name: hideLabel ? '' : label, value: <Fragment>{pConn.getComponent()}</Fragment> }]}
        />
      </Fragment>
    );
  });
  return <>{items}</>;
};

export default DetailsRender;
`,
    'DefaultForm.svg': FORM_ICON,
  };
  return options.mode === 'snapshot' ? files : editableFormFiles(design, options, files, theme, c, colors);
}
