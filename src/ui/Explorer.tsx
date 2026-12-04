import { useEffect, useRef, useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { environmentIssue, isExisting, normalize, parseProject, sourceKey } from '../core/model';
import type { Column, Connection, Kind, Project, ProjectSnapshot, Source } from '../core/model';
import { executePlan, review } from '../core/execution';
import type { CommandOutcome, Plan } from '../core/execution';
import { inspectProject } from '../core/inspection';
import type { ProjectInspection } from '../core/inspection';
import { ProjectInspector } from './ProjectInspector';

const kinds: Record<Kind, string> = { table: 'Tables', api: 'Custom APIs', flow: 'Cloud flows' };
const hints: Record<Kind, string> = {
  table: 'Inspect column metadata or select tables to add to your project.',
  api: 'Browse public Dataverse Custom API actions and functions.',
  flow: 'Browse solution-aware instant flows with a Power Apps trigger.',
};

type OpenProject = { snapshot: ProjectSnapshot; project: Project };
const outcomeLabels: Record<CommandOutcome['status'], string> = {
  added: 'Added', failed: 'Failed', skipped: 'Skipped', 'not-run': 'Not run',
};
const outcomeId = (source: Source) => `outcome-${source.kind}-${normalize(source.id)}`;

export function Explorer({ host }: { host: Pptb | null }) {
  const [module, setModule] = useState<'explorer' | 'inspector'>('explorer');
  const [opened, setOpened] = useState<OpenProject>();
  const [inspection, setInspection] = useState<{
    snapshot: ProjectSnapshot; result?: ProjectInspection; error?: string;
  }>();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [kind, setKind] = useState<Kind>('table');
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState<Record<string, Source>>({});
  const [filter, setFilter] = useState('');
  const [inspected, setInspected] = useState<Source>();
  const [columns, setColumns] = useState<Column[]>();
  const [catalogError, setCatalogError] = useState('');
  const [columnError, setColumnError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [plan, setPlan] = useState<Plan>();
  const [results, setResults] = useState<CommandOutcome[]>([]);
  const [failures, setFailures] = useState<Record<string, CommandOutcome>>({});
  const action = useRef(false);
  const reviewTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (plan) reviewTitle.current?.focus();
  }, [plan]);

  const projectSnapshot = opened?.snapshot;
  useEffect(() => {
    if (module !== 'inspector' || !host || !projectSnapshot) return;
    let current = true;
    void host.readInspectionFiles(projectSnapshot.path)
      .then(files => {
        if (current) setInspection({ snapshot: projectSnapshot, result: inspectProject(projectSnapshot, files) });
      })
      .catch(error => {
        if (current) setInspection({ snapshot: projectSnapshot, error: explain(error) });
      });
    return () => { current = false; };
  }, [module, host, projectSnapshot]);

  useEffect(() => {
    if (!host) return;
    let generation = 0;
    let themeGeneration = 0;
    async function refreshTheme() {
      const current = ++themeGeneration;
      const theme = await Promise.resolve().then(() => host!.theme()).catch(() => undefined);
      if (current !== themeGeneration) return;
      if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
      else delete document.documentElement.dataset.theme;
    }
    async function refresh() {
      const current = ++generation;
      try {
        const next = await host!.connection();
        if (current === generation) setConnection(next);
      } catch (error) {
        if (current === generation) {
          setConnection(null);
          setMessage(explain(error));
        }
      }
    }
    void refresh();
    void refreshTheme();
    const unsubscribe = host.subscribe(() => {
      setConnection(null);
      setSelected({});
      setPlan(undefined);
      setSources([]);
      setCatalogError('');
      setInspected(undefined);
      setLoading(true);
      setRevision(value => value + 1);
      void refresh();
    }, () => void refreshTheme());
    return () => {
      generation++;
      themeGeneration++;
      delete document.documentElement.dataset.theme;
      unsubscribe();
    };
  }, [host]);

  const connectionKey = connection?.key;
  const connectedEnvironment = connection?.environmentId;
  useEffect(() => {
    if (!host || !connectionKey) return;
    let current = true;
    void host.discover(kind).then(rows => {
      if (current) setSources(rows);
    }, error => {
      if (current) setCatalogError(explain(error));
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [host, connectionKey, connectedEnvironment, kind, revision]);

  useEffect(() => {
    if (!host || !inspected || !connectionKey) return;
    let current = true;
    void host.columns(inspected.id).then(rows => {
      if (current) setColumns(rows);
    }, error => { if (current) setColumnError(explain(error)); });
    return () => { current = false; };
  }, [host, inspected, connectionKey, connectedEnvironment]);

  const issue = opened ? environmentIssue(opened.project, connection) : undefined;
  const pending = Object.values(selected).filter(source => opened && !isExisting(opened.project, source));
  const retry = results.filter(result => ['failed', 'not-run'].includes(result.status)
    && opened && !isExisting(opened.project, result.source)).map(result => result.source);
  const earlierFailures = Object.values(failures).filter(result => opened && isExisting(opened.project, result.source)
    && !results.some(current => current.command === result.command && current.status === 'failed'));
  const visible = sources.filter(source => normalize(`${source.name} ${source.id} ${source.detail ?? ''}`).includes(normalize(filter)));
  const catalogLoading = Boolean(connectionKey && loading);
  const currentInspection = inspection?.snapshot === projectSnapshot ? inspection : undefined;

  async function loadProject(path: string) {
    const snapshot = await host!.readProject(path);
    setOpened({ snapshot, project: parseProject(snapshot) });
  }

  async function openProject() {
    if (!host || action.current) return;
    action.current = true;
    setBusy(true);
    setMessage('');
    try {
      const path = await host.choose();
      if (!path) return;
      await loadProject(path);
      setSelected({});
      setPlan(undefined);
      setResults([]);
      setFailures({});
      setConnection(await host.connection());
    } catch (error) {
      setMessage(explain(error));
    } finally {
      action.current = false;
      setBusy(false);
    }
  }

  async function reload() {
    if (!host || action.current) return;
    action.current = true;
    setBusy(true);
    setMessage('');
    setSelected({});
    setPlan(undefined);
    setLoading(true);
    setCatalogError('');
    setInspected(undefined);
    setSources([]);
    try {
      if (opened) {
        setOpened(undefined);
        await loadProject(opened.snapshot.path);
      }
    } catch (error) {
      setMessage(explain(error));
    } finally {
      try { setConnection(await host.connection()); }
      catch (error) { setConnection(null); setMessage(explain(error)); }
      setRevision(value => value + 1);
      action.current = false;
      setBusy(false);
    }
  }

  function changeKind(next: Kind) {
    if (kind === next) return;
    setKind(next);
    setFilter('');
    setInspected(undefined);
    setSources([]);
    setCatalogError('');
    setLoading(true);
  }

  function toggle(source: Source) {
    const key = sourceKey(source);
    setSelected(current => {
      const updated = { ...current };
      if (updated[key]) delete updated[key];
      else updated[key] = source;
      return updated;
    });
  }

  function preview(sources: Source[]) {
    if (!opened) return;
    setMessage('');
    try { setPlan(review(opened.snapshot, connection, sources)); }
    catch (error) { setMessage(explain(error)); }
  }

  async function confirm() {
    if (!plan || !host || action.current) return;
    action.current = true;
    setBusy(true);
    setPlan(undefined);
    setResults([]);
    setMessage('');
    try {
      await executePlan(plan, host, result => {
        setResults(current => [...current, result]);
        if (result.status === 'failed' || result.status === 'added') {
          setFailures(current => {
            const key = sourceKey(result.source);
            const updated = { ...current };
            if (result.status === 'failed') updated[key] = result;
            else delete updated[key];
            return updated;
          });
        }
      });
      setMessage('Batch complete.');
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setOpened(undefined);
      try { await loadProject(plan.snapshot.path); }
      catch (error) { setMessage(current => [current, explain(error)].filter(Boolean).join(' ')); }
      setSelected({});
      action.current = false;
      setBusy(false);
    }
  }

  return <main>
    <header className="masthead">
      <strong className="brand">
        <img src={`${import.meta.env.BASE_URL}studio.svg`} alt="" width={48} height={48} />
        Code Apps Studio
      </strong>
      <span className="connection">{connection ? connection.name : 'Toolbox disconnected'}</span>
    </header>

    <nav className="module-navigation" aria-label="Studio modules">
      <button aria-pressed={module === 'explorer'} onClick={() => setModule('explorer')}>Data Source Explorer</button>
      <button aria-pressed={module === 'inspector'} disabled={busy || Boolean(plan)}
        onClick={() => setModule('inspector')}>Project Inspector</button>
    </nav>

    <section className="project" aria-label="Code Apps project">
      <div>
        <span className="eyebrow">PROJECT</span>
        <h2>{opened?.project.name ?? 'Open a Code Apps project'}</h2>
        <p className="path">{opened?.snapshot.path ?? 'Choose the folder that contains power.config.json.'}</p>
      </div>
      <div className="actions">
        {host && <button disabled={busy} onClick={() => void reload()}>Reload</button>}
        <button className="primary" disabled={!host?.canChoose || busy || Boolean(plan)} onClick={() => void openProject()}>
          {opened ? 'Change folder' : 'Open folder'}
        </button>
      </div>
    </section>

    {!host && <p className="notice">Load this tool in Power Platform Toolbox to access local project folders and Dataverse.</p>}
    {host && !host.canChoose && <p className="notice">Folder selection is unavailable in this Toolbox host.</p>}
    {opened && module === 'explorer' && <p className={issue ? 'notice warning' : 'notice environment'}>
      {issue ?? 'Project and Toolbox environments match.'}
      <small>Project <code>{opened.project.environmentId}</code> · Toolbox <code>{connectedEnvironment ?? 'Unverified'}</code></small>
    </p>}
    {message && <p role="status" className="notice">{message}</p>}

    {module === 'inspector' ? <ProjectInspector
      inspection={currentInspection?.result} error={currentInspection?.error ?? ''}
      loading={Boolean(projectSnapshot && !currentInspection)} projectPath={projectSnapshot?.path}
    /> : <>
    <section className="explorer" aria-labelledby="explorer-title">
      <div className="explorer-heading">
        <h1 id="explorer-title">Data Source Explorer</h1>
        <p>{hints[kind]}</p>
      </div>
      <div className="toolbar">
        <nav aria-label="Data source type">
          {(Object.keys(kinds) as Kind[]).map(key => <button key={key} aria-pressed={kind === key}
            disabled={busy || Boolean(plan)} onClick={() => changeKind(key)}>{kinds[key]}</button>)}
        </nav>
        <input type="search" aria-label="Filter data sources" placeholder="Filter by name or ID"
          value={filter} onChange={event => setFilter(event.target.value)} />
      </div>
      <div className={inspected ? 'content split' : 'content'}>
        <section aria-label={kinds[kind]}>
          {(!connectionKey || catalogLoading || catalogError || !visible.length) && <p className="empty" role="status">
            {!connectionKey ? 'Connect to Dataverse in Toolbox to browse available sources.'
              : catalogLoading ? 'Loading data sources…' : catalogError || 'No matching data sources.'}
          </p>}
          {connectionKey && !catalogLoading && !catalogError && visible.length > 0 && <ul className="sources">
            {visible.map(source => {
              const key = sourceKey(source);
              const existing = opened && isExisting(opened.project, source);
              return <li key={key}>
                <label>
                  <input type="checkbox" aria-label={`${source.name} (${source.id})`} checked={Boolean(selected[key]) && !existing}
                    disabled={!opened || Boolean(issue) || existing || busy || Boolean(plan)} onChange={() => toggle(source)} />
                  <span><strong>{source.name}</strong><code>{source.id}</code></span>
                </label>
                {existing && (failures[key]
                  ? <a className="existing warning" href={`#${outcomeId(source)}`}>Registered after failure</a>
                  : <span className="existing">Added</span>)}
                {source.detail && <span className="detail">{source.detail}</span>}
                {source.kind === 'table' && <button disabled={busy} onClick={() => {
                  if (inspected?.id === source.id) return;
                  setInspected(source); setColumns(undefined); setColumnError('');
                }}>Columns<span className="sr-only"> for {source.name}</span></button>}
              </li>;
            })}
          </ul>}
        </section>
        {inspected && <aside aria-label="Column inspector">
          <div className="aside-heading"><h2>{inspected.name}</h2><button onClick={() => setInspected(undefined)}>Close</button></div>
          {columns ? <table><thead><tr><th>Column</th><th>Type</th></tr></thead><tbody>
            {columns.map(column => <tr key={column.id}><td>{column.name}<code>{column.id}</code></td><td>{column.type || 'Unknown'}</td></tr>)}
          </tbody></table> : <p role="status">{columnError || 'Loading columns…'}</p>}
          {columns?.length === 0 && <p>No columns found.</p>}
        </aside>}
      </div>
      <footer>
        <span aria-live="polite">{pending.length} selected{busy ? ' · Working…' : ''}</span>
        <div className="actions">
          <button disabled={!pending.length || busy || Boolean(plan)} onClick={() => setSelected({})}>Clear</button>
          <button className="primary" disabled={!pending.length || Boolean(issue) || busy || Boolean(plan)} onClick={() => preview(pending)}>Preview commands</button>
        </div>
      </footer>
    </section>

    {plan && <section className="review" aria-labelledby="review-title">
      <h2 ref={reviewTitle} tabIndex={-1} id="review-title">
        Review {plan.entries.length} {plan.entries.length === 1 ? 'command' : 'commands'}
      </h2>
      <p>Run in <code>{plan.snapshot.path}</code>. The Microsoft CLI updates the local project and generates its data source files.</p>
      <pre>{plan.entries.map(entry => entry.command).join('\n')}</pre>
      {!host?.canRun && <p>Copy these commands and run them from the project folder. This Toolbox host does not support terminal execution.</p>}
      <div className="actions">
        <button onClick={() => setPlan(undefined)}>Cancel</button>
        <button className="primary" disabled={!host?.canRun || busy} onClick={() => void confirm()}>Confirm and run</button>
      </div>
    </section>}
    {results.length > 0 && <section className="review" aria-label="Command results">
      <h2>Command results</h2>
      {[...results, ...earlierFailures].map(result => <details key={`${result.status}-${result.command}`}
        id={result.status === 'failed' ? outcomeId(result.source) : undefined} open={result.status === 'failed'}>
        <summary>{outcomeLabels[result.status]} · <code>{result.command}</code></summary>
        {result.status === 'failed' && opened && isExisting(opened.project, result.source)
          && <p>Registration found after failure. Check the generated files before using this source.</p>}
        {result.output && <pre>{result.output}</pre>}
      </details>)}
      {retry.length > 0 && <button className="retry" disabled={!host || busy || Boolean(issue) || Boolean(plan)}
        onClick={() => preview(retry)}>Preview remaining commands</button>}
    </section>}
    </>}
  </main>;
}
