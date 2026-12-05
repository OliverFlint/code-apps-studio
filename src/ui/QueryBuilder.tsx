import { useEffect, useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { inspectProject } from '../core/inspection';
import type { InspectionFile } from '../core/inspection';
import { buildQuery, canFilter, formatQuery, queryColumns } from '../core/query-builder';
import { readTableSchema } from '../core/schema-drift';
import type { Project, ProjectSnapshot } from '../core/model';
import './query-builder.css';

export function QueryBuilder({ host, opened }: {
  host: Pptb | null;
  opened?: { snapshot: ProjectSnapshot; project: Project };
}) {
  const [selected, setSelected] = useState('');
  const [inventory, setInventory] = useState<{ files: InspectionFile[] } | { error: string }>();
  const tables = [...new Map(opened?.project.registered.filter(source => source.kind === 'table')
    .map(source => [source.id, source])).values()];
  const table = tables.find(source => source.id === selected) ?? tables[0];
  const hasTables = tables.length > 0;
  const snapshot = opened?.snapshot;

  useEffect(() => {
    if (!host || !snapshot || !hasTables) return;
    let current = true;
    void host.readInspectionFiles(snapshot.path).then(files => {
      if (current) setInventory({ files });
    }, error => {
      if (current) setInventory({ error: explain(error) });
    });
    return () => { current = false; };
  }, [host, snapshot, hasTables]);

  let editor;
  if (inventory && 'error' in inventory) editor = <p role="alert">{inventory.error}</p>;
  else if (inventory && snapshot && host && table) {
    try {
      const schema = readTableSchema(table.id, inventory.files);
      const source = inspectProject(snapshot, inventory.files).sources.find(item => item.kind === 'table' && item.id === table.id);
      const services = source?.evidence.filter(file => file.exists && /^src\/generated\/services\/[\w$]+Service\.ts$/.test(file.path));
      editor = <QueryEditor key={table.id} schema={schema} servicePath={services?.length === 1 ? services[0].path : undefined}
        copy={host.copy} />;
    } catch (error) {
      editor = <p role="alert">{explain(error)}</p>;
    }
  }

  return <section className="project-inspector" aria-labelledby="query-title">
    <header className="inspector-heading">
      <div>
        <h1 id="query-title">Query Builder</h1>
        <p>Build a Power Apps SDK query from a registered Dataverse table.</p>
      </div>
    </header>
    {!opened && <p className="inspector-state">Open a Code Apps project to build a query.</p>}
    {opened && !tables.length && <p className="inspector-state">This project has no registered Dataverse tables.</p>}
    {table && <div className="inspector-toolbar">
      <label>Dataverse table{' '}
        <select value={table.id} onChange={event => setSelected(event.target.value)}>
          {tables.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </div>}
    {table && <div className="inspector-category">
      {editor ?? <p role="status">Reading the generated schema…</p>}
    </div>}
  </section>;
}

function QueryEditor({ schema, servicePath, copy }: {
  schema: ReturnType<typeof readTableSchema>;
  servicePath?: string;
  copy: (snippet: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [filterColumn, setFilterColumn] = useState('');
  const [operator, setOperator] = useState<'eq' | 'ne' | 'contains'>('eq');
  const [filterValue, setFilterValue] = useState('');
  const [sortColumn, setSortColumn] = useState('');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [top, setTop] = useState('50');
  const [copyStatus, setCopyStatus] = useState('');
  const columns = queryColumns(schema.columns);
  const visible = columns.filter(([id]) => id.includes(search.trim().toLowerCase()));
  const filterType = schema.columns.get(filterColumn);
  const service = servicePath?.split('/').at(-1)?.replace(/\.ts$/, '');
  let snippet = '';
  let issue = '';
  if (selected.length) {
    try {
      snippet = formatQuery(buildQuery(schema.columns, {
        select: selected, top,
        filter: filterColumn ? { column: filterColumn, operator, value: filterValue } : undefined,
        sort: sortColumn ? { column: sortColumn, direction } : undefined,
      }), service);
    } catch (error) {
      issue = explain(error);
    }
  }
  async function copyQuery() {
    try { await copy(snippet); setCopyStatus('Query copied.'); }
    catch (error) { setCopyStatus(`Could not copy the query. ${explain(error)}`); }
  }
  if (!columns.length) return <p>No supported scalar columns were found in <code>{schema.path}</code>.</p>;

  return <div className="query-builder" onChange={() => setCopyStatus('')}>
    <fieldset>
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
    </fieldset>
    <section className="query-preview" aria-labelledby="query-preview-title">
      <h2 id="query-preview-title">TypeScript preview</h2>
      {servicePath ? <p>Import the generated service from <code>{servicePath}</code>.</p>
        : <p>Pass these options to the generated table service’s <code>getAll</code> method.</p>}
      {!selected.length && <p>Select at least one column to generate a query.</p>}
      {issue && <p className="warning" role="status">{issue}</p>}
      {snippet && <pre><code>{snippet}</code></pre>}
      <button className="primary" disabled={!snippet} onClick={() => void copyQuery()}>Copy query</button>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </section>
  </div>;
}
