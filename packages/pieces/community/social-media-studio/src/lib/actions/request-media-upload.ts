import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const requestMediaUpload = createAction({
  auth: socialMediaStudioAuth,
  name: 'request_media_upload',
  classification: 'WRITE',
  displayName: 'Create Media Upload Link',
  description:
    'Returns a link where anyone with it can upload up to 20 files to the media library within an hour.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a link the user opens to upload image/video files from their own browser into the media library. Use it when you cannot send file bytes yourself: your environment cannot reach the "Reserve Media Upload" host, or the file is only in the user\'s chat or device.',
    idempotent: false,
  },
  props: {
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      required: false,
      description: 'Optional destination media folder UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'request_media_upload',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
