import { identifier } from './model';

const textTypes = new Set(['StringType', 'MemoType']);
const numberTypes = new Set(['IntegerType', 'BigIntType', 'DecimalType', 'DoubleType', 'MoneyType',
  'PicklistType', 'StateType', 'StatusType']);
type FilterOperator = 'eq' | 'ne' | 'contains';

export function queryColumns(columns: ReadonlyMap<string, string>) {
  return [...columns].filter(([, type]) => textTypes.has(type) || numberTypes.has(type) || type === 'BooleanType'
    || type === 'DateTimeType' || type === 'UniqueidentifierType').sort(([left], [right]) => left.localeCompare(right));
}

function filterLiteral(type: string, operator: FilterOperator, value: string) {
  if (textTypes.has(type)) return `'${value.replaceAll("'", "''")}'`;
  if (operator === 'contains') throw new Error('Contains requires a text column.');
  const trimmed = value.trim();
  if (type === 'BooleanType' && /^(true|false)$/i.test(trimmed)) return trimmed.toLowerCase();
  if (numberTypes.has(type)) {
    const integerOnly = ['IntegerType', 'BigIntType', 'PicklistType', 'StateType', 'StatusType'].includes(type);
    if ((integerOnly ? /^-?\d+$/ : /^-?\d+(?:\.\d+)?$/).test(trimmed)) return trimmed;
  }
  throw new Error(type === 'BooleanType' ? 'Enter true or false for the filter value.' : 'Enter a valid number for the filter value.');
}

export function canFilter(type: string) {
  return textTypes.has(type) || numberTypes.has(type) || type === 'BooleanType';
}

export function buildQuery(columns: ReadonlyMap<string, string>, input: {
  select: readonly string[];
  filter?: { column: string; operator: FilterOperator; value: string };
  sort?: { column: string; direction: 'asc' | 'desc' };
  top: string;
}) {
  const available = new Map(queryColumns(columns));
  function requireColumn(id: string) {
    const type = available.get(id);
    if (!identifier.test(id) || !type) throw new Error('Choose a supported column from the generated schema.');
    return type;
  }
  if (!input.select.length) throw new Error('Select at least one column.');
  if (!/^\d+$/.test(input.top) || Number(input.top) < 1 || Number(input.top) > 5000) {
    throw new Error('Enter a row limit between 1 and 5000.');
  }
  const select = [...new Set(input.select)];
  select.forEach(requireColumn);
  const options: { select: string[]; filter?: string; orderBy?: string[]; top: number } = { select, top: Number(input.top) };
  if (input.filter) {
    const { column, operator, value } = input.filter;
    const type = requireColumn(column);
    if (!canFilter(type)) throw new Error('Choose a text, number, or Boolean column to filter.');
    if (!['eq', 'ne', 'contains'].includes(operator)) throw new Error('Choose a supported filter operator.');
    const literal = filterLiteral(type, operator, value);
    options.filter = operator === 'contains' ? `contains(${column},${literal})` : `${column} ${operator} ${literal}`;
  }
  if (input.sort) {
    const { column, direction } = input.sort;
    requireColumn(column);
    if (direction !== 'asc' && direction !== 'desc') throw new Error('Choose a sort direction.');
    options.orderBy = [`${column} ${direction}`];
  }
  return options;
}

export function formatQuery(options: ReturnType<typeof buildQuery>, servicePath?: string) {
  const fields = Object.entries(options).map(([key, value]) => `  ${key}: ${JSON.stringify(value)},`);
  const declaration = `export const options = {\n${fields.join('\n')}\n};`;
  const service = /^src\/generated\/services\/([A-Za-z_$][\w$]*Service)\.ts$/.exec(servicePath ?? '')?.[1];
  if (!service) return declaration;
  return [
    `import { ${service} } from "../generated/services/${service}";`,
    '',
    declaration,
    '',
    'export function runQuery() {',
    `  return ${service}.getAll(options);`,
    '}',
  ].join('\n');
}
