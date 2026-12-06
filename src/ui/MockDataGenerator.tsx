import { useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { identifier } from '../core/model';
import { canFormatMockText, formatMockRows, generateMockRows, mockColumns, mockScenarios, mockTextFormats } from '../core/mock-data';
import type { MockScenario, MockTextFormat } from '../core/mock-data';
import type { readTableSchema } from '../core/schema-drift';
import { BuilderColumnPicker } from './BuilderColumnPicker';
import { CodePreview } from './CodePreview';
import { RegisteredTablePicker } from './RegisteredTablePicker';
import type { TablePickerContext } from './RegisteredTablePicker';
import { SnippetActions } from './SnippetActions';

export function MockDataGenerator({ host, opened }: TablePickerContext) {
  return <RegisteredTablePicker host={host} opened={opened} title="Mock Data Generator"
    description="Generate synthetic Dataverse rows for offline development and tests."
    renderEditor={(schema, tableId) => host && opened && <MockEditor key={tableId}
      schema={schema} tableId={tableId} host={host} projectPath={opened.snapshot.path} />} />;
}

function MockEditor({ schema, tableId, host, projectPath }: {
  schema: ReturnType<typeof readTableSchema>;
  tableId: string;
  host: Pptb;
  projectPath: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [count, setCount] = useState('10');
  const [seed, setSeed] = useState('1');
  const [scenario, setScenario] = useState<MockScenario>('typical');
  const [formats, setFormats] = useState<ReadonlyMap<string, MockTextFormat>>(() => new Map());
  const columns = mockColumns(schema);
  const textColumns = selected.filter(id => canFormatMockText(schema.columns.get(id)));
  let snippet = '';
  let issue = '';
  if (selected.length) {
    try { snippet = formatMockRows(generateMockRows(schema, selected, count, seed, formats, scenario)); }
    catch (error) { issue = explain(error); }
  }
  if (!columns.length) return <p>No supported columns were found in <code>{schema.path}</code>.</p>;

  return <div className="query-builder">
    <BuilderColumnPicker columns={columns} selected={selected} setSelected={setSelected} />
    <fieldset className="query-options">
      <legend>Fixture options</legend>
      <label>Scenario <select value={scenario} onChange={event => setScenario(event.target.value as MockScenario)}>
        {mockScenarios.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      {scenario === 'missing' && <p>{selected.some(id => id !== schema.primaryId && schema.optionalColumns.has(id))
        ? 'Leaves some fields blank where the schema identifies them as optional.'
        : 'Select a column identified as optional in the generated schema.'}</p>}
      {scenario === 'boundary' && <p>Includes zeroes, calendar boundaries, and long sample text up to 256 characters.</p>}
      {scenario === 'choices' && <p>Uses each available code for every selected choice column.</p>}
      <label>Row count <input type="number" min="1" max="100" step="1"
        value={count} onChange={event => setCount(event.target.value)} /></label>
      <label>Seed <input type="number" min="0" max="4294967295" step="1"
        value={seed} onChange={event => setSeed(event.target.value)} /></label>
      {schema.primaryId && columns.some(([id]) => id === schema.primaryId)
        && <p>Each row includes <code>{schema.primaryId}</code> for use as a row key.</p>}
      {textColumns.length > 0 && <div className="mock-column-formats" role="group" aria-labelledby="mock-formats-title">
        <strong id="mock-formats-title">Column formats</strong>
        {textColumns.map(id => <label key={id}><code>{id}</code>
          <select value={formats.get(id) ?? 'text'} onChange={event => {
            const format = event.target.value as MockTextFormat;
            setFormats(current => new Map(current).set(id, format));
          }}>
            {mockTextFormats.map(([format, label]) => <option key={format} value={format}>{label}</option>)}
          </select>
        </label>)}
      </div>}
    </fieldset>
    <section className="query-preview" aria-labelledby="mock-preview-title">
      <h2 id="mock-preview-title">TypeScript fixture</h2>
      {!selected.length && <p>Select columns to generate mock rows.</p>}
      {issue && <p className="warning" role="status">{issue}</p>}
      {snippet && <CodePreview code={snippet} language="ts" />}
      <SnippetActions snippet={snippet} projectPath={projectPath}
        filename={`${identifier.test(tableId) ? tableId : 'dataverse'}-mock.ts`} label="fixture" host={host} />
    </section>
  </div>;
}
