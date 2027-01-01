import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const setAutoShareRuleEnabled = createAction({
  auth: socialMediaStudioAuth,
  name: 'set_auto_share_rule_enabled',
  classification: 'WRITE',
  displayName: 'Turn Auto-share Rule On or Off',
  description: 'Turns an Auto-share rule on or off.',
  audience: 'both',
  aiMetadata: {
    description:
      'Turn an Auto-share rule on (enabled true) or off (false). Items published while a rule is off are not shared after it is turned back on.',
    idempotent: true,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Auto-share rule id',
    }),
    enabled: Property.Checkbox({
      displayName: 'Enabled',
      required: true,
      description: 'true = on, false = off',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'set_auto_share_rule_enabled',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
