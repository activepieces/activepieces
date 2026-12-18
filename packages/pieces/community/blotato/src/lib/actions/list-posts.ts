import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, normalizeTimestamp } from '../common/client';
import { PLATFORM_FILTER_OPTIONS } from '../common/props';

export const listPosts = createAction({
  auth: blotatoAuth,
  name: 'list_posts',
  classification: 'SEARCH',
  displayName: 'List Posts',
  description:
    'List posts with optional date range, status, platform, and pagination filters.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns one paginated page of Blotato posts filtered by date range, status (scheduled, published, failed), platform, and source. Pass the returned cursor to fetch the next page. Idempotent read.',
    idempotent: true,
  },
  props: {
    since: Property.DateTime({
      displayName: 'From Time',
      description:
        'Include posts on or after this ISO 8601 time (defaults to 7 days ago).',
      required: false,
    }),
    until: Property.DateTime({
      displayName: 'Through Time',
      description:
        'Include posts on or before this ISO 8601 time (defaults to 7 days from now).',
      required: false,
    }),
    status: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      description:
        'Filter by one or more statuses. Leave empty to include all statuses.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'Published', value: 'published' },
          { label: 'Failed', value: 'failed' },
        ],
      },
    }),
    platform: Property.StaticMultiSelectDropdown({
      displayName: 'Platform',
      description:
        'Filter by one or more platforms. Leave empty to include all platforms.',
      required: false,
      options: {
        disabled: false,
        options: PLATFORM_FILTER_OPTIONS,
      },
    }),
    source: Property.StaticDropdown({
      displayName: 'Published Post Source',
      description:
        'Choose whether to include posts published outside this workspace and imported.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Published from this workspace (default)', value: 'blotato' },
          { label: 'Include imported posts', value: 'all' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Page Size',
      description: 'Number of posts to return (1 to 250, default 50).',
      required: false,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: 'Pagination cursor returned by a previous List Posts run.',
      required: false,
    }),
  },
  async run(context) {
    const { since, until, status, platform, source, limit, cursor } =
      context.propsValue;
    const params = new URLSearchParams();

    let sinceIso: string | undefined;
    let untilIso: string | undefined;
    if (since) {
      sinceIso = normalizeTimestamp(since, 'From Time');
      params.set('since', sinceIso);
    }
    if (until) {
      untilIso = normalizeTimestamp(until, 'Through Time');
      params.set('until', untilIso);
    }
    if (sinceIso && untilIso && sinceIso > untilIso) {
      throw new Error('Through Time must be on or after From Time.');
    }

    if (Array.isArray(status)) {
      for (const value of status) {
        if (value) params.append('status', String(value));
      }
    }
    if (Array.isArray(platform)) {
      for (const value of platform) {
        if (value) params.append('platform', String(value));
      }
    }
    if (source) {
      params.set('source', source);
    }
    if (limit !== undefined && limit !== null) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 250) {
        throw new Error('Page Size must be a whole number from 1 to 250.');
      }
      params.set('limit', String(limit));
    }
    if (cursor?.trim()) {
      params.set('cursor', cursor.trim());
    }

    const query = params.toString();
    const response = await blotatoApiCall<{
      items?: unknown[];
      cursor?: string | null;
    }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: query ? `/posts?${query}` : '/posts',
    });

    const items = Array.isArray(response.body?.items)
      ? response.body.items
      : [];
    return {
      ...response.body,
      count: items.length,
      items,
    };
  },
});
