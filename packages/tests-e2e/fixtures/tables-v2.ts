import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ tablesV2: TablesV2 }>({
  tablesV2: async ({ request, session }, use) => {
    const seededTableIds: string[] = [];
    await use({
      seedTable: async () => {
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
          data: { records: SEEDED_VALUES.map((fields) => ({ fields })) },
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

export type SeededTable = { externalId: string; recordIds: string[] };

export type TablesV2 = {
  seedTable: () => Promise<SeededTable>;
  readValues: (params: { tableExternalId: string }) => Promise<CellValues[]>;
  readRecordIds: (params: { tableExternalId: string }) => Promise<string[]>;
};

export const TABLES_V2_SEEDED_VALUES = SEEDED_VALUES;
