import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const getPostAction = createAction({
  auth: robinreachAuth,
  name: 'get_post',
  displayName: 'Get Post',
  description: 'Read one post with its status on each social profile',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns one post: text, status, publish time, labels, media and, for each social profile, whether it was published, the link to the live post or why it failed. Use it after Publish Post Now to check the result.',
    idempotent: true,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Narrows the Post list to one brand. Leave empty to list the posts of every brand.' }),
    postId: robinreachProps.post({ description: 'The post to read.' }),
  },
  async run({ auth, propsValue }) {
    const postId = robinreachApi.text(propsValue.postId);
    if (postId === undefined) {
      throw new Error('Post is required.');
    }
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/posts/${postId}`,
      brandId: robinreachApi.text(propsValue.brandId),
    });
  },
});
