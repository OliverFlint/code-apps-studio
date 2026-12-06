import type { InspectionFile } from './inspection';
import { identifier, normalize, record, string } from './model';
import type { Column } from './model';

export function readTableSchema(table: string, files: readonly InspectionFile[]) {
  const matches = files.flatMap(file => {
    if (!/^\.power\/schemas\/dataverse\/[^/]+\.Schema\.json$/i.test(file.path) || !file.text) return [];
    try {
      const schema = record(JSON.parse(file.text.replace(/^\uFEFF/, '')));
      const items = record(record(schema.schema).items);
      const entity = items['x-ms-dataverse-entity'];
      if (schema.type === 'Microsoft.PowerApps/dataverseOperation'
        || normalize(string(schema.name)) !== normalize(table)
        || (entity !== true && normalize(string(entity)) !== normalize(table))) return [];
      const columns = new Map<string, string>();
      const choices = new Map<string, readonly (readonly [number, string])[]>();
      const maxLengths = new Map<string, number>();
      const optionalColumns = new Set<string>();
      const required = Array.isArray(items.required) ? new Set(items.required.map(string).map(normalize)) : undefined;
      for (const [key, value] of Object.entries(record(items.properties))) {
        const property = record(value);
        const id = normalize(string(property['x-ms-dataverse-attribute']));
        const type = string(property['x-ms-dataverse-type']);
        if (!identifier.test(id)) continue;
        if (columns.has(id)) throw new Error('Duplicate column annotation.');
        columns.set(id, type);
        if (property.required !== true && !required?.has(id) && !required?.has(normalize(key))
          && (required || property.required === false)) optionalColumns.add(id);
        const maxLength = property.maxLength;
        if (typeof maxLength === 'number' && Number.isSafeInteger(maxLength) && maxLength > 0) {
          maxLengths.set(id, maxLength);
        }
        const labels: unknown = property.enum;
        const codes: unknown = property['x-ms-enum-values'];
        if (['PicklistType', 'StateType', 'StatusType'].includes(type)
          && Array.isArray(labels) && Array.isArray(codes) && labels.length === codes.length) {
          const pairs = codes.flatMap((code: unknown, index): [number, string][] => {
            const label: unknown = labels[index];
            return typeof code === 'number' && Number.isSafeInteger(code) && typeof label === 'string'
              ? [[code, label]] : [];
          });
          if (pairs.length && new Set(pairs.map(([code]) => code)).size === pairs.length) choices.set(id, pairs);
        }
      }
      const primaryId = normalize(string(items['x-ms-dataverse-primary-id']));
      return [{ path: file.path, columns, choices, maxLengths, optionalColumns,
        primaryId: columns.has(primaryId) ? primaryId : undefined }];
    } catch {
      return [];
    }
  });
  if (matches.length !== 1 || !matches[0].columns.size) {
    throw new Error('A single generated Dataverse schema with identifiable columns is required for this table. Review its files in Project Inspector.');
  }
  return matches[0];
}

export interface ColumnDifference {
  id: string;
  status: 'missing' | 'type-changed' | 'live-only' | 'type-unknown';
  localType?: string;
  liveType?: string;
}

export interface DriftFinding {
  label: string;
  status: string;
  local?: string;
  live?: string;
}

const apiTypes = ['Boolean', 'DateTime', 'Decimal', 'Entity', 'EntityCollection', 'EntityReference',
  'Float', 'Integer', 'Money', 'Picklist', 'String', 'StringArray', 'Guid'];
const comparableApiTypes: Record<string, string> = {
  BooleanType: 'Boolean', DateTimeType: 'DateTime', DecimalType: 'Decimal', DoubleType: 'Float',
  IntegerType: 'Integer', MoneyType: 'Money', PicklistType: 'Picklist', StringType: 'String',
  UniqueidentifierType: 'Guid',
};

export function compareCustomApi(id: string, files: readonly InspectionFile[], live: {
  api: Record<string, unknown>;
  request: Record<string, unknown>[];
  response: Record<string, unknown>[];
} | undefined) {
  const candidates = files.flatMap(file => {
    if (!/^\.power\/schemas\/dataverse\/[^/]+\.Schema\.json$/i.test(file.path) || !file.text) return [];
    let schema: Record<string, unknown>;
    try { schema = record(JSON.parse(file.text.replace(/^\uFEFF/, ''))); } catch { return []; }
    return schema.type === 'Microsoft.PowerApps/dataverseOperation' && normalize(string(schema.name)) === normalize(id)
      ? [{ path: file.path, swagger: record(record(schema.properties).swagger) }] : [];
  });
  if (candidates.length !== 1) throw new Error('A single generated operation schema is required. Review the Custom API in Project Inspector.');
  const [{ path, swagger }] = candidates;
  if (!live) return { path, findings: [{ label: id, status: 'Custom API not found in Dataverse metadata', local: id }] };
  const operations = Object.entries(record(swagger.paths)).flatMap(([route, methods]) =>
    ['get', 'post'].flatMap(method => {
      const operation = record(record(methods)[method]);
      return normalize(string(operation.operationId)) === normalize(id) ? [{ route, method, operation }] : [];
    }));
  if (operations.length !== 1) throw new Error('The generated Swagger does not identify a single operation for this Custom API.');
  const [{ route, method, operation }] = operations;
  const findings: DriftFinding[] = [];
  function compare(label: string, local: string, current: string) {
    if (!local || !current) findings.push({ label, status: 'Unable to verify', local, live: current });
    else if (local !== current) findings.push({ label, status: 'Changed', local, live: current });
  }
  compare('Operation kind', method === 'get' ? 'Function' : 'Action',
    typeof live.api.isfunction === 'boolean' ? live.api.isfunction ? 'Function' : 'Action' : '');
  const binding = typeof live.api.bindingtype === 'number'
    ? ['Global', 'Entity', 'Entity collection'][live.api.bindingtype] : undefined;
  const boundEntity = string(live.api.boundentitylogicalname);
  const globalRoute = normalize(route) === `/${normalize(id)}`;
  if (binding !== 'Global' || !globalRoute) {
    findings.push({ label: 'Binding', status: 'Unable to verify', local: route,
      live: [binding, boundEntity].filter(Boolean).join(' · ') });
  }
  const request = Array.isArray(operation.parameters) ? operation.parameters.map(record)
    .filter(item => ['body', 'query'].includes(string(item.in))) : undefined;
  const response = record(record(record(operation.responses)['200']).schema);
  const responseProperties = response.type === 'object' && response.properties
    && typeof response.properties === 'object' && !Array.isArray(response.properties)
    ? Object.entries(record(response.properties)).map(([name, field]) => ({ ...record(field), name }))
    : undefined;

  function compareFields(label: string, generated: Record<string, unknown>[] | undefined,
    current: Record<string, unknown>[], checkRequired = false) {
    if (!generated || generated.some(field => !string(field.name) || field.$ref)) {
      findings.push({ label, status: 'Unable to verify', live: current.map(field => string(field.uniquename)).filter(Boolean).join(', ') });
      return;
    }
    const declared = new Map(generated.map(field => [string(field.name), field]));
    const actual = new Map(current.map(field => [string(field.uniquename), field]));
    if (declared.size !== generated.length || actual.size !== current.length || actual.has('')) {
      findings.push({ label, status: 'Unable to verify' });
      return;
    }
    for (const [name, field] of declared) {
      const liveField = actual.get(name);
      const localType = string(field['x-ms-dataverse-type']);
      if (!liveField) {
        findings.push({ label: `${label} · ${name}`, status: 'Generated only', local: localType || name });
        continue;
      }
      const liveType = typeof liveField.type === 'number' ? apiTypes[liveField.type] ?? '' : '';
      compare(`${label} · ${name} type`, comparableApiTypes[localType] ?? '', liveType);
      if (checkRequired) {
        compare(`${label} · ${name} requirement`, typeof field.required === 'boolean' ? field.required ? 'Required' : 'Optional' : '',
          typeof liveField.isoptional === 'boolean' ? liveField.isoptional ? 'Optional' : 'Required' : '');
      }
    }
    for (const name of actual.keys()) {
      if (!declared.has(name)) findings.push({ label: `${label} · ${name}`, status: 'Dataverse only', live: name });
    }
  }
  // Bound APIs may include implicit parameters that are absent from the Custom API request table.
  compareFields('Request parameters', binding === 'Global' && globalRoute ? request : undefined, live.request, true);
  compareFields('Response properties', responseProperties, live.response);
  return { path, findings };
}

export function compareCloudFlow(id: string, live: Record<string, unknown> | undefined) {
  const findings: DriftFinding[] = [{ label: 'Input and output contract', status: 'Unable to verify' }];
  if (!live) return [{ label: 'Flow registration', status: 'Flow not found in Dataverse metadata', local: id }, ...findings];
  findings.unshift({ label: 'Flow registration', status: 'Found in Dataverse', local: id,
    live: string(live.resourceid) || string(live.workflowid) });
  if (live.statecode === 0 || live.statecode === 2) {
    findings.unshift({ label: 'Flow state', status: 'Inactive', live: live.statecode === 2 ? 'Suspended' : 'Draft' });
  }
  let triggers: Record<string, unknown>;
  try {
    triggers = record(record(record(record(JSON.parse(string(live.clientdata))).properties).definition).triggers);
  } catch {
    triggers = {};
  }
  const kinds = Object.values(triggers).map(trigger => string(record(trigger).kind)).filter(Boolean);
  if (!kinds.some(kind => kind === 'PowerApp' || kind === 'PowerAppV2')) {
    findings.unshift({ label: 'Power Apps trigger', status: kinds.length ? 'Power Apps trigger not found' : 'Unable to verify',
      local: 'Power Apps', live: kinds.join(', ') });
  } else findings.unshift({ label: 'Power Apps trigger', status: 'Present', live: kinds.join(', ') });
  return findings;
}

export function compareTableColumns(local: ReadonlyMap<string, string>, metadata: readonly Column[]): ColumnDifference[] {
  const live = new Map(metadata.map(column => [normalize(column.id), column.type]));
  if (!live.size || live.size !== metadata.length) throw new Error('Dataverse returned empty or ambiguous column metadata.');
  const differences: ColumnDifference[] = [];
  for (const [id, localType] of local) {
    const liveType = live.get(id);
    if (liveType === undefined) differences.push({ id, status: 'missing', localType });
    else if (![localType, liveType].every(type => /Type$/i.test(type))) {
      differences.push({ id, status: 'type-unknown', localType, liveType });
    } else if (normalize(localType) !== normalize(liveType)) {
      differences.push({ id, status: 'type-changed', localType, liveType });
    }
  }
  for (const [id, liveType] of live) {
    if (!local.has(id)) differences.push({ id, status: 'live-only', liveType });
  }
  return differences.sort((left, right) => left.id.localeCompare(right.id));
}
