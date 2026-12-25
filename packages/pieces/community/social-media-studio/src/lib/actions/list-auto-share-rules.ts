import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listAutoShareRules = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_auto_share_rules',
  classification: 'SEARCH',
  displayName: 'List Auto-share Rules',
  description: 'Returns the Auto-share rules of the workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Every Auto-share rule: its source, the accounts it posts to, caption template, draft or auto, filters, on or off, and when its source was last checked.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_auto_share_rules',
      values: context.propsValue,
      nullable: [],
      list: 'rules',
    });
  },
});
