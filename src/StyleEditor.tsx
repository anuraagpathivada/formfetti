// Look panel editors (src/style.ts): Type & shape, Effects and Components, each as collapsible groups.
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { GRADIENT_ANGLES, fontWeights, backdrops, buttonShapes, densities, fontStacks, formatGradient, systemFonts, webFontIds, webFonts, gradientStops, gradients, inputStyles, motions, neutralStyle, normalizeStyle, parseGradient, styleLabels, surfaces } from './style';
import type { ComponentStyles, NodeGradient, StyleSettings } from './style';
import { colourTokens, componentLimits, headingSize, normalizeComponents, spaceSteps } from './style';
import { Group } from './SectionHead';

const HEX = /^#[0-9a-f]{6}$/i;

function Choice<K extends keyof typeof styleLabels>({ label, field, options, style, set, hint }: { label: string; field: K; options: readonly string[]; style: StyleSettings; set: (patch: Partial<StyleSettings>) => void; hint?: string }) {
  const labels = styleLabels[field] as Record<string, string>;
  return <div className="style-choice">
    <span className="style-choice-label">{label}{hint && <small>{hint}</small>}</span>
    <div className="segmented-control style-segments" role="radiogroup" aria-label={label}>
      {options.map(option => <button key={option} role="radio" aria-checked={style[field] === option} className={style[field] === option ? 'active' : ''} onClick={() => set({ [field]: option } as Partial<StyleSettings>)}>{labels[option]}</button>)}
    </div>
  </div>;
}

/** Every web font, so the picker shows each name in its own face (loaded only while the Style panel is open). */
const ALL_FONTS_HREF = `https://fonts.googleapis.com/css2?${webFontIds.map(id => `family=${webFonts[id].family.replace(/ /g, '+')}:wght@${fontWeights(id).join(';')}`).join('&')}&display=swap`;

function FontPicker<T extends string>({ label, value, onChange, hint, body }: { label: string; value: T; onChange: (value: T) => void; hint: string; body?: boolean }) {
  const labels = styleLabels.font as Record<string, string>;
  const id = `font-${label.toLowerCase()}`;
  const stack = (font: string) => fontStacks[font as keyof typeof fontStacks] || 'system-ui, sans-serif';
  return <div className="style-choice">
    <label className="style-choice-label" htmlFor={id}>{label}<small>{hint}</small></label>
    <select id={id} className="font-picker" value={value} style={{ fontFamily: value === 'body' ? undefined : stack(value) }} onChange={event => onChange(event.target.value as T)}>
      {body && <option value="body">Same as the body font</option>}
      <optgroup label="System fonts (nothing downloaded)">{systemFonts.map(font => <option key={font} value={font} style={{ fontFamily: stack(font) }}>{labels[font]}</option>)}</optgroup>
      <optgroup label="Web fonts (open licence)">{webFontIds.map(font => <option key={font} value={font} style={{ fontFamily: stack(font) }}>{labels[font]}{webFonts[font].note ? ` · ${webFonts[font].note}` : ''}</option>)}</optgroup>
    </select>
    {value !== 'body' && <p className="font-sample" style={{ fontFamily: stack(value) }}>The quick brown fox jumps over the lazy dog 0123456789</p>}
  </div>;
}

/** Component styles: per-type sizes and colours. Blank = the theme's default; colours are theme tokens or fixed. */
const componentParts: { part: keyof ComponentStyles; title: string; where: string; numbers: [string, string, string?][]; colours: [string, string][]; flags?: [string, string][]; shadow?: boolean }[] = [
  { part: 'button', title: 'Buttons', where: 'Canvas, Preview, exports, Run in Pega and published templates. Pega’s own action buttons keep Pega’s theme.', numbers: [['height', 'Height', 'px'], ['minWidth', 'Minimum width', 'px'], ['paddingX', 'Side padding', 'px'], ['radius', 'Corner radius', 'px'], ['weight', 'Font weight']], colours: [['primary', 'Primary colour'], ['primaryText', 'Primary text']], flags: [['uppercase', 'Uppercase']] },
  { part: 'input', title: 'Inputs', where: 'Every target; in Pega’s own views (Run in Pega) the outlined fields.', numbers: [['height', 'Height', 'px'], ['radius', 'Corner radius', 'px'], ['borderWidth', 'Border width', 'px']], colours: [['border', 'Border'], ['background', 'Background'], ['focus', 'Focus ring']] },
  { part: 'slider', title: 'Sliders', where: 'Canvas, exports and Run in Pega. Published templates take the track height and fill colour (not the thumb); the Constellation preview takes the fill colour.', numbers: [['track', 'Track height', 'px'], ['thumb', 'Thumb size', 'px']], colours: [['trackColour', 'Track'], ['fill', 'Fill'], ['thumbColour', 'Thumb']] },
  { part: 'card', title: 'Cards', where: 'Every target.', numbers: [['padding', 'Padding', 'px'], ['radius', 'Corner radius', 'px']], colours: [['border', 'Border'], ['background', 'Background']], shadow: true },
  { part: 'heading', title: 'Headings', where: 'Every target (the font is under Font above).', numbers: [['weight', 'Font weight'], ['scale', 'Size', '%']], colours: [['colour', 'Colour']] },
  { part: 'badge', title: 'Badges', where: 'Canvas, exports, Run in Pega, published templates.', numbers: [['radius', 'Corner radius', 'px'], ['weight', 'Font weight']], colours: [], flags: [['uppercase', 'Uppercase']] },
];

function ColourRefField({ label, value, colors, onChange }: { label: string; value: string | undefined; colors: Record<string, string>; onChange: (value: string | undefined) => void }) {
  const custom = !!value && HEX.test(value);
  return <label className="field-label">{label}
    <div className="field-row component-colour">
      <span className="component-swatch" style={{ background: value ? (custom ? value : colors[value]) : 'transparent' }} aria-hidden="true" />
      <select value={custom ? 'custom' : value ?? ''} onChange={event => onChange(event.target.value === '' ? undefined : event.target.value === 'custom' ? (custom ? value : '#4f46e5') : event.target.value)}>
        <option value="">Theme default</option>
        {colourTokens.map(token => <option key={token} value={token}>Theme: {token}</option>)}
        <option value="custom">Fixed colour…</option>
      </select>
      {custom && <input type="color" value={value} onChange={event => onChange(event.target.value)} aria-label={`${label} colour`} />}
    </div>
  </label>;
}

/** A number typed freely (a draft while it is out of range); saved once it is valid, reset on leaving the box. */
function NumberSetting({ label, value, min, max, step, onChange }: { label: string; value: number | undefined; min: number; max: number; step: number; onChange: (value: number | undefined) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? '' : String(value));
  const valid = (text: string) => text === '' || (Number.isFinite(Number(text)) && Number(text) >= min && Number(text) <= max);
  return <label className="field-label">{label}
    <input type="number" inputMode="numeric" min={min} max={max} step={step} placeholder="Theme" value={shown} aria-invalid={draft !== null && !valid(draft)}
      onChange={event => { const text = event.target.value; setDraft(text); if (valid(text)) onChange(text === '' ? undefined : Number(text)); }}
      onBlur={() => setDraft(null)} />
    {draft !== null && !valid(draft) && <small className="field-help">{min}–{max}</small>}
  </label>;
}

/** Look → Components: one collapsible group per component type (sizes and colours for the whole design). */
export function ComponentsEditor({ value, colors, onChange }: { value: StyleSettings | undefined; colors: Record<string, string>; onChange: (style: StyleSettings) => void }) {
  const style = normalizeStyle(value);
  const components = style.components;
  const set = (next: ComponentStyles) => onChange({ ...style, components: next });
  const update = (part: keyof ComponentStyles, key: string, next: unknown) => {
    const current = { ...(components[part] ?? {}) } as Record<string, unknown>;
    if (next === undefined || next === '' || next === false) delete current[key]; else current[key] = next;
    set(normalizeComponents({ ...components, [part]: current }));
  };
  return <div className="look-groups">
    <h4 className="look-subhead">Component styles<small>Per component type for the whole screen. Blank follows the theme.</small></h4>
    {componentParts.map(({ part, title, where, numbers, colours, flags, shadow }) => {
      const current = (components[part] ?? {}) as Record<string, unknown>;
      const limits = componentLimits[part] as Record<string, readonly [number, number]>;
      const count = Object.keys(current).length;
      return <Group key={part} id={`component-${part}`} title={title} summary={count ? `${count} set` : 'Theme'}>
        <p className="field-help">{where}</p>
        <div className="component-style-grid">
          {numbers.map(([key, label, unit]) => <NumberSetting key={key} label={`${label}${unit ? ` (${unit})` : ''}`} value={current[key] as number | undefined} min={limits[key][0]} max={limits[key][1]} step={key === 'weight' ? 100 : 1} onChange={next => update(part, key, next)} />)}
          {colours.map(([key, label]) => <ColourRefField key={key} label={label} value={current[key] as string | undefined} colors={colors} onChange={next => update(part, key, next)} />)}
          {shadow && <label className="field-label">Shadow<select value={(current.shadow as string) ?? ''} onChange={event => update(part, 'shadow', event.target.value || undefined)}><option value="">Theme default</option><option value="none">None</option><option value="soft">Soft</option><option value="strong">Strong</option></select></label>}
        </div>
        {flags?.map(([key, label]) => <label key={key} className="check-label"><input type="checkbox" checked={current[key] === true} onChange={event => update(part, key, event.target.checked)} />{label}</label>)}
        {count > 0 && <button className="reset-size" onClick={() => set(normalizeComponents({ ...components, [part]: {} }))}><RotateCcw size={13} />Reset {title.toLowerCase()}</button>}
      </Group>;
    })}
  </div>;
}

const fontName = (font: string) => (styleLabels.font as Record<string, string>)[font] ?? font;

/** Look → Type & shape: typography, spacing and control shapes. */
const RATIOS = [[110, 'Minor second · 1.1'], [120, 'Minor third · 1.2'], [125, 'Major third · 1.25'], [133, 'Perfect fourth · 1.333'], [150, 'Perfect fifth · 1.5']] as const;
const LINE_HEIGHTS = [[130, 'Tight · 1.3'], [145, 'Snug · 1.45'], [150, 'Normal · 1.5'], [160, 'Relaxed · 1.6'], [175, 'Loose · 1.75']] as const;

export function TypeShapeEditor({ value, radius, onRadius, onChange, part, offGrid = 0, onSnap }: { value: StyleSettings | undefined; radius: number; onRadius: (radius: number) => void; onChange: (style: StyleSettings) => void; part: 'type' | 'shape'; offGrid?: number; onSnap?: (unit: number) => void }) {
  const style = normalizeStyle(value);
  const set = (patch: Partial<StyleSettings>) => onChange({ ...style, ...patch });
  const type = style.components.type ?? {};
  const unit = style.components.space?.unit;
  const setType = (patch: Partial<NonNullable<ComponentStyles['type']>>) => { const next = { ...type, ...patch }; for (const key of Object.keys(next) as (keyof typeof next)[]) if (next[key] === undefined) delete next[key]; set({ components: normalizeComponents({ ...style.components, type: next }) }); };
  const setUnit = (next: number | undefined) => set({ components: normalizeComponents({ ...style.components, space: next ? { unit: next } : {} }) });
  const base = type.base ?? 16, ratio = (type.ratio ?? 125) / 100;
  const headingStack = fontStacks[(style.headingFont === 'body' ? style.font : style.headingFont) as keyof typeof fontStacks] || undefined;
  return <div className="look-groups">
    {part === 'type' && <><link rel="stylesheet" href={ALL_FONTS_HREF} />
    <Group id="look-type" title="Typography" summary={`${fontName(style.font)}${style.headingFont !== 'body' ? ` · ${fontName(style.headingFont)}` : ''}`} closedByDefault={false}>
      <FontPicker label="Body" value={style.font} onChange={font => set({ font })} hint="Text, labels and buttons" />
      <FontPicker label="Headings" value={style.headingFont} onChange={headingFont => set({ headingFont })} hint="Same as the body font, or a different one" body />
      <p className="field-help">Heading weight and colour: Style → Component styles → Headings.</p>
    </Group>
    <Group id="look-type-scale" title="Type scale" summary={type.base || type.ratio ? `${base}px · ×${ratio}` : 'Theme'} closedByDefault={false}>
      <div className="component-style-grid">
        <NumberSetting label="Body size (px)" value={type.base} min={12} max={20} step={1} onChange={next => setType({ base: next })} />
        <label className="field-label">Line height<select value={type.lineHeight ?? ''} onChange={event => setType({ lineHeight: event.target.value ? Number(event.target.value) : undefined })}><option value="">Theme</option>{LINE_HEIGHTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <label className="field-label">Scale between heading levels<select value={type.ratio ?? ''} onChange={event => setType({ ratio: event.target.value ? Number(event.target.value) : undefined })}><option value="">Theme</option>{RATIOS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {(type.base || type.ratio) && <ol className="type-ramp" aria-label="Sizes in this scale">
        {(['H1', 'H2', 'H3', 'H4'] as const).map((tag, index) => <li key={tag}><span>{tag}</span><b style={{ fontSize: Math.min(headingSize(base, ratio, 4 - index), 26), fontFamily: headingStack }}>Heading</b><small>{headingSize(base, ratio, 4 - index)}px</small></li>)}
        <li><span>Body</span><b style={{ fontSize: base, fontWeight: 400, fontFamily: fontStacks[style.font as keyof typeof fontStacks] || undefined }}>Body text</b><small>{base}px</small></li>
      </ol>}
      <p className="field-help">Applies to text and headings in every target; Pega's own controls keep Pega's sizes.</p>
    </Group></>}
    {part === 'shape' && <><Group id="look-spacing" title="Spacing" summary={`${styleLabels.density[style.density]}${unit ? ` · ${unit}px grid` : ''}`}>
      <Choice label="Density" field="density" options={densities} style={style} set={set} hint="Height and padding of fields and buttons" />
      <label className="field-label">Spacing grid<select value={unit ?? ''} onChange={event => setUnit(event.target.value ? Number(event.target.value) : undefined)}><option value="">None</option><option value="4">4 px</option><option value="8">8 px</option></select></label>
      {unit ? <>
        <p className="field-help">Steps: {spaceSteps(unit).join(' · ')} px. Padding, gaps and the space above and below components snap to these when a kit is applied.</p>
        {onSnap && <button className="button secondary small" disabled={!offGrid} onClick={() => onSnap(unit)}>{offGrid ? `Snap ${offGrid} value${offGrid === 1 ? '' : 's'} to the grid` : 'Everything is on the grid'}</button>}
      </> : null}
    </Group>
    <Group id="look-shape" title="Shape" summary={`${radius}px · ${styleLabels.inputStyle[style.inputStyle]} · ${styleLabels.buttonShape[style.buttonShape]}`}>
      <label className="field-label">Corner radius: {radius}px<input type="range" min={0} max={24} value={radius} onChange={event => onRadius(Number(event.target.value))} /></label>
      <Choice label="Inputs" field="inputStyle" options={inputStyles} style={style} set={set} />
      <Choice label="Buttons" field="buttonShape" options={buttonShapes} style={style} set={set} />
    </Group></>}
  </div>;
}

/** Look → Effects: surfaces, background, gradient and motion. */
export function EffectsEditor({ value, colors, onChange }: { value: StyleSettings | undefined; colors: Record<string, string>; onChange: (style: StyleSettings) => void }) {
  const style = normalizeStyle(value);
  const set = (patch: Partial<StyleSettings>) => onChange({ ...style, ...patch });
  const usesGradient = style.backdrop !== 'plain' || style.gradientButtons || style.gradientAccent;
  return <div className="look-groups">
    <Group id="look-surfaces" title="Surfaces" summary={styleLabels.surface[style.surface]} closedByDefault={false}>
      <Choice label="Cards and panels" field="surface" options={surfaces} style={style} set={set} />
    </Group>
    <Group id="look-background" title="Background and gradient" summary={`${styleLabels.backdrop[style.backdrop]}${usesGradient ? ` · ${styleLabels.gradient[style.gradient]}` : ''}`}>
      <Choice label="Page background" field="backdrop" options={backdrops} style={style} set={set} />
      <div className="style-choice">
        <span className="style-choice-label">Gradient</span>
        <div className="gradient-swatches" role="radiogroup" aria-label="Gradient">
          {gradients.map(gradient => { const [from, to] = gradientStops({ ...style, gradient }, colors); return <button key={gradient} role="radio" aria-checked={style.gradient === gradient} className={style.gradient === gradient ? 'active' : ''} title={styleLabels.gradient[gradient]} onClick={() => set({ gradient })}><i style={{ background: `linear-gradient(135deg, ${from}, ${to})` }} /><span>{styleLabels.gradient[gradient]}</span></button>; })}
        </div>
        {style.gradient === 'custom' && <div className="field-row">
          {(['gradientFrom', 'gradientTo'] as const).map((key, index) => { const current = style[key] || gradientStops(style, colors)[index]; return <label key={key} className="field-label">{index ? 'To' : 'From'}<div className="color-field"><input type="color" value={current} onChange={event => set({ [key]: event.target.value })} aria-label={`Gradient ${index ? 'end' : 'start'} colour`} /><input key={current} defaultValue={current} maxLength={7} onChange={event => { if (HEX.test(event.target.value)) set({ [key]: event.target.value }); }} aria-label={`Gradient ${index ? 'end' : 'start'} hex`} /></div></label>; })}
        </div>}
        <label className="check-label"><input type="checkbox" checked={style.gradientButtons} onChange={event => set({ gradientButtons: event.target.checked })} />Gradient primary buttons</label>
        <label className="check-label"><input type="checkbox" checked={style.gradientAccent} onChange={event => set({ gradientAccent: event.target.checked })} />Gradient accent on cards</label>
        {!usesGradient && <small className="field-help">Pick a gradient background, buttons or accent to use it.</small>}
      </div>
    </Group>
    <Group id="look-motion" title="Motion" summary={styleLabels.motion[style.motion]}>
      <Choice label="Transitions and entrances" field="motion" options={motions} style={style} set={set} hint="Plays in Preview" />
    </Group>
    <button className="reset-size look-reset" onClick={() => onChange({ ...style, motion: neutralStyle.motion, surface: neutralStyle.surface, backdrop: neutralStyle.backdrop, gradient: neutralStyle.gradient, gradientButtons: false, gradientAccent: false })} title="No effects"><RotateCcw size={13} />No effects</button>
  </div>;
}

/** Properties → Colours → Gradient: a background gradient for one component (presets, custom stops, direction). */
export function GradientField({ value, colors, onChange }: { value: string | undefined; colors: Record<string, string>; onChange: (value: string) => void }) {
  const current = parseGradient(value);
  const neutral = normalizeStyle(undefined);
  const presets = gradients.filter(gradient => gradient !== 'custom').map(gradient => { const [from, to] = gradientStops({ ...neutral, gradient }, colors); return { gradient, from, to }; });
  const set = (patch: Partial<NodeGradient>) => onChange(formatGradient({ from: current?.from ?? presets[0].from, to: current?.to ?? presets[0].to, angle: current?.angle ?? 135, ...patch }));
  return <div className="style-choice gradient-field">
    <span className="style-choice-label">Gradient<small>Drawn over the background colour</small></span>
    <div className="gradient-swatches" role="radiogroup" aria-label="Gradient">
      <button role="radio" aria-checked={!current} className={!current ? 'active' : ''} onClick={() => onChange('')}><i className="gradient-none" /><span>None</span></button>
      {presets.map(preset => { const active = !!current && current.from === preset.from.toLowerCase() && current.to === preset.to.toLowerCase(); return <button key={preset.gradient} role="radio" aria-checked={active} className={active ? 'active' : ''} title={styleLabels.gradient[preset.gradient]} onClick={() => set({ from: preset.from.toLowerCase(), to: preset.to.toLowerCase() })}><i style={{ background: `linear-gradient(135deg, ${preset.from}, ${preset.to})` }} /><span>{styleLabels.gradient[preset.gradient]}</span></button>; })}
    </div>
    {current && <>
      <div className="field-row">
        {(['from', 'to'] as const).map(key => <label key={key} className="field-label">{key === 'from' ? 'From' : 'To'}<div className="color-field"><input type="color" value={current[key]} onChange={event => set({ [key]: event.target.value })} aria-label={`Gradient ${key === 'from' ? 'start' : 'end'} colour`} /><input key={current[key]} defaultValue={current[key]} maxLength={7} onChange={event => { if (HEX.test(event.target.value)) set({ [key]: event.target.value.toLowerCase() }); }} aria-label={`Gradient ${key === 'from' ? 'start' : 'end'} hex`} /></div></label>)}
      </div>
      <div className="segmented-control style-segments" role="radiogroup" aria-label="Gradient direction">
        {GRADIENT_ANGLES.map(angle => <button key={angle} role="radio" aria-checked={current.angle === angle} className={current.angle === angle ? 'active' : ''} title={`${angle}°`} onClick={() => set({ angle })}><span style={{ display: 'inline-block', transform: `rotate(${angle - 90}deg)` }}>→</span></button>)}
      </div>
    </>}
  </div>;
}
