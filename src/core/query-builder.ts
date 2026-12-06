import { identifier } from './model';

const textTypes = new Set(['StringType', 'MemoType']);
const numberTypes = new Set(['IntegerType', 'BigIntType', 'DecimalType', 'DoubleType', 'MoneyType',
  'PicklistType', 'StateType', 'StatusType']);
type FilterOperator = 'eq' | 'ne' | 'contains';
export type QueryFilter = { column: string; operator: FilterOperator; value: string };
export type FilterMatch = 'all' | 'any';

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

export function canUseContains(type?: string) {
  return type !== undefined && textTypes.has(type);
}

export function buildQuery(columns: ReadonlyMap<string, string>, input: {
  select: readonly string[];
  filters?: readonly QueryFilter[];
  filterMatch?: FilterMatch;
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
  if (input.filters?.length) {
    const expressions = input.filters.map(({ column, operator, value }, index) => {
      try {
        if (!column) throw new Error('Choose a filter column.');
        const type = requireColumn(column);
        if (!canFilter(type)) throw new Error('Choose a text, number, or Boolean column to filter.');
        if (!['eq', 'ne', 'contains'].includes(operator)) throw new Error('Choose a supported filter operator.');
        const literal = filterLiteral(type, operator, value);
        return operator === 'contains' ? `contains(${column},${literal})` : `${column} ${operator} ${literal}`;
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw new Error(`Filter ${index + 1}. ${error.message}`);
      }
    });
    options.filter = expressions.join(input.filterMatch === 'any' ? ' or ' : ' and ');
  }
  if (input.sort) {
    const { column, direction } = input.sort;
    requireColumn(column);
    if (direction !== 'asc' && direction !== 'desc') throw new Error('Choose a sort direction.');
    options.orderBy = [`${column} ${direction}`];
  }
  return options;
}

export function formatQuery(options: ReturnType<typeof buildQuery>, servicePath?: string,
  choices?: ReadonlyMap<string, readonly (readonly [number, string])[]>) {
  const fields = Object.entries(options).map(([key, value]) => `  ${key}: ${JSON.stringify(value)},`);
  const service = /^src\/generated\/services\/([A-Za-z_$][\w$]*Service)\.ts$/.exec(servicePath ?? '')?.[1];
  const declaration = `export const options${service ? ': IGetAllOptions' : ''} = {\n${fields.join('\n')}\n};`;
  const selectedChoices = options.select.flatMap(column => {
    const labels = choices?.get(column);
    return labels?.length ? [{ column, labels }] : [];
  });
  const choiceHelpers = selectedChoices.length ? [
    '',
    '// Labels come from the generated Dataverse schema.',
    'const choiceLabels = {',
    ...selectedChoices.map(({ column, labels }) => `  ${column}: new Map<number, string>(${JSON.stringify(labels)}),`),
    '};',
    '',
    'type ChoiceValues = {',
    ...selectedChoices.map(({ column }) => `  ${column}?: number | null;`),
    '};',
    '',
    'export function withChoiceLabels<TRow extends ChoiceValues>(row: TRow) {',
    '  return {',
    '    ...row,',
    ...selectedChoices.map(({ column }) =>
      `    ${column}Label: row.${column} == null ? undefined : choiceLabels.${column}.get(row.${column}),`),
    '  };',
    '}',
  ] : [];
  if (!service) return [declaration, ...choiceHelpers].join('\n');
  return [
    'import type { IGetAllOptions } from "../generated/models/CommonModels";',
    `import { ${service} } from "../generated/services/${service}";`,
    '',
    declaration,
    ...choiceHelpers,
    '',
    ...(selectedChoices.length ? [
      'export async function runQuery() {',
      `  const result = await ${service}.getAll(options);`,
      '  const data = result.data ? result.data.map(row => withChoiceLabels(row)) : result.data;',
      '  return { ...result, data };',
    ] : [
      'export function runQuery() {',
      `  return ${service}.getAll(options);`,
    ]),
    '}',
  ].join('\n');
}
