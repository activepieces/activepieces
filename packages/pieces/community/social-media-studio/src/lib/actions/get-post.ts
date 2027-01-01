import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getPost = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_post',
  classification: 'READ',
  displayName: 'Get Post',
  description: 'Returns a post with its status, link and failure reason.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get a single post by ID. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Post UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
