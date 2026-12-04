import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectCodeAppsDependencies, inspectProject } from '../src/core/inspection';
import type { InspectionFile } from '../src/core/inspection';

const accountSchema = '.power/schemas/dataverse/accounts.Schema.json';
const apiSchema = '.power/schemas/dataverse/msdyn_ActivateWorkflow.Schema.json';
const flowSchema = '.power/schemas/logicflows/TransformationStatusTrackingFlow.Schema.json';
const manifest = '.power/schemas/appschemas/dataSourcesInfo.ts';

test('reports declared Code Apps packages without interpreting npm specifiers as installed versions', () => {
  assert.deepEqual(inspectCodeAppsDependencies('\uFEFF' + JSON.stringify({
    dependencies: { '@microsoft/power-apps': '^1.2.2', react: '^19' },
    devDependencies: { '@microsoft/power-apps-cli': 'file:../cli' },
    peerDependencies: { '@microsoft/power-apps': null },
  })), [
    { name: '@microsoft/power-apps', section: 'dependencies', specifier: '^1.2.2' },
    { name: '@microsoft/power-apps-cli', section: 'devDependencies', specifier: 'file:../cli' },
    { name: '@microsoft/power-apps', section: 'peerDependencies', specifier: '' },
  ]);
  assert.deepEqual(inspectCodeAppsDependencies('{}'), []);
  assert.throws(() => inspectCodeAppsDependencies('{'), /invalid JSON/);
  assert.throws(() => inspectCodeAppsDependencies('[]'), /JSON object/);
  assert.throws(() => inspectCodeAppsDependencies('{"dependencies":[]}'), /dependencies field/);
});

function project(config: Record<string, unknown>) {
  return { path: 'C:/Disposable', config: JSON.stringify({ environmentId: 'dev', ...config }), apiSchemas: [] };
}

const config = {
  databaseReferences: {
    'default.cds': { dataSources: {
      accounts: { logicalName: 'account', entitySetName: 'accounts' },
      environment_39a902ba: { logicalName: 'environment_39a902ba', entitySetName: 'Environment' },
      hidden: { logicalName: 'contact', entitySetName: 'contacts', isHidden: true },
    } },
    'other-dev': { dataSources: { product: { logicalName: 'product', entitySetName: 'products' } } },
  },
  connectionReferences: {
    workflow: {
      dataSources: ['transformationstatustrackingflow'],
      workflowDetails: {
        workflowName: 'flow-resource-id', workflowEntityId: 'workflow-id', workflowDisplayName: 'TransformationStatusTrackingFlow',
      },
    },
  },
};

function artifacts(stem: string): InspectionFile[] {
  return [{ path: `src/generated/models/${stem}Model.ts` }, { path: `src/generated/services/${stem}Service.ts` }];
}

const healthy: InspectionFile[] = [
  { path: accountSchema, text: JSON.stringify({ name: 'account', title: 'Accounts', schema: { items: {
    'x-ms-dataverse-entity': true, 'x-ms-dataverse-entityset': 'accounts',
  } } }) },
  { path: apiSchema, text: JSON.stringify({ name: 'msdyn_ActivateWorkflow', type: 'Microsoft.PowerApps/dataverseOperation' }) },
  { path: flowSchema, text: JSON.stringify({ name: 'TransformationStatusTrackingFlow' }) },
  ...artifacts('Accounts'), ...artifacts('Msdyn_ActivateWorkflow'), ...artifacts('TransformationStatusTrackingFlow'),
];

test('Inspector identifies only registered explorer sources and reports their generated file evidence', () => {
  const inspection = inspectProject(project(config), healthy);
  assert.equal(inspection.environmentId, 'dev');
  assert.deepEqual(inspection.sources.map(source => [source.kind, source.id]), [
    ['api', 'msdyn_ActivateWorkflow'], ['flow', 'flow-resource-id'], ['table', 'account'],
  ]);
  const account = inspection.sources.find(source => source.kind === 'table')!;
  assert.equal(account.name, 'Accounts');
  assert.deepEqual(account.evidence.map(item => item.path), [
    'power.config.json', accountSchema, ...artifacts('Accounts').map(item => item.path),
  ]);
  assert.ok(inspection.sources.every(source => source.status === 'present' && source.evidence.every(item => item.exists)));
});

test('Inspector detects the flow registration and schema left by the failed generation run', () => {
  const files = healthy.filter(file => !file.path.includes('TransformationStatusTrackingFlow') || file.path === flowSchema);
  const source = inspectProject(project(config), files).sources.find(item => item.kind === 'flow')!;
  assert.equal(source.status, 'missing');
  assert.deepEqual(source.evidence, [
    { path: 'power.config.json', exists: true },
    { path: flowSchema, exists: true },
    ...artifacts('TransformationStatusTrackingFlow').map(file => ({ path: file.path, exists: false })),
  ]);
});

test('Inspector can find missing API schemas through Dataverse operation entries in the generated manifest', () => {
  const file = { path: manifest, text: `/*! Generated */\nexport const dataSourcesInfo = ${JSON.stringify({
    msdyn_activateworkflow: { dataSourceType: 'Dataverse', apis: { msdyn_ActivateWorkflow: {} } },
    office: { dataSourceType: 'Connector', apis: { Office: {} } },
  })};\n` };
  const inspection = inspectProject(project({}), [file, ...artifacts('Msdyn_ActivateWorkflow')]);
  assert.deepEqual(inspection.sources.map(source => source.id), ['msdyn_ActivateWorkflow']);
  assert.equal(inspection.sources[0].manifestOnly, true);
  assert.equal(inspection.sources[0].status, 'missing');
  assert.deepEqual(inspection.sources[0].evidence.filter(item => !item.exists), [{ path: apiSchema, exists: false }]);
  const withSchema = inspectProject(project({}), [...healthy, file]);
  assert.equal(withSchema.sources.find(source => source.kind === 'api')?.manifestOnly, undefined);
});

test('Inspector lists legacy bindings whose expected generated paths cannot be determined', () => {
  const inspection = inspectProject(project({
    databaseReferences: { dev: { dataSources: { account: { logicalName: 'account' } } } },
    connectionReferences: { flow: { workflowDetails: { workflowEntityId: 'older-flow' } } },
  }), []);
  assert.deepEqual(inspection.sources, [
    { kind: 'flow', id: 'older-flow', name: 'older-flow', status: 'unknown', evidence: [{ path: 'power.config.json', exists: true }] },
    { kind: 'table', id: 'account', name: 'account', status: 'unknown', evidence: [{ path: 'power.config.json', exists: true }] },
  ]);
});

test('Inspector distinguishes a present schema with unknown artifact paths from a missing schema', () => {
  const files = healthy.map(file => file.path === flowSchema
    ? { path: flowSchema, text: '{}' }
    : file);
  const flow = (inventory: InspectionFile[]) => inspectProject(project(config), inventory).sources.find(source => source.kind === 'flow')!;
  assert.equal(flow(files).status, 'unknown');
  assert.ok(flow(files).evidence.every(file => file.exists));
  assert.equal(flow(files.filter(file => file.path !== flowSchema)).status, 'missing');
});
