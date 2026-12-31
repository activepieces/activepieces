import { createTrigger, TriggerStrategy, Property } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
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
import { WebhookHandshakeStrategy } from '@activepieces/pieces-framework';

const TRIGGER_KEY = 'dimo-battery-power-trigger';

export const batteryPowerTrigger = createTrigger({
	auth: dimoAuth,
	name: 'battery-power-trigger',
	classification: 'READ',
	displayName: 'New Battery Power Reading',
	description: 'Triggers when the battery power meets your condition.',
	aiMetadata: {
		description:
			'Fires via DIMO webhook when a monitored vehicle reports a traction-battery current-power reading (watts) that satisfies the configured comparison operator against the threshold. Each event represents a single battery-power telemetry signal and includes the vehicle token ID, timestamp, power in watts/kilowatts, and a derived status (Charging when positive, Discharging when negative, Idle). Use to monitor instantaneous battery power draw or charge flow.',
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['operator', 'powerWatts'] },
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
		powerWatts: Property.Number({
			displayName: 'Battery Power',
			description: 'In watts. Positive while charging.',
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

		const { vehicleTokenIds, operator, powerWatts, coolDownPeriod, verificationToken } =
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
			metricName: dimoWebhooks.signalMetricName({ field: TriggerField.PowertrainTractionBatteryCurrentPower }),
			condition: getNumberExpression(operator, powerWatts),
			coolDownPeriod,
			description: `Battery power trigger: ${operator} ${powerWatts}W`,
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

		if (!webhookBody || webhookBody.name !== TriggerField.PowertrainTractionBatteryCurrentPower) {
			return [];
		}

		const powerWatts = webhookBody.valueNumber;
		const powerKw = Math.round((powerWatts / 1000) * 100) / 100; // Convert watts to kilowatts
		const isCharging = powerWatts > 0;
		const isDischarging = powerWatts < 0;

		return [
			{
				vehicleTokenId: webhookBody.tokenId,
				timestamp: webhookBody.timestamp,
				signal: webhookBody.name,
				powerWatts: powerWatts,
				powerKw: powerKw,
				isCharging: isCharging,
				isDischarging: isDischarging,
				powerStatus: isCharging ? 'Charging' : isDischarging ? 'Discharging' : 'Idle',
				rawValue: webhookBody.valueNumber,
				source: webhookBody.source,
				producer: webhookBody.producer,
				eventId: webhookBody.cloudEventId,
				triggerInfo: {
					conditionMet: true,
					operator: context.propsValue.operator,
					threshold: context.propsValue.powerWatts,
					actualValue: powerWatts,
					unit: 'W',
				},
			},
		];
	},
	sampleData: {
		vehicleTokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		signal: 'powertrainTractionBatteryCurrentPower',
		powerWatts: 154.5,
		powerKw: 0.15,
		isCharging: true,
		isDischarging: false,
		powerStatus: 'Charging',
		rawValue: 154.5,
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		eventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			operator: 'less_than',
			threshold: 1000,
			actualValue: 154.5,
			unit: 'W',
		},
	},
});
