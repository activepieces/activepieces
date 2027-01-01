import {
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { sarjAuth } from '../auth';
import { sarjWebhook } from '../common/webhook';

export const callEnded = createTrigger({
  auth: sarjAuth,
  name: 'call_ended',
  classification: 'READ',
  displayName: 'Call Ended',
  description: 'Triggers when a Sarj AI call reaches a final status.',
  aiMetadata: {
    description: 'Use this trigger to start a workflow when a Sarj call reaches a final status. Map call_id to Get Call to fetch the available call outcome.',
  },
  props: {
    setup: Property.MarkDown({
      value: [
        'Enable Sarj Webhooks v2 for your account. Copy the webhook URL from this trigger, then open [Sarj Webhooks](https://platform.sarj.ai/webhooks).',
        'Create a Webhooks v2 configuration for the HTTPS URL, select call.ended, and assign it on each scenario’s Call webhooks tab.',
        'Under Authenticate deliveries, select the stored receiver credential with header Authorization and scheme Bearer. Use the same secret as this connection’s Webhook receiver secret.',
        'Retries use the same event_id. Use event_id as the idempotency key when writing to a downstream app.',
        'Remove the scenario webhook assignment in Sarj if you disable this flow.',
      ].join('\n\n'),
    }),
  },
  sampleData: {
    event_type: 'call.ended',
    event_id: '4177cdf7-6c0b-40c3-8eb4-5ea351b53d1a',
    call_id: 'd2d781f9-c305-4286-9bbd-7cda93ca5f31',
    occurred_at: '2026-12-28T12:00:00Z',
    data: { status: 'completed' },
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable({ auth }) {
    if (!auth.props.webhookSecret?.trim()) {
      throw new Error('Set a Webhook receiver secret in the Sarj AI connection.');
    }
  },
  async onDisable() {
    return;
  },
  async run({ auth, payload }) {
    return sarjWebhook.callEndedEvents({
      authorization: payload.headers['authorization'] ?? payload.headers['Authorization'],
      secret: auth.props.webhookSecret,
      body: payload.body,
    });
  },
});
