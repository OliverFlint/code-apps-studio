import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMockRows, generateMockRows, mockColumns } from '../src/core/mock-data';
import type { MockTextFormat } from '../src/core/mock-data';

const schema = {
  path: '.power/schemas/dataverse/accounts.Schema.json',
  primaryId: 'accountid',
  columns: new Map([
    ['accountid', 'UniqueidentifierType'], ['name', 'StringType'], ['category', 'PicklistType'],
    ['missingchoices', 'PicklistType'], ['parentaccountid', 'LookupType'], ['active', 'BooleanType'],
    ['createdon', 'DateTimeType'], ['revenue', 'MoneyType'],
  ]),
  choices: new Map([['category', [[1, 'Preferred'], [2, 'Standard']] as const]]),
  maxLengths: new Map([['name', 9]]),
  optionalColumns: new Set(['accountid', 'active']),
};

test('reproduces seeded rows using schema types and valid choice values', () => {
  const columns = ['name', 'category', 'active', 'createdon', 'revenue'];
  const rows = generateMockRows(schema, columns, '10', '42');
  assert.deepEqual(rows, generateMockRows(schema, columns, '10', '42'));
  assert.notDeepEqual(rows, generateMockRows(schema, columns, '10', '43'));
  assert.equal(rows.length, 10);
  assert.equal(new Set(rows.map(row => row.accountid)).size, 10);
  for (const row of rows) {
    assert.match(String(row.accountid), /^[a-f0-9]{8}-0000-4000-8000-[a-f0-9]{12}$/);
    assert.ok(String(row.name).length <= 9);
    assert.ok(row.category === 1 || row.category === 2);
    assert.equal(typeof row.active, 'boolean');
    assert.equal(typeof row.revenue, 'number');
    assert.ok(!Number.isNaN(Date.parse(String(row.createdon))));
  }
  assert.match(formatMockRows(rows), /^export const mockRows = \[/);
});

test('omits unsupported columns and validates row count and seed', () => {
  assert.ok(!mockColumns(schema).some(([id]) => ['missingchoices', 'parentaccountid'].includes(id)));
  assert.throws(() => generateMockRows(schema, ['missingchoices'], '1', '0'), /supported column/);
  assert.throws(() => generateMockRows(schema, ['name'], '101', '0'), /row count/);
  assert.throws(() => generateMockRows(schema, ['name'], '1', '4294967296'), /seed/);
});

test('generates consistent names and UK locations for per-column formats', () => {
  const formats = new Map<string, MockTextFormat>([
    ['ref', 'reference'], ['first', 'firstName'], ['last', 'lastName'], ['full', 'fullName'],
    ['email', 'email'], ['postcode', 'postcode'], ['country', 'country'], ['county', 'county'], ['city', 'city'],
  ]);
  const formattedSchema = { ...schema, columns: new Map([...schema.columns,
    ...[...formats.keys()].map(id => [id, 'StringType'] as const),
  ]) };
  const columns = [...formats.keys()];
  const rows = generateMockRows(formattedSchema, columns, '25', '42', formats);
  assert.deepEqual(rows, generateMockRows(formattedSchema, columns, '25', '42', formats));
  const places: Record<string, [string, string, string]> = {
    London: ['Greater London', 'England', 'SW1A'],
    Cardiff: ['Cardiff', 'Wales', 'CF10'],
    Inverness: ['Highland', 'Scotland', 'IV1'],
    Belfast: ['County Antrim', 'Northern Ireland', 'BT1'],
  };
  for (const [index, row] of rows.entries()) {
    assert.equal(row.ref, `REF-${String(index + 1).padStart(3, '0')}`);
    assert.equal(row.full, `${row.first} ${row.last}`);
    assert.equal(row.email, `${row.first}.${row.last}.${index + 1}@example.test`.toLowerCase());
    assert.deepEqual([row.county, row.country, String(row.postcode).split(' ')[0]], places[String(row.city)]);
    assert.match(String(row.postcode), / \d[A-Z]{2}$/);
  }
  assert.throws(() => generateMockRows({ ...formattedSchema, maxLengths: new Map([['postcode', 4]]) },
    ['postcode'], '1', '42', formats), /4-character limit for postcode/);
});

test('supports missing, boundary, and complete choice fixtures', () => {
  const missing = generateMockRows(schema, ['name', 'active'], '6', '42', undefined, 'missing');
  assert.ok(missing.some(row => row.active === null));
  assert.ok(missing.every(row => typeof row.accountid === 'string' && typeof row.name === 'string'));

  const boundary = generateMockRows(schema, ['name', 'createdon', 'revenue'], '4', '42', undefined, 'boundary');
  assert.equal(boundary[0].name, 'XXXXXXXXX');
  assert.equal(boundary[0].revenue, 0);
  assert.equal(boundary[0].createdon, '2024-02-29T00:00:00.000Z');

  const choices = generateMockRows(schema, ['category'], '3', '42', undefined, 'choices');
  assert.deepEqual(choices.map(row => row.category), [1, 2, 1]);
  assert.throws(() => generateMockRows(schema, ['category'], '1', '42', undefined, 'choices'), /at least 2 rows/);
  assert.throws(() => generateMockRows(schema, ['name'], '3', '42', undefined, 'choices'), /Select a choice column/);
});
