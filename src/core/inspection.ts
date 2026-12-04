import { guid, identifier, normalize, parseProject, record, string, values } from './model';
import type { Kind, ProjectSnapshot } from './model';

export type InspectionEvidence = { path: string; exists: boolean };
export type InspectionStatus = 'present' | 'missing' | 'unknown';
export type InspectionSource = {
  kind: Kind;
  id: string;
  name: string;
  status: InspectionStatus;
  evidence: InspectionEvidence[];
  manifestOnly?: true;
};
export type ProjectInspection = { environmentId: string; sources: InspectionSource[] };
export type InspectionFile = { path: string; text?: string };

const dependencySections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;
const codeAppsPackages = ['@microsoft/power-apps', '@microsoft/power-apps-cli'] as const;

export function inspectCodeAppsDependencies(text: string) {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('package.json contains invalid JSON.');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('package.json must contain a JSON object.');
  }
  return dependencySections.flatMap(section => {
    const declarations: unknown = record(manifest)[section];
    if (declarations === undefined) return [];
    if (!declarations || typeof declarations !== 'object' || Array.isArray(declarations)) {
      throw new Error(`The ${section} field in package.json must be an object.`);
    }
    return codeAppsPackages.filter(name => Object.hasOwn(declarations, name)).map(name => {
      const specifier = string(record(declarations)[name]);
      return { name, section, specifier };
    });
  });
}

const configPath = 'power.config.json';
const dataversePath = '.power/schemas/dataverse';
const flowsPath = '.power/schemas/logicflows';
const manifestPath = '.power/schemas/appschemas/dataSourcesInfo.ts';
const operationType = 'Microsoft.PowerApps/dataverseOperation';
const environmentBinding = 'environment_39a902ba';
const schemaSuffix = '.Schema.json';

function readJson(text: string | undefined) {
  try {
    return record(JSON.parse(text?.replace(/^\uFEFF/, '') ?? ''));
  } catch {
    return {};
  }
}

// The generator escapes JavaScript and TypeScript keywords before capitalizing model names.
const generatorKeywords = new Set((
  'break case catch class const continue debugger default delete do else enum export extends false finally for function ' +
  'if import in instanceof new null return super switch this throw true try typeof var void while with as implements ' +
  'interface let package private protected public static yield any await bigint boolean constructor declare get module ' +
  'require number object set string symbol never type undefined unknown from of'
).split(' '));

function generatedIdentifier(name: string) {
  const stem = name.replace(/\s/g, '').replace(/[^a-z\d_$]/gi, '_');
  if (!/[a-z\d$]/i.test(stem)) return '';
  return /^\d/.test(stem) || generatorKeywords.has(stem) ? `_${stem}` : stem;
}

function artifactPaths(modelName: string) {
  if (!modelName) return [];
  const stem = modelName.charAt(0).toUpperCase() + modelName.slice(1);
  return [`src/generated/models/${stem}Model.ts`, `src/generated/services/${stem}Service.ts`];
}

function schemaIn(path: string, directory: string) {
  const relative = path.slice(directory.length + 1);
  return path.startsWith(`${directory}/`) && !relative.includes('/') && relative.toLowerCase().endsWith(schemaSuffix.toLowerCase());
}

export function inspectProject(snapshot: ProjectSnapshot, files: readonly InspectionFile[]): ProjectInspection {
  const { environmentId } = parseProject(snapshot);
  const config = readJson(snapshot.config);
  const listed = new Map(files.map(file => [file.path.toLowerCase(), file]));
  const evidence = (path: string): InspectionEvidence => {
    const file = listed.get(path.toLowerCase());
    return { path: file?.path ?? path, exists: Boolean(file) || path === configPath };
  };
  const sources = new Map<string, InspectionSource>();
  function register(kind: Kind, id: string, name: string, paths: string[], manifestOnly?: true) {
    const key = `${kind}:${normalize(id)}`;
    const existing = sources.get(key);
    const all = new Map(existing?.evidence.map(item => [item.path.toLowerCase(), item]));
    for (const path of paths) {
      const item = evidence(path);
      all.set(item.path.toLowerCase(), item);
    }
    const evidenceFiles = [...all.values()];
    const directory = kind === 'flow' ? flowsPath : dataversePath;
    const hasExpectedPaths = evidenceFiles.some(file => schemaIn(file.path.toLowerCase(), directory))
      && evidenceFiles.some(file => file.path.toLowerCase().startsWith('src/generated/models/'))
      && evidenceFiles.some(file => file.path.toLowerCase().startsWith('src/generated/services/'));
    const status = evidenceFiles.some(file => !file.exists) ? 'missing' : hasExpectedPaths ? 'present' : 'unknown';
    sources.set(key, {
      kind, id: existing?.id ?? id, name: existing?.name ?? name, status, evidence: evidenceFiles,
      ...(manifestOnly || existing?.manifestOnly ? { manifestOnly: true } : {}),
    });
  }

  const dataverseSchemas = files.filter(file => schemaIn(file.path.toLowerCase(), dataversePath))
    .map(file => ({ path: file.path, metadata: readJson(file.text) }));
  for (const [database, reference] of Object.entries(record(config.databaseReferences))) {
    if (!['default.cds', normalize(environmentId)].includes(normalize(database))) continue;
    for (const [alias, binding] of Object.entries(record(record(reference).dataSources))) {
      const table = record(binding);
      const id = string(table.logicalName);
      if (!id || normalize(id) === environmentBinding || table.isHidden === true) continue;
      const fallback = identifier.test(alias) ? `${dataversePath}/${alias}${schemaSuffix}` : '';
      const matchingSchemas = dataverseSchemas.filter(item => item.metadata.type !== operationType
        && normalize(string(item.metadata.name)) === normalize(id));
      const schema = matchingSchemas.find(item => item.path.toLowerCase() === fallback.toLowerCase()) ?? matchingSchemas[0];
      const items = record(record(schema?.metadata.schema).items);
      const entitySet = string(items['x-ms-dataverse-entityset']) || string(table.entitySetName);
      const paths = [configPath];
      if (schema || (fallback && entitySet)) paths.push(schema?.path ?? fallback);
      if (entitySet) paths.push(...artifactPaths(generatedIdentifier(entitySet)));
      register('table', id, string(schema?.metadata.title) || id, paths);
    }
  }

  for (const { path, metadata } of dataverseSchemas) {
    if (metadata.type !== operationType) continue;
    const schemaName = string(metadata.name);
    const id = schemaName || path.slice(dataversePath.length + 1, -schemaSuffix.length);
    const model = identifier.test(schemaName) && !/^shared_/i.test(schemaName) ? generatedIdentifier(schemaName) : '';
    register('api', id, string(metadata.title) || id, [path, ...artifactPaths(model)]);
  }

  // Use the generated manifest as evidence only for Dataverse operation entries, not for connector APIs.
  const manifest = listed.get(manifestPath.toLowerCase());
  const manifestJson = manifest?.text?.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*export const dataSourcesInfo\s*=\s*(\{[\s\S]*\});?\s*$/)?.[1];
  for (const [alias, entry] of Object.entries(readJson(manifestJson))) {
    if (record(entry).dataSourceType !== 'Dataverse') continue;
    for (const id of Object.keys(record(record(entry).apis))) {
      if (!identifier.test(id) || normalize(alias) !== normalize(id)) continue;
      const registered = sources.get(`api:${normalize(id)}`);
      const paths = registered ? [manifestPath] : [
        manifestPath, `${dataversePath}/${id}${schemaSuffix}`,
        ...artifactPaths(/^shared_/i.test(id) ? '' : generatedIdentifier(id)),
      ];
      register('api', id, id, paths, registered ? undefined : true);
    }
  }

  for (const item of values(config.connectionReferences)) {
    const reference = record(item);
    const workflow = record(reference.workflowDetails);
    const id = string(workflow.workflowName) || string(workflow.workflowEntityId);
    if (!id) continue;
    const name = string(workflow.workflowDisplayName);
    const defaultStem = generatedIdentifier(name);
    const names = Array.isArray(reference.dataSources) ? reference.dataSources : [];
    const aliases = names.map(string).filter(alias => identifier.test(alias));
    const stems = [...aliases, defaultStem].filter(Boolean);
    const candidates = stems.map(stem => `${flowsPath}/${stem}${schemaSuffix}`);
    const found = candidates.map(path => listed.get(path.toLowerCase())).find(Boolean);
    const paths = [configPath];
    if (found || defaultStem) paths.push(found?.path ?? `${flowsPath}/${defaultStem}${schemaSuffix}`);
    if (found) {
      const schemaName = string(readJson(found.text).name);
      if (schemaName && !guid.test(schemaName) && !/^shared_/i.test(schemaName)) {
        const model = generatedIdentifier(schemaName.replace(/[\[\]]/g, '').split('.').at(-1) ?? '');
        const stem = found.path.slice(flowsPath.length + 1, -schemaSuffix.length).toLowerCase();
        const suffix = stem.startsWith(`${model.toLowerCase()}_`) ? stem.slice(model.length) : '';
        paths.push(...artifactPaths(/^_\d+$/.test(suffix) ? `${model}${suffix}` : model));
      }
    }
    register('flow', id, name || id, paths);
  }

  return { environmentId, sources: [...sources.values()].sort((left, right) =>
    left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name) || left.id.localeCompare(right.id)) };
}
