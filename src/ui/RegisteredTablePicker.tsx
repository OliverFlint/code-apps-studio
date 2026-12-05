import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { inspectProject } from '../core/inspection';
import type { InspectionFile } from '../core/inspection';
import { readTableSchema } from '../core/schema-drift';
import type { Project, ProjectSnapshot } from '../core/model';

export type TablePickerContext = {
  host: Pptb | null;
  opened?: { snapshot: ProjectSnapshot; project: Project };
};

export function RegisteredTablePicker({ host, opened, title, description, renderEditor }: TablePickerContext & {
  title: string;
  description: string;
  renderEditor: (schema: ReturnType<typeof readTableSchema>, tableId: string, servicePath?: string) => ReactNode;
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
      editor = renderEditor(schema, table.id, services?.length === 1 ? services[0].path : undefined);
    } catch (error) {
      editor = <p role="alert">{explain(error)}</p>;
    }
  }

  return <section className="project-inspector" aria-labelledby="table-builder-title">
    <header className="inspector-heading">
      <div>
        <h1 id="table-builder-title">{title}</h1>
        <p>{description}</p>
      </div>
    </header>
    {!opened && <p className="inspector-state">Open a Code Apps project to choose a registered Dataverse table.</p>}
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
