import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { redditAuth } from '../auth';
import { redditApi } from '../common/client';
import { editRedditPostOutputSchema } from '../output-schemas';

export const editRedditPost = createAction({
  auth: redditAuth,
  name: 'editRedditPost',
  outputSchema: editRedditPostOutputSchema,
  classification: 'WRITE',
  displayName: 'Edit Post',
  description: 'Replace the text of one of your text posts.',
  audience: 'human',
  aiMetadata: { description: 'Replaces the text body of an existing self post owned by the authenticated account, identified by post ID. Use it to update a post you previously created; it only edits text posts, not link or media posts. Requires the post ID (with or without the t3_ prefix) and the new content. Idempotent — repeating with the same content leaves the post in the same state.', idempotent: true },
  props: {
    ownership_note: Property.MarkDown({
      value: "Only your own text posts can be edited, and the title cannot be changed.",
      variant: MarkdownVariant.WARNING,
    }),
    post_id: Property.ShortText({
      displayName: 'Post ID',
      description: "The ID after /comments/ in the post's link.",
      placeholder: 'abc123',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'New Text',
      description: 'Replaces the whole body. Reddit markdown is supported.',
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
        thing_id: redditApi.toFullname({ value: context.propsValue.post_id, prefix: 't3_' }),
        text: context.propsValue.content,
      },
    });
  },
});
