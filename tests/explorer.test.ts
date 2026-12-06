import assert from 'node:assert/strict';
import test from 'node:test';
import { createPptb, mapFlow } from '../src/adapters/pptb';
import { commandFor, executePlan, review } from '../src/core/execution';
import type { CommandOutcome } from '../src/core/execution';
import { environmentIssue, isExisting, parseProject } from '../src/core/model';
import type { ProjectSnapshot, Source } from '../src/core/model';

const flowId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const workflowId = '11111111-2222-3333-4444-555555555555';
const environmentId = 'Default-00000000-1111-2222-3333-444444444444';
const table: Source = { kind: 'table', id: 'account', name: 'Accounts' };
const api: Source = { kind: 'api', id: 'contoso_Check', name: 'Check' };
const flow: Source = { kind: 'flow', id: flowId, name: 'Send reminder' };
const connection = { name: 'Dev', key: 'connection', environmentId };
const snapshot = (extra = {}): ProjectSnapshot => ({
  path: 'C:/Projects/My App',
  config: JSON.stringify({ appDisplayName: 'Example', environmentId, ...extra }),
  apiSchemas: [],
});

test('validates project configuration and Power Platform environment IDs', () => {
  const project = parseProject({ ...snapshot(), config: '\uFEFF' + snapshot().config });
  assert.equal(project.name, 'Example');
  assert.equal(environmentIssue(project, { ...connection, environmentId: environmentId.toUpperCase() }), undefined);
  assert.match(environmentIssue(project, null)!, /Connect/);
  assert.match(environmentIssue(project, { ...connection, environmentId: undefined })!, /verify/);
  assert.match(environmentIssue(project, { ...connection, environmentId: workflowId })!, /different/);
  assert.throws(() => parseProject({ ...snapshot(), config: '{' }), /invalid JSON/);
  assert.throws(() => parseProject(snapshot({ environmentId: null })), /environmentId/);
  assert.throws(() => parseProject(snapshot({ appType: 'MobileApp' })), /Code App project/);
});

test('detects native bindings, generated operations and flow IDs independently of aliases', () => {
  const project = parseProject({
    ...snapshot({
      databaseReferences: {
        'default.cds': { dataSources: { Companies: { logicalName: 'Account' }, BoundOnly: { logicalName: 'contact', isHidden: true } } },
        'other-env': { dataSources: { Case: { logicalName: 'incident' } } },
      },
      connectionReferences: { Flow: { workflowDetails: { workflowEntityId: workflowId } } },
    }),
    apiSchemas: ['CONTOSO_CHECK'],
  });
  assert.ok(isExisting(project, table));
  assert.ok(isExisting(project, api));
  assert.ok(isExisting(project, { ...flow, aliases: [workflowId] }));
  assert.ok(!isExisting(project, { ...table, id: 'contact' }));
  assert.ok(!isExisting(project, { ...table, id: 'incident' }));
  assert.ok(!isExisting(project, flow));
});

test('uses the current Microsoft command for each type and rejects shell syntax', () => {
  assert.deepEqual([table, api, flow].map(commandFor), [
    'pa app add data-source --connector dataverse --table account',
    'pa app add dataverse-api --api-name contoso_Check',
    `pa app add flow --flow-id ${flowId}`,
  ]);
  assert.throws(() => commandFor({ ...table, id: 'account && other' }), /identifier/);
  assert.throws(() => commandFor({ ...flow, id: 'not-a-guid' }), /identifier/);
  const local = { ...snapshot(), apiSchemas: [api.id] };
  assert.deepEqual(review(local, connection, [table, api, flow, table]).entries.map(entry => entry.source.kind), ['table', 'flow']);
  assert.throws(() => review(local, connection, [api]), /at least one/);
});

const maintenanceConfig = {
  databaseReferences: { 'default.cds': { dataSources: { Companies: { logicalName: 'account', entitySetName: 'accounts' } } } },
  connectionReferences: {
    Flow: { dataSources: ['sendreminder'], workflowDetails: { workflowName: flowId, workflowEntityId: workflowId } },
  },
};

test('reviews refresh and removal using registered binding names and safe CLI arguments', () => {
  const local = { ...snapshot(maintenanceConfig), apiSchemas: [api.id] };
  assert.deepEqual(review(local, connection, [table, api, flow], 'refresh').entries.map(entry => entry.command), [
    'pa app refresh data-source --name Companies --non-interactive',
    'pa app add dataverse-api --api-name contoso_Check --non-interactive',
    'pa app refresh data-source --name sendreminder --non-interactive',
  ]);
  assert.deepEqual(review(local, connection, [table, api, flow], 'remove').entries.map(entry => entry.command), [
    'pa app remove data-source --connector dataverse --name Companies --force --non-interactive',
    'pa app remove data-source --connector dataverse --name contoso_Check --force --non-interactive',
    `pa app remove flow --flow-id ${flowId} --force --non-interactive`,
  ]);
  assert.throws(() => review(snapshot(), connection, [table], 'remove'), /registered/);
  const unsafe = snapshot({ databaseReferences: { 'default.cds': { dataSources: { 'account & other': { logicalName: 'account' } } } } });
  assert.throws(() => review(unsafe, connection, [table], 'remove'), /registered/);
  const ambiguous = snapshot({ ...maintenanceConfig,
    connectionReferences: { ...maintenanceConfig.connectionReferences, Connector: { dataSources: ['Companies'] } },
  });
  assert.throws(() => review(ambiguous, connection, [table], 'refresh'), /registered/);
  const apiCollision = { ...snapshot({
    databaseReferences: { 'default.cds': { dataSources: { Contacts: { logicalName: 'contact', entitySetName: api.id, isHidden: true } } } },
  }), apiSchemas: [api.id] };
  assert.throws(() => review(apiCollision, connection, [api], 'remove'), /registered/);
});

test('maintenance batches report their operation and stop on a changed binding', async () => {
  const original = { ...snapshot(maintenanceConfig), apiSchemas: [api.id] };
  let local = original;
  const results: CommandOutcome[] = [];
  const plan = review(original, connection, [table, flow, api], 'remove');
  await assert.rejects(executePlan(plan, {
    readProject: async () => local,
    connection: async () => connection,
    run: async (_path, commands, report, beforeEach) => {
      assert.equal(await beforeEach(0), true);
      report({ command: commands[0], status: 'added' });
      local = { ...snapshot({
        ...maintenanceConfig, databaseReferences: { 'default.cds': { dataSources: { Contacts: { logicalName: 'contact', entitySetName: api.id } } } },
      }), apiSchemas: [api.id] };
      assert.equal(await beforeEach(1), true);
      report({ command: commands[1], status: 'added' });
      await beforeEach(2);
    },
  }, result => results.push(result)), /source binding changed/);
  assert.deepEqual(results.map(result => [result.operation, result.status]), [
    ['remove', 'removed'], ['remove', 'removed'], ['remove', 'not-run'],
  ]);
});

test('solution flow discovery uses the CLI resource ID and requires a Power Apps trigger', () => {
  const row = { resourceid: flowId, workflowid: workflowId, name: flow.name, statecode: 1 };
  const data = (kind: string) => JSON.stringify({ properties: { definition: { triggers: { manual: { kind } } } } });
  assert.deepEqual(mapFlow({ ...row, clientdata: data('PowerAppV2') }), { ...flow, detail: 'Active', aliases: [workflowId] });
  assert.equal(mapFlow({ ...row, clientdata: data('PowerApp') })?.id, flowId);
  assert.equal(mapFlow({ ...row, clientdata: data('Http') }), undefined);
  assert.equal(mapFlow({ ...row, resourceid: null, clientdata: data('PowerApp') }), undefined);
  assert.equal(mapFlow({ ...row, clientdata: '{broken' }), undefined);
});

test('confirmation rejects a changed project or connection before opening a terminal', async () => {
  const approved = review(snapshot(), connection, [table]);
  const run = async () => { assert.fail('Terminal should never open'); };
  const outcomes: CommandOutcome[] = [];
  await assert.rejects(executePlan(approved, {
    readProject: async () => snapshot({ appDisplayName: 'Changed' }),
    connection: async () => connection,
    run,
  }, result => outcomes.push(result)), /changed after preview/);
  assert.deepEqual(outcomes, [{ command: commandFor(table), source: table, operation: 'add', status: 'not-run' }]);
  await assert.rejects(executePlan(approved, {
    readProject: async () => snapshot(),
    connection: async () => ({ ...connection, key: 'new connection' }),
    run,
  }, () => {}), /connection changed/);
});

test('batch rechecks state between additions and skips sources registered by earlier changes', async () => {
  const original = snapshot();
  let local = original;
  const results: CommandOutcome[] = [];
  await executePlan(review(original, connection, [table, api, flow]), {
    readProject: async () => local,
    connection: async () => connection,
    run: async (path, commands, report, beforeEach) => {
      assert.equal(path, original.path);
      assert.equal(await beforeEach(0), true);
      report({ command: commands[0], status: 'added' });
      local = { ...original, apiSchemas: [api.id] };
      assert.equal(await beforeEach(1), false);
      local = snapshot({ environmentId: workflowId });
      await assert.rejects(beforeEach(2), /different environments/);
    },
  }, result => results.push(result));
  assert.deepEqual(results.map(result => result.status), ['added', 'not-run', 'not-run']);
});

test('Toolbox adapter reads schemas and uses paged discovery and a sequential confirmed terminal batch', async () => {
  const calls: string[] = [];
  const authCommand = 'pa auth status --json --non-interactive';
  let authOutput = '{"signedIn":false}';
  let versionError: string | undefined;
  let versionOutput = '1.4.2';
  let versionExitCode = 1;
  let closedChecks = 0;
  let terminalRejects = false;
  let configExists = true;
  let brokenSchema = false;
  const exportedFiles = new Map<string, string>();
  const exportDirectories = new Set<string>();
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const schemaDirectory = 'C:/Projects/My App/.power/schemas/dataverse';
  const modelDirectory = 'C:/Projects/My App/src/generated/models';
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    toolboxAPI: {
      connections: { getConnection: async () => ({ id: 'local-connection', name: 'Dev', url: 'https://example.test' }) },
      fileSystem: {
        exists: async (path: string) => exportedFiles.has(path) || path === schemaDirectory || path === modelDirectory
          || (configExists && path.endsWith('/power.config.json')),
        createDirectory: async (path: string) => { exportDirectories.add(path); },
        writeText: async (path: string, text: string) => {
          assert.ok(exportDirectories.has(path.slice(0, path.lastIndexOf('/'))));
          exportedFiles.set(path, text);
        },
        readDirectory: async (path: string) => {
          if (path === modelDirectory) return [{ name: 'AccountModel.ts', type: 'file' }];
          assert.equal(path, schemaDirectory);
          return [{ name: 'contoso_Check.Schema.json', type: 'file' }, { name: 'account.Schema.json', type: 'file' },
            { name: 'blocked.Schema.json', type: 'directory' }, { name: '../outside.Schema.json', type: 'file' }];
        },
        readText: async (path: string) => path.endsWith('power.config.json') ? snapshot().config
          : brokenSchema ? '{'
          : JSON.stringify({ type: path.endsWith('account.Schema.json') ? 'table' : 'Microsoft.PowerApps/dataverseOperation', name: api.id }),
      },
      terminal: {
        create: async (options: { cwd: string; env: Record<string, string>; visible: boolean }) => {
          if (!options.visible) return { id: 'cli-check' };
          assert.equal(options.cwd, snapshot().path);
          assert.equal(options.env.PA_CLI_ENVIRONMENT_ID, environmentId);
          assert.equal(options.env.PA_CLI_ORG_URL, 'https://example.test');
          return { id: 'terminal' };
        },
        execute: async (id: string, command: string) => {
          if (id === 'cli-check') assert.ok(['pa --version', authCommand].includes(command));
          else assert.equal(id, 'terminal');
          calls.push(command);
          if (command === 'pa --version') return versionError
            ? { exitCode: versionExitCode, error: versionError } : { exitCode: 0, output: versionOutput };
          if (command === authCommand) return { exitCode: 0, output: authOutput };
          if (terminalRejects && command.endsWith(flowId)) throw new Error('Terminal disconnected');
          return { exitCode: command.endsWith(flowId) ? 1 : 0 };
        },
        close: async (id: string) => {
          assert.equal(id, 'cli-check');
          closedChecks++;
        },
      },
    },
    dataverseAPI: {
      execute: async (request: { operationName: string }) => {
        assert.match(request.operationName, /EndpointAccessType'Default'/);
        return { Detail: { EnvironmentId: environmentId } };
      },
      queryData: async (query: string) => query === 'customapis?$skiptoken=page2'
        ? { value: [{ uniquename: 'contoso_Second', isfunction: true }] }
        : { value: [{ uniquename: api.id }], '@odata.nextLink': 'https://example.test/api/data/v9.2/customapis?$skiptoken=page2' },
    },
  } });
  try {
    const host = createPptb()!;
    const root = snapshot().path;
    assert.ok(host.save);
    const savedQueries = await Promise.all([
      host.save(root, 'account-query.ts', 'first', 'query'),
      host.save(root, 'account-query.ts', 'second', 'query'),
    ]);
    assert.deepEqual(savedQueries, [`${root}/src/queries/account-query.ts`, `${root}/src/queries/account-query-2.ts`]);
    assert.deepEqual(savedQueries.map(path => exportedFiles.get(path)), ['first', 'second']);
    assert.equal(await host.save(root, 'AccountsTable.tsx', 'component', 'component'), `${root}/src/components/AccountsTable.tsx`);
    assert.equal(await host.save(root, 'account-mock.ts', 'fixture', 'fixture'), `${root}/src/mocks/account-mock.ts`);
    await assert.rejects(host.save(root, '../outside.tsx', 'invalid', 'component'), /valid TypeScript filename/);
    await assert.rejects(host.checkCli(), { message: /no signed-in account/, command: 'pa auth login' });
    authOutput = '{"signedIn":true}';
    assert.deepEqual(await host.checkCli(), { version: '1.4.2', supported: true });
    authOutput = '{"signedIn":false}';
    versionOutput = '1.4.1';
    assert.deepEqual(await host.checkCli(), { version: '1.4.1', supported: false });
    versionOutput = '1.4.2';
    versionError = 'Command not found';
    versionExitCode = 9009;
    await assert.rejects(host.checkCli(), {
      message: /not found on the Toolbox terminal PATH/,
      command: 'npm install --global @microsoft/power-apps-cli',
    });
    versionError = undefined;
    versionExitCode = 1;
    assert.equal(closedChecks, 4);
    assert.deepEqual(calls.splice(0), [
      'pa --version', authCommand, 'pa --version', authCommand, 'pa --version', 'pa --version',
    ]);
    assert.equal((await host.connection())?.environmentId, environmentId);
    configExists = false;
    await assert.rejects(host.readProjectConfig(snapshot().path), /must contain power.config.json/);
    configExists = true;
    brokenSchema = true;
    const config = await host.readProjectConfig(snapshot().path);
    assert.equal(parseProject({ path: snapshot().path, config, apiSchemas: [] }).environmentId, environmentId);
    await assert.rejects(host.readProject(snapshot().path, config), /Invalid generated Dataverse schema/);
    brokenSchema = false;
    const local = await host.readProject(snapshot().path);
    assert.deepEqual(local.apiSchemas, [api.id]);
    const inventory = await host.readInspectionFiles(snapshot().path);
    assert.deepEqual(inventory.map(file => file.path), [
      '.power/schemas/dataverse/contoso_Check.Schema.json', '.power/schemas/dataverse/account.Schema.json',
      'src/generated/models/AccountModel.ts',
    ]);
    assert.equal(JSON.parse(inventory[0].text!).name, api.id);
    assert.equal(inventory[2].text, undefined);
    assert.deepEqual((await host.discover('api')).map(source => source.id), [api.id, 'contoso_Second']);
    const results: CommandOutcome[] = [];
    const plan = review(local, await host.connection(), [table, flow, { ...table, id: 'contact' }]);
    assert.deepEqual(calls, []);
    versionError = 'Shell process is not running.';
    await assert.rejects(executePlan(plan, host, result => results.push(result)), /Shell process is not running/);
    assert.deepEqual(calls.splice(0), ['pa --version']);
    versionError = undefined;
    versionOutput = '1.4.1';
    await assert.rejects(executePlan(plan, host, result => results.push(result)), /1\.4\.2 or later/);
    assert.deepEqual(calls.splice(0), ['pa --version']);
    versionOutput = 'C:\\Projects>pa --version\r\n1.4.2\r\n';
    await assert.rejects(executePlan(plan, host, result => results.push(result)), /no signed-in account/);
    assert.deepEqual(calls.splice(0), ['pa --version', authCommand]);
    assert.deepEqual(results.splice(0).map(result => result.status), Array(9).fill('not-run'));
    authOutput = `C:\\Projects>${authCommand}\r\n{"signedIn":true}\r\n`;
    await assert.rejects(executePlan(plan, host, result => results.push(result)), /batch stopped.*partially updated/);
    assert.deepEqual(calls, ['pa --version', authCommand, commandFor(table), commandFor(flow)]);
    assert.deepEqual(results.map(result => result.status), ['added', 'failed', 'not-run']);
    assert.deepEqual(results.map(result => result.source.id), [table.id, flow.id, 'contact']);
    terminalRejects = true;
    const interrupted: CommandOutcome[] = [];
    await assert.rejects(executePlan(plan, host, result => interrupted.push(result)), /batch stopped/);
    assert.deepEqual(interrupted.map(result => result.status), ['added', 'failed', 'not-run']);
    assert.equal(interrupted[1].output, 'Terminal disconnected');
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
