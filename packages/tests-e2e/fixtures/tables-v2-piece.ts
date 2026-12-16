import { mergeTests } from '@playwright/test';
import { e2eApi, FlowTemplate } from './api';
import { test as coreStepsTest } from './core-steps';
import { test as tablesV2Test } from './tables-v2';

const merged = mergeTests(coreStepsTest, tablesV2Test);

export const test = merged.extend<{ tablesV2Piece: TablesV2Piece }>({
  tablesV2Piece: async ({ request, session }, use) => {
    await use({
      insertRecord: async ({ tableExternalId, fields }) => {
        const inserted = await e2eApi.callApi<{ records: { id: string }[] }>({
          request,
          session,
          method: 'POST',
          path: `/api/v1/tables-v2/${tableExternalId}/records`,
          params: { projectId: session.projectId },
          data: { records: [{ fields }] },
        });
        return inserted.records[0].id;
      },
      addDateField: async ({ tableExternalId, name, externalId }) => {
        await e2eApi.callApi({
          request,
          session,
          method: 'POST',
          path: `/api/v1/tables-v2/${tableExternalId}/fields`,
          params: { projectId: session.projectId },
          data: { name, externalId, type: 'DATE', description: null },
        });
      },
    });
  },
});

function withTable({ template, tableExternalId }: { template: FlowTemplate; tableExternalId: string }): FlowTemplate {
  return JSON.parse(JSON.stringify(template).replaceAll(TABLE_PLACEHOLDER, tableExternalId));
}

export { expect } from '@playwright/test';
export const tablesV2PieceTemplates = { withTable };

const TABLE_PLACEHOLDER = 'TABLE_EXTERNAL_ID';

type TablesV2Piece = {
  insertRecord: (params: { tableExternalId: string; fields: Record<string, string | number> }) => Promise<string>;
  addDateField: (params: { tableExternalId: string; name: string; externalId: string }) => Promise<void>;
};
