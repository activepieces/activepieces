import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listMediaFolders = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_media_folders',
  classification: 'SEARCH',
  displayName: 'List Media Folders',
  description: 'Returns the folders of the media library.',
  audience: 'both',
  aiMetadata: {
    description:
      'List media folders in the library. Snapchat is not supported in this posting connector release.',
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
      tool: 'list_media_folders',
      values: context.propsValue,
      nullable: [],
      list: 'folders',
    });
  },
});
