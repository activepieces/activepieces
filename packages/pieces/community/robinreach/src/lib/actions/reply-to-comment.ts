import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const replyToCommentAction = createAction({
  auth: robinreachAuth,
  name: 'reply_to_comment',
  displayName: 'Reply to Comment or Review',
  description: 'Answer a comment, a Google review or a direct message as the connected profile',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Posts a public reply on the social network, as the connected profile, in the thread a New Comment, New Review or New Direct Message trigger gives. A reply to a Google review replaces the earlier reply. Up to 10 replies a minute for each brand. A retry posts the reply again.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'The brand the thread belongs to. Usually not needed.' }),
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      description: 'Reply With Thread ID from a New Comment, New Review or New Direct Message trigger.',
      required: true,
    }),
    message: Property.LongText({ displayName: 'Reply', description: 'Up to 8,000 characters.', required: true }),
    replyToCommentId: Property.ShortText({
      displayName: 'Reply To Comment ID',
      description: 'Reply With Reply To Comment ID from a New Comment trigger. Leave empty to answer the latest comment.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const threadId = robinreachApi.text(propsValue.threadId);
    if (threadId === undefined) {
      throw new Error('Thread ID is required.');
    }
    const replyTo = robinreachApi.text(propsValue.replyToCommentId);
    return robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: `/comment_threads/${encodeURIComponent(threadId)}/reply`,
      brandId: robinreachApi.text(propsValue.brandId),
      body: { message: propsValue.message, ...(replyTo === undefined ? {} : { reply_to_comment_id: replyTo }) },
    });
  },
});
