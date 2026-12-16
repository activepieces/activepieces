import { AuthenticationType, httpClient, HttpError, HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { isObject, TABLE_V2_RECORD_LIMITS, TableV2, TableV2Record, tryCatch } from '@activepieces/pieces-framework';
import { TablesV2FieldWithOptions, TablesV2ListRecordsRequest, TablesV2Page, TablesV2Retry, TablesV2Server } from './types';

async function send<T>(params: SendParams): Promise<T> {
  const { server, method, path, body, queryParams, retry, retriesDone = 0 } = params;
  const { data: response, error } = await tryCatch(() => httpClient.sendRequest<T>({
    method,
    url: `${server.apiUrl}v1/tables-v2${path}`,
    body,
    queryParams,
    authentication: { type: AuthenticationType.BEARER_TOKEN, token: server.token },
  }));
  if (error === null) {
    return response.body;
  }
  if (retriesDone >= RETRY_DELAYS_MS.length || !shouldRetry({ error, retry })) {
    throw convertToStepError(error);
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[retriesDone]));
  return send<T>({ ...params, retriesDone: retriesDone + 1 });
}

async function listTables({ server }: { server: TablesV2Server }): Promise<TableV2[]> {
  const tables: TableV2[] = [];
  let cursor: string | null = null;
  do {
    const queryParams: QueryParams = cursor === null ? { limit: '100' } : { limit: '100', cursor };
    const page: TablesV2Page<TableV2> = await send({ server, method: HttpMethod.GET, path: '', queryParams, retry: TablesV2Retry.READ });
    tables.push(...page.data);
    cursor = page.next;
  } while (cursor !== null);
  return tables;
}

function getTable({ server, tableExternalId }: TableParams): Promise<TableV2> {
  return send({ server, method: HttpMethod.GET, path: `/${encodeURIComponent(tableExternalId)}`, retry: TablesV2Retry.READ });
}

function listFields({ server, tableExternalId }: TableParams): Promise<TablesV2FieldWithOptions[]> {
  return send({ server, method: HttpMethod.GET, path: `/${encodeURIComponent(tableExternalId)}/fields`, retry: TablesV2Retry.READ });
}

function listRecordsPage({ server, tableExternalId, request, limit, cursor }: ListRecordsPageParams): Promise<TablesV2Page<TableV2Record>> {
  return send({
    server,
    method: HttpMethod.POST,
    path: `/${encodeURIComponent(tableExternalId)}/records/list`,
    body: { ...request, limit, ...(cursor === null ? {} : { cursor }) },
    retry: TablesV2Retry.READ,
  });
}

async function listRecords({ server, tableExternalId, request, limit }: ListRecordsParams): Promise<TableV2Record[]> {
  const records: TableV2Record[] = [];
  let cursor: string | null = null;
  do {
    const remaining = limit === null ? TABLE_V2_RECORD_LIMITS.maxPerRequest : limit - records.length;
    const page = await listRecordsPage({ server, tableExternalId, request, limit: Math.min(TABLE_V2_RECORD_LIMITS.maxPerRequest, remaining), cursor });
    records.push(...page.data);
    cursor = page.next;
  } while (cursor !== null && (limit === null || records.length < limit));
  return records;
}

function shouldRetry({ error, retry }: { error: unknown; retry: TablesV2Retry }): boolean {
  if (!(error instanceof HttpError)) {
    return retry === TablesV2Retry.READ;
  }
  if (error.response.status === 409) {
    return readErrorCode(error.response.body) === BUSY_CODE;
  }
  return retry === TablesV2Retry.READ && error.response.status >= 500;
}

function convertToStepError(error: unknown): Error {
  if (!(error instanceof HttpError)) {
    return error instanceof Error ? error : new Error(String(error));
  }
  const body = error.response.body;
  const message = isObject(body) && isObject(body['params']) && typeof body['params']['message'] === 'string' ? body['params']['message'] : `The Tables API answered with status ${error.response.status}.`;
  return new Error(`${message}\n${JSON.stringify(body)}`);
}

function readErrorCode(body: unknown): unknown {
  return isObject(body) ? body['code'] : undefined;
}

const BUSY_CODE = 'TABLES_BUSY';
const RETRY_DELAYS_MS = [1000, 2000, 4000];

export const tablesV2Client = {
  send,
  listTables,
  getTable,
  listFields,
  listRecords,
};

type SendParams = {
  server: TablesV2Server;
  method: HttpMethod;
  path: string;
  body?: unknown;
  queryParams?: QueryParams;
  retry: TablesV2Retry;
  retriesDone?: number;
};

type TableParams = {
  server: TablesV2Server;
  tableExternalId: string;
};

type ListRecordsParams = TableParams & {
  request: TablesV2ListRecordsRequest;
  limit: number | null;
};

type ListRecordsPageParams = TableParams & {
  request: TablesV2ListRecordsRequest;
  limit: number;
  cursor: string | null;
};
