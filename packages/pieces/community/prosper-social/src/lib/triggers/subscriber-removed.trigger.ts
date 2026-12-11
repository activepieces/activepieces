import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const subscriberRemovedTrigger = prosperSocialWebhookTrigger({
	name: 'subscriber_removed',
	displayName: 'Subscriber Removed',
	description: 'Triggers when someone unsubscribes.',
	aiDescription: 'Fires once per subscriber who leaves the creator’s Prosper Social audience (subscriber.deleted).',
	event: 'subscriber.deleted',
	sampleData: { event: 'subscriber.deleted', created_at: '2026-12-05T10:00:00.000Z', data: { email: 'reader@example.com', nom: 'Alex Martin', username: 'alexm', type: 'free', abonne_depuis: '2026-09-01T08:30:00.000Z', parti_le: '2026-12-05T10:00:00.000Z' } },
});
