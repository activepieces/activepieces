import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const convertDraft = createAction({
  auth: socialMediaStudioAuth,
  name: 'convert_draft',
  classification: 'WRITE',
  displayName: 'Publish or Schedule a Draft',
  description:
    'Turns a draft into a post that publishes now or at a future time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Publish or schedule a draft with its saved media. Omitting scheduledAt publishes immediately. The draft is deleted once the post is created. The draft needs text, socialMedia and postType. A TikTok draft is rejected when neither the draft nor the tiktok argument carries a privacy level. A draft missing the required metadata of its platform (a DEV_TO draft without metaData.devToTitle) is rejected too; set it with "Update Draft" first.',
    idempotent: false,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Draft UUID',
    }),
    scheduledAt: Property.DateTime({
      displayName: 'Scheduled At',
      required: false,
      description: 'ISO date for scheduling (optional, must be future)',
    }),
    fileIds: Property.Array({
      displayName: 'File IDs',
      required: false,
      description:
        'Ordered media library file IDs from "Reserve Media Upload" or "List Media Files". Upload the actual bytes with HTTP PUT first. Use a matching postType. On update, replaces all attachments; [] clears them.',
    }),
    tiktok: Property.Json({
      displayName: 'TikTok',
      required: false,
      description:
        'TikTok only: the publishing options TikTok requires. TikTok rejects a post that has no privacy level, so this object is required on every TikTok post. privacyLevel is limited to the values "Get TikTok Creator Info" returns in privacy_level_options for the account (a private account cannot use PUBLIC_TO_EVERYONE). Duet and stitch default to on. Any non-TikTok target rejects this field with an error.',
    }),
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: false,
      description: 'Target social account UUID or platform account ID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'convert_draft',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
