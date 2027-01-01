import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const resubmitPost = createAction({
  auth: socialMediaStudioAuth,
  name: 'resubmit_post',
  classification: 'WRITE',
  displayName: 'Resubmit Post',
  description: 'Sends a rejected post back for review.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a rejected post back for approval after fixing it. Only the team member who submitted the post can resubmit it.',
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
      tool: 'resubmit_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
