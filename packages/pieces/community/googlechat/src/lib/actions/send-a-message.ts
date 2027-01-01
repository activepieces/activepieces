import { createAction, Property } from '@activepieces/pieces-framework';
import { propsValidation } from '@activepieces/pieces-common';
import { googleChatApiAuth, googleChatCommon } from '../common';
import { allSpacesDropdown, peoplesDropdown, threadsDropdown } from '../common/props';
import { googleChatAPIService } from '../common/requests';

export const sendAMessage = createAction({
  auth: googleChatApiAuth,
  name: 'sendAMessage',
  classification: 'WRITE',
  displayName: 'Send a Message',
  description: 'Send a message to a space or direct conversation.',
  audience: 'both',
  aiMetadata: {
    description: 'Posts a new message to a Google Chat space or direct conversation. Reply within a thread by supplying a thread. Sending to a specific person privately is not available with this connection, because Google requires app authentication. Use to push a notification or chat reply. Each call posts a new message, so repeated calls create duplicates; a custom message ID must be new for each message because a repeated ID fails.',
    idempotent: false,
  },
  props: {
    spaceId: allSpacesDropdown({ refreshers: ['auth'], required: true }),
    text: Property.LongText({
      displayName: 'Message',
      description: 'Format with *bold* and _italic_. Mention someone with <users/ID>.',
      placeholder: 'Hi team, the weekly report is ready.',
      required: true,
    }),
    thread: threadsDropdown({ refreshers: ['auth', 'spaceId'], required: false }),
    messageReplyOption: Property.StaticDropdown({
      displayName: 'Reply Behavior',
      description: 'Named spaces only, with a thread. Empty: reply or start new thread.',
      required: false,
      options: {
        options: [
          {
            label: 'Reply or start new thread',
            value: 'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD',
          },
          {
            label: 'Reply only (fail if thread not found)',
            value: 'REPLY_MESSAGE_OR_FAIL',
          },
        ],
      },
    }),
    customMessageId: Property.ShortText({
      displayName: 'Custom Message ID',
      description: 'Must be new for every message; a repeated ID fails. Use a-z, 0-9, -.',
      placeholder: 'order-1042',
      required: false,
      advanced: true,
    }),
    isPrivate: Property.Checkbox({
      displayName: 'Send as Private Message',
      description: 'Needs a recipient. Google allows it only for Chat app sign-ins.',
      required: false,
      advanced: true,
    }),
    privateMessageViewer: peoplesDropdown({
      refreshers: ['auth'],
      displayName: 'Private Message Recipient',
      description: 'Used with a private message. Empty: the message is not sent.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'message',
      display: 'section',
      label: 'New message',
      icon: 'send',
      props: ['spaceId', 'text'],
    },
    {
      key: 'reply',
      display: 'section',
      label: 'Reply in a thread',
      icon: 'reply',
      props: ['thread', 'messageReplyOption'],
    },
  ],
  async run({ auth, propsValue }) {
    await propsValidation.validateZod(propsValue, googleChatCommon.sendMessageSchema);

    const { spaceId, text, thread, messageReplyOption, customMessageId, isPrivate, privateMessageViewer } = propsValue;

    const response = await googleChatAPIService.sendMessage({
      accessToken: auth.access_token,
      spaceId: spaceId as string,
      text,
      thread,
      messageReplyOption,
      customMessageId,
      isPrivate,
      privateMessageViewer,
    });

    return response;
  },
});
