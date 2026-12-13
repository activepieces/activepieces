import { DynamicPropsValue, MarkdownVariant, Property } from '@activepieces/pieces-framework';

import { mauticAuth } from '../auth';
import { mauticApi } from './api';

import type { MauticEntityFieldType, MauticFieldOption } from './types';

function contactFields<R extends boolean>(params: PropParams<R>) {
	return entityFields({ ...params, type: 'lead' });
}

function companyFields<R extends boolean>(params: PropParams<R>) {
	return entityFields({ ...params, type: 'company' });
}

function entityId<R extends boolean>({
	required,
	displayName = 'ID',
	description,
	placeholder,
}: PropParams<R>) {
	return Property.ShortText({ displayName, description, required, placeholder });
}

function webhookName<R extends boolean>({
	required,
	displayName = 'Webhook Name',
	description = 'Shown on the Webhooks page in Mautic.',
	placeholder,
}: PropParams<R>) {
	return Property.ShortText({ displayName, description, required, placeholder });
}

function webhookDescription<R extends boolean>({
	required,
	displayName = 'Webhook Description',
	description = 'Shown under the name on the Webhooks page in Mautic.',
}: PropParams<R>) {
	return Property.LongText({
		displayName,
		description,
		required,
		placeholder: 'Sends Mautic events to a flow',
	});
}

function webhookInfo() {
	return Property.MarkDown({
		value:
			'A webhook is created in Mautic when you turn this flow on, and deleted when you turn it off.',
		variant: MarkdownVariant.INFO,
	});
}

function entityFields<R extends boolean>({
	required,
	type,
	displayName = 'Fields',
	description = 'Values for your Mautic fields.',
}: PropParams<R> & { type: MauticEntityFieldType }) {
	return Property.DynamicProperties({
		auth: mauticAuth,
		displayName,
		description,
		required,
		refreshers: [],
		props: async ({ auth }) => {
			if (!auth) return {};
			const fieldList = await mauticApi.listFields({ auth, type });
			return fieldList.reduce((fields: DynamicPropsValue, field) => {
				const { label: displayName, alias, type, properties } = field;
				const fieldMetadata = {
					displayName,
					required: false,
				};
				if (!type) return {};
				const f = mapMauticToActivepiecesProperty({ type, fieldMetadata, properties });
				if (f) {
					fields[alias] = f;
				}
				return fields;
			}, {});
		},
	});
}

function mapMauticToActivepiecesProperty({
	type,
	fieldMetadata,
	properties,
}: {
	type: string;
	fieldMetadata: { displayName: string; required: boolean };
	properties: Record<string, MauticFieldOption[]>;
}) {
	switch (type) {
		case 'lookup':
		case 'text':
		case 'email':
		case 'tel':
		case 'region':
		case 'country':
		case 'locale':
		case 'timezone':
		case 'url':
			return Property.ShortText(fieldMetadata);
		case 'date':
		case 'datetime':
			return Property.DateTime(fieldMetadata);
		case 'number':
			return Property.Number(fieldMetadata);
		case 'boolean':
			return Property.StaticDropdown({
				...fieldMetadata,
				options: {
					options: [
						{ value: 'no', label: 'No' },
						{ value: 'yes', label: 'Yes' },
					],
				},
			});
		case 'multiselect':
			return Property.StaticMultiSelectDropdown({
				...fieldMetadata,
				options: {
					options: Object.values(properties)[0],
				},
			});
		case 'select':
			return Property.StaticDropdown({
				...fieldMetadata,
				options: {
					options: Object.values(properties)[0],
				},
			});
		default:
			return null;
	}
}

export const mauticProps = {
	contactFields,
	companyFields,
	entityId,
	webhookName,
	webhookDescription,
	webhookInfo,
};

export type PropParams<R extends boolean> = {
	required: R;
	displayName?: string;
	description?: string;
	placeholder?: string;
};
