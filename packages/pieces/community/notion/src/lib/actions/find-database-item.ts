import { notionAuth } from '../auth';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { notionClient } from '../common/client';
import { notionProps } from '../common/props';
import { notionUtils } from '../common/utils';
import type { QueryDatabaseResponse } from '@notionhq/client/build/src/api-endpoints';
import { notionFindDatabaseItemActionOutputSchema } from '../output-schemas';

export const findDatabaseItemAction = createAction({
  auth: notionAuth,
  name: 'notion-find-database-item',
  classification: 'SEARCH',
  displayName: 'Find Database Item',
  description: 'Find items in a database whose fields match exact values.',
  audience: 'human',
  aiMetadata: {
    description:
      'Queries a Notion database for items whose property values match the given filter fields (combined with AND). Use when an agent needs to look up existing records by field value before reading or updating them; requires the database_id and at least one filter field matching the database schema. Idempotent read-only lookup.',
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
  ],
  props: {
    database_id: notionProps.databaseId({ required: true }),
    filter_hint: Property.MarkDown({
      value:
        'Pick a database, then fill one or more of its fields. Items must match every filled value exactly; an unticked checkbox (false) adds no filter.',
      variant: MarkdownVariant.INFO,
    }),
    filterDatabaseFields: notionProps.filterDatabaseFields({ required: true }),
  },
  outputSchema: notionFindDatabaseItemActionOutputSchema,
  async run(context) {
    const databaseId = context.propsValue.database_id;
    const filterFields = context.propsValue.filterDatabaseFields ?? {};

    const client = notionClient.create({ auth: context.auth });

    const { properties } = await client.databases.retrieve({
      database_id: databaseId,
    });

    const filterArray = [];

    for (const {
      key: fieldKey,
      value: fieldValue,
      type: fieldType,
    } of notionUtils.toActiveFilters({ filterFields, properties })) {
      switch (fieldType) {
        case 'number':
          filterArray.push({
            property: fieldKey,
            number: { equals: Number(fieldValue) },
          });
          break;
        case 'rich_text':
          filterArray.push({
            property: fieldKey,
            rich_text: { equals: fieldValue },
          });
          break;
        case 'email':
          filterArray.push({
            property: fieldKey,
            email: { equals: fieldValue },
          });
          break;
        case 'select':
          filterArray.push({
            property: fieldKey,
            select: { equals: fieldValue },
          });
          break;
        case 'phone_number':
          filterArray.push({
            property: fieldKey,
            phone_number: { equals: fieldValue },
          });
          break;
        case 'url':
          filterArray.push({ property: fieldKey, url: { equals: fieldValue } });
          break;
        case 'title':
          filterArray.push({
            property: fieldKey,
            title: { equals: fieldValue },
          });
          break;
        case 'date':
          filterArray.push({
            property: fieldKey,
            date: { equals: fieldValue },
          });
          break;
        case 'checkbox':
          filterArray.push({
            property: fieldKey,
            checkbox: {
              equals: notionUtils.isCheckedFilter({
                key: fieldKey,
                value: fieldValue,
              }),
            },
          });
          break;
        case 'status':
          filterArray.push({
            property: fieldKey,
            status: { equals: fieldValue },
          });
          break;
        case 'multi_select':
          for (const value of Array.isArray(fieldValue)
            ? fieldValue
            : [fieldValue]) {
            filterArray.push({
              property: fieldKey,
              multi_select: { contains: value },
            });
          }
          break;
        case 'people':
          filterArray.push({
            property: fieldKey,
            people: { contains: fieldValue },
          });
          break;
      }
    }

    if (filterArray.length === 0) {
      throw new Error(
        'None of the filters has a value for this run. Empty mapped values and unticked checkboxes (false) are skipped, so fill in at least one filter.'
      );
    }

    const results: QueryDatabaseResponse['results'] = [];
    let cursor: string | undefined;
    let hasMore = true;
    while (hasMore && results.length < MAX_RESULTS) {
      const response: QueryDatabaseResponse = await client.databases.query({
        database_id: databaseId,
        start_cursor: cursor,
        page_size: 100,
        filter: {
          and: filterArray,
        },
      });
      results.push(...response.results);
      hasMore = response.has_more;
      cursor = response.next_cursor ?? undefined;
    }
    if (hasMore) {
      throw new Error(
        `More than ${MAX_RESULTS.toLocaleString(
          'en-US'
        )} items match. Narrow the filters, or use List Pages to go through them page by page.`
      );
    }

    return {
      success: results.length > 0,
      results,
    };
  },
});

const MAX_RESULTS = 1000;
