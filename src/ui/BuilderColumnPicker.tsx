import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

export function BuilderColumnPicker({ columns, selected, setSelected }: {
  columns: readonly [string, string][];
  selected: readonly string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
}) {
  const [search, setSearch] = useState('');
  const visible = columns.filter(([id]) => id.includes(search.trim().toLowerCase()));
  return <fieldset className="query-selection">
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
  </fieldset>;
}
