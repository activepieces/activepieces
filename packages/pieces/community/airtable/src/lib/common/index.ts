import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  HttpResponse,
  httpClient,
} from '@activepieces/pieces-common';
import {
  DropdownState,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import Airtable, { FieldSet, SelectOptions } from 'airtable';
import {
  AirtableBase,
  AirtableComment,
  AirtableCreateBaseResponse,
  AirtableTableConfig,
  AirtableFieldConfig,
  AirtableEnterpriseFields,
  AirtableField,
  AirtableFieldMapping,
  AirtableRawRecord,
  AirtableRecord,
  AirtableTable,
  AirtableView,
  ResolvedField,
} from './models';
import { isNil } from '@activepieces/pieces-framework';
import { airtableAuth } from '../auth';

const MAX_FIND_RECORDS = 1000;
const RATE_LIMIT_STATUS = 429;
const RATE_LIMIT_PAUSE_MS = 30000;
const RATE_LIMIT_RETRIES = 2;
const DROPDOWN_RATE_LIMIT_RETRIES = 0;
const FIELD_ID_PATTERN = /^fld[A-Za-z0-9]{14}$/;
const TRIGGER_REQUEST_TIMEOUT_MS = 30000;

function isRateLimited(error: unknown): boolean {
  return (
    (error as { response?: { status?: number } })?.response?.status ===
    RATE_LIMIT_STATUS
  );
}

async function sendPage<T>(
  request: HttpRequest,
  rateLimitRetries: number
): Promise<HttpResponse<T>> {
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_PAUSE_MS));
    }
    try {
      return await httpClient.sendRequest<T>(request);
    } catch (error) {
      if (!isRateLimited(error) || attempt >= rateLimitRetries) {
        throw error;
      }
    }
  }
}


interface Params {
  personalToken: string;
  baseId: string;
  tableId: string;
  fields?: Record<string, unknown>;
  recordId?: string;
  searchValue?: string;
  searchField?: string;
  fieldNames?: string[];
  limitToView?: string;
  sortField?: string;
  text?: string; 
  parentCommentId?: string;
  workspaceId?: string; 
  name?: string; 
  tables?: AirtableTableConfig[];
  typecast?: boolean;
}

async function fetchAllBases({
  token,
}: {
  token: string;
}): Promise<AirtableBase[]> {
  const allBases: AirtableBase[] = [];
  let offset: string | undefined = undefined;

  do {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: 'https://api.airtable.com/v0/meta/bases',
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      queryParams: offset ? { offset } : {},
    };
    const response = await httpClient.sendRequest<{
      bases: AirtableBase[];
      offset?: string;
    }>(request);

    if (response.status === 200) {
      allBases.push(...response.body.bases);
      offset = response.body.offset;
    } else {
      offset = undefined;
    }
  } while (offset);

  return allBases;
}

async function fetchBase({
  token,
  baseId,
}: {
  token: string;
  baseId: string;
}): Promise<AirtableBase> {
  const request: HttpRequest = {
    method: HttpMethod.GET,
    url: `https://api.airtable.com/v0/meta/bases/${baseId}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
  };
  const response = await httpClient.sendRequest<AirtableBase>(request);
  return response.body;
}

async function listRecords({
  token,
  baseId,
  tableId,
  pageSize = 100,
  maxRecords = 500,
}: {
  token: string;
  baseId: string;
  tableId: string;
  pageSize?: number;
  maxRecords?: number;
}): Promise<AirtableRecord[]> {
  const allRecords: AirtableRecord[] = [];
  let offset: string | undefined = undefined;

  do {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `https://api.airtable.com/v0/${baseId}/${tableId}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      queryParams: {
        pageSize: pageSize.toString(),
        ...(offset ? { offset } : {}),
      },
      retries: 3,
    };
    const response = await sendPage<{
      records: AirtableRecord[];
      offset?: string;
    }>(request, DROPDOWN_RATE_LIMIT_RETRIES);

    allRecords.push(...response.body.records);
    offset = response.body.offset;
  } while (offset && allRecords.length < maxRecords);

  return allRecords.slice(0, maxRecords);
}

async function fetchTableList({
  token,
  baseId,
}: {
  token: string;
  baseId: string;
}): Promise<AirtableTable[]> {
  const response = await httpClient.sendRequest<{ tables: AirtableTable[] }>({
    method: HttpMethod.GET,
    url: `https://api.airtable.com/v0/meta/bases/${baseId}/tables`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    timeout: TRIGGER_REQUEST_TIMEOUT_MS,
  });

  if (response.status === 200) {
    return response.body.tables;
  }

  return [];
}

async function fetchTable({
  token,
  baseId,
  tableId,
}: {
  token: string;
  baseId: string;
  tableId: string;
}): Promise<AirtableTable> {
  const tables = await fetchTableList({ token, baseId });
  return tables.find((t) => t.id === tableId)!;
}

async function fetchViews({
  token,
  baseId,
  tableId,
}: {
  token: string;
  baseId: string;
  tableId: string;
}): Promise<AirtableView[]> {
  const table = await fetchTable({ token, baseId, tableId });
  if (table) {
    return table.views;
  }
  return [];
}


function pollStartCursor(): number {
  return Math.floor(Date.now() / 1000) * 1000 - 1;
}

async function selectRecords({
  token,
  baseId,
  tableId,
  params,
}: {
  token: string;
  baseId: string;
  tableId: string;
  params: SelectOptions<FieldSet>;
}): Promise<AirtableRawRecord[]> {
  const airtable = new Airtable({
    apiKey: token,
    requestTimeout: TRIGGER_REQUEST_TIMEOUT_MS,
  });
  const records = await airtable.base(baseId).table(tableId).select(params).all();
  return records.map((record) => ({
    id: record.id,
    createdTime: record._rawJson.createdTime,
    fields: record.fields,
  }));
}

async function resolveField({
  token,
  baseId,
  tableId,
  idOrName,
  label,
  rememberedFieldId,
}: {
  token: string;
  baseId: string;
  tableId: string;
  idOrName: string;
  label: string;
  rememberedFieldId?: string;
}): Promise<ResolvedField> {
  let table: AirtableTable | undefined;
  try {
    table = await fetchTable({ token, baseId, tableId });
  } catch (error) {
    if (FIELD_ID_PATTERN.test(idOrName)) {
      throw new Error(
        `Could not read the table's fields to find ${label} "${idOrName}". Check that the token has the schema.bases:read scope.`
      );
    }
    return { name: idOrName };
  }
  if (isNil(table)) {
    if (FIELD_ID_PATTERN.test(idOrName)) {
      throw new Error(
        `Could not find the selected table to look up ${label} "${idOrName}". Open the step and pick the table again.`
      );
    }
    return { name: idOrName };
  }
  const field = isNil(rememberedFieldId)
    ? table.fields.find((candidate) => candidate.id === idOrName) ??
      table.fields.find((candidate) => candidate.name === idOrName)
    : table.fields.find((candidate) => candidate.id === rememberedFieldId);
  if (isNil(field)) {
    throw new Error(
      `${label} "${idOrName}" no longer exists in table "${table.name}". It was deleted or renamed: open the step and pick ${label} again.`
    );
  }
  return { id: field.id, name: field.name };
}

async function createRecord({
  personalToken: token,
  fields,
  tableId,
  baseId,
}: Params) {
  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `https://api.airtable.com/v0/${baseId}/${tableId}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: {
      fields,
      typecast: true,
    },
  };

  const response = await httpClient.sendRequest<AirtableRecord>(request);

  if (response.status === 200) {
    return response.body;
  }

  return response;
}

async function findRecord({
  personalToken: token,
  searchField,
  searchValue,
  tableId,
  baseId,
  limitToView,
}: Params) {
  const escapedSearchValue = (searchValue ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
  const savedSearchField = searchField ?? '';
  const searchFieldName = FIELD_ID_PATTERN.test(savedSearchField)
    ? (
        await resolveField({
          token,
          baseId,
          tableId,
          idOrName: savedSearchField,
          label: 'Search Field',
        })
      ).name
    : savedSearchField;
  if (/[{}]/.test(searchFieldName)) {
    throw new Error(
      'Search Field must not contain "{" or "}" because Airtable cannot escape braces inside a field reference.'
    );
  }
  const allRecords: AirtableRecord[] = [];
  let offset: string | undefined = undefined;

  do {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `https://api.airtable.com/v0/${baseId}/${tableId}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      queryParams: {
        filterByFormula: `FIND("${escapedSearchValue}",{${searchFieldName}})`,
        pageSize: '100',
        ...(limitToView ? { view: limitToView } : {}),
        ...(offset ? { offset } : {}),
      },
      retries: 3,
    };

    const response = await sendPage<{
      records: AirtableRecord[];
      offset?: string;
    }>(request, RATE_LIMIT_RETRIES);

    allRecords.push(...response.body.records);
    offset = response.body.offset;
  } while (offset && allRecords.length < MAX_FIND_RECORDS);

  return allRecords.slice(0, MAX_FIND_RECORDS);
}
async function updateRecord({
  personalToken: token,
  fields,
  recordId,
  tableId,
  baseId,
  typecast,
}: Params) {
  const request: HttpRequest = {
    method: HttpMethod.PATCH,
    url: `https://api.airtable.com/v0/${baseId}/${tableId}/${recordId}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: {
      fields,
      ...(typecast ? { typecast: true } : {}),
    },
  };

  const response = await httpClient.sendRequest<AirtableRecord>(request);

  if (response.status === 200) {
    return response.body;
  }

  return response;
}

async function deleteRecord({
  personalToken: token,
  recordId,
  tableId,
  baseId,
}: Params) {
  const request: HttpRequest = {
    method: HttpMethod.DELETE,
    url: `https://api.airtable.com/v0/${baseId}/${tableId}/${recordId}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
  };

  const response = await httpClient.sendRequest<AirtableRecord>(request);

  if (response.status === 200) {
    return response.body;
  }

  return response;
}

async function getRecordById({
  personalToken: token,
  baseId,
  tableId,
  recordId,
}: Params) {
  const request: HttpRequest = {
    method: HttpMethod.GET,
    url: `https://api.airtable.com/v0/${baseId}/${tableId}/${recordId}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
  };

  const response = await httpClient.sendRequest<AirtableRecord>(request);

  if (response.status === 200) {
    return response.body;
  }

  return response;
}

async function addCommentToRecord({
  personalToken: token,
  baseId,
  tableId,
  recordId,
  text,
  parentCommentId,
}: Params) {
  const body: { text: string; parentCommentId?: string } = {
    text: text as string,
  };
  if (parentCommentId) {
    body.parentCommentId = parentCommentId;
  }

  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `https://api.airtable.com/v0/${baseId}/${tableId}/${recordId}/comments`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: body,
  };

  const response = await httpClient.sendRequest<AirtableComment>(request);

  if (response.status === 200 || response.status === 201) {
    return response.body;
  }
  return response;
}

async function createBase({
  personalToken: token,
  workspaceId,
  name,
  tables,
}: {
  personalToken: string;
  workspaceId: string;
  name: string;
  tables: AirtableTableConfig[];
}) {
  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `https://api.airtable.com/v0/meta/bases`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: {
      name,
      workspaceId,
      tables,
    },
  };

  const response =
    await httpClient.sendRequest<AirtableCreateBaseResponse>(request);

  if (response.status === 200 || response.status === 201) {
    return response.body;
  }
  return response;
}

async function createTable({
  personalToken: token,
  baseId,
  name,
  description,
  fields,
}: {
  personalToken: string;
  baseId: string;
  name: string;
  description?: string;
  fields: AirtableFieldConfig[];
}) {
  const body: {
    name: string;
    description?: string;
    fields: AirtableFieldConfig[];
  } = { name, fields };

  if (description) {
    body.description = description;
  }

  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `https://api.airtable.com/v0/meta/bases/${baseId}/tables`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: body,
  };

  const response = await httpClient.sendRequest<AirtableTable>(request);

  if (response.status === 200 || response.status === 201) {
    return response.body;
  }
  return response;
}

function buildFieldValueProperty({
  field,
  displayName,
}: {
  field: AirtableField;
  displayName: string;
}) {
  const params = {
    displayName,
    description: field.description,
    required: false,
    ...(field.type === 'date' ? { placeholder: '2024-03-05' } : {}),
    ...(field.type === 'dateTime'
      ? { placeholder: '2024-03-05T10:30:00Z' }
      : {}),
  };

  if (!hasMappedProperty(field)) {
    return Property.ShortText({ ...params });
  }

  if (field.type === 'singleSelect' || field.type === 'multipleSelects') {
    const options = field.options?.choices.map(
      (option: { id: string; name: string }) => ({
        value: option.id,
        label: option.name,
      })
    );

    return AirtableFieldMapping[field.type]({
      ...params,
      options: {
        options: options ?? [],
      },
    });
  }

  return AirtableFieldMapping[field.type](params);
}

function hasMappedProperty(
  field: AirtableField
): field is AirtableField & { type: keyof typeof AirtableFieldMapping } {
  return Object.keys(AirtableFieldMapping).includes(field.type);
}

function updateToggleKey(fieldId: string) {
  return `${fieldId}${UPDATE_TOGGLE_SUFFIX}`;
}

function isEmptyFieldValue(value: unknown) {
  return (
    isNil(value) ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

function clearedValueFor(field: AirtableField) {
  if (field.type === 'checkbox') {
    return false;
  }
  if (
    field.type === 'multipleAttachments' ||
    ARRAY_VALUE_FIELD_TYPES.includes(field.type)
  ) {
    return [];
  }
  return null;
}

function valueToWrite({
  field,
  value,
}: {
  field: AirtableField;
  value: unknown;
}) {
  if (isEmptyFieldValue(value)) {
    return clearedValueFor(field);
  }
  if (field.type === 'multipleAttachments') {
    return [{ url: value }];
  }
  return value;
}

function writableFieldsOf(tableFields: AirtableField[]) {
  return tableFields.filter(
    (field) => !AirtableEnterpriseFields.includes(field.type)
  );
}

function buildSuppliedFields({
  tableFields,
  fields,
}: {
  tableFields: AirtableField[];
  fields: Record<string, unknown>;
}): Record<string, unknown> {
  return Object.fromEntries(
    writableFieldsOf(tableFields).flatMap((field) => {
      if (!(field.id in fields)) {
        return [];
      }
      const value = fields[field.id];
      if (ARRAY_VALUE_FIELD_TYPES.includes(field.type)) {
        return Array.isArray(value) && value.length > 0
          ? [[field.id, value]]
          : [];
      }
      return isEmptyFieldValue(value)
        ? []
        : [[field.id, valueToWrite({ field, value })]];
    })
  );
}

function buildUpdateFields({
  tableFields,
  fields,
}: {
  tableFields: AirtableField[];
  fields: Record<string, unknown>;
}): Record<string, unknown> {
  const updatedFields = Object.fromEntries(
    writableFieldsOf(tableFields).flatMap((field) =>
      fields[updateToggleKey(field.id)] === true
        ? [[field.id, valueToWrite({ field, value: fields[field.id] })]]
        : []
    )
  );
  if (Object.keys(updatedFields).length === 0) {
    throw new Error(
      'No field is turned on. Turn on the fields this step should write.'
    );
  }
  return updatedFields;
}

export const airtableCommon = {
  base: Property.Dropdown<string,true,typeof airtableAuth>({
    auth: airtableAuth,
    displayName: 'Base',
    required: true,
    refreshers: [],
    options: async ({ auth }): Promise<DropdownState<string>> => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Airtable account first',
        };
      }

      try {
        const bases: AirtableBase[] = await fetchAllBases({
          token: auth.secret_text,
        });
        return {
          disabled: false,
          options: bases.map((base: AirtableBase) => {
            return { value: base.id, label: base.name };
          }),
        };
      } catch (e) {
        console.debug(e);
        return {
          disabled: true,
          options: [],
          placeholder: "Could not load. Check the token's scopes.",
        };
      }
    },
  }),

  workspaceId: Property.Dropdown<string,true,typeof airtableAuth>({
    auth: airtableAuth,
    displayName: 'Workspace',
    description:
      'Listed by ID because Airtable has no workspace name API.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Airtable account first',
        };
      }

      try {
        const bases = await fetchAllBases({
          token: auth.secret_text,
        });

        const workspacePromises = bases.map((base) =>
          fetchBase({ token: auth.secret_text, baseId: base.id })
        );
        const basesWithWorkspaces = await Promise.all(workspacePromises);

        const workspaces = basesWithWorkspaces.reduce((acc, base) => {
          if (base.workspaceId) {
            acc[base.workspaceId] = base.workspaceId;
          }
          return acc;
        }, {} as Record<string, string>);

        return {
          disabled: false,
          options: Object.entries(workspaces).map(([id, name]) => ({
            label: name,
            value: id,
          })),
        };
      } catch (e) {
        console.debug(e);
        return {
          disabled: true,
          options: [],
          placeholder: "Could not load. Check the token's scopes.",
        };
      }
    },
  }),

  tableId: Property.Dropdown<string,true,typeof airtableAuth>({
    auth: airtableAuth,
    displayName: 'Table',
    required: true,
    refreshers: ['base'],
    options: async ({ auth, base }): Promise<DropdownState<string>> => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Airtable account first',
        };
      }
      if (!base) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Select a base first',
        };
      }

      try {
        const tables: AirtableTable[] = await fetchTableList({
          token: auth.secret_text,
          baseId: base as string,
        });

        return {
          disabled: false,
          options: tables.map((table) => ({
            value: table.id,
            label: table.name,
          })),
        };
      } catch (e) {
        console.debug(e);
        return {
          disabled: true,
          options: [],
          placeholder: "Could not load. Check the token's scopes.",
        };
      }
    },
  }),

  views: Property.Dropdown<string,false,typeof airtableAuth>({
    auth: airtableAuth,
    displayName: 'View',
    description: 'Only records in this view are used. Empty: the whole table.',
    required: false,
    refreshers: ['base', 'tableId'],
    options: async ({ auth, base, tableId }): Promise<DropdownState<string>> => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Airtable account first',
        };
      }
      if (!base) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Select a base first',
        };
      }
      if (!tableId) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Select a table first',
        };
      }

      try {
        const views: AirtableView[] = await fetchViews({
          token: auth.secret_text,
          baseId: base as string,
          tableId: tableId as string,
        });

        return {
          disabled: false,
          options: views.map((view) => ({
            value: view.id,
            label: view.name,
          })),
        };
      } catch (e) {
        console.debug(e);
        return {
          disabled: true,
          options: [],
          placeholder: "Could not load. Check the token's scopes.",
        };
      }
    },
  }),

  recordId: Property.ShortText({
    displayName: 'Record ID',
    required: true,
    description:
      'Starts with rec. Copy it from the record URL or an earlier step.',
    placeholder: 'recXXXXXXXXXXXXXX',
  }),

  fields: Property.DynamicProperties({
    auth: airtableAuth,
    displayName: 'Fields',
    required: true,
    refreshers: ['base', 'tableId'],

    props: async ({ auth, base, tableId }) => {
      if (!auth) return {};
      if (!base) return {};
      if (!tableId) return {};

      const airtable: AirtableTable = await fetchTable({
        token: auth.secret_text,
        baseId: base as unknown as string,
        tableId: tableId as unknown as string,
      });
      const fields = airtable.fields.reduce((acc, field) => {
        if (!AirtableEnterpriseFields.includes(field.type)) {
          acc[field.id] = buildFieldValueProperty({
            field,
            displayName: field.name,
          });
        }

        return acc;
      }, {} as DynamicPropsValue);

      return fields;
    },
  }),

  updateFields: Property.DynamicProperties({
    auth: airtableAuth,
    displayName: 'Fields',
    required: true,
    refreshers: ['base', 'tableId'],

    props: async ({ auth, base, tableId }) => {
      if (!auth) return {};
      if (typeof base !== 'string' || !base) return {};
      if (typeof tableId !== 'string' || !tableId) return {};

      const airtable: AirtableTable = await fetchTable({
        token: auth.secret_text,
        baseId: base,
        tableId,
      });

      return Object.fromEntries(
        airtable.fields
          .filter((field) => !AirtableEnterpriseFields.includes(field.type))
          .flatMap((field) => [
            [
              updateToggleKey(field.id),
              Property.Checkbox({
                displayName: field.name,
                required: false,
                reveals: [field.id],
              }),
            ],
            [
              field.id,
              buildFieldValueProperty({
                field,
                displayName: `${field.name} — New Value`,
              }),
            ],
          ])
      );
    },
  }),

  recordIdDropdown: Property.Dropdown<string,true,typeof airtableAuth>({
      auth: airtableAuth,
      displayName: 'Record',
      description:
        'Lists the first 500 records by their primary field.',
      required: true,
      refreshers: ['base', 'tableId'],
      options: async ({ auth, base, tableId }) => {
        if (!auth) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Airtable account first',
          };
        }
        if (!base) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Select a base first',
          };
        }
        if (!tableId) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Select a table first',
          };
        }

        try {
          const table = await fetchTable({
            token: auth.secret_text,
            baseId: base as string,
            tableId: tableId as string,
          });
          const primaryField = table.fields.find(
            (f) => f.id === table.primaryFieldId
          );
          const primaryFieldName = primaryField?.name;

          const records = await listRecords({
            token: auth.secret_text,
            baseId: base as string,
            tableId: tableId as string,
          });

          const options = records.map((record) => {
            let label = record.id;
            if (primaryFieldName && record.fields[primaryFieldName]) {
              label = record.fields[primaryFieldName] as string;
            }
            return {
              label: label,
              value: record.id,
            };
          });

          return {
            disabled: false,
            options: options,
          };
        } catch (e) {
          console.debug(e);
          return {
            disabled: true,
            options: [],
            placeholder: "Could not load. Check the token's scopes.",
          };
        }
      },
  }),

  fieldNames: Property.Dropdown({
    auth: airtableAuth,
    displayName: 'Search Field',
    required: true,
    refreshers: ['base', 'tableId'],
    options: async ({ auth, base, tableId }): Promise<DropdownState<string>> => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Airtable account first',
        };
      }
      if (!base) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Select a base first',
        };
      }
      if (!tableId) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Select a table first',
        };
      }

      try {
        const airtable: AirtableTable = await fetchTable({
          token: auth.secret_text,
          baseId: base as string,
          tableId: tableId as string,
        });
        return {
          disabled: false,
          options: airtable.fields.map((field: AirtableField) => ({
            label: field.name,
            value: field.id,
          })),
        };
      } catch (e) {
        console.debug(e);
        return {
          disabled: true,
          options: [],
          placeholder: "Could not load. Check the token's scopes.",
        };
      }
    },
  }),
  

  createNewFields: async (
    auth: string,
    base: string,
    tableId: string,
    fields: Record<string, unknown>
  ) => {
    if (!auth) return fields;
    if (!base) return fields;
    if (!tableId) return fields;

    const airtable: AirtableTable = await fetchTable({
      token: auth,
      baseId: base,
      tableId: tableId,
    });

    return buildSuppliedFields({ tableFields: airtable.fields, fields });
  },

  buildUpdateFields,
  updateToggleKey,
  selectRecords,
  resolveField,
  pollStartCursor,
  createRecord,
  findRecord,
  updateRecord,
  deleteRecord,
  getRecordById,
  fetchAllBases,
  fetchTableList,
  fetchTable,
  fetchViews,
  addCommentToRecord,
  createBase,
  createTable,
  listRecords,
  fetchBase,
};

const UPDATE_TOGGLE_SUFFIX = '_update';

const ARRAY_VALUE_FIELD_TYPES: string[] = [
  'multipleRecordLinks',
  'multipleSelects',
];