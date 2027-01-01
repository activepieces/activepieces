import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listAccounts = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_accounts',
  classification: 'SEARCH',
  displayName: 'List Connected Accounts',
  description: 'Returns the connected social accounts.',
  audience: 'both',
  aiMetadata: {
    description:
      'List connected social media accounts. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_accounts',
      values: context.propsValue,
      nullable: [],
      list: 'accounts',
    });
  },
});
