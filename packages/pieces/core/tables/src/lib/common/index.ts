import { AuthenticationType, httpClient, HttpMethod } from "@activepieces/pieces-common";
import { DynamicPropsValue, PieceAuth, Property } from "@activepieces/pieces-framework";
import { CreateTableWebhookRequest, Field, FieldType, MarkdownVariant, PopulatedRecord, SeekPage, StaticDropdownEmptyOption, Table, TableWebhookEventType, ListTablesRequest } from "@activepieces/pieces-framework";
import qs from 'qs';

type FormattedRecord = {
  id: string;
  created: string;
  updated: string;
  cells: Record<string, {
    fieldName: string;
    updated: string;
    created: string;
    value: unknown;
  }>;
}
const getFieldTypeText = (fieldType: FieldType) => {
  switch (fieldType) {
    case FieldType.STATIC_DROPDOWN:
      return 'Single Select';
    case FieldType.DATE:
      return 'Date';
    case FieldType.DATETIME:
      return 'Date & Time';
    case FieldType.NUMBER:
      return 'Number';
    case FieldType.TEXT:
      return 'Text';
  }
}
export const tablesCommon = {
  table_id: Property.Dropdown({
    auth: PieceAuth.None(),
    displayName: 'Table',
    required: true,
    refreshers: [],
    options: async (_propsValue, context) => {
      try {
        const tables = await fetchAllTables({ context });
        if (!Array.isArray(tables) || tables.length === 0) {
          return {
            options: [],
            disabled: true,
            placeholder: 'No tables found. Please create a table first.',
          };
        }
        return {
          options: tables.map((table: Table) => ({ label: table.name, value: table.externalId })),
        };
      } catch (e) {
        console.error('Error fetching tables:', e);
        return {
          options: [],
          disabled: true,
          placeholder: 'Error loading tables. Please try again.',
        };
      }
    },
  }),

  record_id: Property.ShortText({
    displayName: 'Record ID',
    description: 'Usually comes from a Find Records step or a table trigger.',
    required: true,
  }),

  async getTableFields({ tableId, context }: { tableId: string, context: { server: { apiUrl: string, token: string } } }) {
    const fieldsResponse = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/fields`,
      queryParams: {
        tableId,
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });

    return fieldsResponse.body as Field[];
  },

  async createFieldProperties({ tableId, context }: { tableId: string, context: { server: { apiUrl: string, token: string } } }): Promise<DynamicPropsValue> {
    const tableFields = await this.getTableFields({ tableId, context });
    if (!Array.isArray(tableFields) || tableFields.length === 0) {
      return {
        markdown: Property.MarkDown({
          value: `This table has no fields yet. Add fields to the table first.`,
          variant: MarkdownVariant.INFO,
        }),
      };
    }
    return buildFieldProperties(tableFields);
  },

  buildFieldProperties(tableFields: Field[]): DynamicPropsValue {
    return buildFieldProperties(tableFields);
  },

  parseCellValue({ field, value }: { field: Field, value: unknown }): string | undefined {
    if (value === null || value === undefined || value === '') {
      return undefined;
    }
    switch (field.type) {
      case FieldType.NUMBER:
        return normaliseNumber({ value, fieldName: field.name });
      case FieldType.DATE:
      case FieldType.DATETIME:
        return normaliseDate({ value, fieldName: field.name });
      case FieldType.STATIC_DROPDOWN: {
        const options = field.data.options.map((option) => option.value);
        const text = typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : undefined;
        const match = text === undefined ? undefined : options.find((option) => option === text) ?? options.find((option) => option.trim() === text.trim());
        if (match === undefined) {
          throw new Error(`Invalid value ${JSON.stringify(value)} for Single Select field "${field.name}". Use one of: ${options.map((option) => JSON.stringify(option)).join(', ')}.`);
        }
        return match;
      }
      default:
        if (typeof value === 'string') {
          return value;
        }
        if (typeof value === 'object') {
          return JSON.stringify(value);
        }
        return String(value);
    }
  },

  recordIdPathSegment(recordId: unknown): string {
    const id = typeof recordId === 'string' ? recordId.trim() : '';
    if (id.length === 0 || id === '.' || id === '..') {
      throw new Error(`Invalid record ID ${JSON.stringify(recordId)}.`);
    }
    return encodeURIComponent(id);
  },

  normaliseNumber({ value, fieldName }: { value: unknown, fieldName: string }): string {
    return normaliseNumber({ value, fieldName });
  },

  normaliseDate({ value, fieldName }: { value: unknown, fieldName: string }): string {
    return normaliseDate({ value, fieldName });
  },

  async createWebhook({
    tableId,
    events,
    webhookUrl,
    flowId,
    server,
  }: {
    tableId: string;
    events: TableWebhookEventType[];
    webhookUrl: string;
    flowId: string;
    server: { apiUrl: string, token: string };
  }) {
    const request: CreateTableWebhookRequest = {
      events,
      webhookUrl,
      flowId,
    }
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${server.apiUrl}v1/tables/${tableId}/webhooks`,
      body: request,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: server.token,
      },
    });

    return response.body;
  },

  async deleteWebhook({
    tableId,
    webhookId,
    server,
  }: {
    tableId: string;
    webhookId: string;
    server: { apiUrl: string, token: string };
  }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.DELETE,
      url: `${server.apiUrl}v1/tables/${tableId}/webhooks/${webhookId}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: server.token,
      },
    });

    return response.body;
  },

  async deleteWebhookFromTablesWithExternalId({
    externalId,
    webhookId,
    context,
  }: {
    externalId: string;
    webhookId: string;
    context: TablesApiContext;
  }) {
    if (externalId.trim().length === 0) {
      return;
    }
    const tables = await fetchAllTables({ context, externalIds: [externalId] });
    for (const table of tables.filter((candidate) => candidate.externalId === externalId)) {
      await this.deleteWebhook({ tableId: table.id, webhookId, server: context.server });
    }
  },

  async getRecentRecords({
    tableId,
    limit = 5,
    context
  }: {
    tableId: string,
    limit?: number,
    context: { server: { apiUrl: string, token: string } }
  }) {
    if ((tableId ?? '').toString().length === 0) {
        throw new Error(JSON.stringify({
            message: 'Please add some records to the table before testing this trigger'
        }))
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/records?tableId=${tableId}&limit=${limit}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });

    return response.body.data.map(this.formatRecord);

  },
  formatRecord(record: PopulatedRecord | { record: PopulatedRecord }): FormattedRecord {
    const actualRecord = 'record' in record ? record.record : record;
    
    return {
      id: actualRecord.id,
      created: actualRecord.created,
      updated: actualRecord.updated,
      cells: actualRecord.cells ? Object.fromEntries(Object.entries(actualRecord.cells).map(([fieldId, cell]) => {
        return [fieldId, {
          fieldName: cell.fieldName,
          updated: cell.updated,
          created: cell.created,
          value: cell.value 
        }]
      })) : {},
    }
  },

  async convertTableExternalIdToId(tableId: string, context: TablesApiContext) {
    const externalId = typeof tableId === 'string' ? tableId.trim() : '';
    if (externalId.length === 0) {
      throw new Error('Select a table first.');
    }
    const list: ListTablesRequest = {
      externalIds: [externalId],
      projectId: context.project.id,
    }

    const res = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/tables?${qs.stringify(list)}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });
    const table = (res.body as SeekPage<Table>).data.find((candidate) => candidate.externalId === externalId);
    if (!table) {
      throw new Error(`Table with externalId ${externalId} not found`);
    }
    return table.id;
  }
}

const fetchAllTables = async ({ context, externalIds }: { context: TablesApiContext, externalIds?: string[] }): Promise<Table[]> => {
  const query = { limit: 100, projectId: context.project.id, externalIds };
  const res = await httpClient.sendRequest({
    method: HttpMethod.GET,
    url: `${context.server.apiUrl}v1/tables?${qs.stringify(query)}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: context.server.token,
    },
  });
  const resultBody = res.body as SeekPage<Table>
  const tables = [...resultBody.data];
  if (!Array.isArray(tables) || tables.length === 0) {
    return [];
  }
  let next = resultBody.next;
  while (next) {
    const nextPage = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/tables?${qs.stringify({ ...query, cursor: next })}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });
    const nextPageBody = nextPage.body as SeekPage<Table>
    tables.push(...nextPageBody.data)
    next = nextPageBody.next
  }
  return tables;
}

function buildFieldProperties(tableFields: Field[]): DynamicPropsValue {
  const fields: DynamicPropsValue = {};
  for (const field of tableFields) {
    Object.defineProperty(fields, field.externalId, {
      value: fieldProperty(field),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return fields;
}

function fieldProperty(field: Field) {
  const description = `${field.name} (${getFieldTypeText(field.type)})`;
  switch (field.type) {
    case FieldType.NUMBER:
      return Property.Number({
        displayName: field.name,
        description,
        required: false,
      });
    case FieldType.DATE:
    case FieldType.DATETIME:
      return Property.DateTime({
        displayName: field.name,
        description,
        required: false,
      });
    case FieldType.STATIC_DROPDOWN:
      return Property.StaticDropdown({
        displayName: field.name,
        description,
        defaultValue: '',
        required: false,
        options: {
          options: [StaticDropdownEmptyOption, ...field.data.options.map(option => ({ label: option.value, value: option.value }))],
        },
      });
    default:
      return Property.ShortText({
        displayName: field.name,
        description,
        required: false,
        defaultValue: '',
      });
  }
}

function normaliseNumber({ value, fieldName }: { value: unknown, fieldName: string }): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid number ${String(value)} for field "${fieldName}"`);
    }
    return numberToText(value);
  }
  const text = typeof value === 'string' ? value.trim() : '';
  const plainDecimal = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (plainDecimal && (plainDecimal[2].length > 0 || (plainDecimal[3] ?? '').length > 0)) {
    const integerPart = plainDecimal[2].replace(/^0+(?=\d)/, '') || '0';
    const fractionPart = (plainDecimal[3] ?? '').replace(/0+$/, '');
    const digits = fractionPart.length > 0 ? `${integerPart}.${fractionPart}` : integerPart;
    const isZero = /^0(\.0*)?$/.test(digits);
    return plainDecimal[1] === '-' && !isZero ? `-${digits}` : digits;
  }
  const parsed = /^[+-]?(\d+\.?\d*|\.\d+)e[+-]?\d+$/i.test(text) ? Number(text) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid number ${JSON.stringify(value)} for field "${fieldName}". Use decimal digits, for example 12.5 or 1e3.`);
  }
  return numberToText(parsed);
}

function numberToText(value: number): string {
  if (Math.abs(value) >= 1e21) {
    return BigInt(value).toString();
  }
  return String(value);
}

function normaliseDate({ value, fieldName }: { value: unknown, fieldName: string }): string {
  if (value instanceof Date) {
    if (isNaN(value.getTime())) {
      throw new Error(`Invalid date for field "${fieldName}"`);
    }
    return value.toISOString();
  }
  const text = (typeof value === 'string' ? value.trim() : '').replace(/([T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2})$/i, '$1:00');
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/i.exec(text);
  if (!match || !isRealDate({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }) || Number(match[4] ?? 0) > 23 || Number(match[5] ?? 0) > 59 || Number(match[6] ?? 0) > 59 || isNaN(new Date(text).getTime())) {
    throw new Error(`Invalid date ${JSON.stringify(value)} for field "${fieldName}". Use ISO 8601, for example 2024-12-31 or 2024-12-31T14:30:00Z.`);
  }
  return text;
}

function isRealDate({ year, month, day }: { year: number, month: number, day: number }): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

type TablesApiContext = { server: { apiUrl: string, token: string }, project: { id: string } };
