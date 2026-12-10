import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { redditAuth } from '../auth';
import { redditApi } from '../common/client';
import { deleteRedditContentOutputSchema } from '../output-schemas';

export const deleteRedditPost = createAction({
  auth: redditAuth,
  name: 'deleteRedditPost',
  outputSchema: deleteRedditContentOutputSchema,
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Post',
  description: 'Permanently delete one of your posts.',
  audience: 'human',
  aiMetadata: { description: 'Deletes a post owned by the authenticated account, identified by post ID. Use it to permanently remove a post you previously created. Requires the post ID (with or without the t3_ prefix). Idempotent — once deleted, repeating the call leaves the same end state.', idempotent: true },
  props: {
    ownership_note: Property.MarkDown({
      value: "Only your own posts can be deleted. Anyone else's post is left as it is.",
      variant: MarkdownVariant.WARNING,
    }),
    post_id: Property.ShortText({
      displayName: 'Post ID',
      description: "The ID after /comments/ in the post's link.",
      placeholder: 'abc123',
      required: true,
    }),
  },
  async run(context) {
    const response = await redditApi.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      allowJsonErrors: true,
      path: '/api/del',
      form: { api_type: 'json', id: redditApi.toFullname({ value: context.propsValue.post_id, prefix: 't3_' }) },
    });
    return { success: true, response };
  },
});
