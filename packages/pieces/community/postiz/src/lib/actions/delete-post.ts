import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { BASE_URL_HINT, postizAuth, readStatus, readVendorMessage } from '../common/auth';
import { postizApiCall, postizPath, requireText } from '../common';

export const deletePost = createAction({
  auth: postizAuth,
  name: 'delete_post',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Post',
  description: 'Delete a post and all other posts in the same group',
  audience: 'both',
  aiMetadata: {
    description: 'Deletes a post by its ID, along with every other post in the same group (a post fanned out to multiple channels). Use to cancel a scheduled post or to remove a published one from Postiz; a post that is already live stays on the social network. Requires a post ID, obtainable from List Posts or the New Published Post trigger. Repeating it is safe: a post that is already gone fails with a not-found message and nothing changes.',
    idempotent: true,
  },
  outputSchema: {
    fields: [{ key: 'id', label: 'Post ID' }],
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      description: 'ID of the post, from List Posts or New Published Post.',
      required: true,
    }),
  },
  async run(context) {
    const auth = context.auth;

    const postId = requireText({ value: context.propsValue.postId, label: 'Post ID' });

    try {
      const response = await postizApiCall<{ id: string }>({
        auth,
        method: HttpMethod.DELETE,
        path: postizPath({ segments: ['posts', postId] }),
      });
      if (!response.body?.id) {
        throw new Error(`Postiz did not confirm that the post was deleted. ${BASE_URL_HINT}`);
      }
      return response.body;
    } catch (error) {
      if (readStatus({ error }) === 404 || readVendorMessage({ error }).includes('integrationId')) {
        throw new Error(`Post "${postId}" was not found in Postiz, so nothing was deleted. It may already be deleted, or the ID is wrong. Postiz answered: ${readVendorMessage({ error })}`);
      }
      throw error;
    }
  },
});
