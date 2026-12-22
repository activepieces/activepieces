import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { foreplayCoAuth } from '../auth';
import { foreplayClient } from '../common/client';
import { foreplayMappers } from '../common/mappers';
import { foreplayOutputSchemas } from '../common/output-schemas';
import { foreplayProps } from '../common/props';

const getAdsByPage = createAction({
  auth: foreplayCoAuth,
  name: 'getAdsByPage',
  classification: 'SEARCH',
  displayName: 'Get Ads by Page',
  description: 'Get an advertiser\'s ads by Facebook page ID. 1 credit per ad.',
  audience: 'human',
  aiMetadata: {
    description: 'List the ads of one advertiser by numeric Facebook page ID, with optional filters and cursor pagination. Returns raw ad objects. Costs 1 credit per ad returned.',
    idempotent: true,
  },
  outputSchema: foreplayOutputSchemas.rawAds,
  props: {
    page_id: Property.ShortText({ displayName: 'Facebook Page ID', description: 'The advertiser\'s numeric Facebook page ID. Find Brands returns it.', placeholder: '373652569755921', required: true }),
    ...foreplayProps.humanAdFilterProps(),
    credit_info: Property.MarkDown({ value: 'Foreplay charges 1 credit per ad returned.', variant: MarkdownVariant.INFO }),
    order: foreplayProps.humanSortOrderProp({ width: 'half' }),
    cursor: Property.ShortText({ displayName: 'Next Page Cursor', description: 'The metadata.cursor value from a Custom API Call response. Empty: first page.', required: false, advanced: true }),
    limit: Property.Number({ displayName: 'Limit', description: 'Ads to return, 1 to 250.', required: false, defaultValue: 10, width: 'half' }),
  },
  propertyGroups: [
    { key: 'advertiser', display: 'section', label: 'Advertiser', icon: 'user', props: ['page_id'] },
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['start_date', 'end_date', 'live', 'display_format', 'publisher_platform', 'niches', 'market_target', 'languages'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['credit_info', 'order', 'limit'] },
  ],
  async run({ auth, propsValue }) {
    const response = await foreplayClient.request({
      auth,
      path: '/api/brand/getAdsByPageId',
      query: {
        page_id: foreplayProps.pageId({ value: propsValue.page_id, label: 'Facebook Page ID' }),
        ...foreplayProps.adFilterQuery(foreplayProps.humanAdFilterInput(propsValue)),
        order: foreplayProps.enumValue({ value: propsValue.order, label: 'Order', allowed: foreplayProps.SORT_ORDERS }),
        cursor: foreplayProps.optionalText(propsValue.cursor),
        limit: foreplayProps.parseInteger({ value: propsValue.limit, label: 'Limit', min: 1, max: 250 }),
      },
    });
    return foreplayMappers.listOf(response.body);
  },
});

export { getAdsByPage };
