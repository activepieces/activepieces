import {
  createTrigger,
  TriggerStrategy,
  AppConnectionValueForAuthProperty,
  StaticPropsValue,
  Store,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import { twentyAuth } from '../auth';
import { twentyRecordProps } from '../common/record-props';
import { twentyMetadataUtils } from '../common/metadata';
import { twentyRecordChanges } from '../common/record-changes';

const CREATED_CURSOR_KEY = 'twenty_created_cursor';
const TEST_RECORDS = 10;

const props = {
  object: twentyRecordProps.object({ required: true }),
  fields: twentyRecordProps.fields({
    required: false,
    displayName: 'Listen On',
    description:
      'Only for updates: trigger when one of these fields changes. Leave empty to trigger on any change. New records always trigger.',
    purpose: 'write',
  }),
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof twentyAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue, lastFetchEpochMS, store }) => {
    const object = propsValue.object;
    if (!twentyMetadataUtils.isObjectRef(object))
      throw new Error('Select an object.');

    const until = twentyRecordChanges.settledUntil();
    const createdSince =
      (await store.get<number>(CREATED_CURSOR_KEY)) ?? lastFetchEpochMS;
    if (until <= createdSince) return [];

    const created = await twentyRecordChanges.findRecordsByDate({
      auth,
      object,
      dateField: 'createdAt',
      since: createdSince,
      until,
      limit: lastFetchEpochMS === 0 ? TEST_RECORDS : undefined,
    });
    const updated = await twentyRecordChanges.findUpdatedRecords({
      auth,
      object,
      trackedKeys: twentyMetadataUtils.fieldKeys({ refs: propsValue.fields }),
      since:
        (await twentyRecordChanges.getCursor({ store })) ?? lastFetchEpochMS,
      until,
      store,
    });
    await store.put(CREATED_CURSOR_KEY, until);

    const createdIds = created.map((record) => record.id);
    return [
      ...created.map((record) => ({
        event: 'created',
        record,
        changes: {},
        workspaceMemberIds: [],
      })),
      ...updated
        .filter(({ record }) => !createdIds.includes(record.id))
        .map(({ record, changes, workspaceMemberIds }) => ({
          event: 'updated',
          record,
          changes,
          workspaceMemberIds,
        })),
    ].map((data) => ({ epochMilliSeconds: until, data }));
  },
};

export const newOrUpdatedRecordTrigger = createTrigger({
  auth: twentyAuth,
  name: 'new_or_updated_record',
  displayName: 'New or Updated Record',
  classification: 'READ',
  description:
    'Triggers when a record of the selected object is created, or when its fields change, in Twenty CRM.',
  aiMetadata: {
    description:
      'Fires when a record of the selected object (people, companies, opportunities or a custom object) is created or changed in the connected Twenty CRM workspace. The event field says created or updated. New records always fire; updates can be limited to the selected fields. Reads the workspace timeline for updates, so the object must have audit logging enabled and the API key needs read access to every object and field. Emits one event per record per poll: a record that is created and then edited before the next poll fires once, as created, with its current values. Use New Record or Updated Record when only one of the two matters.',
  },
  props,
  propertyGroups: [
    {
      key: 'object',
      display: 'section',
      label: 'Object',
      icon: 'tag',
      props: ['object'],
    },
    {
      key: 'tracking',
      display: 'section',
      label: 'Fields',
      icon: 'filter',
      props: ['fields'],
    },
  ],
  sampleData: {
    event: 'updated',
    record: {
      id: '20202020-1c25-4d02-bf25-6aeccf7ea419',
      name: { firstName: 'Alice', lastName: 'Doe' },
      emails: { primaryEmail: 'alice@example.com', additionalEmails: [] },
      jobTitle: 'Account Manager',
      createdAt: '2026-10-01T09:00:00.000Z',
      updatedAt: '2026-11-02T10:15:30.000Z',
      deletedAt: null,
    },
    changes: {
      jobTitle: { before: 'Sales Representative', after: 'Account Manager' },
    },
    workspaceMemberIds: ['20202020-0687-4c41-b707-ed1bfca972a7'],
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    await resetCursors({ store: context.store });
    return await pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },

  async onDisable(context) {
    await resetCursors({ store: context.store });
    await pollingHelper.onDisable(polling, context);
  },

  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});

async function resetCursors({ store }: { store: Store }): Promise<void> {
  await store.delete(CREATED_CURSOR_KEY);
  await twentyRecordChanges.reset({ store });
}
