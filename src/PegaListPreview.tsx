import type { StudioNode } from './studio';
import { pegaListOf } from './pega';

export { pegaListOf };

/**
 * The canvas preview of Pega's own list editor, drawn the way Pega's table draws an empty list (React SDK
 * SimpleTableManual: the list's label, a header row of its columns, "No records found." and a "+ Add" link): the Work
 * Portal and Run in Pega fill it with the case's records. Only a preview: nothing here is published or sent.
 */
export function PegaListPreview({ node }: { node: StudioNode }) {
  const list = pegaListOf(node)!;
  return (
    <div className="pega-list-preview" data-pega-list={node.id}>
      <div className="pega-list-label">{list.label}</div>
      <div className="pega-list-scroll"><table>
        {list.columns.length > 0 && <thead><tr>{list.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>}
        <tbody><tr><td colSpan={Math.max(list.columns.length, 1)}>No records found.</td></tr></tbody>
      </table></div>
      <span className="pega-list-add">+ Add</span>
      <small><span className="tiny-dot" /> {list.columns.length ? 'Pega draws this list with its own list editor' : 'Pega draws this list with its own list editor (record the step again to show its columns)'}</small>
    </div>
  );
}
