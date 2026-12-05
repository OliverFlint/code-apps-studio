import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuery, formatQuery, queryColumns } from '../src/core/query-builder';

const columns = new Map([['name', 'StringType'], ['revenue', 'MoneyType'], ['parentaccountid', 'LookupType'], ['active', 'BooleanType']]);

test('builds a generated service query and escapes apostrophes in text filters', () => {
  const options = buildQuery(columns, {
    select: ['name', 'revenue', 'name'],
    filter: { column: 'name', operator: 'contains', value: "O'Brien" },
    sort: { column: 'revenue', direction: 'desc' },
    top: '50',
  });
  assert.deepEqual(options, {
    select: ['name', 'revenue'],
    top: 50,
    filter: "contains(name,'O''Brien')",
    orderBy: ['revenue desc'],
  });
  const snippet = formatQuery(options, 'src/generated/services/AccountsService.ts');
  assert.match(snippet, /import \{ AccountsService \} from "\.\.\/generated\/services\/AccountsService"/);
  assert.match(snippet, /return AccountsService\.getAll\(options\)/);
  assert.doesNotMatch(formatQuery(options), /import|getAll/);
});

test('rejects unsupported fields, invalid literals and invalid limits', () => {
  assert.deepEqual(queryColumns(columns).map(([id]) => id), ['active', 'name', 'revenue']);
  assert.throws(() => buildQuery(columns, { select: ['parentaccountid'], top: '50' }), /supported column/);
  assert.throws(() => buildQuery(columns, { select: ['name'], top: '5001' }), /row limit/);
  assert.throws(() => buildQuery(columns, { select: ['name'], top: '10',
    filter: { column: 'revenue', operator: 'eq', value: '1 or true' } }), /valid number/);
  assert.equal(buildQuery(columns, { select: ['name'], top: '10',
    filter: { column: 'active', operator: 'eq', value: 'TRUE' } }).filter, 'active eq true');
});
