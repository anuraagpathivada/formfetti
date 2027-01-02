// Inspector → Behaviour: hover effect, entrance, visibility per screen size, sticky and tooltip for one component.
import { SectionHead } from './SectionHead';
import { HelpTip } from './HelpTip';
import { attentions, entrances, hoverEffects, interactionLabels, noInteraction, normalizeInteraction, screens, surfaces } from './interaction';
import type { Interaction, Screen } from './interaction';

export function InteractionEditor({ value, container, onChange }: { value: Interaction | undefined; container: boolean; onChange: (value: Interaction | undefined) => void }) {
  const current = normalizeInteraction(value) ?? noInteraction;
  const set = (patch: Partial<Interaction>) => onChange(normalizeInteraction({ ...current, ...patch }));
  const toggle = (screen: Screen) => set({ hide: current.hide.includes(screen) ? current.hide.filter(item => item !== screen) : [...current.hide, screen] });
  const hiddenEverywhere = current.hide.length === screens.length;
  return <section className="property-section interaction-editor"><SectionHead>Motion and tooltip<span className="scope-chip both" title="Plays in Preview, Run in Pega, published Pega forms and the exported app">Everywhere</span><HelpTip id="interaction" label="Where motion and tooltips play">Plays in Preview, Run in Pega, published Pega forms and the React exports. Surface is the exception: exported app and studio only, Pega keeps its own look. Hover effects only on devices with a pointer; animations and Attention are skipped for people who reduce motion, and Attention stops after three beats. Below: tick the screen sizes this component shows on; an unticked size hides it there (mobile &lt; 640px, tablet &lt; 1024px).</HelpTip></SectionHead>
    <div className="field-row">
      <label className="field-label">On hover<select value={current.hover} onChange={event => set({ hover: event.target.value as Interaction['hover'] })}>{hoverEffects.map(effect => <option key={effect} value={effect}>{interactionLabels.hover[effect]}</option>)}</select></label>
      <label className="field-label">Entrance<select value={current.enter} onChange={event => set({ enter: event.target.value as Interaction['enter'] })}>{entrances.map(entrance => <option key={entrance} value={entrance}>{interactionLabels.enter[entrance]}</option>)}</select></label>
    </div>
    <div className="field-row field-row-end">
      <label className="field-label">Attention<select value={current.attention ?? ''} onChange={event => set({ attention: event.target.value as Interaction['attention'] })}>{attentions.map(beat => <option key={beat} value={beat}>{interactionLabels.attention[beat]}</option>)}</select></label>
      <label className="field-label"><span className="field-label-row">Surface<span className="scope-chip app-only" title="Drawn in the studio and the exported app. Pega keeps its own look, so publishing to Pega leaves it out.">App only</span></span><select value={current.surface ?? ''} onChange={event => set({ surface: event.target.value as Interaction['surface'] })}>{surfaces.map(surface => <option key={surface} value={surface}>{interactionLabels.surface[surface]}</option>)}</select></label>
    </div>
    <div className="style-choice">
      <span className="style-choice-label">Show on</span>
      <div className="segmented-control style-segments" role="group" aria-label="Show on screen sizes">
        {screens.map(screen => { const shown = !current.hide.includes(screen); return <button key={screen} aria-pressed={shown} className={shown ? 'active' : ''} onClick={() => toggle(screen)}>{interactionLabels.screen[screen]}</button>; })}
      </div>
      {hiddenEverywhere && <small className="field-help" role="status">Hidden on every screen size: nobody will see it.</small>}
    </div>
    {container && <label className="check-label"><input type="checkbox" checked={current.sticky} onChange={event => set({ sticky: event.target.checked })} />Stick to the top while scrolling</label>}
    <label className="field-label">Tooltip<textarea rows={2} value={current.tooltip} maxLength={300} placeholder="Shown on hover and keyboard focus" onChange={event => set({ tooltip: event.target.value })} /></label>
    {current.tooltip && <label className="field-label">Tooltip position<select value={current.tipPlacement ?? 'top'} onChange={event => set({ tipPlacement: event.target.value === 'bottom' ? 'bottom' : undefined })}><option value="top">Above</option><option value="bottom">Below</option></select></label>}
  </section>;
}
