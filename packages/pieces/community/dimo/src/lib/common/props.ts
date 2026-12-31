import { Property } from '@activepieces/pieces-framework';
import { Operator } from './constants';

export const operatorStaticDropdown = Property.StaticDropdown({
	displayName: 'Comparison',
	required: true,
	defaultValue: Operator.GREATER_THAN,
	width: 'half',
	options: {
		options: [
			{ label: 'Less than', value: Operator.LESS_THAN },
			{ label: 'At most', value: Operator.LESS_THAN_OR_EQUAL },
			{ label: 'Equal to', value: Operator.EQUAL },
			{ label: 'At least', value: Operator.GREATER_THAN_OR_EQUAL },
			{ label: 'Greater than', value: Operator.GREATER_THAN },
		],
	},
});

export const verificationTokenInput = Property.ShortText({
	displayName: 'Verification Token',
	description: 'Any text. DIMO uses it to confirm the webhook address.',
	required: true,
	defaultValue: 'token',
});

export const endpointVerificationTokenInput = Property.ShortText({
	displayName: 'Verification Token',
	description: 'Your endpoint must answer the test request with exactly this text.',
	required: true,
	defaultValue: 'token',
});

export const vehicleTokenIdsInput = Property.Array({
	displayName: 'Vehicle Token IDs',
	description: 'If empty, up to 100 shared vehicles are added when you publish.',
	required: false,
});

export const coolDownPeriodInput = Property.Number({
	displayName: 'Cool Down Period',
	description: 'Fires at most once in this many seconds for each vehicle.',
	required: true,
	defaultValue: 30,
});

export const vehicleTokenIdInput = Property.Number({
	displayName: 'Vehicle Token ID',
	description: 'The vehicle number on DIMO, listed by Get Vehicles By Owner.',
	required: true,
});

export const webhookIdInput = Property.ShortText({
	displayName: 'Webhook ID',
	description: 'Run List Webhooks to find it.',
	required: true,
});
