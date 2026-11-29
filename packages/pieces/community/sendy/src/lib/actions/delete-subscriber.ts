import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';
import { sendyApi } from '../api';
import { buildListDropdown } from '../props';
import { sendyAuth } from '../auth';

export const deleteAction = createAction({
  name: 'delete_subscriber',
  classification: 'DESTRUCTIVE',
  auth: sendyAuth,
  displayName: 'Delete Subscriber',
  description: 'Delete a subscriber from a list.',
  audience: 'both',
  aiMetadata: { description: 'Permanently removes a subscriber, identified by email, from a specific Sendy list. Use to purge a contact rather than just unsubscribing them. Requires the list and a valid email; deleting an already-absent subscriber has no further effect, so repeating the call is effectively idempotent.', idempotent: true },
  props: {
    list: Property.Dropdown({
      auth: sendyAuth,
      displayName: 'List',
      description: 'The list to delete them from.',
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

    return await sendyApi.deleteSubscriber({
      auth: context.auth,
      data: {
        list_id: context.propsValue.list,
        email: context.propsValue.email,
      },
    });
  },
});
