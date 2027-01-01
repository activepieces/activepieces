import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const resumePlatformSyncRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'resume_platform_sync_rule',
  classification: 'WRITE',
  displayName: 'Resume Platform Sync Rule',
  description: 'Starts a paused Platform Sync rule again.',
  audience: 'both',
  aiMetadata: {
    description:
      'Resume a paused Platform Sync rule. It starts from now: posts published while it was paused are not copied.',
    idempotent: true,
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
      tool: 'resume_platform_sync_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
