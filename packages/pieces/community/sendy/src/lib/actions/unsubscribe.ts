import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { sendyApi } from '../api';
import { buildListDropdown } from '../props';
import { sendyAuth } from '../auth';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';

export const unsubscribeAction = createAction({
  name: 'unsubscribe',
  classification: 'DESTRUCTIVE',
  auth: sendyAuth,
  displayName: 'Unsubscribe',
  description: 'Unsubscribe someone from a list.',
  audience: 'both',
  aiMetadata: { description: 'Marks a subscriber, identified by email, as unsubscribed from a single Sendy list. Use to opt a contact out of one list; use Delete Subscriber to remove them from the list instead; for several lists use Unsubscribe from Multiple Lists. Requires the list and a valid email.', idempotent: true },
  props: {
    list: Property.Dropdown({
      auth: sendyAuth,
      displayName: 'List',
      description: 'The list to unsubscribe them from.',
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

    return await sendyApi.unsubscribe({
      auth: context.auth,
      data: {
        list: context.propsValue.list,
        email: context.propsValue.email,
      },
    });
  },
});
