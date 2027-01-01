import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getAutoShareSourceOptions = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_auto_share_source_options',
  classification: 'READ',
  displayName: 'Get Auto-share Source Options',
  description:
    'Returns the filters a source offers, such as WordPress categories or Notion databases.',
  audience: 'both',
  aiMetadata: {
    description:
      'The choices a rule on this source can use: WordPress content types, categories and tags; Webflow collections; Notion databases with their checkbox properties; ClickUp lists with their statuses; Shopify triggers and order milestones. Reads the source live.',
    idempotent: true,
  },
  props: {
    sourceId: Property.ShortText({
      displayName: 'Source ID',
      required: true,
      description: 'Source id from "List Auto-share Sources"',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_auto_share_source_options',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
