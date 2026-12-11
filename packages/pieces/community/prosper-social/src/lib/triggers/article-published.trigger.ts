import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const articlePublishedTrigger = prosperSocialWebhookTrigger({
	name: 'article_published',
	displayName: 'Article Published',
	description: 'Triggers when you publish an article.',
	aiDescription: 'Fires once per article the creator publishes on Prosper Social (article.published).',
	event: 'article.published',
	sampleData: { event: 'article.published', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000002', titre: 'My new article', resume: 'A short summary of the article.', couverture: null, premium: false, visibilite: 'public', publie_le: '2026-12-05T10:00:00.000Z', url: 'https://prosper-social.com/p/my-new-article' } },
});
