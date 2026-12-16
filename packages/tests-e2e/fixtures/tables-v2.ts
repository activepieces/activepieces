import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ tablesV2: TablesV2; tablesV1: TablesV1 }>({
  tablesV2: async ({ request, session }, use) => {
    const seededTableIds: string[] = [];
    await use({
      trackTable: ({ tableExternalId }) => {
        seededTableIds.push(tableExternalId);
      },
      seedTable: async ({ values = SEEDED_VALUES } = {}) => {
        const table = await callTableApi<{ externalId: string }>({
          request,
          session,
          method: 'POST',
          path: '',
          data: { name: e2eApi.uniqueName('table'), folderId: null },
        });
        seededTableIds.push(table.externalId);
        const tablePath = `/${table.externalId}`;
        for (const field of SEEDED_FIELDS) {
          await callTableApi({ request, session, method: 'POST', path: `${tablePath}/fields`, data: { ...field, description: null } });
        }
        const inserted = await callTableApi<{ records: SeededRecord[] }>({
          request,
          session,
          method: 'POST',
          path: `${tablePath}/records`,
          data: { records: values.map((fields) => ({ fields })) },
        });
        return { externalId: table.externalId, recordIds: inserted.records.map((record) => record.id) };
      },
      readRecordIds: async ({ tableExternalId }) => {
        const page = await callTableApi<{ data: SeededRecord[] }>({
          request,
          session,
          method: 'POST',
          path: `/${tableExternalId}/records/list`,
          data: { limit: 10 },
        });
        return page.data.map((record) => record.id);
      },
      readValues: async ({ tableExternalId }) => {
        const page = await callTableApi<{ data: SeededRecord[] }>({
          request,
          session,
          method: 'POST',
          path: `/${tableExternalId}/records/list`,
          data: { limit: 10 },
        });
        return page.data.map((record) => Object.fromEntries(FIELD_IDS.map((fieldId) => [fieldId, record.fields[fieldId] ?? null])));
      },
      readRecords: async ({ tableExternalId }) => {
        const page = await callTableApi<{ data: SeededRecord[] }>({
          request,
          session,
          method: 'POST',
          path: `/${tableExternalId}/records/list`,
          data: { limit: 10 },
        });
        return page.data;
      },
    });
    for (const tableExternalId of seededTableIds) {
      const status = await e2eApi.callApiStatus({
        request,
        session,
        method: 'DELETE',
        path: `/api/v1/tables-v2/${tableExternalId}?projectId=${session.projectId}`,
      });
      if (status !== 204 && status !== 404) {
        throw new Error(`Deleting table ${tableExternalId} failed with ${status}`);
      }
    }
  },
  tablesV1: async ({ request, session, cleanup }, use) => {
    await use({
      seedTable: async ({ value }) => {
        const table = await e2eApi.callApi<{ id: string }>({
          request,
          session,
          method: 'POST',
          path: '/api/v1/tables',
          data: { projectId: session.projectId, name: e2eApi.uniqueName('table') },
        });
        cleanup.track({ resource: 'tables', id: table.id });
        const field = await e2eApi.callApi<{ id: string }>({
          request,
          session,
          method: 'POST',
          path: '/api/v1/fields',
          data: { tableId: table.id, name: 'Name', type: 'TEXT' },
        });
        const [record] = await e2eApi.callApi<{ id: string }[]>({
          request,
          session,
          method: 'POST',
          path: '/api/v1/records',
          data: { tableId: table.id, records: [[{ fieldId: field.id, value }]] },
        });
        return { id: table.id, fieldId: field.id, recordId: record.id };
      },
      readValue: async ({ tableId, recordId, fieldId }) => {
        const page = await e2eApi.callApi<{ data: V1Record[] }>({
          request,
          session,
          method: 'GET',
          path: '/api/v1/records',
          params: { tableId },
        });
        return page.data.find((record) => record.id === recordId)?.cells[fieldId]?.value ?? null;
      },
    });
  },
});

export { expect } from '@playwright/test';

async function callTableApi<T>({ request, session, method, path, data }: { request: APIRequestContext; session: E2eSession; method: 'POST'; path: string; data: unknown }): Promise<T> {
  return e2eApi.callApi<T>({ request, session, method, path: `/api/v1/tables-v2${path}`, data, params: { projectId: session.projectId } });
}

const SEEDED_FIELDS = [
  { name: 'Name', externalId: 'name', type: 'TEXT' },
  { name: 'Score', externalId: 'score', type: 'NUMBER' },
  { name: 'Status', externalId: 'status', type: 'STATIC_DROPDOWN', settings: { options: ['Todo', 'Done'] } },
];

const FIELD_IDS = SEEDED_FIELDS.map((field) => field.externalId);

const SEEDED_VALUES: CellValues[] = [
  { name: 'Alpha', score: 1, status: 'Todo' },
  { name: 'Beta', score: 2, status: 'Done' },
];

type CellValues = Record<string, string | number | null>;
type SeededRecord = { id: string; fields: Record<string, string | number | null> };
type V1Record = { id: string; cells: Record<string, { value: string | null }> };

export type SeededTable = { externalId: string; recordIds: string[] };
export type SeededV1Table = { id: string; fieldId: string; recordId: string };

export type TablesV2 = {
  trackTable: (params: { tableExternalId: string }) => void;
  seedTable: (params?: { values?: CellValues[] }) => Promise<SeededTable>;
  readValues: (params: { tableExternalId: string }) => Promise<CellValues[]>;
  readRecordIds: (params: { tableExternalId: string }) => Promise<string[]>;
  readRecords: (params: { tableExternalId: string }) => Promise<SeededRecord[]>;
};

export type TablesV1 = {
  seedTable: (params: { value: string }) => Promise<SeededV1Table>;
  readValue: (params: { tableId: string; recordId: string; fieldId: string }) => Promise<string | null>;
};

export const TABLES_V2_SEEDED_VALUES = SEEDED_VALUES;
