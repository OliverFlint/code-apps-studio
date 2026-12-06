import { queryColumns } from './query-builder';

export function defaultTableComponentName(table: string) {
  const stem = (table.match(/[a-z0-9]+/gi) ?? [])
    .map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  return /^[A-Z]/.test(stem) ? `${stem}Table` : 'DataverseTable';
}

export function generateTableComponent(name: string, table: string, schema: ReadonlyMap<string, string>, selected: readonly string[]) {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new Error('Enter a component name starting with an uppercase letter.');
  const allowed = new Map(queryColumns(schema));
  const columns = [...new Set(selected)];
  if (!columns.length || columns.some(column => !allowed.has(column))) {
    throw new Error('Select at least one supported column from the generated schema.');
  }
  return [
    'import * as React from "react";',
    '',
    `const columns = ${JSON.stringify(columns)} as const;`,
    'type Column = (typeof columns)[number];',
    'type Row = Partial<Record<Column, string | number | boolean | null>>;',
    '',
    `type ${name}Props<TRow extends Row> = {`,
    '  rows: readonly TRow[];',
    '  getRowKey: (row: TRow) => string | number;',
    '};',
    '',
    `export function ${name}<TRow extends Row>({ rows, getRowKey }: ${name}Props<TRow>): React.ReactElement {`,
    '  return (',
    '    <table>',
    `      <caption>{${JSON.stringify(table)}}</caption>`,
    '      <thead>',
    '        <tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr>',
    '      </thead>',
    '      <tbody>',
    '        {rows.length === 0 && <tr><td colSpan={columns.length}>No records.</td></tr>}',
    '        {rows.map(row => (',
    '          <tr key={getRowKey(row)}>',
    '            {columns.map(column => <td key={column}>{row[column] == null ? "—" : String(row[column])}</td>)}',
    '          </tr>',
    '        ))}',
    '      </tbody>',
    '    </table>',
    '  );',
    '}',
  ].join('\n');
}
