import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sevenAuth } from '../lib/auth';
import { callSevenApi } from '../common';

export const sendVoiceCallAction = createAction({
  auth: sevenAuth,
  name: 'send-voice-call',
  classification: 'WRITE',
  displayName: 'Send Voice Call',
  description: 'Calls one or more numbers and reads a message aloud.',
  audience: 'both',
  aiMetadata: {
    description: 'Places an automated Text-To-Speech voice call via the seven gateway to one or more recipient numbers, reading out the provided message text. Use to deliver a spoken notification rather than a text message; an optional custom sender can be set. Each call initiates a new outbound call, so it is not idempotent.',
    idempotent: false,
  },
  props: {
    to: Property.ShortText({
      description: 'One or more numbers, separated by commas.',
      displayName: 'To',
      placeholder: '+49176123456789',
      required: true
    }),
    from: Property.ShortText({
      displayName: 'From',
      description: 'Caller ID: a verified sender or a number booked with seven.',
      placeholder: '+4930123456789',
      required: false
    }),
    text: Property.LongText({
      displayName: 'Message',
      description: 'Read aloud to the recipient. Plain text or SSML.',
      required: true
    }),

  },
  async run(context) {
    const { from, text, to } = context.propsValue;

    const response= await callSevenApi({
      body: {
        from,
        text,
        to
      },
      method: HttpMethod.POST
    }, 'voice', context.auth.secret_text);

    return response.body;

  }
});
