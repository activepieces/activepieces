import { prosperSocialWebhookTrigger } from '../common/webhook-trigger';

export const tipReceivedTrigger = prosperSocialWebhookTrigger({
	name: 'tip_received',
	displayName: 'Tip Received',
	description: 'Triggers when you receive a tip.',
	aiDescription: 'Fires once per tip the creator receives on Prosper Social (tip.received).',
	event: 'tip.received',
	sampleData: { event: 'tip.received', created_at: '2026-12-05T10:00:00.000Z', data: { id: '00000000-0000-0000-0000-000000000005', type: 'tip', montant_cents: 500, net_createur_cents: 460, devise: 'EUR', email: 'reader@example.com', nom: 'Alex Martin', username: 'alexm', contenu_ref: null, recu_le: '2026-12-05T10:00:00.000Z' } },
});
