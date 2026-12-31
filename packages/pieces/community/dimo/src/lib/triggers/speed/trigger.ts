import { createTrigger, TriggerStrategy, Property } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
import { WebhookHandshakeStrategy } from '@activepieces/pieces-framework';
import { DimoClient, getNumberExpression } from '../../common/helpers';
import { CreateWebhookParams, WebhookInfo } from '../../common/types';
import { TriggerField } from '../../common/constants';
import {
	operatorStaticDropdown,
	verificationTokenInput,
	vehicleTokenIdsInput,
	coolDownPeriodInput,
} from '../../common/props';
import { dimoWebhooks } from '../../common/webhooks';

const TRIGGER_KEY = 'dimo-speed-trigger';

export const speedTrigger = createTrigger({
	auth: dimoAuth,
	name: 'speed-trigger',
	classification: 'READ',
	displayName: 'New Speed Reading',
	description: 'Triggers when the speed meets your condition.',
	aiMetadata: {
		description:
			'Fires via DIMO webhook when a monitored vehicle reports a speed reading (km/h) that satisfies the configured comparison operator against the threshold. Each event represents a single speed telemetry signal and includes the vehicle token ID, timestamp, and the measured speed value. Use to detect speeding, movement, or a vehicle coming to a stop.',
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['operator', 'speedValue'] },
		{
			key: 'webhook',
			display: 'section',
			label: 'Webhook settings',
			icon: 'sliders',
			props: ['coolDownPeriod', 'verificationToken'],
		},
	],
	type: TriggerStrategy.WEBHOOK,

	props: {
		vehicleTokenIds: vehicleTokenIdsInput,
		operator: operatorStaticDropdown,
		speedValue: Property.Number({
			displayName: 'Speed',
			description: 'In km/h.',
			required: true,
			width: 'half',
		}),
		coolDownPeriod: coolDownPeriodInput,
		verificationToken: verificationTokenInput,
	},
	handshakeConfiguration: {
		strategy: WebhookHandshakeStrategy.BODY_PARAM_PRESENT,
		paramName: 'verification',
	},
	async onHandshake(context) {
		return {
			body: context.propsValue.verificationToken,
			headers: {
				'Content-Type': 'text/plain',
			},
			status: 200,
		};
	},

	async onEnable(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;

		const { vehicleTokenIds, operator, speedValue, coolDownPeriod, verificationToken } =
			context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});

		const ids: string[] =
			vehicleTokenIds && Array.isArray(vehicleTokenIds) && vehicleTokenIds.length > 0
				? vehicleTokenIds.map(String)
				: [];

		const webhookPayload: CreateWebhookParams = {
			service: 'signals',
			metricName: dimoWebhooks.signalMetricName({ field: TriggerField.Speed }),
			condition: getNumberExpression(operator, speedValue),
			coolDownPeriod,
			description: `Speed trigger: ${operator} ${speedValue} km/h`,
			targetURL: context.webhookUrl,
			status: 'enabled',
			verificationToken: verificationToken,
		};

		try {
			const developerJwt = await dimo.getDeveloperJwt();
			const createWebhookResponse = await dimo.createWebhook({
				developerJwt,
				params: webhookPayload,
			});

			const webhookId = createWebhookResponse.id;

			await dimo.subscribeVehiclesToWebhook({
				developerJwt,
				webhookId,
				vehicleTokenIds: ids,
			});

			await context.store.put<WebhookInfo>(TRIGGER_KEY, {
				webhookId,
				verificationToken,
			});
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
	async onDisable(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});
		const webhookInfo = await context.store.get<WebhookInfo>(TRIGGER_KEY);
		if (webhookInfo) {
			try {
				const developerJwt = await dimo.getDeveloperJwt();

				const webhookId = webhookInfo.webhookId;

				await dimo.unsubscribeAllVehicles({ developerJwt, webhookId });
				await dimo.deleteWebhook({ developerJwt, webhookId });
			} catch (err) {
				const message = (err as HttpError).message;
				throw new Error(message);
			}
		}
	},

	async run(context) {
		const webhookBody = dimoWebhooks.parseSignalPayload({ body: context.payload.body });

		if (!webhookBody || webhookBody.name !== TriggerField.Speed) {
			return [];
		}

		return [
			{
				...webhookBody,
				triggerInfo: {
					conditionMet: true,
					actualValue: webhookBody.valueNumber,
					configuredOperator: context.propsValue.operator,
					configuredValue: context.propsValue.speedValue,
				},
			},
		];
	},
	sampleData: {
		tokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		name: 'speed',
		valueNumber: 65.5,
		valueString: '',
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		cloudEventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			actualValue: 65.5,
			configuredOperator: 'less_than',
			configuredValue: 80,
		},
	},
});
