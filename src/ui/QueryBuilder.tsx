import { useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { identifier } from '../core/model';
import { buildQuery, canFilter, formatQuery, queryColumns } from '../core/query-builder';
import type { readTableSchema } from '../core/schema-drift';
import { RegisteredTablePicker } from './RegisteredTablePicker';
import type { TablePickerContext } from './RegisteredTablePicker';
import { SnippetActions } from './SnippetActions';
import { CodePreview } from './CodePreview';
import './query-builder.css';

export function QueryBuilder({ host, opened }: TablePickerContext) {
  return <RegisteredTablePicker host={host} opened={opened} title="Query Builder"
    description="Build a Power Apps SDK query from a registered Dataverse table."
    renderEditor={(schema, tableId, servicePath) => host && opened && <QueryEditor
      key={tableId} schema={schema} servicePath={servicePath} host={host} tableId={tableId} projectPath={opened.snapshot.path} />} />;
}

function QueryEditor({ schema, servicePath, host, tableId, projectPath }: {
  schema: ReturnType<typeof readTableSchema>;
  servicePath?: string;
  host: Pptb;
  tableId: string;
  projectPath: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [filterColumn, setFilterColumn] = useState('');
  const [operator, setOperator] = useState<'eq' | 'ne' | 'contains'>('eq');
  const [filterValue, setFilterValue] = useState('');
  const [sortColumn, setSortColumn] = useState('');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [top, setTop] = useState('50');
  const [includeChoiceLabels, setIncludeChoiceLabels] = useState(true);
  const columns = queryColumns(schema.columns);
  const visible = columns.filter(([id]) => id.includes(search.trim().toLowerCase()));
  const filterType = schema.columns.get(filterColumn);
  let snippet = '';
  let issue = '';
  if (selected.length) {
    try {
      snippet = formatQuery(buildQuery(schema.columns, {
        select: selected, top,
        filter: filterColumn ? { column: filterColumn, operator, value: filterValue } : undefined,
        sort: sortColumn ? { column: sortColumn, direction } : undefined,
      }), servicePath, includeChoiceLabels ? schema.choices : undefined);
    } catch (error) {
      issue = explain(error);
    }
  }
  if (!columns.length) return <p>No supported scalar columns were found in <code>{schema.path}</code>.</p>;

  return <div className="query-builder query-builder--query">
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
      <legend>Query options</legend>
      <label>Filter column <select value={filterColumn} onChange={event => {
        setFilterColumn(event.target.value);
        setOperator('eq');
        setFilterValue('');
      }}>
        <option value="">No filter</option>
        {columns.filter(([, type]) => canFilter(type)).map(([id]) => <option key={id}>{id}</option>)}
      </select></label>
      {filterColumn && <>
        <label>Operator <select value={operator} onChange={event => setOperator(event.target.value as typeof operator)}>
          <option value="eq">Equals</option>
          <option value="ne">Does not equal</option>
          {['StringType', 'MemoType'].includes(filterType ?? '') && <option value="contains">Contains</option>}
        </select></label>
        <label>Filter value <input value={filterValue} onChange={event => setFilterValue(event.target.value)} /></label>
      </>}
      <label>Sort column <select value={sortColumn} onChange={event => setSortColumn(event.target.value)}>
        <option value="">No sorting</option>
        {columns.map(([id]) => <option key={id}>{id}</option>)}
      </select></label>
      {sortColumn && <label>Sort direction <select value={direction} onChange={event => setDirection(event.target.value as typeof direction)}>
        <option value="asc">Ascending</option>
        <option value="desc">Descending</option>
      </select></label>}
      <label>Row limit <input type="number" min="1" max="5000" value={top} onChange={event => setTop(event.target.value)} /></label>
      {selected.some(column => schema.choices.has(column)) && <label className="query-choice-labels">
        <input type="checkbox" checked={includeChoiceLabels} onChange={event => setIncludeChoiceLabels(event.target.checked)} />
        Include choice labels from the generated schema
      </label>}
    </fieldset>
    <section className="query-preview" aria-labelledby="query-preview-title">
      <h2 id="query-preview-title">TypeScript preview</h2>
      {servicePath ? <p>The service import is relative to <code>src/queries</code>.</p>
        : <p>Pass these options to the generated table service’s <code>getAll</code> method.</p>}
      {!selected.length && <p>Select at least one column to generate a query.</p>}
      {issue && <p className="warning" role="status">{issue}</p>}
      {snippet && <CodePreview code={snippet} language="ts" />}
      <SnippetActions snippet={snippet} projectPath={projectPath} filename={`${identifier.test(tableId) ? tableId : 'dataverse'}-query.ts`}
        label="query" host={host} />
    </section>
  </div>;
}
