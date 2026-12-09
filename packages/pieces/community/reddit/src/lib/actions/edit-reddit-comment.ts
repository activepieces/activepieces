import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { redditAuth } from '../auth';
import { redditApi } from '../common/client';
import { createRedditCommentOutputSchema } from '../output-schemas';

export const editRedditComment = createAction({
  auth: redditAuth,
  name: 'editRedditComment',
  outputSchema: createRedditCommentOutputSchema,
  classification: 'WRITE',
  displayName: 'Edit Comment',
  description: 'Replace the text of one of your comments.',
  audience: 'human',
  aiMetadata: { description: 'Replaces the text of an existing comment owned by the authenticated account, identified by comment ID. Use it to update a comment you previously posted. Requires the comment ID (with or without the t1_ prefix) and the new content. Idempotent — repeating with the same content leaves the comment in the same state.', idempotent: true },
  props: {
    ownership_note: Property.MarkDown({
      value: "Only your own comments can be edited.",
      variant: MarkdownVariant.WARNING,
    }),
    comment_id: Property.ShortText({
      displayName: 'Comment ID',
      description: "The last part of the comment's link.",
      placeholder: 'def456',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'New Text',
      description: 'Replaces the whole comment. Reddit markdown is supported.',
      required: true,
    }),
  },
  async run(context) {
    return redditApi.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      allowJsonErrors: true,
      path: '/api/editusertext',
      form: {
        api_type: 'json',
        thing_id: redditApi.toFullname({ value: context.propsValue.comment_id, prefix: 't1_' }),
        text: context.propsValue.content,
      },
    });
  },
});
