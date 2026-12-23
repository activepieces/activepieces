import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionClient } from '../common/client';
import type { NotionRecord } from '../common/types';
import { notionUtils } from '../common/utils';
import { findPageActionOutputSchema } from '../output-schemas';

export const findPageAction = createAction({
  auth: notionAuth,
  name: 'find_page',
  classification: 'SEARCH',
  displayName: 'Find Page',
  description: 'Find pages by title, with exact or partial matching.',
  audience: 'human',
  aiMetadata: {
    description:
      'Searches the workspace for pages whose title matches a query, supporting exact or partial matching. Use when an agent needs to locate a page id by name before reading or modifying it; requires a title query and only searches pages shared with the integration. Idempotent read-only search.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['title', 'exact_match'],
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
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Full title, or part of it.',
      required: true,
      placeholder: 'e.g. Meeting notes',
    }),
    exact_match: Property.Checkbox({
      displayName: 'Exact Match',
      description: 'Only return pages whose title equals the search exactly.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'How many pages to return, up to 100.',
      required: false,
      defaultValue: 10,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
  },
  outputSchema: findPageActionOutputSchema,
  async run(context) {
    const { title, exact_match, limit } = context.propsValue;

    if (!title) {
      throw new Error('Page title is required');
    }

    const searchLimit = Math.min(Math.max(limit || 10, 1), 100);

    const client = notionClient.create({ auth: context.auth });

    const allPages: NotionRecord[] = [];
    let cursor: string | undefined;
    let hasMore = true;

    while (hasMore && allPages.length < searchLimit) {
      const response = await client.search({
        query: title,
        filter: {
          property: 'object',
          value: 'page',
        },
        sort: {
          direction: 'descending',
          timestamp: 'last_edited_time',
        },
        start_cursor: cursor,
        page_size: Math.min(100, searchLimit - allPages.length),
      });

      allPages.push(...notionUtils.toRecords({ results: response.results }));
      hasMore = response.has_more;
      cursor = response.next_cursor || undefined;
    }

    let filteredPages = allPages;

    if (exact_match) {
      filteredPages = allPages.filter((page) => {
        const pageTitle = notionUtils.getFirstTitleSegment(page);
        return pageTitle && pageTitle.toLowerCase() === title.toLowerCase();
      });
    } else {
      filteredPages = allPages.filter((page) => {
        const pageTitle = notionUtils.getFirstTitleSegment(page);
        return (
          pageTitle && pageTitle.toLowerCase().includes(title.toLowerCase())
        );
      });
    }

    const limitedResults = filteredPages.slice(0, searchLimit);

    const formattedResults = limitedResults.map((page) => ({
      id: page.id,
      title: notionUtils.getFirstTitleSegment(page),
      url: page.url,
      created_time: page.created_time,
      last_edited_time: page.last_edited_time,
      archived: page.archived,
      parent: page.parent,
      properties: page.properties,
    }));

    const matchType = exact_match ? 'exact match' : 'partial match';
    const resultMessage =
      filteredPages.length === 0
        ? `🔍 No pages found matching "${title}" (${matchType}). Try using partial matching or check your search term.`
        : `🔍 Found ${filteredPages.length} page${
            filteredPages.length === 1 ? '' : 's'
          } matching "${title}" (${matchType})${
            formattedResults.length < filteredPages.length
              ? `, showing first ${formattedResults.length}`
              : ''
          }.`;

    return {
      success: true,
      searchTerm: title,
      exactMatch: exact_match,
      totalFound: filteredPages.length,
      returned: formattedResults.length,
      pages: formattedResults,
      summary: {
        searchTerm: title,
        matchType: matchType,
        totalFound: filteredPages.length,
        returned: formattedResults.length,
        hasMore: filteredPages.length > formattedResults.length,
      },
      message: resultMessage,
    };
  },
});
