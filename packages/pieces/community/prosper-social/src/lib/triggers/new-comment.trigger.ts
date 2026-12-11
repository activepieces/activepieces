import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const newCommentTrigger = prosperSocialWebhookTrigger({
	name: 'new_comment',
	displayName: 'New Comment',
	description: 'Triggers when someone comments on your content.',
	aiDescription: 'Fires once per new comment left on the creator’s Prosper Social content (comment.created).',
	event: 'comment.created',
	sampleData: { event: 'comment.created', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000004', contenu: 'Great article!', auteur: 'alexm', sur: 'article', cible_id: '00000000-0000-0000-0000-000000000002', reponse_a: null, url: 'https://prosper-social.com/p/my-new-article', cree_le: '2026-12-05T10:00:00.000Z' } },
});
