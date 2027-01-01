import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const addPostComment = createAction({
  auth: socialMediaStudioAuth,
  name: 'add_post_comment',
  classification: 'WRITE',
  displayName: 'Add Team Note to a Post',
  description:
    'Adds an internal team note to a post. The note is not published.',
  audience: 'both',
  aiMetadata: {
    description:
      'Add an internal note to a post for the team (nothing is published). To answer a comment on a social platform, use "Reply to a Conversation".',
    idempotent: false,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID',
    }),
    content: Property.LongText({
      displayName: 'Content',
      required: true,
      description: 'Note text',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'add_post_comment',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
