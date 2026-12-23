import {
  createAction,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';
import { createDatabaseItemActionOutputSchema } from '../output-schemas';

export const createDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'create_database_item',
  classification: 'WRITE',
  displayName: 'Create Database Item',
  description: 'Add an item to a database and set its fields.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a new row (page) in a specific Notion database, setting its property fields and optionally appending body content. Use when an agent must add a structured record (task, contact, ticket) to a known database; requires the target database_id and field values matching that database schema. Not idempotent: each call creates a separate item, so guard against duplicates.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'database',
      display: 'section',
      label: 'Database',
      icon: 'inbox',
      props: ['database_id'],
    },
    {
      key: 'new_item',
      display: 'section',
      label: 'New item',
      icon: 'sliders',
      props: ['databaseFields', 'content'],
    },
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    databaseFields: notionProps.databaseFields({ required: true }),
    content: Property.LongText({
      displayName: 'Content',
      description: "Plain text added to the item's page body.",
      required: false,
    }),
  },
  outputSchema: createDatabaseItemActionOutputSchema,
  async run(context) {
    const database_id = context.propsValue.database_id;
    const databaseFields = context.propsValue.databaseFields;
    const content = context.propsValue.content;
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
        const fieldType: string = properties[key]?.type;
        if (fieldType) {
          notionFields[key] =
            notionUtils.fieldMapping[fieldType].buildNotionType(value);
        }
      }
    });

    const children = notionUtils.toParagraphBlocks({ content });

    return await client.pages.create({
      parent: {
        type: 'database_id',
        database_id,
      },
      properties: notionFields,
      children,
    });
  },
});
