import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { verdoAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionEscalated = createTrigger({
  auth: verdoAuth,
  name: 'decision_escalated',
  displayName: 'Decision Escalated',
  description:
    'Triggers when a decision escalates — no majority, deadline passed without consensus, or an approver rejected.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.escalated',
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
    event: 'decision.escalated',
    timestamp: '2026-11-30T12:00:00Z',
    data: {
      decision_id: 'abc123',
      title: 'Which vendor should we use?',
      reason: 'No majority reached before deadline.',
      code: 'no_majority',
      respondents: 5,
      deadline: '2026-11-30T12:00:00Z',
      escalated_at: '2026-11-30T12:00:01Z',
      record_url: 'https://verdo.ink/d/abc123',
    },
  },
});
