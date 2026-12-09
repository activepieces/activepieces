import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { mattermostAuth } from '../auth';
import { mattermostClient } from '../common/client';
import { mattermostSendMessageOutputSchema } from '../output-schemas';

export const sendMessageAction = createAction({
  auth: mattermostAuth,
  name: 'send_message',
  outputSchema: mattermostSendMessageOutputSchema,
  classification: 'WRITE',
  displayName: 'Send Message',
  description: 'Send a message to a Mattermost channel',
  audience: 'human',
  props: {
    bot_membership_info: Property.MarkDown({
      value: 'The bot must be a member of the channel to post in it.',
      variant: MarkdownVariant.INFO,
    }),
    channel_id: Property.ShortText({
      displayName: 'Channel ID',
      description:
        "In Mattermost, open the channel's View Info panel to copy its ID.",
      placeholder: 'e.g. 4xp9fdt77pncbef59f4k1qe83o',
      required: true,
    }),
    text: Property.LongText({
      displayName: 'Message',
      description: 'Supports Markdown formatting and @mentions.',
      placeholder: 'Deploy finished for build #42',
      required: true,
    }),
  },
  async run(context) {
    try {
      return await mattermostClient.send<unknown>({
        auth: context.auth,
        method: HttpMethod.POST,
        path: '/posts',
        body: {
          channel_id: context.propsValue.channel_id,
          message: context.propsValue.text,
        },
      });
    } catch (e) {
      if (e instanceof HttpError && e.response.status === 403) {
        throw new Error(
          'Please make sure you have the correct bot token and channel ID.'
        );
      }
      throw e;
    }
  },
});
