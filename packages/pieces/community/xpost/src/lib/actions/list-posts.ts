import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { PostRow, xpostFormat } from '../common/format';

export const listPosts = createAction({
  auth: xpostAuth,
  name: 'list_posts',
  classification: 'SEARCH',
  displayName: 'Find Posts',
  description: 'List recent posts, optionally only those with a given status or scheduled in a date range.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists xpost posts newest first, filtered by status (draft, scheduled, pending_approval, posted, partial, failed…) and/or a scheduled-time window. Use to find what is scheduled or what failed; use Get Post Delivery for the per-account links of one post. Read-only.',
    idempotent: true,
  },
  props: {
    statuses: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      description: 'Only posts in these states. Leave empty for all.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'Waiting for approval', value: 'pending_approval' },
          { label: 'Draft', value: 'draft' },
          { label: 'Publishing', value: 'processing' },
          { label: 'Posted', value: 'posted' },
          { label: 'Partly posted', value: 'partial' },
          { label: 'Failed', value: 'failed' },
          { label: 'Rejected', value: 'rejected' },
        ],
      },
    }),
    from: Property.DateTime({
      displayName: 'Scheduled From',
      description: 'Only posts scheduled at or after this time, e.g. 2026-12-01T00:00:00Z. Posts with no time (drafts) are then left out.',
      required: false,
    }),
    to: Property.DateTime({
      displayName: 'Scheduled To',
      description: 'Only posts scheduled at or before this time.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'How many posts to return, 1 to 100.',
      required: false,
      defaultValue: 50,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = Math.min(100, Math.max(1, Math.round(propsValue.limit ?? 50)));
    const statuses = propsValue.statuses ?? [];
    const response = await xpostClient.request<{ data: PostRow[] }>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: '/posts',
      queryParams: {
        limit: String(limit),
        ...(statuses.length > 0 ? { status: statuses.join(',') } : {}),
        ...(propsValue.from ? { from: propsValue.from } : {}),
        ...(propsValue.to ? { to: propsValue.to } : {}),
      },
    });
    return response.data.map((row) => xpostFormat.post({ row }));
  },
});
