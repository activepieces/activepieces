import { createAction, Property } from '@activepieces/pieces-framework';
import { z } from 'zod';
import { ServiceNowRecordSchema } from '../common/types';
import {
  tableDropdown,
  createServiceNowClient,
  servicenowAuth,
  displayValueProp,
  fieldsToReturnProp,
  excludeReferenceLinksProp,
  queryNoDomainProp,
  uiViewProp,
  ENCODED_QUERY_COPY,
} from '../common/props';

const FindRecordInputSchema = z.object({
  table: z.string().min(1),
  query: z.string().min(1),
  limit: z.number().optional(),
  fields: z.array(z.string()).optional(),
  sysparm_display_value: z.enum(['true', 'false', 'all']).optional(),
  sysparm_exclude_reference_link: z.boolean().optional(),
  sysparm_query_no_domain: z.boolean().optional(),
  sysparm_view: z.enum(['desktop', 'mobile', 'both']).optional(),
});

export const findRecordAction = createAction({
  auth: servicenowAuth,
  name: 'find_record',
  classification: 'SEARCH',
  displayName: 'Find Records',
  description: 'Search for records in a table using a query',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches a ServiceNow table and returns matching records, filtered by a ServiceNow encoded query string (e.g. state=1^priority=1). Use to look up records by criteria rather than a known sys_id, or to retrieve a list to iterate over. Read-only and idempotent. Requires the table and a non-empty encoded query; result count is bounded by the limit.',
    idempotent: true,
  },
  props: {
    table: tableDropdown,
    query: Property.LongText({
      displayName: 'Query',
      description: ENCODED_QUERY_COPY.description,
      placeholder: ENCODED_QUERY_COPY.placeholder,
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum records to return. Empty returns up to 10,000.',
      required: false,
      defaultValue: 100,
    }),
    fields: fieldsToReturnProp,
    sysparm_display_value: displayValueProp,
    sysparm_exclude_reference_link: excludeReferenceLinksProp,
    sysparm_query_no_domain: queryNoDomainProp,
    sysparm_view: uiViewProp,
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['table', 'query', 'limit'],
    },
    {
      key: 'response',
      display: 'section',
      label: 'Response',
      icon: 'sliders',
      props: ['sysparm_display_value', 'fields'],
    },
  ],
  async run(context) {
    const {
      table,
      query,
      limit,
      fields,
      sysparm_display_value,
      sysparm_exclude_reference_link,
      sysparm_query_no_domain,
      sysparm_view,
    } = context.propsValue;

    const input = FindRecordInputSchema.parse({
      table,
      query,
      limit,
      fields,
      sysparm_display_value,
      sysparm_exclude_reference_link,
      sysparm_query_no_domain,
      sysparm_view,
    });

    const client = createServiceNowClient(context.auth);

    const options = {
      limit: input.limit,
      fields: input.fields,
      sysparm_display_value: input.sysparm_display_value,
      sysparm_exclude_reference_link: input.sysparm_exclude_reference_link,
      sysparm_query_no_domain: input.sysparm_query_no_domain,
      sysparm_view: input.sysparm_view,
    };

    const result = await client.findRecord(input.table, input.query, options);

    return result.map((record) => ServiceNowRecordSchema.parse(record));
  },
});
