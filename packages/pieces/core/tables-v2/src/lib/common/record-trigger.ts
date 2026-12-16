import { HttpMethod } from '@activepieces/pieces-common';
import {
  createTrigger,
  PieceAuth,
  Property,
  TableV2RecordEvent,
  TableV2RecordEventSourceType,
  TableV2Webhook,
  TableWebhookEventType,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { tablesV2Client } from './client';
import { tablesV2Props } from './props';
import { tablesV2Records } from './records';
import { TablesV2Retry } from './types';

function createRecordTrigger({ name, displayName, description, aiDescription, event, ignoreOwnChangesByDefault }: CreateRecordTriggerParams) {
  return createTrigger({
    name,
    classification: 'READ',
    displayName,
    description,
    aiMetadata: { description: aiDescription },
    auth: PieceAuth.None(),
    props: {
      tableExternalId: tablesV2Props.tableExternalId,
      ignoreOwnChanges: Property.Checkbox({
        displayName: 'Ignore Changes Made by This Flow',
        description: 'Skips changes that this flow made itself, so the flow does not start itself again in a loop.',
        required: false,
        defaultValue: ignoreOwnChangesByDefault,
      }),
    },
    sampleData: SAMPLE_EVENT,
    type: TriggerStrategy.WEBHOOK,
    async onEnable(context) {
      const webhook = await tablesV2Client.send<TableV2Webhook>({
        server: context.server,
        method: HttpMethod.POST,
        path: `/${encodeURIComponent(context.propsValue.tableExternalId)}/webhooks`,
        body: { events: [event], flowId: context.flows.current.id },
        retry: TablesV2Retry.BUSY_ONLY,
      });
      await context.store.put(WEBHOOK_ID_KEY, webhook.id);
    },
    async onDisable(context) {
      const webhookId = await context.store.get<string>(WEBHOOK_ID_KEY);
      if (webhookId === null) {
        return;
      }
      await tablesV2Client.send({
        server: context.server,
        method: HttpMethod.DELETE,
        path: `/${encodeURIComponent(context.propsValue.tableExternalId)}/webhooks/${encodeURIComponent(webhookId)}`,
        retry: TablesV2Retry.BUSY_ONLY,
      });
      await context.store.delete(WEBHOOK_ID_KEY);
    },
    async run(context) {
      const event = parseEventToHandle({
        body: context.payload.body,
        currentFlowId: context.flows.current.id,
        ignoreOwnChanges: context.propsValue.ignoreOwnChanges ?? ignoreOwnChangesByDefault,
      });
      if (event === null) {
        return [];
      }
      const { record, metadata } = event;
      const fields = await tablesV2Client.listFields({ server: context.server, tableExternalId: context.propsValue.tableExternalId });
      return [{ record: tablesV2Records.formatRecord({ record, fields }), metadata }];
    },
    async test(context) {
      const tableExternalId = context.propsValue.tableExternalId;
      const [fields, records] = await Promise.all([
        tablesV2Client.listFields({ server: context.server, tableExternalId }),
        tablesV2Client.listRecords({ server: context.server, tableExternalId, request: {}, limit: TEST_RECORD_COUNT }),
      ]);
      return records.map((record) => ({ record: tablesV2Records.formatRecord({ record, fields }), metadata: { source: null } }));
    },
  });
}

function parseEventToHandle({ body, currentFlowId, ignoreOwnChanges }: EventToHandleParams): TableV2RecordEvent | null {
  const parsed = TableV2RecordEvent.safeParse(body);
  if (!parsed.success) {
    throw new Error('The table event has an unexpected shape.');
  }
  const { source } = parsed.data.metadata;
  const madeByThisFlow = source.type === TableV2RecordEventSourceType.FLOW && source.flowId === currentFlowId;
  return ignoreOwnChanges && madeByThisFlow ? null : parsed.data;
}

const WEBHOOK_ID_KEY = 'tablesV2WebhookId';
const TEST_RECORD_COUNT = 5;
const SAMPLE_EVENT = {
  record: {
    id: 'rec_sample',
    created: '2026-01-01T10:00:00.000Z',
    updated: '2026-01-01T10:00:00.000Z',
    fields: { name: { name: 'Name', value: 'Ada Lovelace' }, amount: { name: 'Amount', value: 12.5 } },
  },
  metadata: { source: { type: TableV2RecordEventSourceType.USER, userId: 'user_sample' } },
};

export const tablesV2RecordTrigger = {
  createRecordTrigger,
  parseEventToHandle,
};

type CreateRecordTriggerParams = {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  event: TableWebhookEventType;
  ignoreOwnChangesByDefault: boolean;
};

type EventToHandleParams = {
  body: unknown;
  currentFlowId: string;
  ignoreOwnChanges: boolean;
};
