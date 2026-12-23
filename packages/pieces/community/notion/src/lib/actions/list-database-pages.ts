import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import { notionUtils } from '../common/utils';
import { notionProps } from '../common/props';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

export const listDatabasePagesAction = createAction({
  auth: notionAuth,
  name: 'list_database_pages',
  classification: 'SEARCH',
  displayName: 'List Pages',
  description: 'List pages in a database, optionally filtered by field values.',
  audience: 'human',
  aiMetadata: {
    description:
      'Queries pages in a specific Notion database, optionally filtering by property values (combined with AND), and returns paginated results. Use when an agent needs to browse or enumerate database records rather than find a single item; requires database_id. Idempotent read-only lookup.',
    idempotent: true,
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
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['filter_hint', 'filterDatabaseFields'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      defaultValue: DEFAULT_LIMIT,
      description: 'How many pages to return, up to 100.',
      display: 'stepper',
      min: 1,
      max: MAX_LIMIT,
      step: 1,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      required: false,
      description: "Next-page cursor from a previous run's output.",
      advanced: true,
    }),
    filter_hint: Property.MarkDown({
      value:
        'Pick a database, then fill any of its fields below to filter. Empty fields are ignored.',
      variant: MarkdownVariant.INFO,
    }),
    filterDatabaseFields: notionProps.filterDatabaseFields({ required: true }),
  },
  async run(context) {
    const client = notionClient.create({ auth: context.auth });

    const databaseId = context.propsValue.database_id;
    const filterFields = context.propsValue.filterDatabaseFields ?? {};

    const limit = Math.min(
      Math.max(context.propsValue.limit ?? DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );

    const { properties } = await client.databases.retrieve({
      database_id: databaseId,
    });

    const filters = [];

    for (const fieldKey in filterFields) {
      const value = filterFields[fieldKey];

      if (
        value === undefined ||
        value === null ||
        value === '' ||
        (Array.isArray(value) && value.length === 0)
      ) {
        continue;
      }

      const property = properties[fieldKey];

      if (!property) {
        continue;
      }

      switch (property.type) {
        case 'title':
          filters.push({
            property: fieldKey,
            title: {
              contains: value,
            },
          });
          break;
        case 'rich_text':
          filters.push({
            property: fieldKey,
            rich_text: {
              contains: value,
            },
          });
          break;
        case 'number':
          filters.push({
            property: fieldKey,
            number: {
              equals: Number(value),
            },
          });
          break;
        case 'select':
          filters.push({
            property: fieldKey,
            select: {
              equals: value,
            },
          });
          break;
        case 'status':
          filters.push({
            property: fieldKey,
            status: {
              equals: value,
            },
          });
          break;
        case 'checkbox':
          filters.push({
            property: fieldKey,
            checkbox: {
              equals: Boolean(value),
            },
          });
          break;
        case 'email':
          filters.push({
            property: fieldKey,
            email: {
              equals: value,
            },
          });
          break;
        case 'phone_number':
          filters.push({
            property: fieldKey,
            phone_number: {
              equals: value,
            },
          });
          break;
        case 'url':
          filters.push({
            property: fieldKey,
            url: {
              equals: value,
            },
          });
          break;
        case 'date':
          filters.push({
            property: fieldKey,
            date: {
              equals: value,
            },
          });
          break;
        case 'multi_select':
          for (const item of Array.isArray(value) ? value : [value]) {
            filters.push({
              property: fieldKey,
              multi_select: {
                contains: item,
              },
            });
          }
          break;
        case 'people':
          filters.push({
            property: fieldKey,
            people: {
              contains: value,
            },
          });
          break;
      }
    }

    const response = await client.databases.query({
      database_id: databaseId,
      page_size: limit,
      start_cursor: context.propsValue.cursor || undefined,
      ...(filters.length > 0
        ? {
            filter: {
              and: filters,
            },
          }
        : {}),
    });

    return {
      success: true,
      data: notionUtils
        .toRecords({ results: response.results })
        .map((page) => ({
          id: page.id,
          url: page.url,
          createdTime: page.created_time,
          lastEditedTime: page.last_edited_time,
          archived: page.archived,
          properties: page.properties,
        })),
      pagination: {
        count: response.results.length,
        hasMore: response.has_more,
        nextCursor: response.next_cursor,
        limit,
      },
    };
  },
});
