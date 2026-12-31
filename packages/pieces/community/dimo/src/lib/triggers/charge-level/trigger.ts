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

const TRIGGER_KEY = 'dimo-charge-level-trigger';

export const chargeLevelTrigger = createTrigger({
	auth: dimoAuth,
	name: 'charge-level-trigger',
	classification: 'READ',
	displayName: 'New Battery Charge Level',
	description: 'Triggers when the battery charge level meets your condition.',
	aiMetadata: {
		description:
			'Fires via DIMO webhook when a monitored electric/hybrid vehicle reports a traction-battery state-of-charge reading (percent, 0-100) that satisfies the configured comparison operator against the threshold. Each event represents a single charge-level telemetry signal and includes the vehicle token ID, timestamp, charge percentage, and a derived level (High/Medium/Low/Critical) plus low/critical-battery flags. Use to detect a battery falling below or rising above a target charge.',
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['operator', 'chargePercentage'] },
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
		chargePercentage: Property.Number({
			displayName: 'Charge Level',
			description: 'Percent, from 0 to 100.',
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

		const { vehicleTokenIds, operator, chargePercentage, coolDownPeriod, verificationToken } =
			context.propsValue;

		// Validate charge percentage
		if (chargePercentage < 0 || chargePercentage > 100) {
			throw new Error('Charge percentage must be between 0 and 100');
		}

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
			metricName: dimoWebhooks.signalMetricName({ field: TriggerField.PowertrainTractionBatteryStateOfChargeCurrent }),
			condition: getNumberExpression(operator, chargePercentage),
			coolDownPeriod,
			description: `Charge level trigger: ${operator} ${chargePercentage}%`,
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

		if (!webhookBody || webhookBody.name !== TriggerField.PowertrainTractionBatteryStateOfChargeCurrent) {
			return [];
		}
		const chargePercentage = webhookBody.valueNumber;

		// Return the webhook data with comprehensive charge level information
		return [
			{
				vehicleTokenId: webhookBody.tokenId,
				timestamp: webhookBody.timestamp,
				signal: webhookBody.name,
				chargePercentage: chargePercentage,
				chargeLevel:
					chargePercentage >= 80
						? 'High'
						: chargePercentage >= 50
						? 'Medium'
						: chargePercentage >= 20
						? 'Low'
						: 'Critical',
				isLowBattery: chargePercentage < 20,
				isCriticalBattery: chargePercentage < 10,
				rawValue: webhookBody.valueNumber,
				source: webhookBody.source,
				producer: webhookBody.producer,
				eventId: webhookBody.cloudEventId,
				triggerInfo: {
					conditionMet: true,
					operator: context.propsValue.operator,
					threshold: context.propsValue.chargePercentage,
					actualValue: chargePercentage,
					unit: '%',
				},
			},
		];
	},
	sampleData: {
		vehicleTokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		signal: 'powertrainTractionBatteryStateOfChargeCurrent',
		chargePercentage: 73.2,
		chargeLevel: 'Medium',
		isLowBattery: false,
		isCriticalBattery: false,

		rawValue: 73.2,
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		eventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			operator: 'less_than',
			threshold: 80,
			actualValue: 73.2,
			unit: '%',
		},
	},
});
