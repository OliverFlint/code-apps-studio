import { guid, identifier, record, string, values } from '../core/model';
import type { Column, Connection, Kind, ProjectSnapshot, Source } from '../core/model';
import type { RunResult } from '../core/execution';
import type { InspectionFile } from '../core/inspection';

const target = 'primary';
export const snippetDestinations = {
  query: { directory: 'queries', extension: 'ts' },
  component: { directory: 'components', extension: 'tsx' },
  fixture: { directory: 'mocks', extension: 'ts' },
} as const;
export type SnippetKind = keyof typeof snippetDestinations;
const sorted = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name));
const label = (value: unknown) => {
  const metadata = record(value);
  const first = Array.isArray(metadata.LocalizedLabels) ? metadata.LocalizedLabels[0] : undefined;
  return string(record(metadata.UserLocalizedLabel).Label) || string(record(first).Label);
};

export function explain(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export class CliActionRequiredError extends Error {
  constructor(message: string, readonly command: string) {
    super(message);
  }
}

export function mapFlow(row: Record<string, unknown>): Source | undefined {
  const id = string(row.resourceid);
  if (!guid.test(id)) return;
  let definition: unknown;
  try {
    definition = JSON.parse(string(row.clientdata));
  } catch {
    return;
  }
  const properties = record(record(definition).properties);
  const triggers = values(record(properties.definition).triggers);
  if (!triggers.some(trigger => ['PowerApp', 'PowerAppV2'].includes(string(record(trigger).kind)))) return;
  return {
    kind: 'flow', id, name: string(row.name) || id, detail: row.statecode === 1 ? 'Active' : 'Inactive',
    aliases: [string(row.workflowid), string(row.workflowidunique)].filter(Boolean),
  };
}

export function createPptb() {
  const toolbox = window.toolboxAPI;
  const dataverse = window.dataverseAPI;
  if (!toolbox || !dataverse) return null;
  const fileSystem = toolbox.fileSystem;
  const terminal = toolbox.terminal;
  const exporting = new Set<string>();

  async function connection(): Promise<Connection | null> {
    const current = await toolbox.connections.getConnection(target);
    if (!current) return null;
    const context: Connection = { key: JSON.stringify([current.id, current.url]), name: current.name, url: current.url };
    try {
      // Pass the enum literal directly. Toolbox normally serializes function strings as quoted values.
      const organization = await dataverse.execute({
        operationType: 'function',
        operationName: "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')",
      }, target);
      const latest = await toolbox.connections.getConnection(target);
      if (!latest || latest.id !== current.id || latest.url !== current.url) {
        throw new Error('The Toolbox connection changed. Reload to verify the new connection.');
      }
      context.environmentId = string(record(organization.Detail).EnvironmentId) || undefined;
    } catch (error) {
      context.issue = `Could not verify the Toolbox environment. ${explain(error)}`;
    }
    return context;
  }

  async function readProjectConfig(path: string): Promise<string> {
    const root = path.replace(/[\\/]+$/, '');
    const configFile = `${root}/power.config.json`;
    if (!await fileSystem.exists(configFile)) throw new Error('The folder must contain power.config.json.');
    return fileSystem.readText(configFile);
  }

  async function readProjectPackage(path: string): Promise<string> {
    const packageFile = `${path.replace(/[\\/]+$/, '')}/package.json`;
    if (!await fileSystem.exists(packageFile)) throw new Error('package.json was not found in the selected folder.');
    return fileSystem.readText(packageFile);
  }

  async function readProject(path: string, config?: string): Promise<ProjectSnapshot> {
    const root = path.replace(/[\\/]+$/, '');
    const schemaDir = `${root}/.power/schemas/dataverse`;
    config ??= await readProjectConfig(path);
    const apiSchemas: string[] = [];
    if (await fileSystem.exists(schemaDir)) {
      const files = await fileSystem.readDirectory(schemaDir);
      for (const file of files) {
        if (file.type !== 'file' || !/^[a-z_][a-z0-9_]*\.Schema\.json$/i.test(file.name)) continue;
        const raw = await fileSystem.readText(`${schemaDir}/${file.name}`);
        let schema: Record<string, unknown>;
        try {
          schema = record(JSON.parse(raw.replace(/^\uFEFF/, '')));
        } catch {
          throw new Error(`Invalid generated Dataverse schema: ${file.name}`);
        }
        if (schema.type === 'Microsoft.PowerApps/dataverseOperation') {
          apiSchemas.push(string(schema.name) || file.name.replace(/\.Schema\.json$/i, ''));
        }
      }
    }
    return { path, config, apiSchemas: apiSchemas.sort() };
  }

  async function readInspectionFiles(path: string): Promise<InspectionFile[]> {
    const root = path.replace(/[\\/]+$/, '');
    const directories = [
      '.power/schemas/dataverse', '.power/schemas/logicflows', '.power/schemas/appschemas',
      'src/generated', 'src/generated/models', 'src/generated/services',
    ];
    const inventory = await Promise.all(directories.map(async directory => {
      const absolute = `${root}/${directory}`;
      if (!await fileSystem.exists(absolute)) return [];
      const entries = await fileSystem.readDirectory(absolute);
      return Promise.all(entries.flatMap(entry => {
        if (entry.type !== 'file' || !/^[^\\/:\u0000-\u001f]+$/u.test(entry.name)
          || entry.name === '.' || entry.name === '..') return [];
        const relative = `${directory}/${entry.name}`;
        const readText = /\.Schema\.json$/i.test(entry.name) && directory.startsWith('.power/')
          || relative === '.power/schemas/appschemas/dataSourcesInfo.ts';
        return [readText
          ? fileSystem.readText(`${root}/${relative}`).then(text => ({ path: relative, text }))
          : { path: relative }];
      }));
    }));
    return inventory.flat();
  }

  async function queryAll(query: string) {
    const rows: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    const entitySet = query.split('?')[0];
    while (query) {
      if (seen.has(query)) throw new Error('Dataverse returned a repeated page link.');
      seen.add(query);
      const result = await dataverse.queryData(query, target);
      rows.push(...result.value);
      const next = string(record(result)['@odata.nextLink']);
      if (!next) break;
      const url = new URL(next, 'https://dataverse.invalid');
      if (url.pathname.split('/').pop() !== entitySet) throw new Error('Dataverse returned an unexpected page link.');
      query = `${entitySet}${url.search}`;
    }
    return rows;
  }

  async function discover(kind: Kind): Promise<Source[]> {
    if (kind === 'table') {
      const result = await dataverse.getAllEntitiesMetadata(['LogicalName', 'DisplayName', 'EntitySetName'], target);
      return sorted(result.value.filter(row => identifier.test(row.LogicalName) && string(row.EntitySetName))
        .map(row => ({ kind, id: row.LogicalName, name: label(row.DisplayName) || row.LogicalName, detail: string(row.EntitySetName) })));
    }
    if (kind === 'api') {
      const rows = await queryAll('customapis?$select=uniquename,name,isfunction,boundentitylogicalname&$filter=isprivate%20eq%20false');
      return sorted(rows.flatMap(row => {
        const id = string(row.uniquename);
        return identifier.test(id) ? [{
          kind, id, name: string(row.name) || id,
          detail: [row.isfunction ? 'Function' : 'Action', string(row.boundentitylogicalname)].filter(Boolean).join(' · '),
        }] : [];
      }));
    }
    // Mirrors the CLI's solution-aware cloud flow discovery and uses its resource ID.
    const rows = await queryAll('workflows?$select=workflowid,workflowidunique,name,clientdata,resourceid,statecode&$filter=category%20eq%205');
    return sorted(rows.flatMap(row => {
      const flow = mapFlow(row);
      return flow ? [flow] : [];
    }));
  }

  async function columns(table: string): Promise<Column[]> {
    if (!identifier.test(table)) throw new Error('Invalid table logical name.');
    const result = await dataverse.getEntityRelatedMetadata(table, 'Attributes', ['LogicalName', 'DisplayName', 'AttributeType', 'AttributeTypeName'], target);
    if (record(result)['@odata.nextLink']) throw new Error('Dataverse returned incomplete column metadata for this table.');
    return sorted(result.value.map(row => {
      const id = string(row.LogicalName);
      return { id, name: label(row.DisplayName) || id, type: string(record(row.AttributeTypeName).Value) || string(row.AttributeType) };
    }).filter(row => row.id));
  }

  async function customApiContract(id: string) {
    if (!identifier.test(id)) throw new Error('Invalid Custom API unique name.');
    const rows = await queryAll(`customapis?$select=customapiid,isfunction,bindingtype,boundentitylogicalname&$filter=uniquename%20eq%20'${id}'&$top=2`);
    if (!rows.length) return;
    const [api] = rows;
    const apiId = string(api.customapiid);
    if (rows.length !== 1 || !guid.test(apiId)) throw new Error('Dataverse did not identify a unique Custom API.');
    const [request, response] = await Promise.all([
      queryAll(`customapirequestparameters?$select=uniquename,type,isoptional&$filter=_customapiid_value%20eq%20${apiId}`),
      queryAll(`customapiresponseproperties?$select=uniquename,type&$filter=_customapiid_value%20eq%20${apiId}`),
    ]);
    return { api, request, response };
  }

  async function flowMetadata(id: string, resourceId?: string) {
    if (!guid.test(resourceId ?? id)) throw new Error('The project does not contain a verifiable flow identifier.');
    const filter = resourceId ? `resourceid%20eq%20${resourceId}` : `workflowid%20eq%20${id}`;
    const rows = await queryAll(`workflows?$select=resourceid,workflowid,statecode,clientdata&$filter=category%20eq%205%20and%20${filter}&$top=2`);
    if (rows.length > 1) throw new Error('Dataverse returned multiple records for this flow registration.');
    return rows[0];
  }

  async function readCliVersion(sessionId: string) {
    const version = await terminal.execute(sessionId, 'pa --version');
    if (version.exitCode !== 0) {
      const detail = version.error || version.output?.trim();
      if (version.exitCode === 9009 || version.exitCode === 127
        || /(?:['"]?pa['"]? is not recognized|pa: command not found)/i.test(detail ?? '')) {
        throw new CliActionRequiredError(
          'Power Apps CLI (pa) was not found on the Toolbox terminal PATH. Restart Toolbox after installing it.',
          'npm install --global @microsoft/power-apps-cli',
        );
      }
      throw new Error(`Toolbox could not run pa --version (exit code ${version.exitCode}). Check the Toolbox terminal and its command path.${detail ? ` ${detail}` : ''}`);
    }
    const cliVersion = version.output?.match(/^\s*v?(\d+)\.(\d+)\.(\d+)\s*$/m);
    if (!cliVersion) throw new Error('Could not determine the Power Apps CLI version. Check pa --version in the Toolbox terminal.');
    const [, major, minor, patch] = cliVersion.map(Number);
    return {
      version: [major, minor, patch].join('.'),
      supported: major > 1 || (major === 1 && (minor > 4 || (minor === 4 && patch >= 2))),
    };
  }

  async function checkCliAuthentication(sessionId: string) {
    const auth = await terminal.execute(sessionId, 'pa auth status --json --non-interactive');
    if (auth.exitCode !== 0) {
      throw new Error(`Power Apps CLI authentication check failed (exit code ${auth.exitCode}). Review the Toolbox terminal output.`);
    }
    // Windows cmd can echo the command before the CLI's JSON.
    const output = auth.output ?? '';
    let signedIn: unknown;
    try {
      signedIn = record(JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1))).signedIn;
    } catch {
      throw new Error('Could not read Power Apps CLI authentication status. Review the Toolbox terminal output.');
    }
    if (signedIn === false) {
      throw new CliActionRequiredError('Power Apps CLI has no signed-in account. Sign in as the same user running Toolbox.', 'pa auth login');
    }
    if (signedIn !== true) {
      throw new Error('Could not verify Power Apps CLI authentication status. Review the Toolbox terminal output.');
    }
  }

  const canCheckCli = typeof terminal?.create === 'function' && typeof terminal.execute === 'function'
    && typeof terminal.close === 'function';

  async function checkCli() {
    if (!canCheckCli) throw new Error('This Toolbox host cannot check Power Apps CLI installation.');
    const session = await terminal.create({ name: 'Power Apps CLI check', visible: false });
    try {
      const version = await readCliVersion(session.id);
      if (version.supported) await checkCliAuthentication(session.id);
      return version;
    } finally {
      await terminal.close(session.id).catch(() => undefined);
    }
  }

  async function run(path: string, commands: readonly string[], onResult: (result: RunResult) => void,
    beforeEach: (index: number) => Promise<boolean>, connection: Connection) {
    if (!terminal?.create || !terminal.execute) throw new Error('This Toolbox host cannot run terminal commands. Use the command preview in a local terminal.');
    if (!connection.environmentId || !connection.url) throw new Error('Could not determine the target CLI environment.');
    const session = await terminal.create({
      name: 'Code Apps Studio', cwd: path, visible: true,
      env: {
        PA_CLI_WORKING_DIRECTORY: path,
        PA_CLI_ENVIRONMENT_ID: connection.environmentId,
        PA_CLI_ORG_URL: connection.url,
      },
    });
    if (!(await readCliVersion(session.id)).supported) {
      throw new Error('Power Apps CLI 1.4.2 or later is required. Update the CLI and retry.');
    }
    await checkCliAuthentication(session.id);
    for (const [index, command] of commands.entries()) {
      if (!await beforeEach(index)) {
        onResult({ command, status: 'skipped', output: 'The current project state no longer requires this command.' });
        continue;
      }
      const result = await terminal.execute(session.id, command).catch(error => ({
        exitCode: undefined, output: undefined, error: explain(error),
      }));
      const added = result.exitCode === 0;
      onResult({ command, status: added ? 'added' : 'failed', output: result.output || result.error });
      if (!added) {
        throw new Error('The batch stopped at the failed command. The CLI may have partially updated the project. Review the terminal output and local file changes before retrying.');
      }
    }
  }

  return {
    canChoose: typeof fileSystem?.selectPath === 'function',
    canCheckCli, checkCli,
    canRun: typeof terminal?.create === 'function' && typeof terminal.execute === 'function',
    choose: () => fileSystem.selectPath({ type: 'folder', title: 'Open an existing Code Apps project' }),
    theme: () => toolbox.utils?.getCurrentTheme?.(),
    copy: (text: string) => toolbox.utils?.copyToClipboard
      ? toolbox.utils.copyToClipboard(text) : navigator.clipboard.writeText(text),
    save: typeof fileSystem?.writeText === 'function' && typeof fileSystem.exists === 'function'
      && typeof fileSystem.createDirectory === 'function'
      ? async (projectPath: string, filename: string, text: string, kind: SnippetKind) => {
        const name = /^([a-z0-9_-]+)\.(tsx?)$/i.exec(filename);
        const destination = snippetDestinations[kind];
        if (!projectPath || !name || name[2].toLowerCase() !== destination.extension) {
          throw new Error('Choose a project folder and a valid TypeScript filename.');
        }
        const [, stem, extension] = name;
        const root = projectPath.replace(/[\\/]+$/, '');
        const directory = `${root}/src/${destination.directory}`;
        await fileSystem.createDirectory(directory);
        for (let index = 0; index < 1000; index++) {
          const suffix = index === 0 ? '' : `-${index + 1}`;
          const path = `${directory}/${stem}${suffix}.${extension}`;
          const key = path.toLowerCase();
          if (exporting.has(key)) continue;
          exporting.add(key);
          try {
            if (await fileSystem.exists(path)) continue;
            await fileSystem.writeText(path, text);
            return path;
          } finally {
            exporting.delete(key);
          }
        }
        throw new Error('Could not find an unused filename in the export folder.');
      }
      : undefined,
    readProject, readProjectConfig, readProjectPackage, readInspectionFiles, connection, discover, columns,
    customApiContract, flowMetadata, run,
    subscribe(onConnectionChange: () => void, onSettingsChange: () => void) {
      const handler = (_event: unknown, payload: ToolBoxAPI.ToolBoxEventPayload) => {
        if (payload.event.startsWith('connection:') && !record(payload.data).tokenRefreshed) onConnectionChange();
        if (payload.event === 'settings:updated') onSettingsChange();
      };
      toolbox.events.on(handler);
      return () => toolbox.events.off(handler);
    },
  };
}

export type Pptb = NonNullable<ReturnType<typeof createPptb>>;
