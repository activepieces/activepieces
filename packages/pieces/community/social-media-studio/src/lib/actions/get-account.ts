import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getAccount = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_account',
  classification: 'READ',
  displayName: 'Get Account',
  description: 'Returns a connected social account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get details of a connected social account. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Account UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_account',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
