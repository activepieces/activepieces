import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deleteAutoShareRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_auto_share_rule',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Auto-share Rule',
  description: 'Deletes an Auto-share rule.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete an Auto-share rule and its item history. Posts it already made stay. The source stays connected.',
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
      tool: 'delete_auto_share_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
