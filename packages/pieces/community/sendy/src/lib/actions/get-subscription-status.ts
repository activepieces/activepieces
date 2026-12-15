import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { sendyApi } from '../api';
import { buildListDropdown } from '../props';
import { sendyAuth } from '../auth';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';

export const statusAction = createAction({
  name: 'get_subscription_status',
  classification: 'READ',
  auth: sendyAuth,
  displayName: 'Get Subscription Status',
  description: "Check a subscriber's status on a list.",
  audience: 'both',
  aiMetadata: { description: 'Looks up the subscription state (e.g. subscribed, unsubscribed, unconfirmed, bounced, complained) of a subscriber, identified by email, within a specific Sendy list. Use to check whether a contact is on a list before acting. Requires the list and a valid email; read-only and idempotent.', idempotent: true },
  props: {
    list: Property.Dropdown({
      auth: sendyAuth,
      displayName: 'List',
      description: 'The list to check the subscriber on.',
      required: true,
      refreshers: ['auth'],
      options: async ({ auth }) =>
        await buildListDropdown(auth),
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: "The subscriber's email address.",
      placeholder: 'jane@example.com',
      required: true,
    }),
  },
  async run(context) {
    await propsValidation.validateZod(context.propsValue, {
      email: z.string().check(z.email()),
    });

    return await sendyApi.status({
      auth: context.auth,
      data: {
        list_id: context.propsValue.list,
        email: context.propsValue.email,
      },
    });
  },
});
