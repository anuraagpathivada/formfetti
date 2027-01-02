// The level of every part, shown in the palette, the inspector and the publish dialogs (src/pega-support.ts,
// the product's three levels): Pega (Pega's own configuration), Custom (a custom component inside Pega: guardrail
// warning + upgrade maintenance), App only (works in the exported app), Mockup.
import type { Design } from './studio';
import { HelpTip } from './HelpTip';
import { UNVERIFIED_LABEL, levelHelp, levelLabel, levelSummary, guardrailLine, pegaAdvice } from './pega-support';
import type { LevelContext, PartLevel, PartLevelInfo } from './pega-support';

const ORDER: PartLevel[] = ['pega', 'custom', 'app', 'mockup'];

/** The palette's mark: a small shape per level; the level's name is read out with the component's name. */
export function LevelMark({ info }: { info: PartLevelInfo }) {
  return <><span className={`level-mark level-${info.level}`} aria-hidden="true" /><span className="sr-only">, {info.label}</span></>;
}

/** One line above the palette explaining the marks. */
export function LevelLegend() {
  return <div className="level-legend">
    {ORDER.map(level => <span key={level} title={levelHelp[level]}><span className={`level-mark level-${level}`} aria-hidden="true" />{levelLabel[level]}</span>)}
    <HelpTip id="level-legend" label="What Pega, Custom, App only and Mockup mean" height={420}>
      <strong>Every part has a level</strong>
      {ORDER.map(level => <span key={level} className="level-help-row"><span className={`level-mark level-${level}`} aria-hidden="true" /><span><strong>{levelLabel[level]}</strong>: {levelHelp[level]}</span></span>)}
      <span>Pega's own way is the default wherever Pega can do the job; custom parts are fine when you choose them, as long as you know the cost.</span>
    </HelpTip>
  </div>;
}

/** Everything mode: the levels as filter chips instead of a legend (UX round 2026-12-05, mockup 06). */
export function LevelFilter({ value, onChange }: { value: PartLevel | 'all'; onChange: (value: PartLevel | 'all') => void }) {
  return <div className="level-filter" role="group" aria-label="Show parts by level">
    <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')}>All</button>
    {ORDER.map(level => <button type="button" key={level} aria-pressed={value === level} title={levelHelp[level]} onClick={() => onChange(value === level ? 'all' : level)}><span className={`level-mark level-${level}`} aria-hidden="true" />{levelLabel[level]}</button>)}
    <HelpTip id="level-filter" label="What Pega, Custom, App only and Mockup mean" height={420}>
      <strong>Every part has a level</strong>
      {ORDER.map(level => <span key={level} className="level-help-row"><span className={`level-mark level-${level}`} aria-hidden="true" /><span><strong>{levelLabel[level]}</strong>: {levelHelp[level]}</span></span>)}
    </HelpTip>
  </div>;
}

/** The inspector's row under the title: the level, why, today's state in Pega and Pega's own way. */
export function InspectorLevel({ info, patch }: { info: PartLevelInfo; /** The connected Pega's version, when connected. */ patch?: string }) {
  const advice = info.level === 'pega' ? null : pegaAdvice(info, patch);
  return <div className={`inspector-level level-${info.level}`} role="note">
    <span className={`level-mark level-${info.level}`} aria-hidden="true" />
    <span className="inspector-level-text"><b>{info.label}</b>{info.level === 'custom' ? ' component inside Pega' : info.level === 'pega' ? ' configuration' : ''}{info.state === 'picture' || info.state === 'needs' || info.state === 'unverified' ? <> · <em>{info.state === 'picture' ? 'a picture in Pega for now' : info.state === 'needs' ? 'needs data to be live' : UNVERIFIED_LABEL.toLowerCase()}</em></> : null}</span>
    <HelpTip id="inspector-level" label={`About this part: ${info.label}`} height={420}>
      <span>{info.note}</span>
      {info.stateNote && info.level !== 'mockup' && <span><strong>In Pega today:</strong> {info.stateNote}</span>}
      {advice && <span><strong>{advice.title}</strong> {advice.text}</span>}
    </HelpTip>
  </div>;
}

/** The publish dialogs' summary: parts per level and the guardrail line for the custom component rules created. */
export function PublishLevels({ design, context, components }: { design: Design; context?: LevelContext; components: number }) {
  const summary = levelSummary(design, context);
  const pictures = [...summary.custom, ...summary.app].filter(part => part.info.state === 'picture');
  const waiting = [...summary.pega, ...summary.custom].filter(part => part.info.state === 'needs');
  const unverified = [...summary.pega, ...summary.custom, ...summary.app].filter(part => part.info.state === 'unverified');
  return <div className="publish-levels" role="note">
    <p className="publish-levels-counts">{ORDER.filter(level => summary[level].length).map(level => <span key={level} title={levelHelp[level]}><span className={`level-mark level-${level}`} aria-hidden="true" />{summary[level].length} {levelLabel[level]}</span>)}</p>
    <p className="field-help">{guardrailLine(components)}{summary.pega.length > 0 && ` ${summary.pega.length} part${summary.pega.length === 1 ? ' is' : 's are'} Pega's own configuration and keep${summary.pega.length === 1 ? 's' : ''} Pega's guardrails.`}</p>
    {(summary.app.length > 0 || summary.mockup.length > 0 || pictures.length > 0) && <p className="field-help">Pictures in Pega (drawn, not working there): {[...summary.app, ...summary.mockup, ...pictures.filter(part => part.info.level !== 'app')].map(part => part.name).join(', ')}.</p>}
    {waiting.length > 0 && <p className="field-help">Waiting for data (drawn as designed until bound): {waiting.map(part => part.name).join(', ')}.</p>}
    {unverified.length > 0 && <p className="field-help">{UNVERIFIED_LABEL} (built and tested offline, not yet seen working in Pega; check it there): {unverified.map(part => part.name).join(', ')}.</p>}
  </div>;
}
