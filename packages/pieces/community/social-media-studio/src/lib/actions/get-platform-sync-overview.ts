import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getPlatformSyncOverview = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_platform_sync_overview',
  classification: 'READ',
  displayName: 'Get Platform Sync Overview',
  description:
    'Returns the Platform Sync rules and which accounts can be sources and destinations.',
  audience: 'both',
  aiMetadata: {
    description:
      'Platform Sync copies posts that are published natively on one connected account (in the Facebook, Instagram, LinkedIn, X or Threads app, not through Social media studio) to other connected accounts. Returns every sync rule, each connected account with whether it can be a source or a destination (and why not), its detection health (ok, reconnect, error), and how often sources are checked.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_platform_sync_overview',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
