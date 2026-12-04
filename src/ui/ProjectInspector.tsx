import { useState } from 'react';
import type { inspectCodeAppsDependencies, InspectionStatus, ProjectInspection } from '../core/inspection';
import { environmentIssue } from '../core/model';
import type { Connection, Kind } from '../core/model';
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
  projectEnvironmentId?: string;
  configError?: string;
  dependencies?: ReturnType<typeof inspectCodeAppsDependencies>;
  dependencyError?: string;
  connection: Connection | null;
  cliStatus?: string;
  cliCommand?: string;
  checkingCli: boolean;
  recheckCli?: () => void;
}

const statusLabels: Record<InspectionStatus, string> = {
  present: 'Expected files present',
  missing: 'Files missing',
  unknown: 'Unable to verify',
};

export function CliCommandInstructions({ command }: { command: string }) {
  return <>
    <p>Run this in your terminal.</p>
    <pre className="cli-install-command"><code>{command}</code></pre>
  </>;
}

export function ProjectInspector({
  inspection, loading, error, projectPath, projectEnvironmentId, configError, connection, dependencies, dependencyError,
  cliStatus, cliCommand, checkingCli, recheckCli,
}: ProjectInspectorProps) {
  const [issuesOnly, setIssuesOnly] = useState(false);
  const report = !loading && !error ? inspection : undefined;
  const sources = report?.sources ?? [];
  const missingCount = sources.filter(source => source.status === 'missing').length;
  const unknownCount = sources.filter(source => source.status === 'unknown').length;
  const visibleSources = issuesOnly ? sources.filter(source => source.status !== 'present') : sources;
  const alignmentIssue = projectEnvironmentId ? environmentIssue({ environmentId: projectEnvironmentId }, connection) : undefined;
  const alignmentStatus = !connection ? 'Disconnected'
    : !connection.environmentId || !projectEnvironmentId ? 'Unable to verify'
    : alignmentIssue ? 'Mismatch' : 'Match';
  const sdk = dependencies?.filter(item => item.name === '@microsoft/power-apps');
  const dependencyStatus = dependencyError ? 'Unable to verify' : !dependencies ? 'Checking…'
    : !sdk?.length ? 'SDK not declared' : dependencies.some(item => !item.specifier)
      ? 'Invalid dependency declaration' : 'SDK declared';

  return <section className="project-inspector" aria-labelledby="inspector-title" aria-busy={loading}>
    <header className="inspector-heading">
      <div>
        <h1 id="inspector-title">Project Inspector</h1>
        <p>Check project readiness and review the local files behind registered sources.</p>
      </div>
      {projectEnvironmentId && <dl className="header-environment inspector-environment">
        <dt>Target environment</dt>
        <dd><code>{projectEnvironmentId}</code></dd>
      </dl>}
    </header>

    {cliStatus && <section className="inspector-readiness" aria-labelledby="cli-check-title">
      <h2 id="cli-check-title">Power Apps CLI</h2>
      <dl>
        <div>
          <dt>Installation</dt>
          <dd role="status">{cliStatus}
            {cliCommand && <CliCommandInstructions command={cliCommand} />}
          </dd>
          {recheckCli && <dd><button disabled={checkingCli} onClick={recheckCli}>
            {checkingCli ? 'Checking Power Apps CLI…' : 'Recheck Power Apps CLI'}
          </button></dd>}
        </div>
      </dl>
    </section>}

    {projectPath && <section className="inspector-readiness" aria-labelledby="readiness-title">
      <h2 id="readiness-title">Project readiness</h2>
      <dl>
        <div>
          <dt>Project configuration</dt>
          <dd><strong>{configError ? 'Needs attention' : projectEnvironmentId ? 'Valid' : 'Checking…'}</strong></dd>
          <dd><code>power.config.json</code>{configError && <> · {configError} Check the file and reload the project.</>}</dd>
        </div>
        <div>
          <dt>Environment alignment</dt>
          <dd><strong>{alignmentStatus}</strong></dd>
          <dd>{connection ? <>Toolbox: {connection.name}{connection.environmentId && <> · <code>{connection.environmentId}</code></>}</>
            : 'Connect to a Dataverse environment in Toolbox.'}</dd>
          {connection && alignmentIssue && <dd>{alignmentIssue}{alignmentStatus === 'Mismatch' && ' Select the matching Toolbox connection or project.'}</dd>}
          {connection && !projectEnvironmentId && <dd>A valid project environment ID is required for comparison.</dd>}
        </div>
        <div>
          <dt>Code Apps dependencies</dt>
          <dd><strong>{dependencyStatus}</strong></dd>
          <dd><code>package.json</code>{dependencyError && <> · {dependencyError}</>}</dd>
          {dependencies && !sdk?.length && <dd>Check which package declares <code>@microsoft/power-apps</code> for this app.</dd>}
          {dependencies?.map(({ name, section, specifier }) => <dd key={`${section}:${name}`}>
            <code>{name}</code> · <code>{specifier || 'Missing or invalid version specifier'}</code> · {section}
          </dd>)}
        </div>
        <div>
          <dt>Registered source files</dt>
          <dd><strong>{report ? missingCount ? 'Files missing' : unknownCount ? 'Unable to verify'
            : sources.length ? 'Expected files present' : 'No registrations found'
            : loading ? 'Checking…' : 'Unable to verify'}</strong></dd>
          {report && (missingCount > 0 || unknownCount > 0) && <dd>Review the file evidence under the registered sources below.</dd>}
          {configError && <dd>Fix the project configuration and reload to inspect source files.</dd>}
        </div>
      </dl>
    </section>}

    {loading && <p className="inspector-state" role="status">Inspecting the project files…</p>}
    {!loading && error && <p className="inspector-state warning" role="alert">{error}</p>}
    {!loading && !error && !report && !configError && <p className="inspector-state">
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
