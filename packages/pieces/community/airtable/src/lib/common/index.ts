import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  HttpError,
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
import { chunk, isNil } from '@activepieces/pieces-framework';
import { airtableAuth } from '../auth';

const MAX_FIND_RECORDS = 1000;
const RATE_LIMIT_STATUS = 429;
const RATE_LIMIT_PAUSE_MS = 30000;
const RATE_LIMIT_RETRIES = 2;
const DROPDOWN_RATE_LIMIT_RETRIES = 0;
const TRIGGER_RATE_LIMIT_RETRIES = 0;
const VENDOR_REASON_MAX_LENGTH = 300;
const FIELD_ID_PATTERN = /^fld[A-Za-z0-9]{14}$/;
const TRIGGER_REQUEST_TIMEOUT_MS = 30000;
const WORKSPACE_LOOKUP_BATCH_SIZE = 10;
const WORKSPACE_LOOKUP_BATCH_INTERVAL_MS = 200;
const ATTACHMENT_HINT = 'A file URL, a list of URLs, or attachments mapped from another record.';
const COLLABORATOR_HINT = 'A user ID (starts with usr) or the email of a collaborator on the base.';
const DROPDOWN_PLACEHOLDERS: Record<TableLookupFailure, string> = {
  not_found:
    'Table not found in this base. It may have been deleted: pick the table again.',
  unauthorized:
    'Airtable rejected the token. It may have expired or been revoked: reconnect the Airtable connection.',
  access_denied:
    "Access denied. Check the token's scopes and that it can access this base.",
  base_not_found:
    'Base not found. It may have been deleted: pick the base again.',
  failed: 'Could not load from Airtable. Try again later.',
};

class AirtableTableLookupError extends Error {
  readonly reason: TableLookupFailure;

  constructor({
    reason,
    message,
  }: {
    reason: TableLookupFailure;
    message: string;
  }) {
    super(message);
    this.name = 'AirtableTableLookupError';
    this.reason = reason;
  }
}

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

async function fetchWorkspaceIds({ token, bases }: { token: string; bases: AirtableBase[] }): Promise<string[]> {
  const results: PromiseSettledResult<AirtableBase>[] = [];
  const batches = chunk(bases, WORKSPACE_LOOKUP_BATCH_SIZE);
  for (const [index, batch] of batches.entries()) {
    const started = Date.now();
    results.push(...(await Promise.allSettled(batch.map((base) => fetchBase({ token, baseId: base.id })))));
    const wait = WORKSPACE_LOOKUP_BATCH_INTERVAL_MS - (Date.now() - started);
    if (wait > 0 && index < batches.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  const found = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const firstFailure = results.find((result) => result.status === 'rejected');
  if (found.length === 0 && firstFailure?.status === 'rejected') {
    throw firstFailure.reason;
  }
  return [...new Set(found.flatMap((base) => (base.workspaceId ? [base.workspaceId] : [])))];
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
      url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}`,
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
  rateLimitRetries = RATE_LIMIT_RETRIES,
}: {
  token: string;
  baseId: string;
  rateLimitRetries?: number;
}): Promise<AirtableTable[]> {
  const response = await sendPage<{ tables: AirtableTable[] }>(
    {
      method: HttpMethod.GET,
      url: `https://api.airtable.com/v0/meta/bases/${baseId}/tables`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      timeout: TRIGGER_REQUEST_TIMEOUT_MS,
    },
    rateLimitRetries
  );
  return response.body.tables;
}

async function fetchTable({
  token,
  baseId,
  tableId,
  matchName = false,
  rateLimitRetries = RATE_LIMIT_RETRIES,
}: {
  token: string;
  baseId: string;
  tableId: string;
  matchName?: boolean;
  rateLimitRetries?: number;
}): Promise<AirtableTable> {
  let tables: AirtableTable[];
  try {
    tables = await fetchTableList({ token, baseId, rateLimitRetries });
  } catch (error) {
    throw tableListError({ error, baseId });
  }
  const table =
    tables.find((t) => t.id === tableId) ??
    (matchName ? tables.find((t) => t.name === tableId) : undefined);
  if (isNil(table)) {
    throw new AirtableTableLookupError({
      reason: 'not_found',
      message: `Table ${tableId} not found in base ${baseId}. It may have been deleted. Open the step and pick the table again.`,
    });
  }
  return table;
}

async function explainTableFailure({
  error,
  token,
  baseId,
  tableId,
  action,
  rateLimitRetries = RATE_LIMIT_RETRIES,
}: {
  error: unknown;
  token: string;
  baseId: string;
  tableId: string;
  action: string;
  rateLimitRetries?: number;
}): Promise<never> {
  const status = httpStatus(error);
  if (status !== 401 && status !== 403 && status !== 404) {
    throw error;
  }
  try {
    await fetchTable({ token, baseId, tableId, matchName: true, rateLimitRetries });
  } catch (lookupError) {
    if (
      lookupError instanceof AirtableTableLookupError &&
      (lookupError.reason === 'not_found' ||
        lookupError.reason === 'base_not_found')
    ) {
      throw lookupError;
    }
  }
  const reason = vendorReason(error);
  const detail = isNil(reason) ? `status ${status}` : `${status} ${reason}`;
  if (status === 401) {
    throw new Error(
      `Airtable rejected the token while trying to ${action} (${detail}). The token may have expired or been revoked: reconnect the Airtable connection.`
    );
  }
  throw new Error(
    status === 404
      ? `Airtable could not ${action} (${detail}). Check the base, table and record IDs.`
      : `Airtable refused to ${action} (${detail}). Check that the token has the needed scopes and access to base ${baseId}.`
  );
}

function vendorReason(error: unknown): string | undefined {
  const body = error instanceof HttpError ? parseBody(error.response.body) : error;
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return undefined;
  }
  const vendorError = body.error;
  const type =
    typeof vendorError === 'string'
      ? vendorError
      : typeof vendorError === 'object' &&
        vendorError !== null &&
        'type' in vendorError &&
        typeof vendorError.type === 'string'
      ? vendorError.type
      : undefined;
  const messageSource =
    typeof vendorError === 'object' && vendorError !== null ? vendorError : body;
  const message =
    'message' in messageSource && typeof messageSource.message === 'string'
      ? messageSource.message
      : undefined;
  const text = [type, message].filter((part) => !isNil(part) && part !== '').join(': ');
  return text === '' ? undefined : text.slice(0, VENDOR_REASON_MAX_LENGTH);
}

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') {
    return body;
  }
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function httpStatus(error: unknown): number | undefined {
  if (error instanceof HttpError) {
    return error.response.status;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'statusCode' in error &&
    typeof error.statusCode === 'number'
  ) {
    return error.statusCode;
  }
  return undefined;
}

function tableListError({
  error,
  baseId,
}: {
  error: unknown;
  baseId: string;
}): Error {
  const status = httpStatus(error);
  if (status === 401) {
    return new AirtableTableLookupError({
      reason: 'unauthorized',
      message: `Airtable rejected the token while loading the tables of base ${baseId} (status 401). The token may have expired or been revoked: reconnect the Airtable connection.`,
    });
  }
  if (status === 403) {
    return new AirtableTableLookupError({
      reason: 'access_denied',
      message: `Airtable denied access to the tables of base ${baseId}. Check that the token has the schema.bases:read scope and access to this base.`,
    });
  }
  if (status === 404) {
    return new AirtableTableLookupError({
      reason: 'base_not_found',
      message: `Base ${baseId} not found. It may have been deleted, or the token cannot access it. Open the step and pick the base again.`,
    });
  }
  if (status === RATE_LIMIT_STATUS) {
    return new AirtableTableLookupError({
      reason: 'failed',
      message: `Airtable rate limit reached while loading the tables of base ${baseId} (status 429). Try again in a minute.`,
    });
  }
  if (!isNil(status)) {
    return new AirtableTableLookupError({
      reason: 'failed',
      message: `Could not load the tables of base ${baseId} from Airtable (status ${status}). Try again later.`,
    });
  }
  return error instanceof Error ? error : new Error(String(error));
}

function dropdownErrorPlaceholder(error: unknown): string {
  console.debug(error);
  if (error instanceof AirtableTableLookupError) {
    return DROPDOWN_PLACEHOLDERS[error.reason];
  }
  const status = httpStatus(error);
  if (status === 401) {
    return DROPDOWN_PLACEHOLDERS.unauthorized;
  }
  if (status === 403) {
    return DROPDOWN_PLACEHOLDERS.access_denied;
  }
  if (status === 404) {
    return 'Not found in Airtable. It may have been deleted: pick it again.';
  }
  return DROPDOWN_PLACEHOLDERS.failed;
}

async function fetchViews({
  token,
  baseId,
  tableId,
  rateLimitRetries,
}: {
  token: string;
  baseId: string;
  tableId: string;
  rateLimitRetries?: number;
}): Promise<AirtableView[]> {
  const table = await fetchTable({ token, baseId, tableId, rateLimitRetries });
  return table.views;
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
  rateLimitRetries = RATE_LIMIT_RETRIES,
}: {
  token: string;
  baseId: string;
  tableId: string;
  idOrName: string;
  label: string;
  rememberedFieldId?: string;
  rateLimitRetries?: number;
}): Promise<ResolvedField> {
  let table: AirtableTable;
  try {
    table = await fetchTable({ token, baseId, tableId, rateLimitRetries });
  } catch (error) {
    if (
      error instanceof AirtableTableLookupError &&
      (error.reason === 'not_found' || error.reason === 'base_not_found')
    ) {
      throw error;
    }
    if (FIELD_ID_PATTERN.test(idOrName)) {
      throw new Error(
        error instanceof AirtableTableLookupError &&
        error.reason === 'unauthorized'
          ? `Could not read the table's fields to find ${label} "${idOrName}". Airtable rejected the token: reconnect the Airtable connection.`
          : error instanceof AirtableTableLookupError &&
            error.reason === 'access_denied'
          ? `Could not read the table's fields to find ${label} "${idOrName}". Check that the token has the schema.bases:read scope.`
          : `Could not read the table's fields to find ${label} "${idOrName}". Try again later.`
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
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}`,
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
      url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}`,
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
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId ?? '')}`,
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
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId ?? '')}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
  };

  let response: HttpResponse<AirtableRecord>;
  try {
    response = await httpClient.sendRequest<AirtableRecord>(request);
  } catch (error) {
    return explainTableFailure({
      error,
      token,
      baseId,
      tableId,
      action: 'delete the record',
    });
  }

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
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId ?? '')}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
  };

  let response: HttpResponse<AirtableRecord>;
  try {
    response = await httpClient.sendRequest<AirtableRecord>(request);
  } catch (error) {
    return explainTableFailure({
      error,
      token,
      baseId,
      tableId,
      action: 'get the record',
    });
  }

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
    url: `https://api.airtable.com/v0/${baseId}/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId ?? '')}/comments`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token,
    },
    body: body,
  };

  let response: HttpResponse<AirtableComment>;
  try {
    response = await httpClient.sendRequest<AirtableComment>(request);
  } catch (error) {
    return explainTableFailure({
      error,
      token,
      baseId,
      tableId,
      action: 'add the comment',
    });
  }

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

function recordFieldsProp({ forUpdate }: { forUpdate: boolean }) {
  return Property.DynamicProperties({
    auth: airtableAuth,
    displayName: 'Fields',
    required: true,
    refreshers: ['base', 'tableId'],

    props: async ({ auth, base, tableId }) => {
      if (!auth) return {};
      if (!base) return {};
      if (!tableId) return {};

      const airtable: AirtableTable = await fetchTable({
        rateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
        token: auth.secret_text,
        baseId: base as unknown as string,
        tableId: tableId as unknown as string,
      });
      return airtable.fields.reduce((acc, field) => {
        if (AirtableEnterpriseFields.includes(field.type)) {
          return acc;
        }
        const params = {
          displayName: field.name,
          description: field.description,
          required: false,
          ...(field.type === 'date' ? { placeholder: '2024-03-05' } : {}),
          ...(field.type === 'dateTime' ? { placeholder: '2024-03-05T10:30:00Z' } : {}),
        };

        if (forUpdate && field.type === 'checkbox') {
          acc[field.id] = Property.StaticDropdown({
            ...params,
            description: [field.description, 'Leave empty to keep the current value.'].filter(Boolean).join(' '),
            options: {
              options: [
                { label: 'Yes', value: true },
                { label: 'No', value: false },
              ],
            },
          });
        } else if (field.type === 'singleCollaborator') {
          acc[field.id] = Property.ShortText({ ...params, description: params.description ?? COLLABORATOR_HINT, placeholder: 'usrXXXXXXXXXXXXXX or name@example.com' });
        } else if (field.type === 'multipleAttachments') {
          acc[field.id] = Property.ShortText({ ...params, description: params.description ?? ATTACHMENT_HINT });
        } else if (field.type === 'multipleCollaborators') {
          acc[field.id] = Property.Array({ ...params, description: params.description ?? COLLABORATOR_HINT });
        } else if (isNil(AirtableFieldMapping[field.type])) {
          acc[field.id] = Property.ShortText({ ...params });
        } else if (field.type === 'singleSelect' || field.type === 'multipleSelects') {
          const options = field.options?.choices.map(
            (option: { id: string; name: string }) => ({
              value: option.id,
              label: option.name,
            })
          );
          acc[field.id] = AirtableFieldMapping[field.type]({
            ...params,
            options: {
              options: options ?? [],
            },
          });
        } else {
          acc[field.id] = AirtableFieldMapping[field.type](params);
        }
        return acc;
      }, {} as DynamicPropsValue);
    },
  });
}

function toList(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return [value];
    }
  }
  return isNil(value) || value === '' ? [] : [value];
}

function toAttachment(item: unknown): { url: string; filename?: string } | null {
  if (typeof item === 'string' && item.trim() !== '') {
    return { url: item.trim() };
  }
  if (typeof item === 'object' && item !== null && 'url' in item && typeof item.url === 'string') {
    const filename = 'filename' in item && typeof item.filename === 'string' && item.filename !== '' ? item.filename : undefined;
    return { url: item.url, ...(filename ? { filename } : {}) };
  }
  return null;
}

function toCollaborator(item: unknown): { id: string } | { email: string } | null {
  const value = typeof item === 'string' && item.trim().startsWith('{') ? parseBody(item) : item;
  if (typeof value === 'string' && value.trim() !== '') {
    const text = value.trim();
    return text.includes('@') ? { email: text } : { id: text };
  }
  if (typeof value === 'object' && value !== null) {
    if ('id' in value && typeof value.id === 'string') {
      return { id: value.id };
    }
    if ('email' in value && typeof value.email === 'string') {
      return { email: value.email };
    }
  }
  return null;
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
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorPlaceholder(e),
        };
      }
    },
  }),

  workspaceId: Property.Dropdown<string,true,typeof airtableAuth>({
    auth: airtableAuth,
    displayName: 'Workspace',
    description:
      "Listed by ID because Airtable has no workspace name API. A workspace with no bases isn't listed: use ƒ and paste its ID (starts with wsp).",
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

        const workspaceIds = await fetchWorkspaceIds({ token: auth.secret_text, bases });

        return {
          disabled: false,
          options: workspaceIds.map((id) => ({
            label: id,
            value: id,
          })),
        };
      } catch (e) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorPlaceholder(e),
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
          rateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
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
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorPlaceholder(e),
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
          rateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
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
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorPlaceholder(e),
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

  fields: recordFieldsProp({ forUpdate: false }),

  updateFields: recordFieldsProp({ forUpdate: true }),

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
            rateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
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
          return {
            disabled: true,
            options: [],
            placeholder: dropdownErrorPlaceholder(e),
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
          rateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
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
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorPlaceholder(e),
        };
      }
    },
  }),
  

  createNewFields: async (
    auth: string,
    base: string,
    tableId: string,
    fields: Record<string, unknown>,
    allowEmpty = false
  ) => {
    if (!auth) return fields;
    if (!base) return fields;
    if (!tableId) return fields;

    const newFields: Record<string, unknown> = {};

    const airtable: AirtableTable = await fetchTable({
      token: auth,
      baseId: base,
      tableId: tableId,
    });

    airtable.fields.forEach((field) => {
      if (!AirtableEnterpriseFields.includes(field.type)) {
        const key = field.id;

        if (!(key in fields)) {
          return;
        }
        if (field.type === 'multipleAttachments' || field.type === 'multipleCollaborators') {
          const list = toList(fields[key]);
          const items = field.type === 'multipleAttachments'
            ? list.map(toAttachment).filter((item) => item !== null)
            : list.map(toCollaborator).filter((item) => item !== null);
          if (allowEmpty || items.length > 0) {
            newFields[key] = items;
          }
        } else if (field.type === 'singleCollaborator') {
          const collaborator = toCollaborator(fields[key]);
          if (allowEmpty || collaborator !== null) {
            newFields[key] = collaborator;
          }
        } else if (
          ['multipleRecordLinks', 'multipleSelects'].includes(field.type)
        ) {
          if (allowEmpty) {
            newFields[key] = Array.isArray(fields[key]) ? fields[key] : [];
          } else if (Array.isArray(fields[key]) && (fields[key] as any[]).length > 0) {
            newFields[key] = fields[key];
          }
        } else {
          if (allowEmpty) {
            newFields[key] = (fields[key] === '' || fields[key] === undefined) ? null : fields[key];
          } else if (fields[key] !== undefined && fields[key] !== '' && fields[key] !== null) {
            newFields[key] = fields[key];
          }
        }
      }
    });
    return newFields;
  },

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
  dropdownErrorPlaceholder,
  explainTableFailure,
  dropdownRateLimitRetries: DROPDOWN_RATE_LIMIT_RETRIES,
  triggerRateLimitRetries: TRIGGER_RATE_LIMIT_RETRIES,
  addCommentToRecord,
  createBase,
  createTable,
  listRecords,
  fetchBase,
};

type TableLookupFailure =
  | 'not_found'
  | 'unauthorized'
  | 'access_denied'
  | 'base_not_found'
  | 'failed';

export { AirtableTableLookupError };
