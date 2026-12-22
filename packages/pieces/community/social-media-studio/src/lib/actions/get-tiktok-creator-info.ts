import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const getTiktokCreatorInfo = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_tiktok_creator_info',
  classification: 'READ',
  displayName: 'Get TikTok Creator Info',
  description:
    'Returns the privacy levels and the comment, duet and stitch settings TikTok allows.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get TikTok creator/account info for a connected account: the privacy levels the creator may use (privacyLevelOptions / privacy_level_options), requiresPrivacyLevel (always true, because TikTok rejects a post without a privacy level and only the creator may choose it), and comment_disabled, duet_disabled and stitch_disabled, which mean the creator turned that interaction off for the whole account so the matching option is forced off.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'TikTok account UUID or provider id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_tiktok_creator_info',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
