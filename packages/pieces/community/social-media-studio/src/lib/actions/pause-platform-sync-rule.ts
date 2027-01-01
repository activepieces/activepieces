import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const pausePlatformSyncRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'pause_platform_sync_rule',
  classification: 'WRITE',
  displayName: 'Pause Platform Sync Rule',
  description: 'Stops a Platform Sync rule from copying posts.',
  audience: 'both',
  aiMetadata: {
    description:
      'Pause a Platform Sync rule: it copies nothing new, and copies it has not sent yet are cancelled. Posts made while it is paused are not copied after it is resumed.',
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
      tool: 'pause_platform_sync_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
