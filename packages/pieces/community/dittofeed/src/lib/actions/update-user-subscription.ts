import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const updateUserSubscriptionAction = createAction({
  name: 'update_user_subscription',
  auth: dittofeedAuth,
  displayName: 'Update User Subscription',
  description: 'Subscribe or unsubscribe a user from a subscription group. Pick the group from the dropdown: Dittofeed reports success even for an unknown group ID. Needs an Admin API Key.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sets whether a Dittofeed user is subscribed to a subscription group (opt in) or unsubscribed (opt out). This changes the user\'s messaging consent: unsubscribed users stop receiving messages sent through that group. Use only when the user asked to change their preferences. Set subscribed to "yes" or "no". Repeating the same call leaves the same state, so it is idempotent. Dittofeed reports success even for an unknown subscription group id, so take the id from List Subscription Groups. Requires the Admin API Key on the connection.', idempotent: true },
  props: {
    userId: Property.ShortText({
      displayName: 'User ID',
      required: true,
    }),
    subscriptionGroupId: dittofeedProps.subscriptionGroupId({ description: 'The subscription group to change.' }),
    subscribed: Property.StaticDropdown({
      displayName: 'Subscribed',
      description: 'Yes subscribes the user (opt in). No unsubscribes the user (opt out).',
      required: true,
      options: {
        disabled: false,
        options: [
          { label: 'Yes (subscribe)', value: 'yes' },
          { label: 'No (unsubscribe)', value: 'no' },
        ],
      },
    }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'userId', label: 'User ID' },
      { key: 'subscriptionGroupId', label: 'Subscription Group ID' },
      { key: 'subscribed', label: 'Subscribed', format: 'boolean' },
    ],
  },
  async run(context) {
    const { subscriptionGroupId, subscribed } = context.propsValue;
    const userId = context.propsValue.userId.trim();
    if (!userId) {
      throw new Error('User ID is required.');
    }
    if (subscribed !== 'yes' && subscribed !== 'no') {
      throw new Error('Subscribed must be "yes" or "no".');
    }
    const value = subscribed === 'yes';
    await dittofeedClient.adminRequest<unknown>({
      auth: context.auth.props,
      method: HttpMethod.PUT,
      path: 'subscription-groups/assignments',
      operation: 'update user subscription',
      body: { userUpdates: [{ userId, changes: { [subscriptionGroupId]: value } }] },
    });
    return { success: true, userId, subscriptionGroupId, subscribed: value };
  },
});
