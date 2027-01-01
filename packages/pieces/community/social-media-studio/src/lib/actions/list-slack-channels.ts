import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const listSlackChannels = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_slack_channels',
  classification: 'SEARCH',
  displayName: 'List Slack Channels',
  description: 'Returns the channels of a connected Slack workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Slack channels for a connected workspace. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'Slack account UUID or provider id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_slack_channels',
      values: context.propsValue,
      nullable: [],
      list: 'channels',
    });
  },
});
