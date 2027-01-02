// App pages → App shell, when no design is picked: the built-in shell's look, as thumbnails drawn in each look's colours.
import { useEffect, useMemo, useRef, useState } from 'react';
import { availableKits } from './design-kits';
import { SHELLS, shellLookOf } from './shells';
import { resolveTheme } from './themes';
import type { ThemeSettings } from './themes';
import type { CaseFlow, FlowBrand } from './flow';
import { brandOf, MAX_LOGO_CHARS, withBrand } from './flow';
import { hasHue, hueChecks, hueOfColour, huePalette } from './hue-palette';
import type { HueChoice } from './hue-palette';

export default function ShellSetup({ flow, commit, designed = false }: { flow: CaseFlow; commit: (flow: CaseFlow) => void; designed?: boolean }) {
  // Over a designed App shell the look has its own setting (Classic = the design's own colours), so linking a design
  // never changes the colours of an app exported before.
  const chosen = designed ? flow.shellDesignLook : flow.shellLook;
  const kitCopy = designed ? flow.designLookKit : flow.lookKit;
  const current = chosen === 'kit' && kitCopy ? `kit:${kitCopy.id}` : chosen === 'hue' && flow.shellHue ? 'hue' : shellLookOf(chosen);
  const saved: HueChoice = flow.shellHue ?? { hue: flow.brand?.color ? hueOfColour(flow.brand.color) : 250, mood: 'calm' };
  // Dragging the slider shows each colour at once and saves the case type once it rests (not on every step).
  const [draft, setDraft] = useState<HueChoice | null>(null);
  const hue = draft ?? saved;
  const saveHue = (next: HueChoice) => commit(designed ? { ...flow, shellHue: next, shellDesignLook: 'hue' } : { ...flow, shellHue: next, shellLook: 'hue' });
  // The save runs with the case type as it is then (not as it was when the drag began), and still runs if the pane
  // closes first.
  const latestSave = useRef(saveHue);
  latestSave.current = saveHue;
  const pending = useRef<{ timer: number; next: HueChoice } | undefined>(undefined);
  useEffect(() => () => { if (pending.current) { window.clearTimeout(pending.current.timer); latestSave.current(pending.current.next); } }, []);
  const chooseHue = (next: HueChoice, now = true) => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = undefined;
    if (now) { setDraft(null); saveHue(next); return; }
    setDraft(next);
    pending.current = { next, timer: window.setTimeout(() => { pending.current = undefined; setDraft(null); latestSave.current(next); }, 250) };
  };
  const palette = useMemo(() => huePalette(hue), [hue.hue, hue.mood]);
  const lowest = useMemo(() => [...hueChecks(palette.light), ...hueChecks(palette.dark)].reduce((low, check) => check.ratio / check.need < low.ratio / low.need ? check : low), [palette]);
  const choose = (id: string) => commit(designed ? { ...flow, shellDesignLook: id } : { ...flow, shellLook: id });
  // Your kits (Look → Kits, shared with a team space) as looks for the whole app: a copy of the kit's theme is kept.
  const kits = useMemo(() => availableKits().filter(item => !item.kit.builtIn), []);
  const chooseKit = (kit: { id: string; name: string; theme: ThemeSettings }) =>
    commit(designed ? { ...flow, designLookKit: { id: kit.id, name: kit.name, theme: kit.theme }, shellDesignLook: 'kit' } : { ...flow, lookKit: { id: kit.id, name: kit.name, theme: kit.theme }, shellLook: 'kit' });
  return <fieldset className="shell-setup">
    <legend>{designed ? 'Look of your App shell' : 'Look of the ready-made menu'}</legend>
    <div className="shell-choices">
      {SHELLS.map(shell => {
        const [page, rail, card, accent, text] = shell.swatch;
        return <label key={shell.id} className={`shell-choice${current === shell.id ? ' active' : ''}`} title={shell.about}>
          <input type="radio" name={`shell-look-${flow.id}`} value={shell.id} checked={current === shell.id} onChange={() => choose(shell.id)} />
          <span className="shell-thumb" aria-hidden="true" style={{ background: page, color: text }}>
            <span className="shell-thumb-rail" style={{ background: rail }}><i style={{ background: accent }} /><b /><b /><b /></span>
            <span className="shell-thumb-main"><span style={{ background: card }}><i style={{ background: accent }} /></span><span style={{ background: card }} /></span>
          </span>
          <span className="shell-name">{designed && shell.id === 'classic' ? 'Your design' : shell.name}</span>
          <small>{designed && shell.id === 'classic' ? 'The colours, font and corners of your App shell design.' : shell.about}</small>
        </label>;
      })}
      {kits.map(({ kit }) => {
        const colors = resolveTheme(kit.theme);
        const id = `kit:${kit.id}`;
        return <label key={id} className={`shell-choice${current === id ? ' active' : ''}`} title={kit.description || kit.name}>
          <input type="radio" name={`shell-look-${flow.id}`} value={id} checked={current === id} onChange={() => chooseKit(kit)} />
          <span className="shell-thumb" aria-hidden="true" style={{ background: colors.background, color: colors.foreground }}>
            <span className="shell-thumb-rail" style={{ background: colors.muted }}><i style={{ background: colors.primary }} /><b /><b /><b /></span>
            <span className="shell-thumb-main"><span style={{ background: colors.card }}><i style={{ background: colors.primary }} /></span><span style={{ background: colors.card }} /></span>
          </span>
          <span className="shell-name">{kit.name}</span>
          <small>Your kit{kit.description ? `: ${kit.description}` : ''}</small>
        </label>;
      })}
      <label className={`shell-choice${current === 'hue' ? ' active' : ''}`} title="One colour: a whole light and dark look from one hue">
        <input type="radio" name={`shell-look-${flow.id}`} value="hue" checked={current === 'hue'} onChange={() => chooseHue(hue)} />
        <span className="shell-thumb" aria-hidden="true" style={{ background: palette.light.background, color: palette.light.foreground }}>
          <span className="shell-thumb-rail" style={{ background: palette.light.muted }}><i style={{ background: palette.light.primary }} /><b /><b /><b /></span>
          <span className="shell-thumb-main"><span style={{ background: palette.light.card }}><i style={{ background: palette.light.primary }} /></span><span style={{ background: palette.dark.card }}><i style={{ background: palette.dark.primary }} /></span></span>
        </span>
        <span className="shell-name">One colour</span>
        <small>Pick one colour; the light and dark colours are made from it, each pair measured to stay readable.</small>
      </label>
    </div>
    {current === 'hue' && <div className="shell-hue">
      <label>Colour <input type="range" min={0} max={359} value={hue.hue} aria-valuetext={`Hue ${hue.hue}`} onChange={event => chooseHue({ ...hue, hue: Number(event.target.value) }, false)} style={{ background: 'linear-gradient(90deg in oklch longer hue, oklch(0.6 0.15 0), oklch(0.6 0.15 0))' }} /></label>
      <span className="shell-hue-mood" role="radiogroup" aria-label="Mood">
        {(['calm', 'vivid'] as const).map(mood => <label key={mood}><input type="radio" name={`shell-hue-mood-${flow.id}`} checked={hue.mood === mood} onChange={() => chooseHue({ ...hue, mood })} /> {mood === 'calm' ? 'Calm' : 'Vivid'}</label>)}
      </span>
      {flow.brand?.color && hasHue(flow.brand.color) && hue.hue !== hueOfColour(flow.brand.color) && <button type="button" className="link-button" onClick={() => chooseHue({ ...hue, hue: hueOfColour(flow.brand!.color!) })}>Back to the brand colour</button>}
      <p className="field-help">Lowest contrast: {lowest.pair.toLowerCase()} {lowest.ratio}:1 (needs {lowest.need}:1). Red, green and amber keep their colour so a status always reads the same; only their lightness is adjusted to stay readable. Each person can still pick light or dark in the app.</p>
    </div>}
    {!designed && <BrandFields brand={flow.brand} set={brand => commit(withBrand(flow, brand))} />}
    {(() => { const kit = kits.find(item => `kit:${item.kit.id}` === current)?.kit; return kit && JSON.stringify(kit.theme) !== JSON.stringify(kitCopy?.theme) ? <p className="field-help">The kit “{kit.name}” changed since it was picked. <button type="button" className="button ghost small" onClick={() => chooseKit(kit)}>Use its latest look</button></p> : null; })()}
    {current.startsWith('kit:') && !kits.some(item => `kit:${item.kit.id}` === current) && <p className="field-help">The look is a copy of the kit “{kitCopy?.name}”, which is not in this browser's kits.</p>}
    <p className="field-help">{designed
      ? 'The look colours the whole exported app (your menu, pages, the Case cockpit, dialogs); your App shell keeps its menu and areas. Your design keeps its own colours. When your app\'s theme is dark, the light looks keep its dark colours.'
      : 'The look colours the whole exported app (pages, the Case cockpit, dialogs). Original keeps your screens\' own theme. When your app\'s theme is dark, the light looks keep its dark colours and change only the menu.'}</p>
  </fieldset>;
}

/** The brand on the ready-made menu: a name, a logo (a small image file) and a colour the One colour look follows. */
function BrandFields({ brand, set }: { brand?: FlowBrand; set: (brand: FlowBrand | undefined) => void }) {
  const update = (patch: FlowBrand) => set(brandOf({ ...brand, ...patch }));
  const [problem, setProblem] = useState('');
  // The name is typed into a draft and cleaned when the field is left (cleaning trims, which would eat a typed space).
  const [name, setName] = useState(brand?.name ?? '');
  useEffect(() => { setName(brand?.name ?? ''); }, [brand?.name]);
  // The colour picker sends every step of a drag: shown at once, saved once it rests.
  const [color, setColor] = useState(brand?.color ?? '');
  useEffect(() => { setColor(brand?.color ?? ''); }, [brand?.color]);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  const colorPending = useRef<{ timer: number; next: string } | undefined>(undefined);
  useEffect(() => () => { if (colorPending.current) { window.clearTimeout(colorPending.current.timer); latestUpdate.current({ color: colorPending.current.next }); } }, []);
  const pickColor = (next: string) => {
    setColor(next);
    if (colorPending.current) window.clearTimeout(colorPending.current.timer);
    colorPending.current = { next, timer: window.setTimeout(() => { colorPending.current = undefined; latestUpdate.current({ color: next }); }, 250) };
  };
  // Saved only when the cleaned name differs (a name ending in a space is not saved again on every blur).
  const saveName = () => { const cleaned = brandOf({ name })?.name ?? ''; if (cleaned !== (brand?.name ?? '')) update({ name }); else if (name !== cleaned) setName(cleaned); };
  const readLogo = (file: File | undefined) => {
    setProblem('');
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { setProblem('Pick a PNG, JPEG, WebP or SVG image.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      if (url.length > MAX_LOGO_CHARS) { setProblem('The logo is too large: keep it under 150 KB.'); return; }
      const next = brandOf({ ...brand, logo: url });
      if (!next?.logo) { setProblem('That image could not be used.'); return; }
      set(next);
    };
    reader.onerror = () => setProblem('That image could not be read.');
    reader.readAsDataURL(file);
  };
  const drop = (key: keyof FlowBrand) => {
    // A colour picked a moment ago is still waiting to be saved: Remove cancels it.
    if (key === 'color' && colorPending.current) { window.clearTimeout(colorPending.current.timer); colorPending.current = undefined; setColor(brand?.color ?? ''); }
    const { [key]: _drop, ...rest } = brand ?? {}; set(brandOf(rest));
  };
  return <fieldset className="shell-brand">
    <legend>Brand</legend>
    <label>Name in the menu <input value={name} maxLength={60} placeholder="The case type's name" onChange={event => setName(event.target.value)} onBlur={saveName} onKeyDown={event => { if (event.key === 'Enter') saveName(); }} /></label>
    <div className="shell-brand-logo">
      {brand?.logo ? <img src={brand.logo} alt="Your logo" /> : <span className="shell-brand-empty" aria-hidden="true">Logo</span>}
      <label className="button-like">{brand?.logo ? 'Change logo' : 'Add a logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={event => { readLogo(event.target.files?.[0]); event.target.value = ''; }} /></label>
      {brand?.logo && <button type="button" className="link-button" onClick={() => drop('logo')}>Remove</button>}
    </div>
    {problem && <p className="field-error" role="alert">{problem}</p>}
    <label>Brand colour <input type="color" value={color || '#3b6fd8'} onChange={event => pickColor(event.target.value)} />
      {brand?.color && <button type="button" className="link-button" onClick={() => drop('color')}>Remove</button>}</label>
    <p className="field-help">Shown in the exported app's menu and browser tab. The logo stays in this case type (and its exports); an SVG logo is drawn as a picture, so it cannot run anything.</p>
  </fieldset>;
}
