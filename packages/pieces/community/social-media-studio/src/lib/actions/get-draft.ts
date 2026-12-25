import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getDraft = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_draft',
  classification: 'READ',
  displayName: 'Get Draft',
  description: 'Returns a draft by its ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get a single draft by ID. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Draft UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_draft',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
