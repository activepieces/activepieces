import { createTrigger, TriggerStrategy, Property } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { dimoAuth } from '../../auth';
import { WebhookHandshakeStrategy } from '@activepieces/pieces-framework';
import { DimoClient, getTirePressurePositionLabel, getNumberExpression } from '../../common/helpers';
import { CreateWebhookParams, WebhookInfo } from '../../common/types';
import { TriggerField } from '../../common/constants';
import {
	operatorStaticDropdown,
	verificationTokenInput,
	vehicleTokenIdsInput,
	coolDownPeriodInput,
} from '../../common/props';
import { dimoWebhooks } from '../../common/webhooks';

const TRIGGER_KEY = 'dimo-tire-pressure-trigger';

export const tirePressureTrigger = createTrigger({
	auth: dimoAuth,
	name: 'tire-pressure-trigger',
	classification: 'READ',
	displayName: 'New Tire Pressure Reading',
	description: 'Triggers when the pressure of a tire meets your condition.',
	aiMetadata: {
		description:
			'Fires via DIMO webhook when a monitored vehicle reports a tire-pressure reading (kPa) for the selected wheel position (front/rear, left/right) that satisfies the configured comparison operator against the threshold. Each event represents a single tire-pressure telemetry signal and includes the vehicle token ID, timestamp, pressure in kPa/PSI/bar, and a derived Low/Normal/High status. Use to detect under- or over-inflated tires.',
	},
	propertyGroups: [
		{ key: 'vehicles', display: 'section', label: 'Vehicles', icon: 'location', props: ['vehicleTokenIds'] },
		{ key: 'condition', display: 'section', label: 'Condition', icon: 'filter', props: ['tirePosition', 'operator', 'pressureKpa'] },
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
		tirePosition: Property.StaticDropdown({
			displayName: 'Tire Position',
			required: true,
			defaultValue: TriggerField.ChassisAxleRow1WheelLeftTirePressure,
			display: 'cards',
			options: {
				options: [
					{ label: 'Front Left', value: TriggerField.ChassisAxleRow1WheelLeftTirePressure },
					{ label: 'Front Right', value: TriggerField.ChassisAxleRow1WheelRightTirePressure },
					{ label: 'Rear Left', value: TriggerField.ChassisAxleRow2WheelLeftTirePressure },
					{ label: 'Rear Right', value: TriggerField.ChassisAxleRow2WheelRightTirePressure },
				],
			},
		}),
		operator: operatorStaticDropdown,
		pressureKpa: Property.Number({
			displayName: 'Tire Pressure',
			description: 'In kPa. 30 PSI is about 207.',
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

		const {
			vehicleTokenIds,
			tirePosition,
			operator,
			pressureKpa,
			coolDownPeriod,
			verificationToken,
		} = context.propsValue;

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
			metricName: dimoWebhooks.signalMetricName({ field: tirePosition }),
			condition: getNumberExpression(operator, pressureKpa),
			coolDownPeriod,
			description: `Tire pressure trigger: ${getTirePressurePositionLabel(
				tirePosition,
			)} ${operator} ${pressureKpa} kPa`,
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

		if (!webhookBody || webhookBody.name !== context.propsValue.tirePosition) {
			return [];
		}

		const pressureKpa = webhookBody.valueNumber;
		const pressurePsi = Math.round(pressureKpa * 0.145038 * 100) / 100; // Convert kPa to PSI
		const pressureBar = Math.round(pressureKpa * 0.01 * 100) / 100; // Convert kPa to bar

		const positionLabel = getTirePressurePositionLabel(context.propsValue.tirePosition);

		// Standard tire pressure ranges (rough estimates)
		const isLowPressure = pressureKpa < 180; // < ~26 PSI
		const isHighPressure = pressureKpa > 280; // > ~40 PSI
		const pressureStatus = isLowPressure ? 'Low' : isHighPressure ? 'High' : 'Normal';

		// Return the webhook data
		return [
			{
				vehicleTokenId: webhookBody.tokenId,
				timestamp: webhookBody.timestamp,
				signal: webhookBody.name,
				tirePosition: positionLabel,
				pressureKpa: pressureKpa,
				pressurePsi: pressurePsi,
				pressureBar: pressureBar,
				pressureStatus: pressureStatus,
				isLowPressure: isLowPressure,
				isHighPressure: isHighPressure,
				rawValue: webhookBody.valueNumber,
				source: webhookBody.source,
				producer: webhookBody.producer,
				eventId: webhookBody.cloudEventId,
				triggerInfo: {
					conditionMet: true,
					operator: context.propsValue.operator,
					threshold: context.propsValue.pressureKpa,
					actualValue: pressureKpa,
					unit: 'kPa',
					monitoredPosition: positionLabel,
				},
			},
		];
	},
	sampleData: {
		vehicleTokenId: 17,
		timestamp: '2025-05-07T22:50:23Z',
		signal: 'chassisAxleRow1WheelLeftTirePressure',
		tirePosition: 'Front Left',
		pressureKpa: 134,
		pressurePsi: 19.44,
		pressureBar: 1.34,
		pressureStatus: 'Low',
		isLowPressure: true,
		isHighPressure: false,
		rawValue: 134,
		source: '0xF26421509Efe92861a587482100c6d728aBf1CD0',
		producer: 'did:nft:137:0x9c94C395cBcBDe662235E0A9d3bB87Ad708561BA_31700',
		eventId: '2wmskfxoQk8r4chUZCat7tSnJLN',
		triggerInfo: {
			conditionMet: true,
			operator: 'less_than',
			threshold: 200,
			actualValue: 134,
			unit: 'kPa',
			monitoredPosition: 'Front Left',
		},
	},
});
