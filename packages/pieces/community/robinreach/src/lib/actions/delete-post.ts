import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const deletePostAction = createAction({
  auth: robinreachAuth,
  name: 'delete_post',
  displayName: 'Delete Post',
  description: 'Delete a post from RobinReach',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Permanently deletes a post from RobinReach. It cannot be undone. Fails when the post does not exist.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Narrows the Post list to one brand. Leave empty to list the posts of every brand.' }),
    postId: robinreachProps.post({ description: 'The post to delete.' }),
  },
  async run({ auth, propsValue }) {
    const postId = robinreachApi.text(propsValue.postId);
    if (postId === undefined) {
      throw new Error('Post is required.');
    }
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.DELETE,
      path: `/posts/${postId}`,
      brandId: robinreachApi.text(propsValue.brandId),
    });
  },
});
