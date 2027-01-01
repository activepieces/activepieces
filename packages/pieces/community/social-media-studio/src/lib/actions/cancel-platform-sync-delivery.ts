import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const cancelPlatformSyncDelivery = createAction({
  auth: socialMediaStudioAuth,
  name: 'cancel_platform_sync_delivery',
  classification: 'DESTRUCTIVE',
  displayName: 'Cancel Platform Sync Copy',
  description: 'Cancels a copy that has not been published.',
  audience: 'both',
  aiMetadata: {
    description:
      "Cancel a copy that is still waiting to be sent (status pending, for example during the rule's delay).",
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
      tool: 'cancel_platform_sync_delivery',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
