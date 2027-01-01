import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getPostAnalytics = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_post_analytics',
  classification: 'READ',
  displayName: 'Get Post Analytics',
  description: 'Returns the numbers of one published post.',
  audience: 'both',
  aiMetadata: {
    description:
      'How one published post did: its platform\'s latest numbers (views, reach, likes, comments, shares) and the change since the last read. Google gives no insights for single Google Business Profile posts: use "Get Account Analytics" for the location.',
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
      tool: 'get_post_analytics',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
