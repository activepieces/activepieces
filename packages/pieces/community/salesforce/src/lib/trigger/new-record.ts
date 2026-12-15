import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  Property,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { salesforcesCommon } from '../common';
import { salesforcePolling } from '../common/polling';
import { salesforceUtils } from '../common/utils';

import { salesforceAuth } from '../..';
import { newRecordTriggerOutputSchema } from '../output-schemas';

export const newRecord = createTrigger({
  auth: salesforceAuth,
  name: 'new_record',
  classification: 'READ',
  displayName: 'New Record',
  description: 'Fires when a record of the chosen object is created.',
  aiMetadata: {
    description: 'Fires once for each new record created for the selected Salesforce object, detected by polling for records whose CreatedDate is later than the last poll. Each event emits all fields of the created record. An optional SOQL where-clause condition can further filter which records trigger the event. Does not fire on updates to existing records.',
  },
  outputSchema: newRecordTriggerOutputSchema,
  props: {
    object: salesforcesCommon.object,
    conditions: Property.LongText({
      displayName: 'Conditions',
      description: 'SOQL conditions to filter by, without the WHERE keyword.',
      placeholder: "Industry = 'Technology'",
      required: false,
    }),
  },
  sampleData: {},
  type: TriggerStrategy.POLLING,
  async test(ctx) {
    return await pollingHelper.test(polling, ctx);
  },
  async onEnable(ctx) {
    await salesforcePolling.resetScanCursor({ store: ctx.store, isRepublish: ctx.isRepublish });
    await pollingHelper.onEnable(polling, ctx);
  },
  async onDisable(ctx) {
    await pollingHelper.onDisable(polling, ctx);
  },
  async run(ctx) {
    return await pollingHelper.poll(polling, ctx);
  },
});

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof salesforceAuth>,
  { object: string | undefined; conditions: string | undefined }
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, store, propsValue, lastFetchEpochMS }) => {
    const { object, conditions } = propsValue;
    if (!object) {
      return [];
    }
    const { items: windowItems, part } = await salesforcePolling.fetchWindow({
      auth,
      store,
      object: salesforceUtils.assertApiName({ value: object, fieldName: 'Object' }),
      dateField: 'CreatedDate',
      userConditions: conditions,
      lastFetchEpochMS,
      deadline: salesforcePolling.createDeadline(),
    });
    const settlement = salesforcePolling.settleScans({ parts: [part], lastFetchEpochMS });
    const items = settlement.acceptItems({ part, items: windowItems });
    await settlement.commit({ store });
    return items;
  },
};
