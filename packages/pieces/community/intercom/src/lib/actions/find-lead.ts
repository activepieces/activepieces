import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import { findLeadOutputSchema } from '../output-schemas';

export const findLeadAction = createAction({
    auth: intercomAuth,
    name: 'find-lead',
    classification: 'READ',
    displayName: 'Find Lead',
    description: 'Finds an existing lead.',
    audience: 'human',
    aiMetadata: { description: 'Look up a single existing lead (prospect contact) by email, Intercom ID, or external user ID. Read-only and repeatable; returns the first match plus a found flag and only matches role=lead. To find a signed-up user instead, use Find User.', idempotent: true },
    props: {
        info: Property.MarkDown({
            value: 'Exact match. Returns one lead.',
            variant: MarkdownVariant.INFO,
        }),
        searchField: Property.StaticDropdown({
            displayName: 'Search Field',
            display: 'cards',
            required: true,
            options: {
                disabled: false,
                options: [
                    { label: 'Email', value: 'email' },
                    { label: 'Intercom ID', value: 'id' },
                    { label: 'User ID', value: 'external_id' },
                ],
            },
        }),
        searchValue: Property.ShortText({
            displayName: 'Search Value',
            required: true,
        }),
    },
    propertyGroups: [
        {
            key: 'search',
            display: 'section',
            label: 'Search',
            icon: 'filter',
            props: ['info', 'searchField', 'searchValue'],
        },
    ],
    outputSchema: findLeadOutputSchema,
    async run(context) {
        const { searchField, searchValue } = context.propsValue;

        const client = await intercomClient(context.auth);

        const contactResponse = await client.contacts.search({
            query: {
                operator: 'AND',
                value: [
                    {
                        field: searchField,
                        operator: '=',
                        value: searchValue,
                    },
                    {
                        field: 'role',
                        operator: '=',
                        value: 'lead',
                    },
                ],
            },
            pagination: { per_page: 1 },
        });

        return {
            found: contactResponse.data.length > 0,
            lead: contactResponse.data.length > 0 ? contactResponse.data[0] : {},
        };
    },
});
