import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

const MAX_ITEMS = 100;

type AddItemRow = {
  identifier?: string;
  type?: string;
};

export const addListItems = createAction({
  auth: villageAuth,
  name: 'add_list_items',
  classification: 'WRITE',
  displayName: 'Add Items to List',
  description:
    'Add people or companies to a list. Returns the result for each item.',
  audience: 'human',
  aiMetadata: {
    description:
      'Add up to 100 people or companies to an existing list, resolving each identifier (LinkedIn URL, company domain, email, or graph ID) to an entity. Effectively idempotent per entity: re-adding one already on the list does not duplicate it. Per-item results report which identifiers resolved and were added.',
    idempotent: true,
  },
  outputSchema: villageSchemas.addListItems,
  propertyGroups: [
    {
      key: 'list',
      display: 'section',
      label: 'List',
      icon: 'inbox',
      props: ['id'],
    },
    {
      key: 'items',
      display: 'section',
      label: 'What to Add',
      icon: 'file',
      props: ['items'],
    },
  ],
  props: {
    id: Property.ShortText({
      displayName: 'List ID',
      description: 'Copy it from the output of List All Lists or Create a List.',
      required: true,
    }),
    items: Property.Array({
      displayName: 'Items',
      description: 'Up to 100 people or companies to add.',
      required: true,
      properties: {
        identifier: Property.ShortText({
          displayName: 'Identifier',
          description: 'LinkedIn URL, domain, email or Village ID.',
          placeholder: 'https://www.linkedin.com/in/janedoe',
          required: true,
        }),
        type: Property.StaticDropdown({
          displayName: 'Type',
          description: 'Leave empty to detect it from the identifier.',
          required: false,
          options: {
            options: [
              { label: 'People', value: 'people' },
              { label: 'Companies', value: 'company' },
            ],
          },
        }),
      },
    }),
  },
  async run(context) {
    const { id, items } = context.propsValue;

    const rows: AddItemRow[] = villageApi.objectRows(items).map((row) => ({
      identifier: villageApi.rowText({ row, key: 'identifier' }),
      type: villageApi.rowText({ row, key: 'type' }),
    }));
    if (rows.length === 0) {
      throw new Error('At least one item is required');
    }
    if (rows.length > MAX_ITEMS) {
      throw new Error(`Maximum ${MAX_ITEMS} items per request`);
    }

    const normalizedItems = rows.map((row, index) => {
      if (!row.identifier) {
        throw new Error(`Item at index ${index} is missing an Identifier`);
      }
      const entry: { identifier: string; type?: string } = { identifier: row.identifier };
      if (row.type) entry.type = row.type;
      return entry;
    });

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/lists/${encodeURIComponent(id)}/items`,
      body: {
        items: normalizedItems,
      },
    });
    return response;
  },
});
