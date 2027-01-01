import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const rejectPost = createAction({
  auth: socialMediaStudioAuth,
  name: 'reject_post',
  classification: 'WRITE',
  displayName: 'Reject Post',
  description:
    'Rejects a post that waits for review, with a comment for its author.',
  audience: 'both',
  aiMetadata: {
    description:
      "Reject a post waiting for approval (workspace owner only), with the reason its author sees. The reason is also added to the post's team notes. The author can fix the post and resubmit it.",
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID to reject',
    }),
    comment: Property.LongText({
      displayName: 'Comment',
      required: true,
      description: 'Required reason for rejection',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'reject_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
