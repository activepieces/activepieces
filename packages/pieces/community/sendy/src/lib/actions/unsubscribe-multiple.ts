import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { sendyApi } from '../api';
import { buildListDropdown } from '../props';
import { sendyAuth } from '../auth';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';

export const unsubscribeMultipleAction = createAction({
  name: 'unsubscribe_multiple',
  classification: 'DESTRUCTIVE',
  auth: sendyAuth,
  displayName: 'Unsubscribe from Multiple Lists',
  description: 'Unsubscribe someone from several lists at once.',
  audience: 'both',
  aiMetadata: { description: 'Marks the same subscriber, identified by email, as unsubscribed across several Sendy lists in one call, iterating over each selected list while keeping the records. Use to opt a contact out of multiple lists at once; for a single list use Unsubscribe. Requires the lists and a valid email; repeating the call on already-unsubscribed lists has no further effect, so it is idempotent.', idempotent: true },
  props: {
    lists: Property.MultiSelectDropdown({
      auth: sendyAuth,
      displayName: 'Lists',
      description: 'The lists to unsubscribe them from.',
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

    const returnValues: Awaited<ReturnType<typeof sendyApi.unsubscribe>>[] = [];

    for (const list of context.propsValue.lists) {
      const rc = await sendyApi.unsubscribe({
        auth: context.auth,
        data: {
          list: list,
          email: context.propsValue.email,
        },
      });
      returnValues.push(rc);
    }
    return returnValues;
  },
});
