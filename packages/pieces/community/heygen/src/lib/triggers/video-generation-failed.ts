import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { heygenAuth } from '../common/auth';
import { heygenWebhooks } from '../common/webhooks';

const TRIGGER_KEY = 'video_generation_failed_trigger';

export const videoGenerationFailedTrigger = createTrigger({
	auth: heygenAuth,
	name: 'video_generation_failed',
	classification: 'READ',
	displayName: 'New Avatar Video Event (Fail)',
	description: 'Triggers when a video generation process fails.',
	aiMetadata: {
		description: 'Fires when an avatar video generation fails (HeyGen avatar_video.fail webhook event), providing the affected video ID and an error message so the failure can be handled.',
	},
	type: TriggerStrategy.WEBHOOK,
	props: {},

	sampleData: {
		event_type: 'avatar_video.fail',
		event_data: {
			video_id: 'abc',
			msg: 'Failed',
			callback_id: '123',
		},
	},

	async onEnable(context) {
		const endpointId = await heygenWebhooks.register({
			apiKey: context.auth.secret_text,
			url: context.webhookUrl,
			event: 'avatar_video.fail',
		});

		await context.store.put<string>(TRIGGER_KEY, endpointId);
	},

	async onDisable(context) {
		const endpointId = await context.store.get<string>(TRIGGER_KEY);

		if (endpointId) {
			await heygenWebhooks.remove({ apiKey: context.auth.secret_text, endpointId });
		}
	},

	async run(context) {
		const payload = context.payload.body as {
			event_type: string;
			event_data: Record<string, unknown>;
		};

		if (payload.event_type !== 'avatar_video.fail') return [];

		return [{ ...payload, ...heygenWebhooks.dedupeKeyOf(context.payload.headers) }];
	},
});
