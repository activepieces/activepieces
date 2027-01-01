import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listDrafts = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_drafts',
  classification: 'SEARCH',
  displayName: 'List Drafts',
  description: 'Returns the drafts of the workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'List draft posts in your workspace. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    page: Property.Number({
      displayName: 'Page',
      required: false,
      description: 'Page number (default: 1)',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Items per page (max 100, default: 20)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_drafts',
      values: context.propsValue,
      nullable: [],
      list: 'drafts',
    });
  },
});
