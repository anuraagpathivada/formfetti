// New component → From your AI tool: the components the person's own tool made (components/mine), to look at in this dialog. The
// studio runs all its checks again on what comes in, and its code is approved by the person like any other.
import { ConnectTool, CopyText, useOwnTool } from './OwnToolConnect';
import type { MadeComponent } from './own-tool-server';

export function OwnToolComponents({ onTake }: { onTake: (made: MadeComponent) => void }) {
  const { state, error } = useOwnTool();
  return <div className="own-components">
    {state && <ConnectTool script={state.script} open={!state.components.length} />}
    <p className="field-help">Ask for the component you want. For example:</p>
    <CopyText label="the example" text="Use Formfetti. Build a component where people choose how bad the damage is, from 1 to 5. It saves to DamageSeverity." />
    {error && <p className="field-error" role="alert">{error}</p>}
    {state && (state.components.length ? <ul>{state.components.map(made => <li key={made.id}>
      <span>{made.id}<small>{new Date(made.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
      <button type="button" className="button secondary small" aria-label={`Use ${made.id}`} onClick={() => onTake(made)}>Use this one</button>
    </li>)}</ul> : <p className="field-help" role="status">No components yet. They appear here when your tool has made one.</p>)}
  </div>;
}
