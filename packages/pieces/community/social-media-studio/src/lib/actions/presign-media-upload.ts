import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const presignMediaUpload = createAction({
  auth: socialMediaStudioAuth,
  name: 'presign_media_upload',
  classification: 'WRITE',
  displayName: 'Reserve Media Upload',
  description:
    'Reserves uploads in the media library and returns signed upload URLs.',
  audience: 'both',
  aiMetadata: {
    description:
      'Reserve image/video library files and return presigned PUT URLs. Upload each file\'s bytes to its uploadUrl with HTTP PUT and a Content-Type header equal to its declared mimetype, within 1 hour. A presigned URL alone is not a completed upload; "Get Media File" with verifyUpload=true reports whether the bytes are stored.',
    idempotent: false,
  },
  props: {
    files: Property.Json({
      displayName: 'Files',
      required: true,
      description: 'Image or video files to upload',
    }),
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      required: false,
      description: 'Optional destination media folder UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'presign_media_upload',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
