import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const postPublishedTrigger = prosperSocialWebhookTrigger({
	name: 'post_published',
	displayName: 'Post Published',
	description: 'Triggers when you publish a post.',
	aiDescription: 'Fires once per post the creator publishes on Prosper Social (post.published).',
	event: 'post.published',
	sampleData: { event: 'post.published', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000003', contenu: 'Hello from Prosper Social!', image: null, lien: null, audience: 'public', communaute_id: null, publie_le: '2026-12-05T10:00:00.000Z', url: 'https://prosper-social.com/post/00000000-0000-0000-0000-000000000003' } },
});
