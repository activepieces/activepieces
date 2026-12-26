import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { ProsperItem, prosperRequest } from './client';

const STORE_KEY = 'prosper_social_webhook_id';

/**
 * Builds a webhook trigger for one Prosper Social event. The webhook is registered
 * when the flow is turned on and deleted when it is turned off.
 */
export function prosperSocialWebhookTrigger({
	name,
	displayName,
	description,
	aiDescription,
	event,
	sampleData,
}: {
	name: string;
	displayName: string;
	description: string;
	aiDescription: string;
	event: string;
	sampleData: Record<string, unknown>;
}) {
	return createTrigger({
		auth: prosperSocialAuth,
		name,
		classification: 'READ',
		displayName,
		description,
		aiMetadata: { description: aiDescription },
		props: {},
		sampleData,
		type: TriggerStrategy.WEBHOOK,
		async onEnable(context) {
			const response = await prosperRequest<ProsperItem<{ id: string }>>({
				auth: context.auth,
				method: HttpMethod.POST,
				path: '/webhooks',
				body: { url: context.webhookUrl, events: [event] },
			});
			await context.store.put(STORE_KEY, response.data.id);
		},
		async onDisable(context) {
			const webhookId = await context.store.get<string>(STORE_KEY);
			if (webhookId) {
				try {
					await prosperRequest<unknown>({
						auth: context.auth,
						method: HttpMethod.DELETE,
						path: `/webhooks/${encodeURIComponent(webhookId)}`,
					});
				} catch {
					// Already deleted in Prosper Social: nothing left to clean up.
				}
				await context.store.delete(STORE_KEY);
			}
		},
		async run(context) {
			const body = context.payload.body;
			const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : { data: body };
			return [{ event: context.payload.headers['prosper-event'] ?? event, ...fields }];
		},
	});
}
