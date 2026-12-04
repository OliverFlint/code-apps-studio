import { environmentIssue, guid, identifier, isExisting, normalize, parseProject, sourceKey } from './model';
import type { Connection, Project, ProjectSnapshot, Source } from './model';

export type Operation = 'add' | 'refresh' | 'remove';

export function commandFor(source: Source): string {
  if (!(source.kind === 'flow' ? guid : identifier).test(source.id)) {
    throw new Error('The data source has an unsupported CLI identifier.');
  }
  switch (source.kind) {
    case 'table': return `pa app add data-source --connector dataverse --table ${source.id}`;
    case 'api': return `pa app add dataverse-api --api-name ${source.id}`;
    case 'flow': return `pa app add flow --flow-id ${source.id}`;
  }
}

export interface Plan {
  operation: Operation;
  snapshot: ProjectSnapshot;
  connection: Connection;
  entries: ReadonlyArray<{ source: Source; command: string }>;
}

export function maintenanceCommand(project: Project, source: Source, operation: Exclude<Operation, 'add'>) {
  const registrations = project.registered.filter(item => sourceKey(item) === sourceKey(source));
  if (registrations.length !== 1) return;
  const { bindingName, flowResourceId, database } = registrations[0];
  if (operation === 'remove' && source.kind === 'flow' && flowResourceId) {
    return `pa app remove flow --flow-id ${flowResourceId} --force --non-interactive`;
  }
  if (!bindingName || !identifier.test(bindingName)) return;
  // The CLI selects refreshes by source name, so reject an ambiguous local binding.
  if (operation === 'refresh' && source.kind !== 'api') {
    if (project.refreshNames.get(normalize(bindingName)) !== 1 || (source.kind === 'flow' && !flowResourceId)) return;
    return `pa app refresh data-source --name ${bindingName} --non-interactive`;
  }
  if (operation === 'refresh') return `${commandFor(registrations[0])} --non-interactive`;
  if (source.kind === 'flow') return project.refreshNames.get(normalize(bindingName)) === 1
    ? `pa app remove flow --flow-name ${bindingName} --force --non-interactive` : undefined;
  // Dataverse removal resolves the name against native tables before deleting the schema.
  const nativeMatches = project.nativeNames.get(normalize(bindingName)) ?? 0;
  if (source.kind === 'table' ? database !== 'default.cds' || nativeMatches !== 1 : nativeMatches !== 0) return;
  return `pa app remove data-source --connector dataverse --name ${bindingName} --force --non-interactive`;
}

export function canSelect(project: Project, source: Source, operation: Operation) {
  return operation === 'add' ? !isExisting(project, source) : Boolean(maintenanceCommand(project, source, operation));
}

export function review(snapshot: ProjectSnapshot, connection: Connection | null, sources: Source[], operation: Operation = 'add'): Plan {
  const project = parseProject(snapshot);
  const issue = environmentIssue(project, connection);
  if (issue || !connection) throw new Error(issue);
  const entries = [...new Map(sources.map(source => [sourceKey(source), source])).values()]
    .flatMap(source => {
      const command = operation === 'add'
        ? !isExisting(project, source) && commandFor(source)
        : maintenanceCommand(project, source, operation);
      return command ? [{ source, command }] : [];
    });
  if (!entries.length) throw new Error(operation === 'add'
    ? 'Select at least one new data source.' : `Select at least one registered data source to ${operation}.`);
  return { operation, snapshot, connection, entries };
}

interface Runner {
  readProject(path: string): Promise<ProjectSnapshot>;
  connection(): Promise<Connection | null>;
  run(path: string, commands: readonly string[], onResult: (result: RunResult) => void,
    beforeEach: (index: number) => Promise<boolean>, target: Connection): Promise<void>;
}

export interface RunResult {
  command: string;
  status: 'added' | 'failed' | 'skipped';
  output?: string;
}

export type CommandOutcome = Omit<RunResult, 'status'> & {
  source: Source;
  operation: Operation;
  status: RunResult['status'] | 'not-run' | 'refreshed' | 'removed';
};

export async function executePlan(plan: Plan, runner: Runner, onResult: (result: CommandOutcome) => void) {
  async function check(index: number) {
    const snapshot = await runner.readProject(plan.snapshot.path);
    const connection = await runner.connection();
    const project = parseProject(snapshot);
    const issue = environmentIssue(project, connection);
    if (issue || connection?.key !== plan.connection.key) {
      throw new Error(issue || 'The Toolbox connection changed. Reload and review the selection.');
    }
    if (project.environmentId.trim().toLowerCase() !== plan.connection.environmentId?.trim().toLowerCase()) {
      throw new Error('The project environment changed. Reload and review the selection.');
    }
    if (index === 0 && (plan.snapshot.config !== snapshot.config
      || JSON.stringify(plan.snapshot.apiSchemas) !== JSON.stringify(snapshot.apiSchemas))) {
      throw new Error('The project changed after preview. Reload and review the selection.');
    }
    const { source, command } = plan.entries[index];
    if (plan.operation === 'add') return !isExisting(project, source);
    if (!isExisting(project, source)) return false;
    if (maintenanceCommand(project, source, plan.operation) !== command) {
      throw new Error('The source binding changed after preview. Reload and review the selection.');
    }
    return true;
  }
  const success = { add: 'added', refresh: 'refreshed', remove: 'removed' } as const;
  const remaining = new Map(plan.entries.map(entry => [entry.command, entry.source]));
  try {
    await check(0);
    await runner.run(plan.snapshot.path, plan.entries.map(entry => entry.command), result => {
      const source = remaining.get(result.command);
      if (!source) return;
      remaining.delete(result.command);
      onResult({ ...result, source, operation: plan.operation, status: result.status === 'added' ? success[plan.operation] : result.status });
    }, check, plan.connection);
  } finally {
    for (const [command, source] of remaining) onResult({ command, source, operation: plan.operation, status: 'not-run' });
  }
}
