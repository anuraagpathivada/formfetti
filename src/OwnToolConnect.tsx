// What the four places for the person's own AI tool share (New → From your AI tool, AI → Your tool, Redesign, New component):
// connecting it once as an MCP server (scripts/mcp.mjs), the text to paste, and the list of what it can read now.
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { DOCS_URL } from './Account';
import type { OwnToolState, SharedItem } from './own-tool-server';

const plain = (error: unknown) => error instanceof Error ? error.message : String(error);
async function ask(init?: RequestInit): Promise<OwnToolState> {
  const response = await fetch('/own-tool', { headers: { 'Content-Type': 'application/json', 'x-studio-own-tool': '1' }, ...init });
  const body = await response.json().catch(() => ({})) as OwnToolState & { error?: string };
  if (!response.ok || !Array.isArray(body.shared)) throw new Error(body.error ?? `The studio's server answered ${response.status}.`);
  return body;
}
export const stopSharing = (kind: SharedItem['kind'], id: string) => ask({ method: 'POST', body: JSON.stringify({ kind, id }) });

/** Read again when the person comes back from their tool. */
export function useOwnTool() {
  const [state, setState] = useState<OwnToolState | null>(null);
  const [error, setError] = useState('');
  const run = useCallback(async (work: () => Promise<OwnToolState>) => {
    try { const next = await work(); setState(now => JSON.stringify(now) === JSON.stringify(next) ? now : next); setError(''); } catch (problem) { setError(plain(problem)); }
  }, []);
  const look = useCallback(() => run(ask), [run]);
  useEffect(() => { void look(); const again = () => void look(); window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [look]);
  return { state, error, look, stop: (item: SharedItem) => run(() => stopSharing(item.kind, item.id)) };
}

/** Text to paste into the tool. */
export function CopyText({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState('');
  const copy = () => navigator.clipboard.writeText(text).then(() => { setSaid('Copied'); setTimeout(() => setSaid(''), 2000); }, () => setSaid('Select the text instead'));
  return <div className="own-tool-ask"><code>{text}</code><button type="button" className="button secondary small" aria-label={said || `Copy ${label}`} onClick={() => void copy()}>{said === 'Copied' ? <Check size={14} /> : <Copy size={14} />}{said || 'Copy'}</button></div>;
}

const TOOLS = ['Claude Code', 'Copilot', 'Another tool'] as const;
export function ConnectTool({ script, open = false }: { script: string; open?: boolean }) {
  const [tool, setTool] = useState<typeof TOOLS[number]>('Claude Code');
  const quoted = /[\s'"$`\\]/.test(script) ? `"${script.replace(/(["$`])/g, '\\$1')}"` : script;
  const entry = { command: 'node', args: [script] };
  return <details className="own-connect" open={open}>
    <summary>Connect your tool, once</summary>
    <div className="segmented-control" role="radiogroup" aria-label="Your AI tool">{TOOLS.map(name => <button key={name} type="button" role="radio" aria-checked={tool === name} className={tool === name ? 'active' : ''} onClick={() => setTool(name)}>{name}</button>)}</div>
    {tool === 'Claude Code' && <><p className="field-help">Run this in a terminal. Then start Claude Code in any folder of your own.</p><CopyText label="the command" text={`claude mcp add --scope user formfetti -- node ${quoted}`} /></>}
    {tool === 'Copilot' && <><p className="field-help">Add this to the file .copilot/mcp-config.json in your home folder. If the file already has servers, add only the formfetti part.</p><CopyText label="the settings" text={JSON.stringify({ mcpServers: { formfetti: { type: 'stdio', ...entry, tools: ['*'] } } }, null, 2)} /></>}
    {tool === 'Another tool' && <><p className="field-help">Cursor and most other tools take an MCP server in this form. Their own help says in which file.</p><CopyText label="the settings" text={JSON.stringify({ mcpServers: { formfetti: entry } }, null, 2)} /></>}
    <p className="field-help">Through this connection your tool sees only what you share and what it made here. <a href={`${DOCS_URL}/own-ai-tool.html#what-your-ai-tool-can-see`} target="_blank" rel="noopener noreferrer">What your AI tool can see<span className="sr-only"> (opens in a new tab)</span></a></p>
  </details>;
}

export function SharedList({ shared, onStop }: { shared: readonly SharedItem[]; onStop: (item: SharedItem) => void }) {
  return <section className="own-shared">
    <h3>Shared with your tool</h3>
    {shared.length ? <>
      <p className="field-help">Every connected tool can read these copies until you stop sharing them.</p>
      <ul>{shared.map(item => <li key={`${item.kind} ${item.id}`}>
        <span>{item.name}<small>{item.kind === 'design' ? 'Design' : 'Case type'} · {new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
        <button type="button" className="button secondary small" aria-label={`Stop sharing ${item.name}`} title="Takes the copy away, with what your tool changed in it" onClick={() => onStop(item)}>Stop sharing</button>
      </li>)}</ul></> : <p className="field-help">Nothing. You share a design under AI → Your tool, and a case type under Redesign.</p>}
  </section>;
}
