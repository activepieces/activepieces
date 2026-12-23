import {
  createAction,
  DynamicPropsValue,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';

import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';
import { updateDatabaseItemActionOutputSchema } from '../output-schemas';
export const updateDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'update_database_item',
  classification: 'WRITE',
  displayName: 'Update Database Item',
  description: 'Change field values on an existing database item.',
  audience: 'human',
  aiMetadata: {
    description:
      'Overwrites property fields on an existing Notion database item identified by its page id. Use when an agent must change values on a known record (status, assignee, dates) rather than create one; requires the database_id and the target item id. Idempotent: re-applying the same field values leaves the item in the same final state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Database item',
      icon: 'inbox',
      props: ['database_id', 'database_item_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changes_info', 'databaseFields'],
    },
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    database_item_id: notionProps.databaseItemId({ required: true }),
    changes_info: Property.MarkDown({
      value:
        'Empty fields keep their current value. Checkboxes are always saved as shown.',
      variant: MarkdownVariant.INFO,
    }),
    databaseFields: notionProps.databaseFields({ required: true }),
  },
  outputSchema: updateDatabaseItemActionOutputSchema,
  async run(context) {
    const { database_id, database_item_id, databaseFields } =
      context.propsValue;

    if (!database_item_id) throw new Error('Item ID is required');

    const notionFields: DynamicPropsValue = {};

    const client = notionClient.create({ auth: context.auth });
    const { properties } = await client.databases.retrieve({
      database_id,
    });

    Object.keys(databaseFields).forEach((key) => {
      const value = databaseFields[key];
      if (
        value !== '' &&
        value !== undefined &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0)
      ) {
        const fieldType: string = properties[key].type;
        notionFields[key] =
          notionUtils.fieldMapping[fieldType].buildNotionType(value);
      }
    });
    return await client.pages.update({
      page_id: database_item_id,
      properties: notionFields,
    });
  },
});
