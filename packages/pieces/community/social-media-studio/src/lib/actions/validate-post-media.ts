import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const validatePostMedia = createAction({
  auth: socialMediaStudioAuth,
  name: 'validate_post_media',
  classification: 'READ',
  displayName: 'Check Media Compatibility',
  description:
    'Checks images and videos against the rules of every destination before publishing.',
  audience: 'both',
  aiMetadata: {
    description:
      'Pre-flight check for media that was generated, edited or picked outside the library. The result starts with `summary`: one plain sentence per definite problem (for example "X takes videos up to 20 minutes; this one is 52 minutes. Trim it or leave X out."); relay those to the user as they are. "Create Post", "Schedule Post", "Update Post" and "Publish or Schedule a Draft" run the same check at create time and refuse the same problems.',
    idempotent: true,
  },
  props: {
    targets: Property.Json({ displayName: 'Targets', required: true }),
    fileIds: Property.Array({
      displayName: 'File IDs',
      required: false,
      description:
        'Ordered media library file IDs from "Reserve Media Upload" or "List Media Files". Upload the actual bytes with HTTP PUT first. Use a matching postType. On update, replaces all attachments; [] clears them.',
    }),
    files: Property.Json({
      displayName: 'Files',
      required: false,
      description:
        'Local file metadata for a check BEFORE uploading. Supply this OR fileIds, never both. Empty array checks a text post. Include the measured width, height, duration, codec and frame rate when known — every omitted property becomes a needs_review warning instead of a pass.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'validate_post_media',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
