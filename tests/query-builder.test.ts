import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { buildQuery, formatQuery, queryColumns } from '../src/core/query-builder';
import { readTableSchema } from '../src/core/schema-drift';

const columns = new Map([['name', 'StringType'], ['revenue', 'MoneyType'], ['parentaccountid', 'LookupType'], ['active', 'BooleanType']]);

test('preserves numeric choice values and adds labels from the generated schema', async () => {
  const schema = readTableSchema('account', [{
    path: '.power/schemas/dataverse/accounts.Schema.json',
    text: JSON.stringify({ name: 'account', schema: { items: {
      'x-ms-dataverse-entity': true,
      properties: { accountcategorycode: {
        'x-ms-dataverse-attribute': 'accountcategorycode',
        'x-ms-dataverse-type': 'PicklistType',
        enum: ['Preferred Customer', 'Standard'],
        'x-ms-enum-values': [1, 2],
      } },
    } } }),
  }]);
  const options = buildQuery(schema.columns, { select: ['accountcategorycode'], top: '50' });
  assert.deepEqual(options.select, ['accountcategorycode']);
  const source = formatQuery(options, undefined, schema.choices);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const { withChoiceLabels } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);
  assert.deepEqual(withChoiceLabels({ accountcategorycode: 1 }), {
    accountcategorycode: 1, accountcategorycodeLabel: 'Preferred Customer',
  });
  assert.deepEqual(withChoiceLabels({ accountcategorycode: 999 }), {
    accountcategorycode: 999, accountcategorycodeLabel: undefined,
  });
  assert.match(formatQuery(options, 'src/generated/services/AccountsService.ts', schema.choices), /map\(row => withChoiceLabels\(row\)\)/);
});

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
