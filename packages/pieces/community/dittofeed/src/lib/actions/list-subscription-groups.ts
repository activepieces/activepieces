import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient, MAX_LIST_ITEMS } from '../common/client';

function toGroup({ item }: { item: unknown }) {
  const read = (key: string): unknown => (item && typeof item === 'object' ? Reflect.get(item, key) : undefined);
  return {
    id: read('id') ?? null,
    name: read('name') ?? null,
    channel: read('channel') ?? null,
    type: read('type') ?? null,
  };
}

export const listSubscriptionGroupsAction = createAction({
  name: 'list_subscription_groups',
  auth: dittofeedAuth,
  displayName: 'List Subscription Groups',
  description: 'List the subscription groups in your Dittofeed workspace. Needs an Admin API Key.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: { description: 'Lists the Dittofeed subscription groups with id, name, channel (Email, Sms, MobilePush, Webhook) and type (OptIn or OptOut). Use to find a subscription group id before changing a user\'s subscription. Read-only and idempotent. Requires the Admin API Key on the connection. Returns at most 500 groups.', idempotent: true },
  props: {},
  outputSchema: {
    fields: [
      {
        key: 'subscriptionGroups',
        label: 'Subscription Groups',
        listItems: [
          { key: 'id', label: 'Subscription Group ID' },
          { key: 'name', label: 'Name' },
          { key: 'channel', label: 'Channel' },
          { key: 'type', label: 'Type' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
      { key: 'truncated', label: 'Truncated', format: 'boolean' },
    ],
  },
  async run(context) {
    const body = await dittofeedClient.adminRequest<unknown>({ auth: context.auth.props, method: HttpMethod.GET, path: 'subscription-groups', operation: 'list subscription groups' });
    const all = dittofeedClient.pickArray({ body, keys: ['subscriptionGroups', 'items'] });
    const subscriptionGroups = all.slice(0, MAX_LIST_ITEMS).map((item) => toGroup({ item }));
    return { subscriptionGroups, count: subscriptionGroups.length, truncated: all.length > MAX_LIST_ITEMS };
  },
});
