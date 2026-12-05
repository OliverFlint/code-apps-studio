import { useEffect, useRef, useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { environmentIssue, normalize, parseProject, sourceKey } from '../core/model';
import type { Connection, Kind, Project, ProjectSnapshot, RegisteredSource } from '../core/model';
import { compareCloudFlow, compareCustomApi, compareTableColumns, readTableSchema } from '../core/schema-drift';
import type { ColumnDifference, DriftFinding } from '../core/schema-drift';

const findingLabels: Record<ColumnDifference['status'], string> = {
  missing: 'Missing from Dataverse metadata',
  'type-changed': 'Type changed',
  'live-only': 'Dataverse only',
  'type-unknown': 'Unable to compare types',
};
const sourceLabels: Record<Kind, string> = { table: 'Dataverse table', api: 'Custom API', flow: 'Cloud flow' };
type SourceResult = { source: RegisteredSource } & ({ path: string; findings: DriftFinding[] } | { error: string });

export function SchemaDriftChecker({ host, connection, opened }: {
  host: Pptb | null;
  connection: Connection | null;
  opened?: { snapshot: ProjectSnapshot; project: Project };
}) {
  const [selected, setSelected] = useState('');
  const [progress, setProgress] = useState<{ completed: number; total: number }>();
  const [error, setError] = useState('');
  const [report, setReport] = useState<{ environmentId: string; results: SourceResult[] }>();
  const activeCheck = useRef<AbortController | null>(null);
  useEffect(() => () => activeCheck.current?.abort(), []);
  const sources = [...new Map(opened?.project.registered.map(source => [sourceKey(source), source])).values()];
  const source = sources.find(item => sourceKey(item) === selected) ?? sources[0];
  const issue = opened && environmentIssue(opened.project, connection);

  async function compare(selection: RegisteredSource[]) {
    if (!host || !opened || !connection || !selection.length || issue || activeCheck.current) return;
    const controller = new AbortController();
    activeCheck.current = controller;
    setProgress({ completed: 0, total: selection.length });
    setError('');
    setReport(undefined);
    try {
      const snapshot = await host.readProject(opened.snapshot.path);
      const project = parseProject(snapshot);
      const currentConnection = await host.connection();
      const currentIssue = environmentIssue(project, currentConnection);
      if (currentIssue) throw new Error(currentIssue);
      if (currentConnection?.key !== connection.key
        || normalize(project.environmentId) !== normalize(opened.project.environmentId)
        || snapshot.config !== opened.snapshot.config) {
        throw new Error('The project or Toolbox connection changed. Reload before comparing again.');
      }
      let inventory: ReturnType<Pptb['readInspectionFiles']> | undefined;
      const results: SourceResult[] = [];
      for (const item of selection) {
        if (controller.signal.aborted) return;
        try {
          if (!project.registered.some(candidate => sourceKey(candidate) === sourceKey(item))) {
            throw new Error('This source is no longer registered. Reload the project.');
          }
          if (item.kind === 'flow') {
            const flow = await host.flowMetadata(item.id, item.flowResourceId);
            results.push({ source: item, path: 'power.config.json', findings: compareCloudFlow(item.id, flow) });
          } else {
            const files = await (inventory ??= host.readInspectionFiles(snapshot.path));
            if (controller.signal.aborted) return;
            if (item.kind === 'api') {
              results.push({ source: item, ...compareCustomApi(item.id, files, await host.customApiContract(item.id)) });
            } else {
              const local = readTableSchema(item.id, files);
              const columns = await host.columns(item.id);
              results.push({ source: item, path: local.path, findings: compareTableColumns(local.columns, columns).map(row => ({
                label: row.id, status: findingLabels[row.status], local: row.localType, live: row.liveType,
              })) });
            }
          }
        } catch (failure) {
          results.push({ source: item, error: explain(failure) });
        }
        if (controller.signal.aborted) return;
        const latestConnection = await host.connection();
        if (controller.signal.aborted) return;
        if (latestConnection?.key !== connection.key || environmentIssue(project, latestConnection)) {
          throw new Error('The Toolbox connection changed during the comparison. Try again in the matching environment.');
        }
        setProgress({ completed: results.length, total: selection.length });
      }
      setReport({ environmentId: project.environmentId, results });
    } catch (failure) {
      if (!controller.signal.aborted) setError(explain(failure));
    } finally {
      if (!controller.signal.aborted) setProgress(undefined);
      activeCheck.current = null;
    }
  }

  return <section className="project-inspector" aria-labelledby="drift-title">
    <header className="inspector-heading">
      <div>
        <h1 id="drift-title">Schema Drift Checker</h1>
        <p>Compare registered data sources with Dataverse metadata in the matching environment.</p>
      </div>
    </header>
    {!opened && <p className="inspector-state">Open a valid Code Apps project to compare its registered sources.</p>}
    {opened && !sources.length && <p className="inspector-state">This project has no registered sources to compare.</p>}
    {source && <div className="inspector-toolbar">
      <label>
        Data source{' '}
        <select value={sourceKey(source)} disabled={Boolean(progress)} onChange={event => {
          setSelected(event.target.value);
          setReport(undefined);
          setError('');
        }}>
          {sources.map(item => <option key={sourceKey(item)} value={sourceKey(item)}>
            {sourceLabels[item.kind]} · {item.name}
          </option>)}
        </select>
      </label>
      <div className="actions">
        <button disabled={!host || Boolean(issue) || Boolean(progress)} onClick={() => void compare([source])}>Compare schema</button>
        <button className="primary" disabled={!host || Boolean(issue) || Boolean(progress)} onClick={() => void compare(sources)}>Compare all</button>
      </div>
    </div>}
    {progress && <p className="inspector-state" role="status">Compared {progress.completed} of {progress.total} sources…</p>}
    {issue && <p className="inspector-state warning" role="status">{issue}</p>}
    {error && <p className="inspector-state warning" role="alert">{error}</p>}
    {report && <section className="inspector-category" aria-labelledby="drift-results">
      <h2 id="drift-results">Comparison results</h2>
      <p>Dataverse environment <code>{report.environmentId}</code></p>
      <p role="status">{report.results.filter(result => !('error' in result)).length} of {report.results.length} sources compared</p>
    </section>}
    {report?.results.map(result => <section className="inspector-category" key={sourceKey(result.source)}>
      <h2>{result.source.name} <span>{sourceLabels[result.source.kind]}</span></h2>
      {'error' in result ? <p className="warning">Unable to compare. {result.error}</p> : <>
      <p>Local evidence <code>{result.path}</code></p>
      {!result.findings.length ? <p>No differences found in the compared metadata.</p> : <>
        {result.source.kind === 'table' && <p>Dataverse-only columns are informational. The generated schema may contain a subset of the table’s columns.</p>}
        <table>
          <thead><tr><th scope="col">{result.source.kind === 'table' ? 'Logical name' : 'Check'}</th><th scope="col">Finding</th>
            <th scope="col">Local</th><th scope="col">Dataverse</th></tr></thead>
          <tbody>{result.findings.map(row => <tr key={row.label}>
            <th scope="row">{row.label}</th><td>{row.status}</td>
            <td>{row.local || '—'}</td><td>{row.live || '—'}</td>
          </tr>)}</tbody>
        </table>
      </>}
      </>}
    </section>)}
  </section>;
}
