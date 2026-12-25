import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const listDiscordChannels = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_discord_channels',
  classification: 'SEARCH',
  displayName: 'List Discord Channels',
  description: 'Returns the channels a connected Discord bot can post to.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Discord channels available for a bot-mode account. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'Discord account UUID or provider id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_discord_channels',
      values: context.propsValue,
      nullable: [],
      list: 'channels',
    });
  },
});
