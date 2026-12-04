export type Kind = 'table' | 'api' | 'flow';

export interface Source {
  kind: Kind;
  id: string;
  name: string;
  detail?: string;
  aliases?: string[];
}

export interface Column {
  id: string;
  name: string;
  type: string;
}

export interface Connection {
  key: string;
  name: string;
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
  // Native Dataverse bindings in another database can share the same table names.
  for (const [database, reference] of Object.entries(record(config.databaseReferences))) {
    if (!['default.cds', normalize(environmentId)].includes(normalize(database))) continue;
    for (const item of values(record(reference).dataSources)) {
      const table = record(item);
      if (table.isHidden !== true && string(table.logicalName)) {
        existing.table.add(normalize(string(table.logicalName)));
      }
    }
  }
  for (const item of values(config.connectionReferences)) {
    const workflow = record(record(item).workflowDetails);
    for (const id of [workflow.workflowName, workflow.workflowEntityId]) {
      if (string(id)) existing.flow.add(normalize(string(id)));
    }
  }
  return { name: string(config.appDisplayName) || 'Code App', environmentId, existing };
}

export function isExisting(project: Project, source: Source) {
  return [source.id, ...(source.aliases ?? [])].some(id => project.existing[source.kind].has(normalize(id)));
}

export function environmentIssue(project: Project, connection: Connection | null): string | undefined {
  if (!connection) return 'Connect to a Dataverse environment in Toolbox.';
  if (!connection.environmentId) return connection.issue || 'Toolbox could not verify the connection environment ID.';
  if (normalize(project.environmentId) !== normalize(connection.environmentId)) {
    return 'The project and Toolbox connection target different environments.';
  }
}
