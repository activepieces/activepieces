import { closeMappers } from '../common/mappers';
import { closeOutputSchemas } from '../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { closeAuth } from '../auth';
import { customFields, leadId, statusId, userId } from '../common/props';
import { CloseApiError, closeApiCall, closeClient } from '../common/client';

export const createOpportunity = createAction({
	auth: closeAuth,
	name: 'create_opportunity',
	classification: 'WRITE',
	displayName: 'Create Opportunity',
	description: 'Creates an opportunity in Close, on a lead or a new one.',
	audience: 'human',
	aiMetadata: {
		description: 'Creates a new opportunity (deal) on an existing lead in Close CRM, with optional value, value period, confidence, status, contact, and custom fields. Use to log a sales deal against a lead. Requires the lead ID and an opportunity status. Not idempotent; each call creates a separate opportunity.',
		idempotent: false,
	},
	outputSchema: closeOutputSchemas.raw.opportunity,
	propertyGroups: [
		{
			key: 'opportunity',
			display: 'section',
			label: 'Opportunity',
			icon: 'file',
			props: ['lead_id', 'name', 'status_id', 'note'],
		},
		{
			key: 'value',
			display: 'section',
			label: 'Deal value',
			icon: 'tag',
			props: ['value', 'value_period', 'confidence'],
		},
		{
			key: 'people',
			display: 'section',
			label: 'People',
			icon: 'users',
			props: ['contact_id', 'user_id'],
		},
		{
			key: 'more',
			display: 'section',
			label: 'More details',
			icon: 'sliders',
			props: ['custom_fields'],
		},
	],
	props: {
		lead_id: leadId({ description: "Empty: Contact ID's lead, or a new one." }),
		status_id: statusId({ objectType: 'opportunity', required: true }),
		name: Property.ShortText({
			displayName: 'Opportunity Name',
			placeholder: 'Acme renewal',
			required: false,
		}),
		note: Property.LongText({
			displayName: 'Note',
			placeholder: 'Next steps, decision makers…',
			required: false,
		}),
		confidence: Property.Number({
			displayName: 'Confidence',
			description: 'Chance of winning, 0 to 100. Empty: 50.',
			required: false,
		}),
		value: Property.Number({
			displayName: 'Value',
			description: 'In cents, e.g. 340000 for $3,400.00 in your currency.',
			required: false,
			width: 'half',
		}),
		value_period: Property.StaticDropdown({
			displayName: 'Value Period',
			description: 'How often the value is billed.',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'One-Time', value: 'one_time' },
					{ label: 'Monthly', value: 'monthly' },
					{ label: 'Annual', value: 'annual' },
				],
			},
			defaultValue: 'one_time',
		}),
		contact_id: Property.ShortText({
			displayName: 'Contact ID',
			description: 'Starts with cont_. Find Contact returns it.',
			placeholder: 'cont_…',
			required: false,
		}),
		user_id: userId({ description: 'Empty: the connected user.' }),
		custom_fields: customFields('opportunity'),
	},
	async run(context) {
		const { lead_id, name, note, status_id, confidence, value, value_period, contact_id, user_id } =
			context.propsValue;

		closeClient.parseInteger({ value: confidence, label: 'Confidence', min: 0, max: 100 });
		closeClient.parseInteger({ value, label: 'Value', min: 0, max: Number.MAX_SAFE_INTEGER });

		const customFields = context.propsValue.custom_fields ?? {};

		const transformedCustomFields = Object.fromEntries(
			Object.entries(customFields)
				.filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0))
				.map(([key, value]) => [`custom.${key}`, value]),
		);

		const opportunityData = {
			lead_id,
			status_id,
			name,
			note,
			confidence,
			value,
			value_period,
			contact_id,
			user_id,
			...transformedCustomFields,
		};

		try {
			const response = await closeApiCall({
				accessToken: context.auth.secret_text,
				method: HttpMethod.POST,
				resourceUri: '/opportunity/',
				body: opportunityData,
			});

			return closeMappers.withCustomMap({ objectType: 'opportunity', record: response });
		} catch (error) {
			if (error instanceof CloseApiError && error.status === 404) {
				throw new Error(`Lead or related resource not found. ${error.message}`);
			}
			throw error;
		}
	},
});
