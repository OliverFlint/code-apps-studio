import { useState } from 'react';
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
  const [issuesOnly, setIssuesOnly] = useState(false);
  const report = !loading && !error ? inspection : undefined;
  const sources = report?.sources ?? [];
  const missingCount = sources.filter(source => source.status === 'missing').length;
  const unknownCount = sources.filter(source => source.status === 'unknown').length;
  const visibleSources = issuesOnly ? sources.filter(source => source.status !== 'present') : sources;

  return <section className="project-inspector" aria-labelledby="inspector-title" aria-busy={loading}>
    <header className="inspector-heading">
      <div>
        <h1 id="inspector-title">Project Inspector</h1>
        <p>Review registered sources and their local files.</p>
      </div>
      {report && <dl className="header-environment inspector-environment">
        <dt>Target environment</dt>
        <dd><code>{report.environmentId}</code></dd>
      </dl>}
    </header>

    {loading && <p className="inspector-state" role="status">Inspecting the project files…</p>}
    {!loading && error && <p className="inspector-state warning" role="alert">{error}</p>}
    {!loading && !error && !report && <p className="inspector-state">
      {projectPath ? 'Project files are unavailable.' : 'Open a Code Apps project to inspect its registered sources.'}
    </p>}
    {report && <div className="inspector-toolbar">
      <label className="inspector-issue-filter">
        <input type="checkbox" checked={issuesOnly} onChange={event => setIssuesOnly(event.target.checked)} />
        Show issues only
      </label>
      <p className="inspector-issue-counts" role="status">
        <span><strong>{missingCount}</strong> {missingCount === 1 ? 'source' : 'sources'} with missing files</span>
        <span><strong>{unknownCount}</strong> unable to verify</span>
        {issuesOnly && <span>Showing {visibleSources.length} of {sources.length} sources</span>}
      </p>
    </div>}
    {report && issuesOnly && visibleSources.length === 0 && <p className="inspector-filter-empty" role="status">
      {sources.length ? 'No sources have missing files or verification issues.' : 'No registered sources found.'}
    </p>}
    {report && categories.map(({ kind, label }) => {
      const categorySources = visibleSources.filter(source => source.kind === kind);
      if (issuesOnly && categorySources.length === 0) return null;
      return <section className="inspector-category" aria-labelledby={`inspector-${kind}`} key={kind}>
        <h2 id={`inspector-${kind}`}>{label} <span>{categorySources.length}</span></h2>
        {categorySources.length === 0 ? <p className="inspector-empty">No registrations found.</p>
          : <ul className="inspector-sources">
            {categorySources.map(source => {
              const missing = source.status === 'missing';
              return <li key={source.id}>
                <details open={missing}>
                  <summary>
                    <span className="inspector-source-name">
                      <strong>{source.name}</strong>
                      {source.id !== source.name && <code>{source.id}</code>}
                      {source.manifestOnly && <small>Generated reference only</small>}
                    </span>
                    <span className={`inspector-file-status${missing ? ' warning' : ''}`}>
                      {statusLabels[source.status]}
                    </span>
                  </summary>
                  {source.manifestOnly && <p className="inspector-evidence-note">
                    The generated manifest still lists this API. It can retain an entry after removal or incomplete generation.
                  </p>}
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
