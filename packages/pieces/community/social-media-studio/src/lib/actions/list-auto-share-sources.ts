import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listAutoShareSources = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_auto_share_sources',
  classification: 'SEARCH',
  displayName: 'List Auto-share Sources',
  description:
    'Returns the connected sources: websites, blogs, newsletters and apps.',
  audience: 'both',
  aiMetadata: {
    description:
      'Auto-share turns new items from a connected website, store or workspace app into social posts. Lists the sources connected to this workspace (WordPress, Webflow, Wix, Shopify, Notion, HubSpot, Mailchimp, Brevo, ClickUp, Pipedrive) with their id, platform, name and whether they need a reconnect. Sources are connected in the app (https://app.so-me.studio/auto-share); this tool cannot connect one.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_auto_share_sources',
      values: context.propsValue,
      nullable: [],
      list: 'sources',
    });
  },
});
