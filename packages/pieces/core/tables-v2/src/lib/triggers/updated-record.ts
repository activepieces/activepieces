import { TableWebhookEventType } from '@activepieces/pieces-framework';
import { tablesV2RecordTrigger } from '../common/record-trigger';

export const updatedRecordTrigger = tablesV2RecordTrigger.createRecordTrigger({
  name: 'updated_record',
  displayName: 'Updated Record',
  description: 'Starts the flow when a record in the table changes.',
  aiDescription:
    'Fires when a record of the selected Activepieces Table changes, from the table editor, a flow or the API. By default it skips changes made by this same flow, so a flow that updates its own table does not loop. The event says who made the change.',
  event: TableWebhookEventType.RECORD_UPDATED,
  ignoreOwnChangesByDefault: true,
});
