import { gristAuth } from '../..';
import {
  createTrigger,
  MarkdownVariant,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { GristAPIClient } from '../common/helpers';
import { GristWebhookPayload } from '../common/types';
import { gristNewRecordOutputSchema } from '../output-schemas';

export const gristUpdatedRecordTrigger = createTrigger({
  auth: gristAuth,
  name: 'grist-updated-record',
  outputSchema: gristNewRecordOutputSchema,
  classification: 'READ',
  displayName: 'Updated Record',
  description: 'Fires when a record in a table is changed.',
  aiMetadata: {
    description: 'Fires when an existing record is updated in the configured Grist document and table, via a Grist webhook on the update event. Each fired event represents a row whose values changed; an optional readiness column can gate when a row is considered ready.',
  },
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['workspace_id', 'document_id', 'table_id'],
    },
    {
      key: 'readiness',
      display: 'section',
      label: 'Readiness',
      icon: 'sliders',
      props: ['readiness_info', 'readiness_column'],
    },
  ],
  props: {
    workspace_id: commonProps.workspace_id,
    document_id: commonProps.document_id,
    table_id: commonProps.table_id,
    readiness_info: Property.MarkDown({
      value:
        'Optional: pick a toggle column and the trigger fires only once it is turned on for a record. [How to add a readiness column](https://support.getgrist.com/integrators/#readiness-column)',
      variant: MarkdownVariant.INFO,
    }),
    readiness_column: commonProps.readiness_column,
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: {},
  async onEnable(context) {
    const documentId = context.propsValue.document_id;
    const tableId = context.propsValue.table_id;
    const readinessColumn = context.propsValue.readiness_column;

    const client = new GristAPIClient({
      domainUrl: context.auth.props.domain,
      apiKey: context.auth.props.apiKey,
    });

    const response = await client.createDocumentWebhook(documentId, {
      webhooks: [
        {
          fields: {
            url: context.webhookUrl,
            enabled: true,
            eventTypes: ['update'],
            tableId,
            isReadyColumn: readinessColumn,
          },
        },
      ],
    });

    await context.store.put<number>(
      'grist-updated-record',
      response.webhooks[0].id
    );
  },
  async onDisable(context) {
    const documentId = context.propsValue.document_id;
    const webhookId = await context.store.get<number>('grist-updated-record');

    if (webhookId != null) {
      const client = new GristAPIClient({
        domainUrl: context.auth.props.domain,
        apiKey: context.auth.props.apiKey,
      });
      await client.deleteDocumentWebhook(documentId, webhookId);
    }
  },
  async run(context) {
    const payload = context.payload.body as GristWebhookPayload[];
    return payload;
  },
  async test(context) {
    const documentId = context.propsValue.document_id;
    const tableId = context.propsValue.table_id;

    const client = new GristAPIClient({
      domainUrl: context.auth.props.domain,
      apiKey: context.auth.props.apiKey,
    });

    const response = await client.listRecordsFromTable(documentId, tableId, {
      limit: '10',
    });

    return response.records.map((record) => {
      return {
        id: record.id,
        ...record.fields,
      };
    });
  },
});
