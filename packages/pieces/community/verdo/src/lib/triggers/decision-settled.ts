import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { verdoAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionSettled = createTrigger({
  auth: verdoAuth,
  name: 'decision_settled',
  displayName: 'Decision Settled',
  description: 'Triggers when a team decision reaches a final outcome.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.settled',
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
    event: 'decision.settled',
    timestamp: '2026-11-30T12:00:00Z',
    data: {
      decision_id: 'abc123',
      title: 'Which vendor should we use?',
      winner: 'Acme Corp',
      method: 'single_choice',
      authority_mode: 'majority',
      respondents: 5,
      deadline: '2026-12-01T12:00:00Z',
      settled_at: '2026-11-30T11:30:00Z',
      record_url: 'https://verdo.ink/d/abc123',
    },
  },
});
