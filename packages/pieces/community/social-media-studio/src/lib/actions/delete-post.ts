import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deletePost = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_post',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Post',
  description: 'Deletes a post. A published post stays on the platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete a post from Social media studio: removes the post record and cancels any queued publication. This cannot be undone. A post that was already published stays live on the social network; this tool does not delete it there. Snapchat is not supported in this posting connector release.',
    idempotent: false,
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
      tool: 'delete_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
