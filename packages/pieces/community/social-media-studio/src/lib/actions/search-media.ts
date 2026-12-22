import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const searchMedia = createAction({
  auth: socialMediaStudioAuth,
  name: 'search_media',
  classification: 'SEARCH',
  displayName: 'Search Media Files',
  description: 'Searches the media library by file name.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search media files by name. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      required: true,
      description: 'Search query for file name',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'search_media',
      values: context.propsValue,
      nullable: [],
      list: 'files',
    });
  },
});
