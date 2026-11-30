import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const siteFields: OutputSchemaField[] = [
  { key: 'id', label: 'Site ID' },
  { key: 'name', label: 'Name' },
  { key: 'sharing', label: 'Sharing' },
  { key: 'timezone', label: 'Timezone' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'object', label: 'Object Type' },
];

const eventFields: OutputSchemaField[] = [
  { key: 'name', label: 'Event Name' },
  { key: 'currency', label: 'Currency' },
  { key: 'created_at', label: 'Created At', format: 'datetime', description: 'Optional; often null for events.' },
  { key: 'object', label: 'Object Type' },
];

const eventCurrencyFields: OutputSchemaField[] = [
  { key: 'name', label: 'Event Name' },
  { key: 'currency', label: 'Currency' },
  { key: 'updated', label: 'Updated', format: 'boolean' },
  { key: 'object', label: 'Object Type' },
];

const milestoneFields: OutputSchemaField[] = [
  { key: 'id', label: 'Milestone ID' },
  { key: 'name', label: 'Name' },
  { key: 'milestone_date', label: 'Milestone Date', format: 'date' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
  { key: 'object', label: 'Object Type' },
];

const deletedFields: OutputSchemaField[] = [
  { key: 'id', label: 'ID' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'object', label: 'Object Type' },
];

function listSchema({ key, label, itemFields, labelKey }: { key: string; label: string; itemFields: OutputSchemaField[]; labelKey: string }): OutputSchema {
  return {
    fields: [
      { key: 'has_more', label: 'Has More', format: 'boolean' },
      { key, label, value: 'data', labelKey, listItems: itemFields },
    ],
  };
}

const aggregationRowFields: OutputSchemaField[] = [
  { key: 'date', label: 'Date' },
  { key: 'pageviews', label: 'Pageviews', format: 'number', description: 'Returned as a string by Fathom.' },
  { key: 'visits', label: 'Visits', format: 'number', description: 'Returned as a string by Fathom.' },
  { key: 'uniques', label: 'Uniques', format: 'number', description: 'Returned as a string by Fathom.' },
  { key: 'avg_duration', label: 'Average Duration (seconds)', format: 'number' },
  { key: 'bounce_rate', label: 'Bounce Rate', format: 'number' },
  { key: 'conversions', label: 'Conversions', format: 'number' },
  { key: 'unique_conversions', label: 'Unique Conversions', format: 'number' },
  { key: 'value', label: 'Value (cents)', format: 'number' },
  { key: 'pathname', label: 'Pathname' },
  { key: 'hostname', label: 'Hostname' },
  { key: 'referrer_hostname', label: 'Referrer Hostname' },
  { key: 'referrer_source', label: 'Referrer Source' },
  { key: 'browser', label: 'Browser' },
  { key: 'device_type', label: 'Device Type' },
  { key: 'country_code', label: 'Country Code' },
  { key: 'utm_source', label: 'UTM Source' },
  { key: 'utm_campaign', label: 'UTM Campaign' },
];

const aggregationSchema: OutputSchema = {
  itemLabel: 'Row',
  fields: [{ key: 'rows', label: 'Rows', value: '', listItems: aggregationRowFields }],
};

const pageviewStatsSchema: OutputSchema = {
  itemLabel: 'Row',
  fields: [
    {
      key: 'rows',
      label: 'Rows',
      value: '',
      listItems: aggregationRowFields.filter((field) => !['conversions', 'unique_conversions', 'value'].includes(field.key)),
    },
  ],
};

const eventStatsSchema: OutputSchema = {
  itemLabel: 'Row',
  fields: [
    {
      key: 'rows',
      label: 'Rows',
      value: '',
      listItems: [
        { key: 'date', label: 'Date' },
        { key: 'conversions', label: 'Conversions', format: 'number' },
        { key: 'unique_conversions', label: 'Unique Conversions', format: 'number' },
        { key: 'value', label: 'Value (cents)', format: 'number' },
      ],
    },
  ],
};

const siteSchema: OutputSchema = { fields: siteFields };

const siteListSchema = listSchema({ key: 'sites', label: 'Sites', itemFields: siteFields, labelKey: 'name' });

const eventSchema: OutputSchema = { fields: eventFields };

const eventListSchema = listSchema({ key: 'events', label: 'Events', itemFields: eventFields, labelKey: 'name' });

const milestoneSchema: OutputSchema = { fields: milestoneFields };

const milestoneListSchema = listSchema({ key: 'milestones', label: 'Milestones', itemFields: milestoneFields, labelKey: 'name' });

const deletedSchema: OutputSchema = { fields: deletedFields };

const deletedEventSchema: OutputSchema = {
  fields: [
    { key: 'name', label: 'Event Name' },
    { key: 'deleted', label: 'Deleted', format: 'boolean' },
    { key: 'object', label: 'Object Type' },
  ],
};

const eventCurrencySchema: OutputSchema = { fields: eventCurrencyFields };

const currentVisitorsSchema: OutputSchema = {
  fields: [
    { key: 'total', label: 'Current Visitors', format: 'number' },
    {
      key: 'content',
      label: 'Top Pages',
      labelKey: 'pathname',
      listItems: [
        { key: 'hostname', label: 'Hostname' },
        { key: 'pathname', label: 'Pathname' },
        { key: 'total', label: 'Visitors', format: 'number' },
      ],
    },
    {
      key: 'referrers',
      label: 'Top Referrers',
      labelKey: 'referrer_hostname',
      listItems: [
        { key: 'referrer_hostname', label: 'Referrer Hostname' },
        { key: 'referrer_pathname', label: 'Referrer Pathname' },
        { key: 'total', label: 'Visitors', format: 'number' },
      ],
    },
  ],
};

export const fathomSchemas = {
  site: siteSchema,
  siteList: siteListSchema,
  event: eventSchema,
  eventList: eventListSchema,
  milestone: milestoneSchema,
  milestoneList: milestoneListSchema,
  deleted: deletedSchema,
  deletedEvent: deletedEventSchema,
  eventCurrency: eventCurrencySchema,
  currentVisitors: currentVisitorsSchema,
  aggregation: aggregationSchema,
  pageviewStats: pageviewStatsSchema,
  eventStats: eventStatsSchema,
};
