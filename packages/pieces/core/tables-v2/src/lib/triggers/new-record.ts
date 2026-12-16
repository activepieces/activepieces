import { TableWebhookEventType } from '@activepieces/pieces-framework';
import { tablesV2RecordTrigger } from '../common/record-trigger';

export const newRecordTrigger = tablesV2RecordTrigger.createRecordTrigger({
  name: 'new_record',
  displayName: 'New Record',
  description: 'Starts the flow when a record is added to the table.',
  aiDescription:
    'Fires when a record is added to the selected Activepieces Table, from the table editor, a flow or the API. The event says who added it. Edits and deletes raise Updated Record and Deleted Record instead.',
  event: TableWebhookEventType.RECORD_CREATED,
  ignoreOwnChangesByDefault: false,
});
