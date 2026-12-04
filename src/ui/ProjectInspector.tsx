import type { InspectionStatus, ProjectInspection } from '../core/inspection';
import type { Kind } from '../core/model';
import './project-inspector.css';

const categories: { kind: Kind; label: string }[] = [
  { kind: 'table', label: 'Dataverse tables' },
  { kind: 'api', label: 'Custom APIs' },
  { kind: 'flow', label: 'Cloud flows' },
];

interface ProjectInspectorProps {
  inspection?: ProjectInspection;
  loading: boolean;
  error: string;
  projectPath?: string;
}

const statusLabels: Record<InspectionStatus, string> = {
  present: 'Expected files present',
  missing: 'Files missing',
  unknown: 'Unable to verify',
};

export function ProjectInspector({ inspection, loading, error, projectPath }: ProjectInspectorProps) {
  const report = !loading && !error ? inspection : undefined;

  return <section className="project-inspector" aria-labelledby="inspector-title" aria-busy={loading}>
    <header className="inspector-heading">
      <div>
        <h1 id="inspector-title">Project Inspector</h1>
        <p>Review registered sources and their local files.</p>
      </div>
      {report && <dl className="inspector-environment">
        <dt>Target environment</dt>
        <dd><code>{report.environmentId}</code></dd>
      </dl>}
    </header>

    {loading && <p className="inspector-state" role="status">Inspecting the project files…</p>}
    {!loading && error && <p className="inspector-state warning" role="alert">{error}</p>}
    {!loading && !error && !report && <p className="inspector-state">
      {projectPath ? 'Project files are unavailable.' : 'Open a Code Apps project to inspect its registered sources.'}
    </p>}
    {report && categories.map(({ kind, label }) => {
      const sources = report.sources.filter(source => source.kind === kind);
      return <section className="inspector-category" aria-labelledby={`inspector-${kind}`} key={kind}>
        <h2 id={`inspector-${kind}`}>{label} <span>{sources.length}</span></h2>
        {sources.length === 0 ? <p className="inspector-empty">No registrations found.</p>
          : <ul className="inspector-sources">
            {sources.map(source => {
              const missing = source.status === 'missing';
              return <li key={source.id}>
                <details open={missing}>
                  <summary>
                    <span className="inspector-source-name">
                      <strong>{source.name}</strong>
                      {source.id !== source.name && <code>{source.id}</code>}
                    </span>
                    <span className={`inspector-file-status${missing ? ' warning' : ''}`}>
                      {statusLabels[source.status]}
                    </span>
                  </summary>
                  {source.status === 'unknown' && <p className="inspector-evidence-note">
                    The local metadata does not identify all expected file paths.
                  </p>}
                  <ul aria-label={`Files for ${source.name}`} className="inspector-evidence">
                    {source.evidence.map(file => <li key={file.path}>
                      <code>{file.path}</code>
                      <span className={file.exists ? undefined : 'warning'}>{file.exists ? 'Present' : 'Missing'}</span>
                    </li>)}
                  </ul>
                </details>
              </li>;
            })}
          </ul>}
      </section>;
    })}
  </section>;
}
