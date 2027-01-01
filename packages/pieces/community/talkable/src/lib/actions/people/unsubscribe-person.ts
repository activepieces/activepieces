import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const unsubscribePerson = createAction({
  name: 'unsubscribe_person',
  classification: 'DESTRUCTIVE',
  auth: talkableAuth,
  displayName: 'Unsubscribe person',
  description: 'Unsubscribe person by email',
  audience: 'both',
  aiMetadata: { description: 'Mark a Talkable person, identified by email, as unsubscribed from referral/marketing communications. Use to honor an opt-out request. Idempotent: an already-unsubscribed person stays unsubscribed with no extra effect; the email is required.', idempotent: true },
  props: {
    email: Property.ShortText({
      displayName: 'Person email',
      description: undefined,
      required: true,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['people', context.propsValue.email, 'unsubscribe'],
      body: { site_slug: site },
    });
  },
});
