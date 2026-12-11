import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

const STATUSES = [
  'draft',
  'scheduled',
  'published',
  'pending_approval',
  'approved',
  'rejected',
  'incomplete',
  'failed',
  'publishing',
  'processing',
];

export const findPostsAction = createAction({
  auth: robinreachAuth,
  name: 'find_posts',
  displayName: 'Find Posts',
  description: 'List the posts of a brand, optionally by status',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists one page of the posts of a brand with their status on each social profile, optionally only posts of one status such as scheduled or failed. Total Pages says how many pages there are.',
    idempotent: true,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'Leave empty for the posts of every brand the API key can reach.' }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Leave empty for posts of every status.',
      required: false,
      options: {
        options: STATUSES.map((value) => ({
          label: `${value.charAt(0).toUpperCase()}${value.slice(1).replace('_', ' ')}`,
          value,
        })),
      },
    }),
    page: Property.Number({ displayName: 'Page', description: 'Leave empty for the first page.', required: false }),
  },
  async run({ auth, propsValue }) {
    const body = await robinreachApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/posts',
      brandId: robinreachApi.text(propsValue.brandId),
      query: {
        ...(propsValue.status ? { status: propsValue.status } : {}),
        ...(typeof propsValue.page === 'number' ? { page: String(propsValue.page) } : {}),
      },
    });
    const result = robinreachApi.isRecord(body) ? body : {};
    const pagination = robinreachApi.isRecord(result['pagination']) ? result['pagination'] : {};
    return {
      posts: robinreachApi.records(result['posts']),
      current_page: pagination['current_page'] ?? null,
      next_page: pagination['next_page'] ?? null,
      total_pages: pagination['total_pages'] ?? null,
      total_count: pagination['total_count'] ?? null,
    };
  },
});
