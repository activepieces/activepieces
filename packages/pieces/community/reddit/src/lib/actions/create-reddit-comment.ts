import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { redditAuth } from '../auth';
import { redditApi } from '../common/client';
import { createRedditCommentOutputSchema } from '../output-schemas';

export const createRedditComment = createAction({
  auth: redditAuth,
  name: 'createRedditComment',
  outputSchema: createRedditCommentOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Comment',
  description: 'Reply to a post or to a comment.',
  audience: 'human',
  aiMetadata: { description: 'Posts a comment from the authenticated account, either as a top-level reply to a post or as a nested reply to another comment, determined by the parent ID type (t3_ for a post, t1_ for a comment). Requires the parent ID and the comment text. Not idempotent — each call creates a separate comment.', idempotent: false },
  props: {
    parent_id: Property.ShortText({
      displayName: 'Reply To',
      description: 'A post ID, or a comment ID starting with t1_.',
      placeholder: 'abc123 or t1_def456',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'Text',
      description: 'The comment. Reddit markdown is supported.',
      required: true,
    }),
  },
  async run(context) {
    return redditApi.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      allowJsonErrors: true,
      path: '/api/comment',
      form: {
        api_type: 'json',
        thing_id: redditApi.toFullname({ value: context.propsValue.parent_id, prefix: 't3_', accept: ['t1_', 't3_'] }),
        text: context.propsValue.content,
      },
    });
  },
});
