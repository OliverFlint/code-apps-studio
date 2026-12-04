import { useEffect, useRef, useState } from 'react';
import { explain } from '../adapters/pptb';
import type { Pptb } from '../adapters/pptb';
import { environmentIssue, isExisting, normalize, parseProject, sourceKey } from '../core/model';
import type { Column, Connection, Kind, Project, ProjectSnapshot, Source } from '../core/model';
import { canSelect, executePlan, review } from '../core/execution';
import type { CommandOutcome, Operation, Plan } from '../core/execution';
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
  added: 'Added', refreshed: 'Refreshed', removed: 'Removed', failed: 'Failed', skipped: 'Skipped', 'not-run': 'Not run',
};
const operationLabels: Record<Operation, string> = { add: 'Add', refresh: 'Refresh', remove: 'Remove' };
const kindLabels: Record<Kind, [string, string]> = {
  table: ['table', 'tables'], api: ['Custom API', 'Custom APIs'], flow: ['cloud flow', 'cloud flows'],
};
const outcomeId = (source: Source) => `outcome-${source.kind}-${normalize(source.id)}`;
const cataloguePageSize = 75;

export function Explorer({ host }: { host: Pptb | null }) {
  const [module, setModule] = useState<'explorer' | 'inspector'>('explorer');
  const [opened, setOpened] = useState<OpenProject>();
  const [inspection, setInspection] = useState<{
    snapshot: ProjectSnapshot; result?: ProjectInspection; error?: string;
  }>();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [kind, setKind] = useState<Kind>('table');
  const [operation, setOperation] = useState<Operation>('add');
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState<Record<string, Source>>({});
  const [filter, setFilter] = useState('');
  const [cataloguePage, setCataloguePage] = useState(0);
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
  const cataloguePane = useRef<HTMLElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const focusAfterReview = useRef<'trigger' | 'results' | null>(null);
  const columnsTrigger = useRef<HTMLButtonElement>(null);
  const columnsClose = useRef<HTMLButtonElement>(null);
  const sourceFilter = useRef<HTMLInputElement>(null);
  const restoreColumnsFocus = useRef(false);

  useEffect(() => {
    if (plan) {
      reviewTitle.current?.focus();
    } else if (!busy && focusAfterReview.current) {
      const target = focusAfterReview.current === 'trigger' ? previewTrigger.current : resultsTitle.current;
      target?.focus();
      focusAfterReview.current = null;
    }
  }, [plan, busy]);

  useEffect(() => {
    if (inspected) {
      columnsClose.current?.focus();
    } else if (restoreColumnsFocus.current) {
      const trigger = columnsTrigger.current;
      const target = trigger?.isConnected && !trigger.disabled ? trigger : sourceFilter.current;
      target?.focus();
      restoreColumnsFocus.current = false;
    }
  }, [inspected]);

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
  const pending = Object.values(selected).filter(source => opened && canSelect(opened.project, source, operation));
  const selectionSummary = (Object.keys(kinds) as Kind[]).flatMap(category => {
    const count = pending.filter(source => source.kind === category).length;
    return count ? [`${count} ${kindLabels[category][count === 1 ? 0 : 1]}`] : [];
  }).join(' · ');
  const retry = results.filter(result => ['failed', 'not-run'].includes(result.status)
    && opened && canSelect(opened.project, result.source, result.operation)).map(result => result.source);
  const earlierFailures = Object.values(failures).filter(result => opened && isExisting(opened.project, result.source)
    && !results.some(current => current.command === result.command && current.status === 'failed'));
  const catalogue = operation === 'add' ? sources : [...new Map((opened?.project.registered ?? [])
    .filter(source => source.kind === kind).map(source => [sourceKey(source), source])).values()];
  const visible = catalogue.filter(source => normalize(`${source.name} ${source.id} ${source.detail ?? ''}`).includes(normalize(filter)));
  const lastCataloguePage = Math.max(0, Math.ceil(visible.length / cataloguePageSize) - 1);
  const currentCataloguePage = Math.min(cataloguePage, lastCataloguePage);
  const firstVisible = currentCataloguePage * cataloguePageSize;
  const pageSources = visible.slice(firstVisible, firstVisible + cataloguePageSize);
  const canGoPrevious = currentCataloguePage > 0 && !busy && !plan;
  const canGoNext = currentCataloguePage < lastCataloguePage && !busy && !plan;
  useEffect(() => {
    if (cataloguePane.current) cataloguePane.current.scrollTop = 0;
  }, [currentCataloguePage, filter, kind, operation]);
  const catalogMessage = operation === 'add'
    ? !connectionKey ? 'Connect to Dataverse in Toolbox to browse available sources.'
      : loading ? 'Loading data sources…' : catalogError
    : !opened ? 'Open a Code Apps project to see its registered sources.' : '';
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
    setCataloguePage(0);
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
    setCataloguePage(0);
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

  function preview(sources: Source[], trigger: HTMLButtonElement, requestedOperation = operation) {
    if (!opened) return;
    setMessage('');
    try {
      setPlan(review(opened.snapshot, connection, sources, requestedOperation));
      previewTrigger.current = trigger;
    }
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
        if ((result.status === 'failed' && result.operation === 'add')
          || result.status === 'added' || result.status === 'refreshed' || result.status === 'removed') {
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
      focusAfterReview.current = 'results';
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
        {host && <button disabled={busy || Boolean(plan)} onClick={() => void reload()}>Reload</button>}
        <button className="primary" disabled={!host?.canChoose || busy || Boolean(plan)} onClick={() => void openProject()}>
          {opened ? 'Change folder' : 'Open folder'}
        </button>
      </div>
    </section>

    {!host && <p className="notice">Load this tool in Power Platform Toolbox to access local project folders and Dataverse.</p>}
    {host && !host.canChoose && <p className="notice">Folder selection is unavailable in this Toolbox host.</p>}
    {message && <p role="status" className="notice">{message}</p>}

    {module === 'inspector' ? <ProjectInspector
      inspection={currentInspection?.result} error={currentInspection?.error ?? ''}
      loading={Boolean(projectSnapshot && !currentInspection)} projectPath={projectSnapshot?.path}
    /> : <>
    <section className="explorer" aria-labelledby="explorer-title">
      <div className="explorer-heading">
        <div>
          <h1 id="explorer-title">Data Source Explorer</h1>
          <p>{operation === 'add' ? hints[kind] : `Select registered sources to ${operation} in this project.`}</p>
        </div>
        {opened && <div role="status" className={issue ? 'header-environment warning' : 'header-environment'}>
          <small>{issue ?? 'Project and Toolbox environments match.'}</small>
          {issue ? <small>Project <code>{opened.project.environmentId}</code></small> : <code>{opened.project.environmentId}</code>}
          {issue && <small>Toolbox <code>{connectedEnvironment ?? 'Unverified'}</code></small>}
        </div>}
      </div>
      <div className="toolbar">
        <div className="toolbar-group toolbar-operation">
          <span id="operation-label">Operation</span>
          <nav aria-labelledby="operation-label">
            {(Object.keys(operationLabels) as Operation[]).map(value => <button key={value} aria-pressed={operation === value}
              disabled={busy || Boolean(plan)} onClick={() => {
                if (operation === value) return;
                setOperation(value);
                setCataloguePage(0);
                setSelected({});
                setFilter('');
                setInspected(undefined);
              }}>{operationLabels[value]}</button>)}
          </nav>
        </div>
        <div className="toolbar-group">
          <span id="source-type-label">Source type</span>
          <nav aria-labelledby="source-type-label">
            {(Object.keys(kinds) as Kind[]).map(key => <button key={key} aria-pressed={kind === key}
              disabled={busy || Boolean(plan)} onClick={() => changeKind(key)}>{kinds[key]}</button>)}
          </nav>
        </div>
        <input ref={sourceFilter} type="search" aria-label="Filter data sources" placeholder="Filter by name or ID"
          value={filter} onChange={event => {
            setFilter(event.target.value);
            setCataloguePage(0);
          }} />
      </div>
      <div className={inspected ? 'content split' : 'content'}>
        <section ref={cataloguePane} aria-label={kinds[kind]}>
          {(catalogMessage || !visible.length) && <p className="empty" role="status">
            {catalogMessage || (operation !== 'add' && !filter ? 'No registered data sources in this category.' : 'No matching data sources.')}
          </p>}
          {!catalogMessage && visible.length > 0 && <ul className="sources">
            {pageSources.map(source => {
              const key = sourceKey(source);
              const existing = opened && isExisting(opened.project, source);
              const selectable = opened && canSelect(opened.project, source, operation);
              const unavailable = operation !== 'add' && !selectable;
              const unavailableId = unavailable ? `unavailable-${outcomeId(source)}` : undefined;
              return <li key={key}>
                <label>
                  <input type="checkbox" aria-label={`${source.name} (${source.id})`} checked={Boolean(selected[key]) && Boolean(selectable)}
                    aria-describedby={unavailableId}
                    disabled={!selectable || Boolean(issue) || busy || Boolean(plan)} onChange={() => toggle(source)} />
                  <span>
                    <strong>{source.name}</strong><code>{source.id}</code>
                    {unavailable && <small id={unavailableId} className="source-unavailable">
                      {operationLabels[operation]} requires a unique, supported CLI target.
                    </small>}
                  </span>
                </label>
                {existing && (failures[key]
                  ? <a className="existing warning" href={`#${outcomeId(source)}`}>Registered after failure</a>
                  : operation === 'add' && <span className="existing">Added</span>)}
                {source.detail && <span className="detail">{source.detail}</span>}
                {source.kind === 'table' && operation === 'add' && <button disabled={busy} onClick={event => {
                  columnsTrigger.current = event.currentTarget;
                  if (inspected?.id === source.id) {
                    columnsClose.current?.focus();
                    return;
                  }
                  setInspected(source); setColumns(undefined); setColumnError('');
                }}>Columns<span className="sr-only"> for {source.name}</span></button>}
              </li>;
            })}
          </ul>}
        </section>
        {inspected && <aside aria-label="Column inspector">
          <div className="aside-heading"><h2>{inspected.name}</h2><button ref={columnsClose} onClick={() => {
            restoreColumnsFocus.current = true;
            setInspected(undefined);
          }}>Close</button></div>
          {columns ? <table><thead><tr><th>Column</th><th>Type</th></tr></thead><tbody>
            {columns.map(column => <tr key={column.id}><td>{column.name}<code>{column.id}</code></td><td>{column.type || 'Unknown'}</td></tr>)}
          </tbody></table> : <p role="status">{columnError || 'Loading columns…'}</p>}
          {columns?.length === 0 && <p>No columns found.</p>}
        </aside>}
      </div>
      {!catalogMessage && lastCataloguePage > 0 && <nav className="catalogue-pagination" aria-label="Data source pages">
        <span aria-live="polite">{firstVisible + 1}–{firstVisible + pageSources.length} of {visible.length}</span>
        <div className="actions">
          <button aria-disabled={!canGoPrevious} onClick={() => {
            if (canGoPrevious) setCataloguePage(currentCataloguePage - 1);
          }}>Previous</button>
          <button aria-disabled={!canGoNext} onClick={() => {
            if (canGoNext) setCataloguePage(currentCataloguePage + 1);
          }}>Next</button>
        </div>
      </nav>}
      <footer>
        <span aria-live="polite">
          {pending.length} selected{busy ? ' · Working…' : ''}
          {selectionSummary && <small className="selection-summary">{selectionSummary}</small>}
        </span>
        <div className="actions">
          <button disabled={!pending.length || busy || Boolean(plan)} onClick={() => setSelected({})}>Clear</button>
          <button className="primary" disabled={!pending.length || Boolean(issue) || busy || Boolean(plan)}
            onClick={event => preview(pending, event.currentTarget)}>Preview commands</button>
        </div>
      </footer>
    </section>

    {plan && <section className="review" aria-labelledby="review-title">
      <h2 ref={reviewTitle} tabIndex={-1} id="review-title">
        Review {plan.entries.length} {plan.entries.length === 1 ? 'command' : 'commands'}
      </h2>
      <p>Run in <code>{plan.snapshot.path}</code>. The Microsoft CLI updates the local project and generates its data source files.</p>
      {plan.operation === 'remove' && <p className="notice warning">
        Removal deletes these registrations and their generated files from the project. Code that imports them may need updating.
      </p>}
      <ol className="review-commands">
        {plan.entries.map(({ source, command }) => <li key={sourceKey(source)}>
          <strong>{source.name}</strong> <span className="detail">· {kindLabels[source.kind][0]}</span>
          <pre>{command}</pre>
        </li>)}
      </ol>
      {!host?.canRun && <p>Copy these commands and run them from the project folder. This Toolbox host does not support terminal execution.</p>}
      <div className="actions">
        <button onClick={() => {
          focusAfterReview.current = 'trigger';
          setPlan(undefined);
        }}>Cancel</button>
        <button className="primary" disabled={!host?.canRun || busy} onClick={() => void confirm()}>
          {plan.operation === 'remove' ? 'Confirm removal' : 'Confirm and run'}
        </button>
      </div>
    </section>}
    {results.length > 0 && <section className="review" aria-label="Command results">
      <h2 ref={resultsTitle} tabIndex={-1}>Command results</h2>
      {[...results, ...earlierFailures].map(result => <details key={`${result.status}-${result.command}`}
        id={result.status === 'failed' && result.operation === 'add' ? outcomeId(result.source) : undefined} open={result.status === 'failed'}>
        <summary>{outcomeLabels[result.status]} · <code>{result.command}</code></summary>
        {result.status === 'failed' && result.operation === 'add' && opened && isExisting(opened.project, result.source)
          && <p>Registration found after failure. Check the generated files before using this source.</p>}
        {result.output && <pre>{result.output}</pre>}
      </details>)}
      {retry.length > 0 && <button className="retry" disabled={!host || busy || Boolean(issue) || Boolean(plan)}
        onClick={event => preview(retry, event.currentTarget, results[0].operation)}>Preview remaining commands</button>}
    </section>}
    </>}
  </main>;
}
