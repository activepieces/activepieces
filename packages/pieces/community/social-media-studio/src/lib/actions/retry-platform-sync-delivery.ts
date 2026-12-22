import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const retryPlatformSyncDelivery = createAction({
  auth: socialMediaStudioAuth,
  name: 'retry_platform_sync_delivery',
  classification: 'WRITE',
  displayName: 'Retry Platform Sync Copy',
  description: 'Tries a failed copy again.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send again a copy that failed or was skipped (a delivery id from "List Platform Sync History"). A copy that was created as a post and then failed to publish is retried with "Retry Failed Post" on its postId instead.',
    idempotent: false,
  },
  props: {
    deliveryId: Property.ShortText({
      displayName: 'Delivery ID',
      required: true,
      description: 'Delivery (copy) id from "List Platform Sync History"',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'retry_platform_sync_delivery',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
