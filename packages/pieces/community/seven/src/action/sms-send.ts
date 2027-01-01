import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sevenAuth } from '../lib/auth';
import { callSevenApi } from '../common';

export const sendSmsAction = createAction({
  auth: sevenAuth,
  name: 'send-sms',
  classification: 'WRITE',
  displayName: 'Send SMS',
  description: 'Sends an SMS to one or more recipients.',
  audience: 'both',
  aiMetadata: {
    description: 'Sends an SMS text message via the seven gateway to one or more recipient phone numbers. Use to deliver a text notification or alert; supports optional scheduled dispatch (delay), flash SMS, and a custom sender. Each call dispatches a new message, so it is not idempotent — repeating sends another SMS.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'numbers', display: 'section', label: 'Numbers', icon: 'send', props: ['to', 'from'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['text'] },
  ],
  props: {
    to: Property.Array({
      displayName: 'To',
      description: 'Numbers in international format, or seven contact or group names.',
      required: true
    }),
    from: Property.ShortText({
      displayName: 'From',
      description: 'Sender name (up to 11 characters) or number (up to 16 digits).',
      placeholder: 'MyCompany',
      required: false
    }),
    text: Property.LongText({
      displayName: 'Message',
      description: 'Long messages are sent as several SMS parts.',
      placeholder: 'Your order has shipped!',
      required: true
    }),
    delay: Property.DateTime({
      displayName: 'Send At',
      description: 'Leave empty to send right away.',
      advanced: true,
      required: false
    }),
    flash: Property.Checkbox({
      displayName: 'Flash SMS',
      description: "Shows the message straight on the recipient's screen.",
      advanced: true,
      required: false
    }),
  },
  async run(context) {
    const { delay, flash, from, text, to } = context.propsValue;

    const response =  await callSevenApi({
      body: {
        delay: delay ? new Date(delay).toISOString().replace('T', ' ').substring(0, 19) : undefined,
        flash,
        from,
        text,
        to
      },
      method: HttpMethod.POST
    }, 'sms', context.auth.secret_text);

    return response.body;

  }
});
