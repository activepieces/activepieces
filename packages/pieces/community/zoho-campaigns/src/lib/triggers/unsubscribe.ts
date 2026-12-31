import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { zohoCampaignsAuth } from '../auth';
import { zohoCampaignsApi } from '../common/api';
import { zohoCampaignsProps } from '../common/props';
import { zohoCampaignsUtils } from '../common/utils';
import type { ZohoCampaignsContactStatus } from '../common/types';
import { zohoCampaignsContactOutputSchema } from '../output-schemas';

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof zohoCampaignsAuth>,
  {
    listkey: string | undefined;
    status: ZohoCampaignsContactStatus | undefined;
  }
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const { listkey, status = 'unsub' } = propsValue;

    if (!listkey) {
      throw new Error('Mailing list is required');
    }

    const items = await zohoCampaignsApi.listContacts({
      auth,
      listkey,
      sort: 'desc',
      status,
    });
    return items.map((item) => ({
      epochMilliSeconds: zohoCampaignsUtils.epochMs(item.added_time),
      data: item,
    }));
  },
};

export const unsubscribeTrigger = createTrigger({
  auth: zohoCampaignsAuth,
  name: 'unsubscribe',
  outputSchema: zohoCampaignsContactOutputSchema,
  classification: 'READ',
  displayName: 'New Unsubscribe',
  description: 'Fires when a newly added contact unsubscribes or bounces.',
  aiMetadata: {
    description:
      'Fires when a contact in the selected mailing list reaches the unsubscribed status, representing a subscriber who has opted out or been removed. Polls the list for contacts with that status.',
  },
  props: {
    listkey: zohoCampaignsProps.listKey({ required: true }),
    status: Property.StaticDropdown<ZohoCampaignsContactStatus, false>({
      displayName: 'Watch For',
      required: false,
      defaultValue: 'unsub',
      options: {
        options: [
          { label: 'Unsubscribed', value: 'unsub' },
          { label: 'Bounced', value: 'bounce' },
        ],
      },
    }),
  },
  sampleData: {
    contact_email: 'unsubscribed@example.com',
    firstname: 'John',
    lastname: 'Doe',
    phone: '+1-555-123-4567',
    companyname: 'Acme Corp',
    zuid: '12345678',
    added_time: '1699123456789',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return await pollingHelper.test(polling, context);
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
});
