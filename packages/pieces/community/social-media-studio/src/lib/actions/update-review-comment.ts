import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updateReviewComment = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_review_comment',
  classification: 'WRITE',
  displayName: 'Update Review Comment',
  description: "Changes the reviewer's comment on a post.",
  audience: 'both',
  aiMetadata: {
    description:
      'Change the rejection reason of a rejected post (workspace owner only).',
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID',
    }),
    comment: Property.LongText({
      displayName: 'Comment',
      required: true,
      description: 'Review comment text',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'update_review_comment',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
