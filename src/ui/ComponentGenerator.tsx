import { useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { defaultTableComponentName, generateTableComponent } from '../core/component-generator';
import { queryColumns } from '../core/query-builder';
import { RegisteredTablePicker } from './RegisteredTablePicker';
import type { TablePickerContext } from './RegisteredTablePicker';
import { SnippetActions } from './SnippetActions';
import { CodePreview } from './CodePreview';

export function ComponentGenerator({ host, opened }: TablePickerContext) {
  return <RegisteredTablePicker host={host} opened={opened} title="React Component Generator"
    description="Generate a React table from columns in a registered Dataverse schema."
    renderEditor={(schema, tableId) => host && opened && <ComponentEditor
      key={tableId} tableId={tableId} columns={schema.columns} host={host} projectPath={opened.snapshot.path} />} />;
}

function ComponentEditor({ tableId, columns, host, projectPath }: {
  tableId: string;
  columns: ReadonlyMap<string, string>;
  host: Pptb;
  projectPath: string;
}) {
  const [name, setName] = useState(() => defaultTableComponentName(tableId));
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const available = queryColumns(columns);
  const visible = available.filter(([id]) => id.includes(search.trim().toLowerCase()));
  let snippet = '';
  let issue = '';
  if (selected.length) {
    try { snippet = generateTableComponent(name, tableId, columns, selected); }
    catch (error) { issue = explain(error); }
  }
  if (!available.length) return <p>No supported scalar columns were found in this table’s schema.</p>;

  return <div className="query-builder">
    <fieldset className="query-selection">
      <legend>Columns</legend>
      <label>Search columns <input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <p>{selected.length} selected</p>
      <div className="query-columns">
        {visible.map(([id, type]) => <label key={id}>
          <input type="checkbox" checked={selected.includes(id)} onChange={event => setSelected(current =>
            event.target.checked ? [...current, id] : current.filter(column => column !== id))} />
          <code>{id}</code><small>{type.replace(/Type$/, '')}</small>
        </label>)}
        {!visible.length && <p>No matching columns.</p>}
      </div>
    </fieldset>
    <fieldset className="query-options">
      <legend>Component</legend>
      <label>Component name <input value={name} onChange={event => setName(event.target.value)} /></label>
      <p>The component receives rows and a function that returns a stable key for each row.</p>
    </fieldset>
    <section className="query-preview" aria-labelledby="component-preview-title">
      <h2 id="component-preview-title">TSX preview</h2>
      {!selected.length && <p>Select at least one column to generate a component.</p>}
      {issue && <p className="warning" role="status">{issue}</p>}
      {snippet && <CodePreview code={snippet} language="tsx" />}
      <SnippetActions snippet={snippet} projectPath={projectPath} filename={`${name}.tsx`} label="component" host={host} />
    </section>
  </div>;
}
