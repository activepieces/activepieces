import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const newSubscriberTrigger = prosperSocialWebhookTrigger({
	name: 'new_subscriber',
	displayName: 'New Subscriber',
	description: 'Triggers when someone subscribes to you.',
	aiDescription: 'Fires once per new subscriber added to the creator’s Prosper Social audience (subscriber.created).',
	event: 'subscriber.created',
	sampleData: { event: 'subscriber.created', created_at: '2026-12-05T10:00:00.000Z', data: { email: 'reader@example.com', nom: 'Alex Martin', username: 'alexm', type: 'free', source: 'direct', depuis: '2026-12-05T10:00:00.000Z' } },
});
