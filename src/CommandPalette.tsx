import { useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CornerDownLeft, Search } from 'lucide-react';

export interface Command {
  id: string;
  label: string;
  group: string;
  icon?: LucideIcon;
  /** Keyboard shortcut shown on the right, e.g. "⌘D". */
  hint?: string;
  /** Extra words matched by search but not shown. */
  keywords?: string;
  disabled?: boolean;
  run: () => void;
}

/** Scores a command against a query: every word must appear; earlier/label matches rank higher. */
function score(command: Command, words: string[]) {
  if (!words.length) return 1;
  const label = command.label.toLowerCase();
  const haystack = `${label} ${command.group.toLowerCase()} ${command.keywords?.toLowerCase() ?? ''}`;
  let total = 0;
  for (const word of words) {
    const at = haystack.indexOf(word);
    if (at < 0) return 0;
    total += label.startsWith(word) ? 4 : label.includes(word) ? 2 : 1;
  }
  return total;
}

export function CommandPalette({ commands, close }: { commands: Command[]; close: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const restore = useRef<Element | null>(document.activeElement);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return commands
      .map((command, index) => ({ command, index, score: score(command, words) }))
      .filter(entry => entry.score > 0 && !entry.command.disabled)
      .sort((a, b) => words.length ? b.score - a.score || a.index - b.index : a.index - b.index)
      .slice(0, 60)
      .map(entry => entry.command);
  }, [commands, query]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    input.current?.focus();
    const previous = restore.current as HTMLElement | null;
    return () => { if (previous?.isConnected) previous.focus?.(); };
  }, []);
  // The page behind can take the focus while the palette is open (a heading that is focused when a screen opens): the
  // next key goes back to the search box, and Escape always closes.
  const closeNow = useRef(close);
  closeNow.current = close;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target === input.current) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeNow.current(); }
      else if (!event.metaKey && !event.ctrlKey && !event.altKey) input.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useEffect(() => { list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const run = (command?: Command) => { if (!command) return; close(); setTimeout(command.run, 0); };
  let lastGroup = '';
  return <div className="palette-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); input.current?.focus(); } }}>
      <label className="palette-search"><Search size={17} />
        <input ref={input} value={query} placeholder="Type a command, component or layer…" aria-label="Search commands"
          role="combobox" aria-expanded="true" aria-controls="palette-results" aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive(value => Math.min(results.length - 1, value + 1)); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(value => Math.max(0, value - 1)); }
            else if (event.key === 'Enter') { event.preventDefault(); run(results[active]); }
            else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
          }} />
        <kbd>Esc</kbd>
      </label>
      <div className="palette-results" id="palette-results" role="listbox" ref={list}>
        {results.map((command, index) => {
          const header = command.group !== lastGroup ? command.group : '';
          lastGroup = command.group;
          const Icon = command.icon;
          return <div key={command.id}>
            {header && !query && <div className="palette-group">{header}</div>}
            <button id={`cmd-${command.id}`} role="option" aria-selected={index === active} data-active={index === active}
              className="palette-item" onMouseMove={() => setActive(index)} onClick={() => run(command)}>
              <span className="palette-icon">{Icon && <Icon size={15} />}</span>
              <span className="palette-label">{command.label}{query && <small>{command.group}</small>}</span>
              {command.hint && <kbd>{command.hint}</kbd>}
              {index === active && <CornerDownLeft size={13} className="palette-enter" />}
            </button>
          </div>;
        })}
        {!results.length && <div className="palette-empty">No commands match “{query}”.</div>}
      </div>
    </div>
  </div>;
}
