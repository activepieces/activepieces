import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall } from '../common/client';
import { PLATFORM_FILTER_OPTIONS } from '../common/props';

export const findPost = createAction({
  auth: blotatoAuth,
  name: 'find_post',
  classification: 'SEARCH',
  displayName: 'Find Published Posts',
  description:
    'Search published Blotato posts by text query and optional platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches published social posts in Blotato matching a text query, optionally filtered by platform and sorted newest or oldest first. Idempotent read.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Search Text',
      description: 'Text to search for in published posts.',
      required: true,
    }),
    platform: Property.StaticDropdown({
      displayName: 'Platform',
      description: 'Optionally limit results to one social platform.',
      required: false,
      options: {
        disabled: false,
        options: PLATFORM_FILTER_OPTIONS,
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of matching posts to return (1 to 100).',
      required: false,
      defaultValue: 10,
    }),
    sortBy: Property.StaticDropdown({
      displayName: 'Sort Order',
      description: 'Order matching posts by newest or oldest first.',
      required: false,
      defaultValue: 'newest',
      options: {
        disabled: false,
        options: [
          { label: 'Newest first', value: 'newest' },
          { label: 'Oldest first', value: 'oldest' },
        ],
      },
    }),
  },
  async run(context) {
    const { query, platform, limit, sortBy } = context.propsValue;
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      throw new Error('Enter search text to find published posts.');
    }
    const queryParams: QueryParams = {
      query: trimmedQuery,
      sortBy: sortBy ?? 'newest',
    };
    if (limit !== undefined && limit !== null) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error('Limit must be a whole number from 1 to 100.');
      }
      queryParams['limit'] = String(limit);
    }
    if (platform) {
      queryParams['platform'] = platform;
    }

    const response = await blotatoApiCall<{ items?: unknown[] }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/published-posts',
      queryParams,
    });

    const items = Array.isArray(response.body?.items)
      ? response.body.items
      : [];
    return {
      count: items.length,
      items,
    };
  },
});
