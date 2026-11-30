import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { verdoAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionRejected = createTrigger({
  auth: verdoAuth,
  name: 'decision_rejected',
  displayName: 'Decision Rejected',
  description:
    'Triggers when an approver rejects a decision.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.rejected',
      webhookUrl: context.webhookUrl,
    });
    await context.store.put('subscriptionId', res.subscription_id);
  },
  async onDisable(context) {
    const subscriptionId = await context.store.get<string>('subscriptionId');
    if (subscriptionId) {
      await unsubscribeWebhook({
        auth: context.auth as string,
        subscriptionId,
      });
    }
  },
  async run(context) {
    return [context.payload.body];
  },
  sampleData: {
    event: 'decision.rejected',
    timestamp: '2026-11-30T12:00:00Z',
    data: {
      decision_id: 'abc123',
      title: 'Approve the Q4 budget?',
      reason: 'The approver rejected it: Numbers need revision.',
      code: 'approver_rejected',
      record_url: 'https://verdo.ink/d/abc123',
    },
  },
});
