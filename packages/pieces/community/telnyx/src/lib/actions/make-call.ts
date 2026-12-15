import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { telnyxAuth } from '../auth';
import { telnyxRequest } from '../common/client';

export const makeCallAction = createAction({
  auth: telnyxAuth,
  name: 'make_call',
  classification: 'WRITE',
  displayName: 'Make Call',
  description: 'Place an outbound call through a Call Control Application.',
  audience: 'both',
  aiMetadata: {
    description:
      'Places an outbound voice call via the Telnyx Call Control API from a caller ID (E.164) to a destination number or SIP URI, using a required Call Control Application (connection) ID; can optionally play an audio file (WAV/MP3) on answer and override the webhook destination and ring timeout. Use to dial a recipient programmatically. Not idempotent: each call initiates a new call.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'call',
      display: 'section',
      label: 'Call',
      icon: 'send',
      props: ['connection_id', 'from', 'to'],
    },
    {
      key: 'answer',
      display: 'section',
      label: 'When Answered',
      icon: 'file',
      props: ['audio_url'],
    },
  ],
  props: {
    connection_id: Property.ShortText({
      displayName: 'Connection ID',
      description:
        'The App ID of your Call Control Application in the Telnyx portal.',
      placeholder: '1293384261075731499',
      required: true,
    }),
    from: Property.ShortText({
      displayName: 'From',
      description: 'Caller ID in E.164 format: a Telnyx or verified number.',
      placeholder: '+15551234567',
      width: 'half',
      required: true,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: 'Phone number in E.164 format, or a SIP URI.',
      placeholder: '+15557654321',
      width: 'half',
      required: true,
    }),
    audio_url: Property.ShortText({
      displayName: 'Audio URL',
      description: 'Public WAV or MP3 URL that plays when the call is answered.',
      placeholder: 'https://example.com/greeting.mp3',
      required: false,
    }),
    webhook_url: Property.ShortText({
      displayName: 'Webhook URL',
      description:
        "Send this call's events here instead of your app's webhook URL.",
      placeholder: 'https://example.com/telnyx-events',
      advanced: true,
      required: false,
    }),
    timeout_secs: Property.Number({
      displayName: 'Ring Timeout',
      description: 'Seconds to ring before giving up. Defaults to 30.',
      advanced: true,
      required: false,
      defaultValue: 30,
    }),
  },
  async run(context) {
    const { connection_id, from, to, audio_url, webhook_url, timeout_secs } =
      context.propsValue;

    return await telnyxRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/calls',
      body: {
        connection_id,
        from,
        to,
        ...(audio_url ? { audio_url } : {}),
        ...(webhook_url ? { webhook_url } : {}),
        ...(timeout_secs ? { timeout_secs } : {}),
      },
    });
  },
});
