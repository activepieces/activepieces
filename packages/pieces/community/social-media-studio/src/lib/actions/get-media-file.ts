import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getMediaFile = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_media_file',
  classification: 'READ',
  displayName: 'Get Media File',
  description: 'Returns a file of the media library.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get a media file by ID. With verifyUpload=true, also checks that the uploaded image/video exists in storage with its declared type and size. Read-only: does not change the file. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'File UUID',
    }),
    verifyUpload: Property.Checkbox({
      displayName: 'Verify Upload',
      required: false,
      description: 'Check uploaded object type and size (default false)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_media_file',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
