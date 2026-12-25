import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listSavedReplies = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_saved_replies',
  classification: 'SEARCH',
  displayName: 'List Saved Replies',
  description: 'Returns the saved replies of the workspace.',
  audience: 'both',
  aiMetadata: {
    description: 'List saved reply templates',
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
      tool: 'list_saved_replies',
      values: context.propsValue,
      nullable: [],
      list: 'replies',
    });
  },
});
