import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { settleTeamsAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionSettled = createTrigger({
  auth: settleTeamsAuth,
  name: 'decision_settled',
  displayName: 'Decision Settled',
  description:
    'Triggers when a sign-off request reaches a final outcome — approved by stakeholders or by the designated approver.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.settled',
      webhookUrl: context.webhookUrl,
    });
    await context.store.put('subscriptionId', res.id);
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
      id: 'XK9m2',
      question: 'Approve the final deliverable?',
      winner: 'Yes, approved',
      rule: 'majority',
      respondents: 3,
      deadline: '2026-12-01T12:00:00Z',
      settled_at: '2026-11-30T11:30:00Z',
      record_url: 'https://settle.ink/d/XK9m2',
    },
  },
});
