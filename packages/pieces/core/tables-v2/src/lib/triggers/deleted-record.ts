import { TableWebhookEventType } from '@activepieces/pieces-framework';
import { tablesV2RecordTrigger } from '../common/record-trigger';

export const deletedRecordTrigger = tablesV2RecordTrigger.createRecordTrigger({
  name: 'deleted_record',
  displayName: 'Deleted Record',
  description: 'Starts the flow when a record is deleted from the table.',
  aiDescription:
    'Fires when a record is deleted from the selected Activepieces Table, and gives the record as it was. Clear Table does not raise it. The event says who deleted it.',
  event: TableWebhookEventType.RECORD_DELETED,
  ignoreOwnChangesByDefault: false,
});
