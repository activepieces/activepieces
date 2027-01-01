import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listMedia = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_media',
  classification: 'SEARCH',
  displayName: 'List Media Files',
  description: 'Returns the files of the media library.',
  audience: 'both',
  aiMetadata: {
    description:
      'List media files in your library. Snapchat is not supported in this posting connector release.',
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
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      required: false,
      description: 'Filter by folder ID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_media',
      values: context.propsValue,
      nullable: [],
      list: 'files',
    });
  },
});
