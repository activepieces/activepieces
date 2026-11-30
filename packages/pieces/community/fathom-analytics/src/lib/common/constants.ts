const FATHOM_API_BASE = 'https://api.usefathom.com/v1';

const ENTITY_OPTIONS = [
  { label: 'Pageview', value: 'pageview' },
  { label: 'Event', value: 'event' },
];

const PAGEVIEW_AGGREGATES = ['visits', 'uniques', 'pageviews', 'avg_duration', 'bounce_rate'];

const EVENT_AGGREGATES = ['conversions', 'unique_conversions', 'value'];

const PAGEVIEW_AGGREGATION_OPTIONS = [
  { label: 'Pageviews', value: 'pageviews' },
  { label: 'Visits', value: 'visits' },
  { label: 'Uniques', value: 'uniques' },
  { label: 'Avg Duration', value: 'avg_duration' },
  { label: 'Bounce Rate', value: 'bounce_rate' },
];

const EVENT_AGGREGATION_OPTIONS = [
  { label: 'Conversions (events only)', value: 'conversions' },
  { label: 'Unique Conversions (events only)', value: 'unique_conversions' },
  { label: 'Value in cents (events only)', value: 'value' },
];

const AGGREGATION_OPTIONS = [...PAGEVIEW_AGGREGATION_OPTIONS, ...EVENT_AGGREGATION_OPTIONS];

const DATE_GROUPING_OPTIONS = [
  { label: 'Hour (ranges up to 7 days)', value: 'hour' },
  { label: 'Day', value: 'day' },
  { label: 'Month', value: 'month' },
  { label: 'Year', value: 'year' },
];

const FIELD_GROUPING_OPTIONS = [
  { label: 'Pathname', value: 'pathname' },
  { label: 'Hostname', value: 'hostname' },
  { label: 'Entry Page', value: 'entry_page' },
  { label: 'Exit Page', value: 'exit_page' },
  { label: 'Referrer Hostname', value: 'referrer_hostname' },
  { label: 'Referrer Pathname', value: 'referrer_pathname' },
  { label: 'Referrer Source', value: 'referrer_source' },
  { label: 'AI Source', value: 'ai_source' },
  { label: 'Browser', value: 'browser' },
  { label: 'Device Type', value: 'device_type' },
  { label: 'Operating System', value: 'operating_system' },
  { label: 'Country Code', value: 'country_code' },
  { label: 'State', value: 'state' },
  { label: 'Region', value: 'region' },
  { label: 'City', value: 'city' },
  { label: 'UTM Source', value: 'utm_source' },
  { label: 'UTM Medium', value: 'utm_medium' },
  { label: 'UTM Campaign', value: 'utm_campaign' },
  { label: 'UTM Term', value: 'utm_term' },
  { label: 'UTM Content', value: 'utm_content' },
  { label: 'Keyword', value: 'keyword' },
  { label: 'Ref', value: 'ref' },
];

const FIELD_GROUPING_VALUES = FIELD_GROUPING_OPTIONS.map((option) => option.value);

const RETIRED_FIELD_GROUPINGS = ['browser_version'];

const FILTER_OPERATORS = ['is', 'is not', 'is like', 'is not like', 'matching', 'not matching'];

const SHARING_OPTIONS = [
  { label: 'None (dashboard is not shared)', value: 'none' },
  { label: 'Private (shared with a password)', value: 'private' },
  { label: 'Public', value: 'public' },
];

const MULTI_DOMAIN_OPTIONS = [
  { label: 'Combined', value: 'combined' },
  { label: 'Separate', value: 'separate' },
];

const CURRENCY_OPTIONS = [
  { label: 'None (no value tracking)', value: 'none' },
  { label: 'US Dollar', value: 'dollar' },
  { label: 'Pound', value: 'pound' },
  { label: 'Euro', value: 'euro' },
  { label: 'Yuan', value: 'yuan' },
  { label: 'Peso', value: 'peso' },
  { label: 'Shekel', value: 'shekel' },
  { label: 'Yen', value: 'yen' },
  { label: 'Won', value: 'won' },
  { label: 'Hryvnia', value: 'hryvnia' },
  { label: 'Franc', value: 'franc' },
  { label: 'Rupee', value: 'rupee' },
  { label: 'Integer (plain number)', value: 'integer' },
];

const AGGREGATION_MAX_LIMIT = 1000;

export {
  FATHOM_API_BASE,
  ENTITY_OPTIONS,
  PAGEVIEW_AGGREGATES,
  EVENT_AGGREGATES,
  PAGEVIEW_AGGREGATION_OPTIONS,
  EVENT_AGGREGATION_OPTIONS,
  AGGREGATION_OPTIONS,
  DATE_GROUPING_OPTIONS,
  FIELD_GROUPING_OPTIONS,
  FIELD_GROUPING_VALUES,
  RETIRED_FIELD_GROUPINGS,
  FILTER_OPERATORS,
  SHARING_OPTIONS,
  MULTI_DOMAIN_OPTIONS,
  CURRENCY_OPTIONS,
  AGGREGATION_MAX_LIMIT,
};
