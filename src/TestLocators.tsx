// Playwright locators for the published step (backlog item 9): Pega's test ID convention, copied for a UI test suite.
import { useMemo, useState } from 'react';
import { duplicateTestIds, locatorRows, playwrightLocators } from './test-ids';
import type { LocatorMode } from './test-ids';
import type { Design } from './studio';

export function TestLocators({ design, mode }: { design: Design; mode: LocatorMode }) {
  const rows = useMemo(() => locatorRows(design, mode), [design, mode]);
  const file = useMemo(() => playwrightLocators(design, mode), [design, mode]);
  const duplicates = duplicateTestIds(rows);
  const [copied, setCopied] = useState('');
  const copy = () => navigator.clipboard.writeText(file).then(() => setCopied('Copied.'), () => setCopied('Could not copy: select the text below instead.'));
  return <details className="pt-details">
    <summary>{`Test IDs for UI tests: ${rows.length} field${rows.length === 1 ? '' : 's'}${duplicates.length ? `, ${duplicates.length} not unique` : ''}`}</summary>
    <div className="field-help">
      <p>{mode === 'pega'
        ? "Pega's fields take their label as Test ID (\"<label>:<type>:control\"); a date or a checkbox gets none, so the file finds them by their text. A Test ID set in the field's gear in App Studio replaces the label."
        : 'Fields drawn by the template take their property as Test ID ("<property>:<type>:control"), with the same control types as Pega\'s own fields.'}</p>
      <ul>{rows.map(row => <li key={row.nodeId}>{row.label}: <code>{row.testId || '(none from Pega)'}</code>{row.note ? <small> {row.note}</small> : null}{duplicates.includes(row.testId) ? <small role="alert"> Not unique.</small> : null}</li>)}</ul>
      <button type="button" className="secondary" onClick={copy}>Copy Playwright locators</button> <span role="status">{copied}</span>
      <pre className="pt-code" tabIndex={0} aria-label="Playwright locators">{file}</pre>
    </div>
  </details>;
}
