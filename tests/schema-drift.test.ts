import assert from 'node:assert/strict';
import test from 'node:test';
import { compareCloudFlow, compareCustomApi, compareTableColumns, readTableSchema } from '../src/core/schema-drift';

const path = '.power/schemas/dataverse/accounts.Schema.json';
const schema = { path, text: JSON.stringify({
  name: 'account',
  schema: { items: {
    'x-ms-dataverse-entity': true,
    properties: {
      DisplayAlias: { 'x-ms-dataverse-attribute': 'NAME', 'x-ms-dataverse-type': 'StringType' },
      retired: { 'x-ms-dataverse-attribute': 'retired', 'x-ms-dataverse-type': 'IntegerType' },
      uncertain: { 'x-ms-dataverse-attribute': 'uncertain' },
      synthetic: { type: 'string' },
    },
  } },
}) };

test('compares annotated logical names and preserves evidence for each difference', () => {
  const local = readTableSchema('account', [schema]);
  assert.equal(local.path, path);
  assert.deepEqual(compareTableColumns(local.columns, [
    { id: 'name', name: 'Name', type: 'MemoType' },
    { id: 'newcolumn', name: 'Another column', type: 'StringType' },
    { id: 'uncertain', name: 'Uncertain', type: 'Virtual' },
  ]), [
    { id: 'name', status: 'type-changed', localType: 'StringType', liveType: 'MemoType' },
    { id: 'newcolumn', status: 'live-only', liveType: 'StringType' },
    { id: 'retired', status: 'missing', localType: 'IntegerType' },
    { id: 'uncertain', status: 'type-unknown', localType: '', liveType: 'Virtual' },
  ]);
});

test('rejects unfamiliar and ambiguous schemas and empty metadata', () => {
  assert.throws(() => readTableSchema('contact', [schema]), /single generated Dataverse schema/);
  assert.throws(() => readTableSchema('account', [schema, { ...schema, path: path.replace('accounts', 'account') }]),
    /single generated Dataverse schema/);
  assert.throws(() => compareTableColumns(readTableSchema('account', [schema]).columns, []), /empty or ambiguous/);
  assert.deepEqual(compareTableColumns(new Map([['name', 'StringType']]), [
    { id: 'NAME', name: 'Name', type: 'stringtype' },
  ]), []);
});

test('compares Custom API request parameters and reports opaque generated responses as unverified', () => {
  const id = 'sample_Action';
  const file = { path: `.power/schemas/dataverse/${id}.Schema.json`, text: JSON.stringify({
    name: id,
    type: 'Microsoft.PowerApps/dataverseOperation',
    properties: { swagger: { paths: { [`/${id}`]: { post: {
      operationId: id,
      parameters: [
        { name: 'Text', in: 'body', required: true, 'x-ms-dataverse-type': 'StringType' },
        { name: 'Removed', in: 'body', 'x-ms-dataverse-type': 'BooleanType' },
      ],
      responses: { 200: { schema: { type: 'object', 'x-ms-csdl-type': 'mscrm.sample_ActionResponse' } } },
    } } } } },
  }) };
  const result = compareCustomApi(id, [file], {
    api: { isfunction: false, bindingtype: 0 },
    request: [{ uniquename: 'Text', type: 10, isoptional: true }, { uniquename: 'Added', type: 10 }],
    response: [{ uniquename: 'Result', type: 10 }],
  });
  assert.equal(result.path, file.path);
  assert.deepEqual(result.findings, [
    { label: 'Request parameters · Text requirement', status: 'Changed', local: 'Required', live: 'Optional' },
    { label: 'Request parameters · Removed', status: 'Generated only', local: 'BooleanType' },
    { label: 'Request parameters · Added', status: 'Dataverse only', live: 'Added' },
    { label: 'Response properties', status: 'Unable to verify', live: 'Result' },
  ]);
});

test('distinguishes a changed flow trigger from unavailable trigger metadata', () => {
  const id = '12345678-1234-1234-1234-123456789abc';
  const flow = (kind: string) => ({ resourceid: id, statecode: 1, clientdata: JSON.stringify({
    properties: { definition: { triggers: { manual: { kind } } } },
  }) });
  assert.equal(compareCloudFlow(id, flow('PowerAppV2'))[0].status, 'Present');
  assert.equal(compareCloudFlow(id, flow('Http'))[0].status, 'Power Apps trigger not found');
  assert.equal(compareCloudFlow(id, { clientdata: '{' })[0].status, 'Unable to verify');
  assert.equal(compareCloudFlow(id, undefined)[0].status, 'Flow not found in Dataverse metadata');
});
