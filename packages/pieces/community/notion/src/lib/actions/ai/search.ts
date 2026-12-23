import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import type { NotionRecord } from '../../common/types';
import { notionUtils } from '../../common/utils';
import { notionSearchActionOutputSchema } from '../../output-schemas';

export const searchAction = createAction({
  auth: notionAuth,
  name: 'notion_search',
  classification: 'SEARCH',
  displayName: 'Search Pages and Databases',
  description:
    'Searches the workspace by title for pages and/or databases shared with the integration, with exact or partial matching.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Searches the workspace by title for pages and/or databases shared with the integration, with exact or partial matching. Use this FIRST to resolve a human-readable name into a page or database id before acting on it. Only returns items shared with the integration. Read-only.',
    idempotent: true,
  },
  outputSchema: notionSearchActionOutputSchema,
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'The title text (or part of it) to search for.',
      required: true,
    }),
    filter_type: Property.StaticDropdown<'page' | 'database' | 'all'>({
      displayName: 'Type Filter',
      description:
        'Restrict results to pages, databases, or both. Defaults to both (all).',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'Pages only', value: 'page' },
          { label: 'Databases only', value: 'database' },
          { label: 'All (pages and databases)', value: 'all' },
        ],
      },
    }),
    exact_match: Property.Checkbox({
      displayName: 'Exact Match',
      description:
        'When enabled, only return items whose title exactly equals the query. Disable for partial matching.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Maximum Results',
      description: 'How many items to return at most (between 1 and 100).',
      required: false,
      defaultValue: 10,
    }),
  },
  async run(context) {
    const { query, filter_type, exact_match, limit } = context.propsValue;

    if (!query) {
      throw new Error('Query is required');
    }

    const searchLimit = Math.min(Math.max(limit || 10, 1), 100);

    const client = notionClient.create({ auth: context.auth });

    const filterValue = filter_type ?? 'all';

    const allResults: NotionRecord[] = [];
    let cursor: string | undefined;
    let hasMore = true;

    while (hasMore && allResults.length < searchLimit) {
      const response = await client.search({
        query,
        ...(filterValue !== 'all'
          ? {
              filter: {
                property: 'object',
                value: filterValue,
              },
            }
          : {}),
        sort: {
          direction: 'descending',
          timestamp: 'last_edited_time',
        },
        start_cursor: cursor,
        page_size: Math.min(100, searchLimit - allResults.length),
      });

      allResults.push(...notionUtils.toRecords({ results: response.results }));
      hasMore = response.has_more;
      cursor = response.next_cursor || undefined;
    }

    let filtered = allResults;
    if (exact_match) {
      filtered = allResults.filter((item) => {
        const itemTitle = notionUtils.getFirstTitleSegment(item);
        return itemTitle && itemTitle.toLowerCase() === query.toLowerCase();
      });
    } else {
      filtered = allResults.filter((item) => {
        const itemTitle = notionUtils.getFirstTitleSegment(item);
        return (
          itemTitle && itemTitle.toLowerCase().includes(query.toLowerCase())
        );
      });
    }

    const limited = filtered.slice(0, searchLimit);

    const results = limited.map((item) => ({
      id: item.id,
      object: item.object,
      title: notionUtils.getFirstTitleSegment(item),
      url: item.url,
      created_time: item.created_time,
      last_edited_time: item.last_edited_time,
      archived: item.archived,
      parent: item.parent,
    }));

    return {
      results,
      count: results.length,
    };
  },
});
