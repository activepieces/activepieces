import {
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { telnyxAuth } from '../auth';

export const messageReceivedTrigger = createTrigger({
  auth: telnyxAuth,
  name: 'message_received',
  classification: 'READ',
  displayName: 'Message Received',
  description:
    'Triggers when one of your Telnyx numbers receives a message.',
  aiMetadata: {
    description:
      'Fires when Telnyx delivers an inbound message via its message.received webhook, representing an incoming SMS/MMS received on a configured messaging profile. Requires manually configuring the Telnyx messaging webhook (v2) to the given URL; events for other event types are ignored.',
  },
  props: {
    webhook_instructions: Property.MarkDown({
      value: `
Telnyx does not register this webhook for you. In the Telnyx portal:

1. Open the messaging profile your number uses.
2. Set its inbound webhook URL to:

\`\`\`text
{{webhookUrl}}
\`\`\`

3. Set the webhook API version to **v2**.

Only **message.received** events start the flow; other events are ignored.
      `,
    }),
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: {
    event_type: 'message.received',
    id: 'b301ed3f-1490-491f-995f-6e64e69674d4',
    occurred_at: '2024-01-15T20:16:07.588+00:00',
    payload: {
      completed_at: null,
      cost: { amount: '0.0000', currency: 'USD' },
      direction: 'inbound',
      encoding: 'GSM-7',
      errors: [],
      from: {
        carrier: 'T-Mobile USA',
        line_type: 'long_code',
        phone_number: '+13125550001',
      },
      id: '84cca175-9755-4859-b67f-4730d7f58aa3',
      media: [],
      messaging_profile_id: '740572b6-099c-44a1-89b9-6c92163bc68d',
      organization_id: '47a530f8-4362-4526-829b-bcee17fd9f7a',
      parts: 1,
      received_at: '2024-01-15T20:16:07.503+00:00',
      record_type: 'message',
      sent_at: null,
      tags: [],
      text: 'Hello from Telnyx!',
      to: [
        {
          carrier: 'Telnyx',
          line_type: 'Wireless',
          phone_number: '+17735550002',
          status: 'webhook_delivered',
        },
      ],
      type: 'SMS',
      valid_until: null,
      webhook_failover_url: null,
      webhook_url: 'https://example.com/webhooks',
    },
    record_type: 'event',
  },
  async onEnable() {
    // Manual webhook setup in Telnyx portal.
  },
  async onDisable() {
    // Manual webhook setup in Telnyx portal.
  },
  async run(context) {
    const body = context.payload.body as { data?: { event_type?: string } };
    if (body?.data?.event_type !== 'message.received') {
      return [];
    }
    return [body.data];
  },
});
