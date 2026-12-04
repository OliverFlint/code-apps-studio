import { environmentIssue, guid, identifier, isExisting, parseProject, sourceKey } from './model';
import type { Connection, ProjectSnapshot, Source } from './model';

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
  snapshot: ProjectSnapshot;
  connection: Connection;
  entries: ReadonlyArray<{ source: Source; command: string }>;
}

export function review(snapshot: ProjectSnapshot, connection: Connection | null, sources: Source[]): Plan {
  const project = parseProject(snapshot);
  const issue = environmentIssue(project, connection);
  if (issue || !connection) throw new Error(issue);
  const entries = [...new Map(sources.map(source => [sourceKey(source), source])).values()]
    .filter(source => !isExisting(project, source))
    .map(source => ({ source, command: commandFor(source) }));
  if (!entries.length) throw new Error('Select at least one new data source.');
  return { snapshot, connection, entries };
}

interface Runner {
  readProject(path: string): Promise<ProjectSnapshot>;
  connection(): Promise<Connection | null>;
  run(path: string, commands: readonly string[], onResult: (result: RunResult) => void,
    beforeEach: (index: number) => Promise<boolean>): Promise<void>;
}

export interface RunResult {
  command: string;
  status: 'added' | 'failed' | 'skipped';
  output?: string;
}

export type CommandOutcome = Omit<RunResult, 'status'> & {
  source: Source;
  status: RunResult['status'] | 'not-run';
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
    return !isExisting(project, plan.entries[index].source);
  }
  const remaining = new Map(plan.entries.map(entry => [entry.command, entry.source]));
  try {
    await check(0);
    await runner.run(plan.snapshot.path, plan.entries.map(entry => entry.command), result => {
      const source = remaining.get(result.command);
      if (!source) return;
      remaining.delete(result.command);
      onResult({ ...result, source });
    }, check);
  } finally {
    for (const [command, source] of remaining) onResult({ command, source, status: 'not-run' });
  }
}
