import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { foreplayCoAuth } from '../auth';
import { foreplayClient } from '../common/client';
import { foreplayMappers } from '../common/mappers';
import { foreplayOutputSchemas } from '../common/output-schemas';
import { foreplayProps } from '../common/props';

const findAds = createAction({
  auth: foreplayCoAuth,
  name: 'findAds',
  classification: 'SEARCH',
  displayName: 'Find Ads',
  description: 'Search ads across all advertisers by text and filters. 1 credit per ad.',
  audience: 'human',
  aiMetadata: {
    description: 'Search the Foreplay ad library across all advertisers by free text and filters (dates, platform, format, niche, market, language, live status) with cursor pagination. Returns raw Foreplay ad objects. Costs 1 credit per ad returned.',
    idempotent: true,
  },
  outputSchema: foreplayOutputSchemas.rawAds,
  props: {
    query: Property.ShortText({ displayName: 'Keywords', description: 'Words in the ad\'s name or copy. Empty: filters only.', placeholder: 'summer sale', required: false }),
    ...foreplayProps.humanAdFilterProps(),
    credit_info: Property.MarkDown({ value: 'Foreplay charges 1 credit per ad returned.', variant: MarkdownVariant.INFO }),
    order: foreplayProps.humanSortOrderProp({ width: 'half' }),
    cursor: Property.ShortText({ displayName: 'Next Page Cursor', description: 'The metadata.cursor value from a Custom API Call response. Empty: first page.', required: false, advanced: true }),
    limit: Property.Number({ displayName: 'Limit', description: 'Ads to return, 1 to 250.', required: false, defaultValue: 10, width: 'half' }),
  },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'text', props: ['query'] },
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['start_date', 'end_date', 'live', 'display_format', 'publisher_platform', 'niches', 'market_target', 'languages'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['credit_info', 'order', 'limit'] },
  ],
  async run({ auth, propsValue }) {
    const response = await foreplayClient.request({
      auth,
      path: '/api/discovery/ads',
      query: {
        query: foreplayProps.optionalText(propsValue.query),
        ...foreplayProps.adFilterQuery(foreplayProps.humanAdFilterInput(propsValue)),
        order: foreplayProps.enumValue({ value: propsValue.order, label: 'Order', allowed: foreplayProps.SORT_ORDERS }),
        cursor: foreplayProps.optionalText(propsValue.cursor),
        limit: foreplayProps.parseInteger({ value: propsValue.limit, label: 'Limit', min: 1, max: 250 }),
      },
    });
    return foreplayMappers.listOf(response.body);
  },
});

export { findAds };
