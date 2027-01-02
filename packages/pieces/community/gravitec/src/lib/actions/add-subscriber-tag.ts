import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';
import { gravitecProps } from '../common/props';

export const addSubscriberTagAction = createAction({
  auth: gravitecAuth,
  name: 'add_subscriber_tag',
  displayName: 'Add Tag to Subscriber',
  description: 'Label a subscriber with a tag so you can send pushes to everyone who has it',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Adds one tag to one subscriber token. Use it to group subscribers, then target the tag in Send Push Notification. Adding a tag the subscriber already has changes nothing, so it is safe to retry.',
    idempotent: true,
  },
  props: {
    token: gravitecProps.token({ description: 'The subscriber that gets the tag.' }),
    tag: Property.ShortText({
      displayName: 'Tag',
      description: 'The tag to add, for example vip or cart-abandoned. It is case-sensitive: VIP and vip are two tags.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const token = gravitecApi.required({ value: propsValue.token, field: 'Subscriber Token' });
    const tag = gravitecApi.required({ value: propsValue.tag, field: 'Tag' });
    const response = await gravitecApi.call({ auth, method: HttpMethod.POST, path: '/tag', query: { regId: token, name: tag } });
    return { ...gravitecApi.scalars(response), token, tag, success: true };
  },
});
