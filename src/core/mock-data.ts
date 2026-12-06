import { queryColumns } from './query-builder';
import type { readTableSchema } from './schema-drift';

type TableSchema = ReturnType<typeof readTableSchema>;
type MockValue = string | number | boolean | null;

export const mockScenarios = [
  ['typical', 'Typical data'],
  ['missing', 'Missing values'],
  ['boundary', 'Boundary values'],
  ['choices', 'All choices'],
] as const;
export type MockScenario = (typeof mockScenarios)[number][0];

const boundaryDates = ['2024-02-29', '2024-03-01', '2024-12-31', '2025-01-01'];

export const mockTextFormats = [
  ['text', 'Sample text'],
  ['reference', 'Reference'],
  ['firstName', 'First name'],
  ['lastName', 'Last name'],
  ['fullName', 'Full name'],
  ['email', 'Email'],
  ['postcode', 'UK postcode'],
  ['country', 'Country'],
  ['county', 'County / area'],
  ['city', 'City'],
] as const;
export type MockTextFormat = (typeof mockTextFormats)[number][0];

const firstNames = ['Avery', 'Ellis', 'Jamie', 'Morgan', 'Rowan', 'Sam', 'Taylor'];
const lastNames = ['Alder', 'Bennett', 'Clarke', 'Frost', 'Reed', 'Shaw', 'Vale'];
const places = [
  { city: 'London', county: 'Greater London', country: 'England', outward: 'SW1A' },
  { city: 'Cardiff', county: 'Cardiff', country: 'Wales', outward: 'CF10' },
  { city: 'Inverness', county: 'Highland', country: 'Scotland', outward: 'IV1' },
  { city: 'Belfast', county: 'County Antrim', country: 'Northern Ireland', outward: 'BT1' },
];
const postcodeLetters = [...'ABDEFGHJLNPQRSTUWXYZ'];

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function mockTextProfile(index: number, next: () => number): Record<Exclude<MockTextFormat, 'text'>, string> {
  const pick = <T>(values: readonly T[]) => values[Math.floor(next() * values.length)];
  const firstName = pick(firstNames);
  const lastName = pick(lastNames);
  const { city, county, country, outward } = pick(places);
  const rowNumber = index + 1;
  return {
    firstName, lastName, city, county, country,
    fullName: `${firstName} ${lastName}`,
    email: `${firstName}.${lastName}.${rowNumber}@example.test`.toLowerCase(),
    reference: `REF-${String(rowNumber).padStart(3, '0')}`,
    postcode: `${outward} ${Math.floor(next() * 10)}${pick(postcodeLetters)}${pick(postcodeLetters)}`,
  };
}

export function canFormatMockText(type?: string) {
  return type === 'StringType' || type === 'MemoType';
}

export function mockColumns(schema: TableSchema) {
  return queryColumns(schema.columns).filter(([id, type]) =>
    !['PicklistType', 'StateType', 'StatusType'].includes(type) || schema.choices.has(id));
}

export function generateMockRows(schema: TableSchema, selection: readonly string[], count: string, seed: string,
  formats?: ReadonlyMap<string, MockTextFormat>, scenario: MockScenario = 'typical') {
  if (!/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 100) {
    throw new Error('Enter a row count from 1 to 100.');
  }
  if (!/^\d+$/.test(seed) || Number(seed) > 0xffffffff) {
    throw new Error('Enter a seed from 0 to 4294967295.');
  }
  const available = new Map(mockColumns(schema));
  const columns = [...new Set([...(schema.primaryId && available.has(schema.primaryId) ? [schema.primaryId] : []), ...selection])];
  if (!columns.length || columns.some(id => !available.has(id))) {
    throw new Error('Select at least one supported column.');
  }
  if (scenario === 'choices') {
    const choiceCount = Math.max(0, ...columns.map(id => schema.choices.get(id)?.length ?? 0));
    if (!choiceCount) throw new Error('Select a choice column to use the All choices scenario.');
    if (choiceCount > 100) throw new Error('A selected column has more choices than the 100-row fixture limit.');
    if (choiceCount > Number(count)) throw new Error(`Use at least ${choiceCount} rows to cover every selected choice.`);
  }
  const next = seededRandom(Number(seed));
  const nextProfileValue = seededRandom(Number(seed) ^ 0x9e3779b9);
  function mockValue(id: string, index: number, columnIndex: number, profile: ReturnType<typeof mockTextProfile>): MockValue {
    const random = next();
    if (scenario === 'missing' && id !== schema.primaryId && schema.optionalColumns.has(id) && (index + columnIndex) % 3 === 0) return null;
    const choices = schema.choices.get(id);
    const format = formats?.get(id);
    if (format && format !== 'text' && canFormatMockText(available.get(id))) {
      const value = profile[format];
      const maxLength = schema.maxLengths.get(id);
      if (maxLength !== undefined && value.length > maxLength) {
        throw new Error(`The selected format exceeds the ${maxLength}-character limit for ${id}.`);
      }
      return value;
    }
    if (choices?.length) return choices[scenario === 'choices' ? index % choices.length : Math.floor(random * choices.length)][0];
    switch (available.get(id)) {
      case 'BooleanType': return random >= .5;
      case 'DateTimeType': return scenario === 'boundary'
        ? `${boundaryDates[index % boundaryDates.length]}T00:00:00.000Z`
        : new Date(Date.UTC(2025, 0, 1 + Math.floor(random * 365))).toISOString();
      case 'UniqueidentifierType': {
        const hex = (value: number, length: number) => value.toString(16).padStart(length, '0');
        return `${hex(Math.floor(random * 0x100000000), 8)}-0000-4000-8000-${hex(index, 12)}`;
      }
      case 'IntegerType':
      case 'BigIntType': return scenario === 'boundary' && index % 3 === 0 ? 0 : Math.floor(random * 1000);
      case 'DecimalType':
      case 'DoubleType':
      case 'MoneyType': return scenario === 'boundary' && index % 3 === 0 ? 0 : Math.round(random * 100000) / 100;
      default: return scenario === 'boundary' && index % 3 === 0
        ? 'X'.repeat(Math.min(schema.maxLengths.get(id) ?? 256, 256))
        : `Sample ${index + 1} ${Math.floor(random * 10000)}`.slice(0, schema.maxLengths.get(id));
    }
  }
  return Array.from({ length: Number(count) }, (_, index) => {
    const profile = mockTextProfile(index, nextProfileValue);
    return Object.fromEntries(columns.map((id, columnIndex) => [id, mockValue(id, index, columnIndex, profile)]));
  });
}

export function formatMockRows(rows: ReturnType<typeof generateMockRows>) {
  return `export const mockRows = [\n${rows.map(row => `  ${JSON.stringify(row)}`).join(',\n')}\n];\n`;
}
