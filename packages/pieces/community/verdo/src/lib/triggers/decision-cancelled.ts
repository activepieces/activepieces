import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { verdoAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionCancelled = createTrigger({
  auth: verdoAuth,
  name: 'decision_cancelled',
  displayName: 'Decision Cancelled',
  description: 'Triggers when a decision is cancelled by its owner.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.cancelled',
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
    event: 'decision.cancelled',
    timestamp: '2026-11-30T12:00:00Z',
    data: {
      decision_id: 'abc123',
      title: 'Which vendor should we use?',
      cancelled_at: '2026-11-30T11:00:00Z',
      reason: 'No longer needed.',
      record_url: 'https://verdo.ink/d/abc123',
    },
  },
});
