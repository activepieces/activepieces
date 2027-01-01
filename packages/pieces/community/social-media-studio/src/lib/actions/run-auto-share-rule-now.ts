import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const runAutoShareRuleNow = createAction({
  auth: socialMediaStudioAuth,
  name: 'run_auto_share_rule_now',
  classification: 'WRITE',
  displayName: 'Run Auto-share Rule Now',
  description: 'Checks the source of a rule now instead of at its next poll.',
  audience: 'both',
  aiMetadata: {
    description:
      "Check a rule's source now instead of waiting for the next check (about every 10 minutes). The rule must be on. New items are shared, or saved as drafts, by the rule's own settings.",
    idempotent: false,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Auto-share rule id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'run_auto_share_rule_now',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
