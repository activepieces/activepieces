import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { heygenAuth } from '../common/auth';
import { heygenWebhooks } from '../common/webhooks';

const TRIGGER_KEY = 'video_generation_completed_trigger';

export const videoGenerationCompletedTrigger = createTrigger({
	auth: heygenAuth,
	name: 'video_generation_completed',
	classification: 'READ',
	displayName: 'New Avatar Video Event (Success)',
	description: 'Triggers when a video is generated successfully.',
	aiMetadata: {
		description: 'Fires when an avatar video finishes generating successfully (HeyGen avatar_video.success webhook event), signaling the rendered output is ready with its video ID and download URLs.',
	},
	type: TriggerStrategy.WEBHOOK,
	props: {},
	sampleData: {
		video_id: '123',
		url: 'https://example.com/video.mp4',
		gif_download_url: 'https://example.com/preview.gif',
		video_page_url: 'https://example.com/videos/123',
		video_share_page_url: 'https://example.com/share/123',
		folder_id: '123',
		callback_id: '123',
	},

	async onEnable(context) {
		const endpointId = await heygenWebhooks.register({
			apiKey: context.auth.secret_text,
			url: context.webhookUrl,
			event: 'avatar_video.success',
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

		if (payload.event_type !== 'avatar_video.success') return [];

		return [{ ...payload.event_data, ...heygenWebhooks.dedupeKeyOf(context.payload.headers) }];
	},
});
