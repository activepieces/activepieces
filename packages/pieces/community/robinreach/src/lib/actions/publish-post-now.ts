import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const publishPostNowAction = createAction({
  auth: robinreachAuth,
  name: 'publish_post_now',
  displayName: 'Publish Post Now',
  description: 'Publish a draft or scheduled post at once',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends the post to all its social profiles immediately, whatever its scheduled time. Publishing runs in the background, so read the post afterwards for the result. It cannot be undone, and a retry may publish twice.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Narrows the Post list to one brand. Leave empty to list the posts of every brand.' }),
    postId: robinreachProps.post({ description: 'The draft or scheduled post to publish.' }),
  },
  async run({ auth, propsValue }) {
    const postId = robinreachApi.text(propsValue.postId);
    if (postId === undefined) {
      throw new Error('Post is required.');
    }
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: `/posts/${postId}/publish_now`,
      brandId: robinreachApi.text(propsValue.brandId),
    });
  },
});
