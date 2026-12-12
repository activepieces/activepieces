import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';
import { gravitecProps } from '../common/props';

export const removeSubscriberTagAction = createAction({
  auth: gravitecAuth,
  name: 'remove_subscriber_tag',
  displayName: 'Remove Tag from Subscriber',
  description: 'Take a tag off a subscriber so pushes to that tag no longer reach them',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Removes one tag from one subscriber token. The subscriber and its other tags stay as they are, and the tag can be added back with Add Tag to Subscriber. Removing a tag that is already gone changes nothing, so it is safe to retry.',
    idempotent: true,
  },
  props: {
    token: gravitecProps.token({ description: 'The subscriber that loses the tag.' }),
    tag: Property.ShortText({
      displayName: 'Tag',
      description: 'The tag to remove, written exactly as it was added. It is case-sensitive.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const token = gravitecApi.required({ value: propsValue.token, field: 'Subscriber Token' });
    const tag = gravitecApi.required({ value: propsValue.tag, field: 'Tag' });
    const response = await gravitecApi.call({ auth, method: HttpMethod.DELETE, path: '/tag', query: { regId: token, name: tag } });
    return { ...gravitecApi.scalars(response), token, tag, success: true };
  },
});
