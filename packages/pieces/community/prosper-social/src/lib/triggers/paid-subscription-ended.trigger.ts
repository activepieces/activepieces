import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const paidSubscriptionEndedTrigger = prosperSocialWebhookTrigger({
	name: 'paid_subscription_ended',
	displayName: 'Paid Subscription Ended',
	description: 'Triggers when a paid subscription ends.',
	aiDescription: 'Fires once per paid subscription that ends with the creator on Prosper Social (paid_subscription.ended).',
	event: 'paid_subscription.ended',
	sampleData: { event: 'paid_subscription.ended', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000001', email: 'reader@example.com', nom: 'Alex Martin', username: 'alexm', prix_cents: 500, statut: 'canceled', fin_periode: '2026-12-05T10:00:00.000Z', resiliation_programmee: true } },
});
