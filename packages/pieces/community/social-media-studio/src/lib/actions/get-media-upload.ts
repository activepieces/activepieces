import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getMediaUpload = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_media_upload',
  classification: 'READ',
  displayName: 'Get Media Upload Link',
  description: 'Returns the files that were uploaded through an upload link.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the files the user uploaded through a "Create Media Upload Link" link; uploaded is true once the bytes are stored. Use those fileIds in "Create Post", "Create Draft" or "Check Media Compatibility". Files the user added in the media library instead are found with "List Media Files" or "Search Media Files". Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    requestId: Property.ShortText({
      displayName: 'Request ID',
      required: true,
      description: 'requestId returned by "Create Media Upload Link"',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_media_upload',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
