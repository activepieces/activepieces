import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { everyinfraAuth } from '../auth';
import { everyinfraRequest } from '../common/client';

export const pinduoduoWorkflow = createAction({
  auth: everyinfraAuth,
  name: 'pinduoduo_workflow',
  displayName: 'Pinduoduo Sync E-Commerce Suite',
  description: 'Run 6 high-demand Pinduoduo sync APIs without cookies: search, shop_products, reviews, 10B subsidy_check, shop_info, trending_searches.',
  props: {
    scenario: Property.StaticDropdown({
      displayName: 'Scenario',
      required: true,
      defaultValue: 'search',
      options: {
        options: [
          { label: 'Search Products ($5.56/1K)', value: 'search' },
          { label: 'Shop Products', value: 'shop_products' },
          { label: 'Buyer Reviews ($16.67/1K)', value: 'reviews' },
          { label: '10B Subsidy Check ($6.00/1K)', value: 'subsidy_check' },
          { label: 'Shop Info ($6.00/1K)', value: 'shop_info' },
          { label: 'Trending Searches ($3.00/1K)', value: 'trending_searches' },
        ],
      },
    }),
    keyword: Property.ShortText({ displayName: 'Keyword (for search)', required: false }),
    productId: Property.ShortText({ displayName: 'Product ID (for reviews)', required: false }),
    productIds: Property.Array({ displayName: 'Product IDs (for subsidy_check)', required: false }),
    shopId: Property.ShortText({ displayName: 'Shop ID (for shop_products / shop_info)', required: false }),
  },
  async run(context) {
    const { scenario, keyword, productId, productIds, shopId } = context.propsValue;
    const params: Record<string, unknown> =
      scenario === 'search'
        ? { keyword: keyword ?? '' }
        : scenario === 'reviews'
        ? { product_id: productId ?? '' }
        : scenario === 'subsidy_check'
        ? { product_ids: (productIds as string[]) ?? [] }
        : scenario === 'shop_products' || scenario === 'shop_info'
        ? { shop_id: shopId ?? '' }
        : {};
    return everyinfraRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/api/v1/social',
      body: { platform: 'pinduoduo', action: scenario, params },
    });
  },
});
