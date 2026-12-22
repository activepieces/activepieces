import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deletePlatformSyncRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_platform_sync_rule',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Platform Sync Rule',
  description: 'Deletes a Platform Sync rule.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete a Platform Sync rule. Copies it has not sent yet are cancelled; copies already published stay on the platforms.',
    idempotent: false,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Platform Sync rule id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'delete_platform_sync_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
