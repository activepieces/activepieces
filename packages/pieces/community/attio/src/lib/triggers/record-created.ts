import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioApiCall, verifyWebhookSignature } from '../common/client';
import { attioAuth } from '../auth';
import { objectTypeIdDropdown } from '../common/props';
import { ObjectWebhookPayload, WebhookResponse } from '../common/types';
import { isNil } from '@activepieces/pieces-framework';
import { createRecordOutputSchema } from '../output-schemas';

const TRIGGER_KEY = 'new-record-trigger';

export const recordCreatedTrigger = createTrigger({
	auth: attioAuth,
	name: 'record_created',
	outputSchema: createRecordOutputSchema,
	classification: 'READ',
	displayName: 'Record Created',
	description: 'Triggers when a record of the chosen type is created.',
	aiMetadata: {
		description: 'Fires when a new record is created in the selected Attio object type (e.g. a new person, company, deal, or custom object). Represents the creation of a CRM entity; scoped to one object type chosen per trigger.',
	},
	props: {
		objectTypeId: objectTypeIdDropdown({
			displayName: 'Object',
			description: 'The type of record to watch.',
			required: true,
		}),
	},
	type: TriggerStrategy.WEBHOOK,
	sampleData: {},
	async onEnable(context) {
		const response = await attioApiCall<{ data: WebhookResponse }>({
			accessToken: context.auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: '/webhooks',
			body: {
				data: {
					target_url: context.webhookUrl,
					subscriptions: [
						{
							event_type: 'record.created',
							filter: {
								$and: [
									{
										field: 'id.object_id',
										operator: 'equals',
										value: context.propsValue.objectTypeId,
									},
								],
							},
						},
					],
				},
			},
		});

		await context.store.put<{ webhookId: string; WebhookSecret: string }>(TRIGGER_KEY, {
			webhookId: response.data.id.webhook_id,
			WebhookSecret: response.data.secret,
		});
	},
	async onDisable(context) {
		const webhookData = await context.store.get<{ webhookId: string; WebhookSecret: string }>(
			TRIGGER_KEY,
		);
		if (!isNil(webhookData) && webhookData.webhookId) {
			await attioApiCall({
				accessToken: context.auth.secret_text,
				method: HttpMethod.DELETE,
				resourceUri: `/webhooks/${webhookData.webhookId}`,
			});
		}
	},
	async test(context) {
		const response = await attioApiCall<{data:Array<Record<string,any>>}>({
			accessToken:context.auth.secret_text,
			method:HttpMethod.POST,
			resourceUri:`/objects/${context.propsValue.objectTypeId}/records/query`,
			body:{
				limit:5,
				offset:0
			}
		})

		return response.data;
	},
	async run(context) {
		const triggerData = await context.store.get<{ webhookId: string; WebhookSecret: string }>(
			TRIGGER_KEY,
		);

		const webhookSecret = triggerData?.WebhookSecret;
		const webhookSignatureHeader = context.payload.headers['attio-signature'];
		const rawBody = context.payload.rawBody;

		if (!verifyWebhookSignature(webhookSecret, webhookSignatureHeader, rawBody)) {
			return [];
		}

		const payload = context.payload.body as ObjectWebhookPayload;
		const recordIds = [...new Set((payload.events ?? []).map((event) => event.id.record_id))];

		if (recordIds.length === 0) return [];

		const results = await Promise.allSettled(
			recordIds.map((recordId) =>
				attioApiCall<{ data: Record<string, unknown> }>({
					accessToken: context.auth.secret_text,
					method: HttpMethod.GET,
					resourceUri: `/objects/${context.propsValue.objectTypeId}/records/${recordId}`,
					retries: 2,
				}).then((response) => response.data),
			),
		);

		return results
			.filter((result) => result.status === 'fulfilled')
			.map((result) => result.value);
	},
});
