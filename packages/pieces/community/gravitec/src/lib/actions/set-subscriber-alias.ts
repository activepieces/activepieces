import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';
import { gravitecProps } from '../common/props';

export const setSubscriberAliasAction = createAction({
  auth: gravitecAuth,
  name: 'set_subscriber_alias',
  displayName: 'Set Subscriber Alias',
  description: 'Give a subscriber your own name for them, such as a customer ID, so you can send pushes by alias',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sets the alias of one subscriber token, replacing any alias it had. Use it to link a browser to your own customer ID so Send Push Notification can target it by alias. Setting the same alias again changes nothing, so it is safe to retry.',
    idempotent: true,
  },
  props: {
    token: gravitecProps.token({ description: 'The subscriber that gets the alias.' }),
    alias: Property.ShortText({
      displayName: 'Alias',
      description: 'Your own name for this subscriber, for example the customer ID or email from your system. It is case-sensitive.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const token = gravitecApi.required({ value: propsValue.token, field: 'Subscriber Token' });
    const alias = gravitecApi.required({ value: propsValue.alias, field: 'Alias' });
    const response = await gravitecApi.call({ auth, method: HttpMethod.POST, path: '/alias', query: { regId: token, name: alias } });
    return { ...gravitecApi.scalars(response), token, alias, success: true };
  },
});
