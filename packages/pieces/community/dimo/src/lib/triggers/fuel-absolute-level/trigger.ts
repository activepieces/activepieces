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

const TRIGGER_KEY = 'dimo-fuel-absolute-level-trigger';

export const fuelAbsoluteTrigger = createTrigger({
	auth: dimoAuth,
	name: 'fuel-absolute-level-trigger',
	classification: 'READ',
	displayName: 'New Fuel Level (Liters)',
	description: 'Triggers when the fuel in the tank, in liters, meets your condition.',
	aiMetadata: {
		description:
			'Fires via DIMO webhook when a monitored vehicle reports a fuel-system absolute level reading (liters) that satisfies the configured comparison operator against the threshold. Each event represents a single absolute fuel-level telemetry signal and includes the vehicle token ID, timestamp, and the fuel volume in liters and gallons. Use to detect when fuel volume drops below or rises above a specific amount.',
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['operator', 'fuelLiters'] },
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
		fuelLiters: Property.Number({
			displayName: 'Fuel Level',
			description: 'In liters.',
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

		const { vehicleTokenIds, operator, fuelLiters, coolDownPeriod, verificationToken } =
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
			metricName: dimoWebhooks.signalMetricName({ field: TriggerField.PowertrainFuelSystemAbsoluteLevel }),
			condition: getNumberExpression(operator, fuelLiters),
			coolDownPeriod,
			description: `Fuel absolute level trigger: ${operator} ${fuelLiters}L`,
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

		if (!webhookBody || webhookBody.name !== TriggerField.PowertrainFuelSystemAbsoluteLevel) {
			return [];
		}

		const fuelLiters = webhookBody.valueNumber;
		const fuelGallons = Math.round(fuelLiters * 0.264172 * 100) / 100; // Convert liters to gallons

		// Return the webhook data
		return [
			{
				vehicleTokenId: webhookBody.tokenId,
				timestamp: webhookBody.timestamp,
				signal: webhookBody.name,
				fuelLiters: fuelLiters,
				fuelGallons: fuelGallons,
				rawValue: webhookBody.valueNumber,
				source: webhookBody.source,
				producer: webhookBody.producer,
				eventId: webhookBody.cloudEventId,
				triggerInfo: {
					conditionMet: true,
					operator: context.propsValue.operator,
					threshold: context.propsValue.fuelLiters,
					actualValue: fuelLiters,
					unit: 'L',
				},
			},
		];
	},
	sampleData: {
		vehicleTokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		signal: 'powertrainFuelSystemAbsoluteLevel',
		fuelLiters: 12,
		fuelGallons: 3.17,
		rawValue: 12,
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		eventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			operator: 'less_than',
			threshold: 15,
			actualValue: 12,
			unit: 'L',
		},
	},
});
