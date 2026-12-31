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
  ENCODED_QUERY_COPY,
} from '../common/props';
import { servicenowPolling } from '../common/polling';

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof servicenowAuth>,
  { table: string; filter?: string }
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS }) => {
    const client = createServiceNowClient(auth);
    const { table, filter } = propsValue;

    const query = servicenowPolling.buildQuery({
      field: 'sys_updated_on',
      filter,
      lastFetchEpochMS,
      nowEpochMS: Date.now(),
    });

    const records = await client.findRecord(table, query, {
      limit: servicenowPolling.getLimit({ lastFetchEpochMS }),
    });

    return servicenowPolling
      .toPollItems({ records, field: 'sys_updated_on', lastFetchEpochMS })
      .filter(
        (item) =>
          !servicenowPolling.wasCreatedAfterLastFetch({
            createdOn: item.data['sys_created_on'],
            lastFetchEpochMS,
          })
      );
  },
};

export const updatedRecordTrigger = createTrigger({
  auth: servicenowAuth,
  name: 'updated_record',
  classification: 'READ',
  displayName: 'Updated Record',
  description: 'Triggers when a record is updated in a table',
  aiMetadata: {
    description:
      'Fires when an existing record in the selected ServiceNow table is modified, optionally narrowed by an encoded filter query. Polls by sys_updated_on and excludes records created in the same window, so each item represents an edit to a pre-existing record rather than a new one.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    table: tableDropdown,
    filter: Property.LongText({
      displayName: 'Filter Query',
      ...ENCODED_QUERY_COPY,
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'watch',
      display: 'section',
      label: 'Watch',
      icon: 'filter',
      props: ['table', 'filter'],
    },
  ],
  sampleData: {
    sys_id: 'sample_sys_id',
    number: 'INC0000001',
    short_description: 'Updated incident description',
    state: '2',
    priority: '2',
    sys_created_on: '2023-01-01 00:00:00',
    sys_updated_on: '2023-01-01 01:00:00',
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
