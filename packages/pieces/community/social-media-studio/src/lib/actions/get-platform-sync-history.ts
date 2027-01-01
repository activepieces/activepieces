import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getPlatformSyncHistory = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_platform_sync_history',
  classification: 'SEARCH',
  displayName: 'List Platform Sync History',
  description:
    'Returns the posts that Platform Sync detected and the copies it made.',
  audience: 'both',
  aiMetadata: {
    description:
      "Native posts Platform Sync detected, newest first, each with its copies: destination, status (pending, dispatching, queued = a post was created, awaiting_review = saved as a draft, failed, skipped, cancelled), the reason when one failed or was skipped, and the copy's post or draft id with that post's own publish status. 20 per page.",
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description: 'Only posts detected on this source account',
    }),
    page: Property.Number({
      displayName: 'Page',
      required: false,
      description: 'Page number (default 1)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_platform_sync_history',
      values: context.propsValue,
      nullable: [],
      list: 'items',
    });
  },
});
