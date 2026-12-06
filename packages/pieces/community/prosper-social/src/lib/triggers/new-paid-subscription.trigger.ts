import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const newPaidSubscriptionTrigger = prosperSocialWebhookTrigger({
	name: 'new_paid_subscription',
	displayName: 'New Paid Subscription',
	description: 'Triggers when someone starts a paid subscription.',
	aiDescription: 'Fires once per paid subscription started with the creator on Prosper Social (paid_subscription.created).',
	event: 'paid_subscription.created',
	sampleData: { event: 'paid_subscription.created', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000001', email: 'reader@example.com', nom: 'Alex Martin', username: 'alexm', prix_cents: 500, statut: 'active', fin_periode: '2027-01-05T10:00:00.000Z', resiliation_programmee: false } },
});
