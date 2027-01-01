import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getAutoShareRuleItems = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_auto_share_rule_items',
  classification: 'SEARCH',
  displayName: 'List Auto-share Items',
  description: 'Returns what an Auto-share rule shared or will share.',
  audience: 'both',
  aiMetadata: {
    description:
      'What a rule picked up, newest first: each source item\'s title and link, and whether it was shared, saved as a draft or failed (with the error). A shared item\'s postId opens with "Get Post".',
    idempotent: true,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Auto-share rule id',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'How many items (default 20)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_auto_share_rule_items',
      values: context.propsValue,
      nullable: [],
      list: 'items',
    });
  },
});
