import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { everyinfraAuth } from '../auth';
import { everyinfraRequest } from '../common/client';

export const xiaohongshuWorkflow = createAction({
  auth: everyinfraAuth,
  name: 'xiaohongshu_workflow',
  displayName: 'Xiaohongshu (RedNote) Sync Suite',
  description: 'Run 6 high-demand Xiaohongshu sync APIs without cookies: search, comments_batch, pgy_content_square, product_search, search_users, reviews.',
  props: {
    scenario: Property.StaticDropdown({
      displayName: 'Scenario',
      required: true,
      defaultValue: 'search',
      options: {
        options: [
          { label: 'Search Notes ($5.56/1K)', value: 'search' },
          { label: 'Batch Export Comments ($5.56/1K)', value: 'comments_batch' },
          { label: 'Pugongying Creator Square ($16.00/1K)', value: 'pgy_content_square' },
          { label: 'Search Products ($5.56/1K)', value: 'product_search' },
          { label: 'Search Users & Brands ($5.56/1K)', value: 'search_users' },
          { label: 'Product Reviews ($5.56/1K)', value: 'reviews' },
        ],
      },
    }),
    keyword: Property.ShortText({ displayName: 'Keyword', required: false }),
    urls: Property.Array({ displayName: 'Note URLs (for comments_batch)', required: false }),
    productId: Property.ShortText({ displayName: 'Product ID (for reviews)', required: false }),
  },
  async run(context) {
    const { scenario, keyword, urls, productId } = context.propsValue;
    const params: Record<string, unknown> =
      scenario === 'comments_batch'
        ? { urls: (urls as string[]) ?? [] }
        : scenario === 'reviews'
        ? { product_id: productId ?? '' }
        : { keyword: keyword ?? '' };
    return everyinfraRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/api/v1/social',
      body: { platform: 'xiaohongshu', action: scenario, params },
    });
  },
});
