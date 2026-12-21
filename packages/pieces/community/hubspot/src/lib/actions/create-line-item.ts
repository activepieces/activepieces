import { propertyValue } from '../common/property-value';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import {
	getDefaultPropertiesForObject,
	productDropdown,
	standardObjectDynamicProperties,
	standardObjectPropertiesDropdown,
} from '../common/props';
import { OBJECT_TYPE } from '../common/constants';
import { MarkdownVariant } from '@activepieces/pieces-framework';

import { Client } from '@hubspot/api-client';
import { crmObjectOutputSchema } from '../output-schemas';

export const createLineItemAction = createAction({
	auth: hubspotAuth,
	name: 'create-line-item',
	classification: 'WRITE',
	displayName: 'Create Line Item',
	description: 'Creates a line item in HubSpot.',
	audience: 'both',
	aiMetadata: { description: 'Creates a new standalone line item in HubSpot from a required product plus optional property values (quantity, price, discount), and returns the created line item. Use when building out a quote or deal\'s line items. Not idempotent: each call creates a separate line item.', idempotent: false },
	outputSchema: crmObjectOutputSchema,
	propertyGroups: [
		{
			key: 'product',
			display: 'section',
			label: 'Product',
			icon: 'tag',
			props: ['productId'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'text',
			props: ['objectProperties'],
		},
	],
	props: {
		productId: productDropdown({
			displayName: 'Product',
			required: true,
			objectType: OBJECT_TYPE.PRODUCT,
		}),
		objectProperties: standardObjectDynamicProperties(OBJECT_TYPE.LINE_ITEM, ['hs_product_id']),
		markdown: Property.MarkDown({
			variant: MarkdownVariant.INFO,
			value: `Returned by default: name, description, price, quantity, amount, discount, tax, createdate, hs_object_id, hs_product_id, hs_images, hs_lastmodifieddate, hs_line_item_currency_code, hs_sku, hs_url, hs_cost_of_goods_sold, hs_discount_percentage, hs_term_in_months.

Pick more under **Advanced**.`,
		}),
		additionalPropertiesToRetrieve: standardObjectPropertiesDropdown({
			objectType: OBJECT_TYPE.LINE_ITEM,
			displayName: 'Additional Properties to Retrieve',
			required: false,
			advanced: true,
		}),
	},
	async run(context) {
		const productId = context.propsValue.productId;

		const objectProperties = context.propsValue.objectProperties ?? {};
		const additionalPropertiesToRetrieve = context.propsValue.additionalPropertiesToRetrieve ?? [];

		const lineItemProperties: Record<string, string> = {
			hs_product_id: productId!,
		};

		// Add additional properties to the lineItemProperties object
		Object.entries(objectProperties).forEach(([key, value]) => {
			if (Array.isArray(value) && value.length === 0) {
				return;
			}
			lineItemProperties[key] = propertyValue.format({ name: key, value });
		});

		const client = new Client({ accessToken: getHubspotAccessToken(context.auth) });

		const createdLineItem = await client.crm.lineItems.basicApi.create({
			associations: [],
			properties: lineItemProperties,
		});
		// Retrieve default properties for the line item and merge with additional properties to retrieve
		const defaultlineItemProperties = getDefaultPropertiesForObject(OBJECT_TYPE.LINE_ITEM);

		const lineItemDetails = await client.crm.lineItems.basicApi.getById(createdLineItem.id, [
			...defaultlineItemProperties,
			...additionalPropertiesToRetrieve,
		]);

		return lineItemDetails;
	},
});
