import {
  createTrigger,
  TriggerStrategy,
  Property,
  AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  servicenowAuth,
  tableDropdown,
  createServiceNowClient,
} from '../common/props';
import { JOURNAL_ELEMENT, JOURNAL_ELEMENT_FILTER } from '../common/journal';

type CommentTriggerProps = {
  table: string;
  entry_type: string;
  record_sys_id?: string;
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof servicenowAuth>,
  CommentTriggerProps
> = {
  strategy: DedupeStrategy.LAST_ITEM,
  items: async ({ auth, propsValue }) => {
    const client = createServiceNowClient(auth);
    const { table, entry_type, record_sys_id } = propsValue;

    const elements: string[] =
      entry_type === JOURNAL_ELEMENT_FILTER.BOTH || !entry_type
        ? [JOURNAL_ELEMENT.COMMENTS, JOURNAL_ELEMENT.WORK_NOTES]
        : [entry_type];

    const entries = await client.pollJournalEntries({
      table,
      elements,
      record_sys_id,
      limit: 100,
    });

    return entries.map((entry) => ({
      id: entry.sys_id,
      data: entry,
    }));
  },
};

export const newCommentTrigger = createTrigger({
  auth: servicenowAuth,
  name: 'new_comment',
  classification: 'READ',
  displayName: 'New Comment or Work Note',
  description:
    'Triggers when a new comment or work note is added to a record in the selected table',
  aiMetadata: {
    description:
      'Fires when a new journal entry is added to a record in the selected table. The Entry Type option scopes it to customer-visible comments only, internal work notes only, or both, and an optional record sys_id limits firing to a single record. Each item represents one newly added comment or work note.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    table: tableDropdown,
    entry_type: Property.StaticDropdown({
      displayName: 'Entry Type',
      required: true,
      defaultValue: JOURNAL_ELEMENT_FILTER.BOTH,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          {
            label: 'Both',
            value: JOURNAL_ELEMENT_FILTER.BOTH,
            description: 'All entries',
            icon: 'inbox',
          },
          {
            label: 'Comments',
            value: JOURNAL_ELEMENT.COMMENTS,
            description: 'Customer sees',
            icon: 'users',
          },
          {
            label: 'Work Notes',
            value: JOURNAL_ELEMENT.WORK_NOTES,
            description: 'Internal only',
            icon: 'text',
          },
        ],
      },
    }),
    record_sys_id: Property.ShortText({
      displayName: 'Record Sys ID',
      description: 'Empty watches every record in the table.',
      placeholder: '9d385017c611228701d22104cc95c371',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'watch',
      display: 'section',
      label: 'Watch',
      icon: 'inbox',
      props: ['table', 'entry_type', 'record_sys_id'],
    },
  ],
  sampleData: {
    sys_id: 'sample_journal_sys_id',
    element: 'comments',
    element_id: 'sample_record_sys_id',
    name: 'incident',
    value: 'New comment text',
    sys_created_by: 'admin',
    sys_created_on: '2026-04-30 12:00:00',
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
  async test(context) {
    return await pollingHelper.test(polling, context);
  },
});
