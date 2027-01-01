import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const retryPost = createAction({
  auth: socialMediaStudioAuth,
  name: 'retry_post',
  classification: 'WRITE',
  displayName: 'Retry Failed Post',
  description: 'Publishes a failed post again.',
  audience: 'both',
  aiMetadata: {
    description:
      'Retry publishing a failed post: clears the failure, sets the status from FAILED to PENDING and queues it to publish to the social network right away. Only posts in FAILED status are accepted. Snapchat is not supported in this posting connector release.',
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
      tool: 'retry_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
