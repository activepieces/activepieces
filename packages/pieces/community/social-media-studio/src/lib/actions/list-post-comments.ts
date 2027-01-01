import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listPostComments = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_post_comments',
  classification: 'SEARCH',
  displayName: 'List Team Notes on a Post',
  description: 'Returns the internal team notes on a post.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the team\'s internal notes on a post in Social media studio (the discussion on the post, never published). For comments people wrote on the social platforms, use "List Conversations" with kind "comments".',
    idempotent: true,
  },
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      required: true,
      description: 'Post UUID',
    }),
    page: Property.Number({
      displayName: 'Page',
      required: false,
      description: 'Page number (default: 1)',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Items per page (max 100, default: 20)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_post_comments',
      values: context.propsValue,
      nullable: [],
      list: 'comments',
    });
  },
});
