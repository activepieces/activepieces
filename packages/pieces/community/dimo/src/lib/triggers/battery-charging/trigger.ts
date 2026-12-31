import { createTrigger, TriggerStrategy, Property } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
import { WebhookHandshakeStrategy } from '@activepieces/pieces-framework';
import { DimoClient, getBooleanExpression } from '../../common/helpers';
import { CreateWebhookParams, WebhookInfo } from '../../common/types';
import { TriggerField } from '../../common/constants';
import {
	verificationTokenInput,
	vehicleTokenIdsInput,
	coolDownPeriodInput,
} from '../../common/props';
import { dimoWebhooks } from '../../common/webhooks';

const TRIGGER_KEY = 'dimo-battery-is-charging-trigger';

export const batteryChargingTrigger = createTrigger({
	auth: dimoAuth,
	name: 'battery-is-charging-trigger',
	classification: 'READ',
	displayName: 'New Battery Charging Status',
	description: 'Triggers when a vehicle reports the charging state you choose.',
	aiMetadata: {
		description:
			"Fires via DIMO webhook when a monitored vehicle's traction-battery charging status matches the selected state (charging = true, or not charging = false). Each event represents a single charging-status telemetry signal and includes the vehicle token ID, timestamp, a boolean isCharging flag, and a CHARGING/NOT CHARGING label. Use to detect when a vehicle starts or stops charging.",
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['chargingState'] },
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
		chargingState: Property.StaticDropdown({
			displayName: 'Charging State',
			required: true,
			defaultValue: 'true',
			display: 'cards',
			options: {
				options: [
					{ label: 'Charging', value: 'true' },
					{ label: 'Not charging', value: 'false' },
				],
			},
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

		const { vehicleTokenIds, chargingState, coolDownPeriod, verificationToken } =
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
			metricName: dimoWebhooks.signalMetricName({ field: TriggerField.PowertrainTractionBatteryChargingIsCharging }),
			condition: getBooleanExpression(chargingState === 'true'),
			coolDownPeriod,
			description: `Battery charging trigger: ${
				chargingState === 'true' ? 'CHARGING' : 'NOT CHARGING'
			}`,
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

		if (!webhookBody || webhookBody.name !== TriggerField.PowertrainTractionBatteryChargingIsCharging) {
			return [];
		}
		const isCharging = webhookBody.valueNumber === 1;
		const chargingStatus = isCharging ? 'CHARGING' : 'NOT CHARGING';
		// Return the webhook data
		return [
			{
				vehicleTokenId: webhookBody.tokenId,
				timestamp: webhookBody.timestamp,
				signal: webhookBody.name,
				isCharging: isCharging,
				chargingStatus: chargingStatus,
				rawValue: webhookBody.valueNumber,
				source: webhookBody.source,
				producer: webhookBody.producer,
				eventId: webhookBody.cloudEventId,
				triggerInfo: {
					conditionMet: true,
					actualState: chargingStatus,
					configuredState:
						context.propsValue.chargingState === 'true' ? 'CHARGING' : 'NOT CHARGING',
				},
			},
		];
	},
	sampleData: {
		vehicleTokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		signal: 'powertrainTractionBatteryChargingIsCharging',
		isCharging: true,
		chargingStatus: 'CHARGING',
		rawValue: 1,
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		eventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			actualState: 'CHARGING',
			configuredState: 'CHARGING',
		},
	},
});
