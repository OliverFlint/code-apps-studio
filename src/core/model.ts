export type Kind = 'table' | 'api' | 'flow';

export interface Source {
  kind: Kind;
  id: string;
  name: string;
  detail?: string;
  aliases?: string[];
}

export interface RegisteredSource extends Source {
  bindingName?: string;
  flowResourceId?: string;
  database?: string;
}

export interface Column {
  id: string;
  name: string;
  type: string;
}

export interface Connection {
  key: string;
  name: string;
  url?: string;
  environmentId?: string;
  issue?: string;
}

export interface ProjectSnapshot {
  path: string;
  config: string;
  apiSchemas: string[];
}

export const normalize = (value: string) => value.trim().toLowerCase();
export const sourceKey = (source: Source) => `${source.kind}:${normalize(source.id)}`;
export const identifier = /^[a-z_][a-z0-9_]*$/i;
export const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export const string = (value: unknown) => typeof value === 'string' ? value.trim() : '';
export const values = (value: unknown) => Object.values(record(value));

export interface Project {
  name: string;
  environmentId: string;
  existing: Record<Kind, Set<string>>;
  registered: RegisteredSource[];
  nativeNames: Map<string, number>;
  refreshNames: Map<string, number>;
}

export function parseProject(snapshot: ProjectSnapshot): Project {
  let input: unknown;
  try {
    input = JSON.parse(snapshot.config.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('power.config.json contains invalid JSON.');
  }
  const config = record(input);
  const environmentId = string(config.environmentId);
  if (!environmentId) throw new Error('power.config.json must contain an environmentId.');
  if (config.appType === 'MobileApp') throw new Error('Choose a Code App project folder.');
  const existing: Project['existing'] = {
    table: new Set(), api: new Set(snapshot.apiSchemas.map(normalize)), flow: new Set(),
  };
  const registered: RegisteredSource[] = snapshot.apiSchemas
    .map(id => ({ kind: 'api', id, name: id, bindingName: id }));
  const nativeNames = new Map<string, number>();
  const refreshNames = new Map<string, number>();
  function count(map: Map<string, number>, names: string[]) {
    for (const name of new Set(names.filter(Boolean).map(normalize))) {
      map.set(name, (map.get(name) ?? 0) + 1);
    }
  }
  // Native Dataverse bindings in another database can share the same table names.
  for (const [database, reference] of Object.entries(record(config.databaseReferences))) {
    for (const [alias, item] of Object.entries(record(record(reference).dataSources))) {
      const table = record(item);
      const id = string(table.logicalName);
      if (normalize(id) !== 'environment_39a902ba') {
        const names = [alias, id, string(table.entitySetName)];
        count(nativeNames, names);
        count(refreshNames, names);
      }
      if (['default.cds', normalize(environmentId)].includes(normalize(database)) && table.isHidden !== true && id) {
        existing.table.add(normalize(id));
        if (normalize(id) !== 'environment_39a902ba') {
          registered.push({ kind: 'table', id, name: alias, bindingName: alias, database });
        }
      }
    }
  }
  for (const item of values(config.connectionReferences)) {
    const reference = record(item);
    const names = Array.isArray(reference.dataSources)
      ? reference.dataSources.filter((name): name is string => typeof name === 'string') : [];
    const datasetNames = values(reference.dataSets).flatMap(dataset => Object.keys(record(record(dataset).dataSources)));
    for (const name of datasetNames) count(refreshNames, [name]);
    count(refreshNames, names.filter(name => !datasetNames.includes(name)));
    const workflow = record(reference.workflowDetails);
    for (const id of [workflow.workflowName, workflow.workflowEntityId]) {
      if (string(id)) existing.flow.add(normalize(string(id)));
    }
    const flowResourceId = string(workflow.workflowName);
    const id = flowResourceId || string(workflow.workflowEntityId);
    if (id) {
      registered.push({
        kind: 'flow', id, name: string(workflow.workflowDisplayName) || id,
        bindingName: names.length === 1 ? names[0] : undefined,
        flowResourceId: guid.test(flowResourceId) ? flowResourceId : undefined,
      });
    }
  }
  return { name: string(config.appDisplayName) || 'Code App', environmentId, existing, registered, nativeNames, refreshNames };
}

export function isExisting(project: Project, source: Source) {
  return [source.id, ...(source.aliases ?? [])].some(id => project.existing[source.kind].has(normalize(id)));
}

export function environmentIssue(project: Pick<Project, 'environmentId'>, connection: Connection | null): string | undefined {
  if (!connection) return 'Connect to a Dataverse environment in Toolbox.';
  if (!connection.environmentId) return connection.issue || 'Toolbox could not verify the connection environment ID.';
  if (normalize(project.environmentId) !== normalize(connection.environmentId)) {
    return 'The project and Toolbox connection target different environments.';
  }
}
