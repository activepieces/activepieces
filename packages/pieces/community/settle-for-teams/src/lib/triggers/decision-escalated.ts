import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { settleTeamsAuth } from '../auth';
import { subscribeWebhook, unsubscribeWebhook } from '../common/webhook';

export const decisionEscalated = createTrigger({
  auth: settleTeamsAuth,
  name: 'decision_escalated',
  displayName: 'Decision Escalated',
  description:
    'Triggers when a sign-off request escalates — no majority, deadline passed, or the approver rejected the request.',
  type: TriggerStrategy.WEBHOOK,
  props: {},
  async onEnable(context) {
    const res = await subscribeWebhook({
      auth: context.auth as string,
      event: 'decision.escalated',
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
    event: 'decision.escalated',
    timestamp: '2026-11-30T12:00:00Z',
    data: {
      id: 'XK9m2',
      question: 'Approve the final deliverable?',
      reason: 'The approver rejected it: Scope changes needed.',
      code: 'approver_rejected',
      respondents: 3,
      deadline: '2026-11-30T12:00:00Z',
      escalated_at: '2026-11-30T12:00:01Z',
      record_url: 'https://settle.ink/d/XK9m2',
    },
  },
});
