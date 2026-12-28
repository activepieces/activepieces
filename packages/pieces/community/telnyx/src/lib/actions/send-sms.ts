import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { telnyxAuth } from '../auth';
import { telnyxRequest } from '../common/client';

export const sendSmsAction = createAction({
  auth: telnyxAuth,
  name: 'send_sms',
  classification: 'WRITE',
  displayName: 'Send SMS',
  description: 'Send a text message from one of your Telnyx numbers.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends an outbound SMS via Telnyx from a sender number/ID to a destination phone number (E.164) with the given message body; optionally scope it to a specific messaging profile. Use to deliver a text message to a recipient. Not idempotent: each call sends a new message, so repeating it sends duplicates.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'numbers',
      display: 'section',
      label: 'Numbers',
      icon: 'send',
      props: ['from', 'to'],
    },
    {
      key: 'message',
      display: 'section',
      label: 'Message',
      icon: 'text',
      props: ['text'],
    },
  ],
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description: 'Your Telnyx number or alphanumeric sender ID.',
      placeholder: '+15551234567',
      width: 'half',
      required: true,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: "Recipient's number in E.164 format.",
      placeholder: '+15557654321',
      width: 'half',
      required: true,
    }),
    text: Property.LongText({
      displayName: 'Message',
      description: 'Long messages are sent as several SMS parts.',
      placeholder: 'Your order has shipped!',
      required: true,
    }),
    messaging_profile_id: Property.ShortText({
      displayName: 'Messaging Profile ID',
      description:
        'Needed when sending from a sender ID. Shown on your messaging profile.',
      required: false,
    }),
  },
  async run(context) {
    const { from, to, text, messaging_profile_id } = context.propsValue;

    return await telnyxRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/messages',
      body: {
        from,
        to,
        text,
        ...(messaging_profile_id ? { messaging_profile_id } : {}),
      },
    });
  },
});
