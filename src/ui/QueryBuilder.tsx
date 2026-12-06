import { useRef, useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { identifier } from '../core/model';
import { buildQuery, canFilter, canUseContains, formatQuery, queryColumns } from '../core/query-builder';
import type { FilterMatch, QueryFilter } from '../core/query-builder';
import type { readTableSchema } from '../core/schema-drift';
import { RegisteredTablePicker } from './RegisteredTablePicker';
import type { TablePickerContext } from './RegisteredTablePicker';
import { SnippetActions } from './SnippetActions';
import { CodePreview } from './CodePreview';
import { BuilderColumnPicker } from './BuilderColumnPicker';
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
  const [filters, setFilters] = useState<(QueryFilter & { id: number })[]>([]);
  const [filterMatch, setFilterMatch] = useState<FilterMatch>('all');
  const nextFilterId = useRef(0);
  const filterToFocus = useRef<number | null>(null);
  const addFilterButton = useRef<HTMLButtonElement>(null);
  const [sortColumn, setSortColumn] = useState('');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [top, setTop] = useState('50');
  const [includeChoiceLabels, setIncludeChoiceLabels] = useState(true);
  const columns = queryColumns(schema.columns);
  const filterColumns = columns.filter(([, type]) => canFilter(type));
  function updateFilter(id: number, changes: Partial<QueryFilter>) {
    setFilters(current => current.map(filter => filter.id === id ? { ...filter, ...changes } : filter));
  }
  let snippet = '';
  let issue = '';
  if (selected.length) {
    try {
      snippet = formatQuery(buildQuery(schema.columns, {
        select: selected, top,
        filters, filterMatch,
        sort: sortColumn ? { column: sortColumn, direction } : undefined,
      }), servicePath, includeChoiceLabels ? schema.choices : undefined);
    } catch (error) {
      issue = explain(error);
    }
  }
  if (!columns.length) return <p>No supported scalar columns were found in <code>{schema.path}</code>.</p>;

  return <div className="query-builder">
    <BuilderColumnPicker columns={columns} selected={selected} setSelected={setSelected} />
    <fieldset className="query-options">
      <legend>Query options</legend>
      {filterColumns.length > 0 && <div className="query-filters">
        {filters.length > 1 && <label>Combine filters <select value={filterMatch}
          onChange={event => setFilterMatch(event.target.value as FilterMatch)}>
          <option value="all">Match all (AND)</option>
          <option value="any">Match any (OR)</option>
        </select></label>}
        {filters.map((filter, index) => <fieldset className="query-filter" key={filter.id}>
          <legend>Filter {index + 1}</legend>
          <label>Filter column <select value={filter.column} ref={select => {
            if (select && filterToFocus.current === filter.id) {
              filterToFocus.current = null;
              select.focus();
            }
          }} onChange={event => updateFilter(filter.id, { column: event.target.value, operator: 'eq', value: '' })}>
            <option value="">Choose a column</option>
            {filterColumns.map(([id]) => <option key={id}>{id}</option>)}
          </select></label>
          {filter.column && <>
            <label>Operator <select value={filter.operator} onChange={event =>
              updateFilter(filter.id, { operator: event.target.value as QueryFilter['operator'] })}>
              <option value="eq">Equals</option>
              <option value="ne">Does not equal</option>
              {canUseContains(schema.columns.get(filter.column)) && <option value="contains">Contains</option>}
            </select></label>
            <label>Filter value <input value={filter.value}
              onChange={event => updateFilter(filter.id, { value: event.target.value })} /></label>
          </>}
          <button aria-label={`Remove filter ${index + 1}`}
            onClick={() => {
              setFilters(current => current.filter(item => item.id !== filter.id));
              addFilterButton.current?.focus();
            }}>Remove filter</button>
        </fieldset>)}
        <button ref={addFilterButton} onClick={() => {
          const id = nextFilterId.current++;
          filterToFocus.current = id;
          setFilters(current => [...current, { id, column: '', operator: 'eq', value: '' }]);
        }}>Add filter</button>
      </div>}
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
