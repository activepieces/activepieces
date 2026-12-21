import { propertyValue } from '../common/property-value';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import {
    getDefaultPropertiesForObject,
    standardObjectDynamicProperties,
    standardObjectPropertiesDropdown,
} from '../common/props';
import { OBJECT_TYPE } from '../common/constants';
import { MarkdownVariant } from '@activepieces/pieces-framework';
import { Client } from '@hubspot/api-client';
import { crmObjectOutputSchema } from '../output-schemas';

export const createProductAction = createAction({
    auth: hubspotAuth,
    name: 'create-product',
    classification: 'WRITE',
    displayName: 'Create Product',
    description: 'Creates a product in HubSpot.',
    audience: 'both',
    aiMetadata: {
        description:
            'Create a new product record in the HubSpot product library from the supplied properties (such as name, price, and description). Use when adding a catalog item; each call always creates a separate product, so repeated calls produce duplicates rather than updating an existing one.',
        idempotent: false,
    },
    outputSchema: crmObjectOutputSchema,
    propertyGroups: [
        {
            key: 'details',
            display: 'section',
            label: 'Details',
            icon: 'text',
            props: ['objectProperties'],
        },
    ],
    props: {
        objectProperties: standardObjectDynamicProperties(OBJECT_TYPE.PRODUCT,[]),
        markdown: Property.MarkDown({
            variant: MarkdownVariant.INFO,
            value: `Returned by default: createdate, description, name, price, tax, hs_lastmodifieddate.

Pick more under **Advanced**.`,
        }),
        additionalPropertiesToRetrieve: standardObjectPropertiesDropdown({
            objectType: OBJECT_TYPE.PRODUCT,
            displayName: 'Additional Properties to Retrieve',
            required: false,
            advanced: true,
        }),
    },
    async run(context) {
        const objectProperties = context.propsValue.objectProperties ?? {};
        const additionalPropertiesToRetrieve = context.propsValue.additionalPropertiesToRetrieve ?? [];

        const productProperties: Record<string, string> = {};

        // Add additional properties to the productProperties object
        Object.entries(objectProperties).forEach(([key, value]) => {
            if (Array.isArray(value) && value.length === 0) {
                return;
            }
            productProperties[key] = propertyValue.format({ name: key, value });
        });

        const client = new Client({ accessToken: getHubspotAccessToken(context.auth) });

        const createdProduct = await client.crm.products.basicApi.create({
            properties: productProperties,
        });
        // Retrieve default properties for the product and merge with additional properties to retrieve
        const defaultproductProperties = getDefaultPropertiesForObject(OBJECT_TYPE.PRODUCT);

        const productDetails = await client.crm.products.basicApi.getById(createdProduct.id, [
            ...defaultproductProperties,
            ...additionalPropertiesToRetrieve,
        ]);

        return productDetails;
    },
});
