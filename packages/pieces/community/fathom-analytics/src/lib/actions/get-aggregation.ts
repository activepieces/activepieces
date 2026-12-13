import { createAction, Property } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient } from '../common/client';
import {
  AGGREGATION_OPTIONS,
  DATE_GROUPING_OPTIONS,
  ENTITY_OPTIONS,
  FIELD_GROUPING_OPTIONS,
} from '../common/constants';
import { fathomSchemas } from '../common/schemas';

export const getAggregation = createAction({
  name: 'get_aggregation',
  displayName: 'Get Aggregation',
  description:
    'Generate a custom analytics aggregation report. Supports flexible grouping, filtering, and date ranges. Numbers come back as strings.',
  audience: 'human',
  classification: 'READ',
  auth: fathomAuth,
  outputSchema: fathomSchemas.aggregation,
  props: {
    entity: Property.StaticDropdown({
      displayName: 'Entity Type',
      description: 'Whether to aggregate pageviews or events.',
      required: true,
      options: {
        options: ENTITY_OPTIONS,
      },
      defaultValue: 'pageview',
    }),
    entity_id: Property.ShortText({
      displayName: 'Site ID (for Pageviews)',
      description:
        'The Fathom site ID to query (e.g., CDBUGS). Required when Entity Type is "Pageview".',
      required: false,
    }),
    site_id: Property.ShortText({
      displayName: 'Site ID (for Events)',
      description:
        'The Fathom site ID that owns the event. Required when Entity Type is "Event".',
      required: false,
    }),
    entity_name: Property.ShortText({
      displayName: 'Event Name',
      description:
        'The name of the event to aggregate, exactly as tracked (e.g. "Signup"). Required when Entity Type is "Event". Find event names with the List Events action.',
      required: false,
    }),
    aggregates: Property.StaticMultiSelectDropdown({
      displayName: 'Aggregates',
      description:
        'The metrics to include. Pageview reports use Pageviews, Visits, Uniques, Avg Duration and Bounce Rate. Event reports use Conversions, Unique Conversions and Value.',
      required: true,
      options: {
        options: AGGREGATION_OPTIONS,
      },
    }),
    date_grouping: Property.StaticDropdown({
      displayName: 'Date Grouping',
      description: 'Group results by this time unit. Hour only works for ranges of 7 days or less.',
      required: false,
      options: {
        options: DATE_GROUPING_OPTIONS,
      },
    }),
    field_grouping: Property.StaticMultiSelectDropdown({
      displayName: 'Field Grouping',
      description:
        'Group results by one or more fields (e.g., pathname, browser). Makes the report actionable by breaking down totals.',
      required: false,
      options: {
        options: FIELD_GROUPING_OPTIONS,
      },
    }),
    date_from: Property.ShortText({
      displayName: 'Date From',
      description:
        'Start of the report as YYYY-MM-DD or YYYY-MM-DD HH:MM:SS, in the report timezone. A time with a zone (2024-01-01T00:00:00Z) is converted to it. Leave empty to start at the site\'s first recorded data. Fathom documents its numbers as accurate from March 2021.',
      required: false,
    }),
    date_to: Property.ShortText({
      displayName: 'Date To',
      description:
        'End of the report as YYYY-MM-DD or YYYY-MM-DD HH:MM:SS, in the report timezone. A date alone means the end of that day; a zoned time is converted. Leave empty to end now.',
      required: false,
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description:
        'Deprecated by Fathom: overrides the site\'s timezone for this report. Leave empty to use the site\'s timezone.',
      required: false,
    }),
    sort_by: Property.ShortText({
      displayName: 'Sort By',
      description:
        'Field and direction to sort by (e.g., "pageviews:desc" or "uniques:asc"). Use "timestamp:asc" with a date grouping.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of rows (1–1000). When empty, Fathom returns up to 500 grouped rows.',
      required: false,
    }),
    filters: Property.Json({
      displayName: 'Filters',
      description:
        'Optional array of filter objects. Operators: is, is not, is like, is not like, matching, not matching (fields like browser or country_code take only is and is not). Example: [{"property": "pathname", "operator": "is", "value": "/blog"}]',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const entity = propsValue.entity === 'event' ? 'event' : 'pageview';
    return fathomClient.aggregate({
      token: auth.secret_text,
      entity,
      siteId: entity === 'event' ? propsValue.site_id : propsValue.entity_id?.trim() || propsValue.site_id,
      eventName: propsValue.entity_name,
      aggregates: propsValue.aggregates,
      dateGrouping: propsValue.date_grouping,
      fieldGrouping: propsValue.field_grouping,
      dateFrom: propsValue.date_from,
      dateTo: propsValue.date_to,
      timezone: propsValue.timezone,
      sortBy: propsValue.sort_by,
      limit: propsValue.limit,
      filters: propsValue.filters,
    });
  },
});
