import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const markCommentsAsRead = createAction({
  auth: socialMediaStudioAuth,
  name: 'mark_comments_as_read',
  classification: 'WRITE',
  displayName: 'Mark Team Notes as Read',
  description:
    'Marks every team note on a post as read for the connected user.',
  audience: 'both',
  aiMetadata: {
    description: "Mark the team's internal notes on a post as read for you.",
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'mark_comments_as_read',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
