import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { defaultTableComponentName, generateTableComponent } from '../src/core/component-generator';

const schema = new Map([['name', 'StringType'], ['active', 'BooleanType'], ['ownerid', 'LookupType']]);

test('defaults the component name from the selected table logical name', () => {
  assert.equal(defaultTableComponentName('account'), 'AccountTable');
  assert.equal(defaultTableComponentName('contoso_order_item'), 'ContosoOrderItemTable');
  assert.equal(defaultTableComponentName('123'), 'DataverseTable');
});

test('generates valid TSX with selected columns and a caller-supplied row key', () => {
  const source = generateTableComponent('AccountsTable', 'account', schema, ['name', 'active', 'name']);
  const result = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    fileName: 'AccountsTable.tsx',
    reportDiagnostics: true,
  });
  assert.deepEqual(result.diagnostics, []);
  assert.match(source, /import \* as React from "react"/);
  assert.match(source, /const columns = \["name","active"\]/);
  assert.match(source, /key=\{getRowKey\(row\)\}/);
  assert.doesNotMatch(source, /ownerid/);
});

test('rejects invalid component names and unsupported columns', () => {
  assert.throws(() => generateTableComponent('unusable', 'account', schema, ['name']), /uppercase/);
  assert.throws(() => generateTableComponent('AccountsTable', 'account', schema, ['ownerid']), /supported column/);
});
