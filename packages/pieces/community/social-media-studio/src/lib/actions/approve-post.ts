import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const approvePost = createAction({
  auth: socialMediaStudioAuth,
  name: 'approve_post',
  classification: 'WRITE',
  displayName: 'Approve Post',
  description:
    'Approves a post that waits for review, so it publishes at its time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Approve a post waiting for approval (workspace owner only). A post with a time still ahead is scheduled for it; any other publishes now. The comment, if given, is saved as the review comment.',
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID to approve',
    }),
    comment: Property.LongText({
      displayName: 'Comment',
      required: false,
      description: 'Optional approval comment',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'approve_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
